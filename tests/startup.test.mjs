// node --test tests/startup.test.mjs — qué se descarga al abrir la página y qué espera a que haga falta.
// Sin navegador ni red: se lee el código. main.js importa de forma estática solo lo que pinta la pantalla
// principal; «lo demás» (UI y UI_DEPS) y cada panel suelto llegan con import(). index.html precarga justo
// lo estático, y src/theme.js adelanta el diccionario del idioma con la misma cuenta que i18n.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = f => read('src/' + f);
const statics = s => [...s.matchAll(/^\s*import\s+(?:[^'"]*?from\s+)?['"]\.\/([\w.-]+)['"]/gm)].map(m => m[1]);
const dynamics = s => [...s.matchAll(/\bimport\(\s*['"]\.\/([\w.-]+)['"]\s*\)/g)].map(m => m[1]);
// todo lo que un archivo arrastra con sus import estáticos (él incluido)
function closure(roots) {
  const seen = new Set();
  const walk = f => { if (seen.has(f)) return; seen.add(f); for (const d of statics(src(f))) walk(d); };
  for (const r of roots) walk(r);
  return seen;
}
const sorted = it => [...it].sort();
const MAIN = src('main.js'), BOOT = closure(['main.js']);

test('index.html precarga justo lo que main.js importa al abrir: ni falta ni sobra', () => {
  const html = read('index.html');
  const pre = [...html.matchAll(/<link rel="modulepreload" href="src\/([\w.-]+)">/g)].map(m => m[1]);
  assert.equal(new Set(pre).size, pre.length, 'sin repetidos');
  assert.deepEqual(sorted(pre), sorted(BOOT));
  assert.match(html, /<script type="module" src="src\/main\.js"><\/script>/);
});

test('lo que no pinta la pantalla principal no se descarga al abrir', () => {
  const lazy = ['tx.js', 'privacy.js', 'privacy-more.js', 'txtype.js', 'boltzmann.js', 'psbt.js', 'review.js', 'card.js', 'video.js', 'report.js', 'compare.js', 'verify.js', 'pulse.js',
    'besthour.js', 'besthour-view.js', 'journal.js', 'recap.js', 'follow.js', 'addrs.js', 'addr.js', 'addrwatch.js', 'wallets.js', 'walletscan.js', 'xpub.js', 'learn.js', 'learn-text.js',
    'sound.js', 'avisos.js', 'push.js', 'pushcard.js', 'seal.js', 'alerts.js', 'advisor.js', 'node.js', 'demo.js', 'i18n-en.js', 'i18n-pt.js', 'i18n-fr.js'];
  for (const f of lazy) { assert.ok(fs.existsSync(new URL('../src/' + f, import.meta.url)), f + ' existe'); assert.ok(!BOOT.has(f), `${f} no va en el arranque`); }
  // …y sigue pesando poco: 178 kB comprimidos al escribir esto (eran 364 con todo junto)
  const gz = sorted(BOOT).reduce((n, f) => n + zlib.gzipSync(src(f), { level: 9 }).length, 0);
  assert.ok(gz < 195000, `el arranque pesa ${gz} B comprimidos`);
  assert.ok(BOOT.size <= 25, `el arranque son ${BOOT.size} módulos`);
});

test('«lo demás» se pide de una vez: UI y UI_DEPS nombran todo lo que arrastran, y nada más', () => {
  const ui = /\nconst UI = \{([\s\S]*?)\n\};/.exec(MAIN), deps = /\nconst UI_DEPS = \[(.*?)\];/.exec(MAIN);
  assert.ok(ui && deps, 'main.js declara UI y UI_DEPS');
  const tops = dynamics(ui[1]), extra = dynamics(deps[1]);
  assert.ok(tops.length >= 10 && extra.length >= 3);
  const all = closure(tops), need = sorted(all).filter(f => !BOOT.has(f));
  assert.deepEqual(sorted([...tops, ...extra]), need, 'los import() de UI + UI_DEPS son justo lo que falta por llegar');
  // lo que hace falta al arrancar si ya se guardó algo: cada clave existe de verdad en el módulo que la lee
  const needs = /\nconst NEEDS = \[(.*?)\];/.exec(MAIN)[1].match(/lb\.[a-z]+/g);
  const text = sorted(all).map(src).join('\n');
  for (const k of needs) assert.ok(text.includes(`'${k}'`), `${k} la lee alguno de esos módulos`);
});

test('todo import() nombra un archivo que existe, y con su nombre escrito entero', () => {
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url)).filter(f => f.endsWith('.js'))) {
    const s = src(f);
    for (const d of dynamics(s)) assert.ok(fs.existsSync(new URL('../src/' + d, import.meta.url)), `${f} → ${d}`);
    const n = (s.replace(/^\s*\/\/.*$/gm, '').match(/\bimport\(/g) || []).length;
    assert.equal(n, dynamics(s.replace(/^\s*\/\/.*$/gm, '')).length, `${f}: algún import() no es './archivo.js' literal`);
  }
});

test('theme.js adelanta el diccionario con la cuenta de i18n.js: ?lang → lb.lang → navegador; en español, nada', () => {
  const run = ({ search = '', saved = null, nav = 'es-ES', noStore = false }) => {
    const links = [], cls = [];
    const ctx = { location: { search }, navigator: { language: nav }, URLSearchParams,
      localStorage: { getItem: k => { if (noStore) throw new Error('SecurityError'); return k === 'lb.lang' ? saved : null; } },
      document: { documentElement: { classList: { add: c => cls.push(c) } }, head: { appendChild: n => links.push(n) }, createElement: tag => ({ tag }) } };
    vm.runInNewContext(src('theme.js'), ctx);
    assert.ok(links.length <= 1);
    if (links[0]) { assert.equal(links[0].tag, 'link'); assert.equal(links[0].rel, 'modulepreload'); }
    return links[0]?.href ?? null;
  };
  const dict = l => `src/i18n-${l}.js`;
  assert.equal(run({}), null);
  assert.equal(run({ nav: 'es-419' }), null);
  assert.equal(run({ nav: 'en-US' }), dict('en'));
  assert.equal(run({ nav: 'pt-BR' }), dict('pt'));
  assert.equal(run({ nav: 'fr' }), dict('fr'));
  assert.equal(run({ nav: 'de-DE' }), dict('en'), 'cualquier otro idioma: inglés');
  assert.equal(run({ nav: 'en-US', saved: 'es' }), null, 'lo elegido a mano manda sobre el navegador');
  assert.equal(run({ nav: 'es-ES', saved: 'fr' }), dict('fr'));
  assert.equal(run({ nav: 'es-ES', saved: 'xx' }), null, 'un lb.lang que no vale se ignora');
  assert.equal(run({ nav: 'es-ES', saved: 'fr', search: '?lang=pt' }), dict('pt'), '?lang manda sobre todo');
  assert.equal(run({ nav: 'en-US', search: '?tx=ab&lang=es' }), null);
  assert.equal(run({ nav: 'en-US', search: '?lang=zz' }), dict('en'), 'un ?lang que no vale se ignora');
  assert.equal(run({ nav: 'pt-PT', noStore: true }), dict('pt'), 'sin almacenamiento no falla');
  // y es la misma lista de idiomas y de archivos que conoce i18n.js
  const i18n = src('i18n.js');
  assert.match(i18n, /export const LANGS = \['es', 'en', 'pt', 'fr'\];/);
  for (const l of ['en', 'pt', 'fr']) assert.ok(i18n.includes(`import('./i18n-${l}.js')`));
});

test('ganchos de depuración: nada se cuelga de window salvo con ?debug=1 o en local (localhost, 127.0.0.1, live.test)', () => {
  const files = fs.readdirSync(new URL('../src/', import.meta.url)).filter(f => f.endsWith('.js'));
  for (const f of files) assert.doesNotMatch(src(f).replace(/^\s*\/\/.*$/gm, ''), /\b(window|globalThis|self)\.__\w+\s*=[^=]/, `${f}: un gancho fuera de debugHook`);
  const m = /const DEBUG = params\.get\('debug'\) === '1' \|\| (\/.+\/)\.test\(location\.hostname\);\n(const debugHook = .+;)\n/.exec(MAIN);
  assert.ok(m, 'la condición vive en main.js');
  const re = vm.runInNewContext(m[1]);
  for (const h of ['localhost', '127.0.0.1', '[::1]', 'live.test']) assert.ok(re.test(h), h);
  for (const h of ['live-blocks.polarzero.dev', 'polarzero.dev', 'xlive.test', 'live.test.evil.example', 'localhost.evil.example', '127.0.0.10', 'evil-localhost', '']) assert.ok(!re.test(h), h || '(vacío)');
  // el gancho, de verdad: con DEBUG apagado no escribe nada; encendido, sí
  for (const [on, want] of [[false, undefined], [true, 7]]) {
    const window = {};
    vm.runInNewContext(m[2] + " debugHook('__x', 7);", { DEBUG: on, window });
    assert.equal(window.__x, want);
  }
  const hooks = [...MAIN.matchAll(/debugHook\('(__\w+)'/g)].map(x => x[1]);
  assert.deepEqual(sorted(hooks), ['__alerts', '__card', '__kiosk', '__lang', '__scene', '__spike', '__src'], 'los de siempre: los leen las pruebas con navegador');
});
