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
    pingBody: 'Prueba recibida por el mismo camino que el aviso de tu tx.',
    other: 'Abre la app para ver qué ha pasado.' },
  en: { tx: 'Transaction confirmed', block: ' · block #', ping: 'Test alert',
    pingBody: 'This test arrived via the same channel as your transaction alerts.',
    other: 'Open the app to see what happened.' },
  pt: { tx: 'Transação confirmada', block: ' · bloco #', ping: 'Aviso de teste',
    pingBody: 'O teste chegou pelo mesmo caminho que o aviso da sua tx.',
    other: 'Abra a app para ver o que aconteceu.' },
  fr: { tx: 'Transaction confirmée', block: ' · bloc #', ping: 'Alerte de test',
    pingBody: 'Même canal que pour l’alerte de ta tx : ce test a bien été reçu.',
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
// Una lectura local breve. Si la base falta, se quedó bloqueada o el usuario la borró,
// el push sigue mostrándose sin detalles. No crear la base, tampoco al registrar el resultado.
function localData(event) {
  return new Promise(res => {
    let done = false, db;
    const end = v => { if (done) return; done = true; db?.close(); res(v || {}); };
    setTimeout(end, 1000);
    try {
      const r = self.indexedDB.open('lb');
      r.onupgradeneeded = () => r.transaction.abort();
      r.onerror = r.onblocked = () => end();
      r.onsuccess = () => {
        db = r.result;
        if (done) { db.close(); return; }
        try {
          const t = db.transaction('kv', event ? 'readwrite' : 'readonly');
          const kv = t.objectStore('kv'), data = {};
          t.onerror = t.onabort = () => end();
          const l = kv.get('lang');
          l.onsuccess = () => { if (LANGS.includes(l.result)) data.lang = l.result; };
          const q = kv.get('notices');
          q.onsuccess = () => {
            const p = q.result;
            if (!event) { data.policy = p; end(data); return; }
            if (done || p?.history !== true) { end(); return; }
            // Igual que recent() en notice-policy.js. Nunca se escribe el mensaje recibido.
            const rows = Array.isArray(p.events) ? p.events.slice(0, 30) : [];
            const events = rows.filter(e => Number.isSafeInteger(e?.at) && e.at % 60000 === 0 &&
              e.at <= Date.now() && e.at > Date.now() - 7 * 86400000 &&
              ['local','push'].includes(e.via) && ['network','personal','test','other'].includes(e.kind) &&
              ['listed','requested','blocked','failed','muted','silent'].includes(e.state))
              .map(({ at, via, kind, state }) => ({ at, via, kind, state }));
            events.unshift(event);
            const s = p.personal;
            const personal = valid(s?.from) && valid(s?.to) ? { on:s.on === true, from:s.from, to:s.to } : null;
            kv.put({ details:p.details === true, personal, history:true, events:events.slice(0, 30) }, 'notices');
            t.oncomplete = () => end();
          };
        } catch { end(); }
      };
    } catch { end(); }
  });
}

// La presentación es temporal. Solo se pregunta si está activa, sin enviar el push ni
// identificar la tx a las páginas. Si alguna no puede responder, ser conservadores.
async function presenting() {
  try {
    const clients = await Promise.race([self.clients.matchAll({ type:'window', includeUncontrolled:true }),
      new Promise(resolve => setTimeout(() => resolve(null), 450))]);
    if (!clients) return true;
    const statuses = await Promise.all(clients.map(c => new Promise(resolve => {
      const { port1, port2 } = new MessageChannel();
      const end = masked => { port1.close(); resolve(masked); };
      port1.onmessage = e => end(e.data !== false);
      setTimeout(() => end(true), 450);
      c.postMessage({ lb:'presentation' }, [port2]);
    })));
    return statuses.some(Boolean);
  } catch { return true; }
}

// Mismo intervalo local que scheduled(): [inicio, fin), o todo el día si coinciden.
const valid = t => typeof t === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
function quiet(s) {
  if (s?.on !== true || !valid(s.from) || !valid(s.to)) return false;
  const hm = new Date().toTimeString().slice(0, 5);
  return s.from < s.to ? hm >= s.from && hm < s.to : hm >= s.from || hm < s.to;
}

self.addEventListener('push', e => {
  let d = null;
  try { const t = e.data ? e.data.text() : ''; if (t.length > 0 && t.length < 400) d = JSON.parse(t); } catch { d = null; }
  const tx = d && typeof d.tx === 'string' && TX.test(d.tx) ? d.tx : null;
  const ping = !tx && !!d && d.ping === 1;
  const h = tx && Number.isInteger(d.h) && d.h > 0 && d.h < 1e8 ? d.h : 0;
  const shown = Promise.all([localData(), presenting()]).then(async ([{ lang:chosen, policy }, masked]) => {
    const lang = chosen || sysLang(), t = k => TXT[lang][k] || TXT.en[k];
    const num = n => { try { return new Intl.NumberFormat(NUM[lang]).format(n); } catch { return String(n); } };
    const silent = masked || (!ping && quiet(policy?.personal));
    const details = tx && !silent && policy?.details === true;
    const title = details ? t('tx') : ping && !masked ? t('ping') : 'Live·Blocks';
    const body = details ? tx.slice(0, 8) + '…' + tx.slice(-8) + (h ? t('block') + num(h) : '') : ping && !masked ? t('pingBody') : t('other');
    const tag = details ? tx : tx ? 'lb-following' : ping ? 'lb-ping' : 'lb-push';
    const data = details ? { tx } : tx ? { section:'following' } : {};
    const report = state => policy?.history === true && !masked ?
      localData({ at:Math.floor(Date.now()/60000)*60000, via:'push', kind:tx ? 'personal' : ping ? 'test' : 'other', state }) : null;
    try {
      // userVisibleOnly: SIEMPRE mostrar. silent es una petición al sistema y no admite vibrate.
      await self.registration.showNotification(title, { body, tag, data, icon:'icon-192.png', lang,
        requireInteraction: !ping, ...(silent ? { silent:true } : { vibrate:[200, 100, 200] }) });
    } catch (err) { await report('failed'); throw err; }
    await report(silent ? 'silent' : 'requested');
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
  const to = e.notification.tag === 'lb-ping' ? 'alerts' : ['alerts', 'fee', 'addresses', 'following'].includes(section) ? section : null;
  const data = id ? { tx: id } : to ? { section: to } : null;
  const url = data ? './#notice=' + (id || to) : './';
  const eligible = c => {
    if (typeof c.focus !== 'function') return false;
    if (!c.url) return true;
    const u = new URL(c.url), app = new URL('./', self.registration.scope);
    return u.origin === app.origin && (u.pathname === app.pathname || u.pathname === app.pathname + 'index.html') &&
      !['demo','lock','overlay','tv','api'].some(k => u.searchParams.has(k));
  };
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clients => {
    const w = clients.find(eligible);
    if (w) {
      try { await w.focus(); if (data) w.postMessage(data); return; } catch { /* abrir otra ventana */ }
    }
    return self.clients.openWindow(url);
  }));
});
