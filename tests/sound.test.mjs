// node tests/sound.test.mjs — los avisos de sound.js no hacen «clic» (empiezan y acaban en cero), se oyen\n// (pico de −12 a −1 dBFS al volumen real) y suenan donde un altavoz pequeño da sonido (por encima de 500 Hz).
// Sin Web Audio: un contexto de mentira anota lo que schedule() programa (osciladores, rampas de
// ganancia y de frecuencia) y aquí se sintetiza la onda muestra a muestra con esas mismas reglas.
import assert from 'node:assert/strict';
import { schedule, KINDS, VOL } from '../src/sound.js';

const RATE = 48000;
class Param {
  constructor(v = 0) { this.value = v; this.ev = []; }
  setValueAtTime(v, t) { this.ev.push(['set', v, t]); }
  linearRampToValueAtTime(v, t) { this.ev.push(['lin', v, t]); }
  exponentialRampToValueAtTime(v, t) { this.ev.push(['exp', v, t]); }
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
class Node { constructor() { this.to = null; } connect(n) { this.to = n; } }
class Gain extends Node { constructor() { super(); this.gain = new Param(1); } }
class Osc extends Node { constructor(list) { super(); this.frequency = new Param(440); list.push(this); } start(t) { this.t0 = t; } stop(t) { this.t1 = t; } }
function render(kind, volume) {
  const oscs = [], dest = new Node();
  const ctx = { currentTime: 0, createGain: () => new Gain(), createOscillator: () => new Osc(oscs) };
  const dur = schedule(ctx, dest, kind, 0, volume);
  const n = Math.ceil((dur + 0.05) * RATE), out = new Float64Array(n);
  for (const o of oscs) {
    assert.equal(o.type, 'sine', `${kind}: solo senos`);
    assert.ok(o.t0 >= 0 && o.t1 > o.t0 && o.t1 <= dur + 1e-9, `${kind}: cada oscilador arranca y para dentro de la duración`);
    const g = o.to, master = g.to;
    assert.equal(master.to, dest, `${kind}: oscilador → ganancia → volumen → salida`);
    let phase = 0;
    for (let i = Math.ceil(o.t0 * RATE); i < Math.min(n, Math.floor(o.t1 * RATE)); i++) {
      const t = i / RATE;
      out[i] += Math.sin(phase) * g.gain.at(t) * master.gain.value;
      phase += 2 * Math.PI * o.frequency.at(t) / RATE;
    }
    // justo antes de parar, la ganancia ya es cero: parar el oscilador no corta nada
    assert.equal(g.gain.at(o.t1 - 1e-6), 0, `${kind}: ganancia a cero antes de parar`);
    assert.equal(g.gain.at(o.t0), 0, `${kind}: la nota entra desde cero`);
  }
  // límite de pendiente: la suma de lo que cada seno puede cambiar en una muestra (2πf·A/RATE)
  const slope = oscs.reduce((a, o) => a + 2 * Math.PI * Math.max(...o.frequency.ev.map(e => e[1])) / RATE * Math.max(...o.to.gain.ev.map(e => e[1])) * volume, 0);
  const attack = Math.min(...oscs.map(o => o.to.gain.ev.find(e => e[0] === 'lin')[2] - o.t0));
  // energía por nota ≈ nivel² × duración; la de las notas por debajo de 500 Hz, aparte
  const en = o => Math.max(...o.to.gain.ev.map(e => e[1])) ** 2 * (o.t1 - o.t0), low = o => Math.min(...o.frequency.ev.map(e => e[1])) < 500;
  const share = oscs.filter(o => !low(o)).reduce((a, o) => a + en(o), 0) / oscs.reduce((a, o) => a + en(o), 0);
  return { out, dur, oscs: oscs.length, slope, attack: +attack.toFixed(4), share };
}

let cases = 0;
for (const kind of KINDS) {
  // al volumen real (VOL): suena fuerte como un aviso corriente y no satura
  const vol = VOL, { out, dur, oscs, slope, attack, share } = render(kind, vol);
  assert.ok(oscs >= 1 && dur > 0.1 && dur < 1.5, `${kind}: corto (${dur} s)`);
  assert.equal(out[0], 0, `${kind}: primera muestra 0`);
  assert.equal(out[out.length - 1], 0, `${kind}: última muestra 0`);
  let peak = 0, step = 0;
  for (let i = 1; i < out.length; i++) { peak = Math.max(peak, Math.abs(out[i])); step = Math.max(step, Math.abs(out[i] - out[i - 1])); }
  assert.ok(peak >= 0.25 && peak <= 0.9, `${kind}: se oye (≥ −12 dBFS) y no satura (pico ${peak.toFixed(3)})`);
  // un clic sería un escalón: entre dos muestras la onda no cambia más de lo que permiten sus senos
  assert.ok(step <= slope * 1.02, `${kind}: sin saltos entre muestras (máx ${step.toFixed(4)}, límite ${slope.toFixed(4)})`);
  assert.ok(attack >= 0.002, `${kind}: cada nota entra en 2 ms o más (${attack} s)`);
  // lo que da el altavoz de un móvil o un portátil: casi toda la energía por encima de 500 Hz
  assert.ok(share >= 0.95, `${kind}: ${Math.round(share * 100)} % de la energía por encima de 500 Hz`);
  // la cola: los últimos 20 ms ya son silencio
  for (let i = out.length - Math.floor(0.02 * RATE); i < out.length; i++) assert.ok(Math.abs(out[i]) < 1e-4, `${kind}: cola en silencio`);
  cases += 1;
}
assert.ok(KINDS.includes('conf'), 'hay un aviso propio para «tu tx se ha confirmado»');
assert.equal(schedule({}, {}, 'no-existe'), 0, 'un aviso desconocido no programa nada');
console.log(`${cases + 2} casos bien`);
