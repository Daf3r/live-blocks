// node --test tests/relay-life.test.mjs — el relé de avisos de principio a fin, con un nodo mempool
// FALSO y un servicio push FALSO, ambos locales, y la app hablando como la de verdad: con sobres
// sellados por src/seal.js. Suscribirse, ver el bloque, enviar el aviso cifrado y firmado, borrarlo
// todo después, caducar a las 72 h, borrar a mano, «lo que guarda de mí», límites, ritmo por red
// (/24 y /64), txids que el nodo no conoce, tope de consultas al nodo, repeticiones, nodo caído,
// reorganizaciones, puesta al día despacio tras estar parado y reinicio. Nada sale de 127.0.0.1.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRelay } from '../relay/server.mjs';
import { genVapid, PAD } from '../relay/push.mjs';
import { genSeal, REQ_LEN, RES_LEN } from '../relay/seal.mjs';
import { fakeNode, fakePush, call, op, rid, nonce } from './helpers/relay-fakes.mjs';

const ORIGIN = 'https://live-blocks.polarzero.dev', H = 3600e3;

async function setup(t, over = {}) {
  const vapid = genVapid(), sealKey = genSeal(), node = await fakeNode(), push = await fakePush({ vapidKey: vapid.publicKey });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-relay-'));
  let T = 1_800_000_000_000;
  const clock = { now: () => T, add: ms => { T += ms; } };
  const opts = { stateDir: dir, vapid, seal: [sealKey], tagKey: crypto.randomBytes(32), mempool: node.url, now: clock.now, auto: false, lookup: null,
    endpointCheck: u => (typeof u === 'string' && u.startsWith(push.url + '/p/') && u.length < 200 ? u : null), ...over };
  let relay = createRelay(opts);
  const base = `http://127.0.0.1:${(await relay.listen(0, '127.0.0.1')).port}`;
  const env = { node, push, dir, clock, vapid, sealKey, base, opts, get relay() { return relay; } };
  env.restart = async (more = {}) => { await relay.close(); relay = createRelay({ ...opts, ...more }); env.base = `http://127.0.0.1:${(await relay.listen(0, '127.0.0.1')).port}`; };
  env.op = (msg, extra = {}) => op(env.base, sealKey.pub, msg, { t: Math.floor(T / 1000), ...extra });
  env.subscribe = (s, tx, { secret, ...extra } = {}) => env.op({ op: 'sub', tx, e: s.endpoint, p: s.keys.p256dh, a: s.keys.auth, vk: vapid.publicKey, ...(secret && { s: secret }) }, extra);
  env.me = (secret, extra) => env.op({ op: 'me', s: secret }, extra);
  env.block = async () => { assert.equal(await relay.poll(), true, 'el relé ve el bloque'); await relay.flush(); };
  env.disk = async () => { await relay.save(); return fs.readFileSync(path.join(dir, 'state.json'), 'utf8'); };
  t.after(async () => { await relay.close(); await node.close(); await push.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return env;
}
const pending = (env, n = 1) => Array.from({ length: n }, () => { const tx = rid(); env.node.mempool.add(tx); return tx; });

test('claves públicas, salud, CORS y cabeceras: solo el origen de la web, nada en caché', async t => {
  const env = await setup(t);
  const k = await call(env.base, 'GET', '/v1/key', { origin: null });
  assert.equal(k.status, 200);
  assert.deepEqual(k.json, { v: 1, seal: [env.sealKey.pub], vapid: env.vapid.publicKey });
  assert.equal(k.headers['cache-control'], 'no-store');
  assert.equal(k.headers['x-content-type-options'], 'nosniff');
  assert.equal(k.headers['referrer-policy'], 'no-referrer');
  assert.equal(k.headers['access-control-allow-origin'], undefined, 'sin Origin no hay CORS');
  assert.deepEqual((await call(env.base, 'GET', '/v1/health')).json, { ok: true });
  const pre = await call(env.base, 'OPTIONS', '/v1/op', { headers: { 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers['access-control-allow-origin'], ORIGIN);
  assert.equal(pre.headers['access-control-allow-methods'], 'GET, POST');
  assert.equal(pre.headers['access-control-allow-headers'], 'Content-Type', 'ni Authorization: el secreto va dentro del sobre');
  assert.equal(pre.headers.vary, 'Origin');
  assert.equal(pre.headers['access-control-allow-credentials'], undefined, 'sin cookies ni credenciales');
  for (const origin of ['https://evil.example', 'http://localhost:8000', 'null']) {
    const r = await call(env.base, 'OPTIONS', '/v1/op', { origin, headers: { 'access-control-request-method': 'POST' } });
    assert.equal(r.status, 403, origin);
    assert.equal(r.headers['access-control-allow-origin'], undefined);
    assert.equal((await call(env.base, 'GET', '/v1/key', { origin })).status, 403);
  }
  const s = env.push.sub(), tx = pending(env)[0];
  assert.equal((await env.subscribe(s, tx, { origin: null })).status, 403, 'operar exige el Origin de la web');
  assert.equal((await call(env.base, 'GET', '/v1/op')).status, 405);
  assert.equal((await call(env.base, 'GET', '/nada')).status, 404);
  assert.equal((await call(env.base, 'GET', '/v1/sub')).status, 404, 'la API sin sellar ya no existe');
  assert.equal((await call(env.base, 'PUT', '/v1/key')).status, 405);
});

test('localhost solo si se pide (DEV_LOCALHOST) para probar en local', async t => {
  const env = await setup(t, { devLocal: true });
  const r = await call(env.base, 'GET', '/v1/key', { origin: 'http://localhost:8000' });
  assert.equal(r.status, 200);
  assert.equal(r.headers['access-control-allow-origin'], 'http://localhost:8000');
  assert.equal((await call(env.base, 'GET', '/v1/key', { origin: 'http://localhost.evil.example' })).status, 403);
});

test('el sobre, visto desde en medio: mismo tamaño, misma ruta y 200 sea lo que sea; nada en claro', async t => {
  const env = await setup(t, { maxSubs: 1 });
  const s = env.push.sub(), [tx, tx2] = pending(env, 2);
  const runs = [await env.subscribe(s, tx), await env.subscribe(env.push.sub(), tx2), await env.me('x'.repeat(43)), await env.op({ op: 'del', s: 'y'.repeat(43), tx }), await env.op({ op: 'wipe', s: 'z'.repeat(43) })];
  assert.deepEqual(runs.map(r => r.in.s), [200, 503, 404, 404, 200], 'dentro: alta, lleno, no existe, no existe, borrado');
  for (const r of runs) {
    assert.equal(r.status, 200, 'fuera, siempre 200');
    assert.equal(r.sent.length, REQ_LEN);
    assert.equal(r.raw.length, RES_LEN);
    assert.equal(r.headers['content-type'], 'application/octet-stream');
    for (const leak of [tx, tx2, s.endpoint, s.keys.p256dh, '"sub"', '"me"']) {
      assert.ok(!r.sent.includes(leak) && !r.raw.includes(leak), 'ni el txid, ni el endpoint, ni la operación');
    }
  }
  assert.match(runs[0].in.secret, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(!runs[0].raw.includes(runs[0].in.secret), 'el secreto vuelve sellado');
});

test('sobres malos: tipo, tamaño, manipulado, para otra clave, repetido, reloj fuera', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [tx] = pending(env);
  const msg = { op: 'sub', tx, e: s.endpoint, p: s.keys.p256dh, a: s.keys.auth, vk: env.vapid.publicKey };
  const good = await env.op({ op: 'wipe', s: 'q'.repeat(43) });
  assert.equal((await call(env.base, 'POST', '/v1/op', { body: good.sent, headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await call(env.base, 'POST', '/v1/op', { body: good.sent.subarray(0, 1000) })).json.error, 'seal', 'tamaño distinto');
  const big = await call(env.base, 'POST', '/v1/op', { body: Buffer.concat([good.sent, Buffer.alloc(10)]) });
  assert.equal(big.status, 413);
  for (const at of [0, 3, 20, 80, 200, REQ_LEN - 1]) {
    const r = await env.op(msg, { tamper: b => { b[at] ^= 1; } });
    assert.equal(r.status, 400, `byte ${at} cambiado`);
    assert.match(r.json.error, /^(seal|kid)$/);
  }
  const other = await op(env.base, genSeal().pub, msg, { t: Math.floor(env.clock.now() / 1000) });
  assert.equal(other.status, 400); assert.equal(other.json.error, 'kid', 'sellado para otra clave');
  // repetido: el mismo sobre, byte a byte
  const once = await env.subscribe(s, tx);
  assert.equal(once.in.s, 200);
  const again = await call(env.base, 'POST', '/v1/op', { body: once.sent });
  assert.equal(again.status, 409); assert.equal(again.json.error, 'replay');
  // el mismo nonce en otro sobre, también
  const n = nonce();
  assert.equal((await env.me(once.in.secret, { n })).status, 200);
  assert.equal((await env.op({ op: 'me', s: once.in.secret }, { n })).status, 409);
  // reloj: fuera de ±120 s se dice (sellado) la hora del relé, y nada cambia
  const late = await env.op({ op: 'wipe', s: once.in.secret }, { t: Math.floor(env.clock.now() / 1000) - 121 });
  assert.equal(late.in.s, 400); assert.equal(late.in.error, 'clock'); assert.equal(late.in.now, Math.floor(env.clock.now() / 1000));
  assert.equal(env.relay.stats().subs, 1, 'un sobre viejo no borra nada');
  assert.equal((await env.op({ op: 'nada', s: once.in.secret })).in.error, 'op');
  assert.equal((await env.op({ op: 'me', s: 'corto' })).in.error, 'bad_secret');
  // la clave VAPID con la que se suscribió el navegador tiene que ser la del relé
  const vk = await env.subscribe(env.push.sub(), pending(env)[0], {});
  assert.equal(vk.in.s, 200);
  const bad = await env.op({ ...msg, tx: pending(env)[0], e: env.push.sub().endpoint, vk: genVapid().publicKey });
  assert.equal(bad.in.error, 'vapid', 'alguien cambió la clave VAPID por el camino');
});

test('ciclo completo: suscribirse, bloque, aviso cifrado y firmado; en disco, ni un txid', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [tx, other] = pending(env, 2);
  const r = await env.subscribe(s, tx, { ip: '203.0.113.7', headers: { 'user-agent': 'Mozilla/5.0 (iPhone) Prueba' } });
  assert.equal(r.in.s, 200, JSON.stringify(r.in));
  assert.equal(r.in.n, 1);
  assert.equal(env.node.hits.status, 1, 'al suscribir, una consulta: ¿ya estaba confirmada?');
  const raw = await env.disk(), file = path.join(env.dir, 'state.json');
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.ok(raw.includes(s.endpoint), 'el endpoint sí (sin él no se puede enviar)');
  assert.ok(!raw.includes(tx), 'el txid, no');
  assert.ok(raw.includes(env.relay.tagOf(tx)), 'su etiqueta (HMAC con la clave del relé)');
  assert.notEqual(env.relay.tagOf(tx), crypto.createHash('sha256').update(tx).digest('base64url'), 'no es un hash simple');
  for (const leak of ['203.0.113.7', 'Mozilla', 'iPhone', r.in.secret, ORIGIN]) assert.ok(!raw.includes(leak), `no guarda ${leak}`);
  assert.ok(!raw.split(s.endpoint).join('').includes('127.0.0.1'), 'ni la IP de la conexión');
  const j = JSON.parse(raw);
  assert.deepEqual(Object.keys(j.subs[0]).sort(), ['a', 'c', 'e', 'id', 'p', 't'], 'por suscripción: endpoint, claves, txs, creada');
  assert.deepEqual(Object.keys(j.subs[0].t[0]).sort(), ['g', 'x'], 'por tx: etiqueta y caducidad');
  assert.equal(j.subs[0].c % H, 0, 'la fecha de creación, redondeada a la hora');

  env.node.mine([other], 50);
  await env.block();
  assert.equal(env.push.got.length, 0, 'un bloque sin ella: nada');
  const blk = env.node.mine([tx], 300);
  await env.block();
  assert.equal(env.push.got.length, 1);
  const g = env.push.got[0];
  assert.deepEqual(g.msg, { v: 1, tx, h: blk.h }, 'el navegador lo descifra: solo txid y altura');
  assert.equal(g.size, 86 + PAD + 16, 'todos los avisos miden lo mismo');
  assert.equal(g.headers['content-encoding'], 'aes128gcm');
  assert.equal(g.headers.urgency, 'high');
  assert.equal(g.headers.ttl, String(12 * 3600));
  assert.equal(g.headers.topic, undefined, 'sin Topic: no se le da al servicio push nada del txid');
  assert.equal(g.headers['user-agent'], undefined);
  assert.equal(g.jwt?.aud, env.push.url, 'JWT VAPID válido, para el origen del servicio push');
  assert.equal(g.jwt.sub, 'https://live-blocks.polarzero.dev');
  assert.ok(g.jwt.exp * 1000 - Date.now() <= 24 * H);
  assert.equal(env.relay.stats().subs, 0, 'después: la tx y la suscripción, borradas');
  assert.equal((await env.me(r.in.secret)).in.s, 404);
  const after = await env.disk();
  assert.ok(!after.includes(s.endpoint) && !after.includes(env.relay.tagOf(tx)), 'ni rastro en disco');
  env.node.mine([], 10);
  await env.block();
  assert.equal(env.push.got.length, 1, 'otro bloque: no se repite');
});

test('«lo que el relé guarda de mí»: exactamente el registro, y nada más', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [a, b] = pending(env, 2);
  const { secret } = (await env.subscribe(s, a)).in;
  env.clock.add(2 * H);
  await env.subscribe(s, b, { secret });
  const me = (await env.me(secret)).in;
  const T0 = 1_800_000_000_000;
  assert.deepEqual(me, { s: 200, n: 2, x0: T0 + 72 * H, x1: T0 + 74 * H, c: Math.floor(T0 / H) * H, q: 0, svc: '127.0.0.1',
    fp: crypto.createHash('sha256').update(s.endpoint).digest('hex').slice(0, 8) });
  assert.equal((await env.me('w'.repeat(43))).in.s, 404, 'con otro secreto, nada');
});

test('ya confirmada al suscribir: se dice y no se guarda nada', async t => {
  const env = await setup(t);
  const tx = pending(env)[0], blk = env.node.mine([tx]);
  const r = await env.subscribe(env.push.sub(), tx);
  assert.deepEqual(r.in, { s: 200, confirmed: true, h: blk.h });
  assert.equal(env.relay.stats().subs, 0);
  assert.equal(env.relay.stats().txids, 0);
});

test('vigilancia por bloques: 50 personas con la misma tx son una entrada y el bloque cuesta 3 peticiones', async t => {
  const env = await setup(t, { createsPerHour: 1000, perMin: 1000 });
  const [tx] = pending(env);
  const subs = Array.from({ length: 50 }, () => env.push.sub());
  for (const s of subs) assert.equal((await env.subscribe(s, tx)).in.s, 200);
  assert.equal(env.node.hits.status, 1, 'la misma tx: una sola consulta, para la primera');
  assert.equal(env.relay.stats().txids, 1);
  await env.relay.poll();                                  // primera vez: la punta
  const before = env.node.total();
  env.node.mine([tx], 2000);
  await env.block();
  assert.equal(env.node.total() - before, 3, 'punta + bloque + su lista de txids');
  assert.equal(env.push.got.length, 50);
  assert.ok(env.push.got.every(g => g.msg?.tx === tx));
  assert.ok(env.push.peak <= 8, `como mucho 8 envíos a la vez (${env.push.peak})`);
  const b2 = env.node.total();
  await env.relay.poll();
  assert.equal(env.node.total() - b2, 1, 'sin bloque nuevo: solo la punta');
});

test('sin nada que vigilar, el relé no pregunta nada al nodo', async t => {
  const env = await setup(t);
  for (let i = 0; i < 5; i++) { env.clock.add(30e3); await env.relay.tick(); }
  assert.equal(env.node.total(), 0);
});

test('el servicio push dice 410/404: la suscripción entera se borra', async t => {
  const env = await setup(t);
  for (const code of [410, 404]) {
    const s = env.push.sub(), [a, b] = pending(env, 2);
    const r = await env.subscribe(s, a);
    await env.subscribe(s, b, { secret: r.in.secret });
    env.push.status(s.id, code);
    env.node.mine([a]);
    await env.block();
    assert.equal(env.relay.stats().subs, 0, `${code}: fuera`);
    assert.equal(env.relay.stats().txids, 0, 'también la otra tx');
  }
});

test('429/5xx: reintenta con espera (y respeta Retry-After), con el aviso ya cifrado en disco; 4xx: no insiste', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [tx] = pending(env);
  await env.subscribe(s, tx);
  await env.relay.poll();
  env.push.status(s.id, 429, { 'retry-after': '120' });
  env.node.mine([tx]);
  await env.block();
  assert.equal(env.push.got.length, 1);
  const raw = await env.disk(), q = JSON.parse(raw).subs[0].t[0];
  assert.ok(!raw.includes(tx), 'esperando a salir, tampoco hay txid en disco');
  assert.equal(Buffer.from(q.m, 'base64url').length, 86 + PAD + 16, 'el aviso, ya cifrado para el navegador');
  await env.restart();                                     // y sobrevive a un reinicio
  await env.relay.flush();
  assert.equal(env.push.got.length, 1, 'no reintenta antes de tiempo');
  env.clock.add(60e3); await env.relay.flush();
  assert.equal(env.push.got.length, 1, 'Retry-After: 120 s');
  env.push.status(s.id, 503);
  env.clock.add(61e3); await env.relay.flush();
  assert.equal(env.push.got.length, 2);
  env.push.status(s.id, 201);
  env.clock.add(31e3); await env.relay.flush();
  assert.equal(env.push.got.length, 2, 'segundo reintento: 60 s');
  env.clock.add(30e3); await env.relay.flush();
  assert.equal(env.push.got.length, 3);
  assert.deepEqual(env.push.got[2].msg, env.push.got[0].msg, 'el mismo aviso, tras el reinicio');
  assert.equal(env.relay.stats().subs, 0, 'entregado: borrado');
  const s2 = env.push.sub(), [tx2] = pending(env);
  await env.subscribe(s2, tx2);
  env.push.status(s2.id, 403);
  env.node.mine([tx2]);
  await env.block();
  env.clock.add(H); await env.relay.flush();
  assert.equal(env.push.got.filter(g => g.id === s2.id).length, 1, 'un 403 (p. ej. VAPID que no casa) no se reintenta');
  assert.equal(env.relay.stats().txids, 0);
});

test('LOG_PUSH: el diagnóstico dice estado y motivo, y no suelta ni un identificador', async t => {
  const lines = [];
  const env = await setup(t, { debug: true, log: m => lines.push(String(m)) });
  const s = env.push.sub(), [tx] = pending(env);
  await env.subscribe(s, tx);
  env.push.status(s.id, 403, {}, '{"reason":"BadJwtToken"}');
  env.node.mine([tx]);
  await env.block();
  env.clock.add(H); await env.relay.flush();
  const all = lines.join('\n');
  assert.match(all, /op sub → 200/);
  assert.match(all, /alta: otro · 1 tx/);
  assert.match(all, /bloque \d+: 1 tx vigilada confirmada/);
  assert.match(all, /HTTP 403 \(BadJwtToken\) · descartado/);
  for (const secret of [tx, s.id, s.endpoint, s.keys.p256dh, s.keys.auth, env.push.url, '127.0.0.1']) assert.ok(!all.includes(secret), 'el diagnóstico no contiene ' + secret.slice(0, 12));
  // apagado por defecto: sin la opción no sale nada de esto
  const q = [];
  const env2 = await setup(t, { log: m => q.push(String(m)) });
  const s2 = env2.push.sub(), [tx2] = pending(env2);
  await env2.subscribe(s2, tx2);
  env2.push.status(s2.id, 403, {}, '{"reason":"BadJwtToken"}');
  env2.node.mine([tx2]);
  await env2.block();
  env2.clock.add(H); await env2.relay.flush();
  assert.deepEqual(q, []);
});

test('aviso de prueba: uno, ahora, sin txid y del mismo tamaño, por el camino de verdad; nada nuevo en disco', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [tx] = pending(env);
  const sub = await env.subscribe(s, tx);
  assert.equal(sub.in.x, env.clock.now() + 72 * H, 'el alta dice cuándo caduca');
  const { secret } = sub.in;
  const file = path.join(env.dir, 'state.json'), before = await env.disk(), mtime = fs.statSync(file).mtimeMs;
  const r = await env.op({ op: 'ping', s: secret });
  assert.equal(r.status, 200);
  assert.equal(r.sent.length, REQ_LEN, 'fuera, un sobre como los demás');
  assert.equal(r.raw.length, RES_LEN);
  assert.deepEqual(r.in, { s: 200, sent: true, svc: 'otro', code: 201 });
  assert.equal(env.push.got.length, 1);
  const g = env.push.got[0];
  assert.deepEqual(g.msg, { v: 1, ping: 1 }, 'el navegador lo descifra: ni txid ni altura');
  assert.equal(g.size, 86 + PAD + 16, 'mide lo mismo que un aviso de verdad');
  assert.equal(g.headers.ttl, '120', 'si no llega en 2 minutos, ya no vale como prueba');
  assert.equal(g.headers.urgency, 'high');
  assert.equal(g.headers.topic, undefined);
  assert.equal(g.jwt?.aud, env.push.url, 'firmado con VAPID, como los de verdad');
  assert.ok(!r.raw.includes(tx) && !r.sent.includes(tx));
  for (const leak of [tx, s.endpoint, s.id, secret]) assert.ok(!JSON.stringify(r.in).includes(leak), 'la respuesta no lleva identificadores');
  await env.relay.save();
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'el estado en disco, igual');
  assert.equal(fs.statSync(file).mtimeMs, mtime, 'ni se ha vuelto a escribir');
  // y la tx sigue vigilada: al confirmarse, su aviso
  env.node.mine([tx]);
  await env.block();
  assert.deepEqual(env.push.got.map(x => Object.keys(x.msg).sort().join()), ['ping,v', 'h,tx,v']);
  assert.equal((await env.op({ op: 'ping', s: secret })).in.s, 404, 'avisada y borrada: ya no hay a quién probar');
  assert.equal((await env.op({ op: 'ping', s: 'k'.repeat(43) })).in.error, 'gone', 'con otro secreto, nada');
});

test('aviso de prueba: 1 por minuto y 5 por hora por suscripción, y un tope global; cuánto falta, dicho', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [tx] = pending(env);
  const { secret } = (await env.subscribe(s, tx)).in;
  const ping = () => env.op({ op: 'ping', s: secret });
  assert.equal((await ping()).in.s, 200);
  assert.deepEqual((await ping()).in, { s: 429, error: 'rate', wait: 60 }, 'otra en el mismo minuto, no');
  env.clock.add(45e3);
  assert.deepEqual((await ping()).in, { s: 429, error: 'rate', wait: 15 });
  for (let i = 0; i < 4; i++) { env.clock.add(61e3); assert.equal((await ping()).in.s, 200, `prueba ${i + 2}`); }
  env.clock.add(61e3);
  const sixth = (await ping()).in;
  assert.equal(sixth.s, 429); assert.equal(sixth.error, 'rate');
  assert.ok(sixth.wait > 60 && sixth.wait <= 3600, `la sexta en la hora espera a que pase la hora (${sixth.wait} s)`);
  assert.equal(env.push.got.length, 5, 'solo salieron 5');
  env.clock.add(sixth.wait * 1000);
  assert.equal((await ping()).in.s, 200, 'pasada la hora, otra vez');
  assert.ok(env.relay.stats().pings <= 1, 'las cuentas, solo en memoria y por suscripción');
  // tope global
  const env2 = await setup(t, { globalPingsPerHour: 2 });
  const secrets = [];
  for (let i = 0; i < 3; i++) secrets.push((await env2.subscribe(env2.push.sub(), pending(env2)[0])).in.secret);
  assert.equal((await env2.op({ op: 'ping', s: secrets[0] })).in.s, 200);
  assert.equal((await env2.op({ op: 'ping', s: secrets[1] })).in.s, 200);
  const third = (await env2.op({ op: 'ping', s: secrets[2] })).in;
  assert.equal(third.s, 429, 'el tope global también cuenta');
  assert.ok(third.wait > 0);
});

