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
const STALE_MS = 90000;             // sin un solo mensaje (ni pong) en este tiempo, el WebSocket se da por colgado

// Nada de lo que manda el servidor se da por bueno: los números se convierten (o se
// descartan) aquí, así la interfaz nunca pinta «NaN» ni recibe texto donde espera cifras.
const num = v => { v = +v; return Number.isFinite(v) ? v : 0; };
const opt = v => (v != null && Number.isFinite(+v) ? +v : undefined);
// El servidor lo elige quien abre la página (?api=), así que puede ser hostil o estar roto: se
// acota cuánto se descarga y cuántos elementos se procesan para que no pueda colgar la pestaña.
const MAX_BODY = 8e6;               // bytes de una respuesta REST normal (un /summary real ronda 1 MB)
const MAX_BIG = 24e6;               // …de un bloque o una tx completos (una tx de 4 MWU en JSON)
const MAX_WS = 16e6;                // caracteres de un mensaje del WebSocket
const MAX_TXS = 30000;              // txs de un bloque / de la plantilla (un bloque real no pasa de ~16 000)
const MAX_IO = 20000;               // entradas o salidas de una tx
const cap = (list, max) => (Array.isArray(list) ? (list.length > max ? list.slice(0, max) : list) : []);
const badFormat = path => Object.assign(new Error(`respuesta no válida en ${path} (¿es una API de mempool?)`), { kind: 'format' });

// Las txs llegan como objetos o (instancias recientes) como arrays comprimidos:
// [txid, fee, vsize, value, rate, flags, time, …]. Devuelve null si no hay txid.
export const TXID = /^[0-9a-f]{64}$/;
export function normTx(t) {
  const a = Array.isArray(t);
  const txid = a ? t[0] : t?.txid;
  if (!TXID.test(txid)) return null;
  const fee = num(a ? t[1] : t.fee), vsize = num(a ? t[2] : t.vsize), value = a ? t[3] : t.value;
  return { txid, fee, vsize, value: value == null ? null : num(value),
           rate: opt(a ? t[4] : t.rate) ?? (vsize ? fee / vsize : 0), time: opt(a ? t[6] : t.time) };
}
const normTxs = (list, max = MAX_TXS) => cap(list, max).map(normTx).filter(Boolean);
const normChange = c => (Array.isArray(c) ? { txid: c[0], rate: opt(c[1]) } : { txid: c?.txid, rate: opt(c?.rate) });

// Metadatos de un bloque: hash y altura obligatorios; el resto, saneado.
export function normBlock(b) {
  const height = +b?.height;
  if (!b || !TXID.test(b.id) || !Number.isInteger(height) || height < 0) return null;
  const x = b.extras && typeof b.extras === 'object' ? b.extras : null;
  return { ...b, height, timestamp: num(b.timestamp), tx_count: num(b.tx_count), weight: opt(b.weight),
    extras: x ? { ...x, medianFee: opt(x.medianFee), totalFees: opt(x.totalFees),
      feeRange: Array.isArray(x.feeRange) ? cap(x.feeRange, 16).map(Number).filter(Number.isFinite) : undefined,
      pool: x.pool?.name != null ? { name: String(x.pool.name).slice(0, 40) } : undefined } : undefined };
}
const normBlocks = list => cap(list, 60).map(normBlock).filter(Boolean);

// Una transacción completa (GET /api/tx/:txid, formato esplora) reducida a lo que enseña la
// vista de detalle. Todo se convierte o se recorta: los textos del servidor (direcciones,
// scripts) llegan a la interfaz como cadenas acotadas y solo se insertan con textContent.
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const normStatus = st => ({ confirmed: st?.confirmed === true, height: opt(st?.block_height),
  hash: TXID.test(st?.block_hash) ? st.block_hash : null, time: opt(st?.block_time) });
const normOut = o => ({ value: num(o?.value), address: str(o?.scriptpubkey_address, 120), type: str(o?.scriptpubkey_type, 24),
  script: str(o?.scriptpubkey, 600), asm: str(o?.scriptpubkey_asm, 1200) });
