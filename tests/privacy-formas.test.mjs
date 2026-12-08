// Formas de colaboración (Stonewall, Stonewall x2, PayJoin tipo Stowaway), partes que cuadran solas,
// firmas poscuánticas experimentales (PQSB) y datos dudosos en el panel «Privacidad» (src/txtype.js,
// src/privacy.js, src/script.js). Con:
//   · tests/fixtures/txs-casos.json: las txs de los casos revisados a mano (mempool.space) y 5 de la
//     muestra de calibración, recortadas a lo que lee normFullTx (aa73b4… y ec6e77… sin asm del script);
//   · tests/fixtures/calibracion-formas.json: lo que salió en la muestra de 6.637 txs con
//     tests/tools/calibrate.mjs (recuentos y txids de cada forma);
//   · ejemplos sintéticos copiados de los esquemas de «Bitcoin Graphics» (ejemplos de KYCP.org y testnet).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normFullTx } from '../src/api.js';
import { classify, stonewallOf, payjoinOf, matchOf } from '../src/txtype.js';
import { asm, pubKeyOf, pqsb } from '../src/script.js';
import { analyze, whatIf, weighText, doubtText } from '../src/privacy.js';
import { SAMPLE } from '../src/privacy-sample.js';
import { setLang } from '../src/i18n.js';

const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const CASES = read('./fixtures/txs-casos.json'), CAL = read('./fixtures/calibracion-formas.json');
const caso = p => { const x = CASES.find(c => c.tx.txid.startsWith(p)); assert.ok(x, p); return normFullTx(x.tx); };

// --- sintéticos (como en txtype.test.mjs: cada entrada y salida, su dirección)
let k = 0; const A = t => 'addr' + t + (k++);
const I = (value, extra = {}) => { const address = A('w'); return { value, type: 'v0_p2wpkh', address, script: 's' + address, sequence: 0xfffffffd, coinbase: false, txid: 'ab'.repeat(32), vout: 0, ...extra }; };
const O = (value, extra = {}) => { const address = A('o'); return { value, type: 'v0_p2wpkh', address, script: 's' + address, ...extra }; };
const TX = (vin, vout, extra = {}) => ({ version: 2, locktime: 0, vin, vout, nIn: vin.length, nOut: vout.length,
  fee: vin.reduce((s, i) => s + i.value, 0) - vout.reduce((s, o) => s + o.value, 0), ...extra });
const same = (a, extra = {}) => ({ ...I(a.value), address: a.address, script: a.script, ...extra });       // otra moneda de la misma dirección

test('casos reales: cada tx sale con el tipo que se comprobó a mano', () => {
  for (const { label, tx: raw } of CASES) assert.equal(classify(normFullTx(raw)).id, label, raw.txid);
});

test('a1b2c3…: Stonewall exacto, pero una entrada sale igual en una de las salidas iguales', () => {
  const tx = caso('a1b2c3'), c = classify(tx), r = analyze(tx);
  assert.equal(c.id, 'stonewall'); assert.equal(c.conf, 'media');
  assert.deepEqual(c.sw.outs, [1, 3]); assert.equal(c.sw.value, 250000); assert.equal(c.sw.half, 186);
  assert.equal(r.label, 'Media'); assert.equal(r.score, 65);
  assert.deepEqual(r.findings.map(f => [f.id, f.cost]), [['join', 25], ['match', 10]]);      // sin rebaja: la parte que cuadra sola la quita
  const m = r.findings.find(f => f.id === 'match');
  assert.match(m.text, /Tiene forma de Stonewall, pero la entrada 1 sale igual en una de las salidas 2 y 4/);
  assert.equal(r.pros.length, 1);
  assert.equal(weighText(r), 'entradas juntas (−25) y entrada que sale igual (−10).');      // sin partir «(−10)» de su nombre
  assert.equal(r.doubt, null);
  const w = whatIf(tx)[0];
  assert.equal(w.key, 'nomatch'); assert.equal(w.from, 65); assert.equal(w.to, 80);
});

