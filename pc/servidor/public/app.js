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

// Nome genérico, sem modelo do aparelho: o dono do PC vê isto na hora de aceitar.
const nomeDoAparelho = () => (/Android/i.test(navigator.userAgent) ? 'Celular Android' : /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone ou iPad' : 'Navegador');
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
let pareando = false;

// Com o código certo o aparelho ainda não entra: o dono precisa aceitar no PC.
async function aguardarAprovacao(espera, segundos) {
  const limite = Date.now() + (segundos + 5) * 1000;
  while (Date.now() < limite) {
    $('aviso').textContent = 'Aguardando você aceitar este aparelho no PC…';
    await dormir(1500);
    try {
      const r = await fetch('/api/parear/estado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ espera }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.estado === 'aprovado') return true;
      if (r.status === 403) { $('aviso').textContent = 'O pedido foi recusado no PC.'; return false; }
      if (r.status === 404) { $('aviso').textContent = 'O pedido venceu. Gere um novo código no PC.'; return false; }
      if (r.status === 429) await dormir(3000);
    } catch { /* PC fora do ar por um instante: tenta de novo */ }
  }
  $('aviso').textContent = 'Ninguém aceitou a tempo. Gere um novo código no PC.';
  return false;
}

async function parear(valor) {
  if (pareando) return;
  pareando = true;
  try {
    const r = await fetch('/api/parear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigo: valor, nome: nomeDoAparelho(), tipo: /Android/i.test(navigator.userAgent) ? 'android' : 'web' }),
    });
    codigo = '';
    desenhar();
    const d = await r.json().catch(() => ({}));
    if (r.status === 202) {
      mostrar('parear');
      if (await aguardarAprovacao(d.espera, d.segundos ?? 90)) { mostrar('painel'); atualizar(); }
    } else if (r.ok) { mostrar('painel'); atualizar(); }
    else { mostrar('parear'); $('aviso').textContent = d.erro ?? 'Não deu certo.'; }
  } catch {
    $('aviso').textContent = 'Sem conexão com o PC.';
  } finally {
    pareando = false;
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

// ---------- tema e blocos do painel (definidos no app do PC) ----------
let painelTexto = '';
const VARS_TEMA = ['--noite', '--bloco', '--elevado', '--linha', '--texto', '--fraco', '--sinal', '--alerta', '--aviso', '--ok', '--placa', '--fundo', '--rf'];
const FONTES_TEMA = [
  { id: 'geist', css: 'Geist, system-ui, sans-serif' }, { id: 'outfit', css: 'Outfit, system-ui, sans-serif' },
  { id: 'space-grotesk', css: "'Space Grotesk', system-ui, sans-serif" }, { id: 'inter', css: 'Inter, system-ui, sans-serif' },
  { id: 'jetbrains-mono', css: "'JetBrains Mono', ui-monospace, monospace" }, { id: 'playfair-display', css: "'Playfair Display', Georgia, serif" },
  { id: 'bebas-neue', css: "'Bebas Neue', Impact, sans-serif" }, { id: 'sistema', css: 'system-ui, sans-serif' }, { id: 'serifa', css: 'Georgia, serif' },
];
function aplicarPainel(p) {
  if (!p?.blocos) return;
  const texto = JSON.stringify(p);
  if (texto === painelTexto) return;
  painelTexto = texto;
  document.documentElement.dataset.tema = p.tema;
  const estilo = document.documentElement.style;
  for (const k of VARS_TEMA) estilo.removeProperty(k);
  if (p.tema === 'personalizado' && p.personalizado && window.TemaDeck) {
    for (const [k, v] of Object.entries(window.TemaDeck.derivar(p.personalizado, FONTES_TEMA))) estilo.setProperty(k, v);
  }
  document.querySelectorAll('#painel [data-bloco]').forEach((el) => {
    const b = p.blocos[el.dataset.bloco];
    el.hidden = !b?.on;
    if (b) { el.style.gridColumn = `${b.x + 1} / span ${b.w}`; el.style.gridRow = `${b.y + 1} / span ${b.h}`; }
  });
}

// ---------- telas (toque no menu ou arraste) ----------
const PAGINAS = ['painel', 'emails', 'atalhos', 'mixer', 'espelho'];
const ESCOPO_PAGINA = { painel: 'ler', emails: 'ler', atalhos: 'atalhos', mixer: 'midia', espelho: 'espelho' };
let espelhoAtivo = false;
let permissoes = ['ler', 'midia', 'atalhos'];
// Esconde o que este aparelho não pode usar (o PC recusa de qualquer forma).
function aplicarPermissoes(lista) {
  if (!Array.isArray(lista)) return;
  permissoes = lista;
  for (const [pag, esc] of [['atalhos', 'atalhos'], ['espelho', 'espelho'], ['mixer', 'midia']]) {
    const b = document.querySelector(`[data-pagina="${pag}"]`);
    if (b) b.hidden = !lista.includes(esc);
  }
  if (!lista.includes(ESCOPO_PAGINA[pagina] ?? 'ler')) irPara('painel');
}
let esperaEspelho = null;
let pagina = 'painel';
function irPara(nome) {
  pagina = nome;
  for (const p of PAGINAS) $(p).hidden = p !== nome;
  document.querySelectorAll('[data-pagina]').forEach((b) => b.classList.toggle('atual', b.dataset.pagina === nome));
  atualizarEspelho();
}
// O espelho tenta primeiro o vídeo contínuo (mais fluido). Se nenhuma imagem chegar em 3 segundos
// (alguns WebViews não mostram esse tipo de vídeo), passa a pedir um quadro de cada vez.
let ciclo = 0;
let quadroN = 0;
let rtcPc = null;
function fecharRtc() {
  if (rtcPc) { try { rtcPc.close(); } catch {} rtcPc = null; }
  const v = $('telaVideo');
  v.onplaying = null;
  v.srcObject = null;
  v.hidden = true;
}
function esperarIce(pc) {
  return new Promise((ok) => {
    if (pc.iceGatheringState === 'complete') return ok();
    const ver = () => { if (pc.iceGatheringState === 'complete') { pc.removeEventListener('icegatheringstatechange', ver); ok(); } };
    pc.addEventListener('icegatheringstatechange', ver);
    setTimeout(ok, 1500);
  });
}
// Vídeo ao vivo (WebRTC, bem mais rápido). Sem servidores externos: conexão direta com o PC, na rede local.
// Devolve uma promessa que só resolve quando o vídeo realmente começou a tocar.
async function abrirRtc(vivo, aoCair) {
  if (typeof RTCPeerConnection !== 'function') throw new Error('sem WebRTC');
  const pc = (rtcPc = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' }));
  const video = $('telaVideo');
  pc.addTransceiver('video', { direction: 'recvonly' });
  let tocou = false;
  const comecou = new Promise((ok, falha) => {
    pc.ontrack = (e) => { video.srcObject = e.streams[0] ?? new MediaStream([e.track]); video.play().catch(() => {}); };
    video.onplaying = () => { tocou = true; ok(); };
    pc.onconnectionstatechange = () => {
      if (!['failed', 'closed', 'disconnected'].includes(pc.connectionState)) return;
      if (tocou) { if (vivo() && rtcPc === pc) aoCair(); } else falha(new Error('caiu'));
    };
    setTimeout(() => falha(new Error('tempo')), 6000);
  });
  await pc.setLocalDescription(await pc.createOffer());
  await esperarIce(pc);
  const r = await fetch('/api/espelho/rtc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sdp: pc.localDescription.sdp }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`rtc ${r.status}`);
  await pc.setRemoteDescription({ type: 'answer', sdp: (await r.json()).sdp });
  await comecou;
}
function atualizarEspelho() {
  const ver = pagina === 'espelho' && espelhoAtivo && permissoes.includes('espelho');
  $('espelhoVazio').hidden = ver;
  if (!ver) { $('tela').hidden = true; $('telaVideo').hidden = true; }
  const img = $('tela');
  if (ver && !ciclo) {
    const meu = (ciclo = Date.now());
    let recebeu = false;
    const vivo = () => ciclo === meu;
    const porQuadros = () => {
      const pedir = () => { if (vivo()) img.src = `/api/espelho/quadro?n=${(quadroN += 1)}`; };
      img.onload = () => { recebeu = true; $('espelhoEspera').hidden = true; setTimeout(pedir, 15); };
      img.onerror = () => { setTimeout(pedir, 600); };
      pedir();
    };
    const legado = () => {
      fecharRtc();
      img.hidden = false;
      img.onload = () => { recebeu = true; $('espelhoEspera').hidden = true; };
      img.onerror = () => { if (vivo() && !recebeu) porQuadros(); };
      img.src = '/api/espelho';
      clearTimeout(esperaEspelho);
      esperaEspelho = setTimeout(() => {
        if (!vivo() || recebeu) return;
        porQuadros();
        esperaEspelho = setTimeout(() => { if (vivo() && !recebeu) $('espelhoEspera').hidden = false; }, 4000);
      }, 3000);
    };
    // primeiro tenta o vídeo ao vivo; se não der, cai para as imagens de sempre
    img.hidden = true;
    abrirRtc(vivo, () => { if (vivo()) { recebeu = false; legado(); } })
      .then(() => { if (!vivo()) return fecharRtc(); $('telaVideo').hidden = false; recebeu = true; $('espelhoEspera').hidden = true; })
      .catch((e) => { console.warn('vídeo ao vivo indisponível:', e?.message); if (vivo()) legado(); else fecharRtc(); });
  }
  if (!ver && ciclo) { fecharRtc(); ciclo = 0; img.onload = null; img.onerror = null; img.removeAttribute('src'); clearTimeout(esperaEspelho); }
  if (!ver) $('espelhoEspera').hidden = true;
}

// ao sair da tela de e-mails, os novos passam a contar como vistos
function trocar(nome) {
  if (pagina === 'emails' && nome !== 'emails') marcarVistos();
  irPara(nome);
}
document.querySelectorAll('[data-pagina]').forEach((b) => b.addEventListener('click', () => trocar(b.dataset.pagina)));
let toque = null;
$('app').addEventListener('touchstart', (e) => {
  toque = e.target.id === 'volume' ? null : e.touches[0];
}, { passive: true });
$('app').addEventListener('touchend', (e) => {
  if (!toque) return;
  const dx = e.changedTouches[0].clientX - toque.clientX;
  const dy = e.changedTouches[0].clientY - toque.clientY;
  if (Math.abs(dx) > 80 && Math.abs(dx) > 2 * Math.abs(dy)) {
    const n = Math.max(0, Math.min(PAGINAS.length - 1, PAGINAS.indexOf(pagina) + (dx < 0 ? 1 : -1)));
    trocar(PAGINAS[n]);
  }
  toque = null;
}, { passive: true });


// ---------- mixer: volume de cada programa ----------
const NOMES_APP = { spotify: 'Spotify', chrome: 'Chrome', msedge: 'Edge', opera: 'Opera', firefox: 'Firefox', discord: 'Discord', robloxplayerbeta: 'Roblox', steam: 'Steam', steamwebhelper: 'Steam', vlc: 'VLC' };
let marcaMixer = '';
let mexendoMixer = 0;
function preencherMixer(lista = []) {
  $('mixerVazio').hidden = lista.length > 0;
  const marca = lista.map((x) => x.nome).join('|');
  if (marca !== marcaMixer) {
    marcaMixer = marca;
    $('mixerLista').replaceChildren(...lista.map((x) => {
      const linha = document.createElement('div');
      linha.className = 'mix';
      linha.dataset.app = x.nome;
      const nome = document.createElement('div');
      nome.className = 'nome';
      nome.textContent = NOMES_APP[x.nome] ?? x.nome.charAt(0).toUpperCase() + x.nome.slice(1);
      const barra = document.createElement('input');
      barra.type = 'range'; barra.min = '0'; barra.max = '100';
      barra.setAttribute('aria-label', `Volume de ${nome.textContent}`);
      const valor = document.createElement('div');
      valor.className = 'valor';
      let espera = 0;
      const mostrarValor = () => { barra.style.setProperty('--v', `${barra.value}%`); valor.textContent = barra.value; };
      barra.addEventListener('input', () => {
        mexendoMixer = Date.now();
        mostrarValor();
        clearTimeout(espera);
        espera = setTimeout(() => enviar('/api/mixer', { app: x.nome, valor: Number(barra.value) }), 120);
      });
      barra.addEventListener('change', () => { mexendoMixer = Date.now(); });
      linha.append(nome, barra, valor);
      return linha;
    }));
  }
  if (Date.now() - mexendoMixer < 2500) return;
  for (const x of lista) {
    const barra = $('mixerLista').querySelector(`[data-app="${CSS.escape(x.nome)}"] input`);
    if (!barra) continue;
    barra.value = String(x.vol);
    barra.style.setProperty('--v', `${x.vol}%`);
    barra.parentElement.querySelector('.valor').textContent = x.vol;
  }
}

// ---------- bateria dos aparelhos Bluetooth ----------
const ARQUIVOS_BT = { controle: 'png', fone: 'png', mouse: 'png', caixa: 'png', teclado: 'svg', bluetooth: 'svg' };
let marcaBt = '';
function preencherBluetooth(lista = []) {
  const marca = JSON.stringify(lista);
  if (marca === marcaBt) return;
  marcaBt = marca;
  $('bt').hidden = !lista.length;
  $('bt').replaceChildren(...lista.map((x) => {
    const d = document.createElement('div');
    d.className = x.nivel <= 20 ? 'bt baixa' : 'bt';
    d.title = `${x.nivel}%`;
    const tipo = ARQUIVOS_BT[x.tipo] ? x.tipo : 'bluetooth';
    const desenho = document.createElement('i');
    desenho.style.setProperty('--icone', `url(/icones/${tipo}.${ARQUIVOS_BT[tipo]})`);
    const n = document.createElement('span');
    n.textContent = `${x.nivel}%`;
    d.append(desenho, n);
    return d;
  }));
}

// ---------- e-mails ----------
const novos = new Set();
const conhecidos = new Set();
let maisRecente = null;
let caixa = { estado: 'ok', lista: [] };
let somLigado = true;
try { somLigado = localStorage.getItem('som') !== 'nao'; } catch {}

const SEM_EMAILS = {
  ok: 'Nenhum e-mail novo.',
  desligado: 'E-mails desligados. Ligue em E-mails, no app do PC.',
  bloqueado: 'O Windows está bloqueando as notificações. Veja em E-mails, no app do PC.',
  indisponivel: 'Não consegui ler os e-mails no PC.',
};

function linhaEmail(e) {
  const li = document.createElement('li');
  li.className = novos.has(e.id) ? 'email nova' : 'email';
  const d = new Date(e.quando);
  const hoje = d.toDateString() === new Date().toDateString();
  const hora = document.createElement('time');
  hora.textContent = d.toLocaleString('pt-BR', hoje ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit' });
  const de = document.createElement('b');
  de.textContent = e.de;
  const assunto = document.createElement('span');
  assunto.textContent = e.assunto || ' ';
  li.append(hora, de, assunto);
  return li;
}

let desenhado = '';
function desenharEmails() {
  const { estado, lista } = caixa;
  const marca = JSON.stringify([estado, lista, [...novos], new Date().toDateString()]);
  if (marca === desenhado) return;
  desenhado = marca;
  for (const [id, max] of [['resumo', 3], ['lista', 5]]) {
    if (lista.length) $(id).replaceChildren(...lista.slice(0, max).map(linhaEmail));
    else {
      const li = document.createElement('li');
      li.className = 'vazio';
      li.textContent = SEM_EMAILS[estado] ?? SEM_EMAILS.indisponivel;
      $(id).replaceChildren(li);
    }
  }
  $('contagem').textContent = novos.size ? `${novos.size} ${novos.size > 1 ? 'novos' : 'novo'}` : '';
  $('selo').hidden = !lista.length;
  $('selo').textContent = lista.length;
}

let audio = null;
function apitar() {
  if (!somLigado) return;
  try {
    audio ??= new AudioContext();
    audio.resume();
    [[880, 0], [1320, 0.16]].forEach(([nota, atraso]) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = nota;
      g.gain.setValueAtTime(0.15, audio.currentTime + atraso);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + atraso + 0.15);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + atraso);
      o.stop(audio.currentTime + atraso + 0.16);
    });
  } catch {}
}

let prazoChegou;
function avisarEmail(e) {
  $('chegouDe').textContent = e.de;
  $('chegouAssunto').textContent = e.assunto;
  $('chegou').hidden = false;
  clearTimeout(prazoChegou);
  prazoChegou = setTimeout(() => { $('chegou').hidden = true; }, 12000);
  navigator.vibrate?.([200, 100, 200]);
  apitar();
}

function preencherEmails(emails) {
  caixa = emails ?? { estado: 'indisponivel', lista: [] };
  const primeira = maisRecente === null;
  // "novo" é o que chegou depois de tudo que já foi visto, não o que só reapareceu na lista
  const chegaram = primeira ? [] : caixa.lista.filter((e) => !conhecidos.has(e.id) && e.quando > maisRecente);
  caixa.lista.forEach((e) => conhecidos.add(e.id));
  maisRecente = Math.max(maisRecente ?? 0, ...caixa.lista.map((e) => e.quando));
  chegaram.forEach((e) => novos.add(e.id));
  for (const id of novos) if (!caixa.lista.some((e) => e.id === id)) novos.delete(id);
  desenharEmails();
  if (chegaram.length) avisarEmail(chegaram[0]);
}

function marcarVistos() {
  novos.clear();
  $('chegou').hidden = true;
  desenharEmails();
}
$('chegou').addEventListener('click', () => { $('chegou').hidden = true; irPara('emails'); });
document.querySelector('.chegadas').addEventListener('click', () => irPara('emails'));
$('abrirOutlook').addEventListener('click', async () => {
  if (await enviar('/api/outlook', {})) { marcarVistos(); recado('Outlook aberto no PC.'); }
});
function mostrarSom() {
  $('som').textContent = somLigado ? 'Som ligado' : 'Som desligado';
  $('som').setAttribute('aria-pressed', String(somLigado));
}
$('som').addEventListener('click', () => {
  somLigado = !somLigado;
  try { localStorage.setItem('som', somLigado ? 'sim' : 'nao'); } catch {}
  mostrarSom();
  apitar();
});
mostrarSom();

// ---------- atalhos ----------
const ICONES = {
  print: 'M6 3v15h15M3 6h15v15',
  gravar: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  bug: 'M12 3 5 9l2 11 5 1 5-1 2-11zM5 9l7 3 7-3M12 12v9',
  anonima: 'M3 11h18M6 11l2-7h8l2 7M7 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM10 17h4',
  reuniao: 'M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M18 14a7 7 0 0 1 4 7',
  foco: 'M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9v4l3 2M9 2h6',
  dia: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  teams: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  spotify: 'M9 18V5l11-2v13M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  audio: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h4v6H6a2 2 0 0 1-2-2zM20 15h-4v6h2a2 2 0 0 0 2-2z',
  jogar: 'M7 8h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.2 2l-1-1.2h-5.6l-1 1.2A3 3 0 0 1 3 13v-1a4 4 0 0 1 4-4zM8 10.5v3M6.5 12h3M16 11.5h.01M18 13h.01',
  steam: 'M7 8h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.2 2l-1-1.2h-5.6l-1 1.2A3 3 0 0 1 3 13v-1a4 4 0 0 1 4-4zM8 10.5v3M6.5 12h3M16 11.5h.01M18 13h.01',
  roblox: 'M5 5l10-2 4 14-10 2zM10 10l3-.6.6 3-3 .6z',
  fecharjogo: 'M6 6l12 12M18 6L6 18',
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
let jogoAtual = null;
const duracao = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m} min`; };
let pastaAberta = null;
const ICONE_PASTA = 'M3 6h7l2 2h9v11H3z';
const ICONE_LINK = 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1';
const ICONE_TEXTO = 'M4 6h16M4 12h16M4 18h10';
const ICONE_SEQ = 'M5 5h14M5 12h14M5 19h14M9 3v4M15 10v4M9 17v4';
const GRUPOS = [
  ['Capturar', '', ['print', 'gravar', 'bug', 'anonima']],
  ['Reunião', '', ['reuniao', 'mic', 'audio', 'teams']],
  ['Rotina', '', ['dia', 'foco', 'spotify', 'bloquear']],
  ['Jogos', '', ['jogar', 'steam', 'roblox', 'fecharjogo']],
];

function rotular() {
  for (const { a, b, texto } of botoes) {
    if (a.tipo === 'mic') {
      texto.textContent = micMudo ? 'Mic mutado' : a.nome;
      b.classList.toggle('alerta', micMudo);
    }
    if (a.tipo === 'fecharjogo') {
      texto.textContent = jogoAtual ? `Fechar ${jogoAtual.nome.slice(0, 18)} · ${duracao(Date.now() - jogoAtual.desde)}` : 'Fechar jogo';
      b.style.opacity = jogoAtual ? '' : '0.5';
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

// cada coluna comporta 4 botões; o que passar vai para a coluna seguinte
function blocosDe(nome, botoesDoBloco) {
  const blocos = [];
  for (let i = 0; i < Math.max(1, botoesDoBloco.length); i += 4) {
    const grupo = document.createElement('section');
    grupo.className = 'grupo';
    const titulo = document.createElement('h2');
    titulo.textContent = i === 0 ? nome : `${nome} (cont.)`;
    grupo.append(titulo, ...botoesDoBloco.slice(i, i + 4));
    blocos.push(grupo);
  }
  return blocos;
}

function desenharAtalhos() {
  const porId = (id) => botoes.find((x) => x.a.id === id);
  const pasta = pastaAberta && porId(pastaAberta)?.a;
  if (pasta) {
    const voltar = document.createElement('button');
    voltar.type = 'button';
    voltar.textContent = '← Voltar';
    voltar.addEventListener('click', () => { pastaAberta = null; desenharAtalhos(); });
    const filhos = pasta.itens.flatMap((id) => (porId(id) ? [porId(id).b] : []));
    $('atalhos').replaceChildren(...blocosDe(pasta.nome, [voltar, ...filhos]));
    return rotular();
  }
  pastaAberta = null;
  const dentro = new Set(botoes.flatMap((x) => x.a.itens ?? []));
  const nosGrupos = new Set(GRUPOS.flatMap((g) => g[2]));
  const outros = botoes.filter((x) => !nosGrupos.has(x.a.id) && !dentro.has(x.a.id)).map((x) => x.a.id);
  const fixos = GRUPOS.map(([nome, , ids]) => blocosDe(nome, ids.flatMap((id) => (porId(id) ? [porId(id).b] : []))));
  const meus = outros.length ? [blocosDe('Meus botões', outros.map((id) => porId(id).b))] : [];
  $('atalhos').replaceChildren(...[...fixos, ...meus].flat());
  rotular();
}

async function carregarAtalhos() {
  let lista;
  try {
    const r = await fetch('/api/atalhos');
    if (!r.ok) return;
    lista = await r.json();
  } catch { return; }
  botoes = lista.slice(0, 60).map((a) => {
    const b = document.createElement('button');
    b.type = 'button';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const traco = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    traco.setAttribute('d', ICONES[a.id] ?? (a.tipo === 'pasta' ? ICONE_PASTA : a.tipo === 'texto' ? ICONE_TEXTO : a.seq ? ICONE_SEQ : a.tipo === 'abrir' ? ICONE_LINK : ICONES.foco));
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
      if (a.tipo === 'pasta') { pastaAberta = a.id; return desenharAtalhos(); }
      if (a.tipo === 'fecharjogo' && !jogoAtual) return recado('Nenhum jogo aberto agora.');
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
  desenharAtalhos();
  rotular();
}

// ---------- player e volume ----------
document.querySelectorAll('[data-midia]').forEach((b) => b.addEventListener('click', async () => {
  if (await enviar('/api/midia', { acao: b.dataset.midia })) atualizar();
}));
let mexendoVolume = 0;
const pintarVolume = () => $('volume').style.setProperty('--v', `${$('volume').value}%`);
$('volume').addEventListener('input', () => { mexendoVolume = Date.now(); $('volumeTexto').textContent = $('volume').value; pintarVolume(); });
$('volume').addEventListener('change', () => { mexendoVolume = Date.now(); enviar('/api/volume', { valor: Number($('volume').value) }); });

let versaoCapa = null;
$('capa').addEventListener('load', () => { $('capa').hidden = false; });
$('capa').addEventListener('error', () => { $('capa').hidden = true; versaoCapa = null; });
const minutos = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;

// A barra anda sozinha entre as leituras do PC (que chegam a cada poucos segundos), então fica fluida.
let faixa = { chave: '', pos: 0, dur: 0, tocando: false, t0: 0 };
function estimada() {
  if (!faixa.dur) return 0;
  const passou = faixa.tocando ? (performance.now() - faixa.t0) / 1000 : 0;
  return Math.min(faixa.dur, faixa.pos + passou);
}
function sincronizarFaixa(m) {
  if (!m?.duracao) { faixa = { chave: '', pos: 0, dur: 0, tocando: false, t0: performance.now() }; return; }
  const chave = `${m.titulo}|${m.artista}|${m.duracao}`;
  const agora = performance.now();
  // se a nossa estimativa já está quase igual à do PC, mantém (evita tremer); se saltou (pulou a música ou avançou), pula junto
  const perto = chave === faixa.chave && faixa.tocando === m.tocando && Math.abs(estimada() - m.posicao) < 1.2;
  if (!perto) faixa = { chave, pos: m.posicao, dur: m.duracao, tocando: m.tocando, t0: agora };
  else faixa.dur = m.duracao;
}
let ultimoSegundo = -1;
let ultimaFracao = -1;
function desenharFaixa() {
  const e = estimada();
  const f = faixa.dur ? Math.min(1, e / faixa.dur) : 0;
  if (Math.abs(f - ultimaFracao) > 0.0004 || f === 0) { ultimaFracao = f; $('progresso').style.transform = `scaleX(${f})`; }
  const seg = faixa.dur ? Math.floor(e) : -1;
  if (seg !== ultimoSegundo) { ultimoSegundo = seg; $('posicao').textContent = faixa.dur ? minutos(e) : ''; }
  requestAnimationFrame(desenharFaixa);
}
requestAnimationFrame(desenharFaixa);

function preencherControle(d) {
  const m = d.musica;
  if (d.capa !== versaoCapa) {
    versaoCapa = d.capa;
    $('capa').hidden = true;
    if (d.capa) $('capa').src = `/api/capa?v=${d.capa}`;
  }
  sincronizarFaixa(m);
  $('duracao').textContent = m?.duracao ? minutos(Math.floor(m.duracao)) : '';
  $('titulo').textContent = m?.titulo || 'Nada tocando';
  $('artista').textContent = m?.artista || '';
  $('fonte').textContent = /spotify/i.test(m?.app ?? '') ? 'Spotify' : '';
  $('iconeTocar').setAttribute('d', m?.tocando ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M7 4v16l13-8z');
  if (d.volume != null && Date.now() - mexendoVolume > 3000) {
    $('volume').value = d.volume;
    $('volumeTexto').textContent = d.volume;
    pintarVolume();
  }
  micMudo = d.micMudo === true;
  rotular();
}

const virgula = (n, casas = 1) => n.toFixed(casas).replace('.', ',');
const GB = 1024 ** 3;
const picosRede = [];

function carga(id, pct, avisa = true) {
  const barra = $(`${id}Carga`);
  const v = Math.max(0, Math.min(100, pct ?? 0));
  barra.style.width = `${Math.ceil(v / 10) * 10}%`;
  barra.classList.toggle('cheia', avisa && v >= 90);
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

// Deixa o nome do hardware curto: tira (R), (TM), "CPU @ 3.4GHz" e afins.
const limparNome = (t = '') => t.replace(/\((R|TM|r|tm)\)/g, '').replace(/\s+(CPU|Processor)\b.*$/i, '').replace(/\s+@.*$/, '').replace(/^\d+(st|nd|rd|th) Gen\s+/i, '').replace(/\s+/g, ' ').trim();

function preencher(d) {
  $('cpuValor').textContent = d.cpu.uso ?? '—';
  $('cpuNome').textContent = limparNome(d.cpu.nome) || 'Processador';
  $('cpuDetalhe').textContent = d.cpu.nucleos ? `${d.cpu.nucleos} threads` : '';
  carga('cpu', d.cpu.uso);

  $('gpuValor').textContent = d.gpu?.uso ?? '—';
  $('gpuNome').textContent = limparNome(d.gpu?.nome) || 'Placa de vídeo';
  const sensores = [d.gpu?.temp != null && `${d.gpu.temp} °C`, d.gpu?.watts != null && `${d.gpu.watts} W`].filter(Boolean);
  $('gpuDetalhe').textContent = sensores.length ? sensores.join(' · ') : d.gpu ? 'sem sensores' : 'Sem leitura';
  carga('gpu', d.gpu?.uso);

  const pct = Math.round((100 * d.ram.usada) / d.ram.total);
  $('ramValor').textContent = virgula(d.ram.usada / GB);
  $('ramNome').textContent = `${virgula(d.ram.usada / GB)} de ${virgula(d.ram.total / GB)} GB`;
  $('ramDetalhe').textContent = `${pct}% em uso · livre ${virgula((d.ram.total - d.ram.usada) / GB)} GB`;
  carga('ram', pct);

  if (d.rede) {
    const [v, un] = velocidade(d.rede.desce);
    $('redeValor').textContent = v;
    $('redeUn').textContent = un;
    $('redeNome').textContent = `↓ ${v} ${un}`;
    $('redeDetalhe').textContent = `↑ ${velocidade(d.rede.sobe).join(' ')}`;
    picosRede.push(d.rede.desce);
    if (picosRede.length > 60) picosRede.shift();
    carga('rede', (100 * d.rede.desce) / Math.max(...picosRede, 1024 ** 2), false);
  } else {
    $('redeValor').textContent = '—';
    carga('rede', 0);
    $('redeNome').textContent = 'Sem leitura';
    $('redeDetalhe').textContent = '';
  }

  const c = d.clima;
  $('temp').textContent = c ? `${c.temp}°` : '—';
  $('tempo').textContent = c ? descricao(c.codigo) : 'Clima indisponível';
  $('faixa').textContent = c ? `↑${c.max}° ↓${c.min}° · sensação ${c.sensacao}°` : '';
}

function conexao(ok) {
  $('ponto').classList.toggle('ok', ok);
  $('app').classList.toggle('parado', !ok);
  if (!ok) $('statusTexto').textContent = 'Sem conexão com o PC. Dados parados.';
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
    $('statusTexto').textContent = d.micMudo ? `${d.pc} conectado, microfone mutado` : `${d.pc} conectado`;
    preencher(d);
    preencherControle(d);
    jogoAtual = d.jogo ?? null;
    preencherMixer(d.mixer);
    rotular();
    preencherEmails(d.emails);
    preencherBluetooth(d.bluetooth);
    aplicarPainel(d.painel);
    aplicarPermissoes(d.permissoes);
    if (espelhoAtivo !== Boolean(d.espelho?.ativo)) { espelhoAtivo = Boolean(d.espelho?.ativo); atualizarEspelho(); }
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
