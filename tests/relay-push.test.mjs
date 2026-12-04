// node --test tests/relay-push.test.mjs — el cifrado y la firma del relé de avisos (relay/push.mjs)
// contra los vectores oficiales: RFC 8291 §5 y Apéndice A (mensaje cifrado byte a byte, con todos los
// valores intermedios) y RFC 8292 §2.4 (un JWT VAPID de ejemplo que debe verificarse con su clave).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { b64u, bytesOf, validPoint, genVapid, loadVapid, jwtSign, jwtVerify, vapidAuth, derive, encrypt, decrypt, message, PAD } from '../relay/push.mjs';

const d = b64u.dec;
// RFC 8291, Apéndice A (los valores llevan espacios en el RFC: b64u.dec los quita)
const A = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIg Dll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcx aOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  ecdh: 'kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs',
  prkKey: 'Snr3JMxaHVDXHWJn5wdC52WjpCtd2EIEGBykDcZW32k',
  keyInfo: 'V2ViUHVzaDogaW5mbwAEJXGyvs3942BVG q8e0PTNNmwR zr5VX4m8t7GGpTM5FzFo7OLr4BhZe9MEebhuPI-OztV3 ylkYfpJGmQ22ggCLDgT-M_SrDepxkU21WCP3O1SUj0Ew bZIHMtu5pZpTKGSCIA5Zent7wmC6HCJ5mFgJkuk5cwAv MBKiiujwa7t45ewP',
  ikm: 'S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg',
  prk: '09_eUZGrsvxChDCGRCdkLiDXrReGOEVeSCdCcPBSJSc',
  cekInfo: 'Q29udGVudC1FbmNvZGluZzogYWVzMTI4Z2NtAA',
  cek: 'oIhVW04MRdy2XN9CiKLxTg',
  nonceInfo: 'Q29udGVudC1FbmNvZGluZzogbm9uY2UA',
  nonce: '4h_95klXJ5E_qnoN',
  header: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z 9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml mlMoZIIgDll6e3vCYLocInmYWAmS6Tlz AC8wEqKK6PBru3jl7A8',
  padded: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0 byBiZSBhIHdhdGVybWVsb24C',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrd irN6GcG7sFz1y1sqLgVi1VhjVkHsUoEs bI_0LpXMuGvnzQ',
};
// RFC 8291 §5: el cuerpo completo del POST
const BODY = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN';
const ua = { p256dh: b64u.enc(d(A.uaPublic)), auth: A.auth };

test('RFC 8291 Apéndice A: cada valor intermedio coincide', () => {
  assert.equal(d(A.plaintext).toString(), 'When I grow up, I want to be a watermelon');
  const as = crypto.createECDH('prime256v1'); as.setPrivateKey(d(A.asPrivate));
  assert.deepEqual(as.getPublicKey(), d(A.asPublic), 'as_public sale de as_private');
  const ecdh = as.computeSecret(d(A.uaPublic));
  assert.deepEqual(ecdh, d(A.ecdh), 'ecdh_secret');
  const ua2 = crypto.createECDH('prime256v1'); ua2.setPrivateKey(d(A.uaPrivate));
  assert.deepEqual(ua2.computeSecret(d(A.asPublic)), d(A.ecdh), 'el receptor llega al mismo secreto');
  const v = derive({ ecdh, auth: d(A.auth), uaPub: d(A.uaPublic), asPub: d(A.asPublic), salt: d(A.salt) });
  for (const k of ['prkKey', 'keyInfo', 'ikm', 'prk', 'cekInfo', 'cek', 'nonceInfo', 'nonce']) assert.deepEqual(v[k], d(A[k]), k);
});

test('RFC 8291 §5: el cuerpo cifrado sale idéntico byte a byte (cabecera de 86 B + cifrado)', () => {
  const body = encrypt(d(A.plaintext), ua, { asPrivate: d(A.asPrivate), salt: d(A.salt) });
  assert.deepEqual(body, d(BODY));
  // 86 de cabecera + 41 del texto + 1 delimitador + 16 de etiqueta. El ejemplo del RFC pone
  // «Content-Length: 145», pero el cuerpo que imprime decodifica a 144 bytes: es una errata del texto.
  assert.equal(d(BODY).length, 144);
  assert.equal(body.length, 86 + 41 + 1 + 16);
  assert.deepEqual(body.subarray(0, 86), d(A.header));
  assert.deepEqual(body.subarray(86), d(A.ciphertext));
  // y se descifra con la clave privada del navegador
  assert.equal(decrypt(d(BODY), { uaPrivate: d(A.uaPrivate), uaPublic: ua.p256dh, auth: A.auth }).toString(), 'When I grow up, I want to be a watermelon');
  // el relleno del Apéndice A: contenido ‖ 0x02
  assert.deepEqual(Buffer.concat([d(A.plaintext), Buffer.from([2])]), d(A.padded));
});

