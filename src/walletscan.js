// «Carteras (xpub)», en pruebas: lo puro del seguimiento, sin DOM (tests/walletscan.test.mjs, con un
// servidor simulado). Las cuentas de carga (cuántas peticiones y cuándo), la búsqueda con gap limit, qué
// direcciones se miran en cada ronda, los avisos de toda la cartera, lo que se guarda (lb.xpub) y las
// frases. La red llega desde fuera (io.get): aquí solo se decide qué pedir y cuándo.
//
// Presupuesto de carga para el servidor (el principal; nunca el respaldo ni el de avisos):
//   · de una en una (nunca dos a la vez, entre todas las carteras),
//   · como mucho RATE = 12 por minuto: una cada 5 s, y tras cada respuesta tanto descanso como tardó
//     (el servidor nunca está ocupado con esto más de la mitad del tiempo; uno de Electrum, que tarda
//     3-4 s por dirección, se queda en unas 8 por minuto),
//   · una dirección no se repite antes de 2 min (lo que el servidor de Electrum guarda en su caché),
//   · /txs (la lista de movimientos, cara) solo si cambia el saldo o el número de movimientos,
//   · con un fallo (429, 5xx, red o plazo) se espera 15 s, 30 s, 60 s… y a los 3 seguidos se para.
import { normStats, normAddrTxs, diffTxs, errWhy, whyText } from './addrwatch.js';
import { pathSafe } from './addr.js';
import { parseKey, deriver, shortKey, TYPES } from './xpub.js';
import { cleanNote } from './follow-calc.js';
import { T } from './i18n.js';

export const W = Object.freeze({
  KEYS: 3,              // carteras como mucho
  ADDRS: 200,           // direcciones como mucho por cartera (recepción y cambio juntas)
  GAP: 20,              // gap limit: la búsqueda para tras 20 seguidas sin usar (fijo)
  WIN_RECV: 5,          // ventana de sondeo: las 5 siguientes sin usar de recepción…
  WIN_CHANGE: 2,        // …y las 2 siguientes de cambio
  RATE: 12,             // peticiones por minuto como mucho, todas las carteras juntas
  SPACING: 5000,        // = 60 s / RATE: entre el comienzo de una petición y el de la siguiente
  AGAIN: 120000,        // una dirección no se vuelve a pedir antes de 2 min
  POLL: { visible: 150000, hidden: 600000, max: 1800000 },   // entre rondas: 2,5 min a la vista (más que AGAIN, aun con el ±10 %), 10 en segundo plano (con avisos)
  TRIES: 3,             // fallos seguidos: la búsqueda se para
  BACKOFF: 15000,       // tras un fallo: 15 s, 30 s, 60 s… (o lo que pida Retry-After)
  COLD: 1800000,        // una usada y vacía se revisa como mucho cada 30 min, y solo una por ronda
  MS: 20000,            // plazo de cada petición
  TXS: 3,               // «Ver las txs»: las listas de las 3 direcciones usadas más recientes
});
export const STORE_KEY = 'lb.xpub', FLAG_KEY = 'lb.xpubon';
const STORE_MAX = 12000, SEEN_MAX = 500, TXS_KEEP = 200, ONE_MAX = 65536, LIST_MAX = 6e6;
const TXID = /^[0-9a-f]{64}$/;

