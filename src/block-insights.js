// Cifras del informe. No se usan el tamaño de relleno del mosaico ni el reloj
// del visitante. La primera transacción es la coinbase, creada en el bloque.
import { normBlock, TXID } from './api.js';

const validTime = t => Number.isFinite(t) && t > 0 && t <= 0xffffffff;
const linked = (b, prev) => prev && !prev.stale && prev.height === b.height - 1 &&
  (b.previousblockhash == null || b.previousblockhash === prev.id);

export function blockInterval(b, prev) {
  if (b.stale || !linked(b, prev) || !validTime(b.timestamp) || !validTime(prev.timestamp)) return null;
  // La hora la pone el minero. La diferencia puede ser cero o incluso negativa.
  return Math.round(b.timestamp - prev.timestamp);
}

export function observations(b, txs) {
  if (!Array.isArray(txs) || txs.length < 2) return null;
  const n = txs.length - 1, top = [];
  let known = 0, older = 0, total = 0, sizes = 0;
  for (let i = 1; i <= n; i++) {
    const t = txs[i];
    if (!t || t.unknown) continue;
    if (validTime(b.timestamp) && validTime(t.time) && t.time <= b.timestamp) {
      known++;
      if (b.timestamp - t.time > 3600) older++;
    }
    const size = t.vsize;
    if (!(Number.isFinite(size) && size > 0 && size <= 1e6)) continue;
    sizes++; total += size;
    // Solo las diez mayores. No cambiar el orden de la maqueta.
    if (top.length < 10 || size > top[0]) {
      if (top.length === 10) top.shift();
      top.push(size); top.sort((a, b) => a - b);
    }
  }
  // Si falta un tamaño, tampoco sabemos cuáles son las diez mayores.
  const space = sizes === n ? { count: top.length, sum: top.reduce((a,b) => a+b, 0), total } : null;
  return { n, known, older, space };
}

const WINDOW = 144;
export const windowSize = b => Number.isSafeInteger(b.height) && b.height > 0 && b.height < 1e8 && !b.stale
  ? Math.min(WINDOW, b.height) : 0;

// Mediana de las mismas alturas para cada columna. Los extremos deben superar
// estrictamente al 95 % de los 144 anteriores. Los empates no cuentan y una
// serie incompleta no se extrapola. Comparamos la ocupación a una décima de punto.
const metrics = {
  count: b => Number.isInteger(b.tx_count) && b.tx_count > 0 && b.tx_count <= 30000 ? b.tx_count : null,
  full: b => Number.isFinite(b.weight) && b.weight > 0 && b.weight <= 4e6 ? Math.round(b.weight / 4000) / 10 : null,
  rate: b => {
    const n = b.extras?.medianFee;
    return Number.isFinite(n) && n >= 0 && n <= 21e14 ? n : null;
  },
};

export function compareHistory(b, prev) {
  if (!prev.length || prev.length !== windowSize(b) || prev.some((p,i) => !linked(prev[i-1] || b,p))) return [];
  const rows = [];
  for (const [key, get] of Object.entries(metrics)) {
    const value = get(b), values = prev.map(get);
    if (value == null || values.includes(null)) continue;
    values.sort((a,b) => a-b);
    const mid = values.length / 2, median = (values[Math.floor(mid)] + values[Math.ceil(mid)-1]) / 2;
    const lower = values.filter(v => v < value).length, higher = values.filter(v => v > value).length;
    const rank = lower > higher ? lower : -higher;
    const unusual = values.length === WINDOW && Math.abs(rank) >= WINDOW * .95 ? rank : 0;
    rows.push({ key, value, median, unusual });
  }
  return rows;
}

// Las consultas solo parten del botón del informe. Conservar únicamente cifras
// y enlaces de cadena. No incorporar el histórico al carrusel ni a lb.last.
export function blockHistory(src) {
  const cache = new Map();
  let generation;
  function previous(b, recent) {
    if (generation !== src?.gen) { generation = src?.gen; cache.clear(); }
    const out = [], ids = new Set([b.id]);
    for (let tip = b; out.length < windowSize(b);) {
      const p = recent.find(x => linked(tip,x)) || cache.get(tip.height-1);
      if (!linked(tip,p) || ids.has(p.id)) break;
      out.push(p); ids.add(p.id); tip = p;
    }
    return out;
  }

  function remember(p) {
    if (typeof p.id !== 'string' || !TXID.test(p.id) ||
        (p.previousblockhash != null && (typeof p.previousblockhash !== 'string' || !TXID.test(p.previousblockhash)))) return;
    const { id, height, timestamp, tx_count, weight, previousblockhash } = p;
    cache.delete(height);
    cache.set(height, { id, height, timestamp, tx_count, weight, previousblockhash, extras:{ medianFee:p.extras?.medianFee } });
    if (cache.size > WINDOW*2) cache.delete(cache.keys().next().value);
  }

  async function load(b, recent, signal, progress) {
    const base = src.http, gen = src.gen, target = windowSize(b);
    let list = previous(b, recent);
    // La tira puede desplazarse mientras la persona lee este mismo informe.
    for (const p of list) remember(p);
    // La ruta suele devolver 15 bloques por página. Tope también para nodos
    // que devuelven listas cortas. Sin carreras con otro servidor ni reintentos.
    for (let page = 0; list.length < target && page < 15; page++) {
      if (signal.aborted || gen !== src.gen) return false;
      const height = b.height - list.length - 1;
      const raw = await src.json('/api/v1/blocks/' + height, 8000, 'json', 200000, base, signal, null, 'history');
      if (signal.aborted || gen !== src.gen || !Array.isArray(raw)) return false;
      for (const item of raw.slice(0,60)) {
        const p = normBlock(item);
        if (p && p.height <= height && p.height >= b.height-target) remember(p);
      }
      const next = previous(b, recent);
      if (next.length <= list.length) return false;
      list = next; progress(list.length);
    }
    return list.length === target;
  }

  return { previous, load };
}
