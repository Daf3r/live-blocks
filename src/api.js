// Cliente para la API REST + WebSocket compatible con mempool.space
// (funciona con mempool.space o con tu propia instancia self-hosted).
//
// Eventos que emite (los mismos que la fuente demo):
//   status      {state: 'connecting'|'ok'|'degraded'|'error', error}
//   blocks      [meta…]   lista de bloques recientes (para el historial)
//   block       meta      nueva punta de la cadena (meta.reorg si sustituye a otro bloque)
//   projection  {full:[tx…]} | {added:[tx…], removed:[txid…], changed:[{txid, rate}]}
//               contenido estimado del próximo bloque (WebSocket track-mempool-block)
//   tx          [tx…]     txs recién llegadas al mempool (muestra)
//   mempool     {count, vsize}
//   inflow      vB/s que entran al mempool
//   fees        {fastestFee, halfHourFee, hourFee, …}
//   projected   mempool-blocks (próximos bloques estimados)
//   price       {USD, EUR, …} si el servidor tiene precios activados (WebSocket 'conversions')

export class Emitter {
  #h = {};
  on(e, f) { (this.#h[e] ||= []).push(f); return this; }
  emit(e, d) { (this.#h[e] || []).forEach(f => { try { f(d); } catch (err) { console.error(err); } }); }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Las txs llegan como objetos o (instancias recientes) como arrays comprimidos:
// [txid, fee, vsize, value, rate, flags, time, …]
export const normTx = t => Array.isArray(t)
  ? { txid: t[0], fee: t[1], vsize: t[2], value: t[3], rate: t[4], time: t[6] }
  : { txid: t.txid, fee: t.fee, vsize: t.vsize, value: t.value, rate: t.rate ?? (t.vsize ? t.fee / t.vsize : 0), time: t.time };
const normChange = c => Array.isArray(c) ? { txid: c[0], rate: c[1] } : { txid: c.txid, rate: c.rate };

export class MempoolSource extends Emitter {
  constructor({ base, pollMs = 2000 }) {
    super();
    // Acepta la URL con o sin el sufijo /api (p. ej. https://mi-mempool.dev/api).
    this.http = base.replace(/\/+$/, '').replace(/\/api(\/v1)?$/i, '');
    this.wsUrl = this.http.replace(/^http/, 'ws') + '/api/v1/ws';
    this.explorer = this.http;
    this.pollMs = pollMs;
    this.seen = new Set();          // txids ya emitidos como 'tx' (acotado)
    this.hashes = new Map();        // altura → hash de los últimos bloques (reorgs)
    this.tip = null;
    this.retry = 0;
    this.seq = 0;                   // secuencia de deltas del bloque proyectado
    this.lastResync = 0;
  }

  // fetch JSON con timeout y errores legibles
  async json(path, ms = 15000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      let r;
      try { r = await fetch(this.http + path, { signal: ctl.signal }); }
      catch {
        throw Object.assign(new Error(ctl.signal.aborted
          ? `sin respuesta en ${ms / 1000} s (${path})`
          : 'no se pudo conectar (servidor caído, URL incorrecta o CORS bloqueado)'), { kind: 'network' });
      }
      if (!r.ok) throw Object.assign(new Error(`el servidor respondió HTTP ${r.status} en ${path}`), { status: r.status });
      try { return await r.json(); }
      catch { throw Object.assign(new Error(`respuesta no válida en ${path} (¿es una API de mempool?)`), { kind: 'format' }); }
    } finally { clearTimeout(timer); }
  }

  start() {
    this.stopped = false;
    this.#status();
    this.#bootstrap();
    this.#connect();
    this.#poll();
    this.slow = setInterval(() => this.#slowTick(), 30000);
    this.onVis = () => {
      if (document.hidden) return;
      this.#poll();                                   // al volver: datos frescos ya
      if (!this.wsOk && this.sock?.readyState !== 0) { this.retry = 0; this.#connect(); }
    };
    document.addEventListener('visibilitychange', this.onVis);
  }

  stop() {
    this.stopped = true;
    clearInterval(this.slow); clearInterval(this.ping);
    clearTimeout(this.pollTimer); clearTimeout(this.bootTimer); clearTimeout(this.wsTimer);
    document.removeEventListener('visibilitychange', this.onVis);
    this.sock?.close();
  }

  // ---------- estado de conexión ----------
  #rest(ok, err) { this.restOk = ok; if (err) this.lastErr = err; this.#status(); }
  #ws(ok) { this.wsOk = ok; this.#status(); }
  #status() {
    const state = this.restOk === undefined && !this.wsOk ? 'connecting'
      : this.restOk !== false && this.wsOk ? 'ok'
      : this.restOk || this.wsOk ? 'degraded' : 'error';
    const error = state === 'ok' ? null : this.lastErr?.message || null;
    if (state === this.lastState && error === this.lastError) return;
    this.lastState = state; this.lastError = error;
    this.emit('status', { state, error, ws: !!this.wsOk });
  }

  // ---------- carga inicial (con reintentos) ----------
  async #bootstrap() {
    clearTimeout(this.bootTimer);
    try {
      this.#ingest(await this.json('/api/v1/blocks'));
      this.#rest(true);
      this.boots = 0;
      this.#refreshStats();
    } catch (e) {
      console.warn('live-blocks:', e.message);
      this.#rest(false, e);
      this.bootTimer = setTimeout(() => this.#bootstrap(), Math.min(30000, 2000 * 2 ** (this.boots = (this.boots || 0) + 1)));
    }
  }

  #refreshStats() {
    this.json('/api/v1/fees/recommended').then(f => this.emit('fees', f)).catch(() => {});
    this.json('/api/v1/fees/mempool-blocks').then(p => this.emit('projected', p)).catch(() => {});
    this.json('/api/mempool').then(m => this.emit('mempool', { count: m.count, vsize: m.vsize })).catch(() => {});
  }

  #slowTick() {
    if (document.hidden) return;
    if (!this.wsOk) { this.#checkTip(); this.#refreshStats(); }   // sin WebSocket: sondeo de respaldo
    else this.json('/api/v1/fees/mempool-blocks').then(p => this.emit('projected', p)).catch(() => {});
  }

  // ---------- WebSocket ----------
  #connect() {
    if (this.stopped) return;
    clearTimeout(this.wsTimer);
    try { this.sock?.close(); } catch { /* nada */ }
    let ws;
    try { ws = new WebSocket(this.wsUrl); } catch (e) { return this.#reconnect(e); }
    this.sock = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.alive = Date.now();
      this.seq = 0;
      ws.send(JSON.stringify({ action: 'init' }));
      ws.send(JSON.stringify({ action: 'want', data: ['blocks', 'stats', 'mempool-blocks'] }));
      ws.send(JSON.stringify({ 'track-mempool-block': 0 }));
      clearInterval(this.ping);
      this.ping = setInterval(() => {
        if (Date.now() - this.alive > 90000) { ws.close(); return; }   // conexión colgada
        if (ws.readyState === 1) ws.send(JSON.stringify({ action: 'ping' }));
      }, 30000);
      this.#ws(true);
    };
    ws.onmessage = ev => {
      this.alive = Date.now();
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      // el orden importa: primero el bloque y luego el delta del bloque proyectado
      if (Array.isArray(m.blocks)) this.#ingest(m.blocks);
      if (m.block) this.#newBlock(m.block);
      const p = m['projected-block-transactions'];
      if (p && (p.index ?? 0) === 0) this.#projection(p);
      if (m.mempoolInfo) this.emit('mempool', { count: m.mempoolInfo.size, vsize: m.mempoolInfo.bytes });
      if (m.vBytesPerSecond != null) this.emit('inflow', +m.vBytesPerSecond);
      if (m.fees) this.emit('fees', m.fees);
      if (m['mempool-blocks']) this.emit('projected', m['mempool-blocks']);
      if (Array.isArray(m.transactions)) this.#fresh(m.transactions);
      if (m.conversions) this.emit('price', m.conversions);
    };
    ws.onclose = () => {
      clearInterval(this.ping);
      if (this.sock !== ws) return;
      this.#ws(false);
      this.#reconnect();
    };
    ws.onerror = () => ws.close();
  }

  #reconnect(err) {
    if (this.stopped) return;
    if (err) this.lastErr = err;
    clearTimeout(this.wsTimer);
    const ms = Math.min(30000, 1000 * 2 ** this.retry++) * (0.8 + Math.random() * 0.4);
    this.wsTimer = setTimeout(() => this.#connect(), document.hidden ? Math.max(ms, 15000) : ms);
  }

  #projection(p) {
    if (p.blockTransactions) {
      this.seq = p.sequence ?? 0;
      this.emit('projection', { full: p.blockTransactions.map(normTx) });
      return;
    }
    if (!p.delta) return;
    if (this.seq && p.sequence != null && p.sequence !== this.seq + 1) {
      // nos hemos perdido algún delta: pedimos de nuevo la lista completa (como hace mempool.space)
      this.seq = 0;
      if (Date.now() - this.lastResync > 20000 && this.sock?.readyState === 1) {
        this.lastResync = Date.now();
        this.sock.send(JSON.stringify({ 'track-mempool-block': 0 }));
        return;
      }
    }
    if (p.sequence != null) this.seq = p.sequence;
    const d = p.delta;
    this.emit('projection', {
      added: (d.added || []).map(normTx),
      removed: (d.removed || []).map(r => (typeof r === 'string' ? r : r.txid)),
      changed: (d.changed || []).map(normChange),
    });
  }

  // ---------- bloques: nuevos, perdidos y reorgs ----------
  // Lista de bloques recientes (REST inicial, init del WebSocket o relleno de huecos).
  #ingest(list) {
    if (!Array.isArray(list) || !list.length) return;
    list = [...list].sort((a, b) => b.height - a.height);
    const top = list[0];
    const reorg = list.some(b => this.hashes.has(b.height) && this.hashes.get(b.height) !== b.id);
    const newer = !this.tip || top.height > this.tip.height;
    list.forEach(b => this.hashes.set(b.height, b.id));
    this.#prune();
    this.emit('blocks', list);
    if (this.tip && (newer || reorg) && top.id !== this.tip.id) this.#setTip(top, reorg);
    else if (!this.tip) this.tip = top;
  }

  #newBlock(b) {
    const known = this.hashes.get(b.height);
    if (known === b.id) return;                                   // repetido
    if (this.tip && b.height < this.tip.height - 6) return;       // muy antiguo
    const reorg = !!this.tip && b.height <= this.tip.height;
    const gap = this.tip && b.height > this.tip.height + 1;
    if (reorg) for (const h of [...this.hashes.keys()]) if (h >= b.height) this.hashes.delete(h);
    this.hashes.set(b.height, b.id);
    this.#prune();
    this.#setTip(b, reorg);
    // nos saltamos bloques (p. ej. pestaña dormida o reconexión): rellenar el historial
    if (gap) this.json('/api/v1/blocks/' + b.height).then(l => this.emit('blocks', l)).catch(() => {});
  }

