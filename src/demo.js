// Fuente simulada (?demo=1, &every=N segundos entre bloques): imita los eventos de
// MempoolSource para probar la visualización sin red. Todo lo que emite es inventado.
import { Emitter } from './api.js';

const BLOCK_VB = 999_000;
const POOLS = ['Foundry USA', 'AntPool', 'ViaBTC', 'F2Pool', 'SpiderPool', 'MARA Pool', 'Luxor', 'SECPOOL'];

function gauss() { return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()); }
const randId = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))] ?? 1;

export class DemoSource extends Emitter {
  explorer = 'https://mempool.space';
  demo = true;
  height = 900_000;
  pending = new Map();
  template = new Set();
  // segundos entre bloques: ?every=N (4 a 3600; cualquier otra cosa, 20)
  pressure=Number(new URLSearchParams(location.search).get('pressure')??2);
  get backlog() { return [0,5,21,51][this.pressure]??21; }
  setPressure(n) {
    if (!Number.isInteger(n) || n<0 || n>3 || !this.mem) return;
    this.pressure=n;
    this.emitTemplate();
    this.histogram();
  }
  blockEvery = (n => (n >= 4 ? Math.min(n, 3600) : n > 0 ? 4 : 20))(+new URLSearchParams(location.search).get('every')) * 1000;
  mined = new Map();     // hash → txs del bloque (para fetchBlockSummary)
  changed = []; cut = 1;

  tx(ageSec = 0) {
    const r = Math.random();
    const vsize = Math.round(r < 0.72 ? 110 + Math.random() * 140 : r < 0.93 ? 250 + Math.random() * 450
      : r < 0.993 ? 700 + Math.random() * 2300 : 3000 + Math.random() * 25000);
    const rate = Math.min(400, Math.max(0.1, Math.exp(Math.log(2.2) + gauss() * 1.25)));
    return { txid: randId(), vsize, fee: Math.round(vsize * rate), rate, value: Math.round(Math.random() ** 3 * 2e9),
             time: Math.floor(Date.now() / 1000 - ageSec),
             flags: (r<.32 ? 16384 : r<.84 ? 4096 : 1024) + (Math.random() < 0.3 ? 1 : 0) + (Math.random() < 0.04 ? 131072 : 0) + (Math.random() < 0.05 ? 16777216 : 0) };      // marcas simuladas (RBF, CPFP, OP_RETURN), con la forma de las del servidor
  }

  meta(height, txs, ts) {
    const rates = txs.map(t => t.rate).sort((a, b) => a - b);
    const vsize = txs.reduce((s, t) => s + t.vsize, 0);
    return { id: 'demo' + height + '-' + Math.random().toString(36).slice(2, 8), height, timestamp: ts, tx_count: txs.length + 1,
             size: Math.round(vsize * 1.6), weight: Math.round(vsize * 4),
             extras: { medianFee: pct(rates, 0.5), feeRange: [0, .1, .25, .5, .75, .9, 1].map(p => pct(rates, p)),
                       pool: { name: POOLS[height % POOLS.length] } } };
  }

  // Contenido estimado del próximo bloque: lo más caro que quepa en ~1 MvB.
  computeTemplate() {
    const sorted = [...this.pending.values()].sort((a, b) => b.rate - a.rate);
    const next = new Set(); let used = 0;
    for (const t of sorted) { if (used + t.vsize > BLOCK_VB) continue; used += t.vsize; next.add(t.txid); if (used > BLOCK_VB - 120) break; }
    return { next, sorted };
  }