// ---------- el presupuesto ----------
// Cuánto esperar (ms) antes de la siguiente petición. starts: comienzos recientes (ms); last: { start,
// end } de la anterior (end = 0 si aún no ha vuelto).
export function nextWait({ now, starts = [], last = null }) {
  let w = 0;
  if (last) {
    w = Math.max(w, last.start + W.SPACING - now);
    if (last.end) w = Math.max(w, last.end + (last.end - last.start) - now);
  }
  const recent = starts.filter(t => now - t < 60000);
  if (recent.length >= W.RATE) w = Math.max(w, recent[recent.length - W.RATE] + 60000 - now);
  return Math.max(0, Math.ceil(w));
}
// Tras n fallos seguidos (y lo que pidió el servidor con Retry-After, en s): cuánto esperar
export const backoff = (n, retry = 0) => Math.min(600000, Math.max(W.BACKOFF * 2 ** Math.max(0, n - 1), Math.min(Number(retry) || 0, 900) * 1000));
// Peticiones por minuto en los últimos 10 min (lo que se enseña en la tarjeta): las que han salido entre
// el tiempo que llevan saliendo, más el hueco de una (12 en un minuto justo son 12/min, no 13)
export function perMin(starts, now, span = 600000) {
  const r = starts.filter(t => now - t < span && t <= now);
  return r.length ? r.length / Math.max(1, (now - r[0] + W.SPACING) / 60000) : 0;
}
const stopped = () => Object.assign(new Error('stopped'), { stopped: true });
export const sleeper = (ms, signal) => new Promise((ok, ko) => {
  if (signal?.aborted) return ko(stopped());
  const t = setTimeout(() => { signal?.removeEventListener('abort', halt); ok(); }, ms);
  const halt = () => { clearTimeout(t); ko(stopped()); };
  signal?.addEventListener('abort', halt, { once: true });
});
// La puerta por la que pasan todas las peticiones de todas las carteras: de una en una y con el hueco que toque.
export function createGate({ now = Date.now, sleep = sleeper } = {}) {
  let chain = Promise.resolve(), last = null;
  const starts = [];
  return {
    starts,
    run(fn, signal) {
      const p = chain.then(async () => {
        if (signal?.aborted) throw stopped();
        const w = nextWait({ now: now(), starts, last });
        if (w) await sleep(w, signal);
        if (signal?.aborted) throw stopped();
        const t = now();
        starts.push(t); if (starts.length > 100) starts.shift();
        last = { start: t, end: 0 };
        const me = last;
        try { return await fn(); } finally { me.end = Math.max(now(), me.start + 1); }
      });
      chain = p.catch(() => {});
      return p;
    },
  };
}

