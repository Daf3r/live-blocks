// node --test tests/source-slow.test.mjs — MempoolSource (src/api.js) con respuestas lentas, sin una sola
// petición real (fetch de mentira que contesta a trozos, con el reloj en la mano):
//  · una tx de varios megas por 3G lento termina de cargar: el plazo de 9 s cuenta hasta que el servidor
//    empieza a contestar, y el cuerpo va a su ritmo; se corta si se para, si gotea o si pasa del tope;
//  · «al principal le cuestan los bloques antiguos» caduca a los pocos minutos y se le vuelve a preguntar;
//  · la cobertura de la vista de tx: cuándo sale la consulta al respaldo, quién gana, qué pasa con un 404, y
//    lo que no sale nunca hacia el respaldo (txs seguidas, direcciones, la tx anterior de «Revisar mi tx»).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { MempoolSource } from '../src/api.js';

const A = 'https://principal.example', B = 'https://respaldo.example', ID = 'ab'.repeat(32), TIP = 900000;
globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
globalThis.location = { protocol: 'https:', origin: 'https://live-blocks.example' };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, language: 'es', languages: ['es'], userAgent: 'node' }, configurable: true, writable: true });
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
console.warn = () => {};

// Red de mentira. route(base, ruta) → { hang } (nunca contesta), { status } o { head, chunks, every, stallAt, headers }:
// las cabeceras llegan a los `head` ms y el cuerpo en `chunks` (textos), uno cada `every` ms; con stallAt = i
// se queda parado antes del trozo i. Respeta la señal de aborto, como el fetch de verdad.
function net(route) {
  const calls = [], enc = new TextEncoder();
  const fetch = (url, { signal } = {}) => new Promise((resolve, reject) => {
    const base = url.startsWith(A) ? A : B, path = url.slice(base.length), s = route(base, path) || { hang: true };
    const call = { base, path, t: Date.now(), aborted: false, sent: 0 };
    calls.push(call);
    const gone = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
    if (signal?.aborted) { call.aborted = true; return reject(gone()); }
    signal?.addEventListener('abort', () => { call.aborted = true; reject(gone()); }, { once: true });
    if (s.hang) return;
    setTimeout(() => {
      if (signal?.aborted) return;
      if (s.status && s.status !== 200) return resolve(new Response('no', { status: s.status }));
      const chunks = s.chunks || [JSON.stringify(s.json ?? {})];
      let i = 0, timer = 0;
      const body = new ReadableStream({
        start(c) {
          signal?.addEventListener('abort', () => { clearTimeout(timer); try { c.error(gone()); } catch { /* ya cerrado */ } }, { once: true });
          const next = () => {
            if (i >= chunks.length) return c.close();
            if (s.stallAt === i) return;
            const b = enc.encode(chunks[i++]); call.sent += b.byteLength; c.enqueue(b);
            timer = setTimeout(next, s.every || 0);
          };
          next();
        },
      });
      resolve(new Response(body, { status: 200, headers: s.headers || {} }));
    }, s.head || 0);
  });
  return { calls, fetch, to: (base, re = /./) => calls.filter(c => c.base === base && re.test(c.path)) };
}

const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
const run = async (ms, step = 500) => { for (let t = 0; t < ms; t += step) { mock.timers.tick(Math.min(step, ms - t)); await flush(); } };
function setup(t, n, opts = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1.7e12 });
  const old = globalThis.fetch; globalThis.fetch = n.fetch;
  const src = new MempoolSource({ base: A, ...opts });          // sin start(): solo las consultas sueltas
  t.after(() => { mock.timers.reset(); globalThis.fetch = old; });
  return src;
}
// El resultado de una promesa con la hora (del reloj de mentira) a la que acabó, sin dejarla sin atender.
const timed = p => { const o = { done: false }; p.then(v => Object.assign(o, { done: true, v, at: Date.now() }), e => Object.assign(o, { done: true, e, at: Date.now() })); return o; };
const T0 = 1.7e12, secs = o => (o.at - T0) / 1000;

// Una tx en JSON de `bytes` bytes, en trozos de `size`: lo que pesa es el relleno (como el testigo de una inscripción).
function bigTx(bytes, size) {
  const text = JSON.stringify({ txid: ID, version: 2, vin: [], vout: [], status: { confirmed: false }, pad: 'f'.repeat(bytes - 120) });
  const chunks = [];
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
  return chunks;
}

