// Cliente para la API REST + WebSocket compatible con mempool.space
// (funciona con mempool.space o con tu propia instancia self-hosted).

class Emitter {
  #h = {};
  on(e, f) { (this.#h[e] ||= []).push(f); return this; }
  emit(e, d) { (this.#h[e] || []).forEach(f => { try { f(d); } catch (err) { console.error(err); } }); }
}

export class MempoolSource extends Emitter {
  constructor({ base, pollMs = 2000 }) {
    super();
    this.http = base.replace(/\/+$/, '');
    this.ws = this.http.replace(/^http/, 'ws') + '/api/v1/ws';
    this.explorer = this.http;
    this.pollMs = pollMs;
    this.seen = new Set();
    this.lastHeight = 0;
    this.retry = 0;
  }

  async json(path) {
    const r = await fetch(this.http + path);
    if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`);
    return r.json();
  }

  async start() {
    this.stopped = false;
    try {
      const blocks = await this.json('/api/v1/blocks');
      this.lastHeight = blocks[0].height;
      this.emit('blocks', blocks);
      this.json('/api/v1/fees/recommended').then(f => this.emit('fees', f)).catch(() => {});
      this.#projected();
      this.json('/api/mempool').then(m => this.emit('mempool', { count: m.count, vsize: m.vsize })).catch(() => {});
      this.emit('status', 'ok');
    } catch (e) {
      console.error(e);
      this.emit('status', 'error');
    }
    this.#connect();
    this.#poll();
    this.slow = setInterval(() => { this.#checkTip(); this.#projected(); }, 20000);
  }

  #connect() {
    if (this.stopped) return;
    let ws;
    try { ws = new WebSocket(this.ws); } catch { return this.#reconnect(); }
    this.sock = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ action: 'init' }));
      ws.send(JSON.stringify({ action: 'want', data: ['blocks', 'stats', 'mempool-blocks'] }));
      this.ping = setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ action: 'ping' })), 30000);
      this.emit('status', 'ok');
    };
    ws.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.block) this.#newBlock(m.block);
      if (m.mempoolInfo) this.emit('mempool', { count: m.mempoolInfo.size, vsize: m.mempoolInfo.bytes });
      if (m.fees) this.emit('fees', m.fees);
      if (m['mempool-blocks']) this.emit('projected', m['mempool-blocks']);
    };
    ws.onclose = () => { clearInterval(this.ping); this.#reconnect(); };
    ws.onerror = () => ws.close();
  }

  #reconnect() {
    if (this.stopped) return;
    this.emit('status', 'error');
    setTimeout(() => this.#connect(), Math.min(30000, 1000 * 2 ** this.retry++));
  }

  #newBlock(b) {
    if (b.height <= this.lastHeight) return;
    this.lastHeight = b.height;
    this.emit('block', b);
  }

  #projected() {
    this.json('/api/v1/fees/mempool-blocks').then(p => this.emit('projected', p)).catch(() => {});
  }

  async #checkTip() {
    try {
      const h = await (await fetch(this.http + '/api/blocks/tip/height')).text();
      if (+h > this.lastHeight) {
        const blocks = await this.json('/api/v1/blocks/' + h);
        this.#newBlock(blocks[0]);
      }
    } catch { /* ignorar */ }
  }

  async #poll() {
    if (this.stopped) return;
    try {
      const recent = await this.json('/api/mempool/recent');
      const fresh = recent.filter(t => !this.seen.has(t.txid));
      fresh.forEach(t => this.seen.add(t.txid));
      if (this.seen.size > 20000) this.seen = new Set([...this.seen].slice(-5000));
      if (fresh.length) this.emit('tx', fresh);
    } catch { /* reintenta */ }
    setTimeout(() => this.#poll(), this.pollMs);
  }

  // Todas las txs de un bloque: [{txid, fee, vsize, value, rate}]; la primera es la coinbase.
  async fetchBlockSummary(hash, _meta) {
    try {
      return await this.json(`/api/v1/block/${hash}/summary`);
    } catch {
      // Fallback para instancias antiguas: solo txids (tamaños desconocidos).
      const ids = await this.json(`/api/block/${hash}/txids`);
      return ids.map(txid => ({ txid, fee: 0, vsize: 0, value: 0, rate: 0, unknown: true }));
    }
  }

  stop() { this.stopped = true; clearInterval(this.slow); this.sock?.close(); }
}

export function createSource(opts) { return new MempoolSource(opts); }
