// node --test tests/avisos.test.mjs — un solo control «Avisos» con una sola manera de decirlo
// (Apagados · Con la app abierta · También cerrada), sin guardar nada nuevo, y «Qué sale y quién lo
// ve» en tres líneas cortas que dicen lo mismo que el detalle (push.js). Lo puro se ejecuta; el
// cableado se comprueba leyendo los fuentes, sin navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { privacyShort, pingRunner } from '../src/pushcard.js';
import { privacyLines, RELAY_VIA } from '../src/push.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const words = t => t.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;

test('«Qué sale y quién lo ve»: tres líneas, menos de 70 palabras, y los mismos hechos que el detalle', () => {
  const l = privacyShort({ host: 'push.polarzero.dev', own: null, svc: 'apple' });
  assert.equal(l.length, 3, 'quién · qué ve: el servidor de avisos, quien va delante y el servicio push');
  assert.ok(words(l.join(' ')) < 70, `${words(l.join(' '))} palabras`);
  assert.match(l[0], /^push\.polarzero\.dev · .*txid.*dirección de avisos.*sobre sellado/);
  assert.match(l[0], /huella, no el txid/); assert.match(l[0], /72 h/);
  assert.match(l[1], new RegExp(`^${RELAY_VIA}, delante · tu IP, la hora y un paquete de tamaño fijo`));
  assert.match(l[2], /^Apple · .*cuándo; no qué dice \(va cifrado\)/);
  // lo que afirma la versión corta lo afirma también la larga (la que sigue a un toque, en «Más detalle»)
  const full = privacyLines('push.polarzero.dev', RELAY_VIA).join(' ');
  for (const fact of [/sobre sellado/, /huella con clave/, /72 h/, /IP, la hora y un paquete de tamaño fijo/]) assert.match(full, fact);
  // con tu propio servidor de avisos no hay nadie delante: esa línea no sale
  const own = privacyShort({ host: 'mio.example', own: { url: 'https://mio.example' }, svc: '' });
  assert.equal(own.length, 2);
  assert.match(own[1], /^El servicio push de tu navegador · /);
});

test('un control, tres niveles, y lo guardado no cambia: lb.notify y lb.pauto', () => {
  const av = read('src/avisos.js');
  assert.match(av, /\[T`Apagados`, T`Con la app abierta`, T`También cerrada`\]\.map\(/, 'los tres nombres, una vez');
  assert.match(av, /const level = \(\) => \(.*push\?\.auto \? 'closed' : watch\.notify\.want \? 'open' : 'off'\);/);
  assert.ok(!/store\.(set|get|del)\('lb\.(?!wake)/.test(av), 'avisos.js no guarda nada suyo (solo lb.wake, de «Pantalla encendida»)');
  // la primera vez, «También cerrada» enseña qué sale y espera a «Activar»; nada se envía antes
  const set = av.slice(av.indexOf('async function setLevel'), av.indexOf('// El control:'));
  const ask = set.indexOf('asking = true; update(); return;'), on = set.indexOf('push.on(');
  assert.ok(ask > 0 && on > ask, 'el consentimiento va antes que push.on');
  assert.match(set, /!ok && !push\.consented && !push\.auto && !push\.active/);
  // dejar «También cerrada» quita las txs del servidor de avisos
  assert.match(set, /push\?\.setAuto\(false\);\s*await dropPush\(\);/);
});

test('ningún otro panel tiene su propio interruptor de avisos ni otro nombre para lo mismo', () => {
  const follow = read('src/follow.js'), addrs = read('src/addrs.js'), main = read('src/main.js'), tx = read('src/tx.js');
  for (const [name, src] of [['follow.js', follow], ['addrs.js', addrs]]) assert.ok(!/notify\??\.set\(/.test(src), `${name} cambia lb.notify por su cuenta`);
  assert.match(follow, /control\?\.\(\)/, '«Siguiendo» enseña el mismo control');
  assert.match(main, /control: \(\) => avisos\.control\(\)/);
  for (const [name, src] of [['main.js', main], ['follow.js', follow], ['addrs.js', addrs], ['tx.js', tx], ['avisos.js', read('src/avisos.js')], ['pushcard.js', read('src/pushcard.js')], ['alerts.js', read('src/alerts.js')]]) {
    for (const old of ['Sonido y avisos', 'Avisar al confirmarse', 'Avisarme aunque cierre la app', 'Avisos del sistema', 'T`Alertas`']) {
      assert.ok(!src.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n').includes(old), `${name}: queda «${old}»`);
    }
  }
  // ⚙ abre Ajustes (una sola pantalla) y «Servidor» es una fila suya
  assert.match(main, /\$\('settings'\)\.onclick = \(\) => openCfg\(\);/);
  assert.match(read('src/settings.js'), /srvB\.onclick = \(\) => \{ tools\.close\(false\); openServers\(\); \};/);
  // el interruptor «Sonido» está en un solo sitio (Ajustes → Sonido)
  assert.equal((main.match(/sound\.set\(/g) || []).length, 0, 'main.js ya no tiene su propio «Sonido»');
});

test('la prueba cancelada no anuncia ni escucha respuestas tardías de otro relé', async () => {
  const events = [];
  let resolve, subscriptions = 0;
  const done = new Promise(fn => { resolve = fn; });
  const ping = pingRunner({ ping: () => done, onPing: () => { subscriptions++; } }, text => events.push(text));
  const task = ping.run();
  ping.stop();
  resolve({ ok:true, svc:'apple' });
  await task;
  assert.equal(subscriptions,0);
  assert.deepEqual(events,['Enviando la prueba…']);
});
