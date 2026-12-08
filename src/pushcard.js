// «🔔 Avisarme aunque cierre la app» en la propia vista de una tx que sigues (push.js): un toque para
// activarlo, con lo que sale dicho junto al botón; ya activo, qué queda activo, en qué dispositivo y
// hasta cuándo, y una prueba de verdad (servidor de avisos → servicio push → este dispositivo). Nada
// sale sin un clic: ni la clave del servidor se pide antes. En iPhone/iPad sin la app instalada, los
// pasos para instalarla. Aquí vive también lo que comparten «Siguiendo» y «Sonido y avisos»: el
// consentimiento, el estado mientras se activa y la prueba.
import { T } from './i18n.js';
import { fmtShort, fmtHM } from './format.js';
import { osHint, here } from './notify.js';
import { svcName } from './push.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const btn = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
const set = (n, t) => { if (n.textContent !== t) n.textContent = t; };
const reduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
let seq = 0;                                                     // ids únicos (la misma tx puede tener tarjeta en dos sitios)

// Mientras se activa: en qué paso va, para que nunca sea un «Activando…» mudo.
export function busyText(push, id) {
  if (push.busy(id) === 'off') return T`Quitando…`;
  return { perm: T`Esperando tu permiso…`, prep: T`Preparando…`, send: T`Enviando, sellado, a ${push.host}…` }[push.stage(id)] || T`Activando…`;
}
// Ya activo: quién avisa y hasta cuándo.
export function onText(push, id) {
  const x = push.expiry(id);
  return x ? T`Te avisará ${push.host}, también con la app cerrada. Caduca el ${fmtShort(Math.floor(x / 1000))}.`
    : T`Te avisará ${push.host}, también con la app cerrada. Caduca a las 72 h.`;
}
// El consentimiento: siempre a la vista junto al botón, una frase corta (qué sale, a dónde y cuánto dura);
// a un toque, el detalle completo (push.consent() y push.privacy()).
export function consentBits(push) {
  const list = el('ul', 'pc-l');
  for (const line of [push.consent(), ...push.privacy()]) list.append(el('li', '', line));
  return [el('p', 'pc-c', T`Se envía este txid, sellado, a ${push.host}. Se borra al avisarte o a las 72 h.`), el('details', 'pc-m', null, el('summary', '', T`Qué sale y quién lo ve`), list)];
}
// «Avisar siempre así» (opcional y apagada): con ella marcada, cada tx que sigas en este dispositivo se
// activa sola. Solo se guarda si la activación sale bien.
export function alwaysBox() {
  const box = el('input'); box.type = 'checkbox'; box.id = 'pc-all-' + (++seq);
  const root = el('label', 'fw-all', null, box, el('span', '', T`Avisar siempre así en este dispositivo`));
  root.htmlFor = box.id; root.title = T`Cada tx que sigas aquí activará su aviso. Se quita en «Sonido y avisos».`;
  return { root, box };
}
// Activar con tu clic: el permiso se pide dentro del mismo gesto (push.on no espera nada antes).
export function activate(push, id, always) {
  return push.on(id).then(r => { if (r.ok && always) push.setAuto(true); return r; });
}

// «Enviarme un aviso de prueba» y lo que pasa: say(texto, 'ok' | 'ko' | '').
export function pingRunner(push, say) {
  let my = 0, t = 0, off = null;
  const stop = () => { clearTimeout(t); off?.(); off = null; };
  return {
    stop,
    async run() {
      const n = ++my; stop();
      say(T`Enviando la prueba…`, '');
      const since = Date.now(), r = await push.ping();
      if (n !== my) return r;
      if (!r.ok) { say(push.whyText(r), 'ko'); return r; }
      const who = svcName(r.svc);
      const arrived = at => say(T`✓ Ha llegado (${fmtHM(new Date(at))}). El aviso de tu tx irá por el mismo camino.`, 'ok');
      if (push.pingAt >= since) { arrived(push.pingAt); return r; }
      const sent = who ? T`Enviado a ${who}: saldrá en unos segundos.` : T`Enviado: saldrá en unos segundos.`;
      say(sent, 'ok');
      off = push.onPing(at => { if (n === my && at >= since) { stop(); arrived(at); } });
      t = setTimeout(() => { off?.(); off = null; if (n === my) say(sent + ' ' + T`¿No ha salido?` + ' ' + osHint(here()), ''); }, 15000);
      return r;
    },
  };
}