test('d4e5f6…: Stonewall exacto con dos entradas de la misma dirección, confirmada: «Débil», y dice por qué', () => {
  const tx = caso('d4e5f6'), r = analyze(tx);
  assert.equal(r.type.id, 'stonewall');
  assert.equal(tx.vin[4].address, tx.vin[6].address);           // la reutilización es real: no es un fallo del servidor
  assert.equal(r.label, 'Débil'); assert.equal(r.score, 25);
  const reuse = r.findings.find(f => f.id === 'reuse');
  assert.equal(reuse.sev, 'alta'); assert.equal(reuse.cost, 55); assert.deepEqual(reuse.ins, [4, 6]);
  assert.equal(r.findings.find(f => f.id === 'join').cost, 20);    // en un Stonewall, juntar entradas pesa 5 menos
  assert.equal(weighText(r), 'reutilización de direcciones (−55) y entradas juntas (−20).');
  const w = whatIf(tx)[0];
  assert.equal(w.key, 'distinct'); assert.equal(w.to, 80);
});

test('PQSB: SegWit con y sin asm del servidor y Legacy, confianza alta, sin decir que proteja', () => {
  for (const [p, kind, bytes] of [['fa160ab', 'segwit', 1985], ['aa73b4', 'segwit', 2205], ['ec6e77', 'legacy', 9987]]) {
    const tx = caso(p), c = classify(tx), r = analyze(tx);
    assert.equal(c.id, 'pqsb', p); assert.equal(c.conf, 'alta', p);
    assert.equal(tx.vin[0].pq.kind, kind, p); assert.equal(tx.vin[0].pq.bytes, bytes, p);
    assert.match(c.label, /^Posible firma poscuántica experimental/);
    assert.match(c.means, /no está auditado: no se puede dar por hecho que proteja/);
    assert.ok(c.ev.some(e => /OP_CODESEPARATOR/.test(e)), p);
    const f = r.findings.find(x => x.id === 'pqsb');
    assert.ok(f && f.sev === 'baja' && f.cost === 5 && f.conf === 'alta', p);
    assert.match(f.fp, /Que proteja de verdad no lo dice esta huella/);
    for (const s of [c.label, c.means, ...c.ev, ...r.findings.map(x => x.text)]) assert.doesNotMatch(s, /(?<!no )(?:protege|es seguro|a salvo)/, s);
  }
  assert.ok(caso('fa160ab').vin[0].sequence >>> 31 && caso('fa160ab').locktime >= 5e8);      // el número de un solo uso
  const fund = caso('0f48e4');                                    // la que crea las salidas PQSB: no se ve hasta gastarlas
  assert.equal(classify(fund).id, 'batch'); assert.ok(!fund.vin.some(i => i.pq));
});

test('script.asm nombra todos los opcodes como Esplora (OP_PICK, OP_ROLL, OP_CODESEPARATOR…)', () => {
  assert.equal(asm('797aab7b7dbb'), 'OP_PICK OP_ROLL OP_CODESEPARATOR OP_ROT OP_TUCK OP_RETURN_187');
  assert.equal(asm('6d6e8c9ba5b0b3b9ff'), 'OP_2DROP OP_2DUP OP_1SUB OP_BOOLOR OP_WITHIN OP_NOP1 OP_NOP4 OP_NOP10 OP_INVALIDOPCODE');
  for (let op = 0; op < 256; op++) if (op < 1 || op > 0x4e) assert.doesNotMatch(asm(op.toString(16).padStart(2, '0')), /UNKNOWN/, op);
});

