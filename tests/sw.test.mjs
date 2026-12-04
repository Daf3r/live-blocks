// node --test tests/sw.test.mjs — el service worker (sw.js) con un «self» de mentira: ante un push,
// SIEMPRE enseña una notificación (iPhone lo exige), valida lo que llega y no pide nada a la red;
// tocarla abre la tx. Sin navegador: se ejecuta el archivo en un contexto aislado de node:vm.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
function load(language = 'es-ES') {
  const on = {}, shown = [], opened = [], posted = [];
  let fetched = 0;
  const win = { focus: async () => 'focused', postMessage: m => posted.push(JSON.parse(JSON.stringify(m))) };
  const self = {
    addEventListener: (type, fn) => { on[type] = fn; },
    skipWaiting() {}, navigator: { language },
    registration: { showNotification: async (title, opts) => { shown.push(JSON.parse(JSON.stringify({ title, ...opts }))); } },
    clients: { claim: async () => {}, matchAll: async () => (self.windows ? [win] : []), openWindow: async url => { opened.push(url); } },
    windows: false,
  };
  vm.runInNewContext(SRC, { self, Intl, JSON, Number, String, fetch: () => { fetched++; }, console });
  const fire = async (type, ev) => { let p; on[type]({ ...ev, waitUntil: x => { p = x; } }); await p; };
  const push = data => fire('push', { data: data === undefined ? null : { text: () => (typeof data === 'string' ? data : JSON.stringify(data)) } });
  return { on, shown, opened, posted, self, push, fire, fetched: () => fetched };
}
const TX = 'c0ffee'.repeat(10) + 'beef';

test('push válido: «Transacción confirmada», txid corto y altura; etiqueta = txid para no repetir', async () => {
  const sw = load('es-ES');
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
  const sw = load('en-GB');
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
  const sw = load();
  await sw.push({ tx: TX, h: -1 });
  assert.equal(sw.shown[0].body, 'c0ffeec0…ffeebeef', 'altura rara: solo el txid');
  await sw.push({ tx: TX, h: '927123' });
  assert.equal(sw.shown[1].body, 'c0ffeec0…ffeebeef');
});

test('tocarla: abre la app en esa tx, o se la pasa a la ventana abierta', async () => {
  const sw = load();
  let closed = 0;
  await sw.fire('notificationclick', { notification: { data: { tx: TX }, close: () => closed++ } });
  assert.deepEqual(sw.opened, ['./?tx=' + TX]);
  sw.self.windows = true;
  await sw.fire('notificationclick', { notification: { data: { tx: TX }, close: () => closed++ } });
  assert.deepEqual(sw.posted, [{ tx: TX }]);
  await sw.fire('notificationclick', { notification: { data: { tx: '../evil' }, close: () => closed++ } });
  assert.equal(sw.posted.length, 1, 'un tx que no es un txid no se pasa');
  assert.equal(closed, 3);
});

test('sigue sin caché ni intercepción de peticiones', () => {
  const sw = load();
  assert.deepEqual(Object.keys(sw.on).sort(), ['activate', 'install', 'notificationclick', 'push']);
  assert.ok(!/caches\.|addEventListener\(['"]fetch/.test(SRC));
});
