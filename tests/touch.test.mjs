// node --test tests/touch.test.mjs — gestos táctiles del lienzo (src/touch.js y su enganche en main.js).
// Sin navegador ni red: la cuenta del gesto es pura (se le pasan los dedos y la hora); la lupa de enfrente es la
// de verdad (setZoom, panZoom, zoomOver… de scene.js, sobre un objeto con solo sus rectángulos) y los fotogramas
// de las animaciones se dan a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as TOUCH from '../src/touch.js';
import { createGesture, createTouch, SLOP, Z_DRAG, Z_MAX, SNAP, SWIPE_PX, SWIPE_MS, SWIPE_OLD, RUBBER, ANIM } from '../src/touch.js';

globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
const { Scene } = await import('../src/scene.js');
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const MAIN = read('src/main.js');

const POOL = { x: 18, y: 150, w: 354, h: 246 }, CUBE = { x: 217, y: 420, w: 148, h: 137 }, TINY = { x: 266, y: 394, w: 98, h: 91 };
// un mundo: la lupa de scene.js con dos paneles, y lo que main.js le da a touch.js
function world({ block = CUBE, still = false } = {}) {
  const scene = Object.create(Scene.prototype);
  Object.assign(scene, { zoom: null, onZoom: null, dirty: false, blockRect: block, poolBox: () => POOL });
  const calls = { step: [], entered: 0, set: 0 };
  let frames = [];
  const near = (R, x, y, m) => x >= R.x - m && x <= R.x + R.w + m && y >= R.y - m && y <= R.y + R.h + m;
  const env = {
    panel: (x, y) => { const w = scene.panelAt(x, y) || ['block', 'pool'].find(w => near(scene.zoomRect(w), x, y, 16)); return w && scene.canZoom(w) ? w : null; },
    onBlock: (x, y) => scene.zoom?.which !== 'block' && near(block, x, y, 8),
    zoom: () => scene.zoom,
    set: (w, z, ax, ay) => { calls.set++; if (scene.zoom && scene.zoom.which !== w) scene.setZoom(null); scene.setZoom(w, z, ax, ay); },
    pan: (dx, dy, soft) => { scene.panZoom(dx, dy, soft); return scene.zoomOver(); },
    step: d => calls.step.push(d), still: () => still, frame: fn => frames.push(fn),
    entered: () => calls.entered++,
  };
  const g = createGesture(env);
  const w = {
    g, scene, calls, env,
    get z() { return scene.zoom ? scene.zoom.z : 1; },
    // un fotograma a la hora t · fotogramas cada 16 ms hasta que no quede animación (o pasen ms)
    frame(t) { const f = frames; frames = []; for (const fn of f) fn(t); return f.length; },
    play(t, ms = 3000) { const end = t + ms; while (t <= end && w.frame(t)) t += 16; return t; },
    // el punto de la escena que hay bajo (x, y) de la pantalla, con la lupa puesta
    under(x, y) { const Z = scene.zoom, R = scene.zoomRect(Z.which); return [Z.cx + (x - R.x - R.w / 2) / Z.z, Z.cy + (y - R.y - R.h / 2) / Z.z]; },
    // un dedo de a hasta b en `ms`, con un touchmove cada 8 ms y los fotogramas a su hora; suelta si up
    drag(a, b, t, ms, { up = true, steps = Math.max(2, Math.round(ms / 8)) } = {}) {
      g.start([{ x: a[0], y: a[1] }], t);
      const r = [];
      for (let i = 1; i <= steps; i++) { const k = i / steps, tt = t + ms * k; r.push(g.move([{ x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k }], tt)); w.frame(tt); }
      return up ? g.end([], t + ms) : r;
    },
    tap(x, y, t, ms = 60) { g.start([{ x, y }], t); return g.end([], t + ms); },
  };
  return w;
}
const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} ≉ ${b}`);

test('toque: un dedo que no se mueve no es nuestro, y su clic no espera a nada (no hay doble toque)', () => {
  const w = world(), { g } = w;
  g.start([{ x: 100, y: 250 }], 1000);
  assert.equal(g.state, 'wait');
  assert.equal(g.move([{ x: 103, y: 254 }], 1020), false, 'tiembla 5 px: no se le quita nada al navegador');
  assert.equal(g.end([], 1080), 'tap');
  assert.equal(g.state, 'idle'); assert.equal(w.scene.zoom, null); assert.equal(w.calls.set, 0);
  // nada que retrase el clic: ni la cuenta lo ofrece ni el archivo lleva plazos de doble toque
  assert.equal(g.tapWait, undefined);
  for (const k of ['DTAP_MS', 'DTAP_PX', 'Z_TAP', 'TAP_MS']) assert.ok(!(k in TOUCH), k);
  // dos toques seguidos en el mismo sitio: dos toques, sin lupa ni animación (con lupa puesta, tampoco la quitan)
  assert.equal(w.tap(120, 300, 2000), 'tap'); g.start([{ x: 124, y: 303 }], 2150); assert.equal(g.end([], 2200), 'tap');
  assert.equal(w.scene.zoom, null); assert.equal(g.busy, false); assert.equal(w.calls.set, 0); assert.equal(w.calls.entered, 0);
  w.scene.setZoom('pool', 3, 200, 280);
  assert.equal(w.tap(120, 300, 2500), 'tap'); assert.equal(w.tap(120, 300, 2650), 'tap'); assert.equal(w.z, 3); assert.equal(g.busy, false);
  w.scene.setZoom(null);
  // un toque largo sigue siendo un toque (el navegador decide si hay clic)
  g.start([{ x: 100, y: 250 }], 5000); assert.equal(g.end([], 5900), 'tap');
  // fuera de los paneles: ni gesto ni nada
  g.start([{ x: 60, y: 60 }], 3000); assert.equal(g.state, 'dead');
  assert.equal(g.move([{ x: 60, y: 120 }], 3050), false); assert.equal(g.end([], 3100), null);
  // el cubo demasiado pequeño para la lupa: igual
  const s = world({ block: TINY });
  assert.equal(s.tap(300, 430, 1000), 'tap'); assert.equal(s.scene.zoom, null);
});

test('arrastrar sin lupa: pasado el umbral entra a 2× donde está el dedo y el mosaico lo sigue', () => {
  const w = world(), { g, scene } = w;
  g.start([{ x: 200, y: 280 }], 1000);
  assert.equal(g.move([{ x: 200 + SLOP - 2, y: 280 }], 1010), false); assert.equal(g.state, 'wait');
  assert.equal(g.move([{ x: 200 + SLOP + 2, y: 280 }], 1020), true, 'desde aquí el gesto es nuestro');
  assert.equal(g.state, 'pan'); assert.equal(g.which, 'pool'); assert.equal(w.calls.entered, 1);
  assert.equal(scene.zoom, null, 'la entrada es animada: empieza en el siguiente fotograma');
  w.frame(1020); w.frame(1020 + ANIM / 2);
  assert.ok(w.z > 1.2 && w.z < Z_DRAG, String(w.z));
  w.frame(1020 + ANIM); assert.equal(w.z, Z_DRAG); assert.equal(g.busy, false);
  // ya con la lupa: lo que hay bajo el dedo se queda bajo el dedo
  const [sx, sy] = w.under(210, 280);
  for (let i = 1; i <= 10; i++) g.move([{ x: 210 - i * 6, y: 280 + i * 3 }], 1300 + i * 16);
  const [ex, ey] = w.under(150, 310);
  close(ex, sx, 1e-6); close(ey, sy, 1e-6);
  assert.equal(g.end([], 2000), 'drag', 'y ese final no es un clic');
  assert.equal(w.z, Z_DRAG);
  // mientras entra, el punto fijo es el dedo: no hay salto
  const v = world(); v.g.start([{ x: 100, y: 200 }], 0); v.g.move([{ x: 100, y: 215 }], 10);
  v.frame(10); v.frame(60); const a = v.under(100, 215); v.frame(120); const b = v.under(100, 215); v.frame(10 + ANIM);
  close(a[0], b[0], 1e-6); close(a[1], b[1], 1e-6); close(v.under(100, 215)[1], a[1], 1e-6);
  // con «reducir movimiento»: de golpe, sin fotogramas
  const s = world({ still: true }); s.g.start([{ x: 200, y: 280 }], 0); s.g.move([{ x: 200, y: 300 }], 10);
  assert.equal(s.z, Z_DRAG); assert.equal(s.g.busy, false);
});

test('arrastrar con la lupa ya puesta: mueve desde el primer px pasado el umbral, sin volver a entrar', () => {
  const w = world(), { g, scene } = w;
  scene.setZoom('pool', 4, 195, 270);
  const [sx] = w.under(195, 270);
  g.start([{ x: 195, y: 270 }], 0); g.move([{ x: 195 + SLOP + 1, y: 270 }], 10); g.move([{ x: 195 + SLOP + 41, y: 270 }], 30);
  assert.equal(w.calls.entered, 0); assert.equal(w.z, 4);
  close(w.under(195 + 40, 270)[0], sx, 1e-6, 'el mosaico va con el dedo: 40 px (lo de antes del umbral no cuenta, sin salto)');
  g.end([], 500);
  // arrastrar en el otro panel cambia la lupa de panel
  g.start([{ x: 290, y: 480 }], 1000); g.move([{ x: 290, y: 500 }], 1010); w.play(1010);
  assert.equal(scene.zoom.which, 'block'); assert.equal(w.z, Z_DRAG);
});

test('inercia: al soltar en marcha sigue, cada vez más despacio, y se para dentro de sus bordes', () => {
  const w = world(), { g, scene } = w;
  scene.setZoom('pool', 4, 195, 270);
  const c0 = scene.zoom.cx;
  assert.equal(w.drag([195, 270], [135, 270], 0, 80), 'drag');      // 0,75 px/ms hacia la izquierda
  assert.equal(g.busy, true);
  const c1 = scene.zoom.cx; assert.ok(c1 > c0, 'el dedo fue a la izquierda: se ve más a la derecha');
  const steps = []; let t = 80, prev = c1;
  while (w.frame(t)) { steps.push(scene.zoom.cx - prev); prev = scene.zoom.cx; t += 16; assert.ok(t < 5000, 'la inercia se acaba'); }
  assert.equal(g.busy, false);
  assert.ok(steps[1] > 0 && steps.slice(2).every((s, i) => s <= steps[i + 1] + 1e-9), 'cada fotograma avanza menos que el anterior');
  const glide = (prev - c1) * 4;
  assert.ok(glide > 60 && glide < 400, `se desliza ${glide} px`);
  assert.deepEqual(scene.zoomOver(), { x: 0, y: 0 });
  // el dedo se paró antes de levantarse: nada de inercia
  g.start([{ x: 195, y: 270 }], 6000); g.move([{ x: 150, y: 270 }], 6040); g.move([{ x: 120, y: 270 }], 6080);
  assert.equal(g.end([], 6300), 'drag'); assert.equal(g.busy, false);
  // un dedo que toca para lo que se movía solo
  w.drag([195, 270], [255, 270], 7000, 80); assert.equal(g.busy, true);
  w.frame(7096); const cx = scene.zoom.cx;
  g.start([{ x: 100, y: 250 }], 7110); assert.equal(g.busy, false); w.frame(7130); w.frame(7146); assert.equal(scene.zoom.cx, cx);
  g.end([], 7150);
  // con «reducir movimiento» no hay inercia
  const s = world({ still: true }); s.scene.setZoom('pool', 4, 195, 270);
  s.drag([195, 270], [135, 270], 0, 80); assert.equal(s.g.busy, false);
});

test('bordes: el mosaico cede como mucho RUBBER px, cada vez con más resistencia, y vuelve; lanzado contra el borde, igual', () => {
  const w = world(), { g, scene } = w;
  scene.setZoom('pool', 2, POOL.x, POOL.y);              // arriba a la izquierda: ya en el borde
  g.start([{ x: 100, y: 250 }], 0); g.move([{ x: 100 + SLOP + 1, y: 250 }], 10);
  let prev = 0;
  for (let i = 1; i <= 60; i++) {
    g.move([{ x: 100 + SLOP + 1 + i * 5, y: 250 }], 10 + i * 16);
    const o = scene.zoomOver().x;
    assert.ok(o > prev - 1e-9 && o <= RUBBER && o - prev <= 5 + 1e-9, `i=${i}: ${o}`);
    if (i > 6) assert.ok(o - prev < 4, 'ya con resistencia');
    prev = o;
  }
  assert.ok(prev > RUBBER * 0.6 && prev < RUBBER, String(prev));
  assert.equal(scene.zoomOver().y, 0);
  // de vuelta hacia dentro no hay resistencia
  g.move([{ x: 100 + SLOP + 301 - 10, y: 250 }], 1100); close(scene.zoomOver().x, prev - 10, 1e-6);
  assert.equal(g.end([], 1500), 'drag'); assert.equal(g.busy, true, 'vuelve solo');
  w.play(1500); assert.deepEqual(scene.zoomOver(), { x: 0, y: 0 }); assert.equal(g.busy, false);
  // lanzado contra el borde: nunca pasa de RUBBER y acaba justo en el borde
  scene.setZoom(null); scene.setZoom('pool', 3, 195, 270);
  w.drag([120, 270], [330, 300], 2000, 70);              // 3 px/ms hacia la derecha: sobra para llegar al borde izquierdo
  let max = 0, t = 2070; while (w.frame(t)) { const o = scene.zoomOver(); max = Math.max(max, Math.abs(o.x), Math.abs(o.y)); t += 16; assert.ok(t < 8000); }
  assert.ok(max > 2 && max <= RUBBER + 1e-9, `rebote de ${max} px`);
  assert.deepEqual(scene.zoomOver(), { x: 0, y: 0 });
  close(scene.zoom.cx, POOL.x + POOL.w / 6, 1e-6, 'parado en el borde izquierdo');
  // sin movimiento: al soltar pasado el borde, vuelve de golpe
  const s = world({ still: true }); s.scene.setZoom('pool', 2, POOL.x, POOL.y);
  s.g.start([{ x: 100, y: 250 }], 0); s.g.move([{ x: 140, y: 250 }], 10); s.g.move([{ x: 170, y: 250 }], 20);
  assert.ok(s.scene.zoomOver().x > 5); s.g.end([], 400); assert.deepEqual(s.scene.zoomOver(), { x: 0, y: 0 });
});

test('deslizar entre bloques frente a arrastrar: solo un gesto rápido, largo y horizontal que empieza en el cubo pasa de bloque', () => {
  const cx = CUBE.x + 110, cy = CUBE.y + 70;
  // rápido y horizontal sobre el cubo: bloque anterior / siguiente, y el cubo no se amplía
  let w = world();
  assert.equal(w.drag([cx, cy], [cx - 90, cy + 6], 0, 120), 'swipe'); assert.deepEqual(w.calls.step, [-1]);
  assert.equal(w.drag([cx - 80, cy], [cx + 10, cy - 8], 1000, 150), 'swipe'); assert.deepEqual(w.calls.step, [-1, 1]);
  assert.equal(w.scene.zoom, null); assert.equal(w.calls.set, 0); assert.equal(w.calls.entered, 0);
  // el dedo esperó antes de echar a andar: sigue siendo deslizar (el plazo cuenta desde que se mueve)
  w.g.start([{ x: cx, y: cy }], 2000); w.g.move([{ x: cx - 1, y: cy }], 2600);
  for (let i = 1; i <= 10; i++) w.g.move([{ x: cx - i * 9, y: cy }], 2600 + i * 12);
  assert.equal(w.g.state, 'hold'); assert.equal(w.g.end([], 2730), 'swipe'); assert.deepEqual(w.calls.step, [-1, 1, -1]);
  // corto: ni desliza ni amplía (y no es un clic)
  assert.equal(w.drag([cx, cy], [cx - SWIPE_PX + 10, cy], 3000, 100), 'drag'); assert.equal(w.calls.step.length, 3); assert.equal(w.scene.zoom, null);
  // despacio en horizontal: a los 100 ms ya se ve que es un arrastre → lupa en el cubo
  w = world();
  const r = w.drag([cx, cy], [cx - 60, cy], 0, 600, { up: false });
  assert.equal(w.g.state, 'pan'); assert.ok(!r[0] && r.slice(12).every(Boolean)); assert.equal(w.scene.zoom.which, 'block'); assert.equal(w.calls.entered, 1);
  assert.equal(w.g.end([], 700), 'drag'); assert.deepEqual(w.calls.step, []);
  // rápido y largo, pero el dedo sigue puesto pasado el plazo: arrastre
  w = world();
  w.drag([cx, cy], [cx - 80, cy], 0, 100, { up: false }); assert.equal(w.g.state, 'hold'); assert.equal(w.scene.zoom, null);
  w.g.move([{ x: cx - 84, y: cy }], 110 + SWIPE_MS); assert.equal(w.g.state, 'pan');
  w.play(110 + SWIPE_MS); assert.equal(w.scene.zoom.which, 'block');
  assert.equal(w.g.end([], 2000), 'drag'); assert.deepEqual(w.calls.step, []);
  // …o se queda quieto y se levanta tarde: nada
  w = world();
  w.drag([cx, cy], [cx - 80, cy], 0, 100, { up: false });
  assert.equal(w.g.end([], 100 + SWIPE_MS + 50), 'drag'); assert.deepEqual(w.calls.step, []); assert.equal(w.scene.zoom, null);
  // en diagonal o en vertical: arrastre desde el umbral
  w = world();
  w.g.start([{ x: cx, y: cy }], 0); w.g.move([{ x: cx - 9, y: cy + 7 }], 10); assert.equal(w.g.state, 'pan');
  w.g.end([], 60); assert.deepEqual(w.calls.step, []);
  // empieza horizontal y se tuerce: arrastre
  w = world();
  w.g.start([{ x: cx, y: cy }], 0); w.g.move([{ x: cx - 20, y: cy }], 20); assert.equal(w.g.state, 'hold');
  w.g.move([{ x: cx - 30, y: cy + 25 }], 40); assert.equal(w.g.state, 'pan'); w.g.end([], 80); assert.deepEqual(w.calls.step, []);
  // en el mempool, por rápido y horizontal que sea: arrastre, nunca cambia de bloque
  w = world();
  assert.equal(w.drag([300, 280], [200, 282], 0, 100), 'drag'); assert.deepEqual(w.calls.step, []); w.play(100); assert.equal(w.scene.zoom.which, 'pool');
  // con la lupa en el mempool, deslizar sobre el cubo sigue pasando de bloque
  assert.equal(w.drag([cx, cy], [cx - 90, cy], 5000, 120), 'swipe'); assert.deepEqual(w.calls.step, [-1]); assert.equal(w.scene.zoom.which, 'pool');
  // con la lupa en el cubo no se desliza: se mueve
  w = world(); w.scene.setZoom('block', 3, cx, cy);
  assert.equal(w.drag([cx, cy], [cx - 90, cy], 0, 120), 'drag'); assert.deepEqual(w.calls.step, []);
  // un cubo demasiado pequeño para la lupa: solo desliza, con la regla de siempre (700 ms desde que se posa el dedo)
  w = world({ block: TINY });
  const tx = TINY.x + 80, ty = TINY.y + 40;
  assert.equal(w.drag([tx, ty], [tx - 70, ty + 5], 0, 500), 'swipe'); assert.deepEqual(w.calls.step, [-1]);
  assert.equal(w.drag([tx, ty], [tx - 70, ty + 5], 2000, SWIPE_OLD + 50), 'drag'); assert.equal(w.calls.step.length, 1);
  assert.equal(w.drag([tx, ty], [tx - 20, ty + 60], 4000, 200), 'drag'); assert.equal(w.calls.step.length, 1);
  assert.equal(w.scene.zoom, null); assert.equal(w.calls.set, 0);
});

test('tocar y, enseguida, arrastrar o pellizcar: el toque fue un toque y lo siguiente es lo que es', () => {
  const w = world(), { g, scene } = w;
  assert.equal(w.tap(120, 300, 1000), 'tap'); g.start([{ x: 120, y: 300 }], 1160); g.move([{ x: 120, y: 330 }], 1200);
  assert.equal(g.state, 'pan'); assert.equal(g.end([], 1600), 'drag'); w.play(1600); assert.equal(w.z, Z_DRAG);
  scene.setZoom(null);
  assert.equal(w.tap(120, 300, 3000), 'tap'); g.start([{ x: 250, y: 200 }, { x: 330, y: 200 }], 3100); assert.equal(g.state, 'pinch');
  assert.equal(g.end([], 3200), 'pinch'); w.play(3200); assert.equal(scene.zoom, null);
});

test('pellizco: amplía alrededor del centro de los dedos, lo arrastra con ellos y al soltar casi sin lupa vuelve a 1×', () => {
  const w = world(), { g, scene } = w;
  const two = (cx, cy, d) => [{ x: cx - d / 2, y: cy }, { x: cx + d / 2, y: cy }];
  g.start([{ x: 170, y: 280 }], 0); g.start(two(200, 280, 60), 20);
  assert.equal(g.state, 'pinch'); assert.equal(g.which, 'pool');
  for (let i = 1; i <= 10; i++) assert.equal(g.move(two(200, 280, 60 + i * 12), 20 + i * 16), true);
  close(w.z, 3, 1e-9, 'los dedos al triple de separación: 3×'); assert.equal(w.calls.entered, 1);
  let u = w.under(200, 280); close(u[0], 200, 1e-6, 'el centro no se mueve'); close(u[1], 280, 1e-6);
  // los dos dedos se desplazan juntos: el mosaico va con ellos
  for (let i = 1; i <= 5; i++) g.move(two(200 + i * 6, 280 - i * 4, 180), 200 + i * 16);
  u = w.under(230, 260); close(u[0], 200, 1e-6); close(u[1], 280, 1e-6); close(w.z, 3, 1e-9);
  // se levanta un dedo: el otro sigue arrastrando, sin salto
  assert.equal(g.end([{ x: 320, y: 260 }], 300), 'pinch'); assert.equal(g.state, 'pan');
  const a = w.under(320, 260); g.move([{ x: 300, y: 250 }], 320); const b = w.under(300, 250);
  close(a[0], b[0], 1e-6); close(a[1], b[1], 1e-6);
  assert.equal(g.end([], 340), 'pinch'); assert.equal(g.busy, false, 'tras un pellizco no hay inercia');
  // tope: 12×
  g.start(two(200, 280, 30), 1000); for (let i = 1; i <= 40; i++) g.move(two(200, 280, 30 + i * 20), 1000 + i * 16);
  assert.equal(w.z, Z_MAX); g.end([], 2000);
  // cerrar los dedos: baja; soltar por debajo de 1,05× la quita (animado); por debajo de 1,02× ya se quitó sola
  g.start(two(200, 280, 300), 3000); g.move(two(200, 280, 300 * 1.04 / Z_MAX), 3050);
  close(w.z, 1.04, 1e-9); assert.ok(w.z < SNAP);
  assert.equal(g.end([], 3100), 'pinch'); assert.equal(g.busy, true); w.play(3100); assert.equal(scene.zoom, null);
  scene.setZoom('pool', 2, 200, 280);
  g.start(two(200, 280, 200), 5000); g.move(two(200, 280, 90), 5050); assert.equal(scene.zoom, null);
  g.move(two(200, 280, 60), 5100); assert.equal(scene.zoom, null, 'seguir cerrando no hace nada raro');
  g.move(two(200, 280, 160), 5150); assert.ok(w.z > 1.3, 'y al abrir vuelve a entrar');
  g.end([], 5200); w.play(5200);
  // dedos casi juntos: su distancia no baja de 24 px (un temblor no dispara el aumento)
  scene.setZoom(null);
  g.start(two(200, 280, 2), 7000); g.move(two(200, 280, 30), 7020); assert.ok(w.z <= 1.25 + 1e-9, String(w.z)); g.end([], 7100); w.play(7100);
  // pellizco fuera de todo panel: nada
  scene.setZoom(null);
  g.start([{ x: 40, y: 40 }, { x: 90, y: 60 }], 9000); assert.equal(g.state, 'dead'); g.move([{ x: 20, y: 30 }, { x: 150, y: 90 }], 9050);
  assert.equal(scene.zoom, null); assert.equal(g.end([], 9100), 'drag', 'pero tampoco es un clic');
});

test('robustez: la lupa que se quita sola corta el gesto, touchcancel lo cierra y un gesto sin final no estorba al siguiente', () => {
  const w = world(), { g, scene } = w;
  // llega un bloque a medio arrastre: main.js quita la lupa; el dedo ya no la vuelve a poner
  w.drag([200, 280], [150, 300], 0, 100, { up: false }); w.play(100); assert.equal(w.z, Z_DRAG);
  scene.setZoom(null);
  assert.equal(g.move([{ x: 140, y: 310 }], 400), true); assert.equal(g.state, 'dead');
  g.move([{ x: 100, y: 330 }], 450); assert.equal(scene.zoom, null);
  assert.equal(g.end([], 500), 'drag'); assert.equal(g.state, 'idle');
  // …ni la animación de entrada a medias
  w.drag([200, 280], [190, 300], 1000, 40, { up: false }); w.frame(1050); assert.ok(scene.zoom);
  scene.setZoom(null); w.frame(1066); w.frame(1082); assert.equal(scene.zoom, null); assert.equal(g.busy, false);
  g.end([], 1100);
  // touchcancel a medio pellizco casi cerrado: vuelve a 1×
  scene.setZoom('pool', 1.04, 200, 280);
  g.start([{ x: 150, y: 280 }, { x: 250, y: 280 }], 2000); g.cancel(); assert.equal(g.state, 'idle'); w.play(2000); assert.equal(scene.zoom, null);
  // touchcancel pasado el borde: vuelve
  scene.setZoom('pool', 2, POOL.x, POOL.y);
  g.start([{ x: 100, y: 250 }], 3000); g.move([{ x: 130, y: 250 }], 3010); g.move([{ x: 170, y: 250 }], 3020); assert.ok(scene.zoomOver().x > 5);
  g.cancel(); w.play(3020); assert.deepEqual(scene.zoomOver(), { x: 0, y: 0 });
  // un gesto que se quedó sin su touchend: el siguiente dedo empieza limpio
  g.start([{ x: 100, y: 250 }], 4000); g.move([{ x: 160, y: 250 }], 4020); assert.equal(g.state, 'pan');
  g.start([{ x: 300, y: 300 }], 9000); assert.equal(g.state, 'wait'); assert.equal(g.end([], 9050), 'tap');
});

// ---------- los eventos ----------
// Como Safari en iPhone: la lista de dedos se lee por índice (y .item); no tiene por qué ser iterable
function touchList(arr) {
  const l = { length: arr.length, item: i => arr[i] ?? null };
  arr.forEach((t, i) => { l[i] = t; });
  return l;
}
function bound({ first = null, env = {} } = {}) {
  const w = world({ still: true }), cv = { id: 'scene' }, other = {};
  let moved = 0;
  const T = createTouch({ ...w.env, ...env, cv, xy: t => [t.clientX, t.clientY - 100], moved: () => moved++, first: first && first(cv), now: () => 0 });
  let clock = 1000;
  // lo que hace el oyente de main.js: handle(ev) → ¿preventDefault?
  const ev = (type, pts, { target = cv, t = (clock += 16) } = {}) => {
    const touches = touchList(pts.map(([x, y, tg = cv]) => ({ target: tg, clientX: x, clientY: y })));
    const e = { type, target, touches, timeStamp: t, cancelable: true, prevented: false, preventDefault() { this.prevented = true; } };
    if (T.handle(e) && e.cancelable) e.preventDefault();
    return e;
  };
  return { ...w, g: T.g, T, cv, other, ev, get moved() { return moved; }, get z() { return w.z; } };
}

test('fingers: la lista de dedos se lee por índice (en iPhone no tiene por qué ser iterable); solo los del lienzo, y con cifras', () => {
  const cv = {}, xy = t => [t.clientX, t.clientY];
  const l = touchList([{ target: cv, clientX: 1, clientY: 2 }, { target: {}, clientX: 3, clientY: 4 }, { target: cv, clientX: NaN, clientY: 5 }, { target: cv, clientX: 6, clientY: 7 }]);
  assert.equal(typeof l[Symbol.iterator], 'undefined');
  assert.deepEqual(TOUCH.fingers(l, cv, xy), [{ x: 1, y: 2 }, { x: 6, y: 7 }]);
  const onlyItem = { length: 1, item: () => ({ target: cv, clientX: 9, clientY: 9 }) };      // (solo .item)
  assert.deepEqual(TOUCH.fingers(onlyItem, cv, xy), [{ x: 9, y: 9 }]);
  assert.deepEqual(TOUCH.fingers(null, cv, xy), []); assert.deepEqual(TOUCH.fingers(undefined, cv, xy), []);
  assert.doesNotMatch(read('src/touch.js'), /for \(const \w+ of ev\.(touches|changedTouches|targetTouches)\)|\[\.\.\.ev\.touches\]/, 'ni for…of ni … sobre una TouchList');
});

test('oyentes: al navegador solo se le quita lo que es nuestro; un toque conserva su clic y un arrastre no lo deja', () => {
  const b = bound();
  // toque: nada se toca, el clic llega
  assert.equal(b.ev('touchstart', [[200, 380]]).prevented, false);
  assert.equal(b.ev('touchmove', [[202, 381]]).prevented, false);
  assert.equal(b.ev('touchend', []).prevented, false); assert.equal(b.moved, 0); assert.equal(b.T.last, 'tap');
  // arrastre (las coordenadas pasan por xy: y − 100)
  b.ev('touchstart', [[200, 380]], { t: 5000 });
  assert.equal(b.ev('touchmove', [[200, 400]]).prevented, true);
  assert.equal(b.scene.zoom.which, 'pool'); assert.equal(b.z, Z_DRAG);
  const e = b.ev('touchend', []); assert.equal(e.prevented, true); assert.equal(b.moved, 1); assert.equal(b.T.last, 'drag');
  // dos dedos: desde el touchstart
  assert.equal(b.ev('touchstart', [[150, 380], [250, 380]]).prevented, true);
  b.ev('touchmove', [[100, 380], [300, 380]]); assert.equal(b.z, Z_DRAG * 2);
  assert.equal(b.ev('touchend', []).prevented, true); assert.equal(b.moved, 2); assert.equal(b.T.last, 'pinch');
  // un dedo posado fuera del lienzo (la cabecera) no cuenta: con otro en el lienzo, es un arrastre, no un pellizco
  b.scene.setZoom(null);
  b.ev('touchstart', [[60, 30, b.other], [200, 380]]); assert.equal(b.g.state, 'wait');
  b.ev('touchmove', [[60, 90, b.other], [200, 410]]); assert.equal(b.g.state, 'pan'); b.ev('touchend', [[60, 90, b.other]]); assert.equal(b.g.state, 'idle');
  // touchcancel y el gesto de Safari (gesturestart/change): solo si el pellizco es nuestro
  b.ev('touchstart', [[200, 380]]); b.T.handle({ type: 'touchcancel' }); assert.equal(b.g.state, 'idle'); assert.equal(b.T.last, 'cancel');
  assert.equal(b.T.handle({ type: 'gesturestart' }), false, 'sin pellizco nuestro, el de la página sigue');
  b.ev('touchstart', [[150, 380], [250, 380]]); assert.equal(b.T.handle({ type: 'gesturestart' }), true); assert.equal(b.T.handle({ type: 'gesturechange' }), true);
  b.ev('touchend', []); b.scene.setZoom(null);
  // una hora de evento en otra escala (Safari antiguo: ms desde 1970) no rompe nada: se usa la de ahora
  b.ev('touchstart', [[200, 380]], { t: 1.7e12 }); assert.equal(b.ev('touchend', [], { t: 1.7e12 + 50 }).prevented, false); assert.equal(b.g.state, 'idle');
});

test('oyentes: lo que no es de la lupa se queda en el navegador (página ampliada, fuera de los paneles, cubo pequeño)', () => {
  // la página ampliada con dos dedos (o en modo pantalla): main.js no da panel → ni un dedo ni dos se le quitan
  const b = bound({ env: { panel: () => null, onBlock: () => false } });
  assert.equal(b.ev('touchstart', [[200, 380]]).prevented, false); assert.equal(b.g.state, 'dead');
  for (let i = 1; i <= 6; i++) assert.equal(b.ev('touchmove', [[200 - i * 15, 380 + i * 10]]).prevented, false, 'arrastre: lo mueve el navegador');
  assert.equal(b.ev('touchend', []).prevented, false); assert.equal(b.T.last, 'dead'); assert.equal(b.scene.zoom, null);
  assert.equal(b.ev('touchstart', [[150, 380], [250, 380]]).prevented, false, 'pellizco: lo amplía el navegador');
  assert.equal(b.ev('touchmove', [[100, 380], [300, 380]]).prevented, false); assert.equal(b.T.handle({ type: 'gesturestart' }), false);
  b.ev('touchend', []); assert.equal(b.scene.zoom, null);
  // pero un gesto que fue nuestro y se queda sin lupa a medias (llega un bloque) sigue siéndolo hasta soltar
  const c = bound();
  c.ev('touchstart', [[200, 380]]); assert.equal(c.ev('touchmove', [[200, 410]]).prevented, true);
  c.scene.setZoom(null); assert.equal(c.ev('touchmove', [[200, 430]]).prevented, true); assert.equal(c.g.state, 'dead');
  assert.equal(c.ev('touchend', []).prevented, true);
});

test('oyentes: el toque que trajo el archivo sigue desde donde empezó (si fue en el lienzo)', () => {
  let b = bound({ first: cv => ({ target: cv, touches: touchList([{ target: cv, clientX: 200, clientY: 380 }]), timeStamp: 900 }) });
  assert.equal(b.g.state, 'wait');
  assert.equal(b.ev('touchmove', [[200, 420]]).prevented, true); assert.equal(b.z, Z_DRAG);
  b = bound({ first: () => ({ target: {}, touches: touchList([{ target: {}, clientX: 200, clientY: 30 }]), timeStamp: 900 }) });
  assert.equal(b.g.state, 'idle');
});

test('pellizcar en cualquier parte de la escena: un dedo sobre un rótulo (el nombre de la mempool, «Informe») cuenta como del lienzo', () => {
  const label = { id: 'plabel' }, xy = t => [t.clientX, t.clientY];
  // fingers acepta, en vez del lienzo, un «¿es de la escena?»
  const on = e => e === 'cv' || e === label;
  assert.deepEqual(TOUCH.fingers(touchList([{ target: 'cv', clientX: 1, clientY: 2 }, { target: label, clientX: 3, clientY: 4 }, { target: {}, clientX: 5, clientY: 6 }]), on, xy), [{ x: 1, y: 2 }, { x: 3, y: 4 }]);
  // con `over` (lo que main.js le da: ¿está dentro de .plabel o #note?), dos dedos, uno en el rótulo → pellizco y lupa
  const b = bound({ env: { over: e => e === label } });
  assert.equal(b.ev('touchstart', [[150, 380], [250, 380, label]], { target: label }).prevented, true);
  b.ev('touchmove', [[100, 380], [300, 380, label]], { target: label }); assert.equal(b.z, 2, 'los dedos se separan el doble: ×2');
  assert.equal(b.scene.zoom.which, 'pool');
  assert.equal(b.ev('touchend', [], { target: label }).prevented, true); assert.equal(b.T.last, 'pinch');
  // y un toque en el rótulo sigue siendo un toque (su botón se pulsa)
  b.scene.setZoom(null);
  assert.equal(b.ev('touchstart', [[200, 380, label]], { target: label }).prevented, false);
  assert.equal(b.ev('touchend', [], { target: label }).prevented, false); assert.equal(b.T.last, 'tap');
  // sin `over` (antes): el dedo del rótulo no contaba → no había pellizco
  const c = bound();
  c.ev('touchstart', [[150, 380], [250, 380, label]], { target: label }); c.ev('touchmove', [[100, 380], [300, 380, label]], { target: label });
  assert.notEqual(c.T.last, 'pinch'); c.ev('touchend', [], { target: label }); assert.notEqual(c.T.last, 'pinch');
});

// ---------- el enganche ----------
test('main.js: los oyentes del lienzo, desde el arranque; touch.js al abrir en un aparato táctil (o con el primer toque); nunca bloqueada', () => {
  assert.equal((MAIN.match(/import\('\.\/touch\.js'\)/g) || []).length, 1);
  assert.match(MAIN, /try \{ const m = await import\('\.\/touch\.js'\); tmod = m\.createTouch\(\{ \.\.\.env, first: tFirst \}\); TD\.mod = 'ok'; syncTouch\(\); \}/);
  assert.match(MAIN, /catch \(e\) \{ TD\.mod = 'error'; tErr\(e\); syncTouch\(\); throw e; \}/, 'si no llega, queda dicho (y el siguiente toque lo vuelve a pedir)');
  // Safari en iPhone decide al posarse el dedo según los oyentes que haya entonces: se ponen al arrancar, no al llegar el archivo
  // (también en los rótulos de encima del lienzo: un dedo posado en uno de sus botones sigue siendo de la escena)
  assert.match(MAIN, /for \(const n of \[cv, \.\.\.document\.querySelectorAll\(SCENE_TOP\)\]\) \{\n\s*for \(const k of \['touchstart', 'touchmove', 'touchend'\]\) n\.addEventListener\(k, onTouch, \{ passive: false \}\);\n\s*n\.addEventListener\('touchcancel', onTouch, \{ passive: true \}\);/);
  assert.match(MAIN, /const SCENE_TOP = '\.plabel, #note';/);
  assert.match(MAIN, /over: e => !!e\?\.closest\?\.\(SCENE_TOP\),/);
  assert.doesNotMatch(read('src/touch.js'), /addEventListener/, 'touch.js no pone oyentes');
  assert.match(MAIN, /if \(!kLock && \(navigator\.maxTouchPoints > 0 \|\| 'ontouchstart' in window\)\) setTimeout\(\(\) => \{ if \(!kLock\) load\(\)\.catch\(\(\) => \{\}\); \}, 0\);/, 'con pantalla táctil, al abrir');
  assert.match(MAIN, /if \(k === 'touchstart' && !kLock\) \{ tFirst = ev; load\(\)\.catch\(\(\) => \{\}\); \}/, 'si aún no ha llegado: el toque que lo pide sigue desde donde empezó');
  // un error en un gesto no lo deja a medias: el resto es del navegador, y el lienzo le devuelve sus gestos
  assert.match(MAIN, /try \{ take = tmod\.handle\(ev\); \} catch \(e\) \{ tBroken = true; tProven = false; tErr\(e\); syncTouch\(\); return; \}/);
  assert.match(MAIN, /if \(take && ev\.cancelable\) \{ ev\.preventDefault\(\); TD\.prevented\+\+; \}/);
  // el lienzo solo se queda con los gestos cuando uno suyo ha funcionado, y no con la página ampliada ni en modo pantalla
  assert.match(MAIN, /const own = !!tmod && !tBroken && !kLock && !kiosk && !pageZoomed\(\);/);
  assert.match(MAIN, /TD\.mod = 'ok'; syncTouch\(\);/, 'en cuanto touch.js está listo, el lienzo pasa a sus gestos (en iOS el navegador se lleva el primer arrastre)');
  assert.match(MAIN, /set: \(w, z, ax, ay\) => \{ zoomSet\(w, z, ax, ay\); if \(scene\.zoom && !scene\.zoom\.quiet\) \{ tProven = true; TD\.ok\+\+; \} \},/);
  assert.match(MAIN, /if \(pageZoomed\(\)\) \{ TD\.why = 'page-zoom'; return null; \}/);
  assert.match(MAIN, /\$\('zm-1'\)\.onclick = \(\) => \{ scene\.setZoom\(null\); if \(kbd \|\| !finger\) cv\.focus\(\{ preventScroll: true \}\); \};/, 'con ratón o teclado el foco vuelve al lienzo, como siempre');
  assert.ok(!read('index.html').includes('touch.js'), 'ni precargado');
  assert.doesNotMatch(MAIN, /zTouch/);
  // un toque abre su tx al momento, como siempre (sin esperas ni doble toque); el final de un arrastre no abre nada
  assert.match(MAIN, /cv\.addEventListener\('click', ev => \{\n\s*if \(zMoved\) \{ zMoved = false; return; \}[^\n]*\n\s*const e = entAt\(ev, ev\.pointerType === 'mouse' \? 0 : 12\);\n\s*if \(e\) openTx\(e\); else unpin\(\);\n\}\);/);
  assert.match(MAIN, /moved: \(\) => \{ zMoved = true; \},/);
  assert.doesNotMatch(MAIN, /tapWait|tapOff|tapT\b|touchUi|dblclick/);
  assert.doesNotMatch(read('src/touch.js'), /tapWait|dtap|DTAP|Z_TAP|env\.hold/);
  // bloqueada o en modo pantalla no hay lupa con el dedo; el teclado y el ratón siguen por zoomBy
  assert.match(MAIN, /panel: \(x, y\) => \{\n\s*if \(kLock \|\| kiosk\) \{ TD\.why = 'kiosk'; return null; \}/);
  assert.match(MAIN, /function zoomSet\(which, z, ax, ay\) \{[^\n]*\n\s*if \(kLock \|\| kiosk\) return;\n\s*cineStop\(\);/);
  assert.match(MAIN, /zoomBy\(ev\.key === '-' \? 1 \/ 1\.5 : 1\.5,/, '+ y − como siempre');
  const css = read('style.css');
  assert.match(css, /#scene\{[^}]*touch-action:manipulation;[^}]*-webkit-touch-callout:none/, 'de entrada, los gestos del navegador (ampliar la página y moverse por ella)');
  assert.doesNotMatch(css, /#scene\{[^}]*touch-action:none/);
  assert.match(css, /#scene\.tk\{touch-action:none\}/, '…y los suyos, en cuanto touch.js está cargado y sin fallos');
  assert.match(css, /\.zm\.tch button,\.zm\.tch\.sm button\{min-width:44px;min-height:44px/, 'con el dedo, «1×» mide 44 px');
  // «+ −» a la vista en táctil, de 44 px, sin texto (solo para el lector de pantalla)
  assert.match(read('index.html'), /<div id="zc" class="zc" hidden role="group" aria-label="Lupa"><button id="zc-out" type="button" aria-label="Alejar" hidden>−<\/button><button id="zc-in" type="button" aria-label="Acercar">\+<\/button><\/div>/);
  assert.match(css, /\.zc button\{width:44px;height:44px;/);
  assert.match(MAIN, /\$\('zc-in'\)\.onclick = \(\) => \{ zoomBy\(1\.5, 'pool'\); zcWake\(\); \};/);
  assert.match(MAIN, /if \(zc\.style\.right !== x\) zc\.style\.right = x;/, 'anclados por la derecha: «+» no se mueve al aparecer «−»');
  const diagnostic = read('src/diagnostics.js');
  // el diagnóstico lleva lo del dedo y si la escena está viva (sin identificadores)
  assert.match(diagnostic, /\.\.\.diagTouch\(\),/);
  for (const k of ['Touch: mod=', 'Touch ev: start=', 'Scene: frame=']) assert.ok(diagnostic.includes('`' + k), k);
  for (const k of [' iter=', ' standalone=', ' ta=', ' prevented=', ' errs=', ' last=', ' cover=', ' vis=', ' paused=', ' lastTx=']) assert.ok(diagnostic.includes(k + '${'), k);
});


