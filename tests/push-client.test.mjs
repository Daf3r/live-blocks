// node --test tests/push-client.test.mjs — la mitad de la web de «Avisarme aunque cierre la app»
// (src/push.js): lo puro (validar lo guardado, la dirección de tu propio relé, las frases) y el
// recorrido entero con un navegador de mentira (permiso, service worker y PushManager falsos) contra
// el relé DE VERDAD en 127.0.0.1, con su nodo y su servicio push falsos. Comprueba que antes de
// activarlo no sale ni una petición, cómo salen (sin cookies, sin Referer, sin caché, sin seguir
// redirecciones), la clave fijada, un intermediario que cambia la clave VAPID o toca la respuesta,
// el reloj desviado, el relé caído y el borrado.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto, { webcrypto } from 'node:crypto';
import { createRelay } from '../relay/server.mjs';
import { genVapid } from '../relay/push.mjs';
import { genSeal, fingerprint } from '../relay/seal.mjs';
import { fakeNode, fakePush, rid } from './helpers/relay-fakes.mjs';

// ---- un iPhone con la app en la pantalla de inicio, de mentira (antes de cargar push.js)
const ORIGIN = 'https://live-blocks.polarzero.dev', FAKE = 'https://relay.test';
let pushSvc = null, unsubs = 0;
const reg = {
  active: {},
  pushManager: {
    sub: null,
    async getSubscription() { return this.sub; },
    async subscribe({ applicationServerKey }) {
      const s = pushSvc.sub(), pm = this;
      pm.sub = { endpoint: s.endpoint, options: { applicationServerKey: applicationServerKey.slice().buffer },
        toJSON: () => ({ endpoint: s.endpoint, keys: s.keys }), unsubscribe: async () => { pm.sub = null; unsubs++; return true; } };
      return pm.sub;
    },
  },
  showNotification: async () => {}, getNotifications: async () => [],
};
const def = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
// lo que el service worker le dice a la página (sw.js: { lb: 'ping' } tras enseñar la prueba)
const swListeners = [];
const swSay = data => { for (const f of swListeners) f({ data }); };
def('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  language: 'es-ES', maxTouchPoints: 5, onLine: true,
  serviceWorker: { register: async () => reg, ready: Promise.resolve(reg), getRegistration: async () => reg, addEventListener: (k, f) => { if (k === 'message') swListeners.push(f); } } });
def('window', { PushManager: function PushManager() {}, isSecureContext: true });
function N() {}
N.permission = 'default';
N.requestPermission = async () => (N.permission = 'granted');
def('Notification', N);
def('matchMedia', q => ({ matches: /standalone/.test(q) }));
if (!globalThis.crypto) def('crypto', webcrypto);
// fetch: lo que pide la app se apunta (con sus opciones) y va al relé local; `mitm` puede tocar la respuesta
const realFetch = globalThis.fetch, seen = [];
let base = '', down = false, mitm = null;
def('fetch', async (url, o = {}) => {
  seen.push({ url, method: o.method, mode: o.mode, credentials: o.credentials, cache: o.cache, referrerPolicy: o.referrerPolicy, redirect: o.redirect, size: o.body?.length || 0 });
  if (down || !url.startsWith(FAKE)) throw new TypeError('Failed to fetch');
  const r = await realFetch(url.replace(FAKE, base), { method: o.method, headers: { ...o.headers, origin: ORIGIN }, body: o.body });
  return mitm ? mitm(url, r) : r;
});
const P = await import('../src/push.js');

