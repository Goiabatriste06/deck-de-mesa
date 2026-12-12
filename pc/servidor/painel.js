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

// Fontes que vêm junto com o app (nada é baixado da internet) e duas do próprio aparelho.
export const FONTES = [
  { id: 'geist', nome: 'Geist', css: "Geist, system-ui, sans-serif" },
  { id: 'outfit', nome: 'Outfit', css: "Outfit, system-ui, sans-serif" },
  { id: 'space-grotesk', nome: 'Space Grotesk', css: "'Space Grotesk', system-ui, sans-serif" },
  { id: 'inter', nome: 'Inter', css: "Inter, system-ui, sans-serif" },
  { id: 'jetbrains-mono', nome: 'JetBrains Mono', css: "'JetBrains Mono', ui-monospace, monospace" },
  { id: 'playfair-display', nome: 'Playfair Display', css: "'Playfair Display', Georgia, serif" },
  { id: 'bebas-neue', nome: 'Bebas Neue', css: "'Bebas Neue', Impact, sans-serif" },
  { id: 'sistema', nome: 'Fonte do aparelho', css: 'system-ui, sans-serif' },
  { id: 'serifa', nome: 'Serifada do aparelho', css: 'Georgia, serif' },
];

// Tema do próprio dono: quatro cores, um degradê opcional, uma fonte e o arredondamento (em % do padrão).
export const PERSONALIZADO_PADRAO = {
  cores: { fundo: '#101820', bloco: '#1A2632', texto: '#F2F5F7', destaque: '#FFB84D' },
  fundo2: null,
  fonte: 'inter',
  raio: 100,
};

const COR = /^#[0-9a-fA-F]{6}$/;

export function validarPersonalizado(p) {
  if (!p || typeof p !== 'object' || !p.cores || typeof p.cores !== 'object') return null;
  const cores = {};
  for (const k of ['fundo', 'bloco', 'texto', 'destaque']) {
    if (typeof p.cores[k] !== 'string' || !COR.test(p.cores[k])) return null;
    cores[k] = p.cores[k].toUpperCase();
  }
  const fundo2 = p.fundo2 === null || p.fundo2 === undefined ? null : p.fundo2;
  if (fundo2 !== null && (typeof fundo2 !== 'string' || !COR.test(fundo2))) return null;
  if (!FONTES.some((f) => f.id === p.fonte)) return null;
  if (!Number.isInteger(p.raio) || p.raio < 0 || p.raio > 200) return null;
  return { cores, fundo2: fundo2 === null ? null : fundo2.toUpperCase(), fonte: p.fonte, raio: p.raio };
}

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
  if (entrada.tema !== 'personalizado' && !TEMAS.some((t) => t.id === entrada.tema)) return null;
  const personalizado = entrada.personalizado === undefined ? null : validarPersonalizado(entrada.personalizado);
  if (entrada.personalizado !== undefined && !personalizado) return null;
  if (entrada.tema === 'personalizado' && !personalizado) return null;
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
  return personalizado ? { tema: entrada.tema, blocos: limpo, personalizado } : { tema: entrada.tema, blocos: limpo };
}
