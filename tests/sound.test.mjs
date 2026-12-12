// node --test tests/sound.test.mjs — los avisos de sound.js: partituras sanas (sin NaN, en la franja que
// da el altavoz de un móvil), sin «clics» (cada nota empieza y acaba en cero), sin fugas (al acabar, sus
// nodos se desconectan), la jerarquía de sonoridad (tu tx ≈ bloque > hito > cometa), el reparto cuando
// coinciden varios, el techo de la salida y el volumen (lb.vol, guardado solo si no es «normal»).
// Sin Web Audio: un contexto de mentira anota lo que se programa y aquí se sintetiza muestra a muestra.
// Las medidas con el motor de audio de verdad (Chromium, OfflineAudioContext) están en el README.
import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, score, KINDS, TIMBRES, MAXF, createMixer, PRIO, MAX_VOICES, roomIR, ceilingCurve, VOLS, readVol, createSound, WARM } from '../src/sound.js';

const RATE = 48000;
test('el encaje respeta tres segundos de margen y cede ante los avisos', () => {
  const mix = createMixer();
  assert.ok(mix.admit('landing',0));
  mix.add('landing',0,.4);
  const payment = mix.admit('conf',.1);
  assert.equal(payment.at,.1);
  assert.equal(payment.duck[0].kind,'landing');
  assert.equal(mix.admit('landing',2.999),null);
  assert.ok(mix.admit('landing',3));
  mix.add('block',5,7);
  assert.equal(mix.admit('landing',6.9),null);
  assert.ok(mix.admit('landing',7));
});

