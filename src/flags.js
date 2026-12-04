import { T } from './i18n.js';
// Marcas de una tx tal como las manda el servidor (mempool, campo «flags» de la plantilla del próximo
// bloque y del resumen de cada bloque): un número con un bit por rasgo. Pasan de 2^32, así que se leen
// dividiendo, no con operadores de bits. Puro (sin DOM ni red): tests/flags.test.mjs.
export const FLAG = { rbf: 1, cpfpParent: 65536, cpfpChild: 131072, replacement: 262144, opReturn: 16777216 };
export const hasFlag = (flags, bit) => Number.isFinite(flags) && flags >= 0 && Math.floor(flags / bit) % 2 === 1;

// Los rasgos que se pueden resaltar en la escena. `test(e, now)`: e = { flags, time }, now en segundos.
const older = secs => (e, now) => Number.isFinite(e.time) && e.time > 0 && now - e.time >= secs;
export const KINDS = [
  { k: 'rbf', label: 'RBF', group: 'flag', get tip() { return T`Señalan que pueden sustituirse por otra versión con más fee`; }, test: e => hasFlag(e.flags, FLAG.rbf) },
  { k: 'cpfp', label: 'CPFP', group: 'flag', get tip() { return T`Van en familia: una hija paga para arrastrar a su madre (o son esa madre)`; }, test: e => hasFlag(e.flags, FLAG.cpfpParent) || hasFlag(e.flags, FLAG.cpfpChild) },
  { k: 'opret', label: 'OP_RETURN', group: 'flag', get tip() { return T`Llevan una salida de datos, que no se puede gastar`; }, test: e => hasFlag(e.flags, FLAG.opReturn) },
  { k: 'h1', label: '+1 h', group: 'age', get tip() { return T`Vistas por el servidor hace más de una hora`; }, test: older(3600) },
  { k: 'h6', label: '+6 h', group: 'age', get tip() { return T`Vistas por el servidor hace más de seis horas`; }, test: older(21600) },
  { k: 'd1', get label() { return T`+1 día`; }, group: 'age', get tip() { return T`Vistas por el servidor hace más de un día`; }, test: older(86400) },
];
export const kindOf = k => KINDS.find(x => x.k === k) || null;

// Para el tooltip: los rasgos de una tx, en corto. [] si no tiene o el servidor no los manda.
export function flagTags(flags) {
  const out = [];
  if (hasFlag(flags, FLAG.rbf)) out.push('RBF');
  if (hasFlag(flags, FLAG.replacement)) out.push(T`sustituye a otra`);
  if (hasFlag(flags, FLAG.cpfpChild)) out.push(T`CPFP hija`); else if (hasFlag(flags, FLAG.cpfpParent)) out.push(T`CPFP madre`);
  if (hasFlag(flags, FLAG.opReturn)) out.push('OP_RETURN');
  return out;
}

// Pico de entrada: ¿lo que entra ahora (vB/s) dobla la media reciente? `samples` = [{ t (ms), v (vB/s) }]
// de los últimos minutos. Hace falta historia (≥ `minSpan` ms y 20 muestras) para no avisar
// al arrancar, y que la media no sea casi cero. Devuelve { ratio, avg } o null.
export function inflowSpike(samples, now, { win = 600000, minSpan = 240000, factor = 2, floor = 200 } = {}) {
  const s = (samples || []).filter(x => x && Number.isFinite(x.v) && x.v >= 0 && now - x.t <= win && now - x.t >= 0);
  if (s.length < 20 || now - s.reduce((m, x) => Math.min(m, x.t), now) < minSpan) return null;
  const recent = s.filter(x => now - x.t <= 30000), past = s.filter(x => now - x.t > 30000);
  if (recent.length < 2 || past.length < 10) return null;
  const mean = a => a.reduce((n, x) => n + x.v, 0) / a.length;
  const avg = mean(past), cur = mean(recent);
  if (!(avg >= floor) || cur < avg * factor) return null;
  return { ratio: cur / avg, avg, cur };
}

// Cuántas txs de un bloque llevan OP_RETURN, sin contar la coinbase (la suya es el compromiso de
// SegWit, que va en casi todos los bloques). `txs`: las del bloque, la coinbase primero.
// null si el servidor no manda marcas (ninguna tx trae `flags`): entonces no se dice nada.
export function opReturnShare(txs) {
  if (!Array.isArray(txs) || txs.length < 2) return null;
  let n = 0, known = 0;
  for (let i = 1; i < txs.length; i++) { const f = txs[i]?.flags; if (Number.isFinite(f) && f >= 0) { known++; if (hasFlag(f, FLAG.opReturn)) n++; } }
  return known ? { n, total: known, pct: n / known * 100 } : null;
}
