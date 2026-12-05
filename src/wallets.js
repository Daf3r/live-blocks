// «Carteras (xpub)», en pruebas: el panel y el ritmo, dentro de «Direcciones». Solo se descarga si
// enciendes el interruptor (Herramientas → Ajustes → «Carteras (xpub)», lb.xpubon): addrs.js lo importa
// entonces, y hasta ese momento no existe ni una línea de esto en la página.
// Hasta 3 carteras (una xpub/ypub/zpub o un descriptor): las direcciones se derivan aquí y se pregunta
// por cada una al servidor PRINCIPAL que elegiste —nunca al respaldo ni al de avisos—, de una en una y con
// el presupuesto de walletscan.js (como mucho 12 por minuto entre todas). La clave no sale nunca de este
// navegador; solo se guarda (lb.xpub) si marcas «Recordarla en este navegador», y nunca va en la copia de
// seguridad, en un enlace ni en el diagnóstico. Antes de buscar se dice cuánto va a pedir y quién lo verá,
// y con un servidor que no confirmaste para esa cartera no se pregunta nada.
import { W, STORE_KEY, createGate, sleeper, newWallet, scan, pollRound, roundDelay, estimate, scanProgress, totals, recentTxs, lastOf, loadRecent,
  loadWallets, saveWallets, keyWhy, whatText, walletName, walletType, serverText, perMin } from './walletscan.js';
import { parseKey, shortKey, TYPES, canDerive } from './xpub.js';
import { fmtAmt, fmtSigned, eventText } from './addrwatch.js';
import { cleanNote, NOTE_MAX } from './follow-calc.js';
import { show } from './notify.js';
import { ago, nf, fix } from './format.js';
import { T } from './i18n.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const btn = (cls, text, label) => { const b = el('button', cls, text); b.type = 'button'; if (label) { b.title = label; b.setAttribute('aria-label', label); } return b; };
const set = (n, t) => { if (n.textContent !== t) n.textContent = t; };
const stopped = () => Object.assign(new Error('paused'), { stopped: true });
const rate = v => (v < 10 ? fix(v, 1) : nf.format(Math.round(v)));
let uid = 0;

