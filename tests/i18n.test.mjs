// Ningún idioma se queda atrás: cada frase que el código pinta (T`…`, N`…`), cada texto y atributo
// visible de index.html y cada frase del modo aprender tiene su traducción en src/i18n-en.js,
// src/i18n-pt.js y src/i18n-fr.js (o está en el SAME de ese idioma: lo que se escribe igual que en
// español), y allí no sobra nada. Sin dependencias: lee los fuentes como texto.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import EN, { SAME as SAME_EN } from '../src/i18n-en.js';
import PT, { SAME as SAME_PT } from '../src/i18n-pt.js';
import FR, { SAME as SAME_FR } from '../src/i18n-fr.js';
import { T, tr, N, getLang, LANGS } from '../src/i18n.js';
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

// idioma → [diccionario, lo que se escribe igual que en español, nombre]
const DICTS = { en: [EN, SAME_EN, 'inglés'], pt: [PT, SAME_PT, 'portugués'], fr: [FR, SAME_FR, 'francés'] };

test('hay un buen montón de frases y el extractor las ve', () => {
  assert.ok(used.size > 1000, `solo ${used.size} claves`);
  assert.ok([...used.keys()].filter(k => k.includes('{}')).length > 200, 'casi ninguna plantilla con huecos');
});

test('cada idioma de la lista tiene su diccionario, su import perezoso y su botón en Preferencias', () => {
  assert.deepEqual(LANGS, ['es', ...Object.keys(DICTS)]);
  const i18n = read('src/i18n.js'), settings = read('src/settings.js');
  for (const l of Object.keys(DICTS)) {
    assert.ok(i18n.includes(`${l}: () => import('./i18n-${l}.js')`), `${l}: sin import perezoso en i18n.js`);
    assert.ok(settings.includes(`lang: '${l}', on: getLang() === '${l}'`), `${l}: sin botón en el selector de idioma`);
  }
  for (const f of fs.readdirSync(new URL('src/', ROOT)).filter(f => /^i18n-\w+\.js$/.test(f)))
    assert.ok(LANGS.includes(f.slice(5, -3)), `${f} no está en LANGS`);
});

for (const [l, [D, SAME, name]] of Object.entries(DICTS)) {
  const same = new Set(SAME);

  test(`${name}: las mismas claves que el español, no falta ni sobra ninguna`, () => {
    const missing = [...used].filter(([k]) => !(k in D) && !same.has(k)).map(([k, f]) => `${f}: ${JSON.stringify(k)}`);
    assert.deepEqual(missing, [], `sin traducir (${missing.length})`);
    const orphan = [...Object.keys(D), ...SAME].filter(k => !used.has(k));
    assert.deepEqual(orphan, [], `traducciones que ya no usa nadie (${orphan.length})`);
    assert.deepEqual(Object.keys(D).filter(k => same.has(k)), [], 'una clave no puede estar traducida y en SAME a la vez');
    assert.equal(same.size, SAME.length, 'SAME tiene repetidos');
  });

  test(`${name}: ninguna traducción está vacía ni es igual al español (lo igual va en SAME)`, () => {
    for (const [k, v] of Object.entries(D)) {
      assert.ok(typeof v === 'string' && v.trim().length > 0, `vacía: ${JSON.stringify(k)}`);
      assert.notEqual(v.replace(/\{\d+\}/g, '{}'), k, `igual que en español (¿va en SAME?): ${JSON.stringify(k)}`);
    }
  });

  test(`${name}: los huecos cuadran, cada {n} existe en la plantilla y no se pierde ninguno`, () => {
    for (const [k, v] of Object.entries(D)) {
      const holes = k.split('{}').length - 1, got = [...v.matchAll(/\{(\d+)\}/g)].map(m => +m[1]);
      for (const i of got) assert.ok(i < holes, `{${i}} no existe en ${JSON.stringify(k)}`);
      for (let i = 0; i < holes; i++) assert.ok(got.includes(i), `falta {${i}} en la traducción de ${JSON.stringify(k)}`);
      assert.ok(!/\{\}/.test(v), `hueco sin número en ${JSON.stringify(k)}`);
      assert.equal(/^\s/.test(k), /^\s/.test(v), `espacio inicial distinto: ${JSON.stringify(k)}`);
      assert.equal(/\s$/.test(k), /\s$/.test(v), `espacio final distinto: ${JSON.stringify(k)}`);
    }
  });

  test(`${name}: sin HTML en las cadenas, todo acaba en textContent`, () => {
    for (const v of Object.values(D)) assert.ok(!/<\/?[a-z][^>]*>/i.test(v), `parece HTML: ${v}`);
  });

  test(`${name}: lo que no se traduce sigue igual (sat/vB, txid, servidores, BIP, atajos)`, () => {
    // (las URL de ejemplo, como https://mempool.tu-dominio, sí se traducen)
    const keep = [/sat\/vB/g, /\btxid\b/gi, /\bmempool\.space\b/g, /\blocalhost(?::\d+)?/g, /\b(?:BIP|BOLT) ?\d+/g, /\bCtrl\+K\b/g];
    for (const [k, v] of Object.entries(D))
      for (const re of keep)
        for (const x of k.match(re) || [])
          assert.ok(v.toLowerCase().includes(x.toLowerCase()), `«${x}» se pierde en la traducción de ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  });

  test(`${name}: modo aprender, frase corta de 14 palabras o menos, «más» de 20 o menos, y menos de 4 KB`, () => {
    // palabras: sin contar los signos sueltos (el «;» francés va separado) ni partir las cifras («2 016»)
    const words = s => s.replace(/(?<=\d)\s(?=\d{3})/g, '').trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
    const tx = s => (same.has(s) ? s : D[s]);
    const [maxShort, maxMore, maxBytes] = [14, 20, 4000];
    let bytes = 0;
    for (const [k, [term, short, more]] of Object.entries(LEARN)) {
      for (const s of [term, short, more]) if (s !== undefined) { assert.ok(tx(s), `${k}: sin ${name}`); bytes += Buffer.byteLength(tx(s)); }
      assert.ok(words(tx(short)) <= maxShort, `${k}: ${words(tx(short))} palabras en ${name}`);
      if (more !== undefined) assert.ok(words(tx(more)) <= maxMore, `${k}: «más» de ${words(tx(more))} palabras en ${name}`);
    }
    assert.ok(bytes < maxBytes, `pesan ${bytes} bytes`);
  });
}

// Tipografía francesa: antes de : ; ! ? y dentro de « » va un espacio que no parte la línea (U+00A0 o
// U+202F); con uno normal, el signo podría quedarse solo al principio de la línea siguiente.
test('francés: espacio que no parte la línea antes de : ; ! ? y dentro de « »', () => {
  for (const v of Object.values(FR)) {
    assert.ok(!/ [:;!?](?=\s|$|[»)])/.test(v), `espacio normal antes de un signo doble: ${JSON.stringify(v)}`);
    assert.ok(!/« | »/.test(v), `espacio normal junto a « »: ${JSON.stringify(v)}`);
  }
});

test('fuera del navegador, español: T concatena y tr devuelve lo mismo', () => {
  assert.equal(getLang(), 'es');
  assert.equal(T`Lleva ${3} bloques`, 'Lleva 3 bloques');
  assert.equal(tr('Cerrar'), 'Cerrar');
  assert.equal(N`Cerrar`, 'Cerrar');
});
