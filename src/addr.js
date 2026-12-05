// Direcciones Bitcoin: leerlas y comprobarlas en el navegador, sin preguntar a nadie. Solo la red
// principal: P2PKH («1…») y P2SH («3…») en base58check, SegWit v0 en bech32 (BIP 173) y Taproot y las
// versiones siguientes en bech32m (BIP 350). Se comprueban la suma de control, el juego de caracteres,
// la versión y la longitud de cada tipo; una bech32 se guarda en minúsculas (vale en mayúsculas, no
// mezclada). También reconoce lo que se pega a menudo por error —un txid, una factura Lightning, una
// xpub, una clave privada, una dirección de testnet o de pagos silenciosos— para decir qué es.
// Puro: sin DOM ni red (tests/addr.test.mjs). Devuelve también el scriptPubKey, que es lo que de verdad
// identifica la dirección; psbt.js sabe hacer el camino de vuelta y el test comprueba la ida y la vuelta.
import { sha256js } from './verify.js';

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const CS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BECH32 = 1, BECH32M = 0x2bc830a3;
const hex = b => Array.from(b, v => v.toString(16).padStart(2, '0')).join('');

function polymod(values) {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) { const b = chk >>> 25; chk = ((chk & 0x1ffffff) << 5) ^ v; for (let i = 0; i < 5; i++) if ((b >>> i) & 1) chk ^= G[i]; }
  return chk >>> 0;
}
const expand = hrp => [...[...hrp].map(c => c.charCodeAt(0) >> 5), 0, ...[...hrp].map(c => c.charCodeAt(0) & 31)];
// de 5 a 8 bits, sin relleno de más (BIP 173): null si sobran 5 bits o más, o si lo que sobra no es cero
function from5(data) {
  let acc = 0, bits = 0;
  const out = [];
  for (const v of data) {
    acc = ((acc << 5) | v) & 0xfff; bits += 5;
    if (bits >= 8) { bits -= 8; out.push((acc >>> bits) & 255); }
  }
  return bits >= 5 || (acc & ((1 << bits) - 1)) ? null : out;
}

function bech32(s) {
  if (s.length > 90) return { ok: false, why: 'long' };
  const lower = s.toLowerCase();
  if (s !== lower && s !== s.toUpperCase()) return { ok: false, why: 'case' };
  const p = lower.lastIndexOf('1'), hrp = lower.slice(0, p), data = [];
  for (const c of lower.slice(p + 1)) { const v = CS.indexOf(c); if (v < 0) return { ok: false, why: 'chars' }; data.push(v); }
  if (data.length < 7) return { ok: false, why: 'format' };           // la versión y los 6 de la suma, como poco
  const c = polymod([...expand(hrp), ...data]);
  if (c !== BECH32 && c !== BECH32M) return { ok: false, why: 'checksum' };
  if (hrp !== 'bc') return { ok: false, why: hrp === 'tb' || hrp === 'bcrt' ? 'network' : 'format' };
  const v = data[0];
  if (v > 16) return { ok: false, why: 'version' };
  if ((v === 0) !== (c === BECH32)) return { ok: false, why: 'checksum' };   // v0 va con bech32; las demás, con bech32m (BIP 350)
  const prog = from5(data.slice(1, -6));
  if (!prog || prog.length < 2 || prog.length > 40 || (v === 0 && prog.length !== 20 && prog.length !== 32)) return { ok: false, why: 'program' };
  const ph = hex(prog);
  const script = (v ? (0x50 + v).toString(16) : '00') + prog.length.toString(16).padStart(2, '0') + ph;
  const type = v === 0 ? (prog.length === 20 ? 'p2wpkh' : 'p2wsh') : v === 1 && prog.length === 32 ? 'p2tr' : v === 1 && ph === '4e73' ? 'p2a' : 'witness';
  return { ok: true, addr: lower, type, v, script };
}

// Claves extendidas (BIP 32 y sus variantes): 78 bytes; los 33 de la clave empiezan por 0 si es privada
const EXT = new Set(['0488b21e', '0488ade4', '049d7cb2', '049d7878', '04b24746', '04b2430c', '0295b43f', '0295b005', '02aa7ed3', '02aa7a99',
  '043587cf', '04358394', '044a5262', '044a4e28', '045f1cf6', '045f18bc', '024289ef', '024285b5', '02575483', '02575048']);
