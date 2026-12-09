const $ = (id) => document.getElementById(id);
let codigo = '';

function desenhar() {
  $('casas').replaceChildren(...Array.from({ length: 8 }, (_, i) => {
    const s = document.createElement('span');
    s.textContent = codigo[i] ? '•' : '';
    return s;
  }));
  $('conectar').disabled = codigo.length < 8;
}

for (const tecla of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Limpar', '0', 'Apagar']) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = tecla;
  b.addEventListener('click', () => {
    if (tecla === 'Limpar') codigo = '';
    else if (tecla === 'Apagar') codigo = codigo.slice(0, -1);
    else codigo = (codigo + tecla).slice(0, 8);
    $('aviso').textContent = '';
    desenhar();
  });
  $('teclado').append(b);
}

function mostrar(tela) {
  $('parear').hidden = tela !== 'parear';
  const abriu = tela === 'painel' && $('app').hidden;
  $('app').hidden = tela !== 'painel';
  if (abriu) carregarAtalhos();
}

async function parear(valor) {
  try {
    const r = await fetch('/api/parear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigo: valor }),
    });
    codigo = '';
    desenhar();
    if (r.ok) { mostrar('painel'); atualizar(); }
    else { mostrar('parear'); $('aviso').textContent = (await r.json()).erro; }
  } catch {
    $('aviso').textContent = 'Sem conexão com o PC.';
  }
}
$('conectar').addEventListener('click', () => parear(codigo));

// A tela não apaga enquanto o deck está em tela cheia (se o navegador permitir).
async function manterAcesa() {
  try { await navigator.wakeLock?.request('screen'); } catch {}
}
$('cheia').addEventListener('click', async () => {
  try { await document.documentElement.requestFullscreen(); } catch {}
  manterAcesa();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && document.fullscreenElement) manterAcesa(); });

let prazoRecado;
function recado(texto) {
  $('recado').textContent = texto;
  $('recado').hidden = false;
  clearTimeout(prazoRecado);
  prazoRecado = setTimeout(() => { $('recado').hidden = true; }, 3500);
}

async function enviar(rota, corpo) {
  try {
    const r = await fetch(rota, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(20000),
    });
    if (r.status === 401) { mostrar('parear'); return false; }
    if (!r.ok) { recado((await r.json()).erro ?? 'Não deu certo.'); return false; }
    return true;
  } catch {
    recado('Sem conexão com o PC.');
    return false;
  }
}

// ---------- páginas (toque nos pontinhos ou arraste) ----------
let pagina = 0;
function irPara(n) {
  pagina = Math.max(0, Math.min(1, n));
  $('painel').hidden = pagina !== 0;
  $('atalhos').hidden = pagina !== 1;
  document.querySelectorAll('[data-pagina]').forEach((b) => b.classList.toggle('atual', Number(b.dataset.pagina) === pagina));
}
document.querySelectorAll('[data-pagina]').forEach((b) => b.addEventListener('click', () => irPara(Number(b.dataset.pagina))));
let toque = null;
$('app').addEventListener('touchstart', (e) => {
  toque = e.target.id === 'volume' ? null : e.touches[0];
}, { passive: true });
$('app').addEventListener('touchend', (e) => {
  if (!toque) return;
  const dx = e.changedTouches[0].clientX - toque.clientX;
  const dy = e.changedTouches[0].clientY - toque.clientY;
  if (Math.abs(dx) > 80 && Math.abs(dx) > 2 * Math.abs(dy)) irPara(pagina + (dx < 0 ? 1 : -1));
  toque = null;
}, { passive: true });

// ---------- atalhos ----------
const ICONES = {
  print: 'M6 3v15h15M3 6h15v15',
  gravar: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  bug: 'M9 9h6a1 1 0 0 1 1 1v5a4 4 0 0 1-8 0v-5a1 1 0 0 1 1-1zM10 9V7a2 2 0 0 1 4 0v2M8 13H4M20 13h-4M8 17l-3 2M16 17l3 2M8 10L5 7M16 10l3-3',
  anonima: 'M3 11h18M6 11l2-7h8l2 7M7 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM10 17h4',
  reuniao: 'M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M18 14a7 7 0 0 1 4 7',
  foco: 'M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9v4l3 2M9 2h6',
  dia: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  teams: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  spotify: 'M9 18V5l11-2v13M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  audio: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h4v6H6a2 2 0 0 1-2-2zM20 15h-4v6h2a2 2 0 0 0 2-2z',
  bloquear: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V7a4 4 0 0 1 8 0v4',
};

let micMudo = false;
let fimFoco = 0;
try { fimFoco = Number(localStorage.getItem('fimFoco')) || 0; } catch {}
function guardarFoco(v) {
  fimFoco = v;
  try { localStorage.setItem('fimFoco', String(v)); } catch {}
}
let botoes = [];

