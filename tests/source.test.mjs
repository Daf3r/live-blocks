// node --test tests/source.test.mjs — la conexión (MempoolSource, src/api.js) arrancada de verdad, con un
// fetch y un WebSocket de mentira y el reloj en la mano (ni una petición real): el paso al respaldo cuando
// el principal cae, que un tropiezo suelto no conmuta, que sin red o con la pestaña oculta no se culpa al
// servidor, los reintentos cada vez más espaciados (y Retry-After), «Reintentar» y la vuelta al principal.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MempoolSource } from '../src/api.js';

const A = 'https://principal.example', B = 'https://respaldo.example', ID = 'ab'.repeat(32);
// lo poco del navegador que toca MempoolSource (después de importarla: i18n.js no tiene página que traducir)
const doc = { hidden: false, addEventListener() {}, removeEventListener() {} };
const nav = { onLine: true, language: 'es', languages: ['es'], userAgent: 'node' };
globalThis.document = doc;
globalThis.location = { protocol: 'https:', origin: 'https://live-blocks.example' };
Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
console.warn = () => {};                               // «live-blocks: no se pudo conectar…» en cada fallo de mentira

const TIP = 900000, block = h => ({ id: h.toString(16).padStart(64, '0'), height: h, timestamp: 1.7e9, tx_count: 10 });
const BODY = { '/api/v1/blocks': [block(TIP), block(TIP - 1)], '/api/mempool/recent': [], '/api/blocks/tip/height': String(TIP),
  '/api/v1/fees/recommended': { fastestFee: 2 }, '/api/v1/fees/mempool-blocks': [], '/api/mempool': { count: 1, vsize: 100 },
  [`/api/tx/${ID}/status`]: { confirmed: false } };

// Dos servidores de mentira. mode[A|B]: 'ok', 'down' (no hay quien conteste), un número (ese HTTP) o
// una función ruta → cualquiera de los anteriores. Apunta cada petición y cada socket, con su hora.
function net(a = 'ok', b = 'ok') {
  const mode = { [A]: a, [B]: b }, calls = [], socks = [];
  const how = (base, path) => (typeof mode[base] === 'function' ? mode[base](path) : mode[base]);
  const fetch = async url => {
    const base = url.startsWith(A) ? A : B, path = url.slice(base.length), m = how(base, path);
    calls.push({ base, path, t: Date.now() });
    if (m === 'down') throw new TypeError('fetch failed');
    if (typeof m === 'number') return new Response('no', { status: m, headers: m === 429 ? { 'retry-after': '120' } : {} });
    const v = BODY[path] ?? {};
    return new Response(typeof v === 'string' ? v : JSON.stringify(v), { status: 200 });
  };
  class WS {
    constructor(url) {
      this.base = url.startsWith('wss://principal') ? A : B; this.readyState = 0; this.t = Date.now(); socks.push(this);
      queueMicrotask(() => { if (this.readyState !== 0) return; if (how(this.base, 'ws') === 'ok') { this.readyState = 1; this.onopen?.(); } else this.close(); });
    }
    send(s) {
      const j = JSON.parse(s), say = o => queueMicrotask(() => { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(o) }); });
      if (j.action === 'init') say({ mempoolInfo: { size: 10, bytes: 1000 } });
      if (j.action === 'ping') say({ pong: true });
    }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.(); }
  }
  return { mode, calls, socks, fetch, WS, to: (base, re = /./) => calls.filter(c => c.base === base && re.test(c.path)) };
}

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };
const run = async (ms, step = 250) => { for (let t = 0; t < ms; t += step) { mock.timers.tick(Math.min(step, ms - t)); await flush(); } };
const gaps = list => list.slice(1).map((c, i) => (c.t - list[i].t) / 1000);
// Arranca una fuente contra la red de mentira, con el reloj parado y sin azar (el jitter queda en ×1).
async function live(t, n, opts = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1.7e12 });
  const old = { fetch: globalThis.fetch, ws: Object.getOwnPropertyDescriptor(globalThis, 'WebSocket'), rnd: Math.random };
  globalThis.fetch = n.fetch; Object.defineProperty(globalThis, 'WebSocket', { value: n.WS, configurable: true, writable: true }); Math.random = () => 0.5;
  doc.hidden = false; nav.onLine = true;
  const src = new MempoolSource({ base: A, backup: B, auto: true, ...opts }), ev = { status: [], server: [], ready: 0 };
  src.on('status', s => ev.status.push(s.state)); src.on('server', s => ev.server.push(s)); src.on('primary-ready', () => ev.ready++);
  t.after(() => { src.stop(); mock.timers.reset(); globalThis.fetch = old.fetch; if (old.ws) Object.defineProperty(globalThis, 'WebSocket', old.ws); Math.random = old.rnd; });
  src.start();
  await flush();
  return { src, ev };
}

