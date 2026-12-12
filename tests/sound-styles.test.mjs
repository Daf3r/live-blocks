// node --test tests/sound-styles.test.mjs — los estilos de sonido (lb.snd): la tabla (cinco estilos, cada
// uno con sus cinco avisos, el clásico tal cual), y la señal de cada aviso de cada estilo sintetizada de
// verdad con tests/helpers/audio-render.mjs (sin sala ni compresor): empieza y acaba en cero, sin
// continua, sin saltos, sin recorte y con margen, en la franja que da un móvil, con la duración y la
// sonoridad que le tocan; y que la elección se guarda, va en la copia y se borra con lo demás.
// La cadena entera (sala, compresor, techo, los tres volúmenes) se mide en Chromium: ver README, «Sonido».
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { schedule, score, KINDS, STYLES, DEF_STYLE, readStyle, TIMBRES, PHASES, MAXF, createSound, createBus, offline } from '../src/sound.js';
import { RATE, fakeCtx, Node, Osc, Src, Gain, Param, pull, momentary, phone, peak, truePeak, mean, energy, bands, maxStep, db } from './helpers/audio-render.mjs';

const finite = x => typeof x === 'number' && Number.isFinite(x);
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const VARIANTS = kind => (kind === 'comet' ? [0, 1, 2] : [0]);
const NEW = STYLES.filter(s => s !== DEF_STYLE);
// El único aviso con una nota por debajo de 500 Hz: el bloque de «Calma» lleva el re grave (294 Hz) bajo su
// acorde, flojo: en un móvil no se oye (ni estorba: sus armónicos son las notas del acorde) y con
// auriculares o altavoces le da cuerpo. Aquí, cuánta energía puede haber por debajo de 400 Hz.
const LOW = { 'calm/block': 0.15 };
// La salida común en Normal sube 1,6 dB lo que no llega al limitador (medido en Chromium; ver sound.test.mjs)
const BUS_DB = 1.6;

// un aviso, sintetizado entero (cada uno, una sola vez)
const cache = new Map();
function render(style, kind, variant = 0) {
  const key = `${style}/${kind}/${variant}`;
  if (!cache.has(key)) {
    const ctx = fakeCtx(), dest = new Node(ctx), h = schedule(ctx, dest, kind, 0, { variant, style });
    const bus = ctx.made.find(n => n.outs.includes(dest)), n = Math.ceil((h.dur + 0.05) * RATE);
    cache.set(key, { ctx, dest, bus, h, ...pull(dest, n) });
  }
  return cache.get(key);
}
const isLfo = o => o.outs[0]?.outs[0] instanceof Param;
const voices = ctx => ctx.made.filter(n => n instanceof Osc && !isLfo(n));
const hits = ctx => ctx.made.filter(n => n instanceof Src && !(n instanceof Osc));

test('cinco estilos, el clásico por defecto, y lo que no es un estilo no cuenta', () => {
  assert.deepEqual(STYLES, ['classic', 'marimba', 'calm', 'min', 'ambient']);
  assert.equal(DEF_STYLE, 'classic');
  for (const s of STYLES) assert.equal(readStyle(s), s);
  for (const bad of [null, undefined, '', 'Classic', 'pad', 'constructor', '__proto__', 'toString', '<script>', 3, {}]) assert.equal(readStyle(bad), 'classic', String(bad));
  for (const kind of KINDS) for (const v of VARIANTS(kind)) {
    assert.deepEqual(score(kind, v), score(kind, v, 'classic'), `${kind}: sin estilo, el clásico`);
    assert.deepEqual(score(kind, v, 'no-existe'), score(kind, v, 'classic'), `${kind}: un estilo desconocido es el clásico`);
    const all = STYLES.map(s => JSON.stringify(score(kind, v, s)));
    assert.equal(new Set(all).size, STYLES.length, `${kind}: cada estilo tiene el suyo`);
  }
  for (const s of STYLES) for (const bad of ['no-existe', 'constructor', 'toString', '__proto__']) assert.equal(score(bad, 0, s), null);
});