function rotular() {
  for (const { a, b, texto } of botoes) {
    if (a.tipo === 'mic') {
      texto.textContent = micMudo ? 'Mic mutado' : a.nome;
      b.classList.toggle('alerta', micMudo);
    }
    if (a.tipo === 'foco') {
      const falta = Math.max(0, Math.ceil((fimFoco - Date.now()) / 1000));
      texto.textContent = falta ? `${String(Math.floor(falta / 60)).padStart(2, '0')}:${String(falta % 60).padStart(2, '0')}` : a.nome;
      if (fimFoco && !falta) {
        guardarFoco(0);
        navigator.vibrate?.([300, 150, 300]);
        recado('Foco terminado. Hora de uma pausa.');
      }
    }
  }
}

async function carregarAtalhos() {
  let lista;
  try {
    const r = await fetch('/api/atalhos');
    if (!r.ok) return;
    lista = await r.json();
  } catch { return; }
  botoes = lista.slice(0, 12).map((a) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = ICONES[a.id] ? a.id : 'audio';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const traco = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    traco.setAttribute('d', ICONES[a.id] ?? ICONES.foco);
    svg.append(traco);
    const texto = document.createElement('span');
    texto.textContent = a.nome;
    b.append(svg, texto);
    let armado = 0;
    b.addEventListener('click', async () => {
      if (a.tipo === 'foco') {
        guardarFoco(fimFoco ? 0 : Date.now() + (a.minutos ?? 25) * 60000);
        return rotular();
      }
      if (a.confirmar && Date.now() - armado > 3000) {
        armado = Date.now();
        b.classList.add('alerta');
        texto.textContent = 'Toque de novo';
        setTimeout(() => { b.classList.remove('alerta'); texto.textContent = a.nome; }, 3000);
        return;
      }
      armado = 0;
      navigator.vibrate?.(30);
      if (await enviar('/api/atalho', { id: a.id })) atualizar();
    });
    return { a, b, texto };
  });
  $('atalhos').replaceChildren(...botoes.map((x) => x.b));
  rotular();
}

// ---------- player e volume ----------
document.querySelectorAll('[data-midia]').forEach((b) => b.addEventListener('click', async () => {
  if (await enviar('/api/midia', { acao: b.dataset.midia })) atualizar();
}));
let mexendoVolume = 0;
$('volume').addEventListener('input', () => { mexendoVolume = Date.now(); $('volumeTexto').textContent = $('volume').value; });
$('volume').addEventListener('change', () => { mexendoVolume = Date.now(); enviar('/api/volume', { valor: Number($('volume').value) }); });

let versaoCapa = null;
$('capa').addEventListener('load', () => { $('capa').hidden = false; });
$('capa').addEventListener('error', () => { $('capa').hidden = true; versaoCapa = null; });
const minutos = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function preencherControle(d) {
  const m = d.musica;
  if (d.capa !== versaoCapa) {
    versaoCapa = d.capa;
    $('capa').hidden = true;
    if (d.capa) $('capa').src = `/api/capa?v=${d.capa}`;
  }
  $('posicao').textContent = m?.duracao ? minutos(m.posicao) : '';
  $('duracao').textContent = m?.duracao ? minutos(m.duracao) : '';
  $('titulo').textContent = m?.titulo || 'Nada tocando';
  $('artista').textContent = m?.artista || '';
  $('fonte').textContent = /spotify/i.test(m?.app ?? '') ? 'SPOTIFY' : 'PLAYER';
  $('tocar').textContent = m?.tocando ? '⏸' : '▶';
  $('progresso').style.width = m?.duracao ? `${Math.min(100, (100 * m.posicao) / m.duracao)}%` : '0';
  if (d.volume != null && Date.now() - mexendoVolume > 3000) {
    $('volume').value = d.volume;
    $('volumeTexto').textContent = d.volume;
  }
  micMudo = d.micMudo === true;
  rotular();
}

const historico = { cpu: [], gpu: [], ram: [], rede: [] };
const virgula = (n, casas = 1) => n.toFixed(casas).replace('.', ',');
const GB = 1024 ** 3;

function grafico(id, valor, teto) {
  if (valor == null) return;
  const h = historico[id];
  h.push(valor);
  if (h.length > 30) h.shift();
  const max = teto ?? Math.max(...h, 1);
  $(`${id}Linha`).setAttribute('d', h.map((v, i) =>
    `${i ? 'L' : 'M'}${((i / 29) * 100).toFixed(1)} ${(19 - (Math.min(v, max) / max) * 18).toFixed(1)}`).join(''));
}

function velocidade(bytes) {
  return bytes >= 1024 ** 2 ? [virgula(bytes / 1024 ** 2), 'MB/s'] : [String(Math.round(bytes / 1024)), 'KB/s'];
}

