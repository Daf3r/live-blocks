#!/usr/bin/env node
// Relé de avisos push de live-blocks: avisa a tu navegador (también un iPhone con la app cerrada)
// cuando se confirma una tx que le pediste vigilar. Node 18 o más reciente, sin dependencias.
//
//   node server.mjs          arranca (127.0.0.1:8787; Caddy delante pone el https)
//   node server.mjs keys     crea las claves VAPID si faltan (vapid.json, 0600, en el directorio de
//                            estado) y enseña la pública. Nunca imprime la privada.
//
// Qué guarda (state.json, 0600, escrito de forma atómica): por suscripción, su dirección push
// (endpoint), sus dos claves (p256dh, auth), sus txids (20 como mucho) con su caducidad, y la hora en
// que se creó (redondeada a la hora). Nada más: ni IP, ni User-Agent, ni cookies, ni registros de
// acceso. Una tx se borra al enviar su aviso, a las 72 h o cuando el navegador la quita; la
// suscripción entera, cuando se queda sin txs, cuando el navegador la borra o si el servicio push dice
// que ya no existe (404/410).
//
// Cómo vigila sin que la carga sobre el nodo crezca con los usuarios: un único conjunto de txids
// (si 500 personas siguen la misma tx, es una sola entrada) y, en vez de preguntar tx a tx, mira la
// punta de la cadena (/api/blocks/tip/hash cada ~20 s) y, en cada bloque nuevo, baja UNA vez su
// lista de txids y la cruza con ese conjunto. Coste por bloque: 2 peticiones, haya 1 o 2.000
// suscripciones. Si la cadena se reorganiza, los avisos de los bloques nuevos esperan a que otro
// bloque los entierre. La única consulta por tx es al suscribirse (¿ya estaba confirmada?) y una
// limpieza lenta y acotada (100 txs cada 30 min, de 2 en 2) para las que ya no existen.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { b64u, bytesOf, validPoint, genVapid, loadVapid, vapidAuth, encrypt, message, PAD } from './push.mjs';

export const TXID = /^[0-9a-f]{64}$/;
const SECRET = /^Bearer ([A-Za-z0-9_-]{43})$/;
const HASH = /^[A-Za-z0-9_-]{43}$/;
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

