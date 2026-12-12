// node --test tests/sheet.test.mjs — bajar una hoja con el dedo la cierra (src/sheet.js) y la página táctil se porta
// como una app (style.css, main.js). Sin navegador: las cuentas son puras y los oyentes van sobre nodos de juguete.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decide, follow, release, speed, ownTouch, scrolledAt, createGesture, createSheets, SLOP, CLOSE_K, CLOSE_PX, V_CLOSE, V_BACK, FLING_MIN, UP } from '../src/sheet.js';

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const MAIN = read('src/main.js'), CSS = read('style.css');

// ---------- las cuentas ----------
test('decide: un toque sigue siendo un toque; lo suyo, de lado y hacia arriba no son de la hoja; abajo, según la lista', () => {
  assert.equal(decide(3, 4), null, `menos de ${SLOP} px: aún nada`);
  assert.equal(decide(0, SLOP - 0.5), null);
  assert.equal(decide(0, 20, { own: true }), 'own', 'un campo, una regla');
  assert.equal(decide(15, 10), 'side', 'más de lado que en vertical');
  assert.equal(decide(2, -12), 'up', 'hacia arriba es leer');
  assert.equal(decide(2, 12, { scrolled: true }), 'scroll', 'la lista estaba desplazada: baja la lista, no la hoja');
  assert.equal(decide(2, 12), 'drag');
  assert.equal(decide(-5, 12), 'drag', 'en diagonal pero más vertical');
});

test('follow: hacia abajo va con el dedo; hacia arriba apenas cede y nunca pasa de UP', () => {
  for (const d of [0, 1, 50, 400]) assert.equal(follow(d), d);
  let last = 0;
  for (const d of [-1, -10, -40, -200, -5000]) { const y = follow(d); assert.ok(y <= last && y < 0 && y >= -UP, `${d} → ${y}`); last = y; }
  assert.ok(follow(-40) > -UP && follow(-40) < follow(-10));
  assert.ok(follow(-5) > -5, 'resiste desde el principio');
});

test('release: se cierra pasado el umbral (CLOSE_K del alto, como mucho CLOSE_PX) o con un lanzamiento; volver hacia arriba nunca cierra', () => {
  // hoja alta (600 px): el umbral es CLOSE_PX
  assert.equal(Math.min(CLOSE_PX, 600 * CLOSE_K), CLOSE_PX);
  assert.equal(release(CLOSE_PX - 1, 0, 600), 'back');
  assert.equal(release(CLOSE_PX, 0, 600), 'close');
  // hoja baja (240 px): el 30 %
  assert.equal(release(240 * CLOSE_K - 1, 0, 240), 'back');
  assert.equal(release(240 * CLOSE_K, 0, 240), 'close');
  // un lanzamiento corto pero rápido
  assert.equal(release(FLING_MIN, V_CLOSE, 600), 'close');
  assert.equal(release(FLING_MIN - 1, 2, 600), 'back', 'un respingo no es un lanzamiento');
  assert.equal(release(60, V_CLOSE - 0.01, 600), 'back');
  // el dedo volvía hacia arriba al soltar: se arrepintió, aunque hubiera bajado mucho
  assert.equal(release(400, V_BACK, 600), 'back');
  assert.equal(release(400, V_BACK + 0.01, 600), 'close');
});

test('speed: px/ms de los últimos 100 ms; si el dedo se paró antes de soltar, 0', () => {
  assert.equal(speed([], 0), 0); assert.equal(speed([{ t: 0, y: 0 }], 0), 0);
  const tr = [{ t: 0, y: 0 }, { t: 100, y: 0 }, { t: 150, y: 25 }, { t: 200, y: 50 }];
  assert.equal(speed(tr, 200), 0.5);
  assert.equal(speed(tr, 300), 0, 'quieto 100 ms antes de soltar');
  assert.equal(speed([{ t: 0, y: 0 }, { t: 4, y: 30 }], 4), 0, 'dos muestras casi a la vez no dicen nada');
  assert.equal(speed([{ t: 0, y: 100 }, { t: 50, y: 60 }], 50), -0.8, 'hacia arriba, negativa');
});

// ---------- qué hay bajo el dedo ----------
function node(tag, parent = null, extra = {}) {
  return { tagName: tag.toUpperCase(), nodeType: 1, parentElement: parent, css: {}, scrollTop: 0, scrollHeight: 0, clientHeight: 0, isContentEditable: false, ...extra };
}
const css = e => ({ touchAction: 'auto', overflowY: 'visible', ...e.css });

