// node --test tests/relay-life.test.mjs — el relé de avisos de principio a fin, con un nodo mempool
// FALSO y un servicio push FALSO, ambos locales: suscribirse, ver el bloque, enviar el aviso cifrado y
// firmado, borrarlo todo después, caducar a las 72 h, borrar a mano, límites, ritmo por IP, nodo
// caído, reorganizaciones de la cadena y reinicio. Nada sale de 127.0.0.1.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRelay } from '../relay/server.mjs';
import { genVapid, PAD } from '../relay/push.mjs';
import { fakeNode, fakePush, call, rid } from './helpers/relay-fakes.mjs';

const ORIGIN = 'https://live-blocks.polarzero.dev', H = 3600e3;

async function setup(t, over = {}) {
  const vapid = genVapid(), node = await fakeNode(), push = await fakePush({ vapidKey: vapid.publicKey });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-relay-'));
  let T = 1_800_000_000_000;
  const clock = { now: () => T, add: ms => { T += ms; } };
  const opts = { stateDir: dir, vapid, mempool: node.url, now: clock.now, auto: false, lookup: null,
    endpointCheck: u => (typeof u === 'string' && u.startsWith(push.url + '/p/') && u.length < 200 ? u : null), ...over };
  let relay = createRelay(opts);
  const base = `http://127.0.0.1:${(await relay.listen(0, '127.0.0.1')).port}`;
  const env = { node, push, dir, clock, vapid, base, opts, get relay() { return relay; } };
  env.restart = async () => { await relay.close(); relay = createRelay(opts); env.base = `http://127.0.0.1:${(await relay.listen(0, '127.0.0.1')).port}`; };
  env.subscribe = (s, tx, extra = {}) => call(env.base, 'POST', '/v1/sub', { body: { sub: { endpoint: s.endpoint, keys: s.keys }, tx }, ...extra });
  env.block = async () => { assert.equal(await relay.poll(), true, 'el relé ve el bloque'); await relay.flush(); };
  t.after(async () => { await relay.close(); await node.close(); await push.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return env;
}
const pending = (env, n = 1) => Array.from({ length: n }, () => { const tx = rid(); env.node.mempool.add(tx); return tx; });

test('clave, salud, CORS y cabeceras: solo el origen de la web, nada en caché', async t => {
  const env = await setup(t);
  const k = await call(env.base, 'GET', '/v1/key', { origin: null });
  assert.equal(k.status, 200);
  assert.equal(k.json.key, env.vapid.publicKey);
  assert.equal(k.headers['cache-control'], 'no-store');
  assert.equal(k.headers['x-content-type-options'], 'nosniff');
  assert.equal(k.headers['access-control-allow-origin'], undefined, 'sin Origin no hay CORS');
  assert.deepEqual((await call(env.base, 'GET', '/v1/health')).json, { ok: true });
  const pre = await call(env.base, 'OPTIONS', '/v1/sub', { headers: { 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers['access-control-allow-origin'], ORIGIN);
  assert.match(pre.headers['access-control-allow-methods'], /POST/);
  assert.match(pre.headers['access-control-allow-headers'], /Authorization/);
  assert.equal(pre.headers.vary, 'Origin');
  assert.equal(pre.headers['access-control-allow-credentials'], undefined, 'sin cookies ni credenciales');
  for (const origin of ['https://evil.example', 'http://localhost:8000', 'null']) {
    const r = await call(env.base, 'OPTIONS', '/v1/sub', { origin, headers: { 'access-control-request-method': 'POST' } });
    assert.equal(r.status, 403, origin);
    assert.equal(r.headers['access-control-allow-origin'], undefined);
    assert.equal((await call(env.base, 'GET', '/v1/key', { origin })).status, 403);
  }
  const s = env.push.sub(), tx = pending(env)[0];
  assert.equal((await env.subscribe(s, tx, { origin: null })).status, 403, 'suscribirse exige el Origin de la web');
  assert.equal((await call(env.base, 'GET', '/nada')).status, 404);
  assert.equal((await call(env.base, 'PUT', '/v1/key')).status, 405);
});

test('localhost solo si se pide (DEV_LOCALHOST) para probar en local', async t => {
  const env = await setup(t, { devLocal: true });
  const r = await call(env.base, 'GET', '/v1/key', { origin: 'http://localhost:8000' });
  assert.equal(r.status, 200);
  assert.equal(r.headers['access-control-allow-origin'], 'http://localhost:8000');
  assert.equal((await call(env.base, 'GET', '/v1/key', { origin: 'http://localhost.evil.example' })).status, 403);
});

test('ciclo completo: suscribirse, bloque, aviso cifrado y firmado, y no queda nada guardado', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [tx, other] = pending(env, 2);
  const r = await env.subscribe(s, tx, { ip: '203.0.113.7', headers: { 'user-agent': 'Mozilla/5.0 (iPhone) Prueba' } });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.secret, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(r.json.txs, [tx]);
  assert.equal(env.node.hits.status, 1, 'al suscribir, una consulta: ¿ya estaba confirmada?');
  await env.relay.save();
  const file = path.join(env.dir, 'state.json'), raw = fs.readFileSync(file, 'utf8');
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.ok(raw.includes(tx) && raw.includes(s.endpoint));
  // (el único 127.0.0.1 es el del servicio push falso, dentro del endpoint)
  for (const leak of ['203.0.113.7', 'Mozilla', 'iPhone', r.json.secret, ORIGIN]) assert.ok(!raw.includes(leak), `no guarda ${leak}`);
  assert.ok(!raw.split(s.endpoint).join('').includes('127.0.0.1'), 'ni la IP de la conexión');
  assert.deepEqual(Object.keys(JSON.parse(raw).subs[0]).sort(), ['a', 'c', 'e', 'id', 'p', 't'], 'por suscripción: endpoint, claves, txs, creada');
  assert.equal(JSON.parse(raw).subs[0].c % H, 0, 'la fecha de creación, redondeada a la hora');

  // un bloque sin ella: nada
  env.node.mine([other], 50);
  await env.block();
  assert.equal(env.push.got.length, 0);
  // el bloque con ella: un aviso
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
  // y después: la tx y la suscripción, borradas
  assert.equal(env.relay.stats().subs, 0);
  assert.equal((await call(env.base, 'GET', '/v1/sub', { secret: r.json.secret })).status, 404);
  await env.relay.save();
  assert.ok(!fs.readFileSync(file, 'utf8').includes(tx), 'ni rastro en disco');
  // otro bloque: no se repite
  env.node.mine([], 10);
  await env.block();
  assert.equal(env.push.got.length, 1);
});

test('ya confirmada al suscribir: se dice y no se guarda nada', async t => {
  const env = await setup(t);
  const tx = pending(env)[0], blk = env.node.mine([tx]);
  const r = await env.subscribe(env.push.sub(), tx);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { confirmed: true, h: blk.h });
  assert.equal(env.relay.stats().subs, 0);
  assert.equal(env.relay.stats().txids, 0);
});

test('vigilancia por bloques: 50 personas con la misma tx son una entrada y el bloque cuesta 3 peticiones', async t => {
  const env = await setup(t, { createsPerHour: 1000, perMin: 1000 });
  const [tx] = pending(env);
  const subs = Array.from({ length: 50 }, () => env.push.sub());
  for (const s of subs) assert.equal((await env.subscribe(s, tx)).status, 200);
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
  // sin bloque nuevo: solo la punta
  const b2 = env.node.total();
  await env.relay.poll();
  assert.equal(env.node.total() - b2, 1);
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
    await env.subscribe(s, b, { secret: r.json.secret });
    env.push.status(s.id, code);
    env.node.mine([a]);
    await env.block();
    assert.equal(env.relay.stats().subs, 0, `${code}: fuera`);
    assert.equal(env.relay.stats().txids, 0, 'también la otra tx');
  }
});

test('429/5xx: reintenta con espera (y respeta Retry-After); 4xx: no insiste', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [tx] = pending(env);
  await env.subscribe(s, tx);
  await env.relay.poll();
  env.push.status(s.id, 429, { 'retry-after': '120' });
  env.node.mine([tx]);
  await env.block();
  assert.equal(env.push.got.length, 1);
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
  assert.equal(env.relay.stats().subs, 0, 'entregado: borrado');
  // un 403 (p. ej. clave VAPID que no casa) no se reintenta
  const s2 = env.push.sub(), [tx2] = pending(env);
  await env.subscribe(s2, tx2);
  env.push.status(s2.id, 403);
  env.node.mine([tx2]);
  await env.block();
  env.clock.add(H); await env.relay.flush();
  assert.equal(env.push.got.filter(g => g.id === s2.id).length, 1);
  assert.equal(env.relay.stats().txids, 0);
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
  const r = await env.subscribe(s, tx);
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'bad_endpoint');
  const r2 = await call(env.base, 'POST', '/v1/sub', { body: { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/abcdefghijklmnopqrstu', keys: s.keys }, tx } });
  assert.equal(r2.status, 200, 'uno de FCM sí');
});

test('caduca a las 72 h: la tx y la suscripción se borran solas', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [a, b] = pending(env, 2);
  const r = await env.subscribe(s, a);
  env.clock.add(24 * H);
  await env.subscribe(s, b, { secret: r.json.secret });
  env.clock.add(48 * H - 1000); env.relay.expire();
  assert.equal(env.relay.stats().txids, 2);
  env.clock.add(2000); env.relay.expire();
  assert.deepEqual((await call(env.base, 'GET', '/v1/sub', { secret: r.json.secret })).json, { txs: [b] }, 'la primera caducó; la segunda, aún no');
  env.clock.add(24 * H); env.relay.expire();
  assert.equal(env.relay.stats().subs, 0);
  await env.relay.save();
  assert.equal(JSON.parse(fs.readFileSync(path.join(env.dir, 'state.json'), 'utf8')).subs.length, 0);
});

test('borrar: una tx («Dejar de avisar»), todo («Borrar mis datos») y con un secreto que no vale', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [a, b] = pending(env, 2);
  const { secret } = (await env.subscribe(s, a)).json;
  assert.deepEqual((await env.subscribe(s, b, { secret })).json, { txs: [a, b] });
  assert.equal((await call(env.base, 'DELETE', `/v1/sub/${a}`, { secret: 'x'.repeat(43) })).status, 404);
  assert.equal((await call(env.base, 'DELETE', `/v1/sub/${a}`, { secret, origin: null })).status, 403);
  assert.deepEqual((await call(env.base, 'DELETE', `/v1/sub/${a}`, { secret })).json, { txs: [b], gone: false });
  assert.deepEqual((await call(env.base, 'DELETE', `/v1/sub/${b}`, { secret })).json, { txs: [], gone: true }, 'sin txs, la suscripción desaparece');
  assert.equal(env.relay.stats().subs, 0);
  const { secret: s2 } = (await env.subscribe(s, a)).json;
  assert.equal((await call(env.base, 'DELETE', '/v1/sub', { secret: s2 })).status, 204);
  assert.equal(env.relay.stats().subs, 0);
  assert.equal((await call(env.base, 'DELETE', '/v1/sub', { secret: s2 })).status, 204, 'idempotente y sin decir si existía');
  env.node.mine([a, b]);
  await env.block();
  assert.equal(env.push.got.length, 0, 'borrado de verdad: ningún aviso');
});

