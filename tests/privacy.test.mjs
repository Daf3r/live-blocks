// Pruebas de src/privacy.js: casos sintéticos e invariantes. Sin dependencias:
//   node tests/privacy.test.mjs
// Sale con código 1 si algo falla. Los importes de cada caso están calculados a mano.
import { analyze, beyondTargets } from '../src/privacy.js';

let k = 0; const A = (t = 'v0_p2wpkh') => 'addr' + t.replace('_', '') + (k++);
const I = (value, type = 'v0_p2wpkh', address = A(type), sequence = 0xfffffffd) => ({ value, type, address, script: 's' + address, sequence, coinbase: false });
const O = (value, type = 'v0_p2wpkh', address = A(type)) => ({ value, type, address, script: 's' + address });
const T = (vin, vout, extra = {}) => ({ version: 2, locktime: 900000, vin, vout, nIn: vin.length, nOut: vout.length, ...extra });
const rep = I(500000);
const cases = [
  // un pago redondo delata el cambio: falla del 0,6 al 1,2 % (Möser y Narayanan 2022), así que vale
  // por dos pistas y basta para «probable» (antes de diciembre de 2026 solo daba «posible»)
  ['1 pago simple con importe redondo', T([I(1000000)], [O(300000), O(698765)]), r => r.grade === 'media' && r.findings.length === 1 && r.findings[0].id === 'change' && r.findings[0].sev === 'media' && /probable/.test(r.findings[0].text) && r.findings[0].clues.join() === 'round'],
  ['1b solo UIH1: posible, no probable', T([I(400000), I(350000)], [O(512345), O(231234)]), r => r.findings.some(f => f.id === 'change' && f.sev === 'baja' && f.clues.join() === 'uih1')],
  ['1c redondo contra UIH1: gana el redondo, solo como posible', T([I(400000), I(350000)], [O(300000), O(441234)]), r => r.findings.some(f => f.id === 'change' && f.sev === 'baja' && f.outs.join() === '1' && f.clues.join() === 'round' && f.against.join() === 'uih1')],
  ['2 consolidación', T(Array.from({ length: 12 }, (_, i) => I(100000 + i * 137)), [O(1200000 - 4321)]), r => r.grade === 'debil' && r.findings[0].id === 'join' && /Consolidación/.test(r.findings[0].text)],
  ['3 reutilización', T([rep], [O(123456), O(370000, rep.type, rep.address)]), r => r.grade === 'debil' && r.findings[0].id === 'reuse' && !r.findings.some(f => f.id === 'change')],
  ['4 scripts mezclados', T([I(900000)], [O(412345, 'p2pkh'), O(480123)]), r => r.findings.some(f => f.id === 'mixed') && !r.findings.some(f => f.id === 'change') && r.score === 90],
  ['5 whirlpool', T(Array.from({ length: 5 }, () => I(1000300)), Array.from({ length: 5 }, () => O(1000000))), r => r.coinjoin && r.label === 'Coinjoin probable' && !r.findings.some(f => f.id === 'join' || f.id === 'change') && r.grade === 'buena'],
  ['6 lote de pagos', T([I(50000000), I(42000000)], Array.from({ length: 30 }, (_, i) => O(1000000 + i * 77777))), r => !r.coinjoin && r.findings.length === 1 && r.findings[0].id === 'join'],
  ['7 wasabi-like', T(Array.from({ length: 20 }, (_, i) => I(10010000 + i * 3)), [...Array.from({ length: 20 }, () => O(10000000)), O(150000)]), r => r.coinjoin && !r.findings.some(f => f.id === 'join')],
  ['8 coinbase', T([{ coinbase: true, value: 0, type: '', address: '', script: '', sequence: 0xffffffff }], [O(312500000)]), r => r === null],
  ['9 versión 1, locktime 0 y nSequence final son demasiado comunes: no cuentan', T([I(700000, 'v0_p2wpkh', undefined, 0xffffffff)], [O(312345), O(385432)], { version: 1, locktime: 0 }), r => r.label === 'Sin indicios'],
  ['9b huella: nSequence distinto entre entradas', T([I(300000, 'v0_p2wpkh', undefined, 0xffffffff), I(400000)], [O(312345), O(385432)]), r => r.findings.some(f => f.id === 'wallet' && f.sev === 'baja')],
  ['10 UIH no cumplido', T([I(30000), I(80000)], [O(60123), O(49321)]), r => !r.findings.some(f => f.id === 'change') && r.findings.some(f => f.id === 'join')],
  ['11 cambio probable (redondo + UIH1)', T([I(400000), I(350000)], [O(700000), O(48211)]), r => r.findings.some(f => f.id === 'change' && /probable/.test(f.text) && /salida 2/.test(f.text))],
  ['12 sin indicios', T([I(700000)], [O(312345), O(385432)]), r => r.label === 'Sin indicios' && r.score === 95 && !r.findings.length],
  ['13 lote de 6 pagos iguales desde 1 entrada NO es coinjoin', T([I(7000000)], [...Array.from({ length: 6 }, () => O(1000000)), O(987654)]), r => !r.coinjoin],
  ['14 mismas entradas (5) y 5 pagos iguales desde 1 dirección NO es coinjoin', T(Array.from({ length: 5 }, () => I(1100000, 'v0_p2wpkh', 'misma')), Array.from({ length: 5 }, () => O(1000000))), r => !r.coinjoin && r.findings[0].id === 'reuse'],
  ['15 op_return + polvo', T([I(700000)], [O(312345), O(330), { value: 0, type: 'op_return', address: '', script: '6a' }]), r => r.findings.some(f => f.id === 'opreturn') && r.findings.some(f => f.id === 'dust')],
  ['16 sin prevouts', T([{ value: 0, type: '', address: '', script: '', sequence: 0xfffffffd, coinbase: false }, { value: 0, type: '', address: '', script: '', sequence: 0xfffffffd, coinbase: false }], [O(312345), O(385432)]), r => r && !r.findings.some(f => f.id === 'reuse' || f.id === 'change')],
  ['21 Taproot por script', T([{ ...I(700000, 'v1_p2tr'), tap: 'script' }], [O(312345, 'v1_p2tr'), O(385432, 'v1_p2tr')]), r => r.findings.length === 1 && r.findings[0].id === 'tapscript' && r.findings[0].ins.join() === '0' && r.grade === 'buena'],
  ['22 Taproot con la clave: nada', T([{ ...I(700000, 'v1_p2tr'), tap: 'key' }], [O(312345, 'v1_p2tr'), O(385432, 'v1_p2tr')]), r => r.label === 'Sin indicios'],
  ['23 orden BIP 69 con 3 entradas y 5 salidas', T(['1a', '2b', '3c'].map((x, i) => ({ ...I(400000 + i), txid: x.repeat(32), vout: 0 })), [O(100001), O(200002), O(250003), O(300004), O(349000)]), r => r.findings.some(f => f.id === 'wallet' && /BIP 69/.test(f.text))],
  ['24 el mismo orden con 2 entradas y 2 salidas no cuenta (sería azar 1 de cada 4)', T(['1a', '2b'].map((x, i) => ({ ...I(400000 + i), txid: x.repeat(32), vout: 0 })), [O(300004), O(499000)]), r => !r.findings.some(f => f.id === 'wallet')],
  ['17 lista incompleta', { ...T([I(1)], [O(1)]), nIn: 30000 }, r => r === null],
  ['18 nulo', null, r => r === null],
];

