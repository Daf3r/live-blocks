// Escala de color por fee rate (sat/vB): 0.5 → 64+, interpolada en log2.
const HEX = ['#4b2fa3', '#6a33a0', '#8a2f84', '#b6406a', '#dc5f45', '#f28e24', '#f9c933', '#fdf4a8'];
const STOPS = HEX.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));

export function feeColor(rate) {
  const t = Math.min(STOPS.length - 1, Math.max(0, Math.log2(Math.max(rate, 0.5)) + 1));
  const i = Math.min(STOPS.length - 2, Math.floor(t));
  const f = t - i;
  const a = STOPS[i], b = STOPS[i + 1];
  return [0, 1, 2].map(k => Math.round(a[k] + (b[k] - a[k]) * f));
}

export const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
export const legendGradient = `linear-gradient(90deg, ${HEX.join(',')})`;
