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
import { askPermission, register, permHelp, here, perm } from './notify.js';
import { nf } from './format.js';
import { seal, b64uDec, b64uEnc, fingerprint, showFp, cleanFp } from './seal.js';

export const RELAY = 'https://push.polarzero.dev';     // el relé oficial (relay/README.md)
// Sus claves públicas de sellado, fijadas. Las imprime `node server.mjs keys` en el servidor; la
// primera es la actual (durante una rotación van dos). Vacía: los avisos con la app cerrada no se
// ofrecen (no hay relé con el que hablar).
export const RELAY_KEYS = ['BBcuNkD5-RE50o4jc_nI7ggb_dSuVXSY4krh-hFP3HLR_CRq22WdW_r6f-eZTt0VX62VgIllhCsq2iB9T-89_z0'];
export const RELAY_VIA = 'Cloudflare';                  // quién está delante del relé oficial ('' si nadie)
const KEY = 'lb.push', OWN = 'lb.relay', AUTO = 'lb.pauto', OK = 'lb.pok', TXID = /^[0-9a-f]{64}$/, SECRET = /^[A-Za-z0-9_-]{43}$/, MAX = 20, WAIT = 8000, TTL = 72 * 3600e3;
const ORIGIN = /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$|^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
export const hostOf = r => String(r).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
export { showFp };
// Una promesa con tiempo máximo: si no llega a tiempo, `v` (así ningún «Activando…» se queda colgado).
const within = (p, ms, v) => { let t; return Promise.race([p, new Promise(r => { t = setTimeout(r, ms, v); })]).finally(() => clearTimeout(t)); };

