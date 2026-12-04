// «Revisar mi tx antes de enviarla»: lee una PSBT (BIP 174 v0 o BIP 370 v2, en base64 o en hex) o una
// tx en hex y la deja con la misma forma que normFullTx (api.js), para que el análisis de privacidad
// la mire igual que una tx publicada. Módulo puro: sin DOM y sin red. Todo se lee con límites y se
// comprueba (claves repetidas, longitudes, campos obligatorios y prohibidos de cada versión, la tx
// previa contra su txid); ante cualquier cosa rara se para con un código de error, nunca a medias.
// Las direcciones salen del script (base58check, bech32 y bech32m), sin preguntar a nadie.
import { sha256js, bytesToHex } from './verify.js';
import { asm, hints } from './script.js';

export const LIMITS = { bytes: 4e6, ins: 3000, outs: 5000, items: 1000 };

// --- errores: un código corto; review.js lo pone en palabras
const fail = code => { const e = new Error(code); e.code = code; throw e; };

// --- texto → bytes (hex o base64; espacios y saltos de línea fuera)
export function decodeText(text) {
  if (typeof text !== 'string') return { error: 'empty' };
  const s = text.replace(/\s+/g, '');
  if (!s) return { error: 'empty' };
  if (s.length > LIMITS.bytes * 2) return { error: 'big' };
  if (/^[0-9a-fA-F]+$/.test(s) && s.length % 2 === 0) {
    const b = new Uint8Array(s.length / 2);
    for (let i = 0; i < b.length; i++) b[i] = parseInt(s.substr(i * 2, 2), 16);
    return { bytes: b, enc: 'hex' };
  }
  // empieza como una PSBT («psbt\xff» en base64 o hex) pero no cuadra: lo más probable es que esté cortada
  if (/^cHNidP8[A-Za-z0-9+/]*={0,2}$/.test(s) && s.length % 4 || /^70736274ff[0-9a-fA-F]*$/i.test(s) && s.length % 2) return { error: 'short' };
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(s) && s.length % 4 === 0) {
    try { const bin = atob(s), b = new Uint8Array(bin.length); for (let i = 0; i < b.length; i++) b[i] = bin.charCodeAt(i); return b.length > LIMITS.bytes ? { error: 'big' } : { bytes: b, enc: 'base64' }; }
    catch { return { error: 'format' }; }
  }
  return { error: 'format' };
}

