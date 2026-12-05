// Carteras (xpub), lo criptográfico: leer una clave pública extendida (BIP 32: xpub, ypub, zpub) o un
// descriptor sencillo (BIP 380/381/382/386/389: pkh, wpkh, sh(wpkh), tr con BIP 86) y derivar sus
// direcciones. Todo en el navegador y sin dependencias: secp256k1 con BigInt, HMAC-SHA512 y SHA-256 con
// SubtleCrypto y RIPEMD-160 aquí mismo. Solo derivación pública (CKDpub, sin endurecer): con una xpub no
// se puede gastar nada ni derivar caminos endurecidos. Ni la clave ni lo derivado salen de aquí: quien
// lo usa (wallets.js) pregunta al servidor principal por cada dirección, una a una. Este módulo solo se
// descarga si «Carteras (xpub)» está encendido. Puro: sin DOM ni red (tests/xpub.test.mjs, con los
// vectores oficiales de BIP 32, 49, 84, 86, 380, 382 y 389 y RIPEMD-160 contra el de Node).
import { decode58, encodeAddress, secretIn } from './addr.js';

// ---------- secp256k1 ----------
const P = 2n ** 256n - 2n ** 32n - 977n;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];
const md = a => { a %= P; return a < 0n ? a + P : a; };
function inv(a) {                                   // inverso módulo P (Euclides extendido)
  let r0 = md(a), r1 = P, s0 = 1n, s1 = 0n;
  while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
  return md(s0);
}
function pow(b, e) { let r = 1n; b = md(b); while (e > 0n) { if (e & 1n) r = r * b % P; b = b * b % P; e >>= 1n; } return r; }
// Puntos en coordenadas jacobianas [X, Y, Z] (Z = 0: el infinito) y afines [x, y] (null: el infinito)
const INF = () => [0n, 1n, 0n];
function dbl([X, Y, Z]) {
  if (!Z || !Y) return INF();
  const YY = Y * Y % P, S = 4n * X % P * YY % P, M = 3n * X % P * X % P, X3 = md(M * M - 2n * S);
  return [X3, md(M * (S - X3) - 8n * YY % P * YY), 2n * Y % P * Z % P];
}
function addA(p, [x2, y2]) {                        // jacobiano + afín
  const [X1, Y1, Z1] = p;
  if (!Z1) return [x2, y2, 1n];
  const Z1Z1 = Z1 * Z1 % P, H = md(x2 * Z1Z1 - X1), r = md(y2 * Z1 % P * Z1Z1 - Y1);
  if (!H) return r ? INF() : dbl(p);
  const HH = H * H % P, HHH = H * HH % P, V = X1 * HH % P, X3 = md(r * r - HHH - 2n * V);
  return [X3, md(r * (V - X3) - Y1 * HHH), Z1 * H % P];
}
function affine([X, Y, Z]) { if (!Z) return null; const zi = inv(Z), z2 = zi * zi % P; return [X * z2 % P, Y * z2 % P * zi % P]; }
// k·G con una tabla fija (ventanas de 4 bits: 64 × 15 puntos, ~50 ms la primera vez y ya está)
let TABLE = null;
function table() {
  if (TABLE) return TABLE;
  const t = [];
  let B = G;
  for (let j = 0; j < 64; j++) {
    const row = [null, B];
    let acc = [B[0], B[1], 1n];
    for (let d = 2; d < 16; d++) { acc = addA(acc, B); row.push(affine(acc)); }
    t.push(row);
    B = affine(addA(acc, B));
  }
  return (TABLE = t);
}
function mulG(k) {
  const t = table();
  let R = INF();
  for (let j = 0; j < 64; j++) { const d = Number((k >> BigInt(4 * j)) & 15n); if (d) R = addA(R, t[j][d]); }
  return R;
}
function lift(x, odd) {                              // de x (y la paridad de y) al punto; null si no está en la curva
  if (x >= P) return null;
  const y2 = md(x * x % P * x + 7n), y = pow(y2, (P + 1n) / 4n);
  if (y * y % P !== y2) return null;
  return [x, (y & 1n) === (odd ? 1n : 0n) ? y : P - y];
}
const big = b => { let n = 0n; for (const x of b) n = (n << 8n) | BigInt(x); return n; };
const be32 = n => { const o = new Uint8Array(32); for (let i = 31; i >= 0; i--) { o[i] = Number(n & 255n); n >>= 8n; } return o; };
const serP = ([x, y]) => Uint8Array.from([y & 1n ? 3 : 2, ...be32(x)]);
export const hex = b => Array.from(b, v => v.toString(16).padStart(2, '0')).join('');

