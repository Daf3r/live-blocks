// node --test tests/zc.test.mjs — dónde van los «+ −» del mosaico (ctlSpot/ctlPlace en scene.js) y la línea
// «Viewport» de «Copiar diagnóstico». Sin navegador: la geometría es la REAL de la escena, grabada con Chromium
// (táctil, sesión grabada, sin red) a 430×873 (la app instalada en un iPhone 15 Pro Max, @3x, con los 34 px de la
// barra de inicio), 390×844, 390×664 y 320×568, con el mempool lleno y con uno fino como el del nodo del dueño
// (~2,7k txs en pantalla: la cola, unas pocas filas), en tema oscuro y claro: el mosaico (R = poolBox), la línea
// del corte y sus etiquetas tal y como se pintaron (cutRects), el «1×» de verdad con la lupa puesta, el minimapa,
// los «?» del modo aprender y los controles de la leyenda y de los rótulos (en px del lienzo), y dónde quedó el par.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });
const { Scene, ctlSpot } = await import('../src/scene.js');
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const GEO = JSON.parse(read('tests/fixtures/zc-geometria.json'));
const MAIN = read('src/main.js'), SCENE = read('src/scene.js') + read('src/explorer-paint.js'), CSS = read('style.css');
const PAIR = { w: 94, h: 44 };
const ov = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const sceneOf = g => Object.assign(Object.create(Scene.prototype), { fRects: g.cut, vertical: g.vertical, dpr: g.dpr });

test('la geometría grabada cubre los cuatro teléfonos, lleno y fino, oscuro y claro, con la línea del corte y sus rótulos', () => {
  const tags = GEO.map(g => g.tag);
  for (const s of ['430x873', '390x844', '390x664', '320x568']) for (const p of ['lleno', 'fino']) for (const t of ['dark', 'light'])
    assert.ok(tags.includes(`${s}-${p}-${t}`), `${s}-${p}-${t}`);
  for (const g of GEO) {
    assert.ok(g.vertical, g.tag);
    assert.ok(g.cut.length >= 2, `${g.tag}: la línea y al menos «PRÓXIMO BLOQUE ▾»`);
    assert.ok(g.ctl.some(c => /lq/.test(c.id)), `${g.tag}: con los «?» del modo aprender`);
    assert.ok(g.ctl.some(c => /lbar/.test(c.id)), `${g.tag}: con la barra de la leyenda`);
  }
});

test('«+ −» con la geometría real: dentro del mosaico, bajo la línea, sin pisar rótulos, línea, «?», leyenda, «1×» ni minimapa', () => {
  for (const g of GEO) {
    const s = sceneOf(g), p = { ...s.ctlPlace(g.R), ...PAIR };
    const line = g.cut[0];
    assert.ok(p.x >= g.R.x && p.y >= g.R.y && p.x + p.w <= g.R.x + g.R.w + 0.5 && p.y + p.h <= g.R.y + g.R.h + 0.5, `${g.tag}: dentro de R ${JSON.stringify([p, g.R])}`);
    assert.ok(p.y >= line.y + line.h, `${g.tag}: por debajo de la línea del corte (${p.y} ≥ ${line.y + line.h})`);
    for (const c of g.cut) assert.ok(!ov(p, c), `${g.tag}: no pisa ${JSON.stringify(c)}`);
    for (const c of g.ctl) assert.ok(!ov(p, c), `${g.tag}: no pisa ${c.id}`);
    assert.ok(!ov(p, g.one), `${g.tag}: ni el «1×» (${JSON.stringify(g.one)})`);
    assert.ok(!ov(p, s.miniRect(g.R)), `${g.tag}: ni el minimapa`);
    // el «+» (el que siempre está), lejos del centro del mosaico, donde suelen caer los dedos de un pellizco
    const cx = g.R.x + g.R.w / 2, cy = g.R.y + g.R.h / 2;
    assert.ok(!ov({ x: p.x + 50, y: p.y, w: 44, h: 44 }, { x: cx - 60, y: cy - 30, w: 120, h: 60 }), `${g.tag}: fuera del centro`);
    // y es justo donde los puso la app en el navegador
    assert.ok(g.pair && Math.abs(g.pair.x - p.x) <= 1 && Math.abs(g.pair.y - p.y) <= 1, `${g.tag}: igual que en el navegador ${JSON.stringify([g.pair, p])}`);
  }
});

