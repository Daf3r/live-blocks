// «¿Cuándo me conviene enviar?»: las cuentas, puras (sin DOM ni red), para tests/besthour.test.mjs.
//
// La materia prima es el histórico de fees de los bloques que da el servidor mempool
// (/api/v1/mining/blocks/fee-rates/1m): un punto cada ~30 min con la mediana de fee (sat/vB) de los
// bloques minados en ese rato (`avgFee_50`), su hora media (`timestamp`) y su altura media. Con eso:
//   · cada punto cae en una casilla día de la semana × hora (en UTC o en la zona que se pida, con sus
//     cambios de hora), y cada casilla, cada hora y cada día resumen sus puntos en una cifra típica;
//   · un resumen en palabras (las horas y, con dos semanas o más, el día más baratos), la mejor
//     ventana de las próximas 24 h según ese patrón y cómo está la fee de ahora frente a lo habitual.
// El servidor da esas medianas redondeadas a enteros (CAST … AS INT). Si todas lo son, la cifra
// típica es la mediana de datos agrupados: cada entero k vale por el tramo [k − ½, k + ½) (el 0, por
// [0, ½)) y la mediana se interpola dentro del tramo; así 0, 0, 1, 1, 1, 2 da ≈ 0,83 y no un 1 a secas,
// y las horas se pueden ordenar aunque casi todas «valgan» 1 o 2. Con cifras con decimales, la
// mediana de siempre.

export const PERIODS = { '4w': 28 * 86400, '1w': 7 * 86400 };
export const WINDOW = 3;                 // horas de una ventana (la del resumen y la de las próximas 24 h)
export const MIN_DAYS = 3;               // con menos días de datos no hay patrón que contar
export const MIN_CELLS = 24;             // …ni con menos casillas con algún dato
export const WEEKDAY_DAYS = 13;          // para hablar de días hacen falta dos de cada uno (casi 2 semanas)
const MAX_PTS = 5000, MAX_FEE = 1e5;
const HOUR_GAIN = 0.1, DAY_GAIN = 0.12, WEEKEND_GAIN = 0.08, NEXT_GAIN = 0.08, PEAK_OVER = 0.1;

// Respuesta del servidor → { pts: [{ t, v, h }] de más antiguo a más nuevo, quantized } o null.
// Nada se da por bueno: lo que no es un número razonable se descarta y la lista se acota.
export function parseFeeRates(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const r of raw.length > MAX_PTS ? raw.slice(-MAX_PTS) : raw) {
    if (!r || typeof r !== 'object') continue;
    const t = num(r.timestamp), v = num(r.avgFee_50), h = num(r.avgHeight);
    if (!(t > 1.2e9 && t < 4e9) || !(v >= 0 && v <= MAX_FEE)) continue;
    out.push({ t: Math.round(t), v, h: Number.isInteger(h) && h >= 0 ? h : null });
  }
  if (!out.length) return null;
  out.sort((a, b) => a.t - b.t);
  const pts = out.filter((p, i) => !i || p.t !== out[i - 1].t);         // un mismo instante, una vez
  return { pts, quantized: pts.every(p => Number.isInteger(p.v)) };
}
const num = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? +v : NaN);

// ---------- hora y día en una zona ----------
// zone: 'UTC', una zona IANA ('Europe/Madrid') o undefined para la del sistema. Una zona que el
// navegador no conoce se trata como UTC (y zoneOk lo dice). Lunes = 0 … domingo = 6.
const WD = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }, fmts = new Map();
function fmtFor(zone) {
  if (!fmts.has(zone)) {
    let f = null;
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }); } catch { /* zona desconocida */ }
    fmts.set(zone, f);
  }
  return fmts.get(zone);
}
const isUtcZone = z => z === 'UTC' || z === 'Etc/UTC';
export const zoneOk = zone => (zone === undefined || isUtcZone(zone) || !!fmtFor(zone) ? zone : 'UTC');
// { day, hour, minute, ymd } de un instante (segundos) en esa zona; ymd = año·10000 + mes·100 + día
export function partsAt(t, zone) {
  if (isUtcZone(zone) || (zone !== undefined && !fmtFor(zone))) {
    const d = new Date(t * 1000);
    return { day: (d.getUTCDay() + 6) % 7, hour: d.getUTCHours(), minute: d.getUTCMinutes(), ymd: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate() };
  }
  const p = {};
  for (const x of fmtFor(zone).formatToParts(new Date(t * 1000))) p[x.type] = x.value;
  return { day: WD[p.weekday], hour: +p.hour % 24, minute: +p.minute, ymd: +p.year * 10000 + +p.month * 100 + +p.day };
}

// ---------- la cifra típica de un grupo de medianas ----------
export function typical(values, quantized = false) {
  const a = (values || []).filter(v => Number.isFinite(v) && v >= 0).sort((x, y) => x - y), n = a.length;
  if (!n) return null;
  if (!quantized) return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  const half = n / 2;
  for (let i = 0, before = 0; i < n;) {
    let j = i; while (j < n && a[j] === a[i]) j++;
    const k = a[i], f = j - i;
    if (before + f >= half) { const lo = Math.max(0, k - 0.5), hi = k + 0.5; return lo + (half - before) / f * (hi - lo); }
    before += f; i = j;
  }
  return a[n - 1];                                                        // (no se llega: half ≤ n)
}

