// Testes de segurança do Deck Core: autenticação, permissões, limites, entradas malformadas,
// WebSocket, registro de atividade, backup e migração. Rodam contra o servidor de verdade.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { iniciarServidor } from '../servidor/server.js';
import { passoValido } from '../servidor/controle.js';
import { criarLimitador, criarBloqueio } from '../servidor/limites.js';

const novaPasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'deck-seg-'));

function cliente(porta) {
  const origem = `https://localhost:${porta}`;
  return function chamar(rota, { metodo = 'GET', corpo, bruto, headers = {} } = {}) {
    return new Promise((ok, falha) => {
      const dados = bruto ?? (corpo !== undefined ? JSON.stringify(corpo) : undefined);
      const req = https.request({
        host: '127.0.0.1', port: porta, path: rota, method: metodo, rejectUnauthorized: false,
        headers: { host: `localhost:${porta}`, ...(dados !== undefined ? { 'content-type': 'application/json', origin: origem } : {}), ...headers },
      }, (res) => {
        let t = '';
        res.on('data', (d) => { t += d; });
        res.on('end', () => ok({ status: res.statusCode, headers: res.headers, texto: t }));
      });
      req.on('error', falha);
      req.end(dados);
    });
  };
}

async function parearAprovado(s, chamar, nome, escopos) {
  const { codigo } = s.novoCodigo();
  const r = await chamar('/api/parear', { metodo: 'POST', corpo: { codigo, nome, tipo: 'android' } });
  assert.equal(r.status, 202);
  const { espera } = JSON.parse(r.texto);
  assert.equal(s.aprovar(s.pendente().id, escopos), true);
  const f = await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera } });
  assert.equal(f.status, 200);
  return { token: JSON.parse(f.texto).token, cookie: f.headers['set-cookie'][0].split(';')[0], espera };
}

const ROTAS_PRIVADAS = [
  ['GET', '/api/status'], ['GET', '/api/capa'], ['GET', '/api/atalhos'],
  ['GET', '/api/v1/status'], ['GET', '/api/v1/dispositivo'],
  ['POST', '/api/atalho'], ['POST', '/api/midia'], ['POST', '/api/volume'], ['POST', '/api/outlook'], ['POST', '/api/espelho/rtc'],
];

// ---------------------------------------------------------------------------------------------
// 1. Servidor "normal" (limites folgados) para testar autenticação e permissões
// ---------------------------------------------------------------------------------------------
const pasta = novaPasta();
const porta = 4543;
const s = await iniciarServidor({ pasta, porta, portaBusca: 4544, limites: { pareamento: [100, 10], geralIp: [2000, 1000], geral: [500, 200], comando: [200, 100], espera: [100, 10] } });
const chamar = cliente(porta);

// sem credencial nenhuma, nada privado abre
for (const [m, r] of ROTAS_PRIVADAS) {
  const x = await chamar(r, { metodo: m, ...(m === 'POST' ? { corpo: {} } : {}) });
  assert.equal(x.status, 401, `${m} ${r} sem token`);
}
// tokens inválidos: formato errado, aleatório, vazio
for (const h of [{ cookie: 'deck=abc' }, { cookie: `deck=${'0'.repeat(64)}` }, { authorization: 'Bearer ' }, { authorization: `Bearer ${'f'.repeat(64)}` }, { authorization: 'Basic abc' }, { cookie: `deck=${'a'.repeat(63)}'` }]) {
  assert.equal((await chamar('/api/status', { headers: h })).status, 401, JSON.stringify(h));
}

// aparelho comum recebe só ler, midia e atalhos; espelho é opt-in
const comum = await parearAprovado(s, chamar, 'Celular comum');
const auth = (a) => ({ headers: { authorization: `Bearer ${a.token}` } });
assert.equal((await chamar('/api/status', auth(comum))).status, 200, 'Bearer funciona');
assert.equal((await chamar('/api/status', { headers: { cookie: comum.cookie } })).status, 200, 'cookie funciona');
const disp = JSON.parse((await chamar('/api/v1/dispositivo', auth(comum))).texto);
assert.equal(disp.ok, true);
assert.deepEqual(disp.dados.escopos, ['ler', 'midia', 'atalhos']);
assert.equal(disp.dados.nome, 'Celular comum');
assert.equal((await chamar('/api/espelho/rtc', { ...auth(comum), metodo: 'POST', corpo: {} })).status, 403, 'espelho não vem por padrão');
for (const r of ['/api/espelho', '/api/espelho/quadro']) assert.equal((await chamar(r, auth(comum))).status, 404, `${r}: não existe mais envio por imagens`);

