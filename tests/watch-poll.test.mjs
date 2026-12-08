// node --test tests/watch-poll.test.mjs — «Siguiendo» (src/watch.js) en marcha, con la fuente de verdad
// (MempoolSource, sin arrancar) sobre un fetch de mentira y el reloj en la mano: a quién se pregunta (solo
// al principal, también estando en el respaldo), cada cuánto, cuándo no se pregunta nada (pestaña oculta,
// servidor de un enlace sin confirmar), qué pasa al confirmarse o al salir del mempool, y la pantalla
// bloqueada: se sigue mirando, pero no se escribe nada en el navegador.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { MempoolSource } from '../src/api.js';
import { createWatch } from '../src/watch.js';
import { createStore } from '../src/store.js';

const A = 'https://principal.example', B = 'https://respaldo.example', ID = 'ab'.repeat(32), ID2 = 'cd'.repeat(32);
// una página de mentira: lo justo para la banda de «Siguiendo»
const fakeEl = () => ({ hidden: true, textContent: '', title: '', dataset: {}, style: { setProperty() {} }, onclick: null, offsetWidth: 0,
  classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, append() {}, remove() {} });
const els = {};
const doc = { hidden: false, hasFocus: () => true, documentElement: { lang: 'es' }, addEventListener() {}, removeEventListener() {},
  getElementById: id => (els[id] ||= fakeEl()), createElement: fakeEl };
globalThis.document = doc;
globalThis.location = { protocol: 'https:', origin: 'https://live-blocks.example' };
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.innerWidth = 1280;
console.warn = () => {};

function fakeLs(init = {}) {
  const m = new Map(Object.entries(init));
  return { m, writes: 0, get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { this.writes++; m.set(k, String(v)); }, removeItem(k) { this.writes++; m.delete(k); } };
}
const tx = id => ({ txid: id, version: 2, locktime: 0, size: 200, weight: 800, fee: 500, vin: [], vout: [], status: { confirmed: false } });
// answer(base, ruta) → cuerpo, o un número (ese HTTP), o 'down'
function net(answer) {
  const calls = [];
  const fetch = async url => {
    const base = url.startsWith(A) ? A : B, path = url.slice(base.length), v = answer(base, path);
    calls.push({ base, path, t: Date.now() });
    if (v === 'down') throw new TypeError('fetch failed');
    if (typeof v === 'number') return new Response('no', { status: v });
    return new Response(JSON.stringify(v), { status: 200 });
  };
  return { calls, fetch, to: (base, re = /./) => calls.filter(c => c.base === base && re.test(c.path)) };
}
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };
const run = async (ms, step = 500) => { for (let t = 0; t < ms; t += step) { mock.timers.tick(Math.min(step, ms - t)); await flush(); } };
const pending = id => JSON.stringify([{ id, c: 0, t: 1.7e12 - 60000, h: 899990, s: 1 }]);

function setup(t, n, { stored = pending(ID), locked = false, hold = () => false } = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1.7e12 });
  const old = globalThis.fetch; globalThis.fetch = n.fetch; doc.hidden = false;
  t.after(() => { mock.timers.reset(); globalThis.fetch = old; });
  const ls = fakeLs(stored ? { 'lb.watch': stored } : {}), store = createStore({ ls: () => ls, locked: () => locked });
  const src = new MempoolSource({ base: A, backup: B, auto: true }), log = [], seen = { party: [], changes: 0 };
  const scene = { pool: new Map(), projMode: false, stars: [], setStars(ids) { this.stars = ids; } };
  const watch = createWatch({ src, scene, store, demo: false, proj: () => [], tip: () => 900000, blockMs: () => null, flight: () => false,
    openTx() {}, openMenu() {}, celebrate: (id, h) => seen.party.push([id, h]), hop() {}, ping() {}, onChange: () => seen.changes++, log: e => log.push(e), hold });
  return { ls, store, src, watch, log, seen, scene };
}

test('una tx seguida: primero su fee, luego su estado cada 30 s; solo al principal, también estando en el respaldo', async t => {
  const n = net((base, p) => (p.endsWith('/status') ? { confirmed: false } : tx(ID)));
  const { src, watch } = setup(t, n);
  assert.equal(watch.pending, 1);
  await run(1000); assert.equal(n.calls.length, 0, 'nada hasta 1,5 s después de cargar');
  await run(1000);
  assert.deepEqual(n.calls.map(c => c.base + c.path), [`${A}/api/tx/${ID}`], 'la primera vez, la tx entera (su fee)');
  await run(60000);
  assert.deepEqual(n.calls.slice(1).map(c => c.path), [`/api/tx/${ID}/status`, `/api/tx/${ID}/status`], 'después, solo el estado: una consulta ligera por ronda');
  // el failover ha pasado al respaldo: la lista de lo que sigues no sale hacia él
  src.onBackup = true; src.http = B; src.slowAt = Date.now();
  await run(120000);
  assert.equal(n.to(B).length, 0, 'ni una consulta de una tx seguida al respaldo');
  assert.equal(n.to(A, /\/status$/).length, 6);
});