test('regresión: donde iban antes (arriba del todo del mosaico, a la derecha), con una cola fina pisaban «PRÓXIMO BLOQUE ▾»', () => {
  const thin = GEO.filter(g => /fino/.test(g.tag));
  assert.ok(thin.length >= 4);
  let hits = 0;
  for (const g of thin) { const old = { x: g.R.x + g.R.w - 6 - PAIR.w, y: g.R.y + 6, ...PAIR }; if (g.cut.some(c => ov(old, c))) hits++; }
  assert.ok(hits >= thin.length - 1, `el sitio de antes pisaba el corte en ${hits} de ${thin.length}`);
});

test('ctlSpot: sin corte, arriba a la derecha; si el sitio de la derecha está ocupado, la izquierda; un panel diminuto no se queda sin «+»', () => {
  const R = { x: 18, y: 100, w: 394, h: 300 };
  assert.deepEqual(ctlSpot({ R }), { x: 312, y: 108 });
  const cut = [{ x: 18, y: 196, w: 394, h: 8 }, { x: 300, y: 181, w: 112, h: 14 }];
  assert.deepEqual(ctlSpot({ R, cut }), { x: 312, y: 212 }, 'bajo la línea, a la derecha');
  assert.deepEqual(ctlSpot({ R, cut, avoid: [{ x: 300, y: 205, w: 112, h: 60 }] }), { x: 24, y: 212 }, 'ocupado a la derecha: a la izquierda');
  assert.deepEqual(ctlSpot({ R, cut: [{ x: 18, y: 380, w: 394, h: 8 }] }), { x: 312, y: 106 }, 'el corte casi al fondo: arriba a la derecha (ningún otro sitio cabe)');
  const tiny = ctlSpot({ R: { x: 0, y: 0, w: 100, h: 100 }, cut: [{ x: 0, y: 40, w: 100, h: 8 }] });
  assert.ok(Number.isFinite(tiny.x) && Number.isFinite(tiny.y));
  assert.deepEqual(ctlSpot({ R, vertical: false, cut: [{ x: 200, y: 96, w: 8, h: 308 }] }), { x: 312, y: 106 }, 'en horizontal, arriba a la derecha (el próximo bloque está a la derecha)');
});

