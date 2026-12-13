// «Direcciones» (Herramientas → Transacciones): hasta 20 direcciones tuyas, o a las que esperas un pago,
// con un nombre que solo vive en este navegador (lb.addr). Mientras la app está abierta pregunta por
// cada una al servidor principal que elegiste —nunca al respaldo— cada ~60 s (cada ~3 min en segundo
// plano si tienes los avisos del sistema; si no, nada hasta que vuelvas) y avisa cuando llega o sale un
// pago, cuando se confirma y si uno que esperaba se reemplaza o desaparece. Con la app cerrada ni consulta
// ni avisa: esto no pasa por el servidor de avisos (relay/), que nunca recibe una dirección. Sin
// direcciones no sale ni una petición, y con el mempool.space público como servidor nada se consulta
// sin que lo confirmes antes. Lo puro (validar, sanear respuestas, qué ha cambiado, frases) está en
// addr.js y addrwatch.js, con tests.
// «Carteras (xpub)», en pruebas y apagado por defecto (lb.xpubon): con el interruptor encendido, la misma
// caja acepta una clave pública extendida o un descriptor y wallets.js (que solo entonces se descarga)
// sigue toda la cartera. Apagado, aquí solo se reconoce lo pegado para decirlo: ni se lee la clave, ni se
// deriva nada, ni sale ninguna petición.
import { parseAddress, typeName, shortAddr, pathSafe, keyKind, secretIn } from './addr.js';
import { ADDR_MAX, NAME_MAX, loadAddrs, saveAddrs, listFile, readListFile, mergeLists, normStats, normAddrTxs, diffTxs, lastActivity, pollDelay,
  fmtAmt, fmtSigned, eventText, nameOf, errWhy, errText, whyText } from './addrwatch.js';
import { cleanNote } from './follow-calc.js';
import { show } from './notify.js';
import { ago, VERSION } from './format.js';
import { T } from './i18n.js';
import { pauseWhy } from './servers.js';

const KEY = 'lb.addr', MS = 20000, ONE_MAX = 65536, TXS_MAX = 6e6, HOT = 10 * 60000;
// el interruptor y la lista de carteras (solo si la recuerdas); lo que cuesta, para decirlo antes de
// encenderlo: lo mismo que W y estimate() de walletscan.js (lo comprueba tests/walletscan.test.mjs)
const FLAG = 'lb.xpubon', WKEY = 'lb.xpub', XP = { scan: 40, min: '4-6', idle: 2, rate: 12 };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const btn = (cls, text, label) => { const b = el('button', cls, text); b.type = 'button'; if (label) { b.title = label; b.setAttribute('aria-label', label); } return b; };
const set = (n, t) => { if (n.textContent !== t) n.textContent = t; };
const narrow = () => innerWidth < 520;

