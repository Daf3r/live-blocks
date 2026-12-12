// Imagen para compartir: una tarjeta PNG del mempool, de un bloque o de una transacción, en
// cuatro medidas. Se dibuja entera en un canvas a partir del estado de la escena (no es una
// captura del DOM): fuentes del sistema, ninguna imagen externa. El único sello es el dominio
// público del sitio; nunca aparece el servidor al que estás conectado (ni ?api= ni tu nodo).
import { pack, BLOCK_COLS, cellsFor } from './pack.js';
import { facet } from './tiles.js';
import { feeCss, legendGradientStops, scale as feeScale } from './color.js';
import { nf, fix, numStr, fmtRate, fmtBTC, fmtVsize } from './format.js';
import { T, N, tr } from './i18n.js';

const SITE = 'live-blocks.polarzero.dev';
const MAX_BYTES = 1.5e6;                             // más que esto es mucho para compartir en redes
export const FORMATS = { h: [1200, 630, N`Horizontal`], sq: [1080, 1080, N`Cuadrado`], v: [1080, 1350, N`Vertical`], st: [1080, 1920, N`Historia`] };
const KINDS = { pool: 'Mempool', block: N`Bloque`, tx: N`Transacción`, sum: N`Últimos bloques` };
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Code", Menlo, Consolas, "Liberation Mono", monospace';
const DARK = { bg: '#0b0d13', ink: '#faf9f6', dim: '#b7bdcc', line: '#353944', accent: '#ffac4e', ok: '#62dfa1' };
const LIGHT = { bg: '#faf8f1', ink: '#161822', dim: '#505463', line: '#ccd0d7', accent: '#a74400', ok: '#067347' };
const MONTHS = [N`ene`, N`feb`, N`mar`, N`abr`, N`may`, N`jun`, N`jul`, N`ago`, N`sep`, N`oct`, N`nov`, N`dic`];
const $ = id => document.getElementById(id);
const short = id => id.slice(0, 8) + '…' + id.slice(-8);
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n);      // texto del servidor: corto y sin controles
const utc = d => `${d.getUTCDate()} ${tr(MONTHS[d.getUTCMonth()])} ${d.getUTCFullYear()} · ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;

// ---------- el mosaico ----------
// El punto donde ancho y alto se aprovechan por igual está cerca de la raíz del área.
// Basta probar las medidas del entorno. La maqueta de la escena gana si cabe casi igual.
function mosaic(c, items, x, y, w, h, d, base) {
  if (!items.length) return null;
  const sizes = items.map(it => it.s), W = Math.floor(w * d), H = Math.floor(h * d);
  let area = 0, big = 1;
  for (const s of sizes) { area += s * s; if (s > big) big = s; }
  const estimate = Math.round(Math.sqrt(area * W / H));
  let best;
  for (const ratio of [0.97, 1, 1.02, 1.04, 1.07, 1.12, 1.2, 1.4]) {
    const cols = Math.max(big, Math.round(estimate * ratio));
    if (best && (best.cols === cols || W / cols <= best.cell)) continue;
    const { pos, rows } = pack(sizes, cols, -1, true);
    const cell = Math.min(W / cols, H / rows);
    if (!best || cell > best.cell) best = { pos, cols, rows, cell };
  }
  if (base) {
    let rows = 0;
    for (let i = 1; i < base.pos.length; i += 3) rows = Math.max(rows, base.pos[i] + base.pos[i + 1]);
    const cell = Math.min(W / base.cols, H / rows);
    if (cell >= best.cell * 0.97) best = { ...base, rows, cell };
  }
  const { cols, pos, rows, cell } = best;
  const gap = cell >= 2 ? 1 : 0;
  const ox = Math.round(x * d + (W - cols * cell) / 2), oy = Math.round(y * d + (H - rows * cell) / 2);
  let hi = null;
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  // Los bordes de cada pieza se ajustan al píxel del PNG. La textura es la de la escena.
  for (let i = 0; i < items.length; i++) {
    const it = items[i], cx = pos[3 * i], cy = pos[3 * i + 1], s = pos[3 * i + 2];
    const px = ox + Math.round(cx * cell), py = oy + Math.round(cy * cell);
    const w = Math.max(1, ox + Math.round((cx + s) * cell) - px - gap), h = Math.max(1, oy + Math.round((cy + s) * cell) - py - gap);
    c.globalAlpha = it.dim ? 0.3 : 1;
    c.fillStyle = it.col; c.fillRect(px, py, w, h);
    if (w >= 8) facet(c, px, py, w, h);
    if (it.hi) hi = { x: px / d, y: py / d, s: w / d, col: it.col };
  }
  c.restore();
  if (hi) spotlight(c, hi);
  return { cols, rows, cell, own: pos === base?.pos, fill: area / (cols * rows) };
}

function spotlight(c, t) {
  const m = Math.max(t.s, 23), cx = t.x + t.s / 2, cy = t.y + t.s / 2, r = m / 2 + 10, L = Math.max(6, Math.min(16, r * 0.5));
  c.save();
  c.shadowColor = t.col; c.shadowBlur = 36; c.fillStyle = t.col;
  c.fillRect(cx - m / 2, cy - m / 2, m, m); c.fillRect(cx - m / 2, cy - m / 2, m, m);
  c.shadowBlur = 0;
  facet(c, cx - m / 2, cy - m / 2, m, m);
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
export function drawCard(cv, fmt, m, px = 1, light = false) {
  const [W, H] = FORMATS[fmt], c = cv.getContext('2d'), texts = [];
  cv.width = Math.round(W * px); cv.height = Math.round(H * px);
  c.setTransform(px, 0, 0, px, 0, 0);
  const wide = fmt === 'h', story = fmt === 'st', pad = wide ? 48 : 60;
  const { bg, ink, dim, line, accent, ok } = light ? LIGHT : DARK;
  const rect = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const font = (size, weight, family, track) => {
    c.font = `${weight} ${size}px ${family}`;
    if ('letterSpacing' in c) c.letterSpacing = track * size + 'px';
  };
  const text = (str, x, y, size, { family = SANS, weight = 600, color = ink, max = W - pad - x, right = false, track = 0 } = {}) => {
    if (!str) return 0;
    font(size, weight, family, track);
    let w = c.measureText(str).width;
    if (w > max) {
      size = Math.floor(size * max / w);
      font(size, weight, family, track);
      w = c.measureText(str).width;
    }
    c.textAlign = right ? 'right' : 'left';
    c.fillStyle = color; c.fillText(str, x, y, max);
    texts.push({ t: str, x: right ? x - w : x, y, w, max, ok: w <= max + 0.5, size });
    return w;
  };
  // Las unidades acompañan a la cifra, incluso cuando el texto traducido obliga a ajustarlas.
  function figure(value, unit, x, y, max, size, us, hero) {
    font(us, 600, SANS, 0);
    const uw = unit ? Math.min(max * 0.4, c.measureText(unit).width + 1) : 0, gap = unit ? (hero ? 20 : 8) : 0;
    const w = text(value, x, y, size, { max: max - uw - gap, weight: hero ? 850 : 720, track: hero ? -0.034 : -0.025 });
    if (unit) text(unit, x + w + gap, y, us, { color: hero ? accent : dim, max: uw });
  }

  rect(0, 0, W, H, bg);
  const top = story ? 236 : pad, bottom = story ? H - 246 : H - pad; // fuera de los controles de las historias
  const end = W - pad, left = wide ? 518 : end - pad;
  const lg = wide ? 16 : 20;
  ['#ff9e32','#ffcd6c','#9759ec','#ef6386'].forEach((col, i) => {
    const x = pad + (i % 2) * (lg + 3), y = top + (i >> 1) * (lg + 3);
    rect(x, y, lg, lg, col); facet(c, x, y, lg, lg);
  });
  const bx = pad + lg * 2 + 17, by = top + lg * 1.72;
  const bw = text('LIVE·BLOCKS', bx, by, wide ? 26 : 31, { weight: 900, track: 0.035 });
  if (m.demo) text(T`Demo`.toUpperCase(), bx + bw + 20, by, wide ? 18 : 22, { color: accent, weight: 750, track: 0.08 });
  const ky = top + (wide ? 104 : story ? 140 : 112), bigY = ky + (wide ? 106 : story ? 167 : 133);
  const kw = text(m.kicker, pad, ky, wide ? 21 : 27, { weight: 800, color: accent, track: 0.105, max: left * 0.61 });
  if (m.chip) {
    const half = wide ? 14 : 19;
    rect(pad + kw + 17, ky - half - 3, 2, half + 5, line);
    text(m.chip, pad + kw + 36, ky, wide ? 18 : 22, { color: m.confirmed ? ok : dim, weight: 750, track: 0.04, max: left - kw - 36 });
  }
  figure(m.big, m.unit, pad - 5, bigY, left, wide ? 113 : story ? 180 : 145, wide ? 28 : 42, true);
  const sy = bigY + (wide ? 47 : 58);
  text(m.sub, pad, sy, wide ? 24 : 32, { weight: 500, max: left });

  // La composición apaisada coloca las cifras en dos columnas. Las demás usan una fila.
  const stats = m.stats.slice(0, 4), columns = wide ? 2 : Math.max(1, stats.length);
  const statsY = wide ? sy + 31 : bottom - 152;
  if (stats.length) rect(pad, statsY, left, 2, line);
  const step = (left + 16) / columns;
  stats.forEach(([label, value, unit], i) => {
    const x = pad + i % columns * step, y = statsY + (wide ? 38 : 43) + Math.floor(i / columns) * 88;
    text(label, x, y, wide ? 20 : 22, { color: dim, max: step - 16 });
    figure(value, unit, x, y + (wide ? 39 : 49), step - 16, wide ? 36 : 44, wide ? 20 : 21, false);
  });

  // Fecha de la captura y sello público. Nunca se construye a partir de la URL del usuario.
  rect(pad, bottom - 36, end - pad, 2, line);
  const imprint = { family: MONO, color: dim, weight: 500, max: (end - pad) * 0.48 };
  text(SITE, pad, bottom + 4, wide ? 20 : 23, imprint);
  text(m.time, end, bottom + 4, wide ? 20 : 23, { ...imprint, right: true });

  const mx = wide ? 611 : pad, my = wide ? top : sy + 44, mw = end - mx;
  const ly = wide ? bottom - 62 : statsY - 30, mh = ly - my - (wide ? 44 : 52);
  let mos = null;
  if (m.bars) {
    // Una columna por bloque, de antiguo a reciente. Una ausencia no equivale al 0 %.
    const axis = wide ? 64 : 84, gx = mx + axis, gy = my + 10, gh = mh - 20;
    const dx = (mw - axis) / m.bars.length, barW = Math.max(2, Math.floor(dx * 0.86));
    for (const p of [1, 0.5, 0]) {
      const y = gy + Math.round(gh * (1 - p));
      text(p * 100 + '%', mx, y + 6, wide ? 17 : 23, { color: dim, family: MONO, max: axis - 8 });
      rect(gx, y, mw - axis, 2, line);
    }
    m.bars.forEach((b, i) => {
      const x = Math.round(gx + dx * i + (dx - barW) / 2);
      if (b.fill == null) { rect(x, gy + gh / 2, barW, 3, dim); return; }
      const h = Math.max(2, Math.round(gh * b.fill));
      rect(x, gy + gh - h, barW, h, b.col || dim);
      for (let j = 1; j < 20 && gh * j / 20 < h; j++) rect(x, gy + gh - Math.round(gh * j / 20), barW, 2, bg);
    });
  } else if (m.solo) {
    const side = Math.min(mw, mh) * Math.max(0.24, Math.min(0.66, m.solo.s / 48));
    spotlight(c, { x: mx + (mw - side) / 2, y: my + (mh - side) / 2, s: side, col: m.solo.col });
  } else mos = mosaic(c, m.items, mx, my, mw, mh, px, m.base);

  const [lo, hi] = m.scale || feeScale(), adaptive = Math.abs(lo - 0.1) > 1e-6 || Math.abs(hi - 100) > 1e-6;
  const ls = wide ? 17 : 22, loT = '≤' + numStr(+lo.toPrecision(2)), hiT = numStr(+hi.toPrecision(2)) + '+ sat/vB';
  const foot = [m.foot, adaptive && T`escala adaptativa`].filter(Boolean).join(' · ');
  const max = mw * (foot ? 0.52 : 1), gutter = wide ? 9 : 13;
  const labels = { family: MONO, color: dim, max: max * 0.4 };
  const hw = text(hiT, end, ly, ls, { ...labels, right: true });
  const lw = text(loT, end - max, ly, ls, { ...labels, max: max * 0.22 });
  const x1 = end - max + lw + gutter, x2 = end - hw - gutter;
  const g = c.createLinearGradient(x1, 0, x2, 0);
  for (const [p, col] of m.stops || legendGradientStops) g.addColorStop(p, col);
  rect(x1, ly - ls * 0.68, x2 - x1, ls * 0.56, g);
  if (foot) text(foot, mx, ly, ls, { color: dim, max: mw - max - 14 });
  return { W, H, texts, mosaic: mos };
}

// ---------- los cuatro contenidos ----------
function poolItems(scene, hiId) {
  const arr = [];
  for (const e of scene.pool.values()) if (!e.dead && !e.ghost && e.where === 'pool') arr.push(e);
  const split = scene.projMode || scene.feeHint != null;
  arr.sort((a, b) => (split ? b.band - a.band : 0) || b.rate - a.rate);
  const sample = arr.slice(0, 9000);
  if (hiId) {
    const i = arr.findIndex(e => e.id === hiId);
    if (i < 0) return []; // ya salió de la escena
    if (i >= sample.length) sample[sample.length - 1] = arr[i];
  }
  return sample.map(e => ({ s: e.cells, col: feeCss(e.rate), dim: hiId ? e.id !== hiId : split && !e.band, hi: e.id === hiId }));
}
const blockItems = (thumb, hiId) => thumb.ordered.map((t, i) => ({ s: thumb.pos[3 * i + 2], col: i === 0 ? '#ffffff' : feeCss(t.rate), dim: hiId ? t.txid !== hiId : false, hi: t.txid === hiId }));

// Solo estos dos campos pueden contener el importe o el identificador abreviado.
// Se quitan antes de pintar, describir la imagen y elegir el nombre del archivo.
function privateTx(model, { hideId, hideValue }) {
  return { ...model, foot: hideId ? '' : model.foot,
    stats: hideValue && model.hasValue ? model.stats.slice(0, -1) : model.stats };
}

export function buildCard(kind, { scene, get, tx, hideValue = false, hideId = false, demo = false }) {
  const S = get(), common = { time: utc(new Date()), demo, scale: feeScale(), stops: legendGradientStops };
  if (kind === 'pool') {
    const cut = S.proj[0]?.feeRange?.[0], next = S.fees?.fastestFee ?? S.proj[0]?.medianFee, q = S.mem?.vsize / 1e6;
    const items = poolItems(scene);
    if (!items.length) return null;
    return { ...common, kicker: T`MEMPOOL · AHORA`, big: nf.format(S.mem?.count ?? items.length),
      unit: S.mem?.count == null ? T`txs en la muestra` : T`txs en cola`,
      sub: !Number.isFinite(q) ? '' : q <= 1 ? T`Todo cabe en el próximo bloque` : T`≈ ${nf.format(Math.max(2, Math.round(q)))} bloques de cola · ${fmtVsize(S.mem.vsize)}`,
      stats: [next != null && [T`Próximo bloque`, fmtRate(next), 'sat/vB'], cut != null && [T`Corte`, '≥ ' + fmtRate(cut), 'sat/vB'],
        S.fees?.hourFee != null && [T`En ~1 h`, fmtRate(S.fees.hourFee), 'sat/vB'], S.tip && [T`Altura`, nf.format(S.tip.height), '']].filter(Boolean),
      items, foot: S.mem?.count > items.length ? T`Muestra de ${nf.format(items.length)}` + (items.length === 1 ? T` tx` : T` txs`) : '' };
  }
  if (kind === 'block') {
    const b = S.viewing;
    if (!b?.thumb) return null;
    const fees = b.extras?.totalFees ?? b.fees, n = b.txs ?? b.tx_count, pool = clean(b.extras?.pool?.name, 28), med = b.extras?.medianFee;
    const when = b.timestamp ? utc(new Date(b.timestamp * 1000)) : '';
    return { ...common, kicker: T`BLOQUE`, chip: b.id === S.tip?.id ? T`EL ÚLTIMO` : '', big: '#' + nf.format(b.height), sub: [pool, when].filter(Boolean).join(' · '),
      stats: [n && [T`Transacciones`, nf.format(n), ''], fees != null && [T`Fees`, fix(fees / 1e8, fees >= 1e8 ? 2 : 3), '₿'],
        med != null && [T`Mediana`, '~' + fmtRate(med), 'sat/vB'], b.weight && [T`Tamaño`, fix(b.weight / 4e6, 2), 'MvB']].filter(Boolean), items: blockItems(b.thumb), base: { pos: b.thumb.pos, cols: BLOCK_COLS } };
  }
  if (kind === 'sum') {                                // los últimos bloques cargados (no un periodo fijo): lo que hay en la tira
    const bs = S.chain.filter(b => b && b.height != null).slice(0, 36), n = bs.length;
    if (n < 2) return null;
    const meds = bs.map(b => b.extras?.medianFee).filter(v => v >= 0 && v != null).sort((a, b) => a - b);
    const mid = Math.floor(meds.length / 2), med = meds.length ? (meds[mid] + meds[meds.length - 1 - mid]) / 2 : null;
    const bars = bs.slice().reverse().map(b => ({ fill: b.weight > 0 ? Math.min(1, b.weight / 4e6) : null, col: b.extras?.medianFee == null ? null : feeCss(b.extras.medianFee) }));
    const fill = bars.every(b => b.fill != null) ? bars.reduce((a, b) => a + b.fill, 0) / n : null;
    const by = new Map(); for (const b of bs) { const p = clean(b.extras?.pool?.name, 22); if (p) by.set(p, (by.get(p) || 0) + 1); }
    const lead = [...by].sort((a, b) => b[1] - a[1])[0];
    const txs = bs.every(b => b.tx_count != null || b.txs != null) ? bs.reduce((a, b) => a + (b.tx_count ?? b.txs), 0) : null;
    const span = bs[0].timestamp && bs[n - 1].timestamp ? bs[0].timestamp - bs[n - 1].timestamp : 0;
    const dur = span > 0 ? (span >= 5400 ? `≈ ${fix(span / 3600, 1)} h` : `≈ ${Math.round(span / 60)} min`) : '';
    return { ...common, kicker: T`ÚLTIMOS ${n} BLOQUES`, big: med != null ? fmtRate(med) : '—', unit: med != null ? 'sat/vB' : '',
      sub: [T`fee mediana · #${nf.format(bs[n - 1].height)} – #${nf.format(bs[0].height)}`, dur].filter(Boolean).join(' · '),
      stats: [[T`Bloques`, nf.format(n), ''], lead && [T`Pool líder` + ' · ' + T`${lead[1]} de ${n}`, lead[0]], fill != null && [T`Relleno medio`, nf.format(Math.round(fill * 100)), '%'], txs != null && [T`Transacciones`, nf.format(txs), '']].filter(Boolean),
      bars, items: [], foot: T`relleno de cada bloque` };
  }
  const t = tx();
  if (!t) return null;
  const inBlock = t.confirmed ? (S.viewing?.thumb && scene.blockIds.has(t.txid) ? S.viewing : S.chain.find(b => b.thumb?.ordered.some(x => x.txid === t.txid))) : null;
  const items = inBlock ? blockItems(inBlock.thumb, t.txid) : !t.confirmed && scene.pool.has(t.txid) ? poolItems(scene, t.txid) : [];
  const col = t.cb ? '#ffffff' : feeCss(t.rate);
  const where = t.confirmed ? (t.height != null ? T`Bloque #${nf.format(t.height)}` : T`En la cadena`)
    : !t.pos || t.pos.i < 0 ? T`Esperando en el mempool` : t.pos.i === 0 ? T`Próximo bloque estimado` : t.pos.rest ? T`Al fondo de la cola` : T`En cola: bloque +${t.pos.i + 1}`;
  return privateTx({ ...common, kicker: T`TRANSACCIÓN`, chip: t.confirmed ? T`✓ CONFIRMADA` : T`SIN CONFIRMAR`, confirmed: t.confirmed,
    big: t.cb ? T`Coinbase` : fmtRate(t.rate), unit: t.cb ? '' : 'sat/vB', sub: where + (t.confs > 0 ? ` · ${nf.format(t.confs)} ${t.confs === 1 ? T`confirmación` : T`confirmaciones`}` : ''),
    hasValue: t.value != null, stats: [!t.cb && t.fee != null && [T`Comisión`, nf.format(t.fee), 'sats'], [T`Tamaño`, nf.format(t.vsize), 'vB'],
      t.value != null && [T`Mueve`, fmtBTC(t.value).replace(/\s*₿$/, ''), '₿']].filter(Boolean),
    items, base: inBlock ? { pos: inBlock.thumb.pos, cols: BLOCK_COLS } : null, solo: items.length ? null : { col, s: cellsFor(t.vsize) },
    foot: short(t.txid) }, { hideId, hideValue });
}
const fileName = (kind, S, t) => `live-blocks-${kind === 'sum' ? `resumen-${S.tip?.height ?? 'ahora'}` : kind === 'pool' ? `mempool-${S.tip?.height ?? 'ahora'}` : kind === 'block' ? `bloque-${S.viewing?.height}` : `tx-${t?.txid.slice(0, 8)}`}.png`;

