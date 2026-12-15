import https from 'node:https';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import selfsigned from 'selfsigned';
import { iniciarSensores, lerSensores, definirLocal, buscarCidades, LOCAL_PADRAO } from './sensores.js';
import { iniciarControle, lerControle, pedir, executar, lerAtalhos, lerCapa, definirPasta } from './controle.js';
import { diagnosticarBluetooth, iniciarBluetooth, lerBluetooth } from './bluetooth.js';
import { validarPainel, PADRAO, TEMAS, BLOCOS, FONTES } from './painel.js';
import { criarEspelho } from './espelho.js';
import { validarSdp, SDP_MAX } from './sdp.js';
import { pinValido as pinValidoSunshine } from './sunshine.js';
import { abrirBanco, ESCOPOS, ESCOPOS_PADRAO, escoposValidos, VALIDADE_TOKEN } from './banco.js';
import { criarLimitador, criarBloqueio } from './limites.js';
import { WebSocketServer } from 'ws';
import { iniciarEmails, definirModo, definirFontes, diagnostico as diagnosticoEmails, lerEmails, MODOS } from './emails.js';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const VALIDADE_CODIGO = 2 * 60 * 1000;
const MAX_ERROS = 5;

const ipDe = (req) => String(req.socket?.remoteAddress ?? '').replace(/^::ffff:/, '');
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
const redeLocal = (ip = '') => /^(::1$|(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/.test(ip);

export const listarIps = () => Object.entries(os.networkInterfaces())
  .flatMap(([placa, lista]) => (lista ?? []).map((i) => ({ ...i, placa })))
  .filter((i) => i.family === 'IPv4' && !i.internal && redeLocal(i.address))
  // placas virtuais por último
  .sort((a, b) => Number(/virtual|vethernet|vmware|wsl|docker/i.test(a.placa)) - Number(/virtual|vethernet|vmware|wsl|docker/i.test(b.placa)))
  .map((i) => i.address);

async function certificado(pasta) {
  const arqCert = path.join(pasta, 'cert.pem');
  const arqChave = path.join(pasta, 'chave.pem');
  if (fs.existsSync(arqCert) && fs.existsSync(arqChave)) {
    return { cert: fs.readFileSync(arqCert, 'utf8'), key: fs.readFileSync(arqChave, 'utf8') };
  }
  const fim = new Date();
  fim.setFullYear(fim.getFullYear() + 5);
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'Deck de Mesa' }], {
    keySize: 2048,
    algorithm: 'sha256',
    notAfterDate: fim,
    extensions: [{
      name: 'subjectAltName',
      altNames: [{ type: 2, value: 'localhost' }, ...['127.0.0.1', ...listarIps()].map((ip) => ({ type: 7, ip }))],
    }],
  });
  fs.writeFileSync(arqCert, pems.cert);
  fs.writeFileSync(arqChave, pems.private, { mode: 0o600 });
  return { cert: pems.cert, key: pems.private };
}

const cabecalhos = {
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

function responder(res, status, corpo, extra = {}) {
  res.writeHead(status, { ...cabecalhos, 'Content-Type': 'application/json; charset=utf-8', ...extra });
  res.end(JSON.stringify(corpo));
}

function lerJson(req, max = 1024) {
  return new Promise((ok, falha) => {
    let texto = '';
    req.on('data', (p) => {
      texto += p;
      if (texto.length > max) { falha(new Error('grande demais')); req.destroy(); }
    });
    req.on('end', () => { try { ok(JSON.parse(texto)); } catch (e) { falha(e); } });
    req.on('error', falha);
  });
}

const arquivos = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/tema.js': ['tema.js', 'text/javascript; charset=utf-8'],
  '/estilo.css': ['estilo.css', 'text/css; charset=utf-8'],
  ...Object.fromEntries([['controle', 'png'], ['mouse', 'png'], ['fone', 'png'], ['caixa', 'png'], ['teclado', 'svg'], ['bluetooth', 'svg']]
    .map(([n, e]) => [`/icones/${n}.${e}`, [`icones/${n}.${e}`, e === 'png' ? 'image/png' : 'image/svg+xml']])),
  ...Object.fromEntries(['geist', 'outfit', 'space-grotesk', 'inter', 'jetbrains-mono', 'playfair-display', 'bebas-neue'].flatMap((f) => [300, 400, 500, 600].filter((w) => fs.existsSync(path.join(RAIZ, `public/fontes/${f}-${w}.woff2`))).map((w) => [`/fontes/${f}-${w}.woff2`, [`fontes/${f}-${w}.woff2`, 'font/woff2']]))),
};