function descricao(codigo) {
  if (codigo === 0) return 'Céu limpo';
  if (codigo <= 2) return 'Parcialmente nublado';
  if (codigo === 3) return 'Nublado';
  if (codigo <= 48) return 'Neblina';
  if (codigo <= 57) return 'Garoa';
  if (codigo <= 67) return 'Chuva';
  if (codigo <= 77) return 'Neve';
  if (codigo <= 82) return 'Pancadas de chuva';
  return 'Temporal';
}

function preencher(d) {
  $('cpuValor').textContent = d.cpu.uso ?? '—';
  $('cpuDetalhe').textContent = d.cpu.nome;
  grafico('cpu', d.cpu.uso, 100);

  $('gpuValor').textContent = d.gpu?.uso ?? '—';
  const sensores = [d.gpu?.temp != null && `${d.gpu.temp} °C`, d.gpu?.watts != null && `${d.gpu.watts} W`].filter(Boolean);
  $('gpuDetalhe').textContent = sensores.length ? sensores.join(' · ') : d.gpu?.nome ?? 'Sem leitura';
  grafico('gpu', d.gpu?.uso, 100);

  const pct = Math.round((100 * d.ram.usada) / d.ram.total);
  $('ramValor').textContent = virgula(d.ram.usada / GB);
  $('ramDetalhe').textContent = `${pct}% de ${virgula(d.ram.total / GB)} GB`;
  grafico('ram', pct, 100);

  if (d.rede) {
    const [v, un] = velocidade(d.rede.desce);
    $('redeValor').textContent = v;
    $('redeUn').textContent = un;
    $('redeDetalhe').textContent = `↓ baixando · ↑ ${velocidade(d.rede.sobe).join(' ')}`;
    grafico('rede', d.rede.desce);
  } else {
    $('redeValor').textContent = '—';
    $('redeDetalhe').textContent = 'Sem leitura';
  }

  const c = d.clima;
  $('temp').textContent = c ? `${c.temp}°` : '—';
  $('tempo').textContent = c ? descricao(c.codigo) : 'Clima indisponível';
  $('faixa').textContent = c ? `↑${c.max}° ↓${c.min}° · sensação ${c.sensacao}°` : '';
}

function conexao(ok) {
  $('ponto').classList.toggle('ok', ok);
  $('app').classList.toggle('parado', !ok);
  if (!ok) $('statusTexto').textContent = 'SEM CONEXÃO COM O PC · dados parados';
}

let ocupado = false;
async function atualizar() {
  if (ocupado) return;
  ocupado = true;
  try {
    const r = await fetch('/api/status', { signal: AbortSignal.timeout(2500) });
    if (r.status === 401) { mostrar('parear'); return; }
    if (!r.ok) throw new Error();
    const d = await r.json();
    mostrar('painel');
    conexao(true);
    $('statusTexto').textContent = `${d.pc} · Wi-Fi${d.micMudo ? ' · MIC MUTADO' : ''}`;
    preencher(d);
    preencherControle(d);
  } catch {
    if ($('parear').hidden) { mostrar('painel'); conexao(false); }
    else if ($('app').hidden) { mostrar('painel'); conexao(false); }
  } finally {
    ocupado = false;
  }
}

function relogio() {
  const d = new Date();
  $('hora').textContent = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  $('seg').textContent = String(d.getSeconds()).padStart(2, '0');
  $('data').textContent = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
}

// O painel é desenhado num tamanho fixo e ampliado ou reduzido para caber na tela.
// Assim nada fica por cima de nada, com ou sem as barras do navegador.
let passo = 0;
function ajustar() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const k = Math.min(h / 360, w / 760);
  const [x, y] = [[0, 0], [2, 0], [2, 2], [0, 2]][passo % 4]; // protege a tela AMOLED
  const app = $('app');
  app.style.width = `${(w - 2) / k}px`;
  app.style.height = `${(h - 2) / k}px`;
  app.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
}
window.addEventListener('resize', ajustar);
document.addEventListener('fullscreenchange', ajustar);
setInterval(() => { passo += 1; ajustar(); }, 60000);
ajustar();

// No app Android a tela já é cheia, e o QR code traz o código de pareamento.
if (navigator.userAgent.includes('DeckApp')) $('cheia').hidden = true;
const doQr = /^#c=(\d{8})$/.exec(location.hash)?.[1];
if (location.hash) history.replaceState(null, '', '/');

desenhar();
relogio();
if (doQr) parear(doQr);
else atualizar();
setInterval(() => {
  relogio();
  rotular();
  const h = new Date().getHours();
  $('app').classList.toggle('noite', h >= 20 || h < 7);
}, 1000);
setInterval(() => { if (!$('app').hidden) atualizar(); }, 2000);