// --- lector con límites
class Reader {
  constructor(b) { this.b = b; this.p = 0; }
  get left() { return this.b.length - this.p; }
  need(n) { if (!(n >= 0) || this.p + n > this.b.length) fail('short'); }
  u8() { this.need(1); return this.b[this.p++]; }
  u32() { this.need(4); const b = this.b, p = this.p; this.p += 4; return (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0; }
  u64() { const lo = this.u32(), hi = this.u32(); if (hi > 0x1fffff) fail('amount'); return hi * 2 ** 32 + lo; }
  cs() {                                    // compact size, solo en su forma más corta (como Bitcoin Core)
    const f = this.u8();
    if (f < 0xfd) return f;
    if (f === 0xfd) { const v = this.u8() | this.u8() << 8; if (v < 0xfd) fail('format'); return v; }
    if (f === 0xfe) { const v = this.u32(); if (v < 0x10000) fail('format'); return v; }
    const lo = this.u32(), hi = this.u32(); if (hi || lo < 2 ** 32) fail(hi ? 'big' : 'format'); return lo;
  }
  bytes(n) { this.need(n); const v = this.b.subarray(this.p, this.p + n); this.p += n; return v; }
  vbytes() { return this.bytes(this.cs()); }
}
const flipHex = b => bytesToHex(Uint8Array.from(b).reverse());
const MAX_SATS = 21e14;

// --- una tx en formato de red. witness: false lee sin testigo (la tx sin firmar de una PSBT v0)
export function parseTx(bytes, { witness = true } = {}) {
  const r = bytes instanceof Reader ? bytes : new Reader(bytes), start = r.p;
  const version = r.u32();
  let segwit = false;
  if (witness && r.left >= 2 && r.b[r.p] === 0 && r.b[r.p + 1] === 1) { segwit = true; r.p += 2; }
  const body = r.p, nIn = r.cs();
  if (nIn > LIMITS.ins || nIn * 41 > r.left) fail(nIn > LIMITS.ins ? 'big' : 'short');
  const vin = [];
  for (let i = 0; i < nIn; i++) vin.push({ txid: flipHex(r.bytes(32)), vout: r.u32(), scriptSig: bytesToHex(r.vbytes()), sequence: r.u32(), witness: [] });
  const nOut = r.cs();
  if (nOut > LIMITS.outs || nOut * 9 > r.left) fail(nOut > LIMITS.outs ? 'big' : 'short');
  const vout = [];
  for (let i = 0; i < nOut; i++) { const value = r.u64(); if (value > MAX_SATS) fail('amount'); vout.push({ value, script: bytesToHex(r.vbytes()) }); }
  const bodyEnd = r.p;
  if (segwit) {
    if (!nIn) fail('format');
    for (const i of vin) { const n = r.cs(); if (n > LIMITS.items) fail('big'); for (let k = 0; k < n; k++) i.witness.push(bytesToHex(r.vbytes())); }
    if (vin.every(i => !i.witness.length)) fail('format');          // marca de testigo sin testigo: no es canónica
  }
  const locktime = r.u32();
  // txid: doble SHA-256 de la serialización sin testigo
  const plain = new Uint8Array(4 + (bodyEnd - body) + 4);
  plain.set(r.b.subarray(start, start + 4), 0); plain.set(r.b.subarray(body, bodyEnd), 4); plain.set(r.b.subarray(r.p - 4, r.p), 4 + bodyEnd - body);
  const size = r.p - start;                                          // peso (BIP 141): base × 3 + total
  return { version, locktime, vin, vout, segwit, txid: flipHex(sha256js(sha256js(plain))), size, weight: plain.length * 3 + size };
}

// --- el tipo de un script, con los nombres de Esplora (los que usan privacy.js y txtype.js)
export function scriptType(hex) {
  if (typeof hex !== 'string') return '';
  const n = hex.length / 2;
  if (n === 25 && /^76a914[0-9a-f]{40}88ac$/.test(hex)) return 'p2pkh';
  if (n === 23 && /^a914[0-9a-f]{40}87$/.test(hex)) return 'p2sh';
  if (n === 22 && hex.startsWith('0014')) return 'v0_p2wpkh';
  if (n === 34 && hex.startsWith('0020')) return 'v0_p2wsh';
  if (n === 34 && hex.startsWith('5120')) return 'v1_p2tr';
  if (hex === '51024e73') return 'anchor';
  if (hex.startsWith('6a')) return 'op_return';
  if (n === 35 && /^21(02|03)[0-9a-f]{64}ac$/.test(hex) || n === 67 && /^4104[0-9a-f]{128}ac$/.test(hex)) return 'p2pk';
  if (/^5[1-9a-f]/.test(hex) && hex.endsWith('ae') && /^(OP_PUSHNUM_\d+ )(OP_PUSHBYTES_(33|65) [0-9a-f]+ )+OP_PUSHNUM_\d+ OP_CHECKMULTISIG$/.test(asm(hex))) return 'multisig';
  return hex ? 'unknown' : '';
}
// versión y programa de un script de testigo (BIP 141): OP_0..OP_16 y un empuje de 2 a 40 bytes
function witnessProgram(hex) {
  if (typeof hex !== 'string' || hex.length < 8 || hex.length > 84) return null;
  const op = parseInt(hex.slice(0, 2), 16), len = parseInt(hex.slice(2, 4), 16);
  const v = op === 0 ? 0 : op >= 0x51 && op <= 0x60 ? op - 0x50 : -1;
  if (v < 0 || len < 2 || len > 40 || hex.length !== 4 + len * 2) return null;
  if (v === 0 && len !== 20 && len !== 32) return null;
  return { v, prog: hex.slice(4) };
}

// --- direcciones
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58check(payload) {
  const sum = sha256js(sha256js(payload)).subarray(0, 4), b = new Uint8Array(payload.length + 4);
  b.set(payload); b.set(sum, payload.length);
  let n = 0n; for (const x of b) n = n * 256n + BigInt(x);
  let s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const x of b) { if (x) break; s = '1' + s; }
  return s;
}
const CS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function polymod(values) {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) { const b = chk >>> 25; chk = ((chk & 0x1ffffff) << 5) ^ v; for (let i = 0; i < 5; i++) if ((b >>> i) & 1) chk ^= G[i]; }
  return chk >>> 0;
}
function bech32(hrp, v, prog) {
  const data = [v], bytes = prog.match(/../g).map(x => parseInt(x, 16));
  let acc = 0, bits = 0;
  for (const x of bytes) { acc = (acc << 8) | x; bits += 8; while (bits >= 5) { bits -= 5; data.push((acc >>> bits) & 31); } }
  if (bits) data.push((acc << (5 - bits)) & 31);
  const k = v === 0 ? 1 : 0x2bc830a3;                                  // bech32 (BIP 173) o bech32m (BIP 350)
  const exp = [...hrp].map(c => c.charCodeAt(0) >> 5).concat(0, [...hrp].map(c => c.charCodeAt(0) & 31));
  const mod = polymod([...exp, ...data, 0, 0, 0, 0, 0, 0]) ^ k;
  for (let i = 0; i < 6; i++) data.push((mod >>> (5 * (5 - i))) & 31);
  return hrp + '1' + data.map(d => CS[d]).join('');
}
const NETS = { main: { hrp: 'bc', pkh: 0x00, sh: 0x05 }, test: { hrp: 'tb', pkh: 0x6f, sh: 0xc4 } };
export function address(hex, net = 'main') {
  const N = NETS[net] || NETS.main;
  if (typeof hex !== 'string' || !/^([0-9a-f]{2})*$/.test(hex)) return '';
  const hx = s => Uint8Array.from(s.match(/../g).map(x => parseInt(x, 16)));
  if (/^76a914[0-9a-f]{40}88ac$/.test(hex)) return base58check(hx(('0' + N.pkh.toString(16)).slice(-2) + hex.slice(6, 46)));
  if (/^a914[0-9a-f]{40}87$/.test(hex)) return base58check(hx(N.sh.toString(16).padStart(2, '0') + hex.slice(4, 44)));
  const w = witnessProgram(hex);
  return w ? bech32(N.hrp, w.v, w.prog) : '';
}

