// Hojas del móvil (la tx, Herramientas con Ajustes y sus paneles, el Informe, los diálogos): bajarlas con el dedo
// las cierra, como una hoja de iOS. Solo táctil y solo donde son hojas (main.js dice cuándo con `on()`); con ratón
// o teclado este archivo ni se descarga: llega con el primer toque (import() en main.js).
// Las reglas, en orden (decide):
//  · Un dedo que no se ha movido SLOP px aún no es nada (un toque sigue siendo un toque).
//  · Un campo, una regla o algo con sus propios gestos (touch-action:none) es suyo: la hoja no se mueve ('own').
//  · Más de lado que en vertical: es de lo que haya debajo (una lista que va de lado, un selector) ('side').
//  · Hacia arriba: es leer, la lista sube ('up').
//  · Hacia abajo con la lista que hay bajo el dedo ya desplazada: la lista baja ('scroll'). Así leer nunca cierra.
//  · Hacia abajo desde arriba del todo (o desde la cabecera, el tirador o algo que no se desplaza): la hoja baja
//    con el dedo ('drag'); hacia arriba apenas cede (UP px).
// Al soltar (release): se cierra si bajó más de CLOSE_K de su alto (como mucho CLOSE_PX) o si se lanzó hacia abajo
// (V_CLOSE px/ms y al menos FLING_MIN px); si el dedo volvía hacia arriba, o no llegó, vuelve con un muelle. Con
// «reducir movimiento», sin animaciones: se cierra o vuelve en seco (seguir al dedo sí, es manejo directo).
// Un arrastre nunca es un toque: el clic que pudiera llegar al soltar no pulsa nada.
//  · decide(), release(), follow(), speed(): las cuentas, sin DOM (tests/sheet.test.mjs).
//  · ownTouch(), scrolledAt(): qué hay bajo el dedo, subiendo hasta la hoja.
//  · createSheets(): los oyentes y la animación.
export const SLOP = 8, CLOSE_K = 0.3, CLOSE_PX = 160, V_CLOSE = 0.45, V_BACK = -0.15, FLING_MIN = 24, UP = 14;

// dx, dy: lo que se ha movido el dedo desde que se posó · own: ¿empezó en algo con sus gestos? · scrolled: ¿la lista
// que había bajo el dedo estaba desplazada? → null (aún nada) | 'drag' | 'own' | 'side' | 'up' | 'scroll'
export function decide(dx, dy, { own = false, scrolled = false } = {}) {
  if (Math.hypot(dx, dy) < SLOP) return null;
  if (own) return 'own';
  if (Math.abs(dx) > Math.abs(dy)) return 'side';
  if (dy < 0) return 'up';
  return scrolled ? 'scroll' : 'drag';
}
// lo que baja la hoja con el dedo dy px por debajo de donde se posó (hacia arriba, una resistencia que no pasa de UP)
export const follow = dy => (dy >= 0 ? dy : -UP * (1 - Math.exp(dy / (UP * 3))));
// al soltar: dy lo bajado, v px/ms (positivo: hacia abajo), h el alto de la hoja → 'close' | 'back'
export function release(dy, v, h) {
  if (v <= V_BACK) return 'back';                                  // volvía hacia arriba: se arrepintió
  if (dy >= Math.min(CLOSE_PX, h * CLOSE_K)) return 'close';
  if (v >= V_CLOSE && dy >= FLING_MIN) return 'close';
  return 'back';
}
// px/ms en vertical de los últimos 100 ms (tr: [{ t, y }]); si el dedo se paró antes de levantarse, 0
export function speed(tr, t) {
  const n = tr.length, b = tr[n - 1];
  if (n < 2 || t - b.t > 80) return 0;
  let a = b; for (let i = n - 2; i >= 0 && b.t - tr[i].t <= 100; i--) a = tr[i];
  const dt = b.t - a.t;
  return dt < 8 ? 0 : (b.y - a.y) / dt;
}