test('script.pqsb: no confunde multifirmas, HTLC ni scripts largos sin la huella', () => {
  assert.equal(pqsb(), null); assert.equal(pqsb({ ws: 'OP_CODESEPARATOR '.repeat(200), items: 60 }), null);
  const multi = 'OP_PUSHNUM_2 ' + 'OP_PUSHBYTES_33 '.concat('02'.padEnd(66, 'a'), ' ').repeat(15) + 'OP_PUSHNUM_15 OP_CHECKMULTISIG';
  assert.equal(pqsb({ ws: multi.repeat(3), items: 20 }), null);
  const fake = ('OP_CODESEPARATOR OP_SIZE OP_PICK OP_ROLL OP_CHECKSIGVERIFY OP_PUSHBYTES_20 ' + 'ab'.repeat(20) + ' ').repeat(40);
  assert.equal(pqsb({ ws: fake, items: 10 }), null);                       // pocos elementos en el testigo
  assert.equal(pqsb({ ws: fake, items: 51, bytes: 2000 }).kind, 'segwit');
  assert.equal(pqsb({ spk: fake.repeat(3), items: 0, ss: 100 }), null);    // Legacy sin un scriptSig largo
});

test('script.pubKeyOf: la clave de una firma sola, en el testigo o en el scriptSig', () => {
  const pk = '02' + 'cd'.repeat(32), sig = '30' + 'ef'.repeat(70);
  assert.equal(pubKeyOf([sig, pk]), pk);
  assert.equal(pubKeyOf([sig, pk, 'aa']), null);
  assert.equal(pubKeyOf(null, `OP_PUSHBYTES_71 ${sig.slice(0, 142)} OP_PUSHBYTES_33 ${pk}`), pk);
  assert.equal(pubKeyOf(null, `OP_PUSHBYTES_71 ${sig.slice(0, 142)} OP_PUSHBYTES_33 ${'05' + 'cd'.repeat(32)}`), null);
  assert.equal(pubKeyOf(['', '']), null);
});

test('Stonewall de los esquemas: kycp (3 entradas), testnet (dos pares iguales) y Stonewall x2', () => {
  // kycp.org: 46.834 + 205.000 + 100.000 → 40.034, 98.200, 104.000, 104.000; comisión 5.600 (2.800 por lado)
  const a = [I(46834), I(205000), I(100000)], kycp = TX(a, [O(40034), O(98200), O(104000), O(104000)]);
  let sw = stonewallOf(kycp);
  assert.equal(kycp.fee, 5600); assert.ok(sw.strong); assert.equal(sw.half, 2800); assert.equal(sw.value, 104000);
  assert.deepEqual(sw.groups.map(g => g.sort()).sort((x, y) => x.length - y.length), [[1], [0, 2]]);
  // testnet: 4 × 1.000.000 → 499.757 ×2 y 1.500.000 ×2; comisión 486
  const tn = TX([I(1e6), I(1e6), I(1e6), I(1e6)], [O(499757), O(1500000), O(499757), O(1500000)]);
  const c = classify(tn);
  assert.equal(c.id, 'stonewall'); assert.equal(c.sw.half, 243);
  assert.match(c.ev[0], /dos pares iguales: 1\.500\.000 y 499\.757 sats/);
  // tres entradas cualesquiera suman las dos salidas de 1.500.000: cuadra de 4 formas, no se dice nada
  assert.equal(matchOf(tn), null);
  assert.deepEqual(analyze(tn).findings.map(f => [f.id, f.cost]), [['join', 20]]);
  assert.equal(analyze(tn).label, 'Buena');
  // Stonewall x2 (dos carteras): 1.500.000 + 3 × 1.000.000 → 499.514, 999.514, 1.500.000 ×2; comisión 972
  const x2 = TX([I(1500000), I(1e6), I(1e6), I(1e6)], [O(1500000), O(499514), O(1500000), O(999514)]);
  sw = stonewallOf(x2);
  assert.ok(sw.strong); assert.equal(sw.half, 486);
  assert.equal(classify(x2).id, 'stonewall');                                // por la forma, igual que uno de una cartera
  // con los importes redondos del esquema, la entrada de 1.500.000 sale igual en las dos de 1.500.000: se dice
  assert.deepEqual(matchOf(x2), { ins: [0], outs: [0, 2], value: 1500000, sum: false });
  const r = analyze(kycp);
  assert.equal(r.type.id, 'stonewall');
  assert.deepEqual(r.findings.map(f => [f.id, f.sev, f.cost]), [['join', 'media', 5]]);
  assert.equal(r.label, 'Buena'); assert.equal(r.pros.length, 1);
});

