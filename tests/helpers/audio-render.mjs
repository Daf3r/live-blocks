// Un Web Audio de bolsillo para los tests de sonido: anota lo que sound.js programa y lo sintetiza de
// verdad, muestra a muestra, en estéreo: osciladores (con su frecuencia automatizada), envolventes,
// trémolo (un oscilador conectado a una ganancia), ruido por sus filtros (los bicuadrados de la norma
// de Web Audio) y panorama. No hace la salida común (sala, compresor, techo): eso se mide en un
// navegador de verdad (ver README, «Sonido»). Comparado con Chromium (OfflineAudioContext), un aviso
// sin sala sale igual (la diferencia queda 70 dB o más por debajo del pico; en dos avisos, 27 y 44 dB:
// un golpe de ruido que Chromium lee una muestra más allá).
// Y las medidas: pico, pico verdadero (×4), continua, sonoridad BS.1770 momentánea (también con un
// altavoz de móvil de modelo) y el espectro (energía por bandas, centroide).
export const RATE = 48000;

// ---------- parámetros: los eventos de AudioParam que usa sound.js, con la semántica de la norma
export class Param {
  constructor(v = 0) { this.value = v; this.ev = []; this.ins = []; }
  setValueAtTime(v, t) { this.ev.push(['set', v, t]); return this; }
  linearRampToValueAtTime(v, t) { this.ev.push(['lin', v, t]); return this; }
  exponentialRampToValueAtTime(v, t) { this.ev.push(['exp', v, t]); return this; }
  setTargetAtTime(v, t, c) { this.ev.push(['target', v, t, c]); return this; }
  cancelScheduledValues(t) { this.ev.push(['cancel', 0, t]); return this; }
  // valor en t (los eventos, en el orden en que se programaron, que en sound.js es el del tiempo)
  at(t) {
    let v = this.value, t0 = 0;
    for (const [kind, v1, t1, c] of this.ev) {
      if (kind === 'cancel') continue;
      if (kind === 'target') { if (t >= t1) { return v1 + (v - v1) * Math.exp(-(t - t1) / c); } return v; }
      if (t >= t1) { v = v1; t0 = t1; continue; }
      if (kind === 'set') return v;
      const k = (t - t0) / (t1 - t0);
      return kind === 'lin' ? v + (v1 - v) * k : v * (v1 / v) ** k;
    }
    return v;
  }
  // el valor en cada muestra de [0, n): igual que at(), pero sin recorrer los eventos cada vez
  curve(n) {
    const out = new Float64Array(n), ev = this.ev.filter(e => e[0] !== 'cancel');
    let v = this.value, t0 = 0, j = 0;
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      while (j < ev.length && ev[j][0] !== 'target' && t >= ev[j][2]) { v = ev[j][1]; t0 = ev[j][2]; j++; }
      const e = ev[j];
      if (!e || e[0] === 'set') out[i] = v;
      else if (e[0] === 'target') out[i] = t >= e[2] ? e[1] + (v - e[1]) * Math.exp(-(t - e[2]) / e[3]) : v;
      else { const k = (t - t0) / (e[2] - t0); out[i] = e[0] === 'lin' ? v + (e[1] - v) * k : v * (e[1] / v) ** k; }
    }
    return out;
  }
}

// ---------- nodos
export class Node {
  constructor(ctx) { this.outs = []; this.ins = []; this.disc = false; ctx.made.push(this); }
  connect(n) { this.outs.push(n); n.ins?.push(this); return n; }
  disconnect(n) {
    const drop = x => { const i = x.ins?.indexOf(this) ?? -1; if (i >= 0) x.ins.splice(i, 1); };
    if (n === undefined) { this.disc = true; this.outs.forEach(drop); this.outs = []; } else { drop(n); this.outs = this.outs.filter(x => x !== n); }
  }
}
export class Gain extends Node { constructor(c) { super(c); this.gain = new Param(1); } }
export class Src extends Node { start(t, off) { this.t0 = t; this.off = off; } stop(t) { this.t1 = t; } }
export class Osc extends Src { constructor(c) { super(c); this.type = 'sine'; this.frequency = new Param(440); this.detune = new Param(0); } }
export class Buf extends Src { constructor(c) { super(c); this.buffer = null; } }
export class Biquad extends Node { constructor(c) { super(c); this.type = 'lowpass'; this.frequency = new Param(350); this.Q = new Param(1); } }
export class Panner extends Node { constructor(c) { super(c); this.pan = new Param(0); } }

