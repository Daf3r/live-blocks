// node --test tests/pull.test.mjs — tirar hacia abajo para recargar (src/pull.js y su enganche en main.js).
// Sin navegador ni red: la cuenta del gesto es pura; la pastilla se prueba con un DOM de juguete, y la
// decisión «recargar o solo reintentar» (reload) con dobles de fetch, location y el reloj.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createGesture, createPull, reload, ownDrag, travel, SLOP, TRIGGER, GAP } from '../src/pull.js';

const MAIN = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const at = (x, y, id = 1) => ({ id, x, y });

test('el gesto: baja pasado el umbral y suelta → recarga; mientras recarga no empieza otro', () => {
  const g = createGesture();
  assert.equal(g.state, 'idle');
  assert.ok(g.start(at(100, 40)));
  assert.equal(g.state, 'track');
  assert.equal(g.move(at(100, 44)), true, 'baja: desde el primer milímetro se le quita al navegador (que no rebote)');
  assert.equal(g.state, 'track', 'pero aún no es un tirón');
  assert.equal(g.move(at(101, 40 + SLOP)), true);
  assert.equal(g.state, 'pull'); assert.equal(g.d, 0); assert.equal(g.armed, false);
  g.move(at(101, 40 + SLOP + TRIGGER - 1)); assert.equal(g.armed, false);
  g.move(at(103, 40 + SLOP + TRIGGER)); assert.equal(g.armed, true);
  g.move(at(103, 40 + SLOP + 20)); assert.equal(g.armed, false, 'si vuelve a subir, se desarma');
  g.move(at(103, 40 + SLOP + 200)); assert.equal(g.d, 200);
  assert.equal(g.end(), 'fire');
  assert.equal(g.state, 'busy'); assert.equal(g.armed, false);
  assert.equal(g.start(at(100, 40)), false, 'recargando: nada');
  assert.equal(g.move(at(100, 300)), false);
  assert.equal(g.end(), null);
  assert.equal(g.cancel(), false); assert.equal(g.state, 'busy', 'un touchcancel no corta la recarga');
  g.done();
  assert.equal(g.state, 'idle');
  assert.ok(g.start(at(100, 40)));
});

test('el gesto: soltar antes del umbral lo devuelve; subir, ir de lado o un toque no son un tirón', () => {
  const g = createGesture();
  g.start(at(50, 20)); g.move(at(50, 20 + SLOP + 30));
  assert.equal(g.state, 'pull');
  assert.equal(g.end(), 'back'); assert.equal(g.state, 'idle'); assert.equal(g.d, 0);
  // un toque (sin moverse, o temblando 3 px)
  g.start(at(50, 20)); assert.equal(g.end(), null); assert.equal(g.state, 'idle');
  g.start(at(50, 20)); assert.equal(g.move(at(52, 23)), true); assert.equal(g.end(), null); assert.equal(g.state, 'idle');
  // hacia arriba
  g.start(at(50, 200)); assert.equal(g.move(at(50, 200 - SLOP - 1)), false); assert.equal(g.state, 'idle');
  assert.equal(g.move(at(50, 400)), false, 'y ya no vuelve aunque luego baje');
  // de lado (la franja de bloques, una lista): no se le toca al navegador
  g.start(at(50, 20)); assert.equal(g.move(at(58, 21)), false); assert.equal(g.state, 'track');
  assert.equal(g.move(at(70, 24)), false); assert.equal(g.state, 'idle');
  // en diagonal: baja, pero no «sobre todo» → no llega a ser un tirón
  g.start(at(50, 20)); g.move(at(50 + 30, 20 + 32)); assert.equal(g.state, 'track');
  g.move(at(50 + 30, 20 + 50)); assert.equal(g.state, 'pull', 'en cuanto es claramente vertical, sí');
  g.cancel();
  // subir por encima de donde empezó, ya tirando: se queda a cero y soltar no recarga
  g.start(at(50, 100)); g.move(at(50, 100 + SLOP + TRIGGER + 5)); assert.ok(g.armed);
  g.move(at(50, 60)); assert.equal(g.d, 0); assert.equal(g.end(), 'back');
});

