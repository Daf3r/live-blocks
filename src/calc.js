// Cálculos puros de «datos de un vistazo»: sin DOM ni red, para poder probarlos (tests/calc.test.mjs).

// Tramos de fee (sat/vB) del histórico del servidor (/api/v1/statistics): vsizes[i] son los vB que
// pagan desde BOUNDS[i] hasta el siguiente. Los servidores recientes añaden delante el tramo «< 1».
const BOUNDS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 40, 50, 60, 70, 80, 90, 100, 125, 150, 175, 200, 250, 300, 350, 400, 500, 600, 700, 800, 900, 1000, 1200, 1400, 1600, 1800, 2000];

// La fee desde la que se entraba en el próximo bloque (1 MvB empezando por lo que más paga), con la
// resolución de los tramos: 0 significa «por debajo de 1 sat/vB» (o que cabía todo). null si no hay dato.
export function cutFromVsizes(vsizes) {
  if (!Array.isArray(vsizes) || vsizes.length < BOUNDS.length || vsizes.length > BOUNDS.length + 1) return null;
  const lo = vsizes.length === BOUNDS.length ? BOUNDS : [0, ...BOUNDS];
  let acc = 0;
  for (let i = vsizes.length - 1; i >= 0; i--) {
    const v = +vsizes[i];
    if (!Number.isFinite(v) || v < 0) return null;
    acc += v;
    if (acc >= 1e6) return lo[i];
  }
  return 0;
}

// ¿Está barato? Dónde cae `now` entre los valores de `series`: qué parte del tiempo estuvo más barato
// (lt), igual (eq) o más caro (gt), y un veredicto prudente ('barato', 'normal', 'caro' o, si casi todo
// el periodo estuvo igual que ahora, 'estable'). null con menos de 12 muestras.
export function cheapness(series, now) {
  const s = (series || []).filter(Number.isFinite);
  if (s.length < 12 || !Number.isFinite(now)) return null;
  let lt = 0, eq = 0;
  for (const v of s) { if (v < now) lt++; else if (v === now) eq++; }
  lt /= s.length; eq /= s.length;
  return { lt, eq, gt: Math.max(0, 1 - lt - eq), pos: lt + eq / 2, verdict: eq > 0.8 ? 'estable' : lt <= 0.25 ? 'barato' : lt >= 0.6 ? 'caro' : 'normal' };      // casi siempre igual: ni barato ni caro
}

// Ritmo de los últimos bloques: marcas de tiempo (s) en cualquier orden → nº de intervalos, media en
// segundos y «suerte» (600 s ÷ media: > 1 es más rápido de lo esperado). null con menos de 3 bloques.
export function pace(timestamps) {
  const t = (timestamps || []).filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (t.length < 3) return null;
  const avg = (t[t.length - 1] - t[0]) / (t.length - 1);
  return avg > 0 ? { n: t.length - 1, avg, luck: 600 / avg } : null;
}

// Época de dificultad (2.016 bloques) y de halving (210.000) a una altura dada.
export function epochs(height) {
  if (!Number.isInteger(height) || height < 0) return null;
  const d = height % 2016, h = height % 210000;
  return { diffDone: d, diffLeft: 2016 - d, diffPct: d / 2016, halvDone: h, halvLeft: 210000 - h, halvPct: h / 210000 };
}

// Cambio de dificultad estimado (en %) si los bloques de la época salen de media cada avgMs milisegundos.
// El protocolo lo acota entre ÷4 y ×4.
export function retargetChange(avgMs) {
  if (!(avgMs > 0)) return null;
  return (Math.min(4, Math.max(0.25, 600000 / avgMs)) - 1) * 100;
}

// CPFP: lo que debería pagar una hija de childVsize vB para que el paquete (padre + hija) llegue a
// `target` sat/vB. parent = { fee (sats), vsize (vB) } del padre o de todo lo que aún espera con él.
// Devuelve { fee, rate } de la hija, o null si el padre ya llega o faltan datos.
export function cpfpChild(parent, target, childVsize = 140) {
  const f = +parent?.fee, v = +parent?.vsize;
  if (!(f >= 0) || !(v > 0) || !(target > 0) || !(childVsize > 0)) return null;
  if (f / v >= target) return null;
  const fee = Math.ceil(target * (v + childVsize) - f);
  return { fee, rate: fee / childVsize };
}

// Color estable por pool: el nombre → un índice 0–7 (FNV-1a), siempre el mismo para el mismo pool.
export function poolIndex(name, n = 8) {
  let h = 0x811c9dc5;
  for (const ch of String(name || '').toLowerCase()) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193); }
  return (h >>> 0) % n;
}

// «Quién mina»: reparto de bloques por pool a partir de /api/v1/mining/pools/24h ({ pools: [{ name,
// blockCount }] }). Devuelve { total, rows: [{ name, n, pct }] } con los `top` primeros y, si hay más,
// una fila final { other: true, pools } que suma el resto; null si la respuesta no tiene esa forma.
// Los nombres se recortan y los números se acotan: nada del servidor pasa sin mirar.
export function poolShare(raw, top = 5) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.pools)) return null;
  const seen = new Map();
  for (const p of raw.pools.slice(0, 200)) {
    const name = typeof p?.name === 'string' ? p.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 28) : '';
    const n = Math.floor(+p?.blockCount);
    if (!name || !(n > 0) || n > 1000) continue;
    seen.set(name, (seen.get(name) || 0) + n);
  }
  const all = [...seen].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1));
  const total = all.reduce((a, r) => a + r.n, 0);
  if (!all.length || total < 6 || total > 1000) return null;          // con menos de 6 bloques no hay reparto que enseñar
  const rows = all.length > top + 1 ? all.slice(0, top) : all;        // «otros» nunca agrupa a uno solo
  const rest = all.slice(rows.length), rn = rest.reduce((a, r) => a + r.n, 0);
  if (rn) rows.push({ name: '', other: true, pools: rest.length, n: rn });
  for (const r of rows) r.pct = r.n / total * 100;
  return { total, rows };
}
