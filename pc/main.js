import { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, dialog, shell } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { iniciarServidor, listarIps } from './servidor/server.js';
import { lerAtalhos, salvarAtalhos } from './servidor/controle.js';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
let janela = null;
let bandeja = null;
let servidor = null;
let saindo = false;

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
    autostart: app.getLoginItemSettings().openAtLogin,
    versao: app.getVersion(),
    emails: servidor.emails(),
    local: servidor.local(),
  };
}

app.whenReady().then(async () => {
  try {
    servidor = await iniciarServidor({
      pasta: path.join(app.getPath('userData'), 'dados'),
      aoMudar: () => janela?.webContents.send('mudou'),
    });
  } catch (e) {
    dialog.showErrorBox('Deck de Mesa', e.code === 'EADDRINUSE'
      ? 'A porta 3443 já está em uso. Feche a janela preta da versão antiga e abra de novo.'
      : e.message);
    app.quit();
    return;
  }

  ipcMain.handle('estado', estado);
  ipcMain.handle('gerarCodigo', () => { servidor.novoCodigo(); return estado(); });
  ipcMain.handle('revogar', () => { servidor.revogar(); return estado(); });
  ipcMain.handle('atalhos', () => lerAtalhos());
  ipcMain.handle('salvarAtalhos', (_e, lista) => { if (Array.isArray(lista)) salvarAtalhos(lista); return lerAtalhos(); });
  ipcMain.handle('modoEmails', (_e, modo) => { servidor.definirModoEmails(String(modo)); return estado(); });
  ipcMain.handle('buscarCidade', async (_e, nome) => { try { return { ok: true, lista: await servidor.buscarCidades(nome) }; } catch (e) { return { ok: false, erro: e.message }; } });
  ipcMain.handle('definirCidade', (_e, c) => { servidor.definirLocal({ nome: c?.nome, lat: Number(c?.lat), lon: Number(c?.lon) }); return estado(); });
  ipcMain.handle('testarEmail', () => servidor.testarEmail());
  // endereço fixo: a janela não escolhe o que o Windows abre
  ipcMain.handle('privacidade', () => shell.openExternal('ms-settings:privacy-notifications'));
  ipcMain.handle('autostart', (_e, ligado) => {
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

app.on('before-quit', () => { saindo = true; });
app.on('window-all-closed', () => {});
