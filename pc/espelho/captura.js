// Janela escondida: pega o vídeo da janela escolhida e manda quadros JPEG para o app.
// Lê os quadros direto da trilha (MediaStreamTrackProcessor), sem depender de um <video>
// desenhado na tela, que pode sair preto quando a janela está escondida.
const LARGURA_MAX = 1280;
const QUADROS_POR_SEGUNDO = 15;
const INTERVALO_LENTO = 250; // com vídeo ao vivo rodando, os quadros JPEG ficam só de reserva
let intervalo = 1000 / QUADROS_POR_SEGUNDO;
let fluxo = null;
const pares = new Map(); // id do aparelho -> conexão WebRTC

async function comecar() {
  fluxo = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
  const trilha = fluxo.getVideoTracks()[0];
  trilha.addEventListener('ended', () => { fecharPares(); window.captura.fim(); });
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
    if (agora - ultimo >= intervalo) {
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
  }, 1000 / QUADROS_POR_SEGUNDO);
}

// ---------- vídeo ao vivo (WebRTC) ----------
// Aqui somos quem responde: o celular manda a proposta (já validada pelo servidor), a gente anexa a trilha da
// janela e devolve a resposta. Sem servidores STUN/TURN: só conexão direta dentro da rede local.
function fecharPar(id) {
  const pc = pares.get(id);
  if (!pc) return;
  pares.delete(id);
  try { pc.close(); } catch {}
  intervalo = pares.size ? INTERVALO_LENTO : 1000 / QUADROS_POR_SEGUNDO;
}
function fecharPares() { for (const id of [...pares.keys()]) fecharPar(id); }

function esperarIce(pc) {
  return new Promise((ok) => {
    if (pc.iceGatheringState === 'complete') return ok();
    const fim = () => { pc.removeEventListener('icegatheringstatechange', ver); ok(); };
    const ver = () => { if (pc.iceGatheringState === 'complete') fim(); };
    pc.addEventListener('icegatheringstatechange', ver);
    setTimeout(fim, 2000);
  });
}

async function responderOferta({ n, id, sdp }) {
  try {
    if (!fluxo || typeof id !== 'string' || typeof sdp !== 'string') throw new Error('sem fluxo');
    fecharPar(id);
    const pc = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' });
    pares.set(id, pc);
    intervalo = INTERVALO_LENTO;
    let caiu = null;
    pc.addEventListener('connectionstatechange', () => {
      clearTimeout(caiu);
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { if (pares.get(id) === pc) { fecharPar(id); window.captura.parFim(id); } }
      else if (pc.connectionState === 'disconnected') caiu = setTimeout(() => { if (pares.get(id) === pc) { fecharPar(id); window.captura.parFim(id); } }, 6000);
    });
    await pc.setRemoteDescription({ type: 'offer', sdp });
    const trilha = fluxo.getVideoTracks()[0];
    const emissor = pc.getTransceivers().find((t) => t.receiver.track.kind === 'video')?.sender;
    if (!emissor) throw new Error('sem vídeo');
    await emissor.replaceTrack(trilha);
    pc.getTransceivers().forEach((t) => { t.direction = 'sendonly'; });
    await pc.setLocalDescription(await pc.createAnswer());
    await esperarIce(pc);
    try {
      const p = emissor.getParameters();
      p.encodings = p.encodings?.length ? p.encodings : [{}];
      p.encodings[0].maxBitrate = 8_000_000;
      p.encodings[0].maxFramerate = 30;
      await emissor.setParameters(p);
    } catch {}
    window.captura.respostaOferta(n, pc.localDescription.sdp, '');
  } catch (e) {
    fecharPar(id);
    window.captura.respostaOferta(n, '', String(e?.message ?? e).slice(0, 80));
  }
}
window.captura.aoReceberOferta(responderOferta);
window.captura.aoEncerrar((m) => { if (typeof m?.id === 'string') fecharPar(m.id); });

comecar().catch(() => window.captura.fim());
