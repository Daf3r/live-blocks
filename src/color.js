// Escala de color por fee rate (sat/vB), logarítmica; por defecto de 0,1 a 100+.
// Hoy casi todo el tráfico está entre 0,1 y 5 sat/vB, así que la parte baja tiene
// tantos matices como la alta: índigo (barato) → violeta → magenta → naranja → amarillo (urgente).
import { numStr, fmtRate } from './format.js';
export const FEE_MIN = 0.1, FEE_MAX = 100;
const FEES = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
// Dos paletas sobre los mismos tramos. «cb» (para daltonismo) no cruza rojo con verde y sube de
// luminosidad de forma continua de principio a fin: azul → verde azulado → verde → amarillo. Se
// distingue por claridad aunque no se distinga el tono (protanopia, deuteranopia, tritanopia).
const PALETTES = {
  std: ['#4545bb', '#7044db', '#9855ed', '#bc5ee9', '#e456a6', '#fa556d', '#ff7545', '#ff9e33', '#ffcc46', '#ffea83'],
  cb: ['#4551a6', '#3d659f', '#337a97', '#27908f', '#22a884', '#44bf70', '#7ad151', '#bddf26', '#fde725', '#fff8c2'],
};
let STOPS = FEES.map((v, i) => [v, PALETTES.std[i]]), paletteName = 'std';
const L0 = Math.log10(FEE_MIN), L1 = Math.log10(FEE_MAX);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const POS = FEES.map(v => (Math.log10(v) - L0) / (L1 - L0));
let RGB = STOPS.map(([, h]) => hex(h));

// La escala visible: «absoluta» (fija, 0,1–100) o la que main.js ajusta al mercado («adaptativa»).
// El degradé no cambia: cambia qué fee cae en cada punto de él.
let S0 = L0, S1 = L1, lens = null;
export function setScale(lo = FEE_MIN, hi = FEE_MAX, focus = null) {
  S0 = Math.log10(lo); S1 = Math.log10(hi); lens = focus;
}
export const scale = () => [10 ** S0, 10 ** S1];
const pos = (rate, a, b) => (rate > 0 ? Math.max(0, Math.min(1, (Math.log10(rate) - a) / (b - a))) : 0);

// En un mercado estrecho, ampliar solo la zona más poblada. Los extremos
// siguen visibles. Una misma tarifa siempre lleva el mismo color.
export function feeFocus(rates, lo, hi) {
  if (rates.length < 100) return null;
  const sorted = rates.slice().sort((a,b) => a-b);
  const p = sorted[Math.floor(sorted.length*.1)], q = sorted[Math.floor(sorted.length*.8)];
  if (!(p >= lo && q <= hi && q/p >= 1.003 && q/p < 1.35)) return null;
  // Redondear el tramo y dejar margen para que no cambie con cada pieza.
  const pad = Math.max(p*.007, (q-p)*.12), step = 10 ** (Math.floor(Math.log10(p))-2);
  const a = pos(Math.floor((p-pad)/step)*step,Math.log10(lo),Math.log10(hi));
  const b = pos(Math.ceil((q+pad)/step)*step,Math.log10(lo),Math.log10(hi));
  if (!(b > a && b-a < .2)) return null;
  if (a < .02) return [0,b,0,.48];
  if (b > .98) return [a,1,.52,1];
  const start = Math.max(.055,Math.min(.465,(a+b)*.5-.24));
  return [a,b,start,start+.48];
}

// Tres segmentos invertibles. El filtro, las marcas y la calculadora usan
// la misma curva que pinta el bloque, incluso durante la transición.
function remap(x,a,b,c,d) {
  return x < a ? x*c/a : x > b ? d+(x-b)*(1-d)/(1-b) : c+(x-a)*(d-c)/(b-a);
}
export const feePos = rate => {
  const x = pos(rate, S0, S1);
  return lens ? remap(x,lens[0],lens[1],lens[2],lens[3]) : x;
};
// La misma, siempre en la escala absoluta (alturas que no deben bailar con el mercado).
export const feePosAbs = rate => pos(rate, L0, L1);

// La inversa: qué fee corresponde a una posición 0..1 de la leyenda.
export function posFee(t) {
  const x = Math.max(0,Math.min(1,t));
  return 10 ** (S0 + (S1-S0)*(lens ? remap(x,lens[2],lens[3],lens[0],lens[1]) : x));
}
export function legendRate(rate) {
  return lens && rate > 0 && rate < 10 ? numStr(+rate.toPrecision(4)) : fmtRate(rate);
}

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
  if (lens) {
    const t = (lens[2]+lens[3])/2, v = posFee(t);
    mid.push({v,t,label:numStr(+v.toPrecision(3))}); taken.push(t);
  }
  for (let d = Math.floor(S0) - 1; d <= Math.ceil(S1); d++) for (const m of [1, 2, 5]) {
    const v = +(m * 10 ** d).toPrecision(1), t = feePos(v);
    if (t > 0.04 && t < 0.96 && (!lens || Math.abs(t - taken[2]) > .025)) mid.push({ v, t, ten: m === 1, label: '' });
  }
  for (const ten of [true, false]) for (const k of mid) {
    if (k.label || k.ten !== ten || taken.some(t => Math.abs(t - k.t) < (lens ? .21 : .17))) continue;
    k.label = lab(k.v); taken.push(k.t);
  }
  return [[lo, '≤' + lab(lo), 1], ...mid.sort((a,b)=>a.v-b.v).map(k => [k.v, k.label, k.label ? 1 : 0]), [hi, lab(hi) + '+', 1]];
}