// ---------- una cartera en memoria ----------
// spec: parseKey().spec · type: el elegido (solo si el tipo no viene fijado) · lo demás, lo guardado
export function newWallet(spec, { type, n = '', t = 0, ok = '', z = 0, c = null, l = null, keep = false } = {}) {
  const ty = !spec.fixed && TYPES.includes(type) ? type : spec.type;
  return {
    spec, type: ty, id: spec.id + '|' + ty, n: cleanNote(n), t, ok: typeof ok === 'string' ? ok.slice(0, 120) : '', z: z ? 1 : 0, c, l, keep: !!keep,
    der: deriver(spec, ty),
    chains: spec.chains.map(ch => ({ role: ch.role, used: -1, next: 0 })),   // next: el siguiente índice por revisar en la búsqueda
    byIdx: spec.chains.map(() => []),       // índice → dirección
    mine: new Set(),                        // todas las derivadas (para el saldo de la cartera en cada tx)
    info: new Map(),                        // dirección → { c, i, k, stats, at, st }
    phase: 'new',                           // 'new' | 'scan' | 'ready' | 'stopped' | 'failed'
    fails: 0, err: null, capped: false, starts: [], asked: 0, seen: new Map(), txs: new Map(), checkedAt: 0,
  };
}
export const derivedCount = w => w.chains.reduce((s, ch) => s + ch.next, 0);
// Lo que falta por buscar: la siguiente { c, i } (primero toda la recepción, luego el cambio), o null
export function scanNext(w) {
  for (let c = 0; c < w.chains.length; c++) {
    const ch = w.chains[c];
    if (ch.next <= ch.used + W.GAP) return derivedCount(w) >= W.ADDRS ? null : { c, i: ch.next };
  }
  return null;
}
export const scanWants = w => w.chains.some(ch => ch.next <= ch.used + W.GAP);
// Progreso de la búsqueda: { done, total } (el total crece si aparecen direcciones usadas)
export function scanProgress(w) {
  const total = Math.min(W.ADDRS, w.chains.reduce((s, ch) => s + Math.max(ch.next, ch.used + 1 + W.GAP), 0));
  return { done: derivedCount(w), total };
}
const norm = a => (typeof a === 'string' ? (/^bc1/i.test(a) ? a.toLowerCase() : a) : '');
function record(w, a, c, i, stats, now, tip) {
  let inf = w.info.get(a);
  if (!inf) w.info.set(a, inf = { c, i, k: 0, stats: null, at: 0, st: null });
  w.byIdx[c][i] = a; w.mine.add(a);
  // la primera vez: lo que llegue desde ahora es nuevo (sin pedir su lista: lo viejo está por debajo del bloque de ahora)
  if (!inf.stats && !inf.st && tip > 0) inf.st = { known: new Map(), maxH: tip + 1, base: true };
  inf.stats = stats; inf.k = stats.cc + stats.mc; inf.at = now;
  if (inf.k > 0 && i > w.chains[c].used) w.chains[c].used = i;
  return inf;
}
async function ask(w, io, path, max, signal) {
  return io.gate.run(() => {
    const t = io.now();
    w.asked++; w.starts.push(t); while (w.starts.length > 300 || (w.starts.length && t - w.starts[0] > 600000)) w.starts.shift();
    return io.get(path, { ms: W.MS, max, signal });
  }, signal);
}
const badFormat = () => Object.assign(new Error('format'), { kind: 'format' });
async function stats(w, io, a, signal) {
  if (!pathSafe(a)) throw badFormat();
  const s = normStats(await ask(w, io, `/api/address/${a}`, ONE_MAX, signal), a);
  if (!s) throw badFormat();
  return s;
}
// La lista de una dirección: avisos de esa dirección (diffTxs) pasados a la cartera
async function list(w, io, a, signal) {
  const raw = await ask(w, io, `/api/address/${a}/txs`, LIST_MAX, signal), inf = w.info.get(a);
  const txs = normAddrTxs(raw, a);
  if (!txs || !inf) throw badFormat();
  const nets = walletNets(raw, w.mine);
  for (const [id, t] of nets) { w.txs.set(id, t); }
  while (w.txs.size > TXS_KEEP) w.txs.delete(w.txs.keys().next().value);
  const d = diffTxs(inf.st, txs, { cc: inf.stats?.cc ?? null, tip: io.tip() });
  inf.st = { known: d.known, maxH: d.maxH, base: true }; inf.got = io.now();
  return walletEvents(w, d.events, nets);
}

// ---------- la búsqueda inicial (gap limit) ----------
// De una dirección en una, hasta 20 seguidas sin usar tras la última usada en cada cadena, o hasta el
// tope de 200. Se puede parar (signal) y seguir luego desde donde iba. Una dirección con algo esperando
// pide también su lista (para no avisar luego de lo que ya esperaba). Devuelve 'done' | 'stopped' | 'failed'.
export async function scan(w, io, { signal, onStep } = {}) {
  w.phase = 'scan';
  for (;;) {
    if (signal?.aborted) { w.phase = 'stopped'; return 'stopped'; }
    const nx = scanNext(w);
    if (!nx) {
      w.capped = scanWants(w);
      w.phase = 'ready'; w.done = true; w.err = null; w.checkedAt = io.now();
      return 'done';
    }
    const a = await w.der.at(nx.c, nx.i);
    w.chains[nx.c].next = nx.i + 1;
    if (!a) continue;                                                  // un índice que no vale (1 entre 2^127): se salta
    try {
      // tras un fallo de la lista, la dirección ya está: no se repite antes de 2 min
      let inf = w.info.get(a);
      if (!inf?.stats || io.now() - inf.at >= W.AGAIN) inf = record(w, a, nx.c, nx.i, await stats(w, io, a, signal), io.now(), io.tip());
      // con algo esperando: su lista, como base y sin avisos (lo que ya esperaba no es nuevo; sí se avisará cuando se confirme)
      if (inf.stats.mc > 0 && !inf.got) { inf.st = null; await list(w, io, a, signal); }
      w.fails = 0; w.err = null;
    } catch (e) {
      w.chains[nx.c].next = nx.i;                                       // esa, otra vez
      if (e?.stopped) { w.phase = 'stopped'; return 'stopped'; }
      w.fails++; w.err = errWhy(e);
      if (w.fails >= W.TRIES) { w.phase = 'failed'; return 'failed'; }
      onStep?.();
      try { await io.sleep(backoff(w.fails, e?.retryAfter), signal); } catch { w.phase = 'stopped'; return 'stopped'; }
    }
    onStep?.();
  }
}

