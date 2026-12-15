// Testes do gerenciador do Sunshine (com um Sunshine falso) e da rota /api/espelho/pin.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import { criarSunshine, pinValido } from '../servidor/sunshine.js';
import { iniciarServidor } from '../servidor/server.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const falso = path.join(aqui, 'falso', 'sunshine-falso.mjs');
const PORTA_FALSA = 47991;

for (const ok of ['0000', '1234', '9999']) assert.equal(pinValido(ok), true);
for (const ruim of ['123', '12345', 'abcd', '12 4', '', 1234, null, '１２３４', '12\n4']) assert.equal(pinValido(ruim), false, String(ruim));

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-sun-'));
const registro = path.join(pasta, 'registro.jsonl');
const sol = criarSunshine({ pasta, binario: process.execPath, portaWeb: PORTA_FALSA, argumentos: (conf) => [falso, conf, String(PORTA_FALSA), registro] });
assert.equal(sol.disponivel(), true);
assert.equal(sol.rodando(), false);
assert.deepEqual(await sol.enviarPin('1234'), { ok: false, erro: 'O espelho não está ligado no PC.' });

// sem binário: avisa em vez de quebrar
const sem = criarSunshine({ pasta: fs.mkdtempSync(path.join(os.tmpdir(), 'deck-sun-')), binario: path.join(pasta, 'nao-existe.exe') });
assert.equal(sem.disponivel(), false);
assert.equal(await sem.ligar(), false);
assert.match(sem.erro(), /não veio junto/);

assert.equal(await sol.ligar(), true, 'liga e configura o acesso sozinho');
assert.equal(sol.rodando(), true);
const linhas = fs.readFileSync(registro, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const conf = linhas[0].conf;
assert.match(conf, /origin_web_ui_allowed = pc/, 'painel só neste PC');
assert.match(conf, /upnp = disabled/);
assert.match(conf, /sunshine_name = Deck de Mesa/);
const cred = JSON.parse(fs.readFileSync(path.join(pasta, 'sunshine', 'deck-api.json'), 'utf8'));
assert.equal(cred.senha.length, 48, 'senha aleatória forte');
assert.ok(!conf.includes(cred.senha), 'a senha não vai no arquivo de configuração');

assert.deepEqual(await sol.enviarPin('1234', 'Redmi <script>'), { ok: true });
assert.equal((await sol.enviarPin('0000')).ok, false, 'PIN errado é recusado pelo Sunshine');
assert.equal((await sol.enviarPin('12a4')).ok, false);
const pins = fs.readFileSync(registro, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.pin).map((l) => l.pin);
assert.equal(pins[0].name, 'Redmi script', 'nome limpo, sem símbolos');
assert.equal((await sol.aparelhos())[0].nome, 'Celular');
assert.equal(await sol.desparearTodos(), true);

// ligar de novo não duplica; a senha continua a mesma depois de desligar/ligar
assert.equal(await sol.ligar(), true);
sol.desligar();
assert.equal(sol.rodando(), false);
await new Promise((r) => setTimeout(r, 300));
assert.equal(JSON.parse(fs.readFileSync(path.join(pasta, 'sunshine', 'deck-api.json'), 'utf8')).senha, cred.senha);

// ---- rota do servidor ----
const porta = 5043;
const s = await iniciarServidor({ pasta: fs.mkdtempSync(path.join(os.tmpdir(), 'deck-sunsrv-')), porta, portaBusca: 5044, limites: { pareamento: [100, 10], geralIp: [2000, 1000], geral: [500, 200], espera: [100, 10], pin: [7, 0.0001] } });
function chamar(rota, { corpo, bruto, headers = {} } = {}) {
  return new Promise((ok, falha) => {
    const dados = bruto ?? (corpo !== undefined ? JSON.stringify(corpo) : undefined);
    const req = https.request({ host: '127.0.0.1', port: porta, path: rota, method: 'POST', rejectUnauthorized: false,
      headers: { host: `localhost:${porta}`, 'content-type': 'application/json', origin: `https://localhost:${porta}`, ...headers } },
    (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, texto: t })); });
    req.on('error', falha); req.end(dados);
  });
}
async function parear(nome, escopos) {
  const { codigo } = s.novoCodigo();
  const r = await chamar('/api/parear', { corpo: { codigo, nome, tipo: 'android' } });
  const { espera } = JSON.parse(r.texto);
  assert.equal(s.aprovar(s.pendente().id, escopos), true);
  return { cookie: `deck=${JSON.parse((await chamar('/api/parear/estado', { corpo: { espera } })).texto).token}` };
}
const com = await parear('Com espelho', ['ler', 'espelho']);
const sem2 = await parear('Sem espelho', ['ler', 'midia']);
const pin = (a, corpo) => chamar('/api/espelho/pin', { corpo, headers: a ? { cookie: a.cookie } : {} });
assert.equal((await pin(null, { pin: '1234' })).status, 401);
assert.equal((await pin(sem2, { pin: '1234' })).status, 403);
assert.equal((await pin(com, { pin: '1234' })).status, 409, 'Sunshine não ligado');
const chamadas = [];
s.definirSunshine({ rodando: () => true, enviarPin: async (p, n) => { chamadas.push([p, n]); return { ok: p === '1234' }; } });
assert.equal((await pin(com, { pin: '12' })).status, 400);
assert.equal((await pin(com, { pin: '1234', extra: 1 })).status, 400);
assert.equal((await pin(com, {})).status, 400);
assert.equal(chamadas.length, 0, 'entrada ruim nunca chega ao Sunshine');
assert.equal((await chamar('/api/espelho/pin', { corpo: { pin: '1234' }, headers: { cookie: com.cookie, origin: 'https://ruim.example' } })).status, 403);
assert.equal((await pin(com, { pin: '1234' })).status, 200);
assert.deepEqual(chamadas[0], ['1234', 'Com espelho']);
assert.equal((await pin(com, { pin: '9999' })).status, 409);
assert.equal((await pin(com, { pin: '1234' })).status, 429, 'tentativas de PIN são limitadas');
const log = JSON.stringify(s.atividade(100));
assert.ok(log.includes('espelho_pin_ok') && log.includes('espelho_pin_falha'));
assert.ok(!log.includes('1234'), 'o PIN não vai para o registro');

s.fechar();
console.log('sunshine: todos os testes passaram');
process.exit(0);
