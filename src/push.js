// «Avisarme aunque cierre la app»: el aviso de confirmación por Web Push, opcional y tx a tx. Es lo
// único de live-blocks que habla con un servidor que no es el de mempool: el servidor de avisos
// (el relé, relay/). Nada sale hasta que lo activas en una tx con tu clic: ni siquiera se pide su
// clave antes. Al activarlo salen ese txid y la dirección de avisos de este navegador (su
// suscripción push) DENTRO DE UN SOBRE SELLADO (seal.js) que solo abre el relé: Cloudflare, delante,
// solo ve IP, hora y un tamaño fijo. Al confirmarse, el relé manda un aviso cifrado de extremo a
// extremo (solo txid y altura, siempre del mismo tamaño) por el servicio push del sistema (Apple,
// Google, Mozilla o Microsoft) y lo borra.
// La clave del relé oficial va FIJADA aquí (RELAY_KEYS): si lo que contesta no la tiene, no se usa.
// lb.push = { secret, relay, txs, e }: el secreto que da el relé para poder borrar (no hay cuentas),
// a qué relé se le dio, qué txs tiene ahí y una huella corta de la suscripción (para notar si el
// navegador la cambia). lb.relay = { url, fp, key }: tu propio relé, si lo pusiste en Preferencias
// (nunca por la URL: un enlace no puede cambiarlo). Ninguno va en la copia de seguridad; los dos se
// borran con «Borrar mis datos locales».
import { T } from './i18n.js';
import { askPermission, register, permHelp, here } from './notify.js';
import { nf } from './format.js';
import { seal, b64uDec, b64uEnc, fingerprint, showFp, cleanFp } from './seal.js';

export const RELAY = 'https://push.polarzero.dev';     // el relé oficial (relay/README.md)
// Sus claves públicas de sellado, fijadas. Las imprime `node server.mjs keys` en el servidor; la
// primera es la actual (durante una rotación van dos). Vacía: los avisos con la app cerrada no se
// ofrecen (no hay relé con el que hablar).
export const RELAY_KEYS = ['BBcuNkD5-RE50o4jc_nI7ggb_dSuVXSY4krh-hFP3HLR_CRq22WdW_r6f-eZTt0VX62VgIllhCsq2iB9T-89_z0'];
export const RELAY_VIA = 'Cloudflare';                  // quién está delante del relé oficial ('' si nadie)
const KEY = 'lb.push', OWN = 'lb.relay', AUTO = 'lb.pauto', TXID = /^[0-9a-f]{64}$/, SECRET = /^[A-Za-z0-9_-]{43}$/, MAX = 20, WAIT = 8000;
const ORIGIN = /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$|^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
export const hostOf = r => String(r).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
export { showFp };

// Lo guardado se valida al leerlo; lo que no cuadra, como si no hubiera nada.
export function parseSaved(raw) {
  try {
    if (!raw || raw.length > 4000) return null;
    const j = JSON.parse(raw);
    if (!j || !SECRET.test(j.secret) || typeof j.relay !== 'string' || !ORIGIN.test(j.relay)) return null;
    const txs = Array.isArray(j.txs) ? [...new Set(j.txs.filter(t => typeof t === 'string' && TXID.test(t)))].slice(0, MAX) : [];
    return { secret: j.secret, relay: j.relay, txs, e: typeof j.e === 'string' && /^[0-9a-f]{16}$/.test(j.e) ? j.e : '' };
  } catch { return null; }
}
// Tu propio relé: lo que escribes → su origen https (sin ruta, usuario, consulta ni fragmento), o null.
export function relayUrl(s) {
  const t = String(s || '').trim().replace(/\/+$/, '');
  let u;
  try { u = new URL(t); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || (u.pathname && u.pathname !== '/') || !/^[a-z0-9.-]+$/.test(u.hostname)) return null;
  return u.origin;
}
export function parseOwn(raw) {
  try {
    const j = JSON.parse(raw || 'null');
    if (!j || relayUrl(j.url) !== j.url || !/^[0-9a-f]{32}$/.test(j.fp)) return null;
    const key = b64uDec(j.key);
    return { url: j.url, fp: j.fp, key: key && key.length === 65 && key[0] === 4 ? key : null };
  } catch { return null; }
}
// Una clave pública P-256 en base64url (65 bytes) → bytes, o null.
export function keyBytes(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]{86,88}$/.test(s)) return null;
  const b = b64uDec(s);
  return b && b.length === 65 && b[0] === 4 ? b : null;
}
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);
// ¿La suscripción que ya tiene el navegador es para esta misma clave VAPID? (si no, hay que rehacerla)
export function sameKey(buf, key) {
  if (!buf) return true;                                // el navegador no lo dice: se da por buena
  return same(new Uint8Array(buf), key);
}
// ¿Puede este navegador recibir avisos con la app cerrada? env = { sw, pushManager, notification, secure }
export const canPush = env => !!(env.sw && env.pushManager && env.notification && env.secure);

