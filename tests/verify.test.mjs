import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHeader, bitsToTarget, merkleRoot, verifyBlock, sha256d, sha256js, usesSubtle, hexToBytes, bytesToHex } from '../src/verify.js';

// Vectores reales de la cadena de Bitcoin (encabezados de 80 bytes y txids).
const GEN = { id: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
  header: '0100000000000000000000000000000000000000000000000000000000000000000000003ba3edfd7a7b12b27ac72c3e67768f617fc81bc3888a51323a9fb8aa4b1e5e4a29ab5f49ffff001d1dac2b7c',
  txids: ['4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b'] };
const B170 = { id: '00000000d1145790a8694403d4063f323d499e655c83426834d4ce2f8dd4a2ee',
  header: '0100000055bd840a78798ad0da853f68974f3d183e2bd1db6a842c1feecf222a00000000ff104ccb05421ab93e63f8c3ce5c2c2e9dbb37de2764b3a3175c8166562cac7d51b96a49ffff001d283e9e70',
  txids: ['b1fea52486ce0c62bb442b530a3f0132b826c74e473d1f2c220bfa78111c5082', 'f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16'],
  prev: '000000002a22cfee1f2c846adbd12b3e183d4f97683f85dad08a79780a84bd55' };
const B586 = { id: '000000000d0d23516c5efd3af4eb951603bb30b2c93884b522a318b30e918ee7',     // 3 txs: la última hoja se duplica
  header: '0100000038babc9586a5fcd60713573494f4377e7c401c33aa24729a4f6cff46000000004d5969c0d10dcce60868fee4d4de80ba5ef38abaeed8a75daa63e48c963d7b1950476f49ffff001d2d979137',
  txids: ['d45724bacd1480b0c94d363ebf59f844fb54e60cdfda0cd38ef67154e9d0bc43', '4d6edbeb62735d45ff1565385a8b0045f066055c9425e21540ea7a8060f08bf2', '6bf363548b08aa8761e278be802a2d84b8e40daefe8150f9af7dd7b65a0de49f'],
  prev: '0000000046ff6c4f9a7224aa331c407c7e37f49434571307d6fca58695bcba38', merkle: '197b3d968ce463aa5da7d8eeba8af35eba80ded4e4fe6808e6cc0dd1c069594d' };

test('sha256d y hex', async () => {
  assert.equal(bytesToHex(await sha256d(hexToBytes(''))), '5df6e0e2761359d30a8275058e299fcc0381534545f55cf43e41983f5d4c9456');
  assert.throws(() => hexToBytes('zz')); assert.throws(() => hexToBytes('abc'));
});

test('parseHeader lee los campos del génesis y rechaza lo que no mide 80 bytes', () => {
  const h = parseHeader(GEN.header);
  assert.equal(h.version, 1); assert.equal(h.prev, '0'.repeat(64));
  assert.equal(h.merkle, GEN.txids[0]); assert.equal(h.time, 1231006505); assert.equal(h.bits, 0x1d00ffff); assert.equal(h.nonce, 2083236893);
  for (const bad of [null, undefined, '', 'xyz', GEN.header.slice(2), GEN.header + '00', GEN.header.replace('3b', 'zz'), 42]) assert.equal(parseHeader(bad), null);
});

test('bitsToTarget: dificultad 1, un ejemplo clásico y valores inválidos', () => {
  assert.equal(bitsToTarget(0x1d00ffff), 0xffffn << 208n);
  assert.equal(bitsToTarget(0x1b0404cb).toString(16), '404cb' + '0'.repeat(48));
  assert.equal(bitsToTarget(0x03123456), 0x123456n); assert.equal(bitsToTarget(0x02123456), 0x1234n);
  for (const bad of [0, 0x1d000000, 0x1d800000, 0xff00ffff, -1, 1.5, NaN, '1d00ffff']) assert.equal(bitsToTarget(bad), null);
});

test('merkleRoot: 1, 2 y 3 txs (hoja impar duplicada)', async () => {
  assert.equal(await merkleRoot(GEN.txids), GEN.txids[0]);
  assert.equal(await merkleRoot(B170.txids), parseHeader(B170.header).merkle);
  assert.equal(await merkleRoot(B586.txids), B586.merkle);
  assert.notEqual(await merkleRoot(B586.txids.slice(0, 2)), B586.merkle);
  await assert.rejects(merkleRoot([])); await assert.rejects(merkleRoot(['abc']));
});

