// timeout 110 node --test tests/journal.test.mjs   («Resumen»: el registro local y sus cuentas, journal.js)
// La zona del sistema se fija aquí, antes de cargar nada, para probar también la de la app por defecto
// (zone undefined = la del sistema; con «Hora: UTC», 'UTC').
process.env.TZ = 'Europe/Madrid';
const test = (await import('node:test')).default;
const assert = (await import('node:assert/strict')).default;
const J = await import('../src/journal.js');
const { cleanEvent, prune, loadLog, saveLog, addEvent, waitOf, confEvent, addrEvent, pastEvents, dayIndex, inWindow, median, stats, perDay,
  fmtWait, summaryText, lineOf, LOG_MAX, LOG_DAYS, DAY } = J;

const id = n => n.toString(16).padStart(64, '0');
const U = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi);
const NOW = U(2026, 12, 5, 10, 0);                 // 11:00 en Madrid, 05:00 en Nueva York
const A = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', SA = 'bc1qw508…8f3t4';
const ev = (k, t, n, more = {}) => ({ k, t, id: id(n), ...more });

test('el filtro de actividad separa por origen, incluso con un txid compartido o sin dirección', () => {
  const list = ['review', 'in', 'pending', 'inok', 'gone', 'lost', 'conf', 'rbf'].map(k => ev(k, NOW, 1));
  const { txs, addrs } = J.bySource(list);
  assert.deepEqual(txs.map(x => x.k), ['review', 'pending', 'gone', 'conf']);
  assert.deepEqual(addrs.map(x => x.k), ['in', 'inok', 'lost', 'rbf']);
  assert.equal(txs[0], list[0]);
});

test('cleanEvent: tipo, hora y txid obligatorios; lo demás se queda solo si cuadra con el tipo', () => {
  assert.equal(cleanEvent(null), null);
  assert.equal(cleanEvent({ k: 'raro', t: NOW, id: id(1) }), null);
  assert.equal(cleanEvent({ k: 'conf', t: NOW, id: 'abc' }), null);
  assert.equal(cleanEvent({ k: 'conf', t: NOW, id: id(0xabc).toUpperCase() }), null);
  assert.equal(cleanEvent({ k: 'conf', t: 'ayer', id: id(1) }), null);
  assert.equal(cleanEvent({ k: 'conf', t: 5, id: id(1) }), null);
  assert.deepEqual(cleanEvent({ k: 'conf', t: NOW + 0.4, id: id(1), h: 930001, f: 2100, w: 1800.6, a: SA, v: 5, n: 'nota', extra: { x: 1 } }),
    { k: 'conf', t: NOW, id: id(1), h: 930001, f: 2100, w: 1801 });                  // ni dirección, ni importe, ni nada más
  assert.deepEqual(cleanEvent({ k: 'in', t: NOW, id: id(2), a: SA, v: 150000, f: 9, w: 9 }), { k: 'in', t: NOW, id: id(2), a: SA, v: 150000 });
  // la dirección solo abreviada: entera (o con cosas raras) no se guarda
  assert.equal(cleanEvent({ k: 'in', t: NOW, id: id(2), a: A, v: 1 }).a, undefined);
  assert.equal(cleanEvent({ k: 'in', t: NOW, id: id(2), a: 'bc1q<b>…x', v: 1 }).a, undefined);
  assert.equal(cleanEvent({ k: 'rbf', t: NOW, id: id(3), a: SA, v: -5000 }).v, -5000);
  assert.equal(cleanEvent({ k: 'conf', t: NOW, id: id(1), h: -3, f: -1, w: Infinity }).h, undefined);
  assert.equal(cleanEvent({ k: 'conf', t: NOW, id: id(1), f: 3e15 }).f, undefined);
});

test('lb.log: se guarda y se lee igual; lo ajeno, lo roto o lo enorme no entra', () => {
  const list = [ev('conf', NOW - 3600e3, 1, { h: 930001, f: 2100, w: 1800 }), ev('in', NOW, 2, { a: SA, v: 150000 })];
  const raw = saveLog({ off: false, list });
  assert.deepEqual(JSON.parse(raw), { v: 1, e: list });
  assert.deepEqual(loadLog(raw, NOW), { off: false, list });
  assert.equal(saveLog({ off: false, list: [] }), null);                      // vacío: la clave se borra
  assert.deepEqual(loadLog(saveLog({ off: true, list }), NOW), { off: true, list: [] });   // apagado: no guarda nada más
  assert.deepEqual(JSON.parse(saveLog({ off: true, list })), { v: 1, off: 1, e: [] });
  for (const bad of [null, '', '{', '[]', '{"v":2,"e":[]}', 'x'.repeat(90000), JSON.stringify({ v: 1, e: 'no' })]) assert.deepEqual(loadLog(bad, NOW).list, [], String(bad).slice(0, 20));
  // un evento roto entre buenos: se cae solo ese
  const mixed = JSON.stringify({ v: 1, e: [list[0], { k: 'conf', t: NOW, id: 'nop' }, list[1]] });
  assert.equal(loadLog(mixed, NOW).list.length, 2);
});