// Cómo llamar a este aparato en las frases («activado en este iPhone»).
export function deviceName(p, ua = '') {
  if (/iPad/.test(ua) || ((p === 'ios-app' || p === 'ios-tab') && !/iPhone|iPod/.test(ua))) return T`este iPad`;
  if (p === 'ios-app' || p === 'ios-tab') return T`este iPhone`;
  if (p === 'android' || p === 'mobile') return T`este móvil`;
  return T`este navegador`;
}
// Qué sale y quién lo ve: se enseña antes de activarlo y queda a mano en «Sonido y avisos».
export function privacyLines(host = hostOf(RELAY), via = RELAY_VIA) {
  return [
    T`Sale de este dispositivo, hacia ${host}: el txid de esa transacción y la dirección de avisos de este navegador (su suscripción push), en un sobre sellado que solo abre ese servidor.`,
    via ? T`${via}, delante del servidor, solo ve tu IP, la hora y un paquete de tamaño fijo: ni el txid, ni tu suscripción, ni qué pides.` : '',
    T`El servidor no guarda el txid, sino una huella con clave secreta, y tu suscripción solo mientras quede algo por avisar: lo borra al avisarte, a las 72 h o cuando lo quites. Ni IP, ni cookies, ni registros.`,
    T`Lo que no se puede evitar: mientras dura, el servidor sabe que este dispositivo espera esa tx; y Apple, Google o Mozilla (según tu navegador) entregan el aviso: saben que te llega uno y cuándo, no qué dice (va cifrado y todos miden igual).`,
    T`No sale: tu nota, las demás txs que sigues ni el servidor de mempool que usas.`,
  ].filter(Boolean);
}
// Un resultado → una frase. why: el porqué de que no se haya podido (o h, si ya estaba confirmada).
export function whyText({ why, h } = {}) {
  return {
    down: T`El servicio de avisos no responde ahora. Lo demás sigue igual: aquí te aviso mientras la app esté abierta.`,
    full: T`El servicio de avisos está lleno ahora mismo. Prueba más tarde.`,
    rate: T`Demasiados intentos seguidos: prueba dentro de un rato.`,
    key: T`El servidor de avisos no presenta la clave que esta app tiene fijada, así que no se usa (podría haber alguien en medio, o la cambiaron sin publicar la web).`,
    denied: permHelp('denied'),
    perm: permHelp('default'),
    unsupported: T`Este navegador no puede recibir avisos con la app cerrada.`,
    subscribe: T`El navegador no ha dejado suscribirse a los avisos. En Brave: Ajustes → Privacidad y seguridad → «Usar los servicios de Google para la mensajería push».`,
    conf: h ? T`Ya está confirmada (bloque #${nf.format(h)}): no hace falta avisar.` : T`Ya está confirmada: no hace falta avisar.`,
    lost: T`El navegador anuló la suscripción a los avisos (¿quitaste el permiso?). Vuelve a activarlo si lo quieres.`,
    too_many: T`Como mucho ${MAX} txs con aviso a la vez.`,
    url: T`Pon la dirección https de tu servidor de avisos, sin ruta (p. ej. https://avisos.tudominio.es).`,
    fp: T`La huella son 32 caracteres hexadecimales: la imprime «node server.mjs keys» en tu servidor.`,
  }[why] || T`No se ha podido. Prueba otra vez.`;
}

