const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('captura', {
  quadro: (dados) => ipcRenderer.send('quadro', dados),
  aviso: (tipo) => ipcRenderer.send('espelhoAviso', tipo),
  fim: () => ipcRenderer.send('espelhoFim'),
  aoReceberOferta: (fn) => ipcRenderer.on('rtc:oferta', (_e, m) => fn(m)),
  aoEncerrar: (fn) => ipcRenderer.on('rtc:encerrar', (_e, m) => fn(m)),
  respostaOferta: (n, sdp, erro) => ipcRenderer.send('rtcResposta', { n, sdp, erro }),
  parFim: (id) => ipcRenderer.send('rtcFim', id),
});
