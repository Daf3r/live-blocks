// Hitos: qué tiene de especial un bloque, dicho en una línea sobria. Sale de su altura (puro
// protocolo) y de comparar sus cifras con los bloques recientes que la página ya tiene: no pide
// nada, no guarda nada. Los «récords» son honestos: solo entre los últimos N que hay en memoria.
import { nf, fix, trim0, fmtRate, HALVING, subsidy } from './format.js';
import { T } from './i18n.js';

const num = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const RETARGET = 2016, MIN_RECENT = 8, CLEAR = 1.25;      // un récord cuenta si supera al segundo por un 25 %

// meta: el bloque. recent: los bloques recientes (él incluido, si está). → [{ k, text }], el primero el más notable.
// k: qué clase de hito es (ver RANK).
const RANK = ['halving', 'cuenta', 'ajuste', 'redonda', 'vacio', 'fees', 'caro'];
function listed(meta, recent = []) {
  const h = meta?.height, out = [], add = (k, text) => out.push({ k, text });
  if (!Number.isInteger(h) || h <= 0 || meta.stale) return out;
  const left = (Math.floor(h / HALVING) + 1) * HALVING - h;
  if (h % HALVING === 0) add('halving', T`Halving: desde este bloque el subsidio es ${trim0(fix(subsidy(h) / 1e8, 4))} ₿`);
  else if (left === 1) add('cuenta', T`Falta 1 bloque para el halving`);
  else if (left === 10 || left === 100 || left === 1000) add('cuenta', T`Faltan ${nf.format(left)} bloques para el halving`);
  if (h % RETARGET === 0) add('ajuste', T`Ajuste de dificultad: aquí empieza un periodo nuevo`);
  if (h % 1000 === 0 && h % HALVING) add('redonda', T`Altura redonda: #${nf.format(h)}`);
  if (num(meta.tx_count) === 1) add('vacio', T`Bloque vacío: solo la coinbase`);
  // récords entre los recientes: el que más fees recoge o, si no, el más caro
  const pool = recent.filter(b => b && !b.stale);
  if (pool.length >= MIN_RECENT && pool.some(b => b.id === meta.id)) {
    const best = get => { const mine = get(meta); if (mine == null || mine <= 0) return false; return pool.every(b => b.id === meta.id || (get(b) != null && mine >= get(b) * CLEAR)); };
    if (best(b => num(b.extras?.totalFees))) add('fees', T`El que más fees recoge de los últimos ${pool.length} bloques`);
    else if (best(b => num(b.extras?.medianFee))) add('caro', T`El más caro de los últimos ${pool.length} bloques (mediana ~${fmtRate(meta.extras.medianFee)} sat/vB)`);
  }
  return out;
}
// → textos, el primero el más notable.
export const milestones = (meta, recent = []) => listed(meta, recent).map(x => x.text);

// La nota de hito que toca al anunciar un bloque. `now`: el bloque que se anuncia (o null). `missed`: los que
// llegaron mientras no mirabas (escena en pausa, pestaña oculta) y se quedaron sin su nota. `recent`: los
// bloques en memoria. → { k, text, height, mine } o null. Gana el hito más notable; a igual clase, el del bloque
// que se anuncia y, si no, el más reciente. De los que se perdieron solo cuentan los que siguen en la cadena
// (un reorg los quita) y nunca una cuenta atrás («Faltan 10 bloques…»), que ya no sería verdad; van con su
// altura delante («#979.776 · Ajuste de dificultad…») para que se sepa de qué bloque se habla.
export function pickHito(now, missed = [], recent = []) {
  const all = [], seen = new Set(now ? [now.id] : []);
  for (const x of listed(now, recent)) all.push({ ...x, height: now.height, mine: true });
  for (const m of missed) {
    if (!m || seen.has(m.id) || !recent.some(b => b && b.id === m.id && !b.stale)) continue;
    seen.add(m.id);
    for (const x of listed(m, recent)) if (x.k !== 'cuenta') all.push({ ...x, height: m.height, mine: false });
  }
  if (!all.length) return null;
  all.sort((a, b) => RANK.indexOf(a.k) - RANK.indexOf(b.k) || b.mine - a.mine || b.height - a.height);
  const { k, text, height, mine } = all[0], tag = '#' + nf.format(height);
  return { k, text: mine || text.includes(tag) ? text : `${tag} · ${text}`, height, mine };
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

// Solo para el bloque recién anunciado. Los hitos pendientes mantienen su nota.
export function fanfare(b, h, odd) {
  if (b.reorg || b.stale || (h && !h.mine)) return null;
  const kind = h?.k === 'halving' ? 'halving' : h?.k === 'fees' || h?.k === 'caro' ? 'record'
    : odd || h?.k === 'vacio' || h?.k === 'ajuste' ? 'rare' : null;
  return kind && { kind, text:h?.text || oddText(odd) };
}
