// node --test tests/xpub.test.mjs   (carteras: claves extendidas, descriptores y derivación, sin red)
// Vectores oficiales copiados de los BIP: 32 (vectores 1 a 5), 84, 49 (testnet: se comprueban los hashes
// y su equivalente en la red principal), 86 (Taproot), 380 (suma de control), 381, 382, 386 y 389
// (multipath). RIPEMD-160 contra los vectores de sus autores y contra el de Node con entradas al azar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ripemd160, hash160, decodeExt, ckd, derivePath, pubOf, addressFor, deriver, descChecksum, parseKey, shortKey, hex, PREFIX_TYPE } from '../src/xpub.js';
import { parseAddress, decode58 } from '../src/addr.js';
import { address } from '../src/psbt.js';

const enc = s => new TextEncoder().encode(s);
const unhex = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function encode58(payload) {                     // base58check, para fabricar la ypub equivalente a la upub de BIP 49
  const sha = b => createHash('sha256').update(b).digest();
  const b = [...payload, ...sha(sha(payload)).subarray(0, 4)];
  let n = 0n, s = '';
  for (const x of b) n = n * 256n + BigInt(x);
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const x of b) { if (x) break; s = '1' + s; }
  return s;
}
const ext = s => { const e = decodeExt(s, { test: true }); assert.ok(e.ok, `${s.slice(0, 12)}: ${e.why}`); return e; };
const addrs = async (spec, c, n, type) => { const d = deriver(spec, type); const out = []; for (let i = 0; i < n; i++) out.push(await d.at(c, i)); return out; };
const spec = text => { const r = parseKey(text); assert.ok(r.ok, `${text.slice(0, 30)}: ${r.why}`); return r.spec; };

test('RIPEMD-160: los vectores de sus autores y 300 entradas al azar contra Node', () => {
  const V = [['', '9c1185a5c5e9fc54612808977ee8f548b2258d31'], ['a', '0bdc9d2d256b3ee9daae347be6f4dc835a467ffe'], ['abc', '8eb208f7e05d987a9b044a8e98c6b087f15a0bfc'],
    ['message digest', '5d0689ef49d2fae572b881b123a85ffa21595f36'], ['abcdefghijklmnopqrstuvwxyz', 'f71c27109c692c1b56bbdceb5b9d2865b3708dbc'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '12a053384a9c0c88e405a06c27dcf49ada62eb2b'],
    ['ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', 'b0e20b6e3116640286ed3a87a5713079b21f5189'],
    ['1234567890'.repeat(8), '9b752e45573d4b39f4dbd3323cab82bf63326bfb']];
  for (const [m, h] of V) assert.equal(hex(ripemd160(enc(m))), h, JSON.stringify(m));
  assert.equal(hex(ripemd160(new Uint8Array(1e6).fill(97))), '52783243c1697bdbe16d37f97f68f08325dc1528');   // un millón de «a»
  let node = true;
  try { createHash('ripemd160'); } catch { node = false; }
  if (!node) return;                                                 // Node sin RIPEMD-160 (OpenSSL sin el proveedor antiguo)
  let seed = 3;
  const rnd = n => { seed = (seed * 1103515245 + 12345) >>> 0; return seed % n; };
  for (let k = 0; k < 300; k++) {
    const b = Uint8Array.from({ length: rnd(200) }, () => rnd(256));
    assert.equal(hex(ripemd160(b)), createHash('ripemd160').update(b).digest('hex'), `longitud ${b.length}`);
  }
});