test('aviso de prueba que el servicio push rechaza: el motivo, útil y sin identificadores; 410 borra la suscripción', async t => {
  const lines = [];
  const env = await setup(t, { debug: true, log: m => lines.push(String(m)) });
  const cases = [[410, '', 'gone'], [404, '', 'gone'], [403, '{"reason":"BadJwtToken"}', 'auth'], [401, '', 'auth'], [429, '', 'rate'], [500, '', 'down'], [400, '{"reason":"BadDeviceToken"}', 'bad']];
  for (const [code, text, why] of cases) {
    const s = env.push.sub(), [tx] = pending(env);
    const { secret } = (await env.subscribe(s, tx)).in;
    env.push.status(s.id, code, {}, text);
    const r = (await env.op({ op: 'ping', s: secret })).in;
    const reason = /"reason":"(\w+)"/.exec(text)?.[1];
    assert.deepEqual(r, { s: 502, error: 'push', why, svc: 'otro', code, ...(reason && { reason }) }, `HTTP ${code}`);
    for (const leak of [tx, s.endpoint, s.id, secret, s.keys.p256dh]) assert.ok(!JSON.stringify(r).includes(leak));
    assert.equal((await env.me(secret)).in.s, why === 'gone' ? 404 : 200, why === 'gone' ? 'anulada: fuera del relé' : 'lo demás no borra nada');
  }
  const all = lines.join('\n');
  assert.match(all, /prueba → otro: HTTP 403 \(BadJwtToken\) · auth/);
  assert.match(all, /op ping → 502 push/);
  for (const k of ['127.0.0.1', env.push.url]) assert.ok(!all.includes(k), 'el diagnóstico no lleva direcciones');
});

