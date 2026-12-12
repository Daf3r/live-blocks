// node --test tests/landscape.test.mjs — el móvil apaisado (un teléfono girado: ancho > alto y como mucho 520 de alto).
// Sin navegador: la escena (scene.js, computeRects con railFn) con la columna de la derecha tal y como la midió
// main.js (railFn) en Chromium, táctil, @3x, con los márgenes seguros de un iPhone con isla en apaisado (59 px a los
// lados, 21 abajo) y sin ellos (un iPhone SE); y el bloque de style.css que la pinta (el último, con la misma consulta).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
const { Scene } = await import('../src/scene.js');
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const MAIN = read('src/main.js'), CSS = read('style.css');

// scene.rail medido (px CSS del lienzo): x0–x1, el ancho útil de la columna; top, el pie de la cabecera; bot, lo que
// ocupa el pie (escala de fees y cadena); l y b, los márgenes seguros de la izquierda y de abajo; lh, el rótulo del bloque
const RAILS = [
  { tag: '932x430 (15 Pro Max)', W: 932, H: 430, rail: { x0: 651, x1: 865, top: 72, bot: 121, l: 59, b: 21, lh: 47 } },
  { tag: '852x393 (15 Pro)', W: 852, H: 393, rail: { x0: 590, x1: 785, top: 72, bot: 121, l: 59, b: 21, lh: 47 } },
  { tag: '844x390 (14)', W: 844, H: 390, rail: { x0: 584, x1: 777, top: 72, bot: 121, l: 59, b: 21, lh: 47 } },
  { tag: '667x375 (SE)', W: 667, H: 375, rail: { x0: 477, x1: 659, top: 72, bot: 106, l: 0, b: 0, lh: 47 } },
];
const L = () => ({ c: { width: 0, height: 0 } });
const sceneFor = (W, H, rail) => {
  const s = Object.create(Scene.prototype);
  Object.assign(s, { W, H, dpr: 3, lowH: 540, block: { ents: [], rows: 0, meta: null }, layers: { pool: L(), block: L() }, railFn: rail ? () => rail : null });
  s.computeRects();
  return s;
};

test('apaisado: el mosaico manda (a todo lo alto, la mitad de la pantalla) y el cubo cabe en la columna', () => {
  for (const { tag, W, H, rail } of RAILS) {
    const s = sceneFor(W, H, rail), P = s.poolRect, B = s.slot;
    assert.equal(s.vertical, false, tag);
    assert.deepEqual(s.rail, rail, tag);
    assert.equal(s.depth, 7, tag);
    // el mosaico: a la izquierda de la columna, fuera de la franja de la isla y de la barra de inicio
    assert.ok(P.x >= rail.l && P.x + P.w <= rail.x0 - 20, `${tag}: a la izquierda de la columna ${JSON.stringify(P)}`);
    assert.ok(P.y + P.h <= H - rail.b, `${tag}: encima de la barra de inicio`);
    assert.ok(P.h >= H * 0.84, `${tag}: a lo alto (${P.h} de ${H})`);
    assert.ok(P.w * P.h >= W * H * 0.48, `${tag}: la mitad de la pantalla o más (${((100 * P.w * P.h) / (W * H)).toFixed(1)} %)`);
    // su propia escala (no la del bloque) y el próximo bloque entero dentro: la mayor que cabe
    assert.ok(s.cell >= 1.5 && s.cell > s.bcell * 2, `${tag}: celda ${s.cell} (bloque ${s.bcell})`);
    assert.equal(s.cell, Math.max(s.bcell, s.fitCell(P.h, P.w)), tag);
    // el cubo: en la columna, bajo su rótulo, sobre el pie, sin salirse por la derecha
    assert.ok(B.x === rail.x0 && B.x + B.w + s.depth <= rail.x1, `${tag}: cubo en la columna ${JSON.stringify(B)}`);
    assert.ok(B.y >= rail.top + rail.lh && B.y + B.h <= H - rail.bot, `${tag}: cubo entre la cabecera y el pie ${JSON.stringify(B)}`);
    assert.ok(B.w >= 90, `${tag}: cubo ${B.w}`);
    assert.ok(s.labels.block.side, tag);
    // los «+ −»: sobre el mosaico, no en la columna
    const p = s.ctlPlace(P);
    assert.ok(p.x >= P.x && p.x + 94 <= P.x + P.w + 0.5 && p.y >= P.y && p.y + 44 <= P.y + P.h + 0.5, `${tag}: «+ −» en el mosaico ${JSON.stringify(p)}`);
  }
});

