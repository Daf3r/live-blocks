// Gestos táctiles del lienzo: el mosaico se maneja con el dedo como un mapa. Llega con el primer toque (import()
// en main.js) o, en un aparato táctil, un momento después de abrir; con ratón o teclado este archivo no se descarga.
// El lienzo lleva `touch-action:none`: el navegador no empieza ningún gesto suyo ahí (ni desplazar ni ampliar la
// página) y todo llega aquí, por eventos touch (cada uno trae TODOS los dedos: no hay cuenta que se pueda descuadrar).
//
// Las reglas, en orden:
//  · Toque (el dedo no se mueve SLOP px): es del navegador, que manda su `click` → la vista de la tx, al momento.
//    Aquí no se toca ni se espera: abrir una tx es lo primero (por eso no hay doble toque: para acercarse están
//    arrastrar y pellizcar).
//  · Arrastrar con un dedo: con la lupa puesta, mueve lo que se ve; sin ella, entra a Z_DRAG× en el punto del dedo
//    (animado, salvo con «reducir movimiento») y ya se mueve con él. Al soltar sigue un poco por inercia; el borde
//    cede hasta RUBBER px y vuelve.
//  · Deslizar entre bloques: solo si el gesto EMPIEZA en el cubo del bloque (sin lupa en él), va casi en horizontal
//    (|dx| > SWIPE_K·|dy|), recorre SWIPE_PX y el dedo se levanta antes de SWIPE_MS desde que echó a andar. Mientras
//    eso siga siendo posible el cubo no se amplía; si el dedo se tuerce, va despacio o sigue puesto pasado ese
//    plazo, es un arrastre de los de arriba. (Un cubo demasiado pequeño para la lupa solo desliza, con la regla
//    de antes: SWIPE_OLD ms desde que se posó el dedo.)
//  · Dos dedos: pellizcar amplía o reduce alrededor del centro de los dedos y lo arrastra con ellos; soltar por
//    debajo de SNAP× vuelve a 1×. Si se levanta uno, el otro sigue arrastrando.
//
//  · createGesture(env): la cuenta, sin DOM ni reloj propio (tests/touch.test.mjs).
//  · createTouch(…): los oyentes del lienzo.
export const SLOP = 8;                                   // px antes de que un toque sea un arrastre
export const Z_DRAG = 2, Z_MAX = 12, SNAP = 1.05;
export const SWIPE_PX = 56, SWIPE_K = 2.2, SWIPE_MS = 260, SWIPE_OLD = 700;
export const RUBBER = 36;                                // px que cede el borde
export const TAU = 325, V_GO = 0.15, V_END = 0.02, V_MAX = 5;      // inercia: ms de caída · px/ms para arrancar, parar y tope
export const ANIM = 220;                                 // ms de la entrada y la salida de la lupa
const PINCH_MIN = 24, BACK = 90;                         // dedos casi juntos: su distancia no baja de aquí · ms del muelle del borde
const ease = k => 1 - (1 - k) ** 3;