test('acotado: 90 días, 200 eventos (los más nuevos), sin repetidos ni horas imposibles', () => {
  const old = ev('conf', NOW - (LOG_DAYS + 1) * DAY, 1), edge = ev('conf', NOW - LOG_DAYS * DAY + 60e3, 2), fut = ev('conf', NOW + 2 * DAY, 3), soon = ev('conf', NOW + 3600e3, 4);
  assert.deepEqual(prune([old, edge, fut, soon], NOW).map(e => e.id), [id(2), id(4)]);
  const many = Array.from({ length: 250 }, (_, i) => ev('conf', NOW - (250 - i) * 60e3, i + 10));
  const p = prune(many, NOW);
  assert.equal(p.length, LOG_MAX);
  assert.equal(p[0].id, id(60));                                           // los 50 más viejos, fuera
  assert.equal(p.at(-1).id, id(259));
  assert.ok(p.every((e, i) => !i || p[i - 1].t <= e.t), 'de más viejo a más nuevo');
  // el mismo hecho dos veces, una; la misma tx en dos direcciones tuyas, dos
  const dup = [ev('in', NOW, 5, { a: SA }), ev('in', NOW + 1, 5, { a: SA }), ev('in', NOW, 5, { a: 'bc1qzzzz…yyyyy' })];
  assert.equal(prune(dup, NOW).length, 2);
});

test('addEvent: apunta, no repite, y lo de «fuera del mempool» se quita si al final se confirmó', () => {
  let r = addEvent([], ev('gone', NOW - 60e3, 1), NOW);
  assert.ok(r.added);
  r = addEvent(r.list, ev('gone', NOW, 1), NOW);
  assert.equal(r.added, false);
  assert.equal(r.list.length, 1);
  r = addEvent(r.list, ev('conf', NOW, 1, { h: 930002 }), NOW);
  assert.deepEqual(r.list.map(e => e.k), ['conf']);
  r = addEvent(r.list, ev('lost', NOW, 2, { a: SA, v: 100 }), NOW);
  r = addEvent(r.list, ev('inok', NOW + 1, 2, { a: SA, v: 100 }), NOW + 1);
  assert.deepEqual(r.list.map(e => e.k), ['conf', 'inok']);
  assert.equal(addEvent(r.list, { k: 'nope', t: NOW, id: id(9) }, NOW).added, false);
  // lleno: entra el nuevo y sale el más viejo; uno más viejo que todo lo que hay no entra
  const full = Array.from({ length: LOG_MAX }, (_, i) => ev('conf', NOW - (LOG_MAX - i) * 60e3, i + 100));
  const f1 = addEvent(full, ev('conf', NOW, 7), NOW);
  assert.ok(f1.added); assert.equal(f1.list.length, LOG_MAX); assert.equal(f1.list[0].id, id(101));
  assert.equal(addEvent(full, ev('conf', NOW - 10 * DAY, 8), NOW).added, false);
});

test('espera: desde que el servidor la vio (o desde que la seguiste) hasta su bloque', () => {
  const t0 = U(2026, 12, 5, 8, 0);
  assert.equal(waitOf({ fs: t0 / 1000, since: t0 + 600e3, end: t0 + 3600e3 }), 3600);            // manda la hora del servidor
  assert.equal(waitOf({ since: t0 + 600e3, end: t0 + 3600e3 }), 3000);                            // si no, desde que la seguiste
  assert.equal(waitOf({ fs: t0 / 1000, end: t0 - 600e3 }), 0);                                    // bloque con la hora algo atrasada: 0
  assert.equal(waitOf({ fs: t0 / 1000, end: t0 - 3 * 3600e3 }), null);                            // muy atrasada: no se sabe
  assert.equal(waitOf({ end: t0 }), null);
  assert.equal(waitOf({ fs: t0 / 1000 }), null);
  assert.equal(waitOf(), null);
  // confEvent: la hora es la del bloque (nunca después de ahora); sin ella, ahora
  const c = confEvent({ id: id(1), h: 930003, f: 2100, fs: t0 / 1000, since: t0, bt: (t0 + 1500e3) / 1000 }, NOW);
  assert.deepEqual(c, { k: 'conf', t: t0 + 1500e3, id: id(1), h: 930003, f: 2100, w: 1500 });
  assert.equal(confEvent({ id: id(1), bt: (NOW + 3600e3) / 1000, since: t0 }, NOW).t, NOW);
  assert.deepEqual(confEvent({ id: id(1), h: null, f: null, since: 0 }, NOW), { k: 'conf', t: NOW, id: id(1) });
});

