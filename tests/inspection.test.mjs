import test from 'node:test';
import assert from 'node:assert/strict';
import { Candidate, difference, ranked, shouldHold, blockTransactions, chimeGate } from '../src/inspection.js';

test('candidato completo, cambios, copia independiente y sin coinbase', () => {
  const c = new Candidate();
  c.update({ added: [{ txid:'x' }] });
  assert.equal(c.take(88, 'uno'), null);
  c.update({ full: ['a','b','c'].map(txid => ({ txid })) });
  c.update({ added: [{ txid:'d' }], removed:['a'] });
  const snap = c.take(99, 'uno');
  assert.equal(c.take(100, 'uno'), null);
  c.update({ added:[{txid:'x'}], removed:['b'] });
  assert.deepEqual([...snap.ids], ['b','c','d']);
  assert.equal(snap.at, 99);
  assert.deepEqual(difference(snap, ['cb','b','d','z'], 'uno'), { matched:['b','d'], waiting:['c'], extra:['z'] });
  assert.equal(difference(snap, ['cb','b'], 'dos'), null);
  c.reset();
  c.update({ added:[{txid:'x'}] });
  assert.equal(c.take(120,'dos'), null);
});

test('el explorador conserva la muestra y respeta el filtro combinado', () => {
  const pool = [{id:'g', ghost:true}, {id:'e', rate:4}, {id:'a', rate:8}, {id:'b', rate:6}, {id:'c', rate:5}].map(x=>({vis:true,where:'pool',...x}));
  const r = ranked(pool, {lo:5,hi:7}, e=>e.id!=='b', 'rate');
  assert.deepEqual(r.rows.map(x=>x.id),['c']);
  assert.equal(r.total,4);
  assert.equal(pool.length,5);
});
test('la vista en vivo sigue en directo y se conserva lo que se examina', () => {
  for (const k of ['report','replay','history','blockZoom','detail','expanded']) {
    assert.equal(shouldHold({[k]:true}),true);
    assert.equal(shouldHold({[k]:true,kiosk:true}),false);
  }
  assert.equal(shouldHold({}),false);
});

test('la banda incluye el mínimo, excluye el máximo y no cuenta posiciones simuladas o invisibles', () => {
  const pool = [{rate:2, time:3}, {rate:4}, {rate:4, time:1}, {rate:5}, {rate:4, dead:true},
    {rate:3, coinbase:true}, {rate:3, vis:false}, {rate:4, ghost:true}].map(e=>({vis:true, ...e}));
  const { total, rows } = ranked(pool, {lo:2,hi:5}, null, 'time');
  assert.equal(total, 4);
  assert.deepEqual(rows, [pool[2],pool[0],pool[1]]);
  assert.deepEqual(pool[0], {vis:true, rate:2, time:3});
});

test('una plantilla demasiado grande se descarta hasta volver a tener una completa', () => {
  const c = new Candidate();
  c.update({full:Array.from({length:40001}, (_, i) => ({txid:String(i)}))});
  c.update({added:[{txid:'x'}]});
  assert.equal(c.take(0, 'uno'), null);
  c.update({full:[{txid:'y'}]});
  assert.deepEqual([...c.take(1, 'uno').ids], ['y']);
});


test('los txid solos no inventan un coste ni pasan el filtro de tarifa por su color de relleno', () => {
  const raw = ['cb','p','q'].map(txid=>({unknown:true,txid,fee:0,vsize:0,rate:0}));
  const pool = new Map([['p',{vsize:250,fee:1000,rate:4}]]);
  const meta = {extras:{medianFee:8}};
  const txs = blockTransactions(meta,raw,pool);
  assert.ok(raw.every(t=>t.unknown && !t.vsize));
  assert.equal(txs[1].unknown,false);
  assert.equal(txs[1].vsize,250);
  assert.equal(txs[2].unknown,true);
  assert.equal(txs[2].fee,null);
  assert.equal(txs[2].value,null);
  const sample = txs.slice(1).map(e=>({...e,vis:true}));
  assert.deepEqual(ranked(sample, null, null, 'rate').rows.map(t=>t.txid),['p','q']);
  assert.equal(ranked(sample, {lo:7,hi:9}, null, 'rate').rows.length,0);
  assert.deepEqual(ranked(sample, null, () => true, 'rate').rows.map(t=>t.txid),['p']);
  assert.deepEqual(blockTransactions(meta,txs,new Map()),txs);
});

test('un solo sonido por bloque aunque coincidan varias confirmaciones, el bloque y un hito', () => {
  const signal = chimeGate();
  assert.ok(signal(100));
  assert.equal(signal(100),false);
  assert.ok(signal(101));
  assert.equal(signal(100),false);
  assert.ok(signal(null));
  assert.ok(signal(null)); // si faltan datos no se da por hecho que se trata del mismo bloque
  assert.equal(signal(101),false);
});