test('el encaje es breve y más suave que el bloque en cada estilo', () => {
  for (const style of STYLES) {
    const block = render(style,'block');
    for (let v=0; v<6; v++) {
      const {L,R,h} = render(style,'landing',v);
      const pk = peak(L,R);
      assert.ok(pk > .001 && pk < peak(block.L,block.R),style);
      assert.ok(h.dur < .7,style);
      assert.ok(Math.abs(L.at(-1))+Math.abs(R.at(-1)) < .00001);
    }
  }
});

test('el clásico no ha cambiado: las mismas notas y los mismos niveles de siempre', () => {
  // una huella de la partitura: si alguien toca el clásico sin querer, salta aquí
  const sum = kind => { const s = score(kind); return [s.gain, s.send, s.notes.length, (s.noise || []).length, +s.notes.reduce((a, n) => a + n.f * n.lvl * n.d + n.t, 0).toFixed(3)]; };
  assert.deepEqual(sum('block'), [0.193, 0.34, 1, 1, 1703.256]);
  assert.deepEqual(sum('conf'), [0.454, 0.28, 7, 4, 6186.452]);
  assert.deepEqual(sum('hito'), [0.428, 0.2, 2, 2, 810.679]);
  assert.deepEqual(sum('comet'), [0.296, 0.45, 2, 0, 895.39]);
  assert.deepEqual(sum('test'), [0.16, 0.22, 2, 1, 2078.352]);
  assert.deepEqual(TIMBRES.bell[0], [0.75, 0.12, 0.8, 0.45]);
  for (const kind of KINDS) for (const n of score(kind).notes) assert.ok(!n.bend && !PHASES[n.tim], `${kind}: sin bend ni fases propias`);
});

test('cada estilo tiene sus cinco avisos, con cifras finitas, timbres que existen y nada fuera de la franja', () => {
  for (const style of STYLES) for (const kind of KINDS) for (const v of [0, 1, 2]) {
    const s = score(kind, v, style), id = `${style}/${kind}`;
    assert.ok(s && s.notes.length && finite(s.gain) && s.gain > 0 && s.gain <= 1, `${id}: partitura`);
    assert.ok(finite(s.send) && s.send >= 0 && s.send <= 0.6, `${id}: sala ${s.send}`);
    assert.ok(s.notes.length <= 8, `${id}: ${s.notes.length} notas (8 como mucho)`);
    for (const n of s.notes) {
      for (const k of ['f', 't', 'd', 'lvl', 'a']) assert.ok(finite(n[k]) && n[k] >= 0, `${id}: ${k} = ${n[k]}`);
      assert.ok(n.a >= 0.002, `${id}: ataque de 2 ms o más (${n.a})`);
      assert.ok(n.d > n.a + 0.02, `${id}: la caída dura más que el ataque`);
      assert.ok(n.lvl > 0 && n.lvl <= 1, `${id}: nivel ${n.lvl}`);
      assert.ok(Array.isArray(TIMBRES[n.tim]) && TIMBRES[n.tim].length, `${id}: timbre ${n.tim}`);
      assert.ok(n.f >= (LOW[id] ? 290 : 500) && n.f <= 2400, `${id}: nota a ${Math.round(n.f)} Hz (de 500 a 2400)`);
      for (const [r, l, k] of TIMBRES[n.tim]) {
        assert.ok(finite(r) && finite(l) && finite(k) && r > 0 && l > 0 && k > 0 && k <= 1, `${id}: parcial ${[r, l, k]}`);
        assert.ok(n.f * r >= (LOW[id] ? 290 : 400), `${id}: parcial a ${Math.round(n.f * r)} Hz (400 Hz o más)`);
      }
      if (n.pan !== undefined) assert.ok(finite(n.pan) && Math.abs(n.pan) <= 0.5, `${id}: panorama ${n.pan} (sin irse a un lado)`);
      if (n.sus) assert.ok(n.sus[0] > 0 && n.sus[0] < n.d && n.sus[1] > 0 && n.sus[1] < 1, `${id}: sostén ${n.sus}`);
      if (n.bend) assert.ok(n.bend[0] > 0.5 && n.bend[0] < 2 && n.bend[1] >= 0.004 && n.bend[1] < n.d && n.f * n.bend[0] <= MAXF, `${id}: bend ${n.bend}`);
      if (n.trem) assert.ok(n.trem[0] > 0 && n.trem[0] < 12 && n.trem[1] > 0 && n.trem[1] <= 1, `${id}: trémolo ${n.trem}`);
      for (const k of ['bloom', 'top']) if (k in n) assert.ok(finite(n[k]) && n[k] > 0, `${id}: ${k}`);
    }
    for (const z of s.noise || []) {
      for (const k of ['t', 'f', 'q', 'lvl', 'a', 'd']) assert.ok(finite(z[k]) && z[k] >= 0, `${id}: golpe ${k}`);
      assert.ok(z.a >= 0.002 && z.d > z.a && z.d <= 0.1 && z.lvl <= 0.3 && z.f >= 800 && z.f <= 3500, `${id}: golpe ${JSON.stringify(z)}`);
    }
  }
  for (const style of STYLES) {
    assert.deepEqual(score('comet', 0, style), score('comet', 3, style), `${style}: los cometas rotan entre 3 variantes`);
    assert.notDeepEqual(score('comet', 0, style).notes.map(n => n.f), score('comet', 1, style).notes.map(n => n.f), `${style}: y no suenan siempre igual`);
  }
  // las fases propias de un timbre: una por parcial, entre 0 y 1
  for (const [tim, ph] of Object.entries(PHASES)) {
    assert.ok(TIMBRES[tim], `fases de un timbre que no existe: ${tim}`);
    assert.equal(ph.length, TIMBRES[tim].length, `${tim}: una fase por parcial`);
    assert.ok(ph.every(p => finite(p) && p >= 0 && p < 1), `${tim}: fases ${ph}`);
  }
});

