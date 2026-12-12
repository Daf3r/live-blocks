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

test('Una cola larga y un corte bajo elevan el ritmo sin indicar competencia alta',()=>{
  const cheap=congestion(31.9e6,.14,70);
  assert.equal(cheap.lvl,2);
  assert.equal(cheap.competition,0);
  assert.equal(congestion(52e6,0).competition,0);
  for (const [fee,competition] of [[7.99,0],[8,1],[19.99,1],[20,2],[49.99,2],[50,3]]) {
    for(const q of [.5,31.9,52]) assert.equal(congestion(q*1e6,fee).competition,competition);
  }
});

test('Sin proyección, ni la tarifa rápida ni la cola miden la competencia',()=>{
  for (const missing of [undefined,null,-1,Infinity,NaN,'1']) {
    assert.equal(congestion(51e6,missing).competition,null);
    assert.equal(congestion(1e6,missing,67).competition,null);
    assert.equal(congestion(1e6,missing,67).lvl,3);
  }
});

test('El porcentaje de tarifa baja pesa vB, exige datos recientes y un volumen coherente',async()=>{
  const {lowShare}=await import('../src/pressure-view.js');
  const hist=[[35,1e6],[8,1e6],[.14,30e6]];
  assert.equal(lowShare(hist,31.9,89999),94);
  assert.equal(lowShare([[8,1e6]],1,0),0);
  assert.equal(lowShare([[0,1e6]],1,0),100);
  for(const age of [90000,Infinity,-1,NaN,undefined,null,'10']) assert.equal(lowShare(hist,32,age),null);
  for(const q of [1,0,55,Infinity,NaN]) assert.equal(lowShare(hist,q,4000),null);
  for(const bad of [undefined,[],[[2,Infinity]],[[NaN,1e6]],[[1,-2e6],[8,3e6]]]) {
    assert.equal(lowShare(bad,1,0),null);
  }
});
