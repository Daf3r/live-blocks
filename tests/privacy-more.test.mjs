// «Más detalles» del panel de privacidad: la muestra del percentil (src/privacy-sample.js), las
// herramientas sugeridas (src/privacy-tools.js) y las partes puras de src/privacy-more.js (mapa de
// enlaces e informe). Y lo que no puede pasar nunca: que estos módulos pidan algo a la red o enlacen
// a ningún sitio.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyze } from '../src/privacy.js';
import { SAMPLE, percentile } from '../src/privacy-sample.js';
import { TOOLS, VERIFIED, toolsFor, staleMonths } from '../src/privacy-tools.js';
import { linkGroups, report } from '../src/privacy-more.js';

let k = 0; const A = () => 'addr' + (k++);
const I = (value, type = 'v0_p2wpkh', address = A()) => ({ value, type, address, script: 's' + address, sequence: 0xfffffffd, coinbase: false });
const O = (value, type = 'v0_p2wpkh', address = A()) => ({ value, type, address, script: 's' + address });
const T = (vin, vout) => ({ txid: 'ab'.repeat(32), version: 2, locktime: 900000, vin, vout, nIn: vin.length, nOut: vout.length });
const read = f => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

test('muestra del percentil: cuadra y el percentil sube con la nota', () => {
  assert.equal(SAMPLE.hist.length, 19);                                   // notas 5, 10, …, 95
  assert.equal(SAMPLE.hist.reduce((a, b) => a + b, 0), SAMPLE.n);
  assert.match(SAMPLE.date, /^\d{4}-\d{2}$/);
  assert.ok(SAMPLE.to >= SAMPLE.from);
  let last = -1;
  for (let s = 5; s <= 95; s += 5) { const p = percentile(s); assert.ok(p >= 0 && p <= 100 && p >= last, `${s}: ${p}`); last = p; }
  assert.equal(percentile(0), null);
  assert.equal(percentile(100), null);
  assert.equal(percentile(NaN), null);
});

test('herramientas: fecha de comprobación válida y no futura; sin enlaces; cada una sirve para algo que existe', () => {
  assert.match(VERIFIED, /^\d{4}-(0[1-9]|1[0-2])$/);
  const [y, m] = VERIFIED.split('-').map(Number), now = new Date();
  assert.ok(y * 12 + m <= now.getFullYear() * 12 + now.getMonth() + 1, 'VERIFIED en el futuro');
  assert.equal(staleMonths(new Date(y, m - 1, 20)), 0);
  assert.equal(staleMonths(new Date(y + 1, m, 2)), 13);
  const ids = new Set([...read('privacy.js').matchAll(/add\('([a-z-]+)'/g)].map(x => x[1]));
  assert.ok(ids.has('reuse') && ids.has('change'));
  assert.equal(new Set(TOOLS.map(t => t.id)).size, TOOLS.length);
  for (const t of TOOLS) {
    assert.ok(t.name && t.site && t.what && t.for.length, t.id);
    for (const f of t.for) assert.ok(ids.has(f), `${t.id}: ${f} no es un hallazgo`);
    for (const s of [t.name, t.site, t.what]) assert.ok(!/https?:|www\.|\/\//i.test(s), `${t.id}: parece un enlace`);
  }
  const got = toolsFor(['reuse', 'node']);
  assert.ok(got.length > 0 && got.length <= 4);
  assert.ok(got.every(t => t.for.includes('reuse') || t.for.includes('node')));
  assert.deepEqual(toolsFor([]), []);
});

test('el panel avisa de que no es asesoramiento y de cuándo se comprobó', () => {
  const src = read('privacy-more.js');
  assert.match(src, /no asesoramiento legal ni financiero/);
  assert.match(src, /Comprobado en \$\{month\(VERIFIED\)\}/);
  assert.match(src, /hace más de un año/);
});

test('sin red y sin HTML: los módulos nuevos no piden nada ni escriben marcado', () => {
  // review.js solo llega a la red por fetchPrev, que le pasa main.js y que solo se llama tras confirmarlo
  for (const f of ['privacy-more.js', 'privacy-tools.js', 'privacy-sample.js', 'boltzmann.js', 'txtype.js', 'script.js', 'privacy.js', 'psbt.js', 'review.js']) {
    const src = read(f).replace(/^\s*\/\/.*$/gm, '');                       // sin los comentarios
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|new Image\b/.test(src), `${f} hace peticiones`);
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function/.test(src), `${f} escribe HTML o evalúa`);
    assert.ok(!/https?:\/\//.test(src), `${f} lleva una URL fuera de los comentarios`);
  }
});

test('mapa de enlaces: entradas y cambio del que paga, el pago aparte', () => {
  const t = T([I(1000000)], [O(300000), O(698765)]), r = analyze(t), g = linkGroups(t, r);
  assert.equal(g.get('in:0'), 'own');
  assert.equal(g.get('out:1'), 'own');                                    // el cambio probable
  assert.equal(g.get('out:0'), 'pay');
  const q = T([I(700000)], [O(312345), O(385432)]), gq = linkGroups(q, analyze(q));
  assert.equal(gq.get('in:0'), 'own');
  assert.ok(!gq.has('out:0') && !gq.has('out:1'), 'sin cambio claro, las salidas no son de nadie');
});

test('mapa de enlaces: en un coinjoin, solo las salidas iguales, sin dueño', () => {
  const t = T(Array.from({ length: 5 }, () => I(1000300)), Array.from({ length: 5 }, () => O(1000000))), r = analyze(t), g = linkGroups(t, r);
  assert.ok(r.coinjoin);
  assert.deepEqual([...g.values()], Array(5).fill('mix'));
  assert.ok(![...g.keys()].some(x => x.startsWith('in:')));
  assert.equal(linkGroups(null, r).size, 0);
});

test('informe: lleva la nota, los hallazgos y el aviso, y nada que enlace fuera', () => {
  const t = T([I(1000000)], [O(300000), O(698765)]), r = analyze(t);
  const md = report({ tx: t, r, what: [{ text: 'Con el cambio a una dirección nueva', from: 60, to: 95 }], bz: { ok: true, n: 1, entropy: 0, det: [[0, 0]] }, when: new Date(2026, 11, 4, 12, 0) });
  assert.match(md, new RegExp(`^# Privacidad de la tx ${t.txid}`));
  assert.match(md, new RegExp(`Nota: ${r.score}/100`));
  assert.match(md, /no pruebas/);
  assert.match(md, /Cambio probable/);
  assert.match(md, /referencia, no verdad/);
  assert.match(md, /60 → 95/);
  assert.match(md, /1 interpretaciones|interpretaciones/);
  assert.ok(!/https?:/.test(md));
});
