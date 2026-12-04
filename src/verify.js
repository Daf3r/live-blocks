import { T } from './i18n.js';
// «No confíes, verifica»: comprobar un bloque en el navegador, con las cuentas de Bitcoin y sin
// fiarse de lo que el servidor dice de él. Módulo puro (sin DOM ni red): recibe el encabezado
// (80 bytes en hex) y la lista de txids, y hace las cuentas con crypto.subtle.
//   a) el doble SHA-256 del encabezado es el id del bloque;
//   b) ese hash no supera el objetivo que sale del campo «bits» (prueba de trabajo);
//   c) la raíz de Merkle recalculada con los txids es la del encabezado;
//   d) el encabezado apunta al bloque anterior que la página tiene cargado.
// Lo que NO hace: validar firmas, scripts, importes ni reglas de consenso. Eso es trabajo de un nodo.
const HEX = /^[0-9a-f]*$/;
export const hexToBytes = hex => {
  if (typeof hex !== 'string' || hex.length % 2 || !HEX.test(hex)) throw new Error(T`hex no válido`);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
};
export const bytesToHex = b => Array.from(b, v => v.toString(16).padStart(2, '0')).join('');
// los ids de Bitcoin se escriben con los bytes al revés de como se hashean
const flip = b => Uint8Array.from(b).reverse();
// SHA-256 escrito aquí (FIPS 180-4), para cuando el navegador no ofrece crypto.subtle: una copia de
// la página servida por http:// en tu red local no es «contexto seguro» y se queda sin él.
const K = new Uint32Array(64);
{ let n = 0; for (let c = 2; n < 64; c++) { let prime = true; for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; } if (prime) K[n++] = (Math.cbrt(c) % 1) * 2 ** 32; } }
export function sha256js(msg) {
  const h = Uint32Array.of(0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19);
  const len = msg.length, pad = new Uint8Array(((len + 9 + 63) >> 6) << 6), dv = new DataView(pad.buffer), w = new Uint32Array(64);
  pad.set(msg); pad[len] = 0x80; dv.setUint32(pad.length - 8, Math.floor(len / 2 ** 29)); dv.setUint32(pad.length - 4, (len << 3) >>> 0);
  const r = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < pad.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) w[i] = (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (k + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
  }
  const out = new Uint8Array(32), ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i]);
  return out;
}
const subtle = globalThis.crypto?.subtle;
const sha = subtle ? async b => new Uint8Array(await subtle.digest('SHA-256', b)) : async b => sha256js(b);
export const usesSubtle = !!subtle;
export const sha256d = async b => sha(await sha(b));

// El encabezado, campo a campo (BIP de referencia: el formato de bloque de Bitcoin). null si no mide 80 bytes.
export function parseHeader(hex) {
  const h = typeof hex === 'string' ? hex.trim().toLowerCase() : '';
  if (h.length !== 160 || !HEX.test(h)) return null;
  const b = hexToBytes(h), dv = new DataView(b.buffer);
  return { bytes: b, version: dv.getInt32(0, true), prev: bytesToHex(flip(b.subarray(4, 36))), merkle: bytesToHex(flip(b.subarray(36, 68))),
    time: dv.getUint32(68, true), bits: dv.getUint32(72, true), nonce: dv.getUint32(76, true) };
}

// «bits» (formato compacto) → objetivo de 256 bits. null si es negativo, cero o no cabe.
export function bitsToTarget(bits) {
  if (!Number.isInteger(bits) || bits < 0 || bits > 0xffffffff) return null;
  const exp = Math.floor(bits / 2 ** 24), man = bits % 2 ** 24;
  if (man & 0x800000 || !man) return null;
  const t = exp <= 3 ? BigInt(man) >> BigInt(8 * (3 - exp)) : BigInt(man) << BigInt(8 * (exp - 3));
  return t > 0n && t < (1n << 256n) ? t : null;
}

// Raíz de Merkle de una lista de txids (hex, como se muestran). Con un número impar de nodos en un
// nivel, el último se empareja consigo mismo. onStep(hechos, total) avisa cada pocos cientos de
// hashes y, de paso, deja respirar a la página.
export async function merkleRoot(txids, onStep) {
  if (!Array.isArray(txids) || !txids.length) throw new Error(T`sin txids`);
  let level = txids.map(id => { if (typeof id !== 'string' || id.length !== 64) throw new Error(T`txid no válido`); return flip(hexToBytes(id)); });
  const total = Math.max(1, level.length - 1);
  let done = 0;
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      const pair = new Uint8Array(64);
      pair.set(level[i]); pair.set(level[i + 1] || level[i], 32);
      next.push(await sha256d(pair));
      if (++done % 256 === 0 && onStep) { onStep(Math.min(done, total), total); await new Promise(r => setTimeout(r)); }
    }
    level = next;
  }
  return bytesToHex(flip(level[0]));
}

// Las cuatro comprobaciones. Cada una: true (pasa), false (falla) o null (no se pudo hacer; `why` dice por qué).
//   id: el id del bloque que se mira · header: hex o null · txids: lista o null
//   prevId: el id del bloque anterior que la página tiene cargado (o null) · isGenesis: no tiene anterior
export async function verifyBlock({ id, header, txids, prevId = null, isGenesis = false, onStep }) {
  const out = { hash: { ok: null }, pow: { ok: null }, merkle: { ok: null }, prev: { ok: null } };
  const h = parseHeader(header);
  if (!h) {
    const why = header == null ? T`sin encabezado` : T`encabezado no válido`;
    for (const k in out) out[k].why = why;
    return out;
  }
  const hash = bytesToHex(flip(await sha256d(h.bytes)));
  out.hash = { ok: hash === id, got: hash };
  // Si el encabezado no es el de este bloque, lo demás no diría nada de él (un encabezado ajeno
  // puede tener su prueba de trabajo en regla): se deja sin comprobar.
  if (!out.hash.ok) { for (const k of ['pow', 'merkle', 'prev']) out[k].why = 'encabezado ajeno'; return out; }
  const target = bitsToTarget(h.bits);
  out.pow = target == null ? { ok: false, why: T`bits no válidos` } : { ok: BigInt('0x' + hash) <= target, zeros: hash.length - hash.replace(/^0+/, '').length };
  if (Array.isArray(txids) && txids.length) {
    try { const root = await merkleRoot(txids, onStep); out.merkle = { ok: root === h.merkle, n: txids.length }; }
    catch { out.merkle = { ok: false, why: T`lista de txs no válida`, n: txids.length }; }
  } else out.merkle.why = T`sin lista de txs`;
  if (isGenesis) out.prev = { ok: /^0{64}$/.test(h.prev), genesis: true };
  else if (prevId) out.prev = { ok: h.prev === prevId };
  else out.prev = { ok: null, why: T`anterior no cargado`, prev: h.prev };
  return out;
}
