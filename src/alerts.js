// Alertas de fee: «avísame si la fee del próximo bloque baja a X o sube a Y». Todo ocurre en este
// navegador: se compara con las fees que ya llegan del servidor (ni una petición más), el umbral
// se guarda en localStorage (lb.alert) y el aviso es una notificación del navegador, con el permiso
// pedido al pulsar «Activar». Sin servidores ni push: solo funciona con esta pestaña abierta.
import { askPermission, permHelp, quietHint } from './notify.js';
import { fmtRate, numStr } from './format.js';
import { T, N, tr } from './i18n.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const KEY = 'lb.alert', MIN = 0.1, MAX = 2000;
const HYST = 0.1;                                        // para rearmarse, la fee tiene que alejarse un 10 % del umbral
// misma precisión que se enseña (fmtRate): 2 decimales por debajo de 1, 1 hasta 10, enteros después
const clean = v => { v = typeof v === 'number' ? v : NaN; if (!(v >= MIN && v <= MAX)) return null; const k = v < 1 ? 100 : v < 10 ? 10 : 1; return Math.max(MIN, Math.round(v * k) / k); };
const parse = s => { s = String(s).trim().replace(',', '.'); return s === '' ? null : /^\d+(\.\d+)?$/.test(s) ? +s : NaN; };

