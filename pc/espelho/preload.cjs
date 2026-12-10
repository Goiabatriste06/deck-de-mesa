const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('captura', {
  quadro: (dados) => ipcRenderer.send('quadro', dados),
  aviso: (tipo) => ipcRenderer.send('espelhoAviso', tipo),
  fim: () => ipcRenderer.send('espelhoFim'),
});
