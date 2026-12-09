// node --test tests/relay-input.test.mjs — lo que el relé de avisos acepta de fuera: a dónde puede
// enviar (solo servicios push conocidos: protección contra SSRF), qué IP cuenta como pública, la
// configuración por variables de entorno y las claves en disco (VAPID, sellado y etiquetas). Sin red.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkEndpoint, pushHost, isPublicIp, safeLookup, netKey, fromEnv, vapidFile, keyFiles, pinLine, DEFAULTS, TXID } from '../relay/server.mjs';
import { fingerprint } from '../relay/seal.mjs';

test('endpoints reales de cada servicio push: aceptados', () => {
  const ok = [
    'https://fcm.googleapis.com/fcm/send/dXJ0cbDcLoE:APA91bGkHNyGJ2pV_lWxqTeV8n7oP5bPZ4Mq1sR3tU6vW8xY0z',
    'https://updates.push.services.mozilla.com/wpush/v2/gAAAAABmZ3hjKzN0Q2VVY1Z4c0lYb0RqN0pqb2s',
    'https://web.push.apple.com/QGuQyavXutnMH5dkdzvz4Zr5w1rC0VHhQ0LEhdXsQkJW4Wn',
    'https://wns2-par02p.notify.windows.com/w/?token=BQYAAAD8pXjsDaEjJ3n0wQ',
    'https://FCM.googleapis.com/fcm/send/abcdefghijklmnop',                 // el host se pasa a minúsculas
    'https://fcm.googleapis.com:443/fcm/send/abcdefghijklmnop',             // :443 es el de siempre
  ];
  for (const u of ok) assert.ok(checkEndpoint(u), u);
  assert.equal(checkEndpoint('https://FCM.googleapis.com/fcm/send/abcdefghijklmnop'), 'https://fcm.googleapis.com/fcm/send/abcdefghijklmnop');
});

test('SSRF: nada fuera de los servicios push, ni trucos de URL', () => {
  const bad = [
    'http://fcm.googleapis.com/fcm/send/abcdefghijklmnop',                  // sin https
    'https://fcm.googleapis.com.evil.example/fcm/send/abcdefghij',          // sufijo falso
    'https://evil.example/https://fcm.googleapis.com/fcm/send/a',
    'https://evilfcm.googleapis.com/fcm/send/abcdefghijklmnop',
    'https://googleapis.com/fcm/send/abcdefghijklmnopqrstuv',
    'https://push.apple.com/abcdefghijklmnopqrstuvwxyz',                     // sin subdominio
    'https://xpush.apple.com/abcdefghijklmnopqrstuvwxyz',
    'https://notify.windows.com/w/?token=abcdefghijklmnop',
    'https://notify.windows.com.evil.example/w/?token=abcdef',
    'https://services.mozilla.com/wpush/v2/abcdefghijklmnop',
    'https://user:pw@fcm.googleapis.com/fcm/send/abcdefghij',               // credenciales en la URL
    'https://fcm.googleapis.com@evil.example/fcm/send/abcdefghij',
    'https://fcm.googleapis.com:8443/fcm/send/abcdefghijklmnop',            // otro puerto
    'https://fcm.googleapis.com./fcm/send/abcdefghijklmnop',                // punto final
    'https://fcm.googleapis.com\\@evil.example/fcm/send/abcdefgh',          // barra invertida
    'https://fcm.googleapis.com/fcm/send/abc def ghijklmnop',               // espacios
    'https://fcm.googleapis.com/fcm/send/ñabcdefghijklmnop',                 // no ASCII
    'https://fcm.googleapis.cöm/fcm/send/abcdefghijklmnop',                  // homógrafo
    'https://fcm.googleapis.com/fcm/send/abcdefghijklmnop#x',
    'https://142.250.184.10/fcm/send/abcdefghijklmnopqrst',                   // IP literal
    'https://[::1]/fcm/send/abcdefghijklmnopqrstuvwxyz',
    'https://127.0.0.1/abcdefghijklmnopqrstuvwxyz',
    'javascript:alert(1)//fcm.googleapis.com/abcdefgh',
    'file:///etc/passwd#fcm.googleapis.com/abcdefgh',
    '//fcm.googleapis.com/fcm/send/abcdefghijklmnop',                        // sin esquema
    'https://fcm.googleapis.com/' + 'a'.repeat(1100),                         // demasiado larga
    '', null, 42, { href: 'https://fcm.googleapis.com/fcm/send/abc' },
  ];
  for (const u of bad) assert.equal(checkEndpoint(u), null, String(u));
  assert.equal(pushHost('a.b.push.apple.com'), true, 'cualquier subdominio de push.apple.com');
  assert.equal(pushHost('eu.updates.push.services.mozilla.com'), true);
  assert.equal(pushHost('localhost'), false);
});