test('el gesto: un segundo dedo (pellizco) u otro dedo distinto lo anulan; touchcancel también', () => {
  const g = createGesture();
  g.start(at(50, 20)); g.move(at(50, 150));
  assert.equal(g.move(at(50, 160), 2), false); assert.equal(g.state, 'idle');
  assert.equal(g.end(), null);
  assert.equal(g.start(at(50, 20), 2), false, 'con dos dedos no empieza'); assert.equal(g.state, 'idle');
  g.start(at(50, 20, 7)); g.move(at(50, 150, 7)); assert.equal(g.state, 'pull');
  assert.equal(g.move(at(50, 160, 8)), false, 'otro identificador'); assert.equal(g.state, 'idle');
  g.start(at(50, 20)); g.move(at(50, 150)); assert.equal(g.cancel(), true, 'estaba a la vista'); assert.equal(g.state, 'idle');
  g.start(at(50, 20)); assert.equal(g.cancel(), false, 'aún no se veía'); assert.equal(g.state, 'idle');
  // un gesto que se quedó sin su final (el archivo llegó a medias): el siguiente empieza limpio
  g.start(at(50, 20)); g.move(at(50, 150)); assert.ok(g.start(at(10, 10))); assert.equal(g.state, 'track'); assert.equal(g.d, 0);
});

test('la pastilla baja con resistencia: sigue al dedo al principio, ~55 px en el umbral y nunca más de 110', () => {
  assert.equal(travel(0), 0); assert.equal(travel(-5), 0);
  let prev = 0;
  for (let d = 5; d <= 1000; d += 5) { const y = travel(d); assert.ok(y > prev && y < 110 && y < d, `d=${d}`); assert.ok(y - prev <= 5); prev = y; }
  assert.ok(Math.abs(travel(TRIGGER) - 55) < 2, String(travel(TRIGGER)));
  assert.ok(TRIGGER >= 60 && TRIGGER <= 100 && SLOP >= 6 && SLOP <= 14);
});

// ---------- un DOM de juguete: lo justo para la pastilla y sus oyentes ----------
function node(tag, parent = null) {
  const cls = new Set(), n = { tagName: tag.toUpperCase(), nodeType: 1, parentElement: parent, hidden: false, textContent: '', style: {}, kids: [], attrs: {}, on: {}, css: {},
    scrollHeight: 0, clientHeight: 0, scrollWidth: 0, clientWidth: 0,
    classList: { add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)), toggle: (c, v) => (v ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) },
    setAttribute(k, v) { this.attrs[k] = String(v); }, append(...k) { for (const x of k) { x.parentElement = this; this.kids.push(x); } },
    addEventListener(t, f, o) { this.on[t] = { f, o }; }, contains(x) { for (let e = x; e; e = e.parentElement) if (e === this) return true; return false; } };
  return n;
}
function world({ can = () => true, act = () => new Promise(() => {}), still = false } = {}) {
  const body = node('body'), header = node('header', body), btn = node('button', header), bar = node('div', header), input = node('input', header), list = node('div', header), item = node('span', list);
  bar.css.touchAction = 'none'; list.css.overflowY = 'auto'; list.scrollHeight = 300; list.clientHeight = 100;
  globalThis.document = { body, createElement: t => node(t), createElementNS: (ns, t) => node(t) };
  globalThis.getComputedStyle = e => ({ touchAction: 'auto', overflowY: 'visible', overflowX: 'visible', ...e.css });
  const calls = { can: 0, act: 0 };
  const p = createPull({ zones: [header], can: t => { calls.can++; return can(t); }, act: () => { calls.act++; return act(); }, still: () => still });
  const ev = (type, target, pts, { cancelable = true } = {}) => {
    const touches = pts.map(([x, y], i) => ({ identifier: i + 1, clientX: x, clientY: y }));
    const e = { type, target, currentTarget: header, touches: type === 'touchend' ? [] : touches, changedTouches: touches, cancelable, prevented: false, preventDefault() { this.prevented = true; } };
    header.on[type].f(e); return e;
  };
  return { p, header, btn, bar, input, item, ev, calls, box: p.el };
}
const tick = () => new Promise(r => setTimeout(r, 0));

