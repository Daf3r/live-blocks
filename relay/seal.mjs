// Sobre sellado entre la app y el relé, con node:crypto (la otra mitad, con WebCrypto, está en
// src/seal.js de la web; las dos dan los mismos bytes: tests/relay-seal.test.mjs lo comprueba).
//
// Para qué: delante del relé está Cloudflare, que termina el TLS. Sin esto vería en claro el txid y
// la suscripción push. Con esto, quien esté en medio solo ve IP, hora y un tamaño que siempre es el
// mismo; ni siquiera qué operación es (todas van a POST /v1/op).
//
// Formato, versión 1 (todos los tamaños fijos):
//   petición  = 0x01 | kid (8) | epk (65) | iv (12) | AES-256-GCM(k_req, iv, pt, aad) (1536 + 16) = 1638 bytes
//   respuesta = iv (12) | AES-256-GCM(k_res, iv, pt, aad) (512 + 16)                              =  540 bytes
//   aad       = los 74 primeros bytes de la petición (versión, kid, epk)
//   pt        = longitud del JSON (2 bytes, big-endian) | JSON UTF-8 | ceros hasta el tamaño fijo
//   kid       = SHA-256(clave pública del relé)[0..8]; huella = SHA-256(…)[0..16] en hex
//   ikm       = ECDH P-256 (clave efímera de la app, clave fija del relé): la coordenada x, 32 bytes
//   k_req     = HKDF-SHA256(ikm, salt = epk | pub del relé, info = «live-blocks seal v1 req», 32)
//   k_res     = HKDF-SHA256(ikm, salt = epk | pub del relé, info = «live-blocks seal v1 res», 32)
// La app hace una clave efímera por petición (secreto hacia delante: con la clave del relé no se
// descifran peticiones grabadas… salvo que se robe la privada del relé, claro). Contra repeticiones,
// el JSON lleva t (segundos) y n (16 bytes al azar): el relé rechaza lo de fuera de ±120 s y lo ya visto.
import crypto from 'node:crypto';

export const VERSION = 1;
export const REQ_PT = 1536, RES_PT = 512, HEAD = 74, IV = 12, TAG = 16;
export const REQ_LEN = HEAD + IV + REQ_PT + TAG, RES_LEN = IV + RES_PT + TAG;
const INFO_REQ = Buffer.from('live-blocks seal v1 req'), INFO_RES = Buffer.from('live-blocks seal v1 res');
const b64 = s => (typeof s === 'string' && /^[A-Za-z0-9_-]+$/.test(s) ? Buffer.from(s, 'base64url') : null);

export const kidOf = pub => crypto.createHash('sha256').update(pub).digest().subarray(0, 8);
// La huella que se enseña y se compara (README, ajuste «Tu propio relé»): 128 bits en hex.
export const fingerprint = pub => crypto.createHash('sha256').update(typeof pub === 'string' ? b64(pub) || Buffer.alloc(0) : pub).digest('hex').slice(0, 32);
export const showFp = fp => fp.match(/.{4}/g).join(' ');

export function genSeal() {
  const e = crypto.createECDH('prime256v1');
  e.generateKeys();
  // getPrivateKey() quita los ceros de la izquierda: 1 de cada 256 claves saldría con 31 bytes y sealKey la rechazaría
  const d = e.getPrivateKey(), priv = d.length < 32 ? Buffer.concat([Buffer.alloc(32 - d.length), d]) : d;
  return { pub: e.getPublicKey().toString('base64url'), priv: priv.toString('base64url') };
}
// { pub, priv } en base64url → lo que usa el relé. Comprueba que la pareja casa.
export function sealKey({ pub, priv } = {}) {
  const P = b64(pub), d = b64(priv);
  if (!P || P.length !== 65 || P[0] !== 4 || !d || d.length !== 32) throw new Error('clave de sellado mal formada');
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(d);
  if (!ecdh.getPublicKey().equals(P)) throw new Error('la clave de sellado pública no casa con la privada');
  return { pub: P, pubText: pub, ecdh, kid: kidOf(P), fp: fingerprint(P) };
}
export function keyring(list) {
  const ring = new Map();
  for (const k of list) { const s = sealKey(k); ring.set(s.kid.toString('hex'), s); }
  if (!ring.size) throw new Error('hace falta al menos una clave de sellado');
  return ring;
}

