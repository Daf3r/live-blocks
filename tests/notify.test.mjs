// node --test tests/notify.test.mjs — qué sistema es a efectos de avisos (notify.js: platform) y que
// para cada uno haya una frase honesta de lo que llega (reach) y de dónde mirar si no se ve (osHint).
import test from 'node:test';
import assert from 'node:assert/strict';
import { platform, reach, osHint } from '../src/notify.js';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipadDesk: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
};

test('iPhone: en Safari no hay notificaciones; con la app de la pantalla de inicio, sí', () => {
  assert.equal(platform({ ua: UA.iphone, notification: false, sw: true }), 'ios-tab');
  assert.equal(platform({ ua: UA.iphone, standalone: true, notification: true, sw: true }), 'ios-app');
  assert.equal(platform({ ua: UA.iphone, standalone: true, notification: false }), 'ios-tab', 'instalada pero en un iOS sin notificaciones web (< 16.4)');
});

test('iPad que se presenta como Mac: se le reconoce por la pantalla táctil', () => {
  assert.equal(platform({ ua: UA.ipadDesk, maxTouchPoints: 5, notification: false }), 'ios-tab');
  assert.equal(platform({ ua: UA.ipadDesk, maxTouchPoints: 0, notification: true, sw: true }), 'desktop', 'un Mac de verdad');
});

test('Android, ordenadores y navegadores sin notificaciones', () => {
  assert.equal(platform({ ua: UA.android, notification: true, sw: true }), 'android');
  for (const ua of [UA.winChrome, UA.macChrome, UA.firefox]) assert.equal(platform({ ua, notification: true, sw: true }), 'desktop');
  assert.equal(platform({ ua: UA.firefox, notification: true, sw: false }), 'desktop', 'Firefox privado: sin service worker, con Notification');
  assert.equal(platform({ ua: UA.winChrome }), 'none');
});

test('cada caso tiene su frase, y las que pueden fallar sin servidor lo dicen', () => {
  for (const p of ['desktop', 'android', 'ios-app', 'ios-tab', 'mobile', 'none']) assert.ok(reach(p).length > 20, p);
  for (const p of ['desktop', 'android', 'ios-app', 'mobile']) {
    assert.match(reach(p), /No hay servidor de avisos/, `${p}: sin relé, dice que con la app cerrada no llega`);
    assert.match(reach(p, true), /Avisarme aunque cierre la app/, `${p}: con relé, dice cómo se activa`);
    assert.doesNotMatch(reach(p, true), /No hay servidor/);
  }
  assert.match(reach('ios-tab'), /pantalla de inicio/);
  assert.match(osHint('desktop', UA.macChrome), /Ajustes del Sistema/);
  assert.match(osHint('desktop', UA.winChrome), /No molestar/);
  assert.match(osHint('android'), /Chrome/);
  assert.match(osHint('ios-app'), /Concentración/);
});