function base58(s) {
  let n = 0n;
  for (const c of s) { const v = B58.indexOf(c); if (v < 0) return { ok: false, why: 'chars' }; n = n * 58n + BigInt(v); }
  const bytes = [];
  while (n > 0n) { bytes.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c !== '1') break; bytes.unshift(0); }
  if (bytes.length < 5) return { ok: false, why: 'format' };
  const body = Uint8Array.from(bytes.slice(0, -4)), sum = sha256js(sha256js(body));
  if (bytes.slice(-4).some((b, i) => b !== sum[i])) return { ok: false, why: 'checksum' };
  const ver = body[0];
  if (body.length === 21) {
    if (ver === 0x00) return { ok: true, addr: s, type: 'p2pkh', script: '76a914' + hex(body.subarray(1)) + '88ac' };
    if (ver === 0x05) return { ok: true, addr: s, type: 'p2sh', script: 'a914' + hex(body.subarray(1)) + '87' };
    return { ok: false, why: ver === 0x6f || ver === 0xc4 ? 'network' : 'format' };
  }
  // una clave privada en WIF (red principal 0x80, pruebas 0xef): sin comprimir, o comprimida (acaba en 01)
  if ((ver === 0x80 || ver === 0xef) && (body.length === 33 || (body.length === 34 && body[33] === 1))) return { ok: false, why: 'wif' };
  if (body.length === 78 && EXT.has(hex(body.subarray(0, 4)))) return { ok: false, why: body[45] === 0 ? 'xprv' : 'xpub' };
  return { ok: false, why: 'format' };
}

// Lee lo que alguien pega. Devuelve { ok: true, addr, type, script, v? } o { ok: false, why }:
// why = 'empty' | 'long' | 'chars' | 'case' | 'checksum' | 'network' | 'version' | 'program' | 'format'
//     | 'txid' | 'lightning' | 'xpub' | 'xprv' | 'wif' | 'sp'
// Admite un enlace bitcoin: (BIP 21: se queda con la dirección) y quita espacios y saltos de línea.
export function parseAddress(raw) {
  if (typeof raw !== 'string') return { ok: false, why: 'empty' };
  if (raw.length > 4000) return { ok: false, why: 'long' };
  let s = raw.replace(/[\s​-‍⁠﻿]+/g, '');
  if (/^bitcoin:/i.test(s)) s = s.slice(8).split('?')[0];
  if (!s) return { ok: false, why: 'empty' };
  if (/^(ln(bc|tb|bcrt|tbs)[0-9a-z]|lno1|lni1|lnr1|lnurl1)/i.test(s)) return { ok: false, why: 'lightning' };
  if (/^t?sp1/i.test(s)) return { ok: false, why: 'sp' };
  if (s.length > 120) return { ok: false, why: 'long' };
  if (/^[0-9a-f]{64}$/i.test(s)) return { ok: false, why: 'txid' };
  if (/^(bc|tb|bcrt)1/i.test(s)) return bech32(s);
  // base58: las de «1…» y «3…», y lo que no es una dirección pero se le parece (xpub, WIF, testnet).
  // Va antes que el resto para que una clave privada se reconozca siempre como tal.
  const r = s.length >= 25 && (/^[13]/.test(s) || /^[0-9A-Za-z]+$/.test(s)) ? base58(s) : null;
  if (r && (r.ok || !['chars', 'format'].includes(r.why))) return r;
  if (/^[a-z]{1,83}1[02-9ac-hj-np-z]{6,}$/i.test(s)) return bech32(s);   // bech32 de otra red o de otra moneda
  return r || { ok: false, why: 'format' };
}

// Lo que se enseña de cada tipo (en los dos idiomas se dice igual, salvo el ancla)
export function typeName(type, v) {
  return { p2pkh: 'Legacy (P2PKH)', p2sh: 'P2SH', p2wpkh: 'SegWit (P2WPKH)', p2wsh: 'SegWit (P2WSH)', p2tr: 'Taproot (P2TR)', p2a: 'P2A' }[type] || (type === 'witness' ? `SegWit v${v}` : '');
}
// Abreviada para una fila: el principio (con su prefijo) y el final, que es lo que se compara a ojo
export function shortAddr(a, narrow = false) {
  if (typeof a !== 'string') return '';
  const head = narrow ? 8 : 10, tail = narrow ? 5 : 6;
  return a.length <= head + tail + 1 ? a : a.slice(0, head) + '…' + a.slice(-tail);
}
// Para la ruta de la API: solo una dirección ya normalizada (letras y números) llega a una URL
export const pathSafe = a => typeof a === 'string' && /^[0-9a-zA-Z]{14,90}$/.test(a);