// ---------- hashes ----------
const subtle = globalThis.crypto?.subtle;
export const canDerive = !!subtle;                   // SubtleCrypto solo existe en https (o localhost)
const sha256 = async b => new Uint8Array(await subtle.digest('SHA-256', b));
const RL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 7, 4, 13, 1, 10, 6, 15, 3, 12, 0, 9, 5, 2, 14, 11, 8, 3, 10, 14, 4, 9, 15, 8, 1, 2, 7, 0, 6, 13, 11, 5, 12,
  1, 9, 11, 10, 0, 8, 12, 4, 13, 3, 7, 15, 14, 5, 6, 2, 4, 0, 5, 9, 7, 12, 2, 10, 14, 1, 3, 8, 11, 6, 15, 13];
const RR = [5, 14, 7, 0, 9, 2, 11, 4, 13, 6, 15, 8, 1, 10, 3, 12, 6, 11, 3, 7, 0, 13, 5, 10, 14, 15, 8, 12, 4, 9, 1, 2, 15, 5, 1, 3, 7, 14, 6, 9, 11, 8, 12, 2, 10, 0, 4, 13,
  8, 6, 4, 1, 3, 11, 15, 0, 5, 12, 2, 13, 9, 7, 10, 14, 12, 15, 10, 4, 1, 5, 8, 7, 6, 2, 13, 14, 0, 3, 9, 11];
const SL = [11, 14, 15, 12, 5, 8, 7, 9, 11, 13, 14, 15, 6, 7, 9, 8, 7, 6, 8, 13, 11, 9, 7, 15, 7, 12, 15, 9, 11, 7, 13, 12, 11, 13, 6, 7, 14, 9, 13, 15, 14, 8, 13, 6, 5, 12, 7, 5,
  11, 12, 14, 15, 14, 15, 9, 8, 9, 14, 5, 6, 8, 6, 5, 12, 9, 15, 5, 11, 6, 8, 13, 12, 5, 12, 13, 14, 11, 8, 5, 6];
const SR = [8, 9, 9, 11, 13, 15, 15, 5, 7, 7, 8, 11, 14, 14, 12, 6, 9, 13, 15, 7, 12, 8, 9, 11, 7, 7, 12, 7, 6, 15, 13, 11, 9, 7, 15, 11, 8, 6, 6, 14, 12, 13, 5, 14, 13, 13, 7, 5,
  15, 5, 8, 11, 14, 14, 6, 14, 6, 9, 12, 9, 12, 5, 15, 8, 8, 5, 12, 9, 12, 5, 14, 6, 8, 13, 6, 5, 15, 13, 11, 11];
const KL = [0, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xa953fd4e], KR = [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0x7a6d76e9, 0];
const rotl = (x, n) => (x << n) | (x >>> (32 - n));
const fr = (j, x, y, z) => (j < 16 ? x ^ y ^ z : j < 32 ? (x & y) | (~x & z) : j < 48 ? (x | ~y) ^ z : j < 64 ? (x & z) | (y & ~z) : x ^ (y | ~z));
// RIPEMD-160 (Dobbertin, Bosselaers y Preneel, 1996)
export function ripemd160(msg) {
  const len = msg.length, n = ((len + 8) >> 6) + 1, b = new Uint8Array(n * 64), dv = new DataView(b.buffer);
  b.set(msg); b[len] = 0x80;
  dv.setUint32(n * 64 - 8, (len * 8) >>> 0, true); dv.setUint32(n * 64 - 4, Math.floor(len / 2 ** 29), true);
  let h0 = 0x67452301, h1 = 0xefcdab89 | 0, h2 = 0x98badcfe | 0, h3 = 0x10325476, h4 = 0xc3d2e1f0 | 0;
  const X = new Int32Array(16);
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 16; i++) X[i] = dv.getInt32(o + i * 4, true);
    let al = h0, bl = h1, cl = h2, dl = h3, el = h4, ar = h0, br = h1, cr = h2, dr = h3, er = h4;
    for (let j = 0; j < 80; j++) {
      let t = (rotl((al + fr(j, bl, cl, dl) + X[RL[j]] + KL[j >> 4]) | 0, SL[j]) + el) | 0;
      al = el; el = dl; dl = rotl(cl, 10); cl = bl; bl = t;
      t = (rotl((ar + fr(79 - j, br, cr, dr) + X[RR[j]] + KR[j >> 4]) | 0, SR[j]) + er) | 0;
      ar = er; er = dr; dr = rotl(cr, 10); cr = br; br = t;
    }
    const t = (h1 + cl + dr) | 0; h1 = (h2 + dl + er) | 0; h2 = (h3 + el + ar) | 0; h3 = (h4 + al + br) | 0; h4 = (h0 + bl + cr) | 0; h0 = t;
  }
  const out = new Uint8Array(20), ov = new DataView(out.buffer);
  [h0, h1, h2, h3, h4].forEach((h, i) => ov.setInt32(i * 4, h, true));
  return out;
}
export const hash160 = async b => ripemd160(await sha256(b));
const tags = new Map();
async function tagged(tag, msg) {                    // BIP 340: SHA256(SHA256(tag) ‖ SHA256(tag) ‖ msg)
  let t = tags.get(tag);
  if (!t) tags.set(tag, t = await sha256(new TextEncoder().encode(tag)));
  return sha256(Uint8Array.from([...t, ...t, ...msg]));
}

