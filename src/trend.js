// El mempool en el tiempo: cuánto había en cola en las últimas 2 h o 24 h. Si el servidor guarda su
// histórico (/api/v1/statistics/2h y /24h, como las instancias de mempool) se dibuja el suyo; si no
// lo da, lo que esta página ha ido viendo desde que se abrió, y se dice. Solo se pide al abrir el
// panel o cambiar de periodo (y como mucho una vez por minuto); cerrado no pide nada.
import { nf, fix } from './format.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const RANGES = { '2h': 7200, '24h': 86400 };
const STEP = 30, KEEP = 86400 / STEP, FRESH = 60000;         // muestra propia cada 30 s, 24 h como mucho
const mvb = v => fix(v / 1e6, v >= 1e7 ? 1 : 2);
const hhmm = t => { const d = new Date(t * 1000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// src.fetchStats(range) → [{ t, vsize, count, rate }] o null · demo: sin servidor, solo la sesión
export function createTrend({ tools, src, demo }) {
  const own = [], cache = {};
  let range = '2h', ui = null, open = false, pts = [], mine = false, pick = -1, loading = false, ask = 0;

  // lo que la página va viendo (evento «mempool»): la reserva si el servidor no tiene histórico
  function sample(m, rate) {
    if (!m || !(m.vsize >= 0)) return;
    const t = Date.now() / 1000, last = own[own.length - 1];
    if (last && t - last.t < STEP) return;
    own.push({ t, vsize: m.vsize, count: m.count, rate: rate > 0 ? rate : null });
    if (own.length > KEEP) own.shift();
    if (open) { compose(); draw(); }
  }

  async function load() {
    const r = range, hit = cache[r];
    if (demo || !src.fetchStats || hit && performance.now() - hit.at < FRESH) return compose();
    const n = ++ask; loading = true; compose(); draw();
    const got = await src.fetchStats(r);
    cache[r] = { at: performance.now(), pts: got };
    if (n !== ask) return;
    loading = false;
    if (open) { compose(); draw(); }
  }
  // serie a dibujar: la del servidor más lo visto después de su último punto; o solo lo propio
  function compose() {
    const from = Date.now() / 1000 - RANGES[range], srv = cache[range]?.pts;
    mine = !(srv && srv.length > 1);
    const tail = mine ? own : own.filter(p => p.t > srv[srv.length - 1].t);
    pts = (mine ? tail : srv.concat(tail)).filter(p => p.t >= from);
    if (pick >= pts.length) pick = -1;
  }

  // eje de tiempo: el periodo entero con histórico; con lo propio, lo que haya (10 min como poco)
  const axis = () => { const t1 = Date.now() / 1000; return [mine && pts.length ? Math.max(t1 - RANGES[range], Math.min(pts[0].t, t1 - 600)) : t1 - RANGES[range], t1]; };

  function draw() {
    if (!ui) return;
    const cv = ui.cv, z = +document.documentElement.style.zoom || 1, k = (window.devicePixelRatio || 1) * z;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * k) || cv.height !== Math.round(H * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); }
    const g = cv.getContext('2d'), css = getComputedStyle(document.documentElement), or = css.getPropertyValue('--or').trim() || '#f7931a', line = css.getPropertyValue('--line2').trim() || '#2b2b31', dim = css.getPropertyValue('--mute').trim() || '#837e75';
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
    const ok = pts.length > 1;
    ui.box.classList.toggle('empty', !ok);
    ui.msg.textContent = ok ? '' : loading ? 'Pidiendo el histórico…' : demo ? 'Se irá dibujando con la simulación.' : 'Aún no hay datos: se irá dibujando mientras tengas la página abierta.';
    ui.srcl.textContent = loading && mine ? '' : demo ? 'Simulación: lo visto desde que abriste la página.' : mine ? 'Tu servidor no da histórico: es lo visto desde que abriste la página.' : 'Histórico de tu servidor.';
    if (!ok) { ui.now.replaceChildren(); ui.read.textContent = ''; cv.setAttribute('aria-label', 'Mempool en el tiempo: sin datos todavía'); return; }
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) { if (p.vsize < lo) lo = p.vsize; if (p.vsize > hi) hi = p.vsize; }
    // tramo vertical: con aire, y nunca menor que el 8 % del valor medio (lo plano se ve plano)
    const mid = (hi + lo) / 2, half = Math.max((hi - lo) * 0.62, mid * 0.04, 1), y0 = Math.max(0, mid - half), y1 = y0 + half * 2;
    g.font = '10px ui-monospace,Menlo,Consolas,monospace';
    // la escala va en un margen propio a la izquierda: los rótulos nunca pisan el trazo
    const [t0, t1] = axis(), L = Math.ceil(Math.max(g.measureText(mvb(hi)).width, g.measureText(mvb(lo)).width)) + 10, R = W - 4, T = 8, B = H - 18;
    const X = t => L + (t - t0) / (t1 - t0) * (R - L), Y = v => B - (v - y0) / (y1 - y0) * (B - T);
    // rejilla: tres líneas de tiempo, rotuladas abajo
    g.fillStyle = dim; g.strokeStyle = line; g.lineWidth = 1; g.textBaseline = 'alphabetic';
    for (let i = 0; i <= 4; i++) {
      const t = t0 + (t1 - t0) * i / 4, x = Math.round(X(t)) + 0.5;
      g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x, T); g.lineTo(x, B); g.stroke(); g.globalAlpha = 1;
      g.textAlign = i === 4 ? 'right' : 'center'; g.fillText(i === 4 ? 'ahora' : hhmm(t), x, H - 4);
    }
    // la serie: línea y relleno suave; los huecos largos (página en segundo plano) no se unen
    const gap = ((t1 - t0) / 60) * 4;
    // un punto por píxel como mucho (la media del tramo): 24 h son 1.440 muestras en 300 px
    const line_ = []; let acc = null;
    for (const p of pts) {
      const b = Math.floor(X(p.t) / 1.5);
      if (acc && acc.b === b && p.t - acc.last < 240) { acc.t += p.t; acc.v += p.vsize; acc.n++; acc.last = p.t; } else { if (acc) line_.push({ t: acc.t / acc.n, vsize: acc.v / acc.n }); acc = { b, t: p.t, v: p.vsize, n: 1, last: p.t }; }
    }
    if (acc) line_.push({ t: acc.t / acc.n, vsize: acc.v / acc.n });
    g.beginPath(); let prev = null, start = null; const fills = [];
    for (const p of line_) {
      const x = X(p.t), y = Y(p.vsize);
      if (!prev || p.t - prev.t > Math.max(gap, 240)) { if (prev) fills.push([start, prev]); g.moveTo(x, y); start = p; } else g.lineTo(x, y);
      prev = p;
    }
    fills.push([start, prev]);
    g.strokeStyle = or; g.lineWidth = 1.6; g.lineJoin = 'round'; g.stroke();
    const grad = g.createLinearGradient(0, T, 0, B); grad.addColorStop(0, or); grad.addColorStop(1, 'transparent');
    g.globalAlpha = 0.16; g.fillStyle = grad;
    for (const [a, b] of fills) {
      g.beginPath(); g.moveTo(X(a.t), B);
      for (const p of line_) if (p.t >= a.t && p.t <= b.t) g.lineTo(X(p.t), Y(p.vsize));
      g.lineTo(X(b.t), B); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
    // la escala: el máximo y el mínimo, a su altura, en el margen
    g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = dim; g.strokeStyle = line;
    for (const v of Y(lo) - Y(hi) >= 13 ? [hi, lo] : [hi]) { const y = Math.round(Y(v)) + 0.5; g.fillText(mvb(v), L - 6, y); g.beginPath(); g.moveTo(L - 3, y); g.lineTo(L, y); g.stroke(); }
    g.textBaseline = 'alphabetic';
    const last = pts[pts.length - 1], sel = pick >= 0 ? pts[pick] : null, dot = sel || last;
    if (sel) { g.strokeStyle = dim; g.beginPath(); const x = Math.round(X(sel.t)) + 0.5; g.moveTo(x, T); g.lineTo(x, B); g.stroke(); }
    g.fillStyle = or; g.beginPath(); g.arc(X(dot.t), Y(dot.vsize), 3.2, 0, Math.PI * 2); g.fill();
    ui.now.replaceChildren(el('b', 'num', mvb(last.vsize)), ' MvB en cola', el('span', '', mvb(lo) === mvb(hi) ? ' · estable' : ` · entre ${mvb(lo)} y ${mvb(hi)}`));
    ui.read.textContent = sel ? `${hhmm(sel.t)} · ${mvb(sel.vsize)} MvB${sel.count ? ` · ${nf.format(Math.round(sel.count))} txs` : ''}${sel.rate ? ` · +${nf.format(Math.round(sel.rate))} vB/s` : ''}` : (matchMedia('(pointer:coarse)').matches ? 'Toca la gráfica para ver un momento.' : 'Pasa por la gráfica para ver un momento.');
    cv.setAttribute('aria-label', `Mempool en las últimas ${range === '2h' ? '2 horas' : '24 horas'}: ahora ${mvb(last.vsize)} MvB; mínimo ${mvb(lo)}, máximo ${mvb(hi)}. Flechas para recorrerla.`);
  }

  function build() {
    const seg = el('div', 'tr-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Periodo');
    const btns = Object.keys(RANGES).map(r => { const b = el('button', '', r === '2h' ? '2 h' : '24 h'); b.type = 'button'; b.onclick = () => { range = r; pick = -1; mark(); load().then(draw); }; seg.append(b); return [r, b]; });
    const mark = () => btns.forEach(([r, b]) => b.setAttribute('aria-pressed', String(r === range)));
    const cv = el('canvas', 'tr-cv'); cv.tabIndex = 0; cv.setAttribute('role', 'img');
    const msg = el('p', 'tr-msg'), box = el('div', 'tr-box', null, cv, msg), now = el('p', 'tr-now'), read = el('p', 'tr-read num'), srcl = el('p', 'adv-n tr-src');
    msg.setAttribute('role', 'status');
    const at = ev => {
      if (pts.length < 2) return;
      const r = cv.getBoundingClientRect(), [t0, t1] = axis(), t = t0 + (ev.clientX - r.left) / r.width * (t1 - t0);
      let best = 0; for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].t - t) < Math.abs(pts[best].t - t)) best = i;
      pick = best; draw();
    };
    cv.addEventListener('pointermove', at); cv.addEventListener('pointerdown', at);
    cv.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') { pick = -1; draw(); } });
    cv.addEventListener('keydown', ev => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight' || pts.length < 2) return;
      ev.preventDefault(); ev.stopPropagation();
      const step = Math.max(1, Math.round(pts.length / 60)) * (ev.key === 'ArrowLeft' ? -1 : 1);
      pick = Math.max(0, Math.min(pts.length - 1, (pick < 0 ? pts.length - 1 : pick) + step)); draw();
    });
    mark();
    return { root: el('div', 'adv tr', null, seg, now, box, read, srcl), cv, box, msg, now, read, srcl };
  }

  // Versión mínima para el hueco junto al mempool (escritorio): la cola en las últimas 2 h, una línea
  // y cuánto ha cambiado. El histórico del servidor se pide una sola vez (al asomar por primera vez);
  // después se alarga con lo que la página va viendo. Solo repinta si cambia la serie o el tamaño.
  let miniSig = '', miniAsk = false;
  function mini(box, W) {
    if (!demo && src.fetchStats && !cache['2h'] && !miniAsk) {
      miniAsk = true;
      src.fetchStats('2h').then(got => { if (!cache['2h'] || !cache['2h'].pts) cache['2h'] = { at: performance.now(), pts: got }; miniSig = ''; });
    }
    const from = Date.now() / 1000 - RANGES['2h'], srv = cache['2h']?.pts, has = srv && srv.length > 1;
    const m = (has ? srv.concat(own.filter(p => p.t > srv[srv.length - 1].t)) : own).filter(p => p.t >= from);
    if (m.length < 2 || m[m.length - 1].t - m[0].t < 240) return false;      // menos de 4 min no es una tendencia
    if (!box.firstChild) box.append(el('small', '', ''), el('canvas'), el('p'));
    const [cap, cv, txt] = box.children, H = 44, k = (window.devicePixelRatio || 1) * (+document.documentElement.style.zoom || 1);
    const sig = `${m.length}|${m[m.length - 1].t}|${W}|${k}|${getComputedStyle(document.documentElement).getPropertyValue('--or')}`;
    if (sig === miniSig) return true;
    miniSig = sig;
    const span = m[m.length - 1].t - m[0].t, mins = Math.round(span / 60);
    cap.textContent = `cola · ${mins >= 110 ? 'últimas 2 h' : mins >= 60 ? 'última hora larga' : `últimos ${mins} min`}`;
    box.style.setProperty('--tw', W + 'px');
    cv.width = Math.round(W * k); cv.height = Math.round(H * k);
    const g = cv.getContext('2d'), or = getComputedStyle(document.documentElement).getPropertyValue('--or').trim() || '#f7931a';
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
    let lo = Infinity, hi = -Infinity;
    for (const p of m) { if (p.vsize < lo) lo = p.vsize; if (p.vsize > hi) hi = p.vsize; }
    const mid = (hi + lo) / 2, half = Math.max((hi - lo) * 0.6, mid * 0.04, 1), y0 = mid - half, y1 = mid + half;      // lo plano se ve plano
    const X = t => 2 + (t - m[0].t) / span * (W - 6), Y = v => H - 4 - (v - y0) / (y1 - y0) * (H - 8);
    g.beginPath(); m.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.vsize)) : g.moveTo(X(p.t), Y(p.vsize))));
    g.strokeStyle = or; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke();
    g.lineTo(X(m[m.length - 1].t), H); g.lineTo(X(m[0].t), H); g.closePath();
    const fill = g.createLinearGradient(0, 0, 0, H); fill.addColorStop(0, 'rgba(247,147,26,.22)'); fill.addColorStop(1, 'rgba(247,147,26,0)');
    g.fillStyle = fill; g.fill();
    const last = m[m.length - 1];
    g.fillStyle = or; g.beginPath(); g.arc(X(last.t), Y(last.vsize), 2.5, 0, 7); g.fill();
    const d = last.vsize - m[0].vsize, flat = Math.abs(d) < Math.max(50_000, m[0].vsize * 0.02);
    txt.replaceChildren(el('b', flat ? '' : d > 0 ? 'up' : 'down', flat ? '≈ estable' : `${d > 0 ? '▲ +' : '▼ −'}${mvb(Math.abs(d))} MvB`), flat ? '' : ` en ${mins >= 110 ? '2 h' : mins + ' min'}`, ` · ahora ${mvb(last.vsize)} MvB`);
    box.setAttribute('aria-label', `Cola en ${mins >= 110 ? 'las últimas 2 horas' : 'los últimos ' + mins + ' minutos'}: ${flat ? 'estable' : (d > 0 ? 'sube ' : 'baja ') + mvb(Math.abs(d)) + ' MvB'}, ahora ${mvb(last.vsize)} MvB`);
    return true;
  }

  const onResize = () => { if (open) draw(); };
  return {
    sample, mini,
    open() {
      ui = build(); open = true; pick = -1;
      tools.show('Mempool en el tiempo', ui.root, () => { open = false; ui = null; removeEventListener('resize', onResize); });
      addEventListener('resize', onResize);
      load().then(draw); draw();
    },
  };
}