// --- PSBT
const MAGIC = [0x70, 0x73, 0x62, 0x74, 0xff];
// tipos de clave conocidos: longitud que debe tener la clave (null: solo el tipo) y del valor (si es fija)
const KEY = {
  g: { 0x00: [0], 0x01: [78], 0x02: [0, 4], 0x03: [0, 4], 0x04: [0], 0x05: [0], 0x06: [0, 1], 0xfb: [0, 4] },
  i: { 0x00: [0], 0x01: [0], 0x02: [[33, 65]], 0x03: [0, 4], 0x04: [0], 0x05: [0], 0x06: [[33, 65]], 0x07: [0], 0x08: [0], 0x09: [0],
    0x0a: [20], 0x0b: [32], 0x0c: [20], 0x0d: [32], 0x0e: [0, 32], 0x0f: [0, 4], 0x10: [0, 4], 0x11: [0, 4], 0x12: [0, 4],
    0x13: [0, [64, 65]], 0x14: [64, [64, 65]], 0x16: [32], 0x17: [0, 32], 0x18: [0, 32], 0x19: [33], 0x1a: [[66, 98]], 0x1b: [[66, 98]] },
  o: { 0x00: [0], 0x01: [0], 0x02: [[33, 65]], 0x03: [0, 8], 0x04: [0], 0x05: [0, 32], 0x06: [0], 0x07: [32], 0x08: [33] },
};
const fits = (want, n) => (Array.isArray(want) ? want.includes(n) : want === n);
const isPub = k => (k.length === 33 ? k[0] === 2 || k[0] === 3 : k.length === 65 && k[0] === 4);
function readMap(r, kind) {
  const m = new Map(), seen = new Set();
  for (;;) {
    const klen = r.cs();
    if (!klen) return m;
    const key = r.bytes(klen), kr = new Reader(key), type = kr.cs(), kdata = key.subarray(kr.p), value = r.vbytes();
    const id = bytesToHex(key);
    if (seen.has(id)) fail('dup');
    seen.add(id);
    const rule = KEY[kind][type];
    if (rule) {
      if (!fits(rule[0], kdata.length)) fail('key');
      if (rule[1] !== undefined && !fits(rule[1], value.length)) fail('value');
      if ((kind === 'i' && (type === 0x02 || type === 0x06) || kind === 'o' && type === 0x02) && !isPub(kdata)) fail('key');
      if (kind === 'i' && type === 0x15 && (kdata.length < 33 || (kdata.length - 33) % 32 || kdata.length > 33 + 32 * 128)) fail('key');
    }
    if (rule && !kdata.length) m.set(type, value);                     // solo guardamos los campos sin datos en la clave
    else if (!m.has('x' + type)) m.set('x' + type, value);            // de los demás basta saber que están
  }
}
const u32le = v => (v[0] | v[1] << 8 | v[2] << 16 | v[3] << 24) >>> 0;
function u64le(v) { const hi = u32le(v.subarray(4)); if (hi > 0x1fffff) fail('amount'); return hi * 2 ** 32 + u32le(v); }
function utxoFromWitness(v) {
  const r = new Reader(v), value = r.u64(), script = bytesToHex(r.vbytes());
  if (r.left || value > MAX_SATS) fail('value');
  return { value, script };
}
// pila del testigo final (PSBT_IN_FINAL_SCRIPTWITNESS)
function witnessStack(v) {
  const r = new Reader(v), n = r.cs(), out = [];
  if (n > LIMITS.items) fail('big');
  for (let k = 0; k < n; k++) out.push(bytesToHex(r.vbytes()));
  if (r.left) fail('value');
  return out;
}

