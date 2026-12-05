// node --test tests/addr.test.mjs   (direcciones Bitcoin: leerlas y comprobarlas sin red)
// Vectores de BIP 173 y BIP 350 (los de la red principal; los de testnet se rechazan por la red), de la
// wiki de Bitcoin y de BIP 32, ida y vuelta con el codificador de psbt.js, y cambios de un carácter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAddress, typeName, shortAddr, pathSafe, encodeAddress, keyKind, secretIn } from '../src/addr.js';
import { address } from '../src/psbt.js';

// [dirección, tipo, scriptPubKey]
const VALID = [
  ['BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4', 'p2wpkh', '0014751e76e8199196d454941c45d1b3a323f1433bd6'],
  ['bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3', 'p2wsh', '00201863143c14c5166804bd19203356da136c985678cd4d27a1b8c6329604903262'],
  ['bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y', 'witness', '5128751e76e8199196d454941c45d1b3a323f1433bd6751e76e8199196d454941c45d1b3a323f1433bd6'],
  ['BC1SW50QGDZ25J', 'witness', '6002751e'],
  ['bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs', 'witness', '5210751e76e8199196d454941c45d1b3a323'],
  ['bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0', 'p2tr', '512079be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'],
  ['bc1pfeessrawgf', 'p2a', '51024e73'],
  ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'p2pkh', '76a91462e907b15cbf27d5425399ebf6f0fb50ebb88f1888ac'],
  ['1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2', 'p2pkh', null],
  ['3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', 'p2sh', null],
  ['1111111111111111111114oLvT2', 'p2pkh', '76a914000000000000000000000000000000000000000088ac'],      // hash160 de ceros: muchos «1» delante
];

// [texto, por qué no vale]
const INVALID = [
  // BIP 350
  ['tc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq5zuyut', 'format'],          // parte legible desconocida
  ['bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd', 'checksum'],        // bech32 en vez de bech32m
  ['tb1z0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqglt7rf', 'network'],
  ['BC1S0XLXVLHEMJA6C4DQV22UAPCTQUPFHLXM9H8Z3K2E72Q4K9HCZ7VQ54WELL', 'checksum'],
  ['bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kemeawh', 'checksum'],                            // bech32m en vez de bech32
  ['tb1q0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq24jc47', 'network'],
  ['bc1p38j9r5y49hruaue7wxjce0updqjuyyx0kh56v8s25huc6995vvpql3jow4', 'chars'],          // carácter que no existe en bech32
  ['BC130XLXVLHEMJA6C4DQV22UAPCTQUPFHLXM9H8Z3K2E72Q4K9HCZ7VQ7ZWS8R', 'version'],        // versión 17
  ['bc1pw5dgrnzv', 'program'],                                                           // programa de 1 byte
  ['bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7v8n0nx0muaewav253zgeav', 'program'],   // de 41 bytes
  ['BC1QR508D6QEJXTDG4Y5R3ZARVARYV98GJ9P', 'program'],                                  // v0 de 16 bytes (BIP 141)
  ['tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq47Zagq', 'case'],           // mayúsculas y minúsculas
  ['bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7v07qwwzcrf', 'program'],       // relleno de más de 4 bits
  ['tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vpggkg4j', 'network'],
  ['bc1gmk9yu', 'format'],                                                               // sin datos
  // BIP 173. Con BIP 350 una versión 1 a 16 con suma bech32 ya no cuadra: por eso varios dicen «checksum»
  ['tc1qw508d6qejxtdg4y5r3zarvary0c5xw7kg3g4ty', 'format'],
  ['bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5', 'checksum'],
  ['BC13W508D6QEJXTDG4Y5R3ZARVARY0C5XW7KN40WF2', 'version'],
  ['bc1rw5uspcuh', 'checksum'],
  ['bc10w508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kw5rljs90', 'checksum'],
  ['tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3q0sL5k7', 'case'],
  ['bc1zw508d6qejxtdg4y5r3zarvaryvqyzf3du', 'checksum'],
  ['tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3pjxtptv', 'network'],
  // base58
  ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb', 'checksum'],
  ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfN0', 'chars'],
  ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNI', 'chars'],
  ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNl', 'chars'],
  ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfN-', 'chars'],
  ['mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn', 'network'],                                     // P2PKH de testnet
  ['2MzQwSSnBHWHqSAqtTVQ6v47XtaisrJa1Vc', 'network'],                                    // P2SH de testnet
  ['111111111111111111111111111', 'checksum'],
  // lo que se pega por error
  ['', 'empty'],
  ['   \n ', 'empty'],
  ['bitcoin:?lightning=lnbc1', 'empty'],
  ['a1075db55d416d3ca199f55b6084e2115b9345e16c5cf302fc80e9d5fbf5d48d', 'txid'],
  ['lnbc2500u1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpu9qrsgquk0rl77nj30yxdy8j9vdx85fkpmdla2087ne0xh8nhedh8w27kyke0lp53ut353s06fv3qfegext0eh0ymjpf39tuven09sam30g4vgpfna3rh', 'lightning'],
  ['LNURL1DP68GURN8GHJ7UM9WFMXJCM99E3K7MF0V9CXJ0M385EKVCENXC6R2C35XVUKXEFCV5MKVV34X5EKZD3EV56NYD3HXQURZEPEXEJXXEPNXSCRVWFNV9NXZCN9XQ6XYEFHVGCXXCMYXYMNSERXFQ5FNS', 'lightning'],
  ['lno1pg257enxv4ezqcneype82um50ynhxgrwdajx283qfwdpl28qqmc78ymlvhmxcsywdk5wrjnj36jryg488qwlrnzyjczlqs85ck65ycmkdk92smwt9zuewdzfe7v4aavvaz5kgv9mkk63v3s0ge0f099kssh3yc95qztx504hu92hnx8ctzhtt08pgk0texz0509tk', 'lightning'],
  ['sp1qqgste7k9hx0qftg6qmwlkqtwuy6cycyavzmzj85c6qdfhjdpdjtdgqjuexzk6murw56suy3e0rd2cgqvycxttddwsvgxe2usfpxumr70xc9pkqwv', 'sp'],
  ['xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8', 'xpub'],
  ['zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs', 'xpub'],
  ['xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi', 'xprv'],
  ['5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ', 'wif'],
  ['KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98617', 'wif'],
  ['hola', 'format'],
  ['bc1', 'format'],
  ['x'.repeat(5000), 'long'],
  ['1'.repeat(130), 'long'],
];

