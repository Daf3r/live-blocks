// Entropía de Boltzmann (src/boltzmann.js): el recuento de coinjoins perfectos con la fórmula, el
// cálculo rápido contra una enumeración a lo bruto, los tres ejemplos publicados por LaurentMT (2015,
// «Bitcoin Transactions & Privacy, part 1»: N = 1, 2 y 3, con los enlaces deterministas que da) y los
// límites (nunca un número a medias).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normFullTx } from '../src/api.js';
import { boltzmann, perfect, closest, LIMITS } from '../src/boltzmann.js';

const PUB = JSON.parse(fs.readFileSync(new URL('./fixtures/boltzmann-laurentmt.json', import.meta.url), 'utf8'));
const pub = label => normFullTx(PUB.find(t => t.label === label).tx);
const tx = (ins, outs) => ({ vin: ins.map((v, k) => ({ value: v, address: 'i' + k })), vout: outs.map((v, k) => ({ value: v, address: 'o' + k })) });

// A lo bruto: cada partición de las entradas en grupos y cada reparto de salidas entre los grupos,
// válido si ningún grupo recibe más de lo que pone. Devuelve N y la matriz salida × entrada.
function brute(ins, outs) {
  const parts = [];
  const rec = (k, blocks) => {
    if (k === ins.length) return parts.push(blocks.map(b => [...b]));
    for (const b of blocks) { b.push(k); rec(k + 1, blocks); b.pop(); }
    blocks.push([k]); rec(k + 1, blocks); blocks.pop();
  };
  rec(0, []);
  let n = 0;
  const L = outs.map(() => ins.map(() => 0));
  for (const P of parts) {
    const vin = P.map(b => b.reduce((s, i) => s + ins[i], 0)), total = P.length ** outs.length;
    for (let code = 0; code < total; code++) {
      const to = [], got = P.map(() => 0);
      for (let o = 0, c = code; o < outs.length; o++, c = Math.floor(c / P.length)) { to.push(c % P.length); got[c % P.length] += outs[o]; }
      if (got.some((v, b) => v > vin[b])) continue;
      n++;
      to.forEach((b, o) => { for (const i of P[b]) L[o][i]++; });
    }
  }
  return { n, lpm: L.map(r => r.map(x => x / n)) };
}

test('coinjoins perfectos: la fórmula da los valores conocidos', () => {
  const known = [[1, 1, 1], [2, 2, 3], [2, 4, 7], [2, 6, 21], [3, 3, 16], [3, 6, 136], [3, 9, 1933], [4, 4, 131], [5, 5, 1496], [6, 6, 22482], [7, 7, 426833], [8, 8, 9934563]];
  for (const [a, b, n] of known) { assert.equal(perfect(a, b), n, `${a}×${b}`); assert.equal(perfect(b, a), n); }
  assert.equal(perfect(2, 3), null);
  assert.deepEqual(closest(2, 4), [2, 4]);
  assert.deepEqual(closest(3, 4), [3, 6]);
  assert.deepEqual(closest(5, 2), [2, 6]);
});

test('el cálculo rápido coincide con la fórmula en coinjoins perfectos', () => {
  for (const [a, b] of [[2, 2], [2, 4], [3, 3], [3, 6], [4, 4], [5, 5], [6, 6]]) {
    const r = boltzmann(tx(Array(a).fill(b / a * 1e6), Array(b).fill(1e6)));
    assert.ok(r.ok, `${a}×${b}`);
    assert.equal(r.n, perfect(a, b), `${a}×${b}`);
    assert.equal(r.eff, 1);
    assert.equal(r.det.length, 0);
    for (const row of r.lpm) for (const p of row) assert.ok(p > 0 && p < 1);
  }
});

test('el cálculo rápido coincide con la enumeración a lo bruto (N y matriz), en 300 txs al azar', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = l => l[Math.floor(rnd() * l.length)];
  let ambiguous = 0;
  for (let t = 0; t < 300; t++) {
    const ni = 1 + Math.floor(rnd() * 4), no = 1 + Math.floor(rnd() * 4);
    // importes pequeños y repetidos a menudo, para que salgan muchas interpretaciones
    const ins = Array.from({ length: ni }, () => pick([1, 2, 3, 4, 5, 6, 8, 10]) * 1000);
    const sum = ins.reduce((s, v) => s + v, 0), fee = pick([0, 0, 100, 500]);
    if (sum - fee < no) continue;
    let left = sum - fee; const outs = [];
    for (let k = 0; k < no - 1; k++) { const v = Math.max(1, Math.min(left - (no - 1 - k), pick([1, 2, 3, 4, 5]) * 1000)); outs.push(v); left -= v; }
    outs.push(left);
    if (outs.some(v => v <= 0)) continue;
    const r = boltzmann(tx(ins, outs)), b = brute(ins, outs);
    assert.ok(r.ok, JSON.stringify([ins, outs]));
    assert.equal(r.n, b.n, JSON.stringify([ins, outs]));
    for (let o = 0; o < outs.length; o++) for (let i = 0; i < ins.length; i++) assert.ok(Math.abs(r.lpm[o][i] - b.lpm[o][i]) < 1e-12, JSON.stringify([ins, outs, o, i]));
    if (b.n > 1) ambiguous++;
  }
  assert.ok(ambiguous > 50, `solo ${ambiguous} casos ambiguos`);
});

