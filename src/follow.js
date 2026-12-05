// «Siguiendo»: el panel de las txs que sigues (subvista de Herramientas). Una tarjeta por tx con
// su estado, dónde va en la cola, una espera aproximada, lo que paga frente al corte del próximo
// bloque y una nota tuya. Las que piden atención van arriba; las confirmadas se quedan abajo, con
// su sello, hasta que las quites. Aquí no se pide nada a la red: se pinta lo que watch.js ya sabe.
import { nf, fix, fmtRate } from './format.js';
import { cpfpChild } from './calc.js';
import { etaText, watchCsv, NOTE_MAX, nextStep, nextStepText } from './follow-calc.js';
import { icon } from './icons.js';
import { T } from './i18n.js';
import { quietHint } from './notify.js';
import { consentBits, alwaysBox, activate, busyText, onText, pingRunner } from './pushcard.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids); return n; };
const btn = (cls, text, title) => { const b = el('button', cls, text); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } return b; };
const CHILD_VB = 140;
const brief = id => id.slice(0, 6) + '…' + id.slice(-6);

// watch: la lista (watch.js) · openTx(id) · say(texto): una nota breve · next(): fee para entrar en
// el próximo bloque (sat/vB) o null · save(nombre, texto, tipo): descarga un archivo local · search(): al buscador
// check(): abre «Sonido y avisos» (para probarlo) · push: el aviso con la app cerrada (push.js), opcional y tx a tx
export function createFollow({ tools, watch, openTx, say, next, save, search, check, push }) {
  let open = false, ui = null;
  const cards = new Map();                                        // id → { root, … }

  function build() {
    const u = { root: el('div', 'fw') };
    u.top = el('p', 'fw-top'); u.list = el('div', 'fw-list'); u.list.setAttribute('role', 'list');
    // vacío: qué es esto, cómo se empieza y un botón que te lleva al buscador
    u.go = btn('fw-a fw-go', T`Buscar una tx`); u.go.onclick = () => search();
    u.empty = el('div', 'fw-empty', null, el('b', '', T`Aún no sigues ninguna transacción`),
      el('p', '', T`Abre una tx y pulsa «☆ Seguir»: aquí verás por dónde va en la cola, cuánto le falta y cuándo se confirma. La lista se queda en este navegador.`), u.go);
    u.csv = btn('fw-a', T`Exportar CSV`); u.done = btn('fw-a', T`Quitar confirmadas`); u.wipe = btn('fw-a', T`Vaciar`);
    u.acts = el('div', 'fw-acts', null, u.csv, u.done, u.wipe);
    u.csv.onclick = () => { save(`live-blocks-seguidas-${new Date().toISOString().slice(0, 10)}.csv`, watchCsv(watch.list.map(w => ({ ...w, gone: w.st === 'gone' }))), 'text/csv'); say(T`CSV guardado en tu equipo ✓`); };
    u.done.onclick = () => { watch.clearDone(); u.root.closest('section')?.focus(); };
    let arm = 0;                                                  // «Vaciar» pide un segundo toque
    u.wipe.onclick = () => {
      if (!arm) { u.wipe.textContent = T`¿Seguro? Vaciar`; u.wipe.classList.add('warn'); arm = setTimeout(() => { arm = 0; u.wipe.textContent = T`Vaciar`; u.wipe.classList.remove('warn'); }, 3000); return; }
      clearTimeout(arm); arm = 0; u.wipe.textContent = T`Vaciar`; u.wipe.classList.remove('warn'); watch.clear(); u.root.closest('section')?.focus();
    };
    // avisar al confirmarse: una notificación del navegador, solo si tú la enciendes
    u.nf = el('div', 'fw-nf'); u.nf.setAttribute('role', 'group'); u.nf.setAttribute('aria-label', T`Avisar al confirmarse`);
    u.no = btn('', T`No`); u.si = btn('', T`Sí`); u.si.title = T`Una notificación del navegador cuando se confirme una tx que sigues y no estés mirando la página`;
    u.nf.append(el('span', '', T`Avisar al confirmarse`), el('span', 'sgc', null, u.no, u.si));
    u.no.onclick = () => { watch.notify.set(false); update(); };
    u.si.onclick = () => watch.notify.set(true).then(ok => { if (!ok) say(watch.notify.help, 9000); update(); });
    u.nfh = el('p', 'fw-nfh');
    // iPhone/iPad en Safari: el aviso con la app cerrada existe, pero solo con la app instalada
    u.pih = el('p', 'fw-nfh', T`Para que te llegue con la app cerrada: en iPhone y iPad añade la app a la pantalla de inicio (Compartir → Añadir a pantalla de inicio; iOS 16.4 o posterior), ábrela desde ahí y actívalo en cada tx.`);
    u.try = btn('fw-a', T`Probar sonido y avisos…`); u.try.onclick = () => check?.();
    u.acts.prepend(u.try);
    u.root.append(u.top, u.empty, u.list, u.nf, u.nfh, u.pih, u.acts);
    return u;
  }

  function card(id) {
    const c = { root: el('article', 'fw-c') };
    c.root.setAttribute('role', 'listitem');
    c.id = btn('fw-id'); c.id.append(icon('star', 14), el('span', 'num', brief(id)));
    c.id.title = T`Ver la transacción`; c.id.setAttribute('aria-label', T`Ver la transacción ${watch.short(id)}`); c.id.onclick = () => { tools.close(false); openTx(id); };
    c.st = el('span', 'fw-st');
    c.x = btn('fw-x', '×', T`Dejar de seguir`); c.x.onclick = () => { watch.remove(id); (ui.list.querySelector('button') || ui.root.closest('section'))?.focus(); };
    c.rail = el('div', 'fw-rail', null, el('i')); c.rail.setAttribute('role', 'img');
    c.eta = el('b', 'num'); c.fee = el('span', 'num'); c.fee.title = T`Lo que paga y la fee mínima para entrar en el próximo bloque, en sat/vB`; c.line = el('p', 'fw-l', null, c.eta, c.fee);
    c.warn = el('p', 'fw-w');
    c.help = el('details', 'fw-help', null, el('summary', '', T`¿Y si corre prisa?`)); c.helpT = el('p'); c.help.append(c.helpT);
    c.seal = el('span', 'fw-seal', '✓'); c.seal.setAttribute('aria-hidden', 'true'); c.okT = el('span'); c.ok = el('p', 'fw-ok', null, c.seal, c.okT);
    c.note = el('input', 'fw-n'); c.note.type = 'text'; c.note.maxLength = NOTE_MAX; c.note.placeholder = T`Añadir una nota…`; c.note.spellcheck = false; c.note.autocomplete = 'off';
    c.note.setAttribute('aria-label', T`Nota para ${watch.short(id)} (solo en este navegador)`);
    c.note.onchange = () => { c.note.value = watch.setNote(id, c.note.value); };
    // la nota vive plegada tras un lápiz: solo ocupa sitio si hay algo escrito o se está escribiendo
    c.pen = btn('fw-pen', '✎', T`Añadir o cambiar la nota`); c.pen.setAttribute('aria-expanded', 'false');
    c.pen.onclick = () => { c.note.hidden = false; c.pen.setAttribute('aria-expanded', 'true'); c.note.focus(); };
    c.note.onblur = () => { if (!c.note.value.trim()) { c.note.hidden = true; c.pen.setAttribute('aria-expanded', 'false'); } };
    c.note.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); c.note.blur(); } };
    c.adv = el('p', 'fw-do');                    // «¿y ahora qué?»: una línea según el estado
    // «Avisarme aunque cierre la app» (Web Push): un interruptor por tx; la primera vez, antes, qué sale.
    // Ya activo: hasta cuándo y una prueba de verdad (la misma que en la vista de la tx).
    c.pu = el('div', 'fw-pu'); c.pu.hidden = true;
    if (push?.supported) {
      c.pb = btn('fw-pb'); c.pb.append(el('span', 'fw-sw'), el('span', '', T`Avisarme aunque cierre la app`));
      c.pb.title = T`Un aviso del sistema cuando se confirme, aunque cierres la app o bloquees la pantalla. Pasa por el servidor de avisos: ${push.host}`;
      c.pb.setAttribute('aria-pressed', 'false');
      c.pb.onclick = () => pushToggle(id, c);
      c.pst = el('p', 'fw-pst'); c.pst.setAttribute('role', 'status'); c.pst.setAttribute('aria-live', 'polite');
      c.pt = btn('fw-a fw-pt', T`Enviarme un aviso de prueba`); c.pt.hidden = true;
      c.ptn = el('p', 'fw-pst'); c.ptn.setAttribute('role', 'status'); c.ptn.setAttribute('aria-live', 'polite'); c.ptn.hidden = true;
      c.pr = pingRunner(push, (t, k) => { set(c.ptn, t); c.ptn.dataset.k = k; c.ptn.hidden = !t; });
      c.pt.onclick = () => { if (!push.busy(id)) c.pr.run(); };
      c.pu.append(c.pb, c.pst, c.pt, c.ptn);
    }
    c.root.append(el('header', 'fw-h', null, c.id, c.st, c.pen, c.x), c.rail, c.line, c.warn, c.ok, c.adv, c.pu, c.help, c.note);
    return c;
  }
  async function pushToggle(id, c) {
    if (push.busy(id)) return;
    if (push.has(id)) { await push.off(id); return; }
    if (!push.active) { consent(id, c); return; }               // primera vez en este dispositivo: antes, qué sale
    await push.on(id);
  }
  // Antes de la primera activación en este dispositivo: qué sale, a dónde, quién lo ve y cuánto dura
  // (lo mismo que dice la tarjeta de la tx). Nada se envía hasta pulsar «Activar el aviso».
  function consent(id, c) {
    if (c.pc) { c.pc.querySelector('button')?.focus(); return; }
    const ok = btn('fw-a fw-go', T`Activar el aviso`), no = btn('fw-a', T`Cancelar`), all = alwaysBox();
    all.root.hidden = push.auto;
    c.pc = el('div', 'fw-pc', null, el('b', '', T`Antes de activarlo`), ...consentBits(push), all.root, el('div', 'fw-acts', null, ok, no));
    c.pc.setAttribute('role', 'group'); c.pc.setAttribute('aria-label', T`Qué sale al activar el aviso con la app cerrada`);
    c.pb.setAttribute('aria-expanded', 'true');
    const close = () => { c.pc?.remove(); c.pc = null; c.pb.setAttribute('aria-expanded', 'false'); };
    no.onclick = () => { close(); c.pb.focus(); };
    // con este clic: el permiso (sin esperar nada antes), la suscripción y el envío
    ok.onclick = () => { const al = all.box.checked; close(); c.pb.focus(); activate(push, id, al); };
    c.pu.append(c.pc); ok.focus();
  }
  const set = (n, t) => { if (n.textContent !== t) n.textContent = t; };

  function paint(c, d) {
    const st = d.c ? 'conf' : d.gone ? 'gone' : d.stuck ? 'stuck' : d.i == null ? 'new' : d.i === 0 ? 'next' : 'queue';
    c.root.dataset.st = st;
    set(c.st, { conf: T`Confirmada`, gone: T`No está`, stuck: T`Atascada`, new: T`Buscándola…`, next: T`Próximo bloque`, queue: T`En cola` }[st]);
    const pend = !d.c && !d.gone && d.i != null;
    c.rail.hidden = !pend; c.line.hidden = !pend && !(d.rate > 0 && !d.c);
    if (pend) {
      const n = d.blocks, x = (n - Math.min(d.i, n - 1) - 0.5) / n * 100;
      c.rail.style.setProperty('--n', String(n)); c.rail.style.setProperty('--x', x.toFixed(1) + '%');
      c.rail.setAttribute('aria-label', d.i === 0 ? T`Entra en el próximo bloque` : d.rest ? T`Al fondo de la cola` : T`Le faltan unos ${d.i + 1} bloques`);
    }
    set(c.eta, pend ? (d.rest ? T`al fondo de la cola` : d.i === 0 ? etaText(d.eta) : T`~${d.i + 1} bloques · ${etaText(d.eta)}`) : '');
    set(c.fee, d.rate > 0 && !d.c ? `${fmtRate(d.rate)} sat/vB${d.cut > 0 ? T` · corte ${fmtRate(d.cut)}` : ''}` : '');
    // avisos prudentes: qué pasa, sin prometer nada
    const w = d.gone ? T`No está en el mempool de este servidor: reemplazada, descartada o aún sin propagar.`
      : d.stuck ? T`Lleva ${d.waited} bloques esperando${d.low ? T` y paga menos que el corte` : ''}.`
        : '';
    set(c.warn, w); c.warn.hidden = !w;
    const help = !d.c && !d.gone && (d.stuck || d.low);
    c.help.hidden = !help;
    if (help) {
      const target = next(), kid = d.fee != null && d.vsize > 0 && target > 0 ? cpfpChild({ fee: d.fee, vsize: d.vsize }, target, CHILD_VB) : null;
      set(c.helpT, T`Desde tu monedero: subir la fee (RBF, si lo permite) o gastar una de sus salidas con una hija que pague por las dos (CPFP)${kid ? T`: de ~${CHILD_VB} vB, a ≈ ${fmtRate(kid.rate)} sat/vB (${nf.format(kid.fee)} sats)` : ''}. Es una estimación: nadie puede asegurar cuándo entrará.`);
    } else c.help.open = false;
    c.ok.hidden = !d.c;
    if (d.c) set(c.okT, [d.c > 1 ? T`Confirmada en #${nf.format(d.c)}` : T`Confirmada`, d.took].filter(Boolean).join(' · '));
    const step = nextStepText(nextStep({ conf: d.c ? d.confs || true : 0, gone: d.gone, i: d.i, rest: d.rest, stuck: d.stuck, low: d.low }), d.confs);
    set(c.adv, step); c.adv.hidden = !step;
    if (c.pb) {
      const show = !d.c && !d.gone, on = push.has(d.id), busy = push.busy(d.id), last = push.last(d.id);
      c.pu.hidden = !show && !last;
      c.pb.hidden = !show;
      c.pb.setAttribute('aria-pressed', String(on));
      c.pb.classList.toggle('busy', !!busy);
      c.pb.setAttribute('aria-busy', String(!!busy));
      const t = busy ? busyText(push, d.id) : last ? push.whyText(last) : on && push.blocked ? push.whyText({ why: 'denied' }) : on ? onText(push, d.id) : '';
      set(c.pst, t); c.pst.hidden = !t; c.pst.dataset.k = last || (on && push.blocked) ? 'ko' : on && !busy ? 'ok' : '';
      c.pt.hidden = !show || !on || !!busy;
      if (c.pt.hidden && !c.ptn.hidden) { c.pr.stop(); set(c.ptn, ''); c.ptn.hidden = true; }
      if (!show && c.pc) { c.pc.remove(); c.pc = null; }
    }
    if (d.c && watch.fresh(d.id)) { c.root.classList.remove('just'); void c.root.offsetWidth; c.root.classList.add('just'); c.scroll = true; }
    if (document.activeElement !== c.note) { if (c.note.value !== (d.n || '')) c.note.value = d.n || ''; c.note.hidden = !d.n; c.pen.setAttribute('aria-expanded', String(!!d.n)); }
  }

  function update() {
    if (!open || !ui) return;
    const list = watch.cards(), n = list.length;
    set(ui.top, n ? T`${n} de ${watch.max} · solo en este navegador` : '');
    ui.top.hidden = !n; ui.empty.hidden = !!n; ui.acts.hidden = !n;
    ui.done.hidden = !list.some(d => d.c);
    ui.nf.hidden = !n || !watch.notify.supported || list.every(d => d.c);
    // pedido pero sin permiso (la petición no se vio, o está bloqueada): se dice cómo arreglarlo
    set(ui.nfh, watch.notify.on ? quietHint(!!push?.supported) : watch.notify.help);
    ui.nfh.hidden = ui.nf.hidden || !watch.notify.want;
    ui.pih.hidden = !push?.installFirst || !list.some(d => !d.c && !d.gone);
    ui.no.setAttribute('aria-pressed', String(!watch.notify.want)); ui.si.setAttribute('aria-pressed', String(watch.notify.want));
    const live = new Set();
    for (const d of list) {
      let c = cards.get(d.id);
      if (!c) { c = card(d.id); cards.set(d.id, c); ui.list.append(c.root); }
      paint(c, d); live.add(d.id);
    }
    for (const [id, c] of cards) if (!live.has(id)) { c.root.remove(); cards.delete(id); }
    // reordenar solo si hace falta y sin quitarle el foco a quien escribe una nota
    const want = list.map(d => cards.get(d.id).root), now = [...ui.list.children];
    if (want.some((r, i) => r !== now[i]) && !ui.list.contains(document.activeElement)) ui.list.replaceChildren(...want);
    for (const c of cards.values()) if (c.scroll) { c.scroll = false; c.root.scrollIntoView({ block: 'nearest' }); }   // la recién confirmada, a la vista
  }

  return {
    get isOpen() { return open; },
    update,
    // open(id): desde el 🔔 de la tx: se abre ya con el aviso de esa tx delante (el consentimiento, o activado si ya lo diste)
    open(id) {
      if (!ui) ui = build();
      if (!tools.isOpen) tools.open();
      open = true; update();
      tools.show(T`Siguiendo`, ui.root, () => { open = false; });
      const c = id && cards.get(id);
      if (c?.pb && !c.pb.hidden && !push.has(id) && !push.busy(id)) pushToggle(id, c);
    },
  };
}