  emitTemplate(full = false) {
    const { next, sorted } = this.computeTemplate();
    if (full) {
      this.emit('sample', [...this.pending.values()].filter(t => !next.has(t.txid)).slice(0,180));
      this.emit('projection', { full: [...next].map(id => this.pending.get(id)) });
    }
    else {
      const added = [...next].filter(id => !this.template.has(id)).map(id => this.pending.get(id));
      const removed = [...this.template].filter(id => !next.has(id));
      const changed = this.changed.filter(c => next.has(c.txid) && this.template.has(c.txid));
      if (added.length || removed.length || changed.length) this.emit('projection', { added, removed, changed });
    }
    this.changed = [];
    this.template = next;
    let cut = Infinity; for (const id of next) cut = Math.min(cut, this.pending.get(id).rate);
    this.cut = isFinite(cut) ? cut : 1;
    // próximos bloques (+1, +2, +3) calculados sobre el mempool simulado
    const blocks = []; let cur = [], used = 0;
    for (const t of sorted) {
      if (used + t.vsize > BLOCK_VB) { blocks.push(cur); cur = []; used = 0; if (blocks.length === 3) break; }
      cur.push(t); used += t.vsize;
    }
    if (cur.length && blocks.length < 3) blocks.push(cur);
    this.emit('projected', blocks.map(b => {
      const r = b.map(t => t.rate).sort((x, y) => x - y);
      return { blockVSize: b.reduce((s, t) => s + t.vsize, 0), nTx: b.length, medianFee: pct(r, 0.5),
               feeRange: [0, .1, .25, .5, .75, .9, 1].map(p => pct(r, p)) };
    }));
    const vs = sorted.reduce((s, t) => s + t.vsize, 0);
    this.mem = { count: Math.round(31_000*this.backlog/21) + this.pending.size, vsize: this.backlog*1e6 + vs };
    this.emit('mempool', this.mem);
    // como mempool.space: la mediana de los bloques +1, +2 y +3, y un suelo para quien no tiene prisa
    const med = (b, p = 0.5) => Math.max(0.1, pct(b?.map(t => t.rate).sort((x, y) => x - y) || [], p) || 0);
    this.emit('fees', { fastestFee: med(blocks[0]), halfHourFee: med(blocks[1]), hourFee: med(blocks[2]), economyFee: med(blocks[2], 0), minimumFee: 0.1 });
  }

  // El mempool "profundo" simulado: se rellena para que siempre haya ~2,6 MvB esperando.
  refill() {
    let vs = 0; for (const t of this.pending.values()) vs += t.vsize;
    while (vs < 2.6e6) { const t = this.tx(60 + Math.random() ** 3 * 30000); this.pending.set(t.txid, t); vs += t.vsize; }
  }

  // estimación del ajuste de dificultad, coherente con la altura simulada
  da() {
    const left = 2016 - this.height % 2016;
    this.emit('da', { progressPercent: (1 - left / 2016) * 100, remainingBlocks: left, estimatedRetargetDate: Date.now() + left * 590000, nextRetargetHeight: this.height + left, timeAvg: 590000, change: 1.7 });
  }
  refresh() { /* la demo no pide nada */ }
  retryNow() { /* ni reintenta */ }
  // la cola simulada por tramos de fee: lo que se ve, más los MvB «profundos» repartidos bajo el corte
  histogram() {
    const hist = [...this.pending.values()].map(t => [t.rate, t.vsize]);
    const c = Math.max(0.6, this.cut || 1);
    for (const [k, mvb] of [[0.9, 2], [0.7, 4], [0.5, 6], [0.3, 5], [0.15, 4]]) if (this.backlog) hist.push([+(c * k).toFixed(2), mvb * 1e6*this.backlog/21]);
    if (this.mem) this.emit('mempool', { ...this.mem, hist: hist.sort((a, b) => b[0] - a[0]) });
    return Promise.resolve(true);
  }

