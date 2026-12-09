const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deck', {
  estado: () => ipcRenderer.invoke('estado'),
  gerarCodigo: () => ipcRenderer.invoke('gerarCodigo'),
  revogar: () => ipcRenderer.invoke('revogar'),
  atalhos: () => ipcRenderer.invoke('atalhos'),
  salvarAtalhos: (lista) => ipcRenderer.invoke('salvarAtalhos', lista),
  autostart: (ligado) => ipcRenderer.invoke('autostart', ligado),
  modoEmails: (modo) => ipcRenderer.invoke('modoEmails', modo),
  testarEmail: () => ipcRenderer.invoke('testarEmail'),
  privacidade: () => ipcRenderer.invoke('privacidade'),
  aoMudar: (fn) => ipcRenderer.on('mudou', () => fn()),
});