// server(): { name, own, pub, backup } del principal (null con la pantalla bloqueada) · get(ruta, { ms, max,
// signal, tag }): JSON del PRINCIPAL · tip(): altura · notify: el ajuste de avisos del sistema · say(texto,
// ms) · openTx(txid) · quiet(): no anunciar nada (modo pantalla) · onChange(): algo cambió (panel y menú)
export function createWallets({ store, server, get, tip, notify, say, openTx, quiet, onChange }) {
  const gate = createGate();
  let ws = loadWallets(store.get(STORE_KEY)), dead = false, box = null, flash = null;
  const cards = new Map();
  const sv = () => server?.() || null;
  const host = () => sv()?.name || T`el servidor`;
  // a cada cartera solo se le pregunta al servidor que confirmaste para ella
  const okFor = w => !!sv() && w.ok === sv().name;
  const halted = () => (!sv() ? 'off' : sv().backup ? 'backup' : typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : null);
  const away = () => document.hidden && !notify?.on;                   // en segundo plano sin avisos: nada
  const can = w => !dead && ws.includes(w) && !w.z && okFor(w) && !halted() && !away();
  const persist = () => { if (ws.some(w => w.keep)) store.set(STORE_KEY, saveWallets(ws)); else store.del(STORE_KEY); };
  const io = {
    gate, now: () => Date.now(), tip: () => tip?.() || 0, sleep: sleeper,
    // justo antes de cada petición: si ya no se puede (bloqueada, respaldo, sin red, en segundo plano), no sale
    get: (path, o) => (halted() || away() ? Promise.reject(stopped()) : get(path, { ...o, tag: 'wallet' })),
  };

  // ---------- el ritmo ----------
  async function run(w) {
    clearTimeout(w.timer); w.timer = 0;
    if (dead || w.busy || !ws.includes(w)) return;
    if (!can(w)) { later(w); return; }
    w.busy = true; w.user = false; w.ctl = new AbortController();
    let events = [];
    try {
      if (w.phase !== 'ready') {
        const r = await scan(w, io, { signal: w.ctl.signal, onStep: () => paintW(w) });
        if (r === 'done') {
          events = sinceLast(w);
          if (box?.isConnected && !quiet?.()) say?.(T`${walletName(w)}: búsqueda terminada · ${totals(w).used} direcciones usadas`, 6000);
        }
      } else {
        const out = await pollRound(w, io, { signal: w.ctl.signal });
        events = out.events;
        w.retry = out.fail?.retryAfter || 0;
        if (out.fail && w.fails >= W.TRIES) w.phase = 'failed';       // tres rondas seguidas sin poder: se para
      }
    } catch (e) {
      if (!e?.stopped) { w.err = { why: 'derive' }; w.phase = 'failed'; }
    } finally { w.busy = false; w.ctl = null; }
    if (!ws.includes(w)) return;
    if (w.phase === 'ready') keepUp(w);
    if (events.length) announce(w, events);
    paint(); onChange?.();
    later(w);
  }
  // la siguiente vez: sin pedir nada mientras no se pueda (cada minuto se mira, aquí, si ya se puede)
  function later(w) {
    clearTimeout(w.timer); w.timer = 0;
    if (dead || w.busy || !ws.includes(w) || w.z || (sv() && !okFor(w)) || w.phase === 'failed' || (w.phase === 'stopped' && w.user)) return;
    if (away()) return;                                                 // al volver, wake()
    if (!can(w)) { w.timer = setTimeout(() => run(w), 60000); return; }
    if (w.phase !== 'ready') { w.timer = setTimeout(() => run(w), 1000); return; }   // una búsqueda que se cortó sola: sigue
    const d = roundDelay({ hidden: document.hidden, notify: !!notify?.on, fails: w.fails, retry: w.retry });
    if (d != null) w.timer = setTimeout(() => run(w), d);
  }
  const wake = () => {
    if (dead) return;
    for (const w of ws) {
      if (w.busy) continue;
      if (!document.hidden && (w.phase !== 'ready' || Date.now() - w.checkedAt > W.POLL.visible) && can(w) && w.phase !== 'failed' && !(w.phase === 'stopped' && w.user)) {
        clearTimeout(w.timer); w.timer = setTimeout(() => run(w), 800);
      } else if (!w.timer) later(w);
    }
  };
  const stop = w => { clearTimeout(w.timer); w.timer = 0; w.ctl?.abort(); };
  document.addEventListener('visibilitychange', wake);
  addEventListener('online', wake); addEventListener('pageshow', wake);
  for (const w of ws) if (okFor(w) && !w.z) w.timer = setTimeout(() => run(w), 3000);   // tras cargar: buscar otra vez (nada se guarda de lo que se vio)

  // ---------- lo que se recuerda y los avisos ----------
  function sinceLast(w) {
    const k = totals(w).k, out = [];
    if (!w.said && w.c != null && k > w.c) out.push({ kind: 'since', n: k - w.c });
    w.said = true;
    return out;
  }
  function keepUp(w) {
    const k = totals(w).k, l = lastOf(w);
    if (w.c === k && (l?.id === w.l?.id && l?.c === w.l?.c)) return;
    w.c = k; w.l = l;
    if (w.keep) persist();
  }
  // Dentro de la app, una nota; fuera, si tienes los avisos del sistema y no estás mirando, una
  // notificación por movimiento (como mucho 3). En modo pantalla, nada: ni nombres ni importes.
  function announce(w, evs) {
    w.hot = Date.now();
    if (quiet?.()) return;
    const name = walletName(w), first = eventText(evs[0], name).body;
    say?.(evs.length > 1 ? T`${first} (y ${evs.length - 1} más en ${name})` : first, 9000);
    if (!notify?.on || !(document.hidden || !document.hasFocus())) return;
    const real = evs.filter(e => e.kind !== 'since');
    for (const e of real.slice(0, 3)) {
      const t = eventText(e, name);
      show(t.title, { body: t.body, tag: 'lb-w-' + e.txid, data: { tx: e.txid }, requireInteraction: true, vibrate: [200, 100, 200] }).catch(() => {});
    }
    if (real.length > 3) show(name, { body: T`${real.length - 3} movimientos más en ${name}`, tag: 'lb-w-more' }).catch(() => {});
  }

  // ---------- añadir: lo pegado, la confirmación y la búsqueda ----------
  // Lo que se dice bajo la caja al pegar (sin red): { ok, text }
  function preview(raw) {
    const p = parseKey(raw);
    if (!p.ok) return { ok: false, text: keyWhy(p.why), why: p.why };
    return { ok: true, text: whatText(p.spec) };
  }
  // «Añadir» con una clave o un descriptor: la tarjeta de antes de buscar, en `into`. done(w) al empezar;
  // back() al cancelar. → texto de error, o '' si la tarjeta está puesta.
  function begin(raw, name, into, { done, back } = {}) {
    const p = parseKey(raw);
    if (!p.ok) return keyWhy(p.why);
    if (!canDerive) return T`Este navegador no deja derivar direcciones aquí: hace falta abrir la app por https.`;
    if (ws.length >= W.KEYS) return T`Máximo ${W.KEYS} carteras: quita alguna.`;
    const s = sv();
    if (!s) return T`Ahora no se puede: la pantalla está bloqueada.`;
    const spec = p.spec, e = estimate(spec), id = 'wl-' + ++uid;
    let type = spec.type, keep = false, sure = !s.pub;
    const dupe = () => ws.some(w => w.id === newWallet(spec, { type }).id);
    if (spec.fixed && dupe()) return T`Ya sigues esa cartera.`;
    const go = btn('fw-a fw-go', s.pub ? T`Buscar en el servidor público` : T`Empezar a buscar`), no = btn('fw-a', T`Cancelar`);
    const msg = el('p', 'ad-err'); msg.hidden = true; msg.setAttribute('role', 'alert');
    const head = el('b', 'pc-t', s.pub ? T`Estás usando un servidor público` : T`Antes de buscar`); head.id = id;
    const c = el('div', 'pc ad-pc wl-pc', null, head, el('p', 'pc-d wl-what', whatText(spec)));
    c.setAttribute('role', 'alertdialog'); c.setAttribute('aria-labelledby', id);
    // una xpub suelta no dice su tipo: se elige (por defecto, el del prefijo)
    if (!spec.fixed) {
      const seg = el('span', 'sgc wl-ty');
      const pick = el('div', 'fw-nf wl-tyr', null, el('span', '', T`Tipo de direcciones`), seg);
      pick.setAttribute('role', 'group'); pick.setAttribute('aria-label', T`Tipo de direcciones`);
      const bs = TYPES.map(t => { const b = btn('', walletType(t).replace(/ \(.*/, '')); b.title = walletType(t); b.setAttribute('aria-pressed', String(t === type)); b.onclick = () => { type = t; for (const [k, x] of bs.entries()) x.setAttribute('aria-pressed', String(TYPES[k] === t)); }; return b; });
      seg.append(...bs);
      c.append(pick, el('p', 'pc-d wl-sm', T`Una xpub no dice de qué tipo son sus direcciones: elige el de tu monedero. Si no aparece ningún movimiento, prueba otro.`));
    }
    c.append(
      el('p', 'pc-d', T`Buscará al menos ${nf.format(e.scan)} direcciones, de una en una (unos ${e.minutes}-${e.upTo} min), hasta dar con ${W.GAP} seguidas sin usar en ${spec.chains.length === 2 ? T`recepción y en cambio` : T`la cadena`}. Luego, unas ${rate(e.perMin)} consultas por minuto mientras la app esté abierta. Nunca más de ${W.RATE} por minuto ni más de ${W.ADDRS} direcciones.`),
      el('p', 'pc-d', serverText(s)),
      el('p', 'pc-d', T`La clave no sale de este navegador: las direcciones se calculan aquí. Esto no es un monedero: ni firma ni gasta.`));
    const kb = el('input'); kb.type = 'checkbox';
    kb.onchange = () => { keep = kb.checked; };
    c.append(el('label', 'fw-all', null, kb, el('span', '', T`Recordarla en este navegador (si no, se olvida al cerrar o recargar la página)`)));
    if (s.pub) {
      const sb = el('input'); sb.type = 'checkbox';
      go.setAttribute('aria-disabled', 'true');
      sb.onchange = () => { sure = sb.checked; go.setAttribute('aria-disabled', String(!sure)); if (sure) msg.hidden = true; };
      c.append(el('label', 'fw-all wl-sure', null, sb, el('span', '', T`Entiendo que ${s.name} verá desde mi IP todas las direcciones de esta cartera, y puede unirlas`)));
    }
    c.append(msg, el('div', 'pc-a', null, go, no));
    no.onclick = () => { into.replaceChildren(); back?.(); };
    go.onclick = () => {
      if (!sure) { set(msg, T`Marca antes la casilla: es tu forma de decir que sí.`); msg.hidden = false; return; }
      if (dupe()) { set(msg, T`Ya sigues esa cartera.`); msg.hidden = false; return; }
      if (ws.length >= W.KEYS) { set(msg, T`Máximo ${W.KEYS} carteras: quita alguna.`); msg.hidden = false; return; }
      if (!sv() || sv().name !== s.name) { into.replaceChildren(); back?.(); return; }
      const w = newWallet(spec, { type, n: name, t: Date.now(), ok: s.name, keep });
      ws.push(w);
      if (keep) persist();
      into.replaceChildren();
      done?.(w);
      paint(); onChange?.();
      run(w);
      cards.get(w.id)?.root.focus();
    };
    into.replaceChildren(c);
    (c.querySelector('button[aria-pressed="true"]') || kb).focus();
    return '';
  }

  // ---------- las tarjetas ----------
  function remove(w) {
    stop(w);
    ws = ws.filter(x => x !== w);
    if (w.keep) persist();
    cards.get(w.id)?.root.remove(); cards.delete(w.id);
    paint(); onChange?.();
  }
  function card(w) {
    const r = { root: el('article', 'fw-c ad-c wl-c') };
    r.root.setAttribute('role', 'listitem'); r.root.tabIndex = -1;
    r.nm = el('b', 'ad-nm');
    r.pen = btn('fw-pen', '✎'); r.pen.setAttribute('aria-expanded', 'false');
    r.x = btn('fw-x', '×');
    r.ni = el('input', 'fw-n'); r.ni.hidden = true;
    Object.assign(r.ni, { type: 'text', maxLength: NOTE_MAX, autocomplete: 'off', spellcheck: false, placeholder: T`Nombre (solo en este navegador)` });
    r.pen.onclick = () => { r.ni.value = w.n || ''; r.ni.hidden = false; r.pen.setAttribute('aria-expanded', 'true'); r.ni.focus(); };
    r.ni.onchange = () => { w.n = cleanNote(r.ni.value); r.ni.value = w.n; if (w.keep) persist(); paintW(w); onChange?.(); };
    r.ni.onblur = () => { r.ni.hidden = true; r.pen.setAttribute('aria-expanded', 'false'); };
    r.ni.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); r.ni.blur(); r.pen.focus(); } };
    r.x.onclick = () => {
      const i = ws.indexOf(w);
      remove(w);
      const next = ws[Math.min(i, ws.length - 1)], nx = next && cards.get(next.id)?.x;
      if (nx) nx.focus(); else flash?.();
    };
    r.tag = el('span', 'wl-tag', T`En pruebas`);
    r.key = el('p', 'ad-ar', null, el('span', 'ad-a num wl-k', shortKey(w.spec.xpub)), el('span', 'ad-ty', walletType(w.type)), w.spec.kind === 'desc' && el('span', 'ad-ty', 'descriptor'));
    r.key.title = T`La clave, abreviada: nunca se muestra entera ni sale de este navegador`;
    r.bal = el('p', 'ad-b');
    r.use = el('p', 'ad-l wl-u');
    r.actT = el('span'); r.tx = btn('ad-tx', T`Ver la tx`); r.tx.hidden = true;
    r.act = el('p', 'ad-l', null, r.actT, r.tx);
    r.bar = el('progress', 'wl-bar'); r.bar.max = 1; r.bar.value = 0;
    r.st = el('p', 'ad-s');
    r.ask = el('div', 'ad-ask');
    r.do = btn('fw-a wl-do', '');
    r.do.onclick = () => {
      if (w.busy && w.phase === 'scan') { w.user = true; stop(w); r.do.focus(); return; }       // «Parar»
      if (w.phase === 'failed') { w.fails = 0; w.err = null; w.phase = w.done ? 'ready' : 'stopped'; }
      w.user = false; run(w); paintW(w);
    };
    r.txs = btn('fw-a', T`Ver las txs`); r.txs.setAttribute('aria-expanded', 'false');
    r.list = el('ul', 'wl-txs'); r.list.hidden = true;
    r.txs.onclick = async () => {
      if (r.txs.getAttribute('aria-expanded') === 'true') { r.txs.setAttribute('aria-expanded', 'false'); r.list.hidden = true; return; }
      r.txs.setAttribute('aria-expanded', 'true'); r.list.hidden = false;
      if (!can(w) || w.phase !== 'ready' || w.busy) { paintTxs(r, w); return; }
      r.txs.setAttribute('aria-busy', 'true'); r.list.replaceChildren(el('li', 'wl-wait', T`Pidiendo la lista de las últimas direcciones usadas…`));
      w.busy = true; w.ctl = new AbortController();
      let evs = [];
      try { evs = await loadRecent(w, io, { signal: w.ctl.signal }); } catch (e) { if (!e?.stopped) say?.(T`${host()} no ha dado la lista. Prueba más tarde.`, 6000); }
      finally { w.busy = false; w.ctl = null; r.txs.removeAttribute('aria-busy'); }
      if (evs.length) announce(w, evs);
      paintTxs(r, w); paintW(w); later(w);
    };
    // seguirla o no (en pausa no se pregunta nada) y recordarla o no
    r.pause = btn('fw-pb wl-sw', null); r.pause.append(el('span', 'fw-sw'), el('span', '', T`Seguirla`));
    r.pause.onclick = () => {
      w.z = w.z ? 0 : 1;
      if (w.z) stop(w); else { w.user = false; run(w); }
      if (w.keep) persist();
      paintW(w); onChange?.();
    };
    r.kb = el('input'); r.kb.type = 'checkbox';
    r.kb.onchange = () => { w.keep = r.kb.checked; persist(); paintW(w); say?.(w.keep ? T`Recordada en este navegador ✓` : T`Ya no se guarda: se olvidará al cerrar la página.`, 5000); };
    r.keep = el('label', 'fw-all wl-keep', null, r.kb, el('span', '', T`Recordarla en este navegador`));
    r.cost = el('p', 'wl-cost');
    r.root.append(el('header', 'fw-h', null, r.nm, r.tag, r.pen, r.x), r.ni, r.key, r.bal, r.use, r.act, r.bar, r.st, r.ask,
      el('div', 'fw-acts wl-acts', null, r.do, r.txs), r.list, el('div', 'wl-opts', null, r.pause, r.keep), r.cost);
    return r;
  }
  function paintTxs(r, w) {
    const list = recentTxs(w, 10);
    if (!list.length) { r.list.replaceChildren(el('li', 'wl-wait', w.phase === 'ready' ? T`Ningún movimiento a la vista.` : T`Aún buscando: la lista estará cuando acabe.`)); return; }
    r.list.replaceChildren(...list.map(t => {
      const b = btn('ad-tx', T`Ver la tx`, T`Ver la tx ${t.txid.slice(0, 8)}…${t.txid.slice(-6)}`);
      b.onclick = () => openTx(t.txid);
      const what = [t.net > 0 ? T`recibió ${fmtAmt(t.net)}` : t.net < 0 ? T`envió ${fmtAmt(t.net)}` : T`sin cambio de saldo`, t.conf ? (t.time ? ago(t.time) : '#' + nf.format(t.h)) : T`sin confirmar`];
      const li = el('li', t.conf ? '' : 'wl-pend', null, el('span', 'num', what.filter(Boolean).join(' · ')), b);
      return li;
    }));
  }
  function paintW(w) {
    const r = cards.get(w.id);
    if (!r) return;
    const t = totals(w), s = sv(), why = halted(), pg = scanProgress(w), name = walletName(w), mine = okFor(w);
    r.root.dataset.st = w.z || !mine || why ? 'pause' : w.phase === 'failed' ? 'err' : w.phase !== 'ready' ? 'scan' : t.pend ? 'pend' : 'idle';
    r.root.classList.toggle('ad-hot', !!w.hot && Date.now() - w.hot < 600000);
    r.root.setAttribute('aria-label', name);
    set(r.nm, name); r.nm.classList.toggle('none', !w.n);
    for (const [b, x] of [[r.pen, T`Cambiar el nombre de ${name}`], [r.x, T`Dejar de seguir ${name} (y olvidarla)`]]) { b.setAttribute('aria-label', x); b.title = x; }
    r.ni.setAttribute('aria-label', T`Nombre de ${name} (solo en este navegador)`);
    // saldo de toda la cartera (lo que se ha mirado) y cuántas se han usado
    const seen = t.n > 0;
    set(r.bal, seen ? T`Saldo ${fmtAmt(t.bal)}${t.pend ? T` · ${fmtSigned(t.pend)} sin confirmar` : ''}` : ''); r.bal.hidden = !seen;
    set(r.use, seen ? T`${nf.format(t.used)} usadas de ${nf.format(t.n)} direcciones miradas${w.capped ? T` · tope de ${W.ADDRS}: puede haber más` : ''}` : ''); r.use.hidden = !seen;
    // el último movimiento (o el que se guardó la última vez)
    const l = lastOf(w), pend = recentTxs(w, 50).filter(x => !x.conf);
    let text = '', txid = null;
    if (pend.length) { const p = pend[0]; text = (p.net > 0 ? T`Llega ${fmtAmt(p.net)}` : p.net < 0 ? T`Sale ${fmtAmt(p.net)}` : T`Un movimiento`) + T` · sin confirmar` + (pend.length > 1 ? T` · ${pend.length - 1} más en espera` : ''); txid = p.txid; }
    else if (l) { text = [T`Último movimiento`, l.t ? ago(l.t) : '', l.v > 0 ? T`recibió ${fmtAmt(l.v)}` : l.v < 0 ? T`envió ${fmtAmt(l.v)}` : T`sin cambio de saldo`].filter(Boolean).join(' · '); txid = l.id; }
    else if (w.phase === 'ready' && !t.k) text = T`Sin actividad`;
    set(r.actT, text); r.act.hidden = !text; r.act.dataset.k = pend.length ? 'pend' : '';
    r.tx.hidden = !txid;
    if (txid) { r.tx.onclick = () => openTx(txid); r.tx.setAttribute('aria-label', T`Ver la tx ${txid.slice(0, 8)}…${txid.slice(-6)}`); }
    // estado, progreso y el botón que toca
    const scanning = w.phase !== 'ready' && w.phase !== 'failed';
    r.bar.hidden = !scanning || w.z || !mine; r.bar.max = pg.total || 1; r.bar.value = pg.done;
    r.bar.setAttribute('aria-label', T`Búsqueda de ${name}: ${pg.done} de ${pg.total}`);
    const err = w.err ? (w.err.why === 'http' ? (w.err.status === 429 ? T`${host()} pide ir más despacio` : T`${host()} respondió HTTP ${w.err.status}`)
      : w.err.why === 'net' ? T`${host()} no ha respondido` : w.err.why === 'derive' ? T`no se han podido derivar sus direcciones` : T`${host()} ha contestado algo que no se entiende`) : '';
    const st = w.z ? T`En pausa: no se pregunta nada por ella.`
      : !s ? T`En pausa mientras la pantalla está bloqueada.`
        : !mine ? T`En pausa: se añadió con otro servidor y a ${s.name} aún no se le ha preguntado por ella.`
          : why === 'backup' ? T`En pausa mientras responde el respaldo: al respaldo nunca se le pregunta por tus carteras.`
            : why === 'offline' ? T`En pausa: sin conexión.`
              : w.phase === 'failed' ? T`Parada tras ${W.TRIES} fallos seguidos (${err}). No se insiste: pulsa «Reintentar» cuando quieras.`
                : w.phase === 'stopped' && w.user ? T`Búsqueda parada en ${pg.done}/${pg.total}.`
                  : scanning ? (w.busy ? T`Buscando… ${pg.done}/${pg.total}` : T`En cola… ${pg.done}/${pg.total}`) + (w.err ? T` · ${err}: se espera y se vuelve a intentar` : '')
                    : (w.err ? T`${err}: se vuelve a intentar más tarde.` : w.checkedAt ? T`Al día · mirada ${ago(w.checkedAt / 1000)}` : '');
    set(r.st, st); r.st.hidden = !st;
    const act = w.z || !mine || !s ? '' : w.phase === 'failed' ? T`Reintentar` : w.busy && w.phase === 'scan' ? T`Parar` : w.phase === 'stopped' && w.user ? T`Seguir buscando` : '';
    set(r.do, act); r.do.hidden = !act;
    r.txs.hidden = !t.k && w.phase !== 'ready';
    r.pause.setAttribute('aria-pressed', String(!w.z)); r.pause.title = w.z ? T`En pausa: tócalo para volver a seguirla` : T`Tócalo para dejarla en pausa (no se pregunta nada)`;
    r.kb.checked = w.keep;
    // lo que cuesta de verdad: lo medido en los últimos 10 min
    const now = Date.now(), pm = perMin(w.starts, now);
    set(r.cost, !w.asked ? T`Aún sin peticiones a ${host()}.`
      : T`~${rate(pm)} peticiones/min a ${host()} (medido en los últimos 10 min; tope ${W.RATE} entre todas) · ${nf.format(w.asked)} en esta sesión`);
    // con otro servidor: la confirmación, para esta cartera
    if (s && !mine && !w.z && !r.ask.firstChild) r.ask.append(resumeCard(w, s));
    else if ((mine || w.z || !s) && r.ask.firstChild) r.ask.replaceChildren();
  }
  // La cartera se añadió con otro servidor: nada se le pregunta a este hasta que lo confirmes (en el
  // público, marcando además la casilla).
  function resumeCard(w, s) {
    const go = btn('fw-a fw-go', s.pub ? T`Buscar en el servidor público` : T`Buscar en ${s.name}`), id = 'wl-' + ++uid;
    const head = el('b', 'pc-t', s.pub ? T`Estás usando un servidor público` : T`Otro servidor`); head.id = id;
    const c = el('div', 'pc ad-pc wl-pc', null, head, el('p', 'pc-d', serverText(s)));
    c.setAttribute('role', 'group'); c.setAttribute('aria-labelledby', id);
    let sure = !s.pub;
    if (s.pub) {
      const sb = el('input'); sb.type = 'checkbox'; go.setAttribute('aria-disabled', 'true');
      sb.onchange = () => { sure = sb.checked; go.setAttribute('aria-disabled', String(!sure)); };
      c.append(el('label', 'fw-all wl-sure', null, sb, el('span', '', T`Entiendo que ${s.name} verá desde mi IP todas las direcciones de esta cartera, y puede unirlas`)));
    }
    go.onclick = () => {
      if (!sure) { go.focus(); say?.(T`Marca antes la casilla: es tu forma de decir que sí.`, 5000); return; }
      w.ok = s.name; w.user = false;
      if (w.keep) persist();
      paintW(w); run(w);
      cards.get(w.id)?.root.focus();
    };
    c.append(el('div', 'pc-a', null, go));
    return c;
  }
  function paint() {
    if (!box) return;
    const want = [];
    for (const w of ws) {
      let r = cards.get(w.id);
      if (!r) { r = card(w); cards.set(w.id, r); }
      paintW(w); want.push(r.root);
    }
    for (const [id, r] of cards) if (!ws.some(w => w.id === id)) { r.root.remove(); cards.delete(id); }
    const now = [...box.children];
    if (want.some((x, i) => x !== now[i]) && !box.contains(document.activeElement)) box.replaceChildren(...want);
    else for (const x of want) if (!x.isConnected) box.append(x);
    box.hidden = !ws.length;
  }

  return {
    get count() { return ws.length; },
    get full() { return ws.length >= W.KEYS; },
    // para el menú: alguna en pausa por el servidor
    get held() { return ws.some(w => sv() && !okFor(w)); },
    preview, begin,
    // el panel pone aquí la lista; focus(): adónde va el foco al quitar la última
    mount(into, focus) { box = into; flash = focus; box.setAttribute('role', 'list'); box.setAttribute('aria-label', T`Carteras que sigues`); paint(); },
    paint,
    onBlock() {
      for (const w of ws) if (w.phase === 'ready' && !w.busy && can(w) && totals(w).pend) { clearTimeout(w.timer); w.timer = setTimeout(() => run(w), 4000); }
    },
    // Apagar: se para todo, se quitan los oyentes y se olvidan las carteras (también las guardadas)
    destroy() {
      dead = true;
      for (const w of ws) stop(w);
      ws = []; store.del(STORE_KEY);
      document.removeEventListener('visibilitychange', wake);
      removeEventListener('online', wake); removeEventListener('pageshow', wake);
      box?.replaceChildren(); cards.clear();
    },
  };
}
