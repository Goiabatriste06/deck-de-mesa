import { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, dialog, shell, desktopCapturer, session } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { ehAdministrador } from './servidor/seguranca.js';
import { iniciarServidor, listarIps } from './servidor/server.js';
import { criarSunshine } from './servidor/sunshine.js';
import { lerAtalhos, salvarAtalhos, criarAtalho, apagarAtalho } from './servidor/controle.js';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
let janela = null;
let bandeja = null;
let servidor = null;
let saindo = false;
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns'); // o celular precisa do IP real do PC, não de um nome .local
let sunshine = null;
let captura = null;
let rtcN = 0;
const rtcEsperando = new Map();
let espelhoFonte = null;
let espelhoErro = '';
let espelhando = null; // nome da janela transmitida, só na memória

if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => abrir());

function abrir() {
  if (janela) { janela.show(); janela.focus(); return; }
  janela = new BrowserWindow({
    width: 860, height: 600, minWidth: 720, minHeight: 520,
    title: 'Deck de Mesa', backgroundColor: '#121214', autoHideMenuBar: true,
    icon: path.join(RAIZ, 'icone.png'),
    webPreferences: { preload: path.join(RAIZ, 'janela', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  janela.removeMenu();
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  janela.webContents.on('will-navigate', (e) => e.preventDefault());
  janela.loadFile(path.join(RAIZ, 'janela', 'index.html'));
  // fechar só esconde: o servidor continua na bandeja
  janela.on('close', (e) => { if (!saindo) { e.preventDefault(); janela.hide(); } });
}

let admin = false;
let pedidoAvisado = null;

async function estado() {
  const codigo = servidor.codigoAtual();
  const ips = listarIps();
  let qr = null;
  if (codigo && ips.length) {
    const link = `deckdemesa://parear?h=${ips.slice(0, 4).join(',')}&p=${servidor.porta}&f=${servidor.fingerprint}&c=${codigo.codigo}`;
    qr = await QRCode.toDataURL(link, { margin: 2, width: 280 });
  }
  return {
    ips, porta: servidor.porta, fingerprint: servidor.fingerprint,
    codigo: codigo?.codigo ?? null, expira: codigo?.expira ?? null, qr,
    aparelhos: servidor.aparelhos(),
    pendente: servidor.pendente(),
    atividade: servidor.atividade(40),
    seguranca: servidor.resumoSeguranca(),
    backups: servidor.backupListar(),
    admin,
    autostart: app.getLoginItemSettings().openAtLogin,
    versao: app.getVersion(),
    emails: servidor.emails(),
    emailsFontes: servidor.emailsFontes(),
    local: servidor.local(),
    sunshine: { disponivel: sunshine?.disponivel() ?? false, rodando: sunshine?.rodando() ?? false, erro: sunshine?.erro() ?? '' },
    espelho: { ativo: servidor.espelho.ativo(), nome: espelhando, erro: espelhoErro, assistindo: servidor.rtcAtivos() },
    painel: servidor.painel(), temas: servidor.temas(), fontes: servidor.fontes(), blocos: servidor.blocos(),
  };
}

const ehNossa = (nome) => /^Deck de Mesa$/i.test(nome);

async function janelasAbertas() {
  const fontes = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: false });
  // telas inteiras ficam no começo: servem de plano B quando uma janela sai preta
  return fontes
    .filter((f) => f.id.startsWith('screen:') || (f.name.trim() && !ehNossa(f.name)))
    .map((f, i) => (f.id.startsWith('screen:') ? { ...f, name: `Tela inteira ${f.display_id ? '' : ''}${fontes.filter((x) => x.id.startsWith('screen:')).indexOf(f) + 1}` } : f))
    .sort((a, b) => Number(b.id.startsWith('screen:')) - Number(a.id.startsWith('screen:')));
}

function pararEspelho() {
  if (espelhando) servidor?.auditar('espelho_desligado', espelhando);
  espelhoErro = '';
  const c = captura;
  captura = null;
  espelhando = null;
  if (c && !c.isDestroyed()) c.destroy();
  servidor?.rtcTodosFim();
  for (const [n, p] of rtcEsperando) { clearTimeout(p.t); p.falha(new Error('parou')); rtcEsperando.delete(n); }
  servidor?.espelho.parar();
}

async function iniciarEspelho(id) {
  if (typeof id !== 'string') return;
  const fonte = (await janelasAbertas()).find((f) => f.id === id);
  if (!fonte) return;
  pararEspelho();
  const sessao = session.fromPartition('espelho');
  // a janela escondida só consegue capturar a janela que o dono escolheu
  sessao.setDisplayMediaRequestHandler((_req, resposta) => resposta({ video: fonte }));
  captura = new BrowserWindow({
    show: false, width: 400, height: 300,
    webPreferences: { preload: path.join(RAIZ, 'espelho', 'preload.cjs'), partition: 'espelho', contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  captura.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  captura.webContents.on('will-navigate', (e) => e.preventDefault());
  captura.on('closed', () => { if (espelhando) pararEspelho(); janela?.webContents.send('mudou'); });
  espelhando = fonte.name;
  espelhoFonte = fonte.id;
  espelhoErro = '';
  servidor.espelho.iniciar();
  servidor.auditar('espelho_ligado', fonte.name);
  captura.webContents.on('console-message', (_e, nivel, msg) => { if (nivel >= 3) espelhoErro = `captura: ${String(msg).slice(0, 100)}`; });
  captura.webContents.on('render-process-gone', () => { espelhoErro = 'o processo de captura travou'; pararEspelho(); janela?.webContents.send('mudou'); });
  captura.webContents.on('did-fail-load', () => { espelhoErro = 'a janela de captura não abriu'; pararEspelho(); janela?.webContents.send('mudou'); });
  await captura.loadFile(path.join(RAIZ, 'espelho', 'captura.html'));
}

app.whenReady().then(async () => {
  admin = await ehAdministrador();
  try {
    servidor = await iniciarServidor({
      pasta: path.join(app.getPath('userData'), 'dados'),
      aoMudar: () => {
        janela?.webContents.send('mudou');
        // pedido novo de pareamento: traz a janela para a frente, porque quem decide é o dono
        const p = servidor?.pendente?.();
        if (p && p.id !== pedidoAvisado && janela) { pedidoAvisado = p.id; janela.show(); janela.focus(); }
      },
    });
  } catch (e) {
    dialog.showErrorBox('Deck de Mesa', e.code === 'EADDRINUSE'
      ? 'A porta 3443 já está em uso. Feche a janela preta da versão antiga e abra de novo.'
      : e.message);
    app.quit();
    return;
  }

  // Sunshine (streaming de tela com pouco atraso) vai dentro do instalador, em resources/sunshine
  sunshine = criarSunshine({
    pasta: path.join(app.getPath('userData'), 'dados'),
    binario: process.env.DECK_SUNSHINE || path.join(process.resourcesPath, 'sunshine', 'sunshine.exe'),
    aoMudar: () => { if (!sunshine.rodando()) servidor.espelho.parar(); janela?.webContents.send('mudou'); },
  });
  servidor.definirSunshine(sunshine);

  // só a janela principal do app pode mexer em pareamento, permissões e atalhos
  const handle = (canal, fn) => ipcMain.handle(canal, (e, ...args) => {
    if (!janela || e.sender !== janela.webContents) throw new Error('recusado');
    return fn(e, ...args);
  });
  handle('estado', estado);
  handle('painelSalvar', (_e, p) => { servidor.definirPainel(p); return estado(); });
  handle('painelPadrao', () => { servidor.restaurarPainel(); return estado(); });
  handle('espelhoJanelas', async () => (await janelasAbertas()).map((f) => ({ id: f.id, nome: f.name, miniatura: f.thumbnail.toDataURL() })));
  handle('espelhoIniciar', async (_e, id) => { await iniciarEspelho(id); return estado(); });
  handle('espelhoParar', () => { pararEspelho(); return estado(); });
  handle('sunshineLigar', async () => { if (await sunshine.ligar()) { servidor.espelho.iniciar(); servidor.auditar('espelho_ligado', 'sunshine'); } return estado(); });
  handle('sunshineDesligar', () => { if (sunshine.rodando()) servidor.auditar('espelho_desligado', 'sunshine'); sunshine.desligar(); servidor.espelho.parar(); return estado(); });
  servidor.definirRtc({
    oferta: (id, sdp) => new Promise((ok, falha) => {
      if (!captura || captura.isDestroyed()) return falha(new Error('sem captura'));
      const n = (rtcN += 1);
      const t = setTimeout(() => { rtcEsperando.delete(n); falha(new Error('tempo')); }, 8000);
      rtcEsperando.set(n, { ok, falha, t, wc: captura.webContents });
      captura.webContents.send('rtc:oferta', { n, id, sdp });
    }),
    encerrar: (id) => { if (captura && !captura.isDestroyed()) captura.webContents.send('rtc:encerrar', { id }); },
  });
  ipcMain.on('rtcResposta', (e, m) => {
    const p = rtcEsperando.get(m?.n);
    if (!p || e.sender !== p.wc) return;
    rtcEsperando.delete(m.n);
    clearTimeout(p.t);
    if (typeof m.sdp === 'string' && m.sdp && !m.erro) p.ok(m.sdp);
    else p.falha(new Error('recusado'));
  });
  ipcMain.on('rtcFim', (e, id) => {
    if (captura && e.sender === captura.webContents && typeof id === 'string' && id.length <= 40) servidor.rtcFim(id);
  });
  ipcMain.on('espelhoFim', (e) => { if (captura && e.sender === captura.webContents) { pararEspelho(); janela?.webContents.send('mudou'); } });
  handle('gerarCodigo', () => { servidor.novoCodigo(); return estado(); });
  handle('revogar', () => { servidor.revogar(); return estado(); });
  handle('revogarAparelho', (_e, id) => { servidor.revogarAparelho(id); return estado(); });
  handle('aprovar', (_e, id, escopos) => { servidor.aprovar(String(id), Array.isArray(escopos) ? escopos.map(String) : undefined); return estado(); });
  handle('recusar', (_e, id) => { servidor.recusar(String(id)); return estado(); });
  handle('backupFazer', () => { servidor.backupFazer(); return estado(); });
  handle('backupRestaurar', async (_e, nome) => { const ok = servidor.backupRestaurar(String(nome)); return { ok, estado: await estado() }; });
  handle('atalhos', () => lerAtalhos());
  handle('criarAtalho', (_e, def) => ({ ...criarAtalho(def && typeof def === 'object' ? def : {}), lista: lerAtalhos() }));
  handle('apagarAtalho', (_e, id) => { apagarAtalho(String(id)); return lerAtalhos(); });
  handle('salvarAtalhos', (_e, lista) => { if (Array.isArray(lista)) salvarAtalhos(lista); return lerAtalhos(); });
  handle('bluetoothDiagnostico', () => servidor.bluetoothDiagnostico());
  handle('emailsDiagnostico', () => servidor.emailsDiagnostico());
  handle('emailsFontes', (_e, lista) => { servidor.definirEmailsFontes(lista); return estado(); });
  handle('modoEmails', (_e, modo) => { servidor.definirModoEmails(String(modo)); return estado(); });
  handle('buscarCidade', async (_e, nome) => { try { return { ok: true, lista: await servidor.buscarCidades(nome) }; } catch (e) { return { ok: false, erro: e.message }; } });
  handle('definirCidade', (_e, c) => { servidor.definirLocal({ nome: c?.nome, lat: Number(c?.lat), lon: Number(c?.lon) }); return estado(); });
  handle('testarEmail', () => servidor.testarEmail());
  // endereço fixo: a janela não escolhe o que o Windows abre
  handle('privacidade', () => shell.openExternal('ms-settings:privacy-notifications'));
  handle('autostart', (_e, ligado) => {
    app.setLoginItemSettings({ openAtLogin: Boolean(ligado), args: ['--escondido'] });
    return estado();
  });

  bandeja = new Tray(nativeImage.createFromPath(path.join(RAIZ, 'icone.png')).resize({ width: 16, height: 16 }));
  bandeja.setToolTip('Deck de Mesa');
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir', click: abrir },
    { type: 'separator' },
    { label: 'Sair', click: () => app.quit() },
  ]));
  bandeja.on('click', abrir);

  if (!process.argv.includes('--escondido')) abrir();
});

app.on('before-quit', () => { saindo = true; pararEspelho(); sunshine?.desligar(); });
app.on('window-all-closed', () => {});
