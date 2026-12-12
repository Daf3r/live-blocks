// Notificaciones, en un solo sitio: el permiso (se pide con un clic tuyo), la prueba, show() y qué se
// puede esperar en cada sistema. Sin push: una notificación solo sale mientras el navegador mantiene
// viva la página (en el móvil, poco: al bloquear la pantalla la congela).
import { T } from './i18n.js';
import { content, isQuiet, kindOfNotice, record } from './notice-policy.js';
import { syncSwLang, anyPublicView } from './swlang.js';
import { ua, can, ios, standalone, perm, installWay } from './platform.js';
export { ios, standalone, perm, installWay };

const TESTED = 'lb.ntest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const nav = typeof navigator === 'undefined' ? null : navigator;

// El service worker (sw.js) solo muestra notificaciones y abre la app al tocarlas: no cachea ni
// intercepta nada. Se registra al activar los avisos (con tu clic) y se reutiliza después. Al
// registrarlo se le deja el idioma elegido a mano (lb.lang), para sus push (swlang.js).
let regP = null;
const manualLang = () => { try { return localStorage.getItem('lb.lang'); } catch { return null; } };
export function register() {
  if (!nav?.serviceWorker) return Promise.resolve(null);
  regP ||= nav.serviceWorker.register('sw.js').then(r => { syncSwLang(manualLang(), { has: async () => !!r }).catch(() => {}); })
    .then(() => Promise.race([nav.serviceWorker.ready, sleep(5000).then(() => null)]))
    .catch(() => { regP = null; return null; });                // Firefox privado y similares: sin service worker
  return regP;
}
async function existing() {
  if (!nav?.serviceWorker) return null;
  try { const r = await nav.serviceWorker.getRegistration(); if (r?.active) return r; } catch { /* sin acceso */ }
  return register();
}

// Enseña una notificación. Primero por el service worker: es lo único que funciona en Android y en
// iPhone con la app instalada (ahí `new Notification` o lanza un error o no enseña nada), y en ordenador
// también vale. Si no hay service worker, `new Notification`, esperando a que diga «show».
// Devuelve { ok, via: 'sw' | 'page', listed, why }: listed = el navegador dice tenerla en la bandeja.
export async function show(title, opts = {}) {
  const kind = kindOfNotice(opts.tag);
  const result = await send(title, opts, kind);
  if (result.why !== 'presentation') record(kind, result).catch(() => {});
  return result;
}

async function send(original, opts, kind) {
  if (isQuiet(kind)) return { ok:false, why:'quiet' };
  if (!can()) return { ok: false, why: 'unsupported' };
  if (Notification.permission !== 'granted') return { ok: false, why: Notification.permission };
  const reg = await existing();
  if (kind === 'personal' && await anyPublicView()) return { ok:false, why:'presentation' };
  if (isQuiet(kind)) return { ok:false, why:'quiet' };    // pudo cambiar mientras se registraba
  const { title, options:o } = content(original, { lang: document.documentElement.lang || 'es', icon: 'icon-192.png', ...opts });
  // Destinos cerrados, sin direcciones ni nombres de carteras en la ruta.
  const section = { 'lb-fee-lo': 'fee', 'lb-fee-hi': 'fee', 'lb-addr': 'addresses', 'lb-addr-more': 'addresses', 'lb-w-more': 'addresses', 'lb-test': 'alerts' }[o.tag];
  if (section) o.data = { section };
  if (reg) {
    try {
      await reg.showNotification(title, o);
      let listed = null;
      try { listed = o.tag ? (await reg.getNotifications({ tag: o.tag })).length > 0 : null; } catch { /* no todos lo dicen */ }
      return { ok: true, via: 'sw', listed };
    } catch { /* el service worker no pudo: se prueba la otra vía */ }
  }
  try {
    if (isQuiet(kind)) return { ok:false, why:'quiet' };
    if (kind === 'personal' && await anyPublicView()) return { ok:false, why:'presentation' };
    const fallback = content(original, { lang:o.lang, icon:o.icon, ...opts });
    if (section) fallback.options.data = { section };
    const n = new Notification(fallback.title, fallback.options);
    n.onclick = () => {
      n.close(); window.focus();
      if (fallback.options.data) window.dispatchEvent(new CustomEvent('lb-notification', { detail: fallback.options.data }));
    };
    const r = await Promise.race([new Promise(res => { n.onshow = () => res('show'); n.onerror = () => res('error'); }), sleep(3000).then(() => 'quiet')]);
    return r === 'error' ? { ok: false, via: 'page', why: 'error' } : { ok: true, via: 'page', listed: r === 'show' ? true : null };
  } catch (e) { return { ok: false, via: 'page', why: e?.name === 'TypeError' ? 'sw-only' : 'error' }; }
}