// BIP 32: cada paso sin endurecer de los vectores 1 y 2, desde la xpub del padre
const STEPS = [
  ['xpub68Gmy5EdvgibQVfPdqkBBCHxA5htiqg55crXYuXoQRKfDBFA1WEjWgP6LHhwBZeNK1VTsfTFUHCdrfp1bgwQ9xv5ski8PX9rL2dZXvgGDnw', 1, 'xpub6ASuArnXKPbfEwhqN6e3mwBcDTgzisQN1wXN9BJcM47sSikHjJf3UFHKkNAWbWMiGj7Wf5uMash7SyYq527Hqck2AxYysAA7xmALppuCkwQ'],
  ['xpub6D4BDPcP2GT577Vvch3R8wDkScZWzQzMMUm3PWbmWvVJrZwQY4VUNgqFJPMM3No2dFDFGTsxxpG5uJh7n7epu4trkrX7x7DogT5Uv6fcLW5', 2, 'xpub6FHa3pjLCk84BayeJxFW2SP4XRrFd1JYnxeLeU8EqN3vDfZmbqBqaGJAyiLjTAwm6ZLRQUMv1ZACTj37sR62cfN7fe5JnJ7dh8zL4fiyLHV'],
  ['xpub6FHa3pjLCk84BayeJxFW2SP4XRrFd1JYnxeLeU8EqN3vDfZmbqBqaGJAyiLjTAwm6ZLRQUMv1ZACTj37sR62cfN7fe5JnJ7dh8zL4fiyLHV', 1000000000, 'xpub6H1LXWLaKsWFhvm6RVpEL9P4KfRZSW7abD2ttkWP3SSQvnyA8FSVqNTEcYFgJS2UaFcxupHiYkro49S8yGasTvXEYBVPamhGW6cFJodrTHy'],
  ['xpub661MyMwAqRbcFW31YEwpkMuc5THy2PSt5bDMsktWQcFF8syAmRUapSCGu8ED9W6oDMSgv6Zz8idoc4a6mr8BDzTJY47LJhkJ8UB7WEGuduB', 0, 'xpub69H7F5d8KSRgmmdJg2KhpAK8SR3DjMwAdkxj3ZuxV27CprR9LgpeyGmXUbC6wb7ERfvrnKZjXoUmmDznezpbZb7ap6r1D3tgFxHmwMkQTPH'],
  ['xpub6ASAVgeehLbnwdqV6UKMHVzgqAG8Gr6riv3Fxxpj8ksbH9ebxaEyBLZ85ySDhKiLDBrQSARLq1uNRts8RuJiHjaDMBU4Zn9h8LZNnBC5y4a', 1, 'xpub6DF8uhdarytz3FWdA8TvFSvvAh8dP3283MY7p2V4SeE2wyWmG5mg5EwVvmdMVCQcoNJxGoWaU9DCWh89LojfZ537wTfunKau47EL2dhHKon'],
  ['xpub6ERApfZwUNrhLCkDtcHTcxd75RbzS1ed54G1LkBUHQVHQKqhMkhgbmJbZRkrgZw4koxb5JaHWkY4ALHY2grBGRjaDMzQLcgJvLJuZZvRcEL', 2, 'xpub6FnCn6nSzZAw5Tw7cgR9bi15UV96gLZhjDstkXXxvCLsUXBGXPdSnLFbdpq8p9HmGsApME5hQTZ3emM2rnY5agb9rXpVGyy3bdW6EEgAtqt'],
];
test('BIP 32: CKDpub da la misma clave, el mismo código de cadena, la huella del padre y la profundidad', async () => {
  for (const [from, i, to] of STEPS) {
    const p = ext(from), want = ext(to), kid = await ckd({ pt: p.pt, chain: p.chain }, i);
    assert.equal(hex(pubOf(kid)), hex(want.pub), `${to.slice(0, 16)}: clave`);
    assert.equal(hex(kid.chain), hex(want.chain), `${to.slice(0, 16)}: código de cadena`);
    assert.equal(want.fp, hex(await hash160(p.pub)).slice(0, 8));
    assert.deepEqual([want.depth, want.child], [p.depth + 1, i]);
  }
  // los vectores 3 y 4 (ceros a la izquierda) y los públicos de cada vector se leen bien
  for (const s of ['xpub661MyMwAqRbcEZVB4dScxMAdx6d4nFc9nvyvH3v4gJL378CSRZiYmhRoP7mBy6gSPSCYk6SzXPTf3ND1cZAceL7SfJ1Z3GC8vBgp2epUt13',
    'xpub68NZiKmJWnxxS6aaHmn81bvJeTESw724CRDs6HbuccFQN9Ku14VQrADWgqbhhTHBaohPX4CjNLf9fq9MYo6oDaPPLPxSb7gwQN3ih19Zm4Y',
    'xpub661MyMwAqRbcGczjuMoRm6dXaLDEhW1u34gKenbeYqAix21mdUKJyuyu5F1rzYGVxyL6tmgBUAEPrEz92mBXjByMRiJdba9wpnN37RLLAXa',
    'xpub69AUMk3qDBi3uW1sXgjCmVjJ2G6WQoYSnNHyzkmdCHEhSZ4tBok37xfFEqHd2AddP56Tqp4o56AePAgCjYdvpW2PU2jbUPFKsav5ut6Ch1m',
    'xpub6BJA1jSqiukeaesWfxe6sNK9CCGaujFFSJLomWHprUL9DePQ4JDkM5d88n49sMGJxrhpjazuXYWdMf17C9T5XnxkopaeS7jGk1GyyVziaMt']) assert.equal(ext(s).prefix, 'xpub');
  // fuera de rango: no se deriva endurecido ni con índices raros
  const p = ext(STEPS[0][0]);
  for (const i of [-1, 2 ** 31, 1.5, NaN]) assert.equal(await ckd({ pt: p.pt, chain: p.chain }, i), null);
});

