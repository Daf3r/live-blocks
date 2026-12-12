// Un IndexedDB de mentira, lo justo para src/swlang.js (escribe) y sw.js (lee): bases con versión,
// onupgradeneeded (abortable: entonces la base no se crea), almacenes clave→valor, put/get,
// deleteDatabase y cuántas conexiones siguen abiertas. Todo llega en el siguiente turno (setImmediate),
// como en un navegador. mode: 'ok' | 'fail' (open da error) | 'hang' (open nunca contesta).
export function fakeIdb(mode = 'ok') {
  const dbs = new Map();                 // nombre → { version, stores: Map(nombre → Map) }
  let open = 0, opens = 0;
  const later = fn => setImmediate(fn);
  const conn = d => {
    open++; opens++;
    let closed = false;
    return {
      objectStoreNames: { contains: n => d.stores.has(n) },
      createObjectStore(n) { d.stores.set(n, new Map()); },
      close() { if (!closed) { closed = true; open--; } },
      transaction(n, m = 'readonly') {
        if (closed) throw new Error('InvalidStateError');
        if (!d.stores.has(n)) throw new Error('NotFoundError');
        const s = d.stores.get(n), t = {};
        t.objectStore = () => ({
          get(k) { const g = {}; later(() => { g.result = s.get(k); g.onsuccess?.(); }); return g; },
          delete(k) { if (m !== 'readwrite') throw new Error('ReadOnlyError'); later(() => { s.delete(k); later(() => t.oncomplete?.()); }); },
          put(v, k) { if (m !== 'readwrite') throw new Error('ReadOnlyError'); later(() => { s.set(k, v); later(() => t.oncomplete?.()); }); },
        });
        return t;
      },
    };
  };
  return {
    dbs, get openConnections() { return open; }, get opens() { return opens; },
    open(name, version) {
      const r = {};
      later(() => {
        if (mode === 'hang') return;
        if (mode === 'fail') { r.error = new Error('UnknownError'); r.onerror?.(); return; }
        const had = dbs.get(name), v = version ?? had?.version ?? 1;
        if (had && v < had.version) { r.onerror?.(); return; }
        const d = had || { version: 0, stores: new Map() };
        if (!had || v > d.version) {
          const staged = { version: v, stores: new Map(d.stores) };
          let aborted = false;
          r.result = conn(staged);
          r.transaction = { abort() { aborted = true; } };
          r.onupgradeneeded?.();
          if (aborted) { r.result.close(); r.result = undefined; r.error = new Error('AbortError'); r.onerror?.(); return; }
          dbs.set(name, staged);
          r.onsuccess?.();
          return;
        }
        r.result = conn(d);
        r.onsuccess?.();
      });
      return r;
    },
    deleteDatabase(name) {
      const r = {};
      later(() => { if (mode === 'fail') { r.onerror?.(); return; } dbs.delete(name); r.onsuccess?.(); });
      return r;
    },
  };
}