// ---------- claves extendidas (BIP 32 y SLIP 132) ----------
// versión → [prefijo, red, clase]: 'pub' se puede seguir; 'multi' es de multifirma; 'prv' es privada
const VERS = {
  '0488b21e': ['xpub', 'main', 'pub'], '049d7cb2': ['ypub', 'main', 'pub'], '04b24746': ['zpub', 'main', 'pub'], '0295b43f': ['Ypub', 'main', 'multi'], '02aa7ed3': ['Zpub', 'main', 'multi'],
  '043587cf': ['tpub', 'test', 'pub'], '044a5262': ['upub', 'test', 'pub'], '045f1cf6': ['vpub', 'test', 'pub'], '024289ef': ['Upub', 'test', 'multi'], '02575483': ['Vpub', 'test', 'multi'],
  '0488ade4': ['xprv', 'main', 'prv'], '049d7878': ['yprv', 'main', 'prv'], '04b2430c': ['zprv', 'main', 'prv'], '0295b005': ['Yprv', 'main', 'prv'], '02aa7a99': ['Zprv', 'main', 'prv'],
  '04358394': ['tprv', 'test', 'prv'], '044a4e28': ['uprv', 'test', 'prv'], '045f18bc': ['vprv', 'test', 'prv'], '024285b5': ['Uprv', 'test', 'prv'], '02575048': ['Vprv', 'test', 'prv'],
};
// Una clave extendida en base58check → { ok: true, prefix, depth, fp (huella del padre, hex), child,
// chain (32 bytes), pub (33 bytes), pt } o { ok: false, why }: 'checksum' | 'format' | 'xprv' | 'network'
// | 'multisig' | 'key' (la clave no es un punto de la curva). test: admite las de testnet (solo los tests).
export function decodeExt(s, { test = false } = {}) {
  if (typeof s !== 'string' || s.length < 100 || s.length > 120) return { ok: false, why: 'format' };
  const d = decode58(s);
  if (!d.ok) return { ok: false, why: d.why === 'checksum' ? 'checksum' : 'format' };
  const b = d.body;
  if (b.length !== 78) return { ok: false, why: 'format' };
  const v = VERS[hex(b.subarray(0, 4))];
  if (!v) return { ok: false, why: 'format' };
  if (v[2] === 'prv' || b[45] === 0) return { ok: false, why: 'xprv' };     // privada, o una privada con versión de pública
  if (v[1] === 'test' && !test) return { ok: false, why: 'network' };
  if (v[2] === 'multi') return { ok: false, why: 'multisig' };
  const depth = b[4], fp = hex(b.subarray(5, 9)), child = new DataView(b.buffer, b.byteOffset).getUint32(9);
  if (depth === 0 && (fp !== '00000000' || child !== 0)) return { ok: false, why: 'format' };
  if (b[45] !== 2 && b[45] !== 3) return { ok: false, why: 'key' };
  const pt = lift(big(b.subarray(46, 78)), b[45] === 3);
  if (!pt) return { ok: false, why: 'key' };
  return { ok: true, prefix: v[0], depth, fp, child, chain: b.slice(13, 45), pub: b.slice(45, 78), pt };
}

