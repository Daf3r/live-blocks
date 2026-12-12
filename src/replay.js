// «Ver cómo se llenó»: el plan de la repetición de un bloque. Puro (sin DOM ni red): tests/replay.test.mjs.
// Con las horas de primera vista que da el resumen del bloque (`time`, lo que tardó cada tx en
// llegar a ESE servidor), las txs entran en ese orden, ~30 veces más deprisa o con pausas abreviadas. Si las horas no son de
// fiar (faltan, o casi todas valen lo mismo: un servidor recién arrancado las ve llegar de golpe),
// entran por fee, de más a menos, y se dice.
//   txs: las del bloque, la coinbase primero.
//   → { mode: 'time' | 'fee', order: índices de txs en orden de entrada, at: cuándo entra cada uno (0–1,
//       creciente, alineado con order), secs: lo que dura la repetición, span: segundos reales que cubre (solo 'time') }
const SPEED = 30, WINDOW = 1200;                    // ×30 · como mucho los últimos 20 min antes del bloque: lo anterior ya estaba esperando
export function replayPlan(txs) {
  const n = Array.isArray(txs) ? txs.length : 0;
  if (n < 2) return null;
  const rest = []; for (let i = 1; i < n; i++) rest.push(i);
  const time = i => { const t = txs[i]?.time; return Number.isFinite(t) && t > 0 ? t : null; };
  const timed = rest.filter(i => time(i) != null).map(time).sort((a, b) => a - b);
  const q = f => timed[Math.min(timed.length - 1, Math.floor(f * timed.length))];
  const reliable = rest.length >= 20 && timed.length >= rest.length * 0.9 && q(0.95) - q(0.05) >= 30 && new Set(timed).size >= Math.max(5, rest.length * 0.02);
  const at = new Float64Array(n), order = new Int32Array(n);
  if (reliable) {
    const end = timed[timed.length - 1], start = Math.max(timed[0], end - WINDOW), span = Math.max(1, end - start), HEAD = 0.04;
    rest.sort((a, b) => (time(a) ?? start) - (time(b) ?? start) || a - b);
    const early = rest.filter(i => (time(i) ?? start) <= start).length;      // las que ya esperaban: entran seguidas, al principio
    rest.forEach((i, k) => { order[k] = i; const t = time(i) ?? start; at[k] = t <= start ? HEAD * (k + 1) / (early + 1) : HEAD + (1 - HEAD) * 0.995 * (t - start) / span; });
    order[n - 1] = 0; at[n - 1] = 1;                // la coinbase la pone el minero al final
    const secs = Math.max(6, Math.min(40, span / SPEED));
    // Acortar las esperas solo en la reconstrucción, sin invertir llegadas ni
    // modificar el reloj de la grabación observada.
    const compact = at.some((t,i) => i >= early && i < n-1 && (t-at[i-1])*secs > 2);
    if (!compact) return { mode:'time', order, at, secs, span };
    let last = HEAD, elapsed = 0;
    for (let i=early; i<n-1; i++) {
      const original = at[i];
      elapsed += Math.min(.65,(original-last)*secs);
      at[i] = elapsed;
      last = original;
    }
    const duration = Math.min(secs,Math.max(6,elapsed/(.995-HEAD)));
    // Reservar el 60 % del tiempo para ver las piezas, incluso cuando miles
    // ya esperaban al inicio. El resto sigue los intervalos del servidor.
    const first = early >= 200 ? 0 : early;
    const offset = first ? HEAD : 0;
    for (let i=first; i<n-1; i++) {
      const clock = i < early ? at[i] : HEAD + (.995-HEAD)*at[i]/elapsed;
      const pace = offset + (.995-offset)*(i-first+1)/(n-1-first);
      at[i] = .4*clock + .6*pace;
    }
    return {mode:'time',order,at,secs:duration,span,compact,head:offset || at[early-1]};
  }
  const rate = i => (Number.isFinite(txs[i]?.rate) ? txs[i].rate : 0);
  rest.sort((a, b) => rate(b) - rate(a) || a - b);
  rest.forEach((i, k) => { order[k] = i; at[k] = 0.995 * (k + 1) / rest.length; });
  order[n - 1] = 0; at[n - 1] = 1;
  return { mode: 'fee', order, at, secs: 12, span: 0 };
}
// cuántas han entrado ya con el avance p (0–1): búsqueda binaria en `at`
export function shownAt(at, p) {
  let lo = 0, hi = at.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (at[m] <= p) lo = m + 1; else hi = m; }
  return lo;
}