test('SSRF: el relé no sigue redirecciones del servicio push', async t => {
  let hit = 0;
  const trap = http.createServer((q, r) => { hit++; r.end(); });
  await new Promise(r => trap.listen(0, '127.0.0.1', r));
  t.after(() => new Promise(r => trap.close(r)));
  const env = await setup(t);
  const s = env.push.sub(), [tx] = pending(env);
  await env.subscribe(s, tx);
  env.push.status(s.id, 307, { location: `http://127.0.0.1:${trap.address().port}/interno` });
  env.node.mine([tx]);
  await env.block();
  env.clock.add(H); await env.relay.flush();
  assert.equal(hit, 0, 'nadie llega a la dirección de la redirección');
  assert.equal(env.relay.stats().txids, 0, '3xx: se descarta');
});

test('con la política de verdad, un endpoint que no es de un servicio push conocido no entra', async t => {
  const env = await setup(t, { endpointCheck: undefined });
  const s = env.push.sub(), [tx] = pending(env);
  assert.equal((await env.subscribe(s, tx)).in.error, 'bad_endpoint');
  const r2 = await env.subscribe({ endpoint: 'https://fcm.googleapis.com/fcm/send/abcdefghijklmnopqrstu', keys: s.keys }, tx);
  assert.equal(r2.in.s, 200, 'uno de FCM sí');
});

