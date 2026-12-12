// Web Push sin dependencias: cifrado del mensaje (RFC 8291, «aes128gcm» de RFC 8188) y
// autenticación del relé ante el servicio push (VAPID, RFC 8292: un JWT ES256). Todo con node:crypto,
// puro y sin red: aquí no se envía nada, solo se calcula. Funciona en Node 18 o más reciente.
// Lo comprueban tests/relay-push.test.mjs con los vectores del Apéndice A de RFC 8291 y el ejemplo
// de RFC 8292 §2.4.
import crypto from 'node:crypto';

export const b64u = {
  enc: buf => Buffer.from(buf).toString('base64url'),
  // admite el relleno «=» y espacios (los vectores del RFC vienen partidos en líneas)
  dec: s => Buffer.from(String(s).replace(/\s+/g, '').replace(/=+$/, ''), 'base64url'),
};
const B64U = /^[A-Za-z0-9_-]+$/;
// ¿Es base64url limpio que decodifica a `len` bytes? Devuelve los bytes o null.
export function bytesOf(s, len) {
  if (typeof s !== 'string') return null;
  const t = s.replace(/=+$/, '');
  if (!B64U.test(t) || t.length > Math.ceil(len * 4 / 3) + 1) return null;
  const b = Buffer.from(t, 'base64url');
  return b.length === len ? b : null;
}

// ---------- claves P-256 ----------
// Valida un punto público sin comprimir (65 bytes, 0x04‖x‖y) en la curva P-256. RFC 8291 §7: el
// receptor y el emisor DEBEN comprobarlo. computeSecret lanza si el punto no está en la curva.
const probe = crypto.createECDH('prime256v1');
probe.generateKeys();
export function validPoint(buf) {
  if (!Buffer.isBuffer(buf) || buf.length !== 65 || buf[0] !== 4) return false;
  try { probe.computeSecret(buf); return true; } catch { return false; }
}
const jwkPub = pub => ({ kty: 'EC', crv: 'P-256', x: b64u.enc(pub.subarray(1, 33)), y: b64u.enc(pub.subarray(33, 65)) });
export const publicKeyObject = pub => crypto.createPublicKey({ key: jwkPub(pub), format: 'jwk' });

// ---------- VAPID (RFC 8292) ----------
// Un par nuevo: { publicKey, privateKey } en base64url (65 y 32 bytes), el formato que entiende
// applicationServerKey en el navegador.
export function genVapid() {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const j = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([Buffer.from([4]), b64u.dec(j.x), b64u.dec(j.y)]);
  return { publicKey: b64u.enc(pub), privateKey: j.d };
}
// De { publicKey, privateKey } a lo que hace falta para firmar. Lanza si no son un par válido.
export function loadVapid({ publicKey, privateKey } = {}) {
  const pub = bytesOf(publicKey, 65), d = bytesOf(privateKey, 32);
  if (!pub || !d || !validPoint(pub)) throw new Error('claves VAPID no válidas');
  // Node 24 comprueba el par al importar el JWK. En versiones anteriores se verifica abajo.
  let key;
  try { key = crypto.createPrivateKey({ key: { ...jwkPub(pub), d: b64u.enc(d) }, format: 'jwk' }); }
  catch (err) {
    if (err.code !== 'ERR_CRYPTO_INVALID_JWK') throw err;
    throw new Error('la clave privada VAPID no corresponde a la pública', { cause: err });
  }
  const vk = { key, pub, publicKey: b64u.enc(pub) };
  if (!jwtVerify(jwtSign(vk, { aud: 'https://x.invalid', exp: 1 }), vk.publicKey)) throw new Error('la clave privada VAPID no corresponde a la pública');
  return vk;
}
const enc = o => b64u.enc(Buffer.from(JSON.stringify(o)));
export function jwtSign(vk, claims) {
  const data = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc(claims);
  const sig = crypto.sign('sha256', Buffer.from(data), { key: vk.key, dsaEncoding: 'ieee-p1363' });
  return data + '.' + b64u.enc(sig);
}
// Devuelve los claims si la firma ES256 es válida con esa clave pública (base64url); si no, null.
export function jwtVerify(token, publicKey) {
  try {
    const [h, b, s] = String(token).split('.');
    const head = JSON.parse(b64u.dec(h).toString());
    if (head.alg !== 'ES256' || !s) return null;
    const pub = bytesOf(publicKey, 65);
    if (!pub || !validPoint(pub)) return null;
    const ok = crypto.verify('sha256', Buffer.from(h + '.' + b), { key: publicKeyObject(pub), dsaEncoding: 'ieee-p1363' }, b64u.dec(s));
    return ok ? JSON.parse(b64u.dec(b).toString()) : null;
  } catch { return null; }
}
// La cabecera Authorization para un endpoint: «vapid t=<JWT>, k=<clave pública>».
// aud = el origen del servicio push; exp ≤ 24 h (aquí 12 h); sub = contacto (mailto: o https:).
export function vapidAuth(vk, endpoint, { sub, now = Date.now(), ttl = 12 * 3600 } = {}) {
  const aud = new URL(endpoint).origin;
  const claims = { aud, exp: Math.floor(now / 1000) + Math.min(ttl, 24 * 3600 - 60), ...(sub ? { sub } : {}) };
  return `vapid t=${jwtSign(vk, claims)}, k=${vk.publicKey}`;
}

