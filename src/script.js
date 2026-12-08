// Scripts de Bitcoin: leerlos (sin ejecutar nada) y reconocer lo poco que dicen de quien los usa.
// Función pura, sin red. `asm()` escribe un script como lo hace Esplora (OP_PUSHBYTES_33 <hex>…),
// para que lo que llega del servidor y lo que se lee de un PSBT pegado se miren con la misma regla.

// Todos los opcodes con nombre, como los escribe Esplora (rust-bitcoin); de 0xbb a 0xfe, OP_RETURN_<n>.
const OPS = {
  0x00: 'OP_0', 0x4f: 'OP_PUSHNUM_NEG1', 0x50: 'OP_RESERVED', 0x61: 'OP_NOP', 0x62: 'OP_VER', 0x63: 'OP_IF', 0x64: 'OP_NOTIF',
  0x65: 'OP_VERIF', 0x66: 'OP_VERNOTIF', 0x67: 'OP_ELSE', 0x68: 'OP_ENDIF', 0x69: 'OP_VERIFY', 0x6a: 'OP_RETURN',
  0x6b: 'OP_TOALTSTACK', 0x6c: 'OP_FROMALTSTACK', 0x6d: 'OP_2DROP', 0x6e: 'OP_2DUP', 0x6f: 'OP_3DUP', 0x70: 'OP_2OVER',
  0x71: 'OP_2ROT', 0x72: 'OP_2SWAP', 0x73: 'OP_IFDUP', 0x74: 'OP_DEPTH', 0x75: 'OP_DROP', 0x76: 'OP_DUP', 0x77: 'OP_NIP',
  0x78: 'OP_OVER', 0x79: 'OP_PICK', 0x7a: 'OP_ROLL', 0x7b: 'OP_ROT', 0x7c: 'OP_SWAP', 0x7d: 'OP_TUCK', 0x7e: 'OP_CAT',
  0x7f: 'OP_SUBSTR', 0x80: 'OP_LEFT', 0x81: 'OP_RIGHT', 0x82: 'OP_SIZE', 0x83: 'OP_INVERT', 0x84: 'OP_AND', 0x85: 'OP_OR',
  0x86: 'OP_XOR', 0x87: 'OP_EQUAL', 0x88: 'OP_EQUALVERIFY', 0x89: 'OP_RESERVED1', 0x8a: 'OP_RESERVED2', 0x8b: 'OP_1ADD',
  0x8c: 'OP_1SUB', 0x8d: 'OP_2MUL', 0x8e: 'OP_2DIV', 0x8f: 'OP_NEGATE', 0x90: 'OP_ABS', 0x91: 'OP_NOT', 0x92: 'OP_0NOTEQUAL',
  0x93: 'OP_ADD', 0x94: 'OP_SUB', 0x95: 'OP_MUL', 0x96: 'OP_DIV', 0x97: 'OP_MOD', 0x98: 'OP_LSHIFT', 0x99: 'OP_RSHIFT',
  0x9a: 'OP_BOOLAND', 0x9b: 'OP_BOOLOR', 0x9c: 'OP_NUMEQUAL', 0x9d: 'OP_NUMEQUALVERIFY', 0x9e: 'OP_NUMNOTEQUAL',
  0x9f: 'OP_LESSTHAN', 0xa0: 'OP_GREATERTHAN', 0xa1: 'OP_LESSTHANOREQUAL', 0xa2: 'OP_GREATERTHANOREQUAL', 0xa3: 'OP_MIN',
  0xa4: 'OP_MAX', 0xa5: 'OP_WITHIN', 0xa6: 'OP_RIPEMD160', 0xa7: 'OP_SHA1', 0xa8: 'OP_SHA256', 0xa9: 'OP_HASH160',
  0xaa: 'OP_HASH256', 0xab: 'OP_CODESEPARATOR', 0xac: 'OP_CHECKSIG', 0xad: 'OP_CHECKSIGVERIFY', 0xae: 'OP_CHECKMULTISIG',
  0xaf: 'OP_CHECKMULTISIGVERIFY', 0xb0: 'OP_NOP1', 0xb1: 'OP_CLTV', 0xb2: 'OP_CSV', 0xb3: 'OP_NOP4', 0xb4: 'OP_NOP5',
  0xb5: 'OP_NOP6', 0xb6: 'OP_NOP7', 0xb7: 'OP_NOP8', 0xb8: 'OP_NOP9', 0xb9: 'OP_NOP10', 0xba: 'OP_CHECKSIGADD', 0xff: 'OP_INVALIDOPCODE',
};
const hex2 = b => b.toString(16).padStart(2, '0');

