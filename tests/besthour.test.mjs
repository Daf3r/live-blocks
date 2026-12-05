// Pruebas de src/besthour.js («¿Cuándo me conviene enviar?»): lectura de la respuesta, día y hora en
// cada zona (con cambios de hora), cifra típica de medianas redondeadas, el mapa, el resumen, la mejor
// ventana de las próximas 24 h, la fee de ahora frente a lo habitual y el color. Sin dependencias:
//   node --test tests/besthour.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseFeeRates, partsAt, zoneOk, typical, aggregate, sufficiency, blocksIn, bestRun, patternSummary,
  nextWindow, nowVsTypical, colorRange, posIn, rampAt, PERIODS, WINDOW, MIN_DAYS,
} from '../src/besthour.js';

const near = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) <= eps, msg || `${a} ≠ ${b}`);
const U = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) / 1000;      // segundos UTC
const MON = U(2026, 11, 2);                                                        // lunes 2-11-2026, 00:00 UTC

// Histórico sintético como lo da el servidor: un punto cada 30 min (al cuarto de hora) durante `days`
// días que acaban justo antes de `end`, con la fee que diga f(día UTC 0-6 con lunes = 0, hora UTC).
function synth(f, { days = 28, end = MON + 28 * 86400, step = 1800, h0 = 970000 } = {}) {
  const raw = [];
  for (let t = end - days * 86400 + 900, i = 0; t < end; t += step, i++) {
    const d = new Date(t * 1000);
    raw.push({ avgHeight: h0 + Math.round(i * step / 600), timestamp: t, avgFee_0: 0, avgFee_50: f((d.getUTCDay() + 6) % 7, d.getUTCHours(), i), avgFee_100: 500 });
  }
  return raw;
}
const END = MON + 28 * 86400;                    // lunes 30-11-2026 00:00 UTC: 4 semanas justas detrás
const cheapNight = (d, h) => (h >= 3 && h < 6 ? 1 : 4);           // barato de 03 a 06 UTC, todos los días
const agg = (raw, o = {}) => aggregate(parseFeeRates(raw), { zone: 'UTC', now: END, ...o });

// ---------- parseFeeRates ----------
test('parseFeeRates: lo que no es una lista, o no trae nada útil, es null', () => {
  for (const x of [null, undefined, 42, 'x', {}, { pts: [] }, [], [null], [{}], [{ timestamp: 'x', avgFee_50: 1 }]]) assert.equal(parseFeeRates(x), null, JSON.stringify(x));
});

test('parseFeeRates: descarta lo raro, ordena, quita repetidos y detecta si viene redondeado', () => {
  const t = U(2026, 12, 1, 10);
  const r = parseFeeRates([
    { timestamp: t + 1800, avgFee_50: 2, avgHeight: 10 },
    { timestamp: t, avgFee_50: 3, avgHeight: 9 },
    { timestamp: t, avgFee_50: 7 },                         // mismo instante: se queda uno
    { timestamp: String(t + 3600), avgFee_50: '4', avgHeight: 'x' },   // cifras en texto valen; la altura rara no
    { timestamp: t + 5400, avgFee_50: -1 },                 // negativa
    { timestamp: t + 5400, avgFee_50: 2e5 },                // absurda
    { timestamp: 12345, avgFee_50: 1 },                     // fecha imposible
    { timestamp: t * 1000, avgFee_50: 1 },                  // milisegundos: fuera
    { timestamp: t + 7200, avgFee_50: null },
    { timestamp: t + 7200, avgFee_50: '' },
    { timestamp: t + 7200, avgFee_50: true },
    'basura', 7, [t, 1],
  ]);
  assert.deepEqual(r.pts.map(p => p.t), [t, t + 1800, t + 3600]);
  assert.deepEqual(r.pts.map(p => p.v), [3, 2, 4]);
  assert.deepEqual(r.pts.map(p => p.h), [9, 10, null]);
  assert.equal(r.quantized, true);
  assert.equal(parseFeeRates([{ timestamp: t, avgFee_50: 1.5 }, { timestamp: t + 60, avgFee_50: 2 }]).quantized, false);
});