test('BIP 32, vector 5: las claves no válidas se rechazan, y las privadas se reconocen como tales', () => {
  const BAD = [
    ['xpub661MyMwAqRbcEYS8w7XLSVeEsBXy79zSzH1J8vCdxAZningWLdN3zgtU6LBpB85b3D2yc8sfvZU521AAwdZafEz7mnzBBsz4wKY5fTtTQBm', 'xprv'],   // versión de pública con clave privada
    ['xprv9s21ZrQH143K24Mfq5zL5MhWK9hUhhGbd45hLXo2Pq2oqzMMo63oStZzFGTQQD3dC4H2D5GBj7vWvSQaaBv5cxi9gafk7NF3pnBju6dwKvH', 'xprv'],
    ['xpub661MyMwAqRbcEYS8w7XLSVeEsBXy79zSzH1J8vCdxAZningWLdN3zgtU6Txnt3siSujt9RCVYsx4qHZGc62TG4McvMGcAUjeuwZdduYEvFn', 'key'],    // prefijo 04
    ['xprv9s21ZrQH143K24Mfq5zL5MhWK9hUhhGbd45hLXo2Pq2oqzMMo63oStZzFGpWnsj83BHtEy5Zt8CcDr1UiRXuWCmTQLxEK9vbz5gPstX92JQ', 'xprv'],
    ['xpub661MyMwAqRbcEYS8w7XLSVeEsBXy79zSzH1J8vCdxAZningWLdN3zgtU6N8ZMMXctdiCjxTNq964yKkwrkBJJwpzZS4HS2fxvyYUA4q2Xe4', 'key'],    // prefijo 01
    ['xprv9s21ZrQH143K24Mfq5zL5MhWK9hUhhGbd45hLXo2Pq2oqzMMo63oStZzFAzHGBP2UuGCqWLTAPLcMtD9y5gkZ6Eq3Rjuahrv17fEQ3Qen6J', 'xprv'],
    ['xprv9s2SPatNQ9Vc6GTbVMFPFo7jsaZySyzk7L8n2uqKXJen3KUmvQNTuLh3fhZMBoG3G4ZW1N2kZuHEPY53qmbZzCHshoQnNf4GvELZfqTUrcv', 'xprv'],
    ['xpub661no6RGEX3uJkY4bNnPcw4URcQTrSibUZ4NqJEw5eBkv7ovTwgiT91XX27VbEXGENhYRCf7hyEbWrR3FewATdCEebj6znwMfQkhRYHRLpJ', 'format'], // profundidad 0 con huella
    ['xprv9s21ZrQH4r4TsiLvyLXqM9P7k1K3EYhA1kkD6xuquB5i39AU8KF42acDyL3qsDbU9NmZn6MsGSUYZEsuoePmjzsB3eFKSUEh3Gu1N3cqVUN', 'xprv'],
    ['xpub661MyMwAuDcm6CRQ5N4qiHKrJ39Xe1R1NyfouMKTTWcguwVcfrZJaNvhpebzGerh7gucBvzEQWRugZDuDXjNDRmXzSZe4c7mnTK97pTvGS8', 'format'], // profundidad 0 con índice
    ['DMwo58pR1QLEFihHiXPVykYB6fJmsTeHvyTp7hRThAtCX8CvYzgPcn8XnmdfHGMQzT7ayAmfo4z3gY5KfbrZWZ6St24UVf2Qgo6oujFktLHdHY4', 'format'],   // versión desconocida
    ['DMwo58pR1QLEFihHiXPVykYB6fJmsTeHvyTp7hRThAtCX8CvYzgPcn8XnmdfHPmHJiEDXkTiJTVV9rHEBUem2mwVbbNfvT2MTcAqj3nesx8uBf9', 'format'],
    ['xprv9s21ZrQH143K24Mfq5zL5MhWK9hUhhGbd45hLXo2Pq2oqzMMo63oStZzF93Y5wvzdUayhgkkFoicQZcP3y52uPPxFnfoLZB21Teqt1VvEHx', 'xprv'],
    ['xprv9s21ZrQH143K24Mfq5zL5MhWK9hUhhGbd45hLXo2Pq2oqzMMo63oStZzFAzHGBP2UuGCqWLTAPLcMtD5SDKr24z3aiUvKr9bJpdrcLg1y3G', 'xprv'],
    ['xpub661MyMwAqRbcEYS8w7XLSVeEsBXy79zSzH1J8vCdxAZningWLdN3zgtU6Q5JXayek4PRsn35jii4veMimro1xefsM58PgBMrvdYre8QyULY', 'key'],    // no está en la curva
    ['xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHL', 'checksum'],
  ];
  for (const [s, why] of BAD) assert.equal(decodeExt(s).why, why, s.slice(0, 20));
  // a la entrada de la app, toda privada (también con un carácter cambiado) es «xprv»: se borra de la caja
  for (const [s, why] of BAD) if (s.startsWith('xprv')) assert.equal(parseKey(s).why, 'xprv', s.slice(0, 20));
  assert.equal(parseKey(BAD[2][0]).why, 'key');
  for (const v of [null, 5, '', '  \n ']) assert.equal(parseKey(v).why, 'empty');
  assert.equal(parseKey('x'.repeat(2001)).why, 'long');
});

