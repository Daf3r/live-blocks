// «Direcciones»: los cálculos puros, sin DOM ni red (tests/addrwatch.test.mjs). La lista que se guarda
// (lb.addr), lo que contesta el servidor (/api/address/:a y /api/address/:a/txs) ya saneado, qué ha
// cambiado entre dos rondas (pago nuevo, confirmado, reemplazado o desaparecido), cada cuánto se
// pregunta y las frases de cada aviso. El servidor puede ser cualquiera (?api=): nada de lo que
// manda se da por bueno, y vale tanto el de esplora (mempool.space) como el de Electrum (cuenta los
// movimientos pero no las salidas, y da menos txs por página).
import { parseAddress, shortAddr } from './addr.js';
import { cleanNote, NOTE_MAX } from './follow-calc.js';
import { nf, fix, trim0 } from './format.js';
import { T } from './i18n.js';

export const ADDR_MAX = 20, NAME_MAX = NOTE_MAX;
export const POLL = { visible: 60000, hidden: 180000, max: 600000 };
const STORE_MAX = 16000, MAX_SATS = 21e14, MAX_IO = 20000, MAX_TXS = 200;
const TXID = /^[0-9a-f]{64}$/;
const int = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);
const sats = v => int(v, MAX_SATS);
const cap = (l, n) => (Array.isArray(l) ? (l.length > n ? l.slice(0, n) : l) : []);
// ¿es esta dirección? Las bech32 llegan en minúsculas; las base58 distinguen mayúsculas
const same = (x, a) => typeof x === 'string' && (a.startsWith('bc1') ? x.toLowerCase() === a : x === a);

// ---------- la lista guardada ----------
// Cada una: { a: dirección (normalizada), n: nombre (40 caracteres), t: cuándo se añadió (ms),
// p: 1 si se confirmó que se consulte en el servidor público, k: cuántos movimientos tenía la última
// vez, l: el último movimiento { id, t: hora del bloque (s) o 0, v: cuánto cambió su saldo (sats, con
// signo), c: 1 si ya estaba confirmado } }. Se valida al leerla: lo que no cuadra se descarta.
export function cleanLast(l) {
  if (!l || typeof l !== 'object' || !TXID.test(l.id)) return null;
  const v = Number.isInteger(l.v) && Math.abs(l.v) <= MAX_SATS ? l.v : 0;
  return { id: l.id, t: int(l.t, 4e9) ?? 0, v, c: l.c === 1 ? 1 : 0 };
}
export function cleanList(a, max = ADDR_MAX) {
  if (!Array.isArray(a)) return [];
  const out = [], seen = new Set();
  for (const x of a.slice(0, 500)) {
    if (out.length >= max) break;
    if (!x || typeof x !== 'object' || typeof x.a !== 'string') continue;
    const p = parseAddress(x.a);
    if (!p.ok || seen.has(p.addr)) continue;
    seen.add(p.addr);
    out.push({ a: p.addr, n: cleanNote(x.n), t: int(x.t, 1e14) ?? 0, p: x.p === 1 ? 1 : 0, k: int(x.k, 1e9), l: cleanLast(x.l) });
  }
  return out;
}
export function loadAddrs(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > STORE_MAX) return [];
  try { return cleanList(JSON.parse(raw)); } catch { return []; }
}
export const saveAddrs = list => JSON.stringify(list.map(w => ({ a: w.a, ...(w.n && { n: w.n }), ...(w.t && { t: w.t }), ...(w.p && { p: 1 }),
  ...(w.k != null && { k: w.k }), ...(w.l && { l: w.l }) })));

// ---------- archivo de la lista (Guardar la lista / Cargar una lista…) ----------
// Solo dirección, nombre y fecha: lo demás se vuelve a preguntar. Va aparte de la copia de seguridad.
export const listFile = (list, { version = '', date = '' } = {}) =>
  JSON.stringify({ app: 'live-blocks', kind: 'addresses', version, date, list: list.map(w => ({ a: w.a, ...(w.n && { n: w.n }), ...(w.t && { t: w.t }) })) }, null, 2);
export function readListFile(obj) {
  if (!obj || typeof obj !== 'object' || obj.app !== 'live-blocks' || obj.kind !== 'addresses' || !Array.isArray(obj.list)) return null;
  return cleanList(obj.list, 500).map(w => ({ ...w, p: 0, k: null, l: null }));
}
// Junta lo cargado con lo que ya hay: sin repetir y sin pasar del máximo. { list, added, had, over }
export function mergeLists(cur, add, max = ADDR_MAX) {
  const list = [...cur], have = new Set(cur.map(w => w.a));
  let added = 0, had = 0, over = 0;
  for (const w of add) {
    if (have.has(w.a)) { had++; continue; }
    if (list.length >= max) { over++; continue; }
    list.push(w); have.add(w.a); added++;
  }
  return { list, added, had, over };
}

