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
import { iniciarEmails, definirModo, definirFontes, diagnostico as diagnosticoEmails, lerEmails, MODOS } from './emails.js';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const VALIDADE_CODIGO = 2 * 60 * 1000;
const MAX_ERROS = 5;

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

function lerJson(req) {
  return new Promise((ok, falha) => {
    let texto = '';
    req.on('data', (p) => {
      texto += p;
      if (texto.length > 1024) { falha(new Error('grande demais')); req.destroy(); }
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

export async function iniciarServidor({ pasta, porta = 3443, portaBusca = 3444, aoMudar = () => {} }) {
  fs.mkdirSync(pasta, { recursive: true });
  definirPasta(pasta);

  const arqAparelhos = path.join(pasta, 'aparelhos.json');
  let aparelhos = [];
  try { aparelhos = JSON.parse(fs.readFileSync(arqAparelhos, 'utf8')); } catch {}
  const salvar = () => fs.writeFileSync(arqAparelhos, JSON.stringify(aparelhos, null, 2));

  const arqConfig = path.join(pasta, 'config.json');
  let config = { emails: 'completo' };
  try { config = { ...config, ...JSON.parse(fs.readFileSync(arqConfig, 'utf8')) }; } catch {}
  if (!MODOS.includes(config.emails)) config.emails = 'completo';
  config.painel = validarPainel(config.painel) ?? PADRAO;
  const fontesValidas = (l) => Array.isArray(l) && l.length <= 10
    ? l.filter((x) => x && typeof x.app === 'string' && typeof x.origem === 'string' && x.app.length <= 200 && x.origem.length <= 120).map((x) => ({ app: x.app, origem: x.origem }))
    : [];
  config.emailsFontes = fontesValidas(config.emailsFontes);

  // O código só existe quando o dono do PC pede, vale 2 minutos e serve uma vez.
  let pareamento = null;
  const codigoAtual = () => (pareamento && Date.now() < pareamento.expira ? pareamento : null);
  function novoCodigo() {
    const codigo = String(crypto.randomInt(0, 100_000_000)).padStart(8, '0');
    pareamento = { codigo, expira: Date.now() + VALIDADE_CODIGO, erros: 0 };
    return pareamento;
  }

  const autorizado = (req) => {
    const m = /(?:^|;\s*)deck=([a-f0-9]{64})/.exec(req.headers.cookie || '');
    return Boolean(m) && aparelhos.some((a) => a.hash === hash(m[1]));
  };
  // Todo pedido que muda algo precisa vir da nossa própria página, em JSON.
  const pedidoDaPagina = (req) => req.headers.origin === `https://${req.headers.host}` &&
    String(req.headers['content-type']).startsWith('application/json');

  async function parear(req, res) {
    if (!pedidoDaPagina(req)) return responder(res, 403, { erro: 'Pedido recusado.' });
    let corpo;
    try { corpo = await lerJson(req); } catch { return responder(res, 400, { erro: 'Pedido inválido.' }); }
    if (!codigoAtual()) {
      return responder(res, 410, { erro: 'Código vencido. Gere outro no app do PC.' });
    }
    const enviado = Buffer.from(hash(String(corpo?.codigo)));
    const certo = Buffer.from(hash(pareamento.codigo));
    if (!crypto.timingSafeEqual(enviado, certo)) {
      pareamento.erros += 1;
      const restam = MAX_ERROS - pareamento.erros;
      if (restam <= 0) {
        pareamento = null;
        aoMudar();
        return responder(res, 429, { erro: 'Bloqueado por muitos erros. Gere outro código no PC.' });
      }
      return responder(res, 401, { erro: `Código errado. Restam ${restam} tentativas.` });
    }
    const chave = crypto.randomBytes(32).toString('hex');
    aparelhos.push({ hash: hash(chave), desde: new Date().toISOString(), ip: String(req.socket.remoteAddress).replace('::ffff:', '') });
    salvar();
    pareamento = null;
    aoMudar();
    responder(res, 200, { ok: true }, {
      'Set-Cookie': `deck=${chave}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=7776000`,
    });
  }

  async function comando(req, res, rota) {
    if (!autorizado(req)) return responder(res, 401, { erro: 'Não pareado.' });
    if (!pedidoDaPagina(req)) return responder(res, 403, { erro: 'Pedido recusado.' });
    let corpo;
    try { corpo = await lerJson(req); } catch { return responder(res, 400, { erro: 'Pedido inválido.' }); }
    let r;
    if (rota === '/api/atalho' && typeof corpo?.id === 'string') {
      r = await executar(corpo.id);
    } else if (rota === '/api/midia' && ['playpause', 'proxima', 'anterior'].includes(corpo?.acao)) {
      r = await pedir({ c: 'midia', acao: corpo.acao });
    } else if (rota === '/api/volume' && Number.isInteger(corpo?.valor) && corpo.valor >= 0 && corpo.valor <= 100) {
      r = await pedir({ c: 'volume', valor: corpo.valor });
    } else if (rota === '/api/outlook') {
      r = await pedir({ c: 'outlook' });
    } else {
      return responder(res, 400, { erro: 'Pedido inválido.' });
    }
    responder(res, r.ok ? 200 : 500, r.ok ? { ok: true } : { erro: r.erro });
  }

  const espelho = criarEspelho();
  espelho.onEstado(() => aoMudar());

  async function tratar(req, res) {
    const hosts = ['localhost', '127.0.0.1', ...listarIps()].map((h) => `${h}:${porta}`);
    if (!redeLocal(req.socket.remoteAddress) || !hosts.includes(req.headers.host)) {
      return responder(res, 403, { erro: 'Pedido recusado.' });
    }
    const rota = req.url.split('?')[0];
    if (req.method === 'GET' && Object.hasOwn(arquivos, rota)) {
      const [nome, tipo] = arquivos[rota];
      res.writeHead(200, { ...cabecalhos, 'Content-Type': tipo });
      return res.end(fs.readFileSync(path.join(RAIZ, 'public', nome)));
    }
    if (req.method === 'POST' && rota === '/api/parear') return parear(req, res);
    if (req.method === 'POST' && ['/api/atalho', '/api/midia', '/api/volume', '/api/outlook'].includes(rota)) return comando(req, res, rota);
    // um quadro por vez: funciona em qualquer WebView, mesmo onde o vídeo contínuo não aparece
    if (req.method === 'GET' && rota === '/api/espelho/quadro') {
      if (!autorizado(req)) return responder(res, 401, { erro: 'Não pareado.' });
      const q = espelho.ativo() ? espelho.ultimo() : null;
      if (!q) { res.writeHead(espelho.ativo() ? 204 : 404, { ...cabecalhos, 'Cache-Control': 'no-store' }); return res.end(); }
      res.writeHead(200, { ...cabecalhos, 'Content-Type': 'image/jpeg', 'Content-Length': q.length, 'Cache-Control': 'no-store' });
      return res.end(q);
    }
    if (req.method === 'GET' && rota === '/api/espelho') {
      if (!autorizado(req)) return responder(res, 401, { erro: 'Não pareado.' });
      return espelho.assistir(req, res, cabecalhos);
    }
    if (req.method === 'GET' && ['/api/status', '/api/capa', '/api/atalhos'].includes(rota)) {
      if (!autorizado(req)) return responder(res, 401, { erro: 'Não pareado.' });
      if (rota === '/api/status') return responder(res, 200, { ...lerSensores(), ...lerControle(), emails: lerEmails(), bluetooth: lerBluetooth(), espelho: { ativo: espelho.ativo() }, painel: config.painel });
      if (rota === '/api/atalhos') {
        // o celular recebe só o necessário para desenhar o botão
        return responder(res, 200, lerAtalhos().map(({ id, nome, tipo, minutos, confirmar }) => ({ id, nome, tipo, minutos, confirmar })));
      }
      const capa = lerCapa();
      if (!capa) return responder(res, 404, { erro: 'Sem capa.' });
      res.writeHead(200, { ...cabecalhos, 'Content-Type': capa.tipo });
      return res.end(capa.imagem);
    }
    responder(res, 404, { erro: 'Não encontrado.' });
  }

  const credenciais = await certificado(pasta);
  const fingerprint = new crypto.X509Certificate(credenciais.cert).fingerprint256.replaceAll(':', '').toLowerCase();

  const servidor = https.createServer(credenciais, (req, res) => {
    tratar(req, res).catch((e) => {
      console.error(e.message);
      if (!res.headersSent) responder(res, 500, { erro: 'Erro interno.' });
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
    aparelhos: () => aparelhos.map(({ desde, ip }) => ({ desde, ip })),
    revogar() { aparelhos = []; pareamento = null; salvar(); aoMudar(); },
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
    fechar() { pararEmails(); pararBluetooth(); servidor.close(); busca.close(); },
  };
}