test('el principal contesta: en vivo, una sola conexión y ni una petición al respaldo', async t => {
  const n = net(), { src, ev } = await live(t, n);
  await run(30000);
  assert.equal(ev.status.at(-1), 'ok');
  assert.equal(src.onBackup, false); assert.deepEqual(ev.server, []);
  assert.equal(n.socks.length, 1); assert.equal(n.socks[0].base, A);
  assert.equal(n.to(B).length, 0, 'con el principal bien, el respaldo no sabe nada');
  const polls = n.to(A, /mempool\/recent/);
  assert.ok(polls.length >= 14 && polls.length <= 16, `un sondeo cada 2 s (${polls.length} en 30 s)`);
});

test('principal caído al abrir: pasa al respaldo al momento, y al principal solo le llega el sondeo de vuelta', async t => {
  const n = net('down', 'ok'), { src, ev } = await live(t, n);
  await run(2000);
  assert.equal(src.onBackup, true);
  assert.equal(ev.server.length, 1); assert.equal(ev.server[0].backup, true); assert.equal(ev.server[0].base, B); assert.equal(ev.server[0].why, 'no carga');
  assert.equal(ev.status.at(-1), 'ok', 'en vivo por el respaldo');
  const cut = n.calls.length, socks = n.socks.length;
  await run(300000);
  const later = n.calls.slice(cut).filter(c => c.base === A);
  assert.ok(later.every(c => c.path === '/api/blocks/tip/height'), 'estando en el respaldo, al principal solo se le pregunta la altura');
  assert.ok(later.length >= 1 && later.length <= 3, `con calma y cada vez más espaciado (${later.length} sondeos en 5 min)`);
  assert.ok(n.socks.slice(socks).every(s => s.base === B), 'ningún WebSocket nuevo hacia el principal');
  assert.equal(ev.ready, 0); assert.equal(src.returnReady, false);
});

test('un tropiezo suelto no conmuta; el principal caído de verdad, sí (y dice por qué)', async t => {
  let once = 0;
  const n = net(), { src, ev } = await live(t, n);
  await run(6000);
  n.mode[A] = p => (p === '/api/mempool/recent' && !once++ ? 503 : 'ok');
  await run(20000);
  assert.equal(once > 0, true); assert.deepEqual(ev.server, [], 'un 503 aislado: se queda en el principal');
  assert.equal(ev.status.includes('degraded'), true); assert.equal(ev.status.at(-1), 'ok');
  assert.equal(n.to(B).length, 0);
  // ahora cae: se cierra el WebSocket y fallan las peticiones
  n.mode[A] = 'down'; n.socks.at(-1).close();
  await run(20000);
  assert.equal(src.onBackup, true);
  assert.equal(ev.server.length, 1); assert.match(ev.server[0].why, /^(HTTP|WebSocket)$/);
  assert.equal(ev.status.at(-1), 'ok');
});

