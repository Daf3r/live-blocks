// Línea «WS:» de «Copiar diagnóstico»: solo cifras (intentos, aperturas, cierres, pérdidas, código del último cierre,
// tiempos), sin nombres de servidor ni direcciones. Sin navegador: se comprueba el cableado en el código.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const API = readFileSync(new URL('../src/api.js', import.meta.url), 'utf8');
const DIAGNOSTICS = readFileSync(new URL('../src/diagnostics.js', import.meta.url), 'utf8');

test('api.js cuenta intentos, aperturas, cierres y pérdidas del WebSocket', () => {
  assert.match(API, /this\.wsd = \{ tries: 0, opens: 0, closes: 0, lost: 0 \}/);
  assert.match(API, /this\.wsd\.tries\+\+/);
  assert.match(API, /this\.wsd\.opens\+\+/);
  assert.match(API, /this\.wsd\.closes\+\+/);
  assert.match(API, /this\.wsd\.lost\+\+/);
  assert.match(API, /wsd: \{ \.\.\.this\.wsd, now: Date\.now\(\)/);
});

test('el diagnóstico incluye la línea WS: sin datos del servidor', () => {
  assert.match(DIAGNOSTICS, /`Scene: [^\n]*`,\s*diagWs\(\),/);
  const fn = DIAGNOSTICS.slice(DIAGNOSTICS.indexOf('function diagWs()'), DIAGNOSTICS.indexOf('function diagView()'));
  assert.match(fn, /`WS: tries=/);
  assert.doesNotMatch(fn, /hostOf|base|wsUrl|location|http/);
});