test('valen las de la red principal de cada tipo, con su scriptPubKey', () => {
  for (const [a, type, script] of VALID) {
    const r = parseAddress(a);
    assert.ok(r.ok, `${a}: ${r.why}`);
    assert.equal(r.type, type, a);
    if (script) assert.equal(r.script, script, a);
    assert.equal(address(r.script), r.addr, `${a}: la vuelta con psbt.js no cuadra`);
  }
});

test('no valen las demás, y se dice por qué', () => {
  for (const [a, why] of INVALID) {
    const r = parseAddress(a);
    assert.equal(r.ok, false, `debería fallar: ${a.slice(0, 60)}`);
    assert.equal(r.why, why, a.slice(0, 60));
    assert.equal(r.addr, undefined);
  }
  for (const v of [null, undefined, 42, {}, [], () => 'bc1']) assert.deepEqual(parseAddress(v), { ok: false, why: 'empty' });
});

test('bech32: en mayúsculas o minúsculas vale y se guarda en minúsculas; mezclado, no', () => {
  const a = 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0';
  assert.equal(parseAddress(a.toUpperCase()).addr, a);
  assert.equal(parseAddress(a).addr, a);
  assert.equal(parseAddress('B' + a.slice(1)).why, 'case');
  assert.equal(parseAddress(a.slice(0, 20) + a.slice(20).toUpperCase()).why, 'case');
  // base58 distingue mayúsculas: no se toca
  assert.equal(parseAddress('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa').addr, '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
  assert.equal(parseAddress('1a1zp1ep5qgefi2dmptftl5slmv7divfna').ok, false);
});

test('lo que se pega de verdad: espacios, saltos de línea, invisibles y enlaces bitcoin:', () => {
  const a = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
  for (const s of [` ${a} `, `${a}\n`, `\t${a}`, `bc1qw508 d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4`, `​${a}﻿`, `bitcoin:${a}`, `BITCOIN:${a.toUpperCase()}?amount=0.1&label=Juan`, `bitcoin:${a}?lightning=lnbc1x`])
    assert.equal(parseAddress(s).addr, a, JSON.stringify(s));
});

test('cambiar un solo carácter siempre se detecta (bech32 y base58check)', () => {
  const ALPH = { b: 'qpzry9x8gf2tvdw0s3jn54khce6mua7l', 5: '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz' };
  let tried = 0;
  for (const a of ['bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0',
    'bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy']) {
    const bech = a.startsWith('bc1'), from = bech ? 3 : 0, alph = bech ? ALPH.b : ALPH[5];
    for (let i = from; i < a.length; i++) for (const c of alph) {
      if (c === a[i]) continue;
      const r = parseAddress(a.slice(0, i) + c + a.slice(i + 1));
      tried++;
      assert.equal(r.ok, false, `${a} con «${c}» en ${i} pasa por buena`);
    }
  }
  assert.ok(tried > 8000, `solo ${tried} variantes`);
});

test('ida y vuelta con el codificador de psbt.js: 600 scripts al azar', () => {
  let seed = 7;
  const rnd = n => { seed = (seed * 1103515245 + 12345) >>> 0; return seed % n; };
  const hx = n => Array.from({ length: n }, () => rnd(256).toString(16).padStart(2, '0')).join('');
  for (let k = 0; k < 600; k++) {
    const pick = rnd(6);
    const script = pick === 0 ? '76a914' + hx(20) + '88ac' : pick === 1 ? 'a914' + hx(20) + '87' : pick === 2 ? '0014' + hx(20) : pick === 3 ? '0020' + hx(32)
      : pick === 4 ? '5120' + hx(32) : (() => { const v = 1 + rnd(16), n = 2 + rnd(39); return (0x50 + v).toString(16) + n.toString(16).padStart(2, '0') + hx(n); })();
    const a = address(script), r = parseAddress(a);
    assert.ok(a, script);
    assert.ok(r.ok, `${a} (${script}): ${r.why}`);
    assert.equal(r.script, script);
    assert.equal(r.addr, a);
    if (a.startsWith('bc1')) assert.equal(parseAddress(a.toUpperCase()).addr, a);
  }
});

test('nunca lanza, con cualquier cosa', () => {
  let seed = 11;
  const rnd = n => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
  const chars = 'bc1qpzry9x8gf2tvdw0s3jn54khce6mua7lBC1QPZRY0OIl:?=& \n\t-_.' + '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  for (let k = 0; k < 3000; k++) {
    const n = rnd(110), s = (rnd(3) ? (rnd(2) ? 'bc1' : '1') : '') + Array.from({ length: n }, () => chars[rnd(chars.length)]).join('');
    const r = parseAddress(s);
    assert.equal(typeof r.ok, 'boolean');
    if (r.ok) assert.equal(address(r.script), r.addr);
  }
});

