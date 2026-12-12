// node --test tests/swlang.test.mjs — la copia del idioma para los push de sw.js (src/swlang.js): solo
// en IndexedDB de este navegador, igual que lb.lang, solo si hay service worker, borrada por «Borrar
// mis datos locales» y sin salir nunca (ni al relé). Con un IndexedDB de mentira (helpers/fake-idb.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fakeIdb } from './helpers/fake-idb.mjs';
import { saveSwLang, forgetSwLang, syncSwLang, DB, STORE } from '../src/swlang.js';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const stored = idb => idb.dbs.get(DB)?.stores.get(STORE)?.get('lang');
const yes = async () => true, no = async () => false;

test('guarda solo un idioma de la app, en la base «lb», almacén «kv», clave «lang»; cierra la conexión', async () => {
  const idb = fakeIdb();
  for (const l of ['es', 'en', 'pt', 'fr']) { assert.equal(await saveSwLang(l, idb), true); assert.equal(stored(idb), l); }
  assert.equal(idb.openConnections, 0);
  for (const bad of ['de', 'PT', '', null, undefined, 42, '<x>']) assert.equal(await saveSwLang(bad, idb), false, String(bad));
  assert.equal(stored(idb), 'fr', 'lo raro no pisa lo guardado');
  assert.equal(await saveSwLang('pt', null), false, 'sin IndexedDB: nada');
  assert.equal(await saveSwLang('pt', fakeIdb('fail')), false);
  assert.equal(await saveSwLang('pt', fakeIdb('hang'), 20), false, 'si no contesta, no se espera para siempre');
});

test('sync: igual que lb.lang, y SOLO si este navegador tiene el service worker', async () => {
  const idb = fakeIdb();
  assert.equal(await syncSwLang('pt', { idb, has: no }), false);
  assert.equal(idb.dbs.size, 0, 'sin service worker no se crea nada');
  assert.equal(await syncSwLang('pt', { idb, has: yes }), true);
  assert.equal(stored(idb), 'pt');
  assert.equal(await syncSwLang('fr', { idb, has: yes }), true);
  assert.equal(stored(idb), 'fr');
  // Volver al idioma del navegador no borra el ajuste privado de los avisos.
  const kv = idb.dbs.get(DB).stores.get(STORE);
  kv.set('notices', { details:false });
  assert.equal(await syncSwLang(null, { idb, has: yes }), true);
  assert.equal(stored(idb), undefined);
  assert.deepEqual(kv.get('notices'), { details:false });
  // un lb.lang raro (editado a mano) cuenta como «sin elegir»
  await syncSwLang('pt', { idb, has: yes });
  await syncSwLang('klingon', { idb, has: yes });
  assert.equal(stored(idb), undefined);
  assert.deepEqual(kv.get('notices'), { details:false });
  assert.equal(await syncSwLang('pt', { idb: null, has: yes }), false);
});

test('«Borrar mis datos locales» borra la base (y no la crea si no estaba); con fallo o bloqueo no se queda esperando', async () => {
  const idb = fakeIdb();
  await saveSwLang('fr', idb);
  assert.equal(await forgetSwLang(idb), true);
  assert.equal(idb.dbs.size, 0);
  assert.equal(await forgetSwLang(idb), true, 'sin base: nada que borrar');
  assert.equal(idb.dbs.size, 0);
  assert.equal(await forgetSwLang(null), true);
  assert.equal(await forgetSwLang(fakeIdb('fail')), false);
  const stuck = { deleteDatabase: () => ({}) };            // nunca contesta (p. ej. bloqueada)
  assert.equal(await forgetSwLang(stuck, 20), false);
  assert.equal(await forgetSwLang({ deleteDatabase() { throw new Error('SecurityError'); } }), false);
});

test('cableado: al registrar sw.js, al cambiar de idioma, al abrir la app y al borrar los datos locales', () => {
  const main = read('src/main.js'), notify = read('src/notify.js');
  const wipe = main.slice(main.indexOf('async function wipeLocal'), main.indexOf('// Probar conexión'));
  assert.match(wipe, /wipeBrowser\(\{ store, forgetIdb: \(\) => forgetSwLang\(\) \}\)/);
  assert.match(wipe, /await wipe\(\)/, 'el borrado espera a la base del idioma antes de recargar');
  const setLanguage = main.slice(main.indexOf('async function setLanguage'), main.indexOf('const prefItems'));
  assert.match(setLanguage, /syncSwLang\(store\.get\('lb\.lang'\)\)/);
  assert.match(main, /if \(!kLock\) syncSwLang\(store\.get\('lb\.lang'\)\)/, 'al abrir, con la pantalla bloqueada no se escribe nada');
  assert.match(notify, /register\('sw\.js'\)\.then\(r => \{ syncSwLang\(manualLang\(\)/);
});

test('privacidad: el idioma no sale de aquí — ni red en swlang.js ni sw.js, ni nada nuevo hacia el relé', () => {
  const sl = read('src/swlang.js'), sw = read('sw.js'), push = read('src/push.js');
  for (const [name, src] of [['swlang.js', sl], ['sw.js', sw]]) {
    const code = src.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    assert.ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|importScripts|\bimport\(/.test(code), `${name}: sin red ni imports que el SW no pueda cargar`);
  }
  assert.ok(!/^import /m.test(sw), 'sw.js sigue sin imports');
  assert.ok(!/lang|swlang/i.test(push), 'push.js (lo que va al relé) no sabe nada del idioma');
  for (const f of fs.readdirSync(new URL('../relay/', import.meta.url)).filter(f => /\.m?js$/.test(f)))
    assert.ok(!/swlang|lb\.lang/.test(read('relay/' + f)), `relay/${f}`);
});
