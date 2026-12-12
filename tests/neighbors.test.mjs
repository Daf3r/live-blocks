import test from 'node:test';
import assert from 'node:assert/strict';
import { neighbors } from '../src/neighbors.js';

const tile = (id,x,y,s=4) => Object.freeze({id,x,y,s});

test('el selector táctil reserva el centro y las ocho direcciones del fotograma',()=>{
  const center = tile(5,0,0);
  const near = [tile(1,-5,-5),tile(2,1,-5),tile(3,6,-6),tile(4,-5,0),
    tile(6,5,1),tile(7,-6,6),tile(8,-1,5),tile(9,5,5)];
  const snapshot = Object.freeze([center,...near.reverse()]);
  assert.deepEqual(neighbors(snapshot).map(p=>p?.id),[1,2,3,4,5,6,7,8,9]);
  assert.equal(neighbors(snapshot)[4],center);
});

test('usa los centros y conserva la vecina más próxima en cada dirección sin duplicar transacciones',()=>{
  const center = tile('a',0,0,20);
  const cells = neighbors([center,tile('a',-12,0),tile('b',30,8),tile('c',20,8),tile('d',8,8)]);
  assert.equal(cells[5].id,'c');
  assert.equal(cells.filter(Boolean).length,2);
  assert.equal(neighbors([]).some(Boolean),false);
});

test('una pieza aislada no crea vecinas ficticias',()=>{
  const center = tile('x',-16,0);
  assert.deepEqual(neighbors([center]).filter(Boolean),[center]);
});