test('la pastilla: oculta y muda; sigue al dedo, avisa pasado el umbral, gira al soltar y se recoge cuando acaba', async () => {
  let finish;
  const w = world({ act: () => new Promise(r => { finish = r; }) }), { box } = w;
  assert.equal(box.hidden, true); assert.equal(box.attrs['aria-hidden'], 'true'); assert.equal(document.body.kids.at(-1), box);
  assert.equal(w.header.on.touchstart.o.passive, true); assert.equal(w.header.on.touchmove.o.passive, false, 'para poder quitarle el gesto al navegador');
  w.ev('touchstart', w.btn, [[100, 40]]);
  assert.equal(box.hidden, true, 'un dedo apoyado no enseña nada');
  let e = w.ev('touchmove', w.btn, [[100, 40 + SLOP + 30]]);
  assert.ok(e.prevented); assert.equal(box.hidden, false); assert.equal(w.p.state, 'pull');
  assert.equal(box.kids[1].textContent, ''); assert.ok(!box.classList.contains('go'));
  assert.match(box.style.transform, /^translate3d\(-50%,2\d\.\dpx,0\) scale\(0\.9\d+\)$/);
  w.ev('touchmove', w.btn, [[100, 40 + SLOP + TRIGGER + 10]]);
  assert.ok(box.classList.contains('go')); assert.equal(box.kids[1].textContent, 'Suelta para recargar'); assert.equal(box.style.opacity, '1');
  assert.match(box.kids[0].style.transform, /^rotate\(\d+deg\)$/);
  e = w.ev('touchend', w.btn, [[100, 40 + SLOP + TRIGGER + 10]]);
  assert.ok(e.prevented, 'soltar sobre un botón no lo pulsa');
  assert.ok(box.classList.contains('spin')); assert.ok(!box.classList.contains('go')); assert.equal(box.kids[1].textContent, '');
  assert.equal(w.p.state, 'busy');
  await tick(); assert.equal(w.calls.act, 1);
  w.ev('touchstart', w.btn, [[100, 40]]); w.ev('touchmove', w.btn, [[100, 300]]); w.ev('touchend', w.btn, [[100, 300]]);
  await tick(); assert.equal(w.calls.act, 1, 'mientras recarga, otro tirón no cuenta');
  finish(); await tick(); await tick();
  assert.equal(w.p.state, 'idle'); assert.ok(box.classList.contains('back')); assert.equal(box.style.opacity, '0');
  await new Promise(r => setTimeout(r, 360));
  assert.equal(box.hidden, true);
});

test('la pastilla: soltar pronto la recoge sin recargar; un toque ni la enseña ni se come el clic', async () => {
  const w = world(), { box } = w;
  w.ev('touchstart', w.btn, [[100, 40]]); w.ev('touchmove', w.btn, [[100, 40 + SLOP + 40]]);
  assert.equal(box.hidden, false);
  w.ev('touchend', w.btn, [[100, 40 + SLOP + 40]]);
  assert.ok(box.classList.contains('back')); assert.equal(w.p.state, 'idle');
  await tick(); assert.equal(w.calls.act, 0);
  await new Promise(r => setTimeout(r, 360)); assert.equal(box.hidden, true);
  w.ev('touchstart', w.btn, [[100, 40]]);
  const e = w.ev('touchend', w.btn, [[100, 40]]);
  assert.equal(e.prevented, false); assert.equal(box.hidden, true);
});

