// Calcula as variáveis de cor de um tema personalizado. Usado pelo celular e pela prévia do app do PC.
(function (raiz) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  const mistura = (a, b, t) => { const x = rgb(a); const y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
  const luz = (h) => {
    const [r, g, b] = rgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a, b) => { const x = luz(a); const y = luz(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  function derivar(p, fontes) {
    const { fundo, bloco, texto, destaque } = p.cores;
    const claro = luz(fundo) > 0.4;
    const fonte = (fontes.find((f) => f.id === p.fonte) ?? fontes[0]).css;
    return {
      '--noite': fundo,
      '--bloco': bloco,
      '--elevado': mistura(bloco, texto, 0.12),
      '--linha': mistura(bloco, texto, 0.2),
      '--texto': texto,
      '--fraco': mistura(texto, fundo, 0.42),
      '--sinal': destaque,
      '--alerta': claro ? '#C2453F' : '#E5736B',
      '--aviso': claro ? '#B7791F' : '#E5B567',
      '--ok': claro ? '#2F7D55' : '#8FBF9F',
      '--placa': fonte,
      '--fundo': p.fundo2 ? `linear-gradient(165deg, ${fundo} 0%, ${p.fundo2} 100%)` : fundo,
      '--rf': String(p.raio / 100),
    };
  }

  // quanto o texto e o destaque se destacam do fundo (4,5 é o recomendado para ler bem)
  const avaliar = (p) => ({
    texto: contraste(p.cores.texto, p.cores.bloco),
    destaque: contraste(p.cores.destaque, p.cores.fundo),
  });

  raiz.TemaDeck = { derivar, avaliar, contraste };
})(typeof window !== 'undefined' ? window : globalThis);
