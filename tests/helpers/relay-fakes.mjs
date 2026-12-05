// Servicios FALSOS y locales para probar el relé sin tocar nada real: un nodo mempool mínimo (las 4
// rutas que usa el relé) y un servicio push que descifra lo que recibe con la clave privada del
// «navegador». Y op(): una operación sellada con el código de la web (src/seal.js). No es un test
// (vive fuera de tests/*.mjs); lo usan relay-life, relay-load y la prueba en el navegador.
import http from 'node:http';
import crypto from 'node:crypto';
import { webcrypto } from 'node:crypto';
import { b64u, decrypt, jwtVerify } from '../../relay/push.mjs';
import { seal } from '../../src/seal.js';

export const rid = () => crypto.randomBytes(32).toString('hex');
const listen = srv => new Promise(r => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const closeSrv = srv => new Promise(r => { srv.close(() => r()); srv.closeAllConnections?.(); });

// Nodo falso: una cadena en memoria. mine([txids]) añade un bloque; reorg(n, [[txids]…]) cambia los
// n últimos; mempool: txids sin confirmar que existen; down = true → responde 503.
export async function fakeNode({ height = 900000 } = {}) {
  const blocks = new Map(), chain = [], mempool = new Set();
  const hits = { tip: 0, block: 0, txids: 0, status: 0, other: 0 };
  const node = { blocks, chain, mempool, hits, down: false, slow: 0, brokenTxids: false };
  const add = (txids, prev) => {
    const hash = rid(), h = prev && blocks.has(prev) ? blocks.get(prev).h + 1 : height;
    const all = [rid(), ...txids];                                   // la coinbase, primero
    blocks.set(hash, { hash, h, prev, txids: all });
    for (const t of txids) mempool.delete(t);
    return hash;
  };
  const first = add([], null);
  blocks.get(first).prev = rid();                                    // su padre existe, pero este nodo no lo sirve
  chain.push(first);
  node.tip = () => blocks.get(chain[chain.length - 1]);
  node.mine = (txids = [], filler = 0) => { const extra = Array.from({ length: filler }, rid); chain.push(add([...txids, ...extra], chain[chain.length - 1])); return node.tip(); };
  node.reorg = (n, lists) => {
    const base = chain.length - n;
    for (const hash of chain.splice(base)) for (const t of blocks.get(hash).txids.slice(1)) mempool.add(t);
    for (const l of lists) chain.push(add(l, chain[chain.length - 1]));
    return node.tip();
  };
  node.where = tx => { for (const hash of chain) if (blocks.get(hash).txids.includes(tx)) return blocks.get(hash); return null; };
  node.total = () => Object.values(hits).reduce((a, b) => a + b, 0);
  const srv = http.createServer(async (req, res) => {
    if (node.slow) await new Promise(r => setTimeout(r, node.slow));
    if (node.down) { res.writeHead(503).end('down'); return; }
    const p = req.url;
    let m;
    const json = o => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/api/blocks/tip/hash') { hits.tip++; res.writeHead(200, { 'content-type': 'text/plain' }); res.end(node.tip().hash); return; }
    if ((m = /^\/api\/block\/([0-9a-f]{64})\/txids$/.exec(p))) {
      hits.txids++;
      const b = blocks.get(m[1]);
      if (!b) { res.writeHead(404).end('Block not found'); return; }
      res.writeHead(200, { 'content-type': 'application/json' });
      // a trozos, como llega de verdad (y partiendo txids entre trozos)
      const s = JSON.stringify(node.brokenTxids ? b.txids.slice(1) : b.txids);
      for (let i = 0; i < s.length; i += 1000) res.write(s.slice(i, i + 1000));
      res.end();
      return;
    }
    if ((m = /^\/api\/block\/([0-9a-f]{64})$/.exec(p))) {
      hits.block++;
      const b = blocks.get(m[1]);
      if (!b) { res.writeHead(404).end('Block not found'); return; }
      json({ id: b.hash, height: b.h, previousblockhash: b.prev, tx_count: b.txids.length, size: 1, weight: 4 });
      return;
    }
    if ((m = /^\/api\/tx\/([0-9a-f]{64})\/status$/.exec(p))) {
      hits.status++;
      const b = node.where(m[1]);
      if (b) json({ confirmed: true, block_height: b.h, block_hash: b.hash, block_time: 1 });
      else if (mempool.has(m[1])) json({ confirmed: false });
      else { res.writeHead(404, { 'content-type': 'text/plain' }).end('Transaction not found'); }
      return;
    }
    hits.other++;
    res.writeHead(404).end('?');
  });
  node.url = await listen(srv);
  node.close = () => closeSrv(srv);
  return node;
}

// Servicio push falso. Cada suscripción es /p/<id>; status(id, código, cabeceras) decide qué responde.
// got: lo recibido, ya descifrado con la clave del «navegador» y con el JWT VAPID comprobado.
export async function fakePush({ vapidKey } = {}) {
  const subs = new Map(), got = [], rules = new Map();
  let active = 0;
  const push = { got, rules, peak: 0, raw: 0 };
  // un «navegador»: claves P-256 y auth propias, como las da PushSubscription.toJSON()
  push.sub = (id = crypto.randomBytes(8).toString('hex')) => {
    const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
    const keys = { p256dh: b64u.enc(ua.getPublicKey()), auth: b64u.enc(crypto.randomBytes(16)) };
    subs.set(id, { priv: ua.getPrivateKey(), keys });
    return { id, endpoint: `${push.url}/p/${id}`, keys };
  };
  push.status = (id, code, headers = {}, text = '') => rules.set(id, { code, headers, text });
  const srv = http.createServer((req, res) => {
    push.raw++;
    active++; push.peak = Math.max(push.peak, active);
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const id = (/^\/p\/([\w-]+)$/.exec(req.url) || [])[1], s = subs.get(id), body = Buffer.concat(chunks);
      const entry = { id, headers: req.headers, size: body.length, method: req.method };
      try {
        const m = /^vapid t=([^,]+), k=(.+)$/.exec(req.headers.authorization || '');
        entry.jwt = m && (!vapidKey || m[2] === vapidKey) ? jwtVerify(m[1], m[2]) : null;
        entry.msg = s ? JSON.parse(decrypt(body, { uaPrivate: s.priv, uaPublic: s.keys.p256dh, auth: s.keys.auth }).toString()) : null;
      } catch (e) { entry.err = e.message; }
      got.push(entry);
      const r = rules.get(id) || { code: 201, headers: {} };
      setTimeout(() => { active--; res.writeHead(r.code, r.headers); res.end(r.text || ''); }, 2);
    });
  });
  push.url = await listen(srv);
  push.close = () => closeSrv(srv);
  return push;
}

