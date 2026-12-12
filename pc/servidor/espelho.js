import { EventEmitter } from 'node:events';

const LIMITE_QUADRO = 4 * 1024 * 1024;
const LIMITE_TELAS = 4;

// Guarda o último quadro da janela escolhida e entrega, como vídeo MJPEG,
// só para quem já está pareado. Nada é gravado em disco.
export function criarEspelho() {
  const eventos = new EventEmitter();
  eventos.setMaxListeners(LIMITE_TELAS + 2);
  let ativo = false;
  let ultimo = null;
  let telas = 0;
  let total = 0;
  let ultimaEm = 0;

  const escrever = (res, quadro) => {
    if (res.writableNeedDrain) return; // celular lento: pula o quadro em vez de acumular
    res.write(`--quadro\r\nContent-Type: image/jpeg\r\nContent-Length: ${quadro.length}\r\n\r\n`);
    res.write(quadro);
    res.write('\r\n');
  };

  return {
    ativo: () => ativo,
    ultimo: () => ultimo,
    info: () => ({ total, ultimaHa: ultimaEm ? Date.now() - ultimaEm : null, tamanho: ultimo ? ultimo.length : 0 }),
    iniciar() { ativo = true; ultimo = null; total = 0; ultimaEm = 0; eventos.emit('estado'); },
    parar() { ativo = false; ultimo = null; eventos.emit('fim'); eventos.emit('estado'); },
    onEstado: (fn) => eventos.on('estado', fn),
    quadro(dados) {
      if (!ativo || !Buffer.isBuffer(dados) || dados.length === 0 || dados.length > LIMITE_QUADRO) return false;
      // só aceita JPEG de verdade
      if (dados[0] !== 0xff || dados[1] !== 0xd8) return false;
      ultimo = dados;
      total += 1;
      ultimaEm = Date.now();
      eventos.emit('quadro', dados);
      return true;
    },
    assistir(req, res, cabecalhos) {
      if (!ativo) { res.writeHead(404, cabecalhos); return res.end(); }
      if (telas >= LIMITE_TELAS) { res.writeHead(429, cabecalhos); return res.end(); }
      telas += 1;
      res.writeHead(200, { ...cabecalhos, 'Content-Type': 'multipart/x-mixed-replace; boundary=quadro' });
      const novo = (q) => escrever(res, q);
      const fim = () => res.end();
      eventos.on('quadro', novo);
      eventos.once('fim', fim);
      if (ultimo) escrever(res, ultimo);
      res.on('close', () => { telas -= 1; eventos.off('quadro', novo); eventos.off('fim', fim); });
    },
  };
}
