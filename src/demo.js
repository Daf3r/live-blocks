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
  blockEvery = Math.max(4, +(new URLSearchParams(location.search).get('every') || 20)) * 1000;
  mined = new Map();     // hash → txs del bloque (para fetchBlockSummary)

  tx(ageSec = 0) {
    const r = Math.random();
    const vsize = Math.round(r < 0.72 ? 110 + Math.random() * 140 : r < 0.93 ? 250 + Math.random() * 450
      : r < 0.993 ? 700 + Math.random() * 2300 : 3000 + Math.random() * 25000);
    const rate = Math.min(400, Math.max(0.1, Math.exp(Math.log(2.2) + gauss() * 1.25)));
    return { txid: randId(), vsize, fee: Math.round(vsize * rate), rate, value: Math.round(Math.random() ** 3 * 2e9),
             time: Math.floor(Date.now() / 1000 - ageSec) };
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
    if (full) this.emit('projection', { full: [...next].map(id => this.pending.get(id)) });
    else {
      const added = [...next].filter(id => !this.template.has(id)).map(id => this.pending.get(id));
      const removed = [...this.template].filter(id => !next.has(id));
      if (added.length || removed.length) this.emit('projection', { added, removed, changed: [] });
    }
    this.template = next;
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
    this.emit('mempool', { count: 31_000 + this.pending.size, vsize: 21e6 + vs });
    this.emit('fees', { fastestFee: pct(blocks[0]?.map(t => t.rate).sort((a, b) => a - b) || [], 0.5),
                        halfHourFee: 2, hourFee: Math.max(0.1, pct(blocks[2]?.map(t => t.rate).sort((a, b) => a - b) || [], 0.5)) });
  }

  // El mempool "profundo" simulado: se rellena para que siempre haya ~2,6 MvB esperando.
  refill() {
    let vs = 0; for (const t of this.pending.values()) vs += t.vsize;
    while (vs < 2.6e6) { const t = this.tx(600 + Math.random() * 7200); this.pending.set(t.txid, t); vs += t.vsize; }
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

    setInterval(() => {                                     // llegadas: ~3 tx/s
      const txs = Array.from({ length: Math.floor(Math.random() * 4) + 1 }, () => this.tx());
      txs.forEach(t => this.pending.set(t.txid, t));
      this.emit('tx', txs);
      this.emit('inflow', Math.round(600 + Math.random() * 700));
      this.emitTemplate();
    }, 900);

    setInterval(() => {                                     // un bloque cada `every` segundos
      this.height++;
      const { next } = this.computeTemplate();
      const txs = [...next].map(id => this.pending.get(id));
      next.forEach(id => this.pending.delete(id));
      // unas pocas txs que nunca pasaron por el mempool visible (acuerdos privados, etc.)
      for (let i = 0; i < 60; i++) txs.push(this.tx(30));
      const m = this.meta(this.height, txs, Date.now() / 1000);
      this.mined.set(m.id, txs);
      if (this.mined.size > 30) this.mined.delete(this.mined.keys().next().value);
      this.emit('block', m);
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
