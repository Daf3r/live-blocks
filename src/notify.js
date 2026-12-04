// Permiso de notificaciones, en un solo sitio: se pide con un clic tuyo, se dice qué pasó cuando el
// navegador no lo da (los hay que ni enseñan la petición: solo una campana junto a la dirección) y,
// la primera vez que se concede, sale una de prueba para que veas y oigas que funciona.
import { T } from './i18n.js';

const TESTED = 'lb.ntest';

// qué decir cuando el permiso no es «granted»
export function permHelp(p) {
  return p === 'denied'
    ? T`El navegador tiene bloqueadas las notificaciones de esta página. Pulsa el candado junto a la dirección → Notificaciones → Permitir.`
    : T`El navegador no mostró la petición. Pulsa el candado junto a la dirección → Notificaciones → Permitir.`;
}
// una línea para los paneles: por qué puede no sonar aunque esté permitido
export const quietHint = () => T`El aviso suena según el sistema: revisa «No molestar» y los avisos del navegador.`;

// Pide el permiso si aún no se ha decidido. Devuelve 'granted', 'denied', 'default' o 'unsupported'.
export async function askPermission(store) {
  if (typeof Notification !== 'function') return 'unsupported';
  let p = Notification.permission;
  if (p === 'default') { try { p = await Notification.requestPermission(); } catch { p = Notification.permission; } }
  if (p === 'granted' && !store.get(TESTED)) {
    store.set(TESTED, '1');
    try { new Notification(T`Notificaciones activadas`, { tag: 'lb-test' }); } catch { /* p. ej. Android: solo desde un service worker */ }
  }
  return p || 'default';
}