// ---------- un Web Audio de mentira
class Param {
  constructor(v = 0) { this.value = v; this.ev = []; }
  setValueAtTime(v, t) { this.ev.push(['set', v, t]); }
  linearRampToValueAtTime(v, t) { this.ev.push(['lin', v, t]); }
  exponentialRampToValueAtTime(v, t) { this.ev.push(['exp', v, t]); }
  setTargetAtTime(v, t, c) { this.ev.push(['target', v, t, c]); }
  cancelScheduledValues(t) { this.ev.push(['cancel', 0, t]); }
  at(t) {                                              // como AudioParam: tramos entre eventos consecutivos
    let v = this.value, t0 = 0;
    for (const [kind, v1, t1] of this.ev) {
      if (t >= t1) { v = v1; t0 = t1; continue; }
      if (kind === 'set') return v;
      const k = (t - t0) / (t1 - t0);
      return kind === 'lin' ? v + (v1 - v) * k : v * (v1 / v) ** k;
    }
    return v;
  }
}
class Node {
  constructor(ctx) { this.outs = []; this.disc = false; ctx.made.push(this); }
  connect(n) { this.outs.push(n); return n; }
  disconnect(n) { if (n === undefined) { this.disc = true; this.outs = []; } else this.outs = this.outs.filter(x => x !== n); }
}
class Gain extends Node { constructor(c) { super(c); this.gain = new Param(1); } }
class Src extends Node { start(t, off) { this.t0 = t; this.off = off; } stop(t) { this.t1 = t; } }
class Osc extends Src { constructor(c) { super(c); this.type = 'sine'; this.frequency = new Param(440); this.detune = new Param(0); } }
function fakeCtx() {
  const ctx = {
    sampleRate: RATE, currentTime: 0, made: [], state: 'running',
    createGain: () => new Gain(ctx), createOscillator: () => new Osc(ctx),
    createBufferSource: () => Object.assign(new Src(ctx), { buffer: null }),
    createBiquadFilter: () => Object.assign(new Node(ctx), { type: 'lowpass', frequency: new Param(350), Q: new Param(1) }),
    createStereoPanner: () => Object.assign(new Node(ctx), { pan: new Param(0) }),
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
// el camino de un oscilador hasta el bus del aviso: su ganancia (envolvente) y lo que hay detrás
const envOf = o => o.outs[0];
const freqOf = o => Math.max(o.frequency.value, ...o.frequency.ev.map(e => e[1]));
// ganancia hasta el bus: un trémolo cuenta por su ganancia de reposo; un panoramizador con entrada mono
// manda L = cos(x·π/2), R = sin(x·π/2), x = (pan + 1) / 2 (sin panear, la misma señal a los dos canales)
function chainGain(g, bus) {
  let k = 1, l = 1, r = 1;
  for (let n = g.outs[0]; n && n !== bus; n = n.outs[0]) {
    if (n.pan) { const x = (n.pan.value + 1) / 2; l = Math.cos(x * Math.PI / 2); r = Math.sin(x * Math.PI / 2); } else if (n.gain) k *= n.gain.value;
  }
  return [k * l, k * r];
}

// Sintetiza la parte de senos de un aviso (sin sala, ruido ni compresor), en estéreo, a 48 kHz. Cada seno
// empieza con la fase que le toca a su instante exacto (como Chromium: así sale idéntico, medido).
function render(kind, variant = 0) {
  const ctx = fakeCtx(), dest = new Node(ctx);
  const h = schedule(ctx, dest, kind, 0, { variant });
  const bus = ctx.made.find(n => n.outs.includes(dest));
  const oscs = ctx.made.filter(n => n instanceof Osc && envOf(n) instanceof Gain && !(envOf(n).outs[0] instanceof Param));   // fuera los LFO del trémolo
  const n = Math.ceil((h.dur + 0.05) * RATE), L = new Float64Array(n), R = new Float64Array(n), out = new Float64Array(n);
  for (const o of oscs) {
    const g = envOf(o), [kl, kr] = chainGain(g, bus).map(k => k * bus.gain.value), i0 = Math.ceil(o.t0 * RATE);
    let phase = 2 * Math.PI * o.frequency.at(o.t0) * (i0 / RATE - o.t0);
    for (let i = i0; i < Math.min(n, Math.floor(o.t1 * RATE)); i++) {
      const t = i / RATE, v = Math.sin(phase) * g.gain.at(t);
      L[i] += v * kl; R[i] += v * kr; out[i] += v * bus.gain.value;
      phase += 2 * Math.PI * o.frequency.at(t) / RATE;
    }
  }
  return { ctx, h, bus, oscs, L, R, out };
}
// ---- sonoridad: BS.1770 (ponderación K, LUFS momentáneo = el máximo en ventanas de 400 ms) y, antes, un
// altavoz de móvil de modelo: paso alto de 2.º orden a 700 Hz y +3 dB de presencia en 3 kHz
function biquad(x, [b0, b1, b2], [, a1, a2]) {
  const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
const highpass = (f, q) => { const w = 2 * Math.PI * f / RATE, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al; return [[(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0], [1, -2 * c / a0, (1 - al) / a0]]; };
const presence = (f, q, gdb) => { const A = 10 ** (gdb / 40), w = 2 * Math.PI * f / RATE, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al / A; return [[(1 + al * A) / a0, -2 * c / a0, (1 - al * A) / a0], [1, -2 * c / a0, (1 - al / A) / a0]]; };
const K1 = [[1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]], K2 = [[1, -2, 1], [1, -1.99004745483398, 0.99007225036621]];
const kWeight = x => biquad(biquad(x, ...K1), ...K2);
const phone = x => biquad(biquad(x, ...highpass(700, Math.SQRT1_2)), ...presence(3000, 0.8, 3));
function momentary(L, R, filter = x => x) {
  const pad = x => { const y = new Float64Array(x.length + RATE); y.set(x); return kWeight(filter(y)); };
  const l = pad(L), r = pad(R), W = 0.4 * RATE, c = new Float64Array(l.length + 1);
  for (let i = 0; i < l.length; i++) c[i + 1] = c[i] + l[i] * l[i] + r[i] * r[i];
  let best = 0; for (let s = 0; s + W <= l.length; s += 480) best = Math.max(best, (c[s + W] - c[s]) / W);
  return -0.691 + 10 * Math.log10(best);
}
const peakDb = (L, R) => { let p = 0; for (let i = 0; i < L.length; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i])); return 20 * Math.log10(p); };
const finite = x => typeof x === 'number' && Number.isFinite(x);

test('cada aviso tiene su partitura, con cifras finitas y en la franja de un altavoz pequeño', () => {
  assert.deepEqual([...KINDS].sort(), ['block', 'comet', 'conf', 'hito', 'test']);
  for (const kind of KINDS) for (const v of [0, 1, 2]) {
    const s = score(kind, v);
    assert.ok(s && s.notes.length && finite(s.gain) && s.gain > 0 && finite(s.send), `${kind}: partitura`);
    for (const n of s.notes) {
      for (const k of ['f', 't', 'd', 'lvl', 'a']) assert.ok(finite(n[k]) && n[k] >= 0, `${kind}: ${k} = ${n[k]}`);
      assert.ok(n.a >= 0.002, `${kind}: ataque de 2 ms o más (${n.a})`);
      assert.ok(n.d > n.a + 0.02, `${kind}: la caída dura más que el ataque`);
      assert.ok(TIMBRES[n.tim], `${kind}: timbre ${n.tim}`);
      for (const [r] of TIMBRES[n.tim]) assert.ok(n.f * r >= 400, `${kind}: parcial a ${Math.round(n.f * r)} Hz (400 Hz o más)`);
      if (n.sus) assert.ok(n.sus[0] > 0 && n.sus[0] < n.d && n.sus[1] > 0 && n.sus[1] < 1, `${kind}: sostén ${n.sus}`);
      if (n.top) assert.ok(n.top <= MAXF, `${kind}: tope ${n.top}`);
      for (const k of ['bloom', 'top']) if (k in n) assert.ok(finite(n[k]) && n[k] > 0, `${kind}: ${k}`);
    }
    for (const z of s.noise || []) for (const k of ['t', 'f', 'q', 'lvl', 'a', 'd']) assert.ok(finite(z[k]) && z[k] >= 0, `${kind}: golpe ${k}`);
  }
  assert.equal(score('no-existe'), null);
  assert.deepEqual(score('comet', 0).notes.map(n => n.f), score('comet', 3).notes.map(n => n.f), 'los cometas rotan entre 3 variantes');
  assert.notDeepEqual(score('comet', 0).notes.map(n => n.f), score('comet', 1).notes.map(n => n.f), 'y no suenan siempre igual');
});

test('sin clics: cada nota entra desde cero, se apaga hasta cero antes de parar y la onda no salta', () => {
  for (const kind of KINDS) {
    const { ctx, h, oscs, L, R, out } = render(kind);
    assert.ok(h.dur > 0.3 && h.dur < 3.6, `${kind}: dura ${h.dur.toFixed(2)} s`);
    for (const n of ctx.made) for (const p of Object.values(n)) if (p instanceof Param) for (const e of p.ev) assert.ok(e.slice(1).every(finite), `${kind}: evento sin NaN ${JSON.stringify(e)}`);
    for (const o of oscs) {
      const g = envOf(o);
      assert.ok(o.t1 > o.t0, `${kind}: para después de empezar`);
      assert.equal(g.gain.at(o.t0), 0, `${kind}: la nota entra desde cero`);
      assert.equal(g.gain.at(o.t1 - 1e-6), 0, `${kind}: ganancia a cero antes de parar`);
      const peak = Math.max(...g.gain.ev.map(e => e[1])), rise = g.gain.ev.find(e => e[0] === 'lin')[2] - o.t0;
      assert.ok(rise >= 0.002 || peak === 0, `${kind}: ataque de ${rise * 1000} ms`);
      assert.ok(o.frequency.value > 0 && o.frequency.value < RATE / 2, `${kind}: frecuencia válida`);
      // un valor fijo y no un evento: con setValueAtTime a mitad de un bloque de 128 muestras, Chrome
      // arranca el seno a 440 Hz hasta el bloque siguiente (fase al azar, pico al azar)
      assert.equal(o.frequency.ev.length, 0, `${kind}: la frecuencia va como valor, sin eventos`);
    }
    for (const s of ctx.made.filter(n => n instanceof Src && !(n instanceof Osc))) {   // golpes de ruido: fuente → paso banda → paso bajo → envolvente
      const g = s.outs[0].outs[0].outs[0];
      assert.equal(g.gain.at(s.t0), 0, `${kind}: el golpe entra desde cero`);
      assert.equal(g.gain.at(s.t1 - 1e-6), 0, `${kind}: y acaba en cero`);
    }
    for (const x of [L, R, out]) { assert.equal(x[0], 0, `${kind}: primera muestra 0`); assert.equal(x[x.length - 1], 0, `${kind}: última muestra 0`); }
    // un clic sería un escalón: entre dos muestras la onda no cambia más de lo que permiten sus senos
    const slope = oscs.reduce((a, o) => a + 2 * Math.PI * freqOf(o) / RATE * Math.max(...envOf(o).gain.ev.map(e => e[1])), 0) * score(kind).gain;
    let step = 0; for (const x of [L, R, out]) for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
    assert.ok(step <= slope * 1.02, `${kind}: sin saltos (máx ${step.toFixed(4)}, límite ${slope.toFixed(4)})`);
    for (let i = out.length - Math.floor(0.02 * RATE); i < out.length; i++) assert.ok(Math.abs(out[i]) < 1e-4, `${kind}: la cola acaba en silencio`);
  }
});

test('en la franja del móvil: casi toda la energía entre 500 Hz y 4 kHz y buena parte de 1 a 4 kHz, nada por debajo de 400 Hz ni por encima de 5 kHz', () => {
  // energía de cada seno: su envolvente al cuadrado, integrada
  const en = o => { const g = envOf(o).gain; let e = 0; for (let t = o.t0; t < o.t1; t += 0.002) e += g.at(t) ** 2 * 0.002; return e; };
  const share = { block: 0.5, conf: 0.9, test: 0.5, hito: 0.4, comet: 0.9 };            // de 1 a 4 kHz, como mínimo
  for (const kind of KINDS) {
    const { oscs } = render(kind), f = freqOf, sum = list => list.reduce((a, o) => a + en(o), 0);
    const all = sum(oscs), band = sum(oscs.filter(o => f(o) >= 500 && f(o) <= 4000)), mid = sum(oscs.filter(o => f(o) >= 1000 && f(o) <= 4000));
    assert.ok(oscs.every(o => f(o) >= 400), `${kind}: ningún parcial por debajo de 400 Hz`);
    assert.ok(oscs.every(o => f(o) <= MAXF), `${kind}: ninguno por encima de ${MAXF} Hz (sin aspereza)`);
    assert.ok(band / all >= 0.9, `${kind}: ${Math.round(band / all * 100)} % de la energía entre 500 Hz y 4 kHz`);
    assert.ok(mid / all >= share[kind], `${kind}: ${Math.round(mid / all * 100)} % entre 1 y 4 kHz (donde rinde el altavoz de un móvil)`);
  }
});

// La salida común en Normal, por debajo del umbral del limitador, sube 1,6 dB (medido en Chromium: el
// compresor sube lo flojo 2,1 dB y el trim baja 0,5); la sala añade 0,3–0,6 dB de sonoridad y ~1 dB de pico.
const BUS_DB = 1.6;
test('suena fuerte en un móvil sin subir el pico: sonoridad con un altavoz de móvil, jerarquía y margen para Alto', () => {
  const m = {};
  for (const k of KINDS) {
    const { L, R, h } = render(k);
    m[k] = { ph: momentary(L, R, phone) + BUS_DB, flat: momentary(L, R) + BUS_DB, pk: peakDb(L, R) + BUS_DB, d: h.dur };
  }
  const f = x => x.toFixed(1);
  // en Normal, con el altavoz de un móvil: bloque, tu tx y prueba ≈ −10 LUFS momentáneos; hito ≈ −13; cometa ≈ −21
  const want = { block: [-11, -9], conf: [-11, -9], test: [-11.5, -9], hito: [-14.5, -12.5], comet: [-22.5, -20] };
  for (const [k, [lo, hi]] of Object.entries(want)) assert.ok(m[k].ph >= lo && m[k].ph <= hi, `${k}: ${f(m[k].ph)} LUFS con altavoz de móvil (de ${lo} a ${hi})`);
  for (const k of KINDS) {
    assert.ok(m[k].ph <= -8.5 && m[k].flat <= -8.5, `${k}: nada por encima de −8,5 LUFS en Normal (${f(m[k].ph)} / ${f(m[k].flat)})`);
    // margen para Alto (+5 dB): en Normal el pico de un aviso suelto queda por debajo del limitador
    assert.ok(m[k].pk <= -6, `${k}: pico en Normal ${f(m[k].pk)} dBFS (−6 o menos, sin sala)`);
  }
  // denso, no picudo: la sonoridad queda a 5 dB o menos del pico (antes, a 8–10)
  for (const k of ['block', 'conf', 'test']) assert.ok(m[k].ph - m[k].pk >= -5, `${k}: sonoridad a ${f(m[k].pk - m[k].ph)} dB del pico`);
  assert.ok(Math.abs(m.conf.ph - m.block.ph) <= 1.5, `tu tx y el bloque, parecidos (${f(m.conf.ph)} / ${f(m.block.ph)})`);
  assert.ok(Math.abs(m.test.ph - m.block.ph) <= 1.5, `la prueba suena como un bloque (${f(m.test.ph)} / ${f(m.block.ph)})`);
  assert.ok(m.block.ph - m.hito.ph >= 2.5 && m.block.ph - m.hito.ph <= 5, `el hito, más discreto (${f(m.block.ph - m.hito.ph)} dB menos)`);
  assert.ok(m.block.ph - m.comet.ph >= 9 && m.block.ph - m.comet.ph <= 13, `el cometa, discreto pero audible (${f(m.block.ph - m.comet.ph)} dB menos)`);
  for (const v of [1, 2]) { const { L, R } = render('comet', v); assert.ok(Math.abs(momentary(L, R, phone) + BUS_DB - m.comet.ph) <= 1.5, `las variantes del cometa suenan igual (${v})`); }
  assert.ok(m.conf.d >= m.block.d && m.conf.d > m.hito.d + 1 && m.conf.d > m.test.d, 'tu tx dura más que los demás');
  assert.ok(m.hito.d < 1 && m.comet.d < 1 && m.test.d < 1.6, 'hito, cometa y prueba son breves');
});

test('sin fugas: al acabar la última fuente, todos los nodos del aviso salen del grafo', () => {
  for (const kind of KINDS) {
    const ctx = fakeCtx(), dest = new Node(ctx), wet = new Node(ctx), before = ctx.made.length;
    const h = schedule(ctx, { dry: dest, wet }, kind, 0);
    const mine = ctx.made.slice(before), srcs = mine.filter(n => n instanceof Src);
    assert.ok(srcs.length && srcs.every(s => typeof s.onended === 'function'), `${kind}: cada fuente avisa al acabar`);
    assert.ok(mine.some(n => n.outs.includes(wet)), `${kind}: lleva algo de sala`);
    for (const s of srcs.slice(1)) s.onended();
    assert.equal(h.done, false, `${kind}: aún suena una fuente`);
    srcs[0].onended();
    assert.equal(h.done, true);
    assert.deepEqual(mine.filter(n => !n.disc).length, 0, `${kind}: nodos sin desconectar`);
    assert.ok(!dest.disc && !wet.disc, 'la salida común no se toca');
  }
});

test('stop() apaga en 60 ms sin clic y duck() baja sin cortar', () => {
  const ctx = fakeCtx(), dest = new Node(ctx);
  const h = schedule(ctx, dest, 'block', 0), bus = ctx.made.find(n => n.outs.includes(dest));
  h.duck(0.5);
  assert.deepEqual(bus.gain.ev.at(-1).slice(0, 2), ['target', bus.gain.value * 0.35]);
  h.stop(1);
  const ev = bus.gain.ev;
  assert.deepEqual(ev.at(-1).slice(0, 3), ['lin', 0, 1.06], 'rampa a cero');
  assert.ok(ctx.made.filter(n => n instanceof Src).every(s => s.t1 <= 1.08 + 1e-9), 'las fuentes paran después de la rampa');
});

test('reparto: un cometa no tapa un bloque, el hito baja, tu tx espera a la campana y nunca más de 3', () => {
  const m = createMixer();
  const play = (k, t) => { const p = m.admit(k, t); if (p) m.add(k, p.at, p.at + 2.5, null); return p; };
  assert.ok(play('block', 10));
  assert.equal(play('comet', 10.5), null, 'cometa encima del bloque: no suena');
  const hito = m.admit('hito', 10.8);
  assert.equal(hito.gain, 0.5, 'hito encima del bloque: a la mitad');
  const conf = m.admit('conf', 10.2);
  assert.equal(conf.at, 10.6, 'tu tx empieza cuando ya ha sonado la campana');
  assert.deepEqual(conf.duck.map(v => v.kind), ['block'], 'y el bloque se baja');
  assert.equal(play('block', 11), null, 'dos bloques en 1,5 s: el segundo no');
  assert.ok(play('comet', 20) && play('comet', 25), 'cometas separados: sí');
  assert.equal(m.admit('comet', 26), null, 'dos cometas en 4 s: el segundo no');
  const b = m.admit('block', 26.5);
  assert.deepEqual(b.duck.map(v => v.kind), ['comet'], 'un bloque baja el cometa que suena');

  const full = createMixer();
  const add = (k, t) => { const p = full.admit(k, t); assert.ok(p, k); full.add(k, p.at, p.at + 3, null); };
  add('hito', 0); add('block', 0.1); add('test', 0.2);
  assert.equal(full.live.length, MAX_VOICES);
  assert.equal(full.admit('hito', 2.5), null, 'lleno y el nuevo no es más importante: no suena');
  const c = full.admit('conf', 2);
  assert.deepEqual(c.kill.map(v => v.kind), ['hito'], 'lleno: se apaga el menos importante');
  assert.ok(PRIO.conf > PRIO.block && PRIO.block > PRIO.hito && PRIO.hito > PRIO.comet);
  full.clear();
  assert.equal(full.live.length, 0);
  assert.ok(full.admit('block', 0), 'tras clear() (contexto nuevo, reloj a 0) vuelve a sonar');
});

test('la sala: determinista, sin graves de golpe, energía 1 por canal y cae hasta el silencio', () => {
  const a = roomIR(fakeCtx()), b = roomIR(fakeCtx());
  assert.equal(a.numberOfChannels, 2);
  assert.ok(Math.abs(a.length / RATE - 1.2) < 1e-3);
  for (let c = 0; c < 2; c++) {
    const d = a.getChannelData(c);
    assert.deepEqual(d, b.getChannelData(c), 'la misma sala cada vez');
    assert.ok(d.every(finite));
    let e = 0, head = 0, tail = 0; const n = d.length;
    for (let i = 0; i < n; i++) { e += d[i] * d[i]; if (i < n * 0.2) head += d[i] * d[i]; if (i > n * 0.8) tail += d[i] * d[i]; }
    assert.ok(Math.abs(e - 1) < 1e-3, `energía ${e}`);
    assert.ok(tail / head < 1e-4, 'la cola cae');
    assert.equal(d[0], 0, 'empieza en silencio');
    assert.ok(Math.abs(d[n - 1]) < 1e-6, 'y acaba en cero (sin corte)');
  }
  assert.notDeepEqual(a.getChannelData(0).slice(0, 2000), a.getChannelData(1).slice(0, 2000), 'izquierda y derecha distintas (espacio)');
});

test('el techo de la salida: lineal hasta −2 dBFS y nunca por encima de −1 dBFS', () => {
  const c = ceilingCurve(), n = c.length;
  let prev = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * 2 - 1;
    assert.ok(c[i] >= prev - 1e-9, 'monótona'); prev = c[i];
    if (Math.abs(x) <= 10 ** (-2.05 / 20)) assert.ok(Math.abs(c[i] - x) < 1e-6, 'lineal hasta −2 dBFS');
    assert.ok(Math.abs(c[i]) < 10 ** (-1.1 / 20), `por debajo de −1,1 dBFS (${c[i]})`);
  }
});

// createSound con un navegador de mentira: lo justo para encender, sonar y guardar el volumen
function browser(AC) {
  const saved = {}, store = { get: k => saved[k] ?? null, set: (k, v) => { saved[k] = String(v); }, del: k => { delete saved[k]; } };
  globalThis.window = { AudioContext: AC };
  globalThis.addEventListener ??= () => {};
  globalThis.document ??= { hidden: false, addEventListener() {} };
  return { saved, store };
}

test('volumen: Bajo / Normal / Alto, en lb.vol solo si no es el normal', () => {
  assert.ok(VOLS.low < VOLS.normal && VOLS.normal === 0 && VOLS.high > 0);
  assert.equal(readVol('low'), 'low'); assert.equal(readVol('high'), 'high');
  for (const bad of [null, '', 'normal', 'loud', '5', 'LOW']) assert.equal(readVol(bad), 'normal');
  const { saved, store } = browser(undefined);
  const s = createSound({ store });
  assert.equal(s.vol, 'normal');
  s.setVol('high'); assert.equal(saved['lb.vol'], 'high'); assert.equal(s.vol, 'high');
  s.setVol('low'); assert.equal(saved['lb.vol'], 'low');
  s.setVol('normal'); assert.equal('lb.vol' in saved, false, 'lo normal no se guarda');
  s.setVol('rarísimo'); assert.equal(s.vol, 'normal'); assert.equal('lb.vol' in saved, false);
  saved['lb.vol'] = 'low'; assert.equal(createSound({ store }).vol, 'low', 'se lee al abrir');
  saved['lb.vol'] = '<script>'; assert.equal(createSound({ store }).vol, 'normal', 'lo que no es válido se ignora');
  assert.equal(s.supported, false);
  assert.equal(s.play('block'), false, 'sin Web Audio no suena nada (ni falla)');
});

test('con un audio de mentira: encender suena la prueba, el volumen llega a la salida y no se apilan', async () => {
  const ctxs = [];
  class AC { constructor() { const c = fakeCtx(); Object.assign(this, c); this.currentTime = 1; this.resume = async () => {}; this.close = () => { this.state = 'closed'; }; ctxs.push(this); } }
  const { saved, store } = browser(AC);
  const s = createSound({ store });
  assert.equal(s.status(), 'off');
  const r = await s.test();
  assert.equal(r.why, 'off', 'apagado, «Probar» no suena');
  const r2 = await s.set(true);
  assert.equal(saved['lb.sound'], '1');
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.equal(s.status(), 'ready');
  const ctx = ctxs.at(-1), shaper = ctx.made.find(n => 'curve' in n), comp = ctx.made.find(n => 'threshold' in n);
  assert.ok(shaper.outs.includes(ctx.destination), 'la salida pasa por el techo');
  assert.ok(!shaper.outs.some(n => n.fftSize), 'el analizador ya no escucha (solo mientras se mide)');
  assert.ok(ctx.made.some(n => n.buffer && n.normalize === false), 'con sala (convolver)');
  const trim = ctx.made.find(n => n.outs?.includes(shaper)), pre = ctx.made.find(n => n.outs?.includes(comp)), t0 = trim.gain.value;
  assert.ok(comp.threshold.value < 0 && comp.ratio.value >= 12 && comp.attack.value <= 0.003, 'el compresor hace de limitador');
  s.setVol('low');
  assert.ok(Math.abs(trim.gain.ev.at(-1)[1] / t0 - 10 ** (-10 / 20)) < 1e-9, 'Bajo: 10 dB menos, después del limitador');
  s.setVol('high');
  assert.ok(Math.abs(pre.gain.ev.at(-1)[1] - 10 ** (5 / 20)) < 1e-9, 'Alto: 5 dB más, antes del limitador');
  s.setVol('normal');
  // a la vez: el bloque suena y el cometa de justo después no
  ctx.currentTime = 10;
  assert.equal(s.play('block'), true);
  assert.equal(s.play('comet'), false);
  ctx.currentTime = 30;
  assert.equal(s.play('comet'), true);
  // en reposo, la salida se desenchufa (no gasta CPU) y vuelve con el siguiente aviso
  await new Promise(r => setTimeout(r, 2400));
  assert.ok(!shaper.outs.includes(ctx.destination), 'en reposo, desenchufada');
  ctx.currentTime = 40;
  assert.equal(s.play('block'), true);
  assert.ok(shaper.outs.includes(ctx.destination), 'y se enchufa al sonar');
  // ningún evento con NaN en todo lo programado
  for (const n of ctx.made) for (const p of Object.values(n)) if (p instanceof Param) for (const e of p.ev) assert.ok(e.slice(1).every(finite), JSON.stringify(e));
  // el primer aviso de un contexto recién creado espera a que el compresor se asiente
  const fresh = ctxs.at(-1);
  assert.ok(fresh.made.filter(n => n instanceof Osc).every(o => o.t0 >= WARM), 'nada antes de WARM');
  // «Escuchar» con el sonido apagado: suena igual (es tu gesto) y no lo enciende
  await s.set(false);
  assert.equal(s.status(), 'off');
  const p = await s.preview('conf');
  assert.equal(p.ok, true);
  assert.equal(s.on, false);
  assert.equal('lb.sound' in saved, false);
  assert.equal((await s.preview('nada')).ok, false);
  assert.equal(s.info().vol, 'normal');
});
