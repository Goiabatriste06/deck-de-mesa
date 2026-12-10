// Janela escondida: pega o vídeo da janela escolhida e manda quadros JPEG para o app.
// Lê os quadros direto da trilha (MediaStreamTrackProcessor), sem depender de um <video>
// desenhado na tela, que pode sair preto quando a janela está escondida.
const LARGURA_MAX = 1280;
const QUADROS_POR_SEGUNDO = 15;
const INTERVALO = 1000 / QUADROS_POR_SEGUNDO;

async function comecar() {
  const fluxo = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
  const trilha = fluxo.getVideoTracks()[0];
  trilha.addEventListener('ended', () => window.captura.fim());
  if (typeof MediaStreamTrackProcessor === 'function') await porQuadros(trilha);
  else await porVideo(fluxo);
}

// Avisa o app se a imagem estiver saindo toda preta (ou nem chegando), para o dono tentar outra janela.
let pretos = 0;
let ultimoAviso = '';
let recebeu = false;
const amostra = new OffscreenCanvas(32, 18);
function conferir(imagem) {
  const g = amostra.getContext('2d', { willReadFrequently: true });
  g.drawImage(imagem, 0, 0, 32, 18);
  const px = g.getImageData(0, 0, 32, 18).data;
  let claro = false;
  for (let i = 0; i < px.length; i += 4) if (px[i] > 12 || px[i + 1] > 12 || px[i + 2] > 12) { claro = true; break; }
  pretos = claro ? 0 : pretos + 1;
  const aviso = pretos >= 20 ? 'preto' : '';
  if (aviso !== ultimoAviso) { ultimoAviso = aviso; window.captura.aviso(aviso); }
}
setTimeout(() => { if (!recebeu) window.captura.aviso('semquadros'); }, 5000);

let contador = 0;
async function enviarImagem(imagem, largura, altura) {
  recebeu = true;
  if (contador++ % 5 === 0) conferir(imagem);
  const escala = Math.min(1, LARGURA_MAX / largura);
  const tela = new OffscreenCanvas(Math.round(largura * escala), Math.round(altura * escala));
  tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height);
  const blob = await tela.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
  window.captura.quadro(await blob.arrayBuffer());
}

async function porQuadros(trilha) {
  const leitor = new MediaStreamTrackProcessor({ track: trilha }).readable.getReader();
  let ultimo = 0;
  for (;;) {
    const { value: quadro, done } = await leitor.read();
    if (done) return window.captura.fim();
    const agora = performance.now();
    if (agora - ultimo >= INTERVALO) {
      ultimo = agora;
      try { await enviarImagem(quadro, quadro.displayWidth, quadro.displayHeight); } catch {}
    }
    quadro.close();
  }
}

async function porVideo(fluxo) {
  const video = document.getElementById('v');
  video.srcObject = fluxo;
  await video.play();
  let ocupado = false;
  setInterval(async () => {
    if (ocupado || !video.videoWidth) return;
    ocupado = true;
    try { await enviarImagem(video, video.videoWidth, video.videoHeight); } catch {}
    ocupado = false;
  }, INTERVALO);
}

comecar().catch(() => window.captura.fim());
