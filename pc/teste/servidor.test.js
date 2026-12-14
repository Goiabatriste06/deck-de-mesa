import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import dgram from 'node:dgram';
import { spawn } from 'node:child_process';
import { lerBluetoothAgora, diagnosticarBluetooth } from '../servidor/bluetooth.js';
import { lerNotificacoes } from '../servidor/emails.js';
import { iniciarServidor } from '../servidor/server.js';
import { pedir } from '../servidor/controle.js';
import { validarPainel, validarPersonalizado, PADRAO, PERSONALIZADO_PADRAO, FONTES } from '../servidor/painel.js';
import '../servidor/public/tema.js';

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-'));
const porta = 4443;
const s = await iniciarServidor({ pasta, porta, portaBusca: 4444, limites: { pareamento: [60, 10] } });
const origem = `https://localhost:${porta}`;

function chamar(rota, { metodo = 'GET', corpo, headers = {} } = {}) {
  return new Promise((ok, falha) => {
    const req = https.request({
      host: '127.0.0.1', port: porta, path: rota, method: metodo, rejectUnauthorized: false,
      headers: { host: `localhost:${porta}`, ...(corpo ? { 'content-type': 'application/json', origin: origem } : {}), ...headers },
    }, (res) => {
      let t = '';
      res.on('data', (d) => { t += d; });
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, texto: t }));
    });
    req.on('error', falha);
    req.end(corpo ? JSON.stringify(corpo) : undefined);
  });
}
const parear = (codigo, headers, extra = {}) => chamar('/api/parear', { metodo: 'POST', corpo: { codigo, ...extra }, headers });
// pareia de ponta a ponta: código certo → pedido → dono aprova no PC → aparelho busca o token
async function parearAprovado(nome = 'Celular de teste', escopos) {
  const { codigo } = s.novoCodigo();
  const r = await parear(codigo, undefined, { nome, tipo: 'android' });
  assert.equal(r.status, 202);
  const { espera } = JSON.parse(r.texto);
  const p = s.pendente();
  assert.equal(p.nome, nome);
  assert.equal(s.aprovar(p.id, escopos), true);
  const f = await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera } });
  assert.equal(f.status, 200);
  return { cookie: f.headers['set-cookie'][0].split(';')[0], token: JSON.parse(f.texto).token };
}

assert.equal((await chamar('/')).status, 200);
assert.equal((await chamar('/api/status')).status, 401);
assert.equal((await chamar('/api/outlook', { metodo: 'POST', corpo: {} })).status, 401, 'sem parear não abre nada');
for (const [f, tipo] of [['/icones/mouse.png', 'image/png'], ['/icones/teclado.svg', 'image/svg+xml']]) assert.equal((await chamar(f)).headers['content-type'], tipo);
for (const f of ['/fontes/geist-300.woff2', '/fontes/geist-500.woff2']) assert.equal((await chamar(f)).headers['content-type'], 'font/woff2');
assert.equal((await parear('00000000')).status, 410, 'sem código gerado ninguém pareia');

const { codigo } = s.novoCodigo();
const errado = codigo === '11111111' ? '22222222' : '11111111';
assert.equal((await parear(codigo, { origin: 'https://outro.example' })).status, 403);
assert.equal((await parear(errado)).status, 401);
const r = await parear(codigo, undefined, { nome: 'Redmi de teste', tipo: 'android' });
assert.equal(r.status, 202, 'código certo ainda não dá acesso: espera o dono aprovar');
assert.equal(r.headers['set-cookie'], undefined);
const { espera } = JSON.parse(r.texto);
assert.equal((await parear(codigo)).status, 410, 'código só serve uma vez');
assert.equal((await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera } })).status, 200, 'aguardando');
assert.equal(JSON.parse((await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera } })).texto).estado, 'aguardando');
assert.equal((await chamar('/api/status')).status, 401, 'sem aprovação, sem acesso');
const pend = s.pendente();
assert.equal(pend.nome, 'Redmi de teste');
assert.equal(s.aprovar('naoexiste'), false);
assert.equal(s.aprovar(pend.id), true);
const fim = await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera } });
assert.equal(fim.status, 200);
const cookie = fim.headers['set-cookie'][0].split(';')[0];
assert.equal((await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera } })).status, 404, 'o token sai uma vez só');

