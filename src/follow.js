// «Siguiendo»: el panel de las txs que sigues (subvista de Herramientas). Una tarjeta por tx con
// su estado, dónde va en la cola, una espera aproximada, lo que paga frente al corte del próximo
// bloque y una nota tuya. Las que piden atención van arriba; las confirmadas se quedan abajo, con
// su sello, hasta que las quites. Aquí no se pide nada a la red: se pinta lo que watch.js ya sabe.
import { nf, trim0, fmtRate } from './format.js';
import { cpfpChild } from './calc.js';
import { etaText, watchCsv, NOTE_MAX, nextStep, nextStepText } from './follow-calc.js';
import { icon } from './icons.js';
import { T } from './i18n.js';
import { consentBits, busyText, onText, pingRunner } from './pushcard.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids); return n; };
const btn = (cls, text, title) => { const b = el('button', cls, text); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } return b; };
const CHILD_VB = 140;
const brief = id => id.slice(0, 6) + '…' + id.slice(-6);

// Solo comparar lecturas reales. El corte es una estimación del servidor, no una
// explicación de por qué un minero incluyó o dejó fuera una transacción.
const rateText = n => trim0(fmtRate(n));
export function changeText(d) {
  const p = d.prev;
  if (!p || d.review) return '';
  let text = '';
  if (d.c) {
    if (!p.c) text = T`Desde tu visita anterior, se incluyó en un bloque.`;
    else if (p.c > 1 && d.c > 1 && p.c !== d.c) text = T`El bloque pasó del #${nf.format(p.c)} al #${nf.format(d.c)}.`;
    else if (p.confs && d.confs && p.confs !== d.confs) text = T`Confirmaciones de ${nf.format(p.confs)} a ${nf.format(d.confs)}.`;
  } else if (d.gone && !p.gone) text = T`El servidor ya no la encuentra.`;
  else if (d.st === 'pend' && (p.c || p.gone)) text = T`El servidor vuelve a verla sin confirmar.`;
  else if (!d.gone && p.cut != null && d.cut != null && p.rate != null && d.rate != null) {
    const before = rateText(p.rate), now = rateText(d.rate), from = rateText(p.cut), to = rateText(d.cut);
    if (before !== now) text = T`La tarifa observada pasó de ${before} a ${now} sat/vB.`;
    else if (from !== to) text = T`Tu tarifa sigue en ${now} sat/vB. El corte pasó de ${from} a ${to}.`;
    else if (p.i != null && d.i != null && p.i !== d.i) text = T`La estimación pasó de ~${p.i + 1} a ~${d.i + 1} bloques.`;
  }
  return text && (p.gap || (!d.c && Date.now() - Math.max(p.at, d.checked || 0) > 90000)) ? T`${text} Hubo un intervalo sin seguimiento continuo.` : text;
}

// Misma lectura que cada tarjeta. Sin observación previa no se presupone ningún cambio.
export function sinceVisit(list) {
  let included = 0, other = 0;
  for (const d of list) {
    if (!d.prev || !changeText(d)) continue;
    if (d.c && !d.prev.c) included++;
    else other++;
  }
  if (!included && !other) return '';
  return [T`Desde la última visita a Siguiendo`, included && T`Nuevas inclusiones · ${included}`,
    other && T`Otros pagos con cambios · ${other}`].filter(Boolean).join('  /  ');
}

export function paymentGroups(list) {
  const groups = new Map();
  for (const d of list) {
    if (!d.group) continue;
    if (!groups.has(d.group)) groups.set(d.group, { name: d.group, goal: d.goal, total: 0, met: 0 });
    const g = groups.get(d.group);
    g.total++; if (d.met) g.met++;
  }
  return [...groups.values()].sort((a, b) => Number(a.met === a.total) - Number(b.met === b.total));
}