test('caduca a las 72 h: la tx y la suscripción se borran solas', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [a, b] = pending(env, 2);
  const r = await env.subscribe(s, a);
  env.clock.add(24 * H);
  await env.subscribe(s, b, { secret: r.in.secret });
  env.clock.add(48 * H - 1000); env.relay.expire();
  assert.equal(env.relay.stats().txids, 2);
  env.clock.add(2000); env.relay.expire();
  assert.equal((await env.me(r.in.secret)).in.n, 1, 'la primera caducó; la segunda, aún no');
  env.clock.add(24 * H); env.relay.expire();
  assert.equal(env.relay.stats().subs, 0);
  assert.equal(JSON.parse(await env.disk()).subs.length, 0);
});

test('borrar: una tx («Dejar de avisar»), todo («Borrar todo») y con un secreto que no vale', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [a, b] = pending(env, 2);
  const { secret } = (await env.subscribe(s, a)).in;
  assert.equal((await env.subscribe(s, b, { secret })).in.n, 2);
  assert.equal((await env.op({ op: 'del', s: 'x'.repeat(43), tx: a })).in.s, 404);
  assert.equal((await env.op({ op: 'del', s: secret, tx: a }, { origin: null })).status, 403);
  assert.deepEqual((await env.op({ op: 'del', s: secret, tx: a })).in, { s: 200, n: 1, gone: false });
  assert.deepEqual((await env.op({ op: 'del', s: secret, tx: b })).in, { s: 200, n: 0, gone: true }, 'sin txs, la suscripción desaparece');
  assert.equal(env.relay.stats().subs, 0);
  const { secret: s2 } = (await env.subscribe(s, a)).in;
  assert.deepEqual((await env.op({ op: 'wipe', s: s2 })).in, { s: 200, had: true });
  assert.equal(env.relay.stats().subs, 0);
  assert.deepEqual((await env.op({ op: 'wipe', s: s2 })).in, { s: 200, had: false }, 'idempotente');
  env.node.mine([a, b]);
  await env.block();
  assert.equal(env.push.got.length, 0, 'borrado de verdad: ningún aviso');
  assert.ok(!(await env.disk()).includes(s.endpoint));
});