// ---------- lo que contesta el servidor ----------
// GET /api/address/:a → { cc, mc: movimientos confirmados y en espera, bal: saldo confirmado (sats),
// pend: lo que cambia con lo que espera (con signo), sig: todo junto, para ver si algo ha cambiado }.
// null si no tiene esa forma (o es de otra dirección).
export function normStats(o, addr) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  if (o.address != null && !same(o.address, addr)) return null;
  const c = o.chain_stats, m = o.mempool_stats && typeof o.mempool_stats === 'object' ? o.mempool_stats : {};
  if (!c || typeof c !== 'object') return null;
  const cc = int(c.tx_count, 1e9), cf = sats(c.funded_txo_sum), cs = sats(c.spent_txo_sum);
  if (cc == null || cf == null || cs == null || cs > cf) return null;
  const mc = int(m.tx_count, 1e9) ?? 0, mf = sats(m.funded_txo_sum) ?? 0, ms = sats(m.spent_txo_sum) ?? 0;
  return { cc, mc, bal: cf - cs, pend: mf - ms, sig: [cc, mc, cf, cs, mf, ms].join(':') };
}
// GET /api/address/:a/txs (de lo más nuevo a lo más viejo: las que esperan y luego las últimas
// confirmadas) → [{ txid, conf, h, time, got, gave, net }]: cuánto le llega a la dirección, cuánto sale
// de ella y la diferencia. null si no es una lista.
export function normAddrTxs(list, addr) {
  if (!Array.isArray(list)) return null;
  const out = [], seen = new Set();
  for (const t of cap(list, MAX_TXS)) {
    if (!t || typeof t !== 'object' || !TXID.test(t.txid) || seen.has(t.txid)) continue;
    let got = 0, gave = 0;
    for (const o of cap(t.vout, MAX_IO)) if (o && same(o.scriptpubkey_address, addr)) got += sats(o.value) ?? 0;
    for (const i of cap(t.vin, MAX_IO)) if (i?.prevout && same(i.prevout.scriptpubkey_address, addr)) gave += sats(i.prevout.value) ?? 0;
    const st = t.status && typeof t.status === 'object' ? t.status : {}, conf = st.confirmed === true;
    seen.add(t.txid);
    out.push({ txid: t.txid, conf, h: conf ? int(st.block_height, 1e8) ?? 0 : 0, time: conf ? int(st.block_time, 4e9) ?? 0 : 0, got, gave, net: got - gave });
  }
  return out;
}

