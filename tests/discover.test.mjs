import test from 'node:test';
import assert from 'node:assert/strict';
import { discoveries } from '../src/discover.js';

const now = 1_800_000_000_000;
const tile = (id,vsize=123,rate=1) => ({e:Object.freeze({id,rate,vsize})});

test('descubrir no confunde la antigüedad observada con una fecha declarada ni una llegada con la carga inicial',()=>{
  const tiles = [tile('a',800),tile('b',200,90),tile('c'),tile('d'),tile('e')];
  const history = {
    a:{first:now-500,entered:null,moves:0},
    b:{first:now-10,moves:1},
    c:{first:now-1000000,entered:null},
    d:{first:now-20000,entered:now-600,moves:1},
    e:{first:now-30000,entered:now-1000,moves:3},
  };
  const picks = discoveries(tiles,id=>history[id],now);
  assert.deepEqual(picks.large.e,tiles[0].e);
  assert.deepEqual(picks.high.e,tiles[1].e);
  assert.equal(picks.oldest.e.id,'c');
  assert.equal(picks.recent.e.id,'d');
  assert.equal(picks.moved.e.id,'e');
  assert.equal(picks.moved.moves,3);
});

test('sin plantilla o historial no inventa opciones ni reutiliza datos de relleno',()=>{
  const invalid = ['coinbase','unknown','dead','gone','ghost'].map(k=>({e:{id:k,rate:990,vsize:777,[k]:true}}));
  invalid.push(tile('bad',NaN,Infinity),tile('none',null,0));
  for (const sample of [invalid,[],null]) assert.equal(Object.values(discoveries(sample)).some(Boolean),false);
  const {oldest,moved,recent,high,large} = discoveries([tile('a')]);
  assert.equal(oldest || moved || recent,undefined);
  assert.equal(high.e.id,large.e.id);
});

test('solo ofrece las llegadas del último minuto y movimientos observados válidos',()=>{
  for (const entered of [now-60000,now+1000,NaN,Infinity,null]) {
    const picks = discoveries([tile('a')],()=>({first:now+1,entered,moves:-1}),now);
    assert.equal(picks.oldest || picks.recent || picks.moved,undefined);
  }
  assert.equal(discoveries([tile('a')],()=>({entered:now-59999}),now).recent.e.id,'a');
});
