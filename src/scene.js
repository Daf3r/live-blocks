import { feeCss } from './color.js';
import { pack, cellsFor, BLOCK_COLS } from './pack.js';

// Disposición (px CSS). Las etiquetas de cada panel son HTML (main.js) y van en LABEL.
const PAD = 18, LABEL = 50, GAP = 50, GAP_V = 20;
const POOL_MAX = 9000;          // txs sin confirmar que guardamos como máximo
const COINBASE = '#ffffff';
const OUT_ALPHA = 0.36;         // txs fuera del próximo bloque estimado: atenuadas
const TRAIL = [[0.045, 0.30, 0.86], [0.10, 0.16, 0.72], [0.17, 0.07, 0.58]];  // [retraso, alfa, escala]
const SPARK_COLS = ['#f7931a', '#ffb347', '#ffd27a', '#fff2c4', '#ff7a1a'];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = t => 1 - (1 - t) ** 3;

function makeLayer() { const c = document.createElement('canvas'); return { c, ctx: c.getContext('2d'), valid: false, ox: 0, oy: 0 }; }

export class Scene {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.pool = new Map();        // txid → ent sin confirmar
    this.poolArr = [];            // mismas ents, en orden de maquetado
    this.fading = [];             // ents que desaparecen (sustituidas, expulsadas…)
    this.block = { ents: [], rows: BLOCK_COLS, meta: null };
    this.blockIds = new Set();
    this.active = new Set();      // solo se procesan las ents en movimiento
    this.flyers = [];
    this.fx = [];                 // destellos de llegada
    this.old = null;              // instantánea del bloque saliente
    this.flight = null;           // coreografía en curso {t0, end, kind}
    this.projMode = false;        // ¿tenemos el próximo bloque proyectado del servidor?
    this.feeHint = null;          // respaldo: fee mínimo del próximo bloque (mempool-blocks)
    this.bandMin = 0;
    this.queue = [];              // txs de /recent esperando a ver si llegan por la proyección
    this.arrivals = [];           // instantes de llegadas nuevas (último minuto)
    this.serverNow = 0;
    this.pulse = 0; this.shine = 0; this.loading = false;
    this.wave = 0; this.sparks = [];       // onda de choque y chispas del bloque minado
    this.faces = ['#3a2306', '#24170a'];   // caras 3D del bloque (tintadas con sus fees)
    this.hoverEnt = null; this.selEnt = null; this.ring = null;
    this.frontier = null;
    this.stats = { band: 0, bandVsize: 0, out: 0, hidden: 0 };
    this.layers = { pool: makeLayer(), block: makeLayer() };
    this.poolMoving = 0; this.blockMoving = 0;
    this.dirty = true; this.poolDirty = false; this.afterBlock = false; this.lastPack = 0;
    this.t0 = performance.now(); this.last = this.t0;
    this.onLayout = null; this.onSettle = null; this.historyTarget = null;
    new ResizeObserver(() => this.resize()).observe(canvas);
    addEventListener('resize', () => this.resize());          // cambios de zoom / devicePixelRatio
    document.addEventListener('visibilitychange', () => { this.last = performance.now(); this.dirty = true; });
    this.loop = t => this.frame(t);
    this.resize();
    requestAnimationFrame(this.loop);
  }

  // ---------- geometría ----------
  resize() {
    const r = this.cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (r.width === this.W && r.height === this.H && dpr === this.dpr) return;
    this.dpr = dpr; this.W = r.width; this.H = r.height;
    this.cv.width = Math.round(r.width * dpr);
    this.cv.height = Math.round(r.height * dpr);
    this.endFlight();
    this.old = null;
    this.computeRects();
    this.applyBlockTargets('instant');
    this.relayoutPool('instant');
    this.dirty = true;
  }

  computeRects() {
    const { W, H } = this;
    if (!W) return;
    const v = this.vertical = W < 700 || W < H * 0.8;
    const rows = Math.max(BLOCK_COLS, this.block.rows || 0);
    const D = this.depth = v ? 7 : 11;            // profundidad del "cubo" del bloque
    let cell;
    if (!v) {
      const top = LABEL + D, availH = H - top - PAD - 4;
      const maxW = Math.min(W * 0.46, W - 2 * PAD - GAP - D - 160);
      cell = Math.max(1.5, Math.min(maxW, availH) / BLOCK_COLS);
      const area = cell * BLOCK_COLS;
      this.slot = { x: W - PAD - D - area, y: top, w: area, h: area };
      this.poolRect = { x: PAD, y: top, w: this.slot.x - GAP - PAD, h: availH };
      this.labels = { pool: { x: PAD, y: 6, w: this.poolRect.w }, block: { x: this.slot.x, y: 6, w: area + D } };
    } else {
      const w = W - 2 * PAD;
      cell = Math.max(1.5, Math.min(w - D, (H - 2 * LABEL - PAD - GAP_V - D) * 0.56) / BLOCK_COLS);
      const area = cell * BLOCK_COLS;
      this.slot = { x: (W - area - D) / 2, y: H - PAD - area, w: area, h: area };
      this.poolRect = { x: PAD, y: LABEL, w, h: Math.max(20, this.slot.y - D - LABEL - GAP_V - LABEL) };
      this.labels = { pool: { x: PAD, y: 4, w }, block: { x: PAD, y: this.slot.y - D - LABEL + 2, w } };
    }
    // bloques con más filas que columnas se encogen para caber; el mempool usa la misma
    // escala que el bloque para que las txs no cambien de tamaño al volar
    // y se ajusta a medios píxeles físicos: así todas las txs de 2 celdas (las más comunes)
    // miden lo mismo y no aparecen vetas por redondeo
    const d2 = 2 * this.dpr;
    this.bcell = Math.max(0.5, Math.floor(cell * Math.min(1, BLOCK_COLS / rows) * d2)) / d2;
    const pc = this.cell = this.bcell, P = this.poolRect;
    this.lanes = Math.max(4, Math.floor((v ? P.w : P.h) / pc));        // carriles a lo largo del borde que da al bloque
    this.laneOff = v ? (P.w - this.lanes * pc) / 2 : 0;
    this.depthMax = (v ? P.h : P.w) / pc;
    const bw = this.bcell * BLOCK_COLS, bh = this.bcell * (this.block.rows || BLOCK_COLS);
    // el bloque se pega al lado del mempool (horizontal) o se centra (vertical); el marco 3D lo abraza
    const bx = v ? this.slot.x + (this.slot.w - bw) / 2 : this.slot.x;
    this.blockRect = { x: bx, y: this.slot.y, w: bw, h: bh };
    this.box = { x: bx, y: this.slot.y, w: bw, h: this.slot.h };
    this.sizeLayer(this.layers.pool, this.poolRect, 2);
    this.sizeLayer(this.layers.block, this.slot, 2);
    this.onLayout?.({ pool: this.poolRect, block: this.slot, labels: this.labels, vertical: v, depth: D });
  }

  sizeLayer(L, R, m) {
    const d = this.dpr;
    L.ox = Math.floor((R.x - m) * d); L.oy = Math.floor((R.y - m) * d);
    const w = Math.ceil((R.w + 2 * m) * d) + 1, h = Math.ceil((R.h + 2 * m) * d) + 1;
    if (L.c.width !== w || L.c.height !== h) { L.c.width = w; L.c.height = h; }
    L.valid = false;
  }

  // ---------- entidades ----------
  makeEnt(t) {
    const rate = t.rate ?? (t.vsize ? t.fee / t.vsize : 0);
    return {
      id: t.txid, fee: t.fee, vsize: t.vsize, value: t.value, rate, time: t.time,
      cells: cellsFor(t.vsize || 140), col: feeCss(rate),
      x: 0, y: 0, s: 0, a: 0, tx: 0, ty: 0, ts: 0, ta: 1, flash: 0, hold: 0,
      born: performance.now(), band: false, vis: true, where: 'pool', fl: null, spawn: null,
    };
  }

  spawn(t, band, kind) {
    const e = this.makeEnt(t);
    e.band = band; e.spawn = kind;
    this.pool.set(e.id, e);
    if (kind === 'fresh') this.arrivals.push(performance.now());
    this.poolDirty = true;
    return e;
  }

  kill(e) {
    this.pool.delete(e.id);
    this.active.delete(e);
    if (e.a > 0.05 && e.vis) this.fading.push(e);
    if (this.hoverEnt === e) this.hoverEnt = null;
    if (this.selEnt === e) this.selEnt = null;
    this.poolDirty = true;
  }

  isFresh(t) { return t.time == null || this.serverNow - t.time < 45; }

  // Txs nuevas vistas por /api/mempool/recent (una muestra). Si tenemos la proyección
  // esperamos un poco: si la tx entra en el próximo bloque, llegará por ahí con su sitio.
  addTx(t) {
    if (this.pool.has(t.txid) || this.blockIds.has(t.txid)) return;
    const now = performance.now();
    this.queue.push({ t, at: this.projMode ? now + 2500 : Math.max(now, this.t0 + 3500) });
  }

  flushQueue(now) {
    let i = 0;
    while (i < this.queue.length && this.queue[i].at <= now) {
      const { t } = this.queue[i++];
      if (!this.pool.has(t.txid) && !this.blockIds.has(t.txid)) this.spawn(t, false, 'fresh');
    }
    if (i) this.queue.splice(0, i);
  }

  // Contenido estimado del próximo bloque (lista completa o delta).
  applyProjection(p) {
    const list = p.full || p.added || [];
    for (const t of list) if (t.time > this.serverNow) this.serverNow = t.time;
    if (p.full) {
      const intro = !this.projMode;
      this.projMode = true;
      const ids = new Set();
      let min = Infinity;
      for (const t of p.full) {
        ids.add(t.txid);
        if (t.rate > 0 && t.rate < min) min = t.rate;
        if (this.blockIds.has(t.txid)) continue;
        const e = this.pool.get(t.txid);
        if (e) { e.band = true; this.setRate(e, t.rate); }
        else this.spawn(t, true, intro ? 'intro' : this.isFresh(t) ? 'fresh' : 'fade');
      }
      // las que estaban en la proyección y ya no: si pagan más que el mínimo actual
      // es que se fueron del mempool (minadas, sustituidas); si no, siguen esperando.
      for (const e of [...this.pool.values()]) {
        if (e.band && !ids.has(e.id)) { if (e.rate > min * 1.25 + 0.01) this.kill(e); else e.band = false; }
      }
    } else {
      for (const t of p.added || []) {
        if (this.blockIds.has(t.txid)) continue;
        const e = this.pool.get(t.txid);
        if (e) { e.band = true; this.setRate(e, t.rate); }
        else this.spawn(t, true, this.isFresh(t) ? 'fresh' : 'fade');
      }
      for (const id of p.removed || []) {
        const e = this.pool.get(id);
        if (!e) continue;
        if (e.rate > this.bandMin * 1.25 + 0.01) this.kill(e); else e.band = false;
      }
      for (const c of p.changed || []) { const e = this.pool.get(c.txid); if (e) this.setRate(e, c.rate); }
    }
    this.poolDirty = true;
  }

  setRate(e, rate) {
    if (rate == null || rate === e.rate) return;
    e.rate = rate; e.col = feeCss(rate);
    this.layers.pool.valid = false; this.dirty = true;
  }

  setFeeHint(rate) {
    if (rate === this.feeHint) return;
    this.feeHint = rate;
    if (!this.projMode) this.poolDirty = true;
  }

  evict() {
    const extra = this.pool.size - POOL_MAX;
    if (extra <= 0) return;
    const out = [...this.pool.values()].filter(e => !e.band).sort((a, b) => a.rate - b.rate || a.born - b.born);
    for (let i = 0; i < Math.min(extra, out.length); i++) { this.pool.delete(out[i].id); this.active.delete(out[i]); }
  }

  // ---------- maquetado del mempool ----------
  // Ordenado por fee: lo más caro pegado al bloque. Primero lo que entraría en el
  // próximo bloque (brillante) y detrás lo que sigue esperando (atenuado).
  relayoutPool(mode = 'tween') {
    this.poolDirty = false;
    const R = this.poolRect, cell = this.cell, v = this.vertical, now = performance.now();
    if (!R) return;
    this.evict();
    const hint = this.projMode ? null : this.feeHint;
    const split = this.projMode || hint != null;
    const arr = this.poolArr = [...this.pool.values()];
    if (!this.projMode) for (const e of arr) e.band = hint == null || e.rate >= hint;
    arr.sort((a, b) => (b.band - a.band) || (b.rate - a.rate) || (a.born - b.born));
    let nBand = 0, bandVsize = 0;
    while (nBand < arr.length && arr[nBand].band) bandVsize += arr[nBand++].vsize || 0;
    const { pos, markSky } = pack(arr.map(e => e.cells), this.lanes, split ? nBand : -1);
    let hidden = 0;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i], [lane, depth, s] = pos[i], size = s * cell;
      const left = v ? R.x + this.laneOff + lane * cell : R.x + R.w - (depth + s) * cell;
      const top = v ? R.y + R.h - (depth + s) * cell : R.y + lane * cell;
      e.vis = depth + s <= this.depthMax + 0.01;
      if (!e.vis) hidden++;
      this.target(e, left + size / 2, top + size / 2, size, e.band || !split ? 1 : OUT_ALPHA, mode, now, depth);
    }
    this.bandMin = nBand ? arr[nBand - 1].rate : 0;
    this.stats = { band: split ? nBand : 0, bandVsize, out: arr.length - (split ? nBand : 0), hidden, total: arr.length };
    this.frontier = split && nBand ? this.makeFrontier(markSky) : null;
    // hueco libre al fondo del mempool (para contar lo que hay detrás de lo visible)
    let used = 0; for (const p of pos) if (p[1] + p[2] > used) used = p[1] + p[2];
    const fd = Math.max(0, this.depthMax - used) * cell;
    this.free = v ? { x: R.x, y: R.y, w: R.w, h: fd } : { x: R.x, y: R.y, w: fd, h: R.h };
    this.layers.pool.valid = false;
    this.dirty = true;
  }

  // Dónde termina el próximo bloque estimado dentro del mempool: la profundidad mediana
  // de los carriles (el perfil exacto es dentado y distrae más de lo que informa).
  makeFrontier(sky) {
    const R = this.poolRect, c = this.cell, v = this.vertical;
    const sorted = Array.from(sky).sort((a, b) => a - b);
    const d = sorted[Math.floor(sorted.length / 2)];
    if (!d || d >= this.depthMax - 0.5) return null;               // no cabe entero: no hay frontera visible
    return { edge: v ? R.y + R.h - d * c : R.x + R.w - d * c, v };
  }

  target(e, x, y, s, a, mode, now, depth) {
    if (e.spawn) {
      e.tx = x; e.ty = y; e.ts = s; e.ta = a;
      this.spawnAt(e, e.spawn, now, depth); e.spawn = null;
      this.active.add(e);
      return;
    }
    if (e.tx === x && e.ty === y && e.ts === s && e.ta === a) return;
    const far = Math.abs(e.tx - x) + Math.abs(e.ty - y) > this.cell * 4;
    e.tx = x; e.ty = y; e.ts = s; e.ta = a;
    if (mode === 'instant' || reduceMotion.matches) { e.x = x; e.y = y; e.s = s; e.a = a; e.hold = 0; }
    else if (mode === 'flow') {
      // tras un bloque, el resto del mempool avanza en ola hacia el hueco que ha quedado
      e.hold = now + 380 + 650 * Math.min(1, depth / Math.max(1, this.depthMax)) + Math.random() * 90;
    } else if (far && e.s > 0 && e.hold <= now) { e.x = x; e.y = y; }   // saltos largos rutinarios: sin arrastre
    this.active.add(e);
  }

  spawnAt(e, kind, now, depth) {
    e.x = e.tx; e.y = e.ty;
    if (reduceMotion.matches || kind === 'instant') { e.s = e.ts; e.a = e.ta; return; }
    if (kind === 'intro') {        // primera carga: ola desde el borde del bloque hacia fuera
      e.s = 0; e.a = e.ta;
      e.hold = now + 120 + 1100 * Math.min(1, depth / Math.max(1, this.depthMax)) + Math.random() * 140;
    } else if (kind === 'fresh') { // tx recién llegada: aparece grande, con destello y onda
      e.s = e.ts * 2.6; e.a = 0; e.flash = 1;
      if (e.vis) this.fx.push({ x: e.tx, y: e.ty, s: e.ts, t: now, col: e.col });
    } else { e.s = e.ts; e.a = 0; }   // 'fade': llega desde el mempool profundo
  }

  // ---------- bloque ----------
  setBlock(meta, txs, { animate = false, first = false } = {}) {
    const motion = !reduceMotion.matches;
    this.endFlight();
    this.old = this.block.ents.length ? { img: this.snapshot(), r: { ...this.blockRect }, t0: null, kind: animate && motion ? 'drop' : 'fade' } : null;
    for (const e of this.block.ents) this.active.delete(e);

    const list = txs.map(t => ({ ...t, rate: t.rate ?? (t.vsize ? t.fee / t.vsize : 0) }));
    const ordered = [list[0], ...list.slice(1).sort((a, b) => b.rate - a.rate)];   // coinbase primero
    const { pos, rows } = pack(ordered.map(t => cellsFor(t.vsize || 250)), BLOCK_COLS);
    let fromPool = 0;
    const ents = ordered.map((t, i) => {
      let e = animate ? this.pool.get(t.txid) : null;
      if (e) {                                    // ya estaba en el mempool visible: volará al bloque
        this.pool.delete(t.txid);
        e.fee = t.fee; e.vsize = t.vsize; e.value = t.value; e.rate = t.rate; e.col = feeCss(t.rate);
        e.fromPool = true; fromPool++;
      } else { e = this.makeEnt(t); e.fromPool = false; }
      e.where = 'block'; e.band = true; e.vis = true; e.hold = 0; e.ta = 1; e.spawn = null;
      e.cells = pos[i][2]; e.gx = pos[i][0]; e.gy = pos[i][1];
      if (i === 0) { e.col = COINBASE; e.coinbase = true; }
      return e;
    });
    this.block = { ents, rows, meta };
    const rs = ordered.slice(1).map(t => t.rate);
    this.faces = rs.length ? [feeCss(rs[Math.floor(rs.length * 0.05)]), feeCss(rs[Math.floor(rs.length * 0.5)])] : this.faces;
    this.blockIds = new Set(ordered.map(t => t.txid));
    if (this.hoverEnt && !this.isLive(this.hoverEnt)) this.hoverEnt = null;
    if (this.selEnt && !this.isLive(this.selEnt)) this.selEnt = null;
    this.computeRects();
    this.applyBlockTargets(!motion ? (this.old ? 'fade' : 'instant') : animate ? 'fly' : first ? 'build' : 'fade');
    this.poolDirty = true;                         // la escala del mempool sigue a la del bloque
    if (animate) this.afterBlock = motion;
    this.dirty = true;
    return { pos, rows, ordered, fromPool };
  }

  isLive(e) { return e.where === 'pool' ? this.pool.get(e.id) === e : this.block.ents.includes(e); }

  applyBlockTargets(mode = 'instant') {
    const R = this.blockRect, c = this.bcell, ents = this.block.ents, now = performance.now();
    if (!R || !ents.length) return;
    const rows = this.block.rows || 1;
    let end = 0;
    const n = ents.length;
    for (let i = 0; i < n; i++) {
      const e = ents[i], s = e.cells * c, rank = i / n;    // orden del bloque = orden de fee
      e.tx = R.x + e.gx * c + s / 2; e.ty = R.y + e.gy * c + s / 2; e.ts = s; e.ta = 1;
      if (mode === 'fly' && e.fromPool) {
        // vuelo en arco, por orden de fee: la franja del mempool se vacía desde el borde
        // del bloque hacia fuera mientras el bloque se llena de arriba abajo
        const dx = e.tx - e.x, dy = e.ty - e.y, len = Math.hypot(dx, dy) || 1;
        const bend = (0.1 + 0.14 * Math.random()) * len;
        e.fl = { d: 0.05 + 1.05 * rank + Math.random() * 0.12, dur: 0.7 + 0.3 * Math.random(),
                 x0: e.x, y0: e.y, s0: e.s || e.ts, mx: (e.x + e.tx) / 2 + (dy / len) * bend, my: (e.y + e.ty) / 2 - (dx / len) * bend };
        e.a = Math.max(e.a, 0.6);
      } else if (mode === 'fly' || mode === 'build') {
        // las que no habíamos visto se "imprimen" en su sitio, al mismo ritmo
        const base = mode === 'fly' ? 0.45 : 0.05, span = mode === 'fly' ? 1.05 : 0.85;
        e.fl = { d: base + span * (mode === 'fly' ? rank : e.gy / rows) + Math.random() * 0.1, dur: 0.38, mat: true, x0: e.tx, y0: e.ty, s0: 0 };
        e.x = e.tx; e.y = e.ty; e.s = 0; e.a = 1;
      } else if (mode === 'fade') {
        e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 0; e.hold = now + 260 * (e.gy / rows);
      } else {
        e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 1; e.flash = 0;
      }
      if (e.fl) end = Math.max(end, e.fl.d + e.fl.dur);
      if (mode !== 'instant') this.active.add(e);
    }
    this.flight = mode === 'fly' || mode === 'build' ? { t0: null, end, kind: mode } : null;
    this.layers.block.valid = false;
  }

  endFlight() {
    if (!this.flight) return;
    for (const e of this.block.ents) if (e.fl) { e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 1; }
    this.flight = null;
  }

  setLoading(on) { this.loading = on; this.dirty = true; }

  snapshot() {
    const R = this.blockRect, d = this.dpr;
    const c = document.createElement('canvas');
    c.width = Math.ceil(R.w * d) + 2; c.height = Math.ceil(R.h * d) + 2;
    const x = c.getContext('2d');
    x.translate(-Math.round(R.x * d), -Math.round(R.y * d));
    this.renderEnts(x, this.block.ents);
    return c;
  }

  // ---------- bucle ----------
  frame(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (document.hidden) return;
    if (this.queue.length) this.flushQueue(now);
    if (this.poolDirty && now - this.lastPack > 250) {
      this.lastPack = now;
      this.relayoutPool(this.afterBlock ? 'flow' : 'tween');
      this.afterBlock = false;
    }
    if (this.flight && this.flight.t0 == null) this.flight.t0 = now;   // empieza al primer frame visible

    let pm = 0, bm = 0;
    const fly = this.flyers; fly.length = 0;
    for (const e of this.active) {
      if (!this.step(e, dt, now)) { this.active.delete(e); continue; }
      if (e.where === 'pool') pm++;
      else { bm++; if (e.fl && !e.fl.mat) fly.push(e); }
    }
    this.poolMoving = pm; this.blockMoving = bm;
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const e = this.fading[i]; e.a -= dt * 2.4;
      if (e.a <= 0.02) this.fading.splice(i, 1);
    }
    if (this.flight && (now - this.flight.t0) / 1000 > this.flight.end + 0.04) {
      const k = this.flight.kind;
      this.flight = null;
      if (k === 'fly') { this.pulse = 1; if (!reduceMotion.matches) { this.shine = now; this.burst(140); } }
      this.onSettle?.(k);
    }
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 0.8);
    if (this.ring && now - this.ring.t > 6000) this.ring = null;
    if (this.sparks.length) this.stepSparks(dt);

    const busy = this.dirty || this.active.size || this.fading.length || this.fx.length || this.old || this.flight
      || this.pulse > 0 || this.shine || this.ring || this.loading || this.wave || this.sparks.length;
    if (busy) { this.draw(now); this.dirty = false; }
  }

  step(e, dt, now) {
    const f = e.fl;
    if (f) {
      const T = this.flight?.t0 == null ? -1 : (now - this.flight.t0) / 1000 - f.d;
      if (T < 0) { e.x = f.x0; e.y = f.y0; e.s = f.s0; e.q = 0; return true; }
      const p = Math.min(1, T / f.dur);
      if (f.mat) { e.s = e.ts * easeOut(p); e.a = 1; }
      else {
        const q = e.q = easeInOut(p), u = 1 - q;
        e.x = u * u * f.x0 + 2 * u * q * f.mx + q * q * e.tx;
        e.y = u * u * f.y0 + 2 * u * q * f.my + q * q * e.ty;
        e.s = (f.s0 + (e.ts - f.s0) * q) * (1 + (e.ts > 14 ? 0.12 : 0.3) * Math.sin(Math.PI * q));
        e.a = Math.min(1, e.a + dt * 3);
      }
      if (p >= 1) { e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 1; e.flash = f.mat ? 0.55 : 0.9; }
      return true;
    }
    if (e.hold > now) return true;
    const k = 1 - Math.exp(-dt * 10), ka = 1 - Math.exp(-dt * 7);
    e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; e.s += (e.ts - e.s) * k; e.a += (e.ta - e.a) * ka;
    if (e.flash > 0) e.flash = Math.max(0, e.flash - dt * 2.2);
    if (Math.abs(e.tx - e.x) < 0.04 && Math.abs(e.ty - e.y) < 0.04 && Math.abs(e.ts - e.s) < 0.04
        && Math.abs(e.ta - e.a) < 0.01 && e.flash === 0) {
      e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = e.ta; e.hold = 0;
      return false;
    }
    return true;
  }

  // ---------- dibujo ----------
  // Pinta cuadrados en píxeles físicos (bordes nítidos en HiDPI). Como van ordenados por
  // fee, fillStyle apenas cambia; los destellos blancos se pintan al final.
  renderEnts(c, arr, only, skipFlying) {
    const d = this.dpr;
    let col = null, alpha = -1, flashes = null, bevels = null;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if ((only && e.where !== only) || !e.vis || e.a < 0.02 || e.s < 0.3 || (skipFlying && e.fl && !e.fl.mat)) continue;
      if (e.a !== alpha) c.globalAlpha = alpha = Math.min(1, e.a);
      if (e.col !== col) c.fillStyle = col = e.col;
      const h = e.s / 2, x0 = Math.round((e.x - h) * d), y0 = Math.round((e.y - h) * d);
      const w = Math.round((e.x + h) * d) - x0, g = e.s * d > 3.6 ? 1 : 0;
      c.fillRect(x0, y0, Math.max(1, w - g), Math.max(1, w - g));
      if (w >= 12) (bevels ||= []).push(x0, y0, w - g);
      if (e.flash > 0.02) (flashes ||= []).push(e);
    }
    if (bevels) {                       // canto superior iluminado en los cuadrados grandes
      c.globalAlpha = 0.22; c.fillStyle = '#fff';
      for (let i = 0; i < bevels.length; i += 3) { const b = Math.max(1, bevels[i + 2] >> 4); c.fillRect(bevels[i], bevels[i + 1], bevels[i + 2], b); c.fillRect(bevels[i], bevels[i + 1], b, bevels[i + 2]); }
      c.globalAlpha = 0.25; c.fillStyle = '#000';
      for (let i = 0; i < bevels.length; i += 3) { const b = Math.max(1, bevels[i + 2] >> 4); c.fillRect(bevels[i], bevels[i + 1] + bevels[i + 2] - b, bevels[i + 2], b); c.fillRect(bevels[i] + bevels[i + 2] - b, bevels[i + 1], b, bevels[i + 2]); }
    }
    if (flashes) {
      c.fillStyle = '#fff';
      for (const e of flashes) {
        const h = e.s / 2, x0 = Math.round((e.x - h) * d), y0 = Math.round((e.y - h) * d);
        c.globalAlpha = Math.min(1, e.flash * e.a);
        c.fillRect(x0, y0, Math.max(1, Math.round((e.x + h) * d) - x0), Math.max(1, Math.round((e.y + h) * d) - y0));
      }
    }
    c.globalAlpha = 1;
  }

  // Capa cacheada: si nada se mueve, se reutiliza el bitmap en vez de repintar miles de txs.
  withLayer(L, cacheable, render) {
    if (!cacheable) { L.valid = false; render(this.ctx, 0, 0); return; }
    if (!L.valid) {
      L.ctx.setTransform(1, 0, 0, 1, 0, 0);
      L.ctx.clearRect(0, 0, L.c.width, L.c.height);
      L.ctx.translate(-L.ox, -L.oy);
      render(L.ctx);
      L.valid = true;
    }
    this.ctx.drawImage(L.c, L.ox, L.oy);
  }

  draw(now) {
    const c = this.ctx, d = this.dpr, P = this.poolRect;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(d, 0, 0, d, 0, 0);
    this.drawSlot(c, now);
    this.drawPoolEdge(c);
    c.setTransform(1, 0, 0, 1, 0, 0);

    this.withLayer(this.layers.pool, this.poolMoving === 0 && !this.fading.length, x => {
      x.save();
      x.beginPath(); x.rect(Math.floor(P.x * d) - 1, Math.floor(P.y * d) - 1, Math.ceil(P.w * d) + 2, Math.ceil(P.h * d) + 2); x.clip();
      this.renderEnts(x, this.poolArr, 'pool');
      if (this.fading.length) this.renderEnts(x, this.fading);
      x.restore();
    });

    c.setTransform(d, 0, 0, d, 0, 0);
    this.drawFrontier(c);
    if (this.old) this.drawOld(c, now);
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.withLayer(this.layers.block, this.blockMoving === 0, x => this.renderEnts(x, this.block.ents, null, true));
    if (this.flyers.length) this.drawFlyers(c);

    c.setTransform(d, 0, 0, d, 0, 0);
    if (this.shine) this.drawShine(c, now);
    if (this.sparks.length) this.drawSparks(c);
    if (this.wave) this.drawWave(c, now);
    if (this.fx.length) this.drawFx(c, now);
    this.drawMarks(c, now);
  }

  // Hueco del bloque con forma de cubo: cara frontal + caras superior y lateral
  // tintadas con los fees del bloque actual.
  drawSlot(c, now) {
    const S = this.box, D = this.depth;
    if (!S) return;
    const hot = this.loading ? 0.5 + 0.5 * Math.sin(now / 200) : this.pulse;
    const x0 = S.x, y0 = S.y, x1 = S.x + S.w, y1 = S.y + S.h;
    const face = (pts, base, tint, alpha) => {
      c.beginPath(); c.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
      c.closePath();
      c.fillStyle = base; c.fill();
      c.globalAlpha = alpha; c.fillStyle = tint; c.fill(); c.globalAlpha = 1;
    };
    face([x0, y0, x0 + D, y0 - D, x1 + D, y0 - D, x1, y0], '#1d1206', this.faces[0], 0.42);
    face([x1, y0, x1 + D, y0 - D, x1 + D, y1 - D, x1, y1], '#0f0a05', this.faces[1], 0.24);
    c.fillStyle = '#0a0907';
    c.fillRect(x0, y0, S.w, S.h);
    // aristas
    c.lineWidth = 1;
    c.strokeStyle = `rgba(247,147,26,${0.28 + 0.6 * hot})`;
    c.beginPath();
    c.moveTo(x0 - 0.5, y1 + 0.5); c.lineTo(x0 - 0.5, y0 - 0.5); c.lineTo(x0 + D - 0.5, y0 - D - 0.5);
    c.lineTo(x1 + D + 0.5, y0 - D - 0.5); c.lineTo(x1 + D + 0.5, y1 - D + 0.5); c.lineTo(x1 + 0.5, y1 + 0.5); c.closePath();
    c.moveTo(x0 - 0.5, y0 - 0.5); c.lineTo(x1 + 0.5, y0 - 0.5); c.lineTo(x1 + 0.5, y1 + 0.5);
    c.moveTo(x1 + 0.5, y0 - 0.5); c.lineTo(x1 + D + 0.5, y0 - D - 0.5);
    c.stroke();
    if (hot > 0.01) {
      c.save();
      c.shadowColor = '#f7931a'; c.shadowBlur = 46 * hot;
      c.strokeStyle = `rgba(255,170,60,${hot})`; c.lineWidth = 2;
      c.strokeRect(x0 - 1, y0 - 1, S.w + 2, S.h + 2);
      c.restore();
    }
  }

  // borde del mempool que da al bloque: la "cabeza de la cola"
  drawPoolEdge(c) {
    const P = this.poolRect;
    if (!P) return;
    const g = this.vertical
      ? c.createLinearGradient(0, P.y + P.h - 40, 0, P.y + P.h)
      : c.createLinearGradient(P.x + P.w - 60, 0, P.x + P.w, 0);
    g.addColorStop(0, 'rgba(247,147,26,0)'); g.addColorStop(1, 'rgba(247,147,26,0.05)');
    c.fillStyle = g;
    if (this.vertical) c.fillRect(P.x, P.y + P.h - 40, P.w, 40); else c.fillRect(P.x + P.w - 60, P.y, 60, P.h);
    c.strokeStyle = 'rgba(247,147,26,0.22)'; c.lineWidth = 1; c.setLineDash([2, 4]);
    c.beginPath();
    if (this.vertical) { c.moveTo(P.x, P.y + P.h + 2.5); c.lineTo(P.x + P.w, P.y + P.h + 2.5); }
    else { c.moveTo(P.x + P.w + 2.5, P.y); c.lineTo(P.x + P.w + 2.5, P.y + P.h); }
    c.stroke(); c.setLineDash([]);
  }

  drawFrontier(c) {
    const F = this.frontier;
    if (!F || this.flight) return;
    const P = this.poolRect, e = Math.round(F.edge) + 0.5;
    const g = F.v ? c.createLinearGradient(P.x, 0, P.x + P.w, 0) : c.createLinearGradient(0, P.y, 0, P.y + P.h);
    g.addColorStop(0, 'rgba(247,147,26,0.15)'); g.addColorStop(0.5, 'rgba(247,147,26,0.85)'); g.addColorStop(1, 'rgba(247,147,26,0.15)');
    c.strokeStyle = g; c.lineWidth = 1.5; c.setLineDash([4, 4]);
    c.beginPath();
    if (F.v) { c.moveTo(P.x, e); c.lineTo(P.x + P.w, e); } else { c.moveTo(e, P.y - 4); c.lineTo(e, P.y + P.h + 4); }
    c.stroke(); c.setLineDash([]);
    c.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    c.textBaseline = 'middle';
    if (!F.v) {           // etiquetas en el margen inferior, a ambos lados de la frontera
      const y = P.y + P.h + 9;
      c.textAlign = 'left'; c.fillStyle = '#f5a84a'; c.fillText('PRÓXIMO BLOQUE ▸', F.edge + 6, y);
      if (F.edge - P.x > 90) { c.textAlign = 'right'; c.fillStyle = '#6b7491'; c.fillText('◂ EN ESPERA', F.edge - 6, y); }
    } else {
      const x = P.x + P.w - 4;
      c.textAlign = 'right';
      const pill = (txt, y, fg) => {
        const w = c.measureText(txt).width + 10;
        c.fillStyle = 'rgba(8,10,16,0.85)'; c.fillRect(x - w + 5, y - 7, w, 14);
        c.fillStyle = fg; c.fillText(txt, x, y);
      };
      if (F.edge + 10 < P.y + P.h) pill('PRÓXIMO BLOQUE ▾', F.edge + 10, '#f5a84a');
      if (F.edge - 10 > P.y) pill('▴ EN ESPERA', F.edge - 10, '#8a93ad');
    }
    c.textAlign = 'start';
  }

  // El bloque anterior se encoge y cae hacia el historial (o se funde si no hay animación).
  drawOld(c, now) {
    const o = this.old;
    if (o.t0 == null) o.t0 = now;
    const dur = o.kind === 'drop' ? 950 : 260, p = Math.min(1, (now - o.t0) / dur);
    if (p >= 1) { this.old = null; return; }
    let r = o.r, a = 1 - p;
    if (o.kind === 'drop') {
      const T = this.historyTarget?.() || { x: o.r.x + o.r.w * 0.35, y: this.H + 30, w: o.r.w * 0.2, h: o.r.h * 0.2 };
      const q = easeInOut(p);
      r = { x: o.r.x + (T.x - o.r.x) * q, y: o.r.y + (T.y - o.r.y) * q, w: o.r.w + (T.w - o.r.w) * q, h: o.r.h + (T.h - o.r.h) * q };
      a = 1 - p * p * 0.9;
    }
    c.globalAlpha = a;
    c.drawImage(o.img, r.x, r.y, r.w, r.h);
    if (o.kind === 'drop') { c.strokeStyle = 'rgba(247,147,26,0.8)'; c.lineWidth = 1; c.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1); }
    c.globalAlpha = 1;
  }

  // Txs en vuelo: estela luminosa (modo aditivo) y el cuadrado encima.
  drawFlyers(c) {
    const d = this.dpr, fl = this.flyers;
    c.globalCompositeOperation = 'lighter';
    for (const [lag, alpha, sc] of TRAIL) {
      c.globalAlpha = alpha;
      let col = null;
      for (const e of fl) {
        const f = e.fl, q = e.q;
        if (!(q > 0.02 && q < 0.985)) continue;
        const t = Math.max(0, q - lag), u = 1 - t;
        const x = u * u * f.x0 + 2 * u * t * f.mx + t * t * e.tx, y = u * u * f.y0 + 2 * u * t * f.my + t * t * e.ty;
        const s = Math.max(1, e.s * sc * d), h = s / 2;
        if (e.col !== col) c.fillStyle = col = e.col;
        c.fillRect(Math.round(x * d - h), Math.round(y * d - h), Math.round(s), Math.round(s));
      }
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    this.renderEnts(c, fl);
  }

  // Reflejo que barre el bloque cuando termina de asentarse.
  drawShine(c, now) {
    const p = (now - this.shine) / 900, R = this.blockRect;
    if (p >= 1) { this.shine = 0; return; }
    const x = R.x - R.w * 0.6 + (R.w * 2.2) * easeInOut(p);
    const g = c.createLinearGradient(x - R.w * 0.3, R.y, x + R.w * 0.3, R.y + R.h * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,240,210,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.save();
    c.beginPath(); c.rect(R.x, R.y, R.w, R.h); c.clip();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = g; c.fillRect(R.x, R.y, R.w, R.h);
    c.restore();
  }

  drawFx(c, now) {
    const P = this.poolRect;
    c.save();
    c.beginPath(); c.rect(P.x - 6, P.y - 6, P.w + 12, P.h + 12); c.clip();
    c.lineWidth = 1.5;
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i], k = (now - f.t) / 750;
      if (k >= 1) { this.fx.splice(i, 1); continue; }
      const r = f.s / 2 + 3 + easeOut(k) * 16;
      c.globalAlpha = (1 - k) * 0.85;
      c.strokeStyle = f.col;
      c.strokeRect(f.x - r, f.y - r, 2 * r, 2 * r);
    }
    c.restore();
    c.globalAlpha = 1;
  }

  drawMarks(c, now) {
    const box = (e, pad, col, w) => {
      const r = Math.max(e.s, 3) / 2 + pad;
      c.lineWidth = w + 2; c.strokeStyle = 'rgba(0,0,0,0.7)'; c.strokeRect(e.x - r, e.y - r, 2 * r, 2 * r);
      c.lineWidth = w; c.strokeStyle = col; c.strokeRect(e.x - r, e.y - r, 2 * r, 2 * r);
    };
    if (this.ring) {
      const e = this.ring.e, k = 0.5 + 0.5 * Math.sin((now - this.ring.t) / 140);
      c.save(); c.shadowColor = '#fff'; c.shadowBlur = 10 + 14 * k;
      box(e, 7 + 5 * k, '#ffffff', 2);
      c.restore();
    }
    if (this.selEnt && this.selEnt !== this.hoverEnt) box(this.selEnt, 3, '#ffffff', 1.5);
    if (this.hoverEnt) box(this.hoverEnt, 2.5, '#ffffff', 1.5);
  }

  // ---------- el momento del bloque minado ----------
  boom() { if (!reduceMotion.matches) { this.wave = performance.now(); this.burst(70); } this.pulse = 1; this.dirty = true; }

  burst(n) {
    const S = this.box;
    if (!S || reduceMotion.matches) return;
    for (let i = 0; i < n; i++) {
      const side = Math.random() * 4 | 0, t = Math.random();
      const x = side === 0 ? S.x + t * S.w : side === 1 ? S.x + S.w : side === 2 ? S.x + t * S.w : S.x;
      const y = side === 0 ? S.y : side === 1 ? S.y + t * S.h : side === 2 ? S.y + S.h : S.y + t * S.h;
      const nx = side === 1 ? 1 : side === 3 ? -1 : 0, ny = side === 0 ? -1 : side === 2 ? 1 : 0;
      const sp = 70 + Math.random() * 260;
      this.sparks.push({ x, y, vx: nx * sp + (Math.random() - 0.5) * 120, vy: ny * sp + (Math.random() - 0.5) * 120 - 40,
        life: 0.7 + Math.random() * 0.8, age: 0, s: 1.2 + Math.random() * 2.6, col: SPARK_COLS[i % SPARK_COLS.length] });
    }
  }

  stepSparks(dt) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.age += dt; p.vy += 420 * dt; p.vx *= 1 - dt * 1.5;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.age >= p.life) this.sparks.splice(i, 1);
    }
  }

  drawSparks(c) {
    c.globalCompositeOperation = 'lighter';
    for (const p of this.sparks) {
      c.globalAlpha = Math.max(0, 1 - p.age / p.life);
      c.fillStyle = p.col;
      c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }

  drawWave(c, now) {
    const p = (now - this.wave) / 1100, S = this.box;
    if (p >= 1) { this.wave = 0; return; }
    const cx = S.x + S.w / 2, cy = S.y + S.h / 2, R = Math.hypot(this.W, this.H) * 0.9;
    const k = easeOut(p);
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = `rgba(247,147,26,${0.55 * (1 - p)})`;
    c.lineWidth = 2 + 16 * (1 - p);
    c.beginPath(); c.arc(cx, cy, S.w * 0.35 + R * k, 0, Math.PI * 2); c.stroke();
    if (p < 0.35) {                               // destello sobre el bloque
      const B = this.blockRect;
      c.globalAlpha = (1 - p / 0.35) * 0.35;
      c.fillStyle = '#ffb347'; c.fillRect(B.x, B.y, B.w, B.h);
    }
    c.restore();
  }

  // ---------- interacción ----------
  setHover(e) { if (e !== this.hoverEnt) { this.hoverEnt = e; this.dirty = true; } }
  select(e) { if (e !== this.selEnt) { this.selEnt = e; this.dirty = true; } }

  all(fn) {
    for (const e of this.block.ents) fn(e);
    for (const e of this.poolArr) if (e.where === 'pool' && e.vis && this.pool.get(e.id) === e) fn(e);
  }

  hit(x, y, tol = 0) {
    let best = null, bd = tol * tol;
    const test = e => {
      if (e.a < 0.3 || e.s <= 0) return;
      const h = e.s / 2 + 0.5, dx = Math.abs(x - e.x), dy = Math.abs(y - e.y);
      if (dx <= h && dy <= h) { best = e; bd = -1; return; }
      if (bd >= 0 && tol) { const d = (dx - h) ** 2 + (dy - h) ** 2; if (d < bd) { bd = d; best = e; } }
    };
    for (const e of this.block.ents) { test(e); if (bd < 0) return best; }
    for (const e of this.poolArr) if (e.where === 'pool' && e.vis) { test(e); if (bd < 0) return best; }
    return best;
  }

  // vecina más cercana en una dirección (navegación con flechas)
  neighbor(e, dx, dy) {
    let best = null, bs = Infinity;
    this.all(o => {
      if (o === e || o.a < 0.3) return;
      const vx = o.x - e.x, vy = o.y - e.y, along = vx * dx + vy * dy;
      if (along < 0.5) return;
      const sc = along + Math.abs(vx * dy - vy * dx) * 2.2;
      if (sc < bs) { bs = sc; best = o; }
    });
    return best;
  }

  find(id) {
    const e = this.pool.get(id) || this.block.ents.find(x => x.id === id);
    if (!e) return null;
    if (e.where === 'pool' && !e.vis) return { hidden: true, e };
    this.ring = { e, t: performance.now() };
    e.flash = 1; this.active.add(e);
    return { e };
  }

  // ¿Dónde está esta tx? (para el tooltip)
  where(e) {
    if (e.where === 'block') return e.coinbase ? 'coinbase' : 'block';
    if (this.projMode) return e.band ? 'next' : 'wait';
    return this.feeHint != null ? (e.band ? 'likely' : 'wait') : 'pool';
  }

  arrivalsPerMin() {
    const cut = performance.now() - 60000;
    while (this.arrivals.length && this.arrivals[0] < cut) this.arrivals.shift();
    return this.arrivals.length;
  }
}