// env: panel(x, y) → 'pool' | 'block' | null (el panel que se puede ampliar bajo ese punto) · onBlock(x, y) → ¿el cubo,
// sin lupa? · zoom() → { which, z } | null · set(which, z, ax, ay) (z ≤ 1,02 la quita) · pan(dx, dy, soft) → { x, y }
// (lo que queda pasado del borde) · step(±1) · still() → ¿reducir movimiento? · frame(fn) → fn(ahora) en el
// siguiente fotograma · entered() (la lupa entró con el dedo)
// Los puntos son { x, y } en px del lienzo; t, en ms.
export function createGesture(env) {
  let st = 'idle';             // idle · wait (un dedo, aún no se sabe) · hold (¿deslizar entre bloques?) · pan · pinch · dead (hasta que se levanten)
  let which = null, sw = false, moved = false, pinched = false;
  let p0 = null, t0 = 0, tm = 0, last = null, pd = 0, pc = null, gz = 1, over = { x: 0, y: 0 };
  let anim = null, sched = false, tr = [];
  const mine = () => { const Z = env.zoom(); return Z && Z.which === which ? Z : null; };
  const run = () => { if (anim && !sched) { sched = true; env.frame(tick); } };
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const gap = (a, b) => Math.max(PINCH_MIN, Math.hypot(a.x - b.x, a.y - b.y));

  function tick(now) {
    sched = false;
    const a = anim, Z = a && env.zoom();
    if (!a) return;
    if (a.k === 'zoom') {
      if (a.seen && (!Z || Z.which !== a.which)) { anim = null; return; }      // alguien la quitó (llegó un bloque): no se vuelve a poner
      a.t0 ??= now;
      const k = Math.min(1, (now - a.t0) / ANIM);
      env.set(a.which, k < 1 ? a.from * (a.to / a.from) ** ease(k) : a.to, a.x, a.y);
      a.seen ||= !!env.zoom();                           // (los primeros fotogramas de una entrada aún no llegan a 1,02×)
      if (k >= 1) anim = null;
    } else {                                             // inercia, y el borde que vuelve
      if (!Z || Z.which !== a.which) { anim = null; return; }
      const dt = Math.max(0, Math.min(40, now - (a.t ?? now))), f = Math.exp(-dt / TAU), b = 1 - Math.exp(-dt / BACK);
      a.t = now;
      const o = env.pan(a.vx * dt - over.x * b, a.vy * dt - over.y * b, RUBBER);
      a.vx = o.x ? 0 : a.vx * f; a.vy = o.y ? 0 : a.vy * f;      // contra el borde no se sigue empujando
      over = o;
      if (Math.hypot(a.vx, a.vy) < V_END && Math.abs(o.x) < 0.5 && Math.abs(o.y) < 0.5) { over = env.pan(0, 0, 0); anim = null; }
    }
    run();
  }
  function zoomTo(w, from, to, p) {
    if (env.still()) { anim = null; env.set(w, to, p.x, p.y); return; }
    anim = { k: 'zoom', which: w, from, to, x: p.x, y: p.y }; run();
  }
  // al levantar el último dedo: casi sin lupa → fuera; si no, inercia (o solo devolver el borde)
  function settle(vx = 0, vy = 0) {
    const Z = mine();
    if (anim?.k === 'zoom') return;                      // la entrada aún no ha acabado: que acabe
    if (!Z) return;
    if (Z.z < SNAP) { zoomTo(which, Z.z, 1, last || p0); return; }
    if (over.x) vx = 0; if (over.y) vy = 0;
    if (env.still() || (!vx && !vy && !over.x && !over.y)) { over = env.pan(0, 0, 0); return; }
    anim = { k: 'fling', which, vx, vy }; run();
  }
  function speed(t) {          // px/ms de los últimos 100 ms; si el dedo se paró antes de levantarse, nada
    const n = tr.length, b = tr[n - 1];
    if (n < 2 || t - b.t > 80) return [0, 0];
    let a = b; for (let i = n - 2; i >= 0 && b.t - tr[i].t <= 100; i--) a = tr[i];
    const dt = b.t - a.t; if (dt < 8) return [0, 0];
    let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt; const v = Math.hypot(vx, vy);
    if (v < V_GO) return [0, 0];
    if (v > V_MAX) { vx *= V_MAX / v; vy *= V_MAX / v; }
    return [vx, vy];
  }
  function beginPan(p, t) {
    if (!which) { st = 'dead'; return; }
    st = 'pan'; moved = true; last = p; tr = [{ t, x: p.x, y: p.y }];
    const Z = mine(), a = anim?.k === 'zoom' ? anim : null;
    if (!a) anim = null;
    // sin lupa (o saliendo de ella): entra donde está el dedo, y ya lo sigue
    if (a ? a.to <= 1 || a.which !== which : !Z) { zoomTo(which, Z ? Z.z : 1, Z_DRAG, p); env.entered?.(); }
  }
  function beginPinch(pts) {
    const a = pts[0], b = pts[1], c = mid(a, b);
    which = env.panel(c.x, c.y) || (st === 'pan' && which) || env.panel(a.x, a.y) || env.panel(b.x, b.y);
    moved = pinched = true; anim = null;
    if (!which) { st = 'dead'; return; }
    if (env.zoom()) over = env.pan(0, 0, 0);
    st = 'pinch'; pd = gap(a, b); pc = c; gz = mine()?.z || 1; last = c;
  }

  return {
    get state() { return st; },
    get which() { return which; },
    get busy() { return !!anim; },
    tick,
    start(pts, t) {
      const n = pts.length;
      if (n >= 2) { beginPinch(pts); return; }
      if (!n) return;
      const p = pts[0];                                  // un solo dedo: gesto nuevo (si el anterior se quedó sin su final, se olvida)
      if (anim?.k === 'fling') anim = null;              // el dedo para lo que seguía por inercia
      over = env.pan(0, 0, 0);
      which = env.panel(p.x, p.y); sw = !!env.onBlock(p.x, p.y);
      p0 = last = p; t0 = t; moved = pinched = false;
      st = which || sw ? 'wait' : 'dead';
    },
    // → ¿el gesto es nuestro? (quien llama se lo quita al navegador)
    move(pts, t) {
      const n = pts.length;
      if (st === 'idle' || st === 'dead' || !n) return st === 'dead' && moved;
      if (n >= 2) {
        if (st !== 'pinch') { beginPinch(pts); return true; }
        const a = pts[0], b = pts[1], d = gap(a, b), c = mid(a, b);
        if (mine()) env.pan(c.x - pc.x, c.y - pc.y, 0);
        gz = Math.max(0.85, Math.min(Z_MAX * 1.15, gz * d / pd));
        pd = d; pc = last = c;
        if (gz > 1.02) { const was = mine(); env.set(which, Math.min(Z_MAX, gz), c.x, c.y); if (!was) env.entered?.(); } else if (mine()) env.set(which, 1);
        return true;
      }
      const p = pts[0];
      if (st === 'pinch') { st = 'pan'; last = p; tr = [{ t, x: p.x, y: p.y }]; return true; }      // queda un dedo: sigue arrastrando
      const dx = p.x - p0.x, dy = p.y - p0.y;
      if (st === 'wait') {
        if (Math.hypot(dx, dy) < SLOP) return false;
        moved = true;
        if (sw && Math.abs(dx) > SWIPE_K * Math.abs(dy)) { st = 'hold'; tm = t; last = p; return true; }
        if (!which) { st = 'dead'; return true; }
        beginPan(p, t); return true;
      }
      if (st === 'hold') {
        last = p;
        if (!which) return true;                         // cubo pequeño: solo puede ser deslizar (se decide al soltar)
        const flat = Math.abs(dx) > SWIPE_K * Math.abs(dy), dt = t - tm;
        if (flat && dt <= SWIPE_MS && !(dt > 100 && Math.abs(dx) < 0.2 * dt)) return true;      // aún puede ser deslizar
        beginPan(p, t); return true;
      }
      // pan
      if (!mine() && anim?.k !== 'zoom') { st = 'dead'; return true; }      // la lupa se quitó sola (llegó un bloque): este gesto ya no mueve nada
      let mx = p.x - last.x, my = p.y - last.y;
      if (anim?.k === 'zoom') { anim.x = p.x; anim.y = p.y; }      // entrando: el punto fijo es el dedo
      // pasado el borde, cada px del dedo mueve menos (hasta RUBBER); de vuelta, todo
      if (over.x && mx * over.x > 0) mx *= (1 - Math.min(1, Math.abs(over.x) / RUBBER)) ** 2;
      if (over.y && my * over.y > 0) my *= (1 - Math.min(1, Math.abs(over.y) / RUBBER)) ** 2;
      if (mine()) over = env.pan(mx, my, RUBBER);
      last = p; tr.push({ t, x: p.x, y: p.y }); if (tr.length > 24) tr.shift();
      return true;
    },
    // pts: los dedos que quedan → 'tap' | 'swipe' | 'drag' | 'pinch' | null (todo menos 'tap' y null: sin `click`)
    end(pts, t) {
      const n = pts.length, was = st;
      if (was === 'idle') return null;
      if (n >= 2) { if (was === 'pinch') { pd = gap(pts[0], pts[1]); pc = mid(pts[0], pts[1]); } return was === 'dead' ? null : 'pinch'; }
      if (n === 1) {
        if (was === 'pinch') { st = 'pan'; last = pts[0]; tr = [{ t, x: last.x, y: last.y }]; return 'pinch'; }
        return moved ? 'drag' : null;
      }
      st = 'idle';
      if (was === 'wait') return 'tap';                  // el `click` del navegador hace el resto
      if (was === 'hold') {
        const dx = last.x - p0.x, dy = last.y - p0.y;
        if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > SWIPE_K * Math.abs(dy) && (which ? t - tm <= SWIPE_MS : t - t0 < SWIPE_OLD)) { env.step(dx < 0 ? -1 : 1); return 'swipe'; }
        return 'drag';
      }
      if (was === 'pan') { const [vx, vy] = pinched ? [0, 0] : speed(t); settle(vx, vy); return pinched ? 'pinch' : 'drag'; }
      if (was === 'pinch') { settle(); return 'pinch'; }
      return moved ? 'drag' : null;                      // dead
    },
    cancel() {                 // el sistema se quedó el gesto (una llamada, el centro de control…)
      const was = st; st = 'idle';
      if (was === 'pan' || was === 'pinch') settle();
    },
  };
}