test('main.js coloca el par con ctlPlace (geometría de la escena) y el minimapa que se esquiva es el que se pinta', () => {
  assert.match(MAIN, /const p = scene\.ctlPlace\(R\);\n\s*const x = Math\.round\(cv\.clientWidth - p\.x - 94\) \+ 'px', y = p\.y \+ 'px';/);
  assert.doesNotMatch(MAIN, /Math\.round\(R\.y \+ 6\) \+ 'px'/, 'ya no arriba del todo de R');
  assert.match(SCENE, /const Ly = this\.layers\[Z\.which\], \{ mx, my, mwc, mhc \} = this\.miniBox\(R, d\);/, 'drawZoom pinta el minimapa de miniBox');
  // miniRect = miniBox con su marco de 2 px, en px CSS
  const s = Object.assign(Object.create(Scene.prototype), { dpr: 3 }), R = { x: 18, y: 160, w: 394, h: 330 }, m = s.miniBox(R, 3), r = s.miniRect(R, 3);
  assert.deepEqual(r, { x: (m.mx - 2) / 3, y: (m.my - 2) / 3, w: (m.mwc + 4) / 3, h: (m.mhc + 4) / 3 });
  assert.ok(r.x + r.w <= R.x + R.w && r.y + r.h <= R.y + R.h, 'dentro del panel, abajo a la derecha');
  // la línea y los rótulos se anotan al pintarlos; sin corte no queda nada viejo
  assert.match(SCENE, /const fr = this\.fRects = \[F\.v \? \{ x: P\.x, y: e - 4, w: P\.w, h: 8 \}/);
  assert.match(SCENE, /fr\.push\(\{ x, y: y - 7, w, h: 14 \}\);/);
  assert.match(SCENE, /if \(!F\) this\.fRects = null;/);
});

test('en reposo, «+ −» sin caja ni borde (solo el signo, tenue y con halo) y con su diana de 44 px', () => {
  assert.match(CSS, /\.zc\.idle\{opacity:\.55\}/);
  assert.match(CSS, /\.zc\.idle button\{background:transparent;border-color:transparent;text-shadow:/);
  assert.match(CSS, /\.zc button\{width:44px;height:44px;/);
});

test('«Copiar diagnóstico» lleva la línea Viewport: márgenes seguros (sonda), ventana, pantalla, visualViewport, app instalada y cabecera', () => {
  const diagnostics = read('src/diagnostics.js');
  assert.match(diagnostics, /\n\s*diagView\(\),\n\s*`Scene: /, 'entre Page y Scene');
  const fn = diagnostics.slice(diagnostics.indexOf('function diagView()'));
  for (const k of ['sa=', 'inner=${innerWidth}×${innerHeight}', 'screen=${screen.width}×${screen.height}', 'vv.offsetTop', 'vv.scale', 'dpr=', "matchMedia('(display-mode: standalone)')", 'navigator.standalone', 'hdr=', "getComputedStyle(hd).paddingTop", 'scene=', 'chain=', 'doc='])
    assert.ok(fn.includes(k), k);
  assert.match(fn, /p\.className = 'sa-probe'; document\.body\.append\(p\);/);
  assert.match(fn, /p\.remove\(\);/, 'la sonda se quita al momento');
  assert.doesNotMatch(fn, /innerHTML|insertAdjacentHTML|\.style\./, 'textContent y CSSOM de style.css, nada de HTML ni estilos en línea');
  assert.match(CSS, /\.sa-probe\{position:fixed;[^}]*visibility:hidden;pointer-events:none;padding:env\(safe-area-inset-top,0px\) env\(safe-area-inset-right,0px\) env\(safe-area-inset-bottom,0px\) env\(safe-area-inset-left,0px\)\}/);
  // sin margen seguro de arriba en ningún sitio que no sea la pastilla de recargar: con la barra de estado normal
  // (sin black-translucent) iOS ya deja la franja de la isla fuera de la página, y sumarlo la duplicaría
  const tops = CSS.split('\n').filter(l => /safe-area-inset-top/.test(l)).map(l => l.trim().slice(0, 12));
  assert.deepEqual(tops, ['.sa-probe{po', '.ptr{positio']);
});

test('teléfonos de pie: logo, cifras y botones en una fila y los modos debajo; la cadena compacta también', () => {
  assert.match(CSS, /@media \(max-width:520px\) and \(orientation:portrait\)\{\n\s*body:not\(\.kiosk\)>header\{gap:6px 9px;/);
  assert.match(CSS, /body:not\(\.kiosk\) \.stats\{order:0;flex:1 1 0;/, 'las cifras no bajan a otra fila');
  assert.match(CSS, /body:not\(\.live\) #modes\{width:auto;order:9;flex:1 0 100%\}/, 'los cuatro modos, en su propia fila');
  assert.match(CSS, /body:not\(\.kiosk\) :is\(\.name,#settings\)\{display:none\}/);
  assert.match(CSS, /body:not\(\.kiosk\)>footer \.chain\{padding-top:2px;padding-bottom:max\(5px,calc\(env\(safe-area-inset-bottom,0px\) - 12px\)\)\}/);
  assert.doesNotMatch(CSS, /\(max-width:(374|340)px\) and \(max-height:700px\)/, 'los ajustes de 360 y 320 px, con cualquier alto');
  assert.doesNotMatch(read('index.html'), /black-translucent/, 'la barra de estado de iOS, como está');
});