// ---------- qué ha cambiado ----------
// st: lo sabido de la ronda anterior { known: Map txid → { conf, h, net, tip }, maxH, base } (null la
// primera vez: entonces todo se apunta y no se avisa de nada). txs: normAddrTxs de ahora. cc: los
// confirmados que dice /api/address (para saber si la lista vino entera). tip: altura de ahora.
// Devuelve { known, maxH, base: true, events: [{ kind, txid, net, conf?, h?, was? }] }:
//   new      una tx que no estaba (en espera, o ya confirmada si llegó y se confirmó entre dos rondas)
//   conf     una que esperaba se ha confirmado
//   replaced una que esperaba ya no está y en su lugar hay otra en el mismo sentido (RBF)
//   gone     una que esperaba falta dos rondas seguidas, y si se hubiera confirmado se vería:
//            reemplazada o descartada. Una sola vez puede ser un servidor (de varios, detrás de un
//            balanceador) que aún no la tiene: se espera a la siguiente.
// Lo de antes que ya no sale en la respuesta se olvida: la lista va de lo más nuevo a lo más viejo y
// lo que se cae por el final no vuelve.
export function diffTxs(st, txs, { cc = null, tip = 0 } = {}) {
  const known = st?.known instanceof Map ? st.known : new Map(), first = !st?.base, prevMax = st?.maxH || 0;
  const now = new Map(), events = [];
  let maxH = prevMax, oldest = Infinity, confN = 0;
  for (const t of txs) if (t.conf) { confN++; if (t.h > 0 && t.h < oldest) oldest = t.h; if (t.h > maxH) maxH = t.h; }
  for (const t of txs) {
    const k = known.get(t.txid);
    now.set(t.txid, { conf: t.conf, h: t.h, net: t.net, tip: t.conf ? 0 : k && !k.conf ? k.tip : tip });
    if (first) continue;
    // una confirmada que no se conocía solo es nueva si está a la altura de lo último visto o por encima
    // (más abajo sería una vieja que la lista no traía antes)
    if (!k) { if (!t.conf || !prevMax || t.h >= prevMax) events.push({ kind: 'new', txid: t.txid, net: t.net, conf: t.conf, h: t.h }); }
    else if (!k.conf && t.conf) events.push({ kind: 'conf', txid: t.txid, net: t.net, h: t.h });
  }
  if (!first) {
    const complete = cc != null && confN >= cc;                   // vino toda la historia confirmada
    for (const [id, k] of known) {
      if (now.has(id) || k.conf) continue;
      // si se hubiera confirmado estaría por encima del bloque en que se la vio esperando: ¿llega ahí la lista?
      if (!complete && !(k.tip > 0 && oldest <= k.tip)) continue;  // no se puede saber: se olvida sin decir nada
      const i = events.findIndex(e => e.kind === 'new' && !e.was && Math.sign(e.net) === Math.sign(k.net));
      if (i >= 0) { events[i] = { ...events[i], kind: events[i].conf ? 'new' : 'replaced', was: id }; continue; }
      const miss = (k.miss || 0) + 1;
      if (miss < 2) now.set(id, { ...k, miss }); else events.push({ kind: 'gone', txid: id, net: k.net });
    }
  }
  return { known: now, maxH, base: true, events };
}

// El último movimiento, para la fila: el primero que espera o, si no, el confirmado más alto.
export function lastActivity(txs) {
  if (!Array.isArray(txs) || !txs.length) return null;
  const t = txs.find(x => !x.conf) || txs.filter(x => x.conf).sort((a, b) => b.h - a.h)[0];
  return t ? { id: t.txid, t: t.time || 0, v: t.net, c: t.conf ? 1 : 0 } : null;
}

// ---------- ritmo ----------
// Cada cuánto se pregunta (ms), o null para no preguntar: sin direcciones, o en segundo plano sin los
// avisos del sistema (al volver se pregunta enseguida). fails: rondas seguidas que han fallado (la espera
// se dobla hasta 10 min); retry: lo que pidió el servidor con Retry-After (s). ±10 % al azar.
export function pollDelay({ n = 0, hidden = false, notify = false, fails = 0, retry = 0, rand = Math.random } = {}) {
  if (!n || (hidden && !notify)) return null;
  let d = hidden ? POLL.hidden : POLL.visible;
  if (fails > 0) d = Math.min(POLL.max, d * 2 ** Math.min(fails, 4));
  d = Math.max(d, Math.min(Number(retry) || 0, 900) * 1000);
  return Math.round(d * (0.9 + 0.2 * rand()));
}

// ---------- cifras y frases ----------
// Un importe exacto: los pagos se comprueban al satoshi. Poco: «546 sats»; si no, en BTC sin ceros de cola.
export function fmtAmt(s) {
  s = Math.abs(Math.round(Number(s) || 0));
  return s === 1 ? '1 sat' : s < 100000 ? `${nf.format(s)} sats` : `${trim0(fix(s / 1e8, 8))} BTC`;
}
export const fmtSigned = s => (s > 0 ? '+' : s < 0 ? '−' : '') + fmtAmt(s);

