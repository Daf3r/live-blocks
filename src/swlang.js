// El idioma de los avisos que sw.js enseña por su cuenta (los push con la app cerrada). Un service
// worker no puede leer localStorage: por eso lb.lang (el idioma elegido a mano en Preferencias) se copia
// en IndexedDB, base «lb», almacén «kv», clave «lang» (solo 'es', 'en', 'pt' o 'fr'). Se queda en este
// navegador: no sale nunca, tampoco al servidor de avisos (el texto lo pone sw.js, el relé no sabe el
// idioma). Sin idioma elegido a mano no se guarda nada y sw.js usa el del sistema, con la misma regla
// que la app. Solo se escribe si este navegador tiene el service worker (si no, nadie lo leería): al
// registrarlo (notify.js), al cambiar de idioma y al abrir la app. «Borrar mis datos locales» borra la
// base entera (forgetSwLang).
import { LANGS } from './i18n.js';

export const DB = 'lb', STORE = 'kv';
const idbOf = () => (typeof indexedDB === 'undefined' ? null : indexedDB);
async function registered() {
  try { return !!(typeof navigator !== 'undefined' && await navigator.serviceWorker?.getRegistration()); } catch { return false; }
}

// Abre (o crea) la base; null si no se puede o tarda más de `ms`.
function open(idb, ms) {
  return new Promise(res => {
    let done = false;
    const end = v => { if (done) { try { v?.close(); } catch { /* nada */ } return; } done = true; res(v); };
    setTimeout(() => end(null), ms);
    try {
      const r = idb.open(DB, 1);
      r.onupgradeneeded = () => { try { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); } catch { /* nada */ } };
      r.onsuccess = () => end(r.result);
      r.onerror = r.onblocked = () => end(null);
    } catch { end(null); }
  });
}

// Guarda el idioma para sw.js. true si quedó guardado.
export async function saveSwLang(l, idb = idbOf(), ms = 3000) {
  if (!idb || !LANGS.includes(l)) return false;
  const db = await open(idb, ms);
  if (!db) return false;
  return new Promise(res => {
    const end = v => { try { db.close(); } catch { /* nada */ } res(v); };
    try {
      const t = db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).put(l, 'lang');
      t.oncomplete = () => end(true); t.onerror = t.onabort = () => end(false);
    } catch { end(false); }
  });
}

// Borra la base entera (solo guarda el idioma). Si no existía, no crea nada. true si se borró (o no había).
export function forgetSwLang(idb = idbOf(), ms = 1500) {
  if (!idb) return Promise.resolve(true);
  return new Promise(res => {
    let done = false;
    const end = v => { if (!done) { done = true; res(v); } };
    setTimeout(() => end(false), ms);
    try {
      const r = idb.deleteDatabase(DB);
      r.onsuccess = () => end(true); r.onerror = () => end(false);
      // onblocked: sw.js la tiene abierta un instante (la cierra al leer); el borrado sigue en cola
    } catch { end(false); }
  });
}

// Deja la copia igual que lb.lang (`manual`: su valor, o null si no se eligió): con idioma elegido, se
// guarda; sin él, se borra. Nada si este navegador no tiene el service worker (has: () => Promise<bool>).
export async function syncSwLang(manual, { idb = idbOf(), has = registered } = {}) {
  if (!idb || !(await has())) return false;
  return LANGS.includes(manual) ? saveSwLang(manual, idb) : forgetSwLang(idb);
}