export async function iniciarServidor({ pasta, porta = 3443, portaBusca = 3444, aoMudar = () => {}, limites: ajustes = {} }) {
  fs.mkdirSync(pasta, { recursive: true });
  definirPasta(pasta);

  const banco = abrirBanco(pasta);
  const aud = (evento, { req, ap, ip, detalhe } = {}) => {
    try { banco.auditoria.registrar(evento, { aparelho: ap?.id ?? null, ip: ip ?? (req ? ipDe(req) : null), detalhe }); } catch { /* o registro nunca derruba o servidor */ }
  };

  const arqConfig = path.join(pasta, 'config.json');
  let config = { emails: 'completo' };
  try { config = { ...config, ...JSON.parse(fs.readFileSync(arqConfig, 'utf8')) }; } catch {}
  if (!MODOS.includes(config.emails)) config.emails = 'completo';
  config.painel = validarPainel(config.painel) ?? PADRAO;
  const fontesValidas = (l) => Array.isArray(l) && l.length <= 10
    ? l.filter((x) => x && typeof x.app === 'string' && typeof x.origem === 'string' && x.app.length <= 200 && x.origem.length <= 120).map((x) => ({ app: x.app, origem: x.origem }))
    : [];
  config.emailsFontes = fontesValidas(config.emailsFontes);

  // ---------- limites e bloqueio ----------
  const cfg = { geralIp: [200, 100], geral: [60, 30], comando: [20, 10], rtc: [6, 0.2], pin: [5, 1 / 12], pareamento: [10, 1 / 6], espera: [60, 2], falhasMax: 10, falhasCodigoMax: 8, ...ajustes };
  const baldes = Object.fromEntries(['geralIp', 'geral', 'comando', 'rtc', 'pin', 'pareamento', 'espera']
    .map((k) => [k, criarLimitador({ capacidade: cfg[k][0], porSegundo: cfg[k][1] })]));
  const bloqueioAuth = criarBloqueio({ maximo: cfg.falhasMax, janelaMs: 5 * 60_000, bloqueioMs: 15 * 60_000 });
  const bloqueioCodigo = criarBloqueio({ maximo: cfg.falhasCodigoMax, janelaMs: 10 * 60_000, bloqueioMs: 15 * 60_000 });
  const ultimosAvisos = new Map();
  // eventos repetitivos (limite, permissão negada) entram no registro no máximo 1 vez a cada 30 s por origem
  const audLimitado = (chave, evento, dados) => {
    const t = Date.now();
    if (t - (ultimosAvisos.get(chave) ?? 0) < 30_000) return;
    ultimosAvisos.set(chave, t);
    if (ultimosAvisos.size > 500) for (const [k, v] of ultimosAvisos) if (t - v > 30_000) ultimosAvisos.delete(k);
    aud(evento, dados);
  };

  // ---------- pareamento ----------
  // O código só existe quando o dono do PC pede, vale 2 minutos e serve uma vez.
  // Com o código certo o aparelho ainda fica "aguardando": quem decide é o dono, no app do PC.
  let pareamento = null;
  const codigoAtual = () => (pareamento && Date.now() < pareamento.expira ? pareamento : null);
  function novoCodigo() {
    const codigo = String(crypto.randomInt(0, 100_000_000)).padStart(8, '0');
    pareamento = { codigo, expira: Date.now() + VALIDADE_CODIGO, erros: 0 };
    aud('pareamento_codigo', { ip: 'pc' });
    return pareamento;
  }

  const VALIDADE_PEDIDO = 90_000;
  let pendente = null; // { id, espera (hash), nome, tipo, ip, ate, estado, token, aparelhoId }
  function fecharPendente(evento) {
    if (!pendente) return;
    if (pendente.aparelhoId && pendente.estado === 'aprovado') banco.aparelhos.revogar(pendente.aparelhoId);
    aud(evento, { ip: pendente.ip, detalhe: pendente.nome });
    pendente = null;
    aoMudar();
  }
  const pendenteAtual = () => { if (pendente && Date.now() > pendente.ate) fecharPendente('pareamento_expirou'); return pendente; };
  const relogioPedido = setInterval(pendenteAtual, 5000);
  relogioPedido.unref();

  const sockets = new Set();
  const fecharSockets = (ids) => { for (const c of sockets) if (!ids || ids.includes(c.ap.id)) c.ws.close(1008, 'revogado'); };

  // ---------- autenticação e permissões ----------
  const novoToken = () => crypto.randomBytes(32).toString('hex');
  const tokenDe = (req) => {
    const h = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '');
    if (h) return h[1];
    return /(?:^|;\s*)deck=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1] ?? null;
  };
  function autenticar(req) {
    const token = tokenDe(req);
    if (!token) return { ap: null, chute: false };
    const h = hash(token);
    const ap = banco.aparelhos.porHash(h);
    const agora = Date.now();
    if (!ap || ap.expira < agora) return { ap: null, chute: !banco.aparelhos.existiu(h) };
    if (agora - (ap.ultimoUso ?? 0) > 60_000) banco.aparelhos.tocar(ap.id, agora + VALIDADE_TOKEN);
    return { ap, chute: false };
  }
  const cookieDe = (token) => `deck=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=31536000`;

  // Confere quem é, se pode e se não está exagerando. Devolve o aparelho ou responde o erro e devolve null.
  function exigir(req, res, escopo, balde = 'geral', v1 = false) {
    const { ap, chute } = autenticar(req);
    const erro = (status, texto, extra) => responder(res, status, v1 ? { ok: false, erro: texto } : { erro: texto }, extra);
    if (!ap) {
      if (chute) {
        aud('auth_falha', { req });
        if (bloqueioAuth.falha(ipDe(req))) { aud('ip_bloqueado', { req, detalhe: 'credenciais inválidas demais' }); aoMudar(); }
      } else if (tokenDe(req)) {
        audLimitado(`velho:${ipDe(req)}`, 'token_velho', { req, detalhe: 'revogado ou vencido' });
      }
      erro(401, 'Não pareado.');
      return null;
    }
    if (!ap.escopos.includes(escopo)) {
      audLimitado(`escopo:${ap.id}:${escopo}`, 'escopo_negado', { req, ap, detalhe: escopo });
      erro(403, 'Este aparelho não tem permissão para isso.');
      return null;
    }
    const r = baldes[balde].tentar(ap.id);
    if (!r.ok) {
      audLimitado(`limite:${ap.id}`, 'limite', { req, ap, detalhe: balde });
      erro(429, 'Pedidos demais. Espere um pouco.', { 'Retry-After': String(r.espera) });
      return null;
    }
    return ap;
  }

  // Todo pedido que muda algo precisa vir da nossa própria página, em JSON.
  const pedidoDaPagina = (req) => req.headers.origin === `https://${req.headers.host}` &&
    String(req.headers['content-type']).startsWith('application/json');

  const TIPOS_APARELHO = ['android', 'web', 'esp32'];
  async function parear(req, res) {
    if (!pedidoDaPagina(req)) return responder(res, 403, { erro: 'Pedido recusado.' });
    const ip = ipDe(req);
    const r = baldes.pareamento.tentar(ip);
    if (!r.ok) return responder(res, 429, { erro: 'Tentativas demais. Espere um pouco.' }, { 'Retry-After': String(r.espera) });
    let corpo;
    try { corpo = await lerJson(req); } catch { return responder(res, 400, { erro: 'Pedido inválido.' }); }
    if (!codigoAtual()) {
      return responder(res, 410, { erro: 'Código vencido. Gere outro no app do PC.' });
    }
    const enviado = Buffer.from(hash(String(corpo?.codigo)));
    const certo = Buffer.from(hash(pareamento.codigo));
    if (!crypto.timingSafeEqual(enviado, certo)) {
      pareamento.erros += 1;
      aud('pareamento_falha', { req });
      if (bloqueioCodigo.falha(ip)) { aud('ip_bloqueado', { req, detalhe: 'chutes de código' }); aoMudar(); }
      const restam = MAX_ERROS - pareamento.erros;
      if (restam <= 0) {
        pareamento = null;
        aoMudar();
        return responder(res, 429, { erro: 'Bloqueado por muitos erros. Gere outro código no PC.' });
      }
      return responder(res, 401, { erro: `Código errado. Restam ${restam} tentativas.` });
    }
    const aberto = pendenteAtual();
    if (aberto?.estado === 'aguardando') return responder(res, 429, { erro: 'Já existe um pedido esperando aprovação no PC.' });
    if (aberto) fecharPendente('pareamento_substituido'); // decidido, mas o aparelho nunca buscou o resultado
    const espera = crypto.randomBytes(16).toString('hex');
    pendente = {
      id: crypto.randomBytes(6).toString('hex'),
      espera: hash(espera),
      nome: String(corpo?.nome ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) || 'Aparelho sem nome',
      tipo: TIPOS_APARELHO.includes(corpo?.tipo) ? corpo.tipo : 'web',
      ip,
      ate: Date.now() + VALIDADE_PEDIDO,
      estado: 'aguardando',
      token: null,
      aparelhoId: null,
    };
    pareamento = null; // o código serve uma vez
    aud('pareamento_pedido', { req, detalhe: pendente.nome });
    aoMudar();
    responder(res, 202, { ok: true, estado: 'aguardando', espera, segundos: VALIDADE_PEDIDO / 1000 });
  }

  // O aparelho pergunta se o dono já decidiu. O token só sai daqui, uma vez, para quem tem o segredo da espera.
  async function estadoPedido(req, res) {
    if (!pedidoDaPagina(req)) return responder(res, 403, { erro: 'Pedido recusado.' });
    const r = baldes.espera.tentar(ipDe(req));
    if (!r.ok) return responder(res, 429, { erro: 'Pedidos demais.' }, { 'Retry-After': String(r.espera) });
    let corpo;
    try { corpo = await lerJson(req); } catch { return responder(res, 400, { erro: 'Pedido inválido.' }); }
    const p = pendenteAtual();
    const dele = typeof corpo?.espera === 'string' && /^[a-f0-9]{32}$/.test(corpo.espera) && p &&
      crypto.timingSafeEqual(Buffer.from(hash(corpo.espera)), Buffer.from(p.espera));
    if (!dele) return responder(res, 404, { estado: 'expirado', erro: 'Pedido não encontrado ou vencido.' });
    if (p.estado === 'aguardando') return responder(res, 200, { ok: true, estado: 'aguardando' });
    if (p.estado === 'recusado') { pendente = null; aoMudar(); return responder(res, 403, { estado: 'recusado', erro: 'O pedido foi recusado no PC.' }); }
    const token = p.token;
    p.token = null;
    pendente = null; // o aparelho já existe no banco; o pedido acabou
    aoMudar();
    responder(res, 200, { ok: true, estado: 'aprovado', token }, { 'Set-Cookie': cookieDe(token) });
  }

  // ---------- vídeo ao vivo (WebRTC) ----------
  // O celular manda a proposta (SDP) por aqui, já autenticado. Quem fala com o vídeo é o app do PC (ponte),
  // este servidor só valida, limita e registra. A mídia segue criptografada (DTLS-SRTP) e a impressão digital
  // dela viaja só por este canal HTTPS, então ninguém na rede consegue se encaixar no meio.
  const LIMITE_RTC = 2;
  const rtcAtivos = new Set();
  let ponteRtc = null;
  let ponteSunshine = null;
  const encerrarRtc = (ids, motivo) => {
    for (const id of [...rtcAtivos]) {
      if (ids && !ids.includes(id)) continue;
      rtcAtivos.delete(id);
      try { ponteRtc?.encerrar(id); } catch {}
      aud('rtc_encerrado', { ip: 'pc', detalhe: `${id} ${motivo}` });
    }
  };
  async function rtcOferta(req, res) {
    const ap = exigir(req, res, 'espelho', 'rtc');
    if (!ap) return;
    if (!pedidoDaPagina(req)) return responder(res, 403, { erro: 'Pedido recusado.' });
    let corpo;
    try { corpo = await lerJson(req, SDP_MAX + 512); } catch { return responder(res, 400, { erro: 'Pedido inválido.' }); }
    const v = Object.keys(corpo ?? {}).length === 1 ? validarSdp(corpo.sdp, 'oferta') : { ok: false, motivo: 'campos' };
    if (!v.ok) { audLimitado(`rtcruim:${ap.id}`, 'rtc_recusado', { req, ap, detalhe: v.motivo }); return responder(res, 400, { erro: 'Proposta inválida.' }); }
    if (!ponteRtc || !espelho.ativo()) return responder(res, 409, { erro: 'Nenhuma janela sendo transmitida.' });
    if (!rtcAtivos.has(ap.id) && rtcAtivos.size >= LIMITE_RTC) return responder(res, 429, { erro: 'Aparelhos demais assistindo.' });
    let resposta;
    try { resposta = await ponteRtc.oferta(ap.id, v.sdp); } catch { resposta = null; }
    const r = resposta ? validarSdp(resposta, 'resposta') : { ok: false };
    if (!r.ok) return responder(res, 503, { erro: 'Vídeo ao vivo indisponível agora.' });
    rtcAtivos.add(ap.id);
    aud('rtc_conectado', { req, ap });
    aoMudar();
    responder(res, 200, { ok: true, sdp: r.sdp });
  }

  // aparelho vencido ou sem a permissão de espelho perde o vídeo, mesmo com a conexão aberta
  const relogioRtc = setInterval(() => {
    const bons = new Set(banco.aparelhos.listar().filter((a) => !a.revogado && a.expira > Date.now() && a.escopos.includes('espelho')).map((a) => a.id));
    const caiu = [...rtcAtivos].filter((id) => !bons.has(id));
    if (caiu.length) encerrarRtc(caiu, 'sem acesso');
  }, 5000);

  // Pareamento do Sunshine: o celular mostra um PIN de 4 dígitos e manda para cá, já autenticado.
  async function espelhoPin(req, res) {
    const ap = exigir(req, res, 'espelho', 'pin');
    if (!ap) return;
    if (!pedidoDaPagina(req)) return responder(res, 403, { erro: 'Pedido recusado.' });
    let corpo;
    try { corpo = await lerJson(req); } catch { return responder(res, 400, { erro: 'Pedido inválido.' }); }
    if (!ponteSunshine) return responder(res, 409, { erro: 'O espelho não está disponível.' });
    if (Object.keys(corpo ?? {}).length !== 1 || !pinValidoSunshine(corpo.pin)) return responder(res, 400, { erro: 'PIN inválido.' });
    const r = await ponteSunshine.enviarPin(corpo.pin, ap.nome);
    aud(r.ok ? 'espelho_pin_ok' : 'espelho_pin_falha', { req, ap });
    responder(res, r.ok ? 200 : 409, r.ok ? { ok: true } : { erro: r.erro });
  }

  const ESCOPO_ROTA = { '/api/atalho': 'atalhos', '/api/outlook': 'atalhos', '/api/midia': 'midia', '/api/volume': 'midia', '/api/mixer': 'midia' };
  async function comando(req, res, rota) {
    const ap = exigir(req, res, ESCOPO_ROTA[rota], 'comando');
    if (!ap) return;
    if (!pedidoDaPagina(req)) return responder(res, 403, { erro: 'Pedido recusado.' });
    let corpo;
    try { corpo = await lerJson(req); } catch { return responder(res, 400, { erro: 'Pedido inválido.' }); }
    let r;
    let detalhe;
    if (rota === '/api/atalho' && typeof corpo?.id === 'string' && !lerAtalhos().some((a) => a.id === corpo.id)) {
      aud('pedido_invalido', { req, ap, detalhe: 'atalho inexistente' });
      return responder(res, 404, { erro: 'Atalho não existe.' });
    } else if (rota === '/api/atalho' && typeof corpo?.id === 'string') {
      detalhe = `atalho ${corpo.id.slice(0, 40)}`;
      r = await executar(corpo.id);
    } else if (rota === '/api/midia' && ['playpause', 'proxima', 'anterior'].includes(corpo?.acao)) {
      detalhe = `midia ${corpo.acao}`;
      r = await pedir({ c: 'midia', acao: corpo.acao });
    } else if (rota === '/api/midia' && ['voltar10', 'avancar10'].includes(corpo?.acao)) {
      detalhe = `midia ${corpo.acao}`;
      r = await pedir({ c: 'pular', seg: corpo.acao === 'voltar10' ? -10 : 10 });
    } else if (rota === '/api/mixer' && typeof corpo?.app === 'string' && /^[a-z0-9 ._-]{1,40}$/i.test(corpo.app) && Number.isInteger(corpo?.valor) && corpo.valor >= 0 && corpo.valor <= 100) {
      detalhe = `mixer ${corpo.app} ${corpo.valor}`;
      r = await pedir({ c: 'mixerdef', app: corpo.app, valor: corpo.valor });
    } else if (rota === '/api/volume' && Number.isInteger(corpo?.valor) && corpo.valor >= 0 && corpo.valor <= 100) {
      detalhe = `volume ${corpo.valor}`;
      r = await pedir({ c: 'volume', valor: corpo.valor });
    } else if (rota === '/api/outlook') {
      detalhe = 'outlook';
      r = await pedir({ c: 'outlook' });
    } else {
      aud('pedido_invalido', { req, ap, detalhe: rota });
      return responder(res, 400, { erro: 'Pedido inválido.' });
    }
    aud('acao', { req, ap, detalhe });
    responder(res, r.ok ? 200 : 500, r.ok ? { ok: true } : { erro: r.erro });
  }

  const montarStatus = (ap) => ({ ...lerSensores(), ...lerControle(), emails: lerEmails(), bluetooth: lerBluetooth(), espelho: { ativo: espelho.ativo(), sunshine: Boolean(ponteSunshine?.rodando()) }, painel: config.painel, permissoes: ap.escopos });

  const espelho = criarEspelho();
  espelho.onEstado(() => aoMudar());


  const hostsPermitidos = () => new Set(['localhost', '127.0.0.1', ...listarIps()].map((h) => `${h}:${porta}`));

  async function tratar(req, res) {
    if (!redeLocal(req.socket.remoteAddress) || !hostsPermitidos().has(req.headers.host)) {
      return responder(res, 403, { erro: 'Pedido recusado.' });
    }
    const ip = ipDe(req);
    const bloqueado = Math.max(bloqueioAuth.restante(ip), bloqueioCodigo.restante(ip));
    if (bloqueado) return responder(res, 429, { erro: 'Muitas tentativas. Tente mais tarde.' }, { 'Retry-After': String(Math.ceil(bloqueado / 1000)) });
    const g = baldes.geralIp.tentar(ip);
    if (!g.ok) return responder(res, 429, { erro: 'Pedidos demais. Espere um pouco.' }, { 'Retry-After': String(g.espera) });
    if (req.url.length > 300) return responder(res, 414, { erro: 'Endereço longo demais.' });
    const rota = req.url.split('?')[0];
    // só a proposta do vídeo ao vivo precisa de mais que 1 KB
    const limiteCorpo = rota === '/api/espelho/rtc' ? SDP_MAX + 512 : 1024;
    if (Number(req.headers['content-length'] ?? 0) > limiteCorpo) return responder(res, 413, { erro: 'Pedido grande demais.' });
    if (req.method === 'GET' && Object.hasOwn(arquivos, rota)) {
      const [nome, tipo] = arquivos[rota];
      res.writeHead(200, { ...cabecalhos, 'Content-Type': tipo });
      return res.end(fs.readFileSync(path.join(RAIZ, 'public', nome)));
    }
    if (req.method === 'POST' && rota === '/api/parear') return parear(req, res);
    if (req.method === 'POST' && rota === '/api/parear/estado') return estadoPedido(req, res);
    if (req.method === 'POST' && rota === '/api/espelho/rtc') return rtcOferta(req, res);
    if (req.method === 'POST' && rota === '/api/espelho/pin') return espelhoPin(req, res);
    if (req.method === 'POST' && Object.hasOwn(ESCOPO_ROTA, rota)) return comando(req, res, rota);

    if (req.method === 'GET') {
      if (rota === '/api/status') { const ap = exigir(req, res, 'ler'); if (ap) responder(res, 200, montarStatus(ap)); return; }
      if (rota === '/api/v1/status') { const ap = exigir(req, res, 'ler', 'geral', true); if (ap) responder(res, 200, { ok: true, dados: montarStatus(ap) }); return; }
      if (rota === '/api/v1/dispositivo') {
        const ap = exigir(req, res, 'ler', 'geral', true);
        if (ap) responder(res, 200, { ok: true, dados: { id: ap.id, nome: ap.nome, tipo: ap.tipo, escopos: ap.escopos, expira: ap.expira } });
        return;
      }
      if (rota === '/api/atalhos') {
        if (!exigir(req, res, 'atalhos')) return;
        // o celular recebe só o necessário para desenhar o botão
        return responder(res, 200, lerAtalhos().map(({ id, nome, tipo, minutos, confirmar, itens, meu, passos }) => ({ id, nome, tipo, minutos, confirmar, itens, meu, seq: Array.isArray(passos) })));
      }
      if (rota === '/api/capa') {
        if (!exigir(req, res, 'ler')) return;
        const capa = lerCapa();
        if (!capa) return responder(res, 404, { erro: 'Sem capa.' });
        res.writeHead(200, { ...cabecalhos, 'Content-Type': capa.tipo });
        return res.end(capa.imagem);
      }
    }
    responder(res, 404, { erro: 'Não encontrado.' });
  }

  const credenciais = await certificado(pasta);
  const fingerprint = new crypto.X509Certificate(credenciais.cert).fingerprint256.replaceAll(':', '').toLowerCase();

  const servidor = https.createServer({ ...credenciais, maxHeaderSize: 8192 }, (req, res) => {
    tratar(req, res).catch((e) => {
      console.error(e.message);
      if (!res.headersSent) responder(res, 500, { erro: 'Erro interno.' });
    });
  });
  // conexões lentas ou paradas não prendem o servidor
  servidor.headersTimeout = 10_000;
  servidor.requestTimeout = 20_000;
  servidor.keepAliveTimeout = 5_000;
  servidor.maxHeadersCount = 40;

  // ---------- WebSocket (/api/v1/ws) ----------
  // Só entra quem tem token válido com permissão de leitura. Só aceita {"tipo":"ping"}; o resto fecha a conexão.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const recusarUpgrade = (socket, status, texto) => {
    socket.write(`HTTP/1.1 ${status} ${texto}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  };
  servidor.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    const ip = ipDe(req);
    const rota = req.url.split('?')[0];
    if (!redeLocal(req.socket.remoteAddress) || !hostsPermitidos().has(req.headers.host)) return recusarUpgrade(socket, 403, 'Forbidden');
    if (Math.max(bloqueioAuth.restante(ip), bloqueioCodigo.restante(ip))) return recusarUpgrade(socket, 429, 'Too Many Requests');
    if (!baldes.geralIp.tentar(ip).ok) return recusarUpgrade(socket, 429, 'Too Many Requests');
    if (rota !== '/api/v1/ws' || String(req.headers.upgrade).toLowerCase() !== 'websocket') return recusarUpgrade(socket, 404, 'Not Found');
    // navegador: a origem tem de ser a nossa página (impede outro site de abrir o canal)
    if (req.headers.origin && req.headers.origin !== `https://${req.headers.host}`) {
      aud('ws_recusado', { req, detalhe: 'origem' });
      return recusarUpgrade(socket, 403, 'Forbidden');
    }
    const { ap, chute } = autenticar(req);
    if (!ap || !ap.escopos.includes('ler')) {
      if (chute) { aud('auth_falha', { req, detalhe: 'ws' }); if (bloqueioAuth.falha(ip)) aud('ip_bloqueado', { req, detalhe: 'credenciais inválidas demais' }); }
      else audLimitado(`ws:${ip}`, 'ws_recusado', { req, ap, detalhe: ap ? 'sem permissão' : 'sem token' });
      return recusarUpgrade(socket, ap ? 403 : 401, ap ? 'Forbidden' : 'Unauthorized');
    }
    if ([...sockets].filter((c) => c.ap.id === ap.id).length >= 4) return recusarUpgrade(socket, 429, 'Too Many Requests');
    wss.handleUpgrade(req, socket, head, (ws) => {
      const c = { ws, ap, msgs: 0, invalidas: 0 };
      sockets.add(c);
      aud('ws_aberto', { req, ap });
      const empurrar = () => {
        const atual = banco.aparelhos.listar().find((a) => a.id === ap.id);
        if (!atual || atual.expira < Date.now()) return ws.close(1008, 'revogado');
        if (ws.readyState === 1) ws.send(JSON.stringify({ tipo: 'status', dados: montarStatus(atual) }));
      };
      const rel = setInterval(empurrar, 1000);
      const cota = setInterval(() => { c.msgs = 0; }, 1000);
      empurrar();
      ws.on('message', (dado, binario) => {
        c.msgs += 1;
        if (c.msgs > 10) return ws.close(1008, 'rápido demais');
        let m = null;
        try { m = binario ? null : JSON.parse(dado.toString()); } catch {}
        if (m?.tipo === 'ping' && Object.keys(m).length === 1) return ws.send('{"tipo":"pong"}');
        c.invalidas += 1;
        if (c.invalidas >= 3) { audLimitado(`wsmsg:${ap.id}`, 'ws_invalido', { req, ap }); ws.close(1008, 'mensagem inválida'); }
      });
      ws.on('close', () => { clearInterval(rel); clearInterval(cota); sockets.delete(c); });
      ws.on('error', () => {});
    });
  });
  await new Promise((ok, falha) => {
    servidor.once('error', falha);
    servidor.listen(porta, '0.0.0.0', ok);
  });

  // Se o IP do PC mudar, o app Android pergunta na rede "quem é o Deck?".
  // A resposta só traz a impressão digital pública; o app confere o certificado antes de confiar.
  const busca = dgram.createSocket('udp4');
  busca.on('error', (e) => console.log(`  Busca na rede desligada: ${e.message}`));
  busca.on('message', (msg, de) => {
    if (msg.toString() === 'DECKDEMESA?' && redeLocal(de.address)) {
      busca.send(`DECKDEMESA ${porta} ${fingerprint}`, de.port, de.address);
    }
  });
  busca.bind(portaBusca);

  iniciarSensores(config.local);
  iniciarControle();
  const pararEmails = iniciarEmails(config.emails, config.emailsFontes);
  const pararBluetooth = iniciarBluetooth();

  return {
    porta,
    fingerprint,
    espelho,
    painel: () => config.painel,
    temas: () => TEMAS,
    fontes: () => FONTES,
    blocos: () => BLOCOS,
    definirPainel(novo) {
      const ok = validarPainel(novo);
      if (!ok) return false;
      config.painel = ok;
      fs.writeFileSync(arqConfig, JSON.stringify(config, null, 2));
      aoMudar();
      return true;
    },
    restaurarPainel() { config.painel = config.painel.personalizado ? { ...PADRAO, personalizado: config.painel.personalizado } : PADRAO; fs.writeFileSync(arqConfig, JSON.stringify(config, null, 2)); aoMudar(); },
    novoCodigo,
    codigoAtual,
    aparelhos: () => banco.aparelhos.listar().filter((a) => !a.revogado && a.expira > Date.now())
      .map(({ id, nome, tipo, criado, ip, escopos, ultimoUso }) => ({ id, nome, tipo, desde: criado, ip, escopos, ultimoUso })),
    revogar() {
      const ids = banco.aparelhos.listar().filter((a) => !a.revogado).map((a) => a.id);
      banco.aparelhos.revogarTodos();
      pareamento = null;
      if (pendente) { pendente = null; }
      fecharSockets(ids);
      encerrarRtc(null, 'revogado');
      aud('revogar_todos', { ip: 'pc' });
      aoMudar();
    },
    revogarAparelho(id) {
      if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/i.test(id)) return false;
      const ok = banco.aparelhos.revogar(id);
      if (ok) { fecharSockets([id]); encerrarRtc([id], 'revogado'); aud('revogar', { ip: 'pc', detalhe: id }); aoMudar(); }
      return !!ok;
    },
    pendente() {
      const p = pendenteAtual();
      return p && p.estado === 'aguardando' ? { id: p.id, nome: p.nome, tipo: p.tipo, ip: p.ip, segundos: Math.max(0, Math.ceil((p.ate - Date.now()) / 1000)), escopos: ESCOPOS, padrao: ESCOPOS_PADRAO } : null;
    },
    aprovar(id, escopos) {
      const p = pendenteAtual();
      if (!p || p.estado !== 'aguardando' || p.id !== id) return false;
      const lista = Array.isArray(escopos) && escopos.length ? escoposValidos(escopos) : ESCOPOS_PADRAO;
      const token = novoToken();
      const aparelhoId = crypto.randomBytes(6).toString('hex');
      banco.aparelhos.inserir({ id: aparelhoId, nome: p.nome, tipo: p.tipo, hash: hash(token), escopos: lista, ip: p.ip });
      p.token = token;
      p.aparelhoId = aparelhoId;
      p.estado = 'aprovado';
      p.ate = Date.now() + 30_000;
      aud('pareamento_aprovado', { ip: p.ip, detalhe: `${p.nome} [${lista.join(',')}]` });
      aoMudar();
      return true;
    },
    recusar(id) {
      const p = pendenteAtual();
      if (!p || p.estado !== 'aguardando' || p.id !== id) return false;
      p.estado = 'recusado';
      p.ate = Date.now() + 30_000;
      aud('pareamento_recusado', { ip: p.ip, detalhe: p.nome });
      aoMudar();
      return true;
    },
    atividade: (n = 50) => banco.auditoria.recentes(n),
    resumoSeguranca: () => ({ bloqueados: [...bloqueioAuth.bloqueados(), ...bloqueioCodigo.bloqueados()], aparelhos: banco.aparelhos.listar().filter((a) => !a.revogado).length, conectados: sockets.size }),
    auditar: (evento, detalhe) => aud(evento, { ip: 'pc', detalhe }),
    backupFazer: () => banco.backup.fazer(),
    backupListar: () => banco.backup.listar(),
    backupRestaurar(nome) {
      const r = banco.backup.restaurar(nome);
      fecharSockets();
      encerrarRtc(null, 'backup');
      aoMudar();
      return r;
    },
    definirRtc(ponte) { ponteRtc = ponte; },
    definirSunshine(ponte) { ponteSunshine = ponte; },
    rtcFim(id) { if (rtcAtivos.delete(id)) { aud('rtc_encerrado', { ip: 'pc', detalhe: `${id} fim` }); aoMudar(); } },
    rtcTodosFim() { encerrarRtc(null, 'transmissão parada'); },
    rtcAtivos: () => rtcAtivos.size,
    emails: () => ({ modo: config.emails, ...lerEmails() }),
    bluetoothDiagnostico: diagnosticarBluetooth,
    emailsFontes: () => config.emailsFontes,
    emailsDiagnostico: diagnosticoEmails,
    definirEmailsFontes(lista) {
      config.emailsFontes = fontesValidas(lista);
      fs.writeFileSync(arqConfig, JSON.stringify(config, null, 2));
      definirFontes(config.emailsFontes);
    },
    definirModoEmails(modo) {
      if (!MODOS.includes(modo)) return;
      config.emails = modo;
      fs.writeFileSync(arqConfig, JSON.stringify(config, null, 2));
      definirModo(modo);
    },
    local: () => config.local ?? LOCAL_PADRAO,
    buscarCidades,
    definirLocal(novo) {
      if (!definirLocal(novo)) return false;
      config.local = { nome: String(novo.nome ?? '').slice(0, 80), lat: novo.lat, lon: novo.lon };
      fs.writeFileSync(arqConfig, JSON.stringify(config, null, 2));
      return true;
    },
    testarEmail: () => pedir({ c: 'testeEmail' }),
    fechar() {
      pararEmails(); pararBluetooth(); clearInterval(relogioPedido); clearInterval(relogioRtc);
      for (const c of sockets) c.ws.terminate();
      wss.close(); servidor.close(); servidor.closeAllConnections?.(); busca.close();
      try { banco.fechar(); } catch {}
    },
  };
}
