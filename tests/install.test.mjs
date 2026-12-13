// node --test tests/install.test.mjs — «Instalar app» (notify.js: installWay) y el manifiesto: ya instalada no
// se ofrece; con el diálogo del navegador, un botón; en iPhone y iPad, una línea que dice dónde está. Los
// atajos del manifiesto solo usan enlaces que la página ya entiende, y sus iconos existen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installWay } from '../src/notify.js';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const exists = p => fs.existsSync(new URL('../' + p, import.meta.url));

test('instalar: nada si ya es una app; el diálogo del navegador si lo ofrece; en iPhone y iPad, a mano', () => {
  assert.equal(installWay(), null, 'Firefox o Safari de Mac: la página no puede ofrecer nada');
  assert.equal(installWay({ prompt: true }), 'prompt');
  assert.equal(installWay({ ios: true }), 'ios');
  assert.equal(installWay({ ios: true, prompt: true }), 'prompt');
  for (const o of [{ prompt: true }, { ios: true }, { ios: true, prompt: true }, {}]) assert.equal(installWay({ ...o, standalone: true }), null, 'instalada: no se ofrece');
});

test('main.js: una sola entrada en Ajustes → App y en el filtro del menú, con sus sinónimos; bloqueada, no', () => {
  const main = read('src/main.js') + read('src/settings.js') + read('src/tool-catalog.js');
  assert.match(main, /const installNow = \(\) => \(kLock \? null : installWay\(\{ standalone: standalone\(\), ios, prompt: !!installEv \}\)\);/);
  assert.match(main, /addEventListener\('beforeinstallprompt', ev => \{ ev\.preventDefault\(\); installEv = ev;/);
  assert.match(main, /addEventListener\('appinstalled', \(\) => \{ installEv = null;/);
  assert.equal((main.match(/T`Instalar app`/g) || []).length, 3, 'el botón, la línea de iPhone y la fila del filtro');
  assert.match(main, /kw: T`añadir a inicio · añadir a pantalla de inicio · escritorio · pwa`/);
  assert.match(main, /icon\('share', 18\)/);
  assert.match(read('src/icons.js'), /\n {2}share: \[/);
  // el filtro del menú busca por trozos sin acentos: «instalar», «app» y «añadir a inicio» dan con ella en los cuatro idiomas
  const plain = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const hay = plain('Instalar app añadir a inicio · añadir a pantalla de inicio · escritorio · pwa');
  for (const q of ['instalar', 'app', 'añadir a inicio', 'pantalla de inicio']) assert.ok(hay.includes(plain(q)), q);
});

test('manifiesto: identidad fija, atajos que la página entiende e iconos que existen', () => {
  const m = JSON.parse(read('manifest.webmanifest')), main = read('src/main.js');
  assert.equal(m.id, '/', 'la misma identidad que tenía sin id (la de start_url en la raíz): quien ya la instaló no la ve como otra app');
  assert.equal(m.start_url, './'); assert.equal(m.scope, './'); assert.equal(m.display, 'standalone');
  assert.deepEqual(m.display_override, ['standalone', 'minimal-ui']);
  assert.ok(Array.isArray(m.categories) && m.categories.includes('finance'));
  for (const i of m.icons) assert.ok(exists(i.src), i.src);
  assert.ok(m.shortcuts.length >= 1 && m.shortcuts.length <= 4);
  for (const s of m.shortcuts) {
    assert.ok(s.name && s.name.length <= 20, s.name);
    assert.match(s.url, /^\.\/\?(view=live|learn=center|screen=1|demo=1)$/, 'atajo relativo y reconocido');
    const key = new URL(s.url, 'https://x.example/').searchParams.keys().next().value;
    assert.ok(main.includes(`params.has('${key}')`) || main.includes(`params.get('${key}')`), `main.js lee ?${key}=`);
    for (const i of s.icons || []) assert.ok(exists(i.src), i.src);
  }
  // sin capturas inventadas ni nada que pida a otro origen
  assert.ok(!/https?:\/\//.test(JSON.stringify(m)), 'todo es del propio sitio');
  const en = JSON.parse(read('manifest-en.webmanifest'));
  assert.equal(m.lang, 'es');
  assert.equal(en.lang, 'en');
  assert.equal(en.start_url, './?lang=en');
  assert.equal(m.short_name, 'Live·Blocks');
  for (const k of ['id','name','short_name','scope','display','display_override','icons']) assert.deepEqual(en[k],m[k]);
  assert.deepEqual(m.shortcuts.map(s => s.url), ['./?view=live','./?learn=center','./?screen=1','./?demo=1']);
  assert.deepEqual(en.shortcuts.map(s => s.url), m.shortcuts.map(s => s.url + '&lang=en'));
  assert.ok(!/https?:\/\//.test(JSON.stringify(en)));
  const html = read('index.html');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="Live·Blocks">/);
  assert.ok(!/apple-mobile-web-app-status-bar-style/.test(html), 'la barra de estado de iOS no se toca sin verla en un iPhone (cambia el alto útil con la muesca)');
});
