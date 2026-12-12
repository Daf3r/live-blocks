import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityLog, ageColor, group } from '../src/block-layers.js';
import { FLAG } from '../src/flags.js';

const sample=(...ids)=>({
  weight:ids.length*150,
  tiles:new Map(ids.map((id,x)=>[id,{x,y:2,e:{vsize:150}}])),
});
test('Antigüedad distingue datos ausentes de horas futuras y respeta los límites',()=>{
  const age=t=>group('age',{time:t},null,100000000);
  assert.deepEqual([undefined,NaN,0,100001,'3',100000,99941,99940,96400,13600].map(age),[-1,-1,-1,-1,-1,0,0,1,2,3]);
});
test('La antigüedad distingue minutos dentro de la hora sin cambiar de grupo',()=>{
  assert.notEqual(ageColor(1,61),ageColor(1,1620));
  assert.equal(ageColor(3,1e8),ageColor(3,1e12));
  assert.equal(ageColor(-1,NaN),'#777e92');
});
test('Tipo usa la primera característica en la leyenda, incluso con bits altos',()=>{
  const type=flags=>group('type',{flags});
  assert.deepEqual([undefined,0,-1,FLAG.opReturn+16384,2**37+16384+8192,8192,4096,1].map(type),[-1,-1,-1,0,1,2,2,3]);
});
test('No inventa entradas al conectar. Cuenta viajes y espacio que sigue dentro',()=>{
  const log=activityLog(), a=sample('x','y'), b=sample('y','z');
  log.observe(a,0);
  assert.equal(log.windowAt(a,0).share,0);
  assert.equal(group('stability',{},log.get('x')),0);
  log.observe(b,2000);
  assert.equal(log.get('y').moves,1);
  assert.equal(log.windowAt(b,2000).share,50);
  assert.deepEqual(log.windowAt(b,2000).bins.at(-1),{bucket:1,plus:1,minus:1});
  assert.equal(group('stability',{},log.get('z')),1);
  assert.deepEqual([2000,7000,22000,62000].map(t=>group('recent',{},log.get('z'),t)),[0,1,2,3]);
  log.observe(a,3000);
  assert.equal(group('stability',{},log.get('x')),2);
  log.observe(b,4000);log.observe(a,5000);
  assert.equal(group('stability',{},log.get('x')),3);
  assert.equal(log.get('x').first,0);
  assert.equal(log.windowAt(a,65000).share,0);
  log.reset();
  assert.equal(group('recent',{},log.get('x'),65001),-1);
  assert.equal(log.windowAt(a,65001),null);
});
test('Reinicia tras huecos o cambios de reloj y limita los datos de piezas ausentes',()=>{
  const log=activityLog(), empty=sample(), full=sample(...Array.from({length:4500},(_,i)=>String(i)));
  log.observe(full,1);log.observe(empty,2);
  assert.equal(log.windowAt(empty,2).share,null);
  const a=sample('0','4499');
  log.observe(a,3);
  assert.equal(log.get('0').returns,0);assert.equal(log.get('4499').returns,1);
  log.observe(a,61000);assert.equal(log.get('4499').returns,0);
  log.observe(a,2000);assert.equal(log.get('0').first,2000);
  for(let t=4000;t<120000;t+=2000) log.observe(sample('0'),t);
  assert.ok(log.windowAt(a,120000).bins.length<=31);
});
