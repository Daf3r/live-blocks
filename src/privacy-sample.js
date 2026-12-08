// Referencia para el percentil de la nota de privacidad: cuántas txs reales sacaron cada nota.
// Generado con tests/tools/calibrate.mjs (no editar a mano). Es una muestra de 3 bloques: sirve
// para situar una nota, no para decir cuánta privacidad «hay» en Bitcoin.
export const SAMPLE = {
  n: 6637,              // txs no coinbase con todas sus entradas
  from: 978704, to: 978706,   // bloques
  date: '2026-12',      // cuándo se tomó
  hist: [115, 9, 24, 114, 6, 35, 105, 965, 1946, 12, 4, 10, 105, 14, 327, 117, 63, 619, 2047],   // cuántas sacaron 5, 10, …, 95
};
// Percentil «a medias»: las que sacaron menos, más la mitad de las que sacaron lo mismo (0-100).
export function percentile(score, s = SAMPLE) {
  const k = Math.round(score / 5) - 1;
  if (!(k >= 0 && k < s.hist.length) || !s.n) return null;
  const below = s.hist.slice(0, k).reduce((a, b) => a + b, 0);
  return Math.round(100 * (below + s.hist[k] / 2) / s.n);
}