test('sin red en el equipo o con la pestaña oculta no se culpa al servidor: no hay paso al respaldo', async t => {
  const n = net('down', 'ok'), { src, ev } = await live(t, n);
  nav.onLine = false;                                    // (el arranque ya contó: se reinicia la fuente sin red)
  src.stop(); n.calls.length = 0;
  const s2 = new MempoolSource({ base: A, backup: B, auto: true }), sw = [];
  s2.on('server', s => sw.push(s)); t.after(() => s2.stop());
  s2.start(); await flush();
  await run(90000);
  assert.deepEqual(sw, [], 'sin red: ni un punto contra el principal');
  assert.equal(n.to(B).length, 0);
  // pestaña oculta: tampoco, y además no se sondea
  nav.onLine = true; doc.hidden = true;
  const before = n.to(A, /mempool\/recent/).length;
  await run(60000);
  assert.deepEqual(sw, []); assert.equal(n.to(A, /mempool\/recent/).length, before, 'en segundo plano no se gasta red');
  // vuelve: el siguiente fallo ya cuenta
  doc.hidden = false;
  await run(40000);
  assert.equal(sw.length, 1); assert.equal(s2.onBackup, true);
  assert.equal(ev.server.length, 1, 'la primera fuente (con red) sí había conmutado al abrir');
});

test('sin respaldo automático: nunca se llama al respaldo, y los reintentos se espacian (WebSocket ≤ 30 s, sondeo ≤ 32 s)', async t => {
  const n = net('down', 'ok'), { src, ev } = await live(t, n, { auto: false });
  await run(300000);
  assert.equal(n.to(B).length, 0, 'el respaldo apagado no recibe nada, ni con el principal caído');
  assert.equal(src.onBackup, false); assert.equal(ev.status.at(-1), 'error');
  const ws = gaps(n.socks), polls = gaps(n.to(A, /mempool\/recent/)), boots = gaps(n.to(A, /^\/api\/v1\/blocks$/));
  assert.deepEqual(ws.slice(0, 5).map(Math.round), [1, 2, 4, 8, 16], 'WebSocket: 1, 2, 4, 8, 16 s…');
  assert.ok(Math.max(...ws) <= 30.5, `…con tope en 30 s (${Math.max(...ws)})`);
  assert.deepEqual(polls.slice(0, 4).map(Math.round), [4, 8, 16, 32], 'sondeo: 4, 8, 16, 32 s');
  assert.ok(Math.max(...polls) <= 32.5);
  assert.deepEqual(boots.slice(0, 3).map(Math.round), [4, 8, 16], 'carga inicial: 4, 8, 16 s…');
  assert.ok(Math.max(...boots) <= 30.5);
  assert.ok(n.socks.length <= 15 && polls.length <= 13, `en 5 min: ${n.socks.length} sockets y ${polls.length + 1} sondeos (sin espaciar serían 150)`);
  // «Reintentar»: todo ya, sin esperar al siguiente turno, y vuelve a contar desde el principio
  n.mode[A] = 'ok';
  const c0 = n.calls.length, s0 = n.socks.length;
  src.retryNow(); await flush(); await run(250);
  assert.ok(n.calls.slice(c0).some(c => c.path === '/api/v1/blocks') && n.calls.slice(c0).some(c => c.path === '/api/mempool/recent'));
  assert.equal(n.socks.length, s0 + 1);
  assert.equal(ev.status.at(-1), 'ok');
  assert.equal(src.retry, 0); assert.equal(src.boots, 0);
});

test('429 con Retry-After: el sondeo espera lo que pide el servidor', async t => {
  const n = net(p => (p === '/api/mempool/recent' ? 429 : 'ok')), { ev } = await live(t, n, { auto: false });
  await run(300000);
  const polls = gaps(n.to(A, /mempool\/recent/));
  assert.ok(polls.length >= 1 && polls.length <= 3, `${polls.length + 1} sondeos en 5 min`);
  assert.ok(polls.every(g => g >= 120), `cada uno ≥ 120 s después (${polls})`);
  assert.equal(ev.status.at(-1), 'degraded', 'el WebSocket sigue: conexión a medias, no caída');
});

