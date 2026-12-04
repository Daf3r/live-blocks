// «Revisar mi tx antes de enviarla» (src/psbt.js): los vectores oficiales de BIP 174 y BIP 370
// (tests/fixtures/psbt-bip174-370.json, sacados tal cual de las BIP), las direcciones de BIP 173/350
// y de txs reales, txs reales vueltas a serializar (txid) y en PSBT v0 y v2 (mismo análisis que la tx
// publicada), y fuzzing: con cualquier entrada, o se lee o se para con un código conocido, y rápido.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decodeText, parse, parseTx, address, scriptType, complete, LIMITS } from '../src/psbt.js';
import { normFullTx } from '../src/api.js';
import { analyze } from '../src/privacy.js';
import { classify } from '../src/txtype.js';

const VEC = JSON.parse(fs.readFileSync(new URL('./fixtures/psbt-bip174-370.json', import.meta.url), 'utf8'));
const REAL = JSON.parse(fs.readFileSync(new URL('./fixtures/txs-978704.json', import.meta.url), 'utf8'));
const CODES = new Set(['empty', 'format', 'big', 'short', 'amount', 'dup', 'key', 'value', 'version', 'scriptsig', 'mismatch']);
const hexb = h => Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16));
const codeOf = fn => { try { fn(); return null; } catch (e) { return e.code || 'JS:' + e.message; } };

// serialización de red y PSBT a partir de una tx de Esplora (para probar con txs reales)
const le32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b.toString('hex'); };
const le64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b.toString('hex'); };
const cs = n => (n < 0xfd ? n.toString(16).padStart(2, '0') : n <= 0xffff ? 'fd' + le32(n).slice(0, 4) : 'fe' + le32(n));
const rev = h => h.match(/../g).reverse().join('');
const vb = h => cs(h.length / 2) + h;
const kv = (k, v) => vb(k) + vb(v);
function serialize(t, { witness = true } = {}) {
  const sw = witness && t.vin.some(i => i.witness?.length);
  let s = le32(t.version) + (sw ? '0001' : '') + cs(t.vin.length);
  for (const i of t.vin) s += rev(i.txid) + le32(i.vout) + vb(i.scriptsig || '') + le32(i.sequence);
  s += cs(t.vout.length);
  for (const o of t.vout) s += le64(o.value) + vb(o.scriptpubkey);
  if (sw) for (const i of t.vin) s += cs((i.witness || []).length) + (i.witness || []).map(vb).join('');
  return s + le32(t.locktime);
}
const utxo = i => le64(i.prevout.value) + vb(i.prevout.scriptpubkey);
const psbt0 = t => '70736274ff' + kv('00', serialize({ ...t, vin: t.vin.map(i => ({ ...i, scriptsig: '', witness: [] })) }, { witness: false })) + '00'
  + t.vin.map(i => kv('01', utxo(i)) + '00').join('') + t.vout.map(() => '00').join('');
const psbt2 = t => '70736274ff' + kv('fb', le32(2)) + kv('02', le32(t.version)) + kv('03', le32(t.locktime)) + kv('04', cs(t.vin.length)) + kv('05', cs(t.vout.length)) + '00'
  + t.vin.map(i => kv('0e', rev(i.txid)) + kv('0f', le32(i.vout)) + kv('10', le32(i.sequence)) + kv('01', utxo(i)) + '00').join('')
  + t.vout.map(o => kv('03', le64(o.value)) + kv('04', o.scriptpubkey) + '00').join('');
const noSig = t => t.vin.every(i => /^(v0_|v1_|anchor)/.test(i.prevout.scriptpubkey_type));

test('BIP 174 y BIP 370: los vectores válidos se leen y los inválidos se rechazan', () => {
  assert.ok(VEC.length >= 90);
  for (const v of VEC) {
    const d = decodeText(v.b64);
    assert.equal(d.enc, 'base64', v.case);
    if (v.case === 'Network transaction, not PSBT format') {     // no es una PSBT, pero sí una tx en hex: se lee como tx
      assert.equal(parse(d.bytes).kind, 'tx');
      continue;
    }
    const code = codeOf(() => parse(d.bytes));
    if (v.ok) assert.equal(code, null, `${v.bip} «${v.case}» debería leerse (${code})`);
    else assert.ok(CODES.has(code), `${v.bip} «${v.case}» debería rechazarse (${code})`);
  }
});

test('firmas: sin firmar, firmadas en parte y cerradas, contadas por entrada', () => {
  const sig = VEC.filter(v => v.ok && v.bip === 174).map(v => parse(decodeText(v.b64).bytes));
  assert.ok(sig.some(r => r.signed === 0 && r.final === 0));
  assert.ok(sig.some(r => r.signed > 0 && r.final === 0));
  assert.ok(sig.some(r => r.final === r.tx.vin.length && r.final > 0));
  assert.ok(sig.every(r => r.final <= r.signed && r.signed <= r.tx.vin.length && r.tx.weight === 0));   // una PSBT no sabe su peso final
});

