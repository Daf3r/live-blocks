// Exhibición para monitores. Solo cifras públicas de la cadena que ya está
// en memoria. No hay red, temporizadores ni copias de los mosaicos.
import { T } from './i18n.js';
import { nf, fix, fmtRate } from './format.js';
import { epochs, pace } from './calc.js';

// La punta va primero. Si faltan bloques al reconectar, cortar en el primer
// hueco: no contar un intervalo de varias alturas como si fuera uno solo.
export function facts(chain) {
  const tip = chain[0];
  const era = epochs(tip?.height);
  if (!era || tip.stale || tip.height >= 1e8) return [];
  const blocks = [];
  for (const b of chain.slice(0, 6)) {
    if (b.stale || b.height !== tip.height - blocks.length) break;
    blocks.push(b);
  }
  const n = blocks.length, items = [];
  if (n > 1 && blocks.every(b => Number.isInteger(b.tx_count) && b.tx_count > 0 && b.tx_count <= 1e6)) {
    const sum = blocks.reduce((total, b) => total + b.tx_count, 0);
    items.push([T`Últimos ${n} bloques`, T`${nf.format(sum)} txs`]);
  }
  const median = tip.extras?.medianFee;
  if (Number.isFinite(median) && median >= 0 && median <= 1e6) {
    items.push([T`Mediana · #${nf.format(tip.height)}`, fmtRate(median) + ' sat/vB']);
  }
  const times = blocks.map(b => b.timestamp);
  const rate = times.every(t => Number.isFinite(t) && t > 0) && pace(times);
  if (rate && rate.avg >= 3 && rate.avg <= 86400) {
    items.push([T`Ritmo · ${n} bloques`, T`${fix(rate.avg / 60, 1)} min/bloque`]);
  }
  const left = era.halvLeft;
  items.push([T`Próximo halving`, nf.format(left) + (left === 1 ? T` bloque` : T` bloques`)]);
  return items;
}

// El reloj de la cabecera llama cada segundo. El rótulo cambia cada medio
// minuto o al cambiar de bloque. Un bloque nuevo no reinicia el turno.
export function context(box, setText, start = performance.now()) {
  let last, slot;
  return (chain, now = performance.now()) => {
    const turn = Math.floor((now - start) / 30000);
    if (slot === turn && last === chain[0]) return;
    slot = turn;
    last = chain[0];
    const items = facts(chain);
    const [label, value] = items.length ? items[turn % items.length] : [T`Últimos bloques`, '—'];
    setText(box.firstElementChild, label);
    setText(box.lastElementChild, value);
  };
}