test('parseFeeRates: una respuesta enorme se acota a los 5.000 puntos más recientes', () => {
  const raw = Array.from({ length: 7000 }, (_, i) => ({ timestamp: U(2026, 1, 1) + i * 600, avgFee_50: i % 5 }));
  const r = parseFeeRates(raw);
  assert.equal(r.pts.length, 5000);
  assert.equal(r.pts[r.pts.length - 1].t, raw[6999].timestamp);
  assert.equal(r.pts[0].t, raw[2000].timestamp);
});

// ---------- día y hora en cada zona ----------
test('partsAt en UTC: lunes = 0 … domingo = 6, hora, minuto y fecha', () => {
  assert.deepEqual(partsAt(MON, 'UTC'), { day: 0, hour: 0, minute: 0, ymd: 20261102 });
  assert.deepEqual(partsAt(U(2026, 11, 8, 23, 59), 'UTC'), { day: 6, hour: 23, minute: 59, ymd: 20261108 });
  assert.deepEqual(partsAt(U(2026, 11, 9, 0, 0), 'Etc/UTC'), { day: 0, hour: 0, minute: 0, ymd: 20261109 });
});

test('partsAt con zona: verano e invierno en Madrid, Nueva York, medias horas (India) y cuartos (Nepal)', () => {
  assert.deepEqual(partsAt(U(2026, 7, 6, 22, 30), 'Europe/Madrid'), { day: 1, hour: 0, minute: 30, ymd: 20260707 });   // UTC+2: ya es martes
  assert.deepEqual(partsAt(U(2026, 12, 7, 23, 30), 'Europe/Madrid'), { day: 1, hour: 0, minute: 30, ymd: 20261208 });  // UTC+1
  assert.deepEqual(partsAt(U(2026, 12, 7, 3, 0), 'America/New_York'), { day: 6, hour: 22, minute: 0, ymd: 20261206 }); // UTC−5: aún domingo
  assert.deepEqual(partsAt(U(2026, 12, 7, 0, 0), 'Asia/Kolkata'), { day: 0, hour: 5, minute: 30, ymd: 20261207 });
  assert.deepEqual(partsAt(U(2026, 12, 7, 0, 0), 'Asia/Kathmandu'), { day: 0, hour: 5, minute: 45, ymd: 20261207 });
});

test('partsAt alrededor del cambio de hora de Madrid (29-3-2026: de 02:00 a 03:00)', () => {
  assert.equal(partsAt(U(2026, 3, 29, 0, 59), 'Europe/Madrid').hour, 1);
  assert.equal(partsAt(U(2026, 3, 29, 1, 0), 'Europe/Madrid').hour, 3);     // las 02:00 no existen ese día
  assert.equal(partsAt(U(2026, 10, 25, 0, 30), 'Europe/Madrid').hour, 2);   // en octubre las 02:00 se repiten
  assert.equal(partsAt(U(2026, 10, 25, 1, 30), 'Europe/Madrid').hour, 2);
});

test('partsAt: una zona que no existe se trata como UTC, y zoneOk lo dice', () => {
  assert.deepEqual(partsAt(U(2026, 12, 7, 13), 'Marte/Olympus'), partsAt(U(2026, 12, 7, 13), 'UTC'));
  assert.equal(zoneOk('Marte/Olympus'), 'UTC');
  assert.equal(zoneOk('Europe/Madrid'), 'Europe/Madrid');
  assert.equal(zoneOk('UTC'), 'UTC');
  assert.equal(zoneOk(undefined), undefined);
  const local = partsAt(MON), d = new Date(MON * 1000);      // sin zona: la del sistema
  assert.equal(local.hour, d.getHours()); assert.equal(local.day, (d.getDay() + 6) % 7);
});

// ---------- cifra típica ----------
test('typical sin redondeo: la mediana de siempre', () => {
  assert.equal(typical([]), null);
  assert.equal(typical(null), null);
  assert.equal(typical([5]), 5);
  assert.equal(typical([3, 1, 2]), 2);
  assert.equal(typical([4, 1, 3, 2]), 2.5);
  assert.equal(typical([1, NaN, -2, 3, Infinity]), 2);                      // lo que no vale, fuera
  assert.equal(typical([0.12, 0.13, 15.4]), 0.13);
});

