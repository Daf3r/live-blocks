import { MempoolSource, parseApi } from './api.js';
import { DemoSource } from './demo.js';
import { Scene } from './scene.js';
import { BLOCK_COLS } from './pack.js';
import { feeColor, feeCss, rgb, feePos, legendGradient, LEGEND_TICKS } from './color.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEFAULT_API = 'https://mempool.polarzero.dev';   // instancia propia por defecto
const PUBLIC_API = 'https://mempool.space';
const demo = params.has('demo');
// localStorage puede faltar o estar bloqueado (cookies desactivadas, iframe aislado): nunca debe tumbar la página
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ } },
};
// El servidor: ?api= manda sobre lo guardado con ⚙; ambos se validan (solo http/https) y se
// normalizan sin barras finales ni sufijo /api. Si ?api= no vale, se ignora y se avisa.
const askedApi = params.get('api');
const base = parseApi(askedApi) || parseApi(store.get('lb.api')) || DEFAULT_API;
const badApi = !demo && !!askedApi && !parseApi(askedApi);
const host = demo ? 'demo' : base.replace(/^https?:\/\//, '');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- formato ----------
const nf = new Intl.NumberFormat('es');
const fix = (v, d) => new Intl.NumberFormat('es', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
const fmtRate = r => (r == null || !isFinite(r) ? '—' : r < 1 ? fix(r, 2) : r < 10 ? fix(r, 1) : nf.format(Math.round(r)));
const fmtBTC = sats => (sats >= 1e8 ? fix(sats / 1e8, 3) : sats >= 1e6 ? fix(sats / 1e8, 4) : fix(sats / 1e8, 6)) + ' ₿';
const fmtSize = v => (v >= 1000 ? fix(v / 1000, 1) + ' kvB' : nf.format(Math.round(v || 0)) + ' vB');
const fmtVsize = v => (v >= 1e6 ? fix(v / 1e6, 1) + ' MvB' : nf.format(Math.round(v / 1e3)) + ' kvB');
const fmtUSD = v => '$' + (v >= 100 ? nf.format(Math.round(v)) : fix(v, 2));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function ago(ts) {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return `hace ${Math.floor(s)} s`;
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `hace ${Math.floor(s / 86400)} d`;
}
const clock = ts => { const s = Math.max(0, Math.floor(Date.now() / 1000 - ts)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// Halving: puro protocolo (210 000 bloques por era), nada inventado.
const HALVING = 210_000;
const subsidy = h => Math.floor(5_000_000_000 / 2 ** Math.floor(h / HALVING));   // sats

// ---------- estado ----------
const src = demo ? new DemoSource() : new MempoolSource({ base });
const scene = new Scene($('scene'));
window.__scene = scene; window.__src = src;                // depuración
const history = [];                                         // metadatos de bloques, el más nuevo primero
let viewing = null, tipMeta = null, token = 0, usd = null, inflow = null, lastFees = null, proj = [];
let holding = false, held = [], holdToken = 0, holdTimer;
let fitBlockSub = null;                                     // reajusta el subtítulo del bloque a su hueco

document.body.classList.toggle('is-demo', demo);
$('api-label').textContent = host;
$('settings').setAttribute('aria-label', demo ? 'Modo demo. Cambiar el servidor de la API' : `Servidor de la API: ${host}. Cambiar`);
$('demo-badge').hidden = !demo;

// ---------- leyenda ----------
$('legend-bar').style.background = legendGradient;
$('legend-ticks').replaceChildren(...LEGEND_TICKS.map(([v, label, major]) => {
  const i = document.createElement('i');         // sin estilos en línea en el HTML: la CSP no los permite
  if (major) i.className = 'maj';
  i.style.left = (feePos(v) * 100).toFixed(1) + '%';
  if (label) { const s = document.createElement('span'); s.textContent = label; i.append(s); }
  return i;
}));
function legendMark(rate) {
  const m = $('legend-mark');
  if (rate == null) { m.hidden = true; return; }
  m.hidden = false; m.style.left = (feePos(rate) * 100).toFixed(1) + '%';
  m.dataset.v = fmtRate(rate);
}
let lastCut = null;
function legendCut(rate) {
  const m = $('legend-cut');
  if (rate == null) { m.hidden = true; return; }
  m.hidden = false; m.style.left = (feePos(rate) * 100).toFixed(1) + '%';
  m.title = `Corte estimado del próximo bloque: ${fmtRate(rate)} sat/vB`;
  if (lastCut != null && Math.abs(rate - lastCut) > lastCut * 0.01 && !reduce.matches) { m.classList.remove('bump'); void m.offsetWidth; m.classList.add('bump'); }
  lastCut = rate;
}

// ---------- lema rotatorio ----------
const MOTTOS = ['fix the money', 'stay humble, stack sats', 'tick tock, next block', 'no pidas permiso',
  'number go up', 'hodl', "don't trust, verify", '1 ₿ = 1 ₿', '21 000 000. Ni uno más.', 'tu nodo, tus reglas'];
let motto = Math.floor(Math.random() * MOTTOS.length);
function nextMotto(first) {
  const el = $('tagline'), swap = () => { el.textContent = MOTTOS[motto = (motto + 1) % MOTTOS.length]; el.classList.remove('out'); };
  if (first === true || reduce.matches) return swap();
  el.classList.add('out');                         // se apaga el lema viejo y luego entra el nuevo: nunca los dos a la vez
  setTimeout(swap, 320);
}
nextMotto(true); setInterval(nextMotto, 9000);

// ---------- ajustes ----------
const cfg = $('cfg'), cfgForm = cfg.querySelector('form'), cfgUrl = $('cfg-url');
const cfgBad = bad => { $('cfg-err').hidden = !bad; cfgUrl.setAttribute('aria-invalid', String(bad)); };
$('settings').onclick = () => { cfgUrl.value = demo ? '' : base; cfgBad(false); cfg.showModal(); cfgUrl.select(); };
cfgUrl.addEventListener('input', () => cfgBad(false));
// Enter en el campo = Guardar (sin esto, el botón por defecto del formulario sería «Cancelar»)
cfgUrl.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); cfgForm.requestSubmit(cfgForm.querySelector('[value="save"]')); } });
// Guardar una URL que no vale no cierra el diálogo: se explica qué se espera
cfgForm.addEventListener('submit', ev => {
  if (ev.submitter?.value === 'save' && cfgUrl.value.trim() && !parseApi(cfgUrl.value)) { ev.preventDefault(); cfgBad(true); cfgUrl.focus(); }
});
cfg.addEventListener('close', () => {
  const act = cfg.returnValue, v = parseApi(cfgUrl.value);
  cfg.returnValue = '';                            // un Esc posterior no repite la última acción
  if (!act || act === 'cancel') return;
  params.delete('api'); params.delete('demo'); params.delete('every');
  if (act === 'demo') params.set('demo', '1');
  else if (act === 'default' || (act === 'save' && !v)) store.del('lb.api');
  else {
    const url = act === 'public' ? PUBLIC_API : v;
    if (!store.set('lb.api', url)) params.set('api', url);     // sin almacenamiento: al menos va en la URL
  }
  location.search = params.toString();
});

