// Lo que se lee al tocar un cuadrado: una frase cierta, sin unidades ni siglas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rank, plain, plainTile } from '../src/plain.js';

const rates = Array.from({length:100}, (_,i) => i+1);

test('compara con los demás sin exagerar', () => {
  assert.equal(rank(75, rates), 7);                 // 74 de 100 pagan menos: más que 7 de cada 10
  assert.equal(rank(71, rates), 7);
  assert.equal(rank(70, rates), 6);
  assert.equal(rank(100, rates), 'top');
  assert.equal(rank(2, rates), 'low');
  assert.equal(rank(50, rates.slice(0,10)), null);  // con pocos cuadrados no se compara
  assert.equal(rank(NaN, rates), null);
});

test('si casi todos pagan igual, no llama tacaño a nadie', () => {
  const flat = [...Array(80).fill(1), ...Array(20).fill(3)];
  assert.equal(rank(1, flat), 'same');
  assert.equal(rank(3, flat), 'top');
  assert.equal(rank(1, Array(50).fill(1)), 'same');
});

test('dice qué le espera según dónde está', () => {
  assert.deepEqual(plain({rate:75,rates,where:'next'}), ['Paga más por entrar que 7 de cada 10.','Por ahora entra en el próximo bloque.']);
  assert.equal(plain({rate:2,rates,where:'wait'})[1], 'Por ahora le toca esperar.');
  assert.deepEqual(plain({rate:75,rates,where:'block',height:900000}), ['Pagó más por entrar que 7 de cada 10.','Ya está en el bloque 900.000.']);
  assert.equal(plain({where:'coinbase'})[1], null);
  assert.deepEqual(plain({rate:75,rates,where:'pool'}), ['Paga más por entrar que 7 de cada 10.',null]);
  for (const where of ['next','wait','block','pool','coinbase'])
    for (const rate of [1,40,100]) assert.doesNotMatch(plain({rate,rates,where,height:1}).join(' '), /sat|vB|mempool|fee|tx/i);
});

test('un cuadrado minado se compara con su bloque; uno que espera, con los que esperan', () => {
  const pool = new Map(rates.map(r => ['p'+r, {id:'p'+r, rate:r}])), ents = rates.map(r => ({id:'b'+r, rate:r*100, where:'block'}));
  const scene = {pool, block:{ents, meta:{height:5}}, where:e => e.where === 'block' ? 'block' : 'next',
    find:id => { const e = pool.get(id) || ents.find(x => x.id === id); return e && {e}; }};
  assert.match(plainTile(scene,'p75')[0], /^Paga más .* 7 de/);
  assert.match(plainTile(scene,'b75')[0], /^Pagó más .* 7 de/);
  assert.deepEqual(plainTile(scene,'otra'), [null,null]);
});