test('typical con medianas redondeadas: mediana de datos agrupados, interpolada dentro del entero', () => {
  near(typical([0, 0, 1, 1, 1, 2], true), 0.5 + 1 / 3);
  assert.equal(typical([3], true), 3);
  assert.equal(typical([2, 2], true), 2);
  assert.equal(typical([1, 2], true), 1.5);
  assert.equal(typical([0], true), 0.25);                                     // el 0 es [0, ½): su mitad
  assert.equal(typical([0, 0, 0, 0], true), 0.25);
  assert.equal(typical([0, 1], true), 0.5);
  near(typical([1, 1, 1, 9], true), 0.5 + 2 / 3);                           // un pico suelto no la arrastra
  assert.ok(typical([0, 0, 0, 1], true) < 0.5, 'si más de la mitad es 0, queda por debajo de ½');
  // crece con los datos: añadir uno más caro nunca la baja
  const base = [1, 1, 2, 2, 2, 3, 5];
  for (const extra of [0, 1, 2, 3, 8, 40]) assert.ok(typical([...base, extra + 1], true) >= typical([...base, extra], true) - 1e-12);
  // con todo igual que en la mediana clásica cuando no hay empates
  assert.equal(typical([1, 2, 3], true), 2);
});

// ---------- el mapa ----------
test('aggregate: cada punto en su casilla día × hora, con su cifra típica y cuántos hay', () => {
  const A = agg(synth((d, h) => 1 + d * 100 + h));
  assert.equal(A.n, 28 * 48);
  assert.equal(A.filled, 168);
  for (const [d, h] of [[0, 0], [2, 13], [6, 23]]) {
    assert.equal(A.cells[d * 24 + h].n, 8, 'dos puntos por hora × 4 semanas');
    assert.equal(A.cells[d * 24 + h].v, 1 + d * 100 + h);
  }
  assert.equal(A.wdays[3].n, 4 * 48);
  assert.equal(A.hours[5].n, 28 * 2);
  near(A.spanDays, 28 - 1 / 48, 1e-9);
  assert.equal(A.blocks, Math.round((28 * 48 - 1) * 3) + 1);
  assert.equal(A.age, 900);
  assert.equal(A.quantized, true);
  assert.equal(sufficiency(A), 'ok');
});

test('aggregate en otra zona: el patrón se corre con la hora local (y el día cambia a medianoche)', () => {
  const raw = synth(cheapNight);
  const utc = agg(raw), ny = agg(raw, { zone: 'America/New_York' }), mad = agg(raw, { zone: 'Europe/Madrid' });
  assert.equal(utc.hours[4].v, 1);
  assert.equal(mad.hours[5].v, 1);                 // noviembre: UTC+1
  assert.equal(mad.hours[4].v, 1);
  assert.equal(ny.hours[23].v, 1);                 // UTC−5: 03:00 UTC son las 22:00
  assert.equal(ny.hours[3].v, 4);
  // las 00:00-04:59 UTC del lunes caen en domingo en Nueva York
  const days = d => [...Array(24).keys()].map(h => ny.cells[d * 24 + h]?.v ?? null);
  assert.deepEqual(days(6).slice(22, 24), [1, 1]);
});

test('aggregate: «1 semana» solo mira los últimos 7 días; «4 semanas», 28', () => {
  const raw = synth((d, h, i) => (i < 21 * 48 ? 9 : 2));               // las tres primeras semanas, caras
  const w1 = agg(raw, { period: '1w' }), w4 = agg(raw, { period: '4w' });
  assert.equal(w1.n, 7 * 48); assert.equal(w4.n, 28 * 48);
  assert.equal(w1.all.v, 2);
  assert.ok(w4.all.v > 8);
  assert.equal(w1.period, '1w'); assert.equal(aggregate(parseFeeRates(raw), { now: END, period: 'x' }).period, '4w');
  assert.equal(PERIODS['1w'] * 4, PERIODS['4w']);
});