test('ownTouch: campos, selectores y lo que tiene sus propios gestos son suyos; botones y casillas no', () => {
  const root = node('div'), body = node('div', root), b = node('span', body);
  assert.equal(ownTouch(b, root, css), false);
  for (const t of ['textarea', 'select']) assert.equal(ownTouch(node(t, body), root, css), true, t);
  for (const ty of ['text', 'search', 'number', 'range']) assert.equal(ownTouch(node('input', body, { type: ty }), root, css), true, ty);
  for (const ty of ['checkbox', 'radio', 'button', 'submit']) assert.equal(ownTouch(node('input', body, { type: ty }), root, css), false, ty);
  assert.equal(ownTouch(node('button', body), root, css), false, 'un botón: bajar desde él baja la hoja (y no lo pulsa)');
  assert.equal(ownTouch(node('div', body, { isContentEditable: true }), root, css), true);
  body.css.touchAction = 'none'; assert.equal(ownTouch(b, root, css), true, 'un lienzo, una regla');
  body.css.touchAction = 'pan-x'; assert.equal(ownTouch(b, root, css), true, 'lo vertical es suyo');
  body.css.touchAction = 'pan-y'; assert.equal(ownTouch(b, root, css), false);
  body.css = {}; const out = node('div'); root.parentElement = out; out.css.touchAction = 'none';
  assert.equal(ownTouch(b, root, css), false, 'no mira más arriba de la hoja');
});

test('scrolledAt: ¿hay una lista desplazada entre el dedo y la hoja (ella incluida)?', () => {
  const root = node('div'), list = node('div', root), b = node('span', list);
  list.css.overflowY = 'auto'; list.scrollHeight = 900; list.clientHeight = 300;
  assert.equal(scrolledAt(b, root, css), false, 'arriba del todo');
  list.scrollTop = 40; assert.equal(scrolledAt(b, root, css), true);
  list.scrollTop = -12; assert.equal(scrolledAt(b, root, css), false, 'el rebote de arriba cuenta como arriba');
  list.scrollTop = 40; list.css.overflowY = 'visible'; assert.equal(scrolledAt(b, root, css), false, 'no se desplaza');
  list.css.overflowY = 'auto'; list.scrollHeight = 300; assert.equal(scrolledAt(b, root, css), false, 'nada que desplazar');
  list.scrollHeight = 900; list.scrollTop = 0; root.css.overflowY = 'auto'; root.scrollHeight = 2000; root.clientHeight = 600; root.scrollTop = 80;
  assert.equal(scrolledAt(b, root, css), true, 'la propia hoja');
});

test('createGesture: idle → wait → drag (desde donde se decidió, sin el salto de SLOP) | off (con el porqué)', () => {
  const g = createGesture();
  assert.equal(g.state, 'idle'); assert.equal(g.end(0, 500), null);
  g.start({ x: 100, y: 300 }, 0);
  assert.equal(g.move({ x: 101, y: 303 }, 16), false); assert.equal(g.state, 'wait');
  assert.equal(g.move({ x: 101, y: 312 }, 32), true); assert.equal(g.state, 'drag'); assert.equal(g.dy, 0);
  g.move({ x: 101, y: 412 }, 132); assert.equal(g.dy, 100);
  g.move({ x: 101, y: 492 }, 212); assert.equal(g.dy, 180);
  assert.equal(g.end(220, 500), 'close'); assert.equal(g.state, 'idle');
  // poco y despacio: vuelve
  g.start({ x: 100, y: 300 }, 1000); g.move({ x: 100, y: 312 }, 1016); g.move({ x: 100, y: 350 }, 1300);
  assert.equal(g.end(1500, 500), 'back');
  // poco pero lanzado: se cierra
  g.start({ x: 100, y: 300 }, 2000); g.move({ x: 100, y: 312 }, 2016); g.move({ x: 100, y: 330 }, 2032); g.move({ x: 100, y: 352 }, 2064);
  assert.ok(g.v >= V_CLOSE, `v=${g.v}`); assert.equal(g.end(2070, 500), 'close');
  // lo de otro: off, con su porqué; soltar no es de la hoja
  for (const [c, p, why] of [[{ own: true }, { x: 100, y: 330 }, 'own'], [{}, { x: 140, y: 305 }, 'side'], [{}, { x: 100, y: 270 }, 'up'], [{ scrolled: true }, { x: 100, y: 330 }, 'scroll']]) {
    g.start({ x: 100, y: 300 }, 3000, c);
    assert.equal(g.move(p, 3016), false); assert.equal(g.state, 'off'); assert.equal(g.why, why);
    assert.equal(g.move({ x: 100, y: 600 }, 3032), false, 'una vez de otro, sigue siéndolo');
    assert.equal(g.end(3040, 500), null);
  }
  // cancel: ¿era de la hoja?
  g.start({ x: 0, y: 0 }, 0); assert.equal(g.cancel(), false);
  g.start({ x: 0, y: 0 }, 0); g.move({ x: 0, y: 20 }, 16); assert.equal(g.cancel(), true); assert.equal(g.state, 'idle');
});

