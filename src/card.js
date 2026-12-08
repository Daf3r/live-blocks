// Imagen para compartir: una tarjeta PNG del mempool, de un bloque o de una transacción, en
// cuatro medidas. Se dibuja entera en un canvas a partir del estado de la escena (no es una
// captura del DOM): fuentes del sistema, ninguna imagen externa. El único sello es el dominio
// público del sitio; nunca aparece el servidor al que estás conectado (ni ?api= ni tu nodo).
import { pack, BLOCK_COLS } from './pack.js';
import { feeCss, legendGradientStops, scale as feeScale } from './color.js';
import { nf, fix, numStr, fmtRate, fmtBTC, fmtVsize } from './format.js';
import { T, N, tr } from './i18n.js';

const SITE = 'live-blocks.polarzero.dev';
const MAX_BYTES = 1.5e6;                             // más que esto es mucho para compartir en redes
export const FORMATS = { h: [1200, 630, N`Horizontal`], sq: [1080, 1080, N`Cuadrado`], v: [1080, 1350, N`Vertical`], st: [1080, 1920, N`Historia`] };
const KINDS = { pool: 'Mempool', block: N`Bloque`, tx: N`Transacción`, sum: N`Últimos bloques` };
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Code", Menlo, Consolas, "Liberation Mono", monospace';
const OR = '#f7931a', OR2 = '#ffb347', FG = '#f5f1e8', DIM = '#aea89d', MUTE = '#938d83', OK = '#46d483';
const MONTHS = [N`ene`, N`feb`, N`mar`, N`abr`, N`may`, N`jun`, N`jul`, N`ago`, N`sep`, N`oct`, N`nov`, N`dic`];
const $ = id => document.getElementById(id);
const short = id => id.slice(0, 8) + '…' + id.slice(-8);
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n);      // texto del servidor: corto y sin controles
const utc = d => `${d.getUTCDate()} ${tr(MONTHS[d.getUTCMonth()])} ${d.getUTCFullYear()} · ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;

// ---------- el mosaico ----------
// items: [{ s: lado en celdas, col, dim?, hi? }] ya ordenados (lo que más paga, primero). Se dibuja
// como la escena: en píxeles de dispositivo, con la celda de un número entero de píxeles (ni
// costuras ni bordes borrosos), 1 px de separación y el mismo relieve en los cuadrados con sitio.
// `d`: píxeles de dispositivo por px de la tarjeta. `base`: { pos, cols } con la maqueta que ya
// tiene el bloque en la escena, para usarla tal cual cuando llena igual de bien el hueco.
function mosaic(c, items, x, y, w, h, d = 1, base = null, frame = null) {
  if (!items.length) return null;
  const X = Math.round(x * d), Y = Math.round(y * d), Wd = Math.floor(w * d), Hd = Math.floor(h * d);
  const sizes = items.map(it => it.s);
  let area = 0, big = 1;
  for (const s of sizes) { area += s * s; if (s > big) big = s; }
  // Qué anchura (en celdas) llena mejor el hueco: se tantean muchas alrededor de la estimada, con el
  // mismo empaquetado de la escena (pack.js), y gana la que deja la celda más grande. Si la maqueta
  // que el bloque tiene en la escena llena casi igual, se usa esa: la tarjeta sale como en la app.
  let best = null, own = null;
  const tryIt = (cols, pos, rows) => {
    // celda de píxeles enteros si se pierde poco (rejilla perfecta); si no, la que llena, con cada
    // borde redondeado al píxel como hace la escena
    // (y si falta un pelo para el entero siguiente, ese: el marco tiene margen de sobra)
    const real = Math.min(Wd / cols, Hd / rows), up = Math.ceil(real), whole = up - real <= up * 0.025 ? up : Math.floor(real);
    const k = { cols, pos, rows, cell: whole >= 1 && whole >= real * 0.9 ? whole : Math.max(real, Math.min(1, Wd / cols)) };
    if (!best || k.cell > best.cell) best = k;
    return k;
  };
  if (base) { let rows = 0; for (let i = 0; i < items.length; i++) rows = Math.max(rows, base.pos[3 * i + 1] + base.pos[3 * i + 2]); own = tryIt(base.cols, base.pos, rows); }
  const est = Math.sqrt(area * Wd / Hd);
  for (let k = -10, seen = 0; k <= 24; k++) {
    const n = Math.max(big, Math.round(est * (1 + k * 0.025)));
    if (n === seen) continue;
    const p = pack(sizes, seen = n, -1, true);
    tryIt(n, p.pos, p.rows);
  }
  // Con la celda entera suele sobrar sitio: que sobre de alto y no a los lados. Se estira la maqueta
  // hasta llenar el ancho y el marco (frame) se ciñe a la altura que de verdad ocupa.
  if (Number.isInteger(best.cell)) {
    const n = Math.floor(Wd / best.cell);
    if (n > best.cols) { const p = pack(sizes, n, -1, true); if (p.rows * best.cell <= Hd) best = { cols: n, pos: p.pos, rows: p.rows, cell: best.cell }; }
  }
  if (own && own.cell >= best.cell * 0.97 && own.cols * own.cell >= best.cols * best.cell * 0.97) best = own;
  const { cols, pos, rows, cell } = best;
  const gap = cell >= 3 ? 1 : 0, ox = X + Math.floor((Wd - cols * cell) / 2), oy = Y + Math.max(0, Math.floor((Hd - rows * cell) / 2));
  let hi = null;
  frame?.(Math.min(h, rows * cell / d));
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  for (const pass of [true, false]) {                 // primero lo atenuado, luego lo que va a plena luz
    c.globalAlpha = pass ? 0.24 : 1;
    const rel = [];                                   // los que llevan relieve: [x, y, lado, grosor]
    let last = null;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!!it.dim !== pass) continue;
      const cx = pos[3 * i], cy = pos[3 * i + 1], s = pos[3 * i + 2], px = ox + Math.round(cx * cell), py = oy + Math.round(cy * cell);
      const w = Math.max(1, ox + Math.round((cx + s) * cell) - px - gap), h = Math.max(1, oy + Math.round((cy + s) * cell) - py - gap);
      if (it.col !== last) c.fillStyle = last = it.col;
      c.fillRect(px, py, w, h);
      if (w >= 6) rel.push(px, py, w, h);
      if (it.hi) hi = { x: px / d, y: py / d, s: w / d, col: it.col };
    }
    // el relieve de la escena: luz arriba y a la izquierda, sombra abajo y a la derecha; y en los
    // grandes, un degradado suave para que dos vecinos del mismo color no se fundan en una mancha
    c.fillStyle = '#ffffff'; c.globalAlpha = (pass ? 0.24 : 1) * 0.22;
    for (let i = 0; i < rel.length; i += 4) { const px = rel[i], py = rel[i + 1], w = rel[i + 2], h = rel[i + 3], t = Math.max(1, w >> 4); c.fillRect(px, py, w, t); c.fillRect(px, py + t, t, h - t); }
    c.fillStyle = '#000000'; c.globalAlpha = (pass ? 0.24 : 1) * 0.25;
    for (let i = 0; i < rel.length; i += 4) { const px = rel[i], py = rel[i + 1], w = rel[i + 2], h = rel[i + 3], t = Math.max(1, w >> 4); c.fillRect(px + t, py + h - t, w - t, t); c.fillRect(px + w - t, py + t, t, h - 2 * t); }
    c.globalAlpha = pass ? 0.24 : 1;
    for (let i = 0; i < rel.length; i += 4) {
      const px = rel[i], py = rel[i + 1], w = rel[i + 2], h = rel[i + 3], t = Math.max(1, w >> 4);
      if (w < 20) continue;
      const g = c.createLinearGradient(0, py + t, 0, py + h - t);
      g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.16)');
      c.fillStyle = g; c.fillRect(px + t, py + t, w - 2 * t, h - 2 * t);
    }
  }
  c.restore();
  return { hi, cols, rows, cell, own: best === own, fill: area / (cols * rows) };
}

function spotlight(c, t) {
  const m = Math.max(t.s, 10), cx = t.x + t.s / 2, cy = t.y + t.s / 2, r = m / 2 + 7, L = Math.max(6, Math.min(16, r * 0.5));
  c.save();
  c.shadowColor = t.col; c.shadowBlur = 36; c.fillStyle = t.col;
  c.fillRect(cx - m / 2, cy - m / 2, m, m); c.fillRect(cx - m / 2, cy - m / 2, m, m);
  c.shadowBlur = 0;
  c.lineWidth = 2; c.strokeStyle = 'rgba(247,147,26,.8)'; c.strokeRect(cx - r, cy - r, 2 * r, 2 * r);
  c.lineCap = 'square';
  for (const [w, col] of [[6, 'rgba(0,0,0,.8)'], [3, '#ffffff']]) {
    c.lineWidth = w; c.strokeStyle = col; c.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.moveTo(cx + sx * r, cy + sy * (r - L)); c.lineTo(cx + sx * r, cy + sy * r); c.lineTo(cx + sx * (r - L), cy + sy * r); }
    c.stroke();
  }
  c.restore();
}

// ---------- la tarjeta ----------
// m (modelo): { kicker, chip?: [texto, color], big, unit, sub, stats: [[rótulo, valor, unidad?]], items, solo?: { col, s }, foot? }
export function drawCard(cv, fmt, m, px = 1) {
  const [W, H] = FORMATS[fmt], c = cv.getContext('2d'), texts = [];
  cv.width = Math.round(W * px); cv.height = Math.round(H * px);
  c.setTransform(px, 0, 0, px, 0, 0);
  const wide = fmt === 'h', story = fmt === 'st', pad = wide ? 56 : 64;
  // texto que nunca desborda: si no cabe, encoge (y queda anotado para poder comprobarlo)
  const text = (str, x, y, { font = SANS, weight = 600, size = 16, color = FG, max = W - pad - x, align = 'left', track = 0, min = size * 0.45 } = {}) => {
    let s = size;
    c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillStyle = color;
    if ('letterSpacing' in c) c.letterSpacing = track ? `${track}px` : '0px';
    for (;;) { c.font = `${weight} ${s}px ${font}`; if (c.measureText(str).width <= max || s <= min) break; s -= 1; }
    const w = c.measureText(str).width;
    c.fillText(str, x, y);
    texts.push({ t: str, x: align === 'right' ? x - w : x, w, max, ok: w <= max + 0.5, size: s });
    return w;
  };
  // fondo: negro con el mismo resplandor del sitio
  // píxel a píxel y sin tramar: un degradado del navegador lleva ruido (el PNG pesaría el triple) y
  // por anillos se notan las bandas; así cada escalón es de un solo nivel de color
  {
    const w = cv.width, h = cv.height, img = c.createImageData(w, h), d = img.data, R = Math.max(w, h);
    const glows = [[w * 0.78, h * 0.42, R * 0.7, 247, 147, 26, 0.13], [w * 0.06, h, R * 0.5, 169, 63, 189, 0.10]];
    for (let yy = 0, i = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++, i += 4) {
      let r = 5, g = 5, b = 5;
      for (const [gx, gy, gr, cr, cg, cb, ga] of glows) {
        const a = ga * (1 - Math.hypot(xx - gx, yy - gy) / gr);
        if (a > 0) { r += (cr - r) * a; g += (cg - g) * a; b += (cb - b) * a; }
      }
      d[i] = r + 0.5; d[i + 1] = g + 0.5; d[i + 2] = b + 0.5; d[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }
  // esquinas
  c.strokeStyle = 'rgba(247,147,26,.55)'; c.lineWidth = 2; c.lineCap = 'square';
  const k = 22, q = 26; c.beginPath();
  for (const [sx, sy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const x = sx ? W - k : k, y = sy ? H - k : k, dx = sx ? -q : q, dy = sy ? -q : q; c.moveTo(x + dx, y); c.lineTo(x, y); c.lineTo(x, y + dy); }
  c.stroke();

  const top = story ? 250 : pad, bottom = story ? H - 230 : H - pad;          // la historia deja libre lo que tapa la app
  // marca
  const lg = wide ? 13 : 15, lx = pad, ly = top;
  [[OR, 0, 0], ['#ffd27a', 1, 0], ['#a93fbd', 0, 1], [OR2, 1, 1]].forEach(([col, i, j]) => { c.fillStyle = col; c.fillRect(lx + i * (lg + 3), ly + j * (lg + 3), lg, lg); });
  text('LIVE·BLOCKS', lx + 2 * lg + 17, ly + lg + 9, { weight: 900, size: wide ? 21 : 24, track: 3 });
  // pie: sello (solo el dominio público) y hora
  const fy = bottom - 2, fs = wide ? 15 : 18;
  c.fillStyle = OR; c.beginPath(); c.arc(pad + 5, fy - fs * 0.32, 4, 0, 7); c.fill();
  const sealW = text(SITE, pad + 18, fy, { font: MONO, weight: 600, size: fs, color: DIM, max: W * 0.5 });
  text(m.time, W - pad, fy, { font: MONO, weight: 500, size: fs, color: MUTE, align: 'right', max: W - 2 * pad - sealW - 40 });

  // bloques de texto y mosaico según la medida
  const tx0 = pad, kick = wide ? 15 : 19, bigS = wide ? 78 : story ? 124 : 104;
  const ty = wide ? top + 118 : top + (story ? 150 : 120);
  const textW = wide ? 520 : W - 2 * pad;
  let kw = text(m.kicker, tx0, ty, { weight: 800, size: kick, color: OR, track: kick * 0.22, max: textW });
  if (m.chip) {                                        // estado, en una pastilla
    const cs = kick - 2, cx = tx0 + kw + 18;
    c.font = `800 ${cs}px ${SANS}`; if ('letterSpacing' in c) c.letterSpacing = '1px';
    const cw = Math.min(c.measureText(m.chip[0]).width, textW - kw - 44) + 22;
    c.strokeStyle = m.chip[1]; c.lineWidth = 1.5; c.strokeRect(cx, ty - cs - 6, cw, cs + 14);
    text(m.chip[0], cx + 11, ty, { weight: 800, size: cs, color: m.chip[1], track: 1, max: cw - 20 });
  }
  const by = ty + bigS * 0.98 + (wide ? 4 : 10);
  c.save(); c.shadowColor = 'rgba(247,147,26,.45)'; c.shadowBlur = 28;
  const unitW = m.unit ? (() => { c.font = `600 ${bigS * 0.3}px ${MONO}`; return c.measureText(' ' + m.unit).width + 10; })() : 0;
  const bw = text(m.big, tx0, by, { font: MONO, weight: 800, size: bigS, color: m.bigColor || OR, max: textW - unitW, track: -bigS * 0.03 });
  c.restore();
  if (m.unit) text(m.unit, tx0 + bw + 12, by, { font: MONO, weight: 600, size: bigS * 0.3, color: DIM, max: unitW });
  const sy = by + (wide ? 34 : 44);
  if (m.sub) text(m.sub, tx0, sy, { weight: 500, size: wide ? 19 : 24, color: DIM, max: textW });

  // cifras: 2 columnas en horizontal (junto al mosaico), una fila en las demás
  const stats = m.stats.slice(0, 4), n = stats.length;
  const stat = ([label, value, unit], x, y, w) => {
    text(label.toUpperCase(), x, y, { weight: 700, size: wide ? 11.5 : 14, color: MUTE, track: 1.6, max: w - 8 });
    const vs = wide ? 25 : 31, uw = unit ? (() => { c.font = `500 ${vs * 0.55}px ${MONO}`; return c.measureText(unit).width + 8; })() : 0;
    const vw = text(value, x, y + vs + (wide ? 8 : 12), { font: MONO, weight: 700, size: vs, max: w - 10 - uw, track: -0.5 });
    if (unit) text(unit, x + vw + 7, y + vs + (wide ? 8 : 12), { font: MONO, weight: 500, size: vs * 0.55, color: MUTE, max: uw });
  };
  let mx, my, mw, mh, mos = null;
  if (wide) {
    const gy = sy + 56, cw = 250;
    stats.forEach((s, i) => stat(s, tx0 + (i % 2) * cw, gy + Math.floor(i / 2) * 78, cw));
    mw = 470; mh = 438; mx = W - pad - mw; my = top + 4;
  } else {
    const statsH = 96, sy2 = bottom - 52 - statsH, cw = (W - 2 * pad) / Math.max(n, 1);
    stats.forEach((s, i) => stat(s, pad + i * cw, sy2 + 14, cw));
    mx = pad; mw = W - 2 * pad; my = sy + 44; mh = sy2 - 46 - my;
  }
  // el mosaico, en su marco
  const inset = 12;
  const frame = used => {                              // ceñido a lo que ocupa el mosaico, centrado en su hueco
    const fh = Math.min(mh, Math.ceil(used) + 2 * inset), y0 = Math.round(my + (mh - fh) / 2);
    c.fillStyle = 'rgba(255,255,255,.022)'; c.fillRect(mx, y0, mw, fh);
    c.strokeStyle = 'rgba(247,147,26,.28)'; c.lineWidth = 1; c.strokeRect(mx + 0.5, y0 + 0.5, mw - 1, fh - 1);
    my = y0; mh = fh;
  };
  if (m.bars) {                                        // resumen: una barra por bloque (alto = cuánto se llenó; color = su fee mediana)
    frame(mh);
    const n = m.bars.length, gx = mx + inset + 4, gw = mw - 2 * inset - 8, gy = my + inset + 6, gh = mh - 2 * inset - 12;
    const step = gw / n, bw2 = Math.max(2, Math.min(step - (step > 9 ? 4 : 1), 46));
    c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(gx, gy, gw, 1);                       // el tope: bloque lleno
    m.bars.forEach((b, i) => {
      const h = Math.max(3, Math.round(gh * Math.min(1, b.fill))), x = Math.round(gx + i * step + (step - bw2) / 2);
      c.fillStyle = 'rgba(255,255,255,.04)'; c.fillRect(x, gy, bw2, gh);
      c.fillStyle = b.col; c.fillRect(x, gy + gh - h, bw2, h);
    });
  } else if (m.solo) {                                        // sin contexto (la tx no está a la vista): su cuadrado, solo
    frame(mh);
    const side = Math.min(mw, mh) * Math.max(0.16, Math.min(0.5, m.solo.s / 48));
    spotlight(c, { x: mx + (mw - side) / 2, y: my + (mh - side) / 2, s: side, col: m.solo.col });
  } else {
    const y0 = my, h0 = mh;
    mos = mosaic(c, m.items, mx + inset, my + inset, mw - 2 * inset, mh - 2 * inset, px, m.base, frame);
    if (!mos) { my = y0; mh = h0; frame(mh); }
    if (mos?.hi) spotlight(c, mos.hi);
  }
  // leyenda mínima bajo el mosaico: de qué fee a qué fee va el degradé
  const [lo, hiF] = feeScale(), ly2 = my + mh + (wide ? 22 : 26), lw = wide ? 150 : 200, ls = wide ? 12 : 15;
  const loT = '≤' + numStr(+lo.toPrecision(2)), hiT = numStr(+hiF.toPrecision(2)) + '+ sat/vB';
  c.font = `500 ${ls}px ${MONO}`; if ('letterSpacing' in c) c.letterSpacing = '0px';
  const hw = c.measureText(hiT).width, lw0 = c.measureText(loT).width, lx2 = mx + mw - hw - 10 - lw;
  const lgr = c.createLinearGradient(lx2, 0, lx2 + lw, 0);
  for (const [p, col] of legendGradientStops) lgr.addColorStop(p, col);
  c.fillStyle = lgr; c.fillRect(lx2, ly2 - ls * 0.62, lw, wide ? 6 : 8);
  text(loT, lx2 - 10 - lw0, ly2, { font: MONO, weight: 500, size: ls, color: MUTE, max: lw0 + 2 });
  text(hiT, mx + mw - hw, ly2, { font: MONO, weight: 500, size: ls, color: MUTE, max: hw + 2 });
  // con la escala adaptativa el color no significa lo mismo en dos tarjetas: se dice
  if (Math.abs(lo - 0.1) > 1e-6 || Math.abs(hiF - 100) > 1e-6) {
    const below = wide && m.foot;                      // junto al txid no cabe: va debajo
    text(T`escala adaptativa`, below ? mx + mw : lx2 - 10 - lw0 - 14, below ? ly2 + ls + 7 : ly2, { weight: 500, size: ls - 1, color: MUTE, align: 'right', max: below ? mw : lx2 - 10 - lw0 - 14 - mx - (m.foot ? 190 : 0) });
  }
  if (m.foot) text(m.foot, mx, ly2, { font: MONO, weight: 500, size: ls, color: DIM, max: lx2 - 10 - lw0 - mx - 16 });
  return { W, H, texts, mosaic: mos && { cols: mos.cols, rows: mos.rows, cell: mos.cell, own: mos.own, fill: mos.fill } };
}

// ---------- los tres contenidos ----------
// get(): { mem, fees, proj, tip, viewing, usd } · tx(): lo que la vista de tx sabe de la abierta, o null
function poolItems(scene, hiId) {
  const arr = [];
  for (const e of scene.pool.values()) if (!e.dead && !e.ghost && e.where === 'pool') arr.push(e);
  const split = scene.projMode || scene.feeHint != null;
  arr.sort((a, b) => (split ? b.band - a.band : 0) || b.rate - a.rate);
  return arr.slice(0, 9000).map(e => ({ s: e.cells, col: feeCss(e.rate), dim: hiId ? e.id !== hiId : split && !e.band, hi: e.id === hiId }));
}
const blockItems = (thumb, hiId) => thumb.ordered.map((t, i) => ({ s: thumb.pos[3 * i + 2], col: i === 0 ? '#ffffff' : feeCss(t.rate), dim: hiId ? t.txid !== hiId : false, hi: t.txid === hiId }));

export function buildCard(kind, { scene, get, tx, hideValue = false }) {
  const S = get(), time = utc(new Date());
  if (kind === 'pool') {
    const cut = S.proj[0]?.feeRange?.[0], next = S.fees?.fastestFee ?? S.proj[0]?.medianFee, q = S.mem ? S.mem.vsize / 1e6 : null;
    const items = poolItems(scene);
    if (!items.length) return null;
    return { time, kicker: T`MEMPOOL · AHORA`, big: S.mem ? nf.format(S.mem.count) : nf.format(items.length), unit: T`txs en cola`,
      sub: q != null ? (q < 1.05 ? T`Todo cabe en el próximo bloque` : T`≈ ${nf.format(Math.round(q))} bloques de cola · ${fmtVsize(S.mem.vsize)}`) : '',
      stats: [next != null && [T`Próximo bloque`, fmtRate(next), 'sat/vB'], cut != null && [T`Corte`, '≥ ' + fmtRate(cut), 'sat/vB'],
        S.fees?.hourFee != null && [T`En ~1 h`, fmtRate(S.fees.hourFee), 'sat/vB'], S.tip && [T`Altura`, nf.format(S.tip.height), '']].filter(Boolean), items };
  }
  if (kind === 'block') {
    const b = S.viewing;
    if (!b?.thumb) return null;
    const fees = b.extras?.totalFees ?? b.fees, n = b.txs ?? b.tx_count, pool = clean(b.extras?.pool?.name, 28), med = b.extras?.medianFee;
    const when = b.timestamp ? utc(new Date(b.timestamp * 1000)) : '';
    return { time, kicker: T`BLOQUE`, chip: b.id === S.tip?.id ? [T`EL ÚLTIMO`, OR] : null, big: '#' + nf.format(b.height), sub: [pool, when].filter(Boolean).join(' · '),
      stats: [n && [T`Transacciones`, nf.format(n), ''], fees != null && [T`Fees`, fix(fees / 1e8, fees >= 1e8 ? 2 : 3), '₿'],
        med != null && [T`Mediana`, '~' + fmtRate(med), 'sat/vB'], b.weight && [T`Tamaño`, fix(b.weight / 4e6, 2), 'MvB']].filter(Boolean), items: blockItems(b.thumb), base: { pos: b.thumb.pos, cols: BLOCK_COLS } };
  }
  if (kind === 'sum') {                                // los últimos bloques cargados (no un periodo fijo): lo que hay en la tira
    const bs = S.chain.filter(b => b && b.height != null).slice(0, 36), n = bs.length;
    if (n < 2) return null;
    const meds = bs.map(b => b.extras?.medianFee).filter(v => v > 0).sort((a, b) => a - b), med = meds.length ? meds[Math.floor(meds.length / 2)] : null;
    const fills = bs.map(b => (b.weight > 0 ? Math.min(1, b.weight / 4e6) : null)).filter(v => v != null), fill = fills.length ? fills.reduce((a, b) => a + b, 0) / fills.length : null;
    const by = new Map(); for (const b of bs) { const p = clean(b.extras?.pool?.name, 22); if (p) by.set(p, (by.get(p) || 0) + 1); }
    const lead = [...by].sort((a, b) => b[1] - a[1])[0];
    const txs = bs.reduce((a, b) => a + (b.tx_count || b.txs || 0), 0), span = bs[0].timestamp && bs[n - 1].timestamp ? bs[0].timestamp - bs[n - 1].timestamp : 0;
    const dur = span > 0 ? (span >= 5400 ? `≈ ${fix(span / 3600, 1)} h` : `≈ ${Math.round(span / 60)} min`) : '';
    return { time, kicker: T`ÚLTIMOS ${n} BLOQUES`, big: med != null ? fmtRate(med) : '—', unit: med != null ? 'sat/vB' : '',
      sub: [T`fee mediana · #${nf.format(bs[n - 1].height)} – #${nf.format(bs[0].height)}`, dur].filter(Boolean).join(' · '),
      stats: [[T`Bloques`, nf.format(n), ''], lead && [T`Pool líder`, lead[0], T`${lead[1]} de ${n}`], fill != null && [T`Relleno medio`, nf.format(Math.round(fill * 100)), '%'], txs > 0 && [T`Transacciones`, nf.format(txs), '']].filter(Boolean),
      bars: bs.slice().reverse().map(b => ({ fill: b.weight > 0 ? b.weight / 4e6 : 0, col: b.extras?.medianFee > 0 ? feeCss(b.extras.medianFee) : '#3a3a42' })), items: [], foot: T`relleno de cada bloque` };
  }
  const t = tx();
  if (!t) return null;
  const inBlock = t.confirmed ? (S.viewing?.thumb && scene.blockIds.has(t.txid) ? S.viewing : S.chain.find(b => b.thumb?.ordered.some(x => x.txid === t.txid))) : null;
  const inPool = !t.confirmed && scene.pool.get(t.txid);
  const col = t.cb ? '#ffffff' : feeCss(t.rate);
  const where = t.confirmed ? (t.height != null ? T`Bloque #${nf.format(t.height)}` : T`En la cadena`)
    : !t.pos || t.pos.i < 0 ? T`Esperando en el mempool` : t.pos.i === 0 ? T`Entra en el próximo bloque` : t.pos.rest ? T`Al fondo de la cola` : T`En cola: bloque +${t.pos.i + 1}`;
  return { time, kicker: T`TRANSACCIÓN`, chip: t.confirmed ? [T`✓ CONFIRMADA`, OK] : [T`SIN CONFIRMAR`, OR2],
    big: t.cb ? T`Coinbase` : fmtRate(t.rate), unit: t.cb ? '' : 'sat/vB', sub: where + (t.confs > 0 ? ` · ${nf.format(t.confs)} ${t.confs === 1 ? T`confirmación` : T`confirmaciones`}` : ''),
    stats: [!t.cb && [T`Comisión`, nf.format(t.fee), 'sats'], [T`Tamaño`, nf.format(t.vsize), 'vB'],
      t.value != null && [T`Mueve`, hideValue ? '•••' : fmtBTC(t.value).replace(/\s*₿$/, ''), hideValue ? '' : '₿']].filter(Boolean),
    items: inBlock ? blockItems(inBlock.thumb, t.txid) : inPool ? poolItems(scene, t.txid) : [], base: inBlock ? { pos: inBlock.thumb.pos, cols: BLOCK_COLS } : null, solo: inBlock || inPool ? null : { col, s: Math.max(4, Math.min(48, Math.round(Math.sqrt(t.vsize / 25)))) },
    foot: short(t.txid) };
}
const fileName = (kind, S, t) => `live-blocks-${kind === 'sum' ? `resumen-${S.tip?.height ?? 'ahora'}` : kind === 'pool' ? `mempool-${S.tip?.height ?? 'ahora'}` : kind === 'block' ? `bloque-${S.viewing?.height}` : `tx-${t?.txid.slice(0, 8)}`}.png`;