test('pestaña oculta sin avisos, o servidor de un enlace sin confirmar: no se pregunta nada', async t => {
  let hold = true;
  const n = net((base, p) => (p.endsWith('/status') ? { confirmed: false } : tx(ID)));
  const { watch } = setup(t, n, { hold: () => hold });
  await run(90000);
  assert.equal(n.calls.length, 0, 'enlace sin confirmar: ni una consulta');
  hold = false; watch.resume();
  await run(1000);
  assert.equal(n.calls.length, 1, 'al confirmarlo, una ronda ya');
  doc.hidden = true;
  await run(120000);
  assert.equal(n.calls.length, 1, 'oculta y sin avisos: en pausa');
  doc.hidden = false;
  await run(31000);
  assert.equal(n.calls.length, 2);
});

test('al confirmarse: se celebra, se apunta, se guarda y se deja de preguntar por ella', async t => {
  let conf = false;
  const n = net((base, p) => (p.endsWith('/status') ? (conf ? { confirmed: true, block_height: 900001, block_time: 1.7e9 } : { confirmed: false }) : tx(ID)));
  const { ls, watch, log, seen } = setup(t, n);
  await run(40000);
  conf = true;
  await run(30000);
  assert.deepEqual(seen.party, [[ID, 900001]]);
  assert.equal(log.length, 1); assert.equal(log[0].k, 'conf'); assert.equal(log[0].id, ID); assert.equal(log[0].h, 900001); assert.equal(log[0].f, 500);
  assert.equal(JSON.parse(ls.getItem('lb.watch'))[0].c, 900001, 'guardada como confirmada');
  assert.equal(watch.pending, 0);
  const c0 = n.calls.length;
  await run(180000);
  assert.equal(n.calls.length, c0, 'confirmada: ni una consulta más');
});

test('sale del mempool (404): se avisa una vez, y solo si el principal sigue sin encontrarla 20 s después', async t => {
  let gone = false;
  const n = net((base, p) => (gone ? 404 : p.endsWith('/status') ? { confirmed: false } : tx(ID)));
  const { src, watch, log } = setup(t, n);
  await run(35000);
  gone = true;
  await run(30000);                                      // primer 404: puede ser un servidor que aún no la tiene
  assert.equal(log.length, 0); assert.equal(watch.info(ID).gone, true);
  await run(30000);                                      // otra ronda, 30 s después: sigue sin estar
  assert.deepEqual(log.map(e => [e.k, e.id]), [['gone', ID]]);
  await run(120000);
  assert.equal(log.length, 1, 'una sola vez');
  assert.equal(n.to(B).length, 0); assert.equal(src.onBackup, false);
});

test('404 con el respaldo en uso: el principal puede estar a medias; no se avisa (y la consulta sigue yendo al principal)', async t => {
  const n = net(() => 404), { src, log, watch } = setup(t, n, { stored: pending(ID2) });
  src.onBackup = true; src.http = B;
  await run(120000);
  assert.equal(log.length, 0);
  assert.equal(watch.info(ID2).gone, true);
  assert.ok(n.to(A).length >= 3); assert.equal(n.to(B).length, 0);
});

test('pantalla bloqueada: se sigue mirando (al principal), pero no se escribe ni se borra nada en el navegador', async t => {
  let conf = false;
  const n = net((base, p) => (p.endsWith('/status') ? (conf ? { confirmed: true, block_height: 900001 } : { confirmed: false }) : tx(ID)));
  const stored = JSON.stringify([{ id: ID, c: 0, t: 1.7e12 - 60000, h: 899990 }]);          // aún sin «vista en el mempool» (s): verla lo guardaría
  const { ls, store, watch, seen } = setup(t, n, { stored, locked: true });
  await run(35000);
  assert.ok(n.to(A).length >= 2); assert.equal(n.to(B).length, 0);
  conf = true;
  await run(30000);
  assert.deepEqual(seen.party, [[ID, 900001]], 'la confirmación se ve en pantalla');
  assert.equal(ls.getItem('lb.watch'), stored, 'lo guardado, intacto');
  assert.equal(ls.writes, 0, 'ni una escritura');
  assert.equal(store.unsaved, 0, 'no escribir a propósito no es «no se pudo guardar»');
  watch.clear();
  assert.equal(ls.getItem('lb.watch'), stored); assert.equal(ls.writes, 0);
});
