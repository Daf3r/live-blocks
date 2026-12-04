// Service worker mínimo: SOLO sirve para enseñar notificaciones, porque en el móvil (Android, iPhone
// con la app instalada) una página no puede crearlas ella sola. No cachea nada, no intercepta
// peticiones (no hay «fetch») y no recibe push: la página le pide el aviso con showNotification()
// cuando ve que tu transacción se confirma o que la fee cruza tu umbral.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// Tocar la notificación trae la página al frente (o la abre) y, si era de una tx, la enseña.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tx = /^[0-9a-f]{64}$/.test(e.notification.data?.tx || '') ? e.notification.data.tx : null;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    const w = l.find(c => 'focus' in c);
    if (!w) return self.clients.openWindow(tx ? './?tx=' + tx : './');
    if (tx) w.postMessage({ tx });
    return w.focus();
  }));
});