// ---------- el sondeo ligero ----------
// Qué se mira en una ronda, en orden: lo que tiene algo esperando (o una tx que esperaba y aún no se sabe
// qué fue de ella), lo que tiene saldo, la ventana de recepción (las 5 siguientes sin usar) y la de cambio
// (2), y como mucho una usada y vacía que lleve 30 min sin mirarse. Nada que se haya mirado hace menos de 2 min.
// → [{ c, i }] (la dirección se deriva al mirarla: la ventana puede pasar de lo ya buscado).
export function pollSet(w, now) {
  const out = [], seen = new Set();
  const add = (c, i) => { const k = c + ':' + i; if (seen.has(k)) return; seen.add(k); const a = w.byIdx[c]?.[i], inf = a && w.info.get(a); if (!inf || now - inf.at >= W.AGAIN) out.push({ c, i }); };
  const infos = [...w.info.values()];
  const waiting = inf => inf.stats && (inf.stats.mc > 0 || inf.stats.pend !== 0 || [...(inf.st?.known?.values() || [])].some(k => !k.conf));
  for (const inf of infos) if (waiting(inf)) add(inf.c, inf.i);
  for (const inf of infos) if (inf.stats?.bal > 0) add(inf.c, inf.i);
  w.chains.forEach((ch, c) => { const n = ch.role === 'change' ? W.WIN_CHANGE : W.WIN_RECV; for (let i = ch.used + 1; i <= ch.used + n; i++) add(c, i); });
  const cold = infos.filter(inf => inf.k > 0 && inf.stats && !waiting(inf) && !(inf.stats.bal > 0) && now - inf.at >= W.COLD).sort((a, b) => a.at - b.at)[0];
  if (cold) add(cold.c, cold.i);
  return out;
}
// Una dirección en una ronda → avisos de la cartera
async function check(w, it, io, signal) {
  const a = await w.der.at(it.c, it.i);
  if (!a) return [];
  w.mine.add(a); w.byIdx[it.c][it.i] = a;
  const prev = w.info.get(a)?.stats || null, s = await stats(w, io, a, signal);
  const inf = record(w, a, it.c, it.i, s, io.now(), io.tip());
  const changed = prev ? prev.sig !== s.sig : s.cc + s.mc > 0;         // nunca mirada y con historia: también
  const pendingMiss = [...(inf.st?.known?.values() || [])].some(k => !k.conf && k.miss);   // una que esperaba falta: se confirma en la siguiente
  return changed || pendingMiss ? list(w, io, a, signal) : [];
}
// Una ronda. Si aparece uso nuevo, la ventana se recalcula y se mira lo que entra en ella. Al primer
// fallo se corta (no se insiste: la siguiente ronda llega más tarde). → { asked, events, fail }
export async function pollRound(w, io, { signal } = {}) {
  const out = { asked: 0, events: [], fail: null }, done = new Set();
  for (let pass = 0; pass < 2; pass++) {
    const used = w.chains.map(ch => ch.used).join();
    const items = pollSet(w, io.now()).filter(it => !done.has(it.c + ':' + it.i));
    for (const it of items) {
      if (signal?.aborted) return out;
      done.add(it.c + ':' + it.i);
      try { out.events.push(...await check(w, it, io, signal)); out.asked++; w.fails = 0; w.err = null; }
      catch (e) { if (e?.stopped) return out; w.fails++; w.err = errWhy(e); out.fail = e; return out; }
    }
    if (w.chains.map(ch => ch.used).join() === used) break;
  }
  w.checkedAt = io.now();
  return out;
}
// «Ver las txs», a petición: las listas de las 3 direcciones usadas más recientes (por su índice)
export function recentUsed(w, n = W.TXS) {
  const per = w.chains.map((ch, c) => w.byIdx[c].map((a, i) => ({ a, c, i })).filter(x => x.a && w.info.get(x.a)?.k > 0).reverse());
  const out = [];
  for (let k = 0; out.length < n && per.some(p => p.length > k); k++) for (const p of per) if (p[k] && out.length < n) out.push(p[k]);
  return out;
}
export async function loadRecent(w, io, { signal } = {}) {
  const evs = [];
  for (const x of recentUsed(w)) if (!(io.now() - (w.info.get(x.a)?.got || 0) < W.AGAIN)) evs.push(...await list(w, io, x.a, signal));
  return evs;
}
// Cada cuánto, entre rondas (ms), o null: nada en segundo plano sin los avisos del sistema
export function roundDelay({ hidden = false, notify = false, fails = 0, retry = 0, rand = Math.random } = {}) {
  if (hidden && !notify) return null;
  let d = hidden ? W.POLL.hidden : W.POLL.visible;
  if (fails > 0) d = Math.min(W.POLL.max, d * 2 ** Math.min(fails, 4));
  d = Math.max(d, Math.min(Number(retry) || 0, 900) * 1000);
  return Math.round(d * (0.9 + 0.2 * rand()));
}
// Lo que costará, para decirlo antes de empezar: { scan: peticiones de la búsqueda inicial (como poco),
// round: las de cada ronda con una cartera sin usar, perMin: en reposo }
export function estimate(spec) {
  const scanN = spec.chains.length * W.GAP, round = spec.chains.reduce((s, ch) => s + (ch.role === 'change' ? W.WIN_CHANGE : W.WIN_RECV), 0);
  // minutos: de una cada 5 s a una cada 8 s (un servidor de Electrum que tarda 4 s y descansa otros 4)
  return { scan: scanN, minutes: Math.ceil(scanN * W.SPACING / 60000), upTo: Math.ceil(scanN * 8000 / 60000), round, perMin: round / ((W.POLL.visible + round * W.SPACING) / 60000) };
}

