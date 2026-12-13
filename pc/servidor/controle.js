// Conversa com o ajudante.ps1 e executa os atalhos definidos em atalhos.json.
// O celular manda só o "id" do atalho; o que ele faz é decidido aqui no PC.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
let ajudante = null;
const fila = [];
let ultimo = { musica: null, volume: null, micMudo: null };

function abrirAjudante() {
  const script = fs.readFileSync(path.join(RAIZ, 'ajudante.ps1'), 'utf8');
  const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
  let resto = '';
  ps.stdout.setEncoding('utf8');
  ps.stdout.on('data', (d) => {
    const linhas = (resto + d).split('\n');
    resto = linhas.pop();
    for (const linha of linhas) {
      if (!linha.startsWith('{')) continue;
      const pedido = fila.shift();
      if (!pedido) continue;
      clearTimeout(pedido.prazo);
      try { pedido.ok(JSON.parse(linha)); } catch { pedido.ok({ ok: false, erro: 'resposta inválida' }); }
    }
  });
  let erros = '';
  ps.stderr.on('data', (d) => { erros = (erros + d).slice(-600); });
  const fim = () => {
    if (ajudante !== ps) return;
    ajudante = null;
    ultimo = { musica: null, volume: null, micMudo: null };
    if (erros) console.log(`  Ajudante do Windows parou: ${erros.trim()}`);
    for (const p of fila.splice(0)) { clearTimeout(p.prazo); p.ok({ ok: false, erro: 'Ajudante do Windows parou.' }); }
  };
  ps.on('error', fim);
  ps.on('exit', fim);
  process.on('exit', () => ps.kill());
  return ps;
}

// JSON só com ASCII, para acentos não se perderem no caminho até o PowerShell.
const ascii = (obj) => JSON.stringify(obj).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function pedir(obj) {
  if (process.platform !== 'win32') return Promise.resolve({ ok: false, erro: 'Só funciona no Windows.' });
  if (fila.length > 20) return Promise.resolve({ ok: false, erro: 'PC ocupado, tente de novo.' });
  ajudante ??= abrirAjudante();
  return new Promise((ok) => {
    const prazo = setTimeout(() => ajudante?.kill(), 15000);
    fila.push({ ok, prazo });
    ajudante.stdin.write(`${ascii(obj)}\n`);
  }).then((r) => {
    if ('volume' in r) {
      ultimo = { musica: r.musica, volume: r.volume, micMudo: r.micMudo };
      conferirCapa(r.musica);
    }
    return r;
  });
}

// ---------- capa da música ----------
let capa = { faixa: '', versao: 0, imagem: null, tipo: '', tentativas: 0, quando: 0, buscando: false };
let avisouCapa = false;

function conferirCapa(musica) {
  const faixa = musica ? `${musica.titulo}|${musica.artista}` : '';
  if (faixa !== capa.faixa) capa = { faixa, versao: capa.versao + 1, imagem: null, tipo: '', tentativas: 0, quando: 0, buscando: false };
  // O Spotify às vezes entrega a capa alguns segundos depois do nome: tentamos de novo.
  if (!faixa || capa.buscando || capa.tentativas >= 4 || Date.now() - capa.quando < 2500) return;
  if (capa.imagem && capa.tentativas >= 2) return;
  const alvo = capa;
  alvo.buscando = true;
  alvo.tentativas += 1;
  alvo.quando = Date.now();
  setImmediate(async () => {
    const r = await pedir({ c: 'capa' });
    alvo.buscando = false;
    if (!r.ok && !avisouCapa) { avisouCapa = true; console.log(`  Nao consegui ler a capa: ${r.erro}`); }
    if (capa !== alvo || !r.capa) return;
    const imagem = Buffer.from(r.capa, 'base64');
    const tipo = imagem[0] === 0x89 && imagem[1] === 0x50 ? 'image/png' : imagem[0] === 0xff && imagem[1] === 0xd8 ? 'image/jpeg' : '';
    if (!tipo || (alvo.imagem && alvo.imagem.equals(imagem))) return;
    Object.assign(alvo, { imagem, tipo, versao: alvo.versao + 1 });
  });
}

