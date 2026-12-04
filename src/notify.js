// Permiso de notificaciones, en un solo sitio: se pide con un clic tuyo, se dice qué pasó cuando el
// navegador no lo da (los hay que ni enseñan la petición: solo una campana junto a la dirección) y,
// la primera vez que se concede, sale una de prueba para que veas y oigas que funciona.
import { T } from './i18n.js';

const TESTED = 'lb.ntest';

// Enseña una notificación. En ordenador basta `new Notification`; en Android (y en iPhone con la app
// instalada) el navegador solo las deja desde un service worker: sw.js, que no cachea nada. Devuelve
// true si se pudo pedir. No hay push: solo avisa mientras el navegador mantiene viva la página.
export async function show(title, opts) {
  if (typeof Notification !== 'function' || Notification.permission !== 'granted') return false;
  try { new Notification(title, opts); return true; } catch { /* móvil: solo desde un service worker */ }
  try {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    await reg.showNotification(title, opts);
    return true;
  } catch { return false; }
}

// qué decir cuando el permiso no es «granted»
export function permHelp(p) {
  return p === 'denied'
    ? T`El navegador tiene bloqueadas las notificaciones de esta página. Pulsa el candado junto a la dirección → Notificaciones → Permitir.`
    : T`El navegador no mostró la petición. Pulsa el candado junto a la dirección → Notificaciones → Permitir.`;
}
// una línea para los paneles: por qué puede no sonar aunque esté permitido
export const quietHint = () => T`El aviso suena según el sistema: revisa «No molestar» y los avisos del navegador. Solo llega mientras el sistema mantenga la app abierta (sin servidor de avisos, si se cierra, te lo enseña al volver).`;

// iPhone y iPad: en Safari normal una página no tiene notificaciones; solo con la app añadida a la pantalla de inicio.
const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
export const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const needsInstall = () => ios && typeof Notification !== 'function';
export const installHelp = () => T`En iPhone y iPad las notificaciones solo funcionan con la app añadida a la pantalla de inicio: Compartir → Añadir a pantalla de inicio, y ábrela desde ahí.`;

// Pide el permiso si aún no se ha decidido. Devuelve 'granted', 'denied', 'default' o 'unsupported'.
export async function askPermission(store) {
  if (typeof Notification !== 'function') return 'unsupported';
  let p = Notification.permission;
  if (p === 'default') { try { p = await Notification.requestPermission(); } catch { p = Notification.permission; } }
  if (p === 'granted' && !store.get(TESTED)) {
    store.set(TESTED, '1');
    show(T`Notificaciones activadas`, { tag: 'lb-test' });
  }
  return p || 'default';
}