// ---------- de la dirección a la cartera ----------
// Cuánto cambia el saldo de toda la cartera con cada tx de una lista (un gasto con el cambio de vuelta
// cuenta solo lo que sale) → Map txid → { txid, conf, h, time, net }
export function walletNets(list, mine) {
  const out = new Map();
  if (!Array.isArray(list)) return out;
  for (const t of list.slice(0, 200)) {
    if (!t || typeof t !== 'object' || !TXID.test(t.txid) || out.has(t.txid)) continue;
    let net = 0;
    for (const o of Array.isArray(t.vout) ? t.vout.slice(0, 20000) : []) if (o && mine.has(norm(o.scriptpubkey_address)) && Number.isInteger(o.value) && o.value >= 0 && o.value <= 21e14) net += o.value;
    for (const i of Array.isArray(t.vin) ? t.vin.slice(0, 20000) : []) if (i?.prevout && mine.has(norm(i.prevout.scriptpubkey_address)) && Number.isInteger(i.prevout.value) && i.prevout.value >= 0 && i.prevout.value <= 21e14) net -= i.prevout.value;
    const st = t.status && typeof t.status === 'object' ? t.status : {}, conf = st.confirmed === true;
    out.set(t.txid, { txid: t.txid, conf, h: conf && Number.isInteger(st.block_height) ? st.block_height : 0, time: conf && Number.isInteger(st.block_time) ? st.block_time : 0, net });
  }
  return out;
}
// Los avisos de cada dirección, a la cartera: uno por tx, con lo que cambia el saldo de toda la cartera
// y sin repetir lo ya dicho (una tx toca a veces varias direcciones de la misma cartera).
export function walletEvents(w, evs, nets = new Map()) {
  const out = [];
  for (const e of evs) {
    const id = e.txid, was = w.seen.get(id), net = nets.get(id)?.net ?? e.net;
    let kind = e.kind;
    if (kind === 'new') {
      if (was === 'conf' || was === 'gone' || (was === 'new' && !e.conf)) continue;
      if (was === 'new' && e.conf) kind = 'conf';
      w.seen.set(id, e.conf ? 'conf' : 'new');
    } else if (kind === 'conf') { if (was === 'conf') continue; w.seen.set(id, 'conf'); }
    else if (kind === 'replaced') { if (was) continue; w.seen.set(id, 'new'); if (e.was) w.seen.set(e.was, 'gone'); }
    else if (kind === 'gone') { if (was === 'gone' || was === 'conf') continue; w.seen.set(id, 'gone'); }
    else continue;
    while (w.seen.size > SEEN_MAX) w.seen.delete(w.seen.keys().next().value);
    out.push({ ...e, kind, net });
  }
  return out;
}
// Saldo y uso de la cartera con lo sabido: { bal, pend, used, k (movimientos), n (direcciones miradas) }
export function totals(w) {
  let bal = 0, pend = 0, used = 0, k = 0, n = 0;
  for (const inf of w.info.values()) { if (!inf.stats) continue; n++; bal += inf.stats.bal; pend += inf.stats.pend; k += inf.k; if (inf.k > 0) used++; }
  return { bal, pend, used, k, n };
}
// Los movimientos que se conocen, para «Ver las txs»: lo que espera primero y luego lo más alto
export function recentTxs(w, n = 10) {
  return [...w.txs.values()].sort((a, b) => (a.conf === b.conf ? b.h - a.h : a.conf ? 1 : -1)).slice(0, n);
}
export function lastOf(w) {
  const t = recentTxs(w, 1)[0];
  return t ? { id: t.txid, t: t.time || 0, v: t.net, c: t.conf ? 1 : 0 } : w.l;
}

