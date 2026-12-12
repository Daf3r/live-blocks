// node --test tests/sw.test.mjs — el service worker (sw.js) con un «self» de mentira: ante un push,
// SIEMPRE enseña una notificación (iPhone lo exige), valida lo que llega y no pide nada a la red;
// tocarla abre Siguiendo (la tx si se eligieron detalles). Sin navegador: se ejecuta el archivo en un contexto aislado de node:vm.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fakeIdb } from './helpers/fake-idb.mjs';
import { saveSwLang, forgetSwLang } from '../src/swlang.js';

const SRC = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
// language: navigator.language del sistema; idb: IndexedDB de mentira (tests/helpers/fake-idb.mjs) o
// nada (como un navegador sin él); timer: el setTimeout que ve sw.js
function load(language = 'es-ES', { idb, timer = setTimeout } = {}) {
  const on = {}, shown = [], opened = [], posted = [];
  let fetched = 0;
  const win = { focus: async () => 'focused', postMessage: (m, ports) => m.lb === 'presentation' ? ports[0].postMessage(false) : posted.push(JSON.parse(JSON.stringify(m))) };
  const self = {
    addEventListener: (type, fn) => { on[type] = fn; },
    skipWaiting() {}, navigator: { language }, indexedDB: idb,
    registration: { showNotification: async (title, opts) => { shown.push(JSON.parse(JSON.stringify({ title, ...opts }))); } },
    clients: { claim: async () => {}, matchAll: async () => (self.windows ? [win] : []), openWindow: async url => { opened.push(url); } },
    windows: false,
  };
  const ctx = vm.createContext({ self, MessageChannel, URL, Intl, JSON, Number, String, setTimeout: timer, fetch: () => { fetched++; }, console });
  vm.runInContext(SRC, ctx);
  const fire = async (type, ev) => { let p; on[type]({ ...ev, waitUntil: x => { p = x; } }); await p; };
  const push = data => fire('push', { data: data === undefined ? null : { text: () => (typeof data === 'string' ? data : JSON.stringify(data)) } });
  return { on, shown, opened, posted, self, push, fire, fetched: () => fetched, ctx, txt: () => vm.runInContext('TXT', ctx) };
}
const TX = 'c0ffee'.repeat(10) + 'beef';

const kv = idb => idb.dbs.get('lb').stores.get('kv');
async function configured(language, policy = { details:true }) {
  const idb = fakeIdb();
  await saveSwLang('es', idb);
  kv(idb).delete('lang');
  kv(idb).set('notices', policy);
  return load(language, { idb });
}

test('por defecto solo muestra texto genérico, sin identificadores en tag o data, y abre Siguiendo', async () => {
  for (const sw of [load(), await configured('es', { details:'true' }), await configured('es', { details:1 })]) {
    await sw.push({ v:1, tx:TX, h:927123 });
    assert.equal(sw.shown.length, 1);
    const n = sw.shown[0];
    assert.equal(n.title, 'Live·Blocks');
    assert.equal(n.body, 'Abre la app para ver qué ha pasado.');
    assert.equal(n.tag, 'lb-following');
    assert.deepEqual(n.data, { section:'following' });
    assert.doesNotMatch(JSON.stringify(n), /c0ffee|927/);
    await sw.fire('notificationclick', { notification:{ ...n, close() {} } });
    assert.deepEqual(sw.opened, ['./#notice=following']);
    assert.equal(sw.fetched(), 0);
  }
});

test('con detalles, push válido: «Transacción confirmada», txid corto y altura; etiqueta = txid para no repetir', async () => {
  const sw = await configured('es-ES');
  await sw.push({ v: 1, tx: TX, h: 927123 });
  assert.equal(sw.shown.length, 1);
  const n = sw.shown[0];
  assert.equal(n.title, 'Transacción confirmada');
  assert.equal(n.body, 'c0ffeec0…ffeebeef · bloque #927.123');
  assert.equal(n.tag, TX, 'la misma etiqueta que el aviso de la página');
  assert.deepEqual(n.data, { tx: TX });
  assert.equal(n.lang, 'es');
  assert.equal(sw.fetched(), 0, 'no pide nada a la red');
});

test('en inglés si el sistema no está en español', async () => {
  const sw = await configured('en-GB');
  await sw.push({ v: 1, tx: TX, h: 927123 });
  assert.equal(sw.shown[0].title, 'Transaction confirmed');
  assert.equal(sw.shown[0].body, 'c0ffeec0…ffeebeef · block #927,123');
});

