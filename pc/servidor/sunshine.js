import { spawn } from 'node:child_process';
import https from 'node:https';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Gerencia o Sunshine (LizardByte, GPL-3.0), o servidor de streaming que fica dentro do instalador.
// O Deck liga e desliga o programa, guarda uma senha aleatória só dele e repassa o PIN de pareamento
// do celular (já autenticado no Deck). A interface web do Sunshine fica só no próprio PC.
const PORTA_WEB = 47990;
const NOME = 'Deck de Mesa';

export const pinValido = (pin) => typeof pin === 'string' && /^\d{4}$/.test(pin);

export function criarSunshine({ pasta, binario, portaWeb = PORTA_WEB, argumentos = (conf) => [conf], aoMudar = () => {}, log = () => {} }) {
  const dir = path.join(pasta, 'sunshine');
  const arqCreds = path.join(dir, 'deck-api.json');
  const arqConf = path.join(dir, 'sunshine.conf');
  let filho = null;
  let erro = '';
  let parando = false;

  const credenciais = () => {
    try {
      const c = JSON.parse(fs.readFileSync(arqCreds, 'utf8'));
      if (typeof c.usuario === 'string' && typeof c.senha === 'string') return c;
    } catch {}
    fs.mkdirSync(dir, { recursive: true });
    const c = { usuario: 'deck', senha: crypto.randomBytes(24).toString('hex') };
    fs.writeFileSync(arqCreds, JSON.stringify(c), { mode: 0o600 });
    return c;
  };

  // Configuração segura, reescrita a cada partida: o painel do Sunshine só abre neste PC,
  // sem UPnP, e o nome que aparece no celular é o do Deck.
  const escreverConfig = () => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(arqConf, [
      `sunshine_name = ${NOME}`,
      'origin_web_ui_allowed = pc',
      'upnp = disabled',
      'address_family = ipv4',
      'min_log_level = warning',
      '',
    ].join('\n'));
  };

  function chamar(metodo, rota, corpo) {
    const c = credenciais();
    const dados = corpo === undefined ? undefined : JSON.stringify(corpo);
    return new Promise((ok, falha) => {
      const req = https.request({
        host: '127.0.0.1', port: portaWeb, path: rota, method: metodo, rejectUnauthorized: false, timeout: 5000,
        headers: {
          authorization: `Basic ${Buffer.from(`${c.usuario}:${c.senha}`).toString('base64')}`,
          origin: `https://localhost:${portaWeb}`,
          ...(dados ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(dados) } : {}),
        },
      }, (res) => {
        let t = '';
        res.on('data', (d) => { if (t.length < 20000) t += d; });
        res.on('end', () => ok({ status: res.statusCode, texto: t }));
      });
      req.on('timeout', () => req.destroy(new Error('tempo')));
      req.on('error', falha);
      req.end(dados);
    });
  }

  // Na primeira vez o Sunshine ainda não tem usuário: define o nosso (aceito só vindo deste PC).
  async function prepararAcesso() {
    const c = credenciais();
    let r = await chamar('GET', '/api/apps').catch(() => null);
    if (r && r.status === 200) return true;
    r = await new Promise((ok) => {
      const dados = JSON.stringify({ newUsername: c.usuario, newPassword: c.senha, confirmNewPassword: c.senha });
      const req = https.request({ host: '127.0.0.1', port: portaWeb, path: '/api/password', method: 'POST', rejectUnauthorized: false, timeout: 5000,
        headers: { 'content-type': 'application/json', origin: `https://localhost:${portaWeb}`, 'content-length': Buffer.byteLength(dados) } },
      (res) => { res.resume(); res.on('end', () => ok({ status: res.statusCode })); });
      req.on('error', () => ok(null)); req.on('timeout', () => req.destroy());
      req.end(dados);
    });
    return !!r && r.status === 200;
  }

  async function esperarPronto(ms = 20000) {
    const fim = Date.now() + ms;
    while (Date.now() < fim && filho) {
      if (await prepararAcesso()) return true;
      await new Promise((r) => setTimeout(r, 500));
    }
    return false;
  }

  const api = {
    disponivel: () => !!binario && fs.existsSync(binario),
    rodando: () => !!filho,
    erro: () => erro,
    async ligar() {
      if (filho) return true;
      if (!api.disponivel()) { erro = 'o Sunshine não veio junto com este app'; aoMudar(); return false; }
      erro = '';
      escreverConfig();
      parando = false;
      const f = spawn(binario, argumentos(arqConf), { cwd: path.dirname(binario), stdio: 'ignore', windowsHide: true });
      filho = f;
      f.on('error', (e) => { erro = `não abriu: ${String(e.message).slice(0, 80)}`; filho = null; aoMudar(); });
      f.on('exit', (codigo) => {
        if (filho === f) filho = null;
        if (!parando && codigo) erro = `o Sunshine parou (código ${codigo})`;
        log(`sunshine saiu ${codigo}`);
        aoMudar();
      });
      aoMudar();
      const pronto = await esperarPronto();
      if (!pronto && filho === f) { erro = 'o Sunshine não respondeu a tempo'; aoMudar(); }
      return pronto;
    },
    desligar() {
      parando = true;
      const f = filho;
      filho = null;
      if (f) { try { f.kill(); } catch {} }
      aoMudar();
    },
    // O celular pediu pareamento e mostrou um PIN de 4 dígitos; o Deck entrega ao Sunshine.
    async enviarPin(pin, nome = 'Celular') {
      if (!pinValido(pin)) return { ok: false, erro: 'PIN inválido' };
      if (!filho) return { ok: false, erro: 'O espelho não está ligado no PC.' };
      const limpo = String(nome).replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40) || 'Celular';
      try {
        const r = await chamar('POST', '/api/pin', { pin, name: limpo });
        return r.status === 200 ? { ok: true } : { ok: false, erro: 'O Sunshine recusou o PIN.' };
      } catch { return { ok: false, erro: 'O Sunshine não respondeu.' }; }
    },
    async aparelhos() {
      try {
        const r = await chamar('GET', '/api/clients/list');
        const j = JSON.parse(r.texto);
        return Array.isArray(j.named_certs) ? j.named_certs.map((c) => ({ nome: String(c.name ?? ''), uuid: String(c.uuid ?? '') })) : [];
      } catch { return []; }
    },
    async desparearTodos() {
      try { return (await chamar('POST', '/api/clients/unpair-all', {})).status === 200; } catch { return false; }
    },
  };
  return api;
}
