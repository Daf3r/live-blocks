#!/usr/bin/env node
// Relé de avisos push de live-blocks: avisa a tu navegador (también un iPhone con la app cerrada)
// cuando se confirma una tx que le pediste vigilar. Node 18 o más reciente, sin dependencias.
//
//   node server.mjs                arranca (127.0.0.1:8787; Caddy delante pone el https)
//   node server.mjs keys           crea las claves que falten en el directorio de estado (0600) y
//                                  enseña las públicas, la huella y la línea para src/push.js
//   node server.mjs seal-rotate    añade una clave de sellado nueva (la vieja sigue valiendo)
//   node server.mjs seal-drop <huella>   quita una clave de sellado vieja
// Nunca imprime una clave privada.
//
// Lo que llega de la app viene SELLADO (seal.mjs): Cloudflare, que termina el TLS delante, solo ve IP,
// hora y un tamaño fijo. Todo va a POST /v1/op: ni la ruta dice qué operación es.
//
// Qué guarda (state.json, 0600, escrito de forma atómica): por suscripción, su dirección push
// (endpoint) y sus dos claves (p256dh, auth) —sin eso no se puede enviar—, la hora en que se creó
// (redondeada a la hora) y, por cada tx que sigue (20 como mucho), su caducidad y una ETIQUETA: un
// HMAC-SHA256 del txid con una clave secreta del relé (tag.key), no el txid. Los txids son públicos:
// un hash simple se invertiría probando los de cada bloque; con clave, no sin la clave. Mientras un
// aviso espera a salir, se guarda ya cifrado para el navegador (solo él lo abre). Nada más: ni IP, ni
// User-Agent, ni cookies, ni registros de acceso. Una tx se borra al enviar su aviso, a las 72 h o
// cuando la app la quita; la suscripción entera, cuando se queda sin txs, cuando la app la borra o si
// el servicio push dice que ya no existe (404/410).
// Límite honesto: quien controle el proceso en marcha ve el txid al suscribirte (para comprobar si
// ya se confirmó y para calcular su etiqueta) y al confirmarse (para enviarte el aviso). Inevitable.
//
// Cómo vigila sin que la carga sobre el nodo crezca con los usuarios: un único conjunto de etiquetas
// (si 500 personas siguen la misma tx, es una sola entrada) y, en vez de preguntar tx a tx, mira la
// punta de la cadena (/api/blocks/tip/hash cada ~20 s) y, en cada bloque nuevo, baja UNA vez su
// lista de txids, calcula la etiqueta de cada uno (un HMAC: microsegundos) y la busca en ese
// conjunto. Coste por bloque: 3 peticiones (punta, cabecera y lista), haya 1 o 2.000 suscripciones.
// Si la cadena se reorganiza, los avisos de los bloques nuevos esperan a que otro bloque los entierre.
// La única consulta por tx es al suscribirse (¿existe?, ¿ya estaba confirmada?), y tiene un tope que
// no depende de quién pregunte (40 por minuto y 600 por hora en total): el nodo es pequeño. Una tx que
// el nodo no conoce no se guarda (`unknown_tx`): así nadie llena el relé con txids inventados.
// Si el relé estuvo parado, se pone al día con los 20 últimos bloques y baja los anteriores (hasta
// 72 h) de uno en uno, cada 30 s: nunca de golpe.
//
// «Enviarme un aviso de prueba» (op `ping`): con tu secreto, un push de prueba del mismo tamaño que
// los de verdad y sin txid ({ v: 1, ping: 1 }), al momento, por el mismo camino (relé → servicio push
// → tu navegador), y la respuesta del servicio push (código y motivo, sin identificadores). Como
// mucho 1 por minuto y 5 por hora por suscripción (y un tope global); esos contadores viven solo en
// memoria y no guardan nada nuevo en disco.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { b64u, bytesOf, validPoint, genVapid, loadVapid, vapidAuth, encrypt, message, PAD } from './push.mjs';
import { genSeal, keyring, openRequest, fingerprint, showFp, REQ_LEN } from './seal.mjs';

export const TXID = /^[0-9a-f]{64}$/;
const HASH = /^[A-Za-z0-9_-]{43}$/;            // secreto de la app, su hash, etiquetas
const NONCE = /^[A-Za-z0-9_-]{22}$/;
const BODY = 86 + PAD + 16;                         // un aviso cifrado: siempre 262 bytes
// El aviso de prueba: ni txid ni altura; relleno al mismo tamaño que los de verdad (PAD), así que
// fuera nadie distingue una prueba de un aviso.
const PING = Buffer.from(JSON.stringify({ v: 1, ping: 1 }));
const fsp = fs.promises;

