// node --test tests/soundscape.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signatureScore, activityScore } from '../src/soundscape.js';
import { STYLES, schedule, createSound, createMixer } from '../src/sound.js';
import { pickBackup } from '../src/follow-calc.js';
import { fakeCtx, Node, Osc, Src, Gain, RATE, pull, peak, truePeak, mean, phone, momentary } from './helpers/audio-render.mjs';

const genesis = '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';
const tune = score => score.notes.map(n => [Math.round(n.f), Math.round(n.t * 1000)]);
const all = { movements: true, ambience: true };
const flow = { delta: { in: 8, out: 4, gone: 1 } };

test('la firma usa el hash entero y conserva notas y ritmo en los cinco estilos y en el informe', () => {
  const expected = [[880, 0], [1175, 165], [880, 330], [659, 475], [587, 620]];
  for (const style of STYLES) {
    assert.deepEqual(tune(signatureScore(genesis, style)), expected);
    assert.deepEqual(signatureScore(genesis, style), signatureScore(genesis.toUpperCase(), style));
  }
  for (const pos of [0, 31, 63]) {
    const changed = genesis.slice(0, pos) + 'b' + genesis.slice(pos + 1);
    assert.notDeepEqual(tune(signatureScore(changed)), expected);
  }
  const samples = new Set();
  for (let i = 0; i < 256; i++) {
    const s = tune(signatureScore(i.toString(16).padStart(64, '0')));
    assert.equal(s.length, 5);
    assert.ok(s.every(([f,t], j) => f >= 587 && f <= 1319 && t <= 820 && (!j || s[j-1][0] !== f && t > s[j-1][1])));
    samples.add(JSON.stringify(s));
  }
  assert.ok(samples.size >= 240);
  assert.deepEqual(signatureScore(genesis, 'constructor'), signatureScore(genesis, 'classic'));
  for (const bad of [undefined, null, 42, [genesis], '', 'f'.repeat(65), 'z'.repeat(64), 'demo900000-abcdef']) {
    assert.equal(signatureScore(bad), null);
  }
  assert.ok(signatureScore('demo900000-abcdef', 'classic', true));
  assert.equal(signatureScore(genesis, 'classic', true), null);
});

test('la plantilla dicta el acorde y los tres gestos. Sin actividad no hay audio', () => {
  for (const delta of [{}, null, {in:0,out:0,gone:0}, {in:-1,out:NaN,gone:'4'}, {in:Infinity,out:1.2}]) {
    assert.equal(activityScore(delta, all), null);
  }
  assert.equal(activityScore(flow.delta, {}), null);
  const chords = [1, 8, 80].map(n => activityScore({in:n}, {ambience:true}).notes);
  assert.deepEqual(chords.map(c => c.length), [2,3,4]);
  assert.ok(chords[0][0].lvl < chords[1][0].lvl && chords[1][0].lvl < chords[2][0].lvl);
  assert.deepEqual(activityScore({in:40000}, {ambience:true}).notes, chords[2]);
  const [entry, shift, exit] = ['in', 'out', 'gone'].map(k => activityScore({[k]:1}, {movements:true}).notes);
  assert.ok(entry[0].bend[0] < 1 && exit[0].bend[0] > 1);
  assert.equal(shift.length, 2);
  assert.ok(shift[0].pan < 0 && shift[1].pan > 0 && shift[0].t < shift[1].t);
  assert.equal(activityScore({in:5000,out:2000,gone:3000}, all).notes.length, 8);
});

test('partituras nuevas sintetizadas sin recorte, clics, continua ni nodos conectados al acabar', () => {
  const music = [...STYLES.map(style => signatureScore(genesis, style)),
    activityScore(flow.delta, all), activityScore({in:1}, {ambience:true}), activityScore({in:200}, {ambience:true}),
    ...['in','out','gone'].map(k => activityScore({[k]:1}, {movements:true}))];
  for (const [i, part] of music.entries()) {
    const ctx = fakeCtx(), dest = new Node(ctx), from = ctx.made.length;
    const h = schedule(ctx, dest, 'flow', 0, { music:part });
    const { L, R } = pull(dest, Math.ceil((h.dur + .05) * RATE));
    assert.ok(h.dur < (i < STYLES.length ? 1.61 : 2.8));
    assert.ok(peak(L,R) > .008);
    for (const ch of [L,R]) {
      assert.ok(ch.every(Number.isFinite) && truePeak(ch) < .5);
      assert.equal(ch[0], 0);
      assert.ok(ch.slice(-2400).every(v => v === 0));
      assert.ok(Math.abs(mean(ch)) < .0001);
    }
    const level = momentary(L,R,phone);
    assert.ok(i < STYLES.length ? level < -12 && level > -28 : level < -26 && level > -46, String(level));
    const nodes = ctx.made.slice(from), sources = nodes.filter(n => n instanceof Src);
    assert.ok(sources.length && sources.length <= 32);
    for (const o of sources) {
      assert.equal(o.outs[0].gain.at(o.t0), 0);
      assert.equal(o.outs[0].gain.at(o.t1 - 1e-6), 0);
      o.onended();
    }
    assert.ok(h.done && nodes.every(n => n.disc));
  }
});