test('push vacío, roto o raro: igualmente sale una notificación genérica (y nada del contenido raro)', async () => {
  for (const d of [undefined, '', 'no es json', '{"tx":"<img src=x>","h":1}', { tx: TX.toUpperCase(), h: 5 }, { tx: TX + 'a', h: 5 }, 'x'.repeat(500), '[]', 'null']) {
    const sw = load();
    await sw.push(d);
    assert.equal(sw.shown.length, 1, `siempre una: ${String(typeof d === 'object' ? JSON.stringify(d) : d).slice(0, 30)}`);
    assert.equal(sw.shown[0].title, 'Live·Blocks');
    assert.equal(sw.shown[0].tag, 'lb-push');
    assert.deepEqual(sw.shown[0].data, {});
    assert.ok(!sw.shown[0].body.includes('<'));
  }
  const sw = await configured();
  await sw.push({ tx: TX, h: -1 });
  assert.equal(sw.shown[0].body, 'c0ffeec0…ffeebeef', 'altura rara: solo el txid');
  await sw.push({ tx: TX, h: '927123' });
  assert.equal(sw.shown[1].body, 'c0ffeec0…ffeebeef');
});

test('tocarla: abre la app en esa tx, o se la pasa a la ventana abierta', async () => {
  const sw = load();
  let closed = 0;
  await sw.fire('notificationclick', { notification: { data: { tx: TX }, close: () => closed++ } });
  assert.deepEqual(sw.opened, ['./#notice=' + TX]);
  sw.self.windows = true;
  await sw.fire('notificationclick', { notification: { data: { tx: TX }, close: () => closed++ } });
  assert.deepEqual(sw.posted, [{ tx: TX }]);
  await sw.fire('notificationclick', { notification: { data: { tx: '../evil' }, close: () => closed++ } });
  assert.equal(sw.posted.length, 1, 'un tx que no es un txid no se pasa');
  assert.equal(closed, 3);
});

test('aviso de prueba ({ v: 1, ping: 1 }): «Prueba de aviso», se cierra sola y se lo dice a la página', async () => {
  const sw = load('es-ES');
  await sw.push({ v: 1, ping: 1 });
  assert.equal(sw.shown.length, 1);
  const n = sw.shown[0];
  assert.equal(n.title, 'Prueba de aviso');
  assert.match(n.body, /mismo camino que el aviso de tu tx/);
  assert.equal(n.tag, 'lb-ping'); assert.deepEqual(n.data, {});
  assert.equal(n.requireInteraction, false, 'la de prueba no se queda clavada');
  assert.deepEqual(sw.posted, [], 'sin la app abierta, nadie a quien decírselo');
  sw.self.windows = true;
  await sw.push({ v: 1, ping: 1 });
  assert.deepEqual(sw.posted, [{ lb: 'ping' }], 'con la app abierta: «ha llegado»');
  const en = load('en-US');
  await en.push({ v: 1, ping: 1 });
  assert.equal(en.shown[0].title, 'Test alert');
  // ping con algo raro, o junto a un txid: no es la prueba
  for (const d of [{ ping: true }, { ping: 2 }, { ping: '1' }]) { const s = load(); await s.push(d); assert.equal(s.shown[0].tag, 'lb-push'); }
  const both = await configured(); await both.push({ v: 1, tx: TX, ping: 1 });
  assert.equal(both.shown[0].title, 'Transacción confirmada');
  assert.equal(both.shown[0].requireInteraction, true, 'la de la tx sí se queda hasta que la veas');
  // tocarla: abre la app (sin tx) o trae la ventana al frente, sin pasarle nada
  const c = load();
  await c.fire('notificationclick', { notification: { data: {}, close() {} } });
  assert.deepEqual(c.opened, ['./']);
  c.self.windows = true;
  await c.fire('notificationclick', { notification: { data: {}, close() {} } });
  assert.deepEqual(c.posted, []); assert.equal(c.opened.length, 1);
});

test('si la ventana abierta no deja que la traigan al frente, se abre otra en esa tx', async () => {
  const sw = load();
  sw.self.windows = true;
  sw.self.clients.matchAll = async () => [{ focus: () => Promise.reject(new Error('no')), postMessage() {} }];
  await sw.fire('notificationclick', { notification: { data: { tx: TX }, close() {} } });
  assert.deepEqual(sw.opened, ['./#notice=' + TX]);
});