test('BIP 370: nLockTime calculado como dice la BIP (o «no se puede»)', () => {
  const lt = VEC.filter(v => 'locktime' in v);
  assert.ok(lt.length >= 8);
  for (const v of lt) {
    const r = parse(decodeText(v.b64).bytes);
    if (v.locktime === null) assert.equal(r.locktimeKnown, false, v.case);
    else { assert.equal(r.locktimeKnown, true, v.case); assert.equal(r.tx.locktime, v.locktime, v.case); }
  }
});

test('direcciones: vectores de BIP 173 y BIP 350 (bech32 y bech32m)', () => {
  const V = [['bc', 'BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4', '0014751e76e8199196d454941c45d1b3a323f1433bd6'],
    ['tb', 'tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3q0sl5k7', '00201863143c14c5166804bd19203356da136c985678cd4d27a1b8c6329604903262'],
    ['bc', 'bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y', '5128751e76e8199196d454941c45d1b3a323f1433bd6751e76e8199196d454941c45d1b3a323f1433bd6'],
    ['bc', 'BC1SW50QGDZ25J', '6002751e'],
    ['bc', 'bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs', '5210751e76e8199196d454941c45d1b3a323'],
    ['tb', 'tb1qqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesrxh6hy', '0020000000c4a5cad46221b2a187905e5266362b99d5e91c6ce24d165dab93e86433'],
    ['tb', 'tb1pqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesf3hn0c', '5120000000c4a5cad46221b2a187905e5266362b99d5e91c6ce24d165dab93e86433'],
    ['bc', 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0', '512079be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798']];
  for (const [hrp, addr, spk] of V) assert.equal(address(spk, hrp === 'bc' ? 'main' : 'test'), addr.toLowerCase(), addr);
  assert.equal(address('76a914' + '00'.repeat(20) + '88ac'), '1111111111111111111114oLvT2');   // el «hash cero» de siempre
  assert.equal(address('6a0401020304'), '');
  assert.equal(address('0015' + '00'.repeat(21)), '');                                       // v0 solo con 20 o 32 bytes
});

test('direcciones y tipos: igual que Esplora en todas las entradas y salidas de las txs reales', () => {
  let n = 0;
  for (const { tx } of REAL) for (const o of [...tx.vin.map(i => i.prevout), ...tx.vout]) {
    assert.equal(address(o.scriptpubkey), o.scriptpubkey_address || '', o.scriptpubkey);
    assert.equal(scriptType(o.scriptpubkey), o.scriptpubkey_type, o.scriptpubkey);
    n++;
  }
  assert.ok(n > 100);
  assert.equal(scriptType('51024e73'), 'anchor');
  assert.equal(address('51024e73'), 'bc1pfeessrawgf');                                        // P2A (BIP 433)
});

test('txs reales: vueltas a serializar dan su txid y su peso; con las txs previas, sus entradas', () => {
  let n = 0, w = 0;
  for (const { label, tx } of REAL.filter(f => noSig(f.tx))) {
    const t = parseTx(hexb(serialize(tx)));
    assert.equal(t.txid, tx.txid, label);
    const r = parse(hexb(serialize(tx)));
    assert.equal(r.kind, 'tx');
    assert.deepEqual(r.missing, tx.vin.map((_, k) => k));
    assert.equal(r.tx.fee, null);
    // firmada: peso definitivo (en las muestras con el testigo entero; en algunas se guardó recortado)
    if (r.signed === tx.vin.length && r.tx.size === tx.size) { assert.equal(r.tx.weight, tx.weight, label); w++; }
    // con las txs previas (lo que daría el servidor si se confirma), las entradas quedan como en la publicada
    const prevs = new Map();
    for (const i of tx.vin) {
      if (!prevs.has(i.txid)) prevs.set(i.txid, { vout: [] });
      prevs.get(i.txid).vout[i.vout] = { value: i.prevout.value, script: i.prevout.scriptpubkey };
    }
    const c = complete(r, prevs), pub = normFullTx(tx);
    assert.deepEqual(c.missing, []);
    assert.equal(c.tx.fee, tx.fee, label);
    c.tx.vin.forEach((i, k) => { assert.equal(i.address, pub.vin[k].address); assert.equal(i.type, pub.vin[k].type); assert.equal(i.tap, pub.vin[k].tap, label); });
    n++;
  }
  assert.ok(n >= 10 && w >= 8, `${n} txs, ${w} con peso`);
});

test('txs reales en PSBT v0 y v2: mismo tipo y mismos hallazgos que la tx publicada', () => {
  const NEEDS_WITNESS = new Set(['tapscript', 'multisig', 'htlc', 'lightning']);   // salen del testigo, que una PSBT sin firmar no trae
  for (const { label, tx } of REAL) {
    const pub = normFullTx(tx), want = analyze(pub);
    for (const [kind, hex] of [['psbt0', psbt0(tx)], ['psbt2', psbt2(tx)]]) {
      const r = parse(hexb(hex));
      assert.equal(r.kind, kind);
      assert.deepEqual(r.missing, []);
      assert.equal(r.tx.fee, tx.fee, `${label} ${kind}`);
      if (kind === 'psbt0' && noSig(tx)) assert.equal(r.tx.txid, tx.txid, label);      // sin scriptSig, firmar no cambia el txid
      const got = analyze(r.tx), ids = a => a.findings.map(f => f.id).filter(x => !NEEDS_WITNESS.has(x)).sort();
      assert.deepEqual(ids(got), ids(want), `${label} ${kind}`);
      if (!['multisig', 'htlc', 'inscription', 'ln-coop'].includes(label)) assert.equal(classify(r.tx).id, classify(pub).id, `${label} ${kind}`);
    }
  }
});

test('texto: hex o base64, con espacios; lo demás, error claro', () => {
  assert.deepEqual(decodeText('  0a0B \n'), { bytes: Uint8Array.of(10, 11), enc: 'hex' });
  assert.equal(decodeText('cHNi dP8=').enc, 'base64');
  for (const [s, e] of [['', 'empty'], ['   ', 'empty'], [null, 'empty'], ['xyz', 'format'], ['abc', 'format'], ['cHNidP8', 'short'], ['cHNidP8BAHUCAAAAASaBcTce3', 'short'], ['70736274ff010', 'short'], ['ab'.repeat(LIMITS.bytes + 1), 'big']]) assert.equal(decodeText(s).error, e, String(s).slice(0, 20));
});

test('fuzzing: 4.000 entradas rotas, cortadas o al azar; o se leen o dan un código conocido, y rápido', () => {
  let seed = 12345;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const base = VEC.filter(v => v.ok).map(v => decodeText(v.b64).bytes).concat(REAL.filter(f => noSig(f.tx)).slice(0, 4).map(f => hexb(psbt2(f.tx))));
  const t0 = performance.now();
  let read = 0;
  for (let k = 0; k < 4000; k++) {
    const b = Uint8Array.from(base[rnd(base.length)]), op = rnd(5);
    if (op === 0) b[rnd(b.length)] ^= 1 << rnd(8);
    else if (op === 1) { for (let j = 0; j < 4; j++) b[rnd(b.length)] = rnd(256); }
    let x = op === 2 ? b.subarray(0, rnd(b.length)) : b;
    if (op === 3) { x = new Uint8Array(5 + rnd(300)); x.set([0x70, 0x73, 0x62, 0x74, 0xff]); for (let j = 5; j < x.length; j++) x[j] = rnd(256); }
    if (op === 4) { x = Uint8Array.from(b); const at = 5 + rnd(Math.max(1, b.length - 5)); x[at] = 0xff; }   // un compact size enorme
    const code = codeOf(() => parse(x));
    assert.ok(code === null || CODES.has(code), `código inesperado: ${code}`);
    if (code === null) read++;
  }
  assert.ok(performance.now() - t0 < 10000, 'demasiado lento');
  assert.ok(read > 100 && read < 3900, `leídas ${read}`);
});

test('límites: cantidades enormes no reservan memoria ni tardan', () => {
  const huge = hexb('70736274ff' + kv('fb', le32(2)) + kv('02', le32(2)) + kv('04', 'fe' + le32(0xffffffff)) + kv('05', '01') + '00');
  assert.ok(['big', 'short'].includes(codeOf(() => parse(huge))));
  const tx = hexb('02000000' + 'fe' + le32(50000000) + '00');
  assert.ok(['big', 'short'].includes(codeOf(() => parseTx(tx))));
  assert.equal(codeOf(() => parse(new Uint8Array(0))), 'empty');
  const nonCanon = hexb('70736274ff' + 'fd0100' + '00');               // compact size no canónico
  assert.equal(codeOf(() => parse(nonCanon)), 'format');
});

test('una non_witness_utxo que no es la tx de la entrada se rechaza', () => {
  const v = VEC.find(x => x.ok && x.case.startsWith('PSBT with one P2PKH input. Outputs are empty'));
  const r = parse(decodeText(v.b64).bytes);
  assert.equal(r.missing.length, 0);
  assert.ok(r.tx.vin[0].value > 0 && r.tx.vin[0].type === 'p2pkh');
  // la misma PSBT con un byte cambiado en la tx previa: su txid ya no cuadra
  const b = decodeText(v.b64).bytes, s = Buffer.from(b).toString('hex'), at = s.indexOf('0100fd') >= 0 ? s.lastIndexOf('ffffffff') : -1;
  assert.ok(at > 0);
  const bad = hexb(s.slice(0, at - 2) + (s.slice(at - 2, at) === '00' ? '01' : '00') + s.slice(at));
  assert.ok(['mismatch', 'format', 'short', 'value', 'amount', 'key'].includes(codeOf(() => parse(bad))));
});
