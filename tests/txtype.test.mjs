// «Qué parece esta tx» (src/txtype.js), los scripts (src/script.js) y lo que cambian en el análisis de
// privacidad, con txs reales de los bloques 978704 a 978706 (tests/fixtures/txs-978704.json, recortadas:
// testigos largos acortados) y casos sintéticos para lo que la muestra no trae (Whirlpool, cierre forzado).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normFullTx } from '../src/api.js';
import { classify, coinjoinOf, stdDenom } from '../src/txtype.js';
import { asm, hints } from '../src/script.js';
import { analyze, whatIf } from '../src/privacy.js';
import { setLang } from '../src/i18n.js';

const REAL = JSON.parse(fs.readFileSync(new URL('./fixtures/txs-978704.json', import.meta.url), 'utf8'));

test('script.asm escribe como Esplora y no lee scripts cortados', () => {
  assert.equal(asm('76a91489abcdefabbaabbaabbaabbaabbaabbaabbaabba88ac'), 'OP_DUP OP_HASH160 OP_PUSHBYTES_20 89abcdefabbaabbaabbaabbaabbaabbaabbaabba OP_EQUALVERIFY OP_CHECKSIG');
  assert.equal(asm('6a5d0414011400'), 'OP_RETURN OP_PUSHNUM_13 OP_PUSHBYTES_4 14011400');
  assert.equal(asm('0020' + 'ab'.repeat(32)), 'OP_0 OP_PUSHBYTES_32 ' + 'ab'.repeat(32));
  assert.equal(asm('4c03aabbcc'), 'OP_PUSHDATA1 aabbcc');
  for (const bad of ['4c', '4c05aabb', '14aabb', 'zz', 'abc', null, 42]) assert.equal(asm(bad), '');
});

test('script.hints: multifirmas (también Taproot), sobre de datos y HTLC', () => {
  const k = n => 'OP_PUSHBYTES_33 ' + String(n).repeat(66).slice(0, 66);
  assert.equal(hints(`OP_PUSHNUM_2 ${k(1)} ${k(2)} ${k(3)} OP_PUSHNUM_3 OP_CHECKMULTISIG`).ms, '2/3');
  assert.equal(hints(`OP_PUSHNUM_2 ${k(1)} ${k(2)} OP_PUSHNUM_3 OP_CHECKMULTISIG`).ms, null);           // dice 3 claves y trae 2
  assert.equal(hints(`OP_PUSHNUM_1 ${k(1)} OP_PUSHNUM_1 OP_CHECKMULTISIG`).ms, null);                    // 1 de 1 no es multifirma
  const x = n => 'OP_PUSHBYTES_32 ' + String(n).repeat(64);
  assert.equal(hints(`${x(1)} OP_CHECKSIG ${x(2)} OP_CHECKSIGADD ${x(3)} OP_CHECKSIGADD OP_PUSHNUM_2 OP_NUMEQUAL`).ms, '2/3');
  assert.equal(hints(`${x(1)} OP_CHECKSIGVERIFY ${x(2)} OP_CHECKSIG`).ms, '2/2');
  assert.equal(hints(`${x(1)} OP_CHECKSIG OP_0 OP_IF OP_PUSHBYTES_3 6f7264 OP_ENDIF`).env, true);
  assert.equal(hints('OP_HASH160 OP_PUSHBYTES_20 ' + 'a'.repeat(40) + ' OP_EQUAL OP_IF OP_PUSHBYTES_2 9000 OP_CSV OP_DROP OP_ENDIF').hl, true);
  assert.deepEqual(hints(''), { ms: null, env: false, hl: false });
});

test('denominaciones estándar de WabiSabi', () => {
  for (const v of [5000 * 0 + 8192, 131072, 129140163, 86093442, 10000, 20000, 50000, 1000000, 200000000]) assert.ok(stdDenom(v), v);
  for (const v of [4096, 4999, 12345, 300000, 1.5, -8, NaN]) assert.ok(!stdDenom(v), v);
});