// só leitura: não aciona nada
const leitor = await parearAprovado(s, chamar, 'Só leitura', ['ler']);
assert.equal((await chamar('/api/status', auth(leitor))).status, 200);
assert.equal((await chamar('/api/atalhos', auth(leitor))).status, 403);
assert.equal((await chamar('/api/atalho', { metodo: 'POST', corpo: { id: 'print' }, ...auth(leitor) })).status, 403);
assert.equal((await chamar('/api/midia', { metodo: 'POST', corpo: { acao: 'playpause' }, ...auth(leitor) })).status, 403);
assert.equal((await chamar('/api/volume', { metodo: 'POST', corpo: { valor: 10 }, ...auth(leitor) })).status, 403);
assert.equal((await chamar('/api/outlook', { metodo: 'POST', corpo: {}, ...auth(leitor) })).status, 403);
{
  const st = JSON.parse((await chamar('/api/v1/status', auth(leitor))).texto);
  assert.equal(st.ok, true);
  assert.deepEqual(st.dados.permissoes, ['ler']);
}

// permissões inventadas no pedido de aprovação não valem
const esperto = await parearAprovado(s, chamar, 'Escopo inventado', ['ler', 'admin', 'root', '__proto__']);
assert.deepEqual(JSON.parse((await chamar('/api/v1/dispositivo', auth(esperto))).texto).dados.escopos, ['ler']);

// entradas malformadas, grandes ou perigosas
const dono = auth(comum);
assert.equal((await chamar('/api/atalho', { metodo: 'POST', bruto: '{nao-e-json', ...dono })).status, 400);
assert.equal((await chamar('/api/atalho', { metodo: 'POST', bruto: 'x'.repeat(5000), ...dono })).status, 413, 'corpo grande demais');
assert.equal((await chamar('/api/atalho', { metodo: 'POST', corpo: { id: { $ne: 1 } }, ...dono })).status, 400);
assert.equal((await chamar('/api/atalho', { metodo: 'POST', corpo: { id: 'nao-existe' }, ...dono })).status, 404, 'atalho fora da lista');
assert.equal((await chamar('/api/atalho', { metodo: 'POST', corpo: { id: "x'; DROP TABLE aparelhos;--" }, ...dono })).status, 404);
assert.equal((await chamar('/api/midia', { metodo: 'POST', corpo: { acao: 'formatar' }, ...dono })).status, 400, 'ação fora da lista');
assert.equal((await chamar('/api/midia', { metodo: 'POST', corpo: { acao: ['playpause'] }, ...dono })).status, 400);
assert.equal((await chamar('/api/volume', { metodo: 'POST', corpo: { valor: '50; calc.exe' }, ...dono })).status, 400);
assert.equal((await chamar('/api/volume', { metodo: 'POST', corpo: { valor: 50.5 }, ...dono })).status, 400);
assert.equal((await chamar('/api/volume', { metodo: 'POST', corpo: { valor: -1 }, ...dono })).status, 400);
for (const corpo of [{ app: 'spotify; calc', valor: 50 }, { app: '*', valor: 50 }, { app: '..\\x', valor: 50 }, { app: 'spotify', valor: 101 }, { app: 'spotify', valor: '50' }, { app: 'a'.repeat(41), valor: 5 }, { app: ['spotify'], valor: 5 }, {}]) {
  assert.equal((await chamar('/api/mixer', { metodo: 'POST', corpo, ...dono })).status, 400, `mixer ${JSON.stringify(corpo)}`);
}
assert.equal((await chamar('/api/mixer', { metodo: 'POST', corpo: { app: 'spotify', valor: 40 }, ...auth(leitor) })).status, 403, 'mixer exige permissão de mídia');
assert.equal((await chamar('/api/mixer', { metodo: 'POST', corpo: { app: 'spotify', valor: 40 } })).status, 401);
assert.ok([200, 500].includes((await chamar('/api/mixer', { metodo: 'POST', corpo: { app: 'spotify', valor: 40 }, ...dono })).status), 'pedido válido chega ao helper');
assert.equal((await chamar('/api/midia', { metodo: 'POST', corpo: { acao: 'avancar99' }, ...dono })).status, 400);
assert.equal((await chamar('/api/atalho', { metodo: 'POST', bruto: JSON.stringify({ id: 'print' }), headers: { ...dono.headers, 'content-type': 'text/plain' } })).status, 403, 'só JSON');
assert.equal((await chamar('/api/atalho', { metodo: 'POST', corpo: { id: 'print' }, headers: { ...dono.headers, origin: 'https://outro.example' } })).status, 403, 'origem de outro site');
assert.equal((await chamar('/api/status' + '?a=' + 'x'.repeat(400), dono)).status, 414, 'endereço longo');
assert.equal((await chamar('/../../etc/passwd')).status, 404, 'sem caminho de arquivo');
assert.equal((await chamar('/%2e%2e/%2e%2e/etc/passwd')).status, 404);
assert.equal((await chamar('/api/status', { metodo: 'DELETE', ...dono })).status, 404, 'método inesperado');
assert.equal((await chamar('/api/status', { headers: { ...dono.headers, host: 'evil.example' } })).status, 403, 'Host de fora');