// Petición HTTP mínima al relé (con el Origin y la IP de Cloudflare que se quieran).
export function call(base, method, path, { body, origin = 'https://live-blocks.polarzero.dev', ip, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const bin = Buffer.isBuffer(body) || body instanceof Uint8Array;
    const data = body === undefined ? null : bin ? Buffer.from(body) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const h = { ...(origin && { origin }), ...(ip && { 'cf-connecting-ip': ip }),
      ...(data && { 'content-type': bin ? 'application/octet-stream' : 'application/json', 'content-length': data.length }), ...headers };
    const req = http.request(base + path, { method, headers: h, agent: false }, res => {
      const c = [];
      res.on('data', x => c.push(x));
      res.on('end', () => { const raw = Buffer.concat(c), t = raw.toString(); let j = null; try { j = JSON.parse(t); } catch { /* vacío o binario */ } resolve({ status: res.statusCode, headers: res.headers, json: j, text: t, raw }); });
    });
    req.on('error', reject);
    req.end(data);
  });
}

// Una operación sellada, como la hace la app: con src/seal.js (WebCrypto, el código de la web) contra
// el relé (node:crypto). Devuelve la respuesta HTTP y, si vino sellada, lo de dentro en `in`.
export const nonce = () => crypto.randomBytes(16).toString('base64url');
const random = n => webcrypto.getRandomValues(new Uint8Array(n));
export async function op(base, sealPub, msg, { t, n, origin, ip, headers, tamper } = {}) {
  const inner = { v: 1, t: t ?? Math.floor(Date.now() / 1000), n: n ?? nonce(), ...msg };
  const { body, open } = await seal(new Uint8Array(Buffer.from(sealPub, 'base64url')), inner, { subtle: webcrypto.subtle, random });
  if (tamper) tamper(body);
  const r = await call(base, 'POST', '/v1/op', { body: Buffer.from(body), origin, ip, headers });
  r.sent = Buffer.from(body);
  if (r.status === 200) r.in = await open(new Uint8Array(r.raw));
  return r;
}
