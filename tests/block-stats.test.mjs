import test from 'node:test';
import assert from 'node:assert/strict';
import { blockStats } from '../src/block-stats.js';
import { FLAG } from '../src/flags.js';

const cb = { vsize: 1000, rate: 90, flags: FLAG.opReturn };
const tx = (rate, vsize, flags) => ({ rate, vsize, flags });
test('informe sin coinbase ni relleno, con cobertura de marcas independiente', () => {
  const list = [cb,tx(1,10),tx(2,20,0),tx(5,30,FLAG.cpfpChild+FLAG.cpfpParent),tx(10,40,FLAG.rbf+FLAG.opReturn),
    { unknown:true,rate:1,vsize:999 }, tx(null,500),tx(0,10),tx(20,5)];
  const a = blockStats(list);
  assert.deepEqual([a.total,a.known,a.marked],[8,6,3]);
  assert.deepEqual(a.marks.map(m=>m.count),[1,1,1]);
  assert.deepEqual(a.bands.map(b=>b.count),[1,1,1,0,1,1,1]);
  assert.deepEqual(a.largest().top, [list[4],list[3],list[2]]);
  assert.deepEqual(a.largest('cpfp'),{n:1,top:[list[3]]});
  assert.deepEqual(a.largest(5),{n:1,top:[list[4]]});
  assert.equal(a.largest(3).n,0);
});
test('un bloque de solo coinbase y extremos de tarifa no inventan observaciones', () => {
  for (const data of [null, [], [cb]]) assert.deepEqual(blockStats(data).largest(),{n:0,top:[]});
  for (const rate of [.3, 50, 1e6]) {
    const a = blockStats([cb,tx(rate,3)]);
    const i = a.bands.findIndex(b=>b.count);
    assert.ok(a.bands[i].from <= rate && rate < a.bands[i].to);
    assert.equal(a.largest(i).n,1);
  }
});
