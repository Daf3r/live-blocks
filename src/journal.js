// «Tu actividad»: el registro local de lo que la app ya sabe de lo que sigues —txs de «Siguiendo» que se
// confirman o salen del mempool y pagos que llegan a tus «Direcciones»— y sus cuentas por hoy, 7 y
// 30 días. Puro (sin DOM ni red): tests/journal.test.mjs.
//
// Se guarda en localStorage (lb.log), solo en este navegador, como { v: 1, e: [evento…] } (o
// { v: 1, off: 1, e: [] } si lo apagas): como mucho LOG_MAX eventos y LOG_DAYS días; lo más viejo se
// cae al apuntar algo nuevo y al leerlo. No va en la copia de seguridad general y se borra con «Borrar
// mis datos locales». Cada evento, con lo justo para pintarlo y abrir su tx:
//   { k: tipo, t: cuándo (ms), id: txid, h?: altura, f?: fee (sats), w?: espera (s),
//     a?: la dirección abreviada (8…5 caracteres, nunca entera), v?: importe (sats; con signo en rbf y lost) }
// Tipos:
//   conf  una tx que sigues se ha confirmado (t = la hora de su bloque si el servidor la da; h, f, w)
//   review / pending  la confirmación se revisa tras un cambio de bloque / vuelve a estar pendiente
//   gone  una tx que sigues ha salido del mempool: reemplazada (RBF) o descartada
//   in    llega un pago a una de tus direcciones, aún sin confirmar (a, v)
//   inok  un pago a una de tus direcciones, confirmado (a, v, h)
//   rbf   un pago de o a una de tus direcciones se ha reemplazado por otra tx (id = la nueva; a, v)
//   lost  un pago de o a una de tus direcciones ha desaparecido del mempool (a, v)
import { partsAt } from './besthour.js';
import { shortAddr } from './addr.js';
import { eventText } from './addrwatch.js';
import { nf } from './format.js';
import { T, getLang } from './i18n.js';

export const LOG_KEY = 'lb.log', LOG_MAX = 200, LOG_DAYS = 90, DAY = 86400000;
export const KINDS = ['conf', 'review', 'pending', 'gone', 'in', 'inok', 'rbf', 'lost'];
const ADDRESS_KINDS = ['in', 'inok', 'rbf', 'lost'];
export const WINDOWS = [1, 7, 30];                       // hoy, 7 días, 30 días (días naturales, contando hoy)
const STORE_MAX = 80000, MAX_SATS = 21e14, SKEW = 2 * 3600e3;
const TXID = /^[0-9a-f]{64}$/, SHORT = /^[0-9A-Za-z]{2,12}…[0-9A-Za-z]{2,8}$/;
const int = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null);

// ---------- un evento ----------
// Lo que no cuadra se descarta entero (tipo, hora o txid) o se queda sin ese dato (lo demás).
export function cleanEvent(x) {
  if (!x || typeof x !== 'object' || !KINDS.includes(x.k) || !TXID.test(x.id)) return null;
  const t = int(x.t, 1.2e12, 4e12);
  if (t == null) return null;
  const e = { k: x.k, t, id: x.id };
  const h = int(x.h, 1, 1e8), f = int(x.f, 0, MAX_SATS), w = int(x.w, 0, 1e9), v = int(x.v, -MAX_SATS, MAX_SATS);
  if ((x.k === 'review' || x.k === 'pending') && h == null) return null;
  if (h != null) e.h = h;
  if (f != null && x.k === 'conf') e.f = f;
  if (w != null && x.k === 'conf') e.w = w;
  if (ADDRESS_KINDS.includes(x.k)) {
    if (typeof x.a === 'string' && SHORT.test(x.a)) e.a = x.a;
    if (v != null) e.v = v;
  }
  return e;
}
const key = e => `${e.k}:${e.id}:${e.a || ''}`;
// De más viejo a más nuevo, sin repetidos, sin lo de hace más de LOG_DAYS días (ni lo que llega de un
// reloj adelantado más de un día) y solo los LOG_MAX más nuevos.
export function prune(list, now = Date.now()) {
  const seen = new Set(), out = [];
  for (const e of [...list].sort((a, b) => a.t - b.t)) {
    if (e.t < now - LOG_DAYS * DAY || e.t > now + DAY || seen.has(key(e))) continue;
    seen.add(key(e)); out.push(e);
  }
  return out.length > LOG_MAX ? out.slice(-LOG_MAX) : out;
}

