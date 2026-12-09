import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import dgram from 'node:dgram';
import { iniciarServidor } from '../servidor/server.js';
import { pedir } from '../servidor/controle.js';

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
assert.ok(!/alvo|teclas|passos/.test(lista.texto), 'comandos não vão para o celular');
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

s.revogar();
assert.equal((await chamar('/api/status', { headers: { cookie } })).status, 401);

// No Windows de verdade: o ajudante do PowerShell precisa compilar e responder.
if (process.platform === 'win32') {
  const estado = await pedir({ c: 'estado' });
  assert.equal(estado.ok, true, estado.erro);
  const capa = await pedir({ c: 'capa' });
  assert.equal(capa.ok, true, capa.erro);
  console.log('ajudante do Windows respondeu:', JSON.stringify(estado));
}

console.log('todos os testes passaram');
process.exit(0);
