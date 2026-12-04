// Seguir transacciones: una lista local (máx. 10) que vive solo en este navegador. Mientras
// alguna espera, una banda bajo la cabecera dice cuántos bloques le faltan; al confirmarse se
// celebra (y se avisa con una notificación solo si lo activaste). Y se las ve viajar: llevan un
// banderín ★ en la escena y un punto en el raíl de la banda, que solo se mueven cuando de verdad
// cambia algo (la cola del servidor o un bloque). Lo único que sale de aquí
// son las consultas de estado al servidor que ya usas (/api/tx/:txid y /api/tx/:txid/status).
import { nf } from './format.js';
import { TXID } from './api.js';

const MAX = 10, KEY = 'lb.watch', NKEY = 'lb.notify', POLL = 30000;
const $ = id => document.getElementById(id);
const short = id => id.slice(0, 8) + '…' + id.slice(-8);
const eta = n => { const m = n * 10; return m < 60 ? `≈ ${m} min` : `≈ ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };

// proj(): bloques estimados · flight(): ¿hay un bloque animándose? · openTx(id) · openMenu() ·
// celebrate(id, altura): la fiesta en la escena · hop(id): acaba de entrar en el próximo bloque · onChange(): algo cambió (para repintar menús)
export function createWatch({ src, scene, store, demo, proj, flight, openTx, openMenu, celebrate, hop, onChange }) {
  const band = $('watch'), text = $('watch-t'), sub = $('watch-n'), when = $('watch-e'), rail = $('watch-r');
  let list = load(), party = null, partyT = 0, showT = 0, hopT = 0, busy = false;
  const dots = new Map();                                        // id → su punto en el raíl

  // Lo guardado se valida al leerlo: lista corta de { id: txid, c: altura de confirmación o 0 }.
  function load() {
    if (demo) return [];
    try {
      const raw = store.get(KEY);
      if (!raw || raw.length > 4000) return [];
      const a = JSON.parse(raw), seen = new Set(), out = [];
      if (!Array.isArray(a)) return [];
      for (const x of a) {
        if (out.length >= MAX) break;
        if (!x || typeof x.id !== 'string' || !TXID.test(x.id) || seen.has(x.id)) continue;
        const c = Number.isInteger(x.c) && x.c > 0 && x.c < 1e8 ? x.c : 0;
        seen.add(x.id); out.push({ id: x.id, c, rate: null, st: c ? 'conf' : 'new' });
      }
      return out;
    } catch { return []; }
  }
  const save = () => { if (list.length) store.set(KEY, JSON.stringify(list.map(w => ({ id: w.id, c: w.c })))); else store.del(KEY); scene.setStars(list.map(w => w.id)); };
  scene.setStars(list.map(w => w.id));

  // ¿Cuántos bloques tiene por delante? { i: 0 } = entra en el próximo; null = aún no se sabe.
  function ahead(w) {
    const e = scene.pool.get(w.id), P = proj();
    if (e && scene.projMode && e.band) return { i: 0 };
    const rate = e?.rate ?? w.rate;
    if (rate == null || !P.length) return null;
    let i = P.findIndex(p => rate >= (p.feeRange?.[0] ?? p.medianFee));
    if (i < 0) i = P.length - 1;
    if (i === 0 && scene.projMode && e && !e.band && P.length > 1) i = 1;      // la plantilla real manda
    return { i, rest: i > 0 && i === P.length - 1 && P[i].blockVSize > 1.5e6 };
  }
  function describe(w) {
    if (w.c) return w.c > 1 ? `✓ bloque #${nf.format(w.c)}` : '✓ confirmada';
    if (w.st === 'gone') return 'no está en el mempool';
    const a = ahead(w);
    return !a ? 'buscándola…' : a.i === 0 ? 'entra en el próximo bloque' : a.rest ? 'al fondo de la cola' : `faltan ~${a.i + 1} bloques`;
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
    if (party) { t = `✓ ${short(party.id)} confirmada`; s = party.c > 1 ? `bloque #${nf.format(party.c)}` : ''; label = 'Ver la transacción'; }
    else if (pend.length === 1) {
      const w = pend[0], a = ahead(w);
      t = `Sigues ${short(w.id)}`; s = describe(w); e = a && !a.rest && w.st !== 'gone' ? eta(a.i + 1) : ''; label = 'Ver la transacción';
    } else if (pend.length) {
      // la que antes entra, primero
      const best = pend.map(w => ({ w, a: ahead(w) })).filter(x => x.a && x.w.st !== 'gone').sort((x, y) => x.a.i - y.a.i)[0];
      t = `Sigues ${pend.length} txs`; s = best ? (best.a.i === 0 ? 'la primera, en el próximo bloque' : best.a.rest ? 'al fondo de la cola' : `la primera, a ~${best.a.i + 1} bloques`) : 'buscándolas…';
      label = 'Ver las transacciones que sigues';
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

  function confirmed(w, height) {
    w.c = height > 0 ? height : 1; w.st = 'conf'; save();
    party = w; clearTimeout(partyT); partyT = setTimeout(endParty, 12000);
    celebrate(w.id, height > 0 ? height : null);
    if (notifyOn() && document.hidden) {
      try { new Notification('Transacción confirmada', { body: `${short(w.id)}${height > 0 ? ` · bloque #${nf.format(height)}` : ''}`, tag: w.id }); } catch { /* p. ej. Android: solo desde un service worker */ }
    }
  }
  function endParty() {
    if (flight()) { partyT = setTimeout(endParty, 1500); return; }
    party = null; render();
  }

  async function check(w) {
    try {
      let st;
      if (w.rate == null && !scene.pool.get(w.id)) {             // la primera vez (o tras recargar): su fee
        const tx = await src.fetchTx(w.id);
        w.rate = tx.weight > 0 ? tx.fee / (tx.weight / 4) : null; st = tx.status;
      } else st = await src.fetchTxStatus(w.id);
      if (!list.includes(w) || w.c) return;
      if (st.confirmed) confirmed(w, st.height); else w.st = 'pend';
    } catch (e) {
      if (list.includes(w) && e?.status === 404) w.st = 'gone';   // reemplazada, descartada o aún sin propagar; otros fallos: a la próxima
    }
  }
  // Una ronda: las pendientes, de una en una (como mucho 10 consultas ligeras). Con la pestaña
  // oculta solo si pediste que se te avise.
  async function sweep() {
    if (busy || demo || (document.hidden && !notifyOn())) return;
    const pend = list.filter(w => !w.c);
    if (!pend.length) return;
    busy = true;
    try { for (const w of pend) await check(w); } finally { busy = false; }
    render(); onChange?.();
  }

  // ---------- notificaciones: apagadas salvo que las enciendas; el permiso se pide con tu clic ----------
  const canNotify = typeof Notification === 'function';
  const notifyOn = () => canNotify && store.get(NKEY) === '1' && Notification.permission === 'granted';
  async function setNotify(v) {
    if (!v || !canNotify) { store.del(NKEY); return false; }
    let p = Notification.permission;
    if (p === 'default') { try { p = await Notification.requestPermission(); } catch { p = 'denied'; } }
    if (p !== 'granted') { store.del(NKEY); return false; }
    store.set(NKEY, '1');
    return true;
  }

  band.onclick = () => {
    const pend = list.filter(w => !w.c);
    if (party) openTx(party.id); else if (pend.length === 1) openTx(pend[0].id); else openMenu();
  };
  setInterval(sweep, POLL);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sweep(); });
  render();
  if (list.some(w => !w.c)) setTimeout(sweep, 1500);             // tras cargar: ¿se confirmó mientras no mirabas?

  return {
    get list() { return list; },
    get full() { return list.length >= MAX; },
    has: id => list.some(w => w.id === id),
    describe, short,
    // info: lo que la vista de tx ya sabe ({ rate, confirmed, height }). Devuelve 'on', 'off' o 'full'.
    toggle(id, info = {}) {
      if (demo || !TXID.test(id)) return 'off';
      const i = list.findIndex(w => w.id === id);
      if (i >= 0) { const [w] = list.splice(i, 1); if (party === w) { party = null; clearTimeout(partyT); } save(); render(); onChange?.(); return 'off'; }
      if (list.length >= MAX) return 'full';
      const c = info.confirmed ? (info.height > 0 ? info.height : 1) : 0;
      list.push({ id, c, rate: info.rate > 0 ? info.rate : null, st: c ? 'conf' : 'pend' });
      save(); render(); onChange?.();
      return 'on';
    },
    remove(id) { if (this.has(id)) this.toggle(id); },
    clear() { list = []; party = null; clearTimeout(partyT); save(); render(); onChange?.(); },
    update: render,                                              // la cola ha cambiado
    onBlock() { setTimeout(sweep, 2500); },                      // un bloque nuevo: ¿ha entrado alguna?
    notify: { get supported() { return canNotify; }, get on() { return notifyOn(); }, get blocked() { return canNotify && Notification.permission === 'denied'; }, set: setNotify },
  };
}
