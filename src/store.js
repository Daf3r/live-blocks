// Lo que esta página guarda en este navegador: claves lb.* en localStorage, siempre a través de este
// objeto (ningún otro módulo escribe en localStorage). Dos frenos:
//   · locked(): pantalla bloqueada (?screen=1&lock=1, ?overlay=1): no se escribe ni se borra nada.
//   · freeze(): «Borrar mis datos locales» lo echa ANTES de borrar: desde ese momento set() no hace nada,
//     así que ni lb.last al cerrar la página (pagehide), ni lb.watch, lb.addr o lb.log de un sondeo que
//     acaba durante la espera al servidor de avisos pueden volver a escribir lo que se acaba de borrar.
// localStorage puede faltar o estar bloqueado (cookies desactivadas, iframe aislado): nunca tumba la página.
export const PREFIX = 'lb.';

export function createStore({ ls = () => globalThis.localStorage, locked = () => false } = {}) {
  let frozen = false;
  const L = () => { try { return ls() || null; } catch { return null; } };
  return {
    get(k) { try { return L()?.getItem(k) ?? null; } catch { return null; } },
    set(k, v) { if (frozen || locked()) return false; try { L().setItem(k, v); return true; } catch { return false; } },
    del(k) { if (locked()) return; try { L()?.removeItem(k); } catch { /* sin almacenamiento */ } },
    get frozen() { return frozen; },
    freeze() { frozen = true; },
    // borra todas las claves lb.* (las demás del mismo origen no son de esta página); cuántas quedan
    clear() {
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