// ---------- el mapa: día × hora ----------
// data: lo de parseFeeRates · now: segundos (fin del periodo) · period: '4w' | '1w'.
// Devuelve las 168 casillas (índice día·24 + hora; null sin datos) y los resúmenes por hora, por día y
// del periodo entero ({ v, n }), cuántos puntos, el tramo de tiempo que cubren, cuántos días son,
// los bloques aproximados (por las alturas) y cuántas casillas tienen datos.
export function aggregate(data, { zone, now, period = '4w' } = {}) {
  if (!data || !Array.isArray(data.pts)) return null;
  const all = data.pts, last = all.length ? all[all.length - 1].t : 0;
  const end = Number.isFinite(now) ? now : last, from = end - (PERIODS[period] || PERIODS['4w']);
  const pts = all.filter(p => p.t > from && p.t <= end + 7200);          // (la hora de un bloque puede ir algo adelantada)
  const cv = Array.from({ length: 168 }, () => []), hv = Array.from({ length: 24 }, () => []), dv = Array.from({ length: 7 }, () => []);
  for (const p of pts) {
    const { day, hour } = partsAt(p.t, zone);
    cv[day * 24 + hour].push(p.v); hv[hour].push(p.v); dv[day].push(p.v);
  }
  const q = !!data.quantized, stat = vs => (vs.length ? { v: typical(vs, q), n: vs.length } : null);
  const hs = pts.map(p => p.h).filter(h => h != null);
  const t0 = pts.length ? pts[0].t : null, t1 = pts.length ? pts[pts.length - 1].t : null;
  const cells = cv.map(stat);
  return {
    cells, hours: hv.map(stat), wdays: dv.map(stat), all: stat(pts.map(p => p.v)),
    n: pts.length, from: t0, to: t1, spanDays: pts.length ? (t1 - t0) / 86400 : 0, age: pts.length && Number.isFinite(now) ? Math.max(0, now - t1) : null,
    blocks: hs.length >= 2 ? Math.max(...hs) - Math.min(...hs) + 1 : null,
    filled: cells.filter(Boolean).length, quantized: q, period: PERIODS[period] ? period : '4w', zone,
  };
}
// 'ok' (hay patrón que contar), 'thin' (algo hay, pero poco) o 'none' (nada en el periodo)
export function sufficiency(agg) {
  if (!agg || !agg.n) return 'none';
  return agg.spanDays < MIN_DAYS || agg.filled < MIN_CELLS ? 'thin' : 'ok';
}
// Bloques que hay detrás de una casilla (aproximado: los del periodo repartidos por punto)
export const blocksIn = (agg, n) => (agg?.blocks && agg.n ? Math.max(1, Math.round(n * agg.blocks / agg.n)) : null);

// La racha de `len` valores seguidos con la media más baja (circular: puede pasar de 23 a 0). Una
// racha con un hueco (null) no cuenta. A igualdad, la primera. → { start, mean } o null.
export function bestRun(values, len, circular = false) {
  const n = values?.length || 0;
  if (!n || len < 1 || len > n) return null;
  let best = null;
  for (let s = 0, stop = circular ? n : n - len + 1; s < stop; s++) {
    let sum = 0, ok = true;
    for (let k = 0; k < len && ok; k++) { const v = values[(s + k) % n]; if (v == null || !Number.isFinite(v)) ok = false; else sum += v; }
    if (ok && (!best || sum / len < best.mean - 1e-9)) best = { start: s, mean: sum / len };
  }
  return best;
}

// Resumen del patrón, o null si no hay bastante. Todo frente a la cifra típica del periodo (base):
//   hours: la ventana de WINDOW horas más barata (strong si lo es al menos un 10 %)
//   peak:  la más cara (solo si lo es al menos un 10 %)
//   day:   el día más barato, si lo es al menos un 12 % y hay dos semanas de datos; weekend si los
//          dos más baratos son sábado y domingo y el segundo también baja al menos un 8 %
export function patternSummary(agg, len = WINDOW) {
  if (sufficiency(agg) !== 'ok' || !(agg.all?.v > 0)) return null;
  const base = agg.all.v, gain = v => 1 - v / base, hv = agg.hours.map(s => s?.v ?? null);
  const b = bestRun(hv, len, true), w = bestRun(hv.map(v => (v == null ? null : -v)), len, true);
  const hours = b ? { start: b.start, end: (b.start + len) % 24, v: b.mean, saving: gain(b.mean), strong: gain(b.mean) >= HOUR_GAIN } : null;
  const peak = w && -w.mean / base - 1 >= PEAK_OVER ? { start: w.start, end: (w.start + len) % 24, v: -w.mean, over: -w.mean / base - 1 } : null;
  let day = null;
  const days = agg.spanDays >= WEEKDAY_DAYS;
  if (days) {
    const dv = agg.wdays.map(s => s?.v ?? null), order = [0, 1, 2, 3, 4, 5, 6].filter(d => dv[d] != null).sort((x, y) => dv[x] - dv[y] || x - y);
    const [d0, d1] = order;
    if (d0 != null && gain(dv[d0]) >= DAY_GAIN) {
      const weekend = d1 != null && Math.min(d0, d1) === 5 && Math.max(d0, d1) === 6 && gain(dv[d1]) >= WEEKEND_GAIN;
      day = { d: d0, v: dv[d0], saving: gain(dv[d0]), weekend, sat: dv[5], sun: dv[6] };
    }
  }
  return { base, hours, peak, day, days, flat: !hours?.strong && !day };
}