// parse(bytes) → { kind: 'psbt0' | 'psbt2' | 'tx', tx, missing, locktimeKnown } (lanza { code } si no vale)
export function parse(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) fail('empty');
  if (bytes.length > LIMITS.bytes) fail('big');
  if (!MAGIC.every((x, i) => bytes[i] === x)) {
    const r = new Reader(bytes), t = parseTx(r);
    if (r.left) fail('format');
    const signed = t.vin.filter(i => i.scriptSig || i.witness.length).length;
    // firmada del todo, el tamaño ya es el definitivo (y con él, la fee por vbyte)
    return shape('tx', t.version, t.locktime, t.txid, t.vin.map(i => ({ txid: i.txid, vout: i.vout, sequence: i.sequence, witness: i.witness, scriptSig: i.scriptSig })), t.vout,
      true, { signed, ...(signed === t.vin.length ? { size: t.size, weight: t.weight } : {}) });
  }
  const r = new Reader(bytes); r.p = MAGIC.length;
  const g = readMap(r, 'g');
  const ver = g.has(0xfb) ? u32le(g.get(0xfb)) : 0;
  if (ver !== 0 && ver !== 2) fail('version');
  let ins, outs, version, locktime = 0, txid = null, locktimeKnown = true;
  if (ver === 0) {
    if (!g.has(0x00) || [0x02, 0x03, 0x04, 0x05, 0x06].some(k => g.has(k))) fail('version');
    const ur = new Reader(g.get(0x00)), t = parseTx(ur, { witness: false });
    if (ur.left) fail('format');
    if (t.vin.some(i => i.scriptSig)) fail('scriptsig');
    ({ version, locktime, txid } = t);
    ins = t.vin.map(i => ({ txid: i.txid, vout: i.vout, sequence: i.sequence }));
    outs = t.vout.map(o => ({ ...o }));
  } else {
    if (g.has(0x00) || ![0x02, 0x04, 0x05].every(k => g.has(k))) fail('version');
    version = u32le(g.get(0x02));
    const cnt = k => { const cr = new Reader(g.get(k)), n = cr.cs(); if (cr.left) fail('value'); return n; };
    const ni = cnt(0x04), no = cnt(0x05);
    if (ni > LIMITS.ins || no > LIMITS.outs) fail('big');
    ins = Array.from({ length: ni }, () => ({})); outs = Array.from({ length: no }, () => ({}));
    locktime = g.has(0x03) ? u32le(g.get(0x03)) : 0;
  }
  if (ins.length > LIMITS.ins || outs.length > LIMITS.outs) fail('big');
  if (r.left < ins.length + outs.length) fail('short');              // cada mapa acaba al menos en un 0x00
  const inMaps = ins.map(() => readMap(r, 'i')), outMaps = outs.map(() => readMap(r, 'o'));
  if (r.left) fail('format');
  const V2_IN = [0x0e, 0x0f, 0x10, 0x11, 0x12], V2_OUT = [0x03, 0x04];
  inMaps.forEach((m, k) => {
    if (ver === 0 && V2_IN.some(t => m.has(t))) fail('version');
    if (ver === 2) {
      if (!m.has(0x0e) || !m.has(0x0f)) fail('version');
      ins[k] = { txid: flipHex(m.get(0x0e)), vout: u32le(m.get(0x0f)), sequence: m.has(0x10) ? u32le(m.get(0x10)) : 0xffffffff };
      if (m.has(0x11) && u32le(m.get(0x11)) < 5e8) fail('value');
      if (m.has(0x12)) { const h = u32le(m.get(0x12)); if (!h || h >= 5e8) fail('value'); }
    }
  });
  outMaps.forEach((m, k) => {
    if (ver === 0 && V2_OUT.some(t => m.has(t))) fail('version');
    if (ver === 2) {
      if (!m.has(0x03) || !m.has(0x04)) fail('version');
      const value = u64le(m.get(0x03)); if (value > MAX_SATS) fail('amount');
      outs[k] = { value, script: bytesToHex(m.get(0x04)) };
    }
  });
  if (ver === 2) {
    // nLockTime (BIP 370): el tipo que admiten todas las entradas que piden uno; a igualdad, altura
    const req = inMaps.map(m => ({ t: m.has(0x11) ? u32le(m.get(0x11)) : null, h: m.has(0x12) ? u32le(m.get(0x12)) : null }));
    const asks = req.filter(x => x.t != null || x.h != null);
    if (asks.length) {
      const allH = asks.every(x => x.h != null), allT = asks.every(x => x.t != null);
      if (allH) locktime = Math.max(...asks.map(x => x.h));
      else if (allT) locktime = Math.max(...asks.map(x => x.t));
      else { locktime = 0; locktimeKnown = false; }
    }
  }
  const vin = ins.map((i, k) => {
    const m = inMaps[k];
    let utxo = null;
    if (m.has(0x01)) utxo = utxoFromWitness(m.get(0x01));
    if (m.has(0x00)) {
      const pr = new Reader(m.get(0x00)), prev = parseTx(pr);
      if (pr.left) fail('format');
      if (prev.txid !== i.txid) fail('mismatch');
      if (!prev.vout[i.vout]) fail('mismatch');
      utxo ||= prev.vout[i.vout];
    }
    const wit = m.has(0x08) ? witnessStack(m.get(0x08)) : [];
    return { txid: i.txid, vout: i.vout, sequence: i.sequence, utxo, witness: wit,
      scriptSig: m.has(0x07) ? bytesToHex(m.get(0x07)) : '',
      wscript: m.has(0x05) ? bytesToHex(m.get(0x05)) : '', rscript: m.has(0x04) ? bytesToHex(m.get(0x04)) : '',
      tapKey: m.has(0x13), tapScript: m.has('x' + 0x14), final: m.has(0x07) || m.has(0x08), sig: m.has('x' + 0x02) || m.has(0x13) || m.has('x' + 0x14) };
  });
  // una v2 no trae la tx sin firmar entera: sin txid (el análisis no lo necesita). El de una v0 es el
  // de la tx sin firmar: el definitivo solo si ninguna entrada acaba con scriptSig.
  return shape(ver === 2 ? 'psbt2' : 'psbt0', version, locktime, ver === 0 ? txid : null, vin, outs, locktimeKnown,
    { signed: vin.filter(i => i.final || i.sig).length, final: vin.filter(i => i.final).length });
}

