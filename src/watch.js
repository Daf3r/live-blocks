// Seguir transacciones: una lista local (máx. 20) que vive solo en este navegador. Mientras
// alguna espera, una banda bajo la cabecera dice cuántos bloques le faltan; al confirmarse se
// celebra (y se avisa con una notificación solo si lo activaste). Y se las ve viajar: llevan un
// banderín ★ en la escena y un punto en el raíl de la banda, que solo se mueven cuando de verdad
// cambia algo (la cola del servidor o un bloque). Lo único que sale de aquí
// son las consultas de estado al servidor PRINCIPAL que elegiste (/api/tx/:txid y /api/tx/:txid/status):
// sin cobertura y nunca al respaldo, ni siquiera cuando el principal va lento o no responde.
import { askPermission, permHelp, show, needsInstall, installHelp, perm, onPermChange, firstTest } from './notify.js';
import { nf } from './format.js';
import { TXID } from './api.js';
import { WATCH_MAX as MAX, byUrgency, etaMinutes, etaText, stuckInfo, cleanNote } from './follow-calc.js';
import { T } from './i18n.js';

const KEY = 'lb.watch', NKEY = 'lb.notify', POLL = 30000;
const goalOK = n => Number.isInteger(n) && n > 0 && n <= 9999;
const heightOf = n => Number.isInteger(n) && n > 0 && n < 1e8 ? n : 0;
const hashOf = h => typeof h === 'string' && TXID.test(h) ? h : null;
// Solo la última lectura del panel, sin construir un historial de tarifas.
function observation(d) {
  if (!d || !Number.isFinite(d.at) || d.at <= 0 || d.at > Date.now()) return null;
  if (d.c) return heightOf(d.c) ? { at: d.at, c: d.c, confs: heightOf(d.confs) } : null;
  if (d.gone === true) return { at: d.at, gone: true };
  if (![d.rate, d.cut].every(v => Number.isFinite(v) && v >= 0 && v < 1e9)) return null;
  return { at: d.at, rate: d.rate, cut: d.cut, i: Number.isInteger(d.i) && d.i >= 0 && d.i < 100 ? d.i : null };
}
// Una revisión requiere atención inmediata. Dentro de cada nivel sigue mandando la cola.
function byAction(a, b) {
  const rank = d => d.review ? 0 : d.gone || d.stuck || d.low ? 1 : d.c && (!d.group || d.met) ? 3 : 2;
  return rank(a) - rank(b) || byUrgency(a, b);
}
const $ = id => document.getElementById(id);
const short = id => innerWidth < 520 ? id.slice(0, 6) + '…' + id.slice(-4) : id.slice(0, 8) + '…' + id.slice(-8);      // en móvil, corto: entero no cabe junto a lo que le pasa
// «tras 25 min», «tras 3 h»: lo que pasó entre seguirla y verla confirmada (si se sabe)
const took = w => { const m = w.t > 0 && w.ct > w.t ? Math.round((w.ct - w.t) / 60000) : 0; return !m ? '' : m < 90 ? T`tras ${m} min` : m < 2880 ? T`tras ${Math.round(m / 60)} h` : T`tras ${Math.round(m / 1440)} días`; };

