import { feeCss, feeGlow } from './color.js';
import { pack, cellsFor, BLOCK_COLS } from './pack.js';

// Disposición (px CSS). Las etiquetas de cada panel son HTML (main.js) y van en LABEL.
const PAD = 18, LABEL = 50, GAP = 50, GAP_V = 20, TICK_V = 24;   // TICK_V: franja del feed de llegadas (móvil)
const POOL_MAX = 9000;          // txs sin confirmar que guardamos como máximo
const MAX_PIXELS = 16e6;        // tope del lienzo (px físicos): pantallas enormes en HiDPI bajan de densidad antes que de fps
const COINBASE = '#ffffff';
const OUT_ALPHA = 0.36;         // txs fuera del próximo bloque estimado: atenuadas
const TRAIL = [[0.045, 0.30, 0.86], [0.10, 0.16, 0.72], [0.17, 0.07, 0.58]];  // [retraso, alfa, escala]
const SPARK_COLS = ['#f7931a', '#ffb347', '#ffd27a', '#fff2c4', '#ff7a1a'];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// cubetas de fee en escala logarítmica: 64 por octava, de 1/16 a 4096 sat/vB
const FEE_BUCKETS = 1024;
const feeBucket = r => Math.max(0, Math.min(FEE_BUCKETS - 1, Math.floor((Math.log2(Math.max(1e-6, r)) + 4) * 64)));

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
    this.snap = null;             // lienzo de esa instantánea (se reutiliza de un bloque a otro)
    this.reveal = null;           // el bloque entra fundiéndose de arriba abajo {t0, sweep}
    this.landed = [];             // txs del bloque recién asentadas: pasan a la capa cacheada
    this.blockMovers = [];
    this.flight = null;           // coreografía en curso {t0, end, kind}
    this.projMode = false;        // ¿tenemos el próximo bloque proyectado del servidor?
    this.feeHint = null;          // respaldo: fee mínimo del próximo bloque (mempool-blocks)
    this.bandMin = 0;
    this.queue = [];              // txs de /recent esperando a ver si llegan por la proyección
    this.pend = new Map();        // llegadas reales repartidas en el tiempo (goteo)
    this.batch = []; this.batchGap = 2000; this.lastBatch = 0; this.dripEnd = 0;
    this.own = null; this.L = 0; this.D = 0; this.rowFree = null; this.bandEdge = new Int32Array(1); this.tombs = [];
    this.frontD = 0; this.edgeMin = 0; this.needCompact = false; this.depthTab = null; this.bandMed = 0; this.calm = false;
    this.diff = { in: 0, out: 0, gone: 0 }; this.quietUntil = 0;
    this.fEdge = null; this.fGlow = 0;          // frontera animada
    this.dust = [];                             // fragmentos de las txs que se disuelven
    this.poolMovers = [];
    this.arrivals = [];           // instantes de llegadas nuevas (último minuto)
    this.serverNow = 0;
    this.pulse = 0; this.shine = 0; this.loading = false;
    this.wave = 0; this.sparks = [];       // onda de choque y chispas del bloque minado
    this.faces = ['#3a2306', '#24170a'];   // caras 3D del bloque (tintadas con sus fees)
    this.hoverEnt = null; this.selEnt = null; this.ring = null; this.mark = null; this.ghostEnt = null; this.ghostN = 0;
    this.frontier = null;
    this.stats = { band: 0, bandVsize: 0, out: 0, hidden: 0 };
    this.layers = { pool: makeLayer(), block: makeLayer() };
    this.poolMoving = 0; this.blockMoving = 0;
    this.lag = 16;                // ms por fotograma (media móvil)
    this.dirty = true; this.poolDirty = false; this.afterBlock = false; this.lastPack = 0;
    this.t0 = performance.now(); this.last = this.t0;
    this.onLayout = null; this.onSettle = null; this.historyTarget = null; this.onArrive = null; this.onTemplate = null;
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
    const dpr = Math.min(3, window.devicePixelRatio || 1, Math.max(1, Math.sqrt(MAX_PIXELS / (r.width * r.height))));
    if (r.width === this.W && r.height === this.H && dpr === this.dpr) return;
    this.dpr = dpr; this.W = r.width; this.H = r.height;
    this.cv.width = Math.round(r.width * dpr);
    this.cv.height = Math.round(r.height * dpr);
    const cut = this.endFlight();
    this.old = null;
    this.computeRects();
    this.applyBlockTargets('instant');
    this.relayoutPool('instant');
    this.dirty = true;
    // girar o redimensionar en pleno aterrizaje lo da por terminado: que nadie se quede esperando
    // el final de una animación que ya no va a llegar (el sello del bloque, p. ej.)
    if (cut) this.onSettle?.(cut);
  }

  computeRects() {
    const { W, H } = this;
    if (!W) return;
    // estrecho = en vertical (el mempool arriba)… salvo un móvil apaisado, que es todo ancho y nada de alto
    const flat = H < 320 && W > H * 1.8;
    const v = this.vertical = (W < 700 && !flat) || W < H * 0.8;
    const rows = Math.max(BLOCK_COLS, this.block.rows || 0);
    const D = this.depth = v ? 7 : 11;            // profundidad del "cubo" del bloque
    let cell;
    if (!v) {
      const top = LABEL + D, availH = H - top - PAD - 4;
      const maxW = Math.min(W * 0.46, W - 2 * PAD - GAP - D - 160);
      cell = Math.max(0.5, Math.min(maxW, availH) / BLOCK_COLS);      // móvil apaisado: pequeño, pero entero
      const area = cell * BLOCK_COLS;
      this.slot = { x: W - PAD - D - area, y: top, w: area, h: area };
      this.poolRect = { x: PAD, y: top, w: this.slot.x - GAP - PAD, h: availH };
      // con un bloque muy pequeño su rótulo no cabe encima: se ensancha hacia la izquierda (y el del mempool le deja sitio)
      const lw = Math.max(area + D, Math.min(300, W * 0.42)), lx = W - PAD - lw;
      this.labels = { pool: { x: PAD, y: 6, w: Math.min(this.poolRect.w, lx - PAD - 12) }, block: { x: lx, y: 6, w: lw },
        feed: { x: PAD, y: top + availH, w: Math.min(272, this.poolRect.w) } };
    } else {
      // En vertical manda el mempool, que es donde se ve llegar cada tx: el bloque va abajo,
      // más pequeño y con su etiqueta al lado si cabe; el mempool lleva su propia escala
      // (más grande), la mayor con la que le cabe el próximo bloque entero y algo de cola.
      const w = W - 2 * PAD, top = LABEL + TICK_V, avail = H - top - GAP_V - D - PAD;
      const area = Math.min(w - D, 300, Math.max(Math.min(96, avail * 0.4), avail * 0.31));
      const side = w - area - D - 12 >= 150;
      cell = area / BLOCK_COLS;
      this.slot = { x: side ? W - PAD - D - area : (W - area - D) / 2, y: H - PAD - area, w: area, h: area };
      this.poolRect = { x: PAD, y: top, w, h: Math.max(20, this.slot.y - D - GAP_V - (side ? 0 : LABEL) - top) };
      this.labels = { pool: { x: PAD, y: 4, w }, feed: { x: PAD, y: LABEL - 2, w },
        block: side ? { x: PAD, y: this.slot.y - D, w: this.slot.x - PAD - 12, side } : { x: PAD, y: this.slot.y - D - LABEL + 2, w } };
    }
    // bloques con más filas que columnas se encogen para caber; en horizontal el mempool usa
    // la misma escala que el bloque para que las txs no cambien de tamaño al volar.
    // Las celdas se ajustan a medios píxeles físicos: así todas las txs de 2 celdas (las más
    // comunes) miden lo mismo y no aparecen vetas por redondeo
    // (por debajo de 2 píxeles físicos por celda el ajuste se comería demasiado bloque: escala exacta)
    const d2 = 2 * this.dpr, raw = cell * Math.min(1, BLOCK_COLS / rows);
    this.bcell = raw * this.dpr >= 2 ? Math.floor(raw * d2 + 1e-6) / d2 : Math.max(0.25, raw);
    const P = this.poolRect;
    // en vertical el mempool tiene escala propia: ~1 MvB más un 30 % de holgura (cola y texto);
    // si el ajuste a medio píxel le quitara mucho (pantallas de densidad 1), se ajusta a cuartos
    const pr = Math.min(3, Math.sqrt(P.w * P.h / (1.3 * BLOCK_COLS * BLOCK_COLS)));
    const pq = Math.floor(pr * d2) / d2;
    const pc = this.cell = !v ? this.bcell : Math.max(this.bcell, pq >= pr * 0.85 ? pq : Math.floor(pr * 2 * d2) / (2 * d2));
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
      cells: cellsFor(t.vsize || 140), col: feeCss(rate), fcol: '#fff',
      x: 0, y: 0, s: 0, a: 0, vx: 0, vy: 0, z: 1, tx: 0, ty: 0, ts: 0, ta: 1, flash: 0, fd: 1.6, hold: 0,
      born: performance.now(), band: false, vis: true, where: 'pool', fl: null, spawn: null,
      gl: 0, gd: 0, gs: 1, placed: false, mov: false, dead: false,
    };
  }

  ghost(e) { return { x: e.x, y: e.y, s: e.s, a: e.a, col: e.col, vis: true, where: 'pool', flash: 0 }; }
  // Efectos efímeros (ondas, fantasmas que se apagan). Con la pestaña oculta no hay fotogramas
  // que los consuman, así que no se crean: una pestaña olvidada no acumula memoria.
  addFx(f) { if (!document.hidden && this.fx.length < 600) this.fx.push(f); }
  fade(e) { if (!document.hidden && this.fading.length < 4000) this.fading.push(this.ghost(e)); }
  split() { return this.projMode || this.feeHint != null; }
  has(id) { return this.pool.has(id) || this.pend.has(id) || this.blockIds.has(id); }

  // Intensidad de una tx según lo que paga frente a la fee típica (mediana) del próximo
  // bloque: ~0,1 si le toca esperar, 0,4 en la mediana, >0,8 si paga 4× la mediana (con
  // prisa). Relativa a la mediana y no al corte: con el mempool vacío el corte es ~0,1 y
  // entonces casi todo parecería urgente.
  heat(rate) {
    const ref = Math.max(0.1, this.bandMed || (this.projMode ? this.bandMin : this.feeHint) || 1);
    return Math.max(0.08, Math.min(1, 0.4 + Math.log2(Math.max(1e-3, rate) / ref) / 4.5));
  }

  // marca una ent como "en movimiento": se pinta cada frame por encima de la capa cacheada
  wake(e) {
    this.active.add(e);
    if (e.where === 'pool' && !e.mov) { e.mov = true; this.layers.pool.valid = false; }
  }

  // kind: cómo entra en escena ('fresh' recién llegada, 'promo' entra en la plantilla desde el
  // mempool profundo, 'intro'/'bulk'/'fade' sin fanfarria). quiet: en ráfagas, entrada discreta.
  // fresh: es una llegada nueva al mempool (cuenta para el ritmo y el feed).
  spawn(t, band, kind, quiet = false, fresh = kind === 'fresh') {
    const e = this.makeEnt(t);
    // sin proyección del servidor, la franja la decide el fee de corte de mempool-blocks
    e.band = this.projMode ? band : this.feeHint == null || e.rate >= this.feeHint;
    e.spawn = kind; e.quiet = quiet;
    this.pool.set(e.id, e);
    this.poolArr.push(e);
    if (fresh) {
      const now = performance.now(), A = this.arrivals;
      A.push(now);
      while (A.length && A[0] < now - 60000) A.shift();          // solo el último minuto
      this.onArrive?.(e, this.heat(e.rate), quiet || kind !== 'fresh');
    }
    if (this.gridOk()) this.place(e); else this.poolDirty = true;
    return e;
  }

  place(e) {
    e.gs = Math.min(e.cells, this.L);
    if (e.band || !this.split()) this.placeBand(e); else this.occupyAt(e, this.findOut(e.gs));
    this.aim(e, performance.now());
    this.poolDirty = true;
  }

  // Se va del mempool (minada, sustituida, expulsada): se disuelve y deja un hueco.
  kill(e) {
    this.pool.delete(e.id);
    this.active.delete(e);
    this.release(e);
    this.tomb(e, 650);
    e.dead = true;
    if (e.vis && e.a > 0.05) { if (reduceMotion.matches || this.calm || document.hidden) this.fade(e); else this.dissolve(e); }
    if (this.hoverEnt === e) this.hoverEnt = null;
    if (this.selEnt === e) this.selEnt = null;
    this.layers.pool.valid = false;
    this.poolDirty = true;
  }

  isFresh(t) { return t.time == null || this.serverNow - t.time < 45; }

  // Txs nuevas vistas por /api/mempool/recent (una muestra). Si tenemos la proyección
  // esperamos un poco: si la tx entra en el próximo bloque, llegará por ahí con su sitio.
  addTx(t) {
    if (document.hidden || this.has(t.txid)) return;          // es una muestra: sin nadie mirando, no se guarda
    const now = performance.now();
    this.queue.push({ t, at: this.projMode ? now + 2500 : Math.max(now, this.t0 + 3500) });
  }

  flushQueue(now) {
    let i = 0;
    while (i < this.queue.length && this.queue[i].at <= now) {
      const { t } = this.queue[i++];
      if (!this.has(t.txid)) this.drip(t, false, 'fresh');
    }
    if (i) { this.queue.splice(0, i); this.schedule(now); }
  }

  // Los datos llegan en tandas (sondeo y deltas cada ~2 s); aquí se reparten en el tiempo
  // para que caigan de una en una, al ritmo medio al que llegan las tandas. Nada se inventa:
  // solo se escalona el momento en que se dibuja cada tx real.
  drip(t, band, kind) { this.pend.set(t.txid, { t, band, kind, at: Infinity }); this.batch.push(t.txid); }

  schedule(now) {
    const n = this.batch.length;
    if (!n) return;
    const gap = Math.min(4000, Math.max(400, now - (this.lastBatch || now - 2000)));
    this.lastBatch = now;
    this.batchGap = this.batchGap * 0.7 + gap * 0.3;
    const start = Math.max(now, this.dripEnd);
    const span = this.batchGap * (start - now > 1500 ? 0.5 : 0.9);      // con retraso, más deprisa
    const ps = [];
    for (let i = 0; i < n; i++) { const p = this.pend.get(this.batch[i]); if (p) { p.at = start + span * (i + Math.random() * 0.7) / n; p.quiet = false; ps.push(p); } }
    // Avalancha (cientos de golpe, p. ej. al reconectar): de una vez, ordenadas y sin fanfarria.
    if (ps.length > 400) for (const p of ps) { p.at = now; p.bulk = true; }
    // Ráfaga: a más de ~12 por segundo cada entrada ya no se aprecia. Solo las que más pagan
    // entran con destello y onda; el resto, discretas (el feed las agrupa).
    else {
      const budget = Math.max(4, Math.round(12 * span / 1000));
      if (ps.length > budget) {
        const thr = ps.map(p => p.t.rate).sort((a, b) => b - a)[budget - 1];
        let loud = 0;
        for (const p of ps) p.quiet = !(p.t.rate >= thr && loud++ < budget);
      }
    }
    this.dripEnd = start + span;
    this.batch.length = 0;
  }

  flushDrip(now) {
    if (!this.pend.size) return;
    let due = 0;
    for (const p of this.pend.values()) if (p.at <= now) due++;
    if (!due) return;
    // avalancha (cientos a la vez): se colocan todas de una vez, ordenadas, sin fanfarria
    const bulk = due > 250;
    if (bulk) this.needCompact = true;
    const t0 = performance.now();
    for (const [id, p] of this.pend) {
      if (p.at > now) continue;
      if (!bulk && performance.now() - t0 > 4) break;               // presupuesto por fotograma
      this.pend.delete(id);
      if (this.pool.has(id) || this.blockIds.has(id)) continue;
      const kind = bulk || p.bulk ? 'bulk' : now - p.at > 3000 ? 'fade' : p.kind;   // atrasadas (pestaña oculta): sin fanfarria
      this.spawn(p.t, p.band, kind, p.quiet, p.kind === 'fresh');
    }
  }

  // Contenido estimado del próximo bloque (lista completa o delta). Cada cambio se
  // dibuja: las que entran se iluminan y avanzan, las que salen se apagan y retroceden
  // a la cola, y las que ya no están en el mempool se disuelven.
  applyProjection(p) {
    const list = p.full || p.added || [];
    for (const t of list) if (t.time > this.serverNow) this.serverNow = t.time;
    const now = performance.now(), d = this.diff;
    // Cambio grande (cientos de golpe: pico de fees): cada tx se mueve a su sitio pero sin
    // destellos, ondas ni polvo por tx, que serían un caos. Enorme (miles, p. ej. al
    // reconectar): se reordena todo de una vez, deslizándose.
    let nChg = (p.added?.length || 0) + (p.removed?.length || 0);
    if (p.full && this.projMode) {          // resincronización: cuántas cambian de verdad
      const ids = new Set(); for (const t of p.full) { ids.add(t.txid); if (!this.pool.get(t.txid)?.band) nChg++; }
      for (const e of this.pool.values()) if (e.band && !ids.has(e.id)) nChg++;
    }
    this.calm = nChg > 160;
    if (!p.full && nChg > 1500 && this.projMode) this.needCompact = true;
    const add = t => {
      if (this.blockIds.has(t.txid)) return;
      const e = this.pool.get(t.txid), q = this.pend.get(t.txid);
      if (e) { this.setRate(e, t.rate); if (!e.band) { this.promote(e, now); d.in++; } }
      else if (q) { if (!q.band) d.in++; q.band = true; q.t.rate = t.rate; }
      else if (this.isFresh(t)) { this.drip(t, true, 'fresh'); d.in++; }
      else if (!this.gridOk()) this.spawn(t, true, 'promo', this.calm);      // tras un bloque o un cambio enorme: entran en la reordenación
      else { this.drip(t, true, 'promo'); d.in++; }
    };
    // si paga claramente más que el corte, no la ha echado el fee: se fue del mempool
    // (minada, sustituida por RBF o en conflicto); si no, vuelve a la cola
    const drop = (id, min) => {
      const q = this.pend.get(id);
      if (q) {
        // (con la pestaña oculta, lo que sale de la plantilla sin haberse dibujado no se guarda)
        if (q.t.rate > min * 1.25 + 0.01 || document.hidden) { this.pend.delete(id); if (q.band) d.gone++; }
        else if (q.band) { q.band = false; d.out++; }
        return;
      }
      const e = this.pool.get(id);
      if (!e || !e.band) return;
      // (con la pestaña oculta los bloques no se dibujan uno a uno: lo que sale de la plantilla
      // suele haberse minado, así que se retira en vez de dejarlo en la cola para siempre)
      if (e.rate > min * 1.25 + 0.01 || document.hidden) { this.kill(e); d.gone++; } else { this.demote(e, now); d.out++; }
    };
    if (p.full) {
      const intro = !this.projMode;
      this.projMode = true;
      const ids = new Set();
      let min = Infinity;
      for (const t of p.full) { ids.add(t.txid); if (t.rate > 0 && t.rate < min) min = t.rate; }
      if (intro) {                 // primera carga: todo a la vez, ordenado, en ola desde el bloque
        this.needCompact = true;
        this.quietUntil = now + 3000;
        for (const t of p.full) {
          if (this.blockIds.has(t.txid)) continue;
          const e = this.pool.get(t.txid);
          if (e) { e.band = true; this.setRate(e, t.rate); } else this.spawn(t, true, 'intro');
        }
        for (const e of this.pool.values()) if (!ids.has(e.id) && !e.ghost) e.band = false;
      } else {
        for (const t of p.full) add(t);
        for (const e of [...this.pool.values()]) if (e.band && !ids.has(e.id) && !e.ghost) drop(e.id, min);
        for (const [id, q] of this.pend) if (q.band && !ids.has(id)) drop(id, min);
      }
    } else {
      for (const t of p.added || []) add(t);
      for (const id of p.removed || []) drop(id, this.bandMin);
      for (const c of p.changed || []) {          // cambia su fee efectivo (CPFP, aceleración…)
        const e = this.pool.get(c.txid), q = this.pend.get(c.txid);
        if (e && c.rate != null && c.rate !== e.rate) { this.setRate(e, c.rate); this.glow(e, 0.5); }
        else if (q && c.rate != null) q.t.rate = c.rate;
      }
    }
    this.schedule(now);
    this.poolDirty = true;
    this.calm = false;
    this.reportDiff(now, !(p.full && this.quietUntil > now));
  }

  // resumen de cada actualización de la plantilla (no al arrancar ni justo tras un bloque)
  reportDiff(now, ok = true) {
    const d = this.diff;
    if (ok && (d.in || d.out || d.gone) && now > this.quietUntil && this.split()) {
      this.onTemplate?.({ in: d.in, out: d.out, gone: d.gone });
      this.fGlow = Math.max(this.fGlow, Math.min(1, 0.3 + (d.in + d.out + d.gone) / 30));   // la frontera brilla según el tamaño del cambio
    }
    d.in = d.out = d.gone = 0;
  }

  promote(e, now) {          // entra en la plantilla: se ilumina y avanza hacia el bloque
    e.band = true;
    if (!this.gridOk()) { this.poolDirty = true; return; }
    this.release(e);
    this.placeBand(e, true, e.gl);
    e.z = 0.75;
    this.aim(e, now);
    this.glow(e, this.calm ? 0.5 : 0.9);
    if (e.vis && !reduceMotion.matches && !this.calm) this.addFx({ x: e.tx, y: e.ty, s: e.ts, t: now + 380, col: e.col, k: 0.55, kind: 'in' });
  }

  demote(e, now) {           // sale de la plantilla: se apaga y retrocede a la cola
    e.band = false;
    if (!this.gridOk()) { this.poolDirty = true; return; }
    if (e.vis && e.a > 0.05 && !reduceMotion.matches && !this.calm) this.addFx({ x: e.x, y: e.y, s: e.s, t: now, col: '#8a93ad', k: 0.5, kind: 'out' });
    this.release(e);
    this.tomb(e, 450);
    this.occupyAt(e, this.findOut(e.gs, e.gl));
    this.aim(e, now);
  }

  glow(e, k) {
    if (reduceMotion.matches || !e.vis) return;
    e.flash = Math.max(e.flash, k); e.fcol = feeGlow(e.rate); e.fd = 1.6;
    this.wake(e);
  }

  setRate(e, rate) {
    if (rate == null || rate === e.rate) return;
    e.rate = rate; e.col = feeCss(rate);
    this.layers.pool.valid = false; this.dirty = true;
  }

  // La escala de color ha cambiado (color.js, setScale): todo lo pintado toma su color nuevo.
  recolor() {
    for (const e of this.pool.values()) e.col = feeCss(e.rate);
    for (const e of this.block.ents) if (!e.coinbase) e.col = feeCss(e.rate);
    if (this.faceRates) this.faces = this.faceRates.map(feeCss);
    this.layers.pool.valid = this.layers.block.valid = false; this.dirty = true;
  }

  setFeeHint(rate) {
    if (rate === this.feeHint) return;
    this.feeHint = rate;
    if (!this.projMode) this.poolDirty = true;
  }

  evict() {
    const extra = this.pool.size - POOL_MAX;
    if (extra <= 0) return;
    const out = [...this.pool.values()].filter(e => !e.band && !e.ghost).sort((a, b) => a.rate - b.rate || a.born - b.born);
    for (let i = 0; i < Math.min(extra, out.length); i++) {
      const e = out[i];
      this.pool.delete(e.id); this.active.delete(e); this.release(e); e.dead = true;
      if (e.vis && e.a > 0.05) this.fade(e);
    }
  }

  // ---------- rejilla del mempool ----------
  // Cada tx ocupa un hueco fijo (carril × profundidad; profundidad 0 = pegada al bloque).
  // Altas y bajas son locales: las nuevas caen en un hueco, las que se van dejan uno y las
  // de detrás avanzan hacia el bloque (gravedad). Reordenar todo por fee mueve miles de
  // cuadrados a sitios lejanos, así que solo se hace al arrancar, tras cada bloque y al
  // cambiar el tamaño.
  gridOk() { return !!this.own && !this.needCompact && this.L === this.lanes; }

  gridInit(L, D) {
    this.L = L; this.D = D; this.tombs = [];
    this.own = new Array(L * D).fill(null);
    this.rowFree = new Int32Array(D).fill(L);
  }

  gridGrow(need) {
    if (need <= this.D) return;
    const D = Math.max(need, Math.ceil(this.D * 1.5)), own = new Array(this.L * D).fill(null);
    for (let i = 0; i < this.own.length; i++) own[i] = this.own[i];
    const rf = new Int32Array(D).fill(this.L); rf.set(this.rowFree);
    this.own = own; this.rowFree = rf; this.D = D;
  }

  occupy(e, l, d) {
    const s = e.gs, L = this.L;
    this.gridGrow(d + s);
    for (let j = d; j < d + s; j++) { const o = j * L; for (let k = l; k < l + s; k++) this.own[o + k] = e; this.rowFree[j] -= s; }
    e.gl = l; e.gd = d; e.placed = true;
  }

  // Reserva el hueco que deja una tx unos instantes (para que se vea que se ha ido) y
  // después lo libera para que avancen las de detrás.
  tomb(e, ms) {
    if (!e.vis || reduceMotion.matches || !this.own || document.hidden) return;
    const t = { tomb: true, band: true, rate: Infinity, gs: e.gs, until: performance.now() + ms };
    if (!this.fits(e.gl, e.gd, e.gs)) return;
    this.occupy(t, e.gl, e.gd);
    this.tombs.push(t);
  }

  occupyAt(e, spot) { spot ||= this.findSpot(e.gs, this.frontD); this.occupy(e, spot[0], spot[1]); }

  release(e) {
    if (!e.placed || !this.own) { e.placed = false; return; }
    const s = e.gs, L = this.L;
    for (let j = e.gd; j < e.gd + s; j++) { const o = j * L; for (let k = e.gl; k < e.gl + s; k++) this.own[o + k] = null; this.rowFree[j] += s; }
    e.placed = false;
  }

  fits(l, d, s) {
    this.gridGrow(d + s);
    const L = this.L;
    for (let j = d; j < d + s; j++) {
      if (this.rowFree[j] < s) return false;
      const o = j * L;
      for (let k = l; k < l + s; k++) if (this.own[o + k]) return false;
    }
    return true;
  }

  // primer hueco (menor profundidad) para un cuadrado de lado s; carril al azar entre empates
  findSpot(s, d0 = 0, d1 = Infinity, lane = null) {
    const L = this.L;
    for (let d = Math.max(0, d0); d + s <= d1; d++) {
      this.gridGrow(d + s);
      if (this.rowFree[d] < s) continue;
      const span = L - s + 1, r = (Math.random() * span) | 0, o = d * L;
      for (let i = 0; i < span; i++) {
        const l = (r + i) % span;
        if (this.own[o + l] || this.own[o + l + s - 1] || (lane && d < this.laneMax(lane, l, s))) continue;
        if (this.fits(l, d, s)) return [l, d];
      }
    }
    return null;
  }

  laneMax(arr, l, s) { let m = 0; for (let k = l; k < l + s; k++) if (arr[k] > m) m = arr[k]; return m; }

  // hueco en la cola: siempre detrás de la franja del próximo bloque en esos carriles. Con
  // carril preferido (l0: una tx que sale de la plantilla), el más cercano justo detrás de la
  // franja: así retrocede en línea recta en vez de cruzar el mempool.
  findOut(s, l0 = -1) {
    if (l0 >= 0) {
      const edge = this.bandEdge, span = this.L - s + 1, base = Math.max(0, Math.min(span - 1, l0));
      let best = null, bc = Infinity;
      for (let i = 0; i < 2 * span; i++) {
        const k = (i + 1) >> 1, l = i & 1 ? base + k : base - k;
        if (l < 0 || l >= span) continue;
        const lat = k * 0.6;
        if (lat >= bc || k > 48) break;
        const d0 = this.laneMax(edge, l, s);
        for (let d = d0; d < d0 + 40 && (d - d0) + lat < bc; d++) {
          this.gridGrow(d + s);
          const o = d * this.L;
          if (this.rowFree[d] < s || this.own[o + l] || this.own[o + l + s - 1]) continue;
          if (this.fits(l, d, s)) { bc = (d - d0) + lat; best = [l, d]; break; }
        }
      }
      if (best) return best;
    }
    return this.findSpot(s, Math.min(this.frontD, this.edgeMin), Infinity, this.bandEdge);
  }

  // Sitio en la franja según su fee: a la profundidad que le toca por su puesto en la
  // plantilla. Las que pagan más se cuelan delante y empujan hacia atrás a las que pagan
  // menos (nunca a las que pagan más que ella).
  // l0: carril preferido (la tx ya estaba a la vista): se busca sitio cerca, sin cruzar el mempool.
  placeBand(e, push = true, l0 = -1) {
    const s = e.gs, dt = this.depthFor(e.rate);
    const near = push ? this.findNear(e, dt, l0) : this.findFree(s, dt, l0);
    if (near) {
      const [l, d, out] = near;
      for (const x of out) this.release(x);
      this.occupy(e, l, d);
      if (out.size) {
        const now = performance.now();
        for (const x of out) {
          if (x.band) this.placeBand(x, false, x.gl); else this.occupyAt(x, this.findOut(x.gs, x.gl));
          this.aim(x, now);
        }
      }
      return;
    }
    const spot = this.findSpot(s, 0, this.frontD + s);
    if (spot) this.occupy(e, spot[0], spot[1]);
    else if (s <= 16) this.pushIn(e);
    else this.occupyAt(e, this.findOut(s));
  }

  // profundidad que corresponde a una fee: la parte de la franja (en vbytes) que paga más
  // (tabla que prepara indexBand)
  depthFor(rate) {
    const T = this.depthTab;
    if (!T || !T.total) return 0;
    return Math.round(this.frontD * T.above[feeBucket(rate)] / T.total);
  }

  // Tras cada maquetado: histograma de vbytes de la franja por fee (escala logarítmica, ~1 %
  // por cubeta) → profundidad que toca a cada fee y fee mediana (por vbytes) del próximo
  // bloque, que es la referencia de "cuánto se nota" cada llegada. O(n), sin ordenar.
  indexBand() {
    const T = this.depthTab ||= { hist: new Float64Array(FEE_BUCKETS), above: new Float64Array(FEE_BUCKETS), total: 0 };
    const h = T.hist; h.fill(0);
    let total = 0;
    for (const e of this.poolArr) if (e.band && e.placed && !e.dead) { const v = e.vsize || 0; h[feeBucket(e.rate)] += v; total += v; }
    T.total = total;
    let acc = 0, med = 0;
    for (let b = FEE_BUCKETS - 1; b >= 0; b--) {
      T.above[b] = acc; acc += h[b];
      if (!med && total && acc >= total / 2) med = 2 ** (b / 64 - 4);
    }
    this.bandMed = med;
  }

  // hueco libre cerca de la profundidad d (sin desplazar a nadie); con carril preferido l0,
  // el más cercano a (l0, d)
  findFree(s, d, l0 = -1) {
    if (l0 >= 0) {
      const span = this.L - s + 1, base = Math.max(0, Math.min(span - 1, l0));
      let best = null, bc = Infinity;
      for (let r = 0; r <= 8 && r < bc; r++) for (const dd of r ? [d - r, d + r] : [d]) {
        if (dd < 0 || dd > this.frontD) continue;
        this.gridGrow(dd + s);
        if (this.rowFree[dd] < s) continue;
        for (let i = 0; i < 2 * span; i++) {
          const k = (i + 1) >> 1, l = i & 1 ? base + k : base - k;
          if (r + k * 0.5 >= bc) break;
          if (l < 0 || l >= span) continue;
          const o = dd * this.L;
          if (this.own[o + l] || this.own[o + l + s - 1]) continue;
          if (this.fits(l, dd, s)) { bc = r + k * 0.5; best = [l, dd]; break; }
        }
      }
      if (best) return [best[0], best[1], new Set()];
    }
    for (let r = 0; r <= 8; r++) for (const dd of r ? [d - r, d + r] : [d]) {
      if (dd < 0 || dd + s > this.frontD + s) continue;
      const spot = this.findSpot(s, dd, dd + s);
      if (spot) return [spot[0], spot[1], new Set()];
    }
    return null;
  }

  // el mejor sitio cerca de la profundidad d: libre si puede ser; si no, desplazando lo
  // mínimo (solo txs que pagan menos). Con carril preferido l0, a igualdad, el más cercano
  // (cada 100 carriles de distancia cuentan como una tx desplazada).
  // Las grandes (consolidaciones) casi nunca encuentran un hueco sin txs que paguen más: pueden
  // desplazarlas (caro), así no acaban al fondo de la franja con una fee alta.
  findNear(e, d0, l0 = -1) {
    const s = e.gs, L = this.L, own = this.own, span = L - s + 1, near = l0 >= 0, big = s >= 6;
    const base = near ? Math.max(0, Math.min(span - 1, l0)) : (Math.random() * span) | 0;
    let best = null, bestCost = Infinity;
    for (let r = 0; r <= 3 && bestCost > 0; r++) for (const d of r ? [d0 - r, d0 + r] : [d0]) {
      if (d < 0) continue;
      this.gridGrow(d + s);
      for (let i = 0; i < (near ? 2 * span : span) && bestCost > 0; i++) {
        let l, c = 0;
        if (near) { const k = (i + 1) >> 1; l = i & 1 ? base + k : base - k; c = k * 0.01; if (c >= bestCost) break; if (l < 0 || l >= span) continue; }
        else l = (base + i) % span;
        for (let j = d; j < d + s && c < bestCost; j++) {
          const o = j * L;
          for (let k = l; k < l + s; k++) { const x = own[o + k]; if (x) { if (x.tomb || (x.band && x.rate >= e.rate && !big)) { c = Infinity; break; } c += x.band && x.rate >= e.rate ? 8 : 1; } }
        }
        if (c < bestCost) { bestCost = c; best = [l, d]; }
      }
    }
    if (!best) return null;
    const [l, d] = best, out = new Set();
    for (let j = d; j < d + s; j++) for (let k = l; k < l + s; k++) { const x = own[j * L + k]; if (x) out.add(x); }
    return [l, d, out];
  }

  // No hay hueco en la franja: se abre sitio en la frontera empujando cola hacia atrás.
  pushIn(e) {
    const s = e.gs, L = this.L, own = this.own;
    let best = null, cost = Infinity;
    for (let d = Math.max(0, this.frontD - s); d <= this.frontD + 2 * s && cost > 0; d++) {
      this.gridGrow(d + s);
      for (let l = 0; l <= L - s && cost > 0; l++) {
        let c = 0;
        for (let j = d; j < d + s && c < cost; j++) {
          const o = j * L;
          for (let k = l; k < l + s; k++) { const x = own[o + k]; if (x) { if (x.band) { c = Infinity; break; } c++; } }
        }
        if (c < cost) { cost = c; best = [l, d]; }
      }
    }
    if (!best) { this.occupyAt(e, this.findOut(s)); return; }
    const [l, d] = best, out = new Set();
    for (let j = d; j < d + s; j++) for (let k = l; k < l + s; k++) { const x = own[j * L + k]; if (x) out.add(x); }
    for (const x of out) this.release(x);
    this.occupy(e, l, d);
    for (let k = l; k < l + s; k++) if (d + s > this.bandEdge[k]) this.bandEdge[k] = d + s;
    const now = performance.now();
    for (const x of out) { this.occupyAt(x, this.findOut(x.gs)); this.aim(x, now); }
  }

  // Gravedad hacia el bloque: los huecos los ocupan las de detrás, que avanzan en recto o
  // en diagonal (un carril a un lado), así los huecos "viajan" hacia el fondo como en una
  // cola que avanza. La cola no invade la franja del próximo bloque.
  gravity(now) {
    const split = this.split(), edge = this.bandEdge;
    const list = this.poolArr.filter(e => e.placed && !e.dead).sort((a, b) => a.gd - b.gd);
    for (const e of list) {
      let l = e.gl, d = e.gd;
      const ok = (l2, d2) => (e.band || !split || d2 >= this.laneMax(edge, l2, e.gs)) && this.canAt(e, l2, d2);
      while (d > 0) {
        if (ok(l, d - 1)) d--;
        else if (ok(l - 1, d - 1)) { l--; d--; }
        else if (ok(l + 1, d - 1)) { l++; d--; }
        else break;
      }
      // sin avance posible, se arrima de lado: cierra las rendijas de un carril (ninguna cabe
      // en ellas), que así migran hacia el borde y la frontera en vez de quedarse dentro
      if (d === e.gd) while (l > 0 && ok(l - 1, d)) l--;
      if (d !== e.gd || l !== e.gl) { this.release(e); this.occupy(e, l, d); this.aim(e, now); }
    }
  }

  // Huecos que la gravedad no cierra (la de detrás es más ancha): los ocupa la más cercana
  // de detrás que quepa, con un deslizamiento corto. Así los huecos acaban en la frontera.
  fillHoles(now, max = 10) {
    const L = this.L, own = this.own, edge = this.bandEdge;
    let n = 0;
    for (let d = 0; d < this.frontD && n < max; d++) {
      if (!this.rowFree[d]) continue;
      for (let l = 0; l < L && n < max; l++) {
        if (own[d * L + l] || d >= edge[l]) continue;            // solo huecos con franja detrás
        let s = 0;
        for (const t of [3, 2, 1]) if (l + t <= L && this.fits(l, d, t)) { s = t; break; }
        if (!s) continue;
        let best = null, bd = Infinity;
        for (const e of this.poolArr) {
          if (!e.band || !e.placed || e.dead || e.gs > s || e.gd <= d) continue;
          const dist = (e.gd - d) + Math.abs(e.gl - l);
          if (dist < bd && e.gd - d <= 24 && Math.abs(e.gl - l) <= 12) { bd = dist; best = e; }
        }
        if (!best) continue;
        this.release(best); this.occupy(best, l, d); this.aim(best, now);
        n++;
      }
    }
  }

  // La parte de atrás de la franja (lo que menos paga) se reparte para que la frontera quede
  // pareja: la más atrasada que sobresale pasa, deslizándose, al entrante de un carril cercano.
  levelEdge(now, max = 4) {
    const L = this.L, F = this.frontD, edge = this.bandEdge;
    for (let it = 0; it < max; it++) {
      let donor = null, de = F + 1;
      for (const e of this.poolArr) {
        if (!e.band || !e.placed || e.dead) continue;
        const end = e.gd + e.gs;
        if (end > de || (end === de && donor && e.rate < donor.rate)) { de = end; donor = e; }
      }
      if (!donor) return;
      const s = donor.gs, l0 = donor.gl;
      let best = null, bc = Infinity;
      for (let l = Math.max(0, l0 - 24); l <= Math.min(L - s, l0 + 24); l++) {
        const d = this.laneMax(edge, l, s);                  // justo detrás de la franja en esos carriles
        if (d + s > de - 3 || !this.canAt(donor, l, d)) continue;
        const c = d * 3 + Math.abs(l - l0);
        if (c < bc) { bc = c; best = [l, d]; }
      }
      if (!best) return;
      const d0 = donor.gd;
      this.release(donor); this.occupy(donor, best[0], best[1]); this.aim(donor, now);
      for (let k = l0; k < l0 + s; k++) edge[k] = Math.min(edge[k], d0);          // aprox.; canAt manda
      for (let k = best[0]; k < best[0] + s; k++) if (edge[k] < best[1] + s) edge[k] = best[1] + s;
    }
  }

  // ¿cabe e en (l, d)? (sus propias celdas cuentan como libres)
  canAt(e, l, d) {
    const s = e.gs, L = this.L, own = this.own;
    if (l < 0 || l + s > L || d < 0) return false;
    for (let j = d; j < d + s; j++) { const o = j * L; for (let k = l; k < l + s; k++) { const x = own[o + k]; if (x && x !== e) return false; } }
    return true;
  }

  // frontera (profundidad mediana de la franja), estadísticas y hueco libre al fondo
  measure() {
    const L = this.L, R = this.poolRect, c = this.cell, v = this.vertical, split = this.split();
    const edge = this.bandEdge = new Int32Array(L);
    let nBand = 0, bandVsize = 0, hidden = 0, used = 0, min = Infinity, total = 0;
    for (const e of this.poolArr) {
      if (!e.placed || e.dead) continue;
      const end = e.gd + e.gs, real = !e.ghost;             // el fantasma ocupa sitio pero no cuenta
      if (real) total++;
      if (end > used) used = end;
      if (!e.vis && real) hidden++;
      if (e.band) {
        if (real) { nBand++; bandVsize += e.vsize || 0; if (e.rate < min) min = e.rate; }
        for (let k = e.gl; k < e.gl + e.gs; k++) if (end > edge[k]) edge[k] = end;
      }
    }
    const sorted = Array.from(edge).sort((a, b) => a - b);
    const fd = sorted[L >> 1] || 0;
    this.frontD = split ? fd : 0;
    this.edgeMin = sorted[0] || 0;
    this.bandMin = nBand ? min : 0;
    this.stats = { band: split ? nBand : 0, bandVsize, out: total - (split ? nBand : 0), hidden, total };
    const F = split && nBand && fd < this.depthMax - 0.5 ? { edge: v ? R.y + R.h - fd * c : R.x + R.w - fd * c, v } : null;
    if (F && (this.fEdge == null || !this.frontier || this.frontier.v !== F.v)) this.fEdge = F.edge;
    this.frontier = F;
    const fdp = Math.max(0, this.depthMax - used) * c;
    this.free = v ? { x: R.x, y: R.y, w: R.w, h: fdp } : { x: R.x, y: R.y, w: fdp, h: R.h };
  }

  aim(e, now, mode = 'tween') {
    const R = this.poolRect, c = this.cell, v = this.vertical, s = e.gs, size = s * c;
    const x = (v ? R.x + this.laneOff + e.gl * c : R.x + R.w - (e.gd + s) * c) + size / 2;
    const y = (v ? R.y + R.h - (e.gd + s) * c : R.y + e.gl * c) + size / 2;
    const vis = e.gd + s <= this.depthMax + 0.01;
    if (!e.spawn) {
      if (!vis && e.vis && e.a > 0.05) this.fade(e);          // se va al fondo: se apaga
      if (vis && !e.vis) { e.x = x; e.y = y; e.s = size; e.a = 0; e.vx = e.vy = 0; e.vis = true; this.wake(e); }   // asoma: aparece en su sitio
    }
    e.vis = vis;
    this.target(e, x, y, size, e.band || !this.split() ? 1 : OUT_ALPHA, mode, now, e.gd);
  }

  // ---------- maquetado del mempool ----------
  relayoutPool(mode = 'tween') {
    this.poolDirty = false;
    if (!this.poolRect) return;
    const now = performance.now();
    this.evict();
    if (!this.gridOk() || mode === 'flow') { this.needCompact = false; this.compact(mode, now); }
    else this.tidy(mode, now);
    this.indexBand();
    this.layers.pool.valid = false;
    this.dirty = true;
  }

  // Orden completo por fee: lo más caro pegado al bloque; primero lo que entraría en el
  // próximo bloque (brillante) y detrás lo que sigue esperando (atenuado).
  compact(mode, now) {
    const L = this.lanes, hint = this.feeHint;
    const arr = this.poolArr = [...this.pool.values()];
    if (!this.projMode) for (const e of arr) e.band = hint == null || e.rate >= hint;
    arr.sort((a, b) => (b.band - a.band) || (b.rate - a.rate) || (a.born - b.born));
    for (const e of arr) { e.gs = Math.min(e.cells, L); e.placed = false; }
    const { pos, rows } = pack(arr.map(e => e.gs), L);
    this.gridInit(L, Math.max(64, rows + 32, Math.ceil(this.depthMax) + 32));
    for (let i = 0; i < arr.length; i++) this.occupy(arr[i], pos[i][0], pos[i][1]);
    this.measure();
    if (mode !== 'tween' || this.fEdge == null) this.fEdge = this.frontier?.edge ?? null;
    for (const e of arr) this.aim(e, now, mode);
    this.diff.in = this.diff.out = this.diff.gone = 0;
  }

  // Ajustes incrementales: franja por fee de corte (modo respaldo), gravedad, frontera.
  tidy(mode, now) {
    if (!this.projMode) {          // sin proyección: el diff es el de las franjas al cambiar el corte
      const hint = this.feeHint;
      for (const e of [...this.pool.values()]) {
        const b = hint == null || e.rate >= hint;
        if (b !== e.band) { if (b) { this.promote(e, now); this.diff.in++; } else { this.demote(e, now); this.diff.out++; } }
      }
      this.reportDiff(now);
    }
    this.poolArr = this.poolArr.filter(e => !e.dead && e.where === 'pool');
    if (this.tombs.length) this.tombs = this.tombs.filter(t => (t.until > now ? true : (this.release(t), false)));
    this.measure();
    this.gravity(now);
    if (this.split()) { this.fillHoles(now); this.measure(); this.levelEdge(now); }
    this.measure();
    for (const e of this.poolArr) this.aim(e, now, mode);
  }

  target(e, x, y, s, a, mode, now, depth) {
    if (e.spawn) {
      e.tx = x; e.ty = y; e.ts = s; e.ta = a;
      const wave = mode === 'flow' && e.spawn === 'promo';   // tras un bloque: entran en bloque, sin anillos
      this.spawnAt(e, e.spawn, now, depth, wave);
      if (wave) e.hold = now + 300 + 900 * Math.min(1, depth / Math.max(1, this.depthMax)) + Math.random() * 120;
      e.spawn = null;
      this.wake(e);
      return;
    }
    if (e.tx === x && e.ty === y && e.ts === s && e.ta === a) return;
    e.tx = x; e.ty = y; e.ts = s; e.ta = a;
    if (mode === 'instant' || reduceMotion.matches || !e.vis) {
      e.x = x; e.y = y; e.s = s; e.a = a; e.vx = e.vy = 0; e.hold = 0;
      this.layers[e.where === 'pool' ? 'pool' : 'block'].valid = false; this.dirty = true;
      return;
    }
    if (mode === 'flow') {
      // tras un bloque, el resto del mempool avanza en ola hacia el hueco que ha quedado
      e.hold = now + 380 + 650 * Math.min(1, depth / Math.max(1, this.depthMax)) + Math.random() * 90;
    }
    this.wake(e);
  }

  spawnAt(e, kind, now, depth, wave = false) {
    e.x = e.tx; e.y = e.ty; e.vx = e.vy = 0;
    if (reduceMotion.matches || kind === 'instant' || !e.vis) { e.s = e.ts; e.a = e.ta; return; }
    if (kind === 'intro') {        // primera carga: ola desde el borde del bloque hacia fuera
      e.s = 0; e.a = e.ta;
      e.hold = now + 120 + 1100 * Math.min(1, depth / Math.max(1, this.depthMax)) + Math.random() * 140;
    } else if (kind === 'fresh') {
      // Recién llegada: aparece grande y encendida en el color claro de su fee, cae un poco y
      // se asienta en su hueco (muelle; las que pagan mucho rebotan) mientras el destello se
      // apaga; al tocar suelo, onda (y halo y chispas si va con prisa). Cuanto más paga, más
      // se nota; las baratas, discretas. Las que van a la cola llegan encendidas y se atenúan.
      // En ráfagas (quiet) la entrada se reduce a un parpadeo breve en su sitio.
      const k = this.heat(e.rate), q = e.quiet, gr = e.ta < 1;
      if (q) { e.s = e.ts * 1.4 + 1; e.a = gr ? 0.8 : 0.5; e.flash = 0.3 + 0.3 * k; e.fd = 2.2; }
      else {
        e.y = e.ty - (5 + 13 * k); e.vy = 30 + 110 * k;
        e.s = Math.max(e.ts * (1.7 + 0.8 * k), e.ts + 7); e.a = gr ? 1 : 0.35; e.z = k > 0.7 ? 0.45 : 0.75;
        e.flash = 0.55 + 0.45 * k; e.fd = 1.5 - 0.5 * k;
        this.addFx({ x: e.tx, y: e.ty, s: e.ts, t: now + 140 + 60 * (1 - k), col: e.col, glow: feeGlow(e.rate), k: gr ? Math.min(k, 0.3) : k, kind: 'in' });
      }
      e.fcol = feeGlow(e.rate);
    } else if (kind === 'promo') {
      // promocionada desde el mempool profundo: avanza desde el fondo de la cola hasta su sitio
      const P = this.poolRect, q = e.quiet || wave;
      if (this.vertical) e.y = Math.max(P.y + e.ts / 2, e.ty - P.h * (q ? 0.25 : 0.5)); else e.x = Math.max(P.x + e.ts / 2, e.tx - P.w * (q ? 0.25 : 0.5));
      e.s = e.ts; e.a = 0; e.z = 0.8;
      e.flash = q ? 0.45 : 0.8; e.fcol = feeGlow(e.rate);
      if (!q && this.fx.length < 400) this.addFx({ x: e.tx, y: e.ty, s: e.ts, t: now + 420, col: e.col, k: 0.5, kind: 'in' });
    } else { e.s = e.ts; e.a = 0; }   // 'fade'
  }

  // se deshace en fragmentos de su color que se dispersan y apagan
  dissolve(e) {
    if (this.dust.length > 2500) { this.fade(e); return; }
    const g = e.s > 9 ? 3 : 2, q = e.s / g;
    for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) {
      const ox = (i + 0.5) * q - e.s / 2, oy = (j + 0.5) * q - e.s / 2;
      const sp = 14 + Math.random() * 36, ang = Math.atan2(oy || 0.01, ox || 0.01) + (Math.random() - 0.5);
      this.dust.push({ x: e.x + ox, y: e.y + oy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 18, s: q, a: e.a,
        age: 0, life: 0.6 + Math.random() * 0.45, col: feeGlow(e.rate) });
    }
  }

  // ---------- bloque ----------
  // La maqueta de un bloque: sus txs ordenadas por fee (coinbase primero) y dónde cae cada una en
  // la rejilla (pos = [x, y, lado…] en celdas). No depende del tamaño de la pantalla ni del modo
  // de color, así que se calcula una vez por bloque y se guarda (la miniatura sale de ella).
  layout(txs) {
    const list = txs.map(t => ({ ...t, rate: t.rate ?? (t.vsize ? t.fee / t.vsize : 0) }));
    const ordered = [list[0], ...list.slice(1).sort((a, b) => b.rate - a.rate)];
    const n = ordered.length, sizes = new Uint8Array(n);
    for (let i = 0; i < n; i++) sizes[i] = cellsFor(ordered[i].vsize || 250);
    const { pos, rows } = pack(sizes, BLOCK_COLS, -1, true);
    return { ordered, pos, rows, ids: new Set(ordered.map(t => t.txid)),
      face: n > 1 ? [ordered[1 + Math.floor((n - 1) * 0.05)].rate, ordered[1 + Math.floor((n - 1) * 0.5)].rate] : null, fromPool: 0 };
  }

  // `layout`: la maqueta de este bloque si ya se tiene (de layout() o de un setBlock anterior):
  // con ella no se vuelve a ordenar ni a empaquetar.
  setBlock(meta, txs, { animate = false, first = false, layout = null } = {}) {
    const motion = !reduceMotion.matches;
    this.endFlight();
    this.old = this.block.ents.length ? { img: this.snapshot(), r: { ...this.blockRect }, t0: null, kind: animate && motion ? 'drop' : 'fade', id: this.block.meta?.id } : null;
    for (const e of this.block.ents) this.active.delete(e);
    this.landed.length = 0; this.reveal = null;

    const lay = layout || this.layout(txs);
    const { ordered, pos, rows } = lay;
    let fromPool = 0, killed = false;
    const ents = new Array(ordered.length);
    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i];
      let e = animate ? this.pool.get(t.txid) : null;
      if (e) {                                    // ya estaba en el mempool visible: volará al bloque
        this.pool.delete(t.txid);
        this.release(e);
        if (e.mov) { e.mov = false; this.layers.pool.valid = false; }
        e.fee = t.fee; e.vsize = t.vsize; e.value = t.value; e.rate = t.rate; e.col = feeCss(t.rate);
        e.fromPool = true; fromPool++;
      } else {
        // bloque que no se anima (arranque, historial, reintento): si alguna de sus txs seguía
        // dibujada en el mempool, ya está confirmada y se va de él
        const stale = animate || !this.pool.size ? null : this.pool.get(t.txid);
        if (stale) { this.kill(stale); killed = true; }
        e = this.makeEnt(t); e.fromPool = false;
      }
      e.where = 'block'; e.band = true; e.vis = true; e.hold = 0; e.ta = 1; e.spawn = null; e.vx = e.vy = 0; e.z = 1; e.fcol = '#fff'; e.fd = 1.6; e.quiet = false;
      e.cells = pos[3 * i + 2]; e.gx = pos[3 * i]; e.gy = pos[3 * i + 1];
      if (i === 0) { e.col = COINBASE; e.coinbase = true; }
      ents[i] = e;
    }
    this.block = { ents, rows, meta };
    // caras del cubo: con sus fees; un bloque sin más tx que la coinbase vuelve a las neutras
    this.faceRates = lay.face;
    this.faces = lay.face ? lay.face.map(feeCss) : ['#3a2306', '#24170a'];
    this.blockIds = lay.ids;
    if (this.pend.size) for (const id of lay.ids) this.pend.delete(id);
    if (animate) { this.needCompact = true; this.quietUntil = performance.now() + 6000; }
    if (this.hoverEnt && !this.isLive(this.hoverEnt)) this.hoverEnt = null;
    if (this.selEnt && !this.isLive(this.selEnt)) this.selEnt = null;
    if (this.ring && !this.isLive(this.ring.e)) this.ring = null;
    if (this.mark && !this.isLive(this.mark.e)) this.mark = null;      // la marca de una tx del bloque que se va
    const scale = this.cell + '|' + this.lanes + '|' + this.depthMax;
    this.computeRects();
    this.applyBlockTargets(!motion ? (this.old ? 'fade' : 'instant') : animate ? 'fly' : first ? 'build' : 'fade');
    // la escala del mempool sigue a la del bloque: solo se remaqueta si ha cambiado (un bloque con
    // más filas que columnas), si el bloque se ha llevado txs o si ha habido que retirar alguna
    if (animate || killed || scale !== this.cell + '|' + this.lanes + '|' + this.depthMax) this.poolDirty = true;
    if (animate) this.afterBlock = motion;
    this.dirty = true;
    lay.fromPool = fromPool;
    return lay;
  }

  isLive(e) { return e.where === 'pool' ? this.pool.get(e.id) === e : this.blockIds.has(e.id) && this.block.ents.includes(e); }

  applyBlockTargets(mode = 'instant') {
    const R = this.blockRect, c = this.bcell, ents = this.block.ents;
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
      } else {
        // 'fade' e 'instant': cada tx, ya en su sitio. El fundido de 'fade' se hace con la capa
        // entera (ver drawBlock): cuesta lo mismo con 500 txs que con 10 000
        e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 1; e.flash = 0;
      }
      if (e.fl) { end = Math.max(end, e.fl.d + e.fl.dur); this.active.add(e); }
    }
    this.flight = mode === 'fly' || mode === 'build' ? { t0: null, end, kind: mode } : null;
    this.reveal = mode === 'fade' ? { t0: null, sweep: reduceMotion.matches ? 0 : 260 } : null;
    this.landed.length = 0;
    this.layers.block.valid = false;
  }

  // Corta la coreografía en curso (llega otro bloque, cambia el tamaño): todo a su sitio.
  // Devuelve qué se estaba animando ('fly' | 'build') o null.
  endFlight() {
    if (!this.flight) return null;
    const kind = this.flight.kind;
    for (const e of this.block.ents) if (e.fl) { e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 1; e.vx = e.vy = 0; e.flash = 0; }
    this.flight = null;
    this.landed.length = 0;
    this.layers.block.valid = false;
    return kind;
  }

  setLoading(on) { this.loading = on; this.dirty = true; }

  // Lo que se ve del bloque ahora mismo, para despedirlo (se encoge hacia la cadena o se funde).
  // El lienzo se reutiliza; si la capa cacheada está al día se copia en vez de repintar cada tx.
  snapshot() {
    const R = this.blockRect, d = this.dpr, L = this.layers.block;
    const c = this.snap ||= document.createElement('canvas');
    const w = Math.ceil(R.w * d) + 2, h = Math.ceil(R.h * d) + 2;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.clearRect(0, 0, w, h);
    const ox = Math.round(R.x * d), oy = Math.round(R.y * d);
    if (L.valid && !this.landed.length && !this.blockMoving) this.drawBlock(x, performance.now(), L.ox - ox, L.oy - oy, false);
    else { x.translate(-ox, -oy); this.renderEnts(x, this.block.ents); }
    return c;
  }

  // ---------- bucle ----------
  frame(now) {
    requestAnimationFrame(this.loop);
    const raw = now - this.last, dt = Math.min(0.05, Math.max(0, raw / 1000));
    this.last = now;
    if (document.hidden) return;
    // cuánto está tardando de verdad cada fotograma (media móvil, sin contar parones): si el
    // equipo no llega, lo accesorio (estelas del vuelo) se aligera antes de perder fluidez
    if (raw > 0 && raw < 250) this.lag += (raw - this.lag) * 0.12;
    if (this.queue.length) this.flushQueue(now);
    if (this.pend.size) this.flushDrip(now);
    if (this.tombs.length && now > this.tombs[0].until) this.poolDirty = true;
    if (this.poolDirty && now - this.lastPack > 250) {
      this.lastPack = now;
      this.relayoutPool(this.afterBlock ? 'flow' : 'tween');
      this.afterBlock = false;
    }
    if (this.flight && this.flight.t0 == null) this.flight.t0 = now;   // empieza al primer frame visible

    let pm = 0, bm = 0;
    const fly = this.flyers, pmv = this.poolMovers, bmv = this.blockMovers; fly.length = 0; pmv.length = 0; bmv.length = 0;
    for (const e of this.active) {
      const had = e.fl;
      if (!this.step(e, dt, now)) {
        this.active.delete(e);
        if (e.mov) { e.mov = false; this.layers.pool.valid = false; }     // quieta: pasa a la capa cacheada
        continue;
      }
      if (e.where === 'pool') { pm++; pmv.push(e); }
      else {
        bm++;
        if (e.fl && !e.fl.mat) fly.push(e); else bmv.push(e);
        if (had && !e.fl) this.landed.push(e);                           // acaba de llegar: a la capa cacheada del bloque
      }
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
    if (this.dust.length) this.stepDust(dt);
    let fMoving = false;
    if (this.frontier && this.fEdge != null) {
      const d = this.frontier.edge - this.fEdge;
      if (Math.abs(d) > 0.15) { this.fEdge += d * (1 - Math.exp(-dt * 4)); fMoving = true; } else this.fEdge = this.frontier.edge;
    }
    if (this.fGlow > 0) this.fGlow = Math.max(0, this.fGlow - dt * 0.9);

    const busy = this.dirty || this.active.size || this.fading.length || this.fx.length || this.old || this.flight
      || this.pulse > 0 || this.shine || this.ring || this.loading || this.wave || this.sparks.length || this.dust.length
      || fMoving || this.fGlow > 0 || this.mark || this.ghostEnt || this.reveal || this.landed.length;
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
      if (p >= 1) { e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 1; e.vx = e.vy = 0; e.flash = f.mat ? 0.55 : 0.9; }
      return true;
    }
    if (e.hold > now) return true;
    // muelle amortiguado: arranca suave, frena suave y, si cambia el destino a mitad de
    // camino, sigue con su velocidad (sin tirones). z < 1 = un pequeño rebote al llegar
    const w = 12, z = e.z, n = dt > 0.02 ? 2 : 1, h = dt / n;
    for (let i = 0; i < n; i++) {
      e.vx += (w * w * (e.tx - e.x) - 2 * z * w * e.vx) * h; e.x += e.vx * h;
      e.vy += (w * w * (e.ty - e.y) - 2 * z * w * e.vy) * h; e.y += e.vy * h;
    }
    const k = 1 - Math.exp(-dt * 10), ka = 1 - Math.exp(-dt * 7);
    e.s += (e.ts - e.s) * k; e.a += (e.ta - e.a) * ka;
    if (e.flash > 0) e.flash = Math.max(0, e.flash - dt * e.fd);
    if (Math.abs(e.tx - e.x) < 0.05 && Math.abs(e.ty - e.y) < 0.05 && Math.abs(e.vx) < 0.6 && Math.abs(e.vy) < 0.6
        && Math.abs(e.ts - e.s) < 0.04 && Math.abs(e.ta - e.a) < 0.01 && e.flash === 0) {
      e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = e.ta; e.vx = e.vy = 0; e.z = 1; e.hold = 0;
      return false;
    }
    return true;
  }

  // ---------- dibujo ----------
  // Pinta cuadrados en píxeles físicos (bordes nítidos en HiDPI). Como van ordenados por
  // fee, fillStyle apenas cambia; los destellos blancos se pintan al final.
  // skipFlying: true = sin las que vuelan desde el mempool; 2 = sin ninguna que aún no haya
  // llegado (tampoco las que se «imprimen»). flat = sin destello (para la capa cacheada).
  renderEnts(c, arr, only, skipFlying, skipMoving, flat) {
    const d = this.dpr, B = this.band;
    let col = null, alpha = -1, flashes = null, bevels = null;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if ((only && e.where !== only) || !e.vis || e.dead || e.a < 0.02 || e.s < 0.3 || (skipFlying && e.fl && (skipFlying === 2 || !e.fl.mat))
          || (skipMoving && e.mov)) continue;
      const off = B && !(e.rate >= B.lo && e.rate < B.hi);      // fuera del tramo resaltado: atenuada
      const a = off ? Math.min(1, e.a) * 0.13 : Math.min(1, e.a);
      if (a !== alpha) c.globalAlpha = alpha = a;
      if (e.col !== col) c.fillStyle = col = e.col;
      const h = e.s / 2, x0 = Math.round((e.x - h) * d), y0 = Math.round((e.y - h) * d);
      const w = Math.round((e.x + h) * d) - x0, g = e.s * d > 3.6 ? 1 : 0;
      c.fillRect(x0, y0, Math.max(1, w - g), Math.max(1, w - g));
      if (w >= 12 && !off) (bevels ||= []).push(x0, y0, w - g);
      if (e.flash > 0.02 && !flat) (flashes ||= []).push(e);
    }
    if (bevels) {                       // canto superior iluminado en los cuadrados grandes
      c.globalAlpha = 0.22; c.fillStyle = '#fff';
      for (let i = 0; i < bevels.length; i += 3) { const b = Math.max(1, bevels[i + 2] >> 4); c.fillRect(bevels[i], bevels[i + 1], bevels[i + 2], b); c.fillRect(bevels[i], bevels[i + 1], b, bevels[i + 2]); }
      c.globalAlpha = 0.25; c.fillStyle = '#000';
      for (let i = 0; i < bevels.length; i += 3) { const b = Math.max(1, bevels[i + 2] >> 4); c.fillRect(bevels[i], bevels[i + 1] + bevels[i + 2] - b, bevels[i + 2], b); c.fillRect(bevels[i] + bevels[i + 2] - b, bevels[i + 1], b, bevels[i + 2]); }
    }
    if (flashes) {
      let fc = null;
      for (const e of flashes) {
        if (e.fcol !== fc) c.fillStyle = fc = e.fcol || '#fff';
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

    const clipPool = x => { x.save(); x.beginPath(); x.rect(Math.floor(P.x * d) - 1, Math.floor(P.y * d) - 1, Math.ceil(P.w * d) + 2, Math.ceil(P.h * d) + 2); x.clip(); };
    this.withLayer(this.layers.pool, true, x => { clipPool(x); this.renderEnts(x, this.poolArr, 'pool', false, true); x.restore(); });
    if (this.poolMovers.length || this.fading.length || this.dust.length) {
      clipPool(c);
      if (this.fading.length) this.renderEnts(c, this.fading);
      if (this.poolMovers.length) this.renderEnts(c, this.poolMovers, 'pool');
      if (this.dust.length) { c.setTransform(d, 0, 0, d, 0, 0); this.drawDust(c); c.setTransform(1, 0, 0, 1, 0, 0); }
      c.restore();
    }

    c.setTransform(d, 0, 0, d, 0, 0);
    this.drawFrontier(c);
    if (this.old) this.drawOld(c, now);
    c.setTransform(1, 0, 0, 1, 0, 0);
    // El bloque: la capa cacheada guarda las txs que ya están en su sitio; las que aterrizan se
    // le suman una a una (sin repintar las demás) y encima solo se pinta lo que se mueve.
    const B = this.layers.block;
    if (!B.valid) {
      B.ctx.setTransform(1, 0, 0, 1, 0, 0);
      B.ctx.clearRect(0, 0, B.c.width, B.c.height);
      B.ctx.translate(-B.ox, -B.oy);
      this.renderEnts(B.ctx, this.block.ents, null, 2);
      B.valid = true; this.landed.length = 0;
    } else if (this.landed.length) {
      B.ctx.setTransform(1, 0, 0, 1, -B.ox, -B.oy);
      this.renderEnts(B.ctx, this.landed, 'block', 2, false, true);
      this.landed.length = 0;
    }
    this.drawBlock(c, now, B.ox, B.oy, true);
    if (this.blockMovers.length) this.renderEnts(c, this.blockMovers, 'block');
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
    if (!F || this.flight || this.fEdge == null) return;
    // la frontera se desliza hacia su nueva posición y brilla un momento cuando cambia la plantilla
    const P = this.poolRect, edge = this.fEdge, e = Math.round(edge) + 0.5, gl = this.fGlow;
    const g = F.v ? c.createLinearGradient(P.x, 0, P.x + P.w, 0) : c.createLinearGradient(0, P.y, 0, P.y + P.h);
    g.addColorStop(0, `rgba(247,147,26,${0.15 + 0.3 * gl})`); g.addColorStop(0.5, `rgba(255,${170 + 60 * gl | 0},${60 + 120 * gl | 0},${0.85 + 0.15 * gl})`); g.addColorStop(1, `rgba(247,147,26,${0.15 + 0.3 * gl})`);
    if (gl > 0.02) { c.save(); c.shadowColor = '#f7931a'; c.shadowBlur = 14 * gl; }
    c.strokeStyle = g; c.lineWidth = 1.5 + 1.5 * gl; c.setLineDash([4, 4]); c.lineDashOffset = -gl * 16;
    c.beginPath();
    if (F.v) { c.moveTo(P.x, e); c.lineTo(P.x + P.w, e); } else { c.moveTo(e, P.y - 4); c.lineTo(e, P.y + P.h + 4); }
    c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
    if (gl > 0.02) c.restore();
    c.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    c.textBaseline = 'middle';
    if (!F.v) {           // etiquetas en el margen inferior, a ambos lados de la frontera
      const y = P.y + P.h + 9;
      c.textAlign = 'left'; c.fillStyle = '#f5a84a'; c.fillText('PRÓXIMO BLOQUE ▸', edge + 6, y);
      if (edge - P.x > 90 && this.stats.out) { c.textAlign = 'right'; c.fillStyle = '#6b7491'; c.fillText('◂ EN ESPERA', edge - 6, y); }
    } else {
      const x = P.x + P.w - 4;
      c.textAlign = 'right';
      const pill = (txt, y, fg) => {
        const w = c.measureText(txt).width + 10;
        c.fillStyle = 'rgba(8,10,16,0.85)'; c.fillRect(x - w + 5, y - 7, w, 14);
        c.fillStyle = fg; c.fillText(txt, x, y);
      };
      if (edge + 10 < P.y + P.h) pill('PRÓXIMO BLOQUE ▾', edge + 10, '#f5a84a');
      if (edge - 10 > P.y && this.stats.out) pill('▴ EN ESPERA', edge - 10, '#8a93ad');
    }
    c.textAlign = 'start';
  }

  // El bloque anterior se encoge y cae hacia el historial (o se funde si no hay animación).
  // Pinta la capa del bloque en (ox, oy) píxeles físicos. Si el bloque acaba de cambiar entra
  // fundiéndose de arriba abajo, por franjas: unas pocas copias de la capa por fotograma, haya
  // las txs que haya. advance = false: solo copiar el estado actual (para la instantánea).
  drawBlock(c, now, ox, oy, advance) {
    const L = this.layers.block, rv = this.reveal;
    if (!rv) { c.drawImage(L.c, ox, oy); return; }
    if (rv.t0 == null) { if (!advance) return; rv.t0 = now; }
    const t = now - rv.t0, FADE = 300, N = rv.sweep ? 24 : 1, H = L.c.height, W = L.c.width;
    if (t >= rv.sweep + FADE) { if (advance) this.reveal = null; c.drawImage(L.c, ox, oy); return; }
    for (let k = 0; k < N; k++) {
      const a = Math.min(1, Math.max(0, (t - rv.sweep * (k / N)) / FADE));
      if (a <= 0) break;
      const y0 = Math.round(k * H / N), y1 = Math.round((k + 1) * H / N);
      c.globalAlpha = a * (2 - a);                    // sale deprisa y frena al llegar
      c.drawImage(L.c, 0, y0, W, y1 - y0, ox, oy + y0, W, y1 - y0);
    }
    c.globalAlpha = 1;
  }

  drawOld(c, now) {
    const o = this.old;
    if (o.t0 == null) o.t0 = now;
    const dur = o.kind === 'drop' ? 950 : 260, p = Math.min(1, (now - o.t0) / dur);
    if (p >= 1) { this.old = null; return; }
    let r = o.r, a = 1 - p;
    if (o.kind === 'drop') {
      // a dónde va (su tarjeta en la cadena) se mide de vez en cuando, no en cada fotograma: medir obliga a maquetar
      if (!o.T || now - o.Tt > 120) { o.T = this.historyTarget?.(o.id) || { x: o.r.x + o.r.w * 0.35, y: this.H + 30, w: o.r.w * 0.2, h: o.r.h * 0.2 }; o.Tt = now; }
      const T = o.T;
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
    // estelas: tres pasadas en modo aditivo… si el equipo va holgado (≈ 60 fps); si no, una o ninguna
    const passes = this.lag > 27 ? 0 : this.lag > 21 ? 1 : TRAIL.length;
    c.globalCompositeOperation = 'lighter';
    for (let p = 0; p < passes; p++) {
      const [lag, alpha, sc] = TRAIL[p];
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
    const p = Math.max(0, (now - this.shine) / 900), R = this.blockRect;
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

  // Ondas: 'in' al aterrizar o entrar en la plantilla (más amplia e intensa cuanto más
  // paga; las urgentes sueltan chispas de su color), 'out' se encoge al salir de ella.
  drawFx(c, now) {
    const P = this.poolRect;
    c.save();
    c.beginPath(); c.rect(P.x - 8, P.y - 8, P.w + 16, P.h + 16); c.clip();
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      if (now < f.t) continue;
      const out = f.kind === 'out', k = (now - f.t) / (out ? 520 : 420 + 380 * f.k);
      if (k >= 1) { this.fx.splice(i, 1); continue; }
      if (!f.fired) { f.fired = true; if (f.k > 0.8) this.burstAt(f.x, f.y, f.glow || f.col, 8 + Math.round(8 * (f.k - 0.8) / 0.2)); }
      if (!out && f.glow && f.k > 0.5 && k < 0.7) {         // halo al aterrizar (las que pagan bien)
        const g = 1 - k / 0.7, R = f.s / 2 + 5 + 16 * f.k;
        const rg = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, R);
        rg.addColorStop(0, f.glow); rg.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 0.5 * g * g * f.k; c.fillStyle = rg;
        c.fillRect(f.x - R, f.y - R, 2 * R, 2 * R);
        c.globalCompositeOperation = 'source-over';
      }
      const r = out ? f.s / 2 + 1 + 9 * (1 - easeOut(k)) : f.s / 2 + 1.5 + easeOut(k) * (3 + 14 * f.k);
      c.globalAlpha = (1 - k) ** 1.5 * (out ? 0.55 : 0.3 + 0.6 * f.k);
      c.lineWidth = out ? 1 : 1 + 1.5 * f.k;
      c.strokeStyle = f.col;
      c.strokeRect(f.x - r, f.y - r, 2 * r, 2 * r);
    }
    c.restore();
    c.globalAlpha = 1;
  }

  burstAt(x, y, col, n) {
    if (reduceMotion.matches || this.sparks.length > 600) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 50 + Math.random() * 110;
      this.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.4 + Math.random() * 0.4, age: 0, s: 1 + Math.random() * 1.8, col });
    }
  }

  stepDust(dt) {
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const p = this.dust[i];
      p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 2; p.vy *= 1 - dt * 2;
      if (p.age >= p.life) this.dust.splice(i, 1);
    }
  }

  drawDust(c) {
    let col = null;
    c.globalCompositeOperation = 'lighter';
    for (const p of this.dust) {
      const k = p.age / p.life, s = p.s * (1 - 0.65 * k);
      c.globalAlpha = p.a * 0.9 * (1 - k) ** 1.4;
      if (p.col !== col) c.fillStyle = col = p.col;
      c.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    c.globalCompositeOperation = 'source-over';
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
    const g = this.ghostEnt;
    if (g && g.vis && !g.dead && g.a > 0.05) {           // la fantasma: borde discontinuo que camina y su rótulo
      const r = Math.max(g.s, 5) / 2 + 4, txt = 'TU TX';
      c.save();
      c.lineWidth = 3.5; c.strokeStyle = 'rgba(0,0,0,0.75)'; c.strokeRect(g.x - r, g.y - r, 2 * r, 2 * r);
      c.setLineDash([4, 3]); if (!reduceMotion.matches) c.lineDashOffset = -(now / 70) % 7;
      c.lineWidth = 1.5; c.strokeStyle = '#ffffff'; c.shadowColor = '#fff'; c.shadowBlur = 8;
      c.strokeRect(g.x - r, g.y - r, 2 * r, 2 * r);
      c.setLineDash([]); c.shadowBlur = 0;
      c.font = '800 9px ui-sans-serif, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const w = c.measureText(txt).width + 10, h = 15, P = this.poolRect;
      const lx = Math.max(w / 2 + 2, Math.min(this.W - w / 2 - 2, g.x)), up = g.y - r - h - 3 > (P ? P.y - 6 : 0), ly = up ? g.y - r - h / 2 - 4 : g.y + r + h / 2 + 4;
      c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(lx - w / 2 - 1, ly - h / 2 - 1, w + 2, h + 2);
      c.fillStyle = '#ffffff'; c.fillRect(lx - w / 2, ly - h / 2, w, h);
      c.fillStyle = '#0a0a0b'; c.fillText(txt, lx, ly + 0.5);
      c.restore();
    }
    const m = this.mark?.e;
    if (m && m.vis && !m.dead && m.a > 0.05) {           // esquinas blancas y halo naranja que respira
      const k = 0.5 + 0.5 * Math.sin((now - this.mark.t) / 380), r = Math.max(m.s, 4) / 2 + 5 + 1.5 * k, L = Math.max(4, Math.min(10, r * 0.55));
      c.save();
      c.shadowColor = '#f7931a'; c.shadowBlur = 10 + 12 * k;
      c.strokeStyle = `rgba(247,147,26,${0.45 + 0.35 * k})`; c.lineWidth = 1.5;
      c.strokeRect(m.x - r, m.y - r, 2 * r, 2 * r);
      c.shadowBlur = 0; c.lineCap = 'square';
      for (const [w, col] of [[4, 'rgba(0,0,0,0.75)'], [2, '#ffffff']]) {
        c.strokeStyle = col; c.lineWidth = w;
        c.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          c.moveTo(m.x + sx * r, m.y + sy * (r - L)); c.lineTo(m.x + sx * r, m.y + sy * r); c.lineTo(m.x + sx * (r - L), m.y + sy * r);
        }
        c.stroke();
      }
      c.restore();
    }
    if (this.selEnt && this.selEnt !== this.hoverEnt && this.selEnt !== m) box(this.selEnt, 3, '#ffffff', 1.5);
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
    const p = Math.max(0, (now - this.wave) / 1100), S = this.box;   // el reloj del frame puede ir un pelo por detrás del arranque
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
    for (const e of this.poolArr) if (e.where === 'pool' && e.vis && !e.dead) { test(e); if (bd < 0) return best; }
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

  // Busca una tx en lo que hay dibujado. attention: la señala con un anillo que late unos segundos.
  find(id, attention = true) {
    const e = this.pool.get(id) || this.block.ents.find(x => x.id === id);
    if (!e) return null;
    if (e.where === 'pool' && !e.vis) return { hidden: true, e };
    if (attention) { this.ring = { e, t: performance.now() }; e.flash = 1; this.wake(e); }
    return { e };
  }

  // Tramo de fee resaltado desde la leyenda ({lo, hi} en sat/vB, o null): el resto se atenúa.
  setBand(b) { this.band = b; this.layers.pool.valid = this.layers.block.valid = false; this.dirty = true; }
  bandStats(lo, hi) {
    let n = 0, vs = 0;
    for (const e of this.pool.values()) if (!e.dead && e.vis && !e.ghost && e.where === 'pool' && e.rate >= lo && e.rate < hi) { n++; vs += e.vsize || 0; }
    return { n, vs };
  }

  // Tx fantasma (asesor de fee): un cuadrado que no existe en el servidor, puesto donde caería
  // una tx con ese fee y tamaño. Cae como una llegada más, lleva su rótulo, no cuenta en las
  // cifras y la plantilla del servidor no la toca. t = { rate, vsize, band } o null (quitarla).
  setGhost(t) {
    const old = this.ghostEnt;
    this.ghostEnt = null;
    if (old && !old.dead && this.pool.get(old.id) === old) this.kill(old);
    this.dirty = true;
    if (!t) return null;
    const e = this.spawn({ txid: 'fantasma-' + (++this.ghostN), fee: Math.ceil(t.rate * t.vsize), vsize: t.vsize, value: null, rate: t.rate }, t.band, 'fresh', false, false);
    e.ghost = true;
    return (this.ghostEnt = e);
  }

  // Tx destacada mientras su detalle está abierto: un marcador que la sigue allá donde vaya.
  focus(e) { this.mark = e ? { e, t: performance.now() } : null; this.dirty = true; }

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
