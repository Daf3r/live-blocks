// Service worker mínimo: SOLO sirve para enseñar notificaciones. No cachea nada y no intercepta
// peticiones (no hay «fetch»). Le llegan avisos por dos caminos:
// 1. La página se lo pide con showNotification() cuando ve que tu transacción se confirma o que la fee
//    cruza tu umbral (en el móvil una página no puede crearlas ella sola).
// 2. Solo si activaste «Avisarme aunque cierre la app» en una tx: un push cifrado de tu relé de
//    avisos (relay/), con el txid y la altura del bloque. Se valida y SIEMPRE se enseña una
//    notificación (iPhone lo exige: un push sin notificación hace que el sistema anule la suscripción),
//    sin pedir nada más a la red. Los textos van aquí mismo, en español o inglés según el sistema.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const TX = /^[0-9a-f]{64}$/;
self.addEventListener('push', e => {
  let d = null;
  try { const t = e.data ? e.data.text() : ''; if (t.length > 0 && t.length < 400) d = JSON.parse(t); } catch { d = null; }
  const tx = d && typeof d.tx === 'string' && TX.test(d.tx) ? d.tx : null;
  const h = tx && Number.isInteger(d.h) && d.h > 0 && d.h < 1e8 ? d.h : 0;
  const en = !/^es\b/i.test((self.navigator && self.navigator.language) || 'es');
  const num = n => { try { return new Intl.NumberFormat(en ? 'en' : 'es-ES').format(n); } catch { return String(n); } };
  const title = tx ? (en ? 'Transaction confirmed' : 'Transacción confirmada') : 'Live·Blocks';
  const body = tx ? tx.slice(0, 8) + '…' + tx.slice(-8) + (h ? (en ? ' · block #' : ' · bloque #') + num(h) : '')
    : (en ? 'Open the app to see what happened.' : 'Abre la app para ver qué ha pasado.');
  // misma etiqueta que el aviso de la página (el txid): si los dos llegan, uno sustituye al otro
  e.waitUntil(self.registration.showNotification(title, { body, tag: tx || 'lb-push', data: tx ? { tx } : {}, icon: 'icon-192.png', lang: en ? 'en' : 'es', requireInteraction: true, vibrate: [200, 100, 200] }));
});

// Tocar la notificación trae la página al frente (o la abre) y, si era de una tx, la enseña.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tx = TX.test((e.notification.data && e.notification.data.tx) || '') ? e.notification.data.tx : null;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    const w = l.find(c => 'focus' in c);
    if (!w) return self.clients.openWindow(tx ? './?tx=' + tx : './');
    if (tx) w.postMessage({ tx });
    return w.focus();
  }));
});