// el script que la entrada enseña al gastarse: del testigo (P2WSH: el último; Taproot por script: el
// penúltimo, sin el anexo), el de la PSBT, o el último empuje del scriptSig (P2SH sin testigo)
const lastPush = sig => { const t = asm(sig).split(' ').pop(); return /^[0-9a-f]+$/.test(t || '') ? t : ''; };
function inputOf(i, u) {
  const script = u?.script || '', type = scriptType(script);
  const w = i.witness || [], items = w.length >= 2 && w[w.length - 1].startsWith('50') ? w.slice(0, -1) : w;
  const tap = type === 'v1_p2tr' ? (items.length >= 2 || i.tapScript ? 'script' : items.length === 1 || i.tapKey ? 'key' : null) : null;
  const shown = i.wscript || (type === 'v0_p2wsh' || type === 'p2sh' && items.length ? items[items.length - 1] : tap === 'script' ? items[items.length - 2] : '')
    || i.rscript || (type === 'p2sh' && !items.length ? lastPush(i.scriptSig || '') : '');
  return { value: u?.value ?? 0, address: address(script), type, script, asm: '', txid: i.txid, vout: i.vout, coinbase: false,
    sequence: i.sequence, witness: w.length > 0, scriptsig: i.scriptSig || '', tap, ...hints(shown ? asm(shown) : '') };
}
const withFee = (tx, missing) => ({ ...tx, fee: missing.length ? null : tx.vin.reduce((s, i) => s + i.value, 0) - tx.vout.reduce((s, o) => s + o.value, 0) });

