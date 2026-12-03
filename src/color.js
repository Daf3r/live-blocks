// Escala de color por fee rate (sat/vB), logarítmica de 0,1 a 100+.
// Hoy casi todo el tráfico está entre 0,1 y 5 sat/vB, así que la parte baja tiene
// tantos matices como la alta: índigo (barato) → violeta → magenta → naranja → amarillo (urgente).
export const FEE_MIN = 0.1, FEE_MAX = 100;
const STOPS = [
  [0.1, '#4a3fc6'], [0.2, '#6a3fd2'], [0.5, '#8f3fc9'], [1, '#b13cb0'], [2, '#d3438e'],
  [5, '#ef5466'], [10, '#f7793a'], [20, '#f99f1c'], [50, '#fcc832'], [100, '#fff0a6'],
];
const L0 = Math.log10(FEE_MIN), L1 = Math.log10(FEE_MAX);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const POS = STOPS.map(([v]) => (Math.log10(v) - L0) / (L1 - L0));
const RGB = STOPS.map(([, h]) => hex(h));

// Posición 0..1 en la escala (para la leyenda y el marcador).
export function feePos(rate) {
  if (!(rate > FEE_MIN)) return 0;
  return Math.min(1, (Math.log10(rate) - L0) / (L1 - L0));
}

// La inversa: qué fee corresponde a una posición 0..1 de la leyenda.
export const posFee = t => 10 ** (L0 + (L1 - L0) * Math.max(0, Math.min(1, t)));

function lerpColor(t) {
  let i = 0;
  while (i < POS.length - 2 && t > POS[i + 1]) i++;
  const f = Math.max(0, Math.min(1, (t - POS[i]) / (POS[i + 1] - POS[i])));
  return [0, 1, 2].map(k => Math.round(RGB[i][k] + (RGB[i + 1][k] - RGB[i][k]) * f));
}

// Colores cuantizados en 120 niveles: las cadenas se reutilizan (el canvas apenas
// cambia de fillStyle al pintar txs ordenadas por fee) y no se crean strings por frame.
const BINS = 120;
const TABLE = Array.from({ length: BINS + 1 }, (_, i) => lerpColor(i / BINS));
const CSS = TABLE.map(c => `rgb(${c[0]},${c[1]},${c[2]})`);

// versión clara del mismo color, para destellos (llegadas, promociones)
const GLOW = TABLE.map(c => `rgb(${c.map(v => Math.round(v + (255 - v) * 0.55)).join(',')})`);

export const feeColor = rate => TABLE[Math.round(feePos(rate) * BINS)];
export const feeCss = rate => CSS[Math.round(feePos(rate) * BINS)];
export const feeGlow = rate => GLOW[Math.round(feePos(rate) * BINS)];
export const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;

export const legendGradient = `linear-gradient(90deg, ${STOPS.map(([, h], i) => `${h} ${(POS[i] * 100).toFixed(1)}%`).join(', ')})`;
// Marcas de la leyenda: [valor, etiqueta, principal]
export const LEGEND_TICKS = [[0.1, '≤0,1', 1], [0.2, '', 0], [0.5, '', 0], [1, '1', 1], [2, '', 0], [5, '', 0],
  [10, '10', 1], [20, '', 0], [50, '', 0], [100, '100+', 1]];
