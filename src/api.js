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

import { cutFromVsizes, poolShare } from './calc.js';
import { T } from './i18n.js';
import { hints, asm, pubKeyOf, pqsb } from './script.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const STALE_MS = 60000;             // sin un solo mensaje (ni pong) en este tiempo, el WebSocket se da por colgado
// Respaldo automático (ver #strike y #probe): el principal se da por caído al sumar FAIL_POINTS
// en FAIL_WINDOW; estando en el respaldo, se le sondea con calma hasta que responde bien
const FAIL_WINDOW = 120000, FAIL_POINTS = 3;
// Lentitud: una petición ligera (cifras, altura) que tarda más de SLOW_MS en empezar a contestar
// cuenta como tropiezo del principal ('lento'); varias seguidas llevan al respaldo como cualquier fallo.
const SLOW_MS = 3500, LIGHT = /^\/api\/(mempool$|blocks\/tip\/|v1\/fees\/|v1\/blocks$)/;
const PROBE_MS = 60000, PROBE_MAX = 600000, PROBE_GOOD = 2;
// El WebSocket de mempool ya trae las txs recién llegadas (`transactions`, con `want: stats`). Mientras
// llegan por ahí, el sondeo REST de /api/mempool/recent solo acompaña: uno cada POLL_CALM en vez de cada 2 s
// (lo que más pesa sobre un nodo propio). Si el servidor no las manda, o deja de mandarlas, todo sigue como antes.
const POLL_CALM = 15000, WS_TX_FRESH = 10000;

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
const HEDGE_MS = 3000;              // si el principal tarda más en dar una tx, la misma petición sale también al respaldo
const HEDGE_HOT = 60000;            // …y tras ganar el respaldo, durante este rato sale casi a la vez (el principal va lento)
const TX_MS = 9000;                 // plazo de una consulta de la vista de tx (la vista reintenta una vez); con `slow`, hasta las cabeceras
// Una tx entera puede pesar megas: con `slow`, el plazo de json() cuenta hasta que el servidor empieza a
// contestar, y el cuerpo tiene el tiempo que pide su tamaño. Se corta si pasa el plazo sin llegar nada o si,
// descontado ese plazo, baja a menos de MIN_BPS de media (3G lento son ~50 kB/s): con el tope de MAX_BIG,
// un servidor que gotea no retiene la descarga más de ~16 min.
const MIN_BPS = 25e3;
const SLOW_OLD_MS = 300000;         // cuánto se recuerda que al principal le cuestan los bloques antiguos (ver fetchBlockSummary)
const TX_TTL = 20000, TX_TTL_OK = 600000;   // caché en memoria de txs: breve si esperan, larga si ya están en un bloque
const TX_KEEP = 48;                 // …y acotada
const MAX_IO = 20000;               // entradas o salidas de una tx
const cap = (list, max) => (Array.isArray(list) ? (list.length > max ? list.slice(0, max) : list) : []);
const badFormat = path => Object.assign(new Error(T`respuesta no válida en ${path} (¿es una API de mempool?)`), { kind: 'format' });

// Las txs llegan como objetos o (instancias recientes) como arrays comprimidos:
// [txid, fee, vsize, value, rate, flags, time, …]. Devuelve null si no hay txid.
export const TXID = /^[0-9a-f]{64}$/;

