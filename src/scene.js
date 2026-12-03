import { feeColor, rgb } from './color.js';
import { pack, cellsFor, BLOCK_COLS } from './pack.js';

const PAD = 16, GAP = 36, POOL_MAX = 5000;

export class Scene {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.pool = new Map();     // txid -> ent (sin confirmar)
    this.block = { ents: [], rows: BLOCK_COLS, meta: null };
    this.dying = [];
    this.pulse = 0;
    this.ring = null;          // { ent, t } resalte de búsqueda
    this.poolDirty = false;
    this.lastPack = 0;
    this.last = performance.now();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    requestAnimationFrame(t => this.frame(t));
  }

  // ---------- geometría ----------
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = this.cv.getBoundingClientRect();
    this.W = r.width; this.H = r.height;
    this.cv.width = Math.round(r.width * dpr);
    this.cv.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.computeRects();
    this.applyBlockTargets();
    this.poolDirty = true;
  }

  computeRects() {
    const { W, H } = this;
    const vertical = W < H * 0.9;           // móvil / pantalla vertical
    const rows = this.block.rows;
    let bw, bh;
    if (vertical) { bw = W - 2 * PAD; bh = Math.min(bw * rows / BLOCK_COLS, H * 0.5); }
    else { bw = Math.min(W * 0.45, (H - 2 * PAD - 14) * BLOCK_COLS / rows); bh = H - 2 * PAD - 14; }
    this.cell = Math.max(2, Math.min(bw / BLOCK_COLS, bh / rows));
    const blockW = this.cell * BLOCK_COLS, blockH = this.cell * rows;
    this.blockRect = { x: vertical ? (W - blockW) / 2 : W - PAD - blockW, y: PAD + 14, w: blockW, h: blockH };
    if (vertical) {
      const y = this.blockRect.y + blockH + GAP + 14;
      this.poolRect = { x: PAD, y, w: W - 2 * PAD, h: H - y - PAD };
    } else {
      this.poolRect = { x: PAD, y: PAD + 14, w: this.blockRect.x - GAP - PAD, h: H - 2 * PAD - 14 };
    }
    this.poolCell = Math.max(7, this.cell * 1.6);       // el mempool usa una escala más legible
    this.poolCols = Math.max(4, Math.floor(this.poolRect.w / this.poolCell));
  }

  // ---------- mempool ----------
  makeEnt(tx) {
    const rate = tx.rate ?? (tx.vsize ? tx.fee / tx.vsize : 0);
    return {
      id: tx.txid, fee: tx.fee, vsize: tx.vsize, value: tx.value, rate,
      cells: cellsFor(tx.vsize || 140), col: rgb(feeColor(rate)),
      x: 0, y: 0, s: 0, tx: 0, ty: 0, ts: 0, a: 0, ta: 1, flash: 0, born: performance.now(),
    };
  }

  addTx(tx) {
    if (this.pool.has(tx.txid)) return;
    const e = this.makeEnt(tx);
    const R = this.poolRect;
    e.x = R.x + R.w * (0.2 + 0.7 * Math.random());
    e.y = R.y - 40 - Math.random() * 60;
    e.s = 0; e.flash = 1;
    this.pool.set(e.id, e);
    if (this.pool.size > POOL_MAX) this.evict();
    this.poolDirty = true;
  }

  evict() {
    const arr = [...this.pool.values()].sort((a, b) => a.rate - b.rate || a.born - b.born);
    for (let i = 0; i < arr.length - POOL_MAX; i++) this.pool.delete(arr[i].id);
  }

  relayoutPool() {
    this.poolDirty = false;
    const R = this.poolRect, cell = this.poolCell;
    const arr = [...this.pool.values()].sort((a, b) => b.rate - a.rate || a.born - b.born);
    const { pos } = pack(arr.map(e => e.cells), this.poolCols);
    arr.forEach((e, i) => {
      const [cx, cy, s] = pos[i];
      e.tx = R.x + R.w - (cx + s) * cell;     // el fee más alto queda pegado al bloque
      e.ty = R.y + cy * cell;
      e.ts = s * cell;
      e.ta = e.ty + e.ts <= R.y + R.h ? 1 : 0;
    });
  }

  // ---------- bloque ----------
  setBlock(meta, txs, animate) {
    // el bloque anterior se desvanece
    for (const e of this.block.ents) { e.ta = 0; }
    if (animate) this.dying.push(...this.block.ents);

    const list = txs.map(t => ({ ...t, rate: t.rate ?? (t.vsize ? t.fee / t.vsize : 0) }));
    const ordered = [list[0], ...list.slice(1).sort((a, b) => b.rate - a.rate)]; // coinbase primero
    const { pos, rows } = pack(ordered.map(t => cellsFor(t.vsize || 250)), BLOCK_COLS);

    const ents = ordered.map((t, i) => {
      let e = animate ? this.pool.get(t.txid) : null;
      if (e) {                                   // ya la habíamos visto en el mempool: vuela al bloque
        this.pool.delete(t.txid);
        e.rate = t.rate; e.fee = t.fee; e.vsize = t.vsize; e.value = t.value;
        e.confirmed = true; e.flash = 1; e.a = 1;
      } else {
        e = this.makeEnt(t);
        e.a = animate ? 0 : 1;
      }
      e.cells = pos[i][2];
      e.fresh = !e.confirmed && !animate;        // se coloca directamente, sin animar
      if (i === 0) e.col = '#ffffff';
      e.cx = pos[i][0]; e.cy = pos[i][1];
      return e;
    });

    this.block = { ents, rows, meta };
    if (animate) this.pulse = 1;
    this.computeRects();
    this.applyBlockTargets();
    this.poolDirty = true;
    return { pos, rows, ordered };
  }

  applyBlockTargets() {
    const R = this.blockRect, cell = this.cell;
    for (const e of this.block.ents) {
      e.tx = R.x + e.cx * cell; e.ty = R.y + e.cy * cell; e.ts = e.cells * cell; e.ta = 1;
      if (e.fresh || (e.s === 0 && !e.confirmed)) { e.x = e.tx; e.y = e.ty; e.s = e.fresh ? e.ts : 0; e.fresh = false; }
    }
  }

  // ---------- bucle ----------
  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.poolDirty && now - this.lastPack > 200) { this.lastPack = now; this.relayoutPool(); }
    const k = 1 - Math.exp(-dt * 9), ka = 1 - Math.exp(-dt * 5);
    const step = e => {
      e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; e.s += (e.ts - e.s) * k;
      e.a += (e.ta - e.a) * ka; e.flash = Math.max(0, e.flash - dt * 1.6);
    };
    this.pulse = Math.max(0, this.pulse - dt * 0.6);
    if (this.ring && (this.ring.t -= dt) < 0) this.ring = null;
    this.pool.forEach(step);
    this.block.ents.forEach(step);
    this.dying.forEach(step);
    this.dying = this.dying.filter(e => e.a > 0.02);
    this.draw();
    requestAnimationFrame(t => this.frame(t));
  }

  drawEnt(e) {
    if (e.a < 0.02 || e.s < 0.6) return;
    const ctx = this.ctx, g = e.s > 4 ? 1 : 0.5;
    ctx.globalAlpha = e.a;
    ctx.fillStyle = e.col;
    ctx.fillRect(e.x + g / 2, e.y + g / 2, e.s - g, e.s - g);
    if (e.flash > 0.02) {
      ctx.globalAlpha = e.flash * e.a;
      ctx.fillStyle = '#fff';
      ctx.fillRect(e.x, e.y, e.s, e.s);
    }
  }

  draw() {
    const ctx = this.ctx, B = this.blockRect, P = this.poolRect;
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.globalAlpha = 1;

    // marco del mempool (punteado) y del bloque (con pulso al minarse)
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#2a3042';
    ctx.save(); ctx.beginPath(); ctx.rect(P.x, P.y, P.w, P.h); ctx.clip();
    ctx.setLineDash([3, 5]); ctx.strokeRect(P.x + 0.5, P.y + 0.5, P.w - 1, P.h - 1); ctx.setLineDash([]);
    this.pool.forEach(e => this.drawEnt(e));
    ctx.restore();

    if (this.pulse > 0.01) {
      ctx.save();
      ctx.shadowColor = '#f7931a'; ctx.shadowBlur = 40 * this.pulse;
      ctx.strokeStyle = `rgba(247,147,26,${this.pulse})`; ctx.lineWidth = 2;
      ctx.strokeRect(B.x - 1, B.y - 1, B.w + 2, B.h + 2);
      ctx.restore();
    }
    ctx.strokeStyle = this.pulse > 0.01 ? '#f7931a' : '#2a3042';
    ctx.strokeRect(B.x - 0.5, B.y - 0.5, B.w + 1, B.h + 1);

    this.dying.forEach(e => this.drawEnt(e));
    this.block.ents.forEach(e => this.drawEnt(e));

    // resalte de la tx buscada
    if (this.ring) {
      const e = this.ring.ent, k = 0.5 + 0.5 * Math.sin(performance.now() / 120);
      ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 12 + 12 * k;
      const r = Math.max(6, e.s) + 8 + 4 * k;
      ctx.strokeRect(e.x + e.s / 2 - r / 2, e.y + e.s / 2 - r / 2, r, r);
      ctx.shadowBlur = 0;
    }

    // etiquetas y estados vacíos
    ctx.globalAlpha = 1; ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#9aa3ba'; ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText('SIN CONFIRMAR', P.x, P.y - 5);
    const w1 = ctx.measureText('SIN CONFIRMAR  ').width;
    ctx.fillStyle = '#5d6580'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`${this.pool.size.toLocaleString('es')} vistas en esta sesión`, P.x + w1, P.y - 5);
    const m = this.block.meta;
    ctx.fillStyle = '#f7931a'; ctx.font = '600 11px system-ui, sans-serif';
    const t1 = m ? `BLOQUE ${m.height.toLocaleString('es')}` : 'BLOQUE';
    ctx.fillText(t1, B.x, B.y - 5);
    if (m) { ctx.fillStyle = '#5d6580'; ctx.font = '11px system-ui, sans-serif'; ctx.fillText(`${this.block.ents.length.toLocaleString('es')} txs`, B.x + ctx.measureText(t1 + '  ').width, B.y - 5); }

    ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillStyle = '#4b536b'; ctx.font = '13px system-ui, sans-serif';
    if (!this.pool.size) ctx.fillText('Esperando transacciones nuevas…', P.x + P.w / 2, P.y + Math.min(P.h / 2, 120));
    if (!this.block.ents.length) ctx.fillText('Cargando bloque…', B.x + B.w / 2, B.y + B.h / 2);
    ctx.textAlign = 'start';
  }

  find(id) {
    const e = this.pool.get(id) || this.block.ents.find(x => x.id === id);
    if (e) { this.ring = { ent: e, t: 4 }; e.flash = 1; }
    return !!e;
  }

  // ---------- interacción ----------
  hit(x, y) {
    const test = arr => {
      for (let i = arr.length - 1; i >= 0; i--) {
        const e = arr[i];
        if (e.a > 0.5 && x >= e.x && x <= e.x + e.s && y >= e.y && y <= e.y + e.s) return e;
      }
    };
    return test(this.block.ents) || test([...this.pool.values()]);
  }
}