test('aggregate: los huecos dejan casillas vacías (null) y los puntos fuera del periodo no cuentan', () => {
  const raw = synth(cheapNight).filter(p => { const d = new Date(p.timestamp * 1000); return !((d.getUTCDay() + 6) % 7 === 2 && d.getUTCHours() < 6); });   // sin miércoles de madrugada
  const old = { timestamp: END - 40 * 86400, avgFee_50: 999, avgHeight: 1 };
  const A = agg([old, ...raw]);
  for (let h = 0; h < 6; h++) assert.equal(A.cells[2 * 24 + h], null);
  assert.equal(A.filled, 168 - 6);
  assert.ok(A.all.v < 999 && A.blocks < 5000, 'el punto viejo no entra (ni en las alturas)');
  assert.equal(sufficiency(A), 'ok');
});

test('sufficiency: sin datos, pocos días o pocas casillas → none / thin', () => {
  assert.equal(sufficiency(null), 'none');
  assert.equal(sufficiency(agg(synth(cheapNight, { end: END - 60 * 86400 }))), 'none');       // nada en el periodo
  assert.equal(sufficiency(agg(synth(cheapNight, { days: 2 }))), 'thin');
  assert.equal(sufficiency(agg(synth(cheapNight, { days: MIN_DAYS + 0.1 }))), 'ok');
  assert.equal(sufficiency(agg(synth(cheapNight, { step: 86400 * 2 }))), 'thin');             // muchos días, casi ninguna casilla
  assert.equal(aggregate(null), null);
  assert.equal(aggregate({}), null);
});

test('blocksIn: bloques aproximados detrás de una casilla', () => {
  const A = agg(synth(cheapNight));
  assert.equal(blocksIn(A, 8), Math.round(8 * A.blocks / A.n));
  assert.equal(blocksIn({ blocks: null, n: 5 }, 3), null);
  assert.equal(blocksIn(A, 0), 1);
});

// ---------- rachas ----------
test('bestRun: la racha más barata, con vuelta de 23 a 0 si se pide, sin huecos y la primera si empatan', () => {
  assert.deepEqual(bestRun([5, 1, 1, 1, 5, 5], 3), { start: 1, mean: 1 });
  assert.deepEqual(bestRun([1, 5, 5, 5, 1, 1], 3, true), { start: 4, mean: 1 });   // 4, 5 y 0
  assert.deepEqual(bestRun([1, 5, 5, 5, 1, 1], 3), { start: 3, mean: 7 / 3 });     // sin vuelta: 5, 1, 1
  assert.deepEqual(bestRun([2, null, 1, 1, 9], 2), { start: 2, mean: 1 });
  assert.deepEqual(bestRun([null, 1, null], 2), null);
  assert.deepEqual(bestRun([3, 3, 3, 3], 2), { start: 0, mean: 3 });
  assert.equal(bestRun([], 3), null);
  assert.equal(bestRun([1, 2], 3), null);
  assert.equal(bestRun([1, 2], 0), null);
});

// ---------- resumen ----------
test('patternSummary: horas baratas claras, y la franja cara', () => {
  const S = patternSummary(agg(synth((d, h) => (h >= 3 && h < 6 ? 1 : h >= 16 && h < 19 ? 9 : 4))));
  assert.equal(WINDOW, 3);
  assert.deepEqual([S.hours.start, S.hours.end, S.hours.strong], [3, 6, true]);
  assert.equal(S.hours.v, 1);
  near(S.hours.saving, 0.75);
  assert.deepEqual([S.peak.start, S.peak.end, S.peak.v], [16, 19, 9]);
  assert.equal(S.day, null, 'todos los días igual: ningún día destaca');
  assert.equal(S.days, true);
  assert.equal(S.flat, false);
});

test('patternSummary: la ventana barata puede cruzar la medianoche', () => {
  const S = patternSummary(agg(synth((d, h) => (h >= 23 || h < 2 ? 1 : 4))));
  assert.deepEqual([S.hours.start, S.hours.end], [23, 2]);
});