test('el mismo navegador sin su secreto (borró sus datos): lo viejo se sustituye, no se duplica', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [a, b] = pending(env, 2);
  const one = (await env.subscribe(s, a)).in.secret, two = (await env.subscribe(s, b)).in.secret;
  assert.notEqual(one, two);
  assert.equal(env.relay.stats().subs, 1);
  assert.equal((await env.me(one)).in.s, 404);
  assert.equal((await env.me(two)).in.n, 1);
});

test('límites: 20 txs por suscripción, tope de suscripciones y de txids, formato', async t => {
  const env = await setup(t, { maxSubs: 3, maxTxids: 25 });
  const s = env.push.sub(), txs = pending(env, 21);
  const { secret } = (await env.subscribe(s, txs[0])).in;
  for (const tx of txs.slice(1, 20)) assert.equal((await env.subscribe(s, tx, { secret })).in.s, 200);
  assert.deepEqual((await env.subscribe(s, txs[20], { secret })).in, { s: 400, error: 'too_many' });
  await env.subscribe(env.push.sub(), txs[20]);
  await env.subscribe(env.push.sub(), pending(env)[0]);
  assert.deepEqual((await env.subscribe(env.push.sub(), pending(env)[0])).in, { s: 503, error: 'full' });
  const env2 = await setup(t, { maxTxids: 2 });
  await env2.subscribe(env2.push.sub(), pending(env2)[0]);
  const shared = pending(env2)[0];
  await env2.subscribe(env2.push.sub(), shared);
  assert.equal((await env2.subscribe(env2.push.sub(), pending(env2)[0])).in.s, 503, 'tope de txids distintas');
  assert.equal((await env2.subscribe(env2.push.sub(), shared)).in.s, 200, 'una ya vigilada no suma');
  const k = env2.push.sub();
  assert.equal((await env2.subscribe(k, 'AB'.repeat(32))).in.error, 'bad_txid');
  assert.equal((await env2.subscribe({ endpoint: k.endpoint, keys: { ...k.keys, p256dh: 'BAAA' } }, shared)).in.error, 'bad_keys');
  const off = Buffer.from(k.keys.p256dh, 'base64url'); off[64] ^= 1;
  assert.equal((await env2.subscribe({ endpoint: k.endpoint, keys: { ...k.keys, p256dh: off.toString('base64url') } }, shared)).in.error, 'bad_keys', 'punto fuera de la curva');
  await assert.rejects(op(env2.base, env2.sealKey.pub, { op: 'sub', pad: 'x'.repeat(2000) }), /largo/, 'lo que no cabe en el sobre, ni se envía');
});

test('ritmo por red en memoria (la IP de Cloudflare, solo si llega por el proxy local): /24 en IPv4 y /64 en IPv6', async t => {
  const env = await setup(t, { perMin: 5 });
  const get = ip => call(env.base, 'GET', '/v1/key', { ip }).then(r => r.status);
  for (let i = 0; i < 5; i++) assert.equal(await get('198.51.100.1'), 200);
  const r = await call(env.base, 'GET', '/v1/key', { ip: '198.51.100.1' });
  assert.equal(r.status, 429); assert.equal(r.headers['retry-after'], '60');
  assert.equal(await get('198.51.100.2'), 429, 'otra IP del mismo /24: la misma cuenta');
  assert.equal(await get('::ffff:198.51.100.77'), 429, 'la misma IPv4 escrita dentro de IPv6, también');
  assert.equal(await get('::ffff:c633:6409'), 429, 'y en hexadecimal (c633:6409 = 198.51.100.9)');
  assert.equal(await get('198.51.101.1'), 200, 'otro /24: su propia cuenta');
  assert.equal(await get('no-es-una-ip'), 200, 'cabecera rara: cuenta la del socket');
  // IPv6: cambiar los 64 bits de abajo (lo que cualquiera tiene en casa) no da una cuenta nueva
  for (let i = 0; i < 5; i++) assert.equal(await get(`2001:db8:aa:1:${i}:${i + 7}::${i + 1}`), 200, `IPv6 ${i}`);
  assert.equal(await get('2001:db8:aa:1:ffff:ffff:ffff:ffff'), 429, 'el mismo /64: la misma cuenta');
  assert.equal(await get('2001:DB8:AA:1::1'), 429, 'en mayúsculas, igual');
  assert.equal(await get('2001:db8:aa:2::1'), 200, 'otro /64: su propia cuenta');
  assert.equal(await get('2001:db8:ab:1::1'), 200);
  const env2 = await setup(t, { perMin: 3, ipHeader: '' });
  for (let i = 0; i < 3; i++) await call(env2.base, 'GET', '/v1/key', { ip: `198.51.100.${i + 10}` });
  assert.equal((await call(env2.base, 'GET', '/v1/key', { ip: '198.51.100.99' })).status, 429, 'sin leer cabeceras de IP: todos cuentan como el proxy');
  const env3 = await setup(t, { createsPerHour: 2 });
  for (let i = 0; i < 2; i++) assert.equal((await env3.subscribe(env3.push.sub(), pending(env3)[0], { ip: '198.51.100.5' })).in.s, 200);
  assert.deepEqual((await env3.subscribe(env3.push.sub(), pending(env3)[0], { ip: '198.51.100.5' })).in, { s: 429, error: 'rate' }, 'altas nuevas por hora');
  assert.deepEqual((await env3.subscribe(env3.push.sub(), pending(env3)[0], { ip: '198.51.100.200' })).in, { s: 429, error: 'rate' }, 'y cuentan por red: otra IP del mismo /24 no tiene cupo nuevo');
  // un alta rechazada no gasta el cupo: quien reintenta cuando su tx ya ha llegado al nodo, entra
  const env4 = await setup(t, { createsPerHour: 1, unknownRetry: 0 });
  const late = rid(), blk = env4.node.mine(pending(env4));
  for (let i = 0; i < 3; i++) assert.equal((await env4.subscribe(env4.push.sub(), late)).in.error, 'unknown_tx');
  assert.equal((await env4.subscribe(env4.push.sub(), blk.txids[1])).in.confirmed, true, 'ni una ya confirmada');
  env4.node.mempool.add(late);
  assert.equal((await env4.subscribe(env4.push.sub(), late)).in.s, 200, 'la primera alta de verdad');
  assert.deepEqual((await env4.subscribe(env4.push.sub(), pending(env4)[0])).in, { s: 429, error: 'rate' }, 'y con ella, el cupo de la hora (1) gastado');
  assert.equal(env4.node.hits.status, 5, 'el alta sin cupo ni llega a preguntar al nodo');
});