test('el ambiente y los encajes se alternan con pausas de 3, 5 y 8 s. Ningún lote se encola', () => {
  const mix = createMixer();
  for (let t = 0; t <= 177; t += 3) {
    assert.ok(mix.admit('flow',t));
    assert.equal(mix.admit('landing',t + 2.99), null);
  }
  assert.equal(mix.admit('flow',180), null);
  for (let t = 182; t <= 597; t += 5) assert.ok(mix.admit('landing',t));
  assert.equal(mix.admit('flow',602), null);
  assert.ok(mix.admit('flow',605));
  mix.add('conf',610,613);
  assert.equal(mix.admit('flow',612), null);
  assert.ok(mix.admit('flow',613));
  assert.ok(mix.admit('landing',700));
  assert.ok(mix.admit('flow',703));
});

// Un contexto sin analizador permite avanzar el reloj sin esperas reales.
function setup(saved = {}, overrides = {}) {
  let ctx;
  const events = {};
  class AudioContext {
    constructor() {
      Object.assign(this, fakeCtx());
      this.createAnalyser = null;
      this.close = () => { this.state = 'closed'; };
      ctx = this;
    }
  }
  globalThis.window = { AudioContext };
  globalThis.addEventListener = () => {};
  globalThis.document = {hidden:false, addEventListener(k, fn) { events[k] = fn; }};
  const store = { get:k => saved[k], set:(k,v) => { saved[k] = v; }, del:k => { delete saved[k]; } };
  const sound = createSound({store, ...overrides});
  return { sound, saved, events, get ctx() { return ctx; }, async enable() { await sound.set(true); ctx.currentTime = 10; return ctx; } };
}

