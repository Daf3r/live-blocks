// La lección usa solo las transacciones de su propio panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLearn } from '../src/learn.js';

function lesson(t) {
  const createElement = tag => ({
    tag, children: [], attrs: {},
    setAttribute(name, value) { this.attrs[name] = value; },
    append(...kids) { this.children.push(...kids); },
    focus() { document.activeElement = this; },
  });
  globalThis.document = { createElement };
  t.after(() => { delete globalThis.document; });
  const root = createLearn({}).quiz();
  const nodes = n => [n, ...n.children.flatMap(nodes)];
  const find = cls => nodes(root).find(n => n.className === cls);
  const buttons = nodes(root).filter(n => n.tag === 'button');
  const text = () => nodes(root).filter(n => !n.hidden).map(n => n.textContent).join(' ');
  return { buttons, find, text };
}

test('tres elecciones sin red ni cartera y el bloque simulado explica por qué cabe A', t => {
  const { buttons: [a, b, c, reset], text, find } = lesson(t);
  assert.match(text(), /Demo.*Encuentra la de mayor tamaño/);
  assert.match(text(), /144 vB.*6 sat\/vB.*400 vB.*3 sat\/vB.*225 vB.*8 sat\/vB/);
  b.onclick();
  assert.match(text(), /Demo.*¿Cuál paga más por vB\?/);
  assert.match(text(), /B.*400 vB/);
  c.onclick();
  assert.match(text(), /Demo.*¿Cuál crees que entrará\?/);
  assert.match(text(), /180 vB/);
  a.onclick();
  assert.match(text(), /Demo.*Bloque simulado/);
  assert.match(text(), /36 vB/);
  assert.equal(find('lesson-result').hidden, false);
  assert.equal(reset.hidden, false);
  assert.ok([a, b, c].every(n => n.disabled));
  reset.onclick();
  assert.match(text(), /Demo.*Encuentra la de mayor tamaño/);
  assert.ok([a, b, c].every(n => !n.disabled));
  assert.equal(find('lesson-result').hidden, true);
  assert.equal(document.activeElement, find('lesson-title'));
});

test('una respuesta incorrecta recibe explicación y permite continuar', t => {
  const { buttons: [a, b, c], find } = lesson(t);
  a.onclick();
  assert.match(find('lesson-feedback').textContent, /B.*400 vB/);
  b.onclick();
  assert.match(find('lesson-feedback').textContent, /C.*8 sat\/vB/);
  c.onclick();
  assert.match(find('lesson-feedback').textContent, /A.*144 vB/);
  assert.equal(find('lesson-result').hidden, false);
});