// rate(): fee actual del próximo bloque (sat/vB) o null · note(msg): aviso dentro de la página
export function createAlerts({ tools, store, rate, note, onChange, extra }) {      // extra(): algo más para el panel (el aviso de pico de entrada)
  // Sin service worker, solo hay notificaciones donde una página puede crearlas ella misma: en iPhone
  // y iPad no existen fuera de una app instalada, y en Android Chrome las rechaza. Ahí se dice, y
  // el aviso se queda dentro de la página.
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/i.test(ua);
  const can = typeof Notification === 'function' && !android;
  const inside = N` El aviso solo se verá aquí dentro, con la página a la vista.`;
  const why = can ? '' : ios ? N`En iPhone y iPad el navegador no deja a una página enviar notificaciones.` : android ? N`En Android el navegador no deja a una página sin instalar enviar notificaciones.` : N`Este navegador no tiene notificaciones.`;
  let lo = null, hi = null, ui = null, open = false;
  let armLo = false, armHi = false, seen = false, failed = false;        // armada = la fee está del otro lado del umbral
  try { const o = JSON.parse(store.get(KEY) || 'null'); if (o && typeof o === 'object') { lo = clean(o.lo); hi = clean(o.hi); if (lo != null && hi != null && lo >= hi) hi = null; } } catch { /* dato roto: sin alertas */ }

  const save = () => { if (lo == null && hi == null) store.del(KEY); else store.set(KEY, JSON.stringify({ lo, hi })); };
  const perm = () => (can ? Notification.permission : 'unsupported');
  const up = x => x * (1 + HYST), down = x => x * (1 - HYST);

  function tell(title, body, tag) {
    note(`${title} · ${body}`);
    // con la pestaña delante basta el aviso de dentro; la notificación es para cuando no la miras
    if (perm() !== 'granted' || (!document.hidden && document.hasFocus())) return;
    try { new Notification(title, { body, tag }); } catch { failed = true; }      // hay navegadores que solo las dejan a apps instaladas: se dice en el panel
  }

  // Una alerta por cruce: salta al llegar al umbral y no vuelve a armarse hasta que la fee se
  // aleja un 10 % (histéresis). La primera cifra tras cargar o guardar solo sitúa: no avisa.
  function feed(r = rate()) {
    if (!(r > 0)) return;
    if (!seen) { seen = true; armLo = lo != null && r > lo; armHi = hi != null && r < hi; render(); return; }
    if (lo != null) {
      if (armLo && r <= lo) { armLo = false; tell(T`Fee baja`, T`próximo bloque a ${fmtRate(r)} sat/vB (tu aviso: ${fmtRate(lo)} o menos)`, 'lb-fee-lo'); }
      else if (!armLo && r >= up(lo)) armLo = true;
    }
    if (hi != null) {
      if (armHi && r >= hi) { armHi = false; tell(T`Fee alta`, T`próximo bloque a ${fmtRate(r)} sat/vB (tu aviso: ${fmtRate(hi)} o más)`, 'lb-fee-hi'); }
      else if (!armHi && r <= down(hi)) armHi = true;
    }
    render();
  }

  async function apply() {
    const a = parse(ui.lo.value), b = parse(ui.hi.value);
    const badA = a !== null && !(a >= MIN && a <= MAX), badB = b !== null && !(b >= MIN && b <= MAX), cross = !badA && !badB && a != null && b != null && a >= b;
    ui.lo.setAttribute('aria-invalid', String(badA || cross)); ui.hi.setAttribute('aria-invalid', String(badB || cross));
    ui.err.textContent = badA || badB ? T`Entre 0,1 y 2.000 sat/vB.` : cross ? T`«Baja a» tiene que ser menor que «sube a».` : '';
    ui.err.hidden = !ui.err.textContent;
    if (badA || badB || cross) { (badA || cross ? ui.lo : ui.hi).focus(); return; }
    lo = clean(a); hi = clean(b); save(); seen = false; feed();
    // el permiso se pide aquí, con tu clic, y solo si hay algo de lo que avisar
    // (la primera vez que se concede sale una de prueba; si el navegador no lo da, se dice cómo arreglarlo)
    const on = lo != null || hi != null, p = on && can ? await askPermission(store) : 'granted';
    onChange?.(); render();
    if (open) { if (p === 'granted') note(on ? T`Alerta guardada: solo con esta pestaña abierta.` : T`Alertas de fee quitadas.`); else note(permHelp(p), 9000); }
  }

  function build() {
    const inp = (id, label) => { const i = el('input', 'num'); i.type = 'text'; i.id = id; i.inputMode = 'decimal'; i.autocomplete = 'off'; i.spellcheck = false; i.maxLength = 7; i.placeholder = '—'; i.setAttribute('aria-label', label);
      i.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); apply(); } }); return i; };
    const loI = inp('al-lo', T`Avisar si la fee baja a esta cifra o menos, en sat/vB`), hiI = inp('al-hi', T`Avisar si la fee sube a esta cifra o más, en sat/vB`);
    const row = (i, a, b) => { const l = el('label', '', a); l.htmlFor = i.id; return el('div', 'adv-s al-row', null, l, el('span', 'adv-in', null, i, el('u', '', b))); };
    const now = el('p', 'al-now'), err = el('p', 'al-err'), st = el('p', 'al-st'), go = el('button', 'adv-again al-go', T`Activar`), off = el('button', 'al-off', T`Quitar`);
    err.setAttribute('role', 'alert'); err.hidden = true; st.setAttribute('aria-live', 'polite');
    go.type = 'button'; off.type = 'button';
    go.onclick = apply;
    off.onclick = () => { loI.value = ''; hiI.value = ''; apply(); };
    const root = el('div', 'adv al', null, now,
      row(loI, T`Avísame si baja a`, T`sat/vB o menos`), row(hiI, T`Avísame si sube a`, T`sat/vB o más`), err,
      el('div', 'al-acts', null, go, off), st,
      el('p', 'adv-n', T`Solo con esta pestaña abierta: lo comprueba tu navegador con las fees que ya recibe, sin servidores ni push. ` + (can ? T`Al activar, el navegador te pedirá permiso para mostrar notificaciones; sin permiso, el aviso solo se ve aquí dentro. ` : '') + T`Un aviso por cruce.`));
    const more = extra?.(); if (more) root.append(more);
    return { root, lo: loI, hi: hiI, now, err, st, go, off };
  }

  function render() {
    if (!open) return;
    const r = rate(), on = lo != null || hi != null, p = perm();
    ui.now.replaceChildren(T`Próximo bloque ahora: `, el('b', 'num', r > 0 ? `${fmtRate(r)} sat/vB` : '—'));
    ui.go.textContent = on ? T`Guardar` : T`Activar`; ui.off.hidden = !on;
    const parts = [];
    if (on && seen) {
      if (lo != null && !armLo) parts.push(T`Ya está en ${fmtRate(lo)} o menos: avisaré la próxima vez que baje hasta ahí.`);
      if (hi != null && !armHi) parts.push(T`Ya está en ${fmtRate(hi)} o más: avisaré la próxima vez que suba hasta ahí.`);
    }
    if (!can) parts.push(tr(why) + tr(inside));
    else if (on) parts.push(failed ? T`Este navegador no ha dejado mostrar la notificación.` + tr(inside) : p === 'granted' ? T`Notificaciones permitidas.` + ' ' + quietHint() : permHelp(p) + tr(inside));
    ui.st.textContent = parts.join(' ');
  }

  return {
    feed,
    rearm() { seen = false; },                            // tras una pausa: la próxima cifra sitúa, no avisa
    get on() { return lo != null || hi != null; },
    get summary() { return [lo != null && `≤ ${fmtRate(lo)}`, hi != null && `≥ ${fmtRate(hi)}`].filter(Boolean).join(' · '); },
    open() {
      ui = build(); open = true;
      ui.lo.value = lo == null ? '' : numStr(lo); ui.hi.value = hi == null ? '' : numStr(hi);
      render();
      tools.show(T`Alertas`, ui.root, () => { open = false; });
    },
  };
}
