// «Tu actividad» (Herramientas → Transacciones): lo que la app ya sabe de lo que sigues, apuntado solo en
// este navegador (lb.log) y resumido por hoy, 7 y 30 días: txs confirmadas, cuánto esperaron, la fee que
// pagaron, las que salieron del mempool y los pagos que llegaron a tus direcciones, con una lista corta
// para abrir cada tx. Aquí no se pide nada a la red: watch.js («Siguiendo») y addrs.js («Direcciones»)
// cuentan lo que ya han visto con sus consultas de siempre; aquí solo se apunta, se suma y se pinta. Las
// cuentas están en journal.js (puras, con tests). lb.log no va en la copia de seguridad general.
//
// Y el aviso de que una tx que sigues ha salido del mempool (reemplazada o descartada): una nota en la
// app mientras está abierta —«Mientras no mirabas…» si pasó con la pestaña oculta o la app cerrada, al
// volver— y, si tienes los avisos del sistema y no miras, una notificación. Con la app cerrada, nada.
import { T, onLang } from './i18n.js';
import { nf, fmtUSD, fmtShort, isUtc } from './format.js';
import { show } from './notify.js';
import { fmtAmt } from './addrwatch.js';
import { LOG_KEY, LOG_MAX, LOG_DAYS, WINDOWS, loadLog, saveLog, addEvent, confEvent, addrEvent, pastEvents, stats, bySource, perDay, fmtWait, summaryText, lineOf } from './journal.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const btn = (cls, text, label) => { const b = el('button', cls, text); b.type = 'button'; if (label) { b.title = label; b.setAttribute('aria-label', label); } return b; };
const set = (n, t) => { if (n.textContent !== t) n.textContent = t; };
const brief = id => id.slice(0, 8) + '…' + id.slice(-6);
const SHOW = 6;                                            // filas de «Lo último» antes de «Ver todo»