test('la señal de cada aviso: empieza y acaba en cero, sin continua, sin saltos y sin recorte', () => {
  for (const style of STYLES) for (const kind of KINDS) for (const v of VARIANTS(kind)) {
    const { ctx, bus, L, R } = render(style, kind, v), id = `${style}/${kind}/${v}`, pk = peak(L, R);
    for (const x of [L, R]) {
      assert.ok(x.every(Number.isFinite), `${id}: muestras finitas`);
      assert.equal(x[0], 0, `${id}: la primera muestra es 0`);
      assert.equal(x[x.length - 1], 0, `${id}: la última muestra es 0`);
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(x[i]) < pk * 0.02, `${id}: entra desde cero (muestra ${i}: ${x[i]})`);
      for (let i = x.length - Math.floor(0.02 * RATE); i < x.length; i++) assert.ok(Math.abs(x[i]) < 1e-4, `${id}: la cola acaba en silencio`);
      assert.ok(Math.abs(mean(x)) < 1e-4, `${id}: sin continua (${mean(x)})`);
      assert.ok(db(truePeak(x)) <= db(pk) + 0.5, `${id}: el pico entre muestras no pasa del de las muestras`);
    }
    // se oye y no recorta: en Normal, con margen bajo el limitador (umbral a −4 dB, rodilla desde −4,5)
    assert.ok(pk > 0.03, `${id}: suena (pico ${pk})`);
    assert.ok(db(pk) + BUS_DB <= -4.6, `${id}: pico en Normal ${(db(pk) + BUS_DB).toFixed(1)} dBFS (−4,6 o menos, sin sala)`);
    // un clic sería un escalón: entre dos muestras la onda no cambia más de lo que permiten sus senos y sus golpes
    const top = g => Math.max(0, ...g.gain.ev.map(e => e[1]));
    const slope = bus.gain.value * (voices(ctx).reduce((a, o) => a + 2 * Math.PI * Math.max(o.frequency.value, ...o.frequency.ev.map(e => e[1])) / RATE * top(o.outs[0]), 0)
      + hits(ctx).reduce((a, s) => a + 2 * top(s.outs[0].outs[0].outs[0]), 0));
    const step = Math.max(maxStep(L), maxStep(R));
    assert.ok(step <= slope * 1.02, `${id}: sin saltos (máx ${step.toFixed(4)}, límite ${slope.toFixed(4)})`);
    // ni un canal se queda con todo
    assert.ok(Math.abs(10 * Math.log10(energy(L) / energy(R))) <= 3, `${id}: izquierda y derecha a 3 dB o menos`);
    // nada programado con NaN, cada fuente para después de empezar y su envolvente acaba en cero
    for (const n of ctx.made) for (const p of Object.values(n)) if (p instanceof Param) for (const e of p.ev) assert.ok(e.slice(1).every(finite), `${id}: evento sin NaN ${JSON.stringify(e)}`);
    for (const o of voices(ctx)) {
      const g = o.outs[0];
      assert.ok(g instanceof Gain && o.t1 > o.t0, `${id}: para después de empezar`);
      assert.equal(g.gain.at(o.t0), 0, `${id}: la nota entra desde cero`);
      assert.equal(g.gain.at(o.t1 - 1e-6), 0, `${id}: ganancia a cero antes de parar`);
      assert.ok(o.frequency.value > 0 && o.frequency.value <= MAXF, `${id}: frecuencia ${o.frequency.value}`);
    }
  }
});

