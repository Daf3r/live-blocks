// Escala de color por fee rate (sat/vB), logarítmica; por defecto de 0,1 a 100+.
// Hoy casi todo el tráfico está entre 0,1 y 5 sat/vB, así que la parte baja tiene
// tantos matices como la alta: índigo (barato) → violeta → magenta → naranja → amarillo (urgente).
import { numStr } from './format.js';
export const FEE_MIN = 0.1, FEE_MAX = 100;
const FEES = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
// Dos paletas sobre los mismos tramos. «cb» (para daltonismo) no cruza rojo con verde y sube de
// luminosidad de forma continua de principio a fin: azul → verde azulado → verde → amarillo. Se
// distingue por claridad aunque no se distinga el tono (protanopia, deuteranopia, tritanopia).
const PALETTES = {
  std: ['#4a3fc6', '#6a3fd2', '#8f3fc9', '#b13cb0', '#d3438e', '#ef5466', '#f7793a', '#f99f1c', '#fcc832', '#fff0a6'],
  cb: ['#4551a6', '#3d659f', '#337a97', '#27908f', '#22a884', '#44bf70', '#7ad151', '#bddf26', '#fde725', '#fff8c2'],
};
let STOPS = FEES.map((v, i) => [v, PALETTES.std[i]]), paletteName = 'std';
const L0 = Math.log10(FEE_MIN), L1 = Math.log10(FEE_MAX);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const POS = FEES.map(v => (Math.log10(v) - L0) / (L1 - L0));
let RGB = STOPS.map(([, h]) => hex(h));

// La escala visible: «absoluta» (fija, 0,1–100) o la que main.js ajusta al mercado («adaptativa»).
// El degradé no cambia: cambia qué fee cae en cada punto de él.
let S0 = L0, S1 = L1;
export function setScale(lo = FEE_MIN, hi = FEE_MAX) { S0 = Math.log10(lo); S1 = Math.log10(hi); }
export const scale = () => [10 ** S0, 10 ** S1];
const pos = (rate, a, b) => (rate > 0 ? Math.max(0, Math.min(1, (Math.log10(rate) - a) / (b - a))) : 0);

// Posición 0..1 en la escala (para la leyenda y el marcador).
export const feePos = rate => pos(rate, S0, S1);
// La misma, siempre en la escala absoluta (alturas que no deben bailar con el mercado).
export const feePosAbs = rate => pos(rate, L0, L1);

// La inversa: qué fee corresponde a una posición 0..1 de la leyenda.
export const posFee = t => 10 ** (S0 + (S1 - S0) * Math.max(0, Math.min(1, t)));

function lerpColor(t) {
  let i = 0;
  while (i < POS.length - 2 && t > POS[i + 1]) i++;
  const f = Math.max(0, Math.min(1, (t - POS[i]) / (POS[i + 1] - POS[i])));
  return [0, 1, 2].map(k => Math.round(RGB[i][k] + (RGB[i + 1][k] - RGB[i][k]) * f));
}

// Colores cuantizados en 120 niveles: las cadenas se reutilizan (el canvas apenas
// cambia de fillStyle al pintar txs ordenadas por fee) y no se crean strings por frame.
const BINS = 120;
let TABLE, CSS, GLOW;
// los mismos tramos, para pintar el degradé en un canvas ([posición 0..1, color]) y en CSS
export let legendGradientStops, legendGradient;
function build() {
  RGB = STOPS.map(([, h]) => hex(h));
  TABLE = Array.from({ length: BINS + 1 }, (_, i) => lerpColor(i / BINS));
  CSS = TABLE.map(c => `rgb(${c[0]},${c[1]},${c[2]})`);
  // versión clara del mismo color, para destellos (llegadas, promociones)
  GLOW = TABLE.map(c => `rgb(${c.map(v => Math.round(v + (255 - v) * 0.55)).join(',')})`);
  legendGradientStops = STOPS.map(([, h], i) => [POS[i], h]);
  legendGradient = `linear-gradient(90deg, ${STOPS.map(([, h], i) => `${h} ${(POS[i] * 100).toFixed(1)}%`).join(', ')})`;
}
build();
// Cambia de paleta ('std' | 'cb'). Quien pinta con estos colores debe repintar después.
export function setPalette(name) {
  paletteName = PALETTES[name] ? name : 'std';
  STOPS = FEES.map((v, i) => [v, PALETTES[paletteName][i]]);
  build();
}
export const palette = () => paletteName;

export const feeColor = rate => TABLE[Math.round(feePos(rate) * BINS)];
export const feeCss = rate => CSS[Math.round(feePos(rate) * BINS)];
export const feeGlow = rate => GLOW[Math.round(feePos(rate) * BINS)];
export const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;

// Marcas de la leyenda para la escala actual: [valor, etiqueta, principal]. Extremos siempre con
// cifra («≤0,1», «100+»); dentro, 1-2-5 por década, y se rotulan las que no se pisan (potencias
// de 10 primero).
const lab = v => numStr(+v.toPrecision(2));
export function legendTicks() {
  const lo = 10 ** S0, hi = 10 ** S1, mid = [], taken = [0, 1];
  for (let d = Math.floor(S0) - 1; d <= Math.ceil(S1); d++) for (const m of [1, 2, 5]) {
    const v = +(m * 10 ** d).toPrecision(1), t = feePos(v);
    if (t > 0.04 && t < 0.96) mid.push({ v, t, ten: m === 1, label: '' });
  }
  for (const ten of [true, false]) for (const k of mid) {
    if (k.ten !== ten || taken.some(t => Math.abs(t - k.t) < 0.17)) continue;
    k.label = lab(k.v); taken.push(k.t);
  }
  return [[lo, '≤' + lab(lo), 1], ...mid.map(k => [k.v, k.label, k.label ? 1 : 0]), [hi, lab(hi) + '+', 1]];
}