  #setTip(b, reorg) {
    this.tip = b;
    this.emit('block', reorg ? { ...b, reorg: true } : b);
  }

  #prune() {
    if (this.hashes.size < 40) return;
    const keep = [...this.hashes.keys()].sort((a, b) => b - a).slice(0, 30);
    for (const h of [...this.hashes.keys()]) if (!keep.includes(h)) this.hashes.delete(h);
  }

  async #checkTip() {
    try {
      const r = await fetch(this.http + '/api/blocks/tip/height');
      const h = +(await r.text());
      if (this.tip && h > this.tip.height) this.#ingest(await this.json('/api/v1/blocks/' + h));
      this.#rest(true);
    } catch (e) { this.#rest(false, e); }
  }

  // ---------- txs nuevas (muestra) ----------
  async #poll() {
    clearTimeout(this.pollTimer);
    if (this.stopped) return;
    if (!document.hidden) {                                   // en segundo plano no gastamos red
      try { this.#fresh(await this.json('/api/mempool/recent', 10000)); this.#rest(true); }
      catch (e) { this.#rest(false, e); }
    }
    this.pollTimer = setTimeout(() => this.#poll(), this.pollMs);
  }

  #fresh(list) {
    const fresh = list.filter(t => t?.txid && !this.seen.has(t.txid));
    for (const t of fresh) this.seen.add(t.txid);
    if (this.seen.size > 20000) {                             // acotar memoria en sesiones largas
      const it = this.seen.values();
      for (let i = 0; i < 10000; i++) this.seen.delete(it.next().value);
    }
    if (fresh.length) this.emit('tx', fresh.map(normTx));
  }

  // Todas las txs de un bloque: [{txid, fee, vsize, value, rate}]; la primera es la coinbase.
  async fetchBlockSummary(hash) {
    let err;
    for (let i = 0; i < 3; i++) {
      if (i) await sleep(1500 * i * i);
      try { return await this.json(`/api/v1/block/${hash}/summary`, 30000); }
      catch (e) { err = e; if (e.status >= 400 && e.status < 500) break; }
    }
    try {
      // Fallback para instancias antiguas: solo txids (tamaños desconocidos).
      const ids = await this.json(`/api/block/${hash}/txids`, 30000);
      return ids.map(txid => ({ txid, fee: 0, vsize: 0, value: 0, rate: 0, unknown: true }));
    } catch { throw err; }
  }
}

export function createSource(opts) { return new MempoolSource(opts); }