// Qué decir cuando el permiso no es «granted», con dónde se cambia en cada sistema (en la app de la
// pantalla de inicio del iPhone no hay barra de direcciones: se cambia en Ajustes). pl: platform();
// uaStr: para distinguir Safari en Mac.
export function permHelp(p, pl, uaStr = ua) {
  pl ||= here();
  const safariMac = pl === 'desktop' && /Macintosh/.test(uaStr) && /Safari\//.test(uaStr) && !/Chrome|Chromium|Firefox|Edg\//.test(uaStr);
  if (p === 'denied') {
    if (pl === 'ios-app' || pl === 'ios-tab') return T`Sin permiso: Ajustes del iPhone o iPad → Notificaciones → Live·Blocks → Permitir, y pulsa otra vez.`;
    if (pl === 'android') return T`Sin permiso: en Chrome, el icono junto a la dirección → Permisos → Notificaciones → Permitir, y pulsa otra vez.`;
    if (safariMac) return T`Sin permiso: Safari → Ajustes → Sitios web → Notificaciones → Permitir, y pulsa otra vez.`;
    return T`Sin permiso: el candado junto a la dirección → Notificaciones → Permitir, y pulsa otra vez.`;
  }
  if (pl === 'ios-app') return T`Falta el permiso: pulsa otra vez y elige «Permitir».`;
  return T`Falta el permiso: pulsa otra vez y elige «Permitir». Si no aparece, el icono junto a la dirección → Notificaciones.`;
}

// iPhone y iPad: en Safari normal una página no tiene notificaciones; solo con la app añadida a la pantalla de inicio.
export const needsInstall = () => ios && !can();
export const installHelp = () => T`En iPhone y iPad: Compartir → Añadir a pantalla de inicio, y abre la app desde ahí.`;

// ¿Qué sistema es, a efectos de avisos? Puro, para poder probarlo: env = { ua, maxTouchPoints, standalone, notification, sw }.
export function platform({ ua = '', maxTouchPoints = 0, standalone = false, notification = false, sw = false } = {}) {
  const iosDev = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (iosDev) return standalone && notification ? 'ios-app' : 'ios-tab';
  if (/Android/.test(ua)) return 'android';
  if (/Mobile|Silk|Kindle/.test(ua)) return 'mobile';
  return notification || sw ? 'desktop' : 'none';
}
export const here = () => platform({ ua, maxTouchPoints: nav?.maxTouchPoints || 0, standalone: standalone(), notification: can(), sw: !!nav?.serviceWorker });
// Sin notificaciones en este navegador: el aviso se queda dentro de la página.
export const noNotify = () => T`Este navegador no tiene notificaciones: el aviso se queda dentro de la página.`;
// Dónde mirar si se mostró pero no la ves (la página no puede saber lo que hace el sistema con ella).
export function osHint(p, uaStr = ua) {
  if (p === 'android') return T`¿No la ves? Ajustes → Aplicaciones → Chrome → Notificaciones.`;
  if (p === 'ios-app') return T`¿No la ves? Ajustes → Notificaciones → Live·Blocks, y mira «Concentración».`;
  if (/Mac OS X|Macintosh/.test(uaStr)) return T`¿No la ves? Ajustes del Sistema → Notificaciones → tu navegador, y mira «Concentración».`;
  if (/Windows/.test(uaStr)) return T`¿No la ves? Configuración → Sistema → Notificaciones → tu navegador, y mira «No molestar».`;
  return T`¿No la ves? Mira los permisos de tu navegador en el sistema y «No molestar».`;
}

// Pide el permiso si aún no se ha decidido. Devuelve 'granted', 'denied', 'default' o 'unsupported'.
// Con tu clic se registra también el service worker, para que esté listo cuando haga falta.
export async function askPermission(store) {
  if (!can()) return 'unsupported';
  let p = Notification.permission;
  if (p === 'default') { try { p = await Notification.requestPermission(); } catch { p = Notification.permission; } }
  if (p === 'granted') { await register(); firstTest(store); }
  return p || 'default';
}
// la primera vez que se concede, una de prueba (para ver y oír que funciona)
export function firstTest(store) {
  if (store.get(TESTED) || perm() !== 'granted') return;
  store.set(TESTED, '1');
  show(T`Avisos activados`, { body: T`Prueba local de notificaciones en este dispositivo.`, tag: 'lb-test' });
}
// Si el permiso cambia fuera (el candado, la campana de la barra de direcciones), fn(estado).
export function onPermChange(fn) {
  nav?.permissions?.query?.({ name: 'notifications' }).then(st => { st.onchange = () => fn(perm()); }, () => { /* sin Permissions API */ });
}