// watch: la lista (watch.js) · openTx(id) · say(texto): una nota breve · next(): fee para entrar en
// el próximo bloque (sat/vB) o null · save(nombre, texto, tipo): descarga un archivo local · search(): al buscador
// control(): el control «Avisos» (avisos.js) · push: el aviso con la app cerrada (push.js), tx a tx
export function createFollow({ tools, watch, openTx, say, next, save, search, control, push }) {
  let open = false, ui = null;
  const cards = new Map();                                        // id → { root, … }

  // La selección solo se reconstruye al abrir el formulario, nunca durante un sondeo.
  function groupEditor(u) {
    u.groups = el('div', 'fw-groups'); u.groups.setAttribute('aria-live', 'polite');
    u.add = btn('fw-a fw-new-group', T`Agrupar pagos`);
    u.add.setAttribute('aria-expanded', 'false');
    u.add.onclick = () => editGroup();
    u.name = el('input', 'fw-n'); u.name.type = 'text'; u.name.maxLength = NOTE_MAX;
    u.name.placeholder = T`Cobros de hoy`; u.name.autocomplete = 'off'; u.name.required = true;
    u.goal = el('input', 'fw-n'); u.goal.type = 'number'; u.goal.min = '1'; u.goal.max = '9999'; u.goal.required = true;
    u.choices = el('fieldset', 'fw-choices');
    u.error = el('p', 'fw-w'); u.error.setAttribute('role', 'alert');
    const ok = btn('fw-a fw-go', T`Guardar grupo`), cancel = btn('fw-a', T`Cancelar`);
    ok.type = 'submit';
    u.editor = el('form', 'fw-editor', null, el('div', 'fw-fields', null,
      el('label', '', T`Nombre del grupo`, u.name), el('label', '', T`Confirmaciones`, u.goal)),
      u.choices, u.error, el('div', 'fw-acts', null, ok, cancel));
    u.editor.hidden = true;
    cancel.onclick = closeEditor;
    u.editor.onkeydown = ev => {
      if (ev.key === 'Escape' && !ev.isComposing) { ev.preventDefault(); closeEditor(); }
    };
    u.editor.onsubmit = ev => {
      ev.preventDefault();
      const ids = u.checks.filter(x => x.checked).map(x => x.value);
      if (!ids.length) { set(u.error, T`Elige al menos un pago.`); u.checks[0]?.focus(); return; }
      if (!watch.group(ids, u.name.value, u.goal.valueAsNumber, u.editing)) {
        set(u.error, T`Elige un nombre de grupo nuevo.`); u.name.focus(); return;
      }
      closeEditor();
    };
  }

  function closeEditor() {
    ui.editor.hidden = true; ui.add.hidden = false; ui.add.setAttribute('aria-expanded', 'false');
    ui.choices.replaceChildren(); ui.checks = []; ui.add.focus();
  }
  function editGroup(group) {
    const u = ui;
    u.editing = group?.name || ''; u.name.value = u.editing; u.goal.value = group?.goal ?? 3;
    u.add.hidden = true; u.add.setAttribute('aria-expanded', 'true'); u.editor.hidden = false; set(u.error, '');
    u.choices.replaceChildren(el('legend', '', T`Pagos del grupo`));
    u.checks = watch.cards().map(d => {
      const input = el('input'); input.type = 'checkbox'; input.value = d.id;
      input.checked = !!group && d.group === group.name;
      const caption = [brief(d.id), d.n, d.group].filter(Boolean).join(' · ');
      u.choices.append(el('label', 'fw-all', null, input, el('span', '', caption)));
      return input;
    });
    u.name.focus();
  }
  function paintGroups(list) {
    const groups = paymentGroups(list);
    const key = JSON.stringify(groups);
    if (ui.groupKey === key || ui.groups.contains(document.activeElement)) return;
    ui.groupKey = key;
    ui.groups.replaceChildren(...groups.map(g => {
      const edit = btn('fw-a', T`Editar`, T`Editar grupo ${g.name}`);
      const remove = btn('fw-a', T`Desagrupar`, T`Desagrupar ${g.name} sin dejar de seguir los pagos`);
      edit.onclick = () => editGroup(g);
      remove.onclick = () => { closeEditor(); watch.ungroup(g.name); };
      return el('div', 'fw-gr', null, el('div', '', null, el('b', '', g.name),
        el('p', '', T`${g.met} de ${g.total} alcanzaron la meta de ${g.goal}`)), edit, remove);
    }));
  }

  // El filtro solo cambia la vista. Las operaciones sobre toda la lista se muestran en «Todas».
  function filterList(list) {
    const u = ui, confirmed = list.filter(d => d.c).length;
    const counts = [list.length, list.length - confirmed, confirmed];
    const matches = d => !u.mode || (u.mode === 2) === !!d.c;
    // Si cambia el estado de la tarjeta que se está editando, conservar el foco y la nota.
    if (!counts[u.mode] || list.length < 2 || list.some(d => !matches(d) && cards.get(d.id)?.root.contains(document.activeElement))) u.mode = 0;
    const key = counts.join('/') + '/' + u.mode;
    if (u.filterKey !== key) {
      u.filterKey = key;
      u.filter.hidden = list.length < 2;
      u.filters.forEach(({ button, number }, i) => {
        button.disabled = counts[i] === 0;
        button.setAttribute('aria-pressed', String(i === u.mode));
        set(number, String(counts[i]));
      });
    }
    u.acts.hidden = !list.length || !!u.mode;
    u.done.hidden = !confirmed;
    return matches;
  }

  function build() {
    const u = { root: el('div', 'fw fw-follow'), mode: 0 };
    u.changes = el('p', 'fw-delta');
    u.top = el('p', 'fw-top'); u.list = el('div', 'fw-list'); u.list.setAttribute('role', 'list');
    u.filter = el('div', 'fw-filter');
    u.filter.setAttribute('role', 'group'); u.filter.setAttribute('aria-label', T`Transacciones`);
    u.filters = [T`Todas`, T`No confirmadas`, T`Confirmadas`].map((label, i) => {
      const button = btn('', label), number = el('b', 'num');
      button.append(number); u.filter.append(button);
      button.onclick = () => { if (u.mode !== i) { u.mode = i; update(); } };
      return { button, number };
    });
    // vacío: qué es esto, cómo se empieza y un botón que te lleva al buscador
    u.go = btn('fw-a fw-go', T`Buscar una tx`); u.go.onclick = () => search();
    u.empty = el('div', 'fw-empty', null, el('b', '', T`Aún no sigues ninguna transacción`),
      el('p', '', T`Abre una tx y pulsa «☆ Seguir». La lista no sale de este navegador.`), u.go);
    u.csv = btn('fw-a', T`Exportar CSV`); u.done = btn('fw-a', T`Quitar confirmadas`); u.wipe = btn('fw-a', T`Vaciar`);
    u.acts = el('div', 'fw-acts', null, u.csv, u.done, u.wipe);
    u.csv.onclick = () => { save(`live-blocks-seguidas-${new Date().toISOString().slice(0, 10)}.csv`, watchCsv(watch.list.map(w => ({ ...w, gone: w.st === 'gone' }))), 'text/csv'); say(T`CSV guardado en tu equipo ✓`); };
    u.done.onclick = () => { watch.clearDone(); u.root.closest('section')?.focus(); };
    let arm = 0;                                                  // «Vaciar» pide un segundo toque
    u.wipe.onclick = () => {
      if (!arm) { u.wipe.textContent = T`¿Seguro? Vaciar`; u.wipe.classList.add('warn'); arm = setTimeout(() => { arm = 0; u.wipe.textContent = T`Vaciar`; u.wipe.classList.remove('warn'); }, 3000); return; }
      clearTimeout(arm); arm = 0; u.wipe.textContent = T`Vaciar`; u.wipe.classList.remove('warn'); watch.clear(); u.root.closest('section')?.focus();
    };
    // «Avisos»: el mismo control que en Ajustes (Apagados · Con la app abierta · También cerrada)
    u.nv = control?.() || null;
    groupEditor(u);
    const head = el('div', 'fw-head', null, u.top, u.add);
    u.root.append(...[head, u.changes, u.empty, u.editor, u.groups, u.filter, u.list, u.nv?.root, u.acts].filter(Boolean));
    return u;
  }

  function card(id) {
    const c = { root: el('article', 'fw-c') };
    c.root.setAttribute('role', 'listitem');
    c.id = btn('fw-id'); c.id.append(icon('star', 14), el('span', 'num', brief(id)));
    c.id.title = T`Ver la transacción`; c.id.setAttribute('aria-label', T`Ver la transacción ${watch.short(id)}`); c.id.onclick = () => { tools.close(false); openTx(id); };
    c.st = el('span', 'fw-st');
    c.group = el('p', 'fw-group'); c.change = el('p', 'fw-change');
    c.x = btn('fw-x', '×', T`Dejar de seguir`);
    c.x.onclick = () => {
      const visible = () => [...ui.list.querySelectorAll('.fw-c:not([hidden]) .fw-id')];
      const i = visible().indexOf(c.id);
      watch.remove(id);
      const rest = visible();
      (rest[Math.min(i, rest.length - 1)] || ui.go).focus();
    };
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
    c.note.onkeydown = ev => {
      if (ev.isComposing || !['Enter', 'Escape'].includes(ev.key)) return;
      ev.preventDefault();
      if (ev.key === 'Escape') c.note.value = watch.info(id)?.n || '';
      c.pen.focus();
    };
    c.root.onanimationend = ev => { if (ev.target === c.root) c.root.classList.remove('just'); };
    c.adv = el('p', 'fw-do');                    // «¿y ahora qué?»: una línea según el estado
    // «Con la app cerrada» (Web Push): un interruptor por tx; la primera vez, antes, qué sale.
    // Ya activo: hasta cuándo y una prueba de verdad (la misma que en la vista de la tx).
    c.pu = el('div', 'fw-pu'); c.pu.hidden = true;
    if (push?.supported) {
      c.pb = btn('fw-pb'); c.pb.append(el('span', 'fw-sw'), el('span', '', T`Con la app cerrada`));
      c.pb.setAttribute('aria-pressed', 'false');
      c.pb.onclick = () => pushToggle(id, c);
      c.pst = el('p', 'fw-pst'); c.pst.setAttribute('role', 'status'); c.pst.setAttribute('aria-live', 'polite');
      c.pt = btn('fw-a fw-pt', T`Aviso de prueba`); c.pt.hidden = true;
      c.ptn = el('p', 'fw-pst'); c.ptn.setAttribute('role', 'status'); c.ptn.setAttribute('aria-live', 'polite'); c.ptn.hidden = true;
      c.pr = pingRunner(push, (t, k) => { set(c.ptn, t); c.ptn.dataset.k = k; c.ptn.hidden = !t; });
      c.pt.onclick = () => { if (!push.busy(id)) c.pr.run(); };
      c.pu.append(c.pb, c.pst, c.pt, c.ptn);
    }
    c.root.append(el('header', 'fw-h', null, c.id, c.st, c.pen, c.x), c.group, c.rail, c.line, c.warn, c.ok, c.change, c.adv, c.pu, c.help, c.note);
    return c;
  }
  async function pushToggle(id, c) {
    if (push.switching || push.busy(id)) return;
    if (push.has(id)) { await push.off(id); return; }
    if (!push.active && !push.consented && !push.auto) { consent(id, c); return; }               // primera vez en este dispositivo: antes, qué sale
    await push.on(id);
  }
  // Antes de la primera activación en este dispositivo: qué sale, a dónde, quién lo ve y cuánto dura
  // (lo mismo que dice la tarjeta de la tx). Nada se envía hasta pulsar «Activar el aviso».
  function consent(id, c) {
    if (c.pc) { c.pc.querySelector('button')?.focus(); return; }
    const destination = push.destination;
    const ok = btn('fw-a fw-go', T`Activar el aviso`), no = btn('fw-a', T`Cancelar`);
    c.pc = el('div', 'fw-pc', null, ...consentBits(push), el('div', 'fw-acts', null, ok, no));
    c.pc.setAttribute('role', 'group'); c.pc.setAttribute('aria-label', T`Qué sale al activar el aviso con la app cerrada`);
    c.pb.setAttribute('aria-expanded', 'true');
    const close = () => { c.pc?.remove(); c.pc = null; c.pb.setAttribute('aria-expanded', 'false'); };
    no.onclick = () => { close(); c.pb.focus(); };
    // con este clic: el permiso (sin esperar nada antes), la suscripción y el envío
    ok.onclick = () => { close(); c.pb.focus(); if (!push.switching && push.destination === destination) push.on(id); else update(); };
    c.pu.append(c.pc); ok.focus();
  }
  const set = (n, t) => { if (n.textContent !== t) n.textContent = t; };

  function paint(c, d) {
    const st = d.review ? 'review' : d.c ? 'conf' : d.gone ? 'gone' : d.stuck ? 'stuck' : d.i == null ? 'new' : d.i === 0 ? 'next' : 'queue';
    c.root.dataset.st = st;
    const confirmed = d.group ? (d.met ? T`Meta de ${d.goal} cumplida` : T`Incluida`) : T`Confirmada`;
    set(c.st, { review: T`Volviendo a comprobar`, conf: confirmed, gone: T`No está`, stuck: T`Atascada`, new: T`Buscándola…`, next: T`Próximo bloque`, queue: T`En cola` }[st]);
    set(c.group, d.group ? [d.group, d.review || d.c && d.confs == null ? T`Meta de ${d.goal}` : T`${nf.format(d.confs || 0)} de ${d.goal} confirmaciones`].join(' · ') : '');
    c.group.hidden = !d.group;
    const change = changeText(d); set(c.change, change); c.change.hidden = !change;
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
    const w = d.review ? T`La confirmación del bloque #${nf.format(d.review)} está en revisión.` : d.gone ? T`No está en el mempool de este servidor: reemplazada, descartada o aún sin propagar.`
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
    const step = d.group && d.c ? '' : nextStepText(nextStep({ conf: d.c ? d.confs || true : 0, gone: d.gone, i: d.i, rest: d.rest, stuck: d.stuck, low: d.low }), d.confs);
    set(c.adv, step); c.adv.hidden = !step;
    if (c.pb) {
      const show = !d.c && !d.gone && !d.review, on = push.has(d.id), busy = push.busy(d.id), last = push.last(d.id);
      c.pu.hidden = !show && !last;
      c.pu.inert = push.switching;
      c.pb.title = T`Avisa al confirmarse también con la app cerrada. Pasa por el servidor de avisos: ${push.host}`;
      const destination = push.destination;
      c.pb.hidden = !show;
      c.pb.setAttribute('aria-pressed', String(on));
      c.pb.classList.toggle('busy', !!busy);
      c.pb.setAttribute('aria-busy', String(!!busy));
      const t = busy ? busyText(push, d.id) : last ? push.whyText(last) : on && push.blocked ? push.whyText({ why: 'denied' }) : on ? onText(push, d.id) : '';
      set(c.pst, t); c.pst.hidden = !t; c.pst.dataset.k = last || (on && push.blocked) ? 'ko' : on && !busy ? 'ok' : '';
      c.pt.hidden = !show || !on || !!busy;
      if (c.pt.hidden && !c.ptn.hidden) { c.pr.stop(); set(c.ptn, ''); c.ptn.hidden = true; }
      if (c.pc && (!show || on || push.switching || c.destination !== destination)) {
        c.pc.remove(); c.pc = null; c.pb.setAttribute('aria-expanded', 'false');
      }
      c.destination = destination;
    }
    // Una confirmación no debe mover la hoja mientras se lee o se escribe.
    if (d.c && watch.fresh(d.id)) c.root.classList.add('just');
    if (document.activeElement !== c.note) { if (c.note.value !== (d.n || '')) c.note.value = d.n || ''; c.note.hidden = !d.n; c.pen.setAttribute('aria-expanded', String(!!d.n)); }
  }

  function update() {
    if (!open || !ui) return;
    const list = watch.cards(), n = list.length;
    set(ui.top, n ? T`${n} de ${watch.max} · solo en este navegador` : '');
    const delta = sinceVisit(list); set(ui.changes, delta); ui.changes.hidden = !delta;
    ui.top.hidden = !n; ui.empty.hidden = !!n;
    const matches = filterList(list);
    if (!ui.editor.hidden && (ui.checks.length !== n || ui.checks.some(x => !watch.has(x.value)))) closeEditor();
    ui.add.hidden = !n || !ui.editor.hidden;
    paintGroups(list);
    if (ui.nv) { ui.nv.root.classList.toggle('nv-off', !n || list.every(d => d.c)); ui.nv.paint(); }
    const live = new Set();
    for (const d of list) {
      let c = cards.get(d.id);
      if (!c) { c = card(d.id); cards.set(d.id, c); ui.list.append(c.root); }
      c.root.hidden = !matches(d);
      paint(c, d); live.add(d.id);
    }
    for (const [id, c] of cards) if (!live.has(id)) { c.root.remove(); cards.delete(id); }
    // reordenar solo si hace falta y sin quitarle el foco a quien escribe una nota
    const want = list.map(d => cards.get(d.id).root), now = [...ui.list.children];
    if (want.some((r, i) => r !== now[i]) && !ui.list.contains(document.activeElement)) ui.list.replaceChildren(...want);
  }

  const remember = () => { if (open) watch.remember(); };
  addEventListener('pagehide', remember);
  document.addEventListener('visibilitychange', () => { if (document.hidden) remember(); });

  return {
    get isOpen() { return open; },
    update,
    // open(id): desde el 🔔 de la tx: se abre ya con el aviso de esa tx delante (el consentimiento, o activado si ya lo diste)
    open(id) {
      if (!ui) ui = build();
      if (!tools.isOpen) tools.open();
      open = true; ui.mode = 0; update();
      tools.show(T`Siguiendo`, ui.root, () => { remember(); open = false; });
      const c = id && cards.get(id);
      if (c?.pb && !c.pb.hidden && !push.has(id) && !push.busy(id)) pushToggle(id, c);
    },
  };
}
