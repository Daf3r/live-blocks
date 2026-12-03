// Fuente simulada (?demo=1): útil para probar la animación sin red.
export class DemoSource {
  #h = {};
  explorer = 'https://mempool.space';
  on(e, f) { (this.#h[e] ||= []).push(f); return this; }
  emit(e, d) { (this.#h[e] || []).forEach(f => f(d)); }
  height = 900000;
  pending = [];
  blockEvery = +(new URLSearchParams(location.search).get('every') || 20) * 1000;

  rnd() {
    const vsize = Math.round(110 + Math.pow(Math.random(), 4) * 4000);
    const rate = Math.max(1, Math.exp(Math.random() * 4.6 - 0.3));
    const id = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
    return { txid: id, vsize, fee: Math.round(vsize * rate), rate, value: Math.round(Math.random() * 5e7) };
  }

  fakeBlock() {
    return { id: 'demo' + this.height, height: this.height, timestamp: Date.now() / 1000, tx_count: 0,
             extras: { medianFee: 4 + Math.random() * 20, pool: { name: 'DemoPool' } } };
  }

  async start() {
    this.emit('status', 'ok');
    const blocks = [];
    for (let i = 0; i < 5; i++) { blocks.push(this.fakeBlock()); this.height--; }
    this.height += 5; // vuelve a la altura de la punta
    this.emit('blocks', blocks);
    this.emit('fees', { fastestFee: 20, halfHourFee: 12, hourFee: 6 });
    this.emit('projected', [{ blockVSize: 998000, nTx: 3100, medianFee: 24 }, { blockVSize: 995000, nTx: 4200, medianFee: 9 }, { blockVSize: 700000, nTx: 5100, medianFee: 3 }]);
    setInterval(() => {
      const n = 1 + Math.floor(Math.random() * 5);
      const txs = Array.from({ length: n }, () => this.rnd());
      this.pending.push(...txs);
      this.emit('tx', txs);
      this.emit('mempool', { count: 20000 + this.pending.length, vsize: 8e6 + this.pending.length * 300 });
    }, 700);
    setInterval(() => {
      this.height++;
      const b = this.fakeBlock();
      const take = this.pending.sort((a, c) => c.rate - a.rate).slice(0, 400);
      b.demoTxs = take;
      this.pending = this.pending.slice(400);
      this.emit('block', b);
    }, this.blockEvery);
  }

  async fetchBlockSummary(hash, meta) {
    const cb = { txid: 'coinbase' + hash, vsize: 250, fee: 0, rate: 0, value: 3.125e8 };
    const extra = Array.from({ length: 1500 }, () => this.rnd());
    return [cb, ...(meta?.demoTxs || []), ...extra];
  }
}
