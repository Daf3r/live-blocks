// Scripts de Bitcoin: leerlos (sin ejecutar nada) y reconocer lo poco que dicen de quien los usa.
// Función pura, sin red. `asm()` escribe un script como lo hace Esplora (OP_PUSHBYTES_33 <hex>…),
// para que lo que llega del servidor y lo que se lee de un PSBT pegado se miren con la misma regla.

const OPS = {
  0x00: 'OP_0', 0x4f: 'OP_PUSHNUM_NEG1', 0x50: 'OP_RESERVED', 0x61: 'OP_NOP', 0x63: 'OP_IF', 0x64: 'OP_NOTIF', 0x67: 'OP_ELSE',
  0x68: 'OP_ENDIF', 0x69: 'OP_VERIFY', 0x6a: 'OP_RETURN', 0x6b: 'OP_TOALTSTACK', 0x6c: 'OP_FROMALTSTACK', 0x73: 'OP_IFDUP',
  0x74: 'OP_DEPTH', 0x75: 'OP_DROP', 0x76: 'OP_DUP', 0x77: 'OP_NIP', 0x78: 'OP_OVER', 0x7c: 'OP_SWAP', 0x82: 'OP_SIZE',
  0x87: 'OP_EQUAL', 0x88: 'OP_EQUALVERIFY', 0x8b: 'OP_1ADD', 0x93: 'OP_ADD', 0x9a: 'OP_BOOLAND', 0x9c: 'OP_NUMEQUAL',
  0x9d: 'OP_NUMEQUALVERIFY', 0xa0: 'OP_GREATERTHAN', 0xa6: 'OP_RIPEMD160', 0xa7: 'OP_SHA1', 0xa8: 'OP_SHA256', 0xa9: 'OP_HASH160',
  0xaa: 'OP_HASH256', 0xac: 'OP_CHECKSIG', 0xad: 'OP_CHECKSIGVERIFY', 0xae: 'OP_CHECKMULTISIG', 0xaf: 'OP_CHECKMULTISIGVERIFY',
  0xb1: 'OP_CLTV', 0xb2: 'OP_CSV', 0xba: 'OP_CHECKSIGADD',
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
    out.push(op >= 0x51 && op <= 0x60 ? 'OP_PUSHNUM_' + (op - 0x50) : OPS[op] || 'OP_UNKNOWN_' + hex2(op));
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