let bad = 0;
const check = (name, pass, extra = '') => { if (!pass) bad++; console.log(pass ? '✓' : '✗', name, extra); };
// cada hallazgo dice qué significa (y, si hay algo que hacer, qué)
{ const all = cases.flatMap(c => analyze(c[1])?.findings || []), ids = new Set(all.map(f => f.id));
  check(`cada hallazgo tiene su «qué significa» (${ids.size} tipos)`, all.length > 10 && all.every(f => typeof f.why === 'string' && f.why.length > 20 && typeof f.tip === 'string')); }
for (const [name, tx, ok] of cases) { const r = analyze(tx); check(name, !!ok(r), r ? `→ ${r.label} (${r.score}) [${r.findings.map(f => f.id).join(', ')}]` : '→ null'); }

// gasto posterior (/outspends ya cargado)
{
  const tx = T([I(900000)], [O(312345), O(285432), O(300000)]), X = 'f'.repeat(64), Y = 'e'.repeat(64);
  const co = sp => analyze(tx, { spends: sp }).findings.find(f => f.id === 'cospend');
  check('25 dos salidas gastadas en la misma tx: enlazadas', co([{ spent: true, txid: X }, { spent: false }, { spent: true, txid: X }])?.outs.join() === '0,2');
  check('26 gastadas en txs distintas: nada', !co([{ spent: true, txid: X }, { spent: true, txid: Y }, { spent: false }]));
  check('27 sin /outspends: nada', !analyze(tx).findings.some(f => f.id === 'cospend'));
  const cj = T(Array.from({ length: 5 }, () => I(1000300)), Array.from({ length: 5 }, () => O(1000000)));
  const r = analyze(cj, { spends: [{ spent: true, txid: X }, { spent: true, txid: X }, {}, {}, {}] });
  check('28 dos salidas de un coinjoin gastadas juntas: lo dice y baja la nota', r.coinjoin && r.score < 90 && /mezcla/.test(r.findings.find(f => f.id === 'cospend')?.text || ''));
}