test('BIP 84: zpub de la cuenta 0 → las direcciones de recepción y de cambio oficiales', async () => {
  const z = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
  const s = spec(z);
  assert.deepEqual([s.kind, s.type, s.fixed, s.prefix, s.xpub], ['key', 'p2wpkh', true, 'zpub', z]);
  assert.deepEqual(s.chains, [{ path: [0], role: 'recv' }, { path: [1], role: 'change' }]);
  assert.deepEqual(await addrs(s, 0, 2), ['bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g']);
  assert.deepEqual(await addrs(s, 1, 1), ['bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el']);
  // las claves públicas de esas tres
  const e = ext(z);
  assert.equal(hex(pubOf(await derivePath(e, [0, 0]))), '0330d54fd0dd420a6e5f8d3624f5f3482cae350f79d5f0753bf5beef9c2d91af3c');
  assert.equal(hex(pubOf(await derivePath(e, [0, 1]))), '03e775fd51f0dfb8cd865d9ff1cca2a158cf651fe997fdc9fee9c1d3b5e995ea77');
  assert.equal(hex(pubOf(await derivePath(e, [1, 0]))), '03025324888e429ab8e3dbaf1f7802648b9cd01e9b418485c5fa4c1b9b5700e1a6');
  // con su origen delante, como la exportan Sparrow y otros
  assert.deepEqual(spec(`[73c5da0a/84'/0'/0']${z}`).origin, { fp: '73c5da0a', path: '84h/0h/0h' });
  // en descriptor, el tipo lo dice el descriptor aunque la clave sea una zpub
  assert.equal(spec(`pkh(${z}/<0;1>/*)`).type, 'p2pkh');
});