test('scene.js: el borde blando solo existe si se pide; la rueda, el teclado y el ratón siguen topando en seco', () => {
  const s = Object.create(Scene.prototype);
  Object.assign(s, { zoom: null, onZoom: null, dirty: false, blockRect: CUBE, poolBox: () => POOL });
  assert.equal(s.canZoom('pool'), true); assert.equal(s.canZoom('block'), true); assert.equal(s.canZoom(null), false);
  s.blockRect = TINY; assert.equal(s.canZoom('block'), false); s.setZoom('block', 3); assert.equal(s.zoom, null);
  s.setZoom('pool', 2, POOL.x, POOL.y);
  const cx = s.zoom.cx;
  s.panZoom(500, 500); assert.equal(s.zoom.cx, cx); assert.deepEqual(s.zoomOver(), { x: 0, y: 0 });
  s.panZoom(500, 0, 20); assert.deepEqual(s.zoomOver(), { x: 20, y: 0 }); assert.equal(s.zoom.cx, cx - 10);
  s.panZoom(-5, 0, 20); assert.deepEqual(s.zoomOver(), { x: 15, y: 0 });
  s.clampZoom(); assert.equal(s.zoom.cx, cx);
  s.panZoom(-5000, -5000, 20); assert.deepEqual(s.zoomOver(), { x: -20, y: -20 });
  s.setZoom('pool', 2.5); assert.deepEqual(s.zoomOver(), { x: 0, y: 0 }, 'cualquier otro cambio de la lupa la deja dentro');
  s.setZoom(null); assert.deepEqual(s.zoomOver(), { x: 0, y: 0 });
});