// proj(): bloques estimados · flight(): ¿hay un bloque animándose? · openTx(id) · openMenu() ·
// tip(): altura actual · blockMs(): lo que tarda un bloque en esta época (o null) ·
// celebrate(id, altura, «tras X min»): la fiesta en la escena · hop(id): acaba de entrar en el próximo bloque · onChange(): algo cambió (para repintar menús)
// ping(id, { away, shown }): tras confirmarse, lo demás (sonido, vibración, título): away = no la miras; shown = salió la notificación
// log(e): lo que acaba de pasar, para «Resumen» (recap.js): { k: 'conf', id, h, f, fs, since, bt } al confirmarse
// (con lo que ya se sabe: fee, cuándo la vio el servidor, cuándo la seguiste y la hora de su bloque) o
// { k: 'gone', id, seen } cuando sale del mempool (seen: la última vez que se la vio esperando en esta sesión)
// hold(): no preguntar nada todavía (el servidor de un enlace que aún no has confirmado: servers.js)
export function createWatch({ src, scene, store, demo, proj, tip, blockMs, flight, openTx, openMenu, celebrate, hop, ping, onChange, log, hold, masked = () => false }) {
  const band = $('watch'), text = $('watch-t'), sub = $('watch-n'), when = $('watch-e'), rail = $('watch-r');
  let list = load(), party = null, partyT = 0, blockT = 0, showT = 0, hopT = 0, busy = false, swept = 0;
  const dots = new Map();                                        // id → su punto en el raíl

  // Lo guardado se valida al leerlo: lista corta de { id: txid, c: altura de confirmación o 0,
  // n: nota, t: cuándo se empezó a seguir (ms), h: altura de entonces, ct: cuándo se vio confirmada,
  // s: 1 si ya se la vio en el mempool, g: 1 si ya se avisó de que salió de él (para no repetirlo) }.
  function load() {
    if (demo) return [];
    try {
      const raw = store.get(KEY);
      if (!raw || raw.length > 24000) return [];
      const a = JSON.parse(raw), seen = new Set(), goals = new Map(), out = [];
      if (!Array.isArray(a)) return [];
      for (const x of a) {
        if (out.length >= MAX) break;
        if (!x || typeof x.id !== 'string' || !TXID.test(x.id) || seen.has(x.id)) continue;
        const c = heightOf(x.c), review = !c && heightOf(x.review), prev = observation(x.prev);
        const group = goalOK(x.goal) ? cleanNote(x.group) : '';
        if (group && !goals.has(group)) goals.set(group, x.goal);
        const num = (v, max) => (Number.isFinite(v) && v > 0 && v < max ? Math.floor(v) : 0);
        seen.add(x.id); out.push({ id: x.id, c, n: cleanNote(x.n), t: num(x.t, 1e14), h: num(x.h, 1e8), ct: num(x.ct, 1e14), s: !c && x.s === 1 ? 1 : 0, g: !c && x.g === 1 ? 1 : 0, rate: null,
          hash: (c || review) ? hashOf(x.hash) : null, expected: review ? hashOf(x.expected) : null, review, st: c ? 'conf' : review ? 'review' : 'new',
          group, goal: goals.get(group), prev: prev && { ...prev, gap: true } });
      }
      return out;
    } catch { return []; }
  }
  const save = () => { if (list.length) store.set(KEY, JSON.stringify(list.map(w => ({ id: w.id, c: w.c, ...(w.n && { n: w.n }), ...(w.t && { t: w.t }), ...(w.h && { h: w.h }), ...(w.ct && { ct: w.ct }),
    ...(w.s && !w.c && { s: 1 }), ...(w.g && !w.c && { g: 1 }), ...(w.group && { group: w.group, goal: w.goal }),
    ...(w.prev && { prev: observation(w.prev) }), ...(w.hash && { hash: w.hash }), ...(w.review && { review: w.review, ...(w.expected && { expected: w.expected }) }) })))); else store.del(KEY); scene.setStars(list.map(w => w.id)); };
  scene.setStars(list.map(w => w.id));

  // ¿Cuántos bloques tiene por delante? { i: 0 } = entra en el próximo; null = aún no se sabe.
  function ahead(w) {
    if (w.review) return null;
    const e = scene.pool.get(w.id), P = proj();
    if (e && scene.projMode && e.band) return { i: 0 };
    const rate = e?.rate ?? w.rate;
    if (rate == null || !P.length) return null;
    let i = P.findIndex(p => rate >= (p.feeRange?.[0] ?? p.medianFee));
    if (i < 0) i = P.length - 1;
    if (i === 0 && scene.projMode && e && !e.band && P.length > 1) i = 1;      // la plantilla real manda
    return { i, rest: i > 0 && i === P.length - 1 && P[i].blockVSize > 1.5e6 };
  }
  // Todo lo que la tarjeta de «Siguiendo» necesita saber de una tx, de una vez.
  function info(w) {
    const common = { id: w.id, c: w.c, n: w.n, st: w.st, checked: w.checked || 0, group: w.group, goal: w.goal, met: false, prev: w.prev };
    if (w.review) return { ...common, review: w.review, confs: null };
    if (w.c) {
      const confs = w.c > 1 && tip?.() >= w.c ? tip() - w.c + 1 : null;
      return { ...common, hash: w.hash, time: w.time, took: took(w), confs, met: !!w.group && (confs ?? 1) >= w.goal };
    }
    const gone = w.st === 'gone', a = gone ? null : ahead(w), P = proj(), e = scene.pool.get(w.id), rate = e?.rate ?? w.rate, cut = P[0]?.feeRange?.[0] ?? null;
    const s = stuckInfo({ h0: w.h, tip: tip?.() ?? 0, i: a ? a.i : null, rate, cut });
    return { ...common, gone, i: a ? a.i : null, rest: !!a?.rest, blocks: Math.max(2, Math.min(8, P.length)), rate, cut, fee: w.fee ?? e?.fee ?? null, vsize: w.vs ?? e?.vsize ?? null,
      waited: s.waited, stuck: !gone && s.stuck, low: !gone && s.low, eta: a ? etaMinutes(a.i, blockMs?.() ?? undefined, a.rest) : null };
  }
  // Se guarda al salir de «Siguiendo». Ver la lista o editar una nota no genera consultas.
  function remember() {
    let changed = false;
    for (const w of list) {
      if (w.review) continue;
      const prev = observation({ ...info(w), at: Date.now() });
      if (prev) { w.prev = prev; if (document.hidden) w.prev.gap = true; changed = true; }
    }
    if (changed) save();
  }
  function describe(w) {
    if (w.review) return T`Volviendo a comprobar`;
    if (w.c) return w.c > 1 ? T`✓ bloque #${nf.format(w.c)}` : T`✓ confirmada`;
    if (w.st === 'gone') return T`no está en el mempool`;
    const a = ahead(w);
    return !a ? T`buscándola…` : a.i === 0 ? T`entra en el próximo bloque` : a.rest ? T`al fondo de la cola` : T`faltan ~${a.i + 1} bloques`;
  }

  // La banda ocupa su propia fila: al aparecer o irse cambia el alto de la escena, así que
  // nunca se hace con un bloque en pleno vuelo (se cortaría su animación).
  function setShown(v) {
    clearTimeout(showT);
    if (band.hidden !== v) return;
    if (flight()) { showT = setTimeout(() => setShown(v), 1200); return; }
    band.hidden = !v;
  }
  function render() {
    const pend = list.filter(w => !w.c);
    setShown(!!party || pend.length > 0);
    band.classList.toggle('ok', !!party);
    let t = '', s = '', e = '', label = '';
    if (party) { t = T`✓ ${short(party.id)} confirmada`; s = [party.c > 1 ? T`bloque #${nf.format(party.c)}` : '', took(party)].filter(Boolean).join(' · '); label = T`Ver la transacción`; }
    else if (pend.length === 1) {
      const w = pend[0], a = ahead(w);
      t = T`Sigues ${short(w.id)}`; s = describe(w); e = a && w.st !== 'gone' ? etaText(etaMinutes(a.i, blockMs?.() ?? undefined, a.rest)) : ''; label = T`Ver la transacción`;
    } else if (pend.length) {
      // la que antes entra, primero
      const best = pend.map(w => ({ w, a: ahead(w) })).filter(x => x.a && x.w.st !== 'gone').sort((x, y) => x.a.i - y.a.i)[0];
      t = T`Sigues ${pend.length} txs`; s = best ? (best.a.i === 0 ? T`la primera, en el próximo bloque` : best.a.rest ? T`al fondo de la cola` : T`la primera, a ~${best.a.i + 1} bloques`) : T`buscándolas…`;
      label = T`Ver las transacciones que sigues`;
    }
    travel(pend);
    if (text.textContent !== t) text.textContent = t;
    if (sub.textContent !== s) sub.textContent = s;
    if (when.textContent !== e) when.textContent = e;
    band.title = label;
  }

  // El raíl: un tramo por bloque estimado, de «al fondo» (izquierda) a «el próximo» (derecha), y
  // un punto por cada tx que sigues. El punto se desliza cuando su tx cambia de bloque, y al
  // entrar de verdad en el próximo (lo dice la plantilla o la cola del servidor) se avisa una vez.
  function travel(pend) {
    const n = Math.max(2, Math.min(8, proj().length)), live = new Set(), same = new Map();
    rail.style.setProperty('--n', String(n)); band.dataset.n = String(n);
    rail.classList.toggle('one', pend.length === 1 && !party);
    for (const w of party ? [party] : pend) {
      const a = w.c ? { i: -1 } : w.st === 'gone' ? null : ahead(w);
      if (!w.c && a && w.i > 0 && a.i === 0 && w.st !== 'gone') {
        band.classList.remove('hop'); void band.offsetWidth; band.classList.add('hop');
        clearTimeout(hopT); hopT = setTimeout(() => band.classList.remove('hop'), 2600);
        hop?.(w.id);
      }
      if (!w.c) w.i = a ? a.i : null;
      if (!a) continue;
      let d = dots.get(w.id);
      if (!d) { d = document.createElement('i'); dots.set(w.id, d); rail.append(d); }
      const x = a.i < 0 ? 100 : (n - Math.min(a.i, n - 1) - 0.5) / n * 100;
      d.style.left = x.toFixed(2) + '%';
      const k = same.get(x) || 0; same.set(x, k + 1); d.style.marginLeft = (a.i < 0 ? -10 : -4 - 7 * k) + 'px';   // las que comparten bloque, en fila
      if (rail.classList.contains('one')) rail.style.setProperty('--x', x.toFixed(2) + '%');
      live.add(w.id);
    }
    for (const [id, d] of dots) if (!live.has(id)) { d.remove(); dots.delete(id); }
  }

  // quiet: ya estaba confirmada cuando se empezó a seguir (no hay nada que celebrar) · bt: hora del bloque (s), si se sabe
  function confirmed(w, height, quiet, bt, hash) {
    const reviewing = w.review;
    w.c = heightOf(height) || 1; w.st = 'conf'; w.hash = hashOf(hash); w.time = bt; w.review = 0; w.expected = null;
    if (quiet) { save(); return; }
    w.ct = Date.now(); w.just = !reviewing; save();
    log?.({ k: 'conf', id: w.id, h: height > 0 ? height : null, f: w.fee ?? null, fs: w.fs || 0, since: w.t || 0, bt: bt || 0 });
    if (reviewing) return;                            // corregir el registro sin repetir el aviso
    party = w; clearTimeout(partyT); partyT = setTimeout(endParty, 12000);
    celebrate(w.id, height > 0 ? height : null, took(w));
    // La notificación es para cuando no la miras: pestaña oculta, o a la vista pero con otra app delante
    // (sin foco). Si la miras, basta lo de dentro (banda, nota, sonido). Se queda hasta que la quites.
    const away = document.hidden || !document.hasFocus();
    const body = [masked() ? '' : w.n || short(w.id), height > 0 ? T`bloque #${nf.format(height)}` : '', took(w)].filter(Boolean).join(' · ');
    const sent = notifyOn() && away ? show(T`Transacción confirmada`, { body, tag: w.id, requireInteraction: true, vibrate: [200, 100, 200], data: { tx: w.id } }) : Promise.resolve({ ok: false });
    sent.then(r => ping?.(w.id, { away, height, shown: !!r.ok }), () => ping?.(w.id, { away, height, shown: false }));
  }
  function endParty() {
    if (flight()) { partyT = setTimeout(endParty, 1500); return; }
    party = null; render();
  }

  // Los bloques ya recibidos permiten detectar el cambio incluso tras cerrar y abrir la app.
  // Una revisión conserva la altura y el hash anteriores, pero deja de contar como confirmada.
  function reviewBlocks(blocks, fork = 0) {
    let changed = false;
    for (const w of list) {
      const height = w.review || w.c;
      if (!height) continue;
      const current = hashOf(blocks.find(b => !b.stale && b.height === height)?.id);
      const affected = fork && height >= fork;
      if (w.review) {
        // El bloque puede cambiar otra vez mientras el servidor contesta, incluso volver al original.
        if ((current || affected) && current !== w.expected) { w.expected = current; changed = true; }
        continue;
      }
      if (current && current === w.hash) continue;
      if (!affected && !(w.hash && current)) continue;
      w.expected = current; w.review = w.c; w.c = 0; w.ct = 0; w.just = false; w.st = 'review';
      w.miss = 0; w.g = 0; w.s = 1; changed = true;
      if (party === w) { party = null; clearTimeout(partyT); }
      log?.({ k: 'review', id: w.id, h: w.review });
    }
    if (changed) { save(); render(); onChange?.(); }
    return changed;
  }

  async function check(w) {
    if (hold?.()) return;                                        // ni una consulta al servidor de un enlace sin confirmar
    // También una respuesta «pendiente» o un 404 pueden pertenecer a una rama ya sustituida.
    const expected = w.expected, vigente = () => list.includes(w) && !w.c && expected === w.expected;
    // lo que la cola ya dice de ella (sin pedir nada): su fee y cuándo la vio el servidor, para «Resumen»
    const pe = scene.pool.get(w.id);
    if (pe) { if (pe.time > 0) w.fs = pe.time; if (w.fee == null && pe.fee >= 0) { w.fee = pe.fee; if (pe.vsize > 0) w.vs = pe.vsize; } }
    try {
      let st;
      if (!w.review && w.rate == null && !pe) {                               // la primera vez (o tras recargar): su fee
        const tx = await src.fetchTx(w.id, { main: true });
        w.rate = tx.weight > 0 ? tx.fee / (tx.weight / 4) : null; st = tx.status;
        if (tx.weight > 0 && tx.fee >= 0) { w.fee = tx.fee; w.vs = Math.ceil(tx.weight / 4); }
      } else st = await src.fetchTxStatus(w.id, { main: true });
      if (!vigente()) return;
      // Contrastar con el bloque vigente al recibir la respuesta, también si cambió durante la consulta.
      if (w.review && st.confirmed) {
        if (!heightOf(st.height)) return;
        if (st.height === w.review && w.expected) {
          if (st.hash !== w.expected) return;
        } else if (w.hash && st.hash === w.hash) return;
      }
      if (w.prev && Date.now() - Math.max(w.checked || 0, w.prev.at) > POLL * 3) w.prev.gap = true;
      w.checked = Date.now();
      if (st.confirmed) confirmed(w, st.height, w.fresh, st.time, st.hash);
      else {
        w.st = 'pend'; w.miss = 0; w.ok = Date.now();
        if (w.review) {
          log?.({ k: 'pending', id: w.id, h: w.review });
          w.hash = null; w.review = 0; w.expected = null; save();
        }
        if (!w.s || w.g) { w.s = 1; w.g = 0; save(); }             // existe (o ha vuelto): si sale del mempool, se avisará
      }
      w.fresh = false;
    } catch (e) {
      if (!vigente()) return;
      if (w.prev && e?.status !== 404) w.prev.gap = true;
      if (e?.status === 404) {                 // reemplazada, descartada o aún sin propagar; otros fallos: a la próxima
        if (!w.review) w.st = 'gone';
        w.fresh = false;
        // Se avisa (y se apunta en «Resumen») una vez, si antes se la vio esperando y el servidor principal
        // sigue sin encontrarla en una ronda al menos 20 s después de la primera que falló (w.miss: cuándo
        // fue): un solo 404 puede ser un servidor de varios que aún no la tiene, o uno guardado un momento.
        // (La consulta va siempre al principal; aun así, mientras contesta el respaldo no se avisa: el
        // principal puede estar a medias.)
        if (w.s && !w.g && !src.onBackup) {
          if (!w.miss) w.miss = Date.now();
          else if (Date.now() - w.miss >= 20000) { w.st = 'gone'; w.review = 0; w.expected = null; w.hash = null; w.g = 1; save(); log?.({ k: 'gone', id: w.id, seen: w.ok || 0 }); }
        }
      }
    }
  }
  // Una tanda de bloques y el cambio de punta pueden llegar juntos: basta una ronda.
  function afterBlock() { clearTimeout(blockT); blockT = setTimeout(sweep, 2500); }
  // Una ronda: las pendientes, de una en una. Con la pestaña
  // oculta solo si pediste que se te avise.
  async function sweep() {
    if (busy || demo || hold?.() || (document.hidden && !notifyOn())) return;
    swept = Date.now();
    const pend = list.filter(w => !w.c);
    if (!pend.length) return;
    busy = true;
    try { for (const w of pend) await check(w); } finally { busy = false; }
    render(); onChange?.();
  }

  // ---------- notificaciones: apagadas salvo que las enciendas; el permiso se pide con tu clic ----------
  // lb.notify guarda lo que quieres, no lo que el navegador deja: si la petición no se vio (Brave y
  // Chrome a veces solo ponen una campana en la barra) y la permites después, ya avisa sin volver aquí.
  const canNotify = typeof Notification === 'function';
  const want = () => canNotify && store.get(NKEY) === '1';
  const notifyOn = () => want() && Notification.permission === 'granted';
  // ask = false: solo se apunta la intención (el permiso lo pide, en ese mismo gesto, quien llama: push.js)
  async function setNotify(v, ask = true) {
    if (!v || !canNotify) { store.del(NKEY); onChange?.(); return false; }
    store.set(NKEY, '1');
    if (!ask) { onChange?.(); return Notification.permission === 'granted'; }
    const p = await askPermission(store);                        // con tu clic; la primera vez que se concede, una de prueba
    onChange?.();
    return p === 'granted';
  }
  onPermChange(p => { if (p === 'granted' && want()) firstTest(store); onChange?.(); });

  band.onclick = () => {
    const pend = list.filter(w => !w.c);
    if (party) openTx(party.id); else if (pend.length === 1) openTx(pend[0].id); else openMenu();     // varias: el panel «Siguiendo»
  };
  setInterval(sweep, POLL);
  // al volver (a la pestaña, a la app, a la red): una ronda ya, sin esperar a los 30 s
  const soon = () => { if (!document.hidden && Date.now() - swept > 5000) sweep(); };
  document.addEventListener('visibilitychange', soon);
  for (const ev of ['pageshow', 'online', 'focus']) addEventListener(ev, soon);
  render();
  if (list.some(w => !w.c)) setTimeout(sweep, 1500);             // tras cargar: ¿se confirmó mientras no mirabas?

  return {
    get list() { return list; },
    get full() { return list.length >= MAX; },
    max: MAX,
    // para el panel «Siguiendo»: lo que hay que saber de cada una, ordenadas por urgencia
    cards() { return list.map(info).sort(byAction); },
    remember,
    get lastChecked() { return Math.max(0, ...list.map(w => w.checked || 0)); },
    group(ids, name, goal, editing = '') {
      const group = cleanNote(name), selected = new Set(ids);
      if (!group || !goalOK(goal) || !list.some(w => selected.has(w.id))) return false;
      if (group !== editing && list.some(w => w.group === group)) return false;
      for (const w of list) {
        if (selected.has(w.id)) { w.group = group; w.goal = goal; }
        else if (editing && w.group === editing) { delete w.group; delete w.goal; }
      }
      save(); onChange?.(); return true;
    },
    ungroup(name) {
      for (const w of list) if (w.group === name) { delete w.group; delete w.goal; }
      save(); onChange?.();
    },
    info: id => { const w = list.find(x => x.id === id); return w ? info(w) : null; },
    // ¿acaba de confirmarse? (solo responde que sí una vez: para el sello)
    fresh(id) { const w = list.find(x => x.id === id); if (!w?.just) return false; w.just = false; return true; },
    setNote(id, text) { const w = list.find(x => x.id === id); if (!w) return ''; w.n = cleanNote(text); save(); onChange?.(); return w.n; },
    clearDone() { list = list.filter(w => !w.c); party = null; clearTimeout(partyT); save(); render(); onChange?.(); },
    // Seguir sin abrir (desde el buscador): aún no se sabe nada de ella; la primera consulta lo dirá.
    // Si ya estaba confirmada no se celebra. Devuelve 'on', 'has', 'full' u 'off'.
    follow(id) {
      if (demo || !TXID.test(id)) return 'off';
      if (list.some(w => w.id === id)) return 'has';
      if (list.length >= MAX) return 'full';
      const w = { id, c: 0, n: '', t: Date.now(), h: tip?.() ?? 0, ct: 0, rate: null, st: 'new', fresh: true };
      list.push(w); save(); render(); onChange?.();
      check(w).then(() => { render(); onChange?.(); });
      return 'on';
    },
    has: id => list.some(w => w.id === id),
    describe, short,
    // info: lo que la vista de tx ya sabe ({ rate, confirmed, height }). Devuelve 'on', 'off' o 'full'.
    toggle(id, info = {}) {
      if (demo || !TXID.test(id)) return 'off';
      const i = list.findIndex(w => w.id === id);
      if (i >= 0) { const [w] = list.splice(i, 1); if (party === w) { party = null; clearTimeout(partyT); } save(); render(); onChange?.(); return 'off'; }
      if (list.length >= MAX) return 'full';
      const c = info.confirmed ? (info.height > 0 ? info.height : 1) : 0;
      list.push({ id, c, hash: c ? hashOf(info.hash) : null, n: '', t: c ? 0 : Date.now(), h: c ? 0 : tip?.() ?? 0, ct: 0, rate: info.rate > 0 ? info.rate : null, fee: info.fee >= 0 ? info.fee : null, vs: info.vsize > 0 ? info.vsize : null,
        s: !c && info.rate > 0 ? 1 : 0, ok: !c && info.rate > 0 ? Date.now() : 0, st: c ? 'conf' : 'pend' });
      save(); render(); onChange?.();
      return 'on';
    },
    remove(id) { if (this.has(id)) this.toggle(id); },
    clear() { list = []; party = null; clearTimeout(partyT); save(); render(); onChange?.(); },
    update: render,                                              // la cola ha cambiado
    onBlocks(blocks) { if (reviewBlocks(blocks)) afterBlock(); },
    onBlock(b) { if (b) reviewBlocks([b], b.reorg ? heightOf(b.height) : 0); afterBlock(); },                      // un bloque nuevo: ¿ha entrado alguna?
    resume() { setTimeout(sweep, 300); },                        // confirmaste el servidor del enlace: una ronda ya
    // want: lo pediste · on: además el navegador deja · perm: 'granted' | 'denied' | 'default' | 'unsupported'
    notify: { get supported() { return canNotify || needsInstall(); }, get on() { return notifyOn(); }, get want() { return want(); }, get perm() { return perm(); },
      get blocked() { return canNotify && Notification.permission === 'denied'; },
      get help() { return canNotify ? permHelp(Notification.permission) : needsInstall() ? installHelp() : permHelp('default'); }, set: setNotify },
    get pending() { return list.filter(w => !w.c).length; },
  };
}