// ---------- lo guardado ----------
export function loadLog(raw, now = Date.now()) {
  const none = { off: false, list: [] };
  if (typeof raw !== 'string' || !raw || raw.length > STORE_MAX) return none;
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || o.v !== 1) return none;
    if (o.off === 1) return { off: true, list: [] };
    return { off: false, list: Array.isArray(o.e) ? prune(o.e.slice(-LOG_MAX * 2).map(cleanEvent).filter(Boolean), now) : [] };
  } catch { return none; }
}
// El texto para lb.log, o null si no hay nada que guardar (entonces la clave se borra).
export function saveLog({ off, list }) {
  if (off) return JSON.stringify({ v: 1, off: 1, e: [] });
  return list.length ? JSON.stringify({ v: 1, e: list.map(cleanEvent).filter(Boolean) }) : null;
}

// Apuntar uno: { list, added }. El mismo hecho dos veces (tipo, tx y dirección) no se repite. Si una tx
// que se dio por fuera del mempool acaba confirmada (o un pago desaparecido vuelve y se confirma), lo
// de «fuera» se quita: no pasó.
export function addEvent(list, ev, now = Date.now()) {
  const e = cleanEvent(ev);
  if (!e || list.some(x => key(x) === key(e))) return { list, added: false };
  let out = list;
  // Una transacción en revisión no suma una confirmación ni su fee. Sustituir solo el
  // estado de «Siguiendo» y conservar los movimientos de direcciones con el mismo txid.
  const states = ['conf', 'review', 'pending', 'gone'];
  if (states.includes(e.k)) out = out.filter(x => x.id !== e.id || !states.includes(x.k));
  if (e.k === 'inok') out = out.filter(x => !(x.k === 'lost' && x.id === e.id));
  out = prune([...out, e], now);
  return { list: out, added: out.some(x => key(x) === key(e)) };
}

// ---------- de lo que ya saben watch.js y addrs.js a un evento ----------
// La espera de una tx confirmada, en segundos: desde que el servidor la vio en el mempool (fs, en s; la
// hora que trae cada tx de la cola) o, si no se sabe, desde que empezaste a seguirla (since, ms), hasta
// su bloque (end, ms). Las horas de los bloques las pone quien mina y pueden ir algo adelantadas o
// atrasadas: un poco por debajo de cero cuenta como 0; mucho, como que no se sabe (null).
export function waitOf({ fs = 0, since = 0, end = 0 } = {}) {
  const start = fs > 0 ? fs * 1000 : since > 0 ? since : 0;
  if (!start || !(end > 0)) return null;
  const d = end - start;
  return d < -SKEW ? null : Math.max(0, Math.round(d / 1000));
}
// watch.js → { id, h, f, fs, since, bt: hora del bloque (s) } · t: la hora del bloque (nunca después de
// ahora) o, si el servidor no la da, ahora.
export function confEvent({ id, h, f, fs, since, bt } = {}, now = Date.now()) {
  const t = bt > 0 ? Math.min(bt * 1000, now) : now;
  const e = { k: 'conf', t, id, h, f, w: waitOf({ fs, since, end: t }) };
  for (const k of ['h', 'f', 'w']) if (e[k] == null) delete e[k];
  return e;
}
// Un aviso de addrs.js (addrwatch.diffTxs) → evento, o null si no es de los que se apuntan (los que
// salen, los cambios de saldo sin lista y «desde la última vez» no).
export function addrEvent(e, addr, now = Date.now()) {
  if (!e || !TXID.test(e.txid) || typeof addr !== 'string') return null;
  const a = shortAddr(addr, true), v = Number.isInteger(e.net) ? e.net : 0;
  if ((e.kind === 'new' || e.kind === 'conf') && v > 0) {
    const ok = e.kind === 'conf' || e.conf === true;
    return { k: ok ? 'inok' : 'in', t: now, id: e.txid, a, v, ...(ok && e.h > 0 && { h: e.h }) };
  }
  if (e.kind === 'replaced') return { k: 'rbf', t: now, id: e.txid, a, v };
  if (e.kind === 'gone') return { k: 'lost', t: now, id: e.txid, a, v };
  return null;
}
// Al volver a abrir la app, los movimientos nuevos de una dirección desde la última vez (los primeros de
// su lista, addrwatch.normAddrTxs): los pagos que le llegaron, con la hora de su bloque si ya se confirmaron.
export function pastEvents(txs, addr, now = Date.now()) {
  if (!Array.isArray(txs) || typeof addr !== 'string') return [];
  const a = shortAddr(addr, true);
  return txs.filter(t => t && TXID.test(t.txid) && t.net > 0).map(t => ({
    k: t.conf ? 'inok' : 'in', t: t.conf && t.time > 0 ? Math.min(t.time * 1000, now) : now, id: t.txid, a, v: t.net, ...(t.conf && t.h > 0 && { h: t.h }) }));
}

