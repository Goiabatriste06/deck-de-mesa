const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deck', {
  estado: () => ipcRenderer.invoke('estado'),
  gerarCodigo: () => ipcRenderer.invoke('gerarCodigo'),
  revogar: () => ipcRenderer.invoke('revogar'),
  atalhos: () => ipcRenderer.invoke('atalhos'),
  salvarAtalhos: (lista) => ipcRenderer.invoke('salvarAtalhos', lista),
  autostart: (ligado) => ipcRenderer.invoke('autostart', ligado),
  aoMudar: (fn) => ipcRenderer.on('mudou', () => fn()),
});