test('cifrado normal: clave efímera y salt nuevos en cada aviso, relleno fijo y descifrable', () => {
  const r = crypto.createECDH('prime256v1'); r.generateKeys();
  const sub = { p256dh: b64u.enc(r.getPublicKey()), auth: b64u.enc(crypto.randomBytes(16)) };
  const tx = 'ab'.repeat(32), m1 = encrypt(message(tx, 927123), sub, { padTo: PAD }), m2 = encrypt(message(tx, 9), sub, { padTo: PAD });
  assert.equal(m1.length, 86 + PAD + 16);
  assert.equal(m1.length, m2.length, 'mismo tamaño aunque cambie el contenido');
  assert.notDeepEqual(m1.subarray(0, 86), m2.subarray(0, 86), 'salt y clave efímera distintos');
  const got = JSON.parse(decrypt(m1, { uaPrivate: r.getPrivateKey(), uaPublic: sub.p256dh, auth: sub.auth }).toString());
  assert.deepEqual(got, { v: 1, tx, h: 927123 });
  // un byte cambiado en el cifrado: AES-GCM lo rechaza
  const bad = Buffer.from(m1); bad[100] ^= 1;
  assert.throws(() => decrypt(bad, { uaPrivate: r.getPrivateKey(), uaPublic: sub.p256dh, auth: sub.auth }));
});

test('el aviso solo lleva txid y altura, validados', () => {
  assert.deepEqual(JSON.parse(message('00'.repeat(32), 1)), { v: 1, tx: '00'.repeat(32), h: 1 });
  for (const [tx, h] of [['AB'.repeat(32), 1], ['ab'.repeat(31), 1], ['ab'.repeat(32), 0], ['ab'.repeat(32), 1.5], ['ab'.repeat(32), 1e9]]) assert.throws(() => message(tx, h));
});

test('claves de la suscripción: punto en la curva P-256 y tamaños exactos', () => {
  assert.ok(validPoint(d(A.uaPublic)));
  const off = Buffer.from(d(A.uaPublic)); off[64] ^= 1;
  assert.equal(validPoint(off), false, 'fuera de la curva');
  assert.equal(validPoint(Buffer.concat([Buffer.from([4]), Buffer.alloc(64)])), false);
  assert.equal(validPoint(d(A.uaPublic).subarray(0, 33)), false, 'comprimida o corta');
  assert.throws(() => encrypt('x', { p256dh: b64u.enc(off), auth: A.auth }), /p256dh/);
  assert.throws(() => encrypt('x', { p256dh: ua.p256dh, auth: 'AAAA' }), /auth/);
  assert.equal(bytesOf('BTBZMqHH6r4Tts7J_aSIgg', 16).length, 16);
  assert.equal(bytesOf('BTBZMqHH6r4Tts7J_aSIgg==', 16).length, 16, 'admite el relleno');
  assert.equal(bytesOf('BTBZMqHH6r4Tts7J+aSIgg', 16), null, 'base64 normal, no url');
  assert.equal(bytesOf('BTBZMqHH6r4Tts7J_aSI', 16), null, 'corto');
  assert.equal(bytesOf(123, 16), null);
});

test('RFC 8292 §2.4: el JWT de ejemplo se verifica con su clave, y uno tocado no', () => {
  const t = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJodHRwczovL3B1c2guZXhhbXBsZS5uZXQiLCJleHAiOjE0NTM1MjM3NjgsInN1YiI6Im1haWx0bzpwdXNoQGV4YW1wbGUuY29tIn0.i3CYb7t4xfxCDquptFOepC9GAu_HLGkMlMuCGSK2rpiUfnK9ojFwDXb1JrErtmysazNjjvW2L9OkSSHzvoD1oA';
  const k = 'BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs';
  assert.deepEqual(jwtVerify(t, k), { aud: 'https://push.example.net', exp: 1453523768, sub: 'mailto:push@example.com' });
  // la JWK de la figura 2 es esa misma clave
  assert.equal(b64u.enc(d(k).subarray(1, 33)), 'DUfHPKLVFQzVvnCPGyfucbECzPDa7rWbXriLcysAjEc');
  assert.equal(b64u.enc(d(k).subarray(33)), 'F6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs');
  const parts = t.split('.');
  assert.equal(jwtVerify([parts[0], b64u.enc(Buffer.from('{"aud":"https://evil.example","exp":1453523768}')), parts[2]].join('.'), k), null, 'claims cambiados');
  assert.equal(jwtVerify(t, genVapid().publicKey), null, 'otra clave');
});

test('VAPID propio: par nuevo, JWT ES256 con aud = origen del servicio, exp ≤ 24 h y contacto', () => {
  const keys = genVapid();
  assert.equal(d(keys.publicKey).length, 65);
  assert.equal(d(keys.privateKey).length, 32);
  const vk = loadVapid(keys), now = 1_800_000_000_000;
  const h = vapidAuth(vk, 'https://fcm.googleapis.com/fcm/send/abc:def', { sub: 'https://live-blocks.polarzero.dev', now });
  const m = /^vapid t=([\w-]+\.[\w-]+\.[\w-]+), k=([\w-]+)$/.exec(h);
  assert.ok(m, h);
  assert.equal(m[2], keys.publicKey);
  const c = jwtVerify(m[1], m[2]);
  assert.deepEqual(c, { aud: 'https://fcm.googleapis.com', exp: now / 1000 + 12 * 3600, sub: 'https://live-blocks.polarzero.dev' });
  assert.deepEqual(JSON.parse(d(m[1].split('.')[0])), { typ: 'JWT', alg: 'ES256' });
  assert.equal(d(m[1].split('.')[2]).length, 64, 'firma r‖s de 64 bytes (JWS), no DER');
  assert.ok(jwtVerify(jwtSign(vk, { a: 1 }), keys.publicKey));
  // un par que no casa, o basura, no arranca
  assert.throws(() => loadVapid({ publicKey: keys.publicKey, privateKey: genVapid().privateKey }), /no corresponde/);
  assert.throws(() => loadVapid({ publicKey: 'x', privateKey: keys.privateKey }), /no válidas/);
});