// ---------- las cuentas ----------
// El día natural de un instante (ms) en una zona ('UTC', una IANA o undefined = la del sistema), como
// número de días desde 1970: así «hoy», «7 días» y «30 días» son días de calendario, con sus cambios de hora.
export function dayIndex(ms, zone) {
  // Al escribir en el buscador del menú se cuenta la actividad reciente. La zona local
  // no necesita formatear con Intl cada fecha para recuperar el día de calendario.
  if (zone === undefined) {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
  }
  if (zone === 'UTC') return Math.floor(ms / DAY);
  const { ymd } = partsAt(Math.floor(ms / 1000), zone);
  return Date.UTC(Math.floor(ymd / 10000), Math.floor(ymd / 100) % 100 - 1, ymd % 100) / DAY;
}
// Los eventos de los últimos `days` días naturales, hoy incluido, de más nuevo a más viejo.
export function inWindow(list, { now = Date.now(), zone, days = 7 } = {}) {
  const today = dayIndex(now, zone);
  return list.filter(e => { if (e.t > now + SKEW) return false; const d = today - dayIndex(e.t, zone); return d >= 0 && d < days; }).sort((a, b) => b.t - a.t);
}
// El mismo txid puede aparecer en las dos listas. El tipo identifica el origen.
export function bySource(events) {
  const txs = [], addrs = [];
  for (const e of events) (ADDRESS_KINDS.includes(e.k) ? addrs : txs).push(e);
  return { txs, addrs };
}
export function median(nums) {
  const a = (nums || []).filter(Number.isFinite).sort((x, y) => x - y), n = a.length;
  return !n ? null : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
}
const sum = a => a.reduce((s, x) => s + x, 0);
// Todo lo que enseña la vista de un periodo.
//   conf: txs confirmadas · waitN: cuántas tienen espera conocida · waitAvg, waitMed, waitMax (s) y la tx de la
//   mayor (waitMaxId) · fee: suma de las fees conocidas (feeN de conf) · gone: txs seguidas fuera del mempool ·
//   recv: pagos recibidos (una vez por tx y dirección, lleguen sin confirmar o ya confirmados), recvOk: de
//   ellos, confirmados; recvAmt: lo que suman · moved: pagos reemplazados o desaparecidos (rbf + lost) ·
//   n: eventos · events: la lista del periodo, de más nuevo a más viejo
export function stats(list, o = {}) {
  const events = inWindow(list, o), conf = events.filter(e => e.k === 'conf');
  const waits = conf.filter(e => e.w != null), fees = conf.filter(e => e.f != null);
  const max = waits.reduce((m, e) => (!m || e.w > m.w ? e : m), null);
  const recv = new Map();
  for (const e of events) if (e.k === 'in' || e.k === 'inok') {
    const r = recv.get(e.id + (e.a || '')) || { v: 0, ok: false };
    recv.set(e.id + (e.a || ''), { v: Math.max(r.v, e.v || 0), ok: r.ok || e.k === 'inok' });
  }
  return {
    n: events.length, events, conf: conf.length,
    waitN: waits.length, waitAvg: waits.length ? Math.round(sum(waits.map(e => e.w)) / waits.length) : null,
    waitMed: waits.length ? Math.round(median(waits.map(e => e.w))) : null, waitMax: max?.w ?? null, waitMaxId: max?.id ?? null,
    feeN: fees.length, fee: sum(fees.map(e => e.f)),
    review: events.filter(e => e.k === 'review').length, pending: events.filter(e => e.k === 'pending').length,
    gone: events.filter(e => e.k === 'gone').length,
    recv: recv.size, recvOk: [...recv.values()].filter(r => r.ok).length, recvAmt: sum([...recv.values()].map(r => r.v)),
    moved: events.filter(e => e.k === 'rbf' || e.k === 'lost').length,
  };
}
// Eventos por día natural, del más viejo (hace days − 1 días) a hoy: para las barritas.
export function perDay(list, { now = Date.now(), zone, days = 7 } = {}) {
  const today = dayIndex(now, zone), out = new Array(days).fill(0);
  for (const e of list) { if (e.t > now + SKEW) continue; const d = today - dayIndex(e.t, zone); if (d >= 0 && d < days) out[days - 1 - d]++; }
  return out;
}