test('BIP 49: los hashes del vector (testnet) y la misma cuenta como ypub de la red principal', async () => {
  const upub = 'upub5EFU65HtV5TeiSHmZZm7FUffBGy8UKeqp7vw43jYbvZPpoVsgU93oac7Wk3u6moKegAEWtGNF8DehrnHtv21XXEMYRUocHqguyjknFHYfgY';
  const e = ext(upub);
  const pub = pubOf(await derivePath(e, [0, 0]));
  assert.equal(hex(pub), '03a1af804ac108a8a51782198c2d034b28bf90c8803f5a53f76276fa69a4eae77f');
  const kh = await hash160(pub);
  assert.equal(hex(kh), '38971f73930f6c141d977ac4fd4a727c854935b3');
  assert.equal(hex(await hash160(Uint8Array.from([0, 20, ...kh]))), '336caa13e08b96080a32b5d818d59b4ab3b36742');
  // la de testnet no se admite (aquí solo la red principal)
  assert.equal(parseKey(upub).why, 'network');
  // la misma cuenta con versión ypub: tipo P2SH-P2WPKH y la dirección que da ese hash en la red principal
  const body = decode58(upub).body.slice();
  body.set([0x04, 0x9d, 0x7c, 0xb2], 0);
  const ypub = encode58(body), s = spec(ypub);
  assert.deepEqual([s.type, s.prefix, s.fixed], ['p2sh-p2wpkh', 'ypub', true]);
  const [a] = await addrs(s, 0, 1);
  assert.equal(a, address('a914336caa13e08b96080a32b5d818d59b4ab3b3674287'));
  assert.equal(parseAddress(a).type, 'p2sh');
  assert.ok(a.startsWith('3'));
});

test('BIP 86: tr() sobre la xpub de la cuenta → claves internas, de salida y direcciones Taproot oficiales', async () => {
  const x = 'xpub6BgBgsespWvERF3LHQu6CnqdvfEvtMcQjYrcRzx53QJjSxarj2afYWcLteoGVky7D3UKDP9QyrLprQ3VCECoY49yfdDEHGCtMMj92pReUsQ';
  const s = spec(`tr([73c5da0a/86h/0h/0h]${x}/<0;1>/*)`);
  assert.deepEqual([s.kind, s.type, s.fixed], ['desc', 'p2tr', true]);
  assert.deepEqual(await addrs(s, 0, 2), ['bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr', 'bc1p4qhjn9zdvkux4e44uhx8tc55attvtyu358kutcqkudyccelu0was9fqzwh']);
  assert.deepEqual(await addrs(s, 1, 1), ['bc1p3qkhfews2uk44qtvauqyr2ttdsw7svhkl9nkm9s9c3x4ax5h60wqwruhk7']);
  const e = ext(x);
  assert.equal(hex(pubOf(await derivePath(e, [0, 0]))).slice(2), 'cc8a4bc64d897bddc5fbc2f670f7a8ba0b386779106cf1223c6fc5d7cd6fc115');
  assert.equal(parseAddress('bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr').script, '5120a60869f0dbcf1dc659c9cecbaf8050135ea9e8cdc487053f1dc6880949dc684c');
  // la xpub suelta no dice que es Taproot: por el prefijo sería P2PKH, y quien la añade puede elegir el tipo
  const bare = spec(x);
  assert.deepEqual([bare.type, bare.fixed], ['p2pkh', false]);
  assert.deepEqual(await addrs(bare, 0, 1, 'p2tr'), ['bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr']);
  // y una clave privada en tr() no se lee: se dice que es privada
  assert.equal(parseKey('tr(xprvA1RpRA33e1JQ7ifknakTFpgNXPmW2YvmhqLQYMmrj4xJXXWYpDPS3xz7iAxn8L39njGVyuoseXzU6rcxFLJ8HFsTjSyQbLYnMpCqE2VbFWc/0/*)').why, 'xprv');
  assert.equal(parseKey('tr(a34b99f22c790c4e36b2b3c2c35a36db06226e41c692fc82b8b56ac1c540c5bd)').why, 'single');
  assert.equal(parseKey(`tr(${x}/0/*,pk(${x}/1/*))`).why, 'tree');
});