// ---------- guía ----------
const guide = $('guide');
function showGuide(open, remember = !open) {
  guide.hidden = !open;
  $('help').setAttribute('aria-expanded', String(open));
  if (remember) store.set('lb.guide', '1');        // ya la has visto: no vuelve a abrirse sola
}
showGuide(!store.get('lb.guide') && innerWidth >= 760, false);
$('guide-x').onclick = () => { showGuide(false); $('help').focus(); };
$('help').onclick = () => showGuide(guide.hidden);

// ---------- etiquetas sobre el canvas ----------
scene.onLayout = L => {
  const place = (el, r) => { el.style.left = r.x + 'px'; el.style.top = r.y + 'px'; el.style.width = r.w + 'px'; };
  place($('lbl-pool'), L.labels.pool);
  place($('lbl-block'), L.labels.block);
  $('lbl-block').classList.toggle('side', !!L.labels.block.side);     // móvil: etiqueta junto al bloque
  fitBlockSub?.();
  const box = (el, r) => Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  box($('pool-empty'), L.pool);
  box($('blk-msg'), L.block);
  const t = $('toast');
  t.style.left = (L.vertical ? innerWidth / 2 : L.pool.x + L.pool.w / 2) + 'px';
  t.style.top = (L.vertical ? 8 : L.pool.y + 10) + 'px';
  const fd = $('feed'), FL = L.labels.feed;
  fd.classList.toggle('v', L.vertical);
  Object.assign(fd.style, { left: FL.x + 'px', top: FL.y + 'px', width: FL.w + 'px' });
  const f = $('flow');
  f.classList.toggle('v', L.vertical);
  if (L.vertical) Object.assign(f.style, { left: L.block.x + L.block.w / 2 + 'px', top: L.pool.y + L.pool.h + 11 + 'px' });
  else Object.assign(f.style, { left: (L.pool.x + L.pool.w + L.block.x) / 2 + 'px', top: L.block.y + L.block.h / 2 + 'px' });
};
scene.computeRects();
// el bloque saliente se encoge hacia la primera tarjeta del historial (la cadena)
scene.historyTarget = id => {
  const c = cards.get(id)?.cv || document.querySelector('#history .blk canvas');
  if (!c) return null;
  const a = c.getBoundingClientRect(), b = $('scene').getBoundingClientRect();
  if (!a.width) return null;
  return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
};

// ---------- conexión ----------
let errTimer;
src.on('status', s => {
  const dot = $('dot');
  dot.className = 'dot ' + ({ ok: 'on', degraded: 'warn', error: 'err' }[s.state] || '');
  const txt = { ok: 'Conectado en vivo', degraded: 'Conexión parcial: reintentando', error: 'Sin conexión', connecting: 'Conectando…' }[s.state];
  dot.title = s.error ? `${txt} · ${s.error}` : txt;
  dot.setAttribute('aria-label', dot.title);
  clearTimeout(errTimer);
  if (s.state === 'ok' || s.state === 'degraded') { $('banner').hidden = true; return; }
  if (s.state !== 'error') return;
  errTimer = setTimeout(() => {
    if (scene.block.ents.length) { note(`Sin conexión con ${host}. Reintentando… HODL.`); return; }
    const b = $('banner');
    b.innerHTML = `<b>Sin conexión con el nodo</b>
      <p>No se pudo hablar con <code>${esc(host)}</code>${s.error ? `: ${esc(s.error)}` : ''}.</p>
      <p class="hint">Don't trust, verify: revisa la URL (⚙) y que tu servidor permita <abbr title="Cross-Origin Resource Sharing">CORS</abbr> desde esta página (o sírvela desde el mismo dominio).</p>
      <div class="acts"><button type="button" data-a="retry">Reintentar</button><button type="button" data-a="cfg">Cambiar servidor</button><a href="?demo=1">Ver la demo</a></div>`;
    b.hidden = false;
  }, 5000);
});
$('banner').addEventListener('click', ev => {
  const a = ev.target.closest('[data-a]')?.dataset.a;
  if (a === 'retry') location.reload();
  if (a === 'cfg') $('settings').click();
});

// ---------- datos en vivo ----------
src.on('tx', txs => txs.forEach(t => scene.addTx(t)));
src.on('projection', p => (holding ? held.push(p) : scene.applyProjection(p)));
let mem = null;
src.on('mempool', m => { mem = m; $('s-count').textContent = nf.format(m.count); $('s-vsize').textContent = fmtVsize(m.vsize); });
src.on('inflow', v => { if (!isFinite(v)) return; inflow = v; $('s-inflow').textContent = nf.format(Math.round(v)); });
src.on('fees', f => {
  lastFees = f;
  setFee('s-fast', f.fastestFee); setFee('s-hour', f.hourFee);
  updateTitle();
});
src.on('price', p => {
  if (!(p?.USD > 0)) return;
  const first = !usd;
  usd = p.USD;
  const sats = Math.round(1e8 / usd);
  $('st-moscow').hidden = false;
  $('s-moscow').textContent = sats >= 10000 ? nf.format(sats) : `${Math.floor(sats / 100)}:${String(sats % 100).padStart(2, '0')}`;
  $('st-moscow').title = `Moscow time: 1 $ = ${nf.format(sats)} sats (precio de ${host})`;
  if (first && viewing?.thumb && !scene.flight) blockLabel(viewing);   // añade el ≈ USD a la cabecera
});
src.on('projected', list => { proj = Array.isArray(list) ? list : []; renderProjected(); scene.setFeeHint(list?.[0]?.feeRange?.[0] ?? null); legendCut(list?.[0]?.feeRange?.[0] ?? null); });

function setFee(id, rate) {
  const el = $(id);
  el.querySelector('.chip').style.background = feeCss(rate);
  el.querySelector('.v').textContent = fmtRate(rate);
}
function updateTitle() {
  const h = history[0]?.height;
  document.title = `${h ? '#' + nf.format(h) + ' · ' : ''}${lastFees ? fmtRate(lastFees.fastestFee) + ' sat/vB · ' : ''}live-blocks`;
}