// ---------- los oyentes ----------
function world({ on = () => true, still = false, h = 473, tag = 'div', fade = false } = {}) {
  const win = {}, mos = [], anims = [];
  globalThis.addEventListener = (t, f) => { (win[t] ||= new Set()).add(f); };
  globalThis.removeEventListener = (t, f) => { win[t]?.delete(f); };
  globalThis.MutationObserver = class { constructor(cb) { this.cb = cb; mos.push(this); } observe() {} };
  const cls = new Set(['in']), on_ = {};
  const el = node(tag, null, {
    hidden: false, open: tag === 'dialog', style: { transform: '' },
    classList: { contains: c => cls.has(c), add: c => cls.add(c), remove: c => cls.delete(c) },
    addEventListener(t, f, o) { on_[t] = { f, o }; },
    getBoundingClientRect: () => ({ top: 873 - h, bottom: 873, left: 0, right: 430, height: h }),
    animate(frames, opts) { const a = { frames, opts, cancelled: false, finished: Promise.resolve(), cancel() { this.cancelled = true; } }; anims.push(a); return a; },
    getAnimations: () => [],
  });
  const head = node('header', el), list = node('div', el), item = node('span', list), field = node('input', list, { type: 'text' });
  list.css.overflowY = 'auto'; list.scrollHeight = 900; list.clientHeight = 300;
  const log = [], closes = [];
  const [sheet] = createSheets({ sheets: [{ el, name: 'tx', on, close: () => { closes.push(1); el.hidden = true; mos[0].cb(); }, fade }], still: () => still, log: (d, n) => log.push(`${n}:${d}`), css, now: () => 0 });
  let clock = 1000;
  const ev = (type, target, pts, { dt = 16 } = {}) => {
    const e = { type, target, timeStamp: (clock += dt), touches: pts.map(([x, y]) => ({ clientX: x, clientY: y })), cancelable: true, prevented: false, preventDefault() { this.prevented = true; } };
    on_[type].f(e); return e;
  };
  // un dedo que baja de y0 a y1 en n pasos de dt ms y se levanta
  const drag = (target, y0, y1, { n = 10, dt = 16, x = 200 } = {}) => {
    const out = { start: ev('touchstart', target, [[x, y0]]), moves: [] };
    for (let i = 1; i <= n; i++) out.moves.push(ev('touchmove', target, [[x, y0 + ((y1 - y0) * i) / n]], { dt }));
    out.end = ev('touchend', target, [], { dt: 4 });
    return out;
  };
  return { el, sheet, head, list, item, field, ev, drag, log, closes, anims, win, cls, opts: on_ };
}
const tick = () => new Promise(r => setTimeout(r, 0));

