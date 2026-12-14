// Testes do vídeo ao vivo (WebRTC): validação do SDP e segurança da rota /api/espelho/rtc.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { iniciarServidor } from '../servidor/server.js';
import { validarSdp, enderecoLocal, SDP_MAX } from '../servidor/sdp.js';

const FP = 'a=fingerprint:sha-256 ' + Array(32).fill('AB').join(':');
function sdp({ direcao = 'recvonly', midias = ['m=video 9 UDP/TLS/RTP/SAVPF 96 97'], candidatos = [] } = {}) {
  return ['v=0', 'o=- 4611 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0',
    ...midias, 'c=IN IP4 0.0.0.0', 'a=ice-ufrag:abcd', 'a=ice-pwd:' + 'x'.repeat(24), FP, 'a=setup:actpass', 'a=mid:0', `a=${direcao}`, 'a=rtcp-mux',
    'a=rtpmap:96 VP8/90000', ...candidatos].join('\r\n') + '\r\n';
}
const cand = (ip, tipo = 'host') => `a=candidate:1 1 udp 2113937151 ${ip} 5000 typ ${tipo} generation 0`;

// ---- unidade: endereços ----
for (const ip of ['192.168.0.5', '10.1.2.3', '172.16.0.1', '172.31.9.9', '100.64.0.1', '127.0.0.1', '169.254.1.1', '::1', 'fd12:3456::1', 'fe80::1', '::ffff:192.168.1.1']) assert.equal(enderecoLocal(ip), true, ip);
for (const ip of ['8.8.8.8', '100.128.0.1', '172.32.0.1', '172.15.0.1', '200.100.50.1', '2001:db8::1', '2804:14c::1', 'abc', '', '192.168.0.5.1']) assert.equal(enderecoLocal(ip), false, ip);

// ---- unidade: validação ----
const boa = validarSdp(sdp({ candidatos: [cand('192.168.0.10'), cand('8.8.8.8'), cand('2804:14c::1'), cand('abc123.local'), cand('192.168.0.11', 'srflx'), cand('10.0.0.2', 'relay')] }), 'oferta');
assert.equal(boa.ok, true);
assert.ok(boa.sdp.includes('192.168.0.10') && boa.sdp.includes('abc123.local'));
for (const fora of ['8.8.8.8', '2804:14c::1', 'srflx', 'relay']) assert.ok(!boa.sdp.includes(fora), `candidato ${fora} tem de sair`);
const recusa = (texto, tipo, motivo) => { const r = validarSdp(texto, tipo); assert.equal(r.ok, false, motivo); };
recusa(42, 'oferta', 'não-texto');
recusa('', 'oferta', 'vazio');
recusa('x'.repeat(SDP_MAX + 1), 'oferta', 'grande');
recusa(sdp().replace('v=0', 'v=1'), 'oferta', 'versão');
recusa(sdp({ midias: ['m=video 9 UDP/TLS/RTP/SAVPF 96', 'm=audio 9 UDP/TLS/RTP/SAVPF 111'] }), 'oferta', 'duas mídias');
recusa(sdp({ midias: ['m=audio 9 UDP/TLS/RTP/SAVPF 111'] }), 'oferta', 'só áudio');
recusa(sdp({ midias: ['m=application 9 UDP/DTLS/SCTP webrtc-datachannel'] }), 'oferta', 'canal de dados');
recusa(sdp({ midias: ['m=video 9 RTP/AVP 96'] }), 'oferta', 'sem criptografia');
recusa(sdp({ direcao: 'sendrecv' }), 'oferta', 'o celular só pode receber');
recusa(sdp({ direcao: 'recvonly' }), 'resposta', 'o PC só pode enviar');
recusa(sdp().replace(FP, ''), 'oferta', 'sem impressão digital');
recusa(sdp().replace('a=ice-pwd:', 'a=x:'), 'oferta', 'sem ice');
recusa(sdp() + '\u0000', 'oferta', 'caractere de controle');
recusa(sdp() + 'a=' + 'x'.repeat(700) + '\r\n', 'oferta', 'linha enorme');
recusa(sdp({ candidatos: Array(400).fill('a=x:1') }), 'oferta', 'linhas demais');
assert.equal(validarSdp(sdp({ direcao: 'sendonly' }), 'resposta').ok, true);