// ---------- llegadas en vivo: ritmo y últimas txs ----------
// Las txs se dibujan al caer en el mempool (escalonadas, ver Scene.drip) y a la vez entran
// aquí. tx/s es una estimación: vB/s del servidor ÷ tamaño medio de las txs que vemos llegar.
// En calma cada tx tiene su fila; en ráfagas (o si llegan de golpe) se muestran sueltas solo
// las que más pagan y el resto se agrupa en una fila «+N txs» que se va actualizando.
const recentVs = [], feedQ = [];
let feedTimer = 0, grp = null;
scene.onArrive = (e, k, quiet) => {
  recentVs.push(e.vsize || 0); if (recentVs.length > 300) recentVs.shift();
  feedQ.push({ e, k, quiet });
  if (!feedTimer) feedTimer = setTimeout(flushFeed, 220);
};
function feedRow(e, k) {
  const li = document.createElement('li');
  li.className = 'in' + (k > 0.8 ? ' hot' : '');
  li.style.setProperty('--c', e.col);
  li.innerHTML = `<i></i><span><b>${fmtRate(e.rate)}</b> sat/vB</span><span>${fmtSize(e.vsize)}</span><span class="v">${e.value != null ? fmtBTC(e.value) : ''}</span>`;
  li.title = (k > 0.8 ? 'Con prisa: paga varias veces la fee típica del próximo bloque. ' : '') + e.id;
  return li;
}
function flushFeed() {
  feedTimer = 0;
  const q = feedQ.splice(0), list = $('feed-list');
  if (!q.length) return;
  const now = performance.now();
  // a ritmo normal, una fila por tx; si llegan más de 2 por tanda (~4 tandas/s), fila suelta
  // solo para la que más paga (si entró con fanfarria) y el resto a la fila de grupo
  let solo = q;
  if (q.length > 2) { const top = q.filter(x => !x.quiet).sort((a, b) => b.e.rate - a.e.rate)[0]; solo = top ? [top] : []; }
  const rest = q.filter(x => !solo.includes(x));
  const live = grp && grp.li.isConnected && now - grp.t < 2500;
  if (rest.length) {
    if (!live) {
      grp = { li: document.createElement('li'), n: 0, vs: 0, lo: Infinity, hi: 0, t: now };
      grp.li.className = 'grp in';
      list.prepend(grp.li);
    }
    for (const { e } of rest) { grp.n++; grp.vs += e.vsize || 0; grp.lo = Math.min(grp.lo, e.rate); grp.hi = Math.max(grp.hi, e.rate); }
    grp.t = now;
    const lo = fmtRate(grp.lo), hi = fmtRate(grp.hi);
    grp.li.style.setProperty('--g', `linear-gradient(90deg,${feeCss(grp.lo)},${feeCss(grp.hi)})`);
    grp.li.style.setProperty('--c', feeCss(grp.hi));
    grp.li.innerHTML = `<i></i><span><b>+${nf.format(grp.n)}</b> txs</span><span>${fmtSize(grp.vs)}</span><span class="v">${lo === hi ? lo : lo + '–' + hi} sat/vB</span>`;
    grp.li.title = 'Ráfaga: llegadas agrupadas (las que más pagan salen sueltas debajo)';
    if (!reduce.matches && live) { grp.li.classList.remove('bump'); void grp.li.offsetWidth; grp.li.classList.add('bump'); }
  }
  // durante una ráfaga la fila de grupo se queda arriba y las sueltas entran debajo
  const anchor = grp && grp.li.isConnected && now - grp.t < 2500 && list.firstElementChild === grp.li ? grp.li : null;
  for (const { e, k } of solo.sort((a, b) => a.e.rate - b.e.rate)) { const li = feedRow(e, k); if (anchor) anchor.after(li); else list.prepend(li); }
  while (list.children.length > 5) list.lastChild.remove();
  const top = q.reduce((a, b) => (b.e.rate > a.e.rate ? b : a));
  const dot = $('feed-dot');
  dot.style.setProperty('--c', top.e.col);
  if (!reduce.matches) { dot.classList.remove('hit'); void dot.offsetWidth; dot.classList.add('hit'); }
}
function feedRate() {
  const el = $('feed-rate');
  const avg = recentVs.length >= 5 ? recentVs.reduce((a, b) => a + b, 0) / recentVs.length : 0;
  if (inflow != null && avg) {
    setHTML(el, `≈ <em>${fix(inflow / avg, 1)}</em> tx/s · <em>${nf.format(Math.round(inflow))}</em> vB/s`);
    el.title = `${nf.format(Math.round(inflow))} vB/s según ${host}; tx/s estimado con el tamaño medio (${nf.format(Math.round(avg))} vB) de las txs que ves llegar. La lista es una muestra.`;
  } else {
    setHTML(el, `<em>+${nf.format(scene.arrivalsPerMin())}</em>/min vistas`);
    el.title = 'Txs que has visto llegar en el último minuto (una muestra).';
  }
}

// Resumen de los cambios de la plantilla del próximo bloque. mempool.space la recalcula cada
// ~1-2 s, así que los cambios se acumulan por ventanas: el resumen aparece (~3 s, sumando y
// botando con cada actualización), se desvanece y vuelve con lo acumulado mientras tanto.
const tplAcc = { in: 0, out: 0, gone: 0 };
let tplOn = false, tplRest = false;
scene.onTemplate = d => {
  tplAcc.in += d.in; tplAcc.out += d.out; tplAcc.gone += d.gone;
  if (tplOn) renderTpl();
  else if (!tplRest) showTpl();
};
function renderTpl() {
  const el = $('tpl'), d = tplAcc;
  const chips = [d.in ? `<b class="in" title="Entran en el próximo bloque estimado">+${nf.format(d.in)} entran</b>` : '',
    d.out ? `<b class="out" title="Vuelven a la cola: otras pagan más">−${nf.format(d.out)} salen</b>` : '',
    d.gone ? `<b class="gone" title="Ya no están en el mempool: minadas, sustituidas (RBF) o en conflicto">✕${nf.format(d.gone)} fuera</b>` : ''].join('');
  el.innerHTML = `<span class="k" title="Plantilla del próximo bloque actualizada">↻ <span>PLANTILLA</span></span>${chips}${demo ? '<span class="sim" title="Cambios simulados (modo demo)">sim<span>ulado</span></span>' : ''}`;
  if (!reduce.matches) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
}
function showTpl() {
  tplOn = true; renderTpl(); $('tpl').classList.add('show');
  setTimeout(() => {
    tplOn = false; tplRest = true; $('tpl').classList.remove('show');
    tplAcc.in = tplAcc.out = tplAcc.gone = 0;
    setTimeout(() => { tplRest = false; if (tplAcc.in || tplAcc.out || tplAcc.gone) showTpl(); }, 1600);
  }, 3200);
}

