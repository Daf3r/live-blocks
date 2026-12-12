import { test } from 'node:test';
import assert from 'node:assert/strict';
import { congestion, changes } from '../src/pressure.js';

test('Los cuatro niveles usan el mayor umbral, sin redondear la cola',()=>{
  for (const [q,cut,n] of [[0,0,0],[3.99,7.9,0],[4,0,1],[0,8,1],[11.99,19.99,1],
    [12,1,2],[1,20,2],[39.99,49.99,2],[40,0,3],[1,50,3],[1e3,200,3]]) {
    assert.equal(congestion(q*1e6,cut).lvl,n);
  }
});
test('Cuando faltan datos no confunde una tarifa rápida con el corte',()=>{
  for(const invalid of [undefined,null,-1,Infinity,NaN,'1']) {
    assert.equal(congestion(invalid,30),null);
    assert.equal(congestion(5e6,invalid).cut,null);
    assert.equal(congestion(4e6,invalid,55).lvl,3);
    assert.equal(congestion(3e6,invalid,8).fallback,true);
  }
  assert.equal(congestion(1e6,0,100).lvl,0);
});
test('Solo compara minutos del mismo tipo sin huecos y se reinicia al desconectar',()=>{
  const sample=changes();
  for (let i=0;i<60;i++) assert.equal(sample(congestion(i*1e6,60-i),i*1000),null);
  assert.deepEqual(sample(congestion(60e6,0),60000),{q:60,cut:-60});
  assert.equal(sample(congestion(2e6,null,1),61000),null);
  assert.equal(sample(congestion(2e6,2),71000),null);
  assert.equal(sample(null,72000),null);
  assert.equal(sample(congestion(2e6,2),60000),null);
});
