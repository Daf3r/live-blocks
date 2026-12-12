// Solo metadatos ya disponibles, sin servidor ni reloj real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { context, facts } from '../src/tv.js';

const recent = () => Array.from({length:8}, (_,i) => ({
  height:900000-i, tx_count:100+i, timestamp:1700000000-i*600, extras:{medianFee:2.25},
}));

test('exhibición: las cifras son las de la punta y hasta seis bloques seguidos', () => {
  assert.deepEqual(facts(recent()), [
    ['Últimos 6 bloques','615 txs'],
    ['Mediana · #900.000','2,3 sat/vB'],
    ['Ritmo · 6 bloques','10,0 min/bloque'],
    ['Próximo halving','150.000 bloques'],
  ]);
  const blocks = recent();
  blocks.splice(3,1);
  assert.deepEqual(facts(blocks).map(f => f[1]),['303 txs','2,3 sat/vB','10,0 min/bloque','150.000 bloques']);
  assert.deepEqual(facts([{height:1049999}]),[['Próximo halving','1 bloque']]);
  assert.deepEqual(facts([{height:1050000}]),[['Próximo halving','210.000 bloques']]);
});

test('sin datos, con una captura antigua o un intervalo incompleto no se inventan valores', () => {
  for (const blocks of [[],[{height:NaN}],[{height:-1}],[{height:123,stale:true}]]) assert.deepEqual(facts(blocks),[]);
  const blocks = recent();
  blocks[0].extras.medianFee = -1;
  blocks[1].timestamp = 0;
  blocks[2].tx_count = Infinity;
  assert.deepEqual(facts(blocks),[['Próximo halving','150.000 bloques']]);
  blocks[0].extras.medianFee = 0;
  assert.equal(facts(blocks)[0][1],'0,00 sat/vB');
});

test('el rótulo rota cada 30 segundos y recoge bloques y reorganizaciones sin esperar al turno siguiente', () => {
  const box = {firstElementChild:{},lastElementChild:{}};
  const render = context(box,(el,text) => {el.textContent=text;},0);
  const value = () => box.lastElementChild.textContent;
  const blocks = recent();
  render([],0); assert.equal(value(),'—');
  render(blocks,100); assert.equal(value(),'615 txs');
  render(blocks,29999); assert.equal(value(),'615 txs');
  render(blocks,30000); assert.equal(value(),'2,3 sat/vB');
  blocks[0] = {...blocks[0],extras:{medianFee:12}};
  render(blocks,31000); assert.equal(value(),'12 sat/vB');
  render(blocks,60000); assert.equal(value(),'10,0 min/bloque');
  render(blocks,90000); assert.equal(value(),'150.000 bloques');
  blocks.unshift({...blocks[0],height:900001,tx_count:2});
  render(blocks,95000); assert.equal(value(),'149.999 bloques');
  render(blocks,120000); assert.equal(value(),'512 txs');
});