export function normFullTx(t) {
  if (!t || !TXID.test(t.txid)) return null;
  return {
    txid: t.txid, version: num(t.version), locktime: num(t.locktime), size: num(t.size), weight: num(t.weight), fee: num(t.fee),
    status: normStatus(t.status),
    nIn: Array.isArray(t.vin) ? t.vin.length : 0, nOut: Array.isArray(t.vout) ? t.vout.length : 0,   // reales, aunque la lista se acote
    vin: cap(t.vin, MAX_IO).map(i => ({ ...normOut(i?.prevout), txid: TXID.test(i?.txid) ? i.txid : null, vout: num(i?.vout),
      coinbase: i?.is_coinbase === true, sequence: opt(i?.sequence) ?? 0xffffffff, witness: Array.isArray(i?.witness) && i.witness.length > 0,
      scriptsig: str(i?.scriptsig, 600) })),
    vout: cap(t.vout, MAX_IO).map(normOut),
  };
}
const normRel = list => (Array.isArray(list) ? list : []).filter(a => TXID.test(a?.txid)).slice(0, 25)
  .map(a => ({ txid: a.txid, fee: num(a.fee), weight: num(a.weight) }));

// Próximos bloques estimados (mempool-blocks).
const normProjected = list => (Array.isArray(list) ? cap(list, 16).filter(p => p && typeof p === 'object').map(p => ({
  blockVSize: num(p.blockVSize), nTx: num(p.nTx), medianFee: num(p.medianFee), totalFees: num(p.totalFees),
  feeRange: cap(p.feeRange, 16).map(Number).filter(n => Number.isFinite(n) && n >= 0),
})).filter(p => p.blockVSize > 0) : null);
// Fees recomendadas y precio: solo cifras.
const numbers = (o, keys) => Object.fromEntries(keys.map(k => [k, opt(o[k])]).filter(([, v]) => v != null && v >= 0));

// Cuerpo de una respuesta como texto, leyendo como mucho `max` bytes (null si se pasa): un
// servidor que mande gigas no llega a llenar la memoria de la pestaña.
async function limited(r, max, ctl) {
  if (!r.body?.getReader) { const t = await r.text(); return t.length > max ? null : t; }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let n = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + dec.decode();
    if ((n += value.byteLength) > max) { ctl.abort(); return null; }
    text += dec.decode(value, { stream: true });
  }
}

export class MempoolSource extends Emitter {
  constructor({ base, pollMs = 2000 }) {
    super();
    this.http = base.replace(/\/+$/, '');             // ya validada y sin /api (parseApi)
    this.wsUrl = this.http.replace(/^http/, 'ws') + '/api/v1/ws';
    this.explorer = this.http;
    this.pollMs = pollMs;
    this.seen = new Set();          // txids ya emitidos como 'tx' (acotado)
    this.hashes = new Map();        // altura → hash de los últimos bloques (reorgs)
    this.tip = null;
    this.retry = 0;
    this.seq = 0;                   // secuencia de deltas del bloque proyectado
    this.lastResync = 0;
    this.alive = 0;                 // último mensaje recibido por el WebSocket
  }

