const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('captura', {
  quadro: (dados) => ipcRenderer.send('quadro', dados),
  fim: () => ipcRenderer.send('espelhoFim'),
});
