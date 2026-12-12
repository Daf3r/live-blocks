// Una sola celebración por llegada. Los textos ya distinguen un récord local del histórico.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import { pickHito, oddBlock, fanfare } from '../src/hitos.js';

const block = (height, fees=100, rate=2) => ({id:String(height),height,timestamp:height*600,tx_count:30,weight:3.8e6,extras:{totalFees:fees,medianFee:rate}});
const recent = b => [b,...Array.from({length:7},(_,i)=>block(b.height-i-1))];
const show = (b, chain = recent(b), missed = []) => fanfare(b,pickHito(b,missed,chain),oddBlock(b,chain[1]));
test('el halving tiene prioridad y cada récord nombra su ventana real', () => {
  const half=show(block(1050000,200));
  assert.equal(half.kind,'halving');
  assert.match(half.text,/1,5625 ₿/);
  for(const b of [block(900001,125),block(900001,100,2.5)]) {
    const r=show(b);
    assert.equal(r.kind,'record');
    assert.match(r.text,/últimos 8 bloques/);
    assert.equal(show(b,recent(b).slice(0,7)),null);
  }
  assert.equal(show(block(900001,124,2.49)),null);
});
test('un bloque raro lleva el dato que lo explica y no depende del color', () => {
  const b=block(900001);
  for (const [patch, expected] of [[{tx_count:1},/coinbase/],[{weight:400000},/10 %/],[{timestamp:b.timestamp-572},/28 s/],[{timestamp:b.timestamp+3600},/70 min/]]) {
    const r = show({...b,...patch});
    assert.equal(r.kind,'rare');
    assert.match(r.text,expected);
  }
});
test('sin espectáculo al contar, sustituir un bloque ni recuperar hitos anteriores', () => {
  for(const b of [block(1049999),block(900001),{...block(1050000),stale:true},{...block(1050000),reorg:true}]) assert.equal(show(b),null);
  const b=block(1050001);
  assert.equal(show(b,recent(b),[block(1050000)]),null);
});