test('txs reales: cada una se clasifica como se comprobó a mano', () => {
  for (const { label, tx: raw } of REAL) {
    const tx = normFullTx(raw), c = classify(tx), r = analyze(tx);
    assert.equal(c.id, label, raw.txid);
    assert.ok(c.label && c.means && ['alta', 'media', 'baja'].includes(c.conf) && c.ev.length >= 1, raw.txid);
    assert.ok(r && r.type?.id === label, raw.txid);
  }
});

test('el coinjoin WabiSabi real ya no sale como «entradas juntas»', () => {
  const raw = REAL.find(x => x.label === 'cj-wabisabi').tx, r = analyze(normFullTx(raw));
  assert.equal(r.coinjoin, true); assert.equal(r.score, 90);
  assert.ok(!r.findings.some(f => f.id === 'join' || f.id === 'change'));
  assert.equal(coinjoinOf(normFullTx(raw)).kind, 'wabisabi');
});

test('P2A no es Lightning, ni un 2 de 2 de versión 1 es un cierre de canal', () => {
  const p2a = REAL.find(x => x.tx.txid.startsWith('9a8f050e')).tx, c = classify(normFullTx(p2a));
  assert.equal(c.id, 'runes'); assert.ok(c.traits.some(t => /P2A/.test(t)));
  const v1 = REAL.find(x => x.tx.txid.startsWith('c07b5edd')).tx;
  assert.equal(classify(normFullTx(v1)).id, 'multisig');
  assert.ok(analyze(normFullTx(v1)).findings.some(f => f.id === 'multisig' && /2 de 2/.test(f.text)));
});

// --- sintéticos
let k = 0; const A = t => 'addr' + t + (k++);
const I = (value, type = 'v0_p2wpkh', extra = {}) => { const address = A(type); return { value, type, address, script: 's' + address, sequence: 0xffffffff, coinbase: false, txid: 'ab'.repeat(32), vout: 0, ...extra }; };
const O = (value, type = 'v0_p2wpkh', extra = {}) => { const address = A(type); return { value, type, address, script: 's' + address, ...extra }; };
const TX = (vin, vout, extra = {}) => ({ version: 2, locktime: 0, vin, vout, nIn: vin.length, nOut: vout.length, fee: 1000, ...extra });

test('Whirlpool 5 × 5 en los pozos de antes y en los de Ashigaru; un lote no lo es', () => {
  for (const d of [1000000, 25000000]) {
    const c = classify(TX(Array.from({ length: 5 }, () => I(d + 300)), Array.from({ length: 5 }, () => O(d))));
    assert.equal(c.id, 'cj-whirlpool'); assert.equal(c.conf, 'alta');
  }
  assert.notEqual(classify(TX(Array.from({ length: 5 }, () => I(1000300)), Array.from({ length: 5 }, () => O(1000001)))).id, 'cj-whirlpool');
});

test('un exchange que paga importes redondos desde muchas entradas no es un WabiSabi', () => {
  const vals = [1000000, 2000000, 5000000, 10000000, 1000000, 2000000, 500000, 3000000, 200000, 100000, 1000000, 250000];
  const tx = TX(Array.from({ length: 20 }, (_, i) => I(4000000 + i)), vals.map(v => O(v)).concat(O(40000000)));
  const cj = coinjoinOf(tx);
  assert.ok(!cj || cj.kind !== 'wabisabi');                     // sin salidas Taproot: Svenda et al. lo descartan
  const rbf = TX(Array.from({ length: 20 }, (_, i) => I(4000000 + i, 'v0_p2wpkh', { sequence: 0xfffffffd })), vals.map((v, i) => O(v, i % 2 ? 'v1_p2tr' : 'v0_p2wpkh')).concat(O(40000000)));
  assert.ok(coinjoinOf(rbf)?.kind !== 'wabisabi');                // con RBF tampoco
});

test('tres salidas iguales: podría ser un coinjoin, pero no cambia la nota', () => {
  const tx = TX([I(300000), I(310000), I(320000)], [O(250000), O(250000), O(250000), O(120000)]);
  const c = classify(tx), r = analyze(tx);
  assert.equal(c.id, 'cj-maybe'); assert.equal(c.conf, 'baja');
  assert.equal(r.coinjoin, false); assert.ok(r.findings.some(f => f.id === 'coinjoin-maybe' && f.sev === 'info'));
  assert.ok(r.findings.some(f => f.id === 'join'));
});