// ---------- ajustes ----------
export const DEFAULTS = {
  host: '127.0.0.1', port: 8787,
  mempool: 'https://mempool.polarzero.dev',
  origins: ['https://live-blocks.polarzero.dev'], devLocal: false,
  subject: 'https://live-blocks.polarzero.dev',
  maxSubs: 2000, maxTxids: 6000, perSub: 20,
  ttl: 72 * 3600e3, body: 4096,
  perMin: 30, globalPerMin: 1200, createsPerHour: 10, globalCreatesPerHour: 1000,
  tick: 5e3, tipEvery: 20e3, statusEvery: 60e3, statusBatch: 50, cleanEvery: 30 * 60e3, cleanBatch: 100,
  maxWalk: 6, sendConc: 8, nodeConc: 2, maxTries: 6, pushTtl: 12 * 3600,
  ipHeader: 'cf-connecting-ip',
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
// opts: los de DEFAULTS más stateDir y vapid ({ publicKey, privateKey }). Solo para los tests:
// now() (reloj), auto (temporizadores; por defecto sí), endpointCheck (otra política de destinos) y
// lookup (null: el DNS normal). Ninguno de esos se puede tocar con variables de entorno.
export function createRelay(options = {}) {
  const o = { ...DEFAULTS, ...options };
  const clock = o.now || Date.now;
  const vk = loadVapid(o.vapid);
  const endpointCheck = o.endpointCheck || checkEndpoint;
  const lookup = o.lookup === undefined ? safeLookup : o.lookup || undefined;
  const log = o.log || (() => {});
  const nodeBase = String(o.mempool).replace(/\/+$/, '');
  if (!/^https?:\/\/[^/?#\s]+$/.test(nodeBase.replace(/\/api$/, ''))) throw new Error('MEMPOOL_URL no válida');
  const node = nodeBase.replace(/\/api$/, '');
  const nodeMod = node.startsWith('https:') ? https : http;
  const nodeAgent = new nodeMod.Agent({ keepAlive: true, maxSockets: o.nodeConc, maxFreeSockets: o.nodeConc, timeout: 30e3 });
  const pushAgents = { 'https:': new https.Agent({ keepAlive: true, maxSockets: o.sendConc, maxFreeSockets: 4, maxTotalSockets: o.sendConc * 2, timeout: 30e3 }),
    'http:': new http.Agent({ keepAlive: true, maxSockets: o.sendConc, maxFreeSockets: 4, timeout: 30e3 }) };

  // Estado. subs: hid (hash del secreto) → { e: endpoint, p: p256dh, a: auth, c: creada (ms, a la
  // hora), t: Map txid → { x: caduca (ms), h: altura si ya se confirmó, b: su bloque, k: 1 = espera a
  // que otro bloque lo entierre (reorg), r: intentos, n: próximo intento (ms) } }.
  const subs = new Map(), byEnd = new Map();
  const idx = new Map();               // txid → Set(hid): todas las suscripciones que la siguen
  const watched = new Set();           // txids aún sin confirmar (lo que se cruza con cada bloque)
  const meta = new Map();              // txid → { chk: última consulta suelta (ms), miss: 404 seguidos }
  const unchecked = new Set();         // txids que no se pudieron comprobar al suscribir (nodo caído)
  const queue = new Set();             // «hid:txid» con aviso pendiente de enviar
  const held = new Set();              // «hid:txid» confirmadas en un bloque recién reorganizado
  let best = [];                       // últimos bloques procesados [{ h, hash }] (≤ 12)
  let reorgUntil = 0;                  // tras una reorg, lo confirmado hasta esta altura espera un bloque más
  let blockSeq = 0, scanning = false;
  const stats = { pushOk: 0, pushGone: 0, pushFail: 0, blocks: 0, node: 0, nodeErr: 0 };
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
      for (const [tx, v] of s.t) t.push({ id: tx, x: v.x, ...(v.h && { h: v.h, b: v.b }), ...(v.k && { k: 1 }), ...(v.r && { r: v.r, n: v.n }) });
      out.push({ id, e: s.e, p: s.p, a: s.a, c: s.c, t });
    }
    return { v: 1, best, ru: reorgUntil, uc: [...unchecked], subs: out };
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
  // Lo guardado se valida al leerlo: lo que no cuadra o ya caducó, fuera.
  function load() {
    let j;
    try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log('estado ilegible: se empieza vacío'); return; }
    if (!j || j.v !== 1 || !Array.isArray(j.subs)) return;
    const now = clock();
    for (const s of j.subs.slice(0, o.maxSubs)) {
      const e = endpointCheck(s?.e), p = bytesOf(s?.p, 65), a = bytesOf(s?.a, 16);
      if (!s || !HASH.test(s.id) || !e || !p || !validPoint(p) || !a || byEnd.has(e) || !Array.isArray(s.t)) continue;
      const sub = { e, p: b64u.enc(p), a: b64u.enc(a), c: Number.isFinite(s.c) ? s.c : 0, t: new Map() };
      for (const t of s.t.slice(0, o.perSub)) {
        if (!t || !TXID.test(t.id) || !(t.x > now) || sub.t.has(t.id) || (!idx.has(t.id) && idx.size >= o.maxTxids)) continue;
        const h = Number.isInteger(t.h) && t.h > 0 && TXID.test(t.b || '') ? t.h : 0;
        sub.t.set(t.id, { x: Math.min(t.x, now + o.ttl), h, b: h ? t.b : '', k: h && t.k ? 1 : 0, r: h && t.r > 0 ? t.r : 0, n: h && t.n > 0 ? t.n : 0 });
      }
      if (!sub.t.size) continue;
      subs.set(s.id, sub); byEnd.set(e, s.id);
      for (const [tx, v] of sub.t) {
        addIdx(tx, s.id);
        if (!v.h) watched.add(tx); else if (v.k) held.add(s.id + ':' + tx); else queue.add(s.id + ':' + tx);
      }
    }
    if (Array.isArray(j.best)) best = j.best.filter(b => b && Number.isInteger(b.h) && TXID.test(b.hash || '')).slice(-12).map(b => ({ h: b.h, hash: b.hash }));
    reorgUntil = Number.isInteger(j.ru) ? j.ru : 0;
    if (Array.isArray(j.uc)) for (const tx of j.uc) if (watched.has(tx)) unchecked.add(tx);
  }

  // ---------- índices ----------
  function addIdx(tx, hid) { let s = idx.get(tx); if (!s) idx.set(tx, s = new Set()); s.add(hid); }
  function delIdx(tx, hid) {
    const s = idx.get(tx);
    if (s) { s.delete(hid); if (!s.size) { idx.delete(tx); meta.delete(tx); unchecked.delete(tx); } }
    // ¿le queda a alguien sin confirmar?
    if (watched.has(tx) && ![...(idx.get(tx) || [])].some(id => subs.get(id)?.t.get(tx)?.h === 0)) watched.delete(tx);
  }
  function drop(hid, tx) {
    const s = subs.get(hid);
    if (!s || !s.t.delete(tx)) return;
    queue.delete(hid + ':' + tx); held.delete(hid + ':' + tx);
    delIdx(tx, hid);
    if (!s.t.size) removeSub(hid);
    dirty();
  }
  function removeSub(hid) {
    const s = subs.get(hid);
    if (!s) return;
    subs.delete(hid);
    if (byEnd.get(s.e) === hid) byEnd.delete(s.e);
    for (const tx of s.t.keys()) { queue.delete(hid + ':' + tx); held.delete(hid + ':' + tx); delIdx(tx, hid); }
    dirty();
  }
  // Se confirmó (en un bloque, o lo dijo el nodo): un aviso por suscripción que la seguía.
  function confirm(tx, h, b, hold) {
    if (!watched.has(tx)) return 0;
    watched.delete(tx); unchecked.delete(tx);
    let n = 0;
    for (const hid of idx.get(tx) || []) {
      const v = subs.get(hid)?.t.get(tx);
      if (!v || v.h) continue;
      v.h = h; v.b = b; v.r = 0; v.n = 0; v.k = hold ? 1 : 0;
      (hold ? held : queue).add(hid + ':' + tx); n++;
    }
    dirty();
    return n;
  }
  // Un bloque se cayó de la cadena (reorg): lo que se confirmó en él y aún no se avisó vuelve a vigilarse.
  function unconfirm(hashes) {
    for (const [hid, s] of subs) for (const [tx, v] of s.t) {
      if (!v.h || !hashes.has(v.b)) continue;
      v.h = 0; v.b = ''; v.k = 0; v.r = 0; v.n = 0;
      queue.delete(hid + ':' + tx); held.delete(hid + ':' + tx); watched.add(tx);
    }
    dirty();
  }
  // Lo retenido por una reorg sale cuando su bloque tiene otro encima.
  function release() {
    if (!best.length) return;
    const top = best[best.length - 1].hash;
    for (const key of [...held]) {
      const [hid, tx] = key.split(':'), v = subs.get(hid)?.t.get(tx);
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
    if (nodeFails === 1 || nodeFails % 10 === 0) log(`el nodo no responde (${e?.code || e?.message || 'error'}); reintento en ${Math.round(wait / 1000)} s`);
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
  // La lista de txids de un bloque, a trozos: cada txid se mira en el conjunto vigilado y se olvida.
  // Si no salen exactamente tx_count txids bien formados, no se da nada por confirmado.
  async function blockMatches(blk) {
    const found = [], buf = Buffer.alloc(64);
    let count = 0, inStr = false, len = 0, start = true, bad = false;
    await nodeGet(`/api/block/${blk.hash}/txids`, { limit: 8 << 20, timeout: 45e3, onData: chunk => {
      for (let i = 0; i < chunk.length; i++) {
        const c = chunk[i];
        if (start) { if (c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09) continue; if (c !== 0x5b) bad = true; start = false; continue; }
        if (c === 0x22) {
          if (inStr) {
            if (len === 64) { count++; const id = buf.toString('latin1', 0, 64); if (watched.has(id)) found.push(id); } else bad = true;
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

  // ¿Bloque nuevo? Se mira la punta; si cambió, se enlaza hacia atrás (como mucho maxWalk bloques)
  // con lo ya procesado y se cruza cada bloque nuevo con lo vigilado.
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
        if (anchor >= 0) break;
        cur = b.prev;
      }
      if (best.length && anchor < 0) {
        // No enlaza: el relé estuvo parado mucho o hubo una reorg profunda. Se procesan los últimos
        // bloques y lo vigilado se vuelve a comprobar tx a tx (en lotes lentos, de 2 en 2).
        log('la cadena no enlaza con lo último visto: se revisa todo en lotes');
        best = [];
        for (const tx of watched) unchecked.add(tx);
      } else if (anchor >= 0 && anchor < best.length - 1) {
        const gone = best.slice(anchor + 1);
        log(`reorganización de ${gone.length} bloque(s): los avisos de los nuevos esperan un bloque más`);
        reorgUntil = Math.max(reorgUntil, gone[gone.length - 1].h);
        best = best.slice(0, anchor + 1);
        unconfirm(new Set(gone.map(b => b.hash)));
      }
      for (const blk of walk) {
        const found = await blockMatches(blk);
        const hold = blk.h <= reorgUntil;
        for (const tx of found) confirm(tx, blk.h, blk.hash, hold);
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

  // Comprobación suelta (la que no se pudo hacer al suscribir, o la limpieza): de 2 en 2.
  async function check(list) {
    for (const tx of list) {
      if (!nodeOk()) return;
      if (!idx.has(tx)) { unchecked.delete(tx); continue; }
      let r;
      try { r = await txStatus(tx); } catch { return; }    // nodo caído: se deja para luego
      unchecked.delete(tx);
      const m = meta.get(tx) || { chk: 0, miss: 0 };
      m.chk = clock();
      if (r.st === 'conf') confirm(tx, r.h, r.b, false);
      else if (r.st === 'pend') m.miss = 0;
      else if (++m.miss >= 2) { for (const hid of [...(idx.get(tx) || [])]) drop(hid, tx); continue; }   // dos veces «no existe», con 30 min entre medias: fuera
      if (idx.has(tx)) meta.set(tx, m);
    }
  }
  async function checkUnchecked() { await check([...unchecked].slice(0, o.statusBatch)); dirty(); }
  async function clean() {
    const list = [...watched].filter(tx => !unchecked.has(tx)).sort((a, b) => (meta.get(a)?.chk || 0) - (meta.get(b)?.chk || 0)).slice(0, o.cleanBatch);
    await pool(list, o.nodeConc, tx => check([tx]));
  }

  // ---------- envío del aviso ----------
  function backoff(tries, retryAfter) {
    const s = Number(retryAfter);
    if (Number.isFinite(s) && s >= 1 && s <= 3600) return s * 1000;
    return Math.min(30e3 * 2 ** (tries - 1), 30 * 60e3);
  }
  function sendPush(endpoint, body) {
    return new Promise(resolve => {
      if (!endpointCheck(endpoint)) { resolve({ status: 400 }); return; }    // se vuelve a comprobar al enviar
      const u = new URL(endpoint), mod = u.protocol === 'https:' ? https : http;
      let done = false;
      const fin = r => { if (!done) { done = true; resolve(r); } };
      const req = mod.request(u, {
        method: 'POST', agent: pushAgents[u.protocol], lookup, timeout: 10e3,
        headers: { TTL: String(o.pushTtl), Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'Content-Length': body.length,
          Authorization: vapidAuth(vk, endpoint, { sub: o.subject, now: Date.now() }) },
      }, res => {
        fin({ status: res.statusCode, retryAfter: res.headers['retry-after'] });
        let n = 0;
        res.on('data', c => { n += c.length; if (n > 65536) res.destroy(); });
        res.on('error', () => {});
      });
      req.on('timeout', () => req.destroy(new Error('tiempo agotado')));
      req.on('error', () => fin({ status: 0 }));
      req.end(body);
    });
  }
  async function deliver(key) {
    const [hid, tx] = key.split(':'), s = subs.get(hid), v = s?.t.get(tx);
    if (!v || !v.h || v.k) { queue.delete(key); return; }
    let r;
    try { r = await sendPush(s.e, encrypt(message(tx, v.h), { p256dh: s.p, auth: s.a }, { padTo: PAD })); } catch { r = { status: 0 }; }
    if (subs.get(hid) !== s || s.t.get(tx) !== v) return;    // cambió mientras se enviaba
    if (r.status >= 200 && r.status < 300) { stats.pushOk++; drop(hid, tx); }
    else if (r.status === 404 || r.status === 410) { stats.pushGone++; removeSub(hid); }      // la suscripción ya no existe
    else if (r.status === 429 || r.status >= 500 || r.status === 0) {                           // pasajero: se reintenta
      v.r++;
      if (v.r >= o.maxTries) { stats.pushFail++; drop(hid, tx); } else { v.n = clock() + backoff(v.r, r.retryAfter); dirty(); }
    } else { stats.pushFail++; drop(hid, tx); }                                                   // 400, 401, 403, 413…: no tiene arreglo
  }
  let flushing = null;
  async function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      const now = clock(), ready = [];
      for (const key of queue) {
        const [hid, tx] = key.split(':'), v = subs.get(hid)?.t.get(tx);
        if (!v || !v.h) queue.delete(key); else if (v.n <= now) ready.push(key);
      }
      await pool(ready, o.sendConc, deliver);
    })();
    try { await flushing; } finally { flushing = null; }
  }

  function expire() {
    const now = clock();
    for (const [hid, s] of [...subs]) for (const [tx, v] of [...s.t]) if (v.x <= now) drop(hid, tx);
  }

  // ---------- el bucle ----------
  let nextTip = 0, lastStatus = 0, lastClean = clock(), lastExpire = 0, ticking = false, timer = null, hourly = null;
  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const now = clock();
      if (now - lastExpire >= 60e3) { expire(); lastExpire = now; }
      if (!idx.size) { if (best.length || reorgUntil) { best = []; reorgUntil = 0; dirty(); } }    // sin nada que vigilar: ni una petición
      else if (nodeOk()) {
        if (now >= nextTip) { const ok = await poll(); nextTip = clock() + (ok ? o.tipEvery * (0.9 + Math.random() * 0.2) : 0); }
        if (unchecked.size && nodeOk() && now - lastStatus >= o.statusEvery) { lastStatus = now; await checkUnchecked(); }
        if (nodeOk() && now - lastClean >= o.cleanEvery) { lastClean = now; await clean(); }
      }
      if (queue.size) await flush();
    } catch { log('error interno en el bucle'); } finally { ticking = false; }
  }

  // ---------- HTTP ----------
  // Ritmo por cliente, solo en memoria: la IP (la que pone Cloudflare en CF-Connecting-IP, y solo si
  // la petición llega por Caddy desde 127.0.0.1) se convierte al momento en un HMAC con una sal
  // aleatoria que cambia cada hora, y se olvida. Ni la IP ni su HMAC se escriben en ningún sitio.
  let salt = crypto.randomBytes(32), minAt = Date.now(), hourAt = Date.now(), gMin = 0, gCreates = 0;
  const perMin = new Map(), creates = new Map();
  function roll() {
    const now = Date.now();
    if (now - minAt >= 60e3) { perMin.clear(); gMin = 0; minAt = now; }
    if (now - hourAt >= 3600e3) { creates.clear(); gCreates = 0; salt = crypto.randomBytes(32); hourAt = now; }
  }
  function who(req) {
    const peer = req.socket.remoteAddress || '';
    let ip = peer;
    if (o.ipHeader && isLoopback(peer)) {
      const h = req.headers[o.ipHeader];
      if (typeof h === 'string' && net.isIP(h.trim())) ip = h.trim();
    }
    return crypto.createHmac('sha256', salt).update(ip).digest('base64url').slice(0, 16);
  }
  function allow(key) {
    roll();
    if (gMin >= o.globalPerMin) return false;
    const n = perMin.get(key) || 0;
    if (n >= o.perMin) return false;
    perMin.set(key, n + 1); gMin++;
    return true;
  }
  function allowCreate(key) {
    const n = creates.get(key) || 0;
    if (n >= o.createsPerHour || gCreates >= o.globalCreatesPerHour) return false;
    creates.set(key, n + 1); gCreates++;
    return true;
  }
  const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
  const originOk = org => o.origins.includes(org) || (o.devLocal && localOrigin.test(org));
  const hashSecret = s => crypto.createHash('sha256').update(s).digest('base64url');
  const bearer = req => { const m = SECRET.exec(req.headers.authorization || ''); return m ? hashSecret(m[1]) : null; };

  function readBody(req) {
    return new Promise(resolve => {
      if (Number(req.headers['content-length']) > o.body) { resolve(null); return; }
      let n = 0, over = false;
      const chunks = [];
      req.on('data', c => { if (over) return; n += c.length; if (n > o.body) { over = true; resolve(null); } else chunks.push(c); });
      req.on('end', () => { if (!over) resolve(Buffer.concat(chunks).toString('utf8')); });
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

  async function subscribe(req, send, key) {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(415, { error: 'type' });
    const raw = await readBody(req);
    if (raw == null) return send(413, { error: 'too_big' }, { Connection: 'close' });
    let j;
    try { j = JSON.parse(raw); } catch { return send(400, { error: 'bad_json' }); }
    const tx = j?.tx, e = endpointCheck(j?.sub?.endpoint), pB = bytesOf(j?.sub?.keys?.p256dh, 65), aB = bytesOf(j?.sub?.keys?.auth, 16);
    if (typeof tx !== 'string' || !TXID.test(tx)) return send(400, { error: 'bad_txid' });
    if (!e) return send(400, { error: 'bad_endpoint' });
    if (!pB || !validPoint(pB) || !aB) return send(400, { error: 'bad_keys' });
    const p = b64u.enc(pB), a = b64u.enc(aB);
    let hid = bearer(req), s = hid ? subs.get(hid) : null;
    const list = sub => [...sub.t.keys()];
    if (s && s.t.has(tx)) { setKeys(hid, s, e, p, a); return send(200, { txs: list(s) }); }
    const limits = () => {
      if (s && s.t.size >= o.perSub) return [400, 'too_many'];
      if (!s && subs.size >= o.maxSubs && !byEnd.has(e)) return [503, 'full'];
      if (!idx.has(tx) && idx.size >= o.maxTxids) return [503, 'full'];
      return null;
    };
    let lim = limits();
    if (lim) return send(lim[0], { error: lim[1] }, lim[0] === 503 ? { 'Retry-After': '3600' } : null);
    if (!s && !allowCreate(key)) return send(429, { error: 'rate' }, { 'Retry-After': '600' });
    // ¿Ya está confirmada? Si alguien más la vigila, ya se sabe que no (ni una petición). Si el nodo no
    // responde, se guarda igual y se comprueba en cuanto vuelva: nunca se da por confirmada sin datos.
    let known = watched.has(tx);
    if (!known && idx.has(tx)) {                                   // confirmada, con avisos aún por salir
      for (const id of idx.get(tx)) { const v = subs.get(id)?.t.get(tx); if (v?.h) return send(200, { confirmed: true, h: v.h }); }
    }
    const seq = blockSeq;
    if (!known && nodeOk()) {
      try {
        const r = await txStatus(tx);
        if (r.st === 'conf') return send(200, { confirmed: true, h: r.h });
        known = r.st === 'pend';
      } catch { /* nodo caído o lento */ }
    }
    s = hid ? subs.get(hid) : null;                                // pudo cambiar mientras se esperaba
    if (s && s.t.has(tx)) return send(200, { txs: list(s) });
    lim = limits();
    if (lim) return send(lim[0], { error: lim[1] }, lim[0] === 503 ? { 'Retry-After': '3600' } : null);
    let secret = null;
    const now = clock();
    if (!s) {
      const old = byEnd.get(e);
      if (old) removeSub(old);                                     // el mismo navegador, que perdió su secreto: lo viejo se borra
      secret = b64u.enc(crypto.randomBytes(32)); hid = hashSecret(secret);
      s = { e, p, a, c: Math.floor(now / 3600e3) * 3600e3, t: new Map() };
      subs.set(hid, s); byEnd.set(e, hid);
    } else setKeys(hid, s, e, p, a);
    s.t.set(tx, { x: now + o.ttl, h: 0, b: '', k: 0, r: 0, n: 0 });
    addIdx(tx, hid); watched.add(tx);
    if (!known || seq !== blockSeq || scanning) unchecked.add(tx); else if (!meta.has(tx)) meta.set(tx, { chk: now, miss: 0 });
    dirty();
    send(200, { txs: list(s), ...(secret && { secret }) });
  }

  async function handle(req, res) {
    const org = req.headers.origin, okOrg = typeof org === 'string' && originOk(org);
    const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Cross-Origin-Resource-Policy': 'same-origin', Vary: 'Origin' };
    if (okOrg) head['Access-Control-Allow-Origin'] = org;
    const send = (code, obj, extra) => {
      if (res.headersSent) return;
      const b = obj == null || code === 204 ? '' : JSON.stringify(obj);
      res.writeHead(code, { ...head, ...extra, 'Content-Length': Buffer.byteLength(b) });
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
      if (!okOrg || !['GET', 'POST', 'DELETE'].includes(want)) return send(403, { error: 'origin' });
      return send(204, null, { 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600' });
    }
    if (p === '/v1/health') return m === 'GET' ? send(200, { ok: true }) : send(405, { error: 'method' });
    if (p === '/v1/key') return m === 'GET' ? send(200, { key: vk.publicKey }) : send(405, { error: 'method' });
    const one = /^\/v1\/sub\/([0-9a-f]{64})$/.exec(p);
    if (p !== '/v1/sub' && !one) return send(404, { error: 'not_found' });
    if (m !== 'GET' && !okOrg) return send(403, { error: 'origin' });  // lo que cambia algo, solo desde la web
    const hid = bearer(req), s = hid ? subs.get(hid) : null;
    if (p === '/v1/sub' && m === 'POST') return subscribe(req, send, key);
    if (p === '/v1/sub' && m === 'GET') return s ? send(200, { txs: [...s.t.keys()] }) : send(404, { error: 'not_found' });
    if (p === '/v1/sub' && m === 'DELETE') { if (s) removeSub(hid); return send(204); }   // 204 siempre: no dice si existía
    if (one && m === 'DELETE') {
      if (!s) return send(404, { error: 'not_found' });
      drop(hid, one[1]);
      const still = subs.get(hid);
      return send(200, { txs: still ? [...still.t.keys()] : [], gone: !still });
    }
    return send(405, { error: 'method' });
  }

  const server = http.createServer({ maxHeaderSize: 8192 }, (req, res) => {
    handle(req, res).catch(() => { try { if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end('{"error":"internal"}'); } } catch { /* ya cerrada */ } });
  });
  server.headersTimeout = 10e3; server.requestTimeout = 15e3; server.keepAliveTimeout = 5e3; server.maxRequestsPerSocket = 200;
  server.on('clientError', (err, sock) => { sock.destroy(); });

  if (o.auto !== false) {
    timer = setInterval(tick, o.tick);
    hourly = setInterval(() => {
      const { pushOk, pushGone, pushFail, nodeErr } = stats;
      if (pushOk || pushGone || pushFail || nodeErr) log(`última hora: ${pushOk} avisos enviados, ${pushGone} suscripciones caducadas, ${pushFail} fallos, ${nodeErr} errores del nodo · ahora ${subs.size} suscripciones y ${idx.size} txs`);
      stats.pushOk = stats.pushGone = stats.pushFail = stats.nodeErr = 0;
    }, 3600e3);
    hourly.unref();
  }

  return {
    server,
    listen: (port = o.port, host = o.host) => new Promise((res, rej) => { server.once('error', rej); server.listen(port, host, () => { server.off('error', rej); res(server.address()); }); }),
    async close() {
      clearInterval(timer); clearInterval(hourly); clearTimeout(dirtyT);
      await new Promise(r => { server.close(() => r()); server.closeAllConnections?.(); });
      nodeAgent.destroy(); pushAgents['https:'].destroy(); pushAgents['http:'].destroy();
      await save();
    },
    tick, poll, flush, expire, clean, checkUnchecked, save,
    publicKey: vk.publicKey,
    stats: () => ({ ...stats, subs: subs.size, txids: idx.size, watched: watched.size, queue: queue.size, held: held.size, unchecked: unchecked.size, best: best.map(b => b.h) }),
  };
}

// ---------- claves VAPID en disco ----------
// vapid.json en el directorio de estado, 0600. Si se pierde, los navegadores tienen que volver a activar
// el aviso (las suscripciones van atadas a la clave pública).
export function vapidFile(dir) {
  const f = path.join(dir, 'vapid.json');
  try {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    loadVapid(j);
    return { keys: { publicKey: j.publicKey, privateKey: j.privateKey }, created: false };
  } catch (e) {
    if (e.code !== 'ENOENT') throw new Error(`${f} existe pero no vale (${e.message}): bórralo o restáuralo`);
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const keys = genVapid(), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ ...keys, created: new Date().toISOString() }) + '\n', { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, f);
  return { keys, created: true };
}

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
    devLocal: env.DEV_LOCALHOST === '1',
    maxSubs: int('MAX_SUBS', DEFAULTS.maxSubs, 1, 100000),
    maxTxids: int('MAX_TXIDS', DEFAULTS.maxTxids, 1, 200000),
    ttl: int('TTL_HOURS', 72, 1, 72) * 3600e3,
    ipHeader: env.IP_HEADER === undefined ? DEFAULTS.ipHeader : env.IP_HEADER.toLowerCase(),
  };
}

async function main(args) {
  const say = m => process.stdout.write(`${m}\n`);
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 18) { say('Hace falta Node 18 o más reciente.'); process.exit(1); }
  let cfg;
  try { cfg = fromEnv(); } catch (e) { say(`Configuración: ${e.message}`); process.exit(1); }
  if (args[0] === 'keys') {
    const { keys, created } = vapidFile(cfg.stateDir);
    say(created ? `Claves VAPID nuevas en ${path.join(cfg.stateDir, 'vapid.json')} (0600).` : `Ya había claves VAPID en ${path.join(cfg.stateDir, 'vapid.json')}; no se tocan.`);
    say(`Clave pública: ${keys.publicKey}`);
    return;
  }
  if (args.length) { say('Uso: node server.mjs [keys]'); process.exit(2); }
  const { keys, created } = vapidFile(cfg.stateDir);
  if (created) say('No había claves VAPID: creadas en el directorio de estado (vapid.json, 0600).');
  const relay = createRelay({ ...cfg, vapid: keys, log: say });
  const addr = await relay.listen();
  const st = relay.stats();
  say(`relé de avisos en ${addr.address}:${addr.port} · ${st.subs} suscripciones, ${st.txids} txs · nodo ${new URL(cfg.mempool).host} · origen ${cfg.origins.join(', ')}${cfg.devLocal ? ' + localhost' : ''}`);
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
