// Qué es cada servidor de mempool para esta página, decidido en un solo sitio: main.js lo calcula y
// lo pasa (server()) a tx.js, addrs.js, wallets.js y review.js. Regla, a propósito conservadora:
//   · def: el servidor por defecto (mempool.polarzero.dev). Lo opera el autor: no es «tuyo».
//   · pub: un servidor público conocido: mempool.space y sus subdominios, y las instancias públicas
//     de PUBLIC_HOSTS. Antes de preguntarle por direcciones, carteras o una tx seguida se avisa.
//   · link: vino solo de un enlace (?api=): no es el guardado en ⚙ ni el por defecto. mempool.space
//     también: es público, pero un enlace no decide que tus txs seguidas se le pregunten a él.
//     Mientras no lo confirmes en esta visita (hold) no se le pregunta por tus txs seguidas, tus
//     direcciones ni tus carteras. La confirmación vive en memoria: ni se guarda ni viaja en un enlace.
//   · own: lo elegiste tú (guardado en ⚙, o el del enlace tras confirmarlo) y no es ni el por defecto
//     ni uno público. Ni así se da por hecho que sea tu nodo: los textos dicen «el servidor que
//     elegiste», nunca «tu nodo» (cualquier otro host es «sin verificar como tuyo»).
export const DEFAULT_API = 'https://mempool.polarzero.dev';
export const PUBLIC_API = 'https://mempool.space';
// instancias públicas conocidas (y sus subdominios); lo que no está aquí tampoco se presenta como tuyo
export const PUBLIC_HOSTS = ['mempool.space', 'mempool.emzy.de', 'mempool.bisq.services'];

export const hostOf = u => String(u).replace(/^https?:\/\//, '');
const hostname = u => { try { return new URL(u).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; } };

// ¿Es un servidor público conocido? (url ya validada por parseApi)
export function isPublic(url) {
  const h = hostname(url);
  return !!h && PUBLIC_HOSTS.some(p => h === p || h.endsWith('.' + p));
}

// ¿El servidor de ahora viene solo de un enlace? base: el que se usa · asked: el de ?api= (validado, o
// null) · saved: el de ⚙ (lb.api, validado, o null)
export const fromLink = ({ base, asked, saved }) => !!asked && base === asked && asked !== saved && asked !== DEFAULT_API;

// Lo que saben los módulos del servidor principal: { name, def, pub, link, hold, own, backup }.
// ok: confirmaste el del enlace en esta visita · backup: ahora contesta el respaldo
export function serverInfo({ base, asked = null, saved = null, ok = false, backup = false }) {
  const def = base === DEFAULT_API, pub = isPublic(base), link = fromLink({ base, asked, saved });
  return { name: hostOf(base), def, pub, link, hold: link && !ok, own: !def && !pub && (!link || !!ok), backup: !!backup };
}

// Por qué no se puede preguntar ahora por lo tuyo (direcciones, carteras): 'off' (sin servidor: pantalla
// bloqueada), 'link' (el del enlace, sin confirmar), 'backup' (contesta el respaldo: a ese, nunca),
// 'offline' (sin red) o null (se puede). addrs.js y wallets.js usan esta misma regla.
export const pauseWhy = s => (!s ? 'off' : s.hold ? 'link' : s.backup ? 'backup' : typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : null);