test('Stonewall: las entradas de una dirección van juntas, y sin el reparto a medias solo «parecido»', () => {
  // las dos monedas de la misma dirección tendrían que ir a lados distintos para pagar a medias: no vale
  const a = I(1e6), tx = TX([a, same(a), I(1e6), I(1e6)], [O(499757), O(1500000), O(499757), O(1500000)]);
  assert.deepEqual(stonewallOf(tx).groups, [[0, 1], [2, 3]]);                  // las dos de la misma dirección, del mismo lado
  const b = I(400000), split = TX([b, same(b, { value: 700000 }), I(1100000), I(800000)], [O(1000000), O(1000000), O(499757), O(499757)]);
  assert.equal(stonewallOf(split).strong, false);                              // solo cuadraría separándolas: {0, 2} y {1, 3}
  const off = TX([I(1e6), I(1e6), I(1e6), I(1e6)], [O(499000), O(1500000), O(500514), O(1500000)]);
  const c = classify(off), r = analyze(off);
  assert.equal(c.id, 'stonewall-like'); assert.equal(c.conf, 'baja');
  assert.equal(r.findings.find(f => f.id === 'join').cost, 25);              // sin rebaja ni «a favor»
  assert.deepEqual(r.pros, []);
  // con 3 o 5 salidas, con salidas iguales por debajo de 5.000 sats o a una dirección de entrada: nada
  assert.equal(stonewallOf(TX([I(1e6), I(1e6)], [O(900000), O(900000), O(199000)])), null);
  assert.equal(stonewallOf(TX([I(10000), I(10000)], [O(4000), O(4000), O(5800), O(6000)])), null);
  const d = I(1e6);
  assert.equal(stonewallOf(TX([d, I(1e6)], [O(500000), O(500000), O(499000), { ...O(499000), address: d.address, script: d.script }])), null);
});

test('PayJoin tipo Stowaway: el de kycp se sospecha («baja»); el de testnet, todo redondo, no (falso negativo a sabiendas)', () => {
  // kycp.org: 279.088 (quien cobra) + 225.853 → 23.596 y 479.088 = 279.088 + 200.000
  const tx = TX([I(279088), I(225853)], [O(23596), O(479088)]);
  assert.deepEqual(payjoinOf(tx), { big: 1, recv: 0, pay: 200000 });
  const c = classify(tx), r = analyze(tx);
  assert.equal(c.id, 'payjoin'); assert.equal(c.conf, 'baja');
  assert.match(c.label, /^Posible/);
  const j = r.findings.find(f => f.id === 'join');
  assert.equal(j.cost, 5); assert.match(j.text, /podría ser un PayJoin/);
  assert.equal(r.pros.length, 1); assert.match(r.pros[0], /^Puede ser un PayJoin/);
  // testnet: 0,01 + 0,008 → 0,00299504 + 0,015: la salida grande es redonda y se confunde con un pago
  assert.equal(payjoinOf(TX([I(1000000), I(800000)], [O(299504), O(1500000)])), null);
  // la de la muestra con la salida grande redonda (723b97…): no es PayJoin
  assert.equal(payjoinOf(caso('723b97')), null); assert.equal(classify(caso('723b97')).id, 'simple');
  // dos entradas de la misma dirección, o una salida que vuelve a una entrada: nunca
  const a = I(279088);
  assert.equal(payjoinOf(TX([a, same(a, { value: 225853 })], [O(23596), O(479088)])), null);
  assert.equal(payjoinOf(TX([a, I(225853)], [{ ...O(23596), address: a.address, script: a.script }, O(479088)])), null);
});