test('sigue sin caché ni intercepción de peticiones', () => {
  const sw = load();
  assert.deepEqual(Object.keys(sw.on).sort(), ['activate', 'install', 'notificationclick', 'push']);
  assert.ok(!/caches\.|addEventListener\(['"]fetch/.test(SRC));
});

// ── Idioma de los push: es/en/pt/fr. El elegido a mano en la app (lb.lang, copiado en IndexedDB por
// src/swlang.js) manda; si no hay, el del sistema; si no es ninguno de los cuatro, inglés.
const LANGS = ['es', 'en', 'pt', 'fr'];
const now = fn => setImmediate(fn);      // un setTimeout que «vence» enseguida: para no esperar 1 s de verdad

test('textos: cada clave en los cuatro idiomas, no vacía y traducida', () => {
  const T = load().txt();
  assert.deepEqual(Object.keys(T).sort(), [...LANGS].sort());
  const keys = Object.keys(T.es).sort();
  assert.deepEqual(keys, ['block', 'other', 'ping', 'pingBody', 'tx']);
  for (const l of LANGS) {
    assert.deepEqual(Object.keys(T[l]).sort(), keys, `${l}: mismas claves que el español`);
    for (const k of keys) {
      assert.equal(typeof T[l][k], 'string', `${l}.${k}`);
      assert.ok(T[l][k].trim().length > 0, `${l}.${k} vacía`);
      assert.ok(!/[<>]/.test(T[l][k]), `${l}.${k}: sin HTML`);
      if (l !== 'es') assert.notEqual(T[l][k], T.es[k], `${l}.${k} sin traducir`);
    }
  }
});

test('tipografía: francés con espacio fino antes de : ; ! ? y sin comillas rectas; portugués sin comillas rectas', () => {
  const T = load().txt();
  for (const v of Object.values(T.fr)) {
    assert.ok(!/[ \u00a0][:;!?]/.test(v), `fr: antes de un signo doble va U+202F: ${JSON.stringify(v)}`);
    assert.ok(!/« | »/.test(v), `fr: espacio normal junto a « »: ${JSON.stringify(v)}`);
    assert.ok(!/['"]/.test(v), `fr: apóstrofo y comillas curvos: ${JSON.stringify(v)}`);
  }
  assert.match(T.fr.pingBody, /tx\u202f:/);
  for (const v of Object.values(T.pt)) assert.ok(!/['"]/.test(v), `pt: comillas curvas: ${JSON.stringify(v)}`);
  assert.match(T.pt.pingBody, /\bsua tx\b/, 'pt-BR: «sua» (você)');
  assert.match(T.fr.pingBody, /\bta tx\b/, 'fr: «ta» (tu)');
});

test('del sistema: portugués y francés con sus cifras; cualquier otro idioma, inglés; sin idioma, español', async () => {
  const pt = await configured('pt-BR');
  await pt.push({ v: 1, tx: TX, h: 927123 });
  assert.equal(pt.shown[0].title, 'Transação confirmada');
  assert.equal(pt.shown[0].body, 'c0ffeec0…ffeebeef · bloco #927.123');
  assert.equal(pt.shown[0].lang, 'pt');
  const fr = await configured('fr-CA');
  await fr.push({ v: 1, tx: TX, h: 927123 });
  assert.equal(fr.shown[0].title, 'Transaction confirmée');
  assert.equal(fr.shown[0].body, 'c0ffeec0…ffeebeef · bloc #' + new Intl.NumberFormat('fr').format(927123));
  assert.equal(fr.shown[0].lang, 'fr');
  await fr.push({ v: 1, ping: 1 });
  assert.equal(fr.shown[1].title, 'Alerte de test');
  await fr.push('basura');
  assert.equal(fr.shown[2].body, 'Ouvre l’app pour voir ce qui s’est passé.');
  for (const [sys, title] of [['de-DE', 'Transaction confirmed'], ['ja', 'Transaction confirmed'], ['PT-pt', 'Transação confirmada'], ['', 'Transacción confirmada'], [undefined, 'Transacción confirmada']]) {
    const sw = await configured(sys);
    await sw.push({ v: 1, tx: TX });
    assert.equal(sw.shown[0].title, title, `sistema ${sys}`);
  }
});

test('el idioma elegido en la app (IndexedDB «lb») manda sobre el del sistema; la conexión se cierra', async () => {
  const idb = fakeIdb();
  assert.equal(await saveSwLang('fr', idb), true);
  kv(idb).set('notices', { details:true });
  const sw = load('en-US', { idb });
  await sw.push({ v: 1, tx: TX, h: 927123 });
  assert.equal(sw.shown[0].title, 'Transaction confirmée');
  assert.equal(sw.shown[0].lang, 'fr');
  await sw.push({ v: 1, ping: 1 });
  assert.equal(sw.shown[1].title, 'Alerte de test');
  assert.equal(idb.openConnections, 0, 'sw.js cierra la base al leer (si no, bloquearía el borrado)');
  assert.equal(await saveSwLang('pt', idb), true);
  await sw.push({ v: 1, tx: TX });
  assert.equal(sw.shown[2].title, 'Transação confirmada', 'cambiarlo en la app vale para el siguiente push');
  assert.equal(await forgetSwLang(idb), true);        // «Borrar mis datos locales»
  await sw.push({ v: 1, tx: TX });
  assert.equal(sw.shown[3].title, 'Live·Blocks', 'borrado: vuelve al aviso privado');
  assert.equal(sw.shown[3].body, 'Open the app to see what happened.', 'vuelve al idioma del sistema');
  assert.equal(sw.fetched(), 0);
});

test('respaldo: sin base, base sin almacén, valor raro, error o base que no contesta → idioma del sistema (y siempre se enseña)', async () => {
  // sin base: se lee sin crearla
  const none = fakeIdb(), a = load('pt-BR', { idb: none });
  await a.push({ v: 1, tx: TX });
  assert.equal(a.shown[0].body, 'Abra a app para ver o que aconteceu.');
  assert.equal(none.dbs.size, 0, 'sw.js no crea la base');
  assert.equal(none.openConnections, 0);
  // base sin el almacén «kv»
  const bare = fakeIdb();
  await new Promise(r => { const q = bare.open('lb', 1); q.onsuccess = () => { q.result.close(); r(); }; });
  const b = load('fr', { idb: bare }); await b.push({ v: 1, tx: TX });
  assert.equal(b.shown[0].body, 'Ouvre l’app pour voir ce qui s’est passé.');
  // valores que no son un idioma de la app
  for (const v of ['de', 'ES', '', 42, null, { lang: 'pt' }, '<b>']) {
    const idb = fakeIdb();
    await saveSwLang('pt', idb);
    idb.dbs.get('lb').stores.get('kv').set('lang', v);
    const sw = load('en-GB', { idb }); await sw.push({ v: 1, tx: TX });
    assert.equal(sw.shown[0].body, 'Open the app to see what happened.', `valor ${JSON.stringify(v)}`);
  }
  // open falla
  const f = load('es-ES', { idb: fakeIdb('fail') }); await f.push({ v: 1, tx: TX });
  assert.equal(f.shown[0].body, 'Abre la app para ver qué ha pasado.');
  // open no contesta nunca: se deja de esperar (con el plazo vencido enseguida)
  const h = load('fr-FR', { idb: fakeIdb('hang'), timer: now }); await h.push({ v: 1, ping: 1 });
  assert.equal(h.shown.length, 1); assert.equal(h.shown[0].title, 'Alerte de test');
  // indexedDB que lanza al abrir
  const t = load('pt-PT', { idb: { open() { throw new Error('SecurityError'); } } }); await t.push({ v: 1, tx: TX });
  assert.equal(t.shown[0].body, 'Abra a app para ver o que aconteceu.');
});

test('respaldo por clave: si a un idioma le faltara un texto, sale en inglés (nunca vacío)', async () => {
  const sw = await configured('pt-BR');
  vm.runInContext('delete TXT.pt.other; delete TXT.pt.block', sw.ctx);
  await sw.push('no es json');
  assert.equal(sw.shown[0].body, 'Open the app to see what happened.');
  await sw.push({ v: 1, tx: TX, h: 5 });
  assert.equal(sw.shown[1].title, 'Transação confirmada');
  assert.equal(sw.shown[1].body, 'c0ffeec0…ffeebeef · block #5');
});

test('los avisos llevan a su sección y evitan pantallas públicas, demos y servidores de enlaces', async () => {
  const sw = load();
  sw.self.registration.scope = 'https://app.test/bitcoin/';
  const send = (data, tag) => sw.fire('notificationclick', { notification: { data, tag, close() {} } });
  await send({ section: 'fee' });
  await send({}, 'lb-ping');
  await send({ section: '../otro' });
  assert.deepEqual(sw.opened, ['./#notice=fee', './#notice=alerts', './']);
  const got = [];
  const client = path => ({ url: 'https://app.test/' + path, focus: async () => {}, postMessage: d => got.push([path, d.tx || d.section]) });
  sw.self.clients.matchAll = async () => ['bitcoin/?tv=1', 'bitcoin/?screen=1&lock=1', 'bitcoin/?demo=1', 'otra/', 'bitcoin/?api=otro', 'bitcoin/index.html'].map(client);
  await send({ tx: TX });
  await send({ section: 'addresses' });
  assert.deepEqual(got, [['bitcoin/index.html', TX], ['bitcoin/index.html', 'addresses']]);
});

test('horario personal: el push siempre se solicita, sin detalles, sin vibración y con silent', async () => {
  const sw = await configured('es', { details:true, history:true, personal:{ on:true, from:'20:00', to:'20:00' } });
  const idb = sw.self.indexedDB;
  await sw.push({ tx:TX, h:927123 });
  assert.equal(sw.shown.length, 1);
  assert.equal(sw.shown[0].silent, true);
  assert.ok(!('vibrate' in sw.shown[0]));
  assert.equal(sw.shown[0].tag, 'lb-following');
  assert.doesNotMatch(JSON.stringify(sw.shown), /c0ffee|927|confirmada/);
  assert.equal(idb.openConnections, 0);
  const rows = kv(idb).get('notices').events;
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['at','kind','state','via']);
  assert.equal(rows[0].state, 'silent'); assert.equal(rows[0].kind, 'personal');
  assert.equal(rows[0].via, 'push'); assert.equal(rows[0].at % 60000, 0);
  assert.doesNotMatch(JSON.stringify(rows), /c0ffee|confirmada/);
  // La prueba manual mantiene el canal de comprobación del relé.
  await sw.push({ ping:1 });
  assert.equal(sw.shown[1].tag, 'lb-ping');
  assert.equal(kv(idb).get('notices').events[0].kind, 'test');
  assert.equal(sw.fetched(), 0);
});

test('una pestaña en presentación protege incluso con detalles activos. No se pasa el aviso a las páginas', async () => {
  const sw = await configured('es', { details:true, history:true });
  const calls = [];
  const client = mask => ({ postMessage(message, [port]) { calls.push(JSON.stringify(message)); port.postMessage(mask); } });
  sw.self.clients.matchAll = async () => [client(false), client(true)];
  await sw.push({ tx:TX, h:927123 });
  assert.equal(sw.shown.length, 1);
  assert.equal(sw.shown[0].silent, true);
  assert.doesNotMatch(JSON.stringify(sw.shown[0]), /c0ffee|confirmada/);
  assert.deepEqual(calls, Array(2).fill('{"lb":"presentation"}'));
  assert.equal(kv(sw.self.indexedDB).get('notices').events, undefined);
  sw.self.clients.matchAll = async () => [client(false)];
  await sw.push({ tx:TX, h:927123 });
  assert.equal(sw.shown[1].tag, TX);
  assert.equal(kv(sw.self.indexedDB).get('notices').events[0].state, 'requested');
  sw.self.clients.matchAll = async () => [{ postMessage() {} }];
  await sw.push({ tx:TX });
  assert.equal(sw.shown[2].silent, true, 'una ventana congelada no rompe el aviso');
  assert.equal(sw.shown[2].tag, 'lb-following');
});

test('solo se registra el resultado conocido, y nunca se recrea el historial si se borró durante el push', async () => {
  const sw = await configured('fr', { history:true });
  const idb = sw.self.indexedDB;
  sw.self.registration.showNotification = async () => { throw Error('sin permisos'); };
  await assert.rejects(sw.push({ tx:TX }), /sin permisos/);
  assert.equal(kv(idb).get('notices').events[0].state, 'failed');
  sw.self.registration.showNotification = () => forgetSwLang(idb);
  await sw.push({ tx:TX });
  assert.equal(idb.dbs.size, 0);
  assert.equal(idb.openConnections, 0);
});
