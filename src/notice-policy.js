// Preferencias del dispositivo. No cambian lb.notify, no registran ningún service worker
// y no viajan al relé. En IndexedDB solo hace falta la parte que aplica a los push.
import { openLocal, STORE } from './swlang.js';
import { T } from './i18n.js';

const KEY = 'lb.notices', HM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const valid = t => typeof t === 'string' && HM.test(t);
const slot = s => valid(s?.from) && valid(s?.to) ? { on: s.on === true, from:s.from, to:s.to }
  : { on:false, from:'22:00', to:'07:00' };

export function preferences(raw) {
  let p;
  try { if (typeof raw === 'string' && raw.length <= 512) p = JSON.parse(raw); } catch { /* valores seguros */ }
  return { details:p?.details === true, history:p?.history === true, network:slot(p?.network), personal:slot(p?.personal) };
}

// Hora civil del dispositivo. El inicio está incluido, el fin excluido. Coinciden = todo el día.
// Se consulta con cada aviso, también después de cambiar de zona o de horario de verano.
export function scheduled(s, at = Date.now()) {
  if (s?.on !== true || !valid(s.from) || !valid(s.to)) return false;
  const hm = new Date(at).toTimeString().slice(0, 5);
  if (!valid(hm)) return false;
  return s.from < s.to ? hm >= s.from && hm < s.to : hm >= s.from || hm < s.to;
}

let store, masked = () => false, blocked = () => false;
let policy = preferences(), unavailable = false;
export const getPolicy = () => policy;
export const syncFailed = () => unavailable;
export const isQuiet = (kind, at) => (kind === 'personal' && masked()) || scheduled(policy[kind], at);
export const kindOfNotice = tag => tag === 'lb-test' ? 'test' : ['lb-fee-lo', 'lb-fee-hi'].includes(tag) ? 'network' : 'personal';
export const genericBody = () => T`Abre la app para ver qué ha pasado.`;

// Una notificación genérica no conserva ni identificadores ocultos (data, tag) ni el texto original.
// La etiqueta agrupa los avisos de una sección. La confirmación local y el push se sustituyen.
export function content(title, options) {
  const kind = kindOfNotice(options.tag);
  if (kind === 'test' || (policy.details && !masked())) return { title, options };
  const section = kind === 'network' ? 'fee' : /^lb-(a-|addr|w-)/.test(options.tag) ? 'addresses' : 'following';
  const { lang, icon, requireInteraction, vibrate } = options;
  return { title:'Live·Blocks', options:{ body:genericBody(), tag:'lb-' + section, data:{ section }, lang, icon, requireInteraction, vibrate } };
}

// Solo estos cuatro campos. Nunca texto, ID, importes, claves, direcciones ni nombres de servidor.
// Limitar también lo que ya estaba guardado antes de pintarlo o volver a escribirlo.
export function recent(rows, now = Date.now()) {
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, 30).filter(e => Number.isSafeInteger(e?.at) && e.at % 60000 === 0 &&
    e.at <= now && e.at > now - 7 * 86400000 && ['local','push'].includes(e.via) &&
    ['network','personal','test','other'].includes(e.kind) &&
    ['listed','requested','blocked','failed','muted','silent'].includes(e.state))
    .map(({ at, via, kind, state }) => ({ at, via, kind, state }));
}

// Lectura y modificación en la misma transacción: otra pestaña o el SW pueden escribir a la vez.
// Una entrega tardía no crea la base ni vuelve a habilitar el historial después de borrarlo.
async function change({ configure = false, clear = false, event } = {}) {
  if (!store || store.frozen || blocked()) return null;
  let db;
  try { db = await openLocal(globalThis.indexedDB, 1200, configure); } catch { return null; }
  if (!db) return null;
  return new Promise(resolve => {
    let result = null, tx, done = false;
    const end = v => {
      if (done) return;
      done = true; clearTimeout(timer); db.close(); resolve(v);
    };
    const timer = setTimeout(() => end(null), 1500);
    try {
      tx = db.transaction(STORE, 'readwrite');
      const kv = tx.objectStore(STORE), q = kv.get('notices');
      tx.onerror = tx.onabort = () => end(null);
      tx.oncomplete = () => end(result);
      q.onsuccess = () => {
        if (done || store.frozen || blocked()) { end(null); return; }
        const prev = q.result;
        if (!configure && !prev) { end([]); return; }
        const { details, personal, history } = configure ? policy : prev;
        const events = history !== true || clear ? [] : recent(prev?.events);
        if (history === true && event) events.unshift(event);
        result = recent(events);
        if (!configure && !event && !clear && result.length === prev.events?.length) { end(result); return; }
        try { kv.put({ details:details === true, personal:slot(personal), history:history === true, events:result }, 'notices'); }
        catch { end(null); }
      };
    } catch { end(null); }
  });
}

async function sync() {
  const result = await change({ configure:true });
  unavailable = !result;
  return !unavailable;
}

export function initNotices(storage, privateScreen, locked) {
  store = storage; masked = privateScreen; blocked = locked;
  const read = () => { policy = preferences(store.get(KEY)); };
  read();
  globalThis.addEventListener?.('storage', e => {
    if (e.key === KEY || e.key === null) { read(); changed(); }
  });
  if (!blocked() && store.get(KEY) != null) sync();
}

const changed = () => globalThis.dispatchEvent?.(new Event('lb-notices'));
export async function savePolicy(value) {
  if (!store || store.frozen || blocked() || masked()) return false;
  policy = preferences(JSON.stringify(value));
  const saved = store.set(KEY, JSON.stringify(policy));
  if (saved) await sync();
  else unavailable = true;
  changed();
  return !unavailable;
}
export const history = (clear = false) => masked() || !policy.history ? Promise.resolve([]) : change({ clear });
export async function record(kind, r) {
  if (!policy.history || masked()) return;
  const state = r.ok ? r.listed === true ? 'listed' : 'requested' : r.why === 'quiet' ? 'muted'
    : ['default','denied','unsupported'].includes(r.why) ? 'blocked' : 'failed';
  await change({ event:{ at:Math.floor(Date.now()/60000)*60000, via:'local', kind, state } });
  changed();
}