// ---------- el panel: vista previa, medida y qué hacer con ella ----------
export function createCard({ scene, get, tx }) {
  const dlg = $('card'), cv = $('card-cv'), status = $('card-st'), wrap = $('card-pv'), zoom = $('card-zoom');
  const privacy = $('card-privacy'), hide = $('card-hide'), hideId = $('card-hide-id');
  const buttons = id => [...$(id).querySelectorAll('button')];
  const kindB = buttons('card-kind'), fmtB = buttons('card-fmt'), lookB = buttons('card-look');
  const bShare = $('card-share'), bCopy = $('card-copy'), bSave = $('card-save');
  let kind = 'pool', fmt = 'h', look = 'dark', blob = null, name = '', seq = 0, sayT = 0, last = null, info = '', snapshot = null;

  function say(t, cls = '') {
    clearTimeout(sayT);
    status.textContent = t; status.className = cls;
    if (cls === 'ok') sayT = setTimeout(() => say(info), 2400);
  }
  bCopy.hidden = !(window.ClipboardItem && navigator.clipboard?.write);
  function ready(ok) { for (const b of [bShare, bCopy, bSave]) b.disabled = !ok; }

  // Congelar también la hora y la escala al elegir el contenido. Cambiar de tema o formato
  // no cambia de bloque ni mezcla los colores de un instante con la leyenda de otro.
  function capture() {
    const S = get(), t = tx();
    const avail = { pool: scene.pool.size > 0, block: !!S.viewing?.thumb, tx: !!t, sum: (S.chain?.length || 0) >= 2 };
    if (!avail[kind]) kind = Object.keys(avail).find(k => avail[k]) || 'pool';
    kindB.forEach(b => {
      const k = b.dataset.k;
      b.setAttribute('aria-pressed', String(k === kind)); b.disabled = !avail[k];
      b.title = avail[k] ? tr(KINDS[k]) : k === 'tx' ? T`Abre antes una transacción` : T`Aún no hay datos`;
    });
    privacy.hidden = kind !== 'tx' || !t;
    hide.closest('label').hidden = t?.value == null;
    name = fileName(kind, S, t);
    try { snapshot = buildCard(kind, { scene, get: () => S, tx: () => t, demo: document.body.classList.contains('is-demo') }); }
    catch { snapshot = null; }
    render();
  }
  function render() {
    const my = ++seq;
    fmtB.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === fmt)));
    lookB.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.look === look)));
    last = blob = null; ready(false); cv.removeAttribute('aria-label');
    wrap.classList.toggle('wait', !snapshot); zoom.disabled = !snapshot;
    if (!snapshot) { say(T`Aún no hay datos para la imagen.`, 'ko'); return; }
    const model = kind === 'tx' ? privateTx(snapshot, { hideId: hideId.checked, hideValue: hide.checked }) : snapshot;
    const [W, H, label] = FORMATS[fmt];
    say(T`Generando…`, 'busy');
    function generate(px) {
      try {
        last = { kind, fmt, look, px, ...drawCard(cv, fmt, model, px, look === 'light') };
        cv.toBlob(b => {
          if (my !== seq || !dlg.open) return;
          if (px > 1 && (!b || b.size > MAX_BYTES)) return generate(1);
          if (!b) { say(T`No se pudo generar la imagen.`, 'ko'); return; }
          blob = b; last.bytes = b.size;
          try { bShare.hidden = !navigator.canShare?.({ files: [file()] }); } catch { bShare.hidden = true; }
          const desc = T`Vista previa: ${tr(KINDS[kind])}, ${tr(label)} ${W * px}×${H * px}`;
          cv.setAttribute('aria-label', [desc, ...last.texts.map(d => d.t)].join(' · '));
          info = `PNG · ${W * px}×${H * px} px · ${b.size >= 1e6 ? fix(b.size / 1e6, 1) + ' MB' : Math.round(b.size / 1e3) + ' kB'}`;
          ready(true); say(info);
        }, 'image/png');
      } catch {
        if (px > 1) return generate(1);
        say(T`No se pudo generar la imagen.`, 'ko');
      }
    }
    generate(navigator.deviceMemory && navigator.deviceMemory < 4 ? 1 : 2);
  }
  const downloadName = () => kind === 'tx' && hideId.checked ? 'live-blocks-tx.png' : name;
  const file = () => new File([blob], downloadName(), { type: 'image/png' });
  kindB.forEach(b => { b.onclick = () => { kind = b.dataset.k; capture(); }; });
  fmtB.forEach(b => { b.onclick = () => { fmt = b.dataset.f; render(); }; });
  lookB.forEach(b => { b.onclick = () => { look = b.dataset.look; render(); }; });
  hide.onchange = hideId.onchange = render;

  function expand(on) {
    dlg.classList.toggle('expanded', on);
    // En móvil la imagen ampliada se recorre también con las flechas.
    if (on) wrap.tabIndex = 0;
    else { wrap.removeAttribute('tabindex'); wrap.scrollLeft = wrap.scrollTop = 0; }
    zoom.setAttribute('aria-pressed', String(on));
  }
  zoom.onclick = () => expand(!dlg.classList.contains('expanded'));
  dlg.addEventListener('cancel', ev => {
    if (dlg.classList.contains('expanded')) { ev.preventDefault(); expand(false); }
  });
  bSave.onclick = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = downloadName(); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    say(T`Descargada ✓`, 'ok');
  };
  bCopy.onclick = async () => {
    if (!blob) return;
    const my = seq;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); if (my === seq) say(T`Imagen copiada ✓`, 'ok'); }
    catch { if (my === seq) say(T`No se pudo copiar: descárgala.`, 'ko'); }
  };
  bShare.onclick = async () => {
    if (!blob) return;
    const my = seq;
    try { await navigator.share({ files: [file()] }); }
    catch (e) { if (my === seq && e?.name !== 'AbortError') say(T`No se pudo compartir: descárgala.`, 'ko'); }
  };
  $('card-x').onclick = () => dlg.close();
  dlg.addEventListener('click', ev => {
    if (ev.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) dlg.close();
  });
  dlg.addEventListener('close', () => {
    seq++; clearTimeout(sayT); blob = snapshot = last = null; name = info = '';
    cv.width = cv.height = 0; cv.removeAttribute('aria-label'); expand(false);
  });

  return {
    get isOpen() { return dlg.open; },
    get last() { return last; },
    open(k) {
      if (k) kind = k;
      hide.checked = hideId.checked = true;
      if (!dlg.open) dlg.showModal();
      capture();
    },
  };
}