const FIELD = /^(TEXTAREA|SELECT)$/, TAP = /^(checkbox|radio|button|submit|reset|image|file)$/;
// ¿El dedo se posó en algo que tiene sus propios gestos? Sube desde `n` hasta la hoja (`root`).
export function ownTouch(n, root, css = e => getComputedStyle(e)) {
  for (let e = n; e && e.nodeType === 1; e = e.parentElement) {
    if (FIELD.test(e.tagName) || e.isContentEditable || (e.tagName === 'INPUT' && !TAP.test(e.type))) return true;
    const ta = css(e).touchAction || 'auto';
    if (ta === 'none' || ta === 'pan-x') return true;              // lo vertical es suyo (una regla, un lienzo)
    if (e === root) break;
  }
  return false;
}
// ¿Alguna lista entre el dedo y la hoja (ella incluida) está desplazada hacia abajo? (scrollTop negativo: el rebote de
// arriba del todo, cuenta como arriba)
export function scrolledAt(n, root, css = e => getComputedStyle(e)) {
  for (let e = n; e && e.nodeType === 1; e = e.parentElement) {
    if (e.scrollTop > 0.5 && e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(css(e).overflowY)) return true;
    if (e === root) break;
  }
  return false;
}

// La cuenta de un gesto sobre una hoja: idle → wait (un dedo, aún no se sabe) → drag (la hoja va con el dedo) | off
// (es de otro: why) → idle. Sin DOM ni reloj propio.
export function createGesture() {
  let st = 'idle', why = null, x0 = 0, y0 = 0, dy = 0, tr = [], ctx = {};
  return {
    get state() { return st; },
    get why() { return why; },
    get dy() { return dy; },
    start(p, t, c = {}) { st = 'wait'; why = null; x0 = p.x; y0 = p.y; dy = 0; tr = [{ t, y: p.y }]; ctx = c; },
    // → ¿el gesto es de la hoja? (quien llama se lo quita al navegador)
    move(p, t) {
      if (st === 'wait') {
        const r = decide(p.x - x0, p.y - y0, ctx);
        if (!r) return false;
        why = r; st = r === 'drag' ? 'drag' : 'off';
        if (st === 'drag') y0 = p.y;                               // desde aquí: sin el salto de SLOP px
      }
      if (st !== 'drag') return false;
      dy = p.y - y0; tr.push({ t, y: p.y }); if (tr.length > 24) tr.shift();
      return true;
    },
    // h: el alto de la hoja → 'close' | 'back' (era de la hoja) | null (no lo era)
    end(t, h) {
      const was = st; st = 'idle';
      return was === 'drag' ? release(dy, speed(tr, t), h) : null;
    },
    get v() { return speed(tr, tr[tr.length - 1]?.t ?? 0); },
    cancel() { const was = st === 'drag'; st = 'idle'; return was; },
  };
}

