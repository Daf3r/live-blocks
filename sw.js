// Service worker mínimo: SOLO sirve para que el móvil (Android, iPhone con la app instalada) deje
// enseñar notificaciones, porque ahí una página no puede crearlas ella sola. No cachea nada, no
// intercepta peticiones (no hay «fetch») y no recibe push: la página le pide el aviso con
// showNotification() cuando ve que tu transacción se confirma o que la fee cruza tu umbral.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// Tocar la notificación abre (o trae al frente) la página.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    const w = l.find(c => 'focus' in c);
    return w ? w.focus() : self.clients.openWindow('./');
  }));
});
