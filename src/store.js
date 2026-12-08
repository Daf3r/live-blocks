// Lo que esta página guarda en este navegador: claves lb.* en localStorage, siempre a través de este
// objeto (ningún otro módulo escribe en localStorage). Dos frenos:
//   · locked(): pantalla bloqueada (?screen=1&lock=1, ?overlay=1): no se escribe ni se borra nada.
//   · freeze(): «Borrar mis datos locales» lo echa ANTES de borrar: desde ese momento set() no hace nada,
//     así que ni lb.last al cerrar la página (pagehide), ni lb.watch, lb.addr o lb.log de un sondeo que
//     acaba durante la espera al servidor de avisos pueden volver a escribir lo que se acaba de borrar.
// localStorage puede faltar, estar bloqueado (cookies desactivadas, iframe aislado) o lleno: nunca tumba la
// página. Lo que no se pudo escribir se queda en memoria (get() lo devuelve: la sesión sigue coherente) y
// `unsaved` dice cuántas claves están así, para que Ajustes → Datos lo cuente; set() devuelve false (no
// quedó guardado) y avisa por onFail(clave). Al recargar, eso se pierde: por eso se dice.
export const PREFIX = 'lb.';

export function createStore({ ls = () => globalThis.localStorage, locked = () => false, onFail = null } = {}) {
  let frozen = false;
  const mem = new Map();          // clave → valor que no cupo o no se dejó escribir
  const L = () => { try { return ls() || null; } catch { return null; } };
  const put = (k, v) => { try { L().setItem(k, v); mem.delete(k); return true; } catch { return false; } };
  return {
    get(k) { if (mem.has(k)) return mem.get(k); try { return L()?.getItem(k) ?? null; } catch { return null; } },
    set(k, v) {
      if (frozen || locked()) return false;
      if (put(k, v)) return true;
      mem.set(k, String(v));
      try { onFail?.(k); } catch { /* quien escucha no tumba a quien guarda */ }
      return false;
    },
    del(k) { if (locked()) return; mem.delete(k); try { L()?.removeItem(k); } catch { /* sin almacenamiento */ } },
    get frozen() { return frozen; },
    freeze() { frozen = true; },
    // claves que siguen solo en memoria, tras intentarlo otra vez (puede haberse hecho sitio)
    get unsaved() { if (!frozen && !locked()) for (const [k, v] of [...mem]) if (!put(k, v)) break; return mem.size; },
    // borra todas las claves lb.* (las demás del mismo origen no son de esta página); cuántas quedan
    clear() {
      mem.clear();
      const s = L();
      if (!s) return 0;
      try {
        const keys = [];
        for (let i = 0; i < s.length; i++) { const k = s.key(i); if (typeof k === 'string' && k.startsWith(PREFIX)) keys.push(k); }
        for (const k of keys) s.removeItem(k);
        let left = 0;
        for (let i = 0; i < s.length; i++) if (String(s.key(i)).startsWith(PREFIX)) left++;
        return left;
      } catch { return 0; }
    },
  };
}

// «Borrar mis datos locales», la parte de este navegador: congela store, borra lb.*, la base IndexedDB «lb»
// (forgetIdb: la copia del idioma para sw.js), da de baja los service workers de esta página (sw.js no
// guarda nada, pero no se queda) y vacía cualquier caché del origen. Se puede repetir: no falla nunca.
export async function wipeBrowser({ store, forgetIdb = null, nav = globalThis.navigator, cacheApi = globalThis.caches } = {}) {
  store.freeze();
  store.clear();
  const quiet = p => Promise.resolve().then(p).catch(() => false);
  await Promise.all([
    forgetIdb ? quiet(forgetIdb) : true,
    quiet(async () => { const rs = await nav?.serviceWorker?.getRegistrations?.(); await Promise.all((rs || []).map(r => quiet(() => r.unregister()))); }),
    quiet(async () => { if (!cacheApi?.keys) return; await Promise.all((await cacheApi.keys()).map(k => quiet(() => cacheApi.delete(k)))); }),
  ]);
  return store.clear();
}
