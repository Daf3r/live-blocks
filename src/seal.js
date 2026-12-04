// Sobre sellado hacia el servidor de avisos (relé), con WebCrypto. Es la mitad de la app del formato
// de relay/seal.mjs (allí está descrito byte a byte); las dos dan los mismos bytes.
// Para qué: Cloudflare, delante del relé, termina el TLS. Con el sobre, quien esté en medio solo ve
// IP, hora y un tamaño fijo: ni el txid, ni tu suscripción push, ni qué operación es.
// La clave del relé va FIJADA en el código (push.js): si alguien en medio la cambiara, la app se niega.
export const REQ_PT = 1536, RES_PT = 512, HEAD = 74, IV = 12, TAG = 16;
export const REQ_LEN = HEAD + IV + REQ_PT + TAG, RES_LEN = IV + RES_PT + TAG;
const te = new TextEncoder();
const INFO_REQ = te.encode('live-blocks seal v1 req'), INFO_RES = te.encode('live-blocks seal v1 res');
const cat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { out.set(x, i); i += x.length; } return out; };
const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');

export function b64uDec(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
export const b64uEnc = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Huella de una clave (128 bits en hex), como la imprime el relé: «a1b2 c3d4 …» al enseñarla.
export async function fingerprint(pub, subtle = globalThis.crypto.subtle) {
  return hex(new Uint8Array(await subtle.digest('SHA-256', pub))).slice(0, 32);
}
export const showFp = fp => (fp.match(/.{4}/g) || []).join(' ');
export const cleanFp = s => String(s || '').toLowerCase().replace(/[\s:-]/g, '');

export function pad(obj, size) {
  const j = te.encode(JSON.stringify(obj));
  if (j.length > size - 2) throw new Error('mensaje demasiado largo');
  const out = new Uint8Array(size);
  out[0] = j.length >> 8; out[1] = j.length & 255;
  out.set(j, 2);
  return out;
}
export function unpad(buf) {
  const n = (buf[0] << 8) | buf[1];
  if (n < 2 || n > buf.length - 2) throw new Error('relleno raro');
  for (let i = 2 + n; i < buf.length; i++) if (buf[i] !== 0) throw new Error('relleno raro');
  const j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(2, 2 + n)));
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('no es un objeto');
  return j;
}

// Sella obj para la clave pub (65 bytes). Devuelve { body, open(bytes) → objeto }: open falla si la
// respuesta no viene de quien tiene la privada de pub, o si alguien la tocó por el camino.
// eph e iv fijos solo en los vectores de prueba.
export async function seal(pub, obj, { subtle = globalThis.crypto.subtle, random = n => globalThis.crypto.getRandomValues(new Uint8Array(n)), eph, iv } = {}) {
  if (!(pub instanceof Uint8Array) || pub.length !== 65 || pub[0] !== 4) throw new Error('clave del relé no válida');
  const relay = await subtle.importKey('raw', pub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const pair = eph || await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const epk = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const ikm = await subtle.deriveBits({ name: 'ECDH', public: relay }, pair.privateKey, 256);
  const hk = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
  const salt = cat(epk, pub);
  const kReq = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: INFO_REQ }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const kRes = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: INFO_RES }, hk, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const kid = new Uint8Array(await subtle.digest('SHA-256', pub)).subarray(0, 8);
  const head = cat(new Uint8Array([1]), kid, epk);
  const i = iv || random(IV);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: i, additionalData: head, tagLength: 128 }, kReq, pad(obj, REQ_PT)));
  const body = cat(head, i, ct);
  async function open(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (b.length !== RES_LEN) throw new Error('respuesta de tamaño raro');
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, IV), additionalData: head, tagLength: 128 }, kRes, b.subarray(IV));
    return unpad(new Uint8Array(pt));
  }
  return { body, open };
}