test('la pastilla: no empieza si main.js dice que no, ni sobre una regla, un campo o una lista con scroll, ni con dos dedos', async () => {
  let ok = false;
  const w = world({ can: () => ok }), pull = t => { w.ev('touchstart', t, [[100, 40]]); const e = w.ev('touchmove', t, [[100, 200]]); w.ev('touchend', t, [[100, 200]]); return e.prevented; };
  assert.equal(pull(w.btn), false); assert.equal(w.box.hidden, true);
  ok = true;
  for (const t of ['bar', 'input', 'item']) { assert.equal(pull(w[t]), false, t); assert.equal(w.box.hidden, true, t); }
  w.ev('touchstart', w.btn, [[100, 40], [200, 40]]); assert.equal(w.ev('touchmove', w.btn, [[100, 200], [200, 200]]).prevented, false); assert.equal(w.box.hidden, true);
  // un segundo dedo a medio tirón: se recoge y soltar no recarga
  w.ev('touchstart', w.btn, [[100, 40]]); w.ev('touchmove', w.btn, [[100, 200]]); assert.equal(w.box.hidden, false);
  w.ev('touchmove', w.btn, [[100, 210], [300, 300]]); assert.ok(w.box.classList.contains('back'));
  w.ev('touchend', w.btn, [[100, 210]]);
  // touchcancel (una llamada, el centro de notificaciones)
  w.ev('touchstart', w.btn, [[100, 40]]); w.ev('touchmove', w.btn, [[100, 200]]); w.header.on.touchcancel.f({}); assert.equal(w.p.state, 'idle');
  // y si deja de poderse entre que empieza y que suelta (se abrió algo): no recarga
  w.ev('touchstart', w.btn, [[100, 40]]); w.ev('touchmove', w.btn, [[100, 200]]); ok = false; w.ev('touchend', w.btn, [[100, 200]]);
  assert.equal(w.p.state, 'idle');
  await tick(); assert.equal(w.calls.act, 0);
  assert.equal(pull(w.btn), false);
  ok = true; assert.equal(pull(w.btn), true); await tick(); assert.equal(w.calls.act, 1);
});

test('la pastilla con «reducir movimiento»: quieta en su sitio, sin giro, y dice «Recargando…»', async () => {
  const w = world({ still: true }), { box } = w;
  w.ev('touchstart', w.btn, [[100, 40]]); w.ev('touchmove', w.btn, [[100, 40 + SLOP + 20]]);
  const where = box.style.transform;
  assert.equal(box.hidden, false); assert.equal(box.style.opacity, '1'); assert.match(where, /scale\(1\.000\)$/);
  w.ev('touchmove', w.btn, [[100, 40 + SLOP + TRIGGER + 40]]);
  assert.equal(box.style.transform, where, 'no se mueve'); assert.equal(box.kids[0].style.transform, undefined, 'ni gira');
  assert.equal(box.kids[1].textContent, 'Suelta para recargar');
  w.ev('touchend', w.btn, [[100, 40 + SLOP + TRIGGER + 40]]);
  assert.equal(box.kids[1].textContent, 'Recargando…'); assert.equal(box.style.transform, where);
});

test('ownDrag: sube hasta la franja mirando campos, touch-action:none y cajas que de verdad desbordan', () => {
  const root = node('header'), a = node('div', root), b = node('b', a);
  const css = e => ({ touchAction: 'auto', overflowY: 'visible', overflowX: 'visible', ...e.css });
  assert.equal(ownDrag(b, root, css), false);
  a.css.overflowY = 'auto'; a.scrollHeight = 100; a.clientHeight = 100;
  assert.equal(ownDrag(b, root, css), false, 'overflow:auto sin nada que desplazar no cuenta');
  a.scrollHeight = 140; assert.equal(ownDrag(b, root, css), true);
  a.css = { overflowX: 'scroll' }; a.scrollWidth = 500; a.clientWidth = 300; assert.equal(ownDrag(b, root, css), true, 'la franja de bloques');
  a.css = {}; root.css.touchAction = 'none'; assert.equal(ownDrag(b, root, css), true);
  root.css = {}; const out = node('body'); root.parentElement = out; out.css.touchAction = 'none';
  assert.equal(ownDrag(b, root, css), false, 'no mira más arriba de la franja');
  for (const t of ['input', 'textarea', 'select']) assert.equal(ownDrag(node(t, root), root, css), true, t);
  const ce = node('div', root); ce.isContentEditable = true; assert.equal(ownDrag(ce, root, css), true);
  // el buscador sin el foco (en el teléfono, la lupa de la cabecera) no es aún un campo: tirar desde él vale; con el foco, es suyo
  const doc = { activeElement: null }, q = node('input', root); q.type = 'search'; q.ownerDocument = doc;
  assert.equal(ownDrag(q, root, css), false, 'la lupa sin el foco');
  doc.activeElement = q; assert.equal(ownDrag(q, root, css), true, 'escribiendo');
  const num = node('input', root); num.type = 'number'; num.ownerDocument = { activeElement: null };
  assert.equal(ownDrag(num, root, css), true, 'otros campos siguen siendo suyos');
});

