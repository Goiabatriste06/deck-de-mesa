// E-mails que aparecem no celular. Duas fontes:
//  1) Outlook clássico aberto: os não lidos, lidos do próprio Outlook;
//  2) Outlook novo ou pelo site: as notificações que o Windows já mostrou.
// Sai daqui só remetente e assunto. O corpo do e-mail nunca é enviado.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const MAXIMO = 8;
export const MODOS = ['completo', 'remetente', 'desligado'];

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodificar = (t) => t.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (tudo, e) => {
  if (e[0] !== '#') return ENTIDADES[e.toLowerCase()];
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n <= 0x10ffff ? String.fromCodePoint(n) : tudo;
});
const umaLinha = (t = '') => t.trim().split(/\r?\n/)[0].slice(0, 120);

const APP_OUTLOOK = /outlook|windowscommunicationsapps/i;
const SITE_OUTLOOK = /^(https:\/\/)?outlook\.(office\.com|office365\.com|live\.com|cloud\.microsoft)\/?$/i;

// `extras` são fontes que o próprio dono marcou como "isto é o meu e-mail" (programa + origem exatos).
export function interpretar(payload, appId, extras = []) {
  const textos = [];
  let origem = '';
  for (const [, atributos, conteudo] of String(payload).matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const texto = decodificar(conteudo).trim();
    if (/placement\s*=\s*["']attribution["']/.test(atributos)) origem = texto;
    else if (texto) textos.push(texto);
  }
  const marcada = extras.some((x) => x.app === appId && x.origem === origem);
  if (!marcada && !APP_OUTLOOK.test(appId) && !SITE_OUTLOOK.test(origem)) return null;
  if (!textos.length) return null;
  return { de: umaLinha(textos[0]), assunto: umaLinha(textos[1]) };
}

export function lerNotificacoes(arquivo, extras = []) {
  // somente leitura: o Windows continua dono do arquivo
  const db = new DatabaseSync(arquivo, { readOnly: true });
  try {
    const consulta = db.prepare(`SELECT n.Id AS id, n.Payload AS payload, n.ArrivalTime AS chegada, h.PrimaryId AS app
      FROM Notification n JOIN NotificationHandler h ON n.HandlerId = h.RecordId
      WHERE n.Type = 'toast' ORDER BY n.ArrivalTime DESC LIMIT 200`);
    consulta.setReadBigInts(true);
    const lista = [];
    for (const r of consulta.all()) {
      const email = interpretar(Buffer.from(r.payload ?? '').toString('utf8'), String(r.app), extras);
      if (!email) continue;
      lista.push({ id: `n${r.id}-${r.chegada}`, ...email, quando: Number(r.chegada / 10000n - 11644473600000n) });
      if (lista.length === MAXIMO) break;
    }
    return lista;
  } finally {
    db.close();
  }
}

// Para o diagnóstico: de onde vêm as notificações que o Windows recebeu (só programa e origem, nunca o texto).
export function fontesVistas(arquivo) {
  const db = new DatabaseSync(arquivo, { readOnly: true });
  try {
    const consulta = db.prepare(`SELECT n.Payload AS payload, n.ArrivalTime AS chegada, h.PrimaryId AS app
      FROM Notification n JOIN NotificationHandler h ON n.HandlerId = h.RecordId
      WHERE n.Type = 'toast' ORDER BY n.ArrivalTime DESC LIMIT 300`);
    consulta.setReadBigInts(true);
    const grupos = new Map();
    for (const r of consulta.all()) {
      const xml = Buffer.from(r.payload ?? '').toString('utf8');
      const origem = decodificar((/<text\b[^>]*placement\s*=\s*["']attribution["'][^>]*>([\s\S]*?)<\/text>/.exec(xml)?.[1] ?? '').trim()).slice(0, 120);
      const app = String(r.app).slice(0, 200);
      const chave = `${app}\n${origem}`;
      const g = grupos.get(chave) ?? { app, origem, qtd: 0, ultima: Number(r.chegada / 10000n - 11644473600000n) };
      g.qtd += 1;
      grupos.set(chave, g);
    }
    return [...grupos.values()].sort((a, b) => b.ultima - a.ultima).slice(0, 15);
  } finally {
    db.close();
  }
}

export const filtrar = (lista, modo) => {
  if (modo === 'desligado') return [];
  return lista.map(({ id, de, assunto, quando }) => ({ id, de, assunto: modo === 'remetente' ? '' : assunto, quando }));
};

export const bloqueadoPeloWindows = (saidas) => saidas.some((s) => /\bValue\s+REG_SZ\s+Deny\b/i.test(s));

const CHAVE = 'Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\userNotificationListener';
const consultar = (chave) => new Promise((ok) => {
  execFile('reg.exe', ['query', chave, '/v', 'Value'], { windowsHide: true }, (erro, saida) => ok(erro ? '' : saida));
});
const consentimento = async () => !bloqueadoPeloWindows(await Promise.all(
  [`HKCU\\${CHAVE}`, `HKCU\\${CHAVE}\\NonPackaged`, `HKLM\\${CHAVE}`].map(consultar)));

// ---------- coleta contínua ----------
let modo = 'desligado';
let extras = [];
const arquivoNotificacoes = () => path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'Windows', 'Notifications', 'wpndatabase.db');
let estado = { estado: 'desligado', fonte: null, lista: [] };
let classico = null; // { quando, lista, total }
let ajudante = null;
let lendo = false;

function ligarClassico() {
  if (ajudante) return;
  const script = fs.readFileSync(path.join(RAIZ, 'outlook.ps1'), 'utf8');
  const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
  let resto = '';
  ps.stdout.setEncoding('utf8');
  ps.stdout.on('data', (d) => {
    const linhas = (resto + d).split('\n');
    resto = linhas.pop();
    for (const linha of linhas) {
      try {
        const r = JSON.parse(linha);
        classico = r.ok ? { quando: Date.now(), total: r.total, lista: r.lista.map((e) => ({ ...e, de: umaLinha(e.de), assunto: umaLinha(e.assunto) })) } : null;
      } catch {}
    }
  });
  const fim = () => { if (ajudante === ps) { ajudante = null; classico = null; } };
  ps.on('error', fim);
  ps.on('exit', fim);
  process.once('exit', () => ps.kill());
  ajudante = ps;
}

function desligarClassico() {
  ajudante?.kill();
  ajudante = null;
  classico = null;
}

async function coletar() {
  if (lendo) return;
  lendo = true;
  try {
    if (modo === 'desligado') {
      desligarClassico();
      estado = { estado: 'desligado', fonte: null, lista: [] };
    } else if (process.platform !== 'win32') {
      estado = { estado: 'indisponivel', fonte: null, lista: [] };
    } else {
      ligarClassico();
      if (classico && Date.now() - classico.quando < 40000) {
        estado = { estado: 'ok', fonte: 'outlook', lista: classico.lista };
      } else if (!(await consentimento())) {
        estado = { estado: 'bloqueado', fonte: null, lista: [] };
      } else {
        estado = { estado: 'ok', fonte: 'notificacoes', lista: lerNotificacoes(arquivoNotificacoes(), extras) };
      }
    }
  } catch (e) {
    console.log(`  E-mails indisponiveis: ${e.message}`);
    estado = { estado: 'indisponivel', fonte: null, lista: [] };
  } finally {
    lendo = false;
  }
}

export function iniciarEmails(modoInicial, fontesMarcadas = []) {
  modo = modoInicial;
  extras = fontesMarcadas;
  coletar();
  const relogio = setInterval(coletar, 4000);
  return () => { clearInterval(relogio); desligarClassico(); };
}

export function definirFontes(lista) {
  extras = lista;
  coletar();
}

export function diagnostico() {
  if (process.platform !== 'win32') return [];
  try { return fontesVistas(arquivoNotificacoes()); } catch { return null; }
}

export function definirModo(novo) {
  modo = novo;
  coletar();
}

export const lerEmails = () => {
  const lista = filtrar(estado.lista, modo);
  return { estado: modo === 'desligado' ? 'desligado' : estado.estado, fonte: estado.fonte, lista };
};