// ---------- bloques ----------
function mergeHistory(list) {
  for (const b of list) {
    const i = history.findIndex(h => h.height === b.height);
    if (i < 0) history.push(b);
    else if (history[i].id !== b.id) history[i] = b;
    else history[i] = { ...history[i], ...b, thumb: history[i].thumb, fromPool: history[i].fromPool };
  }
  history.sort((a, b) => b.height - a.height);
  history.length = Math.min(history.length, 15);
}

src.on('blocks', list => {
  mergeHistory(list);
  renderHistory();
  if (!viewing && history.length) showBlock(history[0], { first: true });
  updateHeight(false);
});

const bootUntil = performance.now() + 9000;
src.on('block', b => {
  // al arrancar, la lista REST puede venir un bloque por detrás del WebSocket: no es un
  // bloque "recién minado" para quien acaba de abrir la página, así que sin fanfarria
  if (!viewing || (performance.now() < bootUntil && !scene.projMode)) {
    if (b.reorg) for (let i = history.length - 1; i >= 0; i--) if (history[i].height >= b.height) history.splice(i, 1);
    mergeHistory([b]); renderHistory(); updateHeight(false);
    showBlock(history.find(h => h.id === b.id) || b, { first: true });
    return;
  }
  if (b.reorg) for (let i = history.length - 1; i >= 0; i--) if (history[i].height >= b.height) history.splice(i, 1);
  mergeHistory([b]);
  b = history.find(h => h.id === b.id) || b;
  renderHistory();
  // Con la pestaña oculta solo se prepara el primer bloque que llega (su animación espera a que
  // vuelvas); los siguientes no se descargan (~1 MB cada uno): al volver se muestra el último.
  if (document.hidden) {
    if (awayBlock) { lateBlock = b; updateHeight(false); return; }
    awayBlock = true;
  }
  arrive(b);
});
let awayBlock = false, lateBlock = null;
function arrive(b) {
  holding = true; holdToken = token + 1;           // la plantilla espera a que el bloque esté dibujado
  clearTimeout(holdTimer); holdTimer = setTimeout(release, 25000);
  celebrate(b);
  showBlock(b, { animate: true });
}

function release() { holding = false; clearTimeout(holdTimer); const q = held; held = []; q.forEach(p => scene.applyProjection(p)); }

async function showBlock(meta, { animate = false, first = false } = {}) {
  const my = ++token;
  viewing = meta;
  unpin();
  blockLabel(meta, { loading: true });
  renderHistory();
  const slow = setTimeout(() => {
    if (my !== token) return;
    scene.setLoading(true);
    blkMsg(`Descargando ${meta.tx_count ? nf.format(meta.tx_count) + ' txs' : 'el bloque'}… <small>tick tock</small>`);
  }, animate ? 0 : 400);
  try {
    // un bloque ya descargado (está en la cadena con su miniatura) no se vuelve a pedir: ~1 MB menos
    const txs = meta.thumb?.ordered || await src.fetchBlockSummary(meta.id, meta);
    if (my !== token) return;                               // llegó otro bloque mientras cargaba
    if (!txs?.length) throw new Error('respuesta vacía');
    if (txs[0].unknown) {                                   // instancia sin /summary: solo sabemos txids
      txs.forEach(t => {
        const e = scene.pool.get(t.txid);
        if (e) Object.assign(t, { fee: e.fee, vsize: e.vsize, value: e.value, rate: e.rate, unknown: false });
        else Object.assign(t, { vsize: 200, rate: meta.extras?.medianFee ?? 1, unknown: false });
      });
    }
    const r = scene.setBlock(meta, txs, { animate: animate && meta === viewing, first });
    meta.thumb = r;
    meta.fees = txs.slice(1).reduce((s, t) => s + (t.fee || 0), 0);
    meta.txs = txs.length;
    if (animate) meta.fromPool = r.fromPool;
    blkMsg(null);
    blockLabel(meta, { count: animate && !reduce.matches, sealed: !animate, flying: scene.flight?.kind === 'fly' });
    if (animate && !scene.flight) scene.onSettle?.('fly');   // sin animación (movimiento reducido): cuenta igual
    renderHistory();
  } catch (e) {
    if (my !== token) return;
    console.warn('bloque', meta.height, e);
    blkMsg(`No se pudo descargar el bloque #${nf.format(meta.height)}.<small>${esc(e.message)}</small><button type="button" id="blk-retry">Reintentar</button>`);
    $('blk-retry').onclick = () => showBlock(meta, { animate: false });
    blockLabel(meta, { error: true });
  } finally {
    clearTimeout(slow);
    if (my === token) scene.setLoading(false);
    if (holding && holdToken === my) release();
  }
}

function blkMsg(html) {
  const m = $('blk-msg');
  m.hidden = !html;
  if (html) m.querySelector('div').innerHTML = html;
}

// Cabecera del bloque: altura, pool, txs, fees totales (y USD solo si el servidor da precio).
let countAnim = 0;
function blockLabel(meta, o = {}) {
  const latest = meta.id === history[0]?.id;
  $('blk-h').textContent = '#' + nf.format(meta.height);
  $('back').hidden = latest;
  const seal = $('seal');
  seal.hidden = !!(o.loading || o.error || o.flying);   // el sello se estampa al asentarse (onSettle)
  seal.textContent = latest ? '✓ SELLADO' : 'HISTÓRICO';
  seal.classList.toggle('old', !latest);
  if (o.sealed) seal.classList.remove('stamp');
  const fees = meta.extras?.totalFees ?? meta.fees;
  const n = meta.txs ?? meta.tx_count;
  // si no cabe en una línea se quita lo menos importante: mediana, ≈ USD, pool
  const sub = $('blk-sub');
  let drop = 0;
  const render = k => {
    const bits = [];
    if (meta.extras?.pool?.name && drop < 3) bits.push(`<b>${esc(meta.extras.pool.name)}</b>`);
    if (n) bits.push(`<span class="num">${nf.format(Math.round(n * k))}</span> txs`);
    if (fees != null) bits.push(`fees <span class="num">${fmtBTC(fees * k)}</span>${usd && drop < 2 ? ` <span class="usd">≈ ${fmtUSD(fees * k / 1e8 * usd)}</span>` : ''}`);
    if (meta.extras?.medianFee != null && drop < 1) bits.push(`~${fmtRate(meta.extras.medianFee)} sat/vB`);
    if (meta.timestamp) bits.push(`<span class="ago" data-ts="${+meta.timestamp || 0}">${ago(meta.timestamp)}</span>`);
    if (o.loading) bits.push('<span class="loading">descargando…</span>');
    sub.innerHTML = bits.map(b => `<span class="bit">${b}</span>`).join('<i class="sep">·</i>');
  };
  // en móvil, con la etiqueta al lado del bloque, tampoco debe bajar más que el bloque
  const lbl = $('lbl-block');
  const over = () => sub.scrollWidth > sub.clientWidth + 1 || (lbl.classList.contains('side') && lbl.offsetHeight > scene.slot.h + scene.depth + 12);
  fitBlockSub = () => { drop = 0; render(1); while (drop < 3 && over()) { drop++; render(1); } };
  fitBlockSub();
  cancelAnimationFrame(countAnim);
  if (o.count) {                                   // contador: las txs "entran" mientras vuelan
    const t0 = performance.now();
    const tick = now => { const p = Math.min(1, (now - t0) / 2100); render(1 - (1 - p) ** 3); if (p < 1) countAnim = requestAnimationFrame(tick); };
    tick(t0);
  } else render(1);
}
$('back').onclick = () => history[0] && showBlock(history[0]);

