// El inglés no se queda atrás: cada frase que el código pinta (T`…`, N`…`), cada texto y atributo
// visible de index.html y cada frase del modo aprender tiene su traducción en src/i18n-en.js (o está
// en SAME, lo que se escribe igual), y allí no sobra nada. Sin dependencias: lee los fuentes como texto.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import EN, { SAME } from '../src/i18n-en.js';
import { T, tr, N, getLang } from '../src/i18n.js';
import { LEARN } from '../src/learn-text.js';

const ROOT = new URL('..', import.meta.url);
const read = f => fs.readFileSync(new URL(f, ROOT), 'utf8');

// T`…${x}…` → «…{}…» (como la clave que usa i18n.js), también las de dentro de un ${ }
function templates(src) {
  const out = [], re = /(?<![\p{L}\p{N}_$.])[TN]`/gu; let m;
  while ((m = re.exec(src))) {
    let i = m.index + 2, raw = ''; const parts = [];
    for (;;) {
      const c = src[i];
      assert.ok(c !== undefined, 'plantilla sin cerrar');
      if (c === '\\') { raw += c + src[i + 1]; i += 2; continue; }
      if (c === '`') { parts.push(raw); break; }
      if (c === '$' && src[i + 1] === '{') { parts.push(raw); raw = ''; const j = skip(src, i + 2); out.push(...templates(src.slice(i + 2, j - 1))); i = j; continue; }
      raw += c; i++;
    }
    out.push(parts.map(p => new Function('return `' + p + '`')()).join('{}'));
    re.lastIndex = i + 1;
  }
  return out;
}
function skip(src, i) {          // desde dentro de ${ … hasta pasar su }
  for (let depth = 1; depth; i++) {
    const c = src[i];
    assert.ok(c !== undefined, 'expresión sin cerrar');
    if (c === '{') depth++; else if (c === '}') depth--;
    else if (c === "'" || c === '"') { i++; while (src[i] !== c) { if (src[i] === '\\') i++; i++; } }
    else if (c === '`') { i++; while (src[i] !== '`') { if (src[i] === '\\') i++; else if (src[i] === '$' && src[i + 1] === '{') i = skip(src, i + 2) - 1; i++; } }
    else if (c === '/' && src[i + 1] === '/') { while (src[i] !== '\n') i++; }
  }
  return i;
}
const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
function html(src) {             // lo que traduce applyDom(): atributos visibles y nodos de texto con letras
  const body = src.slice(src.indexOf('<body')), out = [];
  for (const m of body.matchAll(/\s(?:title|aria-label|placeholder|aria-valuetext|alt)="([^"]*)"/g)) if (/\p{L}/u.test(m[1])) out.push(dec(m[1]));
  for (const m of body.replace(/<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>|<!--[\s\S]*?-->/g, '').matchAll(/(<[^>]*)>([^<]+)(?=<)/g)) {
    const t = dec(m[2]).trim(), c = /data-i18n-c="([^"]*)"/.exec(m[1]);
    if (/\p{L}/u.test(t)) out.push(c ? t + '|' + c[1] : t);
  }
  return out;
}

const used = new Map();          // clave → dónde sale
const add = (k, f) => { if (!used.has(k)) used.set(k, f); };
for (const k of html(read('index.html'))) add(k, 'index.html');
for (const k of Object.values(LEARN).flat()) add(k, 'learn-text.js');
for (const f of fs.readdirSync(new URL('src/', ROOT)).filter(f => f.endsWith('.js') && !f.startsWith('i18n')))
  for (const k of templates(read('src/' + f))) add(k, f);
const same = new Set(SAME);

test('hay un buen montón de frases y el extractor las ve', () => {
  assert.ok(used.size > 1000, `solo ${used.size} claves`);
  assert.ok([...used.keys()].filter(k => k.includes('{}')).length > 200, 'casi ninguna plantilla con huecos');
});

test('ES y EN tienen las mismas claves: no falta ni sobra ninguna', () => {
  const missing = [...used].filter(([k]) => !(k in EN) && !same.has(k)).map(([k, f]) => `${f}: ${JSON.stringify(k)}`);
  assert.deepEqual(missing, [], `sin traducir (${missing.length})`);
  const orphan = [...Object.keys(EN), ...SAME].filter(k => !used.has(k));
  assert.deepEqual(orphan, [], `traducciones que ya no usa nadie (${orphan.length})`);
  assert.deepEqual(Object.keys(EN).filter(k => same.has(k)), [], 'una clave no puede estar traducida y en SAME a la vez');
  assert.equal(new Set(SAME).size, SAME.length, 'SAME tiene repetidos');
});

test('ninguna traducción está vacía ni es igual al español (lo igual va en SAME)', () => {
  for (const [k, v] of Object.entries(EN)) {
    assert.ok(typeof v === 'string' && v.trim().length > 0, `vacía: ${JSON.stringify(k)}`);
    assert.notEqual(v.replace(/\{\d+\}/g, '{}'), k, `igual que en español (¿va en SAME?): ${JSON.stringify(k)}`);
  }
});

test('los huecos cuadran: cada {n} existe en la plantilla y no se pierde ninguno', () => {
  for (const [k, v] of Object.entries(EN)) {
    const holes = k.split('{}').length - 1, got = [...v.matchAll(/\{(\d+)\}/g)].map(m => +m[1]);
    for (const i of got) assert.ok(i < holes, `{${i}} no existe en ${JSON.stringify(k)}`);
    for (let i = 0; i < holes; i++) assert.ok(got.includes(i), `falta {${i}} en la traducción de ${JSON.stringify(k)}`);
    assert.ok(!/\{\}/.test(v), `hueco sin número en ${JSON.stringify(k)}`);
    assert.equal(/^\s/.test(k), /^\s/.test(v), `espacio inicial distinto: ${JSON.stringify(k)}`);
    assert.equal(/\s$/.test(k), /\s$/.test(v), `espacio final distinto: ${JSON.stringify(k)}`);
  }
});

test('sin HTML en las cadenas: todo acaba en textContent', () => {
  for (const v of Object.values(EN)) assert.ok(!/<\/?[a-z][^>]*>/i.test(v), `parece HTML: ${v}`);
});

test('modo aprender, en inglés: frase corta de 14 palabras o menos, «más» de 20 o menos, y menos de 3 KB', () => {
  const words = s => s.trim().split(/\s+/).length, en = s => (same.has(s) ? s : EN[s]);
  let bytes = 0;
  for (const [k, [term, short, more]] of Object.entries(LEARN)) {
    for (const s of [term, short, more]) if (s !== undefined) { assert.ok(en(s), `${k}: sin inglés`); bytes += Buffer.byteLength(en(s)); }
    assert.ok(words(en(short)) <= 14, `${k}: ${words(en(short))} palabras en inglés`);
    if (more !== undefined) assert.ok(words(en(more)) <= 20, `${k}: «more» de ${words(en(more))} palabras`);
  }
  assert.ok(bytes < 3000, `pesan ${bytes} bytes`);
});

test('fuera del navegador, español: T concatena y tr devuelve lo mismo', () => {
  assert.equal(getLang(), 'es');
  assert.equal(T`Lleva ${3} bloques`, 'Lleva 3 bloques');
  assert.equal(tr('Cerrar'), 'Cerrar');
  assert.equal(N`Cerrar`, 'Cerrar');
});