test('vuelta al principal: dos sondeos buenos → «primary-ready»; restore() vuelve; las txs seguidas, siempre al principal', async t => {
  const n = net('down', 'ok'), { src, ev } = await live(t, n);
  await run(2000);
  assert.equal(src.onBackup, true);
  // una tx seguida (main: true) mientras contesta el respaldo: solo al principal, aunque falle
  await assert.rejects(src.fetchTxStatus(ID, { main: true }));
  assert.equal(n.to(B, /\/api\/tx\//).length, 0); assert.equal(n.to(A, /\/api\/tx\//).length, 1);
  // la vista de una tx (lo que alguien espera ver) sí la contesta el servidor activo
  assert.equal((await src.fetchTxStatus(ID)).confirmed, false);
  assert.equal(n.to(B, /\/api\/tx\//).length, 1);
  src.restore(); assert.equal(src.onBackup, true, 'sin comprobar que ha vuelto, no se regresa');
  // el principal se recupera
  n.mode[A] = 'ok';
  await run(50000); assert.equal(ev.ready, 0);
  await run(20000); assert.equal(ev.ready, 0, 'un sondeo bueno no basta');
  await run(60000);
  assert.equal(ev.ready, 1); assert.equal(src.returnReady, true);
  assert.equal(src.onBackup, true, 'no vuelve sola: lo decide la interfaz en un momento tranquilo');
  const probes = n.to(A, /tip\/height/).length;
  await run(180000);
  assert.equal(n.to(A, /tip\/height/).length, probes, 'ya listo, deja de sondear');
  src.restore(); await flush(); await run(1000);
  assert.equal(src.onBackup, false);
  assert.equal(ev.server.at(-1).backup, false); assert.equal(ev.server.at(-1).base, A); assert.equal(ev.status.at(-1), 'ok');
  const c0 = n.calls.length;
  await run(10000);
  assert.ok(n.calls.slice(c0).every(c => c.base === A), 'de vuelta: todo al principal');
});

test('con el WebSocket trayendo las txs nuevas, el sondeo REST se espacia a 15 s; si deja de traerlas o se cae, vuelve a 2 s', async t => {
  const n = net(), { src, ev } = await live(t, n), got = [];
  src.on('tx', l => got.push(...l));
  let k = 0;
  const say = o => n.socks.at(-1).onmessage?.({ data: JSON.stringify(o) });
  const txs = () => say({ mempoolInfo: { size: 10, bytes: 1000 }, transactions: [{ txid: (++k).toString(16).padStart(64, '0'), fee: 300, vsize: 150, value: 1e5 }] });
  const polls = () => n.to(A, /mempool\/recent/);
  // 1) el servidor manda `transactions` cada segundo, como mempool.space
  for (let i = 0; i < 60; i++) { txs(); await run(1000); }
  assert.equal(got.length, 60, 'las txs del WebSocket llegan a la escena');
  const calm = gaps(polls()).slice(1);
  assert.ok(calm.length >= 3 && calm.length <= 4 && calm.every(g => g === 15), `un sondeo cada 15 s (${gaps(polls())})`);
  assert.equal(ev.status.at(-1), 'ok');
  // 2) el WebSocket sigue vivo pero ya no trae txs (otra API, un proxy): en menos de 25 s vuelve a los 2 s
  let c0 = polls().length;
  for (let i = 0; i < 45; i++) { say({ mempoolInfo: { size: 10, bytes: 1000 } }); await run(1000); }
  const back = gaps(polls().slice(c0 - 1)), slow = back.filter(g => g !== 2);
  assert.ok(slow.length <= 2 && slow.every((g, i) => g === 15 && back[i] === 15) && back.length - slow.length >= 8, `vuelve a 2 s (${back})`);
  // 3) otra vez con txs, y se cae el WebSocket: sondeo al momento y cada 2 s (el socket nuevo aún no ha traído ninguna)
  for (let i = 0; i < 20; i++) { txs(); await run(1000); }
  c0 = polls().length; const t0 = Date.now();
  n.socks.at(-1).close(); await flush();
  assert.equal(polls().length, c0 + 1, 'sin esperar al turno de 15 s');
  assert.equal(polls().at(-1).t, t0);
  await run(10000);
  assert.ok(gaps(polls().slice(c0)).every(g => g === 2) && polls().length >= c0 + 5, `y cada 2 s (${gaps(polls().slice(c0))})`);
  assert.equal(n.socks.length, 2, 'un WebSocket nuevo, al mismo servidor');
  assert.equal(n.to(B).length, 0); assert.equal(src.onBackup, false);
});

test('un servidor cuyo WebSocket nunca trae `transactions` (un nodo propio): sondeo cada 2 s desde el principio, y sus txs llegan a la escena', async t => {
  let k = 0;
  const desc = Object.getOwnPropertyDescriptor(BODY, '/api/mempool/recent');
  Object.defineProperty(BODY, '/api/mempool/recent', { configurable: true, enumerable: true, get: () => [{ txid: (++k).toString(16).padStart(64, '0'), fee: 300, vsize: 150, value: 1e5 }] });
  t.after(() => Object.defineProperty(BODY, '/api/mempool/recent', desc));
  const n = net(), { src, ev } = await live(t, n), got = [];
  src.on('tx', l => got.push(...l));
  const say = o => n.socks.at(-1).onmessage?.({ data: JSON.stringify(o) });
  for (let i = 0; i < 60; i++) { say({ mempoolInfo: { size: 10, bytes: 1000 } }); await run(1000); }
  const polls = n.to(A, /mempool\/recent/), g = gaps(polls);
  assert.equal(ev.status.at(-1), 'ok'); assert.equal(src.health().ws, true, 'el WebSocket está vivo (solo que no trae txs)');
  assert.ok(polls.length >= 29 && g.every(x => x === 2), `un sondeo cada 2 s, nunca a 15 s (${g})`);
  assert.ok(got.length >= 29, `las txs del sondeo llegan (${got.length})`);
  // la pestaña se oculta: ni un sondeo; vuelve: en ≤ 2 s se sondea otra vez, y sigue cada 2 s
  doc.hidden = true; const c0 = n.to(A, /mempool\/recent/).length;
  await run(20000);
  assert.equal(n.to(A, /mempool\/recent/).length, c0, 'oculta: nada');
  doc.hidden = false; const t0 = Date.now();
  await run(10000);
  const after = n.to(A, /mempool\/recent/).slice(c0);
  assert.ok(after.length >= 4 && after[0].t - t0 <= 2000 && gaps(after).every(x => x === 2), `de vuelta, cada 2 s (${after.map(c => (c.t - t0) / 1000)})`);
});

test('cableado: una franja para «sin conexión», con «Reintentar»; bloqueada reintenta sola cada minuto; sw.js sigue sin caché', () => {
  const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const main = read('src/main.js'), html = read('index.html');
  assert.match(html, /<div id="off"[^>]*role="status"[^>]*>.*<button id="off-r" type="button">Reintentar<\/button><button id="off-d"[^>]*hidden>Detalles<\/button><\/div>/);
  assert.match(main, /errTimer = setTimeout\(\(\) => setOff\(true\), 5000\);/, 'con o sin datos: la misma franja');
  assert.ok(!/showBanner/.test(main), 'el cartel de «Sin conexión» ya no existe');
  assert.match(main, /\$\('off-r'\)\.onclick = \(\) => \{\s*const x = \$\('off-r'\);\s*src\.retryNow\(\);/);
  assert.match(main, /offT = setInterval\(offTick, 15000\)/);
  assert.match(main, /if \(kLock && !gotData && \+\+offN % 4 === 0\) src\.retryNow\(\);/, '4 × 15 s');
  assert.match(main, /\$\('off-d'\)\.hidden = gotData \|\| kLock;/, '«Detalles» solo sin datos y sin bloquear');
  assert.match(main, /: offAt \? old && \[old\] : \[T`Conectando con \$\{connName\(\)\}…`/, 'el mosaico fantasma deja de decir «Conectando…»');
  const sw = read('sw.js').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  assert.ok(!/addEventListener\('fetch'|caches\./.test(sw), 'sw.js: ni fetch ni caché');
});