test('nodo caído: se suscribe igual, no confirma nada sin datos, espera (backoff) y se pone al día al volver', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [tx] = pending(env);
  await env.relay.poll();
  env.node.down = true;
  assert.equal((await env.subscribe(s, tx)).in.s, 200, 'se guarda aunque no se haya podido comprobar');
  assert.equal(env.relay.stats().unchecked, 1);
  assert.ok(!(await env.disk()).includes(tx), 'el txid pendiente de comprobar vive solo en memoria');
  env.node.mine([tx]);
  assert.equal(await env.relay.poll(), false);
  await env.relay.flush();
  assert.equal(env.push.got.length, 0, 'sin datos, nada confirmado');
  const hits = env.node.total();
  env.clock.add(5e3); await env.relay.tick();
  assert.equal(env.node.total(), hits, 'en espera: ni una petición');
  env.node.down = false;
  env.clock.add(15 * 60e3); await env.relay.tick();
  assert.equal(env.push.got.length, 1, 'vuelve el nodo: ve el bloque y avisa');
  assert.equal(env.push.got[0].msg.tx, tx);
});

test('ya confirmada mientras el nodo estaba caído: la comprobación pendiente la encuentra', async t => {
  const env = await setup(t);
  const [tx] = pending(env);
  await env.relay.poll();
  const blk = env.node.mine([tx]);                         // se confirma antes de que el relé lo vea
  env.node.down = true;
  await env.subscribe(env.push.sub(), tx);
  env.node.down = false;
  env.clock.add(15 * 60e3);
  await env.relay.checkUnchecked(); await env.relay.flush();
  assert.equal(env.push.got.length, 1);
  assert.equal(env.push.got[0].msg.h, blk.h);
  assert.equal(env.relay.stats().unchecked, 0);
});

test('el relé estuvo parado unos bloques (menos de 20): los recorre de una vez y no se pierde ninguna confirmación', async t => {
  const env = await setup(t);
  const [tx] = pending(env);
  await env.subscribe(env.push.sub(), tx);
  await env.relay.poll();
  for (let i = 0; i < 15; i++) env.node.mine(i === 7 ? [tx] : [], 5);
  await env.block();
  assert.equal(env.push.got.length, 1);
  assert.equal(env.push.got[0].msg.h, env.node.where(tx).h);
  assert.equal(env.relay.stats().back, 0, 'enlaza: nada que recorrer después');
});

test('parado muchos bloques: 20 de golpe como mucho y el resto despacio, uno cada 30 s, sin perder ninguna confirmación', async t => {
  const env = await setup(t);
  const [old, mid, late, never] = pending(env, 4), subs = [0, 1, 2, 3].map(() => env.push.sub());
  for (const [i, tx] of [old, mid, late, never].entries()) await env.subscribe(subs[i], tx);
  await env.relay.poll();                                  // la punta: altura H0
  const h0 = env.node.tip().h;
  // 60 bloques mientras estaba parado: `old` en el 3.º, `mid` en el 30.º y `late` en el penúltimo
  for (let i = 1; i <= 60; i++) env.node.mine(i === 3 ? [old] : i === 30 ? [mid] : i === 59 ? [late] : [], 5);
  const before = { ...env.node.hits };
  await env.block();
  assert.equal(env.node.hits.block - before.block, 20, 'cabeceras: solo las 20 últimas');
  assert.equal(env.node.hits.txids - before.txids, 20, 'listas de txids de golpe: 20, no 60');
  assert.equal(env.node.hits.status - before.status, 0, 'y ninguna consulta tx a tx (el relé no tiene txids que preguntar)');
  assert.deepEqual(env.push.got.map(g => g.msg.tx), [late], 'lo confirmado en los 20 últimos sale ya');
  assert.ok(env.relay.stats().back > 0, 'el resto queda apuntado');
  const disk = await env.disk();
  for (const tx of [old, mid, late, never]) assert.ok(!disk.includes(tx), 'la puesta al día se apunta sin txids');
  assert.match(JSON.stringify(JSON.parse(disk).bf), /^\{"c":"[0-9a-f]{64}","f":\d+,"n":\d+\}$/, 'solo un hash de bloque, una altura y una cuenta');
  // despacio: tick no baja más de un bloque cada 30 s
  const t0 = { ...env.node.hits };
  env.clock.add(5e3); await env.relay.tick();
  assert.equal(env.node.hits.txids - t0.txids, 1, 'un bloque');
  env.clock.add(5e3); await env.relay.tick(); env.clock.add(5e3); await env.relay.tick();
  assert.equal(env.node.hits.txids - t0.txids, 1, 'antes de 30 s, ninguno más');
  env.clock.add(31e3); await env.relay.tick();
  assert.equal(env.node.hits.txids - t0.txids, 2, 'a los 30 s, otro');
  // un reinicio a medias no pierde el sitio
  await env.restart();
  assert.ok(env.relay.stats().back > 0, 'tras reiniciar, sigue donde iba');
  let n = 0;
  while (env.relay.stats().back && n++ < 100) await env.relay.backfill();
  await env.relay.flush();
  assert.deepEqual(env.push.got.map(g => g.msg.tx).sort(), [late, mid, old].sort(), 'las confirmadas mientras estaba parado, todas');
  assert.equal(env.push.got.find(g => g.msg.tx === old).msg.h, h0 + 3);
  assert.equal(env.push.got.find(g => g.msg.tx === mid).msg.h, h0 + 30);
  assert.equal(env.relay.stats().back, 0, 'al llegar a lo que ya había visto, se acaba');
  assert.ok(env.node.hits.txids - before.txids <= 20 + 40 + 1, `nada se baja dos veces (${env.node.hits.txids - before.txids})`);
  assert.equal(env.relay.stats().subs, 1, 'la que no se ha confirmado sigue vigilada');
  assert.equal(await env.relay.backfill(), false, 'y ya no hay nada que recorrer');
  // con todo avisado o sin nada que vigilar no se recorre nada
  const env2 = await setup(t);
  const [a] = pending(env2);
  const { secret } = (await env2.subscribe(env2.push.sub(), a)).in;
  await env2.relay.poll();
  for (let i = 0; i < 40; i++) env2.node.mine([], 2);
  await env2.block();
  assert.ok(env2.relay.stats().back > 0);
  await env2.op({ op: 'wipe', s: secret });
  const q = env2.node.total();
  await env2.relay.backfill(); env2.clock.add(60e3); await env2.relay.tick();
  assert.equal(env2.node.total(), q, 'sin nada vigilado: ni una petición más');
  assert.equal(env2.relay.stats().back, 0);
});