// ---------- entrada: qué se acepta ----------
// Servicios push conocidos. El navegador nos da la URL a la que hay que enviar: si no se limitara,
// cualquiera podría usar el relé para hacer peticiones a donde quisiera (SSRF). Solo https, puerto
// 443, sin usuario ni contraseña en la URL, sin IP literal y solo estos hosts.
export function pushHost(h) {
  if (typeof h !== 'string' || !/^[a-z0-9.-]{4,253}$/.test(h) || h.endsWith('.') || h.startsWith('.') || h.includes('..')) return false;
  return h === 'fcm.googleapis.com'                                            // Chrome, Edge en Android, Brave, Opera, Samsung
    || h === 'updates.push.services.mozilla.com' || h.endsWith('.updates.push.services.mozilla.com')   // Firefox
    || h === 'web.push.apple.com' || h.endsWith('.push.apple.com')              // Safari (iPhone, iPad, Mac)
    || h.endsWith('.notify.windows.com');                                       // Edge en Windows (WNS)
}
export function checkEndpoint(raw) {
  if (typeof raw !== 'string' || raw.length < 24 || raw.length > 1024 || !/^[\x21-\x7e]+$/.test(raw) || raw.includes('\\')) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash || net.isIP(u.hostname.replace(/^\[|\]$/g, ''))) return null;
  if (!pushHost(u.hostname)) return null;
  return u.href;
}
// ¿Es una IP pública? Para no conectar nunca a la red interna aunque un DNS mintiera.
// (dos listas: BlockList compara una IPv4 también con las reglas ::ffff:0:0/96 de IPv6)
const PRIV4 = new net.BlockList(), PRIV6 = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) PRIV4.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 127], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIV6.addSubnet(a, p, 'ipv6');
export function isPublicIp(ip) {
  const v = net.isIP(ip);
  if (!v) return false;
  // IPv4 dentro de IPv6 (::ffff:1.2.3.4 o ::ffff:102:304): se juzga la IPv4
  const m = v === 6 && /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/i.exec(ip);
  if (m) {
    const v4 = m[1] || [parseInt(m[2], 16) >> 8, parseInt(m[2], 16) & 255, parseInt(m[3], 16) >> 8, parseInt(m[3], 16) & 255].join('.');
    return isPublicIp(v4);
  }
  return v === 4 ? !PRIV4.check(ip, 'ipv4') : !PRIV6.check(ip, 'ipv6');     // otra forma de IPv4 en IPv6: ::ffff:0:0/96, bloqueada
}
// dns.lookup que solo devuelve direcciones públicas (vale con y sin autoSelectFamily)
export function safeLookup(host, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    const ok = list.filter(a => isPublicIp(a.address));
    if (!ok.length) { const e = new Error('dirección no pública'); e.code = 'ENOTPUBLIC'; return cb(e); }
    if (opts.all) cb(null, ok); else cb(null, ok[0].address, ok[0].family);
  });
}
const isLoopback = a => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
// Para los límites de ritmo una dirección cuenta por su red, no sola: /24 en IPv4 y /64 en IPv6 (a
// una casa o a un servidor le dan un /64 entero: 2^64 direcciones que serían 2^64 «clientes»). Una
// IPv4 dentro de IPv6 (::ffff:1.2.3.4, ::ffff:102:304) cuenta como esa IPv4. '' si no es una IP.
export function netKey(ip) {
  let s = typeof ip === 'string' ? ip.trim().toLowerCase() : '';
  if (s.includes('%')) s = s.slice(0, s.indexOf('%'));               // fe80::1%eth0
  const v = net.isIP(s);
  if (v === 4) return s.split('.').slice(0, 3).map(Number).join('.') + '.0/24';
  if (v !== 6) return '';
  const m = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);             // con la IPv4 escrita al final
  if (m) s = m[1] + ((+m[2] << 8) | +m[3]).toString(16) + ':' + ((+m[4] << 8) | +m[5]).toString(16);
  const [a, b] = s.split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  const g = (b === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail]).map(x => parseInt(x, 16));
  if (g.length !== 8 || g.some(x => !(x >= 0 && x <= 0xffff))) return '';
  if (g.slice(0, 5).every(x => x === 0) && g[5] === 0xffff) return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.0/24`;
  return g.slice(0, 4).map(x => x.toString(16)).join(':') + '::/64';
}

// ---------- ajustes ----------
export const DEFAULTS = {
  host: '127.0.0.1', port: 8787,
  mempool: 'https://mempool.polarzero.dev',
  origins: ['https://live-blocks.polarzero.dev'], devLocal: false,
  subject: 'https://live-blocks.polarzero.dev',
  maxSubs: 2000, maxTxids: 6000, perSub: 20,
  ttl: 72 * 3600e3, skew: 120,
  // un alta que el nodo aún no ha podido comprobar (estaba caído) caduca antes, y de esas caben pocas
  softTtl: 6 * 3600e3, maxUnchecked: 100,
  perMin: 30, globalPerMin: 1200, createsPerHour: 10, globalCreatesPerHour: 250, maxNonces: 20000,
  // consultas tx a tx al nodo (solo las provoca un alta): tope global, por minuto y por hora, y por red y hora
  lookupsPerMin: 40, lookupsPerHour: 600, lookupsPerKeyHour: 60,
  unknownRetry: 1500,                  // el nodo no conoce la tx: UN reintento tras esta espera (ms; 0 = ninguno)
  tick: 5e3, tipEvery: 20e3, statusEvery: 60e3, statusBatch: 50,
  // tras estar parado: maxWalk bloques de golpe; los anteriores (hasta maxBackfill), uno cada backEvery
  maxWalk: 20, maxBackfill: 450, backEvery: 30e3,
  sendConc: 8, nodeConc: 2, maxTries: 6, pushTtl: 12 * 3600,
  pingGap: 60e3, pingsPerHour: 5, globalPingsPerHour: 600, pingTtl: 120,
  ipHeader: 'cf-connecting-ip', debug: false,
};

function limiter(n, max = 500) {
  let active = 0;
  const q = [];
  const next = () => {
    while (active < n && q.length) {
      const { fn, res, rej } = q.shift();
      active++;
      Promise.resolve().then(fn).then(res, rej).finally(() => { active--; next(); });
    }
  };
  return fn => new Promise((res, rej) => {
    if (q.length >= max) { const e = new Error('cola llena'); e.code = 'BUSY'; rej(e); return; }
    q.push({ fn, res, rej }); next();
  });
}
async function pool(items, n, fn) {
  let i = 0;
  const run = async () => { while (i < items.length) { const it = items[i++]; await fn(it); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}

// ---------- el relé ----------
// opts: los de DEFAULTS más stateDir, vapid ({ publicKey, privateKey }), seal ([{ pub, priv }…], la
// primera es la actual) y tagKey (32 bytes). Solo para los tests: now() (reloj), auto (temporizadores;
// por defecto sí), endpointCheck (otra política de destinos) y lookup (null: el DNS normal). Ninguno
// de esos se puede tocar con variables de entorno.
export function createRelay(options = {}) {
  const o = { ...DEFAULTS, ...options };
  const clock = o.now || Date.now;
  const vk = loadVapid(o.vapid);
  const ring = keyring(o.seal || []);
  const sealPubs = [...ring.values()].map(k => k.pubText);
  if (!Buffer.isBuffer(o.tagKey) || o.tagKey.length !== 32) throw new Error('hace falta la clave de etiquetas (32 bytes)');
  const tagKey = crypto.createSecretKey(o.tagKey);
  const tagOf = tx => crypto.createHmac('sha256', tagKey).update(tx, 'latin1').digest('base64url');
  const keyCheck = crypto.createHmac('sha256', tagKey).update('live-blocks: comprobación de la clave de etiquetas').digest('base64url').slice(0, 11);
  const endpointCheck = o.endpointCheck || checkEndpoint;
  const lookup = o.lookup === undefined ? safeLookup : o.lookup || undefined;
  const log = o.log || (() => {});
  // Registro de diagnóstico (LOG_PUSH=1, apagado por defecto): SOLO estado y conteos, para saber por qué un
  // aviso no sale. Nunca un txid, un endpoint, una clave ni una IP: solo la clase de servicio (apple, google…).
  const dbg = o.debug ? log : () => {};
  const svcOf = ep => { try { const h = new URL(ep).hostname; return h.endsWith('push.apple.com') ? 'apple' : h === 'fcm.googleapis.com' ? 'google' : h.endsWith('push.services.mozilla.com') ? 'mozilla' : h.endsWith('notify.windows.com') ? 'windows' : 'otro'; } catch { return 'otro'; } };
  const nodeBase = String(o.mempool).replace(/\/+$/, '');
  if (!/^https?:\/\/[^/?#\s]+$/.test(nodeBase.replace(/\/api$/, ''))) throw new Error('MEMPOOL_URL no válida');
  const node = nodeBase.replace(/\/api$/, '');
  const nodeMod = node.startsWith('https:') ? https : http;
  const nodeAgent = new nodeMod.Agent({ keepAlive: true, maxSockets: o.nodeConc, maxFreeSockets: o.nodeConc, timeout: 30e3 });
  const pushAgents = { 'https:': new https.Agent({ keepAlive: true, maxSockets: o.sendConc, maxFreeSockets: 4, maxTotalSockets: o.sendConc * 2, timeout: 30e3 }),
    'http:': new http.Agent({ keepAlive: true, maxSockets: o.sendConc, maxFreeSockets: 4, timeout: 30e3 }) };

  // Estado. subs: hid (hash del secreto) → { e: endpoint, p: p256dh, a: auth, c: creada (ms, a la
  // hora), t: Map etiqueta → { x: caduca (ms), h: altura si ya se confirmó, b: su bloque, m: el aviso
  // ya cifrado para el navegador, k: 1 = espera a que otro bloque lo entierre (reorg), r: intentos,
  // n: próximo intento (ms), u: solo en memoria, la hora del alta mientras el nodo no la ha comprobado
  // (caduca antes: softTtl) } }. En ningún sitio hay un txid, salvo `unchecked` (solo en memoria y
  // solo mientras el nodo no deja hacer la comprobación del alta).
  const subs = new Map(), byEnd = new Map();
  const idx = new Map();               // etiqueta → Set(hid): todas las suscripciones que la siguen
  const watched = new Set();           // etiquetas aún sin confirmar (lo que se cruza con cada bloque)
  // etiqueta → { tx, soft, miss }: altas con la comprobación pendiente. soft: el nodo nunca la ha visto
  // (estaba caído); miss: veces que, ya de vuelta, ha dicho que no la conoce (a la segunda, fuera).
  const unchecked = new Map();
  const queue = new Set();             // «hid:etiqueta» con aviso pendiente de enviar
  const held = new Set();              // «hid:etiqueta» confirmadas en un bloque recién reorganizado
  let best = [];                       // últimos bloques procesados [{ h, hash }] (≤ 12)
  let reorgUntil = 0;                  // tras una reorg, lo confirmado hasta esta altura espera un bloque más
  let blockSeq = 0, scanning = false;
  // Tras estar parado más de maxWalk bloques: por dónde va la puesta al día hacia atrás. c: hash del
  // siguiente bloque a mirar · f: altura en la que acaba · n: cuántos quedan como mucho. Ni un txid.
  let back = null;
  // Avisos de prueba: cuántos y cuándo, por suscripción (hid → { h0, n, last }) y en total. Solo en
  // memoria: se olvidan al reiniciar, al borrarse la suscripción y a la hora.
  const pings = new Map();
  let pingHour = { h0: 0, n: 0 };
  const stats = { pushOk: 0, pushGone: 0, pushFail: 0, blocks: 0, node: 0, nodeErr: 0, pingOk: 0, pingFail: 0, lookups: 0, unknown: 0, backBlocks: 0 };
  const file = path.join(o.stateDir, 'state.json');

  // ---------- disco ----------
  fs.mkdirSync(o.stateDir, { recursive: true, mode: 0o700 });
  load();
  let dirtyT = null, writing = null, isDirty = false;
  function dirty() {
    isDirty = true;
    if (!dirtyT && o.auto !== false) dirtyT = setTimeout(() => { dirtyT = null; save().catch(() => log('no se pudo guardar el estado')); }, 2000);
  }
  function snapshot() {
    const out = [];
    for (const [id, s] of subs) {
      const t = [];
      for (const [g, v] of s.t) t.push({ g, x: v.x, ...(v.h && { h: v.h, b: v.b, m: v.m.toString('base64url') }), ...(v.k && { k: 1 }), ...(v.r && { r: v.r, n: v.n }) });
      out.push({ id, e: s.e, p: s.p, a: s.a, c: s.c, t });
    }
    return { v: 2, kc: keyCheck, best, ru: reorgUntil, ...(back && { bf: back }), subs: out };
  }
  async function save() {
    if (writing) await writing.catch(() => {});
    if (!isDirty) return;
    isDirty = false;
    writing = (async () => {
      const data = JSON.stringify(snapshot()), tmp = file + '.tmp';
      const fh = await fsp.open(tmp, 'w', 0o600);
      try { await fh.chmod(0o600); await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
      await fsp.rename(tmp, file);
    })();
    try { await writing; } catch (e) { isDirty = true; throw e; } finally { writing = null; }
  }
  // Lo guardado se valida al leerlo: lo que no cuadra o ya caducó, fuera. Si la clave de etiquetas
  // no es la misma con la que se guardó, las etiquetas no valen para nada: se empieza vacío.
  function load() {
    let j;
    try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log('estado ilegible: se empieza vacío'); return; }
    if (!j || j.v !== 2 || !Array.isArray(j.subs)) return;
    if (j.kc !== keyCheck) { log('el estado es de otra clave de etiquetas: se empieza vacío'); return; }
    const now = clock();
    for (const s of j.subs.slice(0, o.maxSubs)) {
      const e = endpointCheck(s?.e), p = bytesOf(s?.p, 65), a = bytesOf(s?.a, 16);
      if (!s || !HASH.test(s.id) || !e || !p || !validPoint(p) || !a || byEnd.has(e) || !Array.isArray(s.t)) continue;
      const sub = { e, p: b64u.enc(p), a: b64u.enc(a), c: Number.isFinite(s.c) ? s.c : 0, t: new Map() };
      for (const t of s.t.slice(0, o.perSub)) {
        if (!t || !HASH.test(t.g) || !(t.x > now) || sub.t.has(t.g) || (!idx.has(t.g) && idx.size >= o.maxTxids)) continue;
        const m = t.h ? bytesOf(t.m, BODY) : null;
        const h = Number.isInteger(t.h) && t.h > 0 && TXID.test(t.b || '') && m ? t.h : 0;
        sub.t.set(t.g, { x: Math.min(t.x, now + o.ttl), h, b: h ? t.b : '', m: h ? m : null, k: h && t.k ? 1 : 0, r: h && t.r > 0 ? t.r : 0, n: h && t.n > 0 ? t.n : 0 });
      }
      if (!sub.t.size) continue;
      subs.set(s.id, sub); byEnd.set(e, s.id);
      for (const [g, v] of sub.t) {
        addIdx(g, s.id);
        if (!v.h) watched.add(g); else if (v.k) held.add(s.id + ':' + g); else queue.add(s.id + ':' + g);
      }
    }
    if (Array.isArray(j.best)) best = j.best.filter(b => b && Number.isInteger(b.h) && TXID.test(b.hash || '')).slice(-12).map(b => ({ h: b.h, hash: b.hash }));
    reorgUntil = Number.isInteger(j.ru) ? j.ru : 0;
    const bf = j.bf;                                              // una puesta al día a medias sigue donde iba
    if (bf && TXID.test(bf.c || '') && Number.isInteger(bf.f) && bf.f >= 0 && Number.isInteger(bf.n) && bf.n > 0 && subs.size) back = { c: bf.c, f: bf.f, n: Math.min(bf.n, o.maxBackfill) };
  }

  // ---------- índices ----------
  function addIdx(g, hid) { let s = idx.get(g); if (!s) idx.set(g, s = new Set()); s.add(hid); }
  function delIdx(g, hid) {
    const s = idx.get(g);
    if (s) { s.delete(hid); if (!s.size) { idx.delete(g); unchecked.delete(g); } }
    // ¿le queda a alguien sin confirmar?
    if (watched.has(g) && ![...(idx.get(g) || [])].some(id => subs.get(id)?.t.get(g)?.h === 0)) watched.delete(g);
  }
  function drop(hid, g) {
    const s = subs.get(hid);
    if (!s || !s.t.delete(g)) return;
    queue.delete(hid + ':' + g); held.delete(hid + ':' + g);
    delIdx(g, hid);
    if (!s.t.size) removeSub(hid);
    dirty();
  }
  function removeSub(hid) {
    const s = subs.get(hid);
    if (!s) return;
    subs.delete(hid); pings.delete(hid);
    if (byEnd.get(s.e) === hid) byEnd.delete(s.e);
    for (const g of s.t.keys()) { queue.delete(hid + ':' + g); held.delete(hid + ':' + g); delIdx(g, hid); }
    dirty();
  }
  // Se confirmó (en un bloque, o lo dijo el nodo): un aviso por suscripción que la seguía, cifrado ya
  // para su navegador (así, ni en la cola ni en disco hace falta el txid).
  function confirm(g, tx, h, b, hold) {
    if (!watched.has(g)) return 0;
    watched.delete(g); unchecked.delete(g);
    let n = 0;
    const msg = message(tx, h);
    for (const hid of idx.get(g) || []) {
      const s = subs.get(hid), v = s?.t.get(g);
      if (!v || v.h) continue;
      v.h = h; v.b = b; v.r = 0; v.n = 0; v.k = hold ? 1 : 0;
      v.m = encrypt(msg, { p256dh: s.p, auth: s.a }, { padTo: PAD });
      (hold ? held : queue).add(hid + ':' + g); n++;
    }
    dirty();
    return n;
  }
  // Un bloque se cayó de la cadena (reorg): lo que se confirmó en él y aún no se avisó vuelve a vigilarse.
  function unconfirm(hashes) {
    for (const [hid, s] of subs) for (const [g, v] of s.t) {
      if (!v.h || !hashes.has(v.b)) continue;
      v.h = 0; v.b = ''; v.m = null; v.k = 0; v.r = 0; v.n = 0;
      queue.delete(hid + ':' + g); held.delete(hid + ':' + g); watched.add(g);
    }
    dirty();
  }
  // Lo retenido por una reorg sale cuando su bloque tiene otro encima.
  function release() {
    if (!best.length) return;
    const top = best[best.length - 1].hash;
    for (const key of [...held]) {
      const [hid, g] = key.split(':'), v = subs.get(hid)?.t.get(g);
      if (!v) { held.delete(key); continue; }
      // su bloque sigue en la cadena y tiene otro encima (o es más viejo que todo lo que se recuerda)
      const buried = best.some(b => b.hash === v.b) ? v.b !== top : v.h < best[0].h;
      if (buried) { v.k = 0; held.delete(key); queue.add(key); dirty(); }
    }
  }

  // ---------- el nodo (mempool) ----------
  // GET sin seguir redirecciones, con tiempo máximo y tamaño máximo. onData: se procesa a trozos
  // (la lista de txids de un bloque no se guarda entera). Si el nodo falla, todo espera (backoff).
  const nodeLimit = limiter(o.nodeConc, 200);
  let nodeFails = 0, nodeUntil = 0;
  const nodeOk = () => clock() >= nodeUntil;
  function nodeGet(p, { limit = 16384, timeout = 10e3, onData } = {}) {
    return nodeLimit(() => new Promise((resolve, reject) => {
      stats.node++;
      let done = false;
      const fin = (err, v) => { if (done) return; done = true; if (err) reject(err); else resolve(v); };
      const req = nodeMod.get(node + p, { agent: nodeAgent, timeout, headers: { accept: 'application/json, text/plain' } }, res => {
        if (res.statusCode !== 200) { res.resume(); const e = new Error('HTTP ' + res.statusCode); e.status = res.statusCode; fin(e); return; }
        let n = 0; const chunks = [];
        res.on('data', c => {
          n += c.length;
          if (n > limit) { const e = new Error('respuesta demasiado grande'); fin(e); req.destroy(e); return; }
          if (onData) { try { onData(c); } catch (e) { fin(e); req.destroy(e); } } else chunks.push(c);
        });
        res.on('end', () => fin(null, onData ? n : Buffer.concat(chunks).toString('utf8')));
        res.on('aborted', () => fin(new Error('cortada')));
        res.on('error', e => fin(e));
        res.on('close', () => fin(new Error('cortada')));
      });
      req.on('timeout', () => req.destroy(new Error('tiempo agotado')));
      req.on('error', e => fin(e));
    }));
  }
  const nodeGood = () => { nodeFails = 0; nodeUntil = 0; };
  function nodeBad(e) {
    if (e?.status === 404) return;                       // una respuesta, no una caída
    stats.nodeErr++; nodeFails++;
    const wait = Math.min(o.tipEvery * 2 ** Math.min(nodeFails, 6), 10 * 60e3);
    nodeUntil = clock() + wait;
    // sin URLs ni nada de nadie: solo que el nodo falla
    if (nodeFails === 1 || nodeFails % 10 === 0) log(`el nodo no responde (${e?.status ? 'HTTP ' + e.status : /^[A-Z_]{3,20}$/.test(e?.code || '') ? e.code : 'error'}); reintento en ${Math.round(wait / 1000)} s`);
  }
  const inflight = new Map();
  function txStatus(tx) {
    let p = inflight.get(tx);
    if (p) return p;
    p = nodeGet(`/api/tx/${tx}/status`, { limit: 4096, timeout: 8e3 }).then(t => {
      const j = JSON.parse(t);
      if (j?.confirmed === true && Number.isInteger(j.block_height) && j.block_height > 0 && TXID.test(j.block_hash || '')) return { st: 'conf', h: j.block_height, b: j.block_hash };
      if (j?.confirmed === false) return { st: 'pend' };
      throw new Error('estado de tx raro');
    }, e => { if (e.status === 404) return { st: 'none' }; throw e; })
      .then(r => { nodeGood(); return r; }, e => { nodeBad(e); throw e; })
      .finally(() => inflight.delete(tx));
    inflight.set(tx, p);
    return p;
  }
  async function blockInfo(hash) {
    const j = JSON.parse(await nodeGet(`/api/block/${hash}`, { limit: 16384 }));
    if (!j || j.id !== hash || !Number.isInteger(j.height) || j.height < 0 || !Number.isInteger(j.tx_count) || j.tx_count < 1 || j.tx_count > 1e6
      || (j.height > 0 && !TXID.test(j.previousblockhash || ''))) throw new Error('bloque raro');
    return { h: j.height, hash, prev: j.previousblockhash || null, n: j.tx_count };
  }
  // La lista de txids de un bloque, a trozos: de cada txid se calcula su etiqueta, se mira en el
  // conjunto vigilado y se olvida. Si no salen exactamente tx_count txids bien formados, no se da
  // nada por confirmado.
  async function blockMatches(blk) {
    const found = [], buf = Buffer.alloc(64);
    let count = 0, inStr = false, len = 0, start = true, bad = false;
    await nodeGet(`/api/block/${blk.hash}/txids`, { limit: 8 << 20, timeout: 45e3, onData: chunk => {
      for (let i = 0; i < chunk.length; i++) {
        const c = chunk[i];
        if (start) { if (c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09) continue; if (c !== 0x5b) bad = true; start = false; continue; }
        if (c === 0x22) {
          if (inStr) {
            if (len === 64) {
              count++;
              if (watched.size) { const id = buf.toString('latin1', 0, 64), g = tagOf(id); if (watched.has(g)) found.push([g, id]); }
            } else bad = true;
            inStr = false;
          } else { inStr = true; len = 0; }
        } else if (inStr) {
          if (len < 64 && ((c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66))) buf[len++] = c; else len = 99;
        }
      }
    } });
    if (bad || count !== blk.n) throw new Error('lista de txids incompleta');
    return found;
  }

  // ¿Bloque nuevo? Se mira la punta; si cambió, se enlaza hacia atrás con lo ya procesado (hasta
  // maxWalk bloques) y se cruza cada bloque nuevo con lo vigilado. Si el relé estuvo parado más que
  // eso, lo que queda entre medias no se baja de golpe: se apunta (back) y backfill() lo recorre
  // despacio. (Preguntar al nodo tx a tx no se puede: el relé no guarda txids, solo etiquetas.)
  async function poll() {
    let tip;
    try {
      tip = (await nodeGet('/api/blocks/tip/hash', { limit: 200 })).trim();
      if (!TXID.test(tip)) throw new Error('punta rara');
    } catch (e) { nodeBad(e); return false; }
    nodeGood();
    const top = best.length ? best[best.length - 1] : null;
    if (top && top.hash === tip) return true;
    scanning = true;
    try {
      const walk = [];
      let cur = tip, anchor = -1;
      for (let i = 0; i < o.maxWalk && cur; i++) {
        const b = await blockInfo(cur);
        walk.unshift(b);
        if (!best.length) break;                            // la primera vez: solo la punta
        anchor = best.findIndex(x => x.hash === b.prev);
        if (anchor >= 0 || b.h <= best[0].h) break;          // enlaza, o ya está por debajo de lo recordado
        cur = b.prev;
      }
      if (best.length && anchor < 0) {
        // No enlaza (reorg más honda de lo recordado, o el relé estuvo parado más de maxWalk bloques):
        // lo confirmado en bloques que ya no se ven vuelve a vigilarse y se procesa lo recorrido.
        const seen = new Set(walk.map(b => b.hash)), low = walk[0];
        // parado más de maxWalk bloques: del más viejo recorrido hacia atrás, hasta lo que ya se había visto
        if (low.h > best[0].h && low.prev && o.maxBackfill > 0) back = { c: low.prev, f: Math.min(best[0].h, back ? back.f : best[0].h), n: o.maxBackfill };
        unconfirm(new Set(best.map(b => b.hash).filter(h => !seen.has(h))));
        best = [];
      } else if (anchor >= 0 && anchor < best.length - 1) {
        const gone = best.slice(anchor + 1);
        reorgUntil = Math.max(reorgUntil, gone[gone.length - 1].h);
        best = best.slice(0, anchor + 1);
        unconfirm(new Set(gone.map(b => b.hash)));
      }
      for (const blk of walk) {
        const found = await blockMatches(blk);
        const hold = blk.h <= reorgUntil;
        for (const [g, tx] of found) confirm(g, tx, blk.h, blk.hash, hold);
        if (found.length) dbg(`bloque ${blk.h}: ${found.length} tx${found.length === 1 ? '' : 's'} vigilada${found.length === 1 ? '' : 's'} confirmada${found.length === 1 ? '' : 's'}${hold ? ' (retenidas por un posible reorg)' : ''}`);
        best.push({ h: blk.h, hash: blk.hash });
        if (best.length > 12) best = best.slice(-12);
        if (reorgUntil && blk.h > reorgUntil) reorgUntil = 0;
        blockSeq++; stats.blocks++;
        release();
        dirty();
      }
      nodeGood();
      return true;
    } catch (e) { nodeBad(e); return false; } finally { scanning = false; }
  }

  // La puesta al día hacia atrás, un bloque cada vez (tick lo llama cada backEvery): su cabecera y su
  // lista de txids, como con un bloque nuevo. Va de lo más nuevo a lo más viejo y acaba al llegar a
  // lo que ya se había visto, al agotar maxBackfill o si no queda nada que vigilar.
  async function backfill() {
    const cur = back;
    if (!cur) return false;
    if (!watched.size || cur.n <= 0) { back = null; dirty(); return false; }
    try {
      const b = await blockInfo(cur.c), found = await blockMatches(b);
      for (const [g, tx] of found) confirm(g, tx, b.h, b.hash, false);     // enterrado de sobra: sin esperar a otro bloque
      if (found.length) dbg(`bloque ${b.h} (puesta al día): ${found.length} tx${found.length === 1 ? '' : 's'} vigilada${found.length === 1 ? '' : 's'} confirmada${found.length === 1 ? '' : 's'}`);
      stats.backBlocks++;
      if (back === cur) back = b.h <= cur.f || !b.prev ? null : { c: b.prev, f: cur.f, n: cur.n - 1 };
      nodeGood(); dirty();
      return true;
    } catch (e) {
      if (e?.status === 404 && back === cur) { back = null; dirty(); }     // ese bloque ya no está en el nodo: hasta aquí
      nodeBad(e);
      return false;
    }
  }

  // Consultas tx a tx al nodo. Es lo único que un cliente puede provocarle, así que llevan un tope que
  // no depende de quién pregunte (por minuto y por hora, en total) y otro por red y hora. key: la red
  // que pregunta (who()), o null si es el propio relé (checkUnchecked). Las cuentas, en roll().
  function lookupOk(key) {
    roll();
    if (lkMin >= o.lookupsPerMin || lkHour >= o.lookupsPerHour) return false;
    if (key != null) {
      const n = lkKeys.get(key) || 0;
      if (n >= o.lookupsPerKeyHour) return false;
      lkKeys.set(key, n + 1);
    }
    lkMin++; lkHour++; stats.lookups++;
    return true;
  }
  // El nodo ya responde y dice que la tx existe y espera: el alta deja de ser provisional (72 h desde que se hizo).
  function harden(g) {
    for (const hid of idx.get(g) || []) { const v = subs.get(hid)?.t.get(g); if (v?.u) { v.x = v.u + o.ttl; delete v.u; } }
    dirty();
  }
  // La comprobación del alta que no se pudo hacer (nodo caído): en cuanto vuelve, de 2 en 2. Si el
  // nodo no conoce una tx que nunca llegó a ver, se le da otra ronda (pudo no haberle llegado aún) y,
  // si sigue sin conocerla, se borra de todas las suscripciones: como si se hubiera rechazado al alta.
  async function checkUnchecked() {
    const list = [...unchecked].slice(0, o.statusBatch);
    await pool(list, o.nodeConc, async ([g, u]) => {
      if (!nodeOk() || unchecked.get(g) !== u || !lookupOk(null)) return;
      let r;
      try { r = await txStatus(u.tx); } catch { return; }  // nodo caído: se deja para luego
      if (unchecked.get(g) !== u) return;
      if (r.st === 'conf') { unchecked.delete(g); confirm(g, u.tx, r.h, r.b, false); return; }
      if (r.st === 'pend' || !u.soft) { unchecked.delete(g); if (u.soft) harden(g); return; }
      if (++u.miss < 2) return;
      unchecked.delete(g); stats.unknown++;
      for (const hid of [...(idx.get(g) || [])]) drop(hid, g);
      dbg('alta sin comprobar: el nodo no conoce esa tx · borrada');
    });
  }

  // ---------- envío del aviso ----------
  function backoff(tries, retryAfter) {
    const s = Number(retryAfter);
    if (Number.isFinite(s) && s >= 1 && s <= 3600) return s * 1000;
    return Math.min(30e3 * 2 ** (tries - 1), 30 * 60e3);
  }
  // ttl: segundos que el servicio push guarda el aviso si el aparato no está a mano · reason: esperar
  // al cuerpo de un rechazo para sacar su «reason» (con el diagnóstico, o para contestar a una prueba)
  function sendPush(endpoint, body, { ttl = o.pushTtl, reason: why = false } = {}) {
    return new Promise(resolve => {
      if (!endpointCheck(endpoint)) { resolve({ status: 400 }); return; }    // se vuelve a comprobar al enviar
      const u = new URL(endpoint), mod = u.protocol === 'https:' ? https : http;
      let done = false;
      const fin = r => { if (!done) { done = true; resolve(r); } };
      const req = mod.request(u, {
        method: 'POST', agent: pushAgents[u.protocol], lookup, timeout: 10e3,
        headers: { TTL: String(ttl), Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'Content-Length': body.length,
          Authorization: vapidAuth(vk, endpoint, { sub: o.subject, now: Date.now() }) },
      }, res => {
        const ok = res.statusCode >= 200 && res.statusCode < 300;
        if (ok || !(o.debug || why)) fin({ status: res.statusCode, retryAfter: res.headers['retry-after'] });
        let n = 0, txt = '';
        res.on('data', c => { n += c.length; if (n > 65536) res.destroy(); else if (txt.length < 400) txt += c.toString('latin1'); });
        res.on('error', () => {});
        // con el registro de diagnóstico, se espera al cuerpo para sacar el «reason» (solo letras, cortas)
        const end = () => { let reason = ''; try { const m = /"reason"\s*:\s*"([A-Za-z0-9 ._-]{1,40})"/.exec(txt); reason = m ? m[1] : ''; } catch { /* sin motivo */ } fin({ status: res.statusCode, retryAfter: res.headers['retry-after'], reason }); };
        res.on('end', end); res.on('close', end);
      });
      req.on('timeout', () => req.destroy(new Error('tiempo agotado')));
      req.on('error', () => fin({ status: 0 }));
      req.end(body);
    });
  }
  async function deliver(key) {
    const [hid, g] = key.split(':'), s = subs.get(hid), v = s?.t.get(g);
    if (!v || !v.h || v.k || !v.m) { queue.delete(key); return; }
    let r;
    try { r = await sendPush(s.e, v.m); } catch { r = { status: 0 }; }
    if (subs.get(hid) !== s || s.t.get(g) !== v) return;    // cambió mientras se enviaba
    dbg(`aviso → ${svcOf(s.e)}: HTTP ${r.status}${r.reason ? ' (' + r.reason + ')' : ''}${r.status >= 200 && r.status < 300 ? ' · enviado' : r.status === 404 || r.status === 410 ? ' · suscripción anulada' : r.status === 429 || r.status >= 500 || r.status === 0 ? ` · se reintenta (${v.r + 1}/${o.maxTries})` : ' · descartado, sin arreglo'}`);
    if (r.status >= 200 && r.status < 300) { stats.pushOk++; drop(hid, g); }
    else if (r.status === 404 || r.status === 410) { stats.pushGone++; removeSub(hid); }      // la suscripción ya no existe
    else if (r.status === 429 || r.status >= 500 || r.status === 0) {                           // pasajero: se reintenta
      v.r++;
      if (v.r >= o.maxTries) { stats.pushFail++; drop(hid, g); } else { v.n = clock() + backoff(v.r, r.retryAfter); dirty(); }
    } else { stats.pushFail++; drop(hid, g); }                                                   // 400, 401, 403, 413…: no tiene arreglo
  }
  let flushing = null;
  async function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      const now = clock(), ready = [];
      for (const key of queue) {
        const [hid, g] = key.split(':'), v = subs.get(hid)?.t.get(g);
        if (!v || !v.h) queue.delete(key); else if (v.n <= now) ready.push(key);
      }
      await pool(ready, o.sendConc, deliver);
    })();
    try { await flushing; } finally { flushing = null; }
  }

  function expire() {
    const now = clock();
    for (const [hid, s] of [...subs]) for (const [g, v] of [...s.t]) if (v.x <= now) drop(hid, g);
  }

  // ---------- el bucle ----------
  let nextTip = 0, nextBack = 0, lastStatus = 0, lastExpire = 0, ticking = false, timer = null;
  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const now = clock();
      if (now - lastExpire >= 60e3) { expire(); lastExpire = now; }
      if (!idx.size) { if (best.length || reorgUntil || back) { best = []; reorgUntil = 0; back = null; dirty(); } }    // sin nada que vigilar: ni una petición
      else if (nodeOk()) {
        if (now >= nextTip) { const ok = await poll(); nextTip = clock() + (ok ? o.tipEvery * (0.9 + Math.random() * 0.2) : 0); }
        if (back && nodeOk() && clock() >= nextBack) { await backfill(); nextBack = clock() + o.backEvery; }
        if (unchecked.size && nodeOk() && now - lastStatus >= o.statusEvery) { lastStatus = now; await checkUnchecked(); }
      }
      if (queue.size) await flush();
    } catch { log('error interno en el bucle'); } finally { ticking = false; }
  }

  // ---------- HTTP ----------
  // Ritmo por cliente, solo en memoria: la IP (la que pone Cloudflare en CF-Connecting-IP, y solo si
  // la petición llega por Caddy desde 127.0.0.1) se reduce a su red (/24 o /64: netKey) y se
  // convierte al momento en un HMAC con una sal aleatoria que cambia cada hora, y se olvida. Ni la
  // IP, ni su red, ni su HMAC se escriben en ningún sitio.
  let salt = crypto.randomBytes(32), minAt = Date.now(), hourAt = Date.now(), gMin = 0, gCreates = 0, lkMin = 0, lkHour = 0;
  const perMin = new Map(), creates = new Map(), lkKeys = new Map();
  function roll() {
    const now = Date.now();
    if (now - minAt >= 60e3) { perMin.clear(); gMin = 0; lkMin = 0; minAt = now; }
    if (now - hourAt >= 3600e3) {
      creates.clear(); gCreates = 0; lkKeys.clear(); lkHour = 0; salt = crypto.randomBytes(32); hourAt = now;
      const t = clock();
      for (const [k, v] of pings) if (t - v.h0 >= 3600e3) pings.delete(k);    // las cuentas de pruebas de hace más de una hora
    }
  }
  function who(req) {
    const peer = req.socket.remoteAddress || '';
    let ip = peer;
    if (o.ipHeader && isLoopback(peer)) {
      const h = req.headers[o.ipHeader];
      if (typeof h === 'string' && net.isIP(h.trim())) ip = h.trim();
    }
    return crypto.createHmac('sha256', salt).update(netKey(ip) || ip).digest('base64url').slice(0, 16);
  }
  function allow(key) {
    roll();
    if (gMin >= o.globalPerMin) return false;
    const n = perMin.get(key) || 0;
    if (n >= o.perMin) return false;
    perMin.set(key, n + 1); gMin++;
    return true;
  }
  // Altas nuevas por hora (por red y en total). count = false: solo mirar si cabría (antes de preguntar
  // al nodo); se cuenta al crear la suscripción de verdad: un alta rechazada (la tx no existe, o ya está
  // confirmada) no gasta el cupo de quien luego reintenta.
  function allowCreate(key, count = true) {
    const n = creates.get(key) || 0;
    if (n >= o.createsPerHour || gCreates >= o.globalCreatesPerHour) return false;
    if (count) { creates.set(key, n + 1); gCreates++; }
    return true;
  }
  // Contra repeticiones: cada sobre lleva una marca de tiempo (±skew s) y un nonce que no se acepta
  // dos veces mientras su marca sigue valiendo. Solo en memoria.
  const nonces = new Map();
  function fresh(n, t) {
    const now = clock();
    if (nonces.size > o.maxNonces / 2) for (const [k, until] of nonces) if (until <= now) nonces.delete(k);
    if (nonces.has(n)) return 'replay';
    if (nonces.size >= o.maxNonces) return 'busy';
    nonces.set(n, t * 1000 + o.skew * 1000 + 1000);
    return null;
  }
  const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
  const originOk = org => o.origins.includes(org) || (o.devLocal && localOrigin.test(org));
  const hashSecret = s => crypto.createHash('sha256').update(s).digest('base64url');

  function readBody(req, max) {
    return new Promise(resolve => {
      if (Number(req.headers['content-length']) > max) { resolve(null); return; }
      let n = 0, over = false;
      const chunks = [];
      req.on('data', c => { if (over) return; n += c.length; if (n > max) { over = true; resolve(null); } else chunks.push(c); });
      req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); });
      req.on('error', () => resolve(null));
    });
  }
  function setKeys(hid, s, e, p, a) {
    if (s.e !== e) {
      const other = byEnd.get(e);
      if (other && other !== hid) removeSub(other);
      if (byEnd.get(s.e) === hid) byEnd.delete(s.e);
      s.e = e; byEnd.set(e, hid);
    }
    if (s.p !== p || s.a !== a) { s.p = p; s.a = a; }
    dirty();
  }

  // ---------- las operaciones (dentro del sobre) ----------
  // Todas responden con { s: código, … } sellado; el HTTP de fuera es 200 siempre.
  async function opSub(j, key, hid) {
    const tx = j.tx, e = endpointCheck(j.e), pB = bytesOf(j.p, 65), aB = bytesOf(j.a, 16);
    if (typeof tx !== 'string' || !TXID.test(tx)) return { s: 400, error: 'bad_txid' };
    if (!e) return { s: 400, error: 'bad_endpoint' };
    if (!pB || !validPoint(pB) || !aB) return { s: 400, error: 'bad_keys' };
    if (j.vk !== vk.publicKey) return { s: 400, error: 'vapid' };   // el navegador se suscribió con otra clave: alguien la cambió por el camino
    const p = b64u.enc(pB), a = b64u.enc(aB), g = tagOf(tx);
    let s = hid ? subs.get(hid) : null;
    // la respuesta dice también cuándo caduca (x, ms): la app lo enseña («caduca el …»)
    if (s && s.t.has(g)) { setKeys(hid, s, e, p, a); return { s: 200, n: s.t.size, x: s.t.get(g).x }; }
    const limits = () => {
      if (s && s.t.size >= o.perSub) return { s: 400, error: 'too_many' };
      if (!s && subs.size >= o.maxSubs && !byEnd.has(e)) return { s: 503, error: 'full' };
      if (!idx.has(g) && idx.size >= o.maxTxids) return { s: 503, error: 'full' };
      return null;
    };
    let lim = limits();
    if (lim) return lim;
    if (!s && !allowCreate(key, false)) return { s: 429, error: 'rate' };
    // ¿Existe? ¿Ya está confirmada? Si alguien más la vigila, ya se sabe (ni una petición). Si no, se
    // pregunta al nodo, una vez y dentro del tope de consultas:
    //  · confirmada: se dice y no se guarda nada;
    //  · no la conoce: se espera un momento y se pregunta UNA vez más (una tx recién enviada puede no
    //    haberle llegado); si sigue sin conocerla, `unknown_tx` y no se guarda nada;
    //  · el nodo no responde: se guarda como provisional (caduca antes y caben pocas) y se comprueba
    //    en cuanto vuelva. Nunca se da por confirmada sin datos.
    const known = watched.has(g);
    if (!known && idx.has(g)) {                                    // confirmada, con avisos aún por salir
      for (const id of idx.get(g)) { const v = subs.get(id)?.t.get(g); if (v?.h) return { s: 200, confirmed: true, h: v.h }; }
    }
    const seq = blockSeq;
    let checked = known && !unchecked.get(g)?.soft;                // el nodo ha dicho que existe y espera
    if (!known && nodeOk()) {
      if (!lookupOk(key)) return { s: 429, error: 'rate' };
      try {
        let r = await txStatus(tx);
        if (r.st === 'none' && o.unknownRetry > 0 && lookupOk(key)) {
          await new Promise(res => setTimeout(res, o.unknownRetry));
          r = await txStatus(tx);
        }
        if (r.st === 'conf') return { s: 200, confirmed: true, h: r.h };
        if (r.st === 'none') { stats.unknown++; return { s: 404, error: 'unknown_tx' }; }
        checked = true;
      } catch { /* nodo caído o lento */ }
    }
    s = hid ? subs.get(hid) : null;                                // pudo cambiar mientras se esperaba
    if (s && s.t.has(g)) return { s: 200, n: s.t.size, x: s.t.get(g).x };
    lim = limits();
    if (lim) return lim;
    if (!checked && !unchecked.has(g) && unchecked.size >= o.maxUnchecked) return { s: 502, error: 'node' };   // sin nodo y con la sala de espera llena
    let secret = null;
    const now = clock();
    if (!s) {
      if (!allowCreate(key)) return { s: 429, error: 'rate' };      // ahora sí cuenta
      const old = byEnd.get(e);
      if (old) removeSub(old);                                     // el mismo navegador, que perdió su secreto: lo viejo se borra
      secret = b64u.enc(crypto.randomBytes(32)); hid = hashSecret(secret);
      s = { e, p, a, c: Math.floor(now / 3600e3) * 3600e3, t: new Map() };
      subs.set(hid, s); byEnd.set(e, hid);
    } else setKeys(hid, s, e, p, a);
    const x = now + (checked ? o.ttl : Math.min(o.ttl, o.softTtl));
    s.t.set(g, { x, h: 0, b: '', m: null, k: 0, r: 0, n: 0, ...(!checked && { u: now }) });
    addIdx(g, hid); watched.add(g);
    // se vuelve a mirar si el nodo no la ha visto nunca o si entró un bloque mientras se comprobaba
    if (!unchecked.has(g) && (!checked || seq !== blockSeq || scanning)) unchecked.set(g, { tx, soft: !checked, miss: 0 });
    dirty();
    dbg(`alta${checked ? '' : ' (sin comprobar: el nodo no responde)'}: ${svcOf(e)} · ${s.t.size} tx${s.t.size === 1 ? '' : 's'} en esa suscripción · ${subs.size} suscripciones, ${idx.size} txs vigiladas`);
    return { s: 200, n: s.t.size, x, ...(secret && { secret }) };
  }
  // «Enviarme un aviso de prueba»: uno, ahora, por el camino de verdad, y lo que contesta el servicio
  // push. Sin txid (no hay ninguno: { v: 1, ping: 1 }), del mismo tamaño que un aviso, y nada nuevo
  // en disco. Ritmo: 1 por minuto y 5 por hora por suscripción, y globalPingsPerHour en total.
  async function opPing(s, hid) {
    const now = clock();
    let r = pings.get(hid);
    if (!r || now - r.h0 >= 3600e3) r = { h0: now, n: 0, last: 0 };
    if (now - pingHour.h0 >= 3600e3) pingHour = { h0: now, n: 0 };
    const wait = r.last && now - r.last < o.pingGap ? r.last + o.pingGap - now
      : r.n >= o.pingsPerHour ? r.h0 + 3600e3 - now
        : pingHour.n >= o.globalPingsPerHour ? pingHour.h0 + 3600e3 - now : 0;
    if (wait > 0) return { s: 429, error: 'rate', wait: Math.ceil(wait / 1000) };
    r.n++; r.last = now; pings.set(hid, r); pingHour.n++;
    const svc = svcOf(s.e);
    let res;
    try { res = await sendPush(s.e, encrypt(PING, { p256dh: s.p, auth: s.a }, { padTo: PAD }), { ttl: o.pingTtl, reason: true }); } catch { res = { status: 0 }; }
    const code = res.status, reason = res.reason || '';
    const why = code >= 200 && code < 300 ? '' : code === 404 || code === 410 ? 'gone' : code === 401 || code === 403 ? 'auth'
      : code === 429 ? 'rate' : code >= 500 || code === 0 ? 'down' : 'bad';
    dbg(`prueba → ${svc}: HTTP ${code}${reason ? ' (' + reason + ')' : ''}${why ? ' · ' + why : ' · enviada'}`);
    if (!why) { stats.pingOk++; return { s: 200, sent: true, svc, code }; }
    stats.pingFail++;
    if (why === 'gone' && subs.get(hid) === s) removeSub(hid);    // la suscripción ya no existe: fuera, como con un aviso
    return { s: 502, error: 'push', why, svc, code, ...(reason && { reason }) };
  }
  // Exactamente lo que el relé guarda de ti (y nada más): cuántas txs, cuándo caducan, cuándo se
  // creó, qué servicio push y una huella corta de tu endpoint para que la compares con la de tu app.
  function opMe(s) {
    const xs = [...s.t.values()].map(v => v.x);
    return { s: 200, n: s.t.size, x0: Math.min(...xs), x1: Math.max(...xs), c: s.c, q: [...s.t.values()].filter(v => v.h).length,
      svc: new URL(s.e).hostname, fp: crypto.createHash('sha256').update(s.e).digest('hex').slice(0, 8) };
  }
  async function op(j, key) {
    const hid = typeof j.s === 'string' && HASH.test(j.s) ? hashSecret(j.s) : null;
    if (j.s !== undefined && !hid) return { s: 400, error: 'bad_secret' };
    const s = hid ? subs.get(hid) : null;
    if (j.op === 'sub') return opSub(j, key, hid);
    if (j.op === 'wipe') { const had = !!s; if (s) removeSub(hid); return { s: 200, had }; }
    if (!s) return { s: 404, error: 'gone' };
    if (j.op === 'me') return opMe(s);
    if (j.op === 'ping') return opPing(s, hid);
    if (j.op === 'del') {
      if (typeof j.tx !== 'string' || !TXID.test(j.tx)) return { s: 400, error: 'bad_txid' };
      drop(hid, tagOf(j.tx));
      const still = subs.get(hid);
      return { s: 200, n: still ? still.t.size : 0, gone: !still };
    }
    return { s: 400, error: 'op' };
  }

  async function handle(req, res) {
    const org = req.headers.origin, okOrg = typeof org === 'string' && originOk(org);
    const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Cross-Origin-Resource-Policy': 'same-origin', Vary: 'Origin' };
    if (okOrg) head['Access-Control-Allow-Origin'] = org;
    const send = (code, obj, extra) => {
      if (res.headersSent) return;
      const b = Buffer.isBuffer(obj) ? obj : Buffer.from(obj == null || code === 204 ? '' : JSON.stringify(obj));
      res.writeHead(code, { ...head, ...extra, 'Content-Length': b.length });
      res.end(b);
      if (extra?.Connection === 'close') res.on('finish', () => req.destroy());
    };
    if (org !== undefined && !okOrg) return send(403, { error: 'origin' });
    const key = who(req);
    if (!allow(key)) return send(429, { error: 'rate' }, { 'Retry-After': '60' });
    const p = (req.url || '').split('?')[0], m = req.method;
    if (p.length > 80) return send(404, { error: 'not_found' });
    if (m === 'OPTIONS') {
      const want = req.headers['access-control-request-method'];
      if (!okOrg || !['GET', 'POST'].includes(want)) return send(403, { error: 'origin' });
      return send(204, null, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });
    }
    if (p === '/v1/health') return m === 'GET' ? send(200, { ok: true }) : send(405, { error: 'method' });
    // Las claves públicas: las de sellado (la app las tiene FIJADAS y comprueba que coinciden) y la VAPID.
    if (p === '/v1/key') return m === 'GET' ? send(200, { v: 1, seal: sealPubs, vapid: vk.publicKey }) : send(405, { error: 'method' });
    if (p !== '/v1/op') return send(404, { error: 'not_found' });
    if (m !== 'POST') return send(405, { error: 'method' });
    if (!okOrg) { dbg('petición rechazada: origen que no es la web'); return send(403, { error: 'origin' }); }   // solo desde la web
    if (!/^application\/octet-stream\b/i.test(req.headers['content-type'] || '')) return send(415, { error: 'type' });
    const body = await readBody(req, REQ_LEN);
    if (body == null) return send(413, { error: 'too_big' }, { Connection: 'close' });
    let env;
    try { env = openRequest(body, ring); } catch (e) { dbg(`petición rechazada: sobre ${e.code === 'KID' ? 'con una clave de sellado que no es la mía (la web lleva otra clave fijada)' : 'que no se puede abrir'}`); return send(400, { error: e.code === 'KID' ? 'kid' : 'seal' }); }
    const j = env.msg, reply = obj => send(200, env.reply(obj), { 'Content-Type': 'application/octet-stream' });
    if (j.v !== 1 || !Number.isInteger(j.t) || typeof j.n !== 'string' || !NONCE.test(j.n)) return reply({ s: 400, error: 'bad' });
    const now = Math.floor(clock() / 1000);
    if (Math.abs(now - j.t) > o.skew) { dbg(`petición rechazada: reloj del dispositivo desfasado ${Math.abs(now - j.t)} s`); return reply({ s: 400, error: 'clock', now }); }
    const f = fresh(j.n, j.t);
    if (f === 'replay') return send(409, { error: 'replay' });       // sin sobre: a una repetición no se le responde nada nuevo
    if (f === 'busy') return send(503, { error: 'busy' }, { 'Retry-After': '60' });
    let out;
    try { out = await op(j, key); } catch { out = { s: 500, error: 'internal' }; }
    dbg(`op ${typeof j.op === 'string' ? j.op.slice(0, 8) : '?'} → ${out.s}${out.error ? ' ' + out.error : ''}`);
    reply(out);
  }

  const server = http.createServer({ maxHeaderSize: 8192 }, (req, res) => {
    handle(req, res).catch(() => { try { if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end('{"error":"internal"}'); } } catch { /* ya cerrada */ } });
  });
  server.headersTimeout = 10e3; server.requestTimeout = 15e3; server.keepAliveTimeout = 5e3; server.maxRequestsPerSocket = 200;
  server.on('clientError', (err, sock) => { sock.destroy(); });

  if (o.auto !== false) timer = setInterval(tick, o.tick);

  return {
    server,
    listen: (port = o.port, host = o.host) => new Promise((res, rej) => { server.once('error', rej); server.listen(port, host, () => { server.off('error', rej); res(server.address()); }); }),
    async close() {
      clearInterval(timer); clearTimeout(dirtyT);
      await new Promise(r => { server.close(() => r()); server.closeAllConnections?.(); });
      nodeAgent.destroy(); pushAgents['https:'].destroy(); pushAgents['http:'].destroy();
      await save();
    },
    tick, poll, backfill, flush, expire, checkUnchecked, save,
    publicKey: vk.publicKey, sealKeys: sealPubs, tagOf,
    stats: () => ({ ...stats, subs: subs.size, txids: idx.size, watched: watched.size, queue: queue.size, held: held.size, unchecked: unchecked.size, nonces: nonces.size, pings: pings.size, best: best.map(b => b.h), back: back ? back.n : 0 }),
  };
}

// ---------- claves en disco ----------
// En el directorio de estado, cada una en su archivo 0600; ninguna va nunca al repositorio:
//   vapid.json  firma ante el servicio push. Si se pierde, cada navegador tiene que volver a activar.
//   seal.json   abre los sobres de la app. Su pública va fijada en src/push.js: si se pierde, hay que
//               poner la nueva allí y publicar la web.
//   tag.key     la clave de las etiquetas (HMAC de los txids). Si se pierde, lo guardado no vale: las
//               suscripciones en curso se pierden (la app lo detecta y deja volver a activar).
function writeSecret(f, text) {
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, f);
}
function readJson(f, check) {
  try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); check(j); return j; } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw new Error(`${f} existe pero no vale (${e.message}): bórralo o restáuralo`);
  }
}
export function vapidFile(dir) {
  const f = path.join(dir, 'vapid.json');
  const j = readJson(f, x => loadVapid(x));
  if (j) return { keys: { publicKey: j.publicKey, privateKey: j.privateKey }, created: false };
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const keys = genVapid();
  writeSecret(f, JSON.stringify({ ...keys, created: new Date().toISOString() }) + '\n');
  return { keys, created: true };
}
export function sealFile(dir, { rotate = false, drop = '' } = {}) {
  const f = path.join(dir, 'seal.json');
  const j = readJson(f, x => { if (!Array.isArray(x?.keys) || !x.keys.length) throw new Error('sin claves'); keyring(x.keys); });
  let list = j ? j.keys.map(k => ({ pub: k.pub, priv: k.priv, created: k.created })) : [];
  let created = false;
  if (!list.length || rotate) { list = [{ ...genSeal(), created: new Date().toISOString() }, ...list]; created = true; }
  if (drop) {
    const want = drop.toLowerCase().replace(/[\s:-]/g, ''), keep = list.filter(k => fingerprint(k.pub) !== want);
    if (keep.length === list.length) throw new Error('ninguna clave de sellado tiene esa huella');
    if (!keep.length) throw new Error('no se puede quitar la única clave de sellado');
    list = keep; created = true;
  }
  if (created) { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); writeSecret(f, JSON.stringify({ keys: list }) + '\n'); }
  return { keys: list.map(({ pub, priv }) => ({ pub, priv })), created };
}
export function tagFile(dir) {
  const f = path.join(dir, 'tag.key');
  let t = null;
  try { t = fs.readFileSync(f, 'utf8').trim(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (t != null) {
    const k = bytesOf(t, 32);
    if (!k) throw new Error(`${f} existe pero no vale: bórralo o restáuralo`);
    return { key: k, created: false };
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const key = crypto.randomBytes(32);
  writeSecret(f, key.toString('base64url') + '\n');
  return { key, created: true };
}
export function keyFiles(dir, opts) {
  const v = vapidFile(dir), s = sealFile(dir, opts), t = tagFile(dir);
  return { vapid: v.keys, seal: s.keys, tagKey: t.key, created: [v.created && 'vapid.json', s.created && 'seal.json', t.created && 'tag.key'].filter(Boolean) };
}
// Lo que hay que copiar a src/push.js (las públicas, en orden: la primera es la actual).
export const pinLine = seal => `export const RELAY_KEYS = [${seal.map(k => `'${k.pub}'`).join(', ')}];`;

// ---------- configuración por variables de entorno ----------
export function fromEnv(env = process.env) {
  const int = (k, def, min, max) => {
    if (env[k] === undefined || env[k] === '') return def;
    const n = Number(env[k]);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${k} debe ser un entero entre ${min} y ${max}`);
    return n;
  };
  const origins = (env.ALLOW_ORIGIN || DEFAULTS.origins.join(',')).split(',').map(s => s.trim()).filter(Boolean);
  for (const x of origins) if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(x)) throw new Error(`ALLOW_ORIGIN: «${x}» no es un origen https`);
  const subject = env.VAPID_SUBJECT || DEFAULTS.subject;
  if (!/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(subject)) throw new Error('VAPID_SUBJECT debe ser mailto:… o https://…');
  const mempool = (env.MEMPOOL_URL || DEFAULTS.mempool).replace(/\/+$/, '');
  if (!/^https?:\/\/[^/?#\s]+(\/api)?$/.test(mempool)) throw new Error('MEMPOOL_URL debe ser http(s)://host');
  return {
    host: env.HOST || DEFAULTS.host,
    port: int('PORT', DEFAULTS.port, 1, 65535),
    stateDir: env.STATE_DIRECTORY?.split(':')[0] || env.RELAY_STATE || path.resolve('relay-state'),
    mempool, origins, subject,
    devLocal: env.DEV_LOCALHOST === '1', debug: env.LOG_PUSH === '1',
    maxSubs: int('MAX_SUBS', DEFAULTS.maxSubs, 1, 100000),
    maxTxids: int('MAX_TXIDS', DEFAULTS.maxTxids, 1, 200000),
    ttl: int('TTL_HOURS', 72, 1, 72) * 3600e3,
    lookupsPerMin: int('NODE_LOOKUPS_PER_MIN', DEFAULTS.lookupsPerMin, 1, 600),
    ipHeader: env.IP_HEADER === undefined ? DEFAULTS.ipHeader : env.IP_HEADER.toLowerCase(),
  };
}

async function main(args) {
  const say = m => process.stdout.write(`${m}\n`);
  process.stdout.on('error', () => {});                  // `node server.mjs keys | head` no debe acabar en un error
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 18) { say('Hace falta Node 18 o más reciente.'); process.exit(1); }
  let cfg;
  try { cfg = fromEnv(); } catch (e) { say(`Configuración: ${e.message}`); process.exit(1); }
  const cmd = args[0] || '';
  if (cmd === 'keys' || cmd === 'seal-rotate' || cmd === 'seal-drop') {
    if (cmd === 'seal-drop' && !args[1]) { say('Uso: node server.mjs seal-drop <huella>'); process.exit(2); }
    const k = keyFiles(cfg.stateDir, { rotate: cmd === 'seal-rotate', drop: cmd === 'seal-drop' ? args.slice(1).join('') : '' });
    say(k.created.length ? `Escrito en ${cfg.stateDir} (0600): ${k.created.join(', ')}.` : `Ya estaban todas en ${cfg.stateDir}; no se ha tocado nada.`);
    say(`VAPID (pública): ${k.vapid.publicKey}`);
    k.seal.forEach((x, i) => say(`Sellado ${i ? '(anterior, aún aceptada)' : '(actual)'}: ${x.pub}\n  huella: ${showFp(fingerprint(x.pub))}`));
    say('\nLínea para src/push.js (sustituye la que hay):');
    say(pinLine(k.seal));
    if (cmd !== 'keys') say('\nReinicia el relé para que la use: sudo systemctl restart live-blocks-relay');
    return;
  }
  if (args.length) { say('Uso: node server.mjs [keys | seal-rotate | seal-drop <huella>]'); process.exit(2); }
  const k = keyFiles(cfg.stateDir);
  if (k.created.length) say(`Faltaban claves: creadas en el directorio de estado (${k.created.join(', ')}, 0600).`);
  const relay = createRelay({ ...cfg, vapid: k.vapid, seal: k.seal, tagKey: k.tagKey, log: say });
  const addr = await relay.listen();
  const st = relay.stats();
  say(`relé de avisos en ${addr.address}:${addr.port} · ${st.subs} suscripciones, ${st.txids} txs · nodo ${new URL(cfg.mempool).host} · origen ${cfg.origins.join(', ')}${cfg.devLocal ? ' + localhost' : ''} · sellado ${k.seal.map(x => showFp(fingerprint(x.pub)).slice(0, 9)).join(', ')}`);
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    try { await relay.close(); } catch { say('no se pudo guardar el estado al salir'); }
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(e => { process.stdout.write(`No arranca: ${e.message}\n`); process.exit(1); });
}