// passos de atalho: só tipos e formatos conhecidos
assert.equal(passoValido({ tipo: 'tecla', teclas: ['win', 's'] }), true);
assert.equal(passoValido({ tipo: 'abrir', alvo: 'notepad.exe' }), true);
assert.equal(passoValido({ tipo: 'powershell', alvo: 'rm -rf' }), false, 'tipo fora da lista');
assert.equal(passoValido({ tipo: 'abrir', alvo: 'a\nb' }), false, 'quebra de linha');
assert.equal(passoValido({ tipo: 'abrir', alvo: 'x'.repeat(501) }), false);
assert.equal(passoValido({ tipo: 'abrir', args: 'texto' }), false);
assert.equal(passoValido({ tipo: 'tecla', teclas: [] }), false);
assert.equal(passoValido(null), false);

// injeção de SQL em nome do aparelho: guardado como texto, o banco continua inteiro
const sujo = await parearAprovado(s, chamar, "x'); DROP TABLE aparelhos;--");
assert.equal((await chamar('/api/status', auth(sujo))).status, 200);
assert.ok(s.aparelhos().some((a) => a.nome.startsWith("x'); DROP TABLE")), 'nome guardado como texto');
assert.ok(s.aparelhos().length >= 4, 'tabela intacta');
s.auditar('teste', "'); DELETE FROM auditoria;--");
assert.ok(s.atividade(5).some((l) => l.detalhe?.includes('DELETE FROM')), 'detalhe guardado como texto');

// pareamento: aprovação, recusa, expiração e segredo da espera
{
  const { codigo } = s.novoCodigo();
  const r = await chamar('/api/parear', { metodo: 'POST', corpo: { codigo, nome: 'Recusado', tipo: 'web' } });
  assert.equal(r.status, 202);
  const { espera } = JSON.parse(r.texto);
  assert.equal((await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera: 'f'.repeat(32) } })).status, 404, 'segredo da espera errado');
  assert.equal((await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera: { $gt: '' } } })).status, 404);
  assert.equal(s.recusar(s.pendente().id), true);
  const f = await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera } });
  assert.equal(f.status, 403);
  assert.equal(f.headers['set-cookie'], undefined, 'recusado não ganha token');
  assert.equal(s.pendente(), null);
}
{
  // com um pedido aguardando, um segundo não entra
  const { codigo } = s.novoCodigo();
  assert.equal((await chamar('/api/parear', { metodo: 'POST', corpo: { codigo, nome: 'Primeiro' } })).status, 202);
  const { codigo: c2 } = s.novoCodigo();
  assert.equal((await chamar('/api/parear', { metodo: 'POST', corpo: { codigo: c2, nome: 'Segundo' } })).status, 429);
  assert.equal(s.pendente().nome, 'Primeiro');
  s.recusar(s.pendente().id);
}
{
  // nome com caracteres de controle e muito longo é limpo
  const { codigo } = s.novoCodigo();
  const r = await chamar('/api/parear', { metodo: 'POST', corpo: { codigo, nome: `A\u0000B\n${'z'.repeat(100)}`, tipo: 'qualquer' } });
  assert.equal(r.status, 202);
  const p = s.pendente();
  assert.ok(p.nome.length <= 40 && !/[\u0000-\u001f]/.test(p.nome));
  assert.equal(p.tipo, 'web', 'tipo desconhecido vira web');
  s.recusar(p.id);
}

