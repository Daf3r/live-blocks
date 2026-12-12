// Service worker mínimo: SOLO sirve para enseñar notificaciones. No cachea nada y no intercepta
// peticiones (no hay «fetch»). Le llegan avisos por dos caminos:
// 1. La página se lo pide con showNotification() cuando ve que tu transacción se confirma o que la fee
//    cruza tu umbral (en el móvil una página no puede crearlas ella sola).
// 2. Solo si activaste «Avisarme aunque cierre la app» en una tx: un push cifrado de tu relé de
//    avisos (relay/), con el txid y la altura del bloque, o el aviso de prueba que pediste
//    ({ v: 1, ping: 1 }, sin txid). Se valida y SIEMPRE se enseña una notificación (iPhone lo exige:
//    un push sin notificación hace que el sistema anule la suscripción), sin pedir nada a la red. Los
//    textos van aquí mismo (TXT), en el idioma de la app (abajo). Tras enseñar la de prueba, se lo
//    dice a la página si está abierta (así sabe que llegó de verdad).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const TX = /^[0-9a-f]{64}$/;
// Textos de los push en los cuatro idiomas de la app (tests/sw.test.mjs vigila que a ninguno le falte
// una clave). pt: de Brasil, con «você»; fr: con «tu» y espacio fino (U+202F) antes de : ; ! ?
const TXT = {
  es: { tx: 'Transacción confirmada', block: ' · bloque #', ping: 'Prueba de aviso',
    pingBody: 'Ha llegado por el mismo camino que el aviso de tu tx: en este dispositivo funciona, también con la app cerrada.',
    other: 'Abre la app para ver qué ha pasado.' },
  en: { tx: 'Transaction confirmed', block: ' · block #', ping: 'Test alert',
    pingBody: 'It came the same way your transaction alert will: alerts work on this device, also with the app closed.',
    other: 'Open the app to see what happened.' },
  pt: { tx: 'Transação confirmada', block: ' · bloco #', ping: 'Aviso de teste',
    pingBody: 'Chegou pelo mesmo caminho que o aviso da sua tx: neste dispositivo funciona, também com a app fechada.',
    other: 'Abra a app para ver o que aconteceu.' },
  fr: { tx: 'Transaction confirmée', block: ' · bloc #', ping: 'Alerte de test',
    pingBody: 'Elle est arrivée par le même chemin que l’alerte de ta tx : sur cet appareil, ça marche, même avec l’app fermée.',
    other: 'Ouvre l’app pour voir ce qui s’est passé.' },
};
const LANGS = Object.keys(TXT), NUM = { es: 'es-ES', en: 'en-US', pt: 'pt-BR', fr: 'fr' };
// Idioma: el que elegiste a mano en la app (lb.lang; un service worker no puede leer localStorage, así
// que src/swlang.js lo copia en IndexedDB: base «lb», almacén «kv», clave «lang»; solo en este
// navegador, no sale nunca) → el del sistema, con la misma regla que la app («es…», «pt…», «fr…»;
// cualquier otro, inglés). Si la base no existe no se crea, y si tarda no se espera más de 1 s.
const sysLang = () => {
  const m = /^([a-z]{2})\b/i.exec((self.navigator && self.navigator.language) || 'es'), l = m && m[1].toLowerCase();
  return LANGS.includes(l) ? l : 'en';
};
function chosenLang() {
  const idb = self.indexedDB;
  if (!idb) return Promise.resolve(null);
  return new Promise(res => {
    let done = false, db = null;
    const end = v => { if (done) return; done = true; try { if (db) db.close(); } catch { /* ya cerrada */ } res(LANGS.includes(v) ? v : null); };
    setTimeout(() => end(null), 1000);
    try {
      const r = idb.open('lb');
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch { /* nada */ } };     // no existía: que no se cree
      r.onerror = r.onblocked = () => end(null);
      r.onsuccess = () => {
        db = r.result;
        if (done) { try { db.close(); } catch { /* nada */ } return; }
        try {
          if (!db.objectStoreNames.contains('kv')) { end(null); return; }
          const g = db.transaction('kv', 'readonly').objectStore('kv').get('lang');
          g.onsuccess = () => end(g.result); g.onerror = () => end(null);
        } catch { end(null); }
      };
    } catch { end(null); }
  });
}

self.addEventListener('push', e => {
  let d = null;
  try { const t = e.data ? e.data.text() : ''; if (t.length > 0 && t.length < 400) d = JSON.parse(t); } catch { d = null; }
  const tx = d && typeof d.tx === 'string' && TX.test(d.tx) ? d.tx : null;
  const ping = !tx && !!d && d.ping === 1;
  const h = tx && Number.isInteger(d.h) && d.h > 0 && d.h < 1e8 ? d.h : 0;
  const shown = chosenLang().then(c => {
    const lang = c || sysLang(), t = k => TXT[lang][k] || TXT.en[k];
    const num = n => { try { return new Intl.NumberFormat(NUM[lang]).format(n); } catch { return String(n); } };
    const title = tx ? t('tx') : ping ? t('ping') : 'Live·Blocks';
    const body = tx ? tx.slice(0, 8) + '…' + tx.slice(-8) + (h ? t('block') + num(h) : '') : ping ? t('pingBody') : t('other');
    // misma etiqueta que el aviso de la página (el txid): si los dos llegan, uno sustituye al otro
    return self.registration.showNotification(title, { body, tag: tx || (ping ? 'lb-ping' : 'lb-push'), data: tx ? { tx } : {}, icon: 'icon-192.png', lang,
      requireInteraction: !ping, vibrate: [200, 100, 200] });
  });
  e.waitUntil(ping ? shown.then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
    .then(l => { for (const c of l) c.postMessage({ lb: 'ping' }); }).catch(() => {}) : shown);
});

// Al abrir desde cero, el fragmento no viaja en la petición HTTP de la página.
// Una pantalla pública, una demo u otra página del mismo origen no deben recibir la tx.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const { tx, section } = e.notification.data || {};
  const id = typeof tx === 'string' && TX.test(tx) ? tx : null;
  const to = e.notification.tag === 'lb-ping' ? 'alerts' : ['alerts', 'fee', 'addresses'].includes(section) ? section : null;
  const data = id ? { tx: id } : to ? { section: to } : null;
  const url = data ? './#notice=' + (id || to) : './';
  const eligible = c => {
    if (typeof c.focus !== 'function') return false;
    if (!c.url) return true;
    const u = new URL(c.url), app = new URL('./', self.registration.scope);
    return u.origin === app.origin && (u.pathname === app.pathname || u.pathname === app.pathname + 'index.html') &&
      !['demo','lock','overlay','api'].some(k => u.searchParams.has(k));
  };
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clients => {
    const w = clients.find(eligible);
    if (w) {
      try { await w.focus(); if (data) w.postMessage(data); return; } catch { /* abrir otra ventana */ }
    }
    return self.clients.openWindow(url);
  }));
});