export function pad(obj, size) {
  const j = Buffer.from(JSON.stringify(obj), 'utf8');
  if (j.length > size - 2) throw Object.assign(new Error('mensaje demasiado largo'), { code: 'BIG' });
  const out = Buffer.alloc(size);
  out.writeUInt16BE(j.length, 0);
  j.copy(out, 2);
  return out;
}
export function unpad(buf) {
  const n = buf.readUInt16BE(0);
  if (n < 2 || n > buf.length - 2) throw Object.assign(new Error('relleno raro'), { code: 'PAD' });
  for (let i = 2 + n; i < buf.length; i++) if (buf[i] !== 0) throw Object.assign(new Error('relleno raro'), { code: 'PAD' });
  const j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(2, 2 + n)));
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw Object.assign(new Error('no es un objeto'), { code: 'PAD' });
  return j;
}
function keys(ikm, epk, pub) {
  const salt = Buffer.concat([epk, pub]);
  return { req: Buffer.from(crypto.hkdfSync('sha256', ikm, salt, INFO_REQ, 32)), res: Buffer.from(crypto.hkdfSync('sha256', ikm, salt, INFO_RES, 32)) };
}
function gcm(key, iv, data, aad) {
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad);
  return Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
}
function ungcm(key, iv, data, aad) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(aad);
  d.setAuthTag(data.subarray(data.length - TAG));
  return Buffer.concat([d.update(data.subarray(0, data.length - TAG)), d.final()]);
}
const fail = (code, m) => Object.assign(new Error(m), { code });

// El relé abre una petición. ring: keyring(). Devuelve { msg, reply(obj) → Buffer de RES_LEN bytes }.
// Errores (e.code): SIZE, VERSION, KID (no es ninguna de mis claves), POINT, AUTH (manipulada), PAD.
export function openRequest(body, ring, { iv: fixedIv } = {}) {
  if (!Buffer.isBuffer(body) || body.length !== REQ_LEN) throw fail('SIZE', 'tamaño de sobre incorrecto');
  if (body[0] !== VERSION) throw fail('VERSION', 'versión de sobre desconocida');
  const k = ring.get(body.subarray(1, 9).toString('hex'));
  if (!k) throw fail('KID', 'sobre para otra clave');
  const epk = body.subarray(9, HEAD), aad = body.subarray(0, HEAD);
  let ikm;
  try { ikm = k.ecdh.computeSecret(epk); } catch { throw fail('POINT', 'clave efímera no válida'); }
  const { req, res } = keys(ikm, epk, k.pub);
  let pt;
  try { pt = ungcm(req, body.subarray(HEAD, HEAD + IV), body.subarray(HEAD + IV), aad); } catch { throw fail('AUTH', 'sobre manipulado o de otra clave'); }
  let msg;
  try { msg = unpad(pt); } catch { throw fail('PAD', 'contenido raro'); }
  const reply = obj => { const iv = fixedIv || crypto.randomBytes(IV); return Buffer.concat([iv, gcm(res, iv, pad(obj, RES_PT), aad)]); };
  return { msg, reply, kid: k.kid };
}

// El lado de la app, con node:crypto: para los tests y para quien quiera hablar con su relé desde la
// terminal. eph/iv fijos solo para los vectores de prueba.
export function sealRequest(pub, obj, { eph, iv } = {}) {
  const P = typeof pub === 'string' ? b64(pub) : pub;
  if (!P || P.length !== 65) throw new Error('clave del relé no válida');
  const e = crypto.createECDH('prime256v1');
  if (eph) e.setPrivateKey(eph); else e.generateKeys();
  const epk = e.getPublicKey(), ikm = e.computeSecret(P);
  const { req, res } = keys(ikm, epk, P);
  const head = Buffer.concat([Buffer.from([VERSION]), kidOf(P), epk]);
  const i = iv || crypto.randomBytes(IV);
  const body = Buffer.concat([head, i, gcm(req, i, pad(obj, REQ_PT), head)]);
  const open = buf => {
    if (!Buffer.isBuffer(buf) || buf.length !== RES_LEN) throw fail('SIZE', 'tamaño de respuesta incorrecto');
    let pt;
    try { pt = ungcm(res, buf.subarray(0, IV), buf.subarray(IV), head); } catch { throw fail('AUTH', 'respuesta manipulada o de otro relé'); }
    return unpad(pt);
  };
  return { body, open, ikm, keys: { req, res } };
}