test('cinco preferencias optativas, solo se guarda el 1 y todas entran en la copia', () => {
  const {sound,saved} = setup();
  for (const key of ['night','paymentsOnly','signature','ambience','movements']) {
    assert.equal(sound.option(key), false);
    assert.equal(setup({['lb.'+key]:'true'}).sound.option(key), false);
    sound.setOption(key,true);
    assert.equal(saved['lb.'+key], '1');
    assert.equal(setup(saved).sound.option(key), true);
  }
  sound.setOption('constructor', true);
  assert.equal(Object.keys(saved).length, 5);
  assert.equal(sound.on,false);
  const main = readFileSync(new URL('../src/main.js', import.meta.url),'utf8');
  const keys = /const BACKUP_KEYS = \[([^\]]+)\]/.exec(main)[1].split(',').map(k => k.trim().replace(/'/g,''));
  assert.deepEqual(pickBackup({app:'live-blocks',data:saved},keys),saved);
  for (const key of Object.keys(saved)) sound.setOption(key.slice(3),false);
  assert.deepEqual(saved,{});
});

test('el informe reproduce la firma sin activar el sonido. Al minar se usa la misma partitura', async () => {
  const o = setup(), {sound,saved} = o;
  assert.equal((await sound.preview('signature', {id:'mal'})).ok, false);
  assert.equal(o.ctx, undefined);
  assert.ok((await sound.preview('signature', {id:genesis})).ok);
  // El seno inaudible de 40 Hz que prepara el compresor solo se conecta una vez.
  const freqs = start => o.ctx.made.slice(start).filter(n => n instanceof Osc && n.frequency.value !== 40).map(n => n.frequency.value);
  const expected = freqs(0);
  assert.equal(sound.on, false);
  assert.deepEqual(saved,{});
  assert.equal(sound.play('block', {id:genesis}), false);
  const ctx = await o.enable();
  const before = ctx.made.length;
  assert.ok(sound.play('block', {id:genesis}));
  assert.notDeepEqual(freqs(before), expected, 'sin firma elegida se conserva el sonido de bloque');
  sound.setOption('signature',true);
  ctx.currentTime = 20;
  const after = ctx.made.length;
  assert.ok(sound.play('block', {id:genesis}));
  assert.deepEqual(freqs(after), expected);
  assert.equal(sound.play('block', {id:genesis}), false, 'sin duplicar el bloque');
  assert.equal(sound.play('signature', {id:genesis}), false, 'la firma aparte solo es manual');
  assert.equal(JSON.stringify([saved,sound.info()]).includes(genesis),false);
  await sound.set(false);
});

test('los sonidos de escena ceden ante los avisos y la confirmación nunca se corta con una prueba', async () => {
  const o = setup(), {sound} = o, ctx = await o.enable();
  assert.equal(sound.play('flow', flow), false);
  sound.setOption('ambience', true);
  assert.equal(sound.play('flow', {delta:{}}), false);
  for (const [i,kind] of ['hito','block','conf'].entries()) {
    ctx.currentTime = 20 + i * 10;
    const start = ctx.made.length;
    assert.ok(sound.play('flow',flow));
    const bus = ctx.made[start];
    assert.ok(bus instanceof Gain);
    ctx.currentTime += .1;
    assert.ok(sound.play(kind));
    assert.deepEqual(bus.gain.ev.at(-1).slice(0,2), ['target',bus.gain.value * .1]);
  }
  assert.equal((await sound.preview('signature',{id:genesis})).why,'busy');
  ctx.currentTime = 50;
  assert.ok((await sound.preview('signature',{id:genesis})).ok);
  const preview = ctx.made.findLast(n => n instanceof Gain && n.gain.value === .37);
  assert.ok(sound.play('conf'));
  assert.equal(preview.gain.ev.at(-1)[0],'target');
  await sound.set(false);
});

test('noche y solo pagos se combinan, conservan el volumen y dejan probar sin cambiar preferencias', async () => {
  const o = setup({'lb.vol':'low','lb.ambience':'1','lb.landings':'1'}), {sound,saved} = o;
  const ctx = await o.enable();
  const shaper = ctx.made.find(n => n.curve), trim = ctx.made.find(n => n.outs.includes(shaper));
  const normal = trim.gain.value;
  sound.setOption('night',true);
  assert.ok(Math.abs(trim.gain.ev.at(-1)[1] / normal - 10**(-12/20)) < 1e-8);
  assert.equal(saved['lb.vol'],'low');
  for (const kind of ['flow','landing','comet']) assert.equal(sound.play(kind,flow),false);
  assert.ok(sound.play('block'));
  sound.setOption('paymentsOnly', true);
  sound.setOption('night',false);
  assert.equal(trim.gain.ev.at(-1)[1], normal);
  ctx.currentTime = 20;
  for (const kind of ['flow','landing','comet','block','hito']) {
    assert.equal(sound.allows(kind), false);
    assert.equal(sound.play(kind,{...flow,hidden:true}), false);
  }
  assert.ok(sound.play('conf'));
  ctx.currentTime = 30;
  assert.ok((await sound.preview('flow',{...flow,sample:all})).ok);
  assert.equal(sound.option('paymentsOnly'),true);
  assert.equal(sound.info().missed,0);
  await sound.set(false);
});

test('ni el bloqueo ni el silencio son fallos. También se revisa la hora prevista de reproducción', async () => {
  let locked = false, quiet = 'network', until = Infinity;
  const o = setup({'lb.movements':'1'}, {locked:() => locked, isQuiet:(group,at) => group === quiet || at >= until});
  const {sound} = o, ctx = await o.enable();
  assert.equal(sound.play('flow',flow),false);
  assert.equal(sound.play('block'),false);
  assert.ok(sound.play('conf'));
  ctx.currentTime = 20;
  quiet = 'personal';
  assert.ok(sound.play('block'));
  assert.equal(sound.play('conf'), false);
  quiet = '';
  until = Date.now() + 300;
  assert.equal(sound.play('conf'),false,'la campana lo retrasa al tramo de silencio');
  until = Infinity;
  assert.ok(sound.play('conf'),'un sonido cancelado no consume el margen');
  ctx.currentTime = 30;
  locked = true;
  assert.equal(sound.play('flow',flow),false);
  assert.equal((await sound.preview('signature',{id:genesis})).ok,false);
  locked = false;
  assert.ok(sound.play('flow',flow));
  assert.equal(sound.info().live,1);
  document.hidden = true;
  o.events.visibilitychange();
  assert.equal(sound.info().live,0);
  assert.equal(sound.play('flow',{...flow,hidden:true}),false);
  assert.ok(sound.play('conf',{hidden:true}));
  document.hidden = false;
  assert.equal(sound.info().missed,0);
  await sound.set(false);
});

test('la pantalla ambiental atenúa una sola vez, conserva los pagos y no modifica el modo noche', async () => {
  const o = setup({'lb.ambience':'1','lb.landings':'1'}, {ambient:true});
  const {sound,saved} = o;
  assert.equal(sound.on,false);
  assert.equal(o.ctx,undefined);
  assert.equal(sound.option('night'),false);
  const ctx = await o.enable();
  const trim = ctx.made.find(n => n.outs.includes(ctx.made.find(v => v.curve)));
  const quiet = trim.gain.value;
  for (const kind of ['flow','landing','comet']) assert.equal(sound.allows(kind),false);
  for (const kind of ['conf','block','hito']) assert.equal(sound.allows(kind),true);
  assert.ok(sound.play('conf'));
  sound.setOption('night',true);
  sound.setAmbient(false);
  assert.equal(trim.gain.ev.at(-1)[1],quiet);
  assert.equal(saved['lb.night'],'1');
  sound.setAmbient(true);
  sound.setOption('night',false);
  assert.equal(trim.gain.ev.at(-1)[1],quiet);
  assert.equal(saved['lb.night'],undefined);
  sound.setAmbient(false);
  assert.ok(Math.abs(quiet / trim.gain.ev.at(-1)[1] - 10**(-12/20)) < 1e-8);
  assert.ok(sound.allows('flow'));
  assert.equal(saved['lb.ambience'],'1');
  ctx.currentTime = 25;
  assert.ok(sound.play('flow',flow));
  sound.setAmbient(true);
  assert.equal(sound.info().live,0);
  await sound.set(false);
});
