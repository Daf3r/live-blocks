import test from 'node:test';
import assert from 'node:assert/strict';
import { replayPlan, shownAt } from '../src/replay.js';

globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
const { Scene } = await import('../src/scene.js');

function scene() {
  const ents = Array.from({ length: 100 }, (_, i) => ({
    txid: String(i), x: 20, y: i, gx: i % 10, gy: Math.floor(i / 10),
    a: 1, cells: 1, fromPool: i > 0, rate: 100 - i,
  }));
  return Object.assign(Object.create(Scene.prototype), {
    block: { ents, rows: 10 }, blockRect: { x: 240, y: 15 }, bcell: 10,
    stars: ['12'], active: new Set(), landed: [], layers: { block: {} },
  });
}

test('el vuelo mantiene su orden, da más tiempo a la seguida y acaba en su celda', () => {
  const s = scene(), tx = s.block.ents;
  s.applyBlockTargets('fly');
  assert.ok(tx[0].fl.mat);
  assert.ok(tx[12].fl.dur > tx[13].fl.dur);
  assert.ok(tx[1].fl.d < tx[90].fl.d);
  assert.ok(s.flight.end < 2);
  const t = tx.map(e => e.fl.d);
  s.applyBlockTargets('fly');
  assert.deepEqual(tx.map(e => e.fl.d), t);
  s.flight.t0 = 0;
  for (const e of tx) {
    s.step(e, 0.016, 2000);
    assert.equal(e.fl, null);
    assert.deepEqual([e.x, e.y, e.s], [e.tx, e.ty, e.ts]);
  }
});

test('la repetición bajo demanda permite avanzar, retroceder y volver a la escena', () => {
  const s = scene(), plan = replayPlan(s.block.ents);
  assert.ok(s.startReplay(plan, shownAt));
  assert.equal(s.setReplay(1), 100);
  assert.equal(s.setReplay(0), 0);
  assert.equal(s.setReplay(0.5), shownAt(plan.at, 0.5));
  s.stopReplay();
  assert.equal(s.replay, null);
});
