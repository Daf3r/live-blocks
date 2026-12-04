// node --test tests/   (bloque casi vacío, muy lento o muy rápido: src/hitos.js)
import test from 'node:test';
import assert from 'node:assert/strict';

test('oddBlock: casi vacío, muy lento, muy rápido; nunca al arrancar ni en demo', async () => {
  const { oddBlock, oddText, ODD } = await import('../src/hitos.js');
  const { words } = await import('../src/learn-text.js');
  const prev = { height: 99, timestamp: 1000 }, mk = (o = {}) => ({ height: 100, timestamp: 1600, weight: 3.99e6, ...o });
  assert.equal(oddBlock(mk(), prev), null);                                        // un bloque corriente
  assert.deepEqual([ODD.low, ODD.slow, ODD.fast], [35, 3600, 60]);
  // umbrales: justo en el límite no avisa
  assert.equal(oddBlock(mk({ weight: 0.35 * 4e6 }), prev), null);
  assert.equal(oddBlock(mk({ weight: 0.35 * 4e6 - 1 }), prev).kind, 'vacio');
  assert.equal(oddBlock(mk({ timestamp: 1000 + 3600 }), prev), null);
  assert.equal(oddBlock(mk({ timestamp: 1000 + 3601 }), prev).kind, 'lento');
  assert.equal(oddBlock(mk({ timestamp: 1060 }), prev), null);
  assert.equal(oddBlock(mk({ timestamp: 1059 }), prev).kind, 'rapido');
  assert.equal(oddBlock(mk({ timestamp: 1000 }), prev).kind, 'rapido');
  assert.equal(oddBlock(mk({ timestamp: 990 }), prev), null);                      // hora anterior a la del previo: no se afirma nada
  // uno por bloque: vacío gana a lento y a rápido
  assert.equal(oddBlock(mk({ weight: 4000, timestamp: 1010 }), prev).kind, 'vacio');
  assert.equal(oddBlock(mk({ weight: 4000, timestamp: 9000 }), prev).kind, 'vacio');
  // nunca: arranque, demo, reorg, huérfano, sin el anterior inmediato (para el tiempo)
  assert.equal(oddBlock(mk({ weight: 4000 }), prev, { live: false }), null);
  assert.equal(oddBlock(mk({ weight: 4000 }), prev, { demo: true }), null);
  assert.equal(oddBlock(mk({ weight: 4000, reorg: true }), prev), null);
  assert.equal(oddBlock(mk({ weight: 4000, stale: true }), prev), null);
  assert.equal(oddBlock(mk({ timestamp: 9000 }), { height: 98, timestamp: 1000 }), null);
  assert.equal(oddBlock(mk({ timestamp: 9000 }), null), null);
  assert.equal(oddBlock(mk({ timestamp: 9000 }), { height: 99, timestamp: 1000, stale: true }), null);
  assert.equal(oddBlock(mk({ weight: 4000 }), null).kind, 'vacio');                // el peso no necesita al anterior
  assert.equal(oddBlock(null, prev), null); assert.equal(oddBlock(mk({ weight: undefined, timestamp: 'x' }), prev), null);
  // frases: cortas y con la cifra
  const t = [oddText(oddBlock(mk({ weight: 4.8e5 }), prev)), oddText(oddBlock(mk({ timestamp: 1000 + 72 * 60 }), prev)), oddText(oddBlock(mk({ timestamp: 1040 }), prev)), oddText(oddBlock(mk({ weight: 900 }), prev))];
  assert.match(t[0], /12 % lleno/); assert.match(t[1], /^72 min/); assert.match(t[2], /^40 s/); assert.match(t[3], /<1 % lleno/);
  for (const x of t) assert.ok(words(x) <= 14, `${words(x)} palabras: ${x}`);
  assert.equal(oddText(null), '');
});
