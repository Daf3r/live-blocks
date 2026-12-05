// node --test tests/relay-seal.test.mjs — el sobre sellado entre la app y el relé: un vector fijo
// (que las dos mitades, relay/seal.mjs con node:crypto y src/seal.js con WebCrypto, dan byte a byte
// iguales), ida y vuelta, tamaños fijos, manipulación (GCM falla), clave equivocada y relleno.
// (Las repeticiones y el reloj los rechaza el relé: tests/relay-life.test.mjs.)
// El vector no es de ningún RFC: es nuestro, para que ningún cambio de formato pase sin verse.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto, { webcrypto } from 'node:crypto';
import { sealRequest, openRequest, keyring, sealKey, genSeal, fingerprint, showFp, pad, unpad, REQ_LEN, RES_LEN, REQ_PT } from '../relay/seal.mjs';
import * as web from '../src/seal.js';

const subtle = webcrypto.subtle, random = n => webcrypto.getRandomValues(new Uint8Array(n));
const sha = s => crypto.createHash('sha256').update(s).digest();
const hex = b => Buffer.from(b).toString('hex');
// el vector: claves privadas sacadas de un texto, iv fijos
const D = sha('live-blocks: clave del relé de prueba'), E = sha('live-blocks: clave efímera de prueba');
const relayEc = crypto.createECDH('prime256v1'); relayEc.setPrivateKey(D);
const PUB = relayEc.getPublicKey().toString('base64url');
const RING = keyring([{ pub: PUB, priv: D.toString('base64url') }]);
const MSG = { v: 1, op: 'me', t: 1800000000, n: 'AAAAAAAAAAAAAAAAAAAAAA', s: 'B'.repeat(43) };
const IV = Buffer.from('000102030405060708090a0b', 'hex'), IV2 = Buffer.from('0c0d0e0f1011121314151617', 'hex');
const V = {
  pub: 'BPRIvHuHOBTzUPAV_03wy3_ZNs8g9Cwe5tRb9bdwdSBrEkBKZ1AebXEspzUPd77N43IpgQ_KLUJqPm934arun5c',
  fp: '2d49c6fd8160f6ef9f621219a08b7f18',
  ikm: '9d55e19821c2a3180984fbc43024c7edddd5856070fa0de9b083e974206c5665',
  kreq: '1e9b93786a4ae7054ff49c0a19c2f194b1eb9bfc6474ba89bc9554c9818acfc9',
  kres: 'a6b883710cb324dd098df8a9ab7a245a0d0d2f751742bbcae238e5cbcf9986db',
  head: '012d49c6fd8160f6ef049f90c861587a9fa89e3da2b5db94d6c4cf81d21b2bd24c21221ff829fa50a34f3214222c23a4ad6c2c92a42bc05e06d4535a5338432f34d2338ec1d7fbc2f9a8000102030405060708090a0b',
  body: 'f5bf6cf8846de473854dc1ca1061b569670ebdd9abbdc1ca2dd20cb2d652a2ed',     // SHA-256 de los 1638 bytes
  reply: 'b050f205df73ae30d15046c34e2c0c4945e6bdb755238b41549436a9e16748c7',    // SHA-256 de los 540 bytes de { s: 200, n: 2 }
};
// la clave efímera fija, para WebCrypto (JWK con d, x, y)
async function webEph() {
  const e = crypto.createECDH('prime256v1'); e.setPrivateKey(E);
  const p = e.getPublicKey(), jwk = { kty: 'EC', crv: 'P-256', x: p.subarray(1, 33).toString('base64url'), y: p.subarray(33).toString('base64url') };
  return { privateKey: await subtle.importKey('jwk', { ...jwk, d: E.toString('base64url') }, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']),
    publicKey: await subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []) };
}

test('genSeal: la privada mide siempre 32 bytes (1 de cada 256 de Node viene con 31) y sealKey la acepta', () => {
  let zero = 0;
  for (let i = 0; i < 4000; i++) {
    const k = genSeal();
    assert.equal(Buffer.from(k.priv, 'base64url').length, 32);
    if (Buffer.from(k.priv, 'base64url')[0] === 0) zero++;
    sealKey(k);                                    // lanzaba «clave de sellado mal formada» ~1 de cada 256
  }
  assert.ok(zero >= 0);
});