// ---------- lo que se guarda (lb.xpub), solo si marcas «Recordarla en este navegador» ----------
// [{ k: la clave o el descriptor tal cual, ty: el tipo elegido (si la clave no lo dice), n: nombre,
// t: cuándo, ok: el servidor al que dijiste que sí (por defecto o público), z: 1 si está en pausa,
// c: movimientos la última vez, l: el último movimiento }]. Se valida al leerlo: lo que no cuadra, fuera.
const cleanL = l => (l && typeof l === 'object' && TXID.test(l.id) ? { id: l.id, t: Number.isInteger(l.t) && l.t >= 0 && l.t < 4e9 ? l.t : 0,
  v: Number.isInteger(l.v) && Math.abs(l.v) <= 21e14 ? l.v : 0, c: l.c === 1 ? 1 : 0 } : null);
export function loadWallets(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > STORE_MAX) return [];
  let a;
  try { a = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(a)) return [];
  const out = [], ids = new Set();
  for (const x of a.slice(0, 10)) {
    if (out.length >= W.KEYS) break;
    if (!x || typeof x !== 'object' || typeof x.k !== 'string') continue;
    const p = parseKey(x.k);
    if (!p.ok) continue;
    const w = newWallet(p.spec, { type: x.ty, n: x.n, t: Number.isInteger(x.t) && x.t > 0 && x.t < 1e14 ? x.t : 0, ok: x.ok, z: x.z === 1, c: Number.isInteger(x.c) && x.c >= 0 && x.c < 1e9 ? x.c : null, l: cleanL(x.l), keep: true });
    if (ids.has(w.id)) continue;
    ids.add(w.id); out.push(w);
  }
  return out;
}
export const saveWallets = ws => JSON.stringify(ws.filter(w => w.keep).slice(0, W.KEYS).map(w => ({ k: w.spec.text, ...(!w.spec.fixed && { ty: w.type }), ...(w.n && { n: w.n }),
  ...(w.t && { t: w.t }), ...(w.ok && { ok: w.ok }), ...(w.z && { z: 1 }), ...(w.c != null && { c: w.c }), ...(w.l && { l: w.l }) })));