test('patternSummary: plano → sin hora ni día (flat), y sin «lo más caro»', () => {
  const S = patternSummary(agg(synth(() => 3)));
  assert.equal(S.flat, true);
  assert.equal(S.hours.strong, false);
  assert.equal(S.peak, null);
  assert.equal(S.day, null);
  // un 5 % de diferencia tampoco es un patrón
  const S2 = patternSummary(agg(synth((d, h) => (h < 3 ? 1.9 : 2), { })));
  assert.equal(S2.hours.strong, false);
});

test('patternSummary: un día más barato (domingo) y el fin de semana', () => {
  const sun = patternSummary(agg(synth((d, h) => (d === 6 ? 1 : 4))));
  assert.deepEqual([sun.day.d, sun.day.weekend], [6, false]);
  assert.equal(sun.hours.strong, false);
  assert.equal(sun.flat, false);
  const wk = patternSummary(agg(synth((d, h) => (d >= 5 ? 1 : 4))));
  assert.deepEqual([wk.day.d, wk.day.weekend, wk.day.sat, wk.day.sun], [5, true, 1, 1]);
  const satOnly = patternSummary(agg(synth((d, h) => (d === 5 ? 1 : d === 6 ? 3.9 : 4))));
  assert.deepEqual([satOnly.day.d, satOnly.day.weekend], [5, false], 'el domingo casi igual que el resto: solo el sábado');
});

test('patternSummary: con una semana no se habla de días; con datos escasos no hay resumen', () => {
  const S = patternSummary(agg(synth((d, h) => (d === 6 ? 1 : 4)), { period: '1w' }));
  assert.equal(S.days, false);
  assert.equal(S.day, null);
  assert.equal(patternSummary(agg(synth(cheapNight, { days: 2 }))), null);
  assert.equal(patternSummary(null), null);
  assert.equal(patternSummary(agg(synth(() => 0, {}).map(p => ({ ...p, avgFee_50: 0.0 })))).flat, true, 'todo a 0 no rompe');
});

// ---------- próximas 24 h ----------
test('nextWindow: desde la hora en curso, la mejor ventana del patrón (mañana de madrugada)', () => {
  const A = agg(synth(cheapNight)), now = U(2026, 11, 30, 14, 20);      // lunes 14:20 UTC
  const W = nextWindow(A, now, 'UTC');
  assert.equal(W.slots.length, 24);
  assert.equal(W.slots[0].t, U(2026, 11, 30, 14));
  assert.deepEqual([W.k, W.startHour, W.endHour, W.today, W.nowIn, W.clear], [13, 3, 6, false, false, true]);
  assert.equal(W.start, U(2026, 12, 1, 3)); assert.equal(W.end, U(2026, 12, 1, 6));
  assert.equal(W.v, 1);
  near(W.mean, (3 + 21 * 4) / 24);
  near(W.saving, 1 - 1 / W.mean);
});

test('nextWindow: si ya estás dentro, nowIn; si es hoy, today', () => {
  const A = agg(synth(cheapNight));
  const inside = nextWindow(A, U(2026, 11, 30, 3, 10), 'UTC');
  assert.deepEqual([inside.k, inside.nowIn, inside.today, inside.endHour], [0, true, true, 6]);
  const later = nextWindow(A, U(2026, 11, 30, 1, 5), 'UTC');
  assert.deepEqual([later.k, later.startHour, later.today, later.nowIn], [2, 3, true, false]);
});

test('nextWindow en una zona con media hora (India): las franjas empiezan en la hora local en punto', () => {
  const A = agg(synth(cheapNight), { zone: 'Asia/Kolkata' }), now = U(2026, 11, 30, 10, 0);   // 15:30 en India
  const W = nextWindow(A, now, 'Asia/Kolkata');
  assert.equal(partsAt(W.slots[0].t, 'Asia/Kolkata').minute, 0);
  assert.equal(W.slots[0].hour, 15);
  assert.equal(W.slots[0].t, U(2026, 11, 30, 9, 30));
  // barato de 03 a 06 UTC = 08:30-11:30 en India: las casillas 08, 09 y 10 se reparten esas horas
  assert.ok([8, 9].includes(W.startHour), `empieza a las ${W.startHour}`);
});

