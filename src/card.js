// Imagen para compartir: una tarjeta PNG del mempool, de un bloque o de una transacción, en
// cuatro medidas. Se dibuja entera en un canvas a partir del estado de la escena (no es una
// captura del DOM): fuentes del sistema, ninguna imagen externa. El único sello es el dominio
// público del sitio; nunca aparece el servidor al que estás conectado (ni ?api= ni tu nodo).
import { pack } from './pack.js';
import { feeCss, legendGradientStops, scale as feeScale } from './color.js';
import { nf, fix, fmtRate, fmtBTC, fmtVsize } from './format.js';

const SITE = 'live-blocks.polarzero.dev';
const MAX_BYTES = 1.5e6;                             // más que esto es mucho para compartir en redes
export const FORMATS = { h: [1200, 630, 'Horizontal'], sq: [1080, 1080, 'Cuadrado'], v: [1080, 1350, 'Vertical'], st: [1080, 1920, 'Historia'] };
const KINDS = { pool: 'Mempool', block: 'Bloque', tx: 'Transacción' };
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Code", Menlo, Consolas, "Liberation Mono", monospace';
const OR = '#f7931a', OR2 = '#ffb347', FG = '#f5f1e8', DIM = '#a29c91', MUTE = '#837e75', OK = '#46d483';
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const $ = id => document.getElementById(id);
const short = id => id.slice(0, 8) + '…' + id.slice(-8);
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n);      // texto del servidor: corto y sin controles
const utc = d => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;