test('vector: claves derivadas, cabecera y bytes exactos (calculado aparte con las primitivas)', () => {
  assert.equal(PUB, V.pub);
  assert.equal(fingerprint(PUB), V.fp);
  assert.equal(showFp(V.fp), '2d49 c6fd 8160 f6ef 9f62 1219 a08b 7f18');
  // derivación independiente: ECDH → HKDF-SHA256 con salt = epk ‖ pub y las dos etiquetas
  const eph = crypto.createECDH('prime256v1'); eph.setPrivateKey(E);
  const epk = eph.getPublicKey(), ikm = eph.computeSecret(Buffer.from(PUB, 'base64url'));
  const salt = Buffer.concat([epk, Buffer.from(PUB, 'base64url')]);
  assert.equal(hex(ikm), V.ikm);
  assert.equal(hex(crypto.hkdfSync('sha256', ikm, salt, 'live-blocks seal v1 req', 32)), V.kreq);
  assert.equal(hex(crypto.hkdfSync('sha256', ikm, salt, 'live-blocks seal v1 res', 32)), V.kres);
  const r = sealRequest(PUB, MSG, { eph: E, iv: IV });
  assert.equal(r.body.length, REQ_LEN);
  assert.equal(hex(r.body.subarray(0, 86)), V.head, 'versión 1 ‖ kid ‖ epk ‖ iv');
  assert.equal(hex(r.body.subarray(1, 9)), V.fp.slice(0, 16), 'kid = los 8 primeros bytes de la huella');
  assert.equal(hex(sha(r.body)), V.body);
  // a mano: AES-256-GCM con k_req, aad = 74 bytes de cabecera, sobre el JSON con su longitud y ceros
  const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(V.kreq, 'hex'), IV); c.setAAD(r.body.subarray(0, 74));
  const pt = Buffer.alloc(REQ_PT), j = Buffer.from(JSON.stringify(MSG)); pt.writeUInt16BE(j.length); j.copy(pt, 2);
  assert.deepEqual(Buffer.concat([c.update(pt), c.final(), c.getAuthTag()]), r.body.subarray(86));
  const o = openRequest(r.body, RING, { iv: IV2 });
  assert.deepEqual(o.msg, MSG);
  const rep = o.reply({ s: 200, n: 2 });
  assert.equal(rep.length, RES_LEN);
  assert.equal(hex(sha(rep)), V.reply);
  assert.deepEqual(r.open(rep), { s: 200, n: 2 });
});

test('la mitad de la web (WebCrypto) da los mismos bytes y abre la misma respuesta', async () => {
  const { body, open } = await web.seal(new Uint8Array(Buffer.from(PUB, 'base64url')), MSG, { subtle, eph: await webEph(), iv: new Uint8Array(IV) });
  assert.equal(body.length, web.REQ_LEN);
  assert.equal(hex(sha(body)), V.body, 'byte a byte igual que node:crypto');
  const rep = openRequest(Buffer.from(body), RING, { iv: IV2 }).reply({ s: 200, n: 2 });
  assert.equal(hex(sha(rep)), V.reply);
  assert.deepEqual(await open(new Uint8Array(rep)), { s: 200, n: 2 });
  assert.equal(await web.fingerprint(new Uint8Array(Buffer.from(PUB, 'base64url')), subtle), V.fp, 'la misma huella');
  assert.equal(web.cleanFp(' 2D49 c6fd:8160-f6ef '), '2d49c6fd8160f6ef');
});