test('nextWindow cruzando el cambio de hora: 24 franjas reales y las horas locales en orden', () => {
  const end = U(2026, 3, 30), raw = synth(cheapNight, { end });
  const A = aggregate(parseFeeRates(raw), { zone: 'Europe/Madrid', now: end });
  const W = nextWindow(A, U(2026, 3, 28, 22, 30), 'Europe/Madrid');       // sábado 23:30 en Madrid; esa noche se adelanta la hora
  assert.equal(W.slots.length, 24);
  for (let k = 1; k < 24; k++) assert.equal(W.slots[k].t - W.slots[k - 1].t, 3600);
  const hours = W.slots.map(s => s.hour);
  assert.deepEqual(hours.slice(0, 4), [23, 0, 1, 3], 'las 02:00 no existen esa noche');
  assert.ok(!hours.includes(2));
});

test('nextWindow: una casilla vacía usa la cifra de su hora; sin datos suficientes, null', () => {
  const raw = synth(cheapNight).filter(p => { const d = new Date(p.timestamp * 1000); return !((d.getUTCDay() + 6) % 7 === 1 && d.getUTCHours() === 4); });
  const A = agg(raw), W = nextWindow(A, U(2026, 11, 30, 14), 'UTC');      // la de mañana martes 04:00 no tiene datos
  assert.equal(A.cells[1 * 24 + 4], null);
  const s = W.slots.find(x => x.day === 1 && x.hour === 4);
  assert.deepEqual([s.own, s.v], [false, 1]);
  assert.equal(W.startHour, 3);
  assert.equal(nextWindow(agg(synth(cheapNight, { days: 2 })), END, 'UTC'), null);
  assert.equal(nextWindow(A, NaN, 'UTC'), null);
});

test('nextWindow: si nada destaca, clear = false', () => {
  const W = nextWindow(agg(synth(() => 2)), END, 'UTC');
  assert.equal(W.clear, false);
  assert.equal(W.saving, 0);
});

// ---------- ahora frente a lo habitual ----------
test('nowVsTypical: más caro, más barato o lo habitual, con margen y la resolución del dato', () => {
  const A = agg(synth(cheapNight)), day = U(2026, 11, 30, 14), night = U(2026, 11, 30, 4);
  assert.deepEqual(nowVsTypical(9, A, day, 'UTC'), { fee: 9, typ: 4, verdict: 'mas', day: 0, hour: 14 });
  assert.equal(nowVsTypical(2, A, day, 'UTC').verdict, 'menos');
  assert.equal(nowVsTypical(4.5, A, day, 'UTC').verdict, 'igual');
  assert.equal(nowVsTypical(1.4, A, night, 'UTC').verdict, 'igual', '+40 % pero menos de ½ sat/vB: dentro de la resolución');
  assert.equal(nowVsTypical(2, A, night, 'UTC').verdict, 'mas');
  for (const bad of [0, -1, null, undefined, NaN]) assert.equal(nowVsTypical(bad, A, day, 'UTC'), null);
  assert.equal(nowVsTypical(3, null, day, 'UTC'), null);
  // con decimales la tolerancia es menor
  const F = agg(synth((d, h) => (h >= 3 && h < 6 ? 0.5 : 4.2)));
  assert.equal(F.quantized, false);
  assert.equal(nowVsTypical(0.9, F, night, 'UTC').verdict, 'mas');
});

// ---------- color ----------
test('colorRange y posIn: de la más barata al percentil 95, como poco ×2, en escala logarítmica', () => {
  const A = agg(synth((d, h) => (h === 12 && d === 0 ? 400 : 1 + (h % 4))));
  const R = colorRange(A);
  assert.ok(Math.abs(R.lo - typical([1, 1, 1, 1, 1, 1, 1, 1], true)) < 1e-9);
  assert.ok(R.hi < 400, 'el pico suelto no estira la escala');
  assert.equal(posIn(R.lo, R), 0); assert.equal(posIn(R.hi, R), 1); assert.equal(posIn(1e6, R), 1); assert.equal(posIn(0, R), 0);
  near(posIn(Math.sqrt(R.lo * R.hi), R), 0.5);
  const flat = colorRange(agg(synth(() => 3)));
  near(flat.hi / flat.lo, 2); near(Math.sqrt(flat.hi * flat.lo), 3);
  assert.equal(colorRange(null), null);
  assert.equal(posIn(2, null), 0);
});