// fetch hacia el relé: sin cookies, sin Referer, sin caché, sin seguir redirecciones y con tiempo
// máximo. Nunca lanza: { status, buf | json } o { why: 'down' }.
async function req(url, { body, wait = WAIT } = {}) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null, t = setTimeout(() => ctl?.abort(), wait);
  try {
    const r = await fetch(url, {
      method: body ? 'POST' : 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error', signal: ctl?.signal,
      headers: body ? { 'Content-Type': 'application/octet-stream' } : {}, body,
    });
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > 8000) return { status: r.status, why: 'bad' };
    let json = null;
    if (!/octet-stream/.test(r.headers.get('content-type') || '')) { try { json = JSON.parse(new TextDecoder().decode(buf)); } catch { json = null; } }
    return { status: r.status, buf, json };
  } catch { return { why: 'down' }; }                    // sin red, DNS que aún no existe, relé caído, CORS
  finally { clearTimeout(t); }
}
const nonce = () => b64uEnc(globalThis.crypto.getRandomValues(new Uint8Array(16)));
async function endFp(s) {
  try { const d = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); return [...d.slice(0, 8)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch { return ''; }
}

// store: lb.* · demo / locked: sin avisos · onChange(): algo cambió (para repintar)
export function createPush({ store, demo, locked, onChange }) {
  const nav = typeof navigator === 'undefined' ? null : navigator, win = typeof window === 'undefined' ? null : window;
  const plat = here(), ua = nav?.userAgent || '';
  const can = !demo && !locked && canPush({ sw: !!nav?.serviceWorker, pushManager: !!win && 'PushManager' in win, notification: typeof Notification === 'function', secure: !!win?.isSecureContext });
  const official = RELAY_KEYS.map(keyBytes).filter(Boolean);
  // iPhone/iPad en Safari (no instalada): el push solo existe con la app en la pantalla de inicio (iOS 16.4+)
  const installFirst = !demo && !locked && !can && plat === 'ios-tab';
  let saved = parseSaved(store.get(KEY));
  const busy = new Map(), last = new Map();
  let retryAt = 0, refreshed = false, skew = 0;
  const changed = () => onChange?.();
  const persist = () => { if (saved) store.set(KEY, JSON.stringify(saved)); else store.del(KEY); };
  // El relé que se usa: el tuyo (lb.relay) o el oficial, con sus claves fijadas.
  function conf() {
    const own = parseOwn(store.get(OWN));
    if (own) return { url: own.url, keys: own.key ? [own.key] : [], fp: own.fp, own: true, via: '' };
    return { url: RELAY, keys: official, fp: '', own: false, via: RELAY_VIA };
  }
  const ready = () => { const c = conf(); return c.own || c.keys.length > 0; };

  // Una operación, sellada. Si el reloj de este aparato va desviado, el relé lo dice (sellado) y se
  // repite una vez con la hora corregida. Si una clave fijada ya no vale (rotación), se prueba la siguiente.
  async function sealed(c, msg, wait = WAIT) {
    let k = 0;
    for (let round = 0; round < 3; round++) {
      const key = c.keys[k];
      if (!key) return { ok: false, why: 'key' };
      let env;
      try { env = await seal(key, { v: 1, t: Math.floor(Date.now() / 1000) + skew, n: nonce(), ...msg }); } catch { return { ok: false, why: 'bad' }; }
      const r = await req(c.url + '/v1/op', { body: env.body, wait });
      if (r.why) return { ok: false, why: r.why };
      if (r.status === 200) {
        let d;
        try { d = await env.open(r.buf); } catch { return { ok: false, why: 'key' }; }   // no viene de quien tiene la clave
        if (d.error === 'clock' && Number.isInteger(d.now) && round === 0) { skew = d.now - Math.floor(Date.now() / 1000); continue; }
        const why = d.s === 200 ? '' : d.s === 404 ? 'gone' : d.s === 429 ? 'rate' : d.s === 503 ? 'full' : d.error === 'too_many' ? 'too_many' : d.error === 'vapid' ? 'key' : d.s >= 500 ? 'down' : 'bad';
        return { ok: d.s === 200, data: d, why };
      }
      if (r.status === 400 && r.json?.error === 'kid') { if (k + 1 < c.keys.length) { k++; continue; } return { ok: false, why: 'key' }; }
      return { ok: false, why: r.status === 429 ? 'rate' : r.status >= 500 ? 'down' : 'bad' };
    }
    return { ok: false, why: 'bad' };
  }
  // GET /v1/key: la clave fijada tiene que estar entre las que presenta; de paso, su clave VAPID
  // (que el relé vuelve a comprobar dentro del sobre: si alguien la cambiara por el camino, se nota).
  async function keys(c) {
    const r = await req(c.url + '/v1/key');
    if (r.why || r.status !== 200 || !r.json) return { ok: false, why: r.status === 429 ? 'rate' : 'down' };
    const list = Array.isArray(r.json.seal) ? r.json.seal.map(keyBytes).filter(Boolean) : [];
    const vapid = keyBytes(r.json.vapid);
    if (!vapid) return { ok: false, why: 'down' };
    if (c.own && c.fp) {
      for (const k of list) if (await fingerprint(k) === c.fp) return { ok: true, vapid, vk: r.json.vapid, key: k };
      return { ok: false, why: 'key' };
    }
    return c.keys.some(k => list.some(x => same(x, k))) ? { ok: true, vapid, vk: r.json.vapid } : { ok: false, why: 'key' };
  }

  async function registration() {
    try { return nav?.serviceWorker ? await nav.serviceWorker.getRegistration() : null; } catch { return null; }
  }
  async function dropBrowserSub() {
    try { const reg = await registration(); const s = await reg?.pushManager?.getSubscription(); if (s) await s.unsubscribe(); } catch { /* no había */ }
  }

  async function enable(txid) {
    const c = conf();
    if (saved && saved.relay !== c.url) await wipe();             // cambiaste de relé: lo del viejo, fuera
    const keyP = keys(c);                                         // a la vez que el permiso: el gesto (tu clic) sigue vivo para pedirlo
    const p = await askPermission(store);
    if (p !== 'granted') { keyP.catch(() => {}); return { ok: false, why: p === 'denied' ? 'denied' : p === 'unsupported' ? 'unsupported' : 'perm' }; }
    const k = await keyP;
    if (!k.ok) return k;
    if (k.key) { c.keys = [k.key]; store.set(OWN, JSON.stringify({ url: c.url, fp: c.fp, key: b64uEnc(k.key) })); }   // tu relé: su clave queda fijada
    const reg = await register();
    if (!reg?.pushManager) return { ok: false, why: 'unsupported' };
    let sub = null;
    try { sub = await reg.pushManager.getSubscription(); } catch { sub = null; }
    if (sub && !sameKey(sub.options?.applicationServerKey, k.vapid)) { try { await sub.unsubscribe(); } catch { /* ya no estaba */ } sub = null; }
    if (!sub) {
      try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k.vapid }); }
      catch (e) { return { ok: false, why: e?.name === 'NotAllowedError' ? 'denied' : 'subscribe' }; }
    }
    const j = sub.toJSON();
    const r = await sealed(c, { op: 'sub', tx: txid, e: j.endpoint, p: j.keys?.p256dh, a: j.keys?.auth, vk: k.vk, ...(saved?.relay === c.url && { s: saved.secret }) });
    const tidy = async () => { if (!saved?.txs.length) await dropBrowserSub(); };   // sin nada más vigilado, la suscripción no se queda colgando
    if (!r.ok) { await tidy(); return { ok: false, why: r.why }; }
    if (r.data.confirmed) { await tidy(); return { ok: false, why: 'conf', h: Number.isInteger(r.data.h) ? r.data.h : 0 }; }
    const secret = SECRET.test(r.data.secret || '') ? r.data.secret : saved?.relay === c.url ? saved.secret : null;
    if (!secret) return { ok: false, why: 'bad' };
    const txs = saved?.relay === c.url && saved.secret === secret ? saved.txs : [];
    saved = { secret, relay: c.url, txs: [...txs.filter(x => x !== txid), txid].slice(-MAX), e: await endFp(j.endpoint) };
    persist();
    return { ok: true };
  }

  // Quita una tx del relé. Si el relé no responde, se queda apuntada y se reintenta después (sync).
  async function remove(txid) {
    if (!saved?.txs.includes(txid)) return { ok: true };
    const c = conf(), s = saved;
    const r = s.relay === c.url ? await sealed(c, { op: 'del', s: s.secret, tx: txid }) : { ok: false, why: 'gone' };
    if (saved !== s) return { ok: true };
    if (r.ok || r.why === 'gone') {
      saved.txs = saved.txs.filter(x => x !== txid);
      if (!saved.txs.length || r.data?.gone) { saved = null; await dropBrowserSub(); }   // ya no queda nada: ni secreto ni suscripción
      persist();
      return { ok: true };
    }
    return { ok: false, why: r.why };
  }
  // Borrar todo: lo del relé (con el secreto), la suscripción de este navegador y lb.push. Aunque el
  // relé no responda, la suscripción se anula: ya no puede llegar nada y el relé la borra al primer
  // intento (404/410) o a las 72 h. Devuelve { ok } (ok = el relé confirmó el borrado).
  async function wipe(wait = WAIT) {
    let ok = true;
    const c = conf();
    if (saved) {
      if (saved.relay === c.url) { const r = await sealed(c, { op: 'wipe', s: saved.secret }, wait); ok = r.ok; } else ok = false;
    }
    await dropBrowserSub();
    saved = null; persist(); last.clear(); store.del(AUTO); changed();
    return { ok };
  }

  return {
    get can() { return can; },                                    // el navegador podría (con un relé configurado)
    get supported() { return can && ready(); },
    get installFirst() { return installFirst && ready(); },
    get host() { return hostOf(conf().url); },
    get own() { const c = conf(); return c.own ? { url: c.url, fp: c.fp } : null; },
    get device() { return deviceName(plat, ua); },
    // «Avisar siempre así en este dispositivo»: opcional y solo de este navegador (no va en la copia de
    // seguridad). Solo se enciende tras el consentimiento de la primera vez; «Borrar todo» lo apaga.
    get auto() { return can && ready() && store.get(AUTO) === '1'; },
    setAuto(on) { if (on && can && ready()) store.set(AUTO, '1'); else store.del(AUTO); changed(); },
    get active() { return !!saved; },
    get count() { return saved?.txs.length || 0; },
    get fp() { return saved?.e.slice(0, 8) || ''; },
    has: id => !!saved?.txs.includes(id),
    busy: id => busy.get(id) || '',
    last: id => last.get(id) || null,
    privacy: () => { const c = conf(); return privacyLines(hostOf(c.url), c.via); },
    whyText,
    // Activar el aviso para una tx (con tu clic). Devuelve { ok } o { ok: false, why, h }.
    async on(txid) {
      if (!can || !ready() || !TXID.test(txid)) return { ok: false, why: 'unsupported' };
      if (saved?.txs.includes(txid) || busy.has(txid)) return { ok: true };
      if ((saved?.txs.length || 0) >= MAX) { last.set(txid, { why: 'too_many' }); changed(); return { ok: false, why: 'too_many' }; }
      busy.set(txid, 'on'); last.delete(txid); changed();
      let r;
      try { r = await enable(txid); } catch { r = { ok: false, why: 'bad' }; }
      busy.delete(txid);
      if (r.ok) last.delete(txid); else last.set(txid, r);
      changed();
      return r;
    },
    async off(txid) {
      if (busy.has(txid)) return { ok: false, why: 'busy' };
      busy.set(txid, 'off'); last.delete(txid); changed();
      const r = await remove(txid);
      busy.delete(txid);
      if (!r.ok) last.set(txid, r);
      changed();
      return r;
    },
    wipe,
    // «Lo que el relé guarda de mí»: lo pregunta (sellado) y devuelve exactamente su respuesta.
    // { ok, none } si no guarda nada; { ok, n, x0, x1, c, q, svc, fp, mine } si sí.
    async me() {
      if (!saved) return { ok: true, none: true };
      const c = conf();
      if (saved.relay !== c.url) return { ok: false, why: 'bad' };
      const r = await sealed(c, { op: 'me', s: saved.secret });
      if (r.why === 'gone') { saved = null; persist(); await dropBrowserSub(); changed(); return { ok: true, none: true }; }
      if (!r.ok) return r;
      const d = r.data, num = v => (Number.isFinite(v) ? v : 0);
      return { ok: true, n: num(d.n), x0: num(d.x0), x1: num(d.x1), c: num(d.c), q: num(d.q), svc: String(d.svc || '').slice(0, 80), fp: String(d.fp || '').slice(0, 8), mine: saved?.e.slice(0, 8) || '' };
    },
    // Tu propio relé (Preferencias): comprueba que en esa dirección hay un relé con esa huella antes
    // de guardarlo. Lo tuyo en el relé anterior se borra primero. url vacía: volver al oficial.
    async setOwn(url, fp) {
      if (!url) { if (saved) await wipe(); store.del(OWN); changed(); return { ok: true }; }
      const u = relayUrl(url), f = cleanFp(fp);
      if (!u) return { ok: false, why: 'url' };
      if (!/^[0-9a-f]{32}$/.test(f)) return { ok: false, why: 'fp' };
      const k = await keys({ url: u, fp: f, own: true, keys: [] });
      if (!k.ok) return k;
      if (saved) await wipe();
      store.set(OWN, JSON.stringify({ url: u, fp: f, key: b64uEnc(k.key) }));
      changed();
      return { ok: true };
    },
    // Con la lista de «Siguiendo»: lo que ya se confirmó se olvida aquí (el relé lo borra al avisar, sin
    // petición); lo que dejaste de seguir se quita también del relé.
    sync(list) {
      if (!saved || !can) return;
      const byId = new Map(list.map(w => [w.id, w]));
      const done = saved.txs.filter(id => byId.get(id)?.c);
      if (done.length) { saved.txs = saved.txs.filter(id => !done.includes(id)); if (!saved.txs.length) saved = null; persist(); changed(); }
      const gone = (saved?.txs || []).filter(id => !byId.has(id) && !busy.has(id));
      if (gone.length && Date.now() >= retryAt) {
        retryAt = Date.now() + 60e3;
        (async () => { for (const id of gone) { busy.set(id, 'off'); const r = await remove(id); busy.delete(id); if (!r.ok) break; } changed(); })();
      }
    },
    // Al abrir: si el navegador anuló la suscripción (permiso retirado) o la cambió, se dice o se pone al día.
    async refresh() {
      if (refreshed || !can || !saved?.txs.length) return;
      refreshed = true;
      const reg = await registration();
      let sub = null;
      try { sub = await reg?.pushManager?.getSubscription(); } catch { sub = null; }
      if (!saved) return;
      const c = conf();
      if (!sub) {                                                 // sin suscripción ya no llega nada: se borra también del relé
        for (const id of saved.txs) last.set(id, { why: 'lost' });
        const old = saved;
        saved = null; persist(); changed();
        if (old.relay === c.url) await sealed(c, { op: 'wipe', s: old.secret });
        return;
      }
      const j = sub.toJSON(), e = await endFp(j.endpoint);
      if (saved.e && e && e !== saved.e && saved.txs.length && saved.relay === c.url) {
        const k = await keys(c);
        if (!k.ok) return;
        const r = await sealed(c, { op: 'sub', tx: saved.txs[0], e: j.endpoint, p: j.keys?.p256dh, a: j.keys?.auth, vk: k.vk, s: saved.secret });
        if (r.ok && !r.data.confirmed) { saved.e = e; persist(); }
      }
    },
  };
}