test('la pastilla deja dicho qué decidió cada gesto (para «Copiar diagnóstico»)', async () => {
  const log = [];
  let ok = true;
  const body = node('body'), header = node('header', body), btn = node('button', header), bar = node('div', header);
  bar.css.touchAction = 'none';
  globalThis.document = { body, createElement: t => node(t), createElementNS: (ns, t) => node(t) };
  globalThis.getComputedStyle = e => ({ touchAction: 'auto', overflowY: 'visible', overflowX: 'visible', ...e.css });
  createPull({ zones: [header], can: () => ok, act: () => new Promise(() => {}), still: () => true, log: d => log.push(d) });
  const ev = (type, target, pts) => {
    const touches = pts.map(([x, y], i) => ({ identifier: i + 1, clientX: x, clientY: y }));
    header.on[type].f({ type, target, currentTarget: header, touches: type === 'touchend' ? [] : touches, changedTouches: touches, cancelable: true, preventDefault() {} });
  };
  const pull = (t, to) => { ev('touchstart', t, [[100, 40]]); ev('touchmove', t, [[100, to]]); ev('touchend', t, [[100, to]]); };
  pull(btn, 40 + SLOP + 20); assert.deepEqual(log, ['back'], 'soltó antes del umbral');
  pull(bar, 300); assert.deepEqual(log.slice(1), ['own'], 'sobre una regla');
  ev('touchstart', btn, [[100, 40]]); ev('touchmove', btn, [[100, 5]]); ev('touchend', btn, [[100, 5]]);
  assert.deepEqual(log.slice(2), ['off'], 'hacia arriba no es un tirón');
  ok = false; pull(btn, 300); assert.deepEqual(log.slice(3), ['busy'], 'main.js dijo que no (algo abierto)');
  ok = true; pull(btn, 40 + SLOP + TRIGGER + 20); assert.deepEqual(log.slice(4), ['fire']);
});

