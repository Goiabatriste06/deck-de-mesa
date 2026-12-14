// Conversa com o ajudante.ps1 e executa os atalhos definidos em atalhos.json.
// O celular manda só o "id" do atalho; o que ele faz é decidido aqui no PC.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
let ajudante = null;
const fila = [];
let ultimo = { musica: null, volume: null, micMudo: null };
let jogo = null;
let mixer = [];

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
    jogo = null;
    mixer = [];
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
    if ('jogo' in r) jogo = r.jogo ?? null;
    if ('mixer' in r) mixer = Array.isArray(r.mixer) ? r.mixer : [];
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
export const lerControle = () => ({ ...ultimo, jogo, mixer, capa: capa.imagem ? capa.versao : null });

export function iniciarControle() {
  if (process.platform !== 'win32') return;
  setInterval(() => { if (fila.length === 0) pedir({ c: 'estado' }); }, 1500);
  // procurar jogos custa mais, então é a cada 6 segundos
  setInterval(() => { if (fila.length === 0) pedir({ c: 'jogo' }); }, 6000);
  setInterval(() => { if (fila.length === 0) pedir({ c: 'mixer' }); }, 3000);
}

// ---------- atalhos ----------
// Ficam na pasta de dados do usuário, para uma atualização não apagar o que ele mudou.
let arquivoAtalhos = path.join(RAIZ, 'atalhos.padrao.json');

export function definirPasta(pasta) {
  arquivoAtalhos = path.join(pasta, 'atalhos.json');
  if (!fs.existsSync(arquivoAtalhos)) {
    fs.writeFileSync(arquivoAtalhos, fs.readFileSync(path.join(RAIZ, 'atalhos.padrao.json')));
  }
  // botões que chegaram depois da primeira instalação entram sem mexer no que o dono já mudou
  try {
    const padrao = JSON.parse(fs.readFileSync(path.join(RAIZ, 'atalhos.padrao.json'), 'utf8'));
    const lista = JSON.parse(fs.readFileSync(arquivoAtalhos, 'utf8'));
    const novos = padrao.filter((a) => ['jogar', 'steam', 'roblox', 'fecharjogo'].includes(a.id) && !lista.some((x) => x.id === a.id));
    if (novos.length) fs.writeFileSync(arquivoAtalhos, JSON.stringify([...lista, ...novos], null, 2));
  } catch {}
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
    if (a.passos && !a.meu && Array.isArray(e.abrir)) {
      const outros = a.passos.filter((p) => p.tipo !== 'abrir');
      a.passos = [...outros, ...e.abrir.map((x) => String(x).trim()).filter(Boolean).map((alvo) => ({ tipo: 'abrir', alvo }))];
    }
  }
  fs.writeFileSync(arquivoAtalhos, JSON.stringify(lista, null, 2));
}

const TIPOS = ['tecla', 'abrir', 'mic', 'pausar', 'bloquear', 'bug', 'espera', 'texto', 'fecharjogo'];
const MAX_PASSOS = 20;
const MAX_ESPERA_TOTAL = 60_000;

const texto = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
// texto pronto pode ter quebra de linha e tabulação, nada além disso
const textoLongo = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);

// Só passa o que tem formato esperado: o helper do PowerShell nunca recebe lixo vindo de um arquivo editado.
export function passoValido(p) {
  if (!p || typeof p !== 'object' || !TIPOS.includes(p.tipo)) return false;
  if (p.teclas !== undefined && !(Array.isArray(p.teclas) && p.teclas.length > 0 && p.teclas.length <= 6 && p.teclas.every((t) => texto(t, 20)))) return false;
  if (p.alvo !== undefined && !texto(p.alvo, 500)) return false;
  if (p.args !== undefined && !(Array.isArray(p.args) && p.args.length <= 10 && p.args.every((a) => texto(a, 500)))) return false;
  if (p.mudo !== undefined && typeof p.mudo !== 'boolean') return false;
  if (p.tipo === 'espera' && !(Number.isInteger(p.ms) && p.ms >= 100 && p.ms <= 10_000)) return false;
  if (p.tipo === 'texto' && !textoLongo(p.texto, 2000)) return false;
  if (p.tipo === 'tecla' && p.teclas === undefined) return false;
  if (p.tipo === 'abrir' && p.alvo === undefined) return false;
  return true;
}

// Uma lista de passos é válida se cada passo é, e se não passa dos limites de quantidade e de espera.
export function passosValidos(lista) {
  return Array.isArray(lista) && lista.length > 0 && lista.length <= MAX_PASSOS && lista.every(passoValido)
    && lista.reduce((t, p) => t + (p.tipo === 'espera' ? p.ms : 0), 0) <= MAX_ESPERA_TOTAL;
}

const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function passo(p) {
  if (!passoValido(p)) return { ok: false, erro: 'Passo inválido.' };
  if (p.tipo === 'espera') { await dormir(p.ms); return { ok: true }; }
  if (p.tipo === 'texto') {
    // cola pelo teclado: copia o texto e aperta Ctrl+V
    const c = await pedir({ c: 'copiar', texto: p.texto });
    if (!c.ok) return c;
    await dormir(120);
    return pedir({ c: 'tecla', teclas: ['ctrl', 'v'] });
  }
  return pedir({ c: p.tipo, teclas: p.teclas, alvo: p.alvo, args: p.args, mudo: p.mudo });
}

const rodando = new Set();

