// node --test tests/format.test.mjs — cifras de tamaño (src/format.js) en los cuatro idiomas: un mempool
// casi vacío (testnet, regtest con ?api=) no dice «0 kvB», y nada salta de «999 kvB» a «1.000 kvB».
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fmtVsize, fmtSize, payCost, VERSION, BUILD, VER } from '../src/format.js';
import { setLang, LANGS } from '../src/i18n.js';

const NB = ' ';                                  // el separador de miles del francés (espacio fino sin salto)
const each = async fn => { try { for (const l of LANGS) { assert.equal(await setLang(l), l); fn(l); } } finally { await setLang('es'); } };

test('fmtVsize: por debajo de 1 kvB habla en vB, nunca «0 kvB»', async () => {
  await each(l => {
    for (const v of [0, 0.4, 1, 141, 320, 499, 500, 999, 999.4]) {
      const s = fmtVsize(v);
      assert.match(s, /^\d+ vB$/, `${l}: ${v} → «${s}»`);
      assert.equal(s, fmtSize(v), `${l}: como fmtSize`);
    }
    assert.equal(fmtVsize(320), '320 vB');
    assert.equal(fmtVsize(0), '0 vB');
  });
});

test('fmtVsize: kvB enteros y MvB con un decimal, con los separadores de cada idioma', async () => {
  const want = {
    es: ['1 kvB', '2 kvB', '12 kvB', '999 kvB', '1,0 MvB', '1,0 MvB', '3,4 MvB', '152,3 MvB', '1.234,5 MvB'],
    en: ['1 kvB', '2 kvB', '12 kvB', '999 kvB', '1.0 MvB', '1.0 MvB', '3.4 MvB', '152.3 MvB', '1,234.5 MvB'],
    pt: ['1 kvB', '2 kvB', '12 kvB', '999 kvB', '1,0 MvB', '1,0 MvB', '3,4 MvB', '152,3 MvB', '1.234,5 MvB'],
    fr: ['1 kvB', '2 kvB', '12 kvB', '999 kvB', '1,0 MvB', '1,0 MvB', '3,4 MvB', '152,3 MvB', `1${NB}234,5 MvB`],
  };
  await each(l => {
    const got = [999.5, 1500, 12345, 999499, 999500, 1e6, 3.44e6, 152.34e6, 1234.5e6].map(fmtVsize);
    assert.deepEqual(got, want[l], l);
  });
});

test('fmtVsize: una cifra rara no rompe ni sale negativa', () => {
  assert.equal(fmtVsize(-5), '0 vB');                 // un servidor raro: nunca un tamaño negativo
  assert.match(fmtVsize(NaN), / kvB$/);               // como antes: los números los sanea quien los recibe (api.js)
});

// «320 vB» ocupa lo mismo que «0 kvB», pero quien lo use en un sitio nuevo debe mirarlo: la lista es corta.
test('quién llama a fmtVsize: siempre con un tamaño en vB', () => {
  const uses = [];
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url))) {
    if (!f.endsWith('.js') || f === 'format.js') continue;
    const src = fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/fmtVsize\(((?:[^()]|\([^()]*\))*)\)/g)) uses.push(f + ': ' + m[1]);
  }
  const known = /^(S\.mem\.vsize|q\*1e6|w \/ 4|f\.vb|s\.vs|m\.vsize|vsize|mem\.vsize|Math\.min\(p\.blockVSize, 1e6\))$/;
  assert.deepEqual(uses.filter(u => !known.test(u.slice(u.indexOf(': ') + 2))), []);
  assert.ok(uses.length >= 12, `usos encontrados: ${uses.length}`);
});

test('versión y marca de publicación: lo que enseñan Ajustes → App y el diagnóstico (la marca cambia en cada despliegue)', () => {
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  assert.match(BUILD, /^20\d\d-[01]\d-[0-3]\d[a-z]?$/, 'fecha de la publicación y, si hay más de una ese día, una letra');
  assert.equal(VER, `v${VERSION} · ${BUILD}`);
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /\$\('cfg-ver'\)\.textContent = VER;/); assert.match(fs.readFileSync(new URL('../src/diagnostics.js', import.meta.url), 'utf8'), /`Live·Blocks \$\{VER\}`/);
});

test('lo que cuesta un pago corriente se dice en centavos y, sin precio o sin tarifa, no se dice', () => {
  assert.equal(payCost(3,100000),'42 centavos');
  assert.equal(payCost(.1,95000),'1 centavo');
  assert.equal(payCost(.05,60000),'menos de 1 ¢');
  assert.equal(payCost(7.1,100000),'$1,00');
  assert.equal(payCost(20,100000),'$2,82');
  for (const [r,u] of [[0,1e5],[NaN,1e5],[Infinity,1e5],[undefined,1e5],[3,0],[3,undefined],[3,NaN]]) assert.equal(payCost(r,u),null);
});