// sheets: [{ el, name, on() → ¿ahora es una hoja?, close(), fade? (además se desvanece: las que no salen por abajo) }]
// still(): «reducir movimiento» · log(qué, name): cada gesto que empieza en una hoja, para el diagnóstico
// ('close' | 'back' | 'cancel' | 'own' | 'side' | 'up' | 'scroll')
export function createSheets({ sheets, still = () => false, log = () => {}, css = e => getComputedStyle(e), now = () => performance.now() }) {
  const at = ev => (ev.timeStamp > 0 && ev.timeStamp < 1e11 ? ev.timeStamp : now());
  const eat = e => { e.preventDefault(); e.stopPropagation(); };
  // tras arrastrar la hoja, el «click» que iOS genera al soltar no debe pulsar lo que haya debajo del dedo;
  // 120 ms bastan para ese click y no se comen el siguiente toque de verdad (un ☰ justo después)
  const swallow = () => { addEventListener('click', eat, true); setTimeout(() => removeEventListener('click', eat, true), 120); };
  const shown = el => !el.hidden && (el.tagName !== 'DIALOG' || el.open);
  return sheets.map(s => {
    const el = s.el, g = createGesture();
    let anim = null, closing = false, h = 0;
    const put = y => { el.style.transform = y ? `translate3d(0,${y.toFixed(1)}px,0)` : ''; };
    const reset = () => { anim?.cancel(); anim = null; put(0); };
    // la animación de cierre se queda puesta hasta que la hoja se esconde (o se vuelve a abrir): ahí se suelta
    new MutationObserver(() => { if (!closing && (!shown(el) || el.classList.contains('in'))) reset(); }).observe(el, { attributes: true, attributeFilter: ['hidden', 'open', 'class'] });
    function back() {
      const y = follow(g.dy);
      put(0);
      if (still() || Math.abs(y) < 1) return;
      anim = el.animate([{ transform: `translate3d(0,${y.toFixed(1)}px,0)` }, { transform: 'translate3d(0,0,0)' }], { duration: 340, easing: 'cubic-bezier(.2,1.3,.35,1)' });      // (pasa un poco y vuelve: un muelle)
    }
    function shut() {
      const y = follow(g.dy), to = Math.max(h, 200) + 40;
      put(0);
      const done = () => { closing = false; s.close(); setTimeout(() => { if (!shown(el) || el.classList.contains('in')) reset(); }, 400); };
      if (still()) { done(); return; }
      closing = true;
      const ms = Math.max(140, Math.min(300, (to - y) / Math.max(g.v, 1.3)));
      anim = el.animate([{ transform: `translate3d(0,${y.toFixed(1)}px,0)` }, { transform: `translate3d(0,${to}px,0)`, ...(s.fade ? { opacity: 0 } : {}) }], { duration: ms, easing: 'cubic-bezier(.3,.75,.45,1)', fill: 'forwards' });
      anim.finished.then(done, done);
    }
    el.addEventListener('touchstart', ev => {
      if (g.cancel()) back();                                       // llega otro dedo: lo de antes vuelve a su sitio
      if (ev.touches.length !== 1 || closing || !s.on() || !shown(el) || el.classList.contains('out')) return;
      const t = ev.touches[0], r = el.getBoundingClientRect();
      if (t.clientY < r.top || t.clientY > r.bottom || t.clientX < r.left || t.clientX > r.right) return;      // el fondo de un <dialog> (::backdrop) no es la hoja
      h = r.height;
      g.start({ x: t.clientX, y: t.clientY }, at(ev), { own: ownTouch(ev.target, el, css), scrolled: scrolledAt(ev.target, el, css) });
    }, { passive: true });
    el.addEventListener('touchmove', ev => {
      if (g.state !== 'wait' && g.state !== 'drag') return;
      if (ev.touches.length !== 1) { if (g.cancel()) { back(); log('cancel', s.name); } return; }
      const was = g.state, t = ev.touches[0], take = g.move({ x: t.clientX, y: t.clientY }, at(ev));
      if (was === 'wait' && g.state === 'off') { log(g.why, s.name); return; }
      if (!take) return;
      if (ev.cancelable) ev.preventDefault();
      if (was === 'wait') { anim?.cancel(); anim = null; for (const a of el.getAnimations?.() || []) try { a.finish(); } catch { a.cancel(); } }      // la entrada, si aún subía
      put(follow(g.dy));
    }, { passive: false });
    el.addEventListener('touchend', ev => {
      if (ev.touches.length || g.state === 'idle') return;
      const r = g.end(at(ev), h);
      if (!r) return;
      if (ev.cancelable) ev.preventDefault();                       // soltar sobre un botón no lo pulsa
      swallow();
      log(r, s.name);
      if (r === 'close') shut(); else back();
    }, { passive: false });
    el.addEventListener('touchcancel', () => { if (g.cancel()) { back(); log('cancel', s.name); } }, { passive: true });
    return { el, get state() { return g.state; } };
  });
}