// ---- servidor ----
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-rtc-'));
const porta = 4943;
const s = await iniciarServidor({ pasta, porta, portaBusca: 4944, limites: { pareamento: [100, 10], geralIp: [2000, 1000], geral: [500, 200], comando: [200, 100], espera: [100, 10], rtc: [20, 0.001] } });
function chamar(rota, { metodo = 'GET', corpo, bruto, headers = {} } = {}) {
  return new Promise((ok, falha) => {
    const dados = bruto ?? (corpo !== undefined ? JSON.stringify(corpo) : undefined);
    const req = https.request({ host: '127.0.0.1', port: porta, path: rota, method: metodo, rejectUnauthorized: false,
      headers: { host: `localhost:${porta}`, ...(dados !== undefined ? { 'content-type': 'application/json', origin: `https://localhost:${porta}` } : {}), ...headers } },
    (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, texto: t })); });
    req.on('error', falha);
    req.end(dados);
  });
}
async function parear(nome, escopos) {
  const { codigo } = s.novoCodigo();
  const r = await chamar('/api/parear', { metodo: 'POST', corpo: { codigo, nome, tipo: 'android' } });
  const { espera } = JSON.parse(r.texto);
  assert.equal(s.aprovar(s.pendente().id, escopos), true);
  const f = JSON.parse((await chamar('/api/parear/estado', { metodo: 'POST', corpo: { espera } })).texto);
  return { cookie: `deck=${f.token}` };
}
const rtc = (a, corpo) => chamar('/api/espelho/rtc', { metodo: 'POST', corpo, headers: { cookie: a.cookie } });

const comEspelho = await parear('Com espelho', ['ler', 'espelho']);
const semEspelho = await parear('Sem espelho', ['ler', 'midia']);
const terceiro = await parear('Terceiro', ['ler', 'espelho']);
const quarto = await parear('Quarto', ['ler', 'espelho']);

// sem login, sem permissão
assert.equal((await chamar('/api/espelho/rtc', { metodo: 'POST', corpo: { sdp: sdp() } })).status, 401);
assert.equal((await rtc(semEspelho, { sdp: sdp() })).status, 403);
assert.equal((await chamar('/api/espelho/rtc', { headers: { cookie: comEspelho.cookie } })).status, 404, 'GET não existe');

// sem transmissão ligada: nada de vídeo
assert.equal((await rtc(comEspelho, { sdp: sdp() })).status, 409);

// liga a transmissão com uma ponte falsa que registra o que recebe
const recebidos = [];
const encerrados = [];
let resposta = sdp({ direcao: 'sendonly', candidatos: [cand('192.168.0.20')] });
s.definirRtc({ oferta: async (id, texto) => { recebidos.push({ id, texto }); return resposta; }, encerrar: (id) => encerrados.push(id) });
s.espelho.iniciar();

// entradas ruins
assert.equal((await rtc(comEspelho, {})).status, 400, 'sem sdp');
assert.equal((await rtc(comEspelho, { sdp: 42 })).status, 400, 'sdp não-texto');
assert.equal((await rtc(comEspelho, { sdp: sdp(), extra: 1 })).status, 400, 'campo a mais');
assert.equal((await rtc(comEspelho, { sdp: sdp({ midias: ['m=audio 9 UDP/TLS/RTP/SAVPF 111'] }) })).status, 400, 'áudio');
assert.equal((await chamar('/api/espelho/rtc', { metodo: 'POST', bruto: '{nada', headers: { cookie: comEspelho.cookie } })).status, 400, 'json quebrado');
assert.equal((await chamar('/api/espelho/rtc', { metodo: 'POST', bruto: 'x'.repeat(SDP_MAX + 2000), headers: { cookie: comEspelho.cookie } })).status, 413, 'grande demais');
assert.equal((await chamar('/api/espelho/rtc', { metodo: 'POST', corpo: { sdp: sdp() }, headers: { cookie: comEspelho.cookie, origin: 'https://site-ruim.example' } })).status, 403, 'origem de fora');
assert.equal((await chamar('/api/espelho/rtc', { metodo: 'POST', bruto: JSON.stringify({ sdp: sdp() }), headers: { cookie: comEspelho.cookie, 'content-type': 'text/plain', origin: `https://localhost:${porta}` } })).status, 403, 'não-JSON');
assert.equal(recebidos.length, 0, 'nada ruim chegou na ponte');
// as outras rotas continuam com o limite pequeno
assert.equal((await chamar('/api/midia', { metodo: 'POST', bruto: JSON.stringify({ acao: 'x'.repeat(2000) }), headers: { cookie: comEspelho.cookie } })).status, 413);