test('nombres de tipo, forma abreviada y ruta segura', () => {
  assert.equal(typeName('p2tr'), 'Taproot (P2TR)');
  assert.equal(typeName('p2pkh'), 'Legacy (P2PKH)');
  assert.equal(typeName('witness', 2), 'SegWit v2');
  assert.equal(typeName('raro'), '');
  assert.equal(shortAddr('bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0'), 'bc1p0xlxvl…zk5jj0');
  assert.equal(shortAddr('bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0', true), 'bc1p0xlx…k5jj0');
  assert.equal(shortAddr('bc1pfeessrawgf'), 'bc1pfeessrawgf');
  assert.equal(shortAddr(null), '');
  for (const [a] of VALID) assert.ok(pathSafe(parseAddress(a).addr), a);
  for (const s of ['', 'bc1/../x', 'a?b', 'bc1q%2F', 'x'.repeat(91), 'ab']) assert.equal(pathSafe(s), false, s);
});

test('de hash a dirección (encodeAddress): lo lee parseAddress y coincide con psbt.js, 500 al azar', () => {
  let seed = 19;
  const rnd = n => { seed = (seed * 1103515245 + 12345) >>> 0; return seed % n; };
  const bytes = n => Uint8Array.from({ length: n }, () => rnd(256));
  const hx = b => Array.from(b, v => v.toString(16).padStart(2, '0')).join('');
  const unhex = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));
  const SCRIPT = { p2pkh: h => '76a914' + h + '88ac', p2sh: h => 'a914' + h + '87', p2wpkh: h => '0014' + h, p2wsh: h => '0020' + h, p2tr: h => '5120' + h };
  const LEN = { p2pkh: 20, p2sh: 20, p2wpkh: 20, p2wsh: 32, p2tr: 32 };
  for (let k = 0; k < 500; k++) {
    const type = Object.keys(SCRIPT)[rnd(5)], b = k < 5 ? new Uint8Array(LEN[type]) : bytes(LEN[type]);   // los primeros, todo ceros
    const a = encodeAddress(type, b), r = parseAddress(a);
    assert.ok(r.ok, `${type} ${a}: ${r.why}`);
    assert.equal(r.type, type);
    assert.equal(r.script, SCRIPT[type](hx(b)));
    assert.equal(a, address(r.script));
  }
  // los de los BIP
  assert.equal(encodeAddress('p2wpkh', unhex('751e76e8199196d454941c45d1b3a323f1433bd6')), 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4');
  assert.equal(encodeAddress('p2pkh', unhex('62e907b15cbf27d5425399ebf6f0fb50ebb88f18')), '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
  assert.equal(encodeAddress('p2tr', unhex('79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798')), 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0');
  // tipo o longitud que no cuadran
  for (const [t, b] of [['p2wpkh', new Uint8Array(32)], ['p2tr', new Uint8Array(20)], ['p2a', new Uint8Array(2)], ['p2pkh', [1, 2]], ['p2sh', null]]) assert.equal(encodeAddress(t, b), '');
});

test('qué parece lo pegado (xpub o descriptor) y si lleva una clave privada, sin derivar nada', () => {
  const z = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
  const X = 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi';
  for (const s of [z, ` ${z}\n`, `[73c5da0a/84'/0'/0']${z}`, `${z}/0/*`, 'tpubD6NzVbkrYhZ4XgiXtGrdW5XDAPFCL9h7we1vwNCpn8tGbBcgfVYjXyhWo4E1xkh56hjod1RhGjxbaTLV3X4FyWuejifB9jusQ46QzG87VKp'])
    assert.equal(keyKind(s), 'xpub', s.slice(0, 30));
  for (const s of [`wpkh(${z}/<0;1>/*)`, `  tr(${z}/0/*)#abcdefgh`, `sh(wpkh(${z}/0/*))`, `wsh(multi(2,${z}/0/*))`, 'addr(bc1q)']) assert.equal(keyKind(s), 'desc', s.slice(0, 20));
  for (const s of ['bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'hola', '', null, 7, z.slice(0, 60), 'x'.repeat(5000)]) assert.equal(keyKind(s), null, String(s).slice(0, 20));
  // claves privadas: sueltas, dentro de un descriptor, con un carácter cambiado
  for (const s of [X, `wpkh(${X}/0/*)`, `pkh([deadbeef/0h]${X}/1/*)#xxxxxxxx`, X.slice(0, 50) + 'z' + X.slice(51), 'tr(L4rK1yDtCWekvXuE6oXD9jCYfFNV2cWRpVuPLBcCU2z8TrisoyY1)',
    '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ', 'KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98617', 'KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98618'])
    assert.equal(secretIn(s), true, s.slice(0, 30));
  // lo demás no: públicas, direcciones, txids, una factura Lightning larga
  const ln = 'lnbc2500u1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpu9qrsgquk0rl77nj30yxdy8j9vdx85fkpmdla2087ne0xh8nhedh8w27kyke0lp53ut353s06fv3qfegext0eh0ymjpf39tuven09sam30g4vgpfna3rh';
  for (const s of [z, `wpkh(${z}/0/*)`, 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', 'a1075db55d416d3ca199f55b6084e2115b9345e16c5cf302fc80e9d5fbf5d48d', ln, '', null, 'x'.repeat(5000)])
    assert.equal(secretIn(s), false, String(s).slice(0, 30));
});
