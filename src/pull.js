// Tirar hacia abajo para recargar (móvil). La app instalada en un iPhone no tiene gesto ni botón de
// recarga: aquí va el suyo, además de Ajustes → «Recargar la app». Solo táctil (eventos touch) y solo
// si el dedo baja desde la franja de arriba (lo que main.js le pasa en `zones`: cabecera, franjas y
// leyenda); en el lienzo no escucha, así que la lupa, el toque en una tx y el deslizar entre bloques
// siguen siendo suyos. Llega con el primer toque (import() en main.js): al abrir no pesa nada.
//  · createGesture(): la cuenta del gesto, sin DOM (tests/pull.test.mjs).
//  · reload(): qué hace «recargar» (recargar la página solo si el sitio contesta; si no, reintentar).
//  · createPull(): la pastilla que sigue al dedo y los oyentes.
// Nada se anuncia a los lectores de pantalla (aria-hidden): con VoiceOver el gesto no existe y Ajustes sigue ahí.
import { T } from './i18n.js';

export const SLOP = 10;        // px que el dedo baja antes de que sea «tirar» (un toque que tiembla no lo es)
export const TRIGGER = 80;     // px de más, desde ahí: soltar recarga
const MAX = 110, EASE = 115;   // la pastilla baja como mucho MAX px, cada vez con más resistencia (nunca más deprisa que el dedo)
const HOLD = 52;               // dónde se queda girando mientras recarga
// lo que baja la pastilla con el dedo `d` px más allá de SLOP: 0 → 0, TRIGGER → ~55, ∞ → MAX
export const travel = d => (d > 0 ? MAX * (1 - Math.exp(-d / EASE)) : 0);

// La cuenta: idle → track (un dedo en la franja, aún no se sabe) → pull (baja) → busy (recargando) → idle.
// move() devuelve si hay que quitarle el gesto al navegador (para que no rebote ni recargue por su cuenta).
export function createGesture({ slop = SLOP, trigger = TRIGGER } = {}) {
  let st = 'idle', id = null, x0 = 0, y0 = 0, d = 0;
  const reset = () => { st = 'idle'; id = null; d = 0; };
  return {
    get state() { return st; },
    get d() { return d; },
    get armed() { return st === 'pull' && d >= trigger; },
    start(t, n = 1) {
      if (st === 'busy') return false;
      if (n !== 1) { reset(); return false; }      // un segundo dedo: es otro gesto (un pellizco)
      st = 'track'; id = t.id; x0 = t.x; y0 = t.y; d = 0;      // (si había uno a medias sin su final, empieza de nuevo)
      return true;
    },
    move(t, n = 1) {
      if (st !== 'track' && st !== 'pull') return false;
      if (n !== 1 || t.id !== id) { reset(); return false; }
      const dx = Math.abs(t.x - x0), dy = t.y - y0;
      if (st === 'track') {
        if (dy < -slop || (dx > slop && dx > dy)) { reset(); return false; }      // sube o va de lado: no es esto
        if (dy >= slop && dy > 1.5 * dx) st = 'pull';
        else return dy > 0 && dy >= dx;
      }
      d = Math.max(0, dy - slop);
      return true;
    },
    end() {                    // → 'fire' (soltó pasado el umbral) | 'back' (antes) | null (no era un tirón)
      if (st !== 'pull') { if (st === 'track') reset(); return null; }
      if (d >= trigger) { st = 'busy'; return 'fire'; }
      reset(); return 'back';
    },
    cancel() { const was = st === 'pull'; if (st !== 'busy') reset(); return was; },
    done() { if (st === 'busy') reset(); },
  };
}

// ¿Tiene `n` (o algo que lo contiene, hasta `root`) su propio arrastre? Una caja con scroll, un campo, una regla.
export function ownDrag(n, root, css = e => getComputedStyle(e)) {
  for (let e = n; e && e.nodeType === 1; e = e.parentElement) {
    // (un buscador sin el foco no es aún un campo: en el teléfono es una lupa en la cabecera, y tirar desde ella vale)
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable) { if (!(e.tagName === 'INPUT' && /^(search|text)$/.test(e.type) && e !== e.ownerDocument?.activeElement)) return true; }
    const s = css(e);
    if (s.touchAction === 'none') return true;
    if ((/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1)) return true;
    if (e === root) break;
  }
  return false;
}

// Recargar. De verdad (location.reload()), solo si el sitio contesta: se le pregunta con una petición HEAD a esta
// misma página, sin caché y con 4 s de plazo. Sin red, o con el sitio caído, recargar dejaría la app instalada
// en blanco y sin forma de volver; entonces se dice y, si los datos no van en vivo, se hace lo del botón
// «Reintentar» (reconectar y volver a pedirlos, sin perder lo que hay en pantalla). Tampoco se recarga si la
// página lleva menos de GAP ms abierta (tirar tres veces seguidas no son tres arranques contra el servidor) ni
// si mientras giraba se abrió algo. No compara versiones: una recarga ya trae los archivos nuevos.
// busy(): ¿hay algo abierto? · live(): ¿llegan datos? · retry(): reconectar · say(frase): la nota pasajera
export const GAP = 8000;
const pause = ms => new Promise(r => setTimeout(r, ms));
export async function reload({ busy, live, retry, say, now = () => performance.now(), wait = pause, nav = navigator, loc = location, get = (u, o) => fetch(u, o) }) {
  const t0 = now(), fresh = t0 < GAP;
  let up = false;
  if (!fresh && nav.onLine !== false) {
    const c = new AbortController(), k = setTimeout(() => c.abort(), 4000);
    try { const r = await get(loc.pathname, { method: 'HEAD', cache: 'no-store', signal: c.signal }); up = r.ok || r.status === 405; } catch { /* no contesta */ }
    clearTimeout(k);
  }
  await wait(500 - (now() - t0));                 // que se vea girar
  if (up && !busy()) { loc.reload(); return new Promise(() => {}); }      // gira hasta que la página se va
  if (!live()) retry();                           // si ya va en vivo no hay nada que volver a pedir
  if (!fresh && !up) say(T`Sin conexión: no se pudo recargar`);
  await wait(900 - (now() - t0));
}