test('hoja: los oyentes; bajar desde la cabecera pasado el umbral la cierra (sigue al dedo, sale por abajo y no pulsa nada)', async () => {
  const w = world();
  assert.equal(w.opts.touchstart.o.passive, true, 'posar el dedo no espera a nadie');
  assert.equal(w.opts.touchmove.o.passive, false); assert.equal(w.opts.touchend.o.passive, false);
  const d = w.drag(w.head, 420, 420 + SLOP + 200);
  assert.equal(d.moves[0].prevented, true, 'en cuanto se decide, el gesto es de la hoja');
  assert.equal(d.moves.at(-1).prevented, true);
  assert.equal(d.end.prevented, true, 'soltar sobre un botón no lo pulsa');
  assert.equal(w.win.click?.size, 1, 'y el clic que llegue justo después se lo come…');
  await new Promise(r => setTimeout(r, 140));
  assert.equal(w.win.click?.size, 0, '…solo ese: el siguiente toque vale');
  assert.deepEqual(w.log, ['tx:close']);
  const a = w.anims.at(-1);
  assert.equal(a.opts.fill, 'forwards'); assert.match(a.frames[1].transform, /^translate3d\(0,\d+px,0\)$/);
  assert.ok(parseFloat(a.frames[1].transform.slice(14)) >= 473, 'sale entera por abajo');
  assert.equal(a.frames[1].opacity, undefined, 'la tx no se desvanece: baja');
  await tick(); await tick();
  assert.equal(w.closes.length, 1); assert.equal(w.el.style.transform, '');
});