test('BIP 380/381/382/389: suma de control, rutas tras la clave y multipath', async () => {
  assert.equal(descChecksum('raw(deadbeef)'), '89f8spxm');
  assert.equal(descChecksum('raw(Ü)'), null);
  const K = 'xpub69H7F5d8KSRgmmdJg2KhpAK8SR3DjMwAdkxj3ZuxV27CprR9LgpeyGmXUbC6wb7ERfvrnKZjXoUmmDznezpbZb7ap6r1D3tgFxHmwMkQTPH';
  const WANT = ['0014326b2249e3a25d5dc60935f044ee835d090ba859', '0014af0bd98abc2f2cae66e36896a39ffe2d32984fb7', '00141fa798efd1cbf95cebf912c031b8a4a6e9fb9f27'].map(s => address(s));
  // BIP 382: wpkh con ruta /1/2/* tras la clave
  const one = spec(`wpkh([ffffffff/13']${K}/1/2/*)`);
  assert.deepEqual(one.chains, [{ path: [1, 2], role: 'recv' }]);
  assert.deepEqual(await addrs(one, 0, 3), WANT);
  // BIP 389: el mismo con <1;3>: la primera cadena es la de antes y la segunda va por /3/2/*
  const mp = spec(`wpkh([ffffffff/13h]${K}/<1;3>/2/*)`);
  assert.deepEqual(mp.chains, [{ path: [1, 2], role: 'recv' }, { path: [3, 2], role: 'change' }]);
  assert.deepEqual(await addrs(mp, 0, 3), WANT);
  const three = await addrs(spec(`wpkh(${K}/3/2/*)`), 0, 3);
  assert.deepEqual(await addrs(mp, 1, 3), three);
  // con su suma de control: buena, se admite; cambiada, no
  const d = `wpkh([ffffffff/13h]${K}/<1;3>/2/*)`, cs = descChecksum(d);
  assert.ok(parseKey(`${d}#${cs}`).ok);
  assert.equal(parseKey(`${d}#${cs.slice(0, 7)}${cs[7] === 'q' ? 'p' : 'q'}`).why, 'desc-checksum');
  assert.equal(parseKey(`${d}#`).why, 'desc-checksum');
  assert.equal(parseKey(`${d}#${cs}x`).why, 'desc-checksum');
  // BIP 381: pkh sin * (una sola dirección) no es una cartera; la derivación sí cuadra con el vector
  const K2 = 'xpub69H7F5dQzmVd3vPuLKtcXJziMEQByuDidnX3YdwgtNsecY5HRGtAAQC5mXTt4dsv9RzyjgDjAQs9VGVV6ydYCHnprc9vvaA5YtqWyL6hyds';
  assert.equal(parseKey(`pkh([bd16bee5/2147483647h]${K2}/0)`).why, 'single');
  assert.equal(await addressFor((await derivePath(ext(K2), [0])).pt, 'p2pkh'), address('76a914ebdc90806a9c4356c1c88e42216611e1cb4c1c1788ac'));
  // pk(xpub/0) del vector 3 de BIP 32 (ceros a la izquierda): la clave
  assert.equal(hex(pubOf(await derivePath(ext('xpub68NZiKmJWnxxS6aaHmn81bvJeTESw724CRDs6HbuccFQN9Ku14VQrADWgqbhhTHBaohPX4CjNLf9fq9MYo6oDaPPLPxSb7gwQN3ih19Zm4Y'), [0]))),
    '0379e45b3cf75f9c5f9befd8e9506fb962f6a9d185ac87001ec44a8d3df8d4a9e3');
  // multipath que no vale (BIP 389) y otros malformados
  for (const p of ['<>', '0>', '<0', '<0;>', '<0;1>/<2;3>']) assert.equal(parseKey(`wpkh(${K}/${p}/*)`).why, 'format', p);
  assert.equal(parseKey(`wpkh(${K}/<0;1;2>/*)`).why, 'multipath');
  assert.equal(parseKey(`wpkh([deadbeef/<0;1>]${K}/0/*)`).why, 'format');
  for (const o of ['[deadbef/0h]', '[deadbeeef/0h]', '[deadbeef/0H]', '[gaaaaaaa]', '[aaaaaaaa][aaaaaaaa]', '[deadbeef/0h/]']) assert.equal(parseKey(`wpkh(${o}${K}/0/*)`).why, 'format', o);
  assert.equal(parseKey(`wpkh(${K}/2147483648/*)`).why, 'format');
  assert.equal(parseKey(`wpkh(${K}/1aa/*)`).why, 'format');
  assert.equal(parseKey(`wpkh(${K}/*/0)`).why, 'format');
});