// cv: el lienzo · xy(touch) → [x, y] en px del lienzo · moved(): hubo arrastre (el `click` que pudiera llegar no abre nada)
// first: el touchstart que trajo este archivo (el gesto sigue desde donde empezó) · lo demás, el env de createGesture
export function createTouch({ cv, xy, moved, first = null, now = () => performance.now(), ...env }) {
  const g = createGesture({ frame: fn => requestAnimationFrame(fn), ...env });
  // la hora del evento (la del toque, no la de cuando se atiende); si el navegador la da en otra escala, la de ahora
  const at = ev => (ev.timeStamp > 0 && ev.timeStamp < 1e11 ? ev.timeStamp : now());
  const pts = ev => { const out = []; for (const t of ev.touches) if (t.target === cv) { const [x, y] = xy(t); out.push({ x, y }); } return out; };
  const stop = ev => { if (ev.cancelable) ev.preventDefault(); };
  const opt = { passive: false };
  cv.addEventListener('touchstart', ev => { const p = pts(ev); g.start(p, at(ev)); if (p.length > 1) stop(ev); }, opt);
  cv.addEventListener('touchmove', ev => { if (g.move(pts(ev), at(ev))) stop(ev); }, opt);
  cv.addEventListener('touchend', ev => { const r = g.end(pts(ev), at(ev)); if (r && r !== 'tap') { moved(); stop(ev); } }, opt);
  cv.addEventListener('touchcancel', () => g.cancel(), { passive: true });
  cv.addEventListener('gesturestart', stop, opt);        // Safari sin `touch-action:none` (iOS < 13): que no amplíe la página
  if (first && first.target === cv) g.start(pts(first), at(first));
  return g;
}