scene.onSettle = kind => {
  if (kind !== 'fly') return;
  const seal = $('seal');
  seal.hidden = false; seal.classList.remove('stamp'); void seal.offsetWidth; seal.classList.add('stamp');
  const m = viewing;
  if (m?.fromPool != null && m.txs) {
    $('toast-sub').textContent = `${nf.format(m.fromPool)} de ${nf.format(m.txs - 1)} txs salieron del mempool que estabas viendo.`;
  }
};

// ---------- el momento del bloque ----------
let toastTimer, pendingCelebrate = null;
function celebrate(b) {
  if (document.hidden) { pendingCelebrate = b; updateHeight(false); return; }   // la altura sí se actualiza (título de la pestaña)
  pendingCelebrate = null;
  const t = $('toast');
  $('toast-kicker').textContent = b.reorg ? '⚠ REORG · DON\'T TRUST, VERIFY' : demo ? '⛏ BLOQUE MINADO · SIMULADO' : '⛏ ¡EL BLOQUE LLEGÓ!';
  $('toast-main').textContent = '#' + nf.format(b.height);
  const pool = b.extras?.pool?.name;
  $('toast-sub').textContent = [pool, b.tx_count ? nf.format(b.tx_count) + ' txs' : '', b.reorg ? 'sustituye al anterior' : 'tick tock, next block'].filter(Boolean).join(' · ');
  t.hidden = false; t.classList.remove('go'); void t.offsetWidth; t.classList.add('go');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 7000);
  scene.boom();
  if (!reduce.matches) {
    const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    const m = document.querySelector('main'); m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake');
  }
  updateHeight(true);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  awayBlock = false;
  const late = lateBlock && (history.find(h => h.id === lateBlock.id) || history[0]);
  lateBlock = null;
  if (late) arrive(late);                          // llegaron más bloques mientras no mirabas: el último, ahora
  else if (pendingCelebrate) celebrate(pendingCelebrate);
});

// "number go up": la altura de la cabecera sube con estilo
let nguTimer;
function updateHeight(fx) {
  const top = history[0];
  if (!top) return;
  const el = $('s-height');
  el.textContent = nf.format(top.height);
  const h = top.height, sub = subsidy(h), next = (Math.floor(h / HALVING) + 1) * HALVING, left = next - h;
  $('s-halving').textContent = nf.format(left);
  $('s-sub').textContent = `${fix(sub / 1e8, 3).replace(/0+$/, '').replace(/,$/, '')} ₿ → ${fix(subsidy(next) / 1e8, 4).replace(/0+$/, '').replace(/,$/, '')} ₿`;
  $('st-halving').title = `Era ${Math.floor(h / HALVING) + 1} del subsidio. Halving en el bloque ${nf.format(next)}: faltan ${nf.format(left)} bloques (≈ ${nf.format(Math.round(left / 144))} días a 10 min/bloque).`;
  updateTitle();
  if (fx && !reduce.matches) {
    el.classList.remove('roll'); void el.offsetWidth; el.classList.add('roll');
    el.onanimationend = () => el.classList.remove('roll');
    const g = $('ngu'), hero = $('st-height');
    hero.classList.add('up'); g.classList.remove('go'); void g.offsetWidth; g.classList.add('go');
    clearTimeout(nguTimer); nguTimer = setTimeout(() => { hero.classList.remove('up'); g.classList.remove('go'); }, 3500);
  }
}

// ---------- la cadena: próximos bloques e historial ----------
function drawThumb(cv, meta) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height;
  c.clearRect(0, 0, W, H);
  const t = meta.thumb;
  if (t) {
    const cell = W / BLOCK_COLS;
    let col = null;
    t.ordered.forEach((tx, i) => {
      const css = i === 0 ? '#fff' : feeCss(tx.rate);
      if (css !== col) c.fillStyle = col = css;
      const [x, y, s] = t.pos[i];
      c.fillRect(x * cell, y * cell, Math.max(1, s * cell - (s * cell > 3 ? 0.6 : 0)), Math.max(1, s * cell - (s * cell > 3 ? 0.6 : 0)));
    });
  } else feeProfile(c, W, H, meta.extras?.feeRange, meta.weight ? meta.weight / 4e6 : 1, 0.85);
}

// Perfil de fees real (percentiles feeRange) cuando no tenemos las txs: como el bloque se
// dibuja ordenado por fee, la franja superior es lo más caro y la inferior lo más barato.
function feeProfile(c, W, H, range, fill, alpha) {
  const h = H * Math.max(0.05, Math.min(1, fill));
  if (!range?.length) { c.fillStyle = '#2a1a08'; c.fillRect(0, 0, W, h); return; }
  const stops = [1, 0.9, 0.75, 0.5, 0.25, 0.1, 0];
  const g = c.createLinearGradient(0, 0, 0, h);
  const r = [...range].sort((a, b) => b - a);
  stops.forEach((s, i) => g.addColorStop(1 - s, rgb(feeColor(r[Math.min(r.length - 1, Math.round((1 - s) * (r.length - 1)))]))));
  c.globalAlpha = alpha; c.fillStyle = g; c.fillRect(0, 0, W, h); c.globalAlpha = 1;
  c.fillStyle = 'rgba(0,0,0,0.25)';                 // textura de rejilla
  for (let x = W / 10; x < W; x += W / 10) c.fillRect(Math.round(x), 0, 1, h);
  for (let y = H / 10; y < h; y += H / 10) c.fillRect(0, Math.round(y), W, 1);
}

