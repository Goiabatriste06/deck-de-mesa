import net from 'node:net';

// Validação do SDP (a "proposta" de conexão do WebRTC) que o celular manda.
// Regras: só vídeo recebido, sem canal de dados, sem áudio, sem endereços fora da rede local.
export const SDP_MAX = 8000;

// só para testes em máquinas sem rede privada (ex.: contêiner): prefixos extras aceitos, separados por vírgula
const EXTRA = (process.env.DECK_TESTE_REDE ?? '').split(',').filter(Boolean);

export function enderecoLocal(ip) {
  if (EXTRA.some((p) => ip.startsWith(p))) return true;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
  }
  if (net.isIPv6(ip)) {
    const baixo = ip.toLowerCase();
    if (baixo === '::1') return true;
    const m = baixo.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return enderecoLocal(m[1]);
    return /^f[cd][0-9a-f]{2}:/.test(baixo) || /^fe[89ab][0-9a-f]:/.test(baixo);
  }
  return false;
}

function candidatoPermitido(linha) {
  // a=candidate:<fundação> <componente> <protocolo> <prioridade> <endereço> <porta> typ <tipo> ...
  const p = linha.slice('a=candidate:'.length).split(' ');
  if (p.length < 8 || p[6] !== 'typ') return false;
  if (!['udp', 'tcp'].includes(p[2].toLowerCase())) return false;
  if (!['host'].includes(p[7])) return false; // sem STUN/TURN/retransmissão: só endereços da própria rede
  const end = p[4];
  if (/^[a-z0-9-]{1,63}\.local$/i.test(end)) return true; // nome mDNS
  return enderecoLocal(end);
}

// Valida e devolve { ok, sdp } já sem candidatos fora da rede local.
export function validarSdp(sdp, tipo) {
  if (typeof sdp !== 'string' || sdp.length < 20 || sdp.length > SDP_MAX) return { ok: false, motivo: 'tamanho' };
  if (!/^[\x20-\x7e\r\n]+$/.test(sdp)) return { ok: false, motivo: 'caracteres' };
  const linhas = sdp.split(/\r?\n/).filter((l) => l !== '');
  if (linhas.length > 300 || linhas.some((l) => l.length > 600)) return { ok: false, motivo: 'linhas' };
  if (linhas[0] !== 'v=0') return { ok: false, motivo: 'formato' };
  const midias = linhas.filter((l) => l.startsWith('m='));
  if (midias.length !== 1 || !/^m=video \d+ UDP\/TLS\/RTP\/SAVPF[ \d]*$/.test(midias[0])) return { ok: false, motivo: 'midia' };
  if (!linhas.some((l) => l.startsWith('a=fingerprint:sha-256 '))) return { ok: false, motivo: 'fingerprint' };
  if (!linhas.some((l) => l.startsWith('a=ice-ufrag:')) || !linhas.some((l) => l.startsWith('a=ice-pwd:'))) return { ok: false, motivo: 'ice' };
  if (tipo === 'oferta' && !linhas.includes('a=recvonly')) return { ok: false, motivo: 'direcao' };
  if (tipo === 'resposta' && !linhas.includes('a=sendonly')) return { ok: false, motivo: 'direcao' };
  const limpas = linhas.filter((l) => !l.startsWith('a=candidate:') || candidatoPermitido(l));
  return { ok: true, sdp: `${limpas.join('\r\n')}\r\n` };
}