test('merkleRoot avisa del progreso en listas largas', async () => {
  const ids = Array.from({ length: 600 }, (_, i) => i.toString(16).padStart(64, '0'));
  const seen = [];
  await merkleRoot(ids, (d, t) => seen.push([d, t]));
  assert.ok(seen.length >= 2); assert.equal(seen[0][1], 599); assert.ok(seen.every(([d, t]) => d <= t));
});

test('verifyBlock: génesis, 170 y 586 pasan las cuatro', async () => {
  const g = await verifyBlock({ ...GEN, isGenesis: true });
  assert.deepEqual([g.hash.ok, g.pow.ok, g.merkle.ok, g.prev.ok], [true, true, true, true]);
  for (const B of [B170, B586]) {
    const r = await verifyBlock({ id: B.id, header: B.header, txids: B.txids, prevId: B.prev });
    assert.deepEqual([r.hash.ok, r.pow.ok, r.merkle.ok, r.prev.ok], [true, true, true, true]);
  }
});

test('verifyBlock detecta cada mentira por separado', async () => {
  // otro id
  let r = await verifyBlock({ id: GEN.id, header: B170.header, txids: B170.txids, prevId: B170.prev });
  assert.deepEqual([r.hash.ok, r.pow.ok, r.merkle.ok, r.prev.ok], [false, null, null, null]);   // un encabezado ajeno (aunque válido) no dice nada de este bloque
  assert.equal(r.pow.why, 'encabezado ajeno');
  // nonce cambiado: ya no es el encabezado de ese id
  r = await verifyBlock({ id: B170.id, header: B170.header.slice(0, 152) + '00000000', txids: B170.txids, prevId: B170.prev });
  assert.deepEqual([r.hash.ok, r.pow.ok], [false, null]);
  // un «bloque» coherente pero sin trabajo: el id es el hash de su encabezado, y no baja del objetivo
  const lazy = B170.header.slice(0, 152) + '00000000', lazyId = bytesToHex((await sha256d(hexToBytes(lazy))).reverse());
  r = await verifyBlock({ id: lazyId, header: lazy, txids: B170.txids, prevId: B170.prev });
  assert.deepEqual([r.hash.ok, r.pow.ok, r.merkle.ok, r.prev.ok], [true, false, true, true]);
  // una tx cambiada, quitada o en otro orden
  for (const ids of [[B170.txids[0], GEN.txids[0]], [B170.txids[0]], [...B170.txids].reverse()]) {
    r = await verifyBlock({ id: B170.id, header: B170.header, txids: ids, prevId: B170.prev });
    assert.deepEqual([r.hash.ok, r.pow.ok, r.merkle.ok], [true, true, false]);
  }
  // no enlaza con el anterior cargado
  r = await verifyBlock({ id: B170.id, header: B170.header, txids: B170.txids, prevId: GEN.id });
  assert.equal(r.prev.ok, false);
});

test('verifyBlock dice lo que no pudo comprobar', async () => {
  let r = await verifyBlock({ id: B170.id, header: B170.header, txids: null });
  assert.deepEqual([r.hash.ok, r.pow.ok, r.merkle.ok, r.prev.ok], [true, true, null, null]);
  assert.equal(r.merkle.why, 'sin lista de txs'); assert.equal(r.prev.why, 'anterior no cargado');
  r = await verifyBlock({ id: B170.id, header: null, txids: B170.txids, prevId: B170.prev });
  assert.deepEqual([r.hash.ok, r.pow.ok, r.merkle.ok, r.prev.ok], [null, null, null, null]);
  r = await verifyBlock({ id: B170.id, header: 'no es hex', txids: B170.txids });
  assert.equal(r.hash.why, 'encabezado no válido');
  r = await verifyBlock({ id: B170.id, header: B170.header, txids: ['<script>'] });
  assert.equal(r.merkle.ok, false);
});

test('el SHA-256 propio (sin crypto.subtle) da lo mismo que el del sistema', async () => {
  assert.equal(usesSubtle, true);
  assert.equal(bytesToHex(sha256js(new Uint8Array())), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(bytesToHex(sha256js(new TextEncoder().encode('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  for (const n of [1, 55, 56, 63, 64, 65, 80, 119, 120, 1000]) {
    const m = Uint8Array.from({ length: n }, (_, i) => (i * 31 + n) & 255);
    assert.equal(bytesToHex(sha256js(m)), bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', m))), 'longitud ' + n);
  }
  assert.equal(bytesToHex(sha256js(sha256js(hexToBytes(GEN.header))).reverse()), GEN.id);
});
