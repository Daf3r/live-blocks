// node --test tests/   (cálculos puros de «datos de un vistazo»)
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutFromVsizes, cheapness, pace, epochs, retargetChange, cpfpChild, poolIndex } from '../src/calc.js';

test('corte del próximo bloque a partir de los tramos del histórico', () => {
  const z = n => Array(n).fill(0);
  // 39 tramos (con «< 1» delante): 18 MvB por debajo de 1, 1,2 MvB entre 1 y 2, poco más arriba
  const a = z(39); a[0] = 18e6; a[1] = 1.2e6; a[2] = 60e3; a[5] = 50e3;
  assert.equal(cutFromVsizes(a), 1);
  const b = z(39); b[0] = 18e6; b[1] = 0.5e6; b[2] = 0.3e6;            // no llega a 1 MvB hasta el tramo «< 1»
  assert.equal(cutFromVsizes(b), 0);
  const c = z(38); c[0] = 5e6; c[9] = 0.6e6; c[12] = 0.5e6;            // 38 tramos (sin «< 1»): 15 y 30 sat/vB
  assert.equal(cutFromVsizes(c), 15);
  assert.equal(cutFromVsizes(z(39)), 0);                               // mempool vacío: cabe todo
  assert.equal(cutFromVsizes([1, 2, 3]), null);                        // forma desconocida
  assert.equal(cutFromVsizes(null), null);
  const bad = z(39); bad[3] = NaN;
  assert.equal(cutFromVsizes(bad), null);
});

test('¿está barato?: percentil con empates y veredicto', () => {
  const week = [...Array(50).fill(1), ...Array(30).fill(2), ...Array(20).fill(5)];
  const lo = cheapness(week, 1);
  assert.equal(lo.lt, 0); assert.equal(lo.eq, 0.5); assert.equal(lo.verdict, 'barato');
  const mid = cheapness(week, 2);
  assert.equal(mid.lt, 0.5); assert.equal(mid.verdict, 'normal');
  const hi = cheapness(week, 5);
  assert.equal(hi.lt, 0.8); assert.equal(hi.verdict, 'caro'); assert.ok(Math.abs(hi.gt) < 1e-9);
  assert.equal(cheapness(week, 100).lt, 1);
  assert.equal(cheapness([...Array(95).fill(1), ...Array(5).fill(3)], 1).verdict, 'estable');   // casi siempre igual que ahora
  assert.equal(cheapness([1, 2, 3], 2), null);                         // muy pocas muestras
  assert.equal(cheapness(week, NaN), null);
});

test('ritmo y suerte de los últimos bloques', () => {
  const p = pace([1000, 1600, 2200, 2800]);
  assert.deepEqual(p, { n: 3, avg: 600, luck: 1 });
  const fast = pace([3000, 0, 1500, 2100, 2400, 300].map(v => v + 1e9));   // desordenadas
  assert.equal(fast.n, 5); assert.equal(fast.avg, 600); 
  assert.ok(pace([0, 300, 600].map(v => v + 1e9)).luck === 2);
  assert.equal(pace([1e9, 1e9 + 5]), null);
  assert.equal(pace([]), null);
});

test('épocas de dificultad y de halving', () => {
  assert.deepEqual(epochs(979776), { diffDone: 0, diffLeft: 2016, diffPct: 0, halvDone: 139776, halvLeft: 70224, halvPct: 139776 / 210000 });
  assert.equal(epochs(978750).diffLeft, 1026);
  assert.equal(epochs(-1), null); assert.equal(epochs(1.5), null);
});

test('estimación del ajuste de dificultad', () => {
  assert.equal(retargetChange(600000), 0);
  assert.ok(Math.abs(retargetChange(637912) - (-5.943)) < 0.01);       // el caso real: bloques cada 10 min 38 s → ≈ −5,9 %
  assert.equal(retargetChange(60000), 300);                            // acotado a ×4
  assert.equal(retargetChange(6000000), -75);                          // y a ÷4
  assert.equal(retargetChange(0), null);
});

test('CPFP: lo que debería pagar la hija', () => {
  // padre de 200 vB que pagó 200 sats (1 sat/vB); objetivo 5 sat/vB con una hija de 140 vB
  assert.deepEqual(cpfpChild({ fee: 200, vsize: 200 }, 5, 140), { fee: 1500, rate: 1500 / 140 });
  assert.equal(cpfpChild({ fee: 1000, vsize: 200 }, 5), null);         // ya llega
  assert.equal(cpfpChild({ fee: 999, vsize: 200 }, 5, 100).fee, 501);  // redondeo hacia arriba
  assert.equal(cpfpChild({ fee: 200, vsize: 0 }, 5), null);
  assert.equal(cpfpChild(null, 5), null);
  // el paquete resultante llega al objetivo
  const k = cpfpChild({ fee: 321, vsize: 987 }, 3.3, 141);
  assert.ok((321 + k.fee) / (987 + 141) >= 3.3);
});

test('color estable por pool', () => {
  assert.equal(poolIndex('Foundry USA'), poolIndex('foundry usa'));
  for (const n of ['AntPool', 'F2Pool', 'ViaBTC', '', null]) { const i = poolIndex(n); assert.ok(Number.isInteger(i) && i >= 0 && i < 8); }
  assert.ok(new Set(['Foundry USA', 'AntPool', 'F2Pool', 'ViaBTC', 'Binance Pool', 'MARA Pool', 'SpiderPool', 'Luxor'].map(n => poolIndex(n))).size >= 4);
});