// revogação: o token para de valer na hora e o WebSocket cai
const alvo = await parearAprovado(s, chamar, 'Será revogado');
assert.equal((await chamar('/api/status', auth(alvo))).status, 200);
const idAlvo = s.aparelhos().find((a) => a.nome === 'Será revogado').id;
assert.equal(s.revogarAparelho("x'; --"), false, 'id inválido');
assert.equal(s.revogarAparelho(idAlvo), true);
assert.equal((await chamar('/api/status', auth(alvo))).status, 401, 'token revogado');
assert.equal((await chamar('/api/status', { headers: { cookie: alvo.cookie } })).status, 401);
assert.equal((await chamar('/api/status', auth(comum))).status, 200, 'os outros seguem');

// token vencido (90 dias): o servidor recusa mesmo com o cookie ainda no celular
{
  const velho = await parearAprovado(s, chamar, 'Vai vencer');
  const db = new DatabaseSync(path.join(pasta, 'deck.db'));
  db.prepare('UPDATE aparelhos SET expira = ? WHERE nome = ?').run(Date.now() - 1000, 'Vai vencer');
  db.close();
  assert.equal((await chamar('/api/status', auth(velho))).status, 401, 'token vencido');
}

// WebSocket
const abrirWs = (headers = {}, host = `localhost:${porta}`) => new Promise((ok) => {
  const ws = new WebSocket(`wss://127.0.0.1:${porta}/api/v1/ws`, { rejectUnauthorized: false, headers: { host, ...headers } });
  ws.on('open', () => ok({ ws, status: 101 }));
  ws.on('unexpected-response', (_q, res) => { res.resume(); ok({ ws, status: res.statusCode }); });
  ws.on('error', () => {});
});
assert.equal((await abrirWs()).status, 401, 'WebSocket sem token');
assert.equal((await abrirWs({ authorization: `Bearer ${'0'.repeat(64)}` })).status, 401, 'WebSocket com token falso');
assert.equal((await abrirWs({ authorization: `Bearer ${alvo.token}` })).status, 401, 'WebSocket com token revogado');
assert.equal((await abrirWs({ cookie: comum.cookie, origin: 'https://outro.example' })).status, 403, 'WebSocket de outra origem');
assert.equal((await abrirWs({ cookie: comum.cookie }, 'evil.example')).status, 403, 'WebSocket com Host de fora');
{
  const w = await abrirWs({ cookie: comum.cookie, origin: `https://localhost:${porta}` });
  assert.equal(w.status, 101, 'WebSocket autorizado');
  const msgs = [];
  w.ws.on('message', (m) => msgs.push(JSON.parse(String(m))));
  await new Promise((ok) => setTimeout(ok, 400));
  assert.equal(msgs[0].tipo, 'status');
  assert.ok(Array.isArray(msgs[0].dados.permissoes));
  w.ws.send('{"tipo":"ping"}');
  await new Promise((ok) => setTimeout(ok, 300));
  assert.ok(msgs.some((m) => m.tipo === 'pong'), 'ping responde pong');
  // mensagens inválidas derrubam a conexão
  const fechou = new Promise((ok) => w.ws.on('close', (c) => ok(c)));
  w.ws.send('{"tipo":"formatar"}'); w.ws.send('lixo'); w.ws.send('{"tipo":"ping","x":1}');
  assert.equal(await fechou, 1008, 'mensagens inválidas fecham');
}
{
  // mensagem grande demais fecha (limite de 1 KB)
  const w = await abrirWs({ cookie: comum.cookie });
  const fechou = new Promise((ok) => w.ws.on('close', (c) => ok(c)));
  w.ws.send('x'.repeat(5000));
  assert.equal(await fechou, 1009, 'mensagem grande fecha');
}
{
  // revogar fecha o WebSocket aberto
  const outro = await parearAprovado(s, chamar, 'WebSocket revogado');
  const w = await abrirWs({ cookie: outro.cookie });
  assert.equal(w.status, 101);
  const fechou = new Promise((ok) => w.ws.on('close', (c) => ok(c)));
  s.revogarAparelho(s.aparelhos().find((a) => a.nome === 'WebSocket revogado').id);
  assert.equal(await fechou, 1008, 'revogar derruba o canal');
}