test('el mismo navegador sin su secreto (borró sus datos): lo viejo se sustituye, no se duplica', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [a, b] = pending(env, 2);
  const one = (await env.subscribe(s, a)).json.secret, two = (await env.subscribe(s, b)).json.secret;
  assert.notEqual(one, two);
  assert.equal(env.relay.stats().subs, 1);
  assert.equal((await call(env.base, 'GET', '/v1/sub', { secret: one })).status, 404);
  assert.deepEqual((await call(env.base, 'GET', '/v1/sub', { secret: two })).json, { txs: [b] });
});

test('límites: 20 txs por suscripción, tope de suscripciones y de txids (503), cuerpo y formato', async t => {
  const env = await setup(t, { maxSubs: 3, maxTxids: 25 });
  const s = env.push.sub(), txs = pending(env, 21);
  const { secret } = (await env.subscribe(s, txs[0])).json;
  for (const tx of txs.slice(1, 20)) assert.equal((await env.subscribe(s, tx, { secret })).status, 200);
  const r = await env.subscribe(s, txs[20], { secret });
  assert.equal(r.status, 400); assert.equal(r.json.error, 'too_many');
  await env.subscribe(env.push.sub(), txs[20]);
  await env.subscribe(env.push.sub(), pending(env)[0]);
  const full = await env.subscribe(env.push.sub(), pending(env)[0]);
  assert.equal(full.status, 503); assert.equal(full.json.error, 'full'); assert.equal(full.headers['retry-after'], '3600');
  const env2 = await setup(t, { maxTxids: 2 });
  await env2.subscribe(env2.push.sub(), pending(env2)[0]);
  const shared = pending(env2)[0];
  await env2.subscribe(env2.push.sub(), shared);
  assert.equal((await env2.subscribe(env2.push.sub(), pending(env2)[0])).status, 503, 'tope de txids distintas');
  assert.equal((await env2.subscribe(env2.push.sub(), shared)).status, 200, 'una ya vigilada no suma');
  const ok = { sub: { endpoint: env2.push.sub().endpoint, keys: env2.push.sub().keys }, tx: pending(env2)[0] };
  const big = await call(env2.base, 'POST', '/v1/sub', { body: { ...ok, pad: 'x'.repeat(5000) } });
  assert.equal(big.status, 413);
  assert.equal((await call(env2.base, 'POST', '/v1/sub', { body: '{"sub":' })).status, 400);
  assert.equal((await call(env2.base, 'POST', '/v1/sub', { body: ok, headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await call(env2.base, 'POST', '/v1/sub', { body: { ...ok, tx: 'AB'.repeat(32) } })).json.error, 'bad_txid');
  assert.equal((await call(env2.base, 'POST', '/v1/sub', { body: { ...ok, sub: { ...ok.sub, keys: { ...ok.sub.keys, p256dh: 'BAAA' } } } })).json.error, 'bad_keys');
  const off = Buffer.from(ok.sub.keys.p256dh, 'base64url'); off[64] ^= 1;
  assert.equal((await call(env2.base, 'POST', '/v1/sub', { body: { ...ok, sub: { ...ok.sub, keys: { ...ok.sub.keys, p256dh: off.toString('base64url') } } } })).json.error, 'bad_keys', 'punto fuera de la curva');
});

test('ritmo por IP en memoria (la de Cloudflare, solo si llega por el proxy local)', async t => {
  const env = await setup(t, { perMin: 5 });
  for (let i = 0; i < 5; i++) assert.equal((await call(env.base, 'GET', '/v1/key', { ip: '198.51.100.1' })).status, 200);
  const r = await call(env.base, 'GET', '/v1/key', { ip: '198.51.100.1' });
  assert.equal(r.status, 429); assert.equal(r.headers['retry-after'], '60');
  assert.equal((await call(env.base, 'GET', '/v1/key', { ip: '198.51.100.2' })).status, 200, 'otra IP: su propia cuenta');
  assert.equal((await call(env.base, 'GET', '/v1/key', { ip: 'no-es-una-ip' })).status, 200, 'cabecera rara: cuenta la del socket');
  const env2 = await setup(t, { perMin: 3, ipHeader: '' });
  for (let i = 0; i < 3; i++) await call(env2.base, 'GET', '/v1/key', { ip: `198.51.100.${i + 10}` });
  assert.equal((await call(env2.base, 'GET', '/v1/key', { ip: '198.51.100.99' })).status, 429, 'sin leer cabeceras de IP: todos cuentan como el proxy');
  // y altas nuevas por hora
  const env3 = await setup(t, { createsPerHour: 2 });
  for (let i = 0; i < 2; i++) assert.equal((await env3.subscribe(env3.push.sub(), pending(env3)[0], { ip: '198.51.100.5' })).status, 200);
  assert.equal((await env3.subscribe(env3.push.sub(), pending(env3)[0], { ip: '198.51.100.5' })).status, 429);
});

test('nodo caído: se suscribe igual, no confirma nada sin datos, espera (backoff) y se pone al día al volver', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [tx] = pending(env);
  await env.relay.poll();
  env.node.down = true;
  const r = await env.subscribe(s, tx);
  assert.equal(r.status, 200, 'se guarda aunque no se haya podido comprobar');
  assert.equal(env.relay.stats().unchecked, 1);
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
  // la cadena cambia: el bloque `old` se cae y su altura la ocupa otro con b (y sin c)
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

test('reinicio: lo guardado sigue (validado) y lo caducado no vuelve', async t => {
  const env = await setup(t);
  const s = env.push.sub(), [a, b] = pending(env, 2);
  const { secret } = (await env.subscribe(s, a)).json;
  env.clock.add(70 * H);
  await env.subscribe(s, b, { secret });
  await env.restart();
  assert.deepEqual((await call(env.base, 'GET', '/v1/sub', { secret })).json, { txs: [a, b] });
  env.clock.add(3 * H);
  await env.restart();
  assert.deepEqual((await call(env.base, 'GET', '/v1/sub', { secret })).json, { txs: [b] }, 'a caducó mientras estaba parado');
  // un archivo manipulado: lo que no cuadra, fuera
  await env.relay.close();
  const f = path.join(env.dir, 'state.json'), j = JSON.parse(fs.readFileSync(f, 'utf8'));
  j.subs.push({ id: 'x', e: 'https://evil.example/p', p: 'AA', a: 'AA', c: 0, t: [{ id: 'zz', x: 9e15 }] });
  fs.writeFileSync(f, JSON.stringify(j));
  await env.restart();
  assert.equal(env.relay.stats().subs, 1);
  env.node.mine([b]);
  await env.relay.poll(); await env.block();
  assert.equal(env.push.got.length, 1, 'y sigue avisando');
});