test('lo que no se puede seguir con una clave pública se dice con su motivo', () => {
  const K = 'xpub6ERApfZwUNrhLCkDtcHTcxd75RbzS1ed54G1LkBUHQVHQKqhMkhgbmJbZRkrgZw4koxb5JaHWkY4ALHY2grBGRjaDMzQLcgJvLJuZZvRcEL';
  const why = s => parseKey(s).why;
  assert.equal(why(`wpkh(${K}/3h/4h/5h/*)`), 'hardened');            // endurecido tras la clave: hace falta la privada
  assert.equal(why(`wpkh(${K}/0/*h)`), 'hardened');
  assert.equal(why(`wpkh(${K}/<0h;1h>/*)`), 'hardened');
  assert.equal(why(`wsh(multi(2,${K}/0/*,${K}/1/*))`), 'multisig');
  assert.equal(why(`sh(multi(2,${K}/0/*,${K}/1/*))`), 'multisig');
  assert.equal(why(`sh(wsh(pkh(${K}/0/*)))`), 'multisig');
  assert.equal(why(`addr(bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4)`), 'unsupported');
  assert.equal(why(`sh(pkh(${K}/0/*))`), 'unsupported');
  assert.equal(why(`combo(${K}/0/*)`), 'unsupported');
  assert.equal(why('wpkh(0260b2003c386519fc9eadf2b5cf124dd8eea4c4e68d5e154050a9346ea98ce600)'), 'single');
  assert.equal(why(`${K}/0`), 'single');
  assert.equal(why('tpubD6NzVbkrYhZ4XgiXtGrdW5XDAPFCL9h7we1vwNCpn8tGbBcgfVYjXyhWo4E1xkh56hjod1RhGjxbaTLV3X4FyWuejifB9jusQ46QzG87VKp'), 'network');
  // Ypub/Zpub (SLIP 132): multifirma
  const z = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
  const body = decode58(z).body.slice(); body.set([0x02, 0xaa, 0x7e, 0xd3], 0);
  assert.equal(why(encode58(body)), 'multisig');
  // un carácter cambiado en una zpub: la suma de control lo detecta y se dice que es una clave extendida
  for (const i of [10, 50, 100]) {
    const c = z[i] === 'a' ? 'b' : 'a';
    assert.equal(why(z.slice(0, i) + c + z.slice(i + 1)), 'xpub-checksum', `posición ${i}`);
  }
  assert.equal(why('hola'), 'format');
  assert.equal(why(`${z}\n${z}\n${z}`), 'xpub-bad');                 // tres claves pegadas: parece una, pero no lo es
  assert.equal(why(z + 'abc'), 'xpub-checksum');                    // con caracteres de más, la suma ya no cuadra
  assert.equal(why(z.slice(0, 90)), 'xpub-bad');                     // cortada: parece una clave, pero le falta un trozo
  assert.equal(shortKey(z), 'zpub6rFR…GutZYs');
  assert.equal(shortKey('corta'), '');
});