test('IP pública o no: redes privadas, bucle local, enlace local, CGNAT, documentación y mapeadas', () => {
  for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '198.18.0.1', '192.0.2.1', '::', '::1', 'fe80::1', 'fd00::1', 'fc00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a00:1', '64:ff9b::a00:1', '2001:db8::1', 'nope', '']) {
    assert.equal(isPublicIp(ip), false, ip);
  }
  for (const ip of ['142.250.184.10', '17.253.144.10', '2a00:1450:4003:80e::200a', '::ffff:8.8.8.8', '1.1.1.1']) assert.equal(isPublicIp(ip), true, ip);
});

test('para los límites, una IP cuenta por su red: /24 en IPv4, /64 en IPv6, y la IPv4 dentro de IPv6 como IPv4', () => {
  assert.equal(netKey('203.0.113.7'), '203.0.113.0/24');
  assert.equal(netKey('203.0.113.250'), netKey('203.0.113.7'));
  assert.notEqual(netKey('203.0.114.7'), netKey('203.0.113.7'));
  // Node da así la IPv4 de un socket de doble pila; Cloudflare puede dar cualquiera de las formas
  for (const ip of ['::ffff:203.0.113.9', '::FFFF:203.0.113.9', '::ffff:cb00:7109', '0:0:0:0:0:ffff:cb00:7109', ' 203.0.113.9 ']) assert.equal(netKey(ip), '203.0.113.0/24', ip);
  assert.equal(netKey('2001:db8:85a3:8d3:1319:8a2e:370:7348'), '2001:db8:85a3:8d3::/64');
  for (const ip of ['2001:db8:85a3:8d3::1', '2001:0DB8:85A3:08D3:ffff:ffff:ffff:ffff', '2001:db8:85a3:8d3:0:0:0:2', '2001:db8:85a3:8d3::1%eth0']) assert.equal(netKey(ip), '2001:db8:85a3:8d3::/64', ip);
  assert.notEqual(netKey('2001:db8:85a3:8d4::1'), netKey('2001:db8:85a3:8d3::1'), 'otro /64');
  assert.equal(netKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(netKey('::1'), '0:0:0:0::/64');
  assert.notEqual(netKey('::ffff:1.2.3.4'), netKey('::1.2.3.4'), 'solo ::ffff:0:0/96 es una IPv4');
  for (const bad of ['', 'nope', '1.2.3', '1.2.3.4.5', '2001:db8', null, undefined, 42, {}, '203.0.113.7, 10.0.0.1']) assert.equal(netKey(bad), '', String(bad));
});

test('safeLookup no deja resolver a una dirección interna', async () => {
  const one = await new Promise(r => safeLookup('localhost', {}, (e, a) => r({ e, a })));
  assert.equal(one.e?.code, 'ENOTPUBLIC');
  const all = await new Promise(r => safeLookup('localhost', { all: true }, (e, a) => r({ e, a })));
  assert.equal(all.e?.code, 'ENOTPUBLIC');
});

test('configuración: valores por defecto pensados para una VPS pequeña, y lo raro no arranca', () => {
  const c = fromEnv({});
  assert.equal(c.host, '127.0.0.1', 'solo en local: Caddy pone el https delante');
  assert.equal(c.port, 8787);
  assert.equal(c.mempool, 'https://mempool.polarzero.dev', 'el nodo está en otra máquina: nunca localhost por defecto');
  assert.deepEqual(c.origins, ['https://live-blocks.polarzero.dev']);
  assert.equal(c.devLocal, false);
  assert.equal(c.maxSubs, 2000); assert.equal(c.maxTxids, 6000); assert.equal(DEFAULTS.perSub, 20);
  assert.equal(c.ttl, 72 * 3600e3);
  assert.equal(c.lookupsPerMin, 40, 'consultas tx a tx al nodo: 40 por minuto en total');
  assert.equal(fromEnv({ NODE_LOOKUPS_PER_MIN: '10' }).lookupsPerMin, 10, 'y se puede bajar si el nodo va justo');
  assert.equal(DEFAULTS.lookupsPerHour, 600); assert.equal(DEFAULTS.lookupsPerKeyHour, 60);
  assert.equal(DEFAULTS.maxWalk, 20, 'tras estar parado, 20 bloques de golpe como mucho');
  assert.equal(DEFAULTS.softTtl, 6 * 3600e3); assert.equal(DEFAULTS.maxUnchecked, 100);
  assert.ok(DEFAULTS.globalCreatesPerHour <= 250, 'llenar el relé de suscripciones lleva horas, no una');
  assert.equal(c.ipHeader, 'cf-connecting-ip');
  assert.equal(fromEnv({ STATE_DIRECTORY: '/var/lib/live-blocks-relay' }).stateDir, '/var/lib/live-blocks-relay');
  assert.equal(fromEnv({ IP_HEADER: '' }).ipHeader, '', 'se puede no leer ninguna cabecera de IP');
  assert.equal(fromEnv({ MEMPOOL_URL: 'https://mempool.space/api/' }).mempool, 'https://mempool.space/api');
  assert.deepEqual(fromEnv({ ALLOW_ORIGIN: 'https://a.example, https://b.example:8443' }).origins, ['https://a.example', 'https://b.example:8443']);
  assert.equal(fromEnv({ DEV_LOCALHOST: '1' }).devLocal, true);
  for (const env of [{ PORT: '0' }, { PORT: 'x' }, { MAX_SUBS: '-1' }, { MAX_TXIDS: '1.5' }, { TTL_HOURS: '100' }, { NODE_LOOKUPS_PER_MIN: '0' }, { ALLOW_ORIGIN: 'http://evil.example' }, { ALLOW_ORIGIN: '*' },
    { VAPID_SUBJECT: 'yo' }, { MEMPOOL_URL: 'ftp://x' }, { MEMPOOL_URL: 'https://x/../y' }]) assert.throws(() => fromEnv(env), JSON.stringify(env));
  assert.ok(TXID.test('ab'.repeat(32)) && !TXID.test('AB'.repeat(32)));
});

test('claves VAPID en disco: se crean una vez, con permisos 0600, y no se pisan', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-relay-keys-'));
  try {
    const a = vapidFile(dir), f = path.join(dir, 'vapid.json');
    assert.equal(a.created, true);
    assert.equal(fs.statSync(f).mode & 0o777, 0o600);
    const b = vapidFile(dir);
    assert.equal(b.created, false);
    assert.equal(b.keys.publicKey, a.keys.publicKey, 'la segunda vez se leen, no se regeneran');
    fs.writeFileSync(f, '{"publicKey":"x"}');
    assert.throws(() => vapidFile(dir), /no vale/, 'un archivo roto no se sustituye en silencio');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('las tres claves: cada una en su archivo 0600, se crean una vez, y la de sellado se rota sin cortar', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-relay-keys-'));
  try {
    const a = keyFiles(dir);
    assert.deepEqual(a.created, ['vapid.json', 'seal.json', 'tag.key']);
    for (const f of ['vapid.json', 'seal.json', 'tag.key']) assert.equal(fs.statSync(path.join(dir, f)).mode & 0o777, 0o600, f);
    assert.equal(a.tagKey.length, 32);
    assert.notEqual(a.tagKey.toString('base64url'), a.vapid.privateKey, 'la de etiquetas no es la VAPID');
    const b = keyFiles(dir);
    assert.deepEqual(b.created, []);
    assert.deepEqual(b.seal, a.seal); assert.ok(b.tagKey.equals(a.tagKey));
    assert.equal(pinLine(a.seal), `export const RELAY_KEYS = ['${a.seal[0].pub}'];`);
    // rotación: la nueva delante, la vieja sigue valiendo hasta quitarla
    const r = keyFiles(dir, { rotate: true });
    assert.equal(r.seal.length, 2); assert.equal(r.seal[1].pub, a.seal[0].pub);
    assert.equal(pinLine(r.seal), `export const RELAY_KEYS = ['${r.seal[0].pub}', '${a.seal[0].pub}'];`);
    const fp = fingerprint(a.seal[0].pub).match(/.{4}/g).join(' ');
    const d = keyFiles(dir, { drop: fp });
    assert.deepEqual(d.seal.map(k => k.pub), [r.seal[0].pub]);
    assert.throws(() => keyFiles(dir, { drop: fingerprint(r.seal[0].pub) }), /única/);
    assert.throws(() => keyFiles(dir, { drop: '0000' }), /ninguna/);
    const raw = fs.readFileSync(path.join(dir, 'seal.json'), 'utf8');
    fs.writeFileSync(path.join(dir, 'seal.json'), raw.replace(/"priv":"[^"]+"/, '"priv":"AAAA"'));
    assert.throws(() => keyFiles(dir), /no vale/, 'una clave de sellado rota no se sustituye en silencio');
    fs.writeFileSync(path.join(dir, 'seal.json'), raw);
    fs.writeFileSync(path.join(dir, 'tag.key'), 'corta\n');
    assert.throws(() => keyFiles(dir), /no vale/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