// registro de atividade: tem os eventos e nunca guarda segredos
{
  const eventos = new Set(s.atividade(200).map((l) => l.evento));
  for (const e of ['pareamento_codigo', 'pareamento_pedido', 'pareamento_aprovado', 'pareamento_recusado', 'auth_falha', 'escopo_negado', 'revogar', 'pedido_invalido', 'ws_recusado']) {
    assert.ok(eventos.has(e), `registro tem ${e}`);
  }
  const tudo = JSON.stringify(s.atividade(200));
  for (const a of [comum, leitor, esperto, alvo, sujo]) {
    assert.ok(!tudo.includes(a.token), 'token nunca vai para o registro');
    assert.ok(!tudo.includes(a.cookie.split('=')[1]));
    assert.ok(!tudo.includes(a.espera), 'segredo de espera nunca vai para o registro');
  }
  assert.ok(!/\b\d{8}\b/.test(tudo.replace(/\d{9,}/g, '')), 'código de pareamento nunca vai para o registro');
  // o arquivo do banco guarda só o hash do token, nunca o token
  const bruto = Buffer.concat(['deck.db', 'deck.db-wal'].map((n) => (fs.existsSync(path.join(pasta, n)) ? fs.readFileSync(path.join(pasta, n)) : Buffer.alloc(0))));
  assert.ok(!bruto.includes(Buffer.from(comum.token)), 'token em texto puro não está no banco');
  assert.ok(bruto.includes(Buffer.from(crypto.createHash('sha256').update(comum.token).digest('hex'))), 'só o hash está');
}

// backup e restauração
{
  const nome = s.backupFazer();
  assert.match(String(nome.arquivo ?? nome), /^deck-\d{8}-\d{6}(_\d{1,3})?\.db$/);
  assert.ok(s.backupListar().length >= 1);
  assert.equal(s.backupRestaurar('../../etc/passwd'), false, 'nome fora do padrão é recusado');
  assert.equal(s.backupRestaurar('deck-20200101-000000.db'), false, 'backup inexistente');
  const antes = s.aparelhos().length;
  s.revogar();
  assert.equal(s.aparelhos().length, 0);
  assert.equal((await chamar('/api/status', auth(comum))).status, 401, 'revogar tudo');
  assert.equal(s.backupRestaurar(String(nome.arquivo ?? nome)), true);
  assert.equal(s.aparelhos().length, antes, 'restaurar traz os aparelhos de volta');
}
s.fechar();

