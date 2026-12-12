// node --test tests/wallets-wiring.test.mjs   («Carteras (xpub)», en pruebas: cómo se engancha a la app.
// Apagado no se carga nada; encendido, la clave no va a ningún sitio y solo se pregunta al principal.
// Se comprueba leyendo los fuentes, sin navegador.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { W, estimate } from '../src/walletscan.js';
import { parseKey } from '../src/xpub.js';

const Z = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
const spec = (s = Z) => parseKey(s).spec;

// Con el interruptor apagado no se carga nada de esto: ni la derivación ni el seguimiento. Lo garantiza
// que nada lo importe de forma estática y que la única carga (dinámica) esté detrás del interruptor.
test('apagado: ningún módulo carga la derivación ni el seguimiento por adelantado', () => {
  const dir = new URL('../src/', import.meta.url);
  const lazy = ['xpub.js', 'walletscan.js', 'wallets.js'];
  for (const f of readdirSync(dir).filter(f => f.endsWith('.js') && !lazy.includes(f))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of lazy) assert.ok(!new RegExp(`from\\s+['"]\\./${m.replace('.', '\\.')}['"]`).test(src), `${f} importa ${m} de forma estática`);
  }
  const addrs = readFileSync(new URL('addrs.js', dir), 'utf8');
  const dyn = [...addrs.matchAll(/import\(\s*['"]\.\/(\w+\.js)['"]\s*\)/g)].map(m => m[1]);
  assert.deepEqual(dyn, ['wallets.js'], 'una sola carga dinámica: la de las carteras');
  const at = addrs.indexOf("import('./wallets.js')"), fn = addrs.lastIndexOf('function loadWallets', at);
  assert.ok(fn > 0 && /if \(!flagOn\(\)\) return null;/.test(addrs.slice(fn, at)), 'la carga está detrás del interruptor');
  assert.match(addrs, /const flagOn = \(\) => !off && store\.get\(FLAG\) === '1';/, 'apagado por defecto: solo con lb.xpubon = 1');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const m of lazy) assert.ok(!html.includes(m), `index.html no precarga ${m}`);
  // al cargar la app, solo si está encendido y hay carteras recordadas
  assert.match(addrs, /if \(flagOn\(\) && store\.get\(WKEY\)\) setTimeout\(loadWallets/);
  assert.match(addrs, /const FLAG = 'lb\.xpubon', WKEY = 'lb\.xpub'/);
  // lo que se dice antes de encenderlo cuadra con el presupuesto de walletscan.js
  const xp = /XP = \{ scan: (\d+), min: '(\d+)-(\d+)', idle: (\d+), rate: (\d+) \}/.exec(addrs), e = estimate(spec());
  assert.ok(xp, 'XP en addrs.js');
  assert.deepEqual(xp.slice(1).map(Number), [e.scan, e.minutes, e.upTo, Math.round(e.perMin), W.RATE]);
  // apagarlo borra las carteras y quita sus oyentes
  assert.match(addrs, /wl\?\.destroy\(\); wl = null; wlP = null;\s*store\.del\(FLAG\); store\.del\(WKEY\);/);
});

test('la clave no va a ningún otro sitio: ni copia de seguridad, ni enlaces, ni otra red que el principal', () => {
  const read = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  for (const f of ['xpub.js', 'walletscan.js', 'wallets.js']) {
    const src = read(f).replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|new Image\b|import\(/.test(src), `${f} hace peticiones por su cuenta`);
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function/.test(src), `${f} escribe HTML o evalúa`);
    assert.ok(!/https?:\/\//.test(src), `${f} lleva una URL`);
    assert.ok(!/sessionStorage|localStorage|indexedDB|caches\./.test(src), `${f} guarda por su cuenta (solo con store, y solo lb.xpub)`);
  }
  // las peticiones de las carteras: por get (el principal), marcadas para «Qué ve tu servidor», y nada con el respaldo
  const wallets = read('wallets.js');
  assert.match(wallets, /get\(path, \{ \.\.\.o, tag: 'wallet' \}\)/);
  assert.match(wallets, /halted\(\) \|\| away\(\) \? Promise\.reject\(stopped\(\)\)/, 'con el respaldo, la pantalla bloqueada o sin avisos en segundo plano, no sale');
  assert.match(wallets, /const halted = \(\) => pauseWhy\(sv\(\)\);/, 'la misma regla de pausa que «Direcciones» (servers.js)');
  assert.match(read('servers.js'), /s\.hold \? 'link' : s\.backup \? 'backup'/, 'el servidor de un enlace sin confirmar y el respaldo: en pausa');
  const main = read('main.js');
  assert.match(main, /get: \(path, o\) => src\.json\(path, o\.ms, 'json', o\.max, src\.primary, o\.signal, 'main', o\.tag\)/);
  assert.match(main, /server: \(\) => \(kLock \? null : /, 'con la pantalla bloqueada, sin servidor: en pausa');
  const keys = /const BACKUP_KEYS = \[([^\]]*)\]/.exec(main)[1];
  assert.ok(!/xpub/.test(keys), 'ni lb.xpub ni lb.xpubon en la copia de seguridad');
  assert.ok(!/xpub|wallet/i.test(/function diagText\(\) \{[\s\S]*?\n\}/.exec(main)[0] + read('diagnostics.js')), 'ni en el diagnóstico');
  // ni el servidor de avisos ni el service worker saben nada de esto
  for (const f of ['push.js', 'pushcard.js']) assert.ok(!/xpub|wallet/i.test(read(f)), f);
  assert.ok(!/xpub|wallets?\.js/i.test(readFileSync(new URL('../sw.js', import.meta.url), 'utf8')));
  // «Qué ve tu servidor» las cuenta aparte, sin la dirección
  assert.match(read('api.js'), /tag === 'wallet' \? 'wallet ' \+ path : path/);
  assert.match(read('node.js'), /\[\/\^wallet \/, N`Cartera \(xpub, en pruebas\)`/);
});