test('hoja: poco y despacio vuelve con un muelle; un toque es un toque', async () => {
  const w = world();
  const d = w.drag(w.head, 420, 420 + SLOP + 60, { n: 6, dt: 120 });
  assert.equal(d.end.prevented, true);
  assert.deepEqual(w.log, ['tx:back']); assert.equal(w.closes.length, 0);
  assert.equal(w.el.style.transform, '', 'en su sitio');
  const a = w.anims.at(-1); assert.match(a.opts.easing, /cubic-bezier\(\.2,1\.3/); assert.equal(a.frames[1].transform, 'translate3d(0,0,0)');
  // mientras sigue al dedo, el transform es el del dedo
  w.ev('touchstart', w.head, [[200, 420]]); w.ev('touchmove', w.head, [[200, 420 + SLOP + 2]]); w.ev('touchmove', w.head, [[200, 420 + SLOP + 52]]);
  assert.equal(w.el.style.transform, 'translate3d(0,50.0px,0)');
  w.ev('touchend', w.head, [], { dt: 400 });
  // toque
  w.win.click?.clear();
  const s = w.ev('touchstart', w.item, [[200, 500]]), e = w.ev('touchend', w.item, []);
  assert.equal(s.prevented, false); assert.equal(e.prevented, false); assert.equal(w.win.click?.size || 0, 0, 'el clic llega');
  assert.deepEqual(w.log, ['tx:back', 'tx:back']);
});

test('hoja: un lanzamiento corto la cierra; volver el dedo hacia arriba antes de soltar no', async () => {
  let w = world();
  w.ev('touchstart', w.head, [[200, 420]]); w.ev('touchmove', w.head, [[200, 430]]); w.ev('touchmove', w.head, [[200, 445]], { dt: 16 }); w.ev('touchmove', w.head, [[200, 470]], { dt: 16 });
  w.ev('touchend', w.head, [], { dt: 4 });
  assert.deepEqual(w.log, ['tx:close']);
  w = world();
  w.ev('touchstart', w.head, [[200, 420]]); w.ev('touchmove', w.head, [[200, 430]]); w.ev('touchmove', w.head, [[200, 700]], { dt: 200 });
  w.ev('touchmove', w.head, [[200, 680]], { dt: 16 }); w.ev('touchmove', w.head, [[200, 650]], { dt: 16 });
  w.ev('touchend', w.head, [], { dt: 4 });
  assert.deepEqual(w.log, ['tx:back'], 'se arrepintió');
});

test('hoja: leer nunca la cierra (lista desplazada, hacia arriba, de lado, un campo)', () => {
  const w = world();
  w.list.scrollTop = 120;
  let d = w.drag(w.item, 500, 800);
  assert.ok(d.moves.every(m => !m.prevented), 'la lista baja, la hoja no'); assert.equal(w.el.style.transform, '');
  d = w.drag(w.item, 700, 300); assert.ok(d.moves.every(m => !m.prevented));
  w.list.scrollTop = 0;
  d = w.drag(w.item, 500, 520, { n: 4, x: 200 }); // (sin moverse de lado aún)
  w.log.length = 0;
  w.ev('touchstart', w.item, [[100, 500]]); w.ev('touchmove', w.item, [[160, 505]]); w.ev('touchend', w.item, []);
  w.ev('touchstart', w.field, [[100, 500]]); w.ev('touchmove', w.field, [[100, 600]]); w.ev('touchend', w.field, []);
  assert.deepEqual(w.log, ['tx:side', 'tx:own']); assert.equal(w.closes.length, 0);
  // y con la lista arriba del todo, bajar desde ella sí baja la hoja (como en iOS)
  w.log.length = 0; w.drag(w.item, 450, 450 + SLOP + 200); assert.deepEqual(w.log, ['tx:close']);
});

test('hoja: nada si no es una hoja ahora (pantalla ancha), con dos dedos, cerrándose, o desde el fondo de un diálogo', () => {
  let wide = true;
  let w = world({ on: () => !wide });
  let d = w.drag(w.head, 420, 700); assert.ok(d.moves.every(m => !m.prevented)); assert.deepEqual(w.log, []);
  wide = false;
  w.ev('touchstart', w.head, [[100, 420], [300, 420]]); assert.equal(w.ev('touchmove', w.head, [[100, 600], [300, 600]]).prevented, false);
  w.ev('touchend', w.head, []);
  // un segundo dedo a medio arrastre: vuelve a su sitio
  w.ev('touchstart', w.head, [[200, 420]]); w.ev('touchmove', w.head, [[200, 440]]); w.ev('touchmove', w.head, [[200, 500]]);
  w.ev('touchmove', w.head, [[200, 510], [300, 600]]); assert.equal(w.el.style.transform, ''); assert.deepEqual(w.log, ['tx:cancel']);
  w.ev('touchend', w.head, []);
  // con la clase .out (la tx ya se va) o escondida
  w.cls.add('out'); d = w.drag(w.head, 420, 700); assert.ok(d.moves.every(m => !m.prevented)); w.cls.delete('out');
  // un <dialog>: tocar fuera de la tarjeta (su ::backdrop) no la arrastra
  w = world({ tag: 'dialog', h: 300, fade: true });
  d = w.drag(w.el, 400, 700); assert.ok(d.moves.every(m => !m.prevented), 'el fondo'); assert.deepEqual(w.log, []);
  w.drag(w.head, 600, 800);
  assert.deepEqual(w.log, ['tx:close']); assert.equal(w.anims.at(-1).frames[1].opacity, 0, 'la tarjeta además se desvanece');
});

test('hoja con «reducir movimiento»: sigue al dedo, pero se cierra o vuelve en seco, sin animación', async () => {
  const w = world({ still: true });
  w.drag(w.head, 420, 420 + SLOP + 40, { n: 4, dt: 200 });
  assert.deepEqual(w.log, ['tx:back']); assert.equal(w.anims.length, 0); assert.equal(w.el.style.transform, '');
  w.drag(w.head, 420, 420 + SLOP + 300);
  assert.deepEqual(w.log, ['tx:back', 'tx:close']); assert.equal(w.anims.length, 0); assert.equal(w.closes.length, 1, 'sin esperar a nada');
});

// ---------- el enganche y la página ----------
test('main.js: sheet.js llega con el primer toque (o poco después de abrir en un aparato táctil), solo en el teléfono, para las cinco hojas', () => {
  assert.equal((MAIN.match(/import\('\.\/sheet\.js'\)/g) || []).length, 1);
  // (y en el móvil apaisado táctil: LAND, la misma consulta que el último bloque de style.css, donde también son paneles)
  assert.match(MAIN, /const on = \(\) => \(narrow\.matches \|\| \(LAND\.matches && coarse\.matches\)\) && !kLock && !kiosk,/, 'solo donde son hojas (y nunca en modo pantalla ni bloqueada)');
  assert.match(MAIN, /if \(asked \|\| kLock\) return;[^\n]*\n\s*asked = true;\n\s*removeEventListener\('touchstart', arm, opt\);/, 'bloqueada, sigue esperando');
  assert.match(MAIN, /m\.createSheets\(\{ still: \(\) => reduce\.matches, log: pgLog\('sheet'\), sheets: \[/);
  for (const [n, c] of [['tx', 'closeTx\\?\\.\\(\\)'], ['tools', 'tools\\?\\.close\\(false\\)'], ['rep', 'report\\?\\.close\\(\\)'], ['cfg', "cfg\\.close\\('cancel'\\)"], ['card', "\\$\\('card'\\)\\.close\\(\\)"]])
    assert.match(MAIN, new RegExp(`name: '${n}', on, close: \\(\\) => ${c}`), n);
  assert.match(MAIN, /PG\.mods\.sheet = 'error'; asked = false; addEventListener\('touchstart', arm, opt\);/, 'si no llega, el siguiente toque lo vuelve a pedir');
  assert.match(MAIN, /if \(navigator\.maxTouchPoints > 0 && coarse\.matches\) setTimeout\(arm, 1500\);/);
  assert.doesNotMatch(read('src/sheet.js'), /innerHTML|insertAdjacentHTML|eval\(|new Function|localStorage|fetch\(/);
});

test('la página táctil permite zoom nativo en las hojas, sin rebote y con campos de 16 px', () => {
  const coarse = CSS.slice(CSS.indexOf('/* ---------- táctil: controles y zoom'));
  assert.match(coarse, /^[^]*?@media \(pointer:coarse\)\{\n\s*html,body\{overscroll-behavior:none\}\n\s*html\{touch-action:manipulation;-webkit-tap-highlight-color:transparent;/);
  assert.match(coarse, /html\.pz,html\.tkx\{touch-action:auto\}/, 'ampliada igualmente, o sin touch.js: el pellizco de la página vuelve');
  assert.match(MAIN, /document\.documentElement\.classList\.toggle\('tkx', TD\.mod === 'error' \|\| tBroken\);/);
  assert.match(MAIN, /catch \(e\) \{ TD\.mod = 'error'; tErr\(e\); syncTouch\(\); throw e; \}/);
  assert.match(coarse, /input:not\(\[type=checkbox\]\):not\(\[type=radio\]\):not\(\[type=range\]\):not\(\[type=file\]\),textarea,select\{font-size:16px\}/);
  assert.match(coarse, /#search input\{font-size:16px\}/);
  assert.match(coarse, /-webkit-user-select:none;user-select:none;-webkit-touch-callout:none/);
  assert.match(coarse, /\.tlp::after\{content:"";[^}]*pointer-events:none\}/, 'el tirador de Herramientas');
  assert.match(coarse, /@media \(hover:none\)\{\n\s*button\.blk:hover\{transform:none\}/, 'sin :hover pegado tras un toque');
  // con ratón nada de esto: todo dentro de (pointer:coarse) o (hover:none)
  const block = coarse.slice(0, coarse.indexOf('@supports'));
  for (const rule of block.split('\n').filter(l => /^[a-z#.]/i.test(l))) assert.match(rule, /^@media \((pointer:coarse|hover:none)\)/, rule);
  // el lienzo sigue igual: manipulation en reposo, none cuando touch.js manda
  assert.match(CSS, /#scene\{[^}]*touch-action:manipulation/); assert.match(CSS, /#scene\.tk\{touch-action:none\}/);
  // En Safari solo interceptamos el pellizco del mosaico, nunca el de un panel.
  assert.doesNotMatch(MAIN, /(?:^|\s)addEventListener\('gesturestart'/m);
  assert.match(MAIN, /\['gesturestart', 'gesturechange'\]\) cv\.addEventListener/);
  assert.match(CSS, /#txv-body,#tools-body,#rep \{touch-action:pan-y pinch-zoom\}/);
  assert.match(MAIN, /root\.classList\.toggle\('pz', z\)/); assert.match(MAIN, /window\.visualViewport\?\.addEventListener\('resize', pz\); pz\(\);/);
  assert.match(MAIN, /if \(navigator\.maxTouchPoints > 0 && coarse\.matches\) \{\n\s*const root = document\.documentElement, pz = /, 'solo en pantallas táctiles');
});

test('«Copiar diagnóstico»: la línea Page dice dónde fue el último toque fuera del lienzo y qué decidió cada gesto', () => {
  assert.match(MAIN, /const PG = \{ start: 0, at: '', dec: '', gs: 0, pz: 0, mods: \{\}, sheet: \{\}, pull: \{\} \};/);
  assert.match(MAIN, /const pgLog = k => \(d, name\) => \{ PG\.dec = `\$\{k\}:\$\{name \? name \+ '\.' : ''\}\$\{d\}`; PG\[k\]\[d\] = \(PG\[k\]\[d\] \|\| 0\) \+ 1; \};/);
  assert.match(read('src/diagnostics.js'), /`Page: start=\$\{PG\.start\} last=\$\{PG\.at \|\| '-'\}>\$\{PG\.dec \|\| '-'\} ta=/);
  assert.match(read('src/diagnostics.js'), /sheet=\$\{cnt\(PG\.sheet\)\} pull=\$\{cnt\(PG\.pull\)\}`/);
});
