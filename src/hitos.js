// Hitos: qué tiene de especial un bloque, dicho en una línea sobria. Sale de su altura (puro
// protocolo) y de comparar sus cifras con los bloques recientes que la página ya tiene: no pide
// nada, no guarda nada. Los «récords» son honestos: solo entre los últimos N que hay en memoria.
import { nf, fix, fmtRate, HALVING, subsidy } from './format.js';

const num = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const RETARGET = 2016, MIN_RECENT = 8, CLEAR = 1.25;      // un récord cuenta si supera al segundo por un 25 %

// meta: el bloque. recent: los bloques recientes (él incluido, si está). → textos, el primero el más notable.
export function milestones(meta, recent = []) {
  const h = meta?.height, out = [];
  if (!Number.isInteger(h) || h <= 0 || meta.stale) return out;
  const left = (Math.floor(h / HALVING) + 1) * HALVING - h;
  if (h % HALVING === 0) out.push(`Halving: desde este bloque el subsidio es ${fix(subsidy(h) / 1e8, 4).replace(/0+$/, '').replace(/,$/, '')} ₿`);
  else if (left === 1) out.push('Falta 1 bloque para el halving');
  else if (left === 10 || left === 100 || left === 1000) out.push(`Faltan ${nf.format(left)} bloques para el halving`);
  if (h % RETARGET === 0) out.push('Ajuste de dificultad: aquí empieza un periodo nuevo');
  if (h % 1000 === 0 && h % HALVING) out.push(`Altura redonda: #${nf.format(h)}`);
  if (num(meta.tx_count) === 1) out.push('Bloque vacío: solo la coinbase');
  // récords entre los recientes: el que más fees recoge o, si no, el más caro
  const pool = recent.filter(b => b && !b.stale);
  if (pool.length >= MIN_RECENT && pool.some(b => b.id === meta.id)) {
    const best = get => { const mine = get(meta); if (mine == null || mine <= 0) return false; return pool.every(b => b.id === meta.id || (get(b) != null && mine >= get(b) * CLEAR)); };
    if (best(b => num(b.extras?.totalFees))) out.push(`El que más fees recoge de los últimos ${pool.length} bloques`);
    else if (best(b => num(b.extras?.medianFee))) out.push(`El más caro de los últimos ${pool.length} bloques (mediana ~${fmtRate(meta.extras.medianFee)} sat/vB)`);
  }
  return out;
}