test('en la franja de un móvil: casi todo entre 500 Hz y 4 kHz, nada por debajo de 400 Hz ni por encima de 5,5 kHz', () => {
  for (const style of STYLES) for (const kind of KINDS) {
    const { L, R } = render(style, kind), m = Float64Array.from(L, (v, i) => (v + R[i]) / 2);
    const [low, mid, high] = bands(m, [[0, 400], [500, 4000], [5500, 0]]);
    assert.ok(mid >= (LOW[style + '/' + kind] ? 0.8 : 0.9), `${style}/${kind}: ${Math.round(mid * 100)} % de la energía entre 500 Hz y 4 kHz`);
    assert.ok(low < (LOW[style + '/' + kind] || 0.01), `${style}/${kind}: ${(low * 100).toFixed(2)} % por debajo de 400 Hz`);
    assert.ok(high < 0.005, `${style}/${kind}: ${(high * 100).toFixed(2)} % por encima de 5,5 kHz (sin aspereza)`);
  }
});

// Lo que dura cada aviso (s) y lo que suena en Normal con un altavoz de móvil de modelo (LUFS momentáneo):
// [duración mínima, máxima, LUFS mínimo, máximo]. El bloque es el aviso principal de cada estilo; tu tx,
// más ligera; el hito, breve; el cometa, discreto. «Mínimo» suena más flojo a propósito.
const WANT = {
  classic: { block: [2.5, 3.6, -11, -9], conf: [2.5, 3.6, -11, -9], hito: [0.5, 1, -14.5, -12.5], comet: [0.3, 1, -22.5, -20], test: [1, 1.6, -11.5, -9] },
  marimba: { block: [2, 3, -12.5, -10.5], conf: [1, 1.8, -14.7, -12.7], hito: [0.6, 1.1, -16.5, -14.5], comet: [0.3, 0.9, -22.5, -20.5], test: [0.8, 1.5, -15, -13] },
  calm: { block: [2.8, 3.6, -13, -11], conf: [1.4, 2.2, -14.5, -12.5], hito: [0.7, 1.2, -16, -14], comet: [0.4, 0.9, -23, -21], test: [1, 1.6, -13.5, -11.5] },
  min: { block: [0.5, 0.9, -18, -16], conf: [0.3, 0.6, -20, -18], hito: [0.12, 0.4, -24, -21.5], comet: [0.06, 0.2, -30.5, -28], test: [0.3, 0.6, -20.5, -18.5] },
  ambient: { block:[2.5,3,-13.5,-11.5], conf:[1.4,1.9,-15.5,-13.5], hito:[.7,1,-17.5,-15.5], comet:[.45,.85,-24,-22], test:[1,1.6,-14.5,-12.5] },
};
test('cada aviso dura y suena lo que le toca: el bloque manda, tu tx es más ligera, el hito breve y el cometa discreto', () => {
  const f = x => x.toFixed(1);
  assert.deepEqual(Object.keys(WANT), STYLES);
  for (const style of STYLES) {
    const m = {};
    for (const kind of KINDS) {
      const { L, R, h } = render(style, kind), [d0, d1, lo, hi] = WANT[style][kind];
      m[kind] = { ph: momentary(L, R, phone) + BUS_DB, flat: momentary(L, R) + BUS_DB, short: momentary(L, R, phone, 0.1) + BUS_DB, d: h.dur };
      assert.ok(h.dur >= d0 && h.dur <= d1, `${style}/${kind}: dura ${h.dur.toFixed(2)} s (de ${d0} a ${d1})`);
      assert.ok(m[kind].ph >= lo && m[kind].ph <= hi, `${style}/${kind}: ${f(m[kind].ph)} LUFS con altavoz de móvil (de ${lo} a ${hi})`);
      assert.ok(m[kind].ph <= -8.5 && m[kind].flat <= -8.5, `${style}/${kind}: nada por encima de −8,5 LUFS en Normal`);
    }
    assert.ok(m.block.d >= Math.max(m.hito.d, m.comet.d, m.test.d), `${style}: el bloque dura más que el hito, el cometa y la prueba`);
    assert.ok(m.hito.d <= 1.2 && m.comet.d <= 1 && m.test.d <= 1.6, `${style}: hito, cometa y prueba son breves`);
    assert.ok(m.block.ph - m.hito.ph >= 2.5 && m.block.ph - m.hito.ph <= 6.5, `${style}: el hito, más discreto (${f(m.block.ph - m.hito.ph)} dB menos)`);
    assert.ok(m.block.ph - m.comet.ph >= 8 && m.block.ph - m.comet.ph <= 13, `${style}: el cometa, discreto pero audible (${f(m.block.ph - m.comet.ph)} dB menos)`);
    assert.ok(m.hito.ph > m.comet.ph + 3, `${style}: el hito suena más que el cometa`);
    for (const v of [1, 2]) { const { L, R } = render(style, 'comet', v); assert.ok(Math.abs(momentary(L, R, phone) + BUS_DB - m.comet.ph) <= 1.5, `${style}: las variantes del cometa suenan igual (${v})`); }
    if (style !== DEF_STYLE) {
      // en los estilos nuevos tu tx es más ligera que el bloque: más corta y 1–3,5 dB menos
      assert.ok(m.conf.d < m.block.d - 0.25, `${style}: tu tx dura menos que el bloque`);
      assert.ok(m.block.ph - m.conf.ph >= 1 && m.block.ph - m.conf.ph <= 3.5, `${style}: tu tx, ${f(m.block.ph - m.conf.ph)} dB menos que el bloque (de 1 a 3,5)`);
      assert.ok(m.block.short >= m.conf.short, `${style}: y también en el golpe`);
    }
  }
  // de un estilo a otro: el bloque de marimba y el de calma, a 3 dB o menos del clásico; el mínimo, entre 5 y 9 menos
  const blk = s => momentary(render(s, 'block').L, render(s, 'block').R, phone) + BUS_DB;
  assert.ok(blk('classic') - blk('marimba') >= 0 && blk('classic') - blk('marimba') <= 3, `marimba: ${f(blk('classic') - blk('marimba'))} dB menos que el clásico`);
  assert.ok(blk('classic') - blk('calm') >= 0 && blk('classic') - blk('calm') <= 3, `calma: ${f(blk('classic') - blk('calm'))} dB menos que el clásico`);
  assert.ok(blk('classic') - blk('min') >= 5 && blk('classic') - blk('min') <= 9, `mínimo: ${f(blk('classic') - blk('min'))} dB menos que el clásico`);
});