// La mejor ventana de las próximas 24 h según el patrón: 24 franjas horarias desde la hora en curso
// (en la zona pedida, con sus cambios de hora), cada una con la cifra de su casilla (o, si esa casilla
// está vacía, la de su hora en todo el periodo). → { start, end (segundos), k (horas desde ahora),
// startHour, endHour, v, mean, saving, nowIn, today, slots } o null.
export function nextWindow(agg, now, zone, len = WINDOW) {
  if (sufficiency(agg) !== 'ok' || !Number.isFinite(now)) return null;
  const s = Math.floor(now), p0 = partsAt(s, zone), h0 = s - p0.minute * 60 - (s % 60), slots = [];
  for (let k = 0; k < 24; k++) {
    const t = h0 + k * 3600, p = partsAt(t, zone), c = agg.cells[p.day * 24 + p.hour];
    slots.push({ t, day: p.day, hour: p.hour, ymd: p.ymd, v: c ? c.v : agg.hours[p.hour]?.v ?? null, own: !!c });
  }
  const b = bestRun(slots.map(x => x.v), len);
  if (!b) return null;
  const vs = slots.map(x => x.v).filter(v => v != null), mean = vs.reduce((a, v) => a + v, 0) / vs.length, first = slots[b.start];
  return { start: first.t, end: first.t + len * 3600, k: b.start, startHour: first.hour, endHour: partsAt(first.t + len * 3600, zone).hour,
    v: b.mean, mean, saving: mean > 0 ? 1 - b.mean / mean : 0, clear: mean > 0 && 1 - b.mean / mean >= NEXT_GAIN,
    nowIn: b.start === 0, today: first.ymd === p0.ymd, slots };
}

// La fee de ahora (próximo bloque) frente a lo habitual a esta hora: 'mas', 'menos' o 'igual'. Hace
// falta un 30 % de diferencia y más que la resolución del dato (½ sat/vB si viene redondeado).
export function nowVsTypical(fee, agg, now, zone) {
  if (!(fee > 0) || !Number.isFinite(now) || sufficiency(agg) !== 'ok') return null;
  const p = partsAt(Math.floor(now), zone), c = agg.cells[p.day * 24 + p.hour], typ = c ? c.v : agg.hours[p.hour]?.v;
  if (typ == null) return null;
  const tol = agg.quantized ? 0.5 : 0.2;
  const verdict = fee > typ * 1.3 && fee - typ > tol ? 'mas' : fee * 1.3 < typ && typ - fee > tol ? 'menos' : 'igual';
  return { fee, typ, verdict, day: p.day, hour: p.hour };
}

// ---------- color ----------
// Tramo de la escala del mapa (logarítmica): de la casilla más barata al percentil 95 (un pico suelto
// no aplasta el resto) y como poco ×2 entre extremos, para que un mapa plano se vea plano.
export function colorRange(agg) {
  const vs = (agg?.cells || []).filter(Boolean).map(c => Math.max(0.05, c.v)).sort((a, b) => a - b);
  if (!vs.length) return null;
  let lo = vs[0], hi = vs[Math.min(vs.length - 1, Math.ceil(vs.length * 0.95) - 1)];
  if (hi / lo < 2) { const g = Math.sqrt(hi * lo); lo = g / Math.SQRT2; hi = g * Math.SQRT2; }
  return { lo, hi };
}
export const posIn = (v, r) => (!r || !(v > 0) || v <= r.lo ? 0 : v >= r.hi ? 1 : Math.log(v / r.lo) / Math.log(r.hi / r.lo));
// Un punto 0..1 del degradado de fees de la app (los tramos de color.js: [[posición, '#rrggbb'], …]) → [r, g, b]
export function rampAt(stops, t) {
  if (!Array.isArray(stops) || !stops.length) return null;
  const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  let i = 0;
  while (i < stops.length - 2 && x > stops[i + 1][0]) i++;
  const [p0, c0] = stops[i], [p1, c1] = stops[Math.min(i + 1, stops.length - 1)];
  const f = p1 > p0 ? Math.max(0, Math.min(1, (x - p0) / (p1 - p0))) : 0, a = hex(c0), b = hex(c1);
  return [0, 1, 2].map(k => Math.round(a[k] + (b[k] - a[k]) * f));
}
const hex = h => [1, 3, 5].map(i => parseInt(String(h).slice(i, i + 2), 16) || 0);