// ---------- el panel: vista previa, medida y qué hacer con ella ----------
export function createCard({ scene, get, tx }) {
  const dlg = $('card'), cv = $('card-cv'), status = $('card-st'), hide = $('card-hide'), wrap = $('card-pv');
  const kindB = [...dlg.querySelectorAll('#card-kind button')], fmtB = [...dlg.querySelectorAll('#card-fmt button')];
  const bShare = $('card-share'), bCopy = $('card-copy'), bSave = $('card-save');
  let kind = 'pool', fmt = 'h', blob = null, name = '', seq = 0, sayT = 0, last = null;

  const say = (t, cls = '') => { status.textContent = t; status.className = cls; clearTimeout(sayT); if (t && cls !== 'ko' && cls !== 'busy') sayT = setTimeout(() => { status.textContent = ''; }, 2400); };
  const can = { copy: !!(window.ClipboardItem && navigator.clipboard?.write), share: false };
  function ready(okNow) { for (const b of [bShare, bCopy, bSave]) b.disabled = !okNow; }

  function render() {
    const my = ++seq, S = get(), t = tx();
    const avail = { pool: scene.pool.size > 0, block: !!S.viewing?.thumb, tx: !!t, sum: (S.chain?.length || 0) >= 2 };
    if (!avail[kind]) kind = avail.pool ? 'pool' : avail.block ? 'block' : 'tx';
    kindB.forEach(b => { const kd = b.dataset.k; b.setAttribute('aria-pressed', String(kd === kind)); b.disabled = !avail[kd]; b.title = avail[kd] ? '' : kd === 'tx' ? T`Abre antes una transacción` : T`Aún no hay datos`; });
    fmtB.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === fmt)));
    hide.closest('label').hidden = kind !== 'tx' || t?.value == null;
    blob = null; ready(false);
    let model = null;
    try { model = buildCard(kind, { scene, get, tx, hideValue: hide.checked }); } catch { model = null; }
    wrap.classList.toggle('wait', !model);
    if (!model) { say(T`Aún no hay datos para la imagen.`, 'ko'); return; }
    try {
      const [W, H] = FORMATS[fmt];
      // Al doble de su medida (el mosaico se ve nítido aunque la red la reescale) y, si así pasa de
      // MAX_BYTES o el aparato va justo de memoria, a su tamaño.
      const draw = px => { last = { kind, fmt, px, ...drawCard(cv, fmt, model, px) }; };
      const done = (b, px) => {
        if (my !== seq) return;
        if (!b) { say(T`No se pudo generar la imagen.`, 'ko'); return; }
        if (px > 1 && b.size > MAX_BYTES) { draw(1); cv.toBlob(b1 => done(b1, 1), 'image/png'); return; }
        blob = b; last.bytes = b.size;
        try { can.share = !!navigator.canShare?.({ files: [new File([b], name, { type: 'image/png' })] }); } catch { can.share = false; }
        bShare.hidden = !can.share; bCopy.hidden = !can.copy;
        ready(true); say(`${W * px}×${H * px} px · ${b.size >= 1e6 ? fix(b.size / 1e6, 1) + ' MB' : Math.round(b.size / 1e3) + ' kB'}`);
        clearTimeout(sayT);
      };
      const px = navigator.deviceMemory && navigator.deviceMemory < 4 ? 1 : 2;
      draw(px);
      cv.setAttribute('aria-label', T`Vista previa: ${tr(KINDS[kind])}, ${tr(FORMATS[fmt][2])} ${W}×${H}`);
      name = fileName(kind, S, t);
      say(T`Generando…`, 'busy');
      cv.toBlob(b => done(b, px), 'image/png');
    } catch { say(T`No se pudo generar la imagen.`, 'ko'); }
  }

  kindB.forEach(b => { b.onclick = () => { kind = b.dataset.k; render(); }; });
  fmtB.forEach(b => { b.onclick = () => { fmt = b.dataset.f; render(); }; });
  hide.onchange = render;
  bSave.onclick = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    say(T`Descargada ✓`, 'ok');
  };
  bCopy.onclick = async () => {
    if (!blob) return;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); say(T`Imagen copiada ✓`, 'ok'); } catch { say(T`No se pudo copiar: descárgala.`, 'ko'); }
  };
  bShare.onclick = async () => {
    if (!blob) return;
    try { await navigator.share({ files: [new File([blob], name, { type: 'image/png' })] }); } catch (e) { if (e?.name !== 'AbortError') say(T`No se pudo compartir: descárgala.`, 'ko'); }
  };
  $('card-x').onclick = () => dlg.close();
  dlg.addEventListener('click', ev => { if (ev.target === dlg) dlg.close(); });            // clic en el velo
  dlg.addEventListener('close', () => { seq++; blob = null; cv.width = cv.height = 0; });   // suelta la memoria del lienzo

  return {
    get isOpen() { return dlg.open; },
    get last() { return last; },                         // para las pruebas: medidas y textos de la última tarjeta
    open(k) {
      if (k) kind = k;
      if (!dlg.open) dlg.showModal();
      render();
    },
  };
}
