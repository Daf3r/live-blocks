// Calibración del panel «Privacidad» con txs reales. No se publica (tests/ está en .assetsignore).
//   node tests/tools/calibrate.mjs <carpeta> [--sample]
// <carpeta> tiene las respuestas de /api/block/:hash/txs/:inicio (ficheros «altura-inicio.json», una
// lista de txs Esplora cada uno) y, en <carpeta>/full/, las txs pedidas una a una (/api/tx/:txid) cuando
// la página traía entradas sin prevout. Las txs se cuentan una vez (por txid) y se dejan fuera las
// coinbase y las que sigan sin prevout. Con --sample escribe src/privacy-sample.js (la referencia del
// percentil). Cómo se descargó la muestra de diciembre de 2026: docs/analisis-de-cadena.md, sección 9.
import fs from 'node:fs';
import { normFullTx } from '../../src/api.js';
import { analyze } from '../../src/privacy.js';
import { classify } from '../../src/txtype.js';

const dir = process.argv[2];
if (!dir || !fs.existsSync(dir)) { console.error('uso: node tests/tools/calibrate.mjs <carpeta> [--sample]'); process.exit(2); }
const txs = new Map();
let lo = Infinity, hi = 0;
for (const f of fs.readdirSync(dir).filter(f => /^\d+-\d+\.json$/.test(f))) {
  const h = +f.split('-')[0]; lo = Math.min(lo, h); hi = Math.max(hi, h);
  for (const t of JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'))) txs.set(t.txid, t);
}
for (const id of txs.keys()) { const p = `${dir}/full/${id}.json`; if (fs.existsSync(p)) txs.set(id, JSON.parse(fs.readFileSync(p, 'utf8'))); }

const scores = new Map(), labels = new Map(), finds = new Map(), types = new Map(), ex = new Map();
const inc = (m, k) => m.set(k, (m.get(k) || 0) + 1);
let n = 0, coinbase = 0, lazy = 0;
for (const raw of txs.values()) {
  if (raw.vin.some(i => i.is_coinbase)) { coinbase++; continue; }
  if (raw.vin.some(i => !i.prevout)) { lazy++; continue; }
  const tx = normFullTx(raw), r = analyze(tx), c = classify(tx);
  n++;
  inc(scores, r.score); inc(labels, r.label); inc(types, c.id + ' · ' + c.conf);
  if (!ex.has(c.id)) ex.set(c.id, raw.txid);
  for (const f of r.findings) inc(finds, f.id + (f.id === 'change' ? ' (' + f.sev + ')' : ''));
}
const pct = v => (100 * v / n).toFixed(1).padStart(5) + ' %';
const show = (title, m) => { console.log('\n' + title); for (const [k, v] of [...m].sort((a, b) => b[1] - a[1])) console.log('  ' + String(k).padEnd(34) + String(v).padStart(6) + pct(v)); };
console.log(`${n} txs (bloques ${lo} a ${hi}); fuera: ${coinbase} coinbase, ${lazy} sin prevout`);
show('Etiqueta', labels);
show('Hallazgos (sobre todas las txs)', finds);
show('Tipo (txtype.js)', types);
console.log('\nEjemplo de cada tipo:'); for (const [k, v] of ex) console.log('  ' + k.padEnd(14) + v);
const hist = Array.from({ length: 19 }, (_, k) => scores.get(5 * (k + 1)) || 0);
console.log('\nNota (5…95):', hist.join(' '));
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