export async function executar(id) {
  const atalho = lerAtalhos().find((a) => a.id === id);
  if (!atalho) return { ok: false, erro: 'Atalho não existe.' };
  if (atalho.tipo === 'pasta' || atalho.tipo === 'foco') return { ok: false, erro: 'Este botão não executa nada.' };
  const passos = atalho.passos ?? [atalho];
  if (!passosValidos(passos)) return { ok: false, erro: 'Atalho inválido.' };
  if (rodando.has(id)) return { ok: false, erro: 'Esse atalho ainda está rodando.' };
  const rodar = async () => {
    let falha = null;
    for (const p of passos) {
      const r = await passo(p);
      if (!r.ok) falha ??= r.erro;
    }
    return falha ? { ok: false, erro: falha } : { ok: true };
  };
  // sequência com espera continua no PC; o celular não precisa ficar esperando a resposta
  if (passos.some((p) => p.tipo === 'espera')) {
    rodando.add(id);
    rodar().catch(() => {}).finally(() => rodando.delete(id));
    return { ok: true };
  }
  return rodar();
}

// ---------- atalhos criados pelo dono, no app do PC ----------
// "uma linha por passo": abrir <programa ou site>, esperar <segundos>, tecla ctrl+shift+s, texto <conteúdo>,
// mic mudo|ativo|alternar, pausar, bloquear
export function interpretarPassos(entrada) {
  const linhas = String(entrada ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const passos = [];
  for (const [i, linha] of linhas.entries()) {
    const [cmd, ...resto] = linha.split(/\s+/);
    const arg = linha.slice(cmd.length).trim();
    const erro = (m) => ({ erro: `Linha ${i + 1}: ${m}` });
    switch (cmd.toLowerCase()) {
      case 'abrir': if (!arg) return erro('abrir o quê?'); passos.push({ tipo: 'abrir', alvo: arg }); break;
      case 'esperar': {
        const seg = Number(String(resto[0] ?? '').replace(',', '.'));
        if (!(seg >= 0.1 && seg <= 10)) return erro('esperar entre 0,1 e 10 segundos.');
        passos.push({ tipo: 'espera', ms: Math.round(seg * 1000) });
        break;
      }
      case 'tecla': {
        const teclas = arg.toLowerCase().split('+').map((t) => t.trim()).filter(Boolean);
        if (!teclas.length) return erro('qual tecla? Exemplo: tecla ctrl+shift+s');
        passos.push({ tipo: 'tecla', teclas });
        break;
      }
      case 'texto': if (!arg) return erro('qual texto?'); passos.push({ tipo: 'texto', texto: arg }); break;
      case 'mic': {
        const modo = (resto[0] ?? 'alternar').toLowerCase();
        if (!['mudo', 'ativo', 'alternar'].includes(modo)) return erro('use mic mudo, mic ativo ou mic alternar.');
        passos.push(modo === 'alternar' ? { tipo: 'mic' } : { tipo: 'mic', mudo: modo === 'mudo' });
        break;
      }
      case 'pausar': passos.push({ tipo: 'pausar' }); break;
      case 'bloquear': passos.push({ tipo: 'bloquear' }); break;
      default: return erro(`não conheço "${cmd}".`);
    }
  }
  if (!passosValidos(passos)) return { erro: 'Sequência inválida: no máximo 20 passos, esperas somando até 60 s, teclas conhecidas.' };
  return { passos };
}

const gravarAtalhos = (lista) => fs.writeFileSync(arquivoAtalhos, JSON.stringify(lista, null, 2));

export function criarAtalho({ nome, modo, valor, itens } = {}) {
  const lista = lerAtalhos();
  const rotulo = typeof nome === 'string' ? nome.trim().replace(/[\u0000-\u001f\u007f]/g, '') : '';
  if (!rotulo || rotulo.length > 24) return { ok: false, erro: 'Dê um nome de até 24 letras.' };
  if (lista.length >= 60) return { ok: false, erro: 'Limite de 60 botões.' };
  const novo = { id: `meu-${crypto.randomBytes(4).toString('hex')}`, nome: rotulo, meu: true };
  if (modo === 'abrir') {
    if (!texto(valor, 500)) return { ok: false, erro: 'Informe o programa ou o endereço.' };
    Object.assign(novo, { tipo: 'abrir', alvo: valor });
  } else if (modo === 'texto') {
    if (!textoLongo(valor, 2000)) return { ok: false, erro: 'Informe o texto (até 2000 letras).' };
    Object.assign(novo, { tipo: 'texto', texto: valor });
  } else if (modo === 'sequencia') {
    const r = interpretarPassos(valor);
    if (r.erro) return { ok: false, erro: r.erro };
    novo.passos = r.passos;
  } else if (modo === 'pasta') {
    const ids = Array.isArray(itens) ? [...new Set(itens.map(String))] : [];
    const validos = ids.filter((id) => lista.some((a) => a.id === id && a.tipo !== 'pasta'));
    if (!validos.length || validos.length > 11) return { ok: false, erro: 'Escolha de 1 a 11 botões para a pasta.' };
    Object.assign(novo, { tipo: 'pasta', itens: validos });
  } else {
    return { ok: false, erro: 'Tipo de botão desconhecido.' };
  }
  lista.push(novo);
  gravarAtalhos(lista);
  return { ok: true, id: novo.id };
}

// Só apaga o que o dono criou; os botões que já vêm com o app ficam.
export function apagarAtalho(id) {
  const lista = lerAtalhos();
  const alvo = lista.find((a) => a.id === id);
  if (!alvo?.meu) return false;
  const resto = lista.filter((a) => a.id !== id);
  for (const a of resto) if (a.tipo === 'pasta') a.itens = a.itens.filter((x) => x !== id);
  gravarAtalhos(resto.filter((a) => !(a.tipo === 'pasta' && a.itens.length === 0)));
  return true;
}
