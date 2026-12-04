import test from 'node:test';
import assert from 'node:assert/strict';
import { FLAG, hasFlag, KINDS, kindOf, flagTags, inflowSpike, opReturnShare } from '../src/flags.js';

test('hasFlag lee bits por encima de 2^32 y aguanta datos raros', () => {
  const f = FLAG.rbf + FLAG.opReturn + 2 ** 40;
  assert.equal(hasFlag(f, FLAG.rbf), true);
  assert.equal(hasFlag(f, FLAG.opReturn), true);
  assert.equal(hasFlag(f, 2 ** 40), true);
  assert.equal(hasFlag(f, FLAG.cpfpChild), false);
  assert.equal(hasFlag(2 ** 33, FLAG.rbf), false);
  for (const bad of [undefined, null, NaN, -1, 'x', Infinity]) assert.equal(hasFlag(bad, FLAG.rbf), false);
});

test('los rasgos resaltables: marcas y antigüedad', () => {
  const now = 1_800_000_000;
  assert.equal(kindOf('rbf').test({ flags: 1 }, now), true);
  assert.equal(kindOf('rbf').test({ flags: 2 }, now), false);
  assert.equal(kindOf('cpfp').test({ flags: FLAG.cpfpParent }, now), true);
  assert.equal(kindOf('cpfp').test({ flags: FLAG.cpfpChild + 1 }, now), true);
  assert.equal(kindOf('opret').test({ flags: FLAG.opReturn }, now), true);
  assert.equal(kindOf('h1').test({ time: now - 3599 }, now), false);
  assert.equal(kindOf('h1').test({ time: now - 3600 }, now), true);
  assert.equal(kindOf('d1').test({ time: now - 86399 }, now), false);
  assert.equal(kindOf('h6').test({ time: undefined }, now), false);
  assert.equal(kindOf('h6').test({ time: 0 }, now), false);
  assert.equal(kindOf('nada'), null);
  assert.equal(new Set(KINDS.map(k => k.k)).size, KINDS.length);
});

test('flagTags: en corto y sin inventar', () => {
  assert.deepEqual(flagTags(undefined), []);
  assert.deepEqual(flagTags(0), []);
  assert.deepEqual(flagTags(FLAG.rbf + FLAG.cpfpChild + FLAG.opReturn), ['RBF', 'CPFP hija', 'OP_RETURN']);
  assert.deepEqual(flagTags(FLAG.cpfpParent + FLAG.replacement), ['sustituye a otra', 'CPFP madre']);
});

test('inflowSpike: solo con historia y cuando de verdad dobla la media', () => {
  const now = 1e9, mk = (fn, n = 60, step = 10000) => Array.from({ length: n }, (_, i) => ({ t: now - (n - 1 - i) * step, v: fn(n - 1 - i) }));
  assert.equal(inflowSpike(mk(() => 1000), now), null);                       // plano
  const up = mk(age => (age <= 3 ? 2600 : 1000));                             // los últimos 30 s, 2,6×
  assert.ok(Math.abs(inflowSpike(up, now).ratio - 2.6) < 0.01);
  assert.equal(inflowSpike(mk(age => (age <= 3 ? 1900 : 1000)), now), null);  // 1,9×: no llega
  assert.equal(inflowSpike(up.slice(-15), now), null);                        // sin historia suficiente
  assert.equal(inflowSpike(mk(age => (age <= 3 ? 50 : 10)), now), null);      // casi nada entrando: no es un pico
  assert.equal(inflowSpike([], now), null);
  assert.equal(inflowSpike(null, now), null);
  assert.equal(inflowSpike(mk(age => (age <= 3 ? 2600 : 1000)).map(x => ({ ...x, t: x.t - 700000 })), now), null);   // datos viejos
});

test('opReturnShare cuenta sin la coinbase y calla si no hay marcas', () => {
  const cb = { flags: FLAG.opReturn }, op = { flags: FLAG.opReturn + FLAG.rbf + 2 ** 33 }, no = { flags: FLAG.rbf };
  assert.deepEqual(opReturnShare([cb, op, no, no, op]), { n: 2, total: 4, pct: 50 });
  assert.deepEqual(opReturnShare([cb, no]), { n: 0, total: 1, pct: 0 });
  assert.deepEqual(opReturnShare([cb, op, { flags: null }, {}]), { n: 1, total: 1, pct: 100 });   // solo las que traen marcas
  for (const bad of [null, undefined, [], [cb], [cb, {}, { flags: null }], [cb, { flags: 'x' }], 'x']) assert.equal(opReturnShare(bad), null);
});