test('rampAt: los extremos y los tramos del degradado, y valores fuera de rango', () => {
  const stops = [[0, '#000000'], [0.5, '#ff0000'], [1, '#ffffff']];
  assert.deepEqual(rampAt(stops, 0), [0, 0, 0]);
  assert.deepEqual(rampAt(stops, 0.25), [128, 0, 0]);
  assert.deepEqual(rampAt(stops, 0.5), [255, 0, 0]);
  assert.deepEqual(rampAt(stops, 0.75), [255, 128, 128]);
  assert.deepEqual(rampAt(stops, 1), [255, 255, 255]);
  assert.deepEqual(rampAt(stops, -3), [0, 0, 0]);
  assert.deepEqual(rampAt(stops, 7), [255, 255, 255]);
  assert.deepEqual(rampAt(stops, NaN), [0, 0, 0]);
  assert.deepEqual(rampAt([[0, '#123456']], 0.7), [0x12, 0x34, 0x56]);
  assert.equal(rampAt([], 0.5), null);
});

test('rampAt con las paletas de la app (normal y daltonismo): los extremos son los suyos', async () => {
  const C = await import('../src/color.js');
  for (const p of ['std', 'cb']) {
    C.setPalette(p);
    const S = C.legendGradientStops;
    assert.deepEqual(rampAt(S, 0), [1, 3, 5].map(i => parseInt(S[0][1].slice(i, i + 2), 16)));
    assert.deepEqual(rampAt(S, 1), [1, 3, 5].map(i => parseInt(S[S.length - 1][1].slice(i, i + 2), 16)));
    const lum = c => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    for (let k = 1; k <= 10; k++) assert.ok(p === 'std' || lum(rampAt(S, k / 10)) >= lum(rampAt(S, (k - 1) / 10)) - 1e-9, `${p}: la de daltonismo sube de claridad sin parar`);
    assert.ok(lum(rampAt(S, 1)) > lum(rampAt(S, 0)) * 2, `${p}: lo caro, mucho más claro que lo barato`);
  }
  C.setPalette('std');
});

// ---------- con datos reales ----------
test('con 4 semanas reales de mempool.polarzero.dev: patrón, ventana y nada fuera de sitio', () => {
  const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/fee-rates-1m.json', import.meta.url), 'utf8'));
  const data = parseFeeRates(fx.rows.map(([timestamp, avgHeight, avgFee_50]) => ({ timestamp, avgHeight, avgFee_50 })));
  assert.equal(data.pts.length, fx.rows.length);
  assert.equal(data.quantized, true);
  const now = data.pts[data.pts.length - 1].t + 600;
  for (const zone of ['UTC', 'Europe/Madrid', 'America/New_York', 'Asia/Tokyo']) for (const period of ['4w', '1w']) {
    const A = aggregate(data, { zone, now, period });
    assert.equal(sufficiency(A), 'ok', `${zone} ${period}`);
    assert.equal(A.filled, 168);
    assert.ok(A.blocks > (period === '4w' ? 3500 : 850) && A.blocks < (period === '4w' ? 4300 : 1100), `${A.blocks} bloques`);
    for (const c of A.cells) assert.ok(c.v >= 0 && c.v < 100 && c.n >= 1);
    const S = patternSummary(A), W = nextWindow(A, now, zone);
    assert.ok(S && S.hours && S.base > 0);
    assert.ok(S.hours.v <= S.base, 'la mejor ventana no es más cara que lo típico');
    assert.ok(W && W.slots.length === 24 && W.v <= W.mean);
    const R = colorRange(A);
    assert.ok(R.lo > 0 && R.hi / R.lo >= 2 - 1e-9);
  }
  // el patrón es el mismo visto en UTC o en Madrid, una hora corrido (diciembre: UTC+1)
  const u = patternSummary(aggregate(data, { zone: 'UTC', now })), m = patternSummary(aggregate(data, { zone: 'Europe/Madrid', now }));
  assert.equal((u.hours.start + 1) % 24, m.hours.start);
  near(u.hours.v, m.hours.v, 1e-9);
});