// Qué se ha pedido en esta sesión y a quién (para «Qué ve tu servidor» en ⚙). Solo en memoria, y
// solo la forma de la ruta: los txids, hashes, direcciones y números se sustituyen al apuntar, así
// que aquí nunca queda ninguno. quién: 'main' (principal), 'backup' (respaldo), 'beyond' («Mirar
// más allá»), 'review' («Revisar mi tx») o 'test' («Probar conexión»).
const asked = new Map();
const shape = p => String(p).split('?')[0].replace(/\/address\/[^/]+/, T`/address/:dirección`).replace(/[0-9a-f]{64}/gi, ':id').replace(/\/\d+(?=\/|$)/g, '/:n').slice(0, 60);
function noted(who, path) { const k = who + ' ' + shape(path); if (asked.size < 200 || asked.has(k)) asked.set(k, (asked.get(k) || 0) + 1); }
export const requestLog = () => [...asked].map(([k, n]) => ({ who: k.slice(0, k.indexOf(' ')), path: k.slice(k.indexOf(' ') + 1), n }));
export function normTx(t) {
  const a = Array.isArray(t);
  const txid = a ? t[0] : t?.txid;
  if (!TXID.test(txid)) return null;
  const fee = num(a ? t[1] : t.fee), vsize = num(a ? t[2] : t.vsize), value = a ? t[3] : t.value;
  return { txid, fee, vsize, value: value == null ? null : num(value),
           rate: opt(a ? t[4] : t.rate) ?? (vsize ? fee / vsize : 0), time: opt(a ? t[6] : t.time), flags: opt(a ? t[5] : t.flags) };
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
// Cómo se gasta una entrada Taproot (BIP 341): con la clave (un elemento en el testigo, sin contar
// el anexo) o enseñando un script (dos o más). Del testigo no se guarda nada más.
const tapPath = (type, w) => {
  if (type !== 'v1_p2tr' || !Array.isArray(w) || !w.length) return null;
  const annex = w.length >= 2 && typeof w[w.length - 1] === 'string' && w[w.length - 1].startsWith('50');
  return w.length - (annex ? 1 : 0) >= 2 ? 'script' : 'key';
};
// ¿Gasta un script PQSB (script.js)? Solo se mira lo largo: el witnessScript (SegWit) o el script de una
// salida de tipo no estándar (Legacy, que no cabe en `asm` de normOut). Ambos, acotados; si el servidor
// no da el asm, se lee del hex (también acotado). Del testigo solo se cuentan sus elementos.
const ONE_KEY = new Set(['v0_p2wpkh', 'p2sh', 'p2pkh']);     // tipos que firman con una clave sola (P2SH, solo si envuelve un P2WPKH)
const STD = new Set(['v0_p2wpkh', 'v0_p2wsh', 'v1_p2tr', 'p2pkh', 'p2sh', 'p2pk', 'multisig', 'op_return', 'anchor', 'p2a']);
const postQ = i => {
  const w = Array.isArray(i?.witness) ? i.witness : [], last = typeof w[w.length - 1] === 'string' ? w[w.length - 1] : '';
  const items = Math.min(w.length, 10000), type = i?.prevout?.scriptpubkey_type;
  if (type === 'v0_p2wsh' && items >= 20) {
    const ws = str(i?.inner_witnessscript_asm, 20000) || asm(last.slice(0, 20000));
    return ws.length >= 2000 ? pqsb({ ws, items, bytes: Math.floor(Math.min(last.length, 40000) / 2) }) : null;
  }
  const hex = str(i?.prevout?.scriptpubkey, 20000);
  if (items || STD.has(type) || hex.length < 2000 || typeof i?.scriptsig !== 'string') return null;
  return pqsb({ spk: str(i?.prevout?.scriptpubkey_asm, 60000) || asm(hex), bytes: hex.length / 2, ss: Math.floor(Math.min(i.scriptsig.length, 40000) / 2) });
};
export function normFullTx(t) {
  if (!t || !TXID.test(t.txid)) return null;
  return {
    txid: t.txid, version: num(t.version), locktime: num(t.locktime), size: num(t.size), weight: num(t.weight), fee: num(t.fee),
    status: normStatus(t.status), served: true,       // datos de las entradas puestos por el servidor (privacy.js los contrasta)
    nIn: Array.isArray(t.vin) ? t.vin.length : 0, nOut: Array.isArray(t.vout) ? t.vout.length : 0,   // reales, aunque la lista se acote
    vin: cap(t.vin, MAX_IO).map(i => ({ ...normOut(i?.prevout), txid: TXID.test(i?.txid) ? i.txid : null, vout: num(i?.vout),
      coinbase: i?.is_coinbase === true, sequence: opt(i?.sequence) ?? 0xffffffff, witness: Array.isArray(i?.witness) && i.witness.length > 0,
      scriptsig: str(i?.scriptsig, 600), tap: tapPath(i?.prevout?.scriptpubkey_type, i?.witness),
      pk: ONE_KEY.has(i?.prevout?.scriptpubkey_type) ? pubKeyOf(i?.witness, asm(str(i?.scriptsig, 600))) : null,   // para contrastar los datos (privacy.js)
      pq: postQ(i),                                                      // firma poscuántica experimental (PQSB, script.js) o null
      ...hints(str(i?.inner_witnessscript_asm, 20000) || str(i?.inner_redeemscript_asm, 20000)) })),   // multifirma, sobre de datos, HTLC (ver script.js)
    vout: cap(t.vout, MAX_IO).map(normOut),
  };
}
const normRel = list => (Array.isArray(list) ? list : []).filter(a => TXID.test(a?.txid)).slice(0, 25)
  .map(a => ({ txid: a.txid, fee: num(a.fee), weight: num(a.weight) }));

// Próximos bloques estimados (mempool-blocks).
// El primer percentil marca el corte. Si falta, promover el siguiente
// sobrestimaría la presión y convertir null en cero la subestimaría.
function projectedRange(input) {
  const range = cap(input, 16).map(v =>
    typeof v === 'number' || typeof v === 'string' && v.trim() ? Number(v) : NaN);
  const valid = v => Number.isFinite(v) && v >= 0;
  return valid(range[0]) ? range.filter(valid) : [];
}
export const normProjected = list => (Array.isArray(list) ? cap(list, 16).filter(p => p && typeof p === 'object').map(p => ({
  blockVSize: num(p.blockVSize), nTx: num(p.nTx), medianFee: num(p.medianFee), totalFees: num(p.totalFees),
  feeRange: projectedRange(p.feeRange),
})).filter(p => p.blockVSize > 0) : null);
// Fees recomendadas y precio: solo cifras.
// fee_histogram de /api/mempool: [[fee, vbytes], …] de más a menos fee, acotado y saneado
const normHist = h => {
  const out = [];
  for (const x of cap(h, 600)) if (Array.isArray(x) && Number.isFinite(+x[0]) && +x[0] >= 0 && Number.isFinite(+x[1]) && +x[1] > 0) out.push([+x[0], +x[1]]);
  return out.length ? out.sort((a, b) => b[0] - a[0]) : undefined;
};
const numbers = (o, keys) => Object.fromEntries(keys.map(k => [k, opt(o[k])]).filter(([, v]) => v != null && v >= 0));

// Cuerpo de una respuesta como texto, leyendo como mucho `max` bytes (null si se pasa): un
// servidor que mande gigas no llega a llenar la memoria de la pestaña.
// `grace` (ms, opcional): el cuerpo se lee a su ritmo (ver MIN_BPS) en vez de contra el plazo de quien llama.
async function limited(r, max, ctl, grace = 0) {
  const t0 = Date.now();
  let n = 0, text = '', timer = 0;
  // lo que queda: `grace` sin que llegue nada, o la media por debajo de MIN_BPS (lo que antes ocurra)
  const pace = () => { clearTimeout(timer); if (grace) timer = setTimeout(() => ctl.abort(), Math.max(0, Math.min(grace, t0 + grace + n / MIN_BPS * 1000 - Date.now()))); };
  try {
    if (!r.body?.getReader) { n = Math.min(max, +r.headers.get('content-length') || max); pace(); const t = await r.text(); return t.length > max ? null : t; }
    const reader = r.body.getReader(), dec = new TextDecoder();
    for (;;) {
      pace();
      const { done, value } = await reader.read();
      if (done) return text + dec.decode();
      if ((n += value.byteLength) > max) { ctl.abort(); return null; }
      text += dec.decode(value, { stream: true });
    }
  } finally { clearTimeout(timer); }
}

// Retry-After en segundos (0 si no viene o no se puede leer por CORS), con tope de 15 min
const retryAfter = r => { const v = +r.headers.get('retry-after'); return Number.isFinite(v) && v > 0 ? Math.min(v, 900) : 0; };
const flaky = e => e?.kind === 'network' || e?.status >= 500 || e?.status === 429;   // fallos que cuentan como «caído»

export class MempoolSource extends Emitter {
  // base: servidor principal. backup: servidor de respaldo (opcional). auto: si se conmuta solo
  // al respaldo cuando el principal cae (si no, solo a mano con useBackup()).
  constructor({ base, backup = null, auto = false, pollMs = 2000 }) {
    super();
    this.primary = base.replace(/\/+$/, '');          // ya validada y sin /api (parseApi)
    this.backup = backup && backup.replace(/\/+$/, '') !== this.primary ? backup.replace(/\/+$/, '') : null;
    this.auto = !!auto && !!this.backup;
    this.onBackup = false;
    this.gen = 0;                   // cambia con cada conmutación: las respuestas del servidor anterior se descartan
    this.strikes = [];              // fallos recientes del principal [{t, n}]
    this.flaps = 0;                 // conmutaciones seguidas (alargan el sondeo de vuelta)
    this.probeOk = 0; this.probeFails = 0; this.returnReady = false;
    this.#point(this.primary);
    this.pollMs = pollMs;
    this.seen = new Set();          // txids ya emitidos como 'tx' (acotado)
    this.hashes = new Map();        // altura → hash de los últimos bloques (reorgs)
    this.tip = null;
    this.retry = 0;
    this.seq = 0;                   // secuencia de deltas del bloque proyectado
    this.lastResync = 0;
    this.alive = 0;                 // último mensaje recibido por el WebSocket
    this.wsd = { tries: 0, opens: 0, closes: 0, lost: 0 };   // solo cifras para «Copiar diagnóstico» (línea WS:)
    this.memo = new Map();          // caché en memoria de las txs consultadas (ver #memo)
    this.slowAt = 0;                // última vez que el respaldo contestó una tx antes que el principal
    this.wsTxAt = 0;                // última vez que el WebSocket trajo txs nuevas (ver POLL_CALM)
    this.slowOldAt = 0;             // última vez que el principal agotó el plazo con un bloque antiguo (caduca: SLOW_OLD_MS)
  }
  #point(http) {
    this.http = http;
    this.wsUrl = http.replace(/^http/, 'ws') + '/api/v1/ws';
    this.explorer = http;
  }

  // fetch (JSON, o texto con as = 'text') con timeout, tamaño máximo y errores legibles
  // `stop` (AbortSignal, opcional) la cancela desde fuera: el error lleva `stopped`. `tag` ('wallet') la
  // apunta aparte en «Qué ve tu servidor» (las de «Carteras (xpub)»). `slow`: `ms` cuenta solo hasta que el
  // servidor empieza a contestar; el cuerpo (una tx de varios megas por 3G) va a su ritmo (ver MIN_BPS).
  async json(path, ms = 15000, as = 'json', max = MAX_BODY, base = this.http, stop = null, who = null, tag = '', slow = false) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    const late = () => Object.assign(new Error(T`sin respuesta en ${ms / 1000} s (${path})`), stop?.aborted ? { kind: 'network', stopped: true } : { kind: 'network', late: true });
    const halt = () => ctl.abort();
    if (stop?.aborted) halt(); else stop?.addEventListener('abort', halt, { once: true });
    const t0 = performance.now();
    try {
      let r;
      noted(who || (path.startsWith('/api/address/') ? 'beyond' : base === this.primary ? 'main' : 'backup'), tag === 'wallet' ? 'wallet ' + path : path);
      try { r = await fetch(base + path, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: tag === 'history' ? 'error' : 'follow' }); }
      catch {
        if (ctl.signal.aborted) throw late();
        // una página https no puede hablar con un servidor http (salvo localhost): lo bloquea el navegador
        const mixed = location.protocol === 'https:' && /^http:\/\/(?!localhost[:/]|127\.)/i.test(base + '/');
        throw Object.assign(new Error(mixed
          ? T`el navegador bloquea un servidor http:// desde una página https:// (usa https)`
          : T`no se pudo conectar (servidor caído, URL incorrecta o CORS bloqueado)`), { kind: 'network' });
      }
      if (!r.ok) throw Object.assign(new Error(T`el servidor respondió HTTP ${r.status} en ${path}`), { status: r.status, retryAfter: retryAfter(r) });
      if (base === this.http && LIGHT.test(path)) this.#took(performance.now() - t0);
      const big = () => Object.assign(new Error(T`respuesta demasiado grande en ${path}`), { kind: 'format', big: true });
      if (+r.headers.get('content-length') > max) { ctl.abort(); throw big(); }
      try {
        if (slow) clearTimeout(timer);                // ha empezado a contestar a tiempo: desde aquí manda el ritmo del cuerpo
        const text = await limited(r, max, ctl, slow ? ms : 0);
        if (text == null) throw big();
        return as === 'text' ? text : JSON.parse(text);
      } catch (e) { throw e.kind ? e : ctl.signal.aborted ? late() : badFormat(path); }
    } finally { clearTimeout(timer); stop?.removeEventListener('abort', halt); }
  }

  // Petición «con cobertura» para lo que alguien está esperando a ver (la vista de una tx). Sale
  // hacia el servidor activo; si a los HEDGE_MS no ha contestado (o falla antes por red, 5xx o 429),
  // la misma petición sale además hacia el respaldo: gana la primera respuesta válida y la otra se
  // cancela. Solo con el respaldo automático activado: sin él, nunca se consulta a un tercero.
  // Una respuesta 4xx del principal (p. ej. 404) es una respuesta: no se le pregunta a nadie más.
  // `via: 'backup'` la pide solo al respaldo (lo decide quien mira, con un botón).
  hedged(path, { ms = TX_MS, as = 'json', max = MAX_BODY, via = null, slow = false } = {}) {
    if (via === 'backup' && this.backup && !this.onBackup) return this.json(path, ms, as, max, this.backup, null, null, '', slow);
    const alt = this.auto && !this.onBackup ? this.backup : null;
    if (!alt) return this.json(path, ms, as, max, this.http, null, null, '', slow);
    return new Promise((resolve, reject) => {
      const t0 = performance.now(), ctl = [new AbortController(), new AbortController()];
      let done = false, second = false, e0 = null, e1 = null, timer = 0;
      const end = (fn, v) => { done = true; clearTimeout(timer); ctl[0].abort(); ctl[1].abort(); fn(v); };
      const fail = (i, e) => {
        if (done) return;
        if (i) { e1 = e; if (e0) end(reject, Object.assign(e0, { both: true })); return; }   // el respaldo falla antes: se espera al principal
        e0 = e;
        if (e.status >= 400 && e.status < 500 && e.status !== 429) return end(reject, e);    // respuesta definitiva del principal
        if (!second) hedge(); else if (e1) end(reject, Object.assign(e0, { both: true }));   // los dos han fallado: cuenta el error del principal
      };
      const run = (i, base, left) => this.json(path, left, as, max, base, ctl[i].signal, null, '', slow).then(v => {
        if (done) return;
        this.slowAt = i ? Date.now() : 0;          // ha ganado el respaldo: durante un rato la cobertura sale casi a la vez
        if (i) this.#strike(1, 'lento');
        end(resolve, v);
      }, e => fail(i, e));
      const hedge = () => { if (done || second) return; second = true; clearTimeout(timer); run(1, alt, Math.max(4000, ms - (performance.now() - t0))); };
      timer = setTimeout(hedge, Date.now() - this.slowAt < HEDGE_HOT ? 250 : Math.min(HEDGE_MS, ms));
      run(0, this.http, ms);
    });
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
    clearTimeout(this.pollTimer); clearTimeout(this.bootTimer); clearTimeout(this.wsTimer); clearTimeout(this.probeTimer);
    document.removeEventListener('visibilitychange', this.onVis);
    removeEventListener('online', this.onVis);
    this.#lost(this.sock);
  }

  // ---------- salud: latencia, lentitud y comparación con el otro servidor ----------
  // Lo que tarda el servidor activo en empezar a contestar una petición ligera (media móvil).
  #took(ms) {
    this.restMs = this.restMs == null ? ms : this.restMs * 0.5 + ms * 0.5;
    this.restAt = Date.now();
    if (ms < SLOW_MS || document.hidden || navigator.onLine === false) { if (ms < SLOW_MS / 2) this.slowRun = 0; return; }
    const now = Date.now();
    if (now - (this.slowHit || 0) < 20000) return;   // varias peticiones lentas a la vez cuentan una
    this.slowHit = now; this.slowRun = (this.slowRun || 0) + 1;
    if (this.onBackup) return;
    if (this.auto) this.#strike(1, 'lento');
    else if (this.slowRun >= 3 && now - (this.slowSaid || 0) > 600000) { this.slowSaid = now; this.emit('slow', { ms: Math.round(this.restMs) }); }
  }
  // Para el panel de estado de ⚙. Sin nombres de servidor: solo cifras.
  health() {
    return { state: this.lastState || 'connecting', onBackup: this.onBackup, auto: this.auto, why: this.onBackup ? this.why : null,
      wsd: { ...this.wsd, now: Date.now(), alive: this.alive || 0 },
      ws: !!this.wsOk, wsMs: this.wsOk ? this.wsMs ?? null : null, restMs: this.restMs == null ? null : Math.round(this.restMs), restAge: this.restAt ? Date.now() - this.restAt : null,
      slow: this.restMs != null && this.restMs >= SLOW_MS, height: this.tip?.height ?? null };
  }
  // La altura del otro servidor (el respaldo, o el principal si se está en el respaldo), para saber
  // si el activo va al día. Con el respaldo apagado no se pregunta a nadie: devuelve null.
  async peer() {
    const other = this.onBackup ? this.primary : this.auto ? this.backup : null;
    if (!other) return null;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000), t0 = performance.now();
    try {
      noted(other === this.primary ? 'main' : 'backup', '/api/blocks/tip/height');
      const r = await fetch(other + '/api/blocks/tip/height', { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const h = +(await limited(r, 32, ctl));
      if (!Number.isInteger(h) || h < 0) throw new Error('formato');
      return { height: h, ms: Math.round(performance.now() - t0) };
    } catch { return { height: null, ms: null }; }
    finally { clearTimeout(timer); }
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
    const g = this.gen, first = !this.tip && this.auto && !this.onBackup;   // con respaldo, la primera carga no espera 15 s
    try {
      const list = await this.json('/api/v1/blocks', first ? 8000 : 15000);
      if (g !== this.gen) return;
      if (!this.#ingest(list)) throw badFormat('/api/v1/blocks');
      this.#rest(true);
      this.boots = 0;
      this.#refreshStats();
    } catch (e) {
      if (g !== this.gen) return;
      console.warn('live-blocks:', e.message);
      this.#rest(false, e);
      this.#strike(this.tip ? 1 : FAIL_POINTS, 'no carga');             // sin nada que enseñar: al respaldo ya
      if (g !== this.gen) return;
      this.bootTimer = setTimeout(() => this.#bootstrap(), Math.min(30000, 2000 * 2 ** (this.boots = (this.boots || 0) + 1)));
    }
  }

  // Emisiones saneadas: si el dato no tiene la forma esperada, no se emite.
  #fees(f) { if (f && typeof f === 'object') this.emit('fees', numbers(f, ['fastestFee', 'halfHourFee', 'hourFee', 'economyFee', 'minimumFee'])); }
  #projected(list) { const p = normProjected(list); if (p) this.emit('projected', p); }
  #mempool(count, vsize, hist) { if (Number.isFinite(+count) && Number.isFinite(+vsize)) this.emit('mempool', { count: +count, vsize: +vsize, hist: normHist(hist) }); }

  // La cola por tramos de fee (fee_histogram de /api/mempool; el WebSocket no lo trae). Se pide
  // solo cuando la interfaz va a dibujarlo. Devuelve si el servidor lo da.
  async histogram() {
    const g = this.gen;
    try {
      const m = await this.json('/api/mempool');
      if (g !== this.gen) return false;
      this.#mempool(m?.count, m?.vsize, m?.fee_histogram);
      return !!normHist(m?.fee_histogram);
    } catch { return false; }
  }

  // Pide ya las cifras (fees, bloques estimados, mempool): para un «Reintentar» del usuario.
  refresh() { this.#refreshStats(); }
  // «Reintentar» sin nada en pantalla: se vuelve a intentar todo ya (bloques, WebSocket, sondeo), sin
  // recargar la página, que sin red se quedaría en blanco.
  retryNow() { if (this.stopped) return; this.boots = 0; this.retry = 0; this.#bootstrap(); this.#connect(); this.#poll(); }

  #refreshStats() {
    const g = this.gen, same = f => v => { if (g === this.gen) f(v); };
    this.json('/api/v1/fees/recommended').then(same(f => this.#fees(f))).catch(() => {});
    this.json('/api/v1/fees/mempool-blocks').then(same(p => this.#projected(p))).catch(() => {});
    this.json('/api/mempool').then(same(m => this.#mempool(m?.count, m?.vsize, m?.fee_histogram))).catch(() => {});
  }

  #slowTick() {
    if (document.hidden) return;
    if (!this.wsOk) { this.#checkTip(); this.#refreshStats(); }   // sin WebSocket: sondeo de respaldo
    else { const g = this.gen; this.json('/api/v1/fees/mempool-blocks').then(p => { if (g === this.gen) this.#projected(p); }).catch(() => {}); }
  }

  // ---------- WebSocket ----------
  #connect() {
    if (this.stopped) return;
    clearTimeout(this.wsTimer);
    const old = this.sock;                            // el anterior se suelta sin esperar a su cierre
    this.sock = null;
    try { old?.close(); } catch { /* nada */ }
    let ws, ping, mute, got = false;
    noted(this.http === this.primary ? 'main' : 'backup', 'ws /api/v1/ws');
    try { ws = new WebSocket(this.wsUrl); } catch (e) { return this.#reconnect(e); }
    this.sock = ws;
    this.wsd.tries++;
    // un servidor que ni acepta ni rechaza dejaría el socket «conectando» minutos
    const opening = setTimeout(() => { if (ws.readyState === 0) this.#lost(ws); }, 8000);
    ws.onopen = () => {
      clearTimeout(opening);
      if (this.sock !== ws) return;
      const t0 = this.alive = Date.now();
      this.wsd.opens++; this.wsd.openAt = t0;
      // un mempool contesta al init al momento: si abre y calla, no sirve (proxy que no retransmite…)
      mute = setTimeout(() => { if (this.sock === ws && !got) this.#lost(ws); }, 10000);
      let beat = t0;
      this.seq = 0;
      ws.send(JSON.stringify({ action: 'init' }));
      ws.send(JSON.stringify({ action: 'want', data: ['blocks', 'stats', 'mempool-blocks'] }));
      ws.send(JSON.stringify({ 'track-mempool-block': 0 }));
      const beatNow = () => { if (this.sock === ws && ws.readyState === 1) { this.pingAt = performance.now(); ws.send(JSON.stringify({ action: 'ping' })); } };
      ping = setInterval(() => {                      // un latido por socket (se apaga con su cierre)
        const now = Date.now(), slept = now - beat > 45000;       // el propio temporizador se paró: equipo suspendido
        beat = now;
        if (now - this.alive > STALE_MS) {                         // conexión colgada: abierta pero sin datos
          if (!slept) this.#strike(FAIL_POINTS - 1, 'sin datos');   // casi definitivo: un fallo más y al respaldo
          return this.#lost(ws);
        }
        beatNow();
      }, 20000);
      setTimeout(beatNow, 8000);                      // la primera medida de ida y vuelta, pasado el aluvión inicial
      this.#ws(true);
    };
    ws.onmessage = ev => {
      if (this.sock !== ws) return;
      this.alive = Date.now(); got = true;
      this.retry = 0;                                 // solo una conexión que habla reinicia el backoff
      try {
        if (typeof ev.data !== 'string' || ev.data.length > MAX_WS) throw new Error(T`mensaje no válido o demasiado grande`);
        this.#message(JSON.parse(ev.data));
      }
      catch (e) { if (!this.warned) { this.warned = true; console.warn('live-blocks: mensaje del WebSocket ignorado:', e.message); } }
    };
    ws.onclose = ev => {
      this.wsd.closes++; this.wsd.closeAt = Date.now(); this.wsd.code = ev?.code;
      clearInterval(ping); clearTimeout(opening); clearTimeout(mute);
      if (this.sock !== ws) return;
      this.sock = null;
      this.#ws(false);
      const g = this.gen;
      this.#strike(1, 'WebSocket');
      if (g === this.gen) { this.#reconnect(); this.#hurry(); }
    };
    ws.onerror = () => { try { ws.close(); } catch { /* nada */ } };
  }

  // Da por perdida la conexión sin esperar al evento de cierre (que en una conexión colgada
  // puede tardar minutos) y programa la reconexión.
  #lost(ws) {
    if (!ws || this.sock !== ws) return;
    this.wsd.lost++; this.wsd.lostAt = Date.now();
    this.sock = null;
    try { ws.close(); } catch { /* nada */ }          // su onclose apaga el latido
    this.#ws(false);
    if (this.stopped) return;
    const g = this.gen;
    this.#strike(1, 'WebSocket');
    if (g === this.gen) { this.#reconnect(); this.#hurry(); }
  }

  // ---------- respaldo automático ----------
  // Cada fallo del principal suma puntos; al llegar a FAIL_POINTS dentro de FAIL_WINDOW se pasa
  // al respaldo. Un tropiezo suelto caduca solo (histéresis); con la pestaña oculta o sin red en
  // el equipo no se cuenta nada: ahí el problema no es el servidor.
  #strike(n, why) {
    if (!this.auto || this.onBackup || this.stopped || document.hidden || navigator.onLine === false) return;
    const now = Date.now();
    this.strikes = this.strikes.filter(s => now - s.t < FAIL_WINDOW);
    this.strikes.push({ t: now, n, why });
    const sum = f => this.strikes.reduce((a, s) => a + (f(s) ? s.n : 0), 0), all = sum(() => true);
    // el motivo que se cuenta es el que más pesa: si casi todo ha sido lentitud, «lento»
    if (all >= FAIL_POINTS) this.#switch(true, sum(s => s.why === 'lento') * 2 > all ? 'lento' : why === 'lento' ? this.strikes.find(s => s.why !== 'lento').why : why);
  }

  // Cambio de servidor sin recargar: se sueltan el socket y los temporizadores del anterior y se
  // arranca con el nuevo. Lo que es de la cadena (tip, hashes) y los txids ya emitidos se
  // conservan: el mismo bloque o la misma tx no se anuncian dos veces. La plantilla del próximo
  // bloque llega entera por el WebSocket nuevo y sustituye a la anterior.
  #switch(toBackup, why) {
    if (this.stopped || this.onBackup === toBackup || (toBackup && !this.backup)) return;
    const now = Date.now();
    if (toBackup) { this.flaps = now - (this.backAt || 0) < 600000 ? this.flaps + 1 : 1; this.since = now; }
    else this.backAt = now;
    this.onBackup = toBackup;
    this.gen++;
    this.#point(toBackup ? this.backup : this.primary);
    clearTimeout(this.pollTimer); clearTimeout(this.bootTimer); clearTimeout(this.wsTimer); clearTimeout(this.probeTimer);
    const old = this.sock; this.sock = null;
    try { old?.close(); } catch { /* nada */ }
    this.wsOk = false; this.restOk = undefined; this.lastErr = null; this.polling = false; this.wsTxAt = 0;
    this.retry = 0; this.seq = 0; this.pollFails = 0; this.boots = 0; this.strikes = [];
    this.probeOk = 0; this.probeFails = 0; this.returnReady = false;
    this.why = why; this.restMs = null; this.wsMs = null; this.slowRun = 0; this.pingAt = 0;
    this.emit('server', { base: this.http, backup: toBackup, why });
    this.#status();
    this.#bootstrap(); this.#connect(); this.#poll();
    if (toBackup) this.#probeLater();
  }
  // A mano (p. ej. desde el aviso de error cuando el respaldo automático está apagado).
  useBackup() { this.#switch(true, 'a mano'); }
  // Vuelta al principal: la decide la interfaz en un momento tranquilo, cuando returnReady.
  restore() { if (this.onBackup && this.returnReady) this.#switch(false, 'recuperado'); }

  // Sondeo ligero del principal mientras se usa el respaldo: la altura de la cadena, cada ~60 s
  // con jitter (más espaciado si falla o si ya ha habido idas y venidas; respeta Retry-After).
  #probeLater(extra = 0) {
    clearTimeout(this.probeTimer);
    if (this.stopped || !this.onBackup) return;
    const ms = Math.min(PROBE_MAX, PROBE_MS * 2 ** (this.probeFails + Math.min(3, this.flaps - 1)));
    this.probeTimer = setTimeout(() => this.#probe(), Math.max(extra * 1000, ms * (0.8 + Math.random() * 0.4)));
  }
  async #probe() {
    if (this.stopped || !this.onBackup) return;
    if (document.hidden || navigator.onLine === false) return this.#probeLater();     // en pausa
    const g = this.gen, ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    let wait = 0;
    try {
      noted('main', '/api/blocks/tip/height');
      const r = await fetch(this.primary + '/api/blocks/tip/height', { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      if (!r.ok) { wait = retryAfter(r); throw new Error('HTTP ' + r.status); }
      const h = +(await limited(r, 32, ctl));
      // responde, y además va al día (un nodo atascado varios bloques atrás no cuenta como bueno)
      if (!Number.isInteger(h) || (this.tip && h < this.tip.height - 2)) throw new Error('altura');
      this.probeFails = 0;
      if (g === this.gen && ++this.probeOk >= PROBE_GOOD && !this.returnReady) { this.returnReady = true; this.emit('primary-ready'); }
    } catch { this.probeOk = 0; this.probeFails = Math.min(3, this.probeFails + 1); }
    finally { clearTimeout(timer); }
    if (g === this.gen && !this.returnReady) this.#probeLater(wait);
  }

  #message(m) {
    if (!m || typeof m !== 'object') return;
    if (m.pong && this.pingAt) { this.wsMs = Math.round(performance.now() - this.pingAt); this.pingAt = 0; }
    // el orden importa: primero el bloque y luego el delta del bloque proyectado
    if (Array.isArray(m.blocks)) this.#ingest(m.blocks);
    if (m.block) this.#newBlock(m.block);
    const p = m['projected-block-transactions'];
    if (p && (p.index ?? 0) === 0) this.#projection(p);
    if (m.mempoolInfo) this.#mempool(m.mempoolInfo.size, m.mempoolInfo.bytes);
    // Lo que el WebSocket ya trae y antes se tiraba (ninguna petición nueva): los límites del mempool
    // del nodo y la estimación del próximo ajuste de dificultad. Solo cifras, saneadas.
    if (m.mempoolInfo && typeof m.mempoolInfo === 'object') {
      const i = numbers(m.mempoolInfo, ['mempoolminfee', 'minrelaytxfee', 'usage', 'maxmempool']);
      if (i.mempoolminfee != null) this.emit('meminfo', { minFee: i.mempoolminfee * 1e5, relayFee: i.minrelaytxfee != null ? i.minrelaytxfee * 1e5 : null, usage: i.usage ?? null, max: i.maxmempool ?? null });   // BTC/kvB → sat/vB
    }
    if (m.da && typeof m.da === 'object') {
      const d = numbers(m.da, ['progressPercent', 'remainingBlocks', 'estimatedRetargetDate', 'nextRetargetHeight', 'timeAvg']), ch = opt(m.da.difficultyChange);
      if (ch != null && Math.abs(ch) <= 300 && d.remainingBlocks <= 2016 && d.timeAvg > 0) this.emit('da', { ...d, change: ch });
    }
    if (m.vBytesPerSecond != null && Number.isFinite(+m.vBytesPerSecond)) this.emit('inflow', +m.vBytesPerSecond);
    if (m.fees) this.#fees(m.fees);
    if (m['mempool-blocks']) this.#projected(m['mempool-blocks']);
    if (Array.isArray(m.transactions)) { this.wsTxAt = Date.now(); this.#fresh(m.transactions); }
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
      this.emit('projection-gap');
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
    const g = this.gen;
    if (gap) this.json('/api/v1/blocks/' + b.height).then(l => { l = normBlocks(l); if (l.length && g === this.gen) this.emit('blocks', l); }).catch(() => {});
  }

  #setTip(b, reorg) {
    this.tip = b;
    if (reorg) this.memo.clear();                // lo confirmado puede haber dejado de estarlo
    this.emit('block', reorg ? { ...b, reorg: true } : b);
  }

  #prune() {
    if (this.hashes.size < 40) return;
    const keep = [...this.hashes.keys()].sort((a, b) => b - a).slice(0, 30);
    for (const h of [...this.hashes.keys()]) if (!keep.includes(h)) this.hashes.delete(h);
  }

  async #checkTip() {
    const g = this.gen;
    try {
      const h = +(await this.json('/api/blocks/tip/height', 10000, 'text'));
      if (g !== this.gen) return;
      if (!Number.isInteger(h)) throw badFormat('/api/blocks/tip/height');
      if (this.tip && h > this.tip.height) { const l = await this.json('/api/v1/blocks/' + h); if (g !== this.gen) return; this.#ingest(l); }
      this.#rest(true);
    } catch (e) { if (g !== this.gen) return; this.#rest(false, e); if (flaky(e)) this.#strike(1, 'HTTP'); }
  }

  // ---------- txs nuevas (muestra) ----------
  async #poll() {
    if (this.stopped || this.polling) return;                 // nunca dos sondeos a la vez
    clearTimeout(this.pollTimer);
    let wait = this.pollMs;
    const g = this.gen;
    if (!document.hidden) {                                   // en segundo plano no gastamos red
      this.polling = true;
      try {
        const list = await this.json('/api/mempool/recent', 10000);
        if (g !== this.gen) return;                           // respuesta del servidor anterior: fuera
        if (!Array.isArray(list)) throw badFormat('/api/mempool/recent');
        this.#fresh(list);
        this.pollFails = 0;
        this.#rest(true);
        if (this.#calm()) wait = Math.max(wait, POLL_CALM);    // las txs ya llegan por el WebSocket
      } catch (e) {
        if (g !== this.gen) return;
        // si el servidor falla (o limita peticiones) no se le insiste cada 2 s: 4, 8, 16, 32 s
        // (y si dice cuánto esperar con Retry-After, se le hace caso)
        wait = Math.max(this.pollMs * 2 ** (this.pollFails = Math.min(4, (this.pollFails || 0) + 1)), (e.retryAfter || 0) * 1000);
        this.#rest(false, e);
        if (flaky(e)) this.#strike(1, 'HTTP');
        if (g !== this.gen) return;                           // acaba de conmutar: el sondeo nuevo ya está en marcha
      }
      this.polling = false;
    }
    if (!this.stopped) this.pollTimer = setTimeout(() => this.#poll(), wait);
  }

  #calm() { return this.wsOk && Date.now() - this.wsTxAt < WS_TX_FRESH; }
  // El WebSocket se ha caído con el sondeo espaciado: se sondea ya, y de nuevo cada 2 s.
  #hurry() { if (this.wsTxAt && !this.stopped) { this.wsTxAt = 0; this.#poll(); } }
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
  // Las consultas de la vista van «con cobertura» (ver hedged) y pasan por una caché en memoria:
  // reabrir una tx, o abrirla mientras la lista de seguidas la consulta, no repite la petición.
  // `via: 'backup'` las pide al respaldo (botón «Probar con …» de la vista); `fresh` salta la caché.
  // `main: true` (el sondeo de las txs seguidas, watch.js): solo al servidor PRINCIPAL, sin cobertura y
  // también estando en el respaldo: la lista de lo que sigues no sale nunca hacia el respaldo.
  async fetchTx(txid, { via = null, fresh = false, main = false } = {}) {
    return this.#memo('tx:' + txid, fresh || !!via, async () => {
      const t = normFullTx(await (main ? this.json(`/api/tx/${txid}`, TX_MS, 'json', MAX_BIG, this.primary, null, null, '', true) : this.hedged(`/api/tx/${txid}`, { max: MAX_BIG, via, slow: true })));
      if (!t) throw badFormat('/api/tx/…');
      return t;
    }, t => (t.status.confirmed ? TX_TTL_OK : TX_TTL), t => t.nIn + t.nOut <= 4000);
  }
  async fetchTxStatus(txid, { via = null, main = false } = {}) {
    const path = `/api/tx/${txid}/status`, st = normStatus(await (main ? this.json(path, TX_MS, 'json', MAX_BODY, this.primary) : this.hedged(path, { via })));
    const hit = this.memo.get('tx:' + txid);
    if (st.confirmed && hit?.v && !hit.v.status.confirmed) this.#forget(txid);      // ha cambiado: lo guardado ya no vale
    return st;
  }
  // Opcionales (no todas las instancias los tienen): devuelven null si faltan o fallan.
  async fetchCpfp(txid, { via = null } = {}) {
    try {
      return await this.#memo('cpfp:' + txid, !!via, async () => {
        const c = await this.hedged(`/api/v1/cpfp/${txid}`, { via });
        const best = TXID.test(c?.bestDescendant?.txid) ? [c.bestDescendant] : [];
        return { rate: opt(c?.effectiveFeePerVsize), ancestors: normRel(c?.ancestors), descendants: normRel(c?.descendants?.length ? c.descendants : best) };
      }, () => TX_TTL);
    } catch { return null; }
  }
  // Histórico del mempool que guarda el servidor (uno por minuto): [{ t, vsize, count, rate }], de
  // más antiguo a más nuevo, o null si no lo tiene. Solo se pide cuando alguien abre la gráfica. La
  // semana ('1w', un punto cada 5 min, ~0,6 MB) lleva además el corte del próximo bloque en cada momento
  // y solo se pide al abrir «Pulso de la red».
  async fetchStats(range) {
    if (range !== '2h' && range !== '24h' && range !== '1w') return null;
    try {
      const l = await this.hedged(`/api/v1/statistics/${range}`, { max: 3e6 });
      if (!Array.isArray(l)) return null;
      const out = [];
      for (const s of cap(l, 3000)) {
        const t = opt(s?.added), vs = Array.isArray(s?.vsizes) ? cap(s.vsizes, 80).reduce((a, v) => a + (Number.isFinite(+v) && +v > 0 ? +v : 0), 0) : NaN;
        if (t > 0 && Number.isFinite(vs)) out.push({ t, vsize: vs, count: opt(s.count) ?? 0, rate: opt(s.vbytes_per_second), cut: range === '1w' ? cutFromVsizes(s.vsizes) : null });
      }
      return out.length > 1 ? out.sort((a, b) => a.t - b.t) : null;
    } catch { return null; }
  }
  // Cuántas veces se ha usado una dirección (cadena + mempool). Solo se pide si quien mira lo
  // confirma («Mirar más allá» en la vista de tx), solo al servidor principal —nunca al respaldo— y
  // sin guardar nada. Devuelve un número, o null si no se sabe.
  async fetchAddrUses(addr) {
    if (this.onBackup || typeof addr !== 'string' || !/^[a-zA-Z0-9]{14,90}$/.test(addr)) return null;
    try {
      const a = await this.json(`/api/address/${addr}`, TX_MS);
      // cobros recibidos; los servidores sobre Electrum no los cuentan (dan 0) pero sí las txs en las que sale
      // la dirección: más de dos (la que le pagó y la que lo gasta) ya es haberla usado más de una vez
      const sum = k => (opt(a?.chain_stats?.[k]) ?? NaN) + (opt(a?.mempool_stats?.[k]) ?? 0);
      const funded = sum('funded_txo_count'), txs = sum('tx_count');
      const n = Math.max(Number.isFinite(funded) ? funded : 0, Number.isFinite(txs) ? txs - 1 : 0);
      return Number.isFinite(funded) || Number.isFinite(txs) ? n : null;
    } catch { return null; }
  }
  // Una tx anterior, en hex, para completar las entradas de una tx o PSBT que alguien revisa antes de
  // enviarla («Revisar mi tx» en Herramientas; review.js comprueba que su hash es el txid pedido). Como
  // fetchAddrUses: solo tras confirmarlo, solo al servidor principal, sin cobertura ni caché. null si no.
  async fetchPrevTx(txid) {
    if (this.onBackup || !TXID.test(txid)) return null;
    try {
      const t = (await this.json(`/api/tx/${txid}/hex`, TX_MS, 'text', MAX_BIG, this.http, null, 'review', '', true)).trim().toLowerCase();
      return /^([0-9a-f]{2})+$/.test(t) ? t : null;
    } catch { return null; }
  }
  async fetchOutspends(txid, { via = null } = {}) {
    try {
      return await this.#memo('spends:' + txid, !!via, async () => {
        const l = await this.hedged(`/api/tx/${txid}/outspends`, { via });
        if (!Array.isArray(l)) throw badFormat('/api/tx/…/outspends');
        return cap(l, MAX_IO).map(o => ({ spent: o?.spent === true, txid: TXID.test(o?.txid) ? o.txid : null }));
      }, () => TX_TTL * 3, l => l.length <= 4000);
    } catch { return null; }
  }
  // Caché en memoria (nunca en disco): clave → { v, until } o { p } mientras la petición vuela, de
  // modo que dos interesados a la vez comparten una sola. Los errores no se guardan.
  #memo(key, fresh, load, ttl, keep = () => true) {
    const M = this.memo, hit = M.get(key);
    const tip = this.tip?.height ?? 0;
    if (hit?.p && !fresh) return hit.p;
    if (hit && !hit.p && !fresh && Date.now() < hit.until && (hit.tip === undefined || hit.tip === tip)) return Promise.resolve(hit.v);
    const p = load().then(v => {
      if (M.get(key)?.p === p) M.delete(key);
      if (keep(v)) {
        // una tx sin confirmar deja de valer con cada bloque nuevo (puede haber entrado en él)
        M.set(key, { v, until: Date.now() + ttl(v), tip: key.startsWith('tx:') && v.status?.confirmed ? undefined : tip });
        if (M.size > TX_KEEP) M.delete(M.keys().next().value);
      }
      return v;
    }, e => { if (M.get(key)?.p === p) M.delete(key); throw e; });
    M.set(key, { p });
    return p;
  }
  get slowOld() { return this.slowOldAt > 0 && Date.now() - this.slowOldAt < SLOW_OLD_MS; }
  #forget(txid) { for (const k of ['tx:', 'cpfp:', 'spends:']) this.memo.delete(k + txid); }
  // Hash del bloque de una altura (buscador y ?block=); null si no existe o el servidor no lo da.
  async fetchBlockHash(height) {
    try { const t = (await this.json(`/api/block-height/${height}`, 10000, 'text', 256)).trim(); return TXID.test(t) ? t : null; } catch { return null; }
  }
  // Las cifras de un bloque por su altura, en una sola petición: la lista de bloques que acaba en él.
  async fetchBlockAt(height) {
    try { return normBlocks(await this.json('/api/v1/blocks/' + height, 10000)).find(b => b.height === height) || null; } catch { return null; }
  }
  async fetchBlockMeta(hash) {
    try { return normBlock(await this.json(`/api/v1/block/${hash}`, 10000)); } catch { return null; }
  }

  // «Verificar este bloque» (verify.js): el encabezado (80 bytes en hex) y los txids en orden, del
  // servidor activo y solo cuando alguien pulsa el botón. null si la respuesta no tiene esa forma.
  async fetchHeader(hash) {
    const t = (await this.json(`/api/block/${hash}/header`, 10000, 'text', 512)).trim().toLowerCase();
    return /^[0-9a-f]{160}$/.test(t) ? t : null;
  }
  async fetchTxids(hash) {
    const ids = await this.json(`/api/block/${hash}/txids`, 30000);
    return Array.isArray(ids) && ids.length && ids.length <= MAX_TXS && ids.every(id => TXID.test(id)) ? ids : null;
  }

  // «Quién mina» (Pulso de la red): bloques por pool en las últimas 24 h. Solo al servidor principal y
  // solo al abrir esa vista; si no lo da (un nodo sin minería indexada, otra API), null y no se enseña.
  async fetchPools() {
    try { return poolShare(await this.json('/api/v1/mining/pools/24h', 8000, 'json', 200e3)); } catch { return null; }
  }

  // Todas las txs de un bloque: [{txid, fee, vsize, value, rate}]; la primera es la coinbase.
  async fetchBlockSummary(hash, meta) {
    const path = `/api/v1/block/${hash}/summary`, alt = this.auto && !this.onBackup ? this.backup : null;
    const get = async (base, ms) => {
      const txs = normTxs(await this.json(path, ms, 'json', MAX_BIG, base));
      if (!txs.length) throw badFormat(`/api/v1/block/${hash.slice(0, 8)}…/summary`);
      return txs;
    };
    let err;
    // si se acaba de ver que al principal le cuestan los bloques antiguos, esos van directos al respaldo;
    // pasados SLOW_OLD_MS se le vuelve a dar la oportunidad (no se queda así toda la sesión)
    const old = alt && this.slowOld && meta && this.tip && meta.height < this.tip.height - 20;
    if (old) { try { return await get(alt, 30000); } catch { /* se intenta con el principal */ } }
    for (let i = 0; i < 3; i++) {
      if (i) await sleep(1500 * i * i);
      try { return await get(this.http, alt ? 12000 : 30000); }
      catch (e) { err = e; if (e.late) this.slowOldAt = Date.now(); if (e.kind === 'format' || e.late || (e.status >= 400 && e.status < 500)) break; }
    }
    // El principal no lo tiene a mano (típico de un bloque antiguo que su nodo tendría que
    // reconstruir): el contenido de un bloque es el mismo en cualquier servidor, así que, con
    // el respaldo activado, se le pide a él.
    if (alt && !old) { try { return await get(alt, 30000); } catch { /* sigue el último recurso */ } }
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

// «Probar conexión» del diálogo ⚙: altura por REST (con su latencia medida desde el navegador) y
// si el WebSocket abre. Solo lo que ya es público en la API estándar: nada de versión, peers ni
// otros datos internos del nodo. Nunca lanza.
// Si falla, `why` apunta la causa más probable (el navegador no dice el motivo, así que se deduce):
// 'mixed' (http desde https: ni se intenta), 'cors' (el servidor contesta, pero no deja leer la
// respuesta desde esta página), 'down', 'timeout', 'auth', 'notfound', 'gateway', 'http', 'notapi';
// y con la API bien pero sin WebSocket, 'ws'.
export async function probeServer(base) {
  const out = { ok: false, ms: null, height: null, ws: false, error: null, why: null };
  const fail = (why, error) => { out.why = why; out.error = error; return out; };
  if (globalThis.location?.protocol === 'https:' && /^http:\/\/(?!localhost[:/]|127\.|\[::1\])/i.test(base + '/')) return fail('mixed', T`el navegador no deja hablar con http:// desde una página https://`);
  const get = async (path, max, opt = {}) => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try {
      noted('test', path);
      const r = await fetch(base + path, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', ...opt });
      if (opt.mode) return '';                                    // respuesta opaca: solo importa que la hay
      if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
      return await limited(r, max, ctl);
    } finally { clearTimeout(timer); }
  };
  try {
    const t0 = performance.now();
    const h = +(await get('/api/blocks/tip/height', 32));
    out.ms = Math.round(performance.now() - t0);
    if (!Number.isInteger(h) || h < 0) throw Object.assign(new Error(T`no parece una API de mempool`), { notapi: true });
    out.height = h; out.ok = true;
  } catch (e) {
    if (e.name === 'AbortError') return fail('timeout', T`sin respuesta en 8 s`);
    if (e.status) return fail(e.status === 401 || e.status === 403 ? 'auth' : e.status === 404 ? 'notfound' : e.status >= 500 ? 'gateway' : 'http', e.message);
    if (e.notapi) return fail('notapi', e.message);           // por la marca, no por el texto (que va traducido)
    // ¿hay alguien? Una petición «a ciegas» (sin leer la respuesta) sí pasa aunque falte el permiso CORS
    try { await get('/api/blocks/tip/height', 0, { mode: 'no-cors' }); return fail('cors', T`contesta, pero falta una cabecera CORS`); }
    catch { return fail('down', T`no se pudo conectar`); }
  }
  const ws = new Promise(res => {
    let s; const end = v => { clearTimeout(t); try { s?.close(); } catch { /* nada */ } res(v); };
    const t = setTimeout(() => end(false), 6000);
    noted('test', 'ws /api/v1/ws');
    try { s = new WebSocket(base.replace(/^http/, 'ws') + '/api/v1/ws'); s.onopen = () => end(true); s.onerror = () => end(false); } catch { end(false); }
  });
  out.ws = await ws;
  if (!out.ws) out.why = 'ws';
  return out;
}