export function fakeCtx() {
  const ctx = {
    sampleRate: RATE, currentTime: 0, made: [], state: 'running',
    createGain: () => new Gain(ctx), createOscillator: () => new Osc(ctx),
    createBufferSource: () => new Buf(ctx), createBiquadFilter: () => new Biquad(ctx), createStereoPanner: () => new Panner(ctx),
    createConvolver: () => Object.assign(new Node(ctx), { buffer: null, normalize: true }),
    createDynamicsCompressor: () => Object.assign(new Node(ctx), { threshold: new Param(-24), knee: new Param(30), ratio: new Param(12), attack: new Param(0.003), release: new Param(0.25) }),
    createWaveShaper: () => Object.assign(new Node(ctx), { curve: null }),
    createAnalyser: () => Object.assign(new Node(ctx), { fftSize: 2048, getFloatTimeDomainData(a) { a.fill(0.2); } }),
    createBuffer: (ch, n, rate) => { const d = Array.from({ length: ch }, () => new Float32Array(n)); return { numberOfChannels: ch, length: n, sampleRate: rate, getChannelData: c => d[c] }; },
    destination: null,
  };
  ctx.destination = new Node(ctx);
  return ctx;
}

// bicuadrados de la norma de Web Audio (en el paso bajo, Q va en dB)
function coefs(type, f, q) {
  const w = 2 * Math.PI * f / RATE, c = Math.cos(w), s = Math.sin(w);
  if (type === 'bandpass') { const al = s / (2 * q), a0 = 1 + al; return [al / a0, 0, -al / a0, -2 * c / a0, (1 - al) / a0]; }
  if (type === 'lowpass') { const al = s / (2 * 10 ** (q / 20)), a0 = 1 + al; return [(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, -2 * c / a0, (1 - al) / a0]; }
  throw new Error('filtro sin hacer: ' + type);
}
function filt(x, [b0, b1, b2, a1, a2]) {
  const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}

// Lo que sale de `node` en [0, n) muestras: { L, R } (mono: L === R). Tira de sus entradas.
export function pull(node, n, memo = new Map()) {
  if (memo.has(node)) return memo.get(node);
  let out;
  if (node instanceof Osc) {
    // seno: con la frecuencia fija, Chromium le da la fase que toca a su instante exacto de arranque
    // (aunque no caiga en una muestra); con la frecuencia automatizada (bend), arranca de cero en la
    // primera muestra (medido)
    const x = new Float64Array(n), i0 = Math.max(0, Math.ceil(node.t0 * RATE - 1e-9)), i1 = Math.min(n, Math.floor((node.t1 ?? Infinity) * RATE + 1e-9));
    const fixed = !node.frequency.ev.length, fc = fixed ? null : node.frequency.curve(i1);
    let ph = fixed ? 2 * Math.PI * node.frequency.value * (i0 / RATE - node.t0) : 0;
    // (y otra rareza medida: en su primer bloque de 128 muestras lee la frecuencia desde el principio del bloque)
    const q0 = i0 - i0 % 128, lag = i => (i < q0 + 128 ? q0 + i - i0 : i);
    for (let i = i0; i < i1; i++) { x[i] = Math.sin(ph); ph += 2 * Math.PI * (fixed ? node.frequency.value : fc[lag(i)]) / RATE; }
    out = { L: x, R: x };
  } else if (node instanceof Buf) {
    const x = new Float64Array(n), d = node.buffer.getChannelData(0), i0 = Math.max(0, Math.round(node.t0 * RATE)), i1 = Math.min(n, Math.round((node.t1 ?? Infinity) * RATE)), o = Math.round((node.off || 0) * RATE);
    for (let i = i0; i < i1 && o + i - i0 < d.length; i++) x[i] = d[o + i - i0];
    out = { L: x, R: x };
  } else {
    const L = new Float64Array(n); let R = L, mono = true;
    for (const src of node.ins) {
      const s = pull(src, n, memo);
      if (s.L !== s.R && mono) { R = Float64Array.from(L); mono = false; }
      for (let i = 0; i < n; i++) L[i] += s.L[i];
      if (!mono) for (let i = 0; i < n; i++) R[i] += s.R[i];
    }
    out = { L, R };
    if (node instanceof Gain) {
      const g = node.gain.curve(n);
      for (const m of node.gain.ins) { const s = pull(m, n, memo); for (let i = 0; i < n; i++) g[i] += s.L[i]; }   // modulado (trémolo)
      for (let i = 0; i < n; i++) L[i] *= g[i];
      if (!mono) for (let i = 0; i < n; i++) R[i] *= g[i];
    } else if (node instanceof Biquad) {
      const c = coefs(node.type, node.frequency.value, node.Q.value);
      out = mono ? (x => ({ L: x, R: x }))(filt(L, c)) : { L: filt(L, c), R: filt(R, c) };
    } else if (node instanceof Panner) {
      if (!mono) throw new Error('panorama con entrada estéreo: sin hacer');
      const x = (node.pan.value + 1) / 2, l = Math.cos(x * Math.PI / 2), r = Math.sin(x * Math.PI / 2), RR = new Float64Array(n);
      for (let i = 0; i < n; i++) { RR[i] = L[i] * r; L[i] *= l; }
      out = { L, R: RR };
    }
  }
  if (node.outs.length > 1) memo.set(node, out);                 // solo lo que oyen dos (lo demás se suelta: menos memoria)
  return out;
}

// ---------- medidas
export function biquad(x, [b0, b1, b2], [, a1, a2]) { return filt(x, [b0, b1, b2, a1, a2]); }
const highpass = (f, q) => { const w = 2 * Math.PI * f / RATE, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al; return [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, -2 * c / a0, (1 - al) / a0]; };
const presence = (f, q, gdb) => { const A = 10 ** (gdb / 40), w = 2 * Math.PI * f / RATE, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al / A; return [(1 + al * A) / a0, -2 * c / a0, (1 - al * A) / a0, -2 * c / a0, (1 - al / A) / a0]; };
const K1 = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], K2 = [1, -2, 1, -1.99004745483398, 0.99007225036621];
export const kWeight = x => filt(filt(x, K1), K2);
// un altavoz de móvil de modelo: paso alto de 2.º orden a 700 Hz y +3 dB de presencia en 3 kHz
export const phone = x => filt(filt(x, highpass(700, Math.SQRT1_2)), presence(3000, 0.8, 3));
// LUFS momentáneo (BS.1770): el máximo en ventanas de 400 ms (o de `win` s: con 0,1 se parece más a lo
// fuerte que se oye un golpe corto)
export function momentary(L, R, filter = x => x, win = 0.4) {
  const pad = x => { const y = new Float64Array(x.length + RATE); y.set(x); return kWeight(filter(y)); };
  const l = pad(L), r = L === R ? l : pad(R), W = Math.round(win * RATE), c = new Float64Array(l.length + 1);
  for (let i = 0; i < l.length; i++) c[i + 1] = c[i] + l[i] * l[i] + r[i] * r[i];
  let best = 0; for (let s = 0; s + W <= l.length; s += 480) best = Math.max(best, (c[s + W] - c[s]) / W);
  return -0.691 + 10 * Math.log10(best);
}
export const db = x => 20 * Math.log10(x);
export function peak(...chs) { let p = 0; for (const x of chs) for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; }
// pico verdadero: ×4 con un sinc enventanado (BS.1770, anexo 2, a su manera)
export function truePeak(x) {
  const T = 12; let p = 0;
  const h = (d) => { if (d === 0) return 1; const a = Math.PI * d; return Math.sin(a) / a * (0.5 + 0.5 * Math.cos(a / T)); };
  const taps = [1, 2, 3].map(k => { const w = []; for (let j = -T + 1; j <= T; j++) w.push(h(j - k / 4)); return w; });
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]); if (a > p) p = a;
    if (a < p * 0.5) continue;                                   // lejos del pico no hace falta afinar
    for (const w of taps) { let s = 0; for (let j = -T + 1; j <= T; j++) { const v = x[i + j]; if (v !== undefined) s += v * w[j + T - 1]; } if (Math.abs(s) > p) p = Math.abs(s); }
  }
  return p;
}
export const mean = x => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i]; return s / (x.length || 1); };
export const energy = x => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return s; };
// espectro de potencia (FFT de base 2, con ceros hasta la potencia de 2 siguiente): { p, hz por casilla }
export function spectrum(x) {
  let n = 1; while (n < x.length) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n); re.set(x);
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const u = i + k, v = u + len / 2, xr = re[v] * cr - im[v] * ci, xi = re[v] * ci + im[v] * cr;
        re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  const p = new Float64Array(n / 2 + 1);
  for (let i = 0; i <= n / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i];
  return { p, hz: RATE / n };
}
// la parte de la energía entre lo y hi Hz (hi = 0: hasta arriba), y el centroide del espectro (Hz)
export function bands(x, edges) {
  const { p, hz } = spectrum(x); let all = 0; const out = edges.map(() => 0);
  for (let i = 0; i < p.length; i++) { const f = i * hz; all += p[i]; edges.forEach(([lo, hi], k) => { if (f >= lo && (!hi || f < hi)) out[k] += p[i]; }); }
  return out.map(v => v / (all || 1));
}
export function centroid(x) { const { p, hz } = spectrum(x); let a = 0, b = 0; for (let i = 0; i < p.length; i++) { a += p[i] * i * hz; b += p[i]; } return a / (b || 1); }
// el mayor salto entre dos muestras seguidas (un clic es un escalón)
export function maxStep(x) { let s = 0; for (let i = 1; i < x.length; i++) { const d = Math.abs(x[i] - x[i - 1]); if (d > s) s = d; } return s; }