test('una tx que el nodo no conoce: 404 unknown_tx y no se guarda nada', async t => {
  const env = await setup(t, { unknownRetry: 0 });
  const s = env.push.sub(), ghost = rid();
  const r = await env.subscribe(s, ghost);
  assert.equal(r.status, 200, 'fuera, 200 como todo: va dentro del sobre');
  assert.deepEqual(r.in, { s: 404, error: 'unknown_tx' });
  assert.equal(env.node.hits.status, 1, 'una consulta');
  const st = env.relay.stats();
  assert.deepEqual([st.subs, st.txids, st.watched, st.unchecked, st.queue], [0, 0, 0, 0, 0], 'nada: ni suscripción, ni etiqueta, ni pendiente');
  await env.relay.save();
  const file = path.join(env.dir, 'state.json');
  const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  for (const leak of [ghost, env.relay.tagOf(ghost), s.endpoint, s.keys.p256dh]) assert.ok(!raw.includes(leak), 'ni rastro en disco');
  for (let i = 0; i < 3; i++) { env.clock.add(30e3); await env.relay.tick(); }
  assert.equal(env.node.total(), 1, 'y no deja al relé preguntando por bloques');
  // con una suscripción que ya existe, igual: la inventada no entra y lo demás no se toca
  const [real] = pending(env);
  const { secret } = (await env.subscribe(s, real)).in;
  assert.deepEqual((await env.subscribe(s, rid(), { secret })).in, { s: 404, error: 'unknown_tx' });
  assert.equal((await env.me(secret)).in.n, 1);
  const disk = await env.disk();
  assert.ok(!disk.includes(real) && disk.includes(env.relay.tagOf(real)), 'en disco, solo etiquetas (HMAC), nunca txids');
  assert.deepEqual(Object.keys(JSON.parse(disk).subs[0].t[0]).sort(), ['g', 'x'], 'por tx: etiqueta y caducidad, nada más');
  // en el diagnóstico (LOG_PUSH) sale el estado, no la tx
  const lines = [];
  const env2 = await setup(t, { unknownRetry: 0, debug: true, log: m => lines.push(String(m)) });
  const g2 = rid(), s2 = env2.push.sub();
  await env2.subscribe(s2, g2);
  assert.match(lines.join('\n'), /op sub → 404 unknown_tx/);
  for (const leak of [g2, s2.endpoint, s2.id, '127.0.0.1']) assert.ok(!lines.join('\n').includes(leak));
});

test('recién enviada: si el nodo aún no la ve, UN reintento corto en el relé; si sigue sin verla, unknown_tx', async t => {
  const env = await setup(t, { unknownRetry: 120 });
  const tx = rid();
  setTimeout(() => env.node.mempool.add(tx), 30);          // le llega al nodo un momento después
  const r = await env.subscribe(env.push.sub(), tx);
  assert.equal(r.in.s, 200, 'a la segunda la ve: alta normal');
  assert.equal(r.in.x, env.clock.now() + 72 * H);
  assert.equal(env.node.hits.status, 2, 'dos consultas: la primera y el reintento');
  const t0 = Date.now();
  assert.deepEqual((await env.subscribe(env.push.sub(), rid())).in, { s: 404, error: 'unknown_tx' });
  assert.ok(Date.now() - t0 >= 100, 'esperó antes de reintentar');
  assert.equal(env.node.hits.status, 4, 'y solo un reintento, no más');
  assert.equal(env.relay.stats().txids, 1);
});

test('tope de consultas tx a tx al nodo: global (no depende de quién pregunte) y por red; lo ya vigilado no gasta', async t => {
  const env = await setup(t, { lookupsPerMin: 3, unknownRetry: 0, createsPerHour: 100 });
  const txs = pending(env, 5);
  for (let i = 0; i < 3; i++) assert.equal((await env.subscribe(env.push.sub(), txs[i], { ip: `203.0.${i}.9` })).in.s, 200);
  assert.deepEqual((await env.subscribe(env.push.sub(), txs[3], { ip: '203.0.50.9' })).in, { s: 429, error: 'rate' }, 'la cuarta consulta del minuto no sale, venga de donde venga');
  assert.equal(env.node.hits.status, 3, 'al nodo le llegaron 3');
  assert.equal((await env.subscribe(env.push.sub(), txs[0], { ip: '203.0.51.9' })).in.s, 200, 'una tx que ya se vigila no necesita consulta');
  assert.equal(env.node.hits.status, 3);
  assert.equal(env.relay.stats().txids, 3, 'y la rechazada no se guardó');
  // las inventadas también gastan el tope (con su reintento): el nodo nunca ve más que eso
  const env2 = await setup(t, { lookupsPerMin: 5, unknownRetry: 1, createsPerHour: 100 });
  const rs = [];
  for (let i = 0; i < 6; i++) rs.push((await env2.subscribe(env2.push.sub(), rid(), { ip: `203.0.${i}.9` })).in.error);
  assert.deepEqual(rs, ['unknown_tx', 'unknown_tx', 'unknown_tx', 'rate', 'rate', 'rate']);
  assert.equal(env2.node.hits.status, 5, 'ni una consulta más que el tope');
  assert.equal(env2.relay.stats().subs, 0);
  // por red y hora
  const env3 = await setup(t, { lookupsPerKeyHour: 2, unknownRetry: 0, createsPerHour: 100 });
  const more = pending(env3, 4);
  for (let i = 0; i < 2; i++) assert.equal((await env3.subscribe(env3.push.sub(), more[i], { ip: `2001:db8:1:1::${i + 1}` })).in.s, 200);
  assert.deepEqual((await env3.subscribe(env3.push.sub(), more[2], { ip: '2001:db8:1:1:9::9' })).in, { s: 429, error: 'rate' }, 'el mismo /64 ya gastó las suyas');
  assert.equal((await env3.subscribe(env3.push.sub(), more[2], { ip: '2001:db8:1:2::1' })).in.s, 200, 'otra red, sí');
});