test('sin columna (de pie, escritorio, modo pantalla) el reparto es el de siempre', () => {
  for (const [W, H, v] of [[430, 772, true], [390, 664, true], [1280, 520, false]]) {
    const a = sceneFor(W, H, null), b = sceneFor(W, H, undefined);
    assert.equal(a.rail, null);
    assert.equal(a.vertical, v, `${W}x${H}`);
    assert.deepEqual([a.poolRect, a.slot, a.cell], [b.poolRect, b.slot, b.cell]);
  }
  // en apaisado sin la columna (la hoja de estilos aún no ha llegado, modo pantalla): horizontal, a escala del bloque
  const s = sceneFor(932, 430, null);
  assert.equal(s.vertical, false);
  assert.equal(s.cell, s.bcell);
});

test('style.css: el bloque apaisado es el último, con la misma consulta que main.js, y no toca el modo pantalla', () => {
  const q = /const LAND = matchMedia\('([^']+)'\)/.exec(MAIN)?.[1];
  assert.equal(q, '(orientation:landscape) and (max-height:520px) and (max-width:1000px)');
  const at = CSS.lastIndexOf(`@media ${q}{`);
  assert.ok(at > 0, 'el bloque está');
  assert.equal(CSS.indexOf(`@media ${q}`), at, 'uno solo');
  // nada detrás del bloque: cierra el archivo
  const blk = CSS.slice(at), body = blk.slice(blk.indexOf('{') + 1, blk.trimEnd().length - 1);
  assert.ok(blk.trimEnd().endsWith('}'));
  let depth = 0, sel = '';
  const sels = [];
  for (const ch of body.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (ch === '{') { if (depth === 0) sels.push(sel.trim()); depth++; sel = ''; }
    else if (ch === '}') { depth--; sel = ''; assert.ok(depth >= 0, 'llaves equilibradas'); }
    else if (depth === 0) sel += ch;
  }
  assert.equal(depth, 0, 'llaves equilibradas');
  assert.ok(sels.length > 40);
  for (const s of sels) assert.ok(s.startsWith('body:not(.kiosk)'), `solo fuera del modo pantalla: ${s}`);
  // los márgenes seguros: a los lados y abajo, con env() (arriba no hay: la barra de estado sigue siendo la de siempre)
  for (const k of ['left', 'right', 'bottom']) assert.ok(blk.includes(`env(safe-area-inset-${k},0px)`), k);
  // sin texto nuevo que traducir ni contenido generado con letras
  assert.ok(!/content:\s*"[^"]*[A-Za-zÁÉÍÓÚáéíóúñ]/.test(blk));
});

test('main.js: la columna se mide con la sonda fija y se vuelve a repartir si cambian la cabecera, el pie o los márgenes', () => {
  assert.match(MAIN, /scene\.railFn = \(\) => \{\n\s+if \(kiosk \|\| !LAND\.matches\) return null;/);
  assert.match(MAIN, /ro\.observe\(saProbe, \{ box: 'border-box' \}\)/);
  assert.match(MAIN, /new ResizeObserver\(\(\) => scene\.railCheck\(\)\)/);
  // las hojas se bajan con el dedo también en apaisado (táctil), y la cabecera en la columna sigue tirando para recargar
  assert.match(MAIN, /narrow\.matches \|\| \(LAND\.matches && coarse\.matches\)/);
  assert.match(MAIN, /z === zones\[0\] && !!scene\.rail/);
});

test('railCheck: solo reparte otra vez si la columna cambió', () => {
  const rail = { ...RAILS[0].rail };
  const s = sceneFor(932, 430, { ...rail });
  s.railFn = () => ({ ...rail });              // (como main.js: una medida nueva cada vez)
  let n = 0;
  s.resize = () => { n++; };
  s.railCheck();
  assert.equal(n, 0, 'igual: nada');
  rail.l = 0;
  s.railCheck();
  assert.equal(n, 1, 'otros márgenes: otro reparto');
  assert.equal(s.W, -1);
});


test('móvil pequeño con el bloque ampliado: las filas altas siguen dentro y se aprovecha el ancho', () => {
  for (const dpr of [1, 2, 3]) {
    const s = sceneFor(320,409,null);
    s.expanded = true; s.block.rows = 238; s.dpr = dpr;
    s.computeRects();
    assert.ok(s.blockRect.w > s.W * 0.68);
    assert.ok(s.blockRect.y + s.blockRect.h <= s.H);
    assert.ok(s.poolRect.y + s.poolRect.h < s.labels.block.y);
  }
});
