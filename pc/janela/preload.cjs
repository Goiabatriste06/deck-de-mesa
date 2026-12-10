const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deck', {
  estado: () => ipcRenderer.invoke('estado'),
  gerarCodigo: () => ipcRenderer.invoke('gerarCodigo'),
  revogar: () => ipcRenderer.invoke('revogar'),
  atalhos: () => ipcRenderer.invoke('atalhos'),
  salvarAtalhos: (lista) => ipcRenderer.invoke('salvarAtalhos', lista),
  autostart: (ligado) => ipcRenderer.invoke('autostart', ligado),
  modoEmails: (modo) => ipcRenderer.invoke('modoEmails', modo),
  buscarCidade: (nome) => ipcRenderer.invoke('buscarCidade', nome),
  definirCidade: (c) => ipcRenderer.invoke('definirCidade', c),
  testarEmail: () => ipcRenderer.invoke('testarEmail'),
  privacidade: () => ipcRenderer.invoke('privacidade'),
  espelhoJanelas: () => ipcRenderer.invoke('espelhoJanelas'),
  espelhoIniciar: (id) => ipcRenderer.invoke('espelhoIniciar', id),
  espelhoParar: () => ipcRenderer.invoke('espelhoParar'),
  painelSalvar: (p) => ipcRenderer.invoke('painelSalvar', p),
  painelPadrao: () => ipcRenderer.invoke('painelPadrao'),
  emailsDiagnostico: () => ipcRenderer.invoke('emailsDiagnostico'),
  emailsFontes: (l) => ipcRenderer.invoke('emailsFontes', l),
  bluetoothDiagnostico: () => ipcRenderer.invoke('bluetoothDiagnostico'),
  aoMudar: (fn) => ipcRenderer.on('mudou', () => fn()),
});
