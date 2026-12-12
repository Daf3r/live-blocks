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
  const lazy = ['explorer-paint.js', 'diagnostics.js', 'settings.js', 'notify.js', 'icons.js', 'tx.js', 'privacy.js', 'privacy-more.js', 'txtype.js', 'boltzmann.js', 'psbt.js', 'review.js', 'card.js', 'video.js', 'report.js', 'compare.js', 'verify.js', 'pulse.js',
    'besthour.js', 'besthour-view.js', 'journal.js', 'recap.js', 'follow.js', 'addrs.js', 'addr.js', 'addrwatch.js', 'wallets.js', 'walletscan.js', 'xpub.js', 'learn.js', 'learn-text.js',
    'sound.js', 'avisos.js', 'push.js', 'pushcard.js', 'seal.js', 'alerts.js', 'advisor.js', 'node.js', 'demo.js', 'pull.js', 'touch.js', 'sheet.js', 'i18n-en.js', 'i18n-pt.js', 'i18n-fr.js'];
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
  assert.deepEqual(sorted(hooks), ['__alerts', '__card', '__kiosk', '__lang', '__page', '__scene', '__spike', '__src', '__touch'], 'los de siempre: los leen las pruebas con navegador (__touch: la cuenta del dedo; __page: los toques fuera del lienzo)');
});

// ---------- con la pestaña oculta ----------
// Los dos trozos de main.js, sacados tal cual y ejecutados con dobles que apuntan lo que se llama.
test('pestaña oculta: el tic de cada segundo no mide ni repinta la página; visible, lo hace todo', () => {
  const m = /\nfunction everySecond\(\) \{\n[\s\S]*?\n\}\n/.exec(MAIN);
  assert.ok(m, 'everySecond vive en main.js');
  assert.match(MAIN, /\nsetInterval\(everySecond, 1000\);\ndocument\.addEventListener\('visibilitychange', \(\) => \{ if \(!document\.hidden\) everySecond\(\); \}\);/, 'al volver, al momento');
  const calls = [], spy = n => () => { calls.push(n); return false; };
  const ctx = { document: { hidden: true, querySelectorAll: () => { calls.push('ago'); return []; } }, chain: [{ id: 'a', timestamp: Date.now() / 1000 - 2000 }], $: id => { calls.push('$' + id); return {}; },
    ago: spy('ago'), clock: spy('clock'), pip: { sync: spy('pip') }, gotData: true, connState: 'ok', slowFor: null, Date, ticker: spy('ticker'), T: s => s[0], pinned: {}, unpin: spy('unpin'),
    scene: { isLive: () => false, flight: null }, txv: { tick: spy('txv') }, watch: { update: spy('watch') }, follow: { update: spy('follow') }, viewing: null,
    poolLabel: spy('poolLabel'), markLabel: spy('markLabel'), band: true, pickK: null, renderBand: spy('renderBand'), colorTick: spy('colorTick'), placeZc: spy('placeZc'), syncTouch: spy('syncTouch') };
  vm.runInNewContext(m[0] + 'everySecond();', ctx);
  assert.deepEqual(calls, ['pip', 'unpin', 'txv', 'watch', 'follow'], 'oculta: solo lo que no es pintar (la ventana flotante, la tx fijada, lo que sigues)');
  calls.length = 0; ctx.document.hidden = false;
  vm.runInNewContext(m[0] + 'everySecond();', ctx);
  assert.deepEqual(calls, ['ago', '$s-ago', 'clock', 'pip', 'ticker', 'unpin', 'txv', 'watch', 'follow', '$blk-img', 'poolLabel', 'markLabel', 'renderBand', 'colorTick', 'placeZc', 'syncTouch'], 'visible: todo, como siempre (y «+ −» y los gestos del lienzo, con el mosaico)');
});

test('pestaña oculta: lb.last se guarda al ocultarla y al cerrarla, y después solo cuando llega un bloque', () => {
  const m = /\nlet savedTip = null;[^\n]*\nfunction saveLast\(ev\) \{\n[\s\S]*?\n\}\n/.exec(MAIN);
  assert.ok(m, 'saveLast vive en main.js');
  assert.match(MAIN, /\nsetInterval\(\(\) => saveLast\(\), 20000\);\naddEventListener\('pagehide', saveLast\);\ndocument\.addEventListener\('visibilitychange', ev => \{ if \(document\.hidden\) saveLast\(ev\); \}\);/);
  const saved = [];
  const ctx = { document: { hidden: false }, demo: false, srv: () => ({ hold: false }), stale: 0, chain: [{ id: 'a', height: 1 }], connState: 'ok', mem: { count: 1, vsize: 2 }, base: 'https://x.example',
    store: { set: (k, v) => saved.push(JSON.parse(v).chain[0].id) }, LAST_KEY: 'lb.last', blockLite: b => b, lastFees: null, proj: [], Date, JSON };
  const run = code => vm.runInContext(code, ctx);
  vm.createContext(ctx); run(m[0]);
  run('saveLast(); saveLast();');
  assert.deepEqual(saved, ['a', 'a'], 'visible: cada turno, como siempre');
  run('document.hidden = true; saveLast({ type: "visibilitychange" }); saveLast(); saveLast(); saveLast();');
  assert.deepEqual(saved, ['a', 'a', 'a'], 'oculta: una vez al ocultarla, y los turnos siguientes no escriben');
  run('chain.unshift({ id: "b", height: 2 }); saveLast(); saveLast();');
  assert.deepEqual(saved, ['a', 'a', 'a', 'b'], 'llega un bloque: se guarda una vez');
  run('saveLast({ type: "pagehide" });');
  assert.deepEqual(saved, ['a', 'a', 'a', 'b', 'b'], 'al cerrar, siempre');
  run('document.hidden = false; saveLast();');
  assert.equal(saved.length, 6);
});

test('hitos: main.js apunta los bloques que llegan en pausa o con la pestaña oculta y los pasa a pickHito al anunciar', () => {
  assert.match(MAIN, /if \(paused\) \{ lateBlock = b; missHito\(b\);/, 'en pausa');
  assert.match(MAIN, /if \(document\.hidden\) \{\n\s+missHito\(b\);/, 'con la pestaña oculta');
  assert.match(MAIN, /const h = hitos && !kLock \? pickHito\(b, away, chain\) : null;/);
  assert.match(MAIN, /if \(document\.hidden \|\| chain\[0\]\?\.id !== b\.id\) \{ if \(h\) missHito\(b\); return; \}/, 'una nota que nadie vio no se da por dicha');
  assert.match(MAIN, /else if \(pendingCelebrate\) \{ const b = pendingCelebrate; celebrate\(b\); hitoSoon\(b\); \}/, 'al volver con un solo bloque, también su hito');
});
