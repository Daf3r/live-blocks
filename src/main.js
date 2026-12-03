import { createSource } from './api.js';
import { DemoSource } from './demo.js';
import { Scene } from './scene.js';
import { BLOCK_COLS } from './pack.js';
import { feeColor, rgb, legendGradient } from './color.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEFAULT_API = 'https://mempool.space';
const base = params.get('api') || localStorage.getItem('lb.api') || DEFAULT_API;
const demo = params.has('demo');

const nf = new Intl.NumberFormat('es');
const fmtVsize = v => v >= 1e6 ? (v / 1e6).toFixed(1) + ' MvB' : nf.format(Math.round(v / 1e3)) + ' kvB';
const fmtRate = r => (r < 10 ? r.toFixed(1) : Math.round(r)) + ' sat/vB';

// ---------- cabecera, ajustes, ayuda ----------
$('legend-bar').style.background = legendGradient;
$('api-label').textContent = demo ? 'demo' : base.replace(/^https?:\/\//, '');
$('settings').onclick = () => {
  const v = prompt('URL de tu instancia mempool (compatible con la API de mempool.space):', base);
  if (v === null) return;
  v.trim() ? localStorage.setItem('lb.api', v.trim().replace(/\/+$/, '')) : localStorage.removeItem('lb.api');
  params.delete('api'); params.delete('demo');
  location.search = params.toString();
};
const guide = $('guide');
guide.hidden = !!localStorage.getItem('lb.guide') || innerWidth < 760;  // en móvil solo con el botón ?
$('guide-x').onclick = () => { guide.hidden = true; localStorage.setItem('lb.guide', '1'); };
$('help').onclick = () => { guide.hidden = !guide.hidden; };

const src = demo ? new DemoSource() : createSource({ base });
const scene = new Scene($('scene'));
window.__scene = scene; // depuración

function setFee(id, rate) {
  const el = $(id); el.lastChild.textContent = fmtRate(rate);
  el.firstChild.style.background = rgb(feeColor(rate));
}

// ---------- estado de conexión ----------
let okOnce = false, errTimer;
src.on('status', s => {
  $('dot').className = 'dot ' + (s === 'ok' ? 'on' : 'err');
  clearTimeout(errTimer);
  if (s === 'ok') { okOnce = true; $('banner').hidden = true; }
  else errTimer = setTimeout(() => {
    if (okOnce && scene.block.ents.length) return;
    const b = $('banner'); b.hidden = false;
    b.innerHTML = `No se pudo conectar con <b>${base.replace(/^https?:\/\//, '')}</b><small>Comprueba la URL (⚙) y que el servidor permita CORS desde esta página. Prueba <a href="?demo=1" style="color:inherit">el modo demo</a>.</small>`;
  }, 6000);
});

// ---------- datos en vivo ----------
src.on('tx', txs => txs.forEach(t => scene.addTx(t)));
src.on('mempool', m => { $('s-count').textContent = nf.format(m.count); $('s-vsize').textContent = fmtVsize(m.vsize); });
src.on('fees', f => { setFee('s-fast', f.fastestFee); setFee('s-hour', f.hourFee); });

const history = [];   // metadatos de bloques, el más nuevo primero
let shown = 0, token = 0, toastTimer;

src.on('blocks', blocks => {
  history.splice(0, history.length, ...blocks.slice(0, 12));
  renderHistory();
  showBlock(blocks[0], false);
});
src.on('block', b => {
  history.unshift(b); history.length = Math.min(history.length, 12);
  renderHistory(true);
  showBlock(b, true);
  const t = $('toast'), pool = b.extras?.pool?.name;
  t.textContent = `⛏ Bloque ${nf.format(b.height)}${pool ? ' · ' + pool : ''}${b.tx_count ? ' · ' + nf.format(b.tx_count) + ' txs' : ''}`;
  t.hidden = false; t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
});

async function showBlock(meta, animate) {
  const my = ++token;
  try {
    const txs = await src.fetchBlockSummary(meta.id, meta);
    if (my !== token || !txs.length) return;       // llegó otro bloque mientras cargaba
    if (txs[0].unknown) {                           // instancia sin /summary: solo sabemos txids
      txs.forEach(t => {
        const e = scene.pool.get(t.txid);
        if (e) Object.assign(t, { fee: e.fee, vsize: e.vsize, value: e.value, rate: e.rate });
        else Object.assign(t, { vsize: 200, rate: meta.extras?.medianFee ?? 5 });
      });
    }
    meta.thumb = scene.setBlock(meta, txs, animate);
    shown = meta.height;
    $('s-height').textContent = nf.format(meta.height);
    renderHistory();
  } catch (e) { console.error('bloque', meta.height, e); }
}

// ---------- tarjetas: próximos bloques e historial ----------
function drawThumb(cv, meta) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height;
  const t = meta.thumb;
  if (t) {
    const cell = Math.min(W / BLOCK_COLS, H / t.rows), ox = (W - BLOCK_COLS * cell) / 2;
    t.ordered.forEach((tx, i) => {
      c.fillStyle = i === 0 ? '#fff' : rgb(feeColor(tx.rate));
      c.fillRect(ox + t.pos[i][0] * cell, t.pos[i][1] * cell, t.pos[i][2] * cell, t.pos[i][2] * cell);
    });
  } else {
    const g = c.createLinearGradient(0, 0, 0, H);
    const mf = meta.extras?.medianFee ?? 3;
    g.addColorStop(0, rgb(feeColor(mf * 3))); g.addColorStop(1, rgb(feeColor(mf * 0.6)));
    c.fillStyle = g; c.globalAlpha = .35; c.fillRect(0, 0, W, H);
  }
}