test('cada estilo es lo que dice: la marimba golpea, la calma se abre despacio y el mínimo resbala y se calla enseguida', () => {
  // cuánto tarda en llegar a la mitad de su pico (el ataque que se oye)
  const rise = (style, kind) => { const { L, R } = render(style, kind), pk = peak(L, R); for (let i = 0; i < L.length; i++) if (Math.max(Math.abs(L[i]), Math.abs(R[i])) >= pk / 2) return i / RATE; return Infinity; };
  for (const kind of ['block', 'conf', 'hito', 'test']) {
    assert.ok(rise('marimba', kind) < 0.02, `marimba/${kind}: golpe (${rise('marimba', kind)} s)`);
    assert.ok(rise('min', kind) < 0.01, `min/${kind}: golpe seco`);
    assert.ok(rise('calm', kind) > 0.03, `calm/${kind}: sin golpe (${rise('calm', kind)} s)`);
  }
  assert.ok(rise('calm', 'block') > 0.08, 'calm/block: se abre despacio');
  // «Calma» no lleva ruido (no hay golpe de baqueta); los otros dos, en todos sus avisos de más de una nota
  for (const kind of KINDS) assert.equal(hits(render('calm', kind).ctx).length, 0, `calm/${kind}: sin golpes de ruido`);
  for (const kind of ['block', 'conf', 'hito', 'test']) for (const s of ['marimba', 'min']) assert.ok(hits(render(s, kind).ctx).length >= 1, `${s}/${kind}: con su golpe`);
  // bend: solo en «Mínimo»; el seno arranca ya en su frecuencia de partida (valor fijo) y resbala hasta su nota
  for (const style of STYLES) for (const kind of KINDS) {
    const { ctx } = render(style, kind), sc = score(kind, 0, style);
    for (const o of voices(ctx)) {
      if (style !== 'min') { assert.equal(o.frequency.ev.length, 0, `${style}/${kind}: la frecuencia va como valor, sin eventos`); continue; }
      const [[k0, f0, t0], [k1, f1, t1]] = o.frequency.ev, n = sc.notes.find(x => Math.abs(x.f - f1) < 1e-6);
      assert.equal(o.frequency.ev.length, 2);
      assert.ok(n && k0 === 'set' && k1 === 'exp', `min/${kind}: fija y rampa`);
      assert.equal(o.frequency.value, f0, 'el valor de partida va también como valor fijo');
      assert.ok(Math.abs(f0 - n.f * n.bend[0]) < 1e-6 && Math.abs(t0 - o.t0) < 1e-9 && Math.abs(t1 - t0 - n.bend[1]) < 1e-9, `min/${kind}: de ${f0} a ${f1} en ${t1 - t0} s`);
    }
  }
  // el acorde de «Calma» va en afinación justa: su tercera es 5/4 de la fundamental
  const fs = score('test', 0, 'calm').notes.map(n => n.f).sort((a, b) => a - b);
  assert.ok(Math.abs(fs[1] / fs[0] - 5 / 4) < 1e-9 && Math.abs(fs[2] / fs[0] - 2 ** (7 / 12)) < 1e-9, `acorde ${fs}`);
});