// store: lb.* · off: sin «Direcciones» (demo, pantalla bloqueada) · server(): servers.js (serverInfo) del
// servidor elegido (pub = público conocido; hold = el de un enlace sin confirmar; backup = contesta el respaldo) · get(ruta,
// { ms, max, signal }): JSON del servidor PRINCIPAL · tip(): altura · notify: el aviso del sistema que ya
// usa «Siguiendo» (lb.notify) · avisos: { name(), open() }, el nivel de Ajustes → Avisos y cómo abrirlo · openFlag(): Ajustes → Carteras · say(texto, ms): nota en la app · save(nombre, texto, tipo): archivo local ·
// openTx(txid) · onChange(): algo cambió (para el menú) · quiet(): no anunciar nada (modo pantalla) ·
// log(dirección, avisos, pasados): lo que acaba de verse, para «Resumen» (recap.js); pasados: al volver a
// abrir la app, los movimientos nuevos desde la última vez (los primeros de la lista que ya se ha pedido)
export function createAddrs({ tools, store, off = false, server, get, tip, notify, avisos, openFlag, say, save, openTx, onChange, quiet, log }) {
  let list = off ? [] : loadAddrs(store.get(KEY));
  const live = new Map();                    // dirección → lo sabido en esta sesión (solo en memoria)
  const flights = new Map();                 // dirección → la consulta en vuelo (para cortarla al quitarla)
  let timer = 0, running = false, again = false, last = 0, fails = 0, retry = 0;
  let ui = null, open = false, ask = null, arm = 0, seq = 0;
  const rows = new Map();

  // ---------- «Carteras (xpub)», en pruebas ----------
  // wallets.js solo se pide (import dinámico) con el interruptor encendido; apagado no hay ni una línea
  // de la derivación ni del seguimiento en la página.
  const flagOn = () => !off && store.get(FLAG) === '1';
  let wl = null, wlP = null;
  function loadWallets() {
    if (!flagOn()) return null;
    return (wlP ||= import('./wallets.js').then(m => {
      if (!flagOn()) { wlP = null; return null; }
      wl = m.createWallets({ store, server, get, tip, notify, say, openTx, quiet, onChange: () => { paint(); onChange?.(); } });
      if (ui) wl.mount(ui.wal, () => ui.addr.focus());
      paint(); onChange?.();
      return wl;
    }, () => { wlP = null; say?.(T`No se ha podido cargar «Carteras (xpub)».`, 6000); return null; }));
  }
  // Encender guarda el ajuste y nada más (no se descarga nada hasta que pegues una clave). Apagar para
  // las carteras, quita sus oyentes y las borra de este navegador.
  function setFlag(on) {
    if (on) { if (off) return false; store.set(FLAG, '1'); if (!flagOn()) return false; paint(); onChange?.(); return true; }      // sin poder guardarlo vale para esta sesión (store lo tiene en memoria)
    wl?.destroy(); wl = null; wlP = null;
    store.del(FLAG); store.del(WKEY);
    if (ui) { ui.wal.replaceChildren(); ui.wal.hidden = true; ui.wask.replaceChildren(); ui.off.hidden = true; }
    paint(); onChange?.();
    return true;
  }
  // Ajustes → Carteras: qué es, lo que cuesta y quién ve qué, y el interruptor
  function flagView() {
    const v = el('div', 'fw xf'), no = btn('', T`No`), si = btn('', T`Sí`), st = el('p', 'fw-nfh xf-st'), go = btn('fw-a fw-go', T`Abrir Direcciones`);
    const row = el('div', 'fw-nf', null, el('span', '', T`Carteras (xpub)`), el('span', 'sgc', null, no, si));
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', T`Carteras (xpub), en pruebas`);
    st.setAttribute('role', 'status');
    let sure = 0;
    // a la vista: qué es, que la clave no sale y qué verá el servidor; el coste entero y el resto, a un toque
    const more = el('details', 'av-pd xf-m', null, el('summary', '', T`Qué pide y quién lo ve`),
      el('p', '', T`Lo que cuesta: cada cartera hace al empezar al menos ${XP.scan} consultas a tu servidor (una por dirección, de una en una: unos ${XP.min} min) y luego unas ${XP.idle} por minuto mientras la app está abierta. Entre todas, nunca más de ${XP.rate} por minuto.`),
      el('p', '', T`Quien opera el servidor ve las direcciones que se consultan, y que van juntas: puede unirlas como de una misma persona. Con tu propio nodo no lo ve nadie más. Al respaldo y al servidor de avisos no se les pregunta nunca.`));
    v.append(el('p', 'xf-tag', T`En pruebas`),
      el('p', 'xf-p', T`Reconoce lo que entra en una cartera: pega su xpub o un descriptor en «Direcciones». La clave no sale de este navegador.`),
      row, st, el('div', 'fw-acts', null, go), more);
    const paintF = (msg = '') => {
      const on = flagOn();
      no.setAttribute('aria-pressed', String(!on)); si.setAttribute('aria-pressed', String(on));
      set(st, msg || (on ? T`Encendido: no se pide nada hasta que pegues una clave.` : T`Apagado: no se pide nada.`));
      go.hidden = !on;
    };
    si.onclick = () => { sure = 0; paintF(setFlag(true) ? '' : T`No se puede guardar el ajuste en este navegador.`); };
    no.onclick = () => {
      if (!flagOn()) return;
      if ((wl?.count || store.get(WKEY)) && !sure) { sure = 1; paintF(T`Al apagarlo se dejan de seguir tus carteras y se borran de este navegador. Pulsa «No» otra vez para confirmarlo.`); return; }
      sure = 0; setFlag(false); paintF();
    };
    go.onclick = () => api.open();
    paintF();
    return v;
  }

  const persist = () => { if (off) return; if (list.length) store.set(KEY, saveAddrs(list)); else store.del(KEY); };
  const sv = () => server?.() || null;
  const host = () => sv()?.name || T`el servidor`;
  // en el servidor público solo se pregunta por las que confirmaste allí; al respaldo, nunca
  const allowed = w => !!sv() && (!sv().pub || w.p === 1);
  const halted = () => pauseWhy(sv());                     // 'off' · 'link' · 'backup' · 'offline' · null (servers.js)
  const stateOf = w => {
    let st = live.get(w.a);
    if (!st) live.set(w.a, st = { known: new Map(), maxH: 0, base: false, hot: 0, pend: 0, stats: null, txs: null, err: null, txErr: null, first: true });
    return st;
  };

  // ---------- consultas ----------
  function schedule(ms) {
    clearTimeout(timer); timer = 0;
    if (off || !list.length) return;
    // con la pantalla bloqueada (sin servidor) el reloj sigue, sin pedir nada, para reanudar al desbloquear
    const d = ms ?? pollDelay({ n: list.filter(allowed).length || (sv() ? 0 : list.length), hidden: document.hidden, notify: !!notify?.on, fails, retry });
    if (d != null) timer = setTimeout(() => { timer = 0; round(); }, d);
  }
  // Una ronda: de una en una, con un respiro entre ellas. only: solo esas (una recién añadida).
  async function round(only = null) {
    if (running) { again = true; return; }
    if (off || !list.length) return;
    if (document.hidden && !notify?.on) return;               // en segundo plano sin avisos: nada; al volver, una ronda
    const todo = halted() ? [] : (only || list).filter(w => list.includes(w) && allowed(w));
    if (!todo.length) { paint(); if (!only || !timer) schedule(); return; }
    running = true;
    if (!only) last = Date.now();
    const events = [];
    let ok = 0, bad = 0, dirty = false;
    retry = 0;
    try {
      for (const w of todo) {
        if (!list.includes(w) || halted()) continue;
        const r = await check(w);
        if (r.ok) ok++; else if (r.fail) { bad++; retry = Math.max(retry, r.retry || 0); }
        dirty ||= r.dirty;
        for (const e of r.events) events.push({ ...e, w });
        if (r.events.length || r.past) log?.(w.a, r.events, r.past);
        if (r.fail && r.net) break;                             // sin red o servidor caído: las demás, en la próxima
        if (todo.length > 1) await sleep(150);
      }
    } finally { running = false; }
    if (ok) fails = 0; else if (bad) fails++;
    if (dirty) persist();
    if (events.length) announce(events);
    paint(); onChange?.();
    if (again) { again = false; schedule(600); } else if (!only || !timer) schedule();
  }
  // Una dirección: su saldo (/api/address/:a) y, si algo cambió o hay algo esperando, sus movimientos
  // (/api/address/:a/txs). Devuelve { ok, fail, net, retry, dirty, events }.
  async function check(w) {
    const st = stateOf(w), out = { ok: false, events: [] };
    if (!pathSafe(w.a)) return out;
    const ctl = new AbortController();
    flights.set(w.a, ctl);
    const req = (path, max) => get(path, { ms: MS, max, signal: ctl.signal });
    try {
      const stats = normStats(await req(`/api/address/${w.a}`, ONE_MAX), w.a);
      if (!stats) throw Object.assign(new Error('format'), { kind: 'format' });
      if (!list.includes(w)) return out;
      const changed = !!st.stats && st.stats.sig !== stats.sig;
      if (changed) st.hot = 3;                                  // unas rondas más mirando la lista: hay servidores que la cachean un rato
      let txs = null;
      if (!st.base || changed || st.hot > 0 || st.pend > 0) {
        if (stats.cc + stats.mc === 0 && !st.known.size) txs = [];          // sin un solo movimiento: no hace falta pedir la lista
        else {
          try { txs = normAddrTxs(await req(`/api/address/${w.a}/txs`, TXS_MAX), w.a); if (!txs) throw Object.assign(new Error('format'), { kind: 'format' }); }
          catch (e) { if (e?.stopped) return out; st.txErr = errWhy(e); txs = null; }
        }
      }
      if (!list.includes(w)) return out;
      if (txs) {
        const d = diffTxs(st, txs, { cc: stats.cc, tip: tip?.() || 0 });
        Object.assign(st, { known: d.known, maxH: d.maxH, base: true, txs, txErr: null, pend: txs.filter(t => !t.conf).length });
        out.events.push(...d.events);
        const l = lastActivity(txs);
        if (l && (l.id !== w.l?.id || l.c !== w.l?.c || l.t !== w.l?.t)) { w.l = l; out.dirty = true; }
      } else if (st.stats && st.base && stats.bal + stats.pend !== st.stats.bal + st.stats.pend) {
        out.events.push({ kind: 'balance', net: stats.bal + stats.pend - st.stats.bal - st.stats.pend });   // sin la lista, al menos el saldo
      }
      // la primera vez en esta sesión: ¿se movió algo mientras la app estaba cerrada? (solo se dice aquí dentro)
      const k = stats.cc + stats.mc;
      if (st.first && w.k != null && k > w.k) { out.events.push({ kind: 'since', n: k - w.k }); if (txs) out.past = txs.slice(0, k - w.k); }
      if (w.k !== k) { w.k = k; out.dirty = true; }
      st.first = false;
      if (st.hot > 0 && !changed) st.hot--;
      st.stats = stats; st.err = null;
      out.ok = true;
    } catch (e) {
      if (e?.stopped) return out;
      st.err = errWhy(e);
      Object.assign(out, { fail: true, net: st.err.why === 'net', retry: e?.retryAfter || 0 });
    } finally { if (flights.get(w.a) === ctl) flights.delete(w.a); }
    return out;
  }

  // ---------- avisos ----------
  // Dentro de la app, una nota (la primera novedad y cuántas más hay). Fuera, si tienes los avisos del
  // sistema y no estás mirando, una notificación por movimiento (como mucho 3; tocarla abre la tx). La
  // misma tx usa la misma etiqueta: «se ha confirmado» sustituye a «llega un pago».
  function announce(evs) {
    const now = Date.now();
    for (const e of evs) e.w.seen = now;
    if (quiet?.()) return;
    const first = eventText(evs[0], nameOf(evs[0].w)).body;
    say?.(evs.length > 1 ? T`${first} (y ${evs.length - 1} más en Direcciones)` : first, 9000);
    const away = document.hidden || !document.hasFocus();
    if (!notify?.on || !away) return;
    const real = evs.filter(e => e.kind !== 'since');
    for (const e of real.slice(0, 3)) {
      const t = eventText(e, nameOf(e.w));
      show(t.title, { body: t.body, tag: e.txid ? 'lb-a-' + e.txid : 'lb-addr', data: e.txid ? { tx: e.txid } : {}, requireInteraction: e.kind !== 'balance', vibrate: [200, 100, 200] }).catch(() => {});
    }
    if (real.length > 3) show(T`Direcciones`, { body: T`${real.length - 3} movimientos más en tus direcciones`, tag: 'lb-addr-more' }).catch(() => {});
  }

  // ---------- la lista ----------
  function add(a, n, pub) {
    if (list.some(w => w.a === a) || list.length >= ADDR_MAX) return null;
    const w = { a, n: cleanNote(n), t: Date.now(), p: pub ? 1 : 0, k: null, l: null };
    list.push(w); persist(); onChange?.();
    round([w]);                                                  // la primera consulta, ya
    return w;
  }
  function remove(a) {
    flights.get(a)?.abort(); flights.delete(a); live.delete(a);
    list = list.filter(w => w.a !== a);
    persist(); if (!list.length) schedule();
    paint(); onChange?.();
  }
  function clear() {
    for (const c of flights.values()) c.abort();
    flights.clear(); live.clear(); list = []; ask = null;
    persist(); schedule(); paint(); onChange?.();
  }
  function setName(a, text) {
    const w = list.find(x => x.a === a);
    if (!w) return '';
    w.n = cleanNote(text); persist(); onChange?.();
    return w.n;
  }
  // tras confirmar el servidor público: ya se puede preguntar por ellas allí
  function allowPub(ws) {
    for (const w of ws) w.p = 1;
    persist(); round(ws.filter(w => list.includes(w)));
  }

  // ---------- el panel ----------
  function build() {
    const u = { root: el('div', 'fw ad') };
    u.root.tabIndex = -1;
    u.top = el('p', 'fw-top');
    u.jump = btn('fw-a ad-jump', '');
    u.jump.onclick = () => u.addr.focus();
    u.stop = el('p', 'ad-stop'); u.stop.setAttribute('role', 'status');
    u.resume = el('div', 'ad-ask');
    u.empty = el('div', 'fw-empty', null, el('b', '', T`Aún no sigues ninguna dirección`),
      el('p', '', T`Pega una dirección y te aviso de sus pagos mientras la app esté abierta.`),
      u.emptyX = el('p', '', T`También una xpub o un descriptor: la cartera entera (en pruebas).`));
    u.list = el('div', 'fw-list ad-list'); u.list.setAttribute('role', 'list'); u.list.setAttribute('aria-label', T`Direcciones que sigues`);
    u.wal = el('div', 'fw-list wl-list'); u.wal.hidden = true;                // las carteras (wallets.js, si está encendido)
    if (wl) wl.mount(u.wal, () => u.addr.focus());
    // añadir: la dirección (se comprueba aquí, sin red) y un nombre opcional
    u.addr = el('input', 'fw-n ad-in');
    Object.assign(u.addr, { type: 'text', autocomplete: 'off', spellcheck: false, placeholder: T`bc1q…, bc1p…, 1… o 3…`, enterKeyHint: 'done' });
    u.addr.setAttribute('autocapitalize', 'off'); u.addr.setAttribute('autocorrect', 'off'); u.addr.id = 'ad-in';
    u.name = el('input', 'fw-n');
    Object.assign(u.name, { type: 'text', autocomplete: 'off', spellcheck: false, maxLength: NAME_MAX, placeholder: T`Nombre (opcional)`, enterKeyHint: 'done' });
    u.name.id = 'ad-nm';
    u.go = btn('fw-a fw-go', T`Añadir`);
    u.err = el('p', 'ad-err'); u.err.id = 'ad-err'; u.err.setAttribute('role', 'alert'); u.err.hidden = true;
    u.addr.setAttribute('aria-describedby', 'ad-err');
    u.hint = el('p', 'ad-hint'); u.hint.setAttribute('role', 'status'); u.hint.setAttribute('aria-live', 'polite');
    u.ask = el('div', 'ad-ask');
    u.wask = el('div', 'ad-ask');                                               // la de antes de buscar una cartera
    u.priv = el('p', 'ad-priv');
    // una clave o un descriptor con «Carteras (xpub)» apagado: se dice qué es y cómo encenderlo (nada más)
    u.offGo = btn('fw-a', T`Activarlo en Ajustes`);
    u.off = el('div', 'ad-off', null, el('p', '', T`Es una xpub o un descriptor. «Carteras» está apagado: no se ha leído ni enviado nada.`), u.offGo);
    u.off.hidden = true;
    u.offGo.onclick = () => { open = false; ask = null; u.ask.replaceChildren(); u.wask.replaceChildren(); if (openFlag) openFlag(); else tools.show(T`Carteras (xpub)`, flagView()); };
    const lab = (text, input) => { const s = el('span', 'sr', text), l = el('label', 'ad-f', null, s, input); return [l, s]; };
    const [la, ls] = lab(T`Dirección Bitcoin`, u.addr);
    u.ls = ls; u.ht = el('b', 'ad-ht', T`Añadir una dirección`);
    u.add = el('div', 'ad-add', null, u.ht, la,
      el('div', 'ad-row', null, lab(T`Nombre (opcional, solo en este navegador)`, u.name)[0], u.go), u.err, u.hint, u.off, u.ask, u.wask, u.priv);
    u.add.setAttribute('role', 'group'); u.add.setAttribute('aria-label', T`Añadir una dirección`);
    u.go.onclick = () => tryAdd();
    u.addr.onkeydown = u.name.onkeydown = ev => {
      if (ev.isComposing || ev.key !== 'Enter') return;
      ev.preventDefault();
      tryAdd();
    };
    // La confirmación y la vista previa solo sirven para los datos que las abrieron.
    const edited = () => {
      seq++;
      if (ask) { ask = null; u.ask.replaceChildren(); }
      u.wask.replaceChildren();
    };
    u.name.oninput = edited;
    u.addr.oninput = () => {
      edited();
      const v = u.addr.value, p = parseAddress(v);
      // una clave privada no se queda ni en la caja (tampoco dentro de un descriptor)
      if (p.why === 'wif' || p.why === 'xprv' || secretIn(v)) { u.addr.value = ''; u.off.hidden = true; err(whyText('xprv')); return; }
      err('');
      const kk = !p.ok && keyKind(v), my = seq;
      u.off.hidden = !kk || flagOn();
      if (kk && flagOn()) {
        set(u.hint, '');
        loadWallets()?.then(w => {
          if (!w || my !== seq) return;
          const r = w.preview(u.addr.value);
          if (r.ok) set(u.hint, r.text); else if (v.length >= 100) err(r.text);   // pegada, se dice; mientras se escribe, no se regaña
        });
        return;
      }
      set(u.hint, p.ok ? T`✓ Dirección válida · ${typeName(p.type, p.v)}` : '');
    };
    // avisos: el mismo ajuste que «Siguiendo» (Ajustes → Avisos); aquí se dice cómo está y se abre de un toque
    u.nf = btn('fw-a ad-nv', '');
    u.nf.onclick = () => avisos?.open();
    u.how = el('p', 'ad-how', T`Las direcciones solo avisan con la app abierta.`);
    u.exp = btn('fw-a', T`Guardar la lista`); u.imp = btn('fw-a', T`Cargar una lista…`); u.wipe = btn('fw-a', T`Vaciar`);
    u.exp.title = T`Un archivo en tu equipo con tus direcciones y sus nombres`;
    u.acts = el('div', 'fw-acts', null, u.exp, u.imp, u.wipe);
    u.exp.onclick = exportList; u.imp.onclick = importList;
    u.wipe.onclick = () => {
      if (!arm) { u.wipe.textContent = T`¿Seguro? Vaciar`; u.wipe.classList.add('warn'); arm = setTimeout(() => { arm = 0; u.wipe.textContent = T`Vaciar`; u.wipe.classList.remove('warn'); }, 3000); return; }
      clearTimeout(arm); arm = 0; u.wipe.textContent = T`Vaciar`; u.wipe.classList.remove('warn'); clear(); u.addr.focus();
    };
    u.bk = el('p', 'ad-how', T`No va en la copia de seguridad.`);
    u.root.append(el('div', 'ad-head', null, u.top, u.jump), u.stop, u.resume, u.empty, u.list, u.wal, u.add, u.nf, u.how, u.acts, u.bk);
    return u;
  }
  const err = t => { if (!ui) return; set(ui.err, t); ui.err.hidden = !t; ui.addr.setAttribute('aria-invalid', String(!!t)); if (t) set(ui.hint, ''); };

  function tryAdd() {
    if (ask) { ask = null; ui.ask.replaceChildren(); }
    const v = ui.addr.value, p = parseAddress(v), n = cleanNote(ui.name.value);
    if (secretIn(v)) { ui.addr.value = ''; err(whyText('xprv')); ui.addr.focus(); return; }
    // una clave o un descriptor: con el interruptor apagado, solo se dice; encendido, la tarjeta de antes de buscar
    if (!p.ok && keyKind(v)) {
      if (!flagOn()) { ui.off.hidden = false; err(T`«Carteras (xpub)» está en pruebas y apagado: aquí solo se siguen direcciones sueltas.`); ui.offGo.focus(); return; }
      const my = ++seq;
      loadWallets()?.then(w => {
        if (!w || my !== seq || !ui) return;
        const e = w.begin(v, n, ui.wask, { done: () => { ui.addr.value = ''; ui.name.value = ''; err(''); set(ui.hint, ''); }, back: () => ui.addr.focus() });
        if (e) { err(e); ui.addr.focus(); }
      });
      return;
    }
    if (!p.ok) { if (p.why === 'wif' || p.why === 'xprv') ui.addr.value = ''; err(whyText(p.why)); ui.addr.focus(); return; }
    if (list.some(w => w.a === p.addr)) { err(T`Ya la sigues.`); ui.addr.focus(); return; }
    if (list.length >= ADDR_MAX) { err(T`Máximo ${ADDR_MAX} direcciones: quita alguna.`); return; }
    if (!sv()) return;
    if (sv().pub) { ask = { kind: 'one', a: p.addr, n }; paint(); ui.ask.querySelector('button')?.focus(); return; }   // antes, se avisa
    done(add(p.addr, n, false));
  }
  function done(w) {
    if (!w) return;
    ui.addr.value = ''; ui.name.value = ''; err('');
    const t = T`Añadida: ${nameOf(w)}. Consultando…`;
    set(ui.hint, t);
    setTimeout(() => { if (ui.hint.textContent === t) set(ui.hint, ''); }, 8000);
    paint();
    ui.addr.focus();
  }
  // Con el mempool.space público como servidor: lo mismo que dice la vista de la tx antes de seguirla.
  // Nada se pregunta hasta pulsar «Seguir de todos modos» (o «Consultar de todos modos»).
  function pubCard({ text, go, goText, cancel }) {
    const yes = btn('fw-a fw-go', goText), no = cancel ? btn('fw-a', T`Cancelar`) : null;
    yes.onclick = go;
    if (no) no.onclick = cancel;
    const title = T`${host()} es un servidor público`;
    const c = el('div', 'pc ad-pc', null, el('b', 'pc-t', title), text ? el('p', 'pc-d', text) : null,
      el('p', 'pc-d', T`Verá tu IP y cada dirección una vez por minuto, con la app abierta: puede unirlas a sus pagos y su saldo. Con tu nodo (⚙ → Servidor) no lo ve nadie más.`),
      el('div', 'pc-a', null, yes, no));
    c.setAttribute('role', 'alertdialog'); c.setAttribute('aria-label', title);
    if (no) c.onkeydown = ev => {
      if (ev.key === 'Escape') { ev.preventDefault(); cancel(); }
    };
    return c;
  }
  function exportList() {
    if (!list.length) return;
    const d = new Date().toISOString();
    save(`live-blocks-direcciones-${d.slice(0, 10)}.json`, listFile(list, { version: VERSION, date: d }), 'application/json');
    say?.(T`Lista guardada en tu equipo ✓ Lleva tus direcciones y sus nombres: guárdala en un sitio tuyo.`, 6000);
  }
  function importList() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f || !open) return;
      const current = ++seq;
      let got = null;
      try { if (f.size <= 200000) got = readListFile(JSON.parse(await f.text())); } catch { got = null; }
      if (!open || current !== seq) return;
      if (!got?.length) { say?.(T`Ese archivo no es una lista de direcciones de Live·Blocks.`, 6000); return; }
      ui.ask.replaceChildren(); ui.wask.replaceChildren();
      if (sv()?.pub) { ask = { kind: 'file', list: got }; paint(); ui?.ask.querySelector('button')?.focus(); return; }
      merge(got, false);
    };
    inp.click();
  }
  function merge(got, pub) {
    const m = mergeLists(list, got.map(w => ({ ...w, p: pub ? 1 : 0 })));
    const fresh = m.list.filter(w => !list.includes(w));
    list = m.list; persist(); onChange?.();
    say?.(T`Lista cargada ✓ ${m.added} ${m.added === 1 ? T`nueva` : T`nuevas`}${m.had ? T` · ${m.had} ya estaban` : ''}${m.over ? T` · ${m.over} no caben (máximo ${ADDR_MAX})` : ''}`, 7000);
    paint();
    if (fresh.length) round(fresh);
  }

  function row(w) {
    const r = { root: el('article', 'fw-c ad-c') }, p = parseAddress(w.a);
    r.root.setAttribute('role', 'listitem');
    r.nm = el('b', 'ad-nm');
    r.pen = btn('fw-pen', '✎'); r.pen.setAttribute('aria-expanded', 'false');
    r.x = btn('fw-x', '×');
    r.ni = el('input', 'fw-n'); r.ni.hidden = true;
    Object.assign(r.ni, { type: 'text', maxLength: NAME_MAX, autocomplete: 'off', spellcheck: false, placeholder: T`Nombre (solo en este navegador)` });
    r.ni.setAttribute('aria-label', T`Nombre de ${shortAddr(w.a)} (solo en este navegador)`);
    r.pen.onclick = () => { r.ni.value = w.n || ''; r.ni.hidden = false; r.pen.setAttribute('aria-expanded', 'true'); r.ni.focus(); };
    r.ni.onchange = () => { r.ni.value = setName(w.a, r.ni.value); paintRow(r, w); };
    r.ni.onblur = () => { r.ni.hidden = true; r.pen.setAttribute('aria-expanded', 'false'); };
    r.ni.onkeydown = ev => {
      if (ev.isComposing || !['Enter', 'Escape'].includes(ev.key)) return;
      ev.preventDefault();
      if (ev.key === 'Escape') r.ni.value = w.n || '';
      r.pen.focus();
    };
    r.x.onclick = () => {
      const i = list.indexOf(w);
      remove(w.a);
      const next = ui.list.querySelectorAll('.ad-c')[Math.min(i, list.length - 1)];
      (next?.querySelector('button') || ui.addr).focus();
    };
    // la dirección: abreviada, o entera al tocarla (para compararla con la de tu monedero)
    r.a = btn('ad-a num'); r.a.setAttribute('aria-expanded', 'false'); r.a.title = w.a;
    r.a.onclick = () => { const full = r.a.getAttribute('aria-expanded') !== 'true'; r.a.setAttribute('aria-expanded', String(full)); r.a.textContent = full ? w.a : shortAddr(w.a, narrow()); };
    r.a.textContent = shortAddr(w.a, narrow());
    r.a.setAttribute('aria-label', T`Dirección ${w.a}. Tócala para verla entera o abreviada`);
    r.ty = el('span', 'ad-ty', typeName(p.type, p.v));
    r.bal = el('p', 'ad-b');
    r.actT = el('span'); r.tx = btn('ad-tx', T`Ver la tx`); r.tx.hidden = true;
    r.act = el('p', 'ad-l', null, r.actT, r.tx);
    r.st = el('p', 'ad-s');
    r.root.append(el('header', 'fw-h', null, r.nm, r.pen, r.x), r.ni, el('p', 'ad-ar', null, r.a, r.ty), r.bal, r.act, r.st);
    return r;
  }
  function paintRow(r, w) {
    const st = live.get(w.a), s = st?.stats, why = halted(), okHere = allowed(w);
    r.root.dataset.st = !okHere || why ? 'pause' : st?.err ? 'err' : !s ? 'new' : st.pend > 0 ? 'pend' : 'idle';
    r.root.classList.toggle('ad-hot', !!w.seen && Date.now() - w.seen < HOT);
    set(r.nm, w.n || T`Sin nombre`); r.nm.classList.toggle('none', !w.n);
    for (const [b, t] of [[r.pen, T`Cambiar el nombre de ${nameOf(w)}`], [r.x, T`Dejar de seguir ${nameOf(w)}`]]) { b.setAttribute('aria-label', t); b.title = t; }
    set(r.bal, s ? T`Saldo ${fmtAmt(s.bal)}${s.pend ? T` · ${fmtSigned(s.pend)} sin confirmar` : ''}` : '');
    r.bal.hidden = !s;
    // el último movimiento: lo que espera manda; si no, el último confirmado (o lo que se guardó la última vez)
    const pend = st?.txs?.filter(t => !t.conf) || [];
    let text = '', txid = null;
    if (pend.length) {
      const t = pend[0];
      text = (t.net > 0 ? T`Llega ${fmtAmt(t.net)}` : t.net < 0 ? T`Sale ${fmtAmt(t.net)}` : T`Un movimiento`) + T` · sin confirmar` + (pend.length > 1 ? T` · ${pend.length - 1} más en espera` : '');
      txid = t.txid;
    } else {
      const l = (st?.base && lastActivity(st.txs)) || (!st?.base ? w.l : null);
      if (l) { text = [T`Último movimiento`, l.t ? ago(l.t) : '', l.v > 0 ? T`recibió ${fmtAmt(l.v)}` : l.v < 0 ? T`envió ${fmtAmt(l.v)}` : T`sin cambio de saldo`].filter(Boolean).join(' · '); txid = l.id; }
      else if (st?.base || (s && s.cc + s.mc === 0)) text = T`Sin actividad`;
    }
    set(r.actT, text); r.act.hidden = !text; r.act.dataset.k = pend.length ? 'pend' : '';
    r.tx.hidden = !txid;
    if (txid) { r.tx.onclick = () => openTx(txid); r.tx.setAttribute('aria-label', T`Ver la tx ${txid.slice(0, 8)}…${txid.slice(-6)}`); }
    const stTxt = !okHere ? T`En pausa: el servidor es público y aún no lo has confirmado.`
      : why === 'link' ? T`En pausa hasta que confirmes el servidor del enlace.`
      : why === 'backup' ? T`En pausa mientras responde el respaldo.` : why === 'offline' ? T`En pausa: sin conexión.`
        : st?.err ? errText(st.err, host())
          : !s ? T`Consultando…`
            : st.txErr ? T`El saldo está al día, pero ${host()} no ha dado la lista de movimientos. Se vuelve a intentar.` : '';
    set(r.st, stTxt); r.st.hidden = !stTxt;
  }

  function paint() {
    if (!open || !ui) return;
    const u = ui, n = list.length, s = sv(), why = halted(), fo = flagOn(), nW = fo ? wl?.count || 0 : 0;
    set(u.top, n ? T`${n} de ${ADDR_MAX} · solo en este navegador` : '');
    u.top.hidden = !n; u.empty.hidden = !!n || !!nW; u.bk.hidden = !n; u.how.hidden = !n && !nW;
    // El archivo permite recuperar la lista incluso cuando está vacía.
    u.exp.hidden = u.wipe.hidden = !n;
    // con «Carteras (xpub)» encendido, la misma caja también acepta claves y descriptores
    set(u.ht, fo ? T`Añadir una dirección o una cartera` : T`Añadir una dirección`);
    u.add.setAttribute('aria-label', u.ht.textContent);
    set(u.ls, fo ? T`Dirección Bitcoin, xpub o descriptor` : T`Dirección Bitcoin`);
    u.addr.placeholder = fo ? T`bc1q…, xpub…, zpub… o wpkh(…)` : T`bc1q…, bc1p…, 1… o 3…`;
    u.emptyX.hidden = !fo;
    if (fo) wl?.paint(); else u.wal.hidden = true;
    set(u.stop, why === 'link' ? T`En pausa hasta que confirmes el servidor del enlace.`
      : why === 'backup' ? T`En pausa: tu servidor no responde, y al respaldo no se le pregunta por tus direcciones. Se reanuda sola cuando vuelva.`
      : why === 'offline' ? T`Sin conexión: en pausa hasta que vuelva la red.` : '');
    u.stop.hidden = !u.stop.textContent;
    // el servidor es el público y hay direcciones que se añadieron con otro: en pausa hasta que lo confirmes
    const held = s?.pub ? list.filter(w => w.p !== 1) : [];
    if (held.length && !u.resume.firstChild) {
      u.resume.append(pubCard({ goText: T`Consultar de todos modos`, go: () => { u.resume.replaceChildren(); allowPub(list.filter(w => w.p !== 1)); paint(); },
        text: held.length === 1 ? T`Una de tus direcciones está en pausa: se añadió con otro servidor y a ${s.name} aún no se le ha preguntado por ella.`
          : T`${held.length} de tus direcciones están en pausa: se añadieron con otro servidor y a ${s.name} aún no se le ha preguntado por ellas.` }));
    } else if (!held.length && u.resume.firstChild) u.resume.replaceChildren();
    // la tarjeta antes de añadir (o de cargar una lista) con el servidor público
    if (ask && !s?.pub) ask = null;
    if (ask && !u.ask.firstChild) {
      const a = ask, cancel = () => { ask = null; u.ask.replaceChildren(); paint(); (a.kind === 'file' ? u.imp : u.addr).focus(); };
      u.ask.append(pubCard({ goText: T`Seguir de todos modos`, cancel,
        text: a.kind === 'file' ? T`La lista trae ${a.list.length} direcciones.` : '',
        go: () => { ask = null; u.ask.replaceChildren(); if (a.kind === 'file') merge(a.list, true); else done(add(a.a, a.n, true)); } }));
    } else if (!ask && u.ask.firstChild) u.ask.replaceChildren();
    // lo que ve el servidor, dicho en corto y según cuál sea
    set(u.priv, !s ? '' : (s.own ? T`Se consulta en ${s.name}, el servidor que elegiste, cada minuto con la app abierta.`
      : s.pub ? T`${s.name}, un servidor público, verá tu IP y la dirección cada minuto con la app abierta.`
        : T`Quien opera ${s.name} verá tu IP y la dirección, cada minuto con la app abierta.`) + ' ' + T`El nombre no sale de este navegador.`);
    u.add.hidden = n >= ADDR_MAX && (!fo || !!wl?.full) && ask?.kind !== 'file';
    u.jump.hidden = (!n && !nW) || u.add.hidden;
    set(u.jump, u.ht.textContent);
    // avisos: el nivel elegido en Ajustes
    u.nf.hidden = (!n && !nW) || !notify?.supported || !avisos;
    if (!u.nf.hidden) set(u.nf, T`Avisos: ${avisos.name()}` + ' ›');
    // las filas, en el orden en que se añadieron
    const want = [];
    for (const w of list) {
      let r = rows.get(w.a);
      if (!r) { r = row(w); rows.set(w.a, r); }
      paintRow(r, w); want.push(r.root);
    }
    for (const [a, r] of rows) if (!list.some(w => w.a === a)) { r.root.remove(); rows.delete(a); }
    const now = [...u.list.children];
    if (want.some((x, i) => x !== now[i]) && !u.list.contains(document.activeElement)) u.list.replaceChildren(...want);
    else for (const x of want) if (!x.isConnected) u.list.append(x);
  }

  // ---------- ritmo de la página ----------
  // Al volver (a la pestaña, a la app, a la red): una ronda ya si hace rato de la última. Al irse:
  // más despacio, o nada si no hay avisos del sistema.
  const wake = () => {
    if (off || !list.length) return;
    if (document.hidden) { if (!running) schedule(); return; }
    if (Date.now() - last > 20000) schedule(500); else if (!timer && !running) schedule();
  };
  document.addEventListener('visibilitychange', wake);
  addEventListener('online', wake); addEventListener('pageshow', wake);
  if (list.length) schedule(2500);                                // tras cargar: ¿qué ha pasado mientras no mirabas?
  if (flagOn() && store.get(WKEY)) setTimeout(loadWallets, 2000);  // carteras que pediste recordar: a seguirlas

  const api = {
    get count() { return list.length; },
    max: ADDR_MAX,
    // el nombre que le diste a una dirección, por su forma abreviada (la que guarda «Resumen»), o ''
    name: s => list.find(w => shortAddr(w.a, true) === s)?.n || '',
    // para el menú: «3 de 20», «en pausa», «1 cartera» o «ninguna todavía»
    get note() {
      const nW = flagOn() ? wl?.count || 0 : 0, cw = nW === 1 ? T`1 cartera` : nW ? T`${nW} carteras` : '';
      if (!list.length) return !nW ? T`ninguna todavía` : wl.held ? T`${cw} · en pausa` : cw;
      const a = halted() === 'backup' || halted() === 'link' || list.some(w => !allowed(w)) || (nW && wl.held) ? T`${list.length} · en pausa` : T`${list.length} de ${ADDR_MAX}`;
      return cw ? `${a} · ${cw}` : a;
    },
    // «Carteras (xpub)» en Herramientas → Ajustes
    get flagNote() { return flagOn() ? T`en pruebas · encendido` : T`en pruebas · apagado`; },
    flagView,
    // value: lo pegado en el buscador (una dirección, una xpub o un descriptor), ya en la caja y comprobado aquí
    open(value) {
      if (off) return;
      if (!ui) ui = build();
      if (!tools.isOpen) tools.open();
      open = true; paint();
      tools.show(T`Direcciones`, ui.root, () => { open = false; ask = null; seq++; ui?.ask.replaceChildren(); ui?.wask.replaceChildren(); });
      // con el dedo, abrir el panel no saca el teclado: el foco, en el panel y no en la caja
      if (document.activeElement?.tagName === 'INPUT' && !matchMedia('(hover:hover) and (pointer:fine)').matches) ui.root.focus({ preventScroll: true });
      if (list.length && !running && Date.now() - last > 20000) schedule(300);   // al abrir, datos frescos
      if (typeof value === 'string' && value) { ui.name.value = ''; ui.addr.value = value; ui.addr.oninput(); ui.add.scrollIntoView?.({ block: 'nearest' }); }
    },
    // bloque nuevo: si algo esperaba, puede haberse confirmado
    onBlock() { if (!off && [...live.values()].some(st => st.pend > 0)) schedule(4000); if (flagOn()) wl?.onBlock(); },
    update: paint,
    // confirmaste el servidor del enlace (main.js): una ronda ya, sin esperar al minuto
    resume() { if (off) return; if (list.length) schedule(500); wl?.resume(); },
  };
  return api;
}