// a la forma de normFullTx: lo que no se sabe (el importe o el script de una entrada) queda vacío
// signed: entradas con alguna firma (final: ya cerradas, en una PSBT); size/weight solo si son definitivos
function shape(kind, version, locktime, txid, ins, outs, locktimeKnown = true, { signed = 0, final = 0, size = 0, weight = 0 } = {}) {
  const missing = ins.map((i, k) => (i.utxo ? -1 : k)).filter(k => k >= 0);
  const vin = ins.map(i => inputOf(i, i.utxo));
  const vout = outs.map(o => ({ value: o.value, address: address(o.script), type: scriptType(o.script), script: o.script, asm: asm(o.script, 1200) }));
  const tx = withFee({ txid, version, locktime, size, weight, status: { confirmed: false, height: null, hash: null, time: null }, nIn: vin.length, nOut: vout.length, vin, vout }, missing);
  return { kind, missing, locktimeKnown, signed, final, raw: ins.map(({ utxo, ...i }) => i), tx };
}

// Completa las entradas sin importe con las txs previas que alguien (el servidor, si quien mira lo
// confirma) haya devuelto ya en forma de normFullTx: Map txid → tx. Devuelve una copia; no inventa nada.
export function complete(res, prevs) {
  const vin = res.tx.vin.map((i, k) => {
    if (!res.missing.includes(k)) return i;
    const o = prevs?.get?.(i.txid)?.vout?.[i.vout];
    return o && o.script ? inputOf(res.raw[k], { value: o.value, script: o.script }) : i;
  });
  const missing = res.missing.filter(k => !vin[k].script);
  return { ...res, missing, tx: withFee({ ...res.tx, vin }, missing) };
}