// ---------------------------------------------------------------------------------------------
// 2. Limites e bloqueio (servidor separado, com limites baixos)
// ---------------------------------------------------------------------------------------------
{
  const p2 = novaPasta();
  const porta2 = 4643;
  const s2 = await iniciarServidor({ pasta: p2, porta: porta2, portaBusca: 4644, limites: { comando: [2, 0.001], falhasMax: 3, falhasCodigoMax: 4, pareamento: [6, 0.001] } });
  const c2 = cliente(porta2);

  // excesso de comandos: 429 com Retry-After
  const a = await parearAprovado(s2, c2, 'Apertador');
  const h = { headers: { authorization: `Bearer ${a.token}` } };
  assert.equal((await c2('/api/midia', { metodo: 'POST', corpo: { acao: 'formatar' }, ...h })).status, 400);
  assert.equal((await c2('/api/midia', { metodo: 'POST', corpo: { acao: 'formatar' }, ...h })).status, 400);
  const lim = await c2('/api/midia', { metodo: 'POST', corpo: { acao: 'formatar' }, ...h });
  assert.equal(lim.status, 429, 'excesso de comandos');
  assert.ok(Number(lim.headers['retry-after']) >= 1);
  assert.equal((await c2('/api/status', h)).status, 200, 'leitura não é afetada pelo balde de comandos');

  // tentativas de adivinhar token bloqueiam o IP (inclusive para quem tem token válido)
  for (let i = 0; i < 3; i += 1) assert.equal((await c2('/api/status', { headers: { authorization: `Bearer ${crypto.randomBytes(32).toString('hex')}` } })).status, 401);
  assert.equal((await c2('/api/status', h)).status, 429, 'IP bloqueado depois de 3 chutes');
  assert.equal((await c2('/')).status, 429, 'bloqueio vale para tudo');
  assert.ok(s2.resumoSeguranca().bloqueados.length >= 1);
  assert.ok(s2.atividade(50).some((l) => l.evento === 'ip_bloqueado'));
  s2.fechar();
}
{
  // força bruta no código de 8 dígitos: cada código tem 5 chutes; vários códigos seguidos bloqueiam o IP
  const p3 = novaPasta();
  const porta3 = 4743;
  const s3 = await iniciarServidor({ pasta: p3, porta: porta3, portaBusca: 4744, limites: { falhasCodigoMax: 6, pareamento: [100, 10] } });
  const c3 = cliente(porta3);
  const errar = async (cod) => (await c3('/api/parear', { metodo: 'POST', corpo: { codigo: cod, nome: 'x' } })).status;
  let { codigo } = s3.novoCodigo();
  const ruim = (c) => (c === '11111111' ? '22222222' : '11111111');
  for (let i = 0; i < 4; i += 1) assert.equal(await errar(ruim(codigo)), 401);
  assert.equal(await errar(ruim(codigo)), 429, 'o quinto erro invalida o código');
  assert.equal(await errar(codigo), 410, 'mesmo o código certo morreu');
  assert.equal(s3.codigoAtual(), null);
  ({ codigo } = s3.novoCodigo());
  assert.equal(await errar(ruim(codigo)), 401); // 6º erro seguido do mesmo IP: bloqueia
  assert.equal(await errar(codigo), 429, 'IP bloqueado, nem o código certo passa');
  assert.equal(s3.pendente(), null, 'ninguém ficou pendente');
  s3.fechar();
}
{
  // balde de fichas e bloqueio, na unidade
  const l = criarLimitador({ capacidade: 3, porSegundo: 1 });
  const t0 = 1_000_000;
  assert.ok(l.tentar('a', t0).ok && l.tentar('a', t0).ok && l.tentar('a', t0).ok);
  assert.equal(l.tentar('a', t0).ok, false);
  assert.ok(l.tentar('b', t0).ok, 'cada chave tem seu balde');
  assert.ok(l.tentar('a', t0 + 2000).ok, 'recarrega com o tempo');
  const b = criarBloqueio({ maximo: 2, janelaMs: 1000, bloqueioMs: 5000 });
  assert.equal(b.falha('1.1.1.1', t0), false);
  assert.equal(b.falha('1.1.1.1', t0 + 10), true);
  assert.ok(b.restante('1.1.1.1', t0 + 100) > 0);
  assert.equal(b.restante('1.1.1.1', t0 + 6000), 0, 'o bloqueio acaba');
  assert.equal(b.falha('2.2.2.2', t0), false);
  assert.equal(b.falha('2.2.2.2', t0 + 5000), false, 'falhas velhas não somam');
}

// ---------------------------------------------------------------------------------------------
// 3. Migração do aparelhos.json antigo
// ---------------------------------------------------------------------------------------------
{
  const p4 = novaPasta();
  const tokenAntigo = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(path.join(p4, 'aparelhos.json'), JSON.stringify([{ hash: crypto.createHash('sha256').update(tokenAntigo).digest('hex'), desde: '2026-01-01T00:00:00.000Z', ip: '192.168.0.10' }]));
  const porta4 = 4843;
  const s4 = await iniciarServidor({ pasta: p4, porta: porta4, portaBusca: 4844 });
  const c4 = cliente(porta4);
  assert.equal((await c4('/api/status', { headers: { cookie: `deck=${tokenAntigo}` } })).status, 200, 'quem já estava pareado continua pareado');
  assert.equal((await c4('/api/atalhos', { headers: { cookie: `deck=${tokenAntigo}` } })).status, 200, 'e mantém o que podia fazer');
  assert.ok(fs.existsSync(path.join(p4, 'aparelhos.json.migrado')) && !fs.existsSync(path.join(p4, 'aparelhos.json')));
  assert.equal(s4.aparelhos().length, 1);
  s4.fechar();
}

console.log('segurança: todos os testes passaram');
process.exit(0);