// hex → «OP_DUP OP_HASH160 OP_PUSHBYTES_20 89ab… OP_EQUALVERIFY OP_CHECKSIG». '' si no es hex o se corta a medias.
export function asm(hex, max = 20000) {
  if (typeof hex !== 'string' || hex.length % 2 || hex.length > max || !/^[0-9a-f]*$/i.test(hex)) return '';
  const b = hex.toLowerCase(), n = b.length / 2, at = i => parseInt(b.substr(i * 2, 2), 16), out = [];
  for (let i = 0; i < n;) {
    const op = at(i++);
    let len = -1, name;
    if (op >= 1 && op <= 75) { len = op; name = 'OP_PUSHBYTES_' + op; }
    else if (op === 0x4c) { if (i + 1 > n) return ''; len = at(i); i += 1; name = 'OP_PUSHDATA1'; }
    else if (op === 0x4d) { if (i + 2 > n) return ''; len = at(i) | at(i + 1) << 8; i += 2; name = 'OP_PUSHDATA2'; }
    else if (op === 0x4e) { if (i + 4 > n) return ''; len = (at(i) | at(i + 1) << 8 | at(i + 2) << 16) + at(i + 3) * 2 ** 24; i += 4; name = 'OP_PUSHDATA4'; }
    if (len >= 0) {
      if (i + len > n) return '';
      out.push(name, b.substr(i * 2, len * 2)); i += len; continue;
    }
    out.push(op >= 0x51 && op <= 0x60 ? 'OP_PUSHNUM_' + (op - 0x50) : op >= 0xbb && op <= 0xfe ? 'OP_RETURN_' + op : OPS[op] || 'OP_UNKNOWN_' + hex2(op));
  }
  return out.filter(x => x !== '').join(' ');
}

// Lo que enseña el script que se revela al gastar (P2SH, P2WSH o Taproot por script):
//   ms:  'm/n' si es una multifirma (también la de Taproot con OP_CHECKSIGADD), o null
//   env: sobre de datos «OP_0 OP_IF … OP_ENDIF» (inscripciones)
//   hl:  candado de hash con plazo (HTLC: Lightning, intercambios atómicos)
export function hints(a) {
  if (typeof a !== 'string' || !a) return { ms: null, env: false, hl: false };
  let ms = null, m = /^OP_PUSHNUM_(\d+) ((?:OP_PUSHBYTES_(?:33 [0-9a-f]{66}|65 [0-9a-f]{130}) )+)OP_PUSHNUM_(\d+) OP_CHECKMULTISIG$/.exec(a);
  if (m && +m[3] === m[2].split('OP_PUSHBYTES_').length - 1) ms = `${m[1]}/${m[3]}`;
  else if ((m = /^OP_PUSHBYTES_32 [0-9a-f]{64} OP_CHECKSIG((?: OP_PUSHBYTES_32 [0-9a-f]{64} OP_CHECKSIGADD)+) OP_PUSHNUM_(\d+) OP_NUMEQUAL(?:VERIFY)?$/.exec(a))) ms = `${m[2]}/${m[1].split('OP_CHECKSIGADD').length}`;
  else if ((m = /^((?:OP_PUSHBYTES_32 [0-9a-f]{64} OP_CHECKSIGVERIFY )+)OP_PUSHBYTES_32 [0-9a-f]{64} OP_CHECKSIG$/.exec(a))) { const k = m[1].split('OP_CHECKSIGVERIFY').length; ms = `${k}/${k}`; }
  if (ms && ms.split('/').map(Number).some((x, i, l) => !(x >= 1 && x <= 20) || x > l[1])) ms = null;
  if (ms === '1/1') ms = null;
  return { ms, env: /(?:^| )OP_0 OP_IF(?: |$)/.test(a), hl: /OP_(?:HASH160|SHA256|RIPEMD160)\b/.test(a) && /OP_(?:CLTV|CSV)\b/.test(a) };
}