// caminho feliz: candidato público é cortado antes de chegar ao app e na volta
const ok1 = await rtc(comEspelho, { sdp: sdp({ candidatos: [cand('192.168.0.10'), cand('8.8.8.8')] }) });
assert.equal(ok1.status, 200, ok1.texto);
assert.equal(recebidos.length, 1);
assert.ok(recebidos[0].texto.includes('192.168.0.10') && !recebidos[0].texto.includes('8.8.8.8'));
assert.ok(JSON.parse(ok1.texto).sdp.includes('192.168.0.20'));
assert.equal(s.rtcAtivos(), 1);

// resposta suspeita do app (IP público) é filtrada; resposta quebrada vira 503
resposta = sdp({ direcao: 'sendonly', candidatos: [cand('192.168.0.20'), cand('1.2.3.4')] });
const ok2 = JSON.parse((await rtc(terceiro, { sdp: sdp() })).texto);
assert.ok(!ok2.sdp.includes('1.2.3.4'));
assert.equal(s.rtcAtivos(), 2);
// limite de telas assistindo ao mesmo tempo
assert.equal((await rtc(quarto, { sdp: sdp() })).status, 429, 'só 2 aparelhos por vez');
// o mesmo aparelho pode reconectar sem gastar vaga
assert.equal((await rtc(comEspelho, { sdp: sdp() })).status, 200);
assert.equal(s.rtcAtivos(), 2);
resposta = 'lixo';
const lixo = await rtc(comEspelho, { sdp: sdp() });
assert.equal(lixo.status, 503);
assert.ok(!lixo.texto.includes('lixo'));
resposta = sdp({ direcao: 'sendonly' });

// limite de pedidos (balde rtc = 20)
let barrado = 0;
for (let i = 0; i < 25; i += 1) if ((await rtc(comEspelho, { sdp: sdp() })).status === 429) barrado += 1;
assert.ok(barrado >= 1, 'excesso de propostas é barrado');

// revogar derruba o vídeo na hora
const antes = encerrados.length;
const lista = s.aparelhos();
const idCom = lista.find((a) => a.nome === 'Com espelho').id;
assert.equal(s.revogarAparelho(idCom), true);
assert.ok(encerrados.includes(idCom), 'ponte mandada fechar a conexão do aparelho revogado');
assert.ok(encerrados.length > antes);
assert.equal(s.rtcAtivos(), 1);
// parar a transmissão derruba todo mundo
s.rtcTodosFim();
assert.equal(s.rtcAtivos(), 0);
// quando o PC avisa que a conexão caiu, a vaga é liberada
s.rtcFim('qualquer'); // id desconhecido não quebra nada

// registro de atividade: aparece o que houve, sem SDP nem token
const log = JSON.stringify(s.atividade(200));
for (const e of ['rtc_conectado', 'rtc_encerrado', 'rtc_recusado']) assert.ok(log.includes(e), e);
assert.ok(!log.includes('fingerprint') && !log.includes('ice-pwd') && !log.includes(comEspelho.cookie.slice(5)), 'nada secreto no registro');

s.fechar();
console.log('webrtc: todos os testes passaram');
process.exit(0);
