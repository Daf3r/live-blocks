import test from 'node:test';
import assert from 'node:assert/strict';
import { replayPlan, shownAt } from '../src/replay.js';

const mk = (n, time, rate = i => 1 + (i * 7) % 50) => [{ txid: 'cb', rate: 0 }, ...Array.from({ length: n }, (_, i) => ({ txid: 't' + i, rate: rate(i), time: time(i) }))];

test('con horas fiables: entran por hora de llegada y la coinbase al final', () => {
  const txs = mk(200, i => 1_700_000_000 + ((i * 37) % 200) * 3);          // 10 min, desordenadas
  const p = replayPlan(txs);
  assert.equal(p.mode, 'time'); assert.equal(p.order.length, 201); assert.equal(p.order[200], 0); assert.equal(p.at[200], 1);
  for (let k = 1; k < 200; k++) { assert.ok(txs[p.order[k]].time >= txs[p.order[k - 1]].time); assert.ok(p.at[k] >= p.at[k - 1]); }
  assert.ok(p.at[199] < 1); assert.equal(new Set(p.order).size, 201);
  assert.equal(p.span, 597); assert.ok(Math.abs(p.secs - 597 / 30) < 1e-9);
});

test('lo que llevaba horas esperando entra al principio, no estira la repetición', () => {
  const txs = mk(100, i => (i < 30 ? 1_700_000_000 - 86400 + i : 1_700_000_000 + i * 5));
  const p = replayPlan(txs);
  assert.equal(p.mode, 'time'); assert.ok(p.span <= 1200); assert.ok(p.secs <= 40);
  assert.ok(p.at[29] <= 0.04 + 1e-6); assert.ok(shownAt(p.at, 0.05) >= 30);
});

test('se abrevia la espera entre ráfagas sin cambiar la cronología ni el intervalo de origen', () => {
  const txs = mk(180, i => 1_700_000_000 + i + (i>85 ? 900 : 0));
  const p = replayPlan(txs);
  assert.equal(p.mode,'time');
  assert.ok(p.compact && p.secs >= 6 && p.secs < 10);
  assert.equal(p.span,1079);
  assert.equal(p.at.at(-1),1);
  assert.equal(p.order.at(-1),0);
  for (let i=0; i<180; i++) {
    assert.equal(p.order[i],i+1);
    assert.ok(p.at[i] <= p.at[i+1] && (p.at[i+1]-p.at[i])*p.secs < .7);
  }
  assert.equal(shownAt(p.at,1),181);
  const rush = replayPlan(mk(400,i=>1_700_000_000 + (i<300 ? i : 2000+i)));
  assert.ok(rush.compact && rush.head>.35,'una ráfaga grande no se despacha en el primer segundo');
  assert.equal(shownAt(rush.at,rush.head),300,'el capítulo inicial señala solo a quienes ya esperaban');
  assert.ok(!replayPlan(mk(120,i=>1_700_000_000+i*5)).compact);
});

test('sin horas, con pocas o todas iguales: por fee, de más a menos', () => {
  for (const txs of [mk(100, () => undefined), mk(100, () => 1_700_000_000), mk(100, i => (i < 50 ? 1_700_000_000 + i * 9 : null)), mk(100, i => 1_700_000_000 + (i % 3))]) {
    const p = replayPlan(txs);
    assert.equal(p.mode, 'fee'); assert.equal(p.secs, 12); assert.equal(p.order[100], 0);
    for (let k = 1; k < 100; k++) assert.ok(txs[p.order[k]].rate <= txs[p.order[k - 1]].rate);
  }
  assert.equal(replayPlan(mk(5, i => 1_700_000_000 + i * 100)).mode, 'fee');   // muy pocas: no hay con qué juzgar
});

test('bloques vacíos o datos raros', () => {
  for (const bad of [null, undefined, [], [{ txid: 'cb' }], 'x']) assert.equal(replayPlan(bad), null);
  const p = replayPlan([{ txid: 'cb' }, { txid: 'a', rate: NaN, time: 'x' }, null]);
  assert.equal(p.mode, 'fee'); assert.equal(p.order.length, 3);
});

test('shownAt cuenta las que ya entraron', () => {
  const at = Float64Array.of(0.1, 0.2, 0.2, 0.5, 1);
  assert.deepEqual([0, 0.1, 0.2, 0.49, 0.5, 0.99, 1].map(p => shownAt(at, p)), [0, 1, 3, 3, 4, 4, 5]);
});