// La clave pública con la que firma una entrada de una sola firma (P2WPKH, P2SH-P2WPKH o P2PKH), en hex,
// o null. Sirve para contrastar lo que dice el servidor: dos entradas de la misma dirección P2WPKH o
// P2PKH firman, por fuerza, con la misma clave. witness: la lista del testigo; ssAsm: el scriptSig en asm.
const PK = /^(?:0[23][0-9a-f]{64}|04[0-9a-f]{128})$/;
export function pubKeyOf(witness, ssAsm) {
  if (Array.isArray(witness) && witness.length === 2 && typeof witness[1] === 'string' && PK.test(witness[1])) return witness[1];
  const m = typeof ssAsm === 'string' && ssAsm.length < 700 && /^OP_PUSHBYTES_(?:6\d|7[0-3]) [0-9a-f]+ OP_PUSHBYTES_(?:33|65) ([0-9a-f]+)$/.exec(ssAsm);
  return m && PK.test(m[1]) ? m[1] : null;
}

// Huella de PQSB («Practical Quantum Safe Bitcoin», Espresso Systems, 2026; el propio proyecto dice que
// es experimental y que no está auditado): firmas de un solo uso basadas en hashes, escritas con el Script
// de hoy. Se reconoce por el script que se revela al gastar: largo, con varios OP_CODESEPARATOR (ninguno
// en las 26.118 entradas de la muestra de calibración), decenas de OP_CHECKSIGVERIFY, varios OP_SIZE,
// muchos empujes de 20 bytes y muchos OP_PICK/OP_ROLL.
//   · SegWit: P2WSH con el script (~2 kB) en el testigo, que lleva decenas de elementos (51 o 52 en las
//     txs de ejemplo; se piden 20 o más);
//   · Legacy: un script desnudo no estándar (~10 kB) gastado sin testigo, con un scriptSig largo.
// ws: asm del witnessScript; spk: asm del script de la salida que se gasta (solo si no es de un tipo
// estándar); items: elementos del testigo; bytes: tamaño del script revelado; ss: bytes del scriptSig.
// → { kind: 'segwit'|'legacy', bytes, sep, csv, items } o null. Solo cuenta palabras: nada se ejecuta.
const count = (a, re) => (a.match(re) || []).length;
const stats = a => ({ sep: count(a, /\bOP_CODESEPARATOR\b/g), csv: count(a, /\bOP_CHECKSIGVERIFY\b/g), size: count(a, /\bOP_SIZE\b/g),
  p20: count(a, /\bOP_PUSHBYTES_20\b/g), roll: count(a, /\bOP_(?:PICK|ROLL)\b/g) });
export function pqsb({ ws = '', spk = '', items = 0, bytes = 0, ss = 0 } = {}) {
  if (typeof ws === 'string' && ws.length >= 2000 && items >= 20) {
    const s = stats(ws);
    if (s.sep >= 3 && s.csv >= 10 && s.size >= 3 && s.p20 >= 20 && s.roll >= 10) return { kind: 'segwit', bytes, sep: s.sep, csv: s.csv, items };
  }
  if (typeof spk === 'string' && spk.length >= 5000 && !items && ss >= 300) {
    const s = stats(spk);
    if (s.sep >= 2 && s.csv >= 5 && s.size >= 2 && s.p20 >= 50 && s.roll >= 20) return { kind: 'legacy', bytes, sep: s.sep, csv: s.csv, items: 0 };
  }
  return null;
}
