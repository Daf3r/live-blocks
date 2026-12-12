// node --test tests/store.test.mjs — lo que se guarda en este navegador (src/store.js) y «Borrar mis
// datos locales»: tras pulsarlo no queda ni una clave lb.*, y nada (ni lb.last al cerrar la página, ni un
// sondeo de «Siguiendo» o «Direcciones» durante la espera al servidor de avisos) las vuelve a escribir.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createStore, wipeBrowser } from '../src/store.js';
import { fakeIdb } from './helpers/fake-idb.mjs';
import { forgetSwLang, saveSwLang, DB } from '../src/swlang.js';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
function fakeLs(init = {}) {
  const m = new Map(Object.entries(init));
  return { m, get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
}
const lbKeys = ls => [...ls.m.keys()].filter(k => k.startsWith('lb.'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('store: lee, escribe y borra; con la pantalla bloqueada no escribe ni borra; sin almacenamiento no falla', () => {
  const ls = fakeLs({ 'lb.a': '1' });
  let lock = false;
  const s = createStore({ ls: () => ls, locked: () => lock });
  assert.equal(s.get('lb.a'), '1'); assert.equal(s.get('lb.nada'), null);
  assert.equal(s.set('lb.b', 2), true); assert.equal(ls.getItem('lb.b'), '2');
  lock = true;
  assert.equal(s.set('lb.c', 'x'), false); s.del('lb.a');
  assert.equal(ls.getItem('lb.c'), null); assert.equal(ls.getItem('lb.a'), '1');
  for (const bad of [() => null, () => { throw new Error('SecurityError'); }, () => ({ getItem() { throw new Error(); }, setItem() { throw new Error('QuotaExceeded'); }, removeItem() { throw new Error(); } })]) {
    const t = createStore({ ls: bad });
    assert.equal(t.get('lb.a'), null); assert.equal(t.set('lb.a', '1'), false); t.del('lb.a'); assert.equal(t.clear(), 0);
  }
});

test('borrar: congela ANTES de borrar; lo que llega después (pagehide, watch.save, addrs.persist) no vuelve a escribir', async () => {
  const ls = fakeLs({ 'lb.watch': '[{"id":"aa"}]', 'lb.addr': '[]', 'lb.last': '{}', 'lb.log': '{}', 'lb.api': 'https://x', 'otra.app': 'suya' });
  const s = createStore({ ls: () => ls });
  // lo que hace main.js: congelar, esperar al servidor de avisos (aquí, 30 ms) y borrar
  s.freeze();
  const tick = setInterval(() => { s.set('lb.last', '{"v":1}'); s.set('lb.watch', '[{"id":"aa"}]'); }, 5);   // saveLast, watch.save… durante la espera
  await sleep(30);
  const left = await wipeBrowser({ store: s, nav: {}, cacheApi: null });
  s.set('lb.last', '{"v":1}');                                     // pagehide → saveLast al navegar
  s.set('lb.addr', '[{"a":"bc1q"}]');                               // addrs.persist de una ronda que acaba tarde
  await sleep(20);
  clearInterval(tick);
  assert.equal(left, 0);
  assert.deepEqual(lbKeys(ls), [], 'ni una clave lb.*');
  assert.equal(ls.getItem('otra.app'), 'suya', 'lo que no es de esta página no se toca');
  assert.equal(s.frozen, true);
  assert.equal(s.get('lb.last'), null);
});

test('borrar: la base IndexedDB «lb», los service workers de la página y las cachés', async () => {
  const idb = fakeIdb();
  await saveSwLang('pt', idb);
  assert.ok(idb.dbs.has(DB));
  const regs = [{ gone: false, unregister() { this.gone = true; return Promise.resolve(true); } }, { gone: false, unregister() { this.gone = true; return Promise.reject(new Error('x')); } }];
  const cache = new Map([['a', 1], ['b', 2]]);
  const cacheApi = { keys: async () => [...cache.keys()], delete: async k => cache.delete(k) };
  const ls = fakeLs({ 'lb.lang': 'pt' }), s = createStore({ ls: () => ls });
  const left = await wipeBrowser({ store: s, forgetIdb: () => forgetSwLang(idb), nav: { serviceWorker: { getRegistrations: async () => regs } }, cacheApi });
  assert.equal(left, 0);
  assert.equal(idb.dbs.has(DB), false, 'la base del idioma, fuera');
  assert.ok(regs.every(r => r.gone), 'sw.js, dado de baja (aunque uno falle)');
  assert.equal(cache.size, 0);
  // sin nada de eso (navegador viejo, http, iframe): no falla
  assert.equal(await wipeBrowser({ store: createStore({ ls: () => fakeLs() }), nav: undefined, cacheApi: undefined }), 0);
  assert.equal(await wipeBrowser({ store: createStore({ ls: () => fakeLs() }), forgetIdb: () => { throw new Error('x'); }, nav: { serviceWorker: { getRegistrations: () => Promise.reject(new Error('x')) } }, cacheApi: { keys: () => Promise.reject(new Error('x')) } }), 0);
});

test('cableado: todo pasa por store y el botón congela antes de esperar al servidor de avisos', () => {
  const main = read('src/main.js');
  assert.match(main, /const store = createStore\(\{ locked: \(\) => kLock, onFail: /);
  const wipe = main.slice(main.indexOf('async function wipeLocal'), main.indexOf('// Probar conexión'));
  const fz = wipe.indexOf('store.freeze()'), pw = wipe.indexOf('push.wipe(');
  assert.ok(fz > 0 && pw > fz, 'store.freeze() antes de push.wipe()');
  assert.match(wipe, /const go = \(\) => wipe\(\)\.finally\(\(\) => location\.assign/, 'otra pasada justo antes de recargar (tras los 4 s si el relé no contesta)');
  // ningún módulo escribe en localStorage por su cuenta (solo store.js)
  const dir = new URL('../src/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js') && f !== 'store.js')) {
    const code = fs.readFileSync(new URL(f, dir), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    assert.ok(!/localStorage\.(setItem|removeItem|clear)|sessionStorage/.test(code), `${f} escribe en el almacenamiento sin pasar por store`);
  }
});

// Un localStorage lleno o vetado no se ignora en silencio
test('lleno: lo que no cabe sigue en memoria, set() dice que no se guardó y `unsaved` lo cuenta; al hacerse sitio, se guarda', () => {
  const ls = fakeLs({ 'lb.watch': '[{"id":"aa"}]' });
  let room = 20;
  const real = ls.setItem;
  ls.setItem = (k, v) => { if (String(v).length > room) throw Object.assign(new Error('lleno'), { name: 'QuotaExceededError' }); real(k, v); };
  const failed = [];
  const s = createStore({ ls: () => ls, onFail: k => failed.push(k) });
  assert.equal(s.unsaved, 0);
  const big = JSON.stringify([{ id: 'aa' }, { id: 'bb' }, { id: 'cc' }]);
  assert.equal(s.set('lb.watch', big), false, 'no quedó guardado');
  assert.deepEqual(failed, ['lb.watch']);
  assert.equal(s.get('lb.watch'), big, 'la sesión sigue viendo lo último');
  assert.equal(ls.getItem('lb.watch'), '[{"id":"aa"}]', 'lo guardado antes no se toca');
  assert.equal(s.unsaved, 1);
  assert.equal(s.set('lb.theme', 'light'), true, 'lo que cabe se guarda como siempre');
  assert.equal(s.unsaved, 1);
  // se hace sitio: la siguiente consulta lo guarda
  room = 1000;
  assert.equal(s.unsaved, 0);
  assert.equal(ls.getItem('lb.watch'), big);
  // otra vez lleno: borrar la clave la quita también de la memoria; «Borrar mis datos» no deja nada
  room = 0;
  s.set('lb.addr', '[1]'); s.set('lb.alert', '{}');
  assert.equal(s.unsaved, 2);
  s.del('lb.addr');
  assert.equal(s.get('lb.addr'), null); assert.equal(s.unsaved, 1);
  s.freeze(); assert.equal(s.clear(), 0);
  assert.equal(s.get('lb.alert'), null); assert.equal(s.unsaved, 0);
});

test('vetado (cookies bloqueadas, sin localStorage): nada lanza, todo vive en memoria; bloqueada o congelada no se apunta nada', () => {
  for (const bad of [() => null, () => { throw new Error('SecurityError'); }, () => ({ getItem() { throw new Error(); }, setItem() { throw new Error('SecurityError'); }, removeItem() { throw new Error(); } })]) {
    const s = createStore({ ls: bad, onFail: () => { throw new Error('quien escucha falla'); } });
    assert.equal(s.set('lb.watch', '[1]'), false);            // ni el fallo de onFail sale de aquí
    assert.equal(s.get('lb.watch'), '[1]');
    assert.equal(s.unsaved, 1);
    s.del('lb.watch'); assert.equal(s.get('lb.watch'), null); assert.equal(s.unsaved, 0);
  }
  let lock = true;
  const n = [], s = createStore({ ls: () => null, locked: () => lock, onFail: k => n.push(k) });
  assert.equal(s.set('lb.watch', '[1]'), false); assert.equal(s.get('lb.watch'), null); assert.equal(s.unsaved, 0);
  lock = false; s.freeze();
  assert.equal(s.set('lb.watch', '[1]'), false); assert.equal(s.get('lb.watch'), null); assert.equal(s.unsaved, 0);
  assert.deepEqual(n, [], 'no escribir a propósito no es un fallo');
});

test('cableado: Ajustes → Datos lo dice mientras siga así, y una lista hecha a mano avisa una vez', () => {
  const main = read('src/main.js');
  assert.match(main, /const SAVE_KO = N`No se pudo guardar en este navegador`;/);
  assert.match(read('src/settings.js'), /sec\('dat', T`Datos`, [^\n]*store\.unsaved > 0 && saveKo\(\)\)/);
  assert.match(main, /onFail: k => \{ if \(!saveSaid && \[[^\]]*'lb\.watch'[^\]]*\]\.includes\(k\)\) \{ saveSaid = true; setTimeout\(\(\) => note\(tr\(SAVE_KO\), 6000\), 4500\); \} \}/);
  for (const l of ['en', 'pt', 'fr']) assert.match(read(`src/i18n-${l}.js`), /'No se pudo guardar en este navegador': '/);
  // «Carteras (xpub)» sin poder guardar la marca: vale para la sesión, no se queda a medias
  assert.match(read('src/addrs.js'), /store\.set\(FLAG, '1'\); if \(!flagOn\(\)\) return false;/);
});