// Lo guardado se valida al leerlo; lo que no cuadra, como si no hubiera nada. x: cuándo caduca cada
// tx en el relé (ms, en la hora de este aparato), para decirlo.
export function parseSaved(raw) {
  try {
    if (!raw || raw.length > 8000) return null;
    const j = JSON.parse(raw);
    if (!j || !SECRET.test(j.secret) || typeof j.relay !== 'string' || !ORIGIN.test(j.relay)) return null;
    const txs = Array.isArray(j.txs) ? [...new Set(j.txs.filter(t => typeof t === 'string' && TXID.test(t)))].slice(0, MAX) : [];
    const x = {};
    if (j.x && typeof j.x === 'object') for (const t of txs) if (Number.isFinite(j.x[t]) && j.x[t] > 0) x[t] = j.x[t];
    return { secret: j.secret, relay: j.relay, txs, e: typeof j.e === 'string' && /^[0-9a-f]{16}$/.test(j.e) ? j.e : '', x };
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
// Quién entrega el aviso: el servicio push del navegador. svc: la clase que dice el relé (apple,
// google, mozilla, windows) o, antes de suscribirse, la que corresponde a este navegador.
export const svcName = svc => ({ apple: 'Apple', google: 'Google', mozilla: 'Mozilla', windows: 'Microsoft' })[svc] || '';
export function guessSvc(p, ua = '') {
  if (p === 'ios-app' || p === 'ios-tab') return 'apple';
  if (/Firefox\//.test(ua)) return 'mozilla';
  if (/Edg\//.test(ua) && !/Android/.test(ua)) return 'windows';
  if (/Chrome\/|Chromium\/|Android/.test(ua)) return 'google';
  if (/Macintosh/.test(ua) && /Safari\//.test(ua)) return 'apple';
  return '';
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
// Lo mismo, en corto, junto al botón de activar: qué sale, a dónde, quién lo ve y cuánto dura.
export function consentLine({ host = hostOf(RELAY), via = RELAY_VIA, svc = '', device = T`este dispositivo` } = {}) {
  const who = svcName(svc);
  return [T`Sale de ${device}, sellado para ${host}: este txid y la dirección de avisos de este navegador.`,
    via ? T`${via} solo ve tu IP y un paquete de tamaño fijo.` : '',
    who ? T`${who} entrega el aviso, cifrado.` : T`El servicio push de tu navegador entrega el aviso, cifrado.`,
    T`Se borra al avisarte o a las 72 h.`].filter(Boolean).join(' ');
}
// Un resultado → una frase con lo que ha pasado y qué hacer. why: el porqué (o h, si ya estaba
// confirmada); ctx = { plat, brave, host, online }: el sistema, para decir dónde se toca cada cosa.
export function whyText(r = {}, ctx = {}) {
  const { why, h } = r, host = ctx.host || hostOf(RELAY);
  if (why === 'down' && ctx.online === false) return T`Este dispositivo no tiene conexión a Internet ahora mismo. Conéctate y vuelve a pulsar.`;
  if (why === 'push') return pushWhy(r);
  if (why === 'prate') return r.wait > 90 ? T`Ya has hecho varias pruebas en la última hora: la siguiente, dentro de unos ${Math.ceil(r.wait / 60)} min.` : T`Acabas de enviar una prueba: espera ${r.wait > 0 ? r.wait : 60} s para la siguiente.`;
  return {
    down: T`El servidor de avisos (${host}) no responde ahora. Lo demás sigue igual: con la app abierta te aviso. Vuelve a probar en un rato.`,
    full: T`El servidor de avisos está lleno ahora mismo (tiene un tope de usuarios). Prueba dentro de unas horas; con la app abierta te aviso igual.`,
    rate: T`Demasiados intentos seguidos desde esta conexión. Espera un minuto y vuelve a probar.`,
    key: T`El servidor de avisos no presenta la clave que esta app tiene fijada, así que no se usa (podría haber alguien en medio, o la cambiaron sin publicar la web).`,
    denied: permHelp('denied', ctx.plat),
    perm: permHelp('default', ctx.plat),
    gesture: T`El navegador pide un toque directo para suscribirse: vuelve a pulsar «Activar el aviso».`,
    unsupported: T`Este navegador no puede recibir avisos con la app cerrada (no tiene Web Push). Con la app abierta sí te aviso.`,
    sw: T`No se ha podido poner en marcha el service worker de la app (sw.js). Vuelve a pulsar; si se repite, recarga la app (Herramientas → Ajustes → Recargar la app).`,
    subscribe: ctx.brave ? T`Brave no ha dejado suscribirse a los avisos: activa Ajustes → Privacidad y seguridad → «Usar los servicios de Google para la mensajería push» y vuelve a pulsar.`
      : T`El navegador no ha dejado suscribirse a los avisos (su servicio push no ha respondido). Vuelve a pulsar en un momento; si se repite, recarga la app.`,
    conf: h ? T`Ya está confirmada (bloque #${nf.format(h)}): no hace falta avisar.` : T`Ya está confirmada: no hace falta avisar.`,
    lost: T`El navegador anuló la suscripción (¿quitaste el permiso de notificaciones o borraste los datos?). Por aquí no te llegará nada: vuelve a activar el aviso si lo quieres.`,
    gone: T`El servidor de avisos ya no tenía nada tuyo (caducó a las 72 h o se borró). Vuelve a activar el aviso en la tx que quieras.`,
    expired: T`El aviso caducó (72 h) sin que se confirmara. Si la sigues esperando, vuelve a activarlo.`,
    none: T`No hay ningún aviso activo en este dispositivo: actívalo en una tx que sigas y luego prueba.`,
    old: T`El servidor de avisos aún no sabe enviar avisos de prueba (hay que actualizarlo). Tu aviso sigue activo igual.`,
    clock: T`La hora de este dispositivo está muy desajustada y el servidor de avisos rechaza los envíos así. Pon la fecha y la hora en automático (en el iPhone: Ajustes → General → Fecha y hora) y vuelve a probar.`,
    unknown: T`El servidor de avisos aún no ve esta tx. Reintenta en unos segundos.`,
    too_many: T`Como mucho ${MAX} txs con aviso a la vez. Quita el aviso de alguna en «Siguiendo» y vuelve a probar.`,
    busy: T`Espera a que termine el cambio de avisos.`,
    url: T`Pon la dirección https de tu servidor de avisos, sin ruta (p. ej. https://avisos.tudominio.es).`,
    fp: T`La huella son 32 caracteres hexadecimales: la imprime «node server.mjs keys» en tu servidor.`,
  }[why] || T`Algo no ha ido bien (una respuesta inesperada del servidor de avisos). Vuelve a probar; si se repite, recarga la app.`;
}
// El aviso de prueba lo ha rechazado el servicio push: lo que ha dicho, en claro (sin identificadores).
function pushWhy({ pwhy, code, reason, svc }) {
  const who = svcName(svc) || T`el servicio push`, extra = reason ? ` (${reason})` : '';
  return {
    gone: T`Para ${who}, la suscripción de este dispositivo ya no existe (se anula al quitar el permiso, borrar los datos o reinstalar la app). También se ha borrado del servidor de avisos: vuelve a activar el aviso.`,
    auth: T`Lo ha rechazado ${who} por la firma del servidor de avisos${extra}. No depende de este dispositivo: es cosa del servidor (su clave VAPID o su hora).`,
    rate: T`Ahora mismo ${who} pide esperar (demasiados avisos seguidos). Prueba dentro de unos minutos.`,
    down: T`Ahora mismo ${who} no responde. Prueba dentro de unos minutos; el aviso de tu tx, si llega a hacer falta, se reintenta solo.`,
  }[pwhy] || T`Lo ha rechazado ${who} (HTTP ${code || '?'}${extra}). Vuelve a activar el aviso; si se repite, es cosa del servidor de avisos.`;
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
  const plat = here(), ua = nav?.userAgent || '', brave = !!nav?.brave;
  const can = !demo && !locked && canPush({ sw: !!nav?.serviceWorker, pushManager: !!win && 'PushManager' in win, notification: typeof Notification === 'function', secure: !!win?.isSecureContext });
  const official = RELAY_KEYS.map(keyBytes).filter(Boolean);
  // iPhone/iPad en Safari (no instalada): el push solo existe con la app en la pantalla de inicio (iOS 16.4+).
  // Instalada pero sin notificaciones: es un iOS anterior a 16.4.
  const standalone = typeof matchMedia === 'function' && (matchMedia('(display-mode: standalone)').matches || nav?.standalone === true);
  const iosTab = !demo && !locked && !can && plat === 'ios-tab';
  let saved = parseSaved(store.get(KEY));
  const busy = new Map(), last = new Map(), stage = new Map(), pingFns = new Set();
  let switching = false, retryAt = 0, refreshed = false, skew = 0, pingAt = 0, lastSvc = '';
  const changed = () => onChange?.();
  const persist = () => { if (saved) store.set(KEY, JSON.stringify(saved)); else store.del(KEY); };
  const ctx = () => ({ plat, brave, host: hostOf(conf().url), online: nav?.onLine !== false });
  // El service worker avisa cuando ha enseñado la notificación de prueba: así se sabe que llegó de verdad.
  try {
    nav?.serviceWorker?.addEventListener?.('message', ev => {
      if (ev?.data?.lb !== 'ping') return;
      pingAt = Date.now();
      for (const f of [...pingFns]) f(pingAt);
      changed();
    });
  } catch { /* sin service worker */ }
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
        // unknown_tx: el nodo del relé no conoce esa tx (un relé nuevo no la guarda); va antes que el 404 de «ya no tengo nada tuyo»
        const why = d.s === 200 ? '' : d.error === 'unknown_tx' ? 'unknown' : d.s === 404 ? 'gone' : d.s === 429 ? 'rate' : d.s === 503 ? 'full' : d.error === 'push' ? 'push' : d.error === 'clock' ? 'clock'
          : d.error === 'too_many' ? 'too_many' : d.error === 'vapid' ? 'key' : d.s >= 500 ? 'down' : 'bad';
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
  async function browserSub(reg) {
    try { return (await within(reg?.pushManager?.getSubscription() ?? Promise.resolve(null), 5e3, null)) || null; } catch { return null; }
  }
  async function dropBrowserSub() {
    try { const s = await browserSub(await registration()); if (s) await within(s.unsubscribe(), 5e3); } catch { /* no había */ }
  }
  // Lo de aquí ya no vale (el relé no lo tiene o el navegador anuló la suscripción): se olvida, y cada
  // tx se queda con el porqué, para decirlo donde se mire.
  function forget(why) {
    if (!saved) return;
    for (const id of saved.txs) last.set(id, { why });
    saved = null; persist(); changed();
  }

  // Activar: TODO empieza con tu clic y el permiso se pide antes de cualquier espera (iPhone solo lo
  // enseña dentro del gesto). Cada paso tiene tiempo máximo: nada se queda «Activando…» para siempre.
  // stage: 'perm' (esperando tu permiso) → 'prep' (clave del relé y suscripción) → 'send' (el sobre).
  async function enable(txid) {
    const c = conf();
    const keyP = keys(c);                                         // a la vez que el permiso (es una petición, no una espera)
    const p = await within(askPermission(store), 90e3, 'default');
    if (p !== 'granted') { keyP.catch(() => {}); return { ok: false, why: p === 'denied' ? 'denied' : p === 'unsupported' ? 'unsupported' : 'perm' }; }
    stage.set(txid, 'prep'); changed();
    if (saved && saved.relay !== c.url) await wipe();             // cambiaste de relé: lo del viejo, fuera
    const k = await keyP;
    if (!k.ok) return k;
    if (k.key) { c.keys = [k.key]; store.set(OWN, JSON.stringify({ url: c.url, fp: c.fp, key: b64uEnc(k.key) })); }   // tu relé: su clave queda fijada
    let reg = await register();
    if (!reg && nav?.serviceWorker) reg = await within(nav.serviceWorker.ready, 10e3, null);
    if (!reg) return { ok: false, why: 'sw' };
    if (!reg.pushManager) return { ok: false, why: 'unsupported' };
    let sub = await browserSub(reg);
    if (sub && !sameKey(sub.options?.applicationServerKey, k.vapid)) { try { await within(sub.unsubscribe(), 5e3); } catch { /* ya no estaba */ } sub = null; }
    if (!sub) {
      try { sub = await within(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k.vapid }), 20e3, null); }
      catch (e) { return { ok: false, why: e?.name === 'NotAllowedError' ? (perm() === 'granted' ? 'gesture' : 'denied') : 'subscribe' }; }
      if (!sub) return { ok: false, why: 'subscribe' };
    }
    stage.set(txid, 'send'); changed();
    const j = sub.toJSON();
    const r = await sealed(c, { op: 'sub', tx: txid, e: j.endpoint, p: j.keys?.p256dh, a: j.keys?.auth, vk: k.vk, ...(saved?.relay === c.url && { s: saved.secret }) });
    const tidy = async () => { if (!saved?.txs.length) await dropBrowserSub(); };   // sin nada más vigilado, la suscripción no se queda colgando
    if (!r.ok) { await tidy(); return { ok: false, why: r.why }; }
    if (r.data.confirmed) { await tidy(); return { ok: false, why: 'conf', h: Number.isInteger(r.data.h) ? r.data.h : 0 }; }
    const secret = SECRET.test(r.data.secret || '') ? r.data.secret : saved?.relay === c.url ? saved.secret : null;
    if (!secret) return { ok: false, why: 'bad' };
    const keep = saved?.relay === c.url && saved.secret === secret ? saved : null, txs = keep ? keep.txs : [];
    // cuándo caduca: lo dice el relé (en su hora; se pasa a la de este aparato) o, si no, 72 h desde ahora
    const x = Number.isFinite(r.data.x) && r.data.x > 0 ? r.data.x - skew * 1000 : Date.now() + TTL;
    saved = { secret, relay: c.url, txs: [...txs.filter(t => t !== txid), txid].slice(-MAX), e: await endFp(j.endpoint), x: { ...(keep?.x || {}), [txid]: x } };
    for (const t of Object.keys(saved.x)) if (!saved.txs.includes(t)) delete saved.x[t];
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
      saved.txs = saved.txs.filter(x => x !== txid); delete saved.x[txid];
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
    saved = null; persist(); last.clear(); store.del(AUTO); store.del(OK); changed();
    return { ok };
  }

  return {
    get switching() { return switching; },
    get destination() { const c = conf(); return c.url + '/' + c.fp; },
    get can() { return can; },                                    // el navegador podría (con un relé configurado)
    get supported() { return can && ready(); },
    // iPhone/iPad en Safari: primero, añadir la app a la pantalla de inicio. iosOld: instalada, pero
    // el sistema es anterior a iOS 16.4 (sin notificaciones web).
    get installFirst() { return iosTab && !standalone && ready(); },
    get iosOld() { return iosTab && standalone && ready(); },
    get host() { return hostOf(conf().url); },
    get own() { const c = conf(); return c.own ? { url: c.url, fp: c.fp } : null; },
    get device() { return deviceName(plat, ua); },
    // quién entrega el aviso (Apple, Google…): el último que dijo el relé o el de este navegador
    get svc() { return lastSvc || guessSvc(plat, ua); },
    // las notificaciones se bloquearon después de activar: el aviso saldría, pero el sistema no lo enseñaría
    get blocked() { return can && !!saved && perm() === 'denied'; },
    consent: () => { const c = conf(); return consentLine({ host: hostOf(c.url), via: c.via, svc: lastSvc || guessSvc(plat, ua), device: deviceName(plat, ua) }); },
    // «Avisar siempre así en este dispositivo»: opcional y solo de este navegador (no va en la copia de
    // seguridad). Solo se enciende tras el consentimiento de la primera vez; «Borrar todo» lo apaga.
    get auto() { return can && ready() && store.get(AUTO) === '1'; },
    setAuto(on) { if (switching) return; if (on && can && ready()) store.set(AUTO, '1'); else store.del(AUTO); changed(); },
    // ya activaste un aviso en este dispositivo: la 🔔 activa a la primera, sin repetir qué sale (solo de este
    // navegador; «Borrar todo» y cambiar de relé lo olvidan)
    get consented() { return can && ready() && store.get(OK) === '1'; },
    get active() { return !!saved; },
    get count() { return saved?.txs.length || 0; },
    get fp() { return saved?.e.slice(0, 8) || ''; },
    has: id => !!saved?.txs.includes(id),
    busy: id => busy.get(id) || '',
    stage: id => stage.get(id) || '',
    last: id => last.get(id) || null,
    // cuándo caduca el aviso de esa tx en el relé (ms, hora de este aparato), o 0 si no se sabe
    expiry: id => (saved?.txs.includes(id) && saved.x[id]) || 0,
    get soonest() { let m = 0; for (const id of saved?.txs || []) { const x = saved.x[id]; if (x && (!m || x < m)) m = x; } return m; },   // la primera que caduca
    privacy: () => { const c = conf(); return privacyLines(hostOf(c.url), c.via); },
    whyText: r => whyText(r, ctx()),
    // Activar el aviso para una tx (con tu clic). Devuelve { ok } o { ok: false, why, h }.
    // Hasta pedir el permiso no hay ni un await: así el navegador lo enseña dentro de tu gesto.
    async on(txid) {
      if (switching) return { ok: false, why: 'busy' };
      if (!can || !ready() || !TXID.test(txid)) return { ok: false, why: 'unsupported' };
      if (saved?.txs.includes(txid) || busy.has(txid)) return { ok: true };
      if ((saved?.txs.length || 0) >= MAX) { last.set(txid, { why: 'too_many' }); changed(); return { ok: false, why: 'too_many' }; }
      busy.set(txid, 'on'); stage.set(txid, 'perm'); last.delete(txid); changed();
      let r;
      try { r = await enable(txid); } catch { r = { ok: false, why: 'bad' }; }
      busy.delete(txid); stage.delete(txid);
      if (r.ok) { last.delete(txid); store.set(OK, '1'); } else last.set(txid, r);   // OK: ya aceptaste una vez qué sale
      changed();
      return r;
    },
    // «Enviarme un aviso de prueba»: el relé manda uno ahora (sin txid) por el camino de verdad y dice
    // qué ha contestado el servicio push. Cuando el service worker lo enseña, avisa (onPing).
    // { ok, svc, code } o { ok: false, why, … } (prate: espera; push: lo rechazó el servicio push).
    async ping() {
      if (!can || !saved?.txs.length) return { ok: false, why: 'none' };      // sin txs, el relé ya no guarda la suscripción
      const c = conf(), s = saved;
      if (switching || saved.relay !== c.url) return { ok: false, why: 'none' };
      if (perm() === 'denied') return { ok: false, why: 'denied' };
      const reg = await registration(), sub = await browserSub(reg);
      if (saved !== s || switching) return { ok: false, why: 'none' };
      if (!sub) { const old = saved; forget('lost'); sealed(c, { op: 'wipe', s: old.secret }).catch(() => {}); return { ok: false, why: 'lost' }; }
      try { reg.update?.()?.catch?.(() => {}); } catch { /* que el service worker sea el último: el que entiende la prueba */ }
      const r = await sealed(c, { op: 'ping', s: s.secret }, 15e3);
      if (saved !== s || switching) return { ok: false, why: 'none' };
      const d = r.data || {};
      if (svcName(d.svc)) lastSvc = d.svc;
      if (r.ok) return { ok: true, svc: lastSvc, code: d.code };
      if (d.error === 'gone') { if (saved === s) forget('gone'); await dropBrowserSub(); return { ok: false, why: 'gone' }; }
      if (d.error === 'rate') return { ok: false, why: 'prate', wait: Number.isInteger(d.wait) ? d.wait : 60 };
      if (d.error === 'push') {
        if (d.why === 'gone' && saved === s) { forget('lost'); await dropBrowserSub(); }
        return { ok: false, why: 'push', pwhy: String(d.why || ''), svc: lastSvc, code: Number.isInteger(d.code) ? d.code : 0, reason: /^[A-Za-z0-9 ._-]{1,40}$/.test(d.reason || '') ? d.reason : '' };
      }
      if (d.error === 'op') return { ok: false, why: 'old' };      // un relé de antes de la prueba
      return { ok: false, why: r.why || 'bad' };
    },
    get pingAt() { return pingAt; },
    onPing(fn) { pingFns.add(fn); return () => pingFns.delete(fn); },
    async off(txid) {
      if (switching || busy.has(txid)) return { ok: false, why: 'busy' };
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
      if (switching) return { ok: false, why: 'busy' };
      const s = saved, r = await sealed(c, { op: 'me', s: saved.secret });
      if (saved !== s || switching) return { ok: false, why: 'busy' };
      if (r.why === 'gone') { saved = null; persist(); await dropBrowserSub(); changed(); return { ok: true, none: true }; }
      if (!r.ok) return r;
      const d = r.data, num = v => (Number.isFinite(v) ? v : 0);
      return { ok: true, n: num(d.n), x0: num(d.x0), x1: num(d.x1), c: num(d.c), q: num(d.q), svc: String(d.svc || '').slice(0, 80), fp: String(d.fp || '').slice(0, 8), mine: saved?.e.slice(0, 8) || '' };
    },
    // Tu propio relé (Preferencias): comprueba que en esa dirección hay un relé con esa huella antes
    // de guardarlo. Lo tuyo en el relé anterior se borra primero. url vacía: volver al oficial.
    async setOwn(url, fp) {
      if (switching || busy.size) return { ok: false, why: 'busy' };
      const u = relayUrl(url), f = cleanFp(fp), prev = conf();
      if (url && !u) return { ok: false, why: 'url' };
      if (url && !/^[0-9a-f]{32}$/.test(f)) return { ok: false, why: 'fp' };
      switching = true; changed();
      try {
        const k = url && await keys({ url: u, fp: f, own: true, keys: [] });
        if (url && !k.ok) return k;
        // Verificar de nuevo el mismo destino no debe cancelar los avisos.
        if (url ? prev.own && u === prev.url && f === prev.fp && prev.keys.length : !prev.own) return { ok: true, same: true };
        // El permiso para enviar txids solo vale para el relé aceptado. Puede haber
        // consentimiento automático incluso si todavía no se ha seguido ninguna tx.
        const erased = !saved || (await wipe()).ok;
        store.del(AUTO); store.del(OK); last.clear();
        lastSvc = ''; skew = pingAt = 0;
        if (url) store.set(OWN, JSON.stringify({ url: u, fp: f, key: b64uEnc(k.key) }));
        else store.del(OWN);
        return erased ? { ok: true } : { ok: true, unconfirmed: true };
      } finally { switching = false; changed(); }
    },
    // Con la lista de «Siguiendo»: lo que ya se confirmó se olvida aquí (el relé lo borra al avisar, sin
    // petición), y lo caducado también (el relé ya lo borró: se dice); lo que dejaste de seguir se quita
    // también del relé.
    sync(list) {
      if (switching || !saved || !can) return;
      const byId = new Map(list.map(w => [w.id, w])), now = Date.now();
      const old = saved.txs.filter(id => !byId.get(id)?.c && saved.x[id] && saved.x[id] <= now);
      for (const id of old) last.set(id, { why: 'expired' });
      const done = saved.txs.filter(id => byId.get(id)?.c || old.includes(id));
      if (done.length) {
        saved.txs = saved.txs.filter(id => !done.includes(id));
        for (const id of done) delete saved.x[id];
        if (!saved.txs.length) saved = null;
        persist(); changed();
      }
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
      const sub = await browserSub(reg);
      if (!saved) return;
      const c = conf();
      if (!sub) {                                                 // sin suscripción ya no llega nada: se borra también del relé
        const old = saved;
        forget('lost');
        if (old.relay === c.url) await sealed(c, { op: 'wipe', s: old.secret });
        return;
      }
      const j = sub.toJSON(), e = await endFp(j.endpoint);
      if (saved.e && e && e !== saved.e && saved.txs.length && saved.relay === c.url) {
        const k = await keys(c);
        if (!k.ok) return;
        const r = await sealed(c, { op: 'sub', tx: saved.txs[0], e: j.endpoint, p: j.keys?.p256dh, a: j.keys?.auth, vk: k.vk, s: saved.secret });
        if (saved && saved.relay === c.url && !switching && r.ok && !r.data.confirmed) { saved.e = e; persist(); }
      }
    },
  };
}