// «Mirar más allá»: a quién se preguntaría y qué cambia con la respuesta
{
  const a1 = I(400000), a2 = I(300000), pay = O(650000), chg = O(41234), tx = T([a1, a2], [pay, chg]), r0 = analyze(tx);
  const t = beyondTargets(tx, r0);
  check('29 se pregunta por el cambio y las entradas, no por el pago', t.includes(chg.address) && t.includes(a1.address) && t.includes(a2.address) && !t.includes(pay.address), t.length);
  const many = T(Array.from({ length: 30 }, () => I(50000)), [O(1400000)]);
  check('30 nunca más de 6 direcciones', beyondTargets(many, analyze(many)).length === 6);
  const re = T([rep], [O(100000), O(399000, 'v0_p2wpkh', rep.address)]);
  check('31 si la reutilización ya se ve en la tx, no hay nada que preguntar', beyondTargets(re, analyze(re)).length === 0);
  check('32 direcciones raras no se preguntan', beyondTargets(T([I(5000, 'p2pk', '../x?y=1')], [O(4000)]), { findings: [] }).length === 0);
  const none = analyze(tx, { uses: new Map(t.map(a => [a, 1])) });
  check('33 respuesta sin reutilización: la nota no cambia', none.score === r0.score && !none.findings.some(f => f.id === 'reuse'));
  const hit = analyze(tx, { uses: new Map([[a1.address, 9], [chg.address, 1]]) }), f = hit.findings.find(x => x.id === 'reuse');
  check('34 una entrada ya usada: reutilización, señala esa entrada y baja la nota', !!f && f.ins.join() === '0' && !f.outs.length && hit.score < r0.score && hit.grade === 'debil', hit.score);
  check('35 sin respuesta (null) es lo mismo que no preguntar', JSON.stringify(analyze(tx, { uses: null })) === JSON.stringify(r0));
}