test('ida y vuelta al azar, y siempre del mismo tamaño (diga lo que diga)', async () => {
  const k = genSeal(), ring = keyring([k]), pub = new Uint8Array(Buffer.from(k.pub, 'base64url'));
  const sizes = new Set();
  for (const msg of [{ v: 1, op: 'wipe' }, { v: 1, op: 'sub', tx: 'a'.repeat(64), e: 'https://web.push.apple.com/' + 'x'.repeat(1000) }]) {
    const w = await web.seal(pub, msg, { subtle, random });
    const o = openRequest(Buffer.from(w.body), ring);
    assert.deepEqual(o.msg, msg);
    const rep = o.reply({ s: 200, secret: 'z'.repeat(43) });
    assert.deepEqual(await w.open(new Uint8Array(rep)), { s: 200, secret: 'z'.repeat(43) });
    sizes.add(w.body.length).add(rep.length);
    const n = sealRequest(k.pub, msg);
    assert.deepEqual(openRequest(n.body, ring).msg, msg);
  }
  assert.deepEqual([...sizes].sort((a, b) => a - b), [RES_LEN, REQ_LEN]);
  // dos sobres del mismo mensaje no se parecen en nada (clave efímera e iv nuevos)
  const a = sealRequest(k.pub, MSG).body, b = sealRequest(k.pub, MSG).body;
  assert.ok(!a.subarray(9).equals(b.subarray(9)));
});

test('manipulado: cualquier byte cambiado (cabecera, iv, texto o etiqueta) no se abre', () => {
  const r = sealRequest(PUB, MSG, { eph: E, iv: IV });
  for (const [at, code] of [[0, 'VERSION'], [3, 'KID'], [9, 'POINT'], [40, null], [80, 'AUTH'], [100, 'AUTH'], [REQ_LEN - 1, 'AUTH']]) {
    const b = Buffer.from(r.body); b[at] ^= 1;
    assert.throws(() => openRequest(b, RING), e => (code ? e.code === code : ['POINT', 'AUTH'].includes(e.code)), `byte ${at}`);
  }
  assert.throws(() => openRequest(r.body.subarray(1), RING), { code: 'SIZE' });
  // la respuesta también: tocada, o la de otra petición, la app no la acepta
  const rep = openRequest(r.body, RING).reply({ s: 200 });
  const bad = Buffer.from(rep); bad[300] ^= 1;
  assert.throws(() => r.open(bad), { code: 'AUTH' });
  const other = sealRequest(PUB, MSG);
  assert.throws(() => other.open(rep), { code: 'AUTH' }, 'una respuesta solo vale para su petición');
});

test('clave equivocada: sellado para otro relé, o con el kid cambiado, no se abre', async () => {
  const other = genSeal();
  assert.throws(() => openRequest(sealRequest(other.pub, MSG).body, RING), { code: 'KID' });
  const b = sealRequest(other.pub, MSG).body;
  Buffer.from(V.fp.slice(0, 16), 'hex').copy(b, 1);                  // kid de nuestra clave, sobre para otra
  assert.throws(() => openRequest(b, RING), { code: 'AUTH' });
  // la app rechaza una respuesta sellada por quien no tiene la privada
  const w = await web.seal(new Uint8Array(Buffer.from(PUB, 'base64url')), MSG, { subtle, random });
  const fake = openRequest(Buffer.from((await web.seal(new Uint8Array(Buffer.from(other.pub, 'base64url')), MSG, { subtle, random })).body), keyring([other])).reply({ s: 200 });
  await assert.rejects(w.open(new Uint8Array(fake)));
  assert.throws(() => sealKey({ pub: other.pub, priv: D.toString('base64url') }), /no casa/);
  assert.throws(() => keyring([]), /al menos una/);
});

test('relleno: longitud fija, ceros detrás y nada más', () => {
  const p = pad({ a: 1 }, 64);
  assert.equal(p.length, 64);
  assert.deepEqual(unpad(p), { a: 1 });
  const q = Buffer.from(p); q[63] = 1;
  assert.throws(() => unpad(q), { code: 'PAD' });
  const z = Buffer.from(p); z.writeUInt16BE(70, 0);
  assert.throws(() => unpad(z), { code: 'PAD' });
  assert.throws(() => pad({ a: 'x'.repeat(100) }, 64), { code: 'BIG' });
  assert.throws(() => unpad(pad([1], 64)), { code: 'PAD' });
  assert.deepEqual(web.unpad(new Uint8Array(p)), { a: 1 });
  assert.throws(() => web.unpad(new Uint8Array(q)));
  assert.deepEqual(Buffer.from(web.pad({ a: 1 }, 64)), p, 'las dos mitades rellenan igual');
});
