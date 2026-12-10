// Janela escondida: pega o vídeo da janela escolhida e manda quadros JPEG para o app.
const LARGURA_MAX = 1280;
const QUADROS_POR_SEGUNDO = 15;
const video = document.getElementById('v');
const tela = document.createElement('canvas');
let ocupado = false;

async function comecar() {
  const fluxo = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
  fluxo.getVideoTracks()[0].addEventListener('ended', () => window.captura.fim());
  video.srcObject = fluxo;
  await video.play();
  setInterval(enviar, 1000 / QUADROS_POR_SEGUNDO);
}

function enviar() {
  if (ocupado || !video.videoWidth) return;
  ocupado = true;
  const escala = Math.min(1, LARGURA_MAX / video.videoWidth);
  tela.width = Math.round(video.videoWidth * escala);
  tela.height = Math.round(video.videoHeight * escala);
  tela.getContext('2d').drawImage(video, 0, 0, tela.width, tela.height);
  tela.toBlob(async (b) => {
    if (b) window.captura.quadro(await b.arrayBuffer());
    ocupado = false;
  }, 'image/jpeg', 0.72);
}

comecar().catch(() => window.captura.fim());