test('LaurentMT, ejemplo 1 (dcba20fd…): pago corriente, N = 1, E = 0', () => {
  const r = boltzmann(pub('N1'));
  assert.ok(r.ok);
  assert.equal(r.n, 1);
  assert.equal(r.entropy, 0);
  assert.equal(r.eff, 0);
});

test('LaurentMT, ejemplo 2 (8c5feb90…): tx ambigua, N = 2, E = 1, y aun así enlaces seguros', () => {
  const r = boltzmann(pub('N2'));
  assert.ok(r.ok);
  assert.equal(r.n, 2);
  assert.equal(r.entropy, 1);
  // [(I1)=>(O2), (I2)=>(O1)] y [(I1,I2)=>(O1,O2)]: en las dos, I1 paga O2 e I2 paga O1
  assert.deepEqual(r.det.map(([o, i]) => `I${i + 1}→O${o + 1}`).sort(), ['I1→O2', 'I2→O1']);
});

test('LaurentMT, ejemplo 3 (8e563173…, DarkWallet): N = 3, E = 1,585, I1→O2 e I2→O4 deterministas', () => {
  const t = pub('N3'), r = boltzmann(t);
  assert.ok(r.ok);
  assert.equal(r.n, 3);
  assert.ok(Math.abs(r.entropy - 1.585) < 1e-3);
  assert.deepEqual(r.det.map(([o, i]) => `I${i + 1}→O${o + 1}`).sort(), ['I1→O2', 'I2→O4']);
  assert.ok(Math.abs(r.eff - 3 / 7) < 1e-12);          // el coinjoin perfecto de 2 × 4 tiene 7
  for (const o of [0, 2]) assert.ok(Math.abs(r.lpm[o][0] - 2 / 3) < 1e-12 && Math.abs(r.lpm[o][1] - 2 / 3) < 1e-12);
});

test('entradas de una misma dirección cuentan como una; las salidas de valor 0 no cuentan', () => {
  const t = tx([5e5, 5e5, 1e6], [1e6, 1e6]);
  t.vin[1].address = t.vin[0].address;
  const r = boltzmann(t);
  assert.equal(r.merged, 1);
  assert.equal(r.n, perfect(2, 2));
  assert.equal(r.lpm[0][0], r.lpm[0][1]);
  const z = tx([1e6, 1e6], [1e6, 1e6 - 500, 0]);
  const rz = boltzmann(z);
  assert.ok(rz.ok);
  assert.equal(rz.lpm[2], null);
  assert.equal(rz.outs, 2);
});

test('límites y datos: nunca un número a medias', () => {
  const big = tx(Array(LIMITS.txos + 1).fill(1e5), [1e5 * (LIMITS.txos + 1) - 1000]);
  assert.equal(boltzmann(big).ok, true);                                     // una salida: nada que repartir
  const wide = tx(Array(LIMITS.txos + 1).fill(1e5), [6e5, 6e5 - 1000]);
  assert.deepEqual([boltzmann(wide).ok, boltzmann(wide).reason], [false, 'big']);
  const slow = tx(Array(7).fill(1e6), Array(7).fill(1e6));
  assert.equal(boltzmann(slow, { steps: 1000 }).reason, 'big');
  assert.equal(boltzmann(slow).n, perfect(7, 7));
  assert.equal(boltzmann(null).reason, 'data');
  assert.equal(boltzmann(tx([1e5], [2e5])).reason, 'data');                 // sale más de lo que entra
  assert.equal(boltzmann(tx([1e5, null], [5e4])).reason, 'data');
  assert.equal(boltzmann({ vin: [{ coinbase: true, value: 0 }], vout: [{ value: 1 }] }).reason, 'data');
  assert.equal(boltzmann({ ...tx([1e5], [5e4]), nIn: 3 }).reason, 'data');   // entradas sin cargar del todo
});

test('rápido: un 6 × 6 perfecto, con matriz, en menos de un segundo', () => {
  const t0 = performance.now(), r = boltzmann(tx(Array(6).fill(1e6), Array(6).fill(1e6)));
  assert.equal(r.n, 22482);
  assert.ok(performance.now() - t0 < 1000);
});