test('matchOf: una entrada que sale igual, una que vale dos salidas y varias que suman otras', () => {
  const one = TX([I(38058000), I(4134254)], [O(38058000), O(4130312)]);
  assert.deepEqual(matchOf(one), { ins: [0], outs: [0], value: 38058000, sum: false });
  const pair = TX([I(250000), I(800000)], [O(250000), O(549000), O(250000)]);
  assert.deepEqual(matchOf(pair).outs, [0, 2]);                                  // las dos iguales: no se elige una al azar
  const two = TX([I(100000000), I(5000000)], [O(50000000), O(50000000), O(4990000)]);
  assert.deepEqual(matchOf(two), { ins: [0], outs: [0, 1], value: 100000000, sum: true });
  const many = TX([I(300000), I(200000), I(77777)], [O(120000), O(380000), O(70000)]);
  assert.deepEqual(matchOf(many), { ins: [0, 1], outs: [0, 1], value: 500000, sum: true });
  // dos partes distintas del mismo tamaño que cuadran: ambiguo, nada
  assert.equal(matchOf(TX([I(300000), I(200000), I(300000), I(200000)], [O(500000), O(420000), O(70000)])), null);
  // por debajo de 5.000 sats (sellos de inscripciones) o a una dirección de entrada, no cuenta
  assert.equal(matchOf(TX([I(546), I(90000)], [O(546), O(88000)])), null);
  const a = I(60000);
  assert.equal(matchOf(TX([a, I(90000)], [{ ...O(60000), address: a.address, script: a.script }, O(88000)])), null);
  // con una sola entrada no hay partes
  assert.equal(matchOf(TX([I(60000)], [O(30000), O(29000)])), null);
  // muestra: 03af89… (la entrada 7 vale lo que las salidas 1 y 2) y 09a1c3… (una moneda pasa entera)
  const r3 = analyze(caso('03af89')), r9 = analyze(caso('09a1c3'));
  assert.match(r3.findings.find(f => f.id === 'match').text, /La entrada 7 vale justo lo que las salidas 1 y 2 juntas/);
  assert.match(r9.findings.find(f => f.id === 'match').text, /La entrada 1 sale igual en la salida 1/);
  assert.equal(whatIf(caso('09a1c3')).find(w => w.key === 'nomatch').to, 65);
});

test('16 grupos de entradas y 16 por lado: se calcula rápido', () => {
  const t0 = performance.now();
  const ins = Array.from({ length: 16 }, (_, i) => I(100000 + i * 7919));
  stonewallOf(TX(ins, [O(400000), O(400000), O(500123), O(310000)]));
  matchOf(TX(ins, Array.from({ length: 16 }, (_, i) => O(90001 + i * 6007))));
  assert.ok(performance.now() - t0 < 500, `${performance.now() - t0} ms`);
});