test('una tx de 6 MB por 3G lento (50 kB/s) termina de cargar: el plazo de 9 s cuenta solo hasta las cabeceras', async t => {
  const chunks = bigTx(6e6, 50e3), n = net(() => ({ head: 2000, chunks, every: 1000 })), src = setup(t, n);
  const r = timed(src.fetchTx(ID));
  await run(60000);
  assert.equal(r.done, false, 'al minuto sigue bajando (antes se rendía a los 9 s)');
  await run(70000);
  assert.ok(r.done && !r.e, `ha cargado (${r.e?.message || ''})`);
  assert.equal(r.v.txid, ID);
  assert.ok(secs(r) > 115 && secs(r) < 125, `a su ritmo: ${secs(r)} s`);
  assert.equal(n.calls.length, 1, 'una sola petición, sin reintentos');
});

test('10 MB por 3G lento también: y el sondeo de las seguidas (main) y «Revisar mi tx» (hex) usan la misma regla', async t => {
  const chunks = bigTx(10e6, 50e3), hex = Array.from({ length: 100 }, () => 'ab'.repeat(25e3));
  const n = net((base, path) => (path.endsWith('/hex') ? { head: 500, chunks: hex, every: 1000 } : { head: 8000, chunks, every: 1000 }));
  const src = setup(t, n);
  const a = timed(src.fetchTx(ID, { main: true })), b = timed(src.fetchPrevTx(ID));
  await run(215000);
  assert.ok(a.done && !a.e && a.v.txid === ID, `la tx de 10 MB, entera (${a.e?.message || ''})`);
  assert.ok(secs(a) > 200, `${secs(a)} s`);
  assert.ok(b.done && b.v?.length === 5e6, 'el hex de 5 MB (2,5 MB de tx), entero');
});

test('si el servidor no empieza a contestar, se corta a los 9 s como siempre', async t => {
  const n = net(() => ({ hang: true })), src = setup(t, n);
  const r = timed(src.fetchTx(ID));
  await run(8500);
  assert.equal(r.done, false);
  await run(1000);
  assert.ok(r.done && r.e?.late && r.e.kind === 'network', 'error de «tarda demasiado»');
  assert.ok(n.calls[0].aborted, 'y la petición se cancela');
});

test('un cuerpo que se queda parado se corta 9 s después del último trozo, no al acabar el tiempo de su tamaño', async t => {
  const chunks = bigTx(6e6, 50e3), n = net(() => ({ head: 1000, chunks, every: 1000, stallAt: 40 })), src = setup(t, n);
  const r = timed(src.fetchTx(ID));
  await run(45000);                                  // 1 s de cabeceras + 40 trozos (el último, a los 40 s): parado desde entonces
  assert.equal(r.done, false);
  await run(6000);
  assert.ok(r.done && r.e?.late, 'cortado');
  assert.ok(secs(r) >= 48.5 && secs(r) <= 50.5, `a los ${secs(r)} s`);
  assert.ok(n.calls[0].aborted);
});

test('un servidor que gotea (1 kB/s) no retiene la descarga: se corta en cuanto la media no llega', async t => {
  const chunks = Array.from({ length: 2000 }, () => 'x'.repeat(1000)), n = net(() => ({ chunks, every: 1000 })), src = setup(t, n);
  const r = timed(src.fetchTx(ID));
  await run(20000, 250);
  assert.ok(r.done && r.e?.late, 'cortado');
  assert.ok(secs(r) >= 9 && secs(r) <= 10.5, `a los ${secs(r)} s (9 s de margen + lo que da su tamaño)`);
  assert.ok(n.calls[0].sent < 12e3, `solo llegó a bajar ${n.calls[0].sent} bytes`);
});

test('el tope de tamaño sigue mandando: más de 24 MB se corta aunque llegue rápido', async t => {
  const mb = 'x'.repeat(1e6), n = net((base, path) => (path.includes('cd'.repeat(32))
    ? { chunks: ['{}'], headers: { 'content-length': String(25e6) } }
    : { chunks: Array.from({ length: 30 }, () => mb), every: 10 }));
  const src = setup(t, n);
  const a = timed(src.fetchTx(ID)), b = timed(src.fetchTx('cd'.repeat(32)));
  await run(2000, 10);
  for (const r of [a, b]) assert.ok(r.done && r.e?.big && r.e.kind === 'format', 'respuesta demasiado grande');
  assert.ok(n.calls[0].sent <= 25e6, `se dejó de leer al pasar el tope (${n.calls[0].sent} bytes)`);
});

test('lo demás no cambia: una consulta normal sigue teniendo su plazo total, cuerpo incluido', async t => {
  const chunks = bigTx(2e6, 50e3), n = net(() => ({ head: 1000, chunks, every: 1000 })), src = setup(t, n);
  const st = timed(src.fetchTxStatus(ID)), any = timed(src.json('/api/v1/statistics/2h', 4000));
  await run(3500);
  assert.equal(any.done, false);
  await run(1000);
  assert.ok(any.done && any.e?.late, 'json() a secas: 4 s en total');
  await run(5000);
  assert.ok(st.done && st.e?.late && secs(st) >= 9 && secs(st) <= 9.6, 'el estado de una tx: 9 s en total');
});