// ---------- el enganche en main.js ----------
test('main.js: pull.js llega con el primer toque (nunca al abrir ni con la pantalla bloqueada) y solo escucha en la franja de arriba', () => {
  assert.equal((MAIN.match(/import\('\.\/pull\.js'\)/g) || []).length, 1);
  assert.match(MAIN, /const arm = ev => \{\n\s*if \(kLock\) return;\n\s*removeEventListener\('touchstart', arm, opt\);\n\s*import\('\.\/pull\.js'\)\.then\(m => \{ m\.createPull\(\{ zones, can, busy: pullBusy, live: \(\) => gotData && lastStatus\?\.state === 'ok', retry: \(\) => src\.retryNow\(\), say: note, still: \(\) => reduce\.matches, first: ev, log: pgLog\('pull'\) \}\); PG\.mods\.pull = 'ok'; \},\n\s*\(\) => \{ PG\.mods\.pull = 'error'; addEventListener\('touchstart', arm, opt\); \}\);/);
  assert.match(MAIN, /\n  addEventListener\('touchstart', arm, opt\);\n\}/);
  const app = MAIN + ['settings','server-view','tool-catalog'].map(name =>
    fs.readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8')).join('\n');
  assert.equal((app.match(/location\.reload\(\)/g) || []).length, 4, 'main.js no recarga por el gesto: eso es de reload(), que antes pregunta');
  assert.match(MAIN, /const zones = \[document\.querySelector\('body>header'\), \$\('off'\), \$\('lnk'\), \$\('watch'\), document\.querySelector\('\.legend'\)\]/, 'ni el lienzo ni la cadena de bloques');
  const busy = /const pullBusy = \(\) => (.+\n.+);\n/.exec(MAIN)[1];
  for (const k of ['kiosk', '!!rp', 'video?.isOn', 'pip.open', 'typing()', 'visualViewport?.scale', 'watch?.list.some(w => push?.busy(w.id))', 'dialog[open]', '[role="dialog"]:not([hidden])', '#rep:not([hidden])', '#guide:not([hidden])']) assert.ok(busy.includes(k), k);
  // el toque que cierra el menú (tools.js lo cierra en su pointerdown) no cuenta como tirón: se mira antes, en la captura de window
  assert.match(MAIN, /addEventListener\('pointerdown', ev => \{ if \(ev\.pointerType === 'touch'\) was = pullBusy\(\); \}, \{ capture: true, passive: true \}\);\n\s*const can = t => \{ if \(was \|\| pullBusy\(\)\) return false;/);
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of ['txv', 'tools']) assert.match(html, new RegExp(`<section id="${id}"[^>]*role="dialog"[^>]*hidden>`), `${id}: lo ve el selector de «algo abierto»`);
  assert.ok(!html.includes('pull.js'), 'ni precargado');
  for (const f of ['Recargar la app`, () => location.reload()', "T`Recargar la app`, note: VER"]) assert.ok(app.includes(f), 'Ajustes conserva «Recargar la app»: el gesto es un atajo, no la única forma');
});

test('reload: recarga solo si el sitio contesta; sin red, recién cargada o con algo abierto no recarga (reintenta si no va en vivo)', async () => {
  assert.equal(GAP, 8000);
  const run = async ({ t = 60000, online = true, res = { ok: true, status: 200 }, busy = false, live = true }) => {
    const log = [];
    const gone = reload({ busy: () => busy, live: () => live, retry: () => log.push('retry'), say: s => log.push('note ' + s), now: () => t, wait: async ms => { if (ms > 0) t += ms; },
      nav: { onLine: online }, loc: { pathname: '/app/', reload: () => log.push('reload') },
      get: async (u, o) => { log.push(`${o.method} ${u} ${o.cache}`); assert.ok(o.signal instanceof AbortSignal); if (res instanceof Error) throw res; return res; } }).then(() => 'soft');
    return [await Promise.race([gone, new Promise(r => setTimeout(() => r('gone'), 20))]), ...log, t];
  };
  const SAY = 'note Sin conexión: no se pudo recargar', HEAD = 'HEAD /app/ no-store';
  assert.deepEqual(await run({}), ['gone', HEAD, 'reload', 60500], 'contesta: gira medio segundo y recarga (y sigue girando hasta que la página se va)');
  assert.deepEqual(await run({ live: false }), ['gone', HEAD, 'reload', 60500], 'también con el servidor de datos caído: es para lo que está');
  assert.deepEqual(await run({ res: { ok: false, status: 405 } }), ['gone', HEAD, 'reload', 60500], 'un servidor que no admite HEAD está vivo');
  assert.deepEqual(await run({ online: false, live: false }), ['soft', 'retry', SAY, 60900], 'sin red ni se pregunta: se reintenta, como el botón');
  assert.deepEqual(await run({ res: new TypeError('Failed to fetch'), live: false }), ['soft', HEAD, 'retry', SAY, 60900]);
  assert.deepEqual(await run({ res: { ok: false, status: 503 }, live: false }), ['soft', HEAD, 'retry', SAY, 60900], 'una página de error no sustituye a la app');
  assert.deepEqual(await run({ res: { ok: false, status: 503 } }), ['soft', HEAD, SAY, 60900], 'el sitio no contesta pero los datos van en vivo: nada que reintentar');
  assert.deepEqual(await run({ t: 3000 }), ['soft', 3900], 'recién cargada y en vivo: ni una petición');
  assert.deepEqual(await run({ t: 3000, live: false }), ['soft', 'retry', 3900], 'recién cargada y sin datos: solo reconecta, sin nota');
  assert.deepEqual(await run({ busy: true }), ['soft', HEAD, 60900], 'se abrió algo mientras giraba: no se recarga');
});

test('reload: si el sitio no contesta en 4 s, se corta la petición y no se recarga', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const log = [];
  const p = reload({ busy: () => false, live: () => true, retry: () => log.push('retry'), say: s => log.push(s), now: () => 60000, wait: async () => {}, nav: { onLine: true }, loc: { pathname: '/', reload: () => log.push('reload') },
    get: (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => { log.push('abort'); no(new Error('aborted')); })) });
  await Promise.resolve(); t.mock.timers.tick(3999); await Promise.resolve();
  assert.deepEqual(log, []);
  t.mock.timers.tick(1); await p;
  assert.deepEqual(log, ['abort', 'Sin conexión: no se pudo recargar']);
});
