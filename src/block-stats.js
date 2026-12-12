// Las columnas cuentan transacciones, no vbytes. Separar los datos del dibujo impide
// que la coinbase y las piezas de relleno acaben en una cifra o clasificación.
import { KINDS } from './flags.js';

const valid = n => Number.isFinite(n) && n >= 0;
export function blockStats(ordered) {
  const txs = Array.isArray(ordered) ? ordered.slice(1) : [];
  const data = txs.filter(t => t && !t.unknown && valid(t.rate) && valid(t.vsize) && t.vsize > 0);
  const marked = data.filter(t => valid(t.flags));
  const marks = KINDS.filter(k => k.group === 'flag').map(kind => ({
    kind, count: marked.reduce((n,t) => n + Number(kind.test(t)), 0),
  }));
  // Desplazar la escala por décadas en mercados muy tranquilos o muy caros.
  let low = 0, high = 0;
  for (const t of data) { if (t.rate < 1) low++; if (t.rate >= 20) high++; }
  const scale = low > data.length / 2 ? .1 : high > data.length / 2 ? 10 : 1;
  const edges = [0,1,2,3,5,10,20].map(n => Math.round(n * scale * 10) / 10);
  const bands = edges.map((from,i) => ({ from, to: edges[i+1] ?? Infinity, count: 0 }));
  const index = t => bands.findIndex(b => t.rate < b.to);
  for (const t of data) bands[index(t)].count++;
  // Mantener solo las tres mayores de cada grupo en una pasada sin reordenar la maqueta.
  function largest(filter) {
    const top = [], tag = typeof filter === 'string' && marks.find(m => m.kind.k === filter)?.kind;
    let n = 0;
    for (const t of data) {
      if (typeof filter === 'number' && index(t) !== filter) continue;
      if (typeof filter === 'string' && !tag?.test(t)) continue;
      n++;
      const p = top.findIndex(other => other.vsize < t.vsize);
      if (p < 0 && top.length === 3) continue;
      top.splice(p < 0 ? top.length : p, 0, t);
      if (top.length > 3) top.pop();
    }
    return { n, top };
  }
  return { total: txs.length, known: data.length, marked: marked.length, marks, bands, largest };
}
