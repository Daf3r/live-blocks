// Hitos: qué tiene de especial un bloque, dicho en una línea sobria. Sale de su altura (puro
// protocolo) y de comparar sus cifras con los bloques recientes que la página ya tiene: no pide
// nada, no guarda nada. Los «récords» son honestos: solo entre los últimos N que hay en memoria.
import { nf, fix, trim0, fmtRate, HALVING, subsidy } from './format.js';
import { T } from './i18n.js';

const num = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const RETARGET = 2016, MIN_RECENT = 8, CLEAR = 1.25;      // un récord cuenta si supera al segundo por un 25 %

// meta: el bloque. recent: los bloques recientes (él incluido, si está). → textos, el primero el más notable.
export function milestones(meta, recent = []) {
  const h = meta?.height, out = [];
  if (!Number.isInteger(h) || h <= 0 || meta.stale) return out;
  const left = (Math.floor(h / HALVING) + 1) * HALVING - h;
  if (h % HALVING === 0) out.push(T`Halving: desde este bloque el subsidio es ${trim0(fix(subsidy(h) / 1e8, 4))} ₿`);
  else if (left === 1) out.push(T`Falta 1 bloque para el halving`);
  else if (left === 10 || left === 100 || left === 1000) out.push(T`Faltan ${nf.format(left)} bloques para el halving`);
  if (h % RETARGET === 0) out.push(T`Ajuste de dificultad: aquí empieza un periodo nuevo`);
  if (h % 1000 === 0 && h % HALVING) out.push(T`Altura redonda: #${nf.format(h)}`);
  if (num(meta.tx_count) === 1) out.push(T`Bloque vacío: solo la coinbase`);
  // récords entre los recientes: el que más fees recoge o, si no, el más caro
  const pool = recent.filter(b => b && !b.stale);
  if (pool.length >= MIN_RECENT && pool.some(b => b.id === meta.id)) {
    const best = get => { const mine = get(meta); if (mine == null || mine <= 0) return false; return pool.every(b => b.id === meta.id || (get(b) != null && mine >= get(b) * CLEAR)); };
    if (best(b => num(b.extras?.totalFees))) out.push(T`El que más fees recoge de los últimos ${pool.length} bloques`);
    else if (best(b => num(b.extras?.medianFee))) out.push(T`El más caro de los últimos ${pool.length} bloques (mediana ~${fmtRate(meta.extras.medianFee)} sat/vB)`);
  }
  return out;
}

// Bloque fuera de lo corriente al llegar en vivo: casi vacío (< 35 % del peso máximo), muy lento
// (> 60 min desde el anterior) o muy rápido (< 60 s). → { kind, pct, gap } o null. Uno por bloque:
// casi vacío gana a lento, y lento a rápido. Nunca con el bloque del arranque (live = false), en la
// demo, en un reorg o sin el bloque justo anterior. Los tiempos son los que declaran los bloques.
export const ODD = { low: 35, slow: 3600, fast: 60 };
export function oddBlock(b, prev, { live = true, demo = false } = {}) {
  if (!live || demo || !b || b.stale || b.reorg || !Number.isInteger(b.height)) return null;
  const pct = num(b.weight) != null && b.weight > 0 ? Math.min(100, b.weight / 4e4) : null;
  const near = prev && !prev.stale && prev.height === b.height - 1 && num(prev.timestamp) && num(b.timestamp);
  const gap = near ? b.timestamp - prev.timestamp : null;                   // puede salir negativo: la hora la pone el minero
  if (pct != null && pct < ODD.low) return { kind: 'vacio', pct, gap };
  if (gap != null && gap > ODD.slow) return { kind: 'lento', pct, gap };
  if (gap != null && gap >= 0 && gap < ODD.fast) return { kind: 'rapido', pct, gap };
  return null;
}
// La frase (14 palabras o menos, sin dramatizar): qué ha pasado y por qué es normal.
export function oddText(o) {
  if (!o) return '';
  if (o.kind === 'vacio') return T`Bloque casi vacío (${o.pct < 1 ? '<1' : Math.round(o.pct)} % lleno): a veces el minero incluye pocas txs.`;
  if (o.kind === 'lento') return T`${Math.round(o.gap / 60)} min desde el bloque anterior. Es normal: minar es cuestión de azar.`;
  return T`${Math.round(o.gap)} s tras el bloque anterior. Es azar: la media son 10 min.`;
}