test('scene.js: con un mempool casi vacío en un móvil (vertical), la caja de la lupa mide como poco 140 px y se puede ampliar', () => {
  const box = (vertical, P, ys) => { const s = Object.create(Scene.prototype);
    Object.assign(s, { zoom: null, vertical, poolRect: P, pbox: null, blockRect: CUBE, poolArr: ys.map(q => ({ where: 'pool', vis: true, dead: false, a: 1, x: q, y: q, s: 10 })) });
    return [s.poolBox(), s.canZoom('pool')]; };
  const V = { x: 18, y: 120, w: 354, h: 300 };
  // dos filas de cuadrados abajo del todo: antes, una caja de ~30 px (sin lupa con el dedo)
  let [R, can] = box(true, V, [400, 410]);
  assert.deepEqual(R, { x: 18, y: 280, w: 354, h: 140 }); assert.equal(can, true);
  // lleno: la caja va de los cuadrados más altos al borde, como siempre
  [R, can] = box(true, V, [160, 300, 410]);
  assert.deepEqual(R, { x: 18, y: 151, w: 354, h: 269 }); assert.equal(can, true);
  // un panel de menos de 140 px: el panel entero (y si no llega a 96 px, sin lupa)
  [R, can] = box(true, { x: 18, y: 120, w: 354, h: 90 }, [200]);
  assert.deepEqual(R, { x: 18, y: 120, w: 354, h: 90 }); assert.equal(can, false);
  // en horizontal, lo de antes
  [R] = box(false, { x: 0, y: 0, w: 800, h: 300 }, [760]);
  assert.deepEqual(R, { x: 660, y: 0, w: 140, h: 300 });
});
