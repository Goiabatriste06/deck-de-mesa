// Layout do painel: grade de 12 colunas por 8 linhas e um tema.
export const COLUNAS = 12;
export const LINHAS = 8;

export const BLOCOS = {
  relogio: 'Relógio',
  clima: 'Clima',
  emails: 'E-mails',
  player: 'Música',
  cpu: 'Processador',
  gpu: 'Placa de vídeo',
  ram: 'Memória',
  rede: 'Rede',
};

// Só cores e fonte; nenhum nome, logo ou marca de terceiros.
export const TEMAS = [
  { id: 'grafite', nome: 'Grafite', fonte: 'Geist', cores: ['#121214', '#1B1B1E', '#E9E6DF'] },
  { id: 'entardecer', nome: 'Entardecer', fonte: 'Outfit', cores: ['#4A1457', '#8A2A5B', '#FF9E6B'] },
  { id: 'neon', nome: 'Neon', fonte: 'Space Grotesk', cores: ['#070B14', '#0E1626', '#3EF0D5'] },
  { id: 'claro', nome: 'Claro', fonte: 'Geist', cores: ['#F3F1EC', '#FFFFFF', '#1B1B1E'] },
];

export const PADRAO = {
  tema: 'grafite',
  blocos: {
    relogio: { x: 0, y: 0, w: 8, h: 2, on: true },
    clima: { x: 8, y: 0, w: 4, h: 2, on: true },
    emails: { x: 0, y: 2, w: 7, h: 4, on: true },
    player: { x: 7, y: 2, w: 5, h: 4, on: true },
    cpu: { x: 0, y: 6, w: 3, h: 2, on: true },
    gpu: { x: 3, y: 6, w: 3, h: 2, on: true },
    ram: { x: 6, y: 6, w: 3, h: 2, on: true },
    rede: { x: 9, y: 6, w: 3, h: 2, on: true },
  },
};

const inteiro = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// Devolve o layout limpo, ou null se algo estiver fora do permitido.
export function validarPainel(entrada) {
  if (!entrada || typeof entrada !== 'object') return null;
  if (!TEMAS.some((t) => t.id === entrada.tema)) return null;
  const b = entrada.blocos;
  if (!b || typeof b !== 'object') return null;
  const limpo = {};
  for (const id of Object.keys(BLOCOS)) {
    const x = b[id];
    if (!x || typeof x.on !== 'boolean') return null;
    if (!inteiro(x.x, 0, COLUNAS - 1) || !inteiro(x.y, 0, LINHAS - 1) || !inteiro(x.w, 1, COLUNAS) || !inteiro(x.h, 1, LINHAS)) return null;
    if (x.x + x.w > COLUNAS || x.y + x.h > LINHAS) return null;
    limpo[id] = { x: x.x, y: x.y, w: x.w, h: x.h, on: x.on };
  }
  const ativos = Object.values(limpo).filter((x) => x.on);
  for (let i = 0; i < ativos.length; i += 1) {
    for (let j = i + 1; j < ativos.length; j += 1) {
      const a = ativos[i];
      const c = ativos[j];
      if (a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h) return null;
    }
  }
  return { tema: entrada.tema, blocos: limpo };
}
