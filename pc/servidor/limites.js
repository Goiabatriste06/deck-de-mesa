// Limites de uso: balde de fichas (token bucket) por chave e bloqueio temporário de IP.
// Tudo na memória: ao reiniciar o app, zera, e isso é aceitável para uma rede local.

export function criarLimitador({ capacidade, porSegundo }) {
  const baldes = new Map();
  let limpeza = 0;
  return {
    // devolve { ok, espera } com a espera em segundos, quando negado
    tentar(chave, agora = Date.now()) {
      if (agora - limpeza > 60_000) {
        limpeza = agora;
        for (const [k, b] of baldes) if (agora - b.t > 600_000) baldes.delete(k);
      }
      const b = baldes.get(chave) ?? { fichas: capacidade, t: agora };
      b.fichas = Math.min(capacidade, b.fichas + ((agora - b.t) / 1000) * porSegundo);
      b.t = agora;
      if (b.fichas >= 1) { b.fichas -= 1; baldes.set(chave, b); return { ok: true, espera: 0 }; }
      baldes.set(chave, b);
      return { ok: false, espera: Math.max(1, Math.ceil((1 - b.fichas) / porSegundo)) };
    },
  };
}

// Conta falhas por IP numa janela de tempo e bloqueia o IP por um período.
export function criarBloqueio({ maximo, janelaMs, bloqueioMs }) {
  const falhas = new Map();
  const bloqueados = new Map();
  return {
    // devolve true quando esta falha fez o IP ser bloqueado agora
    falha(ip, agora = Date.now()) {
      const lista = (falhas.get(ip) ?? []).filter((t) => agora - t < janelaMs);
      lista.push(agora);
      falhas.set(ip, lista);
      if (lista.length >= maximo && !bloqueados.has(ip)) {
        bloqueados.set(ip, agora + bloqueioMs);
        falhas.delete(ip);
        return true;
      }
      return false;
    },
    // milissegundos que faltam, ou 0
    restante(ip, agora = Date.now()) {
      const ate = bloqueados.get(ip);
      if (!ate) return 0;
      if (agora >= ate) { bloqueados.delete(ip); return 0; }
      return ate - agora;
    },
    liberar(ip) { bloqueados.delete(ip); falhas.delete(ip); },
    bloqueados: () => [...bloqueados.entries()].filter(([, ate]) => ate > Date.now()).map(([ip, ate]) => ({ ip, ate })),
  };
}