// Tarjeta de bloque (miniatura + 3 líneas). Las tarjetas se crean una vez y se actualizan en
// su sitio: conservan el foco del teclado, el hover y las animaciones en curso.
function card(tag, cls) {
  const el = document.createElement(tag);
  el.className = 'blk ' + cls;
  if (tag === 'button') el.type = 'button';
  const cv = document.createElement('canvas'); cv.width = cv.height = 96;
  const txt = document.createElement('span'), head = document.createElement('b'), l1 = document.createElement('span'), l2 = document.createElement('span');
  txt.className = 'txt'; txt.append(head, l1, l2);
  el.append(cv, txt);
  return { el, cv, head, l1, l2, drawn: null };
}
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const flipEase = 'cubic-bezier(.2,.9,.25,1)';

const cards = new Map();                                   // id del bloque → tarjeta
let lastTop = null, lastActive = null;
function renderHistory() {
  const box = $('history');
  const was = !reduce.matches && box.children.length ? [...box.children].map(el => [el, el.getBoundingClientRect().left]) : null;
  const els = history.map((m, i) => {
    let c = cards.get(m.id);
    if (!c) {
      c = card('button', '');
      c.el.dataset.id = m.id;
      c.el.onclick = () => { const cur = history.find(h => h.id === m.id); if (cur && cur.id !== viewing?.id) showBlock(cur); };
      c.el.addEventListener('animationend', () => c.el.classList.remove('new'));
      c.l2.className = 'ago';
      cards.set(m.id, c);
    }
    const active = m.id === viewing?.id, mf = m.extras?.medianFee, pool = m.extras?.pool?.name;
    c.el.classList.toggle('active', active);
    c.el.classList.toggle('tip', i === 0);
    if (active) c.el.setAttribute('aria-current', 'true'); else c.el.removeAttribute('aria-current');
    setText(c.head, '#' + nf.format(m.height));
    setText(c.l1, (m.tx_count ? nf.format(m.tx_count) + ' txs' : '') + (mf != null ? ` · ~${fmtRate(mf)}` : ''));
    if (m.timestamp) c.l2.dataset.ts = m.timestamp; else delete c.l2.dataset.ts;
    setText(c.l2, m.timestamp ? ago(m.timestamp) : '');
    c.el.setAttribute('aria-label', `Bloque ${nf.format(m.height)}${pool ? ', ' + pool : ''}${active ? ' (en pantalla)' : ''}`);
    c.el.title = active ? `Bloque ${nf.format(m.height)}${pool ? ' · ' + pool : ''} (en pantalla)` : `Ver el bloque ${nf.format(m.height)}${pool ? ' · ' + pool : ''}`;
    const key = m.thumb || 'perfil';                       // la miniatura solo se repinta si cambia
    if (c.drawn !== key) { c.drawn = key; drawThumb(c.cv, m); }
    return c.el;
  });
  els.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null); });
  while (box.children.length > els.length) box.lastChild.remove();
  for (const [id, c] of cards) if (!c.el.isConnected) cards.delete(id);
  const top = history[0]?.id, fresh = top && top !== lastTop;
  if (fresh) { if (lastTop) cards.get(top).el.classList.add('new'); lastTop = top; }
  // la cadena avanza: las tarjetas que ya estaban se deslizan a su nuevo sitio
  if (was) for (const [el, x] of was) {
    if (!el.isConnected) continue;
    const dx = x - el.getBoundingClientRect().left;
    if (Math.abs(dx) > 1) el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 560, easing: flipEase });
  }
  // que el bloque que se está viendo (o el recién llegado) quede a la vista en la cadena
  if (fresh || viewing?.id !== lastActive) {
    lastActive = viewing?.id;
    box.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
  }
}

const projCards = [];
let projSig = null, projPulse = 0;
function renderProjected() {
  const box = $('projected');
  const p0 = proj[0], sig = p0 ? `${p0.nTx}|${Math.round(p0.blockVSize / 1e3)}|${p0.feeRange?.[0]}` : null;
  const changed = projSig != null && sig !== projSig && performance.now() - projPulse > 4500;   // pulso, como mucho cada ~5 s
  if (changed) projPulse = performance.now();
  projSig = sig;
  const list = proj.slice(0, 3);
  while (projCards.length < list.length) { const c = card('div', 'next'); projCards.push(c); box.prepend(c.el); }   // +1 pegado a "ahora", como el mempool al bloque
  while (projCards.length > list.length) projCards.pop().el.remove();
  list.forEach((p, i) => {
    const c = projCards[i], min = p.feeRange?.[0], range = p.feeRange?.length ? p.feeRange : [p.medianFee];
    setText(c.head, `+${i + 1}`);
    setText(c.l1, `≥ ${fmtRate(min ?? p.medianFee)} sat/vB`);
    setText(c.l2, `${nf.format(p.nTx)} txs · ≈ ${(i + 1) * 10} min`);
    c.el.title = `Bloque estimado +${i + 1}: ${nf.format(p.nTx)} txs, ${fmtVsize(p.blockVSize)}, mediana ~${fmtRate(p.medianFee)} sat/vB`;
    const fill = Math.min(1, p.blockVSize / 1e6);
    const key = `${Math.round(fill * 48)}|${range.map(feeCss).join()}`;       // solo se repinta si cambia lo que se ve
    if (c.drawn !== key) {
      c.drawn = key;
      const x = c.cv.getContext('2d'), h = c.cv.height;
      x.clearRect(0, 0, c.cv.width, h);
      x.save(); x.translate(0, h - h * fill);
      feeProfile(x, c.cv.width, h, range, 1, 0.75);
      x.restore();
    }
    if (i === 0 && changed && !reduce.matches) { c.el.classList.remove('pulse'); void c.el.offsetWidth; c.el.classList.add('pulse'); }
  });
}

// relojes: "hace X" en etiquetas y tarjetas, y el tic-tac desde el último bloque
setInterval(() => {
  document.querySelectorAll('.ago[data-ts]').forEach(el => { el.textContent = ago(+el.dataset.ts); });
  const top = history[0];
  if (top?.timestamp) $('s-ago').textContent = '⏱ ' + clock(top.timestamp);
  if (pinned && !scene.isLive(pinned)) unpin();    // la tx fijada ya no está (minada, sustituida…)
  poolLabel();
}, 1000);

// los textos que se recalculan cada segundo solo tocan el DOM si cambian
const lastHTML = new WeakMap();
const setHTML = (el, html) => { if (lastHTML.get(el) !== html) { lastHTML.set(el, html); el.innerHTML = html; } };