test('sin fugas en ningún estilo: al acabar la última fuente, todos los nodos del aviso salen del grafo', () => {
  for (const style of NEW) for (const kind of KINDS) {
    const ctx = fakeCtx(), dest = new Node(ctx), wet = new Node(ctx), before = ctx.made.length;
    const h = schedule(ctx, { dry: dest, wet }, kind, 0, { style });
    const mine = ctx.made.slice(before), srcs = mine.filter(n => n instanceof Src);
    assert.ok(srcs.length && srcs.every(s => typeof s.onended === 'function'), `${style}/${kind}: cada fuente avisa al acabar`);
    assert.ok(mine.some(n => n.outs.includes(wet)), `${style}/${kind}: lleva algo de sala`);
    assert.ok(srcs.length <= 56, `${style}/${kind}: ${srcs.length} fuentes (56 como mucho)`);
    for (const s of srcs.slice(1)) s.onended();
    assert.equal(h.done, false, `${style}/${kind}: aún suena una fuente`);
    srcs[0].onended();
    assert.equal(h.done, true);
    assert.equal(mine.filter(n => !n.disc).length, 0, `${style}/${kind}: nodos sin desconectar`);
    assert.ok(!dest.disc && !wet.disc, 'la salida común no se toca');
    // stop() a mitad: rampa a cero y las fuentes paran después
    const c2 = fakeCtx(), d2 = new Node(c2), h2 = schedule(c2, d2, kind, 0, { style }), bus = c2.made.find(n => n.outs.includes(d2));
    h2.stop(0.05);
    assert.deepEqual(bus.gain.ev.at(-1).slice(0, 3), ['lin', 0, 0.05 + 0.06], `${style}/${kind}: stop() baja a cero en 60 ms`);
    assert.ok(c2.made.filter(n => n instanceof Src).every(s => s.t1 <= 0.05 + 0.08 + 1e-9), `${style}/${kind}: y las fuentes paran después de la rampa`);
  }
});