test('con cobertura: una tx grande que el principal va dando despacio llega aunque el respaldo no conteste', async t => {
  const chunks = bigTx(3e6, 50e3);
  const n = net(base => (base === A ? { head: 500, chunks, every: 1000 } : { hang: true })), src = setup(t, n, { backup: B, auto: true });
  const r = timed(src.fetchTx(ID));
  await run(70000);
  assert.ok(r.done && !r.e && r.v.txid === ID, `llega por el principal (${r.e?.message || ''})`);
  assert.equal(n.to(A).length, 1);
  assert.equal(n.to(B).length, 1, 'la cobertura sale a los 3 s, como antes…');
  assert.ok(n.to(B)[0].aborted, '…y se cancela al ganar el principal');
});

// ---------- bloques antiguos (fetchBlockSummary) ----------
const hash = h => h.toString(16).padStart(64, '0');
const summary = [{ txid: 'aa'.repeat(32), fee: 0, vsize: 200, value: 3.125e8 }, { txid: 'bb'.repeat(32), fee: 500, vsize: 141, value: 1e5 }];
const old = h => src => timed(src.fetchBlockSummary(hash(h), { height: h }));

test('«al principal le cuestan los bloques antiguos» caduca: pasados unos minutos se le vuelve a preguntar', async t => {
  let slow = true;
  const n = net(base => (base === A && slow ? { hang: true } : { json: summary }));
  const src = setup(t, n, { backup: B, auto: true });
  src.tip = { height: TIP };
  // 1) un bloque antiguo: el principal agota sus 12 s y lo da el respaldo
  let r = old(TIP - 500)(src);
  await run(13000);
  assert.ok(r.done && r.v?.length === 2, 'lo da el respaldo');
  assert.equal(n.to(A).length, 1); assert.equal(n.to(B).length, 1);
  assert.equal(src.slowOld, true);
  // 2) acto seguido, otro antiguo va directo al respaldo; uno reciente, al principal
  r = old(TIP - 400)(src);
  await run(500);
  assert.ok(r.done && r.v?.length === 2);
  assert.equal(n.to(A).length, 1, 'al principal no se le vuelve a pedir enseguida');
  assert.equal(n.to(B).length, 2);
  slow = false;
  r = old(TIP - 3)(src);
  await run(500);
  assert.equal(n.to(A).length, 2, 'un bloque reciente siempre se le pide al principal');
  assert.equal(n.to(B).length, 2);
  // 3) a los 4 min sigue recordándolo; a los 5 min y pico ya no: vuelve a preguntarle, y esta vez contesta
  await run(4 * 60000 - 14000, 5000);
  assert.equal(src.slowOld, true);
  r = old(TIP - 300)(src);
  await run(500);
  assert.equal(n.to(A).length, 2); assert.equal(n.to(B).length, 3);
  await run(75000, 5000);
  assert.equal(src.slowOld, false, 'ha caducado');
  r = old(TIP - 200)(src);
  await run(500);
  assert.ok(r.done && r.v?.length === 2);
  assert.equal(n.to(A).length, 3, 'el principal vuelve a tener su oportunidad');
  assert.equal(n.to(B).length, 3, 'y como contesta, el respaldo no se entera de qué bloque miras');
  assert.equal(src.slowOld, false);
});

test('si el principal sigue lento al volver a probar, se recuerda otros pocos minutos (no toda la sesión)', async t => {
  const n = net(base => (base === A ? { hang: true } : { json: summary })), src = setup(t, n, { backup: B, auto: true });
  src.tip = { height: TIP };
  old(TIP - 500)(src);
  await run(13000);
  await run(6 * 60000, 5000);
  assert.equal(src.slowOld, false);
  const r = old(TIP - 499)(src);
  await run(13000);
  assert.ok(r.done && r.v?.length === 2);
  assert.equal(n.to(A).length, 2); assert.equal(src.slowOld, true);
  const calls = n.to(A).length;
  for (let i = 0; i < 5; i++) { old(TIP - 100 - i)(src); await run(500); }
  assert.equal(n.to(A).length, calls, 'mientras dura, los antiguos van al respaldo');
});

// ---------- la cobertura (hedged): a qué servidor sale cada consulta ----------
const ST = { json: { confirmed: true, block_height: TIP - 3, block_hash: 'cd'.repeat(32), block_time: 1.7e9 } };

