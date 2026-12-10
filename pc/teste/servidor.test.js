import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import dgram from 'node:dgram';
import { spawn } from 'node:child_process';
import { lerBluetoothAgora } from '../servidor/bluetooth.js';
import { lerNotificacoes } from '../servidor/emails.js';
import { iniciarServidor } from '../servidor/server.js';
import { pedir } from '../servidor/controle.js';
import { validarPainel, PADRAO } from '../servidor/painel.js';

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-'));
const porta = 4443;
const s = await iniciarServidor({ pasta, porta, portaBusca: 4444 });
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
const parear = (codigo, headers) => chamar('/api/parear', { metodo: 'POST', corpo: { codigo }, headers });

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
const r = await parear(codigo);
assert.equal(r.status, 200);
const cookie = r.headers['set-cookie'][0].split(';')[0];
assert.equal((await parear(codigo)).status, 410, 'código só serve uma vez');

assert.equal((await chamar('/api/status', { headers: { cookie } })).status, 200);
assert.equal((await chamar('/api/status', { headers: { cookie, host: 'outro.example' } })).status, 403);
const lista = await chamar('/api/atalhos', { headers: { cookie } });
assert.equal(JSON.parse(lista.texto).length, 12);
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
s.restaurarPainel();

// espelho de janela: só com cookie, só quando ligado, só JPEG
assert.equal((await chamar('/api/espelho')).status, 401, 'espelho exige pareamento');
assert.equal((await chamar('/api/espelho', { headers: { cookie } })).status, 404, 'desligado não transmite');
s.espelho.iniciar();
assert.equal(s.espelho.quadro(Buffer.from('não é imagem')), false, 'só JPEG entra');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const trecho = await new Promise((ok, falha) => {
  const req = https.request({ host: '127.0.0.1', port: porta, path: '/api/espelho', rejectUnauthorized: false, headers: { host: `localhost:${porta}`, cookie } }, (res) => {
    assert.match(res.headers['content-type'], /multipart\/x-mixed-replace/);
    res.once('data', (d) => { req.destroy(); ok(d); });
  });
  req.on('error', (e) => { if (e.code !== 'ECONNRESET') falha(e); });
  req.end();
  setTimeout(() => s.espelho.quadro(jpeg), 200);
  setTimeout(() => falha(new Error('espelho sem quadro')), 3000);
});
assert.ok(trecho.includes('image/jpeg'));
assert.equal(JSON.parse((await chamar('/api/status', { headers: { cookie } })).texto).espelho.ativo, true);
s.espelho.parar();
assert.equal((await chamar('/api/espelho', { headers: { cookie } })).status, 404);

s.revogar();
assert.equal((await chamar('/api/status', { headers: { cookie } })).status, 401);

// No Windows de verdade: o ajudante do PowerShell precisa compilar e responder.
if (process.platform === 'win32') {
  const estado = await pedir({ c: 'estado' });
  assert.equal(estado.ok, true, estado.erro);
  const capa = await pedir({ c: 'capa' });
  assert.equal(capa.ok, true, capa.erro);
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
