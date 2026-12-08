// Notificaciones, en un solo sitio: el permiso (se pide con un clic tuyo), la prueba, show() y qué se
// puede esperar en cada sistema. Sin push: una notificación solo sale mientras el navegador mantiene
// viva la página (en el móvil, poco: al bloquear la pantalla la congela).
import { T } from './i18n.js';
import { syncSwLang } from './swlang.js';

const TESTED = 'lb.ntest';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const nav = typeof navigator === 'undefined' ? null : navigator;
const can = () => typeof Notification === 'function';
export const perm = () => (can() ? Notification.permission : 'unsupported');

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
  if (!can()) return { ok: false, why: 'unsupported' };
  if (Notification.permission !== 'granted') return { ok: false, why: Notification.permission };
  const o = { lang: document.documentElement.lang || 'es', icon: 'icon-192.png', ...opts };
  const reg = await existing();
  if (reg) {
    try {
      await reg.showNotification(title, o);
      let listed = null;
      try { listed = o.tag ? (await reg.getNotifications({ tag: o.tag })).length > 0 : null; } catch { /* no todos lo dicen */ }
      return { ok: true, via: 'sw', listed };
    } catch { /* el service worker no pudo: se prueba la otra vía */ }
  }
  try {
    const n = new Notification(title, o);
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
    if (pl === 'ios-app' || pl === 'ios-tab') return T`Las notificaciones de Live·Blocks están desactivadas: Ajustes del iPhone o iPad → Notificaciones → Live·Blocks → Permitir notificaciones. Luego vuelve y pulsa otra vez.`;
    if (pl === 'android') return T`Las notificaciones de esta página están bloqueadas. En Chrome: toca el icono junto a la dirección → Permisos → Notificaciones → Permitir (con la app instalada: Ajustes de Android → Aplicaciones → Live·Blocks → Notificaciones). Luego pulsa otra vez.`;
    if (safariMac) return T`Safari tiene bloqueadas las notificaciones de esta página: Safari → Ajustes → Sitios web → Notificaciones → esta web → Permitir. Luego pulsa otra vez.`;
    return T`El navegador tiene bloqueadas las notificaciones de esta página. Pulsa el candado (o el icono) junto a la dirección → Notificaciones → Permitir, y luego pulsa otra vez.`;
  }
  if (pl === 'ios-app') return T`No se ha dado el permiso (la petición se cerró sin elegir). Pulsa otra vez y elige «Permitir».`;
  return T`No se ha dado el permiso: la petición se cerró o el navegador la silenció. Pulsa otra vez y elige «Permitir»; si no aparece, pulsa el icono junto a la dirección → Notificaciones → Permitir.`;
}
// una línea para los paneles: por qué puede no llegar aunque esté permitido. closed: este navegador
// puede activar «Avisarme aunque cierre la app» (push.js) en las txs que sigue.
export const quietHint = (closed = false) => (closed
  ? T`El aviso suena según el sistema: revisa «No molestar» y los avisos del navegador. Con la app cerrada solo llega en las txs con «Avisarme aunque cierre la app»; las demás te las enseña al volver.`
  : T`El aviso suena según el sistema: revisa «No molestar» y los avisos del navegador. Solo llega mientras el sistema mantenga la app abierta (sin servidor de avisos, si se cierra, te lo enseña al volver).`);

// iPhone y iPad: en Safari normal una página no tiene notificaciones; solo con la app añadida a la pantalla de inicio.
const ua = nav ? nav.userAgent : '';
export const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints || 0) > 1);
export const needsInstall = () => ios && !can();
export const installHelp = () => T`En iPhone y iPad las notificaciones solo funcionan con la app añadida a la pantalla de inicio: Compartir → Añadir a pantalla de inicio, y ábrela desde ahí.`;

// ¿Qué sistema es, a efectos de avisos? Puro, para poder probarlo: env = { ua, maxTouchPoints, standalone, notification, sw }.
export function platform({ ua = '', maxTouchPoints = 0, standalone = false, notification = false, sw = false } = {}) {
  const iosDev = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (iosDev) return standalone && notification ? 'ios-app' : 'ios-tab';
  if (/Android/.test(ua)) return 'android';
  if (/Mobile|Silk|Kindle/.test(ua)) return 'mobile';
  return notification || sw ? 'desktop' : 'none';
}
export const here = () => platform({ ua, maxTouchPoints: nav?.maxTouchPoints || 0, standalone: typeof matchMedia === 'function' && (matchMedia('(display-mode: standalone)').matches || nav?.standalone === true), notification: can(), sw: !!nav?.serviceWorker });
// Lo que de verdad se puede esperar aquí, en una frase. closed: este navegador puede activar
// «Avisarme aunque cierre la app» (push.js): entonces se dice cómo; si no, que con la app cerrada no llega.
export function reach(p, closed = false) {
  const base = {
    desktop: T`En el ordenador: llega con la pestaña abierta, aunque esté detrás de otras ventanas.`,
    android: T`En Android: llega mientras Chrome mantenga viva la pestaña; con la pantalla apagada la congela al cabo de unos minutos, y entonces lo ves al volver.`,
    'ios-app': T`En la app de la pantalla de inicio: llega mientras está abierta o recién cerrada; con la pantalla bloqueada iOS la congela en segundos y lo ves al volver.`,
    'ios-tab': T`En Safari (pestaña) iPhone no deja a las webs enseñar notificaciones: añade la app a la pantalla de inicio (Compartir → Añadir a pantalla de inicio) y ábrela desde ahí.`,
    mobile: T`En este móvil: llega mientras el navegador mantenga viva la pestaña.`,
    none: T`Este navegador no tiene notificaciones: el aviso se queda dentro de la página.`,
  }[p] || '';
  if (!['desktop', 'android', 'ios-app', 'mobile'].includes(p)) return base;
  return base + ' ' + (closed ? T`Con la app cerrada, solo en las txs en las que actives «Avisarme aunque cierre la app» (pasa por un servidor de avisos).`
    : T`No hay servidor de avisos: con la app cerrada no llega.`);
}
// Dónde mirar si se mostró pero no la ves (la página no puede saber lo que hace el sistema con ella).
export function osHint(p, uaStr = ua) {
  if (p === 'android') return T`Si no la ves: Ajustes → Aplicaciones → Chrome → Notificaciones, y que la de este sitio esté permitida.`;
  if (p === 'ios-app') return T`Si no la ves: Ajustes → Notificaciones → Live·Blocks, y que «Concentración» no la silencie.`;
  if (/Mac OS X|Macintosh/.test(uaStr)) return T`Si no la ves: Ajustes del Sistema → Notificaciones → tu navegador (Chrome, Brave, Safari…) → Permitir notificaciones, y que «Concentración» esté apagado.`;
  if (/Windows/.test(uaStr)) return T`Si no la ves: Configuración → Sistema → Notificaciones → tu navegador, y que «No molestar» esté apagado.`;
  return T`Si no la ves: revisa los permisos de notificaciones de tu navegador en el sistema y que «No molestar» esté apagado.`;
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
  show(T`Notificaciones activadas`, { body: T`Así llegará el aviso cuando se confirme tu transacción.`, tag: 'lb-test' });
}
// Si el permiso cambia fuera (el candado, la campana de la barra de direcciones), fn(estado).
export function onPermChange(fn) {
  nav?.permissions?.query?.({ name: 'notifications' }).then(st => { st.onchange = () => fn(perm()); }, () => { /* sin Permissions API */ });
}