// ---------- frases ----------
export function walletType(type) {
  return { p2pkh: 'Legacy (P2PKH)', 'p2sh-p2wpkh': T`SegWit anidado (P2SH-P2WPKH)`, p2wpkh: 'SegWit (P2WPKH)', p2tr: 'Taproot (P2TR)' }[type] || '';
}
export const walletName = w => w.n || T`Cartera ${shortKey(w.spec.xpub)}`;
// Qué es lo pegado, en una línea (cuando se puede leer)
export function whatText(spec) {
  const what = spec.kind === 'desc' ? T`Descriptor de ${shortKey(spec.xpub)}` : T`Clave pública extendida (${spec.prefix})`;
  const ch = spec.chains.length === 2 ? T`recepción y cambio` : spec.chains[0].role === 'change' ? T`solo cambio` : T`solo recepción`;
  return `✓ ${what} · ${walletType(spec.type)} · ${ch}${spec.origin ? ` · ${spec.origin.fp}/${spec.origin.path}` : ''}`;
}
// Por qué no se puede seguir (xpub.js → parseKey().why)
export function keyWhy(why) {
  switch (why) {
    case 'xprv': return whyText('xprv');
    case 'network': return T`Es una clave de testnet (tpub, upub, vpub): aquí solo se siguen carteras de la red principal.`;
    case 'multisig': return T`Es de una cartera multifirma: aquí solo se siguen carteras de una sola firma (pkh, wpkh, sh(wpkh) y tr).`;
    case 'xpub-checksum': return T`Es una clave pública extendida, pero su suma de control no cuadra: falta, sobra o ha cambiado algún carácter. Cópiala otra vez.`;
    case 'xpub-bad': return T`Parece una clave pública extendida, pero no está entera o lleva algo de más. Cópiala otra vez.`;
    case 'key': return T`La clave pública que lleva no es válida. Cópiala otra vez.`;
    case 'desc-checksum': return T`La suma de control del descriptor (lo que va tras «#») no cuadra. Cópialo otra vez entero.`;
    case 'hardened': return T`Lleva pasos endurecidos («h» o «'») después de la clave: sin la clave privada no se pueden derivar. Usa la clave de la cuenta seguida de /0/* o /<0;1>/*.`;
    case 'single': return T`Es una sola clave (una sola dirección), no una cartera: pega la dirección.`;
    case 'tree': return T`Es un tr() con árbol de scripts: aquí solo Taproot de una clave (BIP 86).`;
    case 'multipath': return T`Solo se admite <0;1> (recepción y cambio).`;
    case 'unsupported': return T`Ese descriptor no se puede seguir aquí: solo pkh(), wpkh(), sh(wpkh()) y tr() de una sola clave.`;
    case 'long': return T`Demasiado largo para ser una clave o un descriptor.`;
    case 'empty': return T`Pega una dirección, una clave pública extendida o un descriptor.`;
    default: return T`No es una clave pública extendida ni un descriptor que se pueda leer.`;
  }
}
// Qué ve el servidor, según cuál sea (para decirlo antes de empezar y en el panel)
export function serverText(sv) {
  if (!sv) return '';
  if (sv.own) return T`Cada dirección que se deriva es una consulta a ${sv.name}, el servidor que elegiste. Si es tu propio nodo, nadie más lo ve; si no, quien lo opera ve tu IP junto a todas las direcciones de la cartera y puede unirlas.`;
  if (sv.pub) return T`Cada dirección que se deriva es una consulta a ${sv.name}, un servidor público: ve tu IP junto a todas las direcciones de la cartera, y que se consultan juntas, así que puede unirlas como tuyas con su saldo e historial. Con tu propio nodo (⚙ Servidores) no lo ve nadie más.`;
  return T`Cada dirección que se deriva es una consulta a ${sv.name}: quien lo opera ve tu IP junto a todas las direcciones de la cartera, y que se consultan juntas, así que puede unirlas. Con tu propio nodo (⚙ Servidores) no lo ve nadie más.`;
}