assert.equal((await chamar('/api/status', { headers: { cookie } })).status, 200);
assert.equal((await chamar('/api/status', { headers: { cookie, host: 'outro.example' } })).status, 403);
const lista = await chamar('/api/atalhos', { headers: { cookie } });
assert.equal(JSON.parse(lista.texto).length, 16);
assert.ok(Array.isArray(JSON.parse((await chamar('/api/status', { headers: { cookie } })).texto).bluetooth));
assert.equal(JSON.parse(lista.texto).find((a) => a.id === 'bug').nome, 'Obsidian');
assert.ok(!/alvo|teclas|passos/.test(lista.texto), 'comandos não vão para o celular');
assert.equal(JSON.parse((await chamar('/api/status', { headers: { cookie } })).texto).emails.lista.length >= 0, true);
assert.equal(s.definirLocal({ nome: 'x', lat: 999, lon: 0 }), false, 'coordenada inválida é recusada');
assert.equal(s.definirLocal({ nome: 'Curitiba, PR', lat: -25.43, lon: -49.27 }), true);
assert.equal(JSON.parse(fs.readFileSync(path.join(pasta, 'config.json'), 'utf8')).local.nome, 'Curitiba, PR');
s.definirModoEmails('qualquer');
assert.equal(s.emails().modo, 'completo', 'modo inválido é ignorado');
s.definirModoEmails('desligado');
assert.equal(JSON.parse((await chamar('/api/status', { headers: { cookie } })).texto).emails.estado, 'desligado');
assert.equal((await chamar('/api/volume', { metodo: 'POST', corpo: { valor: 900 }, headers: { cookie } })).status, 400);

s.novoCodigo();
const certo = s.codigoAtual().codigo;
const ruim = certo === '11111111' ? '22222222' : '11111111';
for (let i = 0; i < 4; i += 1) assert.equal((await parear(ruim)).status, 401);
assert.equal((await parear(ruim)).status, 429);
assert.equal((await parear(certo)).status, 410, 'bloqueado depois de 5 erros');

const resposta = await new Promise((ok, falha) => {
  const u = dgram.createSocket('udp4');
  const prazo = setTimeout(() => falha(new Error('busca sem resposta')), 3000);
  u.on('message', (m) => { clearTimeout(prazo); u.close(); ok(m.toString()); });
  u.send('DECKDEMESA?', 4444, '127.0.0.1');
});
assert.equal(resposta, `DECKDEMESA ${porta} ${s.fingerprint}`);

// tema e blocos do painel
assert.ok(validarPainel(PADRAO), 'o padrão é válido');
const com = (f) => { const c = structuredClone(PADRAO); f(c); return validarPainel(c); };
assert.equal(com((c) => { c.tema = 'inexistente'; }), null, 'tema desconhecido');
assert.equal(com((c) => { c.blocos.cpu.x = 11; c.blocos.cpu.w = 3; }), null, 'fora da grade');
assert.equal(com((c) => { c.blocos.cpu.x = 0; c.blocos.cpu.y = 2; }), null, 'sobreposição');
assert.equal(com((c) => { c.blocos.cpu.w = 1.5; }), null, 'só números inteiros');
assert.equal(com((c) => { delete c.blocos.rede; }), null, 'faltou um bloco');
assert.ok(com((c) => { c.blocos.cpu.on = false; c.blocos.gpu.x = 0; c.blocos.gpu.w = 6; c.tema = 'neon'; }), 'bloco escondido libera espaço');
assert.equal(s.definirPainel({ tema: 'x' }), false);
assert.equal(s.definirPainel({ ...PADRAO, tema: 'entardecer' }), true);
assert.equal(JSON.parse((await chamar('/api/status', { headers: { cookie } })).texto).painel.tema, 'entardecer');
assert.equal(JSON.parse(fs.readFileSync(path.join(pasta, 'config.json'), 'utf8')).painel.tema, 'entardecer');
for (const f of ['/fontes/outfit-300.woff2', '/fontes/space-grotesk-600.woff2']) assert.equal((await chamar(f)).headers['content-type'], 'font/woff2');