function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return { get: k => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, v); return true; }, del: k => { m.delete(k); }, m };
}
async function setup(t, over = {}) {
  const vapid = genVapid(), sealKey = genSeal(), node = await fakeNode();
  pushSvc = await fakePush({ vapidKey: vapid.publicKey });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-push-client-'));
  const relay = createRelay({ stateDir: dir, vapid, seal: [sealKey], tagKey: crypto.randomBytes(32), mempool: node.url, auto: false, lookup: null,
    endpointCheck: u => (typeof u === 'string' && u.startsWith(pushSvc.url + '/p/') ? u : null), ...over });
  base = `http://127.0.0.1:${(await relay.listen(0, '127.0.0.1')).port}`;
  const store = memStore({ 'lb.ntest': '1', 'lb.relay': JSON.stringify({ url: FAKE, fp: fingerprint(sealKey.pub) }) });
  let changes = 0;
  const push = P.createPush({ store, demo: false, locked: false, onChange: () => changes++ });
  reg.pushManager.sub = null; N.permission = 'default'; N.requestPermission = async () => (N.permission = 'granted'); seen.length = 0; down = false; mitm = null; unsubs = 0;
  t.after(async () => { await relay.close(); await node.close(); await pushSvc.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const tx = () => { const id = rid(); node.mempool.add(id); return id; };
  return { relay, node, store, push, sealKey, vapid, tx, changes: () => changes };
}

test('lo guardado, la dirección de tu propio relé y las claves: solo lo bien formado', () => {
  const ok = { secret: 'a'.repeat(43), relay: 'https://push.polarzero.dev', txs: ['ab'.repeat(32), 'ab'.repeat(32), 'nope'], e: '0123456789abcdef' };
  assert.deepEqual(P.parseSaved(JSON.stringify(ok)), { ...ok, txs: ['ab'.repeat(32)], x: {} });
  // cuándo caduca cada una: solo de las txs guardadas y solo números
  const x = { ['ab'.repeat(32)]: 1.7e12, ['cd'.repeat(32)]: 1.7e12 };
  assert.deepEqual(P.parseSaved(JSON.stringify({ ...ok, x })).x, { ['ab'.repeat(32)]: 1.7e12 });
  assert.deepEqual(P.parseSaved(JSON.stringify({ ...ok, x: { ['ab'.repeat(32)]: 'mañana' } })).x, {});
  assert.deepEqual(P.parseSaved(JSON.stringify({ ...ok, x: 'nada' })).x, {});
  for (const bad of [{ ...ok, secret: 'x' }, { ...ok, relay: 'http://evil.example' }, { ...ok, relay: 'javascript:alert(1)' }]) assert.equal(P.parseSaved(JSON.stringify(bad)), null);
  assert.equal(P.parseSaved('{'), null);
  assert.equal(P.parseSaved(JSON.stringify({ ...ok, txs: Array.from({ length: 30 }, rid) })).txs.length, 20);
  assert.equal(P.relayUrl(' https://Avisos.Example.org/ '), 'https://avisos.example.org');
  for (const bad of ['http://a.example', 'https://a.example/ruta', 'https://a.example/?x=1', 'https://u:p@a.example', 'https://a.example/#x', 'javascript:alert(1)', 'avisos.example.org', '']) assert.equal(P.relayUrl(bad), null, bad);
  const fp = 'ab'.repeat(16);
  assert.deepEqual(P.parseOwn(JSON.stringify({ url: 'https://a.example', fp })), { url: 'https://a.example', fp, key: null });
  assert.equal(P.parseOwn(JSON.stringify({ url: 'https://a.example', fp: 'xyz' })), null);
  assert.equal(P.parseOwn(JSON.stringify({ url: 'https://a.example/x', fp })), null);
  const k = genSeal().pub;
  assert.equal(P.keyBytes(k).length, 65);
  assert.equal(P.keyBytes(k.slice(1)), null);
  assert.ok(P.sameKey(P.keyBytes(k).buffer, P.keyBytes(k)) && !P.sameKey(P.keyBytes(genSeal().pub).buffer, P.keyBytes(k)) && P.sameKey(null, P.keyBytes(k)));
  assert.ok(P.canPush({ sw: true, pushManager: true, notification: true, secure: true }));
  assert.ok(!P.canPush({ sw: true, pushManager: false, notification: true, secure: true }));
  assert.deepEqual(P.RELAY_KEYS.map(P.keyBytes).filter(x => !x), [], 'las claves fijadas, si las hay, son claves P-256 válidas');
});

test('las frases: qué sale, quién lo ve, lo que no se puede evitar, y cada fallo dicho claro', () => {
  const l = P.privacyLines('push.polarzero.dev', 'Cloudflare');
  assert.equal(l.length, 5);
  assert.match(l[0], /push\.polarzero\.dev.*sobre sellado/);
  assert.match(l[1], /Cloudflare.*IP, la hora y un paquete de tamaño fijo/);
  assert.match(l[2], /huella con clave/);
  assert.match(l[3], /no se puede evitar/);
  assert.equal(P.privacyLines('mio.example', '').length, 4, 'sin nadie delante, esa línea no sale');
  const whys = ['down', 'full', 'rate', 'key', 'denied', 'perm', 'gesture', 'unsupported', 'sw', 'subscribe', 'conf', 'lost', 'gone', 'expired', 'none', 'old', 'clock', 'unknown', 'too_many', 'url', 'fp', 'bad'];
  const texts = whys.map(why => P.whyText({ why }));
  assert.equal(new Set(texts).size, whys.length, 'cada causa, su frase');
  assert.match(P.whyText({ why: 'down' }), /no responde/);
  assert.match(P.whyText({ why: 'down' }, { online: false }), /no tiene conexión/, 'sin red: se dice que es la red de aquí');
  assert.match(P.whyText({ why: 'key' }), /clave que esta app tiene fijada/);
  assert.match(P.whyText({ why: 'conf', h: 900123 }), /900\.123/);
  assert.match(P.whyText({ why: 'clock' }), /Fecha y hora/);
  assert.equal(P.whyText({ why: 'unknown' }), 'El servidor de avisos aún no ve esta tx. Reintenta en unos segundos.', 'corta y con qué hacer');
  assert.match(P.whyText({ why: 'subscribe' }, { brave: true }), /Brave.*mensajería push/);
  // el permiso: dónde se cambia en cada sistema
  assert.match(P.whyText({ why: 'denied' }, { plat: 'ios-app' }), /Ajustes del iPhone o iPad → Notificaciones → Live·Blocks/);
  assert.match(P.whyText({ why: 'denied' }, { plat: 'android' }), /Permisos → Notificaciones/);
  assert.match(P.whyText({ why: 'perm' }, { plat: 'ios-app' }), /elige «Permitir»/);
  // la prueba: cuánto esperar y lo que dijo el servicio push, sin identificadores
  assert.match(P.whyText({ why: 'prate', wait: 42 }), /espera 42 s/);
  assert.match(P.whyText({ why: 'prate', wait: 1800 }), /unos 30 min/);
  assert.match(P.whyText({ why: 'push', pwhy: 'auth', svc: 'apple', code: 403, reason: 'BadJwtToken' }), /Apple.*firma.*\(BadJwtToken\)/);
  assert.match(P.whyText({ why: 'push', pwhy: 'gone', svc: 'google', code: 410 }), /Google.*ya no existe/);
  assert.match(P.whyText({ why: 'push', pwhy: 'down', svc: '' }), /el servicio push no responde/);
  assert.match(P.whyText({ why: 'push', pwhy: 'bad', svc: 'mozilla', code: 400 }), /Mozilla \(HTTP 400\)/);
  assert.equal(P.deviceName('ios-app', navigator.userAgent), 'este iPhone');
  assert.equal(P.deviceName('desktop', ''), 'este navegador');
  // junto al botón: qué sale, a dónde, quién lo entrega y cuánto dura
  const c = P.consentLine({ host: 'push.polarzero.dev', via: 'Cloudflare', svc: 'apple', device: 'este iPhone' });
  assert.match(c, /^Sale de este iPhone, sellado para push\.polarzero\.dev: este txid/);
  assert.match(c, /Cloudflare solo ve tu IP/); assert.match(c, /Apple entrega el aviso, cifrado/); assert.match(c, /72 h/);
  assert.doesNotMatch(P.consentLine({ host: 'mio.example', via: '' }), /solo ve tu IP/);
  assert.equal(P.guessSvc('ios-app', navigator.userAgent), 'apple');
  assert.equal(P.guessSvc('android', 'Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile'), 'google');
  assert.equal(P.guessSvc('desktop', 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0'), 'mozilla');
});

test('sin relé configurado (sin clave fijada ni relé propio) no se ofrece', async () => {
  const push = P.createPush({ store: memStore(), demo: false, locked: false });
  assert.equal(push.can, true, 'el navegador podría');
  assert.equal(push.supported, P.RELAY_KEYS.length > 0, 'pero sin la clave del relé no hay con quién hablar');
  assert.equal(P.createPush({ store: memStore(), demo: true }).can, false, 'en la demo, nunca');
});

test('recorrido entero: nada sale antes del clic; activar, «lo que guarda de mí», el aviso, y borrar', async t => {
  const env = await setup(t), { push, store } = env;
  assert.equal(push.supported, true);
  assert.equal(push.active, false);
  push.sync([]); await push.refresh();
  assert.equal(seen.length, 0, 'sin activarlo, ni una petición');
  const a = env.tx();
  const r = await push.on(a);
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(seen.map(s => `${s.method || 'GET'} ${s.url.replace(FAKE, '')}`), ['GET /v1/key', 'POST /v1/op']);
  for (const s of seen) {
    assert.equal(s.mode, 'cors'); assert.equal(s.credentials, 'omit'); assert.equal(s.cache, 'no-store');
    assert.equal(s.referrerPolicy, 'no-referrer'); assert.equal(s.redirect, 'error');
  }
  assert.equal(seen[1].size, 1638, 'el sobre, de tamaño fijo');
  assert.equal(N.permission, 'granted');
  assert.ok(push.active && push.has(a) && push.count === 1);
  const saved = JSON.parse(store.get('lb.push'));
  assert.match(saved.secret, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(saved.relay, FAKE);
  assert.equal(JSON.parse(store.get('lb.relay')).key, env.sealKey.pub, 'la clave del relé propio queda fijada tras comprobar su huella');
  assert.equal(env.relay.stats().subs, 1);
  // lo que guarda de mí: exactamente su registro, con la huella del endpoint igual que la de aquí
  const me = await push.me();
  assert.equal(me.ok, true); assert.equal(me.n, 1); assert.equal(me.svc, '127.0.0.1'); assert.equal(me.q, 0);
  assert.equal(me.fp, me.mine); assert.match(me.fp, /^[0-9a-f]{8}$/);
  // el bloque: el relé avisa y el navegador lo descifra
  await env.relay.poll();
  const blk = env.node.mine([a], 30);
  await env.relay.poll(); await env.relay.flush();
  assert.equal(pushSvc.got.length, 1);
  assert.deepEqual(pushSvc.got[0].msg, { v: 1, tx: a, h: blk.h });
  push.sync([{ id: a, c: blk.h }]);
  assert.equal(push.active, false, 'confirmada: aquí también se olvida, sin petición');
  assert.equal(seen.length, 3);
  // otra, y quitarla a mano: fuera del relé y fuera la suscripción del navegador
  const b = env.tx();
  assert.deepEqual(await push.on(b), { ok: true });
  assert.deepEqual(await push.off(b), { ok: true });
  assert.equal(env.relay.stats().subs, 0);
  assert.equal(reg.pushManager.sub, null); assert.ok(unsubs >= 1);
  assert.equal(store.get('lb.push'), null);
  // y «Borrar todo»
  const c = env.tx();
  await push.on(c);
  assert.deepEqual(await push.wipe(), { ok: true });
  assert.equal(env.relay.stats().subs, 0);
  assert.equal(store.get('lb.push'), null);
  assert.deepEqual(await push.me(), { ok: true, none: true });
});

test('activar: el permiso se pide en el mismo gesto, cada paso se dice y queda cuándo caduca', async t => {
  const env = await setup(t), { push, store } = env;
  let asked = 0;
  N.requestPermission = async () => { asked++; return (N.permission = 'granted'); };
  const a = env.tx(), seenStages = [];
  const p = push.on(a);
  assert.equal(asked, 1, 'el permiso se pide sin esperar nada antes (iPhone solo lo enseña dentro del gesto)');
  assert.equal(push.busy(a), 'on'); assert.equal(push.stage(a), 'perm');
  const tick = setInterval(() => seenStages.push(push.stage(a)), 1);
  const t0 = Date.now(), r = await p;
  clearInterval(tick);
  assert.deepEqual(r, { ok: true });
  assert.equal(push.busy(a), ''); assert.equal(push.stage(a), '', 'al acabar no queda ningún «Activando…»');
  assert.ok(seenStages.includes('send') || seenStages.includes('prep'), `pasos vistos: ${[...new Set(seenStages)]}`);
  // caduca a las 72 h (lo dice el relé), y se guarda aquí con lo demás
  const x = push.expiry(a);
  assert.ok(Math.abs(x - (t0 + 72 * 3600e3)) < 60e3, `caduca ${x - t0} ms después`);
  assert.equal(push.soonest, x);
  assert.equal(JSON.parse(store.get('lb.push')).x[a], x);
  assert.match(push.consent(), /^Sale de este iPhone, sellado para relay\.test: este txid/);
  // el permiso, denegado o sin elegir: se dice cómo arreglarlo, y nada sale
  const b = env.tx(); seen.length = 0;
  N.permission = 'default'; N.requestPermission = async () => (N.permission = 'denied');
  const rd = await push.on(b);
  assert.deepEqual(rd, { ok: false, why: 'denied' });
  assert.match(push.whyText(rd), /Ajustes del iPhone o iPad → Notificaciones → Live·Blocks/);
  assert.equal(push.blocked, true, 'con un aviso activo y el permiso quitado: se avisa');
  N.permission = 'default'; N.requestPermission = async () => 'default';
  assert.deepEqual(await push.on(b), { ok: false, why: 'perm' });
  assert.ok(!seen.some(s => s.url.endsWith('/v1/op')), 'sin permiso no se manda nada');
  assert.equal(push.last(b)?.why, 'perm');
});

test('el aviso caducado (72 h) se quita solo y se dice por qué', async t => {
  const env = await setup(t), { push, store } = env;
  const a = env.tx(), b = env.tx();
  await push.on(a); await push.on(b);
  const s = JSON.parse(store.get('lb.push'));
  s.x[a] = Date.now() - 1000;                                  // a ya pasó sus 72 h
  store.set('lb.push', JSON.stringify(s));
  const again = P.createPush({ store, demo: false, locked: false });
  again.sync([{ id: a }, { id: b }]);
  assert.equal(again.has(a), false); assert.equal(again.has(b), true);
  assert.equal(again.last(a)?.why, 'expired');
  assert.match(again.whyText(again.last(a)), /caducó \(72 h\)/);
});

test('aviso de prueba: por el camino de verdad, sin txid; llega, se dice; y cada fallo, en claro', async t => {
  const env = await setup(t), { push } = env;
  assert.deepEqual(await push.ping(), { ok: false, why: 'none' }, 'sin nada activo no hay qué probar');
  const a = env.tx();
  await push.on(a);
  seen.length = 0;
  const heard = [];
  const off = push.onPing(at => heard.push(at));
  const r = await push.ping();
  assert.equal(r.ok, true); assert.equal(r.code, 201);
  assert.deepEqual(seen.map(s => `${s.method} ${s.url.replace(FAKE, '')} ${s.size}`), ['POST /v1/op 1638'], 'un sobre, del tamaño de siempre');
  const got = pushSvc.got.at(-1);
  assert.deepEqual(got.msg, { v: 1, ping: 1 }, 'el servicio push recibe la prueba, sin txid');
  assert.equal(got.size, 262, 'y mide lo mismo que un aviso de verdad');
  // el service worker la enseña y se lo dice a la página
  const before = Date.now();
  swSay({ lb: 'ping' });
  assert.equal(heard.length, 1); assert.ok(push.pingAt >= before);
  swSay({ tx: 'zz' }); swSay(null);
  assert.equal(heard.length, 1, 'solo cuenta su mensaje');
  off();
  // otra enseguida: el relé pide esperar, y se dice cuánto
  const r2 = await push.ping();
  assert.equal(r2.why, 'prate'); assert.ok(r2.wait > 0 && r2.wait <= 60);
  assert.match(push.whyText(r2), /espera \d+ s/);
  assert.equal(push.has(a), true, 'esperar no quita nada');
});

test('aviso de prueba rechazado por el servicio push: el porqué sin identificadores; si ya no existe, se borra', async t => {
  const env = await setup(t, { pingGap: 0 }), { push } = env;
  const a = env.tx();
  await push.on(a);
  const id = reg.pushManager.sub.endpoint.split('/p/')[1];
  pushSvc.status(id, 403, { 'content-type': 'application/json' }, JSON.stringify({ reason: 'BadJwtToken' }));
  const r = await push.ping();
  assert.equal(r.why, 'push'); assert.equal(r.pwhy, 'auth'); assert.equal(r.code, 403); assert.equal(r.reason, 'BadJwtToken');
  assert.ok(!JSON.stringify(r).includes(id), 'sin la dirección de la suscripción');
  assert.match(push.whyText(r), /firma del servidor de avisos \(BadJwtToken\)/);
  assert.equal(push.has(a), true, 'un fallo del servidor no borra lo tuyo');
  pushSvc.status(id, 500);
  assert.match(push.whyText(await push.ping()), /no responde/);
  pushSvc.status(id, 410);
  const g = await push.ping();
  assert.equal(g.pwhy, 'gone');
  assert.match(push.whyText(g), /ya no existe/);
  assert.equal(push.active, false, 'la suscripción ya no existe: fuera de aquí');
  assert.equal(push.last(a)?.why, 'lost');
  assert.equal(env.relay.stats().subs, 0, 'y fuera del relé');
});

test('la suscripción anulada por el navegador se nota también al probar', async t => {
  const env = await setup(t), { push } = env;
  const a = env.tx();
  await push.on(a);
  reg.pushManager.sub = null;
  assert.deepEqual(await push.ping(), { ok: false, why: 'lost' });
  assert.equal(push.active, false);
  await new Promise(r => setTimeout(r, 100));
  assert.equal(env.relay.stats().subs, 0, 'y se borra del relé');
});

test('«avisar siempre así»: opcional, apagado por defecto, solo de este navegador, y «Borrar todo» lo apaga', async t => {
  const env = await setup(t), { push, store } = env;
  assert.equal(push.auto, false, 'apagado por defecto');
  push.setAuto(true);
  assert.equal(push.auto, true); assert.equal(store.get('lb.pauto'), '1');
  push.setAuto(false);
  assert.equal(push.auto, false); assert.equal(store.get('lb.pauto'), null);
  push.setAuto(true); await push.on(env.tx());
  assert.deepEqual(await push.wipe(), { ok: true });
  assert.equal(push.auto, false, 'borrar todo también quita el consentimiento recordado');
  assert.equal(store.get('lb.pauto'), null);
  assert.equal(P.createPush({ store: memStore({ 'lb.pauto': '1' }), demo: true }).auto, false, 'en la demo, nunca');
});

test('dejar de seguir una tx la quita también del relé; si el navegador anuló la suscripción, se dice y se borra', async t => {
  const env = await setup(t), { push } = env;
  const [a, b] = [env.tx(), env.tx()];
  await push.on(a); await push.on(b);
  assert.equal(push.count, 2);
  push.sync([{ id: b }]);                                   // a ya no está en «Siguiendo»
  await new Promise(r => setTimeout(r, 100));
  assert.equal(push.count, 1);
  assert.equal((await push.me()).n, 1);
  reg.pushManager.sub = null;                               // el permiso se retiró: el navegador la anuló
  await push.refresh();
  assert.equal(push.active, false);
  assert.equal(push.last(b)?.why, 'lost');
  assert.equal(env.relay.stats().subs, 0, 'y se borra del relé');
});

test('relé caído: se dice claro y no queda nada a medias', async t => {
  const env = await setup(t), { push } = env;
  down = true;
  const r = await push.on(env.tx());
  assert.deepEqual(r, { ok: false, why: 'down' });
  assert.match(push.whyText(r), /no responde/);
  assert.equal(push.active, false);
  assert.equal(reg.pushManager.sub, null, 'no se queda una suscripción colgando');
});

test('una tx que el nodo del servidor de avisos no conoce: se dice corto, con qué hacer, y no queda nada a medias', async t => {
  const env = await setup(t, { unknownRetry: 0 }), { push } = env;
  const ghost = rid();                                      // la app la ve en su servidor; al nodo del relé no le ha llegado
  const r = await push.on(ghost);
  assert.deepEqual(r, { ok: false, why: 'unknown' });
  assert.equal(push.whyText(r), 'El servidor de avisos aún no ve esta tx. Reintenta en unos segundos.');
  assert.equal(push.has(ghost), false); assert.equal(push.active, false);
  assert.equal(env.store.get('lb.push'), null, 'nada guardado aquí');
  assert.equal(reg.pushManager.sub, null, 'ni una suscripción del navegador colgando');
  assert.equal(env.relay.stats().subs, 0, 'ni nada en el relé');
  assert.deepEqual(push.last(ghost), r, 'queda dicho en esa tx («Volver a intentarlo»)');
  // le llega al nodo: al reintentar, entra
  env.node.mempool.add(ghost);
  assert.equal((await push.on(ghost)).ok, true);
  assert.equal(push.last(ghost), null);
  // con otra ya activa, una que el nodo no conoce no toca lo que hay (no es «el relé ya no tiene nada tuyo»)
  const r2 = await push.on(rid());
  assert.equal(r2.why, 'unknown');
  assert.equal(push.has(ghost), true); assert.equal(push.count, 1);
  assert.ok(reg.pushManager.sub, 'la suscripción sigue: hay otra tx esperando');
  assert.equal((await push.me()).n, 1);
  assert.ok(env.store.get('lb.push').includes(ghost) && Object.keys(JSON.parse(env.store.get('lb.push'))).sort().join() === 'e,relay,secret,txs,x', 'lb.push, como siempre: ninguna clave nueva');
});

test('clave fijada: otra huella, un intermediario que cambia la clave VAPID o toca la respuesta → no se usa', async t => {
  const env = await setup(t), { push, store } = env;
  store.set('lb.relay', JSON.stringify({ url: FAKE, fp: 'ab'.repeat(16) }));
  assert.equal((await push.on(env.tx())).why, 'key', 'el relé no presenta la clave de esa huella');
  assert.ok(!seen.some(s => s.url.endsWith('/v1/op')), 'y no se le manda nada');
  store.set('lb.relay', JSON.stringify({ url: FAKE, fp: fingerprint(env.sealKey.pub) }));
  // en medio, alguien pone su clave VAPID (para que el navegador se suscriba a la suya)
  mitm = async (url, r) => {
    if (!url.endsWith('/v1/key')) return r;
    const j = await r.json();
    return new Response(JSON.stringify({ ...j, vapid: genVapid().publicKey }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  assert.equal((await push.on(env.tx())).why, 'key', 'el relé ve dentro del sobre que no es su clave');
  assert.equal(env.relay.stats().subs, 0);
  assert.equal(reg.pushManager.sub, null, 'y la suscripción a la clave falsa se anula');
  // en medio, alguien toca la respuesta sellada
  mitm = async (url, r) => {
    if (!url.endsWith('/v1/op')) return r;
    const b = new Uint8Array(await r.arrayBuffer()); b[100] ^= 1;
    return new Response(b, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
  };
  assert.equal((await push.on(env.tx())).why, 'key');
  assert.equal(push.active, false);
});

test('reloj del móvil desviado: el relé lo dice (sellado) y la app repite con la hora buena', async t => {
  const env = await setup(t, { now: () => Date.now() + 10 * 60e3 });
  assert.deepEqual(await env.push.on(env.tx()), { ok: true });
  assert.equal(seen.filter(s => s.url.endsWith('/v1/op')).length, 2, 'una con la hora mala, otra con la buena');
});

test('tu propio relé desde Preferencias: comprueba la huella antes de guardarlo; volver al oficial borra lo del tuyo', async t => {
  const env = await setup(t), { push, store } = env;
  store.del('lb.relay');
  assert.deepEqual(await push.setOwn('http://inseguro.example', 'ab'.repeat(16)), { ok: false, why: 'url' });
  assert.deepEqual(await push.setOwn(FAKE, 'corta'), { ok: false, why: 'fp' });
  assert.deepEqual(await push.setOwn(FAKE, 'ab'.repeat(16)), { ok: false, why: 'key' });
  assert.equal(store.get('lb.relay'), null);
  const fp = fingerprint(env.sealKey.pub).match(/.{4}/g).join(' ');
  assert.deepEqual(await push.setOwn(FAKE, fp), { ok: true });
  assert.deepEqual(push.own, { url: FAKE, fp: fingerprint(env.sealKey.pub) });
  assert.equal(push.host, 'relay.test');
  await push.on(env.tx());
  assert.equal(env.relay.stats().subs, 1);
  await push.setOwn('');
  assert.equal(push.own, null);
  assert.equal(env.relay.stats().subs, 0, 'al cambiar de relé, lo del anterior se borra');
  assert.equal(push.active, false);
});

test('«consented»: tras activar un aviso, la 🔔 activa a la primera; se olvida con «Borrar todo» y en la demo no existe', async t => {
  const env = await setup(t), { push, store } = env;
  assert.equal(push.consented, false, 'al principio no');
  const a = env.tx();
  assert.deepEqual(await push.on(a), { ok: true });
  assert.equal(push.consented, true); assert.equal(store.get('lb.pok'), '1');
  assert.deepEqual(await push.off(a), { ok: true });
  assert.equal(push.consented, true, 'aunque no quede ningún aviso activo');
  assert.deepEqual(await push.wipe(), { ok: true });
  assert.equal(push.consented, false); assert.equal(store.get('lb.pok'), null);
  assert.equal(P.createPush({ store: memStore({ 'lb.pok': '1' }), demo: true }).consented, false, 'en la demo, nunca');
});

test('el consentimiento pertenece al relé elegido, incluso sin txs pendientes', async t => {
  const { push, store } = await setup(t);
  store.set('lb.pok', '1'); push.setAuto(true);
  assert.equal(push.active, false);
  assert.equal(push.consented && push.auto, true);
  await push.setOwn('');
  assert.equal(push.auto, false);
  assert.equal(push.consented, false);
  assert.equal(seen.length, 0);
});

test('comprobar el mismo relé conserva los avisos y no permite altas simultáneas', async t => {
  const env = await setup(t), { push } = env;
  await push.on(env.tx()); push.setAuto(true);
  const dest = push.destination;
  const check = push.setOwn(FAKE, fingerprint(env.sealKey.pub));
  assert.equal(push.switching, true);
  assert.equal((await push.me()).why,'busy');
  assert.equal((await push.ping()).ok,false);
  assert.equal((await push.on(env.tx())).why, 'busy');
  assert.equal((await push.setOwn('')).why, 'busy');
  assert.deepEqual(await check, { ok: true, same: true });
  assert.equal(push.switching, false);
  assert.equal(push.destination, dest);
  assert.ok(push.auto && push.consented && push.count === 1);
  down = true;
  assert.deepEqual(await push.setOwn(''), { ok: true, unconfirmed: true });
  assert.notEqual(push.destination, dest);
  assert.equal(push.own, null);
  assert.equal(push.active || push.auto || push.consented, false);
  assert.equal(env.relay.stats().subs, 1);
});