test('dos descriptores (recepción y cambio por separado, como Bitcoin Core) se juntan en una cartera', async () => {
  const z = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
  const r = `wpkh([73c5da0a/84h/0h/0h]${z}/0/*)`, c = `wpkh([73c5da0a/84h/0h/0h]${z}/1/*)`;
  // también juntos en una línea (una caja de una línea se come el salto, o lo cambia por un espacio)
  for (const text of [`${r}#${descChecksum(r)}\n${c}#${descChecksum(c)}`, `${c}\n${r}`, `  ${r}  \r\n\n ${c} `,
    `${r}#${descChecksum(r)}${c}#${descChecksum(c)}`, `${r}#${descChecksum(r)} ${c}#${descChecksum(c)}`, `${r}${c}`, `sh(wpkh(${z}/0/*))sh(wpkh(${z}/1/*))`]) {
    const s = spec(text);
    assert.deepEqual(s.chains, [{ path: [0], role: 'recv' }, { path: [1], role: 'change' }], text);
    if (text.startsWith('sh(')) { assert.equal(s.type, 'p2sh-p2wpkh'); continue; }
    assert.equal(s.type, 'p2wpkh');
    assert.deepEqual(await addrs(s, 1, 1), ['bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el']);
  }
  // un descriptor anidado no se parte por dentro
  assert.deepEqual(spec(`sh(wpkh(${z}/<0;1>/*))`).chains.map(x => x.role), ['recv', 'change']);
  // de claves distintas o tipos distintos: no
  assert.equal(parseKey(`${r}\npkh(${z}/1/*)`).why, 'format');
  assert.equal(parseKey(`${r}\n${r}`).why, 'format');
  // una zpub copiada en dos líneas se junta (y mismo id que entera)
  assert.equal(spec(`${z.slice(0, 50)}\n${z.slice(50)}`).id, spec(z).id);
  // la misma clave con otras cadenas es otra cartera
  assert.notEqual(spec(`wpkh(${z}/0/*)`).id, spec(z).id);
  assert.deepEqual(Object.keys(PREFIX_TYPE), ['xpub', 'ypub', 'zpub']);
});

test('300 direcciones derivadas de BIP 84: todas válidas, distintas y con su tipo', async () => {
  const s = spec('zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs');
  const t0 = performance.now();
  const seen = new Set();
  for (const [type, kind] of [['p2wpkh', 'p2wpkh'], ['p2tr', 'p2tr'], ['p2pkh', 'p2pkh']]) {
    for (const a of await addrs(s, 0, 100, type)) { assert.equal(parseAddress(a).type, kind, a); assert.ok(!seen.has(a)); seen.add(a); }
  }
  assert.ok(performance.now() - t0 < 20000, `${Math.round(performance.now() - t0)} ms`);
});