// tema personalizado: só cores #RRGGBB, fonte da lista, cantos de 0 a 200
const pers = (f) => { const c = structuredClone(PERSONALIZADO_PADRAO); f(c); return validarPersonalizado(c); };
assert.ok(validarPersonalizado(PERSONALIZADO_PADRAO), 'o tema próprio padrão é válido');
assert.equal(pers((c) => { c.cores.fundo = 'red'; }), null, 'nome de cor não vale');
assert.equal(pers((c) => { c.cores.texto = '#FFF'; }), null, 'só 6 dígitos');
assert.equal(pers((c) => { c.cores.bloco = 'url(http://x)'; }), null, 'nada de CSS solto');
assert.equal(pers((c) => { c.cores.destaque = '#12345G'; }), null, 'hex inválido');
assert.equal(pers((c) => { c.fonte = 'Comic Sans'; }), null, 'fonte fora da lista');
assert.equal(pers((c) => { c.raio = 201; }), null, 'cantos acima do limite');
assert.equal(pers((c) => { c.raio = 10.5; }), null, 'cantos inteiros');
assert.equal(pers((c) => { c.fundo2 = 'x'; }), null, 'degradê inválido');
assert.equal(pers((c) => { c.fundo2 = '#aabbcc'; }).fundo2, '#AABBCC', 'degradê normalizado');
assert.equal(pers((c) => { c.cores.fundo = '#abcdef'; }).cores.fundo, '#ABCDEF');
assert.equal(com((c) => { c.tema = 'personalizado'; }), null, 'tema personalizado exige as cores');
assert.equal(com((c) => { c.personalizado = { cores: {} }; }), null, 'personalizado quebrado derruba o painel');
assert.equal(com((c) => { c.tema = 'personalizado'; c.personalizado = structuredClone(PERSONALIZADO_PADRAO); }).tema, 'personalizado');
assert.equal(com((c) => { c.personalizado = structuredClone(PERSONALIZADO_PADRAO); }).tema, 'grafite', 'guarda o tema próprio mesmo usando outro');
assert.equal(s.definirPainel({ ...PADRAO, tema: 'personalizado', personalizado: { ...PERSONALIZADO_PADRAO, fonte: 'inter', raio: 60 } }), true);
{
  const st = JSON.parse((await chamar('/api/status', { headers: { cookie } })).texto).painel;
  assert.equal(st.tema, 'personalizado');
  assert.equal(st.personalizado.raio, 60);
  assert.equal(JSON.parse(fs.readFileSync(path.join(pasta, 'config.json'), 'utf8')).painel.personalizado.fonte, 'inter');
}
// as cores derivadas são sempre #RRGGBB válidas e a fonte vem da lista
const v = globalThis.TemaDeck.derivar(PERSONALIZADO_PADRAO, FONTES);
for (const k of ['--noite', '--bloco', '--elevado', '--linha', '--texto', '--fraco', '--sinal', '--alerta', '--aviso', '--ok']) assert.match(v[k], /^#[0-9A-F]{6}$/, k);
assert.equal(v['--rf'], '1');
assert.match(globalThis.TemaDeck.derivar({ ...PERSONALIZADO_PADRAO, fundo2: '#223344' }, FONTES)['--fundo'], /^linear-gradient\(165deg, #101820 0%, #223344 100%\)$/);
assert.ok(globalThis.TemaDeck.avaliar({ ...PERSONALIZADO_PADRAO, cores: { ...PERSONALIZADO_PADRAO.cores, texto: '#1A2632' } }).texto < 1.1, 'texto igual ao bloco acusa contraste ruim');
assert.ok(globalThis.TemaDeck.avaliar(PERSONALIZADO_PADRAO).texto > 7);
// a lista de fontes do celular é a mesma do app do PC
{
  const fonteApp = fs.readFileSync(fileURLToPath(new URL('../servidor/public/app.js', import.meta.url)), 'utf8');
  for (const f of FONTES) assert.ok(fonteApp.includes(`id: '${f.id}', css: ${JSON.stringify(f.css).replace(/^"|"$/g, '').includes("'") ? '"' + f.css + '"' : "'" + f.css + "'"}`), `fonte ${f.id} igual no celular`);
}
for (const f of ['inter-400', 'inter-600', 'jetbrains-mono-500', 'playfair-display-600', 'bebas-neue-400']) assert.equal((await chamar(`/fontes/${f}.woff2`)).headers['content-type'], 'font/woff2', f);
assert.equal((await chamar('/fontes/bebas-neue-600.woff2')).status, 404, 'só existe o que está empacotado');
assert.equal((await chamar('/tema.js')).headers['content-type'], 'text/javascript; charset=utf-8');
s.restaurarPainel();
assert.equal(s.painel().tema, 'grafite');
assert.equal(s.painel().personalizado.raio, 60, 'voltar ao padrão guarda o tema próprio');

// espelho de janela: só com cookie, só quando ligado, só JPEG
assert.equal((await chamar('/api/espelho')).status, 401, 'espelho exige pareamento');
assert.equal((await chamar('/api/espelho/quadro')).status, 401, 'quadro exige pareamento');
assert.equal((await chamar('/api/espelho/quadro', { headers: { cookie } })).status, 403, 'aparelho novo não vê a tela sem permissão de espelho');
assert.equal((await chamar('/api/espelho', { headers: { cookie } })).status, 403);
const cookieE = (await parearAprovado('Celular do espelho', ['ler', 'espelho'])).cookie;
assert.equal((await chamar('/api/espelho/quadro', { headers: { cookie: cookieE } })).status, 404, 'quadro desligado');
assert.equal((await chamar('/api/espelho', { headers: { cookie: cookieE } })).status, 404, 'desligado não transmite');
s.espelho.iniciar();
assert.equal(s.espelho.quadro(Buffer.from('não é imagem')), false, 'só JPEG entra');
assert.equal((await chamar('/api/espelho/quadro', { headers: { cookie: cookieE } })).status, 204, 'ligado e sem quadro ainda');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
s.espelho.quadro(jpeg);
{
  const r = await chamar('/api/espelho/quadro', { headers: { cookie: cookieE } });
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-type'], 'image/jpeg');
  assert.equal(r.headers['cache-control'], 'no-store');
}
const trecho = await new Promise((ok, falha) => {
  const req = https.request({ host: '127.0.0.1', port: porta, path: '/api/espelho', rejectUnauthorized: false, headers: { host: `localhost:${porta}`, cookie: cookieE } }, (res) => {
    assert.match(res.headers['content-type'], /multipart\/x-mixed-replace/);
    res.once('data', (d) => { req.destroy(); ok(d); });
  });
  req.on('error', (e) => { if (e.code !== 'ECONNRESET') falha(e); });
  req.end();
  setTimeout(() => s.espelho.quadro(jpeg), 200);
  setTimeout(() => falha(new Error('espelho sem quadro')), 3000);
});
assert.ok(trecho.includes('image/jpeg'));
assert.equal(JSON.parse((await chamar('/api/status', { headers: { cookie: cookieE } })).texto).espelho.ativo, true);
s.espelho.parar();
assert.equal((await chamar('/api/espelho', { headers: { cookie: cookieE } })).status, 404);

s.revogar();
assert.equal((await chamar('/api/status', { headers: { cookie } })).status, 401);

// No Windows de verdade: o ajudante do PowerShell precisa compilar e responder.
if (process.platform === 'win32') {
  const estado = await pedir({ c: 'estado' });
  assert.equal(estado.ok, true, estado.erro);
  const capa = await pedir({ c: 'capa' });
  assert.equal(capa.ok, true, capa.erro);
  const jogos = await pedir({ c: 'jogo' });
  assert.equal(jogos.ok, true, jogos.erro);
  assert.ok('jogo' in jogos, 'o helper informa o jogo atual (ou nenhum)');
  const mix = await pedir({ c: 'mixer' });
  assert.equal(mix.ok, true, mix.erro);
  assert.ok(Array.isArray(mix.mixer), 'mixer devolve uma lista');
  assert.equal((await pedir({ c: 'mixerdef', app: 'programa-que-nao-existe', valor: 10 })).ok, false);
  const fechar = await pedir({ c: 'fecharjogo' });
  if (jogos.jogo === null) { assert.equal(fechar.ok, false); assert.match(fechar.erro, /Nenhum jogo/); }
  console.log('ajudante do Windows respondeu:', JSON.stringify(estado));

  // caminho real do e-mail: o Windows mostra a notificação de teste e o app consegue lê-la
  const teste = await s.testarEmail();
  assert.equal(teste.ok, true, teste.erro);
  const banco = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Notifications', 'wpndatabase.db');
  let achado = null;
  for (let i = 0; i < 20 && !achado; i += 1) {
    await new Promise((ok) => setTimeout(ok, 1000));
    achado = lerNotificacoes(banco).find((e) => e.de === 'Deck de Mesa');
  }
  assert.ok(achado, 'a notificação de teste não foi encontrada');
  console.log('notificação de teste lida:', achado.assunto);

  // o leitor de bateria Bluetooth precisa rodar e devolver uma lista válida (o runner não tem aparelhos)
  const bt = await lerBluetoothAgora();
  assert.ok(Array.isArray(bt), 'bluetooth.ps1 não devolveu uma lista');
  console.log('bluetooth no Windows:', JSON.stringify(bt));
  const diag = await diagnosticarBluetooth();
  assert.ok(Array.isArray(diag), 'bluetooth-diag.ps1 não devolveu uma lista');
  console.log('diagnóstico bluetooth no Windows:', JSON.stringify(diag));

  // o leitor do Outlook clássico precisa rodar mesmo sem Outlook instalado
  const script = fs.readFileSync(new URL('../servidor/outlook.ps1', import.meta.url), 'utf8');
  const primeira = await new Promise((ok, falha) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
    const prazo = setTimeout(() => { ps.kill(); falha(new Error('outlook.ps1 sem resposta')); }, 20000);
    ps.stdout.once('data', (d) => { clearTimeout(prazo); ps.kill(); ok(JSON.parse(String(d))); });
  });
  assert.equal(primeira.ok, false);
}

console.log('todos os testes passaram');
process.exit(0);