// ---------- cifrado del mensaje (RFC 8291 + RFC 8188) ----------
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
const ONE = Buffer.from([1]);
// Las derivaciones de RFC 8291 §3.4 y RFC 8188 §2.2, con los valores intermedios a la vista (los tests
// los comparan con el Apéndice A). ecdh: secreto compartido · auth: secreto de autenticación (16 B)
// · uaPub / asPub: claves públicas del navegador y del relé (65 B) · salt: 16 B aleatorios.
export function derive({ ecdh, auth, uaPub, asPub, salt }) {
  const prkKey = hmac(auth, ecdh);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]);
  const ikm = hmac(prkKey, Buffer.concat([keyInfo, ONE]));
  const prk = hmac(salt, ikm);
  const cekInfo = Buffer.from('Content-Encoding: aes128gcm\0'), nonceInfo = Buffer.from('Content-Encoding: nonce\0');
  const cek = hmac(prk, Buffer.concat([cekInfo, ONE])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([nonceInfo, ONE])).subarray(0, 12);
  return { prkKey, keyInfo, ikm, prk, cekInfo, cek, nonceInfo, nonce };
}

// Cifra `plaintext` para una suscripción { p256dh, auth } (base64url, como las da el navegador).
// Un solo registro: contenido ‖ 0x02 ‖ ceros hasta `padTo` bytes (así todos los avisos miden lo mismo
// y el servicio push no deduce nada por el tamaño). asPrivate y salt solo se fijan en los tests.
// Devuelve el cuerpo del POST: salt(16) ‖ rs(4) ‖ idlen(1) ‖ clave pública efímera(65) ‖ cifrado.
export function encrypt(plaintext, { p256dh, auth }, { asPrivate, salt, rs = 4096, padTo = 0 } = {}) {
  const uaPub = bytesOf(p256dh, 65), authB = bytesOf(auth, 16);
  if (!uaPub || !validPoint(uaPub)) throw new Error('p256dh no válido');
  if (!authB) throw new Error('auth no válido');
  const msg = Buffer.from(plaintext);
  const s = salt ? Buffer.from(salt) : crypto.randomBytes(16);
  if (s.length !== 16) throw new Error('salt de 16 bytes');
  const as = crypto.createECDH('prime256v1');
  if (asPrivate) as.setPrivateKey(Buffer.from(asPrivate)); else as.generateKeys();
  const asPub = as.getPublicKey();
  const { cek, nonce } = derive({ ecdh: as.computeSecret(uaPub), auth: authB, uaPub, asPub, salt: s });
  const len = Math.max(msg.length + 1, padTo);
  if (len + 16 > rs) throw new Error('mensaje demasiado largo para un registro');
  const padded = Buffer.alloc(len);                    // ceros
  msg.copy(padded); padded[msg.length] = 2;            // delimitador del último registro
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ct = Buffer.concat([c.update(padded), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21);
  s.copy(head, 0); head.writeUInt32BE(rs, 16); head[20] = asPub.length;
  return Buffer.concat([head, asPub, ct]);
}

// Lo contrario (lo que hace el navegador). Sirve a los tests y al servicio push falso de las pruebas.
// uaPrivate: 32 B · uaPublic, auth: base64url. Devuelve el contenido sin relleno; lanza si no cuadra.
export function decrypt(body, { uaPrivate, uaPublic, auth }) {
  const b = Buffer.from(body);
  if (b.length < 21 + 65 + 17) throw new Error('corto');
  const salt = b.subarray(0, 16), rs = b.readUInt32BE(16), idlen = b[20];
  if (idlen !== 65 || rs < 18) throw new Error('cabecera');
  const asPub = b.subarray(21, 86), ct = b.subarray(86);
  if (ct.length > rs) throw new Error('más de un registro');
  const ua = crypto.createECDH('prime256v1'); ua.setPrivateKey(Buffer.from(uaPrivate));
  const uaPub = bytesOf(uaPublic, 65);
  const { cek, nonce } = derive({ ecdh: ua.computeSecret(asPub), auth: bytesOf(auth, 16), uaPub, asPub, salt });
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  let i = pt.length - 1;
  while (i >= 0 && pt[i] === 0) i--;
  if (i < 0 || pt[i] !== 2) throw new Error('relleno');
  return pt.subarray(0, i);
}

// El aviso de live-blocks: solo el txid y la altura del bloque. Ni nota, ni importe, ni nada más.
// Se rellena a 160 bytes: todos los avisos pesan igual (262 bytes cifrados por la red).
export const PAD = 160;
export function message(tx, h) {
  if (!/^[0-9a-f]{64}$/.test(tx) || !(Number.isInteger(h) && h > 0 && h < 1e8)) throw new Error('aviso no válido');
  return Buffer.from(JSON.stringify({ v: 1, tx, h }));
}