// ---------- frases ----------
// Una espera: «menos de 1 min», «25 min», «3 h 10 min», «2 d 4 h».
export function fmtWait(s) {
  if (!Number.isFinite(s) || s < 0) return '—';
  const m = Math.round(s / 60);
  if (m < 1) return T`menos de 1 min`;
  if (m < 90) return `${m} min`;
  if (m < 48 * 60) { const h = Math.floor(m / 60), r = m % 60; return r ? `${h} h ${r} min` : `${h} h`; }
  const d = Math.floor(m / 1440), h = Math.round((m % 1440) / 60);
  return h ? `${d} d ${h} h` : `${d} d`;
}
const and = parts => { try { return new Intl.ListFormat(getLang(), { type: 'conjunction' }).format(parts); } catch { return parts.join(', '); } };
// Una frase con todo el periodo, en texto llano (para leerla de un vistazo y para el lector de pantalla).
export function summaryText(s, days) {
  const when = days === 1 ? T`Hoy` : T`En los últimos ${days} días`;
  if (!s?.n) return days === 1 ? T`Hoy no ha pasado nada de lo que sigues.` : T`En los últimos ${days} días no ha pasado nada de lo que sigues.`;
  const parts = [];
  if (s.conf) parts.push((s.conf === 1 ? T`1 tx confirmada` : T`${nf.format(s.conf)} txs confirmadas`) + (s.waitMed != null ? T` (espera mediana: ${fmtWait(s.waitMed)})` : ''));
  if (s.review) parts.push(T`${s.review} en revisión`);
  if (s.pending) parts.push(T`${s.pending} de nuevo sin confirmar`);
  if (s.gone) parts.push(s.gone === 1 ? T`1 tx que salió del mempool` : T`${nf.format(s.gone)} txs que salieron del mempool`);
  if (s.recv) parts.push(s.recv === 1 ? T`1 pago recibido` : T`${nf.format(s.recv)} pagos recibidos`);
  if (s.moved) parts.push(s.moved === 1 ? T`1 pago reemplazado o desaparecido` : T`${nf.format(s.moved)} pagos reemplazados o desaparecidos`);
  return `${when}: ${and(parts)}.`;
}
// Lo que dice cada fila de la lista: { tag: la etiqueta, text }. name: el nombre que le diste a la
// dirección (o null: entonces, la dirección abreviada que se guardó).
export function lineOf(e, name) {
  const who = name || e.a || T`una dirección`;
  const payment = kind => {
    const { title, body } = eventText({ kind, net: e.v, h: e.h }, who);
    return { tag: title, text: body };
  };
  switch (e.k) {
    case 'conf': return { tag: T`Tx confirmada`, text: [e.h ? T`En el bloque #${nf.format(e.h)}` : T`Confirmada`, e.w != null ? T`esperó ${fmtWait(e.w)}` : '', e.f != null ? T`fee ${nf.format(e.f)} sats` : ''].filter(Boolean).join(' · ') };
    case 'review': return { tag: T`Volviendo a comprobar`, text: T`La confirmación del bloque #${nf.format(e.h)} está en revisión.` };
    case 'pending': return { tag: T`Sin confirmar`, text: T`El servidor ya no confirma la inclusión en el bloque #${nf.format(e.h)}.` };
    case 'gone': return { tag: T`Fuera del mempool`, text: T`Una tx que seguías ya no está en el mempool: reemplazada (RBF) o descartada.` };
    case 'in': return payment('new');
    case 'inok': return payment('conf');
    case 'rbf': return payment('replaced');
    case 'lost': return payment('gone');
    default: return { tag: '', text: '' };
  }
}