test('cobertura: si el principal tarda más de 3 s, la misma consulta sale al respaldo; gana el primero y el otro se cancela', async t => {
  const n = net(base => (base === A ? { head: 6000, ...ST } : { head: 200, ...ST })), src = setup(t, n, { backup: B, auto: true });
  const r = timed(src.fetchTxStatus(ID));
  await run(2500);
  assert.equal(n.to(B).length, 0, 'antes de 3 s el respaldo no sabe nada');
  await run(1000);
  assert.ok(r.done && r.v.confirmed && secs(r) >= 3 && secs(r) < 3.6, `contesta el respaldo (${secs(r)} s)`);
  assert.equal(n.to(B).length, 1); assert.ok(n.to(A)[0].aborted, 'la del principal se cancela');
  // durante un minuto, la cobertura sale casi a la vez (el principal va lento)
  const r2 = timed(src.fetchTxStatus(ID));
  await run(500, 50);
  assert.ok(r2.done && secs(r2) - secs(r) < 1.2, 'la siguiente no espera otros 3 s');
  assert.equal(n.to(B).length, 2);
  // …y pasado el minuto vuelve a darle sus 3 s al principal
  await run(61000, 1000);
  const c = n.to(B).length; timed(src.fetchTxStatus(ID));
  await run(2500);
  assert.equal(n.to(B).length, c);
});

test('cobertura: si el principal contesta a tiempo, el respaldo no se entera', async t => {
  const n = net(base => (base === A ? { head: 1500, ...ST } : ST)), src = setup(t, n, { backup: B, auto: true });
  const r = timed(src.fetchTxStatus(ID));
  await run(10000);
  assert.ok(r.done && r.v.confirmed);
  assert.equal(n.to(A).length, 1); assert.equal(n.to(B).length, 0);
});

test('cobertura: un 404 del principal es una respuesta (no se pregunta a nadie más); un 503, no (sale al respaldo al momento)', async t => {
  let code = 404;
  const n = net(base => (base === A ? { head: 100, status: code } : { head: 100, ...ST })), src = setup(t, n, { backup: B, auto: true });
  const r = timed(src.fetchTxStatus(ID));
  await run(10000);
  assert.ok(r.done && r.e?.status === 404, 'el 404 llega tal cual');
  assert.equal(n.to(B).length, 0);
  code = 503;
  const r2 = timed(src.fetchTxStatus(ID));
  await run(600, 50);
  assert.ok(r2.done && r2.v?.confirmed, 'con un 503 contesta el respaldo, sin esperar los 3 s');
  assert.equal(n.to(B).length, 1);
});

test('cobertura: si fallan los dos, cuenta el error del principal', async t => {
  const n = net(base => ({ head: 100, status: base === A ? 502 : 500 })), src = setup(t, n, { backup: B, auto: true });
  const r = timed(src.fetchTxStatus(ID));
  await run(2000, 50);
  assert.ok(r.done && r.e?.status === 502 && r.e.both === true);
});

test('sin respaldo automático, o para lo privado, nunca se pregunta al respaldo: ni aunque el principal no conteste', async t => {
  const ADDR = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
  // 1) respaldo apagado: la vista de una tx espera al principal y falla; el respaldo, ni una petición
  let n = net(base => (base === A ? { hang: true } : ST)), src = setup(t, n, { backup: B, auto: false });
  const r = timed(src.fetchTxStatus(ID));
  await run(10000);
  assert.ok(r.done && r.e?.late);
  assert.equal(n.to(B).length, 0);
  // 2) respaldo encendido: lo de las txs seguidas (main), «Mirar más allá» (dirección) y «Revisar mi tx» (hex), solo al principal
  n = net(base => (base === A ? { hang: true } : ST)); globalThis.fetch = n.fetch;
  src = new MempoolSource({ base: A, backup: B, auto: true });
  const all = [timed(src.fetchTxStatus(ID, { main: true })), timed(src.fetchTx(ID, { main: true })), timed(src.fetchAddrUses(ADDR)), timed(src.fetchPrevTx(ID))];
  await run(10000);
  assert.ok(all.every(x => x.done), 'todas acaban (con error o null)');
  assert.ok(all[0].e?.late && all[1].e?.late); assert.equal(all[2].v, null); assert.equal(all[3].v, null);
  assert.equal(n.to(B).length, 0, 'el respaldo no ve ni la tx seguida, ni la dirección, ni la tx anterior');
  assert.equal(n.to(A).length, 4);
  // 3) y con el respaldo contestando en lugar del principal, las dos últimas ni se piden
  src.onBackup = true;
  assert.equal(await src.fetchAddrUses(ADDR), null); assert.equal(await src.fetchPrevTx(ID), null);
  assert.equal(n.calls.length, 4);
});
