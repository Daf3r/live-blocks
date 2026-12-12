// Capacidades que consulta el arranque sin cargar el envío de notificaciones.
const nav = typeof navigator === 'undefined' ? null : navigator;
export const can = () => typeof Notification === 'function';
export const perm = () => (can() ? Notification.permission : 'unsupported');

export const ua = nav ? nav.userAgent : '';
export const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints || 0) > 1);
// ¿Abierta como app (desde la pantalla de inicio o instalada)?
export const standalone = () => typeof matchMedia === 'function' && (matchMedia('(display-mode: standalone)').matches || nav?.standalone === true);
// «Instalar app» (Ajustes → App). Ya instalada: nada. Si el navegador ofrece su diálogo (beforeinstallprompt:
// Android y Chromium de escritorio): 'prompt'. En iPhone y iPad solo se puede a mano, desde Compartir: 'ios'.
// En los demás (Firefox, Safari de Mac) no hay forma que la página pueda ofrecer: nada.
export const installWay = ({ standalone = false, ios = false, prompt = false } = {}) => (standalone ? null : prompt ? 'prompt' : ios ? 'ios' : null);