test('datos dudosos: no se afirma reutilización si no cuadran, y con la tx sin confirmar se dice más bajo', () => {
  const pkA = '02' + 'aa'.repeat(32), pkB = '03' + 'bb'.repeat(32);
  const base = (extra = {}, pk = [pkA, pkA]) => {
    const a = I(400000, { pk: pk[0] }), tx = TX([a, same(a, { value: 300000, pk: pk[1] })], [O(250000), O(449000)], { served: true, status: { confirmed: true }, ...extra });
    return tx;
  };
  // confirmada: se afirma (alta, −55)
  let r = analyze(base());
  assert.equal(r.doubt, null); assert.deepEqual(['alta', 55], ((f) => [f.sev, f.cost])(r.findings.find(f => f.id === 'reuse')));
  // sin confirmar y con la misma clave en las dos: también se afirma
  r = analyze(base({ status: { confirmed: false } }));
  assert.equal(r.findings.find(f => f.id === 'reuse').sev, 'alta');
  // sin confirmar y sin firmas que lo confirmen (P2TR, P2WSH…): media, −30, y lo dice
  r = analyze(base({ status: { confirmed: false } }, [null, null]));
  const f = r.findings.find(x => x.id === 'reuse');
  assert.equal(f.sev, 'media'); assert.equal(f.cost, 30); assert.equal(f.conf, 'media');
  assert.match(f.text, /^Según el servidor/); assert.match(f.fp, /sin confirmar/);
  // claves distintas en la «misma» dirección: imposible, no se afirma nada y se avisa
  r = analyze(base({}, [pkA, pkB]));
  assert.equal(r.doubt, 'keys'); assert.ok(!r.findings.some(x => x.id === 'reuse'));
  assert.match(doubtText(r.doubt), /claves distintas/);
  // importes que no cuadran con la comisión del servidor
  r = analyze(base({ fee: 999 }));
  assert.equal(r.doubt, 'sum'); assert.ok(!r.findings.some(x => x.id === 'reuse'));
  // un PSBT (no lo sirvió nadie): sin «según el servidor», aunque no esté en un bloque
  const psbt = base({ served: undefined, status: undefined, fee: 999 }, [null, null]);
  r = analyze(psbt);
  assert.equal(r.doubt, null); assert.equal(r.findings.find(x => x.id === 'reuse').sev, 'alta');
  // faltan entradas
  r = analyze(TX([I(400000), { value: 0, txid: 'ab'.repeat(32), vout: 1, sequence: 0xffffffff }], [O(250000), O(149000)], { served: true }));
  assert.equal(r.doubt, 'missing');
  // con la reutilización de entrada, «Qué cambiaría» propone direcciones distintas
  const w = whatIf(base());
  assert.ok(w.some(x => x.key === 'distinct' && x.to > x.from));
});

test('la muestra de calibración: lo que se guardó cuadra con el código, el percentil y los casos', () => {
  assert.equal(CAL.muestra.n, 6637); assert.equal(CAL.muestra.n, SAMPLE.n);
  assert.deepEqual(CAL.notas, SAMPLE.hist);                                     // src/privacy-sample.js salió de la misma pasada
  assert.equal(CAL.formas.payjoin.length, 0);                                    // regla estrecha: 0 de 212 2×2 limpias
  assert.equal(CAL.reglasSueltas['2x2 limpias'], 212);
  assert.equal(CAL.reglasSueltas['2x2 con una salida mayor que toda entrada'], 107);      // la regla suelta, descartada
  assert.equal(CAL.formas.pqsb.length, 0); assert.equal(CAL.reglasSueltas['entradas con OP_CODESEPARATOR'], 0);
  assert.equal(CAL.formas.stonewall.length, 2); assert.equal(CAL.formas['stonewall-like'].length, 0);
  assert.equal(CAL.formas.match.length, 15);
  assert.deepEqual(CAL.dudosos, {});
  // las de la muestra que están en los casos dan lo mismo que en la pasada completa
  for (const { tx: raw } of CASES.filter(c => c.block >= CAL.muestra.from && c.block <= CAL.muestra.to)) {
    const tx = normFullTx(raw), r = analyze(tx);
    assert.equal(CAL.formas.stonewall.includes(raw.txid), r.type.id === 'stonewall', raw.txid);
    assert.equal(CAL.formas.match.includes(raw.txid), r.findings.some(f => f.id === 'match'), raw.txid);
  }
  // la escala: Buena ≥ 80, Media ≥ 50, Débil < 50; la mitad de la muestra reutiliza (lo dice «Más detalles»)
  const reuse = CAL.hallazgos['reuse (alta)'] / CAL.muestra.n;
  assert.ok(reuse > 0.45 && reuse < 0.55, String(reuse));
});

test('en inglés, el «por qué» de la nota y las frases nuevas salen traducidas', async () => {
  await setLang('en');
  try {
    const r = analyze(caso('d4e5f6'));
    assert.equal(weighText(r), 'address reuse (−55) and inputs merged (−20).');
    assert.equal(r.type.label, 'Stonewall (or Stonewall x2)');
    assert.match(r.pros[0], /^Stonewall shape/);
    const p = analyze(caso('ec6e77'));
    assert.equal(p.type.label, 'Possible experimental post-quantum signature (PQSB)');
  } finally { await setLang('es'); }
});