  start() {
    this.emit('status', { state: 'ok', ws: true });
    this.refill();
    const now = Date.now() / 1000;
    const hist = [];
    for (let i = 0; i < 10; i++) {
      const sample = Array.from({ length: 300 }, () => this.tx());     // las txs se generan al pedirlas
      const m = this.meta(this.height - i, sample, now - 120 - i * 560);
      m.tx_count = 2400 + Math.floor(Math.random() * 2000);
      m.weight = Math.round(3.9e6 + Math.random() * 1e5);          // bloques llenos, como los de verdad
      this.mined.set(m.id, m.tx_count - 1);
      hist.push(m);
    }
    this.emit('blocks', hist);
    setTimeout(() => this.emitTemplate(true), 700);         // como el WebSocket real, llega un poco después
    this.emit('inflow', 900);
    this.emit('meminfo', { minFee: 0.1, relayFee: 0.1, usage: 95e6, max: 300e6 });
    this.da();

    setInterval(() => {                                     // llegadas: ~3 tx/s
      const txs = Array.from({ length: Math.floor(Math.random() * 4) + 1 }, () => this.tx());
      txs.forEach(t => this.pending.set(t.txid, t));
      this.emit('tx', txs);
      this.emit('inflow', Math.round(600 + Math.random() * 700));
      this.emitTemplate();
    }, 900);

    // cambios de plantilla simulados, para ver cómo se dibujan:
    setInterval(() => {                                     // RBF: alguien sube el fee de una tx que ya esperaba
      const band = [...this.template].map(id => this.pending.get(id)).filter(t => t && t.rate > this.cut * 1.6);
      const n = 1 + Math.floor(Math.random() * 3), fresh = [];
      for (let i = 0; i < n && band.length; i++) {
        const old = band.splice(Math.floor(Math.random() * band.length), 1)[0];
        this.pending.delete(old.txid);
        const rate = old.rate * (1.4 + Math.random() * 1.5);
        const t = { ...old, txid: randId(), rate, fee: Math.round(old.vsize * rate), time: Math.floor(Date.now() / 1000), flags: 1 + 262144 };
        this.pending.set(t.txid, t); fresh.push(t);
      }
      // CPFP: una hija paga por su madre y sube el fee efectivo de alguna que ya estaba dentro
      const ids = [...this.template];
      for (let i = 0; i < 2 && ids.length; i++) {
        const t = this.pending.get(ids[Math.floor(Math.random() * ids.length)]);
        if (t) { t.rate *= 1.5 + Math.random(); t.fee = Math.round(t.vsize * t.rate); this.changed.push({ txid: t.txid, rate: t.rate }); }
      }
      if (fresh.length) this.emit('tx', fresh);
      this.emitTemplate();
    }, 5300);
    setInterval(() => {                                     // pico de comisiones: una tanda que paga mucho más
      const n = 14 + Math.floor(Math.random() * 26), txs = [];
      for (let i = 0; i < n; i++) {
        const t = this.tx(); t.rate = this.cut * (2 + Math.random() * 10); t.fee = Math.round(t.vsize * t.rate);
        this.pending.set(t.txid, t); txs.push(t);
      }
      this.emit('tx', txs);
      this.emitTemplate();
    }, 12700);

    setInterval(() => {                                     // un bloque cada `every` segundos
      this.height++;
      const { next } = this.computeTemplate();
      // Reservar sitio para txs que no pasaron por la cola visible sin exceder 4 MWU.
      const txs = Array.from({ length: 36 }, () => this.tx(30));
      let used = txs.reduce((n,t) => n + t.vsize, 0);
      for (const id of next) {
        const t = this.pending.get(id);
        if (used + t.vsize > BLOCK_VB) continue;
        used += t.vsize; txs.push(t); this.pending.delete(id);
      }
      const m = this.meta(this.height, txs, Date.now() / 1000);
      this.mined.set(m.id, txs);
      if (this.mined.size > 30) this.mined.delete(this.mined.keys().next().value);
      this.emit('block', m); this.da();
      this.refill();
      this.emitTemplate();
    }, this.blockEvery);
  }

  async fetchBlockSummary(hash) {
    await new Promise(r => setTimeout(r, 250 + Math.random() * 500));    // latencia simulada
    let txs = this.mined.get(hash);
    if (typeof txs === 'number') {                           // bloque del historial: ~1 MvB de txs
      const list = []; let used = 0;
      while (used < BLOCK_VB - 2000) { const t = this.tx(900); if (used + t.vsize > BLOCK_VB) continue; list.push(t); used += t.vsize; }
      this.mined.set(hash, txs = list);
    }
    txs ||= [];
    return [{ txid: 'coinbase-' + hash, vsize: 250, fee: 0, rate: 0, value: 3.125e8 }, ...txs];
  }
}