// ---------- derivación pública (CKDpub) ----------
// Un nodo es { pt, chain }. null si el índice no vale (BIP 32: casi imposible, 1 entre 2^127; se salta).
export async function ckd(node, i) {
  if (!Number.isInteger(i) || i < 0 || i >= 2 ** 31) return null;     // solo sin endurecer
  node.hk ||= await subtle.importKey('raw', node.chain, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const data = new Uint8Array(37);
  data.set(serP(node.pt)); new DataView(data.buffer).setUint32(33, i);
  const I = new Uint8Array(await subtle.sign('HMAC', node.hk, data)), il = big(I.subarray(0, 32));
  if (il >= N) return null;
  const pt = affine(addA(mulG(il), node.pt));
  return pt ? { pt, chain: I.slice(32) } : null;
}
export async function derivePath(node, path) {
  let n = { pt: node.pt, chain: node.chain };
  for (const i of path) { n = await ckd(n, i); if (!n) return null; }
  return n;
}
export const pubOf = node => serP(node.pt);
// La dirección de una clave pública según el tipo. '' si no se puede (BIP 341: casi imposible).
export async function addressFor(pt, type) {
  const pub = serP(pt);
  if (type === 'p2pkh') return encodeAddress('p2pkh', await hash160(pub));
  if (type === 'p2wpkh') return encodeAddress('p2wpkh', await hash160(pub));
  if (type === 'p2sh-p2wpkh') return encodeAddress('p2sh', await hash160(Uint8Array.from([0, 20, ...await hash160(pub)])));
  if (type === 'p2tr') {                                              // BIP 86: solo la clave, sin árbol de scripts
    const p0 = pt[1] & 1n ? [pt[0], P - pt[1]] : pt;                  // la clave interna, con y par (BIP 340)
    const t = big(await tagged('TapTweak', be32(p0[0])));
    if (t >= N) return '';
    const q = affine(addA(mulG(t), p0));
    return q ? encodeAddress('p2tr', be32(q[0])) : '';
  }
  return '';
}
// Para recorrer una cartera: la dirección de la cadena c en el índice i ('' si ese índice no vale).
// Cada cadena se deriva una vez y cada dirección se recuerda (solo en memoria).
export function deriver(spec, type = spec.type) {
  const nodes = [], memo = spec.chains.map(() => new Map());
  return {
    async at(c, i) {
      const m = memo[c];
      if (!m) return '';
      if (m.has(i)) return m.get(i);
      nodes[c] ||= derivePath(spec.ext, spec.chains[c].path);
      const node = await nodes[c], kid = node && await ckd(node, i), a = kid ? await addressFor(kid.pt, type) : '';
      m.set(i, a);
      return a;
    },
  };
}

// ---------- descriptores (BIP 380) ----------
const INPUT = '0123456789()[],\'/*abcdefgh@:$%{}IJKLMNOPQRSTUVWXYZ&+-.;<=>?!^_|~ijklmnopqrstuvwxyzABCDEFGH`#"\\ ';
const CS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const GEN = [0xf5dee51989n, 0xa9fdca3312n, 0x1bab10e32dn, 0x3706b1677an, 0x644d626ffdn];
// La suma de control de 8 caracteres de un descriptor (lo que va tras «#»); null si lleva caracteres que no valen
export function descChecksum(s) {
  const sym = [], grp = [];
  for (const c of s) {
    const v = INPUT.indexOf(c);
    if (v < 0) return null;
    sym.push(v & 31); grp.push(v >> 5);
    if (grp.length === 3) { sym.push(grp[0] * 9 + grp[1] * 3 + grp[2]); grp.length = 0; }
  }
  if (grp.length === 1) sym.push(grp[0]); else if (grp.length === 2) sym.push(grp[0] * 3 + grp[1]);
  let chk = 1n;
  for (const v of [...sym, 0, 0, 0, 0, 0, 0, 0, 0]) {
    const top = chk >> 35n;
    chk = ((chk & 0x7ffffffffn) << 5n) ^ BigInt(v);
    for (let i = 0; i < 5; i++) if ((top >> BigInt(i)) & 1n) chk ^= GEN[i];
  }
  chk ^= 1n;
  return Array.from({ length: 8 }, (_, i) => CS[Number((chk >> BigInt(5 * (7 - i))) & 31n)]).join('');
}

// Lo que se admite. TIPO por el prefijo de una clave suelta: xpub → P2PKH, ypub → P2SH-P2WPKH, zpub →
// P2WPKH (una xpub suelta no dice su tipo: quien la añade puede elegir otro). El descriptor manda sobre el prefijo.
export const PREFIX_TYPE = { xpub: 'p2pkh', ypub: 'p2sh-p2wpkh', zpub: 'p2wpkh' };
export const TYPES = ['p2pkh', 'p2sh-p2wpkh', 'p2wpkh', 'p2tr'];
const WRAP = [['sh(wpkh(', '))', 'p2sh-p2wpkh'], ['wpkh(', ')', 'p2wpkh'], ['pkh(', ')', 'p2pkh'], ['tr(', ')', 'p2tr']];
const MAXI = 2 ** 31;
// Un paso de ruta: número (y si va endurecido)
function step(s) {
  const m = /^(\d{1,10})(h|')?$/.exec(s);
  if (!m || +m[1] >= MAXI) return null;
  return { i: +m[1], hard: !!m[2] };
}
// KEY de un descriptor (o una clave suelta, con o sin origen y ruta) → { ext, origin, chains } o { why }
function keyExpr(s, inDesc) {
  let origin = null, rest = s;
  const o = /^\[([0-9a-fA-F]{8})((?:\/\d{1,10}[h']?){0,20})\]/.exec(s);
  if (s.startsWith('[')) {
    if (!o) return { why: 'format' };
    const path = o[2].split('/').slice(1);
    if (path.some(p => !step(p))) return { why: 'format' };
    origin = { fp: o[1].toLowerCase(), path: path.map(p => p.replace("'", 'h')).join('/') };
    rest = s.slice(o[0].length);
  }
  const parts = rest.split('/'), k = parts[0];
  if (/^(0[23][0-9a-fA-F]{64}|04[0-9a-fA-F]{128}|[0-9a-fA-F]{64})$/.test(k)) return { why: 'single' };   // una sola clave: una sola dirección
  const ext = decodeExt(k);
  if (!ext.ok) return { why: ext.why === 'checksum' ? 'xpub-checksum' : ext.why === 'format' && /^[xyzYZtuvUV](pub|prv)/.test(k) ? 'xpub-bad' : ext.why };
  const steps = parts.slice(1);
  if (steps.length > 12) return { why: 'format' };
  let star = false, multi = null;
  const pre = [];
  for (let n = 0; n < steps.length; n++) {
    const p = steps[n];
    if (p === '*' || p === '*h' || p === "*'") {
      if (n !== steps.length - 1) return { why: 'format' };
      if (p !== '*') return { why: 'hardened' };
      star = true; continue;
    }
    const mp = /^<([^>]*)>$/.exec(p);
    if (mp) {
      const alt = mp[1].split(';').map(step);
      if (multi || alt.length < 2 || alt.some(a => !a)) return { why: 'format' };
      if (alt.some(a => a.hard)) return { why: 'hardened' };
      if (alt.length !== 2) return { why: 'multipath' };
      multi = { at: pre.length, alt: alt.map(a => a.i) };
      pre.push(null); continue;
    }
    const st = step(p);
    if (!st) return { why: 'format' };
    if (st.hard) return { why: 'hardened' };
    pre.push(st.i);
  }
  if (!steps.length && !inDesc) return { ext, origin, chains: [{ path: [0], role: 'recv' }, { path: [1], role: 'change' }] };   // como la exportan los monederos
  if (!star) return { why: 'single' };
  if (multi) {
    const path = alt => pre.map((x, n) => (n === multi.at ? alt : x));
    return { ext, origin, chains: [{ path: path(multi.alt[0]), role: 'recv' }, { path: path(multi.alt[1]), role: 'change' }] };
  }
  return { ext, origin, chains: [{ path: pre, role: pre.length && pre[pre.length - 1] === 1 ? 'change' : 'recv' }] };
}
// Un descriptor (una línea) → { type, ext, origin, chains } o { why }
function descriptor(s) {
  let body = s;
  const h = s.indexOf('#');
  if (h >= 0) {
    body = s.slice(0, h);
    if (descChecksum(body) !== s.slice(h + 1)) return { why: 'desc-checksum' };
  }
  const w = WRAP.find(([a, z]) => body.startsWith(a) && body.endsWith(z));
  if (!w) return { why: /^(sh\()?(wsh|multi|sortedmulti)\(/.test(body) ? 'multisig' : 'unsupported' };
  const inner = body.slice(w[0].length, -w[1].length);
  if (w[2] === 'p2tr' && inner.includes(',')) return { why: 'tree' };
  if (/[(),]/.test(inner)) return { why: /multi/.test(inner) ? 'multisig' : 'unsupported' };
  const k = keyExpr(inner, true);
  return k.why ? k : { ...k, type: w[2] };
}

// Lee lo que se pega: una clave suelta (xpub/ypub/zpub, quizá con [huella/ruta] delante y una ruta
// detrás) o uno o dos descriptores (recepción y cambio en dos líneas, como los da Bitcoin Core).
// → { ok: true, spec } o { ok: false, why }. spec = { kind: 'key' | 'desc', type, fixed (el tipo lo
// dice el descriptor o el prefijo; si no, se puede elegir), prefix, ext, origin, chains: [{ path, role }],
// text (lo que se guarda), xpub (la clave en base58), id (para no repetir la misma cartera) }.
// why: 'empty' | 'long' | 'xprv' | 'network' | 'multisig' | 'xpub-checksum' | 'xpub-bad' | 'key' | 'desc-checksum'
//    | 'hardened' | 'single' | 'tree' | 'multipath' | 'unsupported' | 'format'
export function parseKey(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, why: 'empty' };
  if (raw.length > 2000) return { ok: false, why: 'long' };
  if (secretIn(raw)) return { ok: false, why: 'xprv' };                 // una privada, aunque vaya dentro de un descriptor
  // dos descriptores pegados en una caja de una línea llegan juntos (sin el salto, o con un espacio): se separan
  const lines = raw.replace(/(#[0-9a-z]{8}|\))[^\S\n]*(?=(?:sh|wsh|pkh|wpkh|tr|multi|sortedmulti)\()/g, '$1\n')
    .split(/\r?\n/).map(l => l.replace(/[\s​-‍⁠﻿]+/g, '')).filter(Boolean);
  // una clave suelta copiada en varias líneas se junta; dos descriptores, no
  const isDesc = l => /^[a-z_]+\(/.test(l);
  const items = lines.some(isDesc) ? lines : [lines.join('')];
  if (items.length > 2) return { ok: false, why: 'format' };
  const got = [];
  for (const l of items) {
    const r = isDesc(l) ? descriptor(l) : keyExpr(l, false);
    if (r.why) return { ok: false, why: r.why };
    got.push({ ...r, kind: isDesc(l) ? 'desc' : 'key', text: l });
  }
  let g = got[0];
  if (got.length === 2) {                                                // recepción y cambio, por separado
    const [a, b] = got;
    if (a.kind !== 'desc' || b.kind !== 'desc' || a.type !== b.type || hex(a.ext.pub) !== hex(b.ext.pub) || hex(a.ext.chain) !== hex(b.ext.chain)
      || a.chains.length !== 1 || b.chains.length !== 1 || a.chains[0].path.join('/') === b.chains[0].path.join('/')) return { ok: false, why: 'format' };
    const [r, c] = a.chains[0].role === 'change' && b.chains[0].role !== 'change' ? [b, a] : [a, b];
    g = { ...r, chains: [{ ...r.chains[0], role: 'recv' }, { ...c.chains[0], role: 'change' }], text: r.text + '\n' + c.text };
  }
  const prefix = g.ext.prefix, type = g.kind === 'desc' ? g.type : PREFIX_TYPE[prefix];
  if (!type) return { ok: false, why: 'format' };
  const xpub = (g.text.match(/[xyzYZ]pub[1-9A-HJ-NP-Za-km-z]{100,115}/) || [''])[0];
  return { ok: true, spec: { kind: g.kind, type, fixed: g.kind === 'desc' || prefix !== 'xpub', prefix, ext: g.ext, origin: g.origin, chains: g.chains, text: g.text, xpub,
    id: `${hex(g.ext.pub)}${hex(g.ext.chain)}|${g.chains.map(c => c.path.join('/')).join(',')}` } };
}
// La clave abreviada para la lista: el principio (con su prefijo) y el final. Nunca entera.
export const shortKey = s => (typeof s === 'string' && s.length > 20 ? s.slice(0, 8) + '…' + s.slice(-6) : '');