const NS = 'http://www.w3.org/2000/svg';
function arrow() {             // una flecha en círculo, con el mismo trazo que icons.js
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(k, v);
  for (const p of ['M19.5 12a7.5 7.5 0 1 1-2.6-5.7', 'M17.4 2.9v3.7h-3.7']) { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', p); svg.append(e); }
  return svg;
}

// zones: los elementos donde puede empezar · can(target): ¿ahora se puede? (nada abierto, nadie escribiendo…)
// busy, live, retry, say: para reload() · still(): «reducir movimiento» · first: el touchstart que trajo este archivo
// act(): lo que hace al soltar; su promesa se cumple si al final no se recargó (y la pastilla se recoge)
// log(qué): para el diagnóstico, lo que decidió con cada gesto que empieza en la franja: 'fire' | 'back' (soltó antes
// del umbral) | 'off' (subía o iba de lado) | 'cancel' | 'busy' (había algo abierto) | 'own' (un campo, una regla…)
export function createPull({ zones, can, busy, live, retry, say, still = () => false, first = null, log = () => {}, act = () => reload({ busy, live, retry, say }) }) {
  const g = createGesture();
  const box = document.createElement('div'), ico = document.createElement('i'), txt = document.createElement('span');
  box.className = 'ptr'; box.hidden = true; box.setAttribute('aria-hidden', 'true');
  ico.append(arrow()); box.append(ico, txt);
  document.body.append(box);
  let hideT = 0, calm = false;
  const place = (y, k = 1) => { box.style.transform = `translate3d(-50%,${y.toFixed(1)}px,0) scale(${k.toFixed(3)})`; };
  const show = () => { clearTimeout(hideT); box.hidden = false; box.classList.remove('back', 'spin'); };
  function paint() {
    const d = g.d, go = g.armed;
    box.classList.toggle('go', go);
    txt.textContent = go ? T`Suelta para recargar` : '';
    if (calm) { place(HOLD); box.style.opacity = '1'; return; }      // sin movimiento: quieta en su sitio, solo cambia el rótulo
    place(travel(d), 0.7 + 0.3 * Math.min(1, d / 40));
    box.style.opacity = String(Math.min(1, d / 24));
    ico.style.transform = `rotate(${Math.round(Math.min(d, TRIGGER * 1.6) / TRIGGER * 270 - 270)}deg)`;
  }
  function away() {            // se recoge hacia arriba (con muelle, si hay movimiento) y desaparece
    box.classList.remove('go', 'spin'); box.classList.add('back'); txt.textContent = '';
    place(0, 0.7); box.style.opacity = '0';
    clearTimeout(hideT); hideT = setTimeout(() => { box.hidden = true; box.classList.remove('back'); ico.style.transform = ''; }, calm ? 0 : 320);
  }
  function fire() {
    box.classList.remove('go'); box.classList.add('spin');
    txt.textContent = calm ? T`Recargando…` : '';
    place(HOLD); box.style.opacity = '1'; ico.style.transform = '';
    Promise.resolve().then(act).catch(() => {}).then(() => { g.done(); away(); });
  }
  const pt = t => ({ id: t.identifier, x: t.clientX, y: t.clientY });
  const mine = (t, z) => !!z && can(t) && !ownDrag(t, z);
  function onStart(ev) {
    if (g.cancel()) { away(); log('cancel'); }    // llega otro dedo (o el anterior se quedó sin su final)
    if (ev.touches.length !== 1) return;
    if (mine(ev.target, ev.currentTarget)) g.start(pt(ev.touches[0]), 1);
    else log(can(ev.target) ? 'own' : 'busy');
  }
  function onMove(ev) {
    if (g.state !== 'track' && g.state !== 'pull') return;
    const was = g.state, take = g.move(pt(ev.touches[0] || ev.changedTouches[0]), ev.touches.length);
    if (take && ev.cancelable) ev.preventDefault();
    if (g.state === 'pull') { if (was !== 'pull') { calm = !!still(); show(); } paint(); }
    else if (was === 'pull') { away(); log('cancel'); }
    else if (g.state === 'idle') log('off');
  }
  function onEnd(ev) {
    if (ev.touches.length) return;
    const r = g.end();
    if (!r) return;
    log(r);
    if (ev.cancelable) ev.preventDefault();      // el dedo acabó sobre un botón: que no cuente como toque
    if (r === 'fire' && !can(ev.target)) { g.done(); away(); } else if (r === 'fire') fire(); else away();
  }
  const onCancel = () => { if (g.cancel()) { away(); log('cancel'); } };
  for (const z of zones) {
    z.addEventListener('touchstart', onStart, { passive: true });
    z.addEventListener('touchmove', onMove, { passive: false });
    z.addEventListener('touchend', onEnd, { passive: false });
    z.addEventListener('touchcancel', onCancel, { passive: true });
  }
  // el gesto que trajo este archivo ya estaba en marcha: se sigue desde donde empezó
  if (first?.touches.length === 1 && mine(first.target, zones.find(z => z.contains(first.target)))) g.start(pt(first.touches[0]), 1);
  return { get state() { return g.state; }, el: box };
}