// createSound con un navegador de mentira
function browser(AC) {
  const saved = {}, store = { get: k => saved[k] ?? null, set: (k, v) => { saved[k] = String(v); }, del: k => { delete saved[k]; } };
  globalThis.window = { AudioContext: AC };
  globalThis.addEventListener ??= () => {};
  globalThis.document ??= { hidden: false, addEventListener() {} };
  return { saved, store };
}

test('el estilo se guarda en lb.snd solo si no es el clásico, y lo que no vale se ignora', () => {
  const { saved, store } = browser(undefined);
  const s = createSound({ store });
  assert.equal(s.style, 'classic');
  for (const st of NEW) { s.setStyle(st); assert.equal(saved['lb.snd'], st); assert.equal(s.style, st); assert.equal(s.info().style, st); }
  s.setStyle('classic'); assert.equal('lb.snd' in saved, false, 'el de siempre no se guarda');
  s.setStyle('marimba'); s.setStyle('rarísimo'); assert.equal(s.style, 'classic'); assert.equal('lb.snd' in saved, false);
  saved['lb.snd'] = 'calm'; assert.equal(createSound({ store }).style, 'calm', 'se lee al abrir');
  for (const bad of ['<script>', 'constructor', 'CALM', '']) { saved['lb.snd'] = bad; assert.equal(createSound({ store }).style, 'classic', `«${bad}» se ignora`); }
  assert.equal(Object.keys(saved).filter(k => k !== 'lb.snd').length, 0, 'elegir estilo no toca nada más (ni enciende el sonido)');
});

test('el encaje requiere ambos controles, pestaña visible y pantalla desbloqueada', async () => {
  let clock, blocked = false;
  class AC {
    constructor() {
      Object.assign(this, fakeCtx());
      this.close = () => { this.state = 'closed'; };
      clock = this;
    }
  }
  const {saved,store} = browser(AC);
  const sound = createSound({store,locked:()=>blocked});
  assert.equal(sound.landings,false);
  sound.setLandings(true);
  assert.deepEqual(saved,{'lb.landings':'1'});
  assert.equal(createSound({store}).landings,true);
  assert.equal(sound.play('landing'),false);
  await sound.set(true);
  clock.currentTime = 10;
  blocked = true;
  assert.equal(sound.play('landing'),false);
  blocked = false;
  document.hidden = true;
  try { assert.equal(sound.play('landing',{hidden:true}),false); }
  finally { document.hidden = false; }
  assert.equal(sound.play('landing'),true);
  sound.setLandings(false);
  assert.equal('lb.landings' in saved,false);
  clock.currentTime = 20;
  assert.equal(sound.play('landing'),false);
  await sound.set(false);
});

test('con un audio de mentira: «Escuchar» y los avisos suenan con el estilo elegido, desde el siguiente', async () => {
  const ctxs = [];
  class AC { constructor() { Object.assign(this, fakeCtx()); this.currentTime = 1; this.resume = async () => {}; this.close = () => { this.state = 'closed'; }; ctxs.push(this); } }
  const { saved, store } = browser(AC);
  saved['lb.snd'] = 'min';
  const s = createSound({ store });
  // con el sonido apagado: «Escuchar» suena con el estilo guardado y no enciende nada
  const p = await s.preview('block');
  assert.equal(p.ok, true, JSON.stringify(p));
  assert.equal(s.on, false); assert.equal('lb.sound' in saved, false);
  const ctx = ctxs.at(-1), bent = () => ctx.made.filter(n => n instanceof Osc && n.frequency.ev.length).length, oscs = () => ctx.made.filter(n => n instanceof Osc).length;
  assert.equal(bent(), score('block', 0, 'min').notes.length, 'ha sonado el bloque de «Mínimo» (sus senos resbalan)');
  // cambiar de estilo y volver a escuchar: suena el nuevo, en el mismo contexto de audio
  s.setStyle('marimba');
  const n0 = oscs(), b0 = bent();
  assert.equal((await s.preview('block')).ok, true);
  assert.equal(ctxs.length, 1, 'el mismo contexto de audio');
  assert.equal(bent(), b0, 'ya no es «Mínimo»');
  const want = score('block', 0, 'marimba').notes.reduce((a, n) => a + TIMBRES[n.tim].reduce((k, [r, , , beat]) => k + (n.f * r > MAXF ? 0 : beat ? 2 : 1), 0), 0);
  assert.equal(oscs() - n0, want, 'los senos del bloque de marimba');
  // encendido: los avisos de verdad también
  await s.set(true);
  const live = ctxs.at(-1);
  s.setStyle('min');
  live.currentTime = 10;
  const b1 = live.made.filter(n => n instanceof Osc && n.frequency.ev.length).length;
  assert.equal(s.play('conf'), true);
  assert.equal(live.made.filter(n => n instanceof Osc && n.frequency.ev.length).length - b1, score('conf', 0, 'min').notes.length, 'tu tx, en «Mínimo»');
  for (const n of live.made) for (const q of Object.values(n)) if (q instanceof Param) for (const e of q.ev) assert.ok(e.slice(1).every(finite), JSON.stringify(e));
  assert.equal(s.info().style, 'min');
  await s.set(false);
});

