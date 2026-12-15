// Janela escondida: pega o vídeo da janela escolhida e o entrega por WebRTC aos aparelhos autorizados.
// Não existe envio por imagens: ou é vídeo ao vivo, ou não transmite.
let fluxo = null;
const pares = new Map(); // id do aparelho -> conexão WebRTC

async function comecar() {
  fluxo = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
  fluxo.getVideoTracks()[0].addEventListener('ended', () => { fecharPares(); window.captura.fim(); });
}

// ---------- vídeo ao vivo (WebRTC) ----------
// Aqui somos quem responde: o celular manda a proposta (já validada pelo servidor), a gente anexa a trilha da
// janela e devolve a resposta. Sem servidores STUN/TURN: só conexão direta dentro da rede local.
function fecharPar(id) {
  const pc = pares.get(id);
  if (!pc) return;
  pares.delete(id);
  try { pc.close(); } catch {}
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
