// node --test tests/   (las frases del modo aprender)
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEARN, SPOTS, words, weight } from '../src/learn-text.js';

test('cada clave tiene término y frase corta; la corta, 14 palabras o menos', () => {
  const keys = Object.keys(LEARN);
  assert.ok(keys.length >= 10 && keys.length <= 27);
  for (const k of keys) {
    const [term, short, more] = LEARN[k];
    assert.ok(typeof term === 'string' && term.length > 1, `${k}: sin término`);
    assert.ok(typeof short === 'string' && short.length > 10, `${k}: sin frase`);
    assert.ok(words(short) <= 14, `${k}: ${words(short)} palabras`);
    assert.ok(/[.]$/.test(short), `${k}: la frase acaba en punto`);
    if (more !== undefined) { assert.ok(typeof more === 'string' && more.length > 10, `${k}: «más» vacío`); assert.ok(words(more) <= 20, `${k}: «más» de ${words(more)} palabras`); }
    assert.ok(LEARN[k].length <= 3);
  }
});

test('todas las frases juntas pesan menos de 4 KB', () => {
  assert.ok(weight() < 4000, `pesan ${weight()} bytes`);
});

test('cada «?» de la pantalla tiene su frase, sin repetidos', () => {
  for (const k of SPOTS) assert.ok(LEARN[k], `falta ${k}`);
  assert.equal(new Set(SPOTS).size, SPOTS.length);
});

test('neutrales: sin precios ni promesas', () => {
  const all = Object.values(LEARN).flat().join(' ').toLowerCase();
  for (const bad of ['$', '€', 'usd', 'seguro', 'garantiz', 'siempre', 'nunca', 'mejor', 'invert', 'rentab']) assert.ok(!all.includes(bad), `sobra «${bad}»`);
});