test('de un aviso de «Direcciones» a un evento: solo lo que llega, lo confirmado y lo reemplazado o desaparecido', () => {
  const m = e => addrEvent({ txid: id(1), ...e }, A, NOW);
  assert.deepEqual(m({ kind: 'new', net: 150000, conf: false }), { k: 'in', t: NOW, id: id(1), a: SA, v: 150000 });
  assert.deepEqual(m({ kind: 'new', net: 150000, conf: true, h: 930001 }), { k: 'inok', t: NOW, id: id(1), a: SA, v: 150000, h: 930001 });
  assert.deepEqual(m({ kind: 'conf', net: 150000, h: 930001 }), { k: 'inok', t: NOW, id: id(1), a: SA, v: 150000, h: 930001 });
  assert.equal(m({ kind: 'new', net: -5000 }), null);                    // lo que sale no
  assert.equal(m({ kind: 'conf', net: -5000, h: 1 }), null);
  assert.equal(m({ kind: 'new', net: 0 }), null);
  assert.deepEqual(m({ kind: 'replaced', net: -5000 }), { k: 'rbf', t: NOW, id: id(1), a: SA, v: -5000 });
  assert.deepEqual(m({ kind: 'gone', net: 20000 }), { k: 'lost', t: NOW, id: id(1), a: SA, v: 20000 });
  assert.equal(addrEvent({ kind: 'balance', net: 5 }, A, NOW), null);
  assert.equal(addrEvent({ kind: 'since', n: 3 }, A, NOW), null);
  assert.equal(addrEvent({ kind: 'new', txid: 'x', net: 5 }, A, NOW), null);
  // la dirección nunca entera
  assert.ok(!JSON.stringify(m({ kind: 'new', net: 1 })).includes(A));
  assert.ok(cleanEvent(m({ kind: 'new', net: 1 })).a === SA);
});

test('al volver a abrir: los pagos que llegaron a una dirección mientras la app estaba cerrada', () => {
  const bt = U(2026, 12, 4, 22, 0) / 1000;
  const txs = [{ txid: id(1), conf: false, h: 0, time: 0, net: 30000 }, { txid: id(2), conf: true, h: 930000, time: bt, net: 150000 },
    { txid: id(3), conf: true, h: 929990, time: bt - 3600, net: -20000 }, { txid: 'x', conf: true, h: 1, time: 1, net: 5 }];
  assert.deepEqual(pastEvents(txs, A, NOW), [{ k: 'in', t: NOW, id: id(1), a: SA, v: 30000 }, { k: 'inok', t: bt * 1000, id: id(2), a: SA, v: 150000, h: 930000 }]);
  assert.deepEqual(pastEvents(null, A, NOW), []);
});

test('días naturales en la zona elegida: la del sistema (aquí, Madrid) o UTC', () => {
  const lateUtc = U(2026, 12, 4, 23, 30);                                   // 00:30 del día 5 en Madrid; 23:30 del 4 en UTC
  assert.equal(dayIndex(NOW, 'UTC') - dayIndex(lateUtc, 'UTC'), 1);
  assert.equal(dayIndex(NOW, undefined) - dayIndex(lateUtc, undefined), 0);
  assert.equal(dayIndex(NOW, 'Europe/Madrid'), dayIndex(NOW, undefined));
  const list = [ev('conf', lateUtc, 1)];
  assert.equal(inWindow(list, { now: NOW, days: 1 }).length, 1, 'hoy en Madrid');
  assert.equal(inWindow(list, { now: NOW, zone: 'UTC', days: 1 }).length, 0, 'ayer en UTC');
  // Nueva York: las 23:30 del día 4 allí son las 04:30 UTC del 5
  const ny = ev('conf', U(2026, 12, 5, 4, 30), 2);
  assert.equal(inWindow([ny], { now: NOW, zone: 'America/New_York', days: 1 }).length, 0);
  assert.equal(inWindow([ny], { now: NOW, zone: 'UTC', days: 1 }).length, 1);
  // una zona que no existe cuenta como UTC
  assert.equal(dayIndex(lateUtc, 'Marte/Olympus'), dayIndex(lateUtc, 'UTC'));
});