test('el cebo del compresor (Firefox): un seno estéreo que no se oye, solo mientras la salida está enchufada', () => {
  const ctx = fakeCtx(), bus = createBus(ctx), comp = ctx.made.find(n => n.threshold), pre = ctx.made.find(n => n.outs.includes(comp));
  const oscs = () => ctx.made.filter(n => n instanceof Osc);
  assert.equal(oscs().length, 0, 'sin enchufar, no hay cebo');
  bus.prime(true);
  const [o] = oscs(), g = o.outs[0];
  assert.equal(oscs().length, 1);
  assert.equal(o.frequency.value, 40); assert.ok(g.gain.value <= 1e-6, 'a −120 dBFS: no se oye');
  assert.equal(g.channelCount, 2); assert.equal(g.channelCountMode, 'explicit');   // al compresor le llega siempre estéreo
  assert.deepEqual(g.outs, [pre], 'entra antes del compresor');
  assert.ok(o.t0 >= 0 && o.t1 === undefined, 'arranca y no para');
  bus.prime(true);
  assert.equal(oscs().length, 1, 'uno solo');
  bus.prime(false);
  assert.ok(o.t1 !== undefined, 'al desenchufar, para');
  o.onended();
  assert.ok(o.disc && g.disc, 'y sale del grafo');
  bus.prime(true); bus.close();
  assert.equal(oscs().length, 2); assert.ok(oscs()[1].t1 !== undefined, 'al cerrar la salida, también');
  // al medir un aviso entero va puesto desde el principio
  const c2 = fakeCtx(); offline(c2, 'hito', { style: 'min' });
  assert.equal(c2.made.filter(n => n instanceof Osc && n.frequency.value === 40 && n.t0 === 0).length, 1);
});

test('lb.snd va en la copia de seguridad, se borra con «Borrar mis datos locales» y cada estilo tiene su botón', () => {
  const main = read('src/main.js'), avisos = read('src/avisos.js');
  const keys = /const BACKUP_KEYS = \[([^\]]+)\]/.exec(main)[1].split(',').map(k => k.trim().replace(/'/g, ''));
  assert.ok(keys.includes('lb.snd'), 'lb.snd en BACKUP_KEYS');
  for (const k of ['lb.sound', 'lb.vol', 'lb.ring', 'lb.landings']) assert.ok(keys.includes(k), `${k} sigue en la copia`);
  assert.match(main, /wipeBrowser\(\{ store,/, '«Borrar mis datos locales» borra todas las claves lb.* (store.js, tests/store.test.mjs)');
  for (const s of STYLES) assert.ok(avisos.includes(`['${s}', T\``), `${s}: sin botón en «Sonido y avisos»`);
  assert.match(avisos, /sound\.setStyle\(id\); update\(\); listen\('block'\)/, 'al elegir un estilo suena su bloque');
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(avisos.replace(/^\s*\/\/.*$/gm, '')), 'el panel no mete HTML');
  assert.ok(read('README.md').includes('`lb.snd`'), 'lb.snd en el README (Privacidad)');
});