export const lerCapa = () => (capa.imagem ? { imagem: capa.imagem, tipo: capa.tipo } : null);
export const lerControle = () => ({ ...ultimo, capa: capa.imagem ? capa.versao : null });

export function iniciarControle() {
  if (process.platform !== 'win32') return;
  setInterval(() => { if (fila.length === 0) pedir({ c: 'estado' }); }, 1500);
}

// ---------- atalhos ----------
// Ficam na pasta de dados do usuário, para uma atualização não apagar o que ele mudou.
let arquivoAtalhos = path.join(RAIZ, 'atalhos.padrao.json');

export function definirPasta(pasta) {
  arquivoAtalhos = path.join(pasta, 'atalhos.json');
  if (!fs.existsSync(arquivoAtalhos)) {
    fs.writeFileSync(arquivoAtalhos, fs.readFileSync(path.join(RAIZ, 'atalhos.padrao.json')));
  }
  // versão 1.0 tinha "Registrar bug" neste lugar: troca pelo Obsidian, sem mexer no resto
  try {
    const lista = JSON.parse(fs.readFileSync(arquivoAtalhos, 'utf8'));
    const i = lista.findIndex((a) => a.id === 'bug' && a.tipo === 'bug');
    if (i >= 0) {
      lista[i] = JSON.parse(fs.readFileSync(path.join(RAIZ, 'atalhos.padrao.json'), 'utf8')).find((a) => a.id === 'bug');
      fs.writeFileSync(arquivoAtalhos, JSON.stringify(lista, null, 2));
    }
  } catch {}
}

export function lerAtalhos() {
  try {
    return JSON.parse(fs.readFileSync(arquivoAtalhos, 'utf8'));
  } catch (e) {
    console.log(`  Erro no atalhos.json: ${e.message}`);
    return [];
  }
}

// Usado só pela janela do PC. O celular não tem como alterar atalhos.
export function salvarAtalhos(edicoes) {
  const lista = lerAtalhos();
  for (const e of edicoes) {
    const a = lista.find((x) => x.id === e.id);
    if (!a) continue;
    if (typeof e.nome === 'string' && e.nome.trim()) a.nome = e.nome.trim().slice(0, 24);
    if (a.tipo === 'abrir' && typeof e.alvo === 'string' && e.alvo.trim()) a.alvo = e.alvo.trim();
    if (a.passos && Array.isArray(e.abrir)) {
      const outros = a.passos.filter((p) => p.tipo !== 'abrir');
      a.passos = [...outros, ...e.abrir.map((x) => String(x).trim()).filter(Boolean).map((alvo) => ({ tipo: 'abrir', alvo }))];
    }
  }
  fs.writeFileSync(arquivoAtalhos, JSON.stringify(lista, null, 2));
}

const TIPOS = ['tecla', 'abrir', 'mic', 'pausar', 'bloquear', 'bug'];

const texto = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);

// Só passa o que tem formato esperado: o helper do PowerShell nunca recebe lixo vindo de um arquivo editado.
export function passoValido(p) {
  if (!p || typeof p !== 'object' || !TIPOS.includes(p.tipo)) return false;
  if (p.teclas !== undefined && !(Array.isArray(p.teclas) && p.teclas.length > 0 && p.teclas.length <= 6 && p.teclas.every((t) => texto(t, 20)))) return false;
  if (p.alvo !== undefined && !texto(p.alvo, 500)) return false;
  if (p.args !== undefined && !(Array.isArray(p.args) && p.args.length <= 10 && p.args.every((a) => texto(a, 500)))) return false;
  if (p.mudo !== undefined && typeof p.mudo !== 'boolean') return false;
  return true;
}

async function passo(p) {
  if (!passoValido(p)) return { ok: false, erro: 'Passo inválido.' };
  return pedir({ c: p.tipo, teclas: p.teclas, alvo: p.alvo, args: p.args, mudo: p.mudo });
}

export async function executar(id) {
  const atalho = lerAtalhos().find((a) => a.id === id);
  if (!atalho) return { ok: false, erro: 'Atalho não existe.' };
  let falha = null;
  for (const p of atalho.passos ?? [atalho]) {
    const r = await passo(p);
    if (!r.ok) falha ??= r.erro;
  }
  return falha ? { ok: false, erro: falha } : { ok: true };
}