// invariantes, sobre los casos y sobre 2.000 txs al azar (semilla fija)
{
  let s = 7; const rnd = n => (s = (s * 1664525 + 1013904223) >>> 0) % n;
  const TYPES = ['v0_p2wpkh', 'v1_p2tr', 'p2pkh', 'p2sh', 'v0_p2wsh'], pool = Array.from({ length: 12 }, (_, i) => 'pool' + i);
  const amount = () => [1000000, 100000, 546, 330, 123456, 50000000, 10000][rnd(7)] + (rnd(3) ? rnd(99999) : 0);
  const txs = cases.map(c => c[1]);
  for (let n = 0; n < 2000; n++) {
    const type = TYPES[rnd(5)], same = rnd(4) === 0;
    const vin = Array.from({ length: 1 + rnd(rnd(5) ? 4 : 40) }, () => ({ ...I(amount(), same ? type : TYPES[rnd(5)], rnd(3) ? undefined : pool[rnd(12)], [0xfffffffd, 0xffffffff, 0xfffffffe][rnd(3)]), tap: [null, 'key', 'script'][rnd(3)], txid: String(rnd(9)).repeat(64), vout: rnd(4) }));
    const vout = Array.from({ length: 1 + rnd(rnd(5) ? 4 : 30) }, () => (rnd(12) ? O(rnd(6) ? amount() : 1000000, TYPES[rnd(5)], rnd(4) ? undefined : pool[rnd(12)]) : { value: 0, type: 'op_return', address: '', script: '6a' }));
    txs.push(T(vin, vout, { version: 1 + rnd(3), locktime: rnd(2) * 900000 }));
  }
  const LABELS = ['Buena', 'Media', 'Débil', 'Sin indicios', 'Coinjoin probable'], fail = new Set(); let seen = 0;
  for (const tx of txs) {
    const sp = tx && tx.vout ? tx.vout.map(() => ({ spent: rnd(2) === 1, txid: String(rnd(3)).repeat(64) })) : null;
    for (const r of [analyze(tx), analyze(tx, { spends: sp })]) {
      if (r === null) { if (tx && tx.vin?.length && !tx.vin.some(i => i.coinbase) && tx.nIn === tx.vin.length && tx.nOut === tx.vout.length) fail.add('null sin motivo'); continue; }
      seen++;
      if (!(r.score >= 5 && r.score <= 95 && r.score % 5 === 0)) fail.add('la nota sale de 5–95 o no es múltiplo de 5 (nunca 100)');
      if (!LABELS.includes(r.label)) fail.add('etiqueta desconocida');
      if ((r.grade === 'buena') !== (r.score >= 80) || (r.grade === 'debil') !== (r.score < 50)) fail.add('nota y grado no casan');
      if (r.findings.length > 5 || r.tips.length > 3) fail.add('más de 5 hallazgos o de 3 consejos');
      if (r.label === 'Sin indicios' && r.findings.length) fail.add('«Sin indicios» con hallazgos');
      if (r.coinjoin && r.findings.some(f => f.id === 'join' || f.id === 'change' || f.id === 'mixed')) fail.add('un coinjoin no apaga entradas unidas o cambio');
      if (r.coinjoin !== (r.label === 'Coinjoin probable')) fail.add('coinjoin sin su etiqueta');
      for (const f of r.findings) {
        if (!f.text || !f.why || !['alta', 'media', 'baja', 'info'].includes(f.sev)) fail.add('hallazgo sin texto, porqué o severidad: ' + f.id);
        if (f.ins.some(i => !(i >= 0 && i < tx.vin.length)) || f.outs.some(o => !(o >= 0 && o < tx.vout.length))) fail.add('índices fuera de la tx: ' + f.id);
      }
      if (r.tips.some(t => typeof t !== 'string' || !t)) fail.add('consejo vacío');
    }
  }
  check(`invariantes sobre ${seen} análisis`, fail.size === 0, [...fail].join(' · '));
  check('coinbase → null', analyze(T([{ coinbase: true, value: 0, type: '', address: '', script: '', sequence: 0xffffffff }], [O(312500000)])) === null);
  check('entrada mala → null', [undefined, null, {}, { vin: [], vout: [] }, 'x', 3].every(x => analyze(x) === null));
}

console.log(bad ? `\nFALLAN ${bad}` : '\ntodo bien');
process.exit(bad ? 1 : 0);
