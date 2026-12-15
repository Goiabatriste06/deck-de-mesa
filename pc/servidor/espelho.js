import { EventEmitter } from 'node:events';

// Só guarda se a transmissão está ligada. O vídeo em si vai por WebRTC (ver server.js, /api/espelho/rtc);
// não existe mais envio por imagens: ou transmite como vídeo ao vivo, ou não transmite.
export function criarEspelho() {
  const eventos = new EventEmitter();
  let ativo = false;
  return {
    ativo: () => ativo,
    iniciar() { ativo = true; eventos.emit('estado'); },
    parar() { ativo = false; eventos.emit('estado'); },
    onEstado: (fn) => eventos.on('estado', fn),
  };
}