test('7 y 30 días con un cambio de hora en medio (Madrid, 25 oct 2026)', () => {
  const now = U(2026, 10, 26, 12, 0);                                       // lunes 26, 13:00 en Madrid (ya en horario de invierno)
  const in6 = ev('conf', U(2026, 10, 19, 22, 30), 1);                      // martes 20, 00:30 en Madrid (verano, UTC+2): hace 6 días
  const out7 = ev('conf', U(2026, 10, 19, 21, 30), 2);                     // lunes 19, 23:30 en Madrid: hace 7 días
  assert.deepEqual(inWindow([in6, out7], { now, days: 7 }).map(e => e.id), [id(1)]);
  // en UTC los dos son del día 19: hace 7 días, fuera
  assert.deepEqual(inWindow([in6, out7], { now, zone: 'UTC', days: 7 }).map(e => e.id), []);
  // 30 días: hace 29 (dentro) y hace 30 (fuera), cruzando el cambio de hora
  const d29 = ev('conf', U(2026, 9, 26, 22, 30), 3), d30 = ev('conf', U(2026, 9, 25, 21, 30), 4);   // 27 sep 00:30 y 25 sep 23:30 en Madrid
  assert.deepEqual(inWindow([d29, d30], { now, days: 30 }).map(e => e.id), [id(3)]);
  // y el de primavera (29 mar 2026): el domingo tiene 23 h y no se salta ningún día
  const spring = U(2026, 3, 30, 10, 0);
  assert.equal(dayIndex(spring, undefined) - dayIndex(U(2026, 3, 28, 23, 30), undefined), 1);     // 29 mar 00:30 → ayer
  assert.equal(dayIndex(spring, undefined) - dayIndex(U(2026, 3, 28, 22, 30), undefined), 2);     // 28 mar 23:30 → anteayer
});

test('mediana', () => {
  assert.equal(median([]), null);
  assert.equal(median([5]), 5);
  assert.equal(median([9, 1, 5]), 5);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([1, NaN, 3]), 2);
});

test('las cuentas de un periodo: confirmadas, esperas, fee, fuera del mempool y pagos', () => {
  const h = (d, hh) => NOW - d * DAY - hh * 3600e3;
  const list = [
    ev('conf', h(0, 1), 1, { h: 930010, f: 2000, w: 600 }),
    ev('conf', h(0, 2), 2, { h: 930009, f: 5000, w: 3600 }),
    ev('conf', h(0, 3), 3, { h: 930008, w: 1200 }),                       // fee desconocida
    ev('conf', h(3, 0), 4, { h: 929990, f: 1000 }),                       // espera desconocida
    ev('conf', h(20, 0), 5, { f: 7000, w: 86400 }),
    ev('gone', h(0, 4), 6),
    ev('in', h(0, 5), 7, { a: SA, v: 150000 }), ev('inok', h(0, 4), 7, { a: SA, v: 150000, h: 930007 }),   // el mismo pago: llega y se confirma
    ev('inok', h(5, 0), 8, { a: SA, v: 20000, h: 929950 }),
    ev('rbf', h(1, 0), 9, { a: SA, v: -5000 }), ev('lost', h(2, 0), 10, { a: SA, v: 3000 }),
  ];
  const today = stats(list, { now: NOW, days: 1 });
  assert.equal(today.conf, 3);
  assert.equal(today.waitN, 3);
  assert.equal(today.waitAvg, 1800);
  assert.equal(today.waitMed, 1200);
  assert.equal(today.waitMax, 3600);
  assert.equal(today.waitMaxId, id(2));
  assert.equal(today.fee, 7000); assert.equal(today.feeN, 2);
  assert.equal(today.gone, 1);
  assert.equal(today.recv, 1); assert.equal(today.recvOk, 1); assert.equal(today.recvAmt, 150000);
  assert.equal(today.moved, 0);
  assert.equal(today.n, 6);
  assert.deepEqual(today.events.map(e => e.k), ['conf', 'conf', 'conf', 'gone', 'inok', 'in']);   // de más nuevo a más viejo
  const week = stats(list, { now: NOW, days: 7 });
  assert.equal(week.conf, 4); assert.equal(week.fee, 8000); assert.equal(week.waitN, 3);
  assert.equal(week.recv, 2); assert.equal(week.recvAmt, 170000); assert.equal(week.moved, 2);
  const month = stats(list, { now: NOW, days: 30 });
  assert.equal(month.conf, 5); assert.equal(month.waitMax, 86400); assert.equal(month.waitMed, 2400);
  const none = stats([], { now: NOW, days: 7 });
  assert.equal(none.n, 0); assert.equal(none.waitAvg, null); assert.equal(none.waitMed, null); assert.equal(none.waitMax, null); assert.equal(none.fee, 0);
  // por día, de hace 6 días a hoy
  assert.deepEqual(perDay(list, { now: NOW, days: 7 }), [0, 1, 0, 1, 1, 1, 6]);
  assert.equal(perDay(list, { now: NOW, days: 30 }).reduce((a, b) => a + b), 11);
});

