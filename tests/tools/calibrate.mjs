// Calibración del panel «Privacidad» con txs reales. No se publica (tests/ está en .assetsignore).
//   node tests/tools/calibrate.mjs <carpeta> [--sample] [--json <fichero>]
// <carpeta> tiene las respuestas de /api/block/:hash/txs/:inicio (ficheros «altura-inicio.json», una
// lista de txs Esplora cada uno) y, en <carpeta>/full/, las txs pedidas una a una (/api/tx/:txid) cuando
// la página traía entradas sin prevout. Las txs se cuentan una vez (por txid) y se dejan fuera las
// coinbase y las que sigan sin prevout. Con --sample escribe src/privacy-sample.js (la referencia del
// percentil). Con --json escribe un resumen (recuentos y los txids de cada forma detectada) como el de
// tests/fixtures/calibracion-formas.json, que los tests comparan con lo que detecta el código.
// Cómo se descargó la muestra de diciembre de 2026: docs/analisis-de-cadena.md, sección 9.
import fs from 'node:fs';
import { normFullTx } from '../../src/api.js';
import { analyze } from '../../src/privacy.js';
import { classify } from '../../src/txtype.js';

const dir = process.argv[2];
if (!dir || !fs.existsSync(dir)) { console.error('uso: node tests/tools/calibrate.mjs <carpeta> [--sample] [--json <fichero>]'); process.exit(2); }
const txs = new Map();
let lo = Infinity, hi = 0;
for (const f of fs.readdirSync(dir).filter(f => /^\d+-\d+\.json$/.test(f))) {
  const h = +f.split('-')[0]; lo = Math.min(lo, h); hi = Math.max(hi, h);
  for (const t of JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'))) txs.set(t.txid, t);
}
for (const id of txs.keys()) { const p = `${dir}/full/${id}.json`; if (fs.existsSync(p)) txs.set(id, JSON.parse(fs.readFileSync(p, 'utf8'))); }

const scores = new Map(), labels = new Map(), finds = new Map(), types = new Map(), ex = new Map(), doubts = new Map();
const inc = (m, k) => m.set(k, (m.get(k) || 0) + 1);
// las formas nuevas (txtype.js): cuántas salen y cuáles, y las reglas «sueltas» que se descartaron,
// para que se vea de dónde sale cada tasa de falsos positivos
const shapes = { stonewall: [], 'stonewall-like': [], payjoin: [], match: [], pqsb: [] };
const loose = { '2x2 limpias': 0, '2x2 con una salida mayor que toda entrada': 0, '4 salidas con un par igual (≥ 5.000 sats)': 0, 'entradas con OP_CODESEPARATOR': 0 };
let n = 0, coinbase = 0, lazy = 0, slow = 0;
for (const raw of txs.values()) {
  if (raw.vin.some(i => i.is_coinbase)) { coinbase++; continue; }
  if (raw.vin.some(i => !i.prevout)) { lazy++; continue; }
  const t0 = performance.now();
  const tx = normFullTx(raw), r = analyze(tx), c = classify(tx);
  if (performance.now() - t0 > 50) slow++;
  n++;
  inc(scores, r.score); inc(labels, r.label); inc(types, c.id + ' · ' + c.conf);
  if (r.doubt) inc(doubts, r.doubt);
  if (!ex.has(c.id)) ex.set(c.id, raw.txid);
  for (const f of r.findings) inc(finds, f.id + (f.id === 'change' || f.id === 'reuse' ? ' (' + f.sev + ')' : ''));
  if (shapes[c.id]) shapes[c.id].push(raw.txid);
  if (r.findings.some(f => f.id === 'match')) shapes.match.push(raw.txid);
  // reglas sueltas
  const keys = new Set(tx.vin.map(i => i.address || i.script)), pay = tx.vout.filter(o => o.value > 0 && o.type !== 'op_return');
  if (tx.vin.length === 2 && tx.vout.length === 2 && keys.size === 2 && pay.length === 2 && !pay.some(o => keys.has(o.address || o.script)) && pay[0].address !== pay[1].address) {
    loose['2x2 limpias']++;
    if (pay.some(o => o.value > tx.vin[0].value && o.value > tx.vin[1].value)) loose['2x2 con una salida mayor que toda entrada']++;
  }
  if (tx.vout.length === 4 && tx.vin.length >= 2) { const c2 = new Map(); for (const o of tx.vout) c2.set(o.value, (c2.get(o.value) || 0) + 1); if ([...c2].some(([v, k]) => k === 2 && v >= 5000) && ![...c2.values()].some(k => k > 2)) loose['4 salidas con un par igual (≥ 5.000 sats)']++; }
  for (const i of raw.vin) if (/OP_CODESEPARATOR/.test((i.inner_witnessscript_asm || '') + (i.inner_redeemscript_asm || '') + (i.prevout?.scriptpubkey_asm || ''))) loose['entradas con OP_CODESEPARATOR']++;
}
const pct = v => (100 * v / n).toFixed(1).padStart(5) + ' %';
const show = (title, m) => { console.log('\n' + title); for (const [k, v] of [...m].sort((a, b) => b[1] - a[1])) console.log('  ' + String(k).padEnd(34) + String(v).padStart(6) + pct(v)); };
console.log(`${n} txs (bloques ${lo} a ${hi}); fuera: ${coinbase} coinbase, ${lazy} sin prevout; más de 50 ms: ${slow}`);
show('Etiqueta', labels);
show('Hallazgos (sobre todas las txs)', finds);
show('Tipo (txtype.js)', types);
show('Datos dudosos', doubts);
console.log('\nFormas nuevas:'); for (const [k, l] of Object.entries(shapes)) console.log('  ' + k.padEnd(16) + String(l.length).padStart(5) + '  ' + l.slice(0, 4).join(' '));
console.log('\nReglas sueltas (descartadas o de referencia):'); for (const [k, v] of Object.entries(loose)) console.log('  ' + k.padEnd(46) + String(v).padStart(6));
console.log('\nEjemplo de cada tipo:'); for (const [k, v] of ex) console.log('  ' + k.padEnd(14) + v);
const hist = Array.from({ length: 19 }, (_, k) => scores.get(5 * (k + 1)) || 0);
console.log('\nNota (5…95):', hist.join(' '));
const at = process.argv.indexOf('--json');
if (at > 0 && process.argv[at + 1]) {
  const out = { muestra: { n, from: lo, to: hi, coinbase, sinPrevout: lazy }, etiquetas: Object.fromEntries(labels), hallazgos: Object.fromEntries(finds),
    dudosos: Object.fromEntries(doubts), reglasSueltas: loose, formas: Object.fromEntries(Object.entries(shapes).map(([k, l]) => [k, l.sort()])), notas: hist };
  fs.writeFileSync(process.argv[at + 1], JSON.stringify(out, null, 1) + '\n');
  console.log('escrito', process.argv[at + 1]);
}
if (process.argv.includes('--sample')) {
  const out = new URL('../../src/privacy-sample.js', import.meta.url);
  fs.writeFileSync(out, `// Referencia para el percentil de la nota de privacidad: cuántas txs reales sacaron cada nota.
// Generado con tests/tools/calibrate.mjs (no editar a mano). Es una muestra de ${hi - lo + 1} bloques: sirve
// para situar una nota, no para decir cuánta privacidad «hay» en Bitcoin.
export const SAMPLE = {
  n: ${n},              // txs no coinbase con todas sus entradas
  from: ${lo}, to: ${hi},   // bloques
  date: '2026-12',      // cuándo se tomó
  hist: [${hist.join(', ')}],   // cuántas sacaron 5, 10, …, 95
};
// Percentil «a medias»: las que sacaron menos, más la mitad de las que sacaron lo mismo (0-100).
export function percentile(score, s = SAMPLE) {
  const k = Math.round(score / 5) - 1;
  if (!(k >= 0 && k < s.hist.length) || !s.n) return null;
  const below = s.hist.slice(0, k).reduce((a, b) => a + b, 0);
  return Math.round(100 * (below + s.hist[k] / 2) / s.n);
}
`);
  console.log('escrito', out.pathname);
}
