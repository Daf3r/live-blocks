import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCard } from '../src/card.js';
import { cellsFor } from '../src/pack.js';
import { feeCss } from '../src/color.js';

const id = 'abcde123'.repeat(8);
const row = (id, rate = 2) => ({ id, rate, where: 'pool', cells: 3 });
const scene = (...entries) => ({ pool: new Map(entries.map(e => [e.id, e])) });
const tx = () => ({ txid: id, rate: 5, fee: 2000, vsize: 400, value: 12345678, confirmed: false });
const get = () => ({ chain: [], proj: [] });

test('la muestra del mosaico no sustituye el total del mempool cuando falta el dato', () => {
  const src = { scene: scene(row(id), { ...row('x'), dead: true }, { ...row('y'), ghost: true }), get };
  const m = buildCard('pool', src);
  assert.equal(m.items.length, 1);
  assert.match(m.unit, /muestra/);
  const full = buildCard('pool', { ...src, get: () => ({ proj: [], mem: { count: 22000, vsize: 1020000 } }) });
  assert.equal(full.big, '22.000');
  assert.doesNotMatch(full.sub, /Todo cabe/);
  assert.match(full.foot, /1 tx/);
  assert.equal(buildCard('pool', { scene: scene(), get }), null);
});

test('la tx seleccionada se conserva aunque esté al final de una muestra de más de 9.000', () => {
  const many = Array.from({length: 9001}, (_, i) => row(String(i), 7));
  const m = buildCard('tx', { scene: scene(...many, row(id)), get, tx });
  assert.equal(m.items.length, 9000);
  assert.equal(m.items.filter(i => i.hi).length, 1);
  assert.equal(m.items.filter(i => !i.dim).length, 1);
});

test('una tx que salió de la muestra tiene su propia pieza en vez de señalar otra', () => {
  const m = buildCard('tx', { scene: scene(row('other'), { ...row(id), dead: true }), get, tx });
  assert.deepEqual(m.items, []);
  assert.deepEqual(m.solo, { s: cellsFor(tx().vsize), col: feeCss(tx().rate) });
});

test('los controles de privacidad eliminan el importe y el txid abreviado de forma independiente', () => {
  const src = { scene: scene(), get, tx };
  const initial = buildCard('tx', src);
  assert.equal(initial.foot, 'abcde123…abcde123');
  assert.match(JSON.stringify(initial), /0,1235/);
  const masked = buildCard('tx', { ...src, hideValue: true, hideId: true });
  assert.doesNotMatch(JSON.stringify(masked), /abcde123|0,1235|12345678/);
  assert.equal(buildCard('tx', { ...src, hideValue: true }).foot, initial.foot);
  assert.deepEqual(buildCard('tx', { ...src, hideId: true }).stats, initial.stats);
});

test('el resumen calcula la mediana de las tarifas de bloque y conserva el orden cronológico', () => {
  const chain = [7, 2, 8, 4].map((medianFee, i) => ({ height: 10 - i, tx_count: 100, weight: 4000000 - i * 1000000, extras: { medianFee } }));
  const m = buildCard('sum', { get: () => ({ chain }) });
  assert.equal(m.big, '5,5');
  assert.deepEqual(m.bars.map(b => b.fill), [0.25, 0.5, 0.75, 1]);
  assert.ok(m.stats.some(([label, value]) => label === 'Transacciones' && value === '400'));
  delete chain[1].tx_count;
  delete chain[3].weight;
  const partial = buildCard('sum', { get: () => ({ chain }) });
  assert.ok(!partial.stats.some(([label]) => label === 'Transacciones'));
  assert.equal(partial.bars[0].fill, null);
  assert.equal(buildCard('sum', { get: () => ({ chain: [chain[0]] }) }), null);
});