function poolLabel() {
  const st = scene.stats;
  const bits = [];
  if (scene.projMode) bits.push(`<span class="num">${nf.format(st.band)}</span> txs al próximo bloque`);
  else if (st.total) bits.push(`<span class="num">${nf.format(st.total)}</span> txs vistas desde que llegaste`);
  if (scene.projMode && st.out) bits.push(`<span class="num">${nf.format(st.out)}</span> a la cola`);
  if (scene.projMode && st.bandVsize) bits.push(`<span class="num">${fmtVsize(st.bandVsize)}</span>`);
  setHTML($('pool-sub'), bits.join('<i class="sep">·</i>'));
  feedRate();
  // lo que no cabe en pantalla: datos reales del mempool completo (no inventamos cuadrados)
  const F = scene.free, deep = $('deep');
  const fh = scene.vertical ? 0 : $('feed').offsetHeight;       // en escritorio el feed ocupa la esquina inferior
  const show = mem && F && st.total && (scene.vertical ? F.h > 24 && F.w > 200 : F.w > 170 && F.h - fh > 110);
  deep.hidden = !show;
  if (show) {
    Object.assign(deep.style, { left: F.x + 'px', top: F.y + 'px', width: F.w + 'px', height: F.h - fh + 'px' });
    const row = scene.vertical && F.h < 96;                          // poco alto: una sola línea, compacta
    deep.classList.toggle('vert', scene.vertical);
    deep.classList.toggle('row', row);
    const rest = Math.max(0, mem.count - st.total), restVs = Math.max(0, mem.vsize - st.bandVsize);
    const arrow = scene.vertical ? '↑' : '←';
    const nb = Math.round(restVs / 1e6);
    const blocks = nb < 1 ? 'menos de <span class="num">1</span> bloque' : `≈ <span class="num">${nf.format(nb)}</span> ${nb === 1 ? 'bloque' : 'bloques'}`;
    setHTML(deep.querySelector('div'), !scene.projMode
      ? `<b>${arrow} EL MEMPOOL ENTERO</b><span><span class="num">${nf.format(mem.count)}</span> txs · ${fmtVsize(mem.vsize)}</span><small>aquí ves las que llegan desde que abriste</small>`
      : rest < 50 || restVs < 50_000        // casi vacío: todo lo que espera cabe en el próximo bloque
      ? `<b>✓ MEMPOOL LIMPIO</b><span>${row ? 'todo cabe en el próximo bloque' : 'todo lo que espera cabe en el próximo bloque'}</span><small>fees al mínimo: buen momento para consolidar</small>`
      : row
      ? `<b>${arrow} LA COLA SIGUE</b><span>+<span class="num">${nf.format(rest)}</span> txs · ${blocks}</span>`
      : `<b>${arrow} LA COLA SIGUE</b><span><span class="num">${nf.format(rest)}</span> txs más esperando</span><span>${blocks} de cola</span><small>paciencia de hodler</small>`);
  }
  const empty = !scene.pool.size;
  $('pool-empty').hidden = !empty;
  if (empty) setHTML($('pool-empty').querySelector('div'), scene.block.ents.length
    ? 'Esperando transacciones…<small>stay humble, stack sats</small>' : 'Conectando con el mempool…<small>tu nodo, tus reglas</small>');
}

// ---------- tooltip (ratón: al pasar; táctil/clic: fijado con acciones) ----------
const tip = $('tip'), cv = $('scene');
let pinned = null;
function status(e) {                                // [clase, texto]: en qué punto del camino está la tx
  const h = scene.block.meta?.height;
  switch (scene.where(e)) {
    case 'coinbase': return ['ok', `⛏ Coinbase: sats recién emitidos (${fmtBTC(subsidy(h || 0))} de subsidio)`];
    case 'block': return ['ok', `✓ Confirmada en el bloque #${nf.format(h)}. Inmutable.`];
    case 'next': return ['next', '▸ Entra en el próximo bloque (estimado)'];
    case 'likely': return ['next', '▸ Paga como para entrar en el próximo bloque'];
    case 'wait': return ['wait', '◂ A la cola: paga menos que el corte actual'];
    default: return ['wait', 'Sin confirmar'];
  }
}
function tipHTML(e, full) {
  const r = e.rate, tag = e.coinbase ? '' : Math.round(r) === 21 ? '<em>21 · respect</em>' : r >= 50 ? '<em>🔥 con prisa</em>' : r > 0 && r <= 0.2 ? '<em>🐢 paciencia de hodler</em>' : '';
  const rows = [
    ['Tamaño', `${nf.format(Math.round(e.vsize))} vB`],
    e.coinbase ? null : ['Comisión', `${nf.format(Math.round(e.fee))} sats${usd ? ` <small>≈ ${fmtUSD(e.fee / 1e8 * usd)}</small>` : ''}`],
    ['Valor', e.value != null ? fmtBTC(e.value) : '—'],
    e.time && e.where === 'pool' ? ['Vista', ago(e.time)] : null,
  ].filter(Boolean);
  const real = !demo && /^[0-9a-f]{64}$/.test(e.id), [cls, txt] = status(e);
  return `<div class="t-rate"><i></i><b>${e.coinbase ? 'coinbase' : fmtRate(r) + ' <small>sat/vB</small>'}</b>${tag}</div>
    <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    <span class="st ${cls}">${txt}</span>
    <code>${esc(e.id.slice(0, 16))}…${esc(e.id.slice(-8))}</code>
    ${full ? `<div class="t-act">${real ? `<a href="${esc(src.explorer)}/tx/${e.id}" target="_blank" rel="noopener noreferrer">Ver en el explorador ↗</a>` : '<span class="mute">tx simulada</span>'}<button type="button" data-copy="${esc(e.id)}">Copiar txid</button></div>` : ''}`;
}
function placeTip(x, y) {
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(x + 16, innerWidth - w - 8)) + 'px';
  tip.style.top = (y + 16 + h > innerHeight - 8 ? Math.max(8, y - h - 12) : y + 16) + 'px';
}
function showTip(e, x, y, full = false) {
  tip.hidden = false;
  tip.classList.toggle('pinned', full);
  tip.innerHTML = tipHTML(e, full);
  tip.querySelector('.t-rate i').style.background = e.col;
  placeTip(x, y);
  legendMark(e.coinbase ? null : e.rate);
}
function hideTip() { tip.hidden = true; legendMark(null); }
function entScreen(e) { const r = cv.getBoundingClientRect(); return [r.left + e.x + e.s / 2, r.top + e.y + e.s / 2]; }
function pin(e, x, y) {
  pinned = e; scene.select(e);
  const keys = x == null;                          // fijada con el teclado: se anuncia a los lectores de pantalla
  if (keys) [x, y] = entScreen(e);
  showTip(e, x, y, true);
  if (keys) $('sr').textContent = `${e.coinbase ? 'Coinbase' : fmtRate(e.rate) + ' sat/vB'}, ${nf.format(Math.round(e.vsize))} vB. ${status(e)[1].replace(/^[^\wÀ-ÿ]+/, '')}`;
}
function unpin() { pinned = null; scene.select(null); hideTip(); }
function entAt(ev, tol) { const r = cv.getBoundingClientRect(); return scene.hit(ev.clientX - r.left, ev.clientY - r.top, tol); }