test('cierre forzado de Lightning (BOLT 3): se reconoce y no se busca el cambio', () => {
  const tx = TX([I(5000000, 'v0_p2wsh', { sequence: 0x80a1b2c3, ms: '2/2' })], [O(330, 'v0_p2wsh'), O(330, 'v0_p2wsh'), O(1000000, 'v0_p2wsh'), O(3995000)], { locktime: 0x20d4e5f6 });
  const c = classify(tx), r = analyze(tx);
  assert.equal(c.id, 'ln-force'); assert.equal(c.conf, 'alta');
  assert.ok(r.findings.some(f => f.id === 'lightning'));
  assert.ok(!r.findings.some(f => f.id === 'change' || f.id === 'mixed' || f.id === 'multisig'));
});

test('notificación BIP 47: OP_RETURN de 80 bytes con forma de código de pago', () => {
  const payload = '01' + '00' + '02' + 'cd'.repeat(32) + 'ef'.repeat(32) + '00'.repeat(13);
  const tx = TX([I(100000)], [O(546, 'p2pkh'), { value: 0, type: 'op_return', address: '', script: '6a4c50' + payload }, O(90000)]);
  assert.equal(classify(tx).id, 'bip47');
});

test('cada hallazgo lleva su confianza, cuándo falla y de dónde sale', () => {
  const txs = REAL.map(x => normFullTx(x.tx)).concat([TX([I(1000000)], [O(300000), O(698765)])]);
  for (const tx of txs) for (const f of analyze(tx).findings) {
    assert.ok(['alta', 'media', 'baja'].includes(f.conf), f.id);
    if (f.id !== 'coinjoin-vis') assert.ok(f.fp.length > 20 && f.src.length > 3, f.id);
    assert.ok(Number.isFinite(f.cost) && f.cost >= 0, f.id);
  }
});

test('el desglose cuadra con la nota (salvo el tope de 5 a 95 y los coinjoins)', () => {
  for (const x of REAL) {
    const r = analyze(normFullTx(x.tx));
    if (r.fixed != null) { assert.equal(r.score, r.fixed); continue; }
    const raw = 100 - r.breakdown.reduce((s, b) => s + b.cost, 0);
    assert.equal(r.score, Math.max(5, Math.min(95, Math.round(raw / 5) * 5)), x.tx.txid);
    assert.ok(r.breakdown.every(b => b.name), x.tx.txid);
  }
});

test('«Qué cambiaría si…» solo propone lo que mejora la nota', () => {
  const rep = I(500000), back = TX([rep], [O(123456), O(370000, rep.type, { address: rep.address, script: rep.script })]);
  const w = whatIf(back);
  assert.ok(w.length >= 1 && w[0].key === 'fresh' && w[0].to > w[0].from);
  const two = TX([I(900000), I(50000)], [O(300000), O(641234)], { fee: 8766 });          // pago redondo, entrada 1 alcanza
  const one = whatIf(two).find(x => x.key === 'one');
  assert.ok(one && one.to > one.from && /entrada 1/.test(one.text));
  const fine = TX([I(700000)], [O(312345), O(385432)]);
  assert.deepEqual(whatIf(fine), []);
  for (const x of REAL) for (const s of whatIf(normFullTx(x.tx))) assert.ok(s.to > s.from && s.text);
});

test('en inglés, «mismo tipo que las entradas» solo tampoco da un cambio posible', async () => {
  const tx = TX([I(900000)], [O(412345, 'p2pkh'), O(480123)]);
  const es = analyze(tx);
  await setLang('en');
  try {
    const en = analyze(tx);
    assert.deepEqual(en.findings.map(f => f.id), es.findings.map(f => f.id));
    assert.ok(!en.findings.some(f => f.id === 'change'));
  } finally { await setLang('es'); }
});