// La tarjeta de una tx. copy(): copia su txid (para pegarlo en la app instalada) · onHide(): tras
// «Ahora no» (el foco vuelve a la 🔔). Lo demás lo dice push: busy, stage, last, has, expiry.
const dismissed = new Set();                                     // «Ahora no»: hasta recargar, sin guardar nada
export function createPushCard({ push, id, copy, onHide }) {
  const root = el('section', 'pc'); root.hidden = true; root.tabIndex = -1;
  const title = el('h3', 'pc-t'); title.id = 'pc-t-' + (++seq);
  root.setAttribute('role', 'region'); root.setAttribute('aria-labelledby', title.id);
  const desc = el('p', 'pc-d'), steps = el('ol', 'pc-ol');
  for (const s of [T`Toca Compartir (el cuadrado con la flecha hacia arriba).`, T`Elige «Añadir a pantalla de inicio» y acepta.`,
    T`Abre Live·Blocks desde su icono, busca esta tx (pega su txid), pulsa «☆ Seguir» y luego «Activar el aviso».`]) steps.append(el('li', '', s));
  const consent = el('div', 'pc-cw', null, ...consentBits(push)), all = alwaysBox();
  const b1 = btn('btn pc-1'), b2 = btn('btn pc-2');
  const st = el('p', 'pc-s'); st.setAttribute('role', 'status'); st.setAttribute('aria-live', 'polite');
  root.append(title, desc, steps, consent, all.root, el('div', 'pc-a', null, b1, b2), st);
  let show = false, mode = '', note = null;                      // note: { text, kind } de la última acción (prueba, copiar)
  const pr = pingRunner(push, (text, kind) => { note = { text, kind }; paint(); });

  b1.onclick = () => {
    if (mode === 'install') {
      let p;                                                     // el portapapeles, dentro del mismo gesto (Safari lo exige)
      try { p = copy ? Promise.resolve(copy()) : Promise.reject(new Error('sin copia')); } catch (e) { p = Promise.reject(e); }
      p.then(() => ({ text: T`✓ txid copiado: pégalo en el buscador de la app instalada.`, kind: 'ok' }),
        () => ({ text: T`No se ha podido copiar el txid: tócalo arriba para verlo entero y cópialo a mano.`, kind: 'ko' })).then(n => { note = n; paint(); });
    } else if (mode === 'off') { note = null; activate(push, id, all.box.checked); }    // sin esperas antes: el permiso, en este mismo gesto
    else if (mode === 'on' && !push.busy(id)) pr.run();
  };
  b2.onclick = () => {
    if (mode === 'on') {
      if (push.busy(id)) return;
      note = null; pr.stop();
      push.off(id).then(r => {
        if (r.ok) note = { text: T`Quitado: el servidor de avisos ya no guarda nada de esta tx.`, kind: 'ok' };
        paint();
        if (root.contains(document.activeElement)) root.focus({ preventScroll: true });   // sin dejar el foco en «Ahora no»
      });
      return;
    }
    if (mode === 'busy') return;
    dismissed.add(id); paint(); onHide?.();
  };

  function paint() {
    root.hidden = !(show && (push.supported || push.installFirst || push.iosOld) && !dismissed.has(id));
    if (root.hidden) return;
    const busy = push.busy(id), on = push.has(id), last = push.last(id), was = mode;
    mode = push.installFirst ? 'install' : push.iosOld ? 'old' : busy === 'on' ? 'busy' : on || busy === 'off' ? 'on' : 'off';
    if (was === 'busy' && mode !== 'busy') note = mode === 'on' ? { text: T`✓ Listo`, kind: 'ok' } : null;
    if (was && was !== mode && mode === 'off') pr.stop();
    root.dataset.k = mode;
    root.setAttribute('aria-busy', String(!!busy));
    set(title, mode === 'on' ? T`🔔 Aviso activado` : T`🔔 Avisarme aunque cierre la app`);
    set(desc, mode === 'install' ? T`En iPhone y iPad solo llega con Live·Blocks en la pantalla de inicio (iOS 16.4 o posterior). Son tres pasos:`
      : mode === 'old' ? T`Este iPhone o iPad tiene un iOS anterior a 16.4, que no deja a las webs enviar avisos. Actualízalo (Ajustes → General → Actualización de software) y vuelve a abrir la app.`
        : mode === 'on' ? onText(push, id) : '');
    desc.hidden = !desc.textContent;
    steps.hidden = mode !== 'install';
    consent.hidden = (mode !== 'off' && mode !== 'busy') || push.consented;      // ya aceptado una vez: solo el botón
    all.root.hidden = consent.hidden || push.auto;
    all.box.disabled = mode === 'busy';
    b1.hidden = mode === 'old'; b2.hidden = mode === 'busy';
    set(b1, { install: T`Copiar el txid`, busy: T`Activando…`, on: T`Aviso de prueba`, off: last ? T`Volver a intentarlo` : T`Activar el aviso` }[mode] || '');
    set(b2, mode === 'on' ? (busy === 'off' ? T`Quitando…` : T`Quitar`) : T`Ahora no`);
    b1.setAttribute('aria-disabled', String(mode === 'busy' || !!busy));
    b2.setAttribute('aria-disabled', String(!!busy));
    // la línea de estado (se lee sola): el paso en curso, el fallo con qué hacer, o lo último que pasó
    const [text, kind] = busy ? [busyText(push, id), '']
      : (mode === 'off' || mode === 'on') && last ? [push.whyText(last), 'ko']
        : mode === 'on' && push.blocked ? [push.whyText({ why: 'denied' }), 'ko']
          : note ? [note.text, note.kind] : ['', ''];
    set(st, text); st.dataset.k = kind; st.hidden = !text;
  }

  return {
    root,
    // show: la tx se sigue, espera y está cargada (lo demás —¿puede este navegador?— lo mira la tarjeta)
    update(o) { if (o && 'show' in o) show = !!o.show; paint(); },
    // desde la 🔔: vuelve a enseñarla (aunque dijeras «Ahora no»), la trae a la vista y, si se pide, el foco
    reveal(focus) {
      dismissed.delete(id); paint();
      if (root.hidden) return;
      root.scrollIntoView?.({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
      if (focus) (b1.hidden ? root : b1).focus({ preventScroll: true });
      if (!reduce.matches) { root.classList.remove('hey'); void root.offsetWidth; root.classList.add('hey'); }
    },
  };
}