cv.addEventListener('pointermove', ev => {
  if (ev.pointerType !== 'mouse') return;
  const e = entAt(ev);
  scene.setHover(e);
  cv.style.cursor = e ? 'pointer' : '';
  if (pinned) return;
  if (e) showTip(e, ev.clientX, ev.clientY); else hideTip();
});
cv.addEventListener('pointerleave', () => { scene.setHover(null); if (!pinned) hideTip(); });
cv.addEventListener('click', ev => {
  const e = entAt(ev, ev.pointerType === 'mouse' ? 0 : 12);
  if (e && e !== pinned) pin(e, ev.clientX, ev.clientY); else unpin();
});
tip.addEventListener('click', ev => {
  const b = ev.target.closest('[data-copy]');
  if (!b) return;
  const done = ok => { b.textContent = ok ? '✓ Copiado' : 'No se pudo copiar'; };
  if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(() => done(true), () => done(false));
  else done(false);                                // sin API de portapapeles (página servida por http)
});
document.addEventListener('pointerdown', ev => { if (pinned && !tip.contains(ev.target) && ev.target !== cv) unpin(); });

// teclado sobre el canvas: flechas para recorrer txs, Enter para abrir
// (solo si el foco llega con el teclado: un clic ya fija la tx que toca; y con Tab se pasa del
// canvas a los botones del detalle sin que este se cierre)
cv.addEventListener('focus', () => { if (!pinned && cv.matches(':focus-visible')) { const e = scene.block.ents[1] || scene.poolArr[0]; if (e) pin(e); } });
cv.addEventListener('blur', ev => { if (!tip.contains(ev.relatedTarget) && !tip.matches(':hover')) unpin(); });
tip.addEventListener('focusout', ev => { if (pinned && !tip.contains(ev.relatedTarget) && ev.relatedTarget !== cv && !tip.matches(':hover')) unpin(); });
cv.addEventListener('keydown', ev => {
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
  if (dir) {
    ev.preventDefault();
    const cur = pinned || scene.block.ents[1];
    const n = cur && scene.neighbor(cur, ...dir);
    if (n) pin(n);
  } else if (ev.key === 'Enter' && pinned && !demo && /^[0-9a-f]{64}$/.test(pinned.id)) {
    window.open(`${src.explorer}/tx/${pinned.id}`, '_blank', 'noopener,noreferrer');
  }
});

// ---------- buscador de txid ----------
const narrow = matchMedia('(max-width:760px)');
const placeholder = () => { $('q').placeholder = narrow.matches ? 'txid…' : 'Buscar txid'; };
narrow.addEventListener('change', placeholder); placeholder();
$('search').addEventListener('submit', ev => {
  ev.preventDefault();
  const input = $('q'), q = input.value.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(q)) {
    input.classList.remove('bad'); void input.offsetWidth; input.classList.add('bad');
    note('Eso no es un txid (64 caracteres hexadecimales).');
    return;
  }
  const r = scene.find(q);
  if (r && !r.hidden) { pin(r.e); note(r.e.where === 'block' ? '✓ Encontrada: confirmada en el bloque.' : '◎ Encontrada en el mempool.'); }
  else if (r?.hidden) note('Está en el mempool, pero fuera de la parte visible (paga poco). Paciencia de hodler.');
  else if (demo) note('No está en la simulación.');
  else { note('No está a la vista: abriéndola en el explorador ↗'); window.open(`${src.explorer}/tx/${q}`, '_blank', 'noopener,noreferrer'); }
});

// ---------- cabecera que se adapta ----------
// Las cifras nunca se cortan: si no caben, se pliegan primero las menos importantes
// (ritmo de entrada, que ya sale junto al mempool; lema; fee a 1 h; Moscow time) y se
// aprietan los márgenes. Si aun así no caben (tableta), pasan a su propia fila.
const headerEl = document.querySelector('header'), statsEl = document.querySelector('.stats');
const FOLD = [statsEl.querySelector('.p3'), $('tagline'), statsEl.querySelector('.p2'), $('st-moscow'), headerEl];
let fitQueued = false;
function fitHeader() {
  fitQueued = false;
  headerEl.classList.remove('wrap');
  for (const el of FOLD) el.classList.remove('fold');
  if (narrow.matches) return;                      // en móvil las cifras se desplazan en horizontal
  const fits = () => statsEl.scrollWidth <= statsEl.clientWidth + 1;
  const fold = () => {
    for (const el of FOLD) { if (fits()) break; el.classList.add('fold'); }
    if (!fits()) return false;
    // vuelve lo plegado que quepa, de lo más a lo menos importante
    for (let i = FOLD.length - 1; i >= 0; i--) {
      const el = FOLD[i];
      if (!el.classList.contains('fold')) continue;
      el.classList.remove('fold');
      if (!fits()) el.classList.add('fold');
    }
    return true;
  };
  if (fold()) return;
  for (const el of FOLD) el.classList.remove('fold');
  headerEl.classList.add('wrap');
  fold();
}
const queueFit = () => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(fitHeader); } };
const fitObs = new ResizeObserver(queueFit);
fitObs.observe(headerEl);
for (const st of statsEl.children) fitObs.observe(st);
new MutationObserver(queueFit).observe(statsEl, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
narrow.addEventListener('change', queueFit);
queueFit();

let noteTimer;
function note(msg) {
  const n = $('note');
  n.textContent = msg; n.hidden = false;
  n.classList.remove('go'); void n.offsetWidth; n.classList.add('go');
  clearTimeout(noteTimer); noteTimer = setTimeout(() => { n.hidden = true; }, 4200);
}

// ---------- atajos ----------
let lastKey = '';
document.addEventListener('keydown', ev => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || ev.target.isContentEditable;
  if (ev.key === 'Escape') { if (pinned) unpin(); if (!guide.hidden) showGuide(false); if (typing) ev.target.blur(); return; }
  if (typing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.key === '/') { ev.preventDefault(); $('q').focus(); }
  else if (ev.key === '?') showGuide(guide.hidden);
  else if (lastKey === '2' && ev.key === '1') {           // 21
    scene.burst(210); scene.pulse = 1;
    note('21 000 000. Ni uno más. 🔒');
  }
  lastKey = ev.key;
});

if (badApi) note(`La URL de ?api= no es válida (solo http o https): usando ${host}.`);
src.start();