// ---------- el mosaico ----------
// items: [{ s: lado en celdas, col, dim?, hi? }] ya ordenados. Se empaquetan para la forma del
// hueco (ancho × alto) y se dibujan desde arriba a la izquierda: lo que más paga, primero.
function mosaic(c, items, x, y, w, h) {
  if (!items.length) return null;
  let area = 0, big = 1;
  for (const it of items) { area += it.s * it.s; if (it.s > big) big = it.s; }
  // las columnas justas para llenar el hueco: se tantean unas cuantas anchuras alrededor de la
  // estimada y gana la que cabe de alto con menos columnas (cuadrados más grandes, menos marco vacío).
  // Con txs gigantes el alto no baja de forma regular, así que no vale parar en el primer fallo.
  const sizes = items.map(it => it.s), est = Math.max(big, Math.ceil(Math.sqrt(area * w / h)));
  let cols = 0, P = null;
  for (let k = -5; k <= 14 && !P; k++) {
    const n = Math.max(big, Math.round(est * (1 + k * 0.04)));
    if (n === cols) continue;
    const p = pack(sizes, cols = n);
    if (p.rows * (w / n) <= h) P = p;
  }
  if (!P) P = pack(sizes, cols);
  const cell = Math.min(w / cols, h / P.rows), ox = x + (w - cols * cell) / 2, gap = cell >= 4 ? Math.min(1.2, cell * 0.12) : 0;
  y += Math.max(0, (h - P.rows * cell) / 2);           // lo que sobre de alto, repartido arriba y abajo
  let last = null, hi = null;
  for (const pass of [true, false]) {                 // primero lo atenuado, luego lo que va a plena luz
    c.globalAlpha = pass ? 0.24 : 1;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!!it.dim !== pass) continue;
      const [px, py, s] = P.pos[i], side = Math.max(1, s * cell - gap);
      if (it.col !== last) c.fillStyle = last = it.col;
      c.fillRect(ox + px * cell, y + py * cell, side, side);
      if (it.hi) hi = { x: ox + px * cell, y: y + py * cell, s: side, col: it.col };
    }
  }
  c.globalAlpha = 1;
  return { hi, bottom: y + P.rows * cell };
}
// La tx señalada: halo de su color, borde blanco y esquinas (como el marcador de la escena).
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
  c.fillStyle = '#050505'; c.fillRect(0, 0, W, H);
  // por anillos de color plano y no con un degradado: el navegador los tramaría (ruido), y un PNG con
  // ruido de fondo pesa el doble
  const glow = (cx, cy, R, rgb, a, n) => { c.fillStyle = `rgba(${rgb},${a / n})`; for (let i = n; i > 0; i--) { c.beginPath(); c.arc(cx, cy, R * i / n, 0, 7); c.fill(); } };
  glow(W * 0.78, H * 0.42, Math.max(W, H) * 0.7, '247,147,26', 0.13, 16);
  glow(W * 0.06, H, Math.max(W, H) * 0.5, '169,63,189', 0.10, 12);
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
  let mx, my, mw, mh;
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
  c.fillStyle = 'rgba(255,255,255,.022)'; c.fillRect(mx, my, mw, mh);
  c.strokeStyle = 'rgba(247,147,26,.28)'; c.lineWidth = 1; c.strokeRect(mx + 0.5, my + 0.5, mw - 1, mh - 1);
  const inset = 12;
  if (m.solo) {                                        // sin contexto (la tx no está a la vista): su cuadrado, solo
    const side = Math.min(mw, mh) * Math.max(0.16, Math.min(0.5, m.solo.s / 48));
    spotlight(c, { x: mx + (mw - side) / 2, y: my + (mh - side) / 2, s: side, col: m.solo.col });
  } else {
    const r = mosaic(c, m.items, mx + inset, my + inset, mw - 2 * inset, mh - 2 * inset);
    if (r?.hi) spotlight(c, r.hi);
  }
  // leyenda mínima bajo el mosaico: de qué fee a qué fee va el degradé
  const [lo, hiF] = feeScale(), ly2 = my + mh + (wide ? 22 : 26), lw = wide ? 150 : 200, ls = wide ? 12 : 15;
  const loT = '≤' + String(+lo.toPrecision(2)).replace('.', ','), hiT = String(+hiF.toPrecision(2)).replace('.', ',') + '+ sat/vB';
  c.font = `500 ${ls}px ${MONO}`; if ('letterSpacing' in c) c.letterSpacing = '0px';
  const hw = c.measureText(hiT).width, lw0 = c.measureText(loT).width, lx2 = mx + mw - hw - 10 - lw;
  const lgr = c.createLinearGradient(lx2, 0, lx2 + lw, 0);
  for (const [p, col] of legendGradientStops) lgr.addColorStop(p, col);
  c.fillStyle = lgr; c.fillRect(lx2, ly2 - ls * 0.62, lw, wide ? 6 : 8);
  text(loT, lx2 - 10 - lw0, ly2, { font: MONO, weight: 500, size: ls, color: MUTE, max: lw0 + 2 });
  text(hiT, mx + mw - hw, ly2, { font: MONO, weight: 500, size: ls, color: MUTE, max: hw + 2 });
  if (m.foot) text(m.foot, mx, ly2, { font: MONO, weight: 500, size: ls, color: DIM, max: lx2 - 10 - lw0 - mx - 16 });
  return { W, H, texts };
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
    return { time, kicker: 'MEMPOOL · AHORA', big: S.mem ? nf.format(S.mem.count) : nf.format(items.length), unit: 'txs en cola',
      sub: q != null ? (q < 1.05 ? 'Todo cabe en el próximo bloque' : `≈ ${nf.format(Math.round(q))} bloques de cola · ${fmtVsize(S.mem.vsize)}`) : '',
      stats: [next != null && ['Próximo bloque', fmtRate(next), 'sat/vB'], cut != null && ['Corte', '≥ ' + fmtRate(cut), 'sat/vB'],
        S.fees?.hourFee != null && ['En ~1 h', fmtRate(S.fees.hourFee), 'sat/vB'], S.tip && ['Altura', nf.format(S.tip.height), '']].filter(Boolean), items };
  }
  if (kind === 'block') {
    const b = S.viewing;
    if (!b?.thumb) return null;
    const fees = b.extras?.totalFees ?? b.fees, n = b.txs ?? b.tx_count, pool = clean(b.extras?.pool?.name, 28), med = b.extras?.medianFee;
    const when = b.timestamp ? utc(new Date(b.timestamp * 1000)) : '';
    return { time, kicker: 'BLOQUE', chip: b.id === S.tip?.id ? ['EL ÚLTIMO', OR] : null, big: '#' + nf.format(b.height), sub: [pool, when].filter(Boolean).join(' · '),
      stats: [n && ['Transacciones', nf.format(n), ''], fees != null && ['Fees', fix(fees / 1e8, fees >= 1e8 ? 2 : 3), '₿'],
        med != null && ['Mediana', '~' + fmtRate(med), 'sat/vB'], b.weight && ['Tamaño', fix(b.weight / 4e6, 2), 'MvB']].filter(Boolean), items: blockItems(b.thumb) };
  }
  const t = tx();
  if (!t) return null;
  const inBlock = t.confirmed ? (S.viewing?.thumb && scene.blockIds.has(t.txid) ? S.viewing : S.chain.find(b => b.thumb?.ordered.some(x => x.txid === t.txid))) : null;
  const inPool = !t.confirmed && scene.pool.get(t.txid);
  const col = t.cb ? '#ffffff' : feeCss(t.rate);
  const where = t.confirmed ? (t.height != null ? `Bloque #${nf.format(t.height)}` : 'En la cadena')
    : !t.pos || t.pos.i < 0 ? 'Esperando en el mempool' : t.pos.i === 0 ? 'Entra en el próximo bloque' : t.pos.rest ? 'Al fondo de la cola' : `En cola: bloque +${t.pos.i + 1}`;
  return { time, kicker: 'TRANSACCIÓN', chip: t.confirmed ? ['✓ CONFIRMADA', OK] : ['SIN CONFIRMAR', OR2],
    big: t.cb ? 'Coinbase' : fmtRate(t.rate), unit: t.cb ? '' : 'sat/vB', sub: where + (t.confs > 0 ? ` · ${nf.format(t.confs)} ${t.confs === 1 ? 'confirmación' : 'confirmaciones'}` : ''),
    stats: [!t.cb && ['Comisión', nf.format(t.fee), 'sats'], ['Tamaño', nf.format(t.vsize), 'vB'],
      t.value != null && ['Mueve', hideValue ? '•••' : fmtBTC(t.value).replace(/\s*₿$/, ''), hideValue ? '' : '₿']].filter(Boolean),
    items: inBlock ? blockItems(inBlock.thumb, t.txid) : inPool ? poolItems(scene, t.txid) : [], solo: inBlock || inPool ? null : { col, s: Math.max(4, Math.min(48, Math.round(Math.sqrt(t.vsize / 25)))) },
    foot: short(t.txid) };
}
const fileName = (kind, S, t) => `live-blocks-${kind === 'pool' ? `mempool-${S.tip?.height ?? 'ahora'}` : kind === 'block' ? `bloque-${S.viewing?.height}` : `tx-${t?.txid.slice(0, 8)}`}.png`;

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
    const avail = { pool: scene.pool.size > 0, block: !!S.viewing?.thumb, tx: !!t };
    if (!avail[kind]) kind = avail.pool ? 'pool' : avail.block ? 'block' : 'tx';
    kindB.forEach(b => { const kd = b.dataset.k; b.setAttribute('aria-pressed', String(kd === kind)); b.disabled = !avail[kd]; b.title = avail[kd] ? '' : kd === 'tx' ? 'Abre antes una transacción' : 'Aún no hay datos'; });
    fmtB.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === fmt)));
    hide.closest('label').hidden = kind !== 'tx' || t?.value == null;
    blob = null; ready(false);
    let model = null;
    try { model = buildCard(kind, { scene, get, tx, hideValue: hide.checked }); } catch { model = null; }
    wrap.classList.toggle('wait', !model);
    if (!model) { say('Aún no hay datos para la imagen.', 'ko'); return; }
    try {
      const [W, H] = FORMATS[fmt];
      // Las de 1080 px salen a su tamaño (el nativo de las redes: más píxeles solo es más peso). La
      // horizontal se intenta al doble y, si pasa de MAX_BYTES, se queda en su tamaño.
      const draw = px => { last = { kind, fmt, px, ...drawCard(cv, fmt, model, px) }; };
      const done = (b, px) => {
        if (my !== seq) return;
        if (!b) { say('No se pudo generar la imagen.', 'ko'); return; }
        if (px > 1 && b.size > MAX_BYTES) { draw(1); cv.toBlob(b1 => done(b1, 1), 'image/png'); return; }
        blob = b; last.bytes = b.size;
        try { can.share = !!navigator.canShare?.({ files: [new File([b], name, { type: 'image/png' })] }); } catch { can.share = false; }
        bShare.hidden = !can.share; bCopy.hidden = !can.copy;
        ready(true); say(`${W * px}×${H * px} px · ${b.size >= 1e6 ? fix(b.size / 1e6, 1) + ' MB' : Math.round(b.size / 1e3) + ' kB'}`);
        clearTimeout(sayT);
      };
      const px = fmt === 'h' && !(navigator.deviceMemory && navigator.deviceMemory < 4) ? 2 : 1;
      draw(px);
      cv.setAttribute('aria-label', `Vista previa: ${KINDS[kind]}, ${FORMATS[fmt][2]} ${W}×${H}`);
      name = fileName(kind, S, t);
      say('Generando…', 'busy');
      cv.toBlob(b => done(b, px), 'image/png');
    } catch { say('No se pudo generar la imagen.', 'ko'); }
  }

  kindB.forEach(b => { b.onclick = () => { kind = b.dataset.k; render(); }; });
  fmtB.forEach(b => { b.onclick = () => { fmt = b.dataset.f; render(); }; });
  hide.onchange = render;
  bSave.onclick = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    say('Descargada ✓', 'ok');
  };
  bCopy.onclick = async () => {
    if (!blob) return;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); say('Imagen copiada ✓', 'ok'); } catch { say('No se pudo copiar: descárgala.', 'ko'); }
  };
  bShare.onclick = async () => {
    if (!blob) return;
    try { await navigator.share({ files: [new File([blob], name, { type: 'image/png' })] }); } catch (e) { if (e?.name !== 'AbortError') say('No se pudo compartir: descárgala.', 'ko'); }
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