test('nodo caído al alta: provisional (caduca a las 6 h, caben pocas); al volver, 72 h si existe y fuera si el nodo no la conoce', async t => {
  const env = await setup(t, { maxUnchecked: 3, unknownRetry: 0, createsPerHour: 100 });
  const [real] = pending(env), ghost = rid();
  await env.relay.poll();
  const T0 = env.clock.now();
  env.node.down = true;
  const a = (await env.subscribe(env.push.sub(), real)).in, b = (await env.subscribe(env.push.sub(), ghost)).in;
  assert.equal(a.s, 200); assert.equal(b.s, 200, 'sin nodo no se puede saber: se guardan las dos');
  assert.equal(a.x, T0 + 6 * H, 'pero caducan a las 6 h, y así se le dice a la app');
  assert.equal((await env.subscribe(env.push.sub(), ghost)).in.x, T0 + 6 * H, 'otra alta de la misma sin comprobar: igual de provisional');
  assert.equal((await env.subscribe(env.push.sub(), rid())).in.s, 200);
  assert.deepEqual((await env.subscribe(env.push.sub(), rid())).in, { s: 502, error: 'node' }, 'la sala de espera tiene tope: sin nodo no se llena el relé');
  assert.equal(env.relay.stats().unchecked, 3);
  const disk = await env.disk();
  assert.ok(!disk.includes(real) && !disk.includes(ghost), 'los txids por comprobar, solo en memoria');
  assert.deepEqual(Object.keys(JSON.parse(disk).subs[0].t[0]).sort(), ['g', 'x'], 'en disco, lo de siempre: etiqueta y caducidad');
  // vuelve el nodo
  env.node.down = false;
  env.clock.add(15 * 60e3);
  await env.relay.tick();
  assert.equal((await env.me(a.secret)).in.x1, T0 + 72 * H, 'existe y espera: pasa a 72 h desde el alta');
  assert.equal((await env.me(b.secret)).in.s, 200, 'la que no conoce tiene otra ronda (pudo no haberle llegado aún)');
  env.clock.add(61e3); await env.relay.tick();
  assert.equal((await env.me(b.secret)).in.s, 404, 'sigue sin conocerla: borrada, con su suscripción');
  assert.deepEqual([env.relay.stats().subs, env.relay.stats().txids, env.relay.stats().unchecked], [1, 1, 0], 'queda solo la de verdad');
  env.node.mine([real]);
  env.clock.add(30e3); await env.relay.tick();
  assert.deepEqual(env.push.got.map(g => g.msg.tx), [real], 'y avisa');
  // si el nodo no vuelve, lo provisional caduca solo a las 6 h
  const env2 = await setup(t);
  await env2.relay.poll();
  env2.node.down = true;
  const c = (await env2.subscribe(env2.push.sub(), rid())).in;
  env2.clock.add(6 * H - 1000); env2.relay.expire();
  assert.equal(env2.relay.stats().subs, 1);
  env2.clock.add(2000); env2.relay.expire();
  assert.equal(env2.relay.stats().subs, 0);
  assert.equal(c.x, 1_800_000_000_000 + 6 * H);
});

test('una lista de txids incompleta no confirma nada', async t => {
  const env = await setup(t);
  const [tx] = pending(env);
  await env.subscribe(env.push.sub(), tx);
  await env.relay.poll();
  env.node.brokenTxids = true;
  env.node.mine([tx], 20);
  assert.equal(await env.relay.poll(), false);
  await env.relay.flush();
  assert.equal(env.push.got.length, 0);
  env.node.brokenTxids = false;
  env.clock.add(15 * 60e3);
  await env.relay.tick();
  assert.equal(env.push.got.length, 1);
});

test('reorganización: lo confirmado en el bloque nuevo espera a otro bloque encima; lo del bloque caído vuelve a vigilarse', async t => {
  const env = await setup(t);
  const [a, b, c] = pending(env, 3), sa = env.push.sub(), sb = env.push.sub(), sc = env.push.sub();
  for (const [s, tx] of [[sa, a], [sb, b], [sc, c]]) await env.subscribe(s, tx);
  await env.relay.poll();
  env.push.status(sc.id, 500);                              // el aviso de c se queda reintentando
  const old = env.node.mine([a, c]);
  await env.block();
  assert.deepEqual(env.push.got.map(g => g.msg?.tx).sort(), [a, c].sort());
  assert.equal(env.relay.stats().queue, 1, 'c, pendiente de reintento');
  const neu = env.node.reorg(1, [[b]]);
  assert.equal(neu.h, old.h);
  await env.block();
  assert.equal(env.push.got.filter(g => g.msg?.tx === b).length, 0, 'b espera: su bloque acaba de entrar por una reorg');
  assert.equal(env.relay.stats().held, 1);
  assert.equal(env.relay.stats().queue, 0, 'c ya no se da por confirmada');
  env.push.status(sc.id, 201);
  env.node.mine([c]);
  await env.block();
  const gb = env.push.got.filter(g => g.msg?.tx === b);
  assert.equal(gb.length, 1, 'otro bloque encima: sale el aviso de b');
  assert.equal(gb[0].msg.h, neu.h);
  assert.equal(env.push.got.filter(g => g.msg?.tx === c && g.msg.h === neu.h + 1).length, 1, 'c, con su bloque de verdad');
  assert.equal(env.relay.stats().subs, 0);
});

test('reinicio: lo guardado sigue (validado), lo caducado no vuelve y con otra clave de etiquetas no vale nada', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [a, b] = pending(env, 2);
  const { secret } = (await env.subscribe(s, a)).in;
  env.clock.add(70 * H);
  await env.subscribe(s, b, { secret });
  await env.restart();
  assert.equal((await env.me(secret)).in.n, 2);
  env.clock.add(3 * H);
  await env.restart();
  assert.equal((await env.me(secret)).in.n, 1, 'a caducó mientras estaba parado');
  await env.relay.close();
  const f = path.join(env.dir, 'state.json'), j = JSON.parse(fs.readFileSync(f, 'utf8'));
  j.subs.push({ id: 'x', e: 'https://evil.example/p', p: 'AA', a: 'AA', c: 0, t: [{ g: 'zz', x: 9e15 }] });
  fs.writeFileSync(f, JSON.stringify(j));
  await env.restart();
  assert.equal(env.relay.stats().subs, 1, 'un archivo manipulado: lo que no cuadra, fuera');
  env.node.mine([b]);
  await env.relay.poll(); await env.block();
  assert.equal(env.push.got.length, 1, 'y sigue avisando');
  const [c] = pending(env);
  await env.subscribe(env.push.sub(), c);
  await env.restart({ tagKey: crypto.randomBytes(32) });
  assert.equal(env.relay.stats().subs, 0, 'otra clave de etiquetas: lo guardado no se puede usar');
});