// Título y texto de un aviso. name: el nombre que le diste (o la dirección abreviada).
export function eventText(e, name) {
  const amt = fmtAmt(e.net), dir = e.net > 0 ? 'in' : e.net < 0 ? 'out' : 'zero';
  const blk = e.h > 0 ? T`, en el bloque #${nf.format(e.h)}` : '';
  switch (e.kind) {
    case 'new':
      if (e.conf) return { title: T`Movimiento confirmado`, body: dir === 'in' ? T`${name} ha recibido ${amt} (ya confirmado${blk})` : dir === 'out' ? T`De ${name} han salido ${amt} (ya confirmado${blk})` : T`Una tx confirmada mueve ${name} sin cambiar su saldo${blk}` };
      return dir === 'in' ? { title: T`Pago entrante`, body: T`Llega un pago de ${amt} a ${name} (sin confirmar)` }
        : dir === 'out' ? { title: T`Pago saliente`, body: T`Sale un pago de ${amt} de ${name} (sin confirmar)` }
          : { title: T`Movimiento en ${name}`, body: T`Una tx nueva mueve ${name} sin cambiar su saldo (sin confirmar)` };
    case 'conf':
      return { title: T`Pago confirmado`, body: dir === 'in' ? T`Confirmado: el pago de ${amt} a ${name}${blk}` : dir === 'out' ? T`Confirmado: el pago de ${amt} que sale de ${name}${blk}` : T`Confirmada la tx que mueve ${name}${blk}` };
    case 'replaced':
      return { title: T`Pago reemplazado`, body: dir === 'out' ? T`El pago que sale de ${name} se ha reemplazado por otra tx: ahora salen ${amt} (sin confirmar)` : T`El pago a ${name} se ha reemplazado por otra tx: ahora llegan ${amt} (sin confirmar)` };
    case 'gone':
      return { title: T`Pago desaparecido`, body: dir === 'out' ? T`El pago de ${amt} que salía de ${name} ya no está en el mempool: reemplazado o descartado.` : T`El pago de ${amt} a ${name} ya no está en el mempool: reemplazado o descartado.` };
    case 'balance':
      return { title: T`Saldo cambiado`, body: T`El saldo de ${name} ha cambiado: ${fmtSigned(e.net)}` };
    case 'since':
      return { title: T`Novedades en ${name}`, body: e.n === 1 ? T`${name}: un movimiento desde la última vez que abriste la app` : T`${name}: ${nf.format(e.n)} movimientos desde la última vez que abriste la app` };
    default: return { title: '', body: '' };
  }
}
// El nombre para los avisos: el tuyo o, si no le pusiste, la dirección abreviada
export const nameOf = w => w.n || shortAddr(w.a, true);

// Por qué ha fallado una consulta, en una palabra: 'net' (sin red, caído o sin respuesta), 'http' (con su
// código), 'format' (respuesta que no se entiende) o 'big'.
export function errWhy(e) {
  if (e?.status) return { why: 'http', status: e.status };
  if (e?.kind === 'format') return { why: e.big || /grande|large/.test(String(e.message)) ? 'big' : 'format' };   // la marca de api.js; el texto, por si viene de otro sitio
  return { why: 'net' };
}
export function errText(err, host) {
  if (!err) return '';
  if (err.why === 'http') return err.status === 429 ? T`${host} pide ir más despacio: se espera antes de volver a preguntar.` : T`${host} no da esta dirección (HTTP ${err.status}). Se vuelve a intentar.`;
  if (err.why === 'big') return T`La respuesta de ${host} es demasiado grande (¿una dirección con muchísimo movimiento?).`;
  if (err.why === 'format') return T`${host} ha contestado algo que no se entiende.`;
  return T`${host} no ha respondido. Se vuelve a intentar.`;
}
// Por qué no vale lo que se ha pegado (addr.js → parseAddress().why)
export function whyText(why) {
  switch (why) {
    case 'empty': return T`Pega una dirección.`;
    case 'chars': return T`Lleva caracteres que no pueden ir en una dirección (en las bc1 no hay «b», «i», «o» ni un «1» tras el primero; en las que empiezan por 1 o 3, ni «0», «O», «I» ni «l»). Cópiala otra vez.`;
    case 'case': return T`Mezcla mayúsculas y minúsculas: una dirección bc1 va entera en minúsculas o entera en mayúsculas.`;
    case 'checksum': return T`La suma de control no cuadra: falta, sobra o ha cambiado algún carácter. Cópiala otra vez.`;
    case 'network': return T`Es una dirección de testnet o signet: aquí solo se siguen direcciones de la red principal.`;
    case 'long': return T`Demasiado larga para ser una dirección.`;
    case 'txid': return T`Eso es un txid, no una dirección: búscalo arriba, en el buscador.`;
    case 'lightning': return T`Es una factura u oferta de Lightning, no una dirección de la cadena.`;
    case 'xpub': return T`Es una clave pública extendida (xpub): deja ver todas las direcciones de un monedero. Aquí solo se siguen direcciones sueltas.`;
    case 'xprv': case 'wif': return T`¡Eso es una clave privada! Con ella se pueden gastar tus fondos: no la pegues en ninguna web. Se ha borrado de la caja y no ha salido de este navegador.`;
    case 'sp': return T`Es una dirección de pagos silenciosos (BIP 352): cada pago llega a una dirección distinta, así que no se puede seguir así.`;
    default: return T`No es una dirección Bitcoin válida.`;
  }
}