  // fetch (JSON, o texto con as = 'text') con timeout, tamaño máximo y errores legibles
  async json(path, ms = 15000, as = 'json', max = MAX_BODY) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    const late = () => Object.assign(new Error(`sin respuesta en ${ms / 1000} s (${path})`), { kind: 'network' });
    try {
      let r;
      try { r = await fetch(this.http + path, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow' }); }
      catch {
        if (ctl.signal.aborted) throw late();
        // una página https no puede hablar con un servidor http (salvo localhost): lo bloquea el navegador
        const mixed = location.protocol === 'https:' && /^http:\/\/(?!localhost[:/]|127\.)/i.test(this.http + '/');
        throw Object.assign(new Error(mixed
          ? 'el navegador bloquea un servidor http:// desde una página https:// (usa https)'
          : 'no se pudo conectar (servidor caído, URL incorrecta o CORS bloqueado)'), { kind: 'network' });
      }
      if (!r.ok) throw Object.assign(new Error(`el servidor respondió HTTP ${r.status} en ${path}`), { status: r.status });
      const big = () => Object.assign(new Error(`respuesta demasiado grande en ${path}`), { kind: 'format' });
      if (+r.headers.get('content-length') > max) { ctl.abort(); throw big(); }
      try {
        const text = await limited(r, max, ctl);
        if (text == null) throw big();
        return as === 'text' ? text : JSON.parse(text);
      } catch (e) { throw e.kind ? e : ctl.signal.aborted ? late() : badFormat(path); }
    } finally { clearTimeout(timer); }
  }

  start() {
    this.stopped = false;
    this.#status();
    this.#bootstrap();
    this.#connect();
    this.#poll();
    this.slow = setInterval(() => this.#slowTick(), 30000);
    // al volver a la pestaña (o al recuperar la red): datos frescos ya y WebSocket vivo
    this.onVis = () => {
      if (document.hidden) return;
      this.#poll();
      if (this.wsOk && Date.now() - this.alive > STALE_MS) { this.retry = 0; this.#lost(this.sock); }   // p. ej. tras suspender el equipo
      else if (!this.wsOk && this.sock?.readyState !== 0) { this.retry = 0; this.#connect(); }
    };
    document.addEventListener('visibilitychange', this.onVis);
    addEventListener('online', this.onVis);
  }

  stop() {
    this.stopped = true;
    clearInterval(this.slow);
    clearTimeout(this.pollTimer); clearTimeout(this.bootTimer); clearTimeout(this.wsTimer);
    document.removeEventListener('visibilitychange', this.onVis);
    removeEventListener('online', this.onVis);
    this.#lost(this.sock);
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
      if (!this.#ingest(await this.json('/api/v1/blocks'))) throw badFormat('/api/v1/blocks');
      this.#rest(true);
      this.boots = 0;
      this.#refreshStats();
    } catch (e) {
      console.warn('live-blocks:', e.message);
      this.#rest(false, e);
      this.bootTimer = setTimeout(() => this.#bootstrap(), Math.min(30000, 2000 * 2 ** (this.boots = (this.boots || 0) + 1)));
    }
  }

  // Emisiones saneadas: si el dato no tiene la forma esperada, no se emite.
  #fees(f) { if (f && typeof f === 'object') this.emit('fees', numbers(f, ['fastestFee', 'halfHourFee', 'hourFee', 'economyFee', 'minimumFee'])); }
  #projected(list) { const p = normProjected(list); if (p) this.emit('projected', p); }
  #mempool(count, vsize) { if (Number.isFinite(+count) && Number.isFinite(+vsize)) this.emit('mempool', { count: +count, vsize: +vsize }); }

  #refreshStats() {
    this.json('/api/v1/fees/recommended').then(f => this.#fees(f)).catch(() => {});
    this.json('/api/v1/fees/mempool-blocks').then(p => this.#projected(p)).catch(() => {});
    this.json('/api/mempool').then(m => this.#mempool(m?.count, m?.vsize)).catch(() => {});
  }

  #slowTick() {
    if (document.hidden) return;
    if (!this.wsOk) { this.#checkTip(); this.#refreshStats(); }   // sin WebSocket: sondeo de respaldo
    else this.json('/api/v1/fees/mempool-blocks').then(p => this.#projected(p)).catch(() => {});
  }

  // ---------- WebSocket ----------
  #connect() {
    if (this.stopped) return;
    clearTimeout(this.wsTimer);
    const old = this.sock;                            // el anterior se suelta sin esperar a su cierre
    this.sock = null;
    try { old?.close(); } catch { /* nada */ }
    let ws, ping;
    try { ws = new WebSocket(this.wsUrl); } catch (e) { return this.#reconnect(e); }
    this.sock = ws;
    ws.onopen = () => {
      if (this.sock !== ws) return;
      this.alive = Date.now();
      this.seq = 0;
      ws.send(JSON.stringify({ action: 'init' }));
      ws.send(JSON.stringify({ action: 'want', data: ['blocks', 'stats', 'mempool-blocks'] }));
      ws.send(JSON.stringify({ 'track-mempool-block': 0 }));
      ping = setInterval(() => {                      // un latido por socket (se apaga con su cierre)
        if (Date.now() - this.alive > STALE_MS) return this.#lost(ws);   // conexión colgada
        if (ws.readyState === 1) ws.send(JSON.stringify({ action: 'ping' }));
      }, 30000);
      this.#ws(true);
    };
    ws.onmessage = ev => {
      if (this.sock !== ws) return;
      this.alive = Date.now();
      this.retry = 0;                                 // solo una conexión que habla reinicia el backoff
      try {
        if (typeof ev.data !== 'string' || ev.data.length > MAX_WS) throw new Error('mensaje no válido o demasiado grande');
        this.#message(JSON.parse(ev.data));
      }
      catch (e) { if (!this.warned) { this.warned = true; console.warn('live-blocks: mensaje del WebSocket ignorado:', e.message); } }
    };
    ws.onclose = () => {
      clearInterval(ping);
      if (this.sock !== ws) return;
      this.sock = null;
      this.#ws(false);
      this.#reconnect();
    };
    ws.onerror = () => { try { ws.close(); } catch { /* nada */ } };
  }

  // Da por perdida la conexión sin esperar al evento de cierre (que en una conexión colgada
  // puede tardar minutos) y programa la reconexión.
  #lost(ws) {
    if (!ws || this.sock !== ws) return;
    this.sock = null;
    try { ws.close(); } catch { /* nada */ }          // su onclose apaga el latido
    this.#ws(false);
    this.#reconnect();
  }

  #message(m) {
    if (!m || typeof m !== 'object') return;
    // el orden importa: primero el bloque y luego el delta del bloque proyectado
    if (Array.isArray(m.blocks)) this.#ingest(m.blocks);
    if (m.block) this.#newBlock(m.block);
    const p = m['projected-block-transactions'];
    if (p && (p.index ?? 0) === 0) this.#projection(p);
    if (m.mempoolInfo) this.#mempool(m.mempoolInfo.size, m.mempoolInfo.bytes);
    if (m.vBytesPerSecond != null && Number.isFinite(+m.vBytesPerSecond)) this.emit('inflow', +m.vBytesPerSecond);
    if (m.fees) this.#fees(m.fees);
    if (m['mempool-blocks']) this.#projected(m['mempool-blocks']);
    if (Array.isArray(m.transactions)) this.#fresh(m.transactions);
    if (m.conversions && typeof m.conversions === 'object') this.emit('price', numbers(m.conversions, ['USD']));
  }

  #reconnect(err) {
    if (this.stopped) return;
    if (err) this.lastErr = err;
    clearTimeout(this.wsTimer);
    const ms = Math.min(30000, 1000 * 2 ** this.retry++) * (0.8 + Math.random() * 0.4);
    this.wsTimer = setTimeout(() => this.#connect(), document.hidden ? Math.max(ms, 15000) : ms);
  }

  #projection(p) {
    if (Array.isArray(p.blockTransactions)) {
      this.seq = p.sequence ?? 0;
      this.emit('projection', { full: normTxs(p.blockTransactions) });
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
      added: normTxs(d.added),
      removed: cap(d.removed, MAX_TXS).map(r => (typeof r === 'string' ? r : r?.txid)).filter(id => TXID.test(id)),
      changed: cap(d.changed, MAX_TXS).map(normChange).filter(c => TXID.test(c.txid)),
    });
  }

  // ---------- bloques: nuevos, perdidos y reorgs ----------
  // Lista de bloques recientes (REST inicial, init del WebSocket o relleno de huecos).
  // Devuelve false si la lista no contiene ningún bloque válido.
  #ingest(list) {
    list = normBlocks(list).sort((a, b) => b.height - a.height);
    if (!list.length) return false;
    const top = list[0];
    const reorg = list.some(b => this.hashes.has(b.height) && this.hashes.get(b.height) !== b.id);
    const newer = !this.tip || top.height > this.tip.height;
    list.forEach(b => this.hashes.set(b.height, b.id));
    this.#prune();
    this.emit('blocks', list);
    if (this.tip && (newer || reorg) && top.id !== this.tip.id) this.#setTip(top, reorg);
    else if (!this.tip) this.tip = top;
    return true;
  }

  #newBlock(b) {
    if (!(b = normBlock(b))) return;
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
    if (gap) this.json('/api/v1/blocks/' + b.height).then(l => { l = normBlocks(l); if (l.length) this.emit('blocks', l); }).catch(() => {});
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
      const h = +(await this.json('/api/blocks/tip/height', 10000, 'text'));
      if (!Number.isInteger(h)) throw badFormat('/api/blocks/tip/height');
      if (this.tip && h > this.tip.height) this.#ingest(await this.json('/api/v1/blocks/' + h));
      this.#rest(true);
    } catch (e) { this.#rest(false, e); }
  }

  // ---------- txs nuevas (muestra) ----------
  async #poll() {
    if (this.stopped || this.polling) return;                 // nunca dos sondeos a la vez
    clearTimeout(this.pollTimer);
    let wait = this.pollMs;
    if (!document.hidden) {                                   // en segundo plano no gastamos red
      this.polling = true;
      try {
        const list = await this.json('/api/mempool/recent', 10000);
        if (!Array.isArray(list)) throw badFormat('/api/mempool/recent');
        this.#fresh(list);
        this.pollFails = 0;
        this.#rest(true);
      } catch (e) {
        // si el servidor falla (o limita peticiones) no se le insiste cada 2 s: 4, 8, 16, 32 s
        wait = this.pollMs * 2 ** (this.pollFails = Math.min(4, (this.pollFails || 0) + 1));
        this.#rest(false, e);
      }
      this.polling = false;
    }
    if (!this.stopped) this.pollTimer = setTimeout(() => this.#poll(), wait);
  }

  #fresh(list) {
    const fresh = normTxs(list, 2000).filter(t => !this.seen.has(t.txid));
    for (const t of fresh) this.seen.add(t.txid);
    if (this.seen.size > 20000) {                             // acotar memoria en sesiones largas
      const it = this.seen.values();
      for (let i = 0; i < 10000; i++) this.seen.delete(it.next().value);
    }
    if (fresh.length) this.emit('tx', fresh);
  }

  // ---------- una transacción (vista de detalle) ----------
  // Lanza un error con status 404 si el servidor no la conoce.
  async fetchTx(txid) {
    const t = normFullTx(await this.json(`/api/tx/${txid}`, 20000, 'json', MAX_BIG));
    if (!t) throw badFormat('/api/tx/…');
    return t;
  }
  async fetchTxStatus(txid) { return normStatus(await this.json(`/api/tx/${txid}/status`, 10000)); }
  // Opcionales (no todas las instancias los tienen): devuelven null si faltan o fallan.
  async fetchCpfp(txid) {
    try {
      const c = await this.json(`/api/v1/cpfp/${txid}`, 10000);
      const best = TXID.test(c?.bestDescendant?.txid) ? [c.bestDescendant] : [];
      return { rate: opt(c?.effectiveFeePerVsize), ancestors: normRel(c?.ancestors), descendants: normRel(c?.descendants?.length ? c.descendants : best) };
    } catch { return null; }
  }
  async fetchOutspends(txid) {
    try {
      const l = await this.json(`/api/tx/${txid}/outspends`, 10000);
      return Array.isArray(l) ? cap(l, MAX_IO).map(o => ({ spent: o?.spent === true, txid: TXID.test(o?.txid) ? o.txid : null })) : null;
    } catch { return null; }
  }
  async fetchBlockMeta(hash) {
    try { return normBlock(await this.json(`/api/v1/block/${hash}`, 10000)); } catch { return null; }
  }

  // Todas las txs de un bloque: [{txid, fee, vsize, value, rate}]; la primera es la coinbase.
  async fetchBlockSummary(hash) {
    let err;
    for (let i = 0; i < 3; i++) {
      if (i) await sleep(1500 * i * i);
      try {
        const txs = normTxs(await this.json(`/api/v1/block/${hash}/summary`, 30000, 'json', MAX_BIG));
        if (!txs.length) throw badFormat(`/api/v1/block/${hash.slice(0, 8)}…/summary`);
        return txs;
      } catch (e) { err = e; if (e.kind === 'format' || (e.status >= 400 && e.status < 500)) break; }
    }
    try {
      // Fallback para instancias antiguas: solo txids (tamaños desconocidos).
      const ids = await this.json(`/api/block/${hash}/txids`, 30000);
      if (!Array.isArray(ids) || !ids.length) throw err;
      return cap(ids, MAX_TXS).filter(id => TXID.test(id)).map(txid => ({ txid, fee: 0, vsize: 0, value: 0, rate: 0, unknown: true }));
    } catch { throw err; }
  }
}

// Valida y normaliza la URL del servidor (venga de ?api=, del diálogo ⚙ o de localStorage).
// Devuelve null si no vale; así un `javascript:` o un `data:` nunca llegan a un enlace.
//   · solo https://. http:// se admite para localhost / 127.x / [::1] (tu nodo en desarrollo) y,
//     si esta misma página se sirve por http (una copia en tu red local), para cualquier host:
//     ahí no hay TLS que degradar. Desde una página https el navegador lo bloquearía igualmente.
//   · sin credenciales (usuario:clave@), sin consulta ni ancla; se quitan las barras finales y el
//     sufijo /api o /api/v1. Sin esquema se asume https (http para localhost).
const LOCAL = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i;
export function parseApi(raw) {
  let s = String(raw ?? '').trim();
  if (!s || s.length > 2048) return null;
  if (!/^[a-z][a-z\d+.-]*:/i.test(s) || /^[^/]+:\d+(\/|$)/.test(s)) s = (LOCAL.test(s.match(/^(\[[^\]]*\]|[^:/]*)/)[0]) ? 'http://' : 'https://') + s;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (!u.hostname || u.username || u.password) return null;
  const plain = u.protocol === 'http:' && (LOCAL.test(u.hostname) || globalThis.location?.protocol === 'http:');
  if (u.protocol !== 'https:' && !plain) return null;
  return (u.origin + u.pathname).replace(/\/+$/, '').replace(/\/api(\/v1)?$/i, '').replace(/\/+$/, '');
}