test('frases: esperas, el resumen en texto llano y cada fila', () => {
  assert.equal(fmtWait(20), 'menos de 1 min');
  assert.equal(fmtWait(25 * 60), '25 min');
  assert.equal(fmtWait(89 * 60), '89 min');
  assert.equal(fmtWait(3 * 3600 + 600), '3 h 10 min');
  assert.equal(fmtWait(5 * 3600), '5 h');
  assert.equal(fmtWait(2 * 86400 + 4 * 3600), '2 d 4 h');
  assert.equal(fmtWait(3 * 86400), '3 d');
  assert.equal(fmtWait(null), '—');
  assert.equal(summaryText({ n: 0 }, 1), 'Hoy no ha pasado nada de lo que sigues.');
  assert.equal(summaryText({ n: 0 }, 7), 'En los últimos 7 días no ha pasado nada de lo que sigues.');
  assert.equal(summaryText({ n: 3, conf: 2, waitMed: 1800, gone: 1, recv: 0, moved: 0 }, 1), 'Hoy: 2 txs confirmadas (espera mediana: 30 min) y 1 tx que salió del mempool.');
  assert.equal(summaryText({ n: 4, conf: 1, waitMed: null, gone: 0, recv: 2, moved: 1 }, 30), 'En los últimos 30 días: 1 tx confirmada, 2 pagos recibidos y 1 pago reemplazado o desaparecido.');
  assert.deepEqual(lineOf(ev('conf', NOW, 1, { h: 930001, w: 1800, f: 2100 })), { tag: 'Tx confirmada', text: 'En el bloque #930.001 · esperó 30 min · fee 2.100 sats' });
  assert.equal(lineOf(ev('conf', NOW, 1)).text, 'Confirmada');
  assert.equal(lineOf(ev('gone', NOW, 1)).tag, 'Fuera del mempool');
  assert.deepEqual(lineOf(ev('in', NOW, 2, { a: SA, v: 150000 }), 'Mi cartera'), { tag: 'Pago entrante', text: 'Llega un pago de 0,0015 BTC a Mi cartera (sin confirmar)' });
  assert.equal(lineOf(ev('inok', NOW, 2, { a: SA, v: 150000, h: 930001 })).text, `Confirmado: el pago de 0,0015 BTC a ${SA}, en el bloque #930.001`);   // sin nombre: la abreviada
  assert.equal(lineOf(ev('rbf', NOW, 2, { a: SA, v: -5000 }), 'Ahorro').tag, 'Pago reemplazado');
  assert.equal(lineOf(ev('lost', NOW, 2, { v: 3000 })).text, 'El pago de 3.000 sats a una dirección ya no está en el mempool: reemplazado o descartado.');
});

test('en inglés: las mismas frases con el diccionario (i18n-en.js) y las cifras a la inglesa', async () => {
  const { setLang } = await import('../src/i18n.js');
  assert.equal(await setLang('en'), 'en');
  try {
    assert.equal(summaryText({ n: 3, conf: 2, waitMed: 1800, gone: 1, recv: 0, moved: 0 }, 7), 'In the last 7 days: 2 txs confirmed (median wait: 30 min) and 1 tx that left the mempool.');
    assert.equal(summaryText({ n: 0 }, 1), 'Nothing you follow has happened today.');
    assert.equal(lineOf(ev('conf', NOW, 1, { h: 930001, w: 1800, f: 2100 })).text, 'In block #930,001 · waited 30 min · fee 2,100 sats');
    assert.equal(fmtWait(20), 'under 1 min');
  } finally { await setLang('es'); }
});