function card(cls, head, lines, drawFn) {
  const d = document.createElement('div'); d.className = 'card ' + cls;
  const cv = document.createElement('canvas'); cv.width = 152; cv.height = 152; drawFn(cv); d.append(cv);
  const b = document.createElement('b'); b.textContent = head; d.append(b);
  lines.forEach(l => { const s = document.createElement('span'); s.textContent = l; d.append(s); });
  return d;
}

function renderHistory(isNew) {
  const box = $('history'); box.innerHTML = '';
  history.forEach((m, i) => {
    const mf = m.extras?.medianFee;
    const d = card(`${m.height === shown ? 'active' : ''} ${isNew && i === 0 ? 'new' : ''}`, nf.format(m.height),
      [m.tx_count ? nf.format(m.tx_count) + ' txs' : '', mf != null ? '~' + fmtRate(mf) : ''].filter(Boolean),
      cv => drawThumb(cv, m));
    d.onclick = () => showBlock(m, false);
    box.append(d);
  });
}

src.on('projected', list => {
  const box = $('projected'); box.innerHTML = '';
  list.slice(0, 4).forEach((p, i) => {
    const fill = Math.min(1, p.blockVSize / 1e6), mf = p.medianFee;
    const d = card('next', `+${i + 1}`, [`${nf.format(p.nTx)} txs`, '~' + fmtRate(mf)], cv => {
      const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, cv.height);
      g.addColorStop(0, rgb(feeColor(mf * 2.2))); g.addColorStop(1, rgb(feeColor(mf * 0.7)));
      c.fillStyle = g; c.globalAlpha = .55;
      const h = cv.height * fill; c.fillRect(0, cv.height - h, cv.width, h);
    });
    box.append(d);
  });
});

// ---------- tooltip y clic ----------
const tip = $('tip'), cv = $('scene');
function entAt(ev) {
  const r = cv.getBoundingClientRect();
  return scene.hit(ev.clientX - r.left, ev.clientY - r.top);
}
cv.addEventListener('pointermove', ev => {
  const e = entAt(ev);
  cv.style.cursor = e && !demo ? 'pointer' : 'default';
  if (!e) { tip.hidden = true; return; }
  tip.hidden = false;
  tip.innerHTML = `<div class="rate"><i class="sw" style="background:${e.col}"></i>${fmtRate(e.rate)}</div>
    <dl><dt>Tamaño</dt><dd>${nf.format(e.vsize)} vB</dd><dt>Fee</dt><dd>${nf.format(Math.round(e.fee))} sat</dd><dt>Valor</dt><dd>${(e.value / 1e8).toFixed(4)} BTC</dd></dl>
    <code>${e.id.slice(0, 14)}…${e.id.slice(-8)}</code>`;
  tip.style.left = Math.min(ev.clientX + 16, innerWidth - 250) + 'px';
  tip.style.top = Math.min(ev.clientY + 16, innerHeight - 140) + 'px';
});
cv.addEventListener('pointerleave', () => { tip.hidden = true; });
cv.addEventListener('click', ev => {
  const e = entAt(ev);
  if (e && !demo && /^[0-9a-f]{64}$/.test(e.id)) window.open(`${src.explorer}/tx/${e.id}`, '_blank', 'noopener');
});

// ---------- buscador de txid ----------
$('search').addEventListener('submit', ev => {
  ev.preventDefault();
  const input = $('q'), q = input.value.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(q)) { input.classList.add('bad'); setTimeout(() => input.classList.remove('bad'), 400); return; }
  if (!scene.find(q)) window.open(`${src.explorer}/tx/${q}`, '_blank', 'noopener');
});

src.start();
