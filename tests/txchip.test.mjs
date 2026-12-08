// node --test tests/   (el chip de privacidad de la ficha de una tx)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/tx.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');

test('el chip y el panel comparten un solo análisis, hecho con la tx ya cargada', () => {
  assert.equal(src.match(/c\.pv = demo \? null : analyze\(c\.tx, /g).length, 1, 'un solo análisis por repintado');
  assert.ok(src.includes('privacy(c, io, c.pv)') && src.includes('hero(v, c.pv)') && src.includes('function privacy(c, io, r) {\n    if (!r) return null;'), 'el panel recibe ese mismo resultado');
  const chip = src.slice(src.indexOf('function pvChip'), src.indexOf('// ---------- la tx: su cuadrado'));
  assert.ok(chip.length > 100);
  assert.ok(!/fetch\(|src\.\w+\(|get\(/.test(chip), 'el chip no pide nada a la red');
  assert.ok(/'pv-chip pv-' \+ r\.grade/.test(chip) && /text: r\.label/.test(chip), 'lleva la nota como clase y como palabra');
  assert.ok(/querySelector\('\.pv-c'\)/.test(chip), 'abre el panel de privacidad');
  assert.ok(/reduce\.matches \? 'auto' : 'smooth'/.test(chip), 'sin desplazamiento animado con «reducir movimiento»');
});

test('la nota no se distingue solo por el color: el icono cambia de forma', () => {
  assert.ok(/\.pv-media \.pv-i\{background:linear-gradient/.test(css), 'media: medio lleno');
  assert.ok(/\.pv-debil \.pv-i\{background:none\}/.test(css), 'débil: vacío');
  assert.ok(/\.pv-chip::after\{[^}]*inset:-\d/.test(css), 'diana ampliada al tacto');
});