// tools · store (lb.*) · usd(): el precio que ya tiene la app, o null · notify(): el ajuste de avisos del
// sistema (watch.notify) · say(texto, ms): nota en la app · openTx(txid) · name(abreviada): el nombre que
// le diste a esa dirección, o '' · has(): { txs, addrs } que sigues ahora · openFollow() · openAddrs() ·
// onChange(): algo cambió (para el menú) · quiet(): modo pantalla (la nota en la app, sin el txid)
export function createRecap({ tools, store, usd, notify, say, openTx, name, has, openFollow, openAddrs, onChange, quiet }) {
  let state = loadLog(store.get(LOG_KEY));
  let ui = null, open = false, days = 7, all = false, source = 0, armWipe = 0, armOff = 0;
  const zone = () => (isUtc() ? 'UTC' : undefined);

  // ---------- el registro ----------
  // Antes de apuntar se relee lo guardado: otra pestaña de la app puede haber apuntado algo.
  const reload = () => { state = loadLog(store.get(LOG_KEY)); };
  const persist = () => { const raw = saveLog(state); if (raw) store.set(LOG_KEY, raw); else store.del(LOG_KEY); };
  function add(e) {
    if (!e) return;
    reload();
    if (state.off) return;
    const r = addEvent(state.list, e, Date.now());
    if (!r.added) return;
    state.list = r.list; persist(); paint(); onChange?.();
  }
  function setKeep(on) {
    state = on ? { off: false, list: [] } : { off: true, list: [] };
    persist(); paint(); onChange?.();
  }
  function wipe() { reload(); state.list = []; persist(); paint(); onChange?.(); }
  addEventListener('storage', ev => { if (ev.key === LOG_KEY || ev.key === null) { reload(); paint(); } });

  // ---------- el aviso: una tx que sigues ha salido del mempool ----------
  // Se juntan las que lleguen seguidas (la ronda de «Siguiendo» va de una en una) y, si la página está
  // oculta, la nota espera a que vuelvas. seen: la última vez que se la vio esperando en esta sesión; si
  // fue antes de que volvieras a la página (o no se la vio: la app estaba cerrada), pasó «mientras no mirabas».
  let queue = [], qT = 0, backAt = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    backAt = Date.now();
    if (queue.length) { clearTimeout(qT); qT = setTimeout(flush, 800); }
  });
  function lost(r) {
    const away = document.hidden || !document.hasFocus(), n = notify?.();
    if (n?.on && away && !quiet?.()) show(T`Tx fuera del mempool`, { body: T`${brief(r.id)} ya no está en el mempool: reemplazada (RBF) o descartada. Mira tu monedero.`, tag: 'lb-gone-' + r.id, data: { tx: r.id }, requireInteraction: true, vibrate: [200, 100, 200] }).catch(() => {});
    queue.push({ id: r.id, late: document.hidden || !(r.seen > 0) || r.seen < backAt });
    clearTimeout(qT); qT = setTimeout(flush, 1500);
  }
  function flush() {
    if (document.hidden || !queue.length) return;            // al volver
    const q = queue, n = q.length; queue = [];
    if (quiet?.()) return;
    say?.(q.some(x => x.late)
      ? (n === 1 ? T`Mientras no mirabas, una tx que sigues salió del mempool: reemplazada (RBF) o descartada. Mira tu monedero.` : T`Mientras no mirabas, ${n} txs que sigues salieron del mempool: reemplazadas (RBF) o descartadas. Mira tu monedero.`)
      : n > 1 ? T`${n} txs que sigues ya no están en el mempool: reemplazadas (RBF) o descartadas. Mira tu monedero.`
        : T`La tx ${brief(q[0].id)} ya no está en el mempool: reemplazada (RBF) o descartada. Mira tu monedero.`, 10000);
  }

  // ---------- la vista ----------
  function seg(label, opts) {
    const s = el('span', 'sgc'), row = el('div', 'tl-i tl-seg rs-keep', null, el('span', 'tl-l', label), s);
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', label);
    const bs = opts.map(o => { const b = btn('', o.label); b.onclick = o.run; s.append(b); return b; });
    return { row, bs };
  }
  function build() {
    const u = { root: el('div', 'fw rs') };
    u.root.tabIndex = -1;
    // periodo: hoy, 7 o 30 días naturales, en la zona de las fechas (Preferencias → Hora)
    u.seg = el('div', 'sgc rs-per'); u.seg.setAttribute('role', 'group'); u.seg.setAttribute('aria-label', T`Periodo`);
    u.per = WINDOWS.map(d => {
      const b = btn('', d === 1 ? T`Hoy` : T`${d} días`);
      b.onclick = () => { if (days === d) return; days = d; all = false; paint(); };
      u.seg.append(b); return [d, b];
    });
    u.zone = el('span', 'rs-z');
    u.top = el('div', 'rs-top', null, u.seg, u.zone);
    u.say = el('p', 'rs-say'); u.say.setAttribute('role', 'status'); u.say.setAttribute('aria-live', 'polite');
    // vacío: qué es esto y por dónde se empieza
    u.go1 = btn('fw-a fw-go', T`Abrir Siguiendo`); u.go1.onclick = () => openFollow?.();
    u.go2 = btn('fw-a', T`Abrir Direcciones`); u.go2.onclick = () => openAddrs?.(); u.go2.hidden = !openAddrs;
    u.empty = el('div', 'fw-empty', null, el('b', '', T`Aún no hay nada que resumir`),
      el('p', '', T`Aquí se apunta lo que pasa con lo que sigues: confirmaciones, esperas, fees y pagos. Solo en este navegador.`),
      el('div', 'fw-acts', null, u.go1, u.go2));
    // las cifras
    u.txG = el('dl', 'rs-g'); u.txS = el('section', 'rs-s', null, el('h3', '', T`Txs que sigues`), u.txG);
    u.adG = el('dl', 'rs-g'); u.adS = el('section', 'rs-s', null, el('h3', '', T`Tus direcciones`), u.adG);
    u.bars = el('div', 'rs-bars'); u.bars.setAttribute('role', 'img');
    u.bk0 = el('span'); u.barS = el('section', 'rs-s', null, el('h3', '', T`Por día`), u.bars, el('p', 'rs-bk', null, u.bk0, el('span', '', T`hoy`)));
    // lo último, de más nuevo a más viejo
    u.list = el('ol', 'rs-l'); u.list.setAttribute('aria-label', T`Lo último, de más nuevo a más viejo`);
    u.filter = el('div', 'rs-log-filter');
    u.filter.setAttribute('role', 'group'); u.filter.setAttribute('aria-label', T`Lo último`);
    u.filters = [T`Todas`, T`Transacciones`, T`Direcciones`].map((label, i) => {
      const button = btn('', label);
      button.onclick = () => { if (i !== source) { source = i; all = false; paintList(u); } };
      u.filter.append(button); return button;
    });
    u.more = btn('fw-a rs-more'); u.more.setAttribute('aria-expanded', 'false');
    u.more.onclick = () => {
      all = !all;
      paintList(u, true);
      u.list.children[all ? SHOW : 0]?.querySelector('button')?.focus();
    };
    u.lS = el('section', 'rs-s', null, el('h3', '', T`Lo último`), u.filter, u.list, el('div', 'fw-acts', null, u.more));
    // el registro: qué guarda, dónde, cuánto, apagarlo y borrarlo
    u.keep = seg(T`Guardar el registro`, [{ label: T`No`, run: () => keepOff() }, { label: T`Sí`, run: () => { clearArm(); if (state.off) setKeep(true); } }]);
    u.what = el('p', 'pf-n rs-n');
    u.wipe = btn('fw-a', T`Borrar el registro`);
    u.wipe.onclick = () => {
      if (!armWipe) { set(u.wipe, T`¿Seguro? Borrar`); u.wipe.classList.add('warn'); armWipe = setTimeout(() => { armWipe = 0; set(u.wipe, T`Borrar el registro`); u.wipe.classList.remove('warn'); }, 3000); return; }
      clearTimeout(armWipe); armWipe = 0; set(u.wipe, T`Borrar el registro`); u.wipe.classList.remove('warn'); wipe(); u.root.focus();
    };
    u.acts = el('div', 'fw-acts', null, u.wipe);
    u.how = el('p', 'pf-n rs-n', T`Con la app cerrada no se apunta nada; al abrirla se pone al día.`);
    u.cfg = el('section', 'rs-s rs-cfg', null, el('h3', '', T`El registro`), u.keep.row, u.what, u.acts, u.how);
    u.root.append(u.top, u.say, u.empty, u.txS, u.adS, u.barS, u.lS, u.cfg);
    return u;
  }
  // «No» con algo apuntado pide un segundo toque: apagarlo borra lo que hay
  function clearArm() { if (!armOff) return; clearTimeout(armOff); armOff = 0; if (ui) set(ui.keep.bs[0], T`No`); ui?.keep.bs[0].classList.remove('warn'); }
  function keepOff() {
    if (state.off) return;
    if (state.list.length && !armOff) {
      set(ui.keep.bs[0], T`¿Borrar y apagar?`); ui.keep.bs[0].classList.add('warn');
      armOff = setTimeout(clearArm, 3000); return;
    }
    clearArm(); setKeep(false); ui?.keep.bs[0].focus();
  }

  const tile = (label, value, sub, act) => el('div', 'rs-i', null, el('dt', '', label), el('dd', 'num', value), sub ? el('dd', 'rs-sub', sub) : null, act || null);
  function txTiles(s) {
    const tiles = [tile(T`Confirmadas`, nf.format(s.conf))];
    tiles.push(tile(T`Espera media`, s.waitN ? fmtWait(s.waitAvg) : '—', s.waitN ? T`mediana ${fmtWait(s.waitMed)}` : s.conf ? T`sin datos de espera` : ''));
    let see = null;
    if (s.waitMaxId) { see = btn('ad-tx rs-tx', T`Ver la tx`); see.setAttribute('aria-label', T`Ver la tx ${s.waitMaxId.slice(0, 8)}…${s.waitMaxId.slice(-6)}`); see.onclick = () => openTx(s.waitMaxId); }
    tiles.push(tile(T`La que más esperó`, s.waitMax != null ? fmtWait(s.waitMax) : '—', '', see ? el('dd', 'rs-act', null, see) : null));
    const p = usd?.(), miss = s.conf - s.feeN;
    tiles.push(tile(T`Fee total pagada`, s.feeN ? `${nf.format(s.fee)} sats` : '—',
      [s.feeN && p > 0 ? T`≈ ${fmtUSD(s.fee / 1e8 * p)} al precio de ahora` : '', miss > 0 && s.feeN ? T`${miss} sin fee conocida` : ''].filter(Boolean).join(' · ')));
    tiles.push(tile(T`Fuera del mempool`, nf.format(s.gone), T`reemplazadas (RBF) o descartadas`));
    return tiles;
  }
  function addrTiles(s) {
    return [tile(T`Pagos recibidos`, nf.format(s.recv), s.recv ? [fmtAmt(s.recvAmt), s.recvOk === s.recv ? T`todos confirmados` : T`${s.recvOk} de ${s.recv} confirmados`].join(' · ') : ''),
      tile(T`Reemplazados o desaparecidos`, nf.format(s.moved), T`pagos de o a tus direcciones`)];
  }
  function row(e) {
    const l = lineOf(e, e.a ? name?.(e.a) || null : null), li = el('li', 'rs-r');
    li.dataset.k = e.k;
    const tm = el('time', 'rs-tm num', fmtShort(Math.floor(e.t / 1000))); tm.dateTime = new Date(e.t).toISOString();
    const b = btn('ad-tx rs-tx', T`Ver la tx`); b.setAttribute('aria-label', T`Ver la tx ${e.id.slice(0, 8)}…${e.id.slice(-6)}`); b.onclick = () => openTx(e.id);
    li.append(el('p', 'rs-rh', null, tm, el('span', 'rs-k', l.tag)), el('p', 'rs-t', l.text), b);
    return li;
  }

  function paintList(u, toggle = false) {
    const events = u.sources[source];
    u.filters.forEach((b, i) => b.setAttribute('aria-pressed', String(i === source)));
    // Al ampliar o recoger, no repetir las cuentas ni reconstruir las seis primeras filas.
    if (!toggle) u.list.replaceChildren(...(all ? events : events.slice(0, SHOW)).map(row));
    else if (all) u.list.append(...events.slice(SHOW).map(row));
    else while (u.list.children.length > SHOW) u.list.lastChild.remove();
    u.more.hidden = events.length <= SHOW;
    set(u.more, all ? T`Ver menos` : T`Ver todo (${events.length})`);
    u.more.setAttribute('aria-expanded', String(all));
  }
  function paint() {
    if (!open || !ui) return;
    const u = ui, now = Date.now(), z = zone(), s = stats(state.list, { now, zone: z, days }), h = has?.() || { txs: 0, addrs: 0 };
    const none = !state.list.length, off = state.off;
    for (const [d, b] of u.per) b.setAttribute('aria-pressed', String(d === days));
    set(u.zone, isUtc() ? T`días en UTC` : T`días en tu hora local`);
    u.top.hidden = none || off;
    u.empty.hidden = !none || off;
    set(u.say, off ? T`Registro apagado: no se apunta nada.` : none ? '' : summaryText(s, days));
    u.say.hidden = !u.say.textContent;
    // las cifras: las de txs si sigues alguna o hubo algo; las de direcciones, igual
    const showTx = !none && !off && (s.conf > 0 || s.gone > 0 || h.txs > 0), showAd = !none && !off && (s.recv > 0 || s.moved > 0 || h.addrs > 0);
    u.txS.hidden = !showTx; u.adS.hidden = !showAd;
    if (showTx) u.txG.replaceChildren(...txTiles(s));
    if (showAd) u.adG.replaceChildren(...addrTiles(s));
    // por día (7 y 30): una barrita por día, la de hoy en naranja
    u.barS.hidden = none || off || days === 1 || !s.n;
    if (!u.barS.hidden) {
      const c = perDay(state.list, { now, zone: z, days }), max = Math.max(1, ...c), total = c.reduce((a, b) => a + b, 0);
      u.bars.replaceChildren(...c.map((v, i) => { const b = el('i', v ? (i === c.length - 1 ? 'rs-bt' : '') : 'rs-b0'); b.style.setProperty('--h', (v / max).toFixed(3)); return b; }));
      u.bars.setAttribute('aria-label', T`Novedades por día en los últimos ${days} días: ${total} en total; como mucho ${Math.max(...c)} en un día.`);
      set(u.bk0, T`hace ${days - 1} días`);
    }
    // lo último
    u.lS.hidden = none || off || !s.n;
    const { txs, addrs } = bySource(s.events);
    u.sources = [s.events, txs, addrs];
    u.filter.hidden = !txs.length || !addrs.length;
    if (u.filter.hidden) source = 0;
    paintList(u);
    // el registro
    u.keep.bs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === (off ? 0 : 1))));
    set(u.what, off ? '' : T`Solo en este navegador: ${nf.format(state.list.length)} de ${LOG_MAX} novedades, ${LOG_DAYS} días como mucho. No va en la copia de seguridad.`);
    u.what.hidden = off; u.how.hidden = off;
    u.acts.hidden = off || none;
  }

  // cambio de idioma con la vista abierta: se rehace entera (las cifras cambian de formato)
  onLang(() => { if (!ui) return; const old = ui.root, had = old.contains(document.activeElement); ui = build(); if (open) { old.replaceWith(ui.root); paint(); if (had) ui.root.focus(); } });

  return {
    // de watch.js: { k: 'conf', … } al confirmarse una tx que sigues; { k: 'gone', id, seen } al salir del mempool
    log(r) {
      if (!r || typeof r.id !== 'string') return;
      if (r.k === 'conf') add(confEvent(r, Date.now()));
      else if (r.k === 'review' || r.k === 'pending') add({ k: r.k, t: Date.now(), id: r.id, h: r.h });
      else if (r.k === 'gone') { add({ k: 'gone', t: Date.now(), id: r.id }); lost(r); }
    },
    // de addrs.js: los avisos de una dirección en una ronda y, al volver a abrir, sus movimientos nuevos
    logAddr(addr, evs, past) {
      const now = Date.now();
      for (const e of evs || []) add(addrEvent(e, addr, now));
      for (const e of pastEvents(past, addr, now)) add(e);
    },
    // una línea para el menú
    get note() {
      if (state.off) return T`apagado`;
      if (!state.list.length) return T`nada todavía`;
      const n = perDay(state.list, { zone: zone(), days: 7 }).reduce((total, daily) => total + daily, 0);
      return !n ? T`nada en 7 días` : n === 1 ? T`1 novedad en 7 días` : T`${n} novedades en 7 días`;
    },
    open() {
      reload();
      if (!ui) ui = build();
      if (!tools.isOpen) tools.open();
      open = true; all = false; source = 0; paint();
      tools.show(T`Tu actividad`, ui.root, () => { open = false; clearArm(); });
    },
    update: paint,
  };
}
