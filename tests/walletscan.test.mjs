// node --test tests/walletscan.test.mjs   («Carteras (xpub)», en pruebas: el presupuesto de carga, la
// búsqueda con gap limit, el sondeo ligero, los avisos de toda la cartera y lo que se guarda, contra un
// servidor simulado con reloj de mentira: se cuentan las peticiones y cuándo salen.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { W, STORE_KEY, FLAG_KEY, nextWait, backoff, perMin, createGate, newWallet, scanNext, scanProgress, scan, pollSet, pollRound, roundDelay, estimate,
  walletNets, walletEvents, totals, recentTxs, lastOf, recentUsed, loadRecent, loadWallets, saveWallets, keyWhy, whatText, walletName, serverText } from '../src/walletscan.js';
import { parseKey, deriver } from '../src/xpub.js';
import { eventText } from '../src/addrwatch.js';

// BIP 84 (cuenta 0 del vector oficial: no es de nadie)
const Z = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
const R0 = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', C0 = 'bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el';
const EXT = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', EXT2 = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
const TIP = 900000, id = n => n.toString(16).padStart(64, '0');
const spec = (s = Z) => { const p = parseKey(s); assert.ok(p.ok, p.why); return p.spec; };
const stopErr = () => Object.assign(new Error('stopped'), { stopped: true });

// Un servidor de direcciones simulado (la forma de esplora) con reloj de mentira. latency: lo que tarda
// cada respuesta (ms). fail(path, st) → un error para lanzar, o nada.
function sim({ latency = 300, fail = null } = {}) {
  const st = { clock: 1.7e12, txs: new Map(), log: [], inflight: 0, maxIn: 0, n: 0 };
  const io = {
    now: () => st.clock,
    tip: () => TIP,
    sleep: async (ms, signal) => { if (signal?.aborted) throw stopErr(); st.clock += ms; },
    async get(path, { signal } = {}) {
      st.inflight++; st.maxIn = Math.max(st.maxIn, st.inflight);
      st.log.push({ t: st.clock, path });
      try {
        await Promise.resolve();
        st.clock += latency;
        if (signal?.aborted) throw stopErr();
        const e = fail?.(path, st);
        if (e) throw e;
        const m = /^\/api\/address\/([0-9a-zA-Z]+)(\/txs)?$/.exec(path);
        assert.ok(m, 'solo /api/address/:a y /api/address/:a/txs: ' + path);
        const list = [...(st.txs.get(m[1]) || [])].sort((a, b) => (a.status.confirmed === b.status.confirmed ? (b.status.block_height || 0) - (a.status.block_height || 0) : a.status.confirmed ? 1 : -1));
        return m[2] ? structuredClone(list) : statsOf(m[1], list);
      } finally { st.inflight--; }
    },
  };
  io.gate = createGate({ now: io.now, sleep: io.sleep });
  // una tx: ins/outs = [[dirección, sats]]
  const add = (n, { ins = [[EXT, 1e6]], outs = [], conf = false, h = 0 } = {}) => {
    const t = { txid: id(n), vin: ins.map(([a, v]) => ({ txid: id(9999), vout: 0, prevout: { scriptpubkey_address: a, value: v } })),
      vout: outs.map(([a, v]) => ({ scriptpubkey_address: a, value: v })), status: conf ? { confirmed: true, block_height: h, block_time: 1.7e9 + h } : { confirmed: false } };
    for (const a of new Set([...ins, ...outs].map(x => x[0]))) { if (!st.txs.has(a)) st.txs.set(a, []); st.txs.get(a).push(t); }
    return t;
  };
  const drop = n => { for (const l of st.txs.values()) { const i = l.findIndex(t => t.txid === id(n)); if (i >= 0) l.splice(i, 1); } };
  const confirm = (n, h) => { for (const l of st.txs.values()) for (const t of l) if (t.txid === id(n)) t.status = { confirmed: true, block_height: h, block_time: 1.7e9 + h }; };
  const count = re => st.log.filter(r => re.test(r.path)).length;
  return { st, io, add, drop, confirm, count };
}
function statsOf(a, list) {
  const s = { chain_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 }, mempool_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 } };
  for (const t of list) {
    const o = t.status.confirmed ? s.chain_stats : s.mempool_stats;
    o.tx_count++;
    for (const v of t.vout) if (v.scriptpubkey_address === a) o.funded_txo_sum += v.value;
    for (const v of t.vin) if (v.prevout.scriptpubkey_address === a) o.spent_txo_sum += v.prevout.value;
  }
  return { address: a, ...s };
}
const addrsOf = async (s, c, from, to) => { const d = deriver(s); const out = []; for (let i = from; i <= to; i++) out.push(await d.at(c, i)); return out; };
// la mayor cantidad de peticiones que han salido en 60 s seguidos
const peak = log => { let m = 0; for (let i = 0, j = 0; i < log.length; i++) { while (log[i].t - log[j].t >= 60000) j++; m = Math.max(m, i - j + 1); } return m; };

test('el presupuesto: constantes documentadas y coherentes', () => {
  assert.ok(Object.isFrozen(W));
  assert.deepEqual([W.KEYS, W.ADDRS, W.GAP, W.WIN_RECV, W.WIN_CHANGE, W.RATE, W.SPACING, W.AGAIN, W.TRIES], [3, 200, 20, 5, 2, 12, 5000, 120000, 3]);
  assert.equal(W.SPACING * W.RATE, 60000, 'una cada SPACING es RATE por minuto');
  assert.ok(W.POLL.visible * 0.9 > W.AGAIN, 'una ronda nunca repite una dirección antes de AGAIN, ni con el ±10 %');
  assert.ok(W.POLL.visible >= 60000 && W.POLL.hidden >= 4 * W.POLL.visible && W.POLL.max >= W.POLL.hidden);
  assert.equal(STORE_KEY, 'lb.xpub'); assert.equal(FLAG_KEY, 'lb.xpubon');
  // lo que se dice antes de empezar: 40 en la búsqueda (4-6 min), 7 por ronda, ~2 por minuto en reposo
  const e = estimate(spec());
  assert.deepEqual([e.scan, e.minutes, e.upTo, e.round], [40, 4, 6, 7]);
  assert.ok(e.perMin > 2 && e.perMin < 2.5, String(e.perMin));
  assert.equal(estimate(spec(`wpkh(${Z}/0/*)`)).round, 5);
});

test('nextWait: una cada 5 s, tanto descanso como tardó la anterior, y nunca más de 12 en un minuto', () => {
  assert.equal(nextWait({ now: 0 }), 0);
  assert.equal(nextWait({ now: 1000, last: { start: 0, end: 300 } }), 4000);              // 5 s entre comienzos
  assert.equal(nextWait({ now: 5000, last: { start: 0, end: 4000 } }), 3000);             // tardó 4 s: descansa 4 s
  assert.equal(nextWait({ now: 2000, last: { start: 0, end: 0 } }), 3000);                // aún sin volver (no pasa: es de una en una)
  const starts = Array.from({ length: 12 }, (_, i) => i * 1000);
  assert.equal(nextWait({ now: 12000, starts, last: { start: 11000, end: 11100 } }), 48000);   // 12 en el último minuto: hasta que salga la primera
  assert.equal(nextWait({ now: 70000, starts, last: { start: 11000, end: 11100 } }), 0);
  // la espera tras un fallo: 15 s, 30 s, 60 s…, o lo que pida Retry-After, con tope de 10 min
  assert.deepEqual([1, 2, 3, 4].map(n => backoff(n)), [15000, 30000, 60000, 120000]);
  assert.equal(backoff(1, 90), 90000); assert.equal(backoff(9), 600000); assert.equal(backoff(1, 99999), 600000);
  assert.equal(perMin([], 1e6), 0);
  assert.equal(perMin(Array.from({ length: 6 }, (_, i) => i * 60000), 300000).toFixed(3), (6 / (305 / 60)).toFixed(3));
  assert.equal(perMin(Array.from({ length: 13 }, (_, i) => i * 5000), 60000), 12, 'a tope: 12/min, no 13');
  assert.equal(perMin([1000], 1000), 1);
});

test('la puerta: de una en una entre todas las carteras, con el hueco que toque', async () => {
  for (const latency of [50, 3500]) {
    const { io, st } = sim({ latency });
    const runs = [];
    for (let k = 0; k < 3; k++) for (let i = 0; i < 15; i++) runs.push(io.gate.run(() => io.get(`/api/address/${R0}`)));
    await Promise.all(runs);
    assert.equal(st.maxIn, 1, 'nunca dos a la vez');
    assert.ok(peak(st.log) <= W.RATE, 'como mucho 12 por minuto');
    for (let i = 1; i < st.log.length; i++) assert.ok(st.log[i].t - st.log[i - 1].t >= Math.max(W.SPACING, 2 * latency) - 1, `hueco ${i}`);
  }
  // cancelar: lo que espera en la puerta no sale
  const { io, st } = sim();
  const ctl = new AbortController();
  const a = io.gate.run(() => io.get(`/api/address/${R0}`), ctl.signal), b = io.gate.run(() => io.get(`/api/address/${C0}`), ctl.signal);
  ctl.abort();
  await assert.rejects(a, e => e.stopped); await assert.rejects(b, e => e.stopped);
  assert.equal(st.log.length, 0);
});

test('búsqueda con gap limit: 20 seguidas sin usar tras la última usada, en recepción y cambio', async () => {
  // sin usar: 20 + 20
  {
    const { io, count } = sim(), w = newWallet(spec());
    assert.deepEqual(scanProgress(w), { done: 0, total: 40 });
    assert.equal(await scan(w, io), 'done');
    assert.equal(count(/^\/api\/address\/\w+$/), 40); assert.equal(count(/\/txs$/), 0);
    assert.deepEqual(scanProgress(w), { done: 40, total: 40 });
    assert.equal(w.phase, 'ready'); assert.equal(w.capped, false); assert.deepEqual(totals(w), { bal: 0, pend: 0, used: 0, k: 0, n: 40 });
  }
  // usadas la 3 y la 15 de recepción (la 15 está dentro del hueco de la 3) y la 0 de cambio; la 40 queda fuera
  {
    const s = spec(), S = sim(), { io, add, count } = S, w = newWallet(s);
    const r = await addrsOf(s, 0, 0, 40), c = await addrsOf(s, 1, 0, 0);
    add(1, { outs: [[r[3], 5000]], conf: true, h: 800000 });
    add(2, { outs: [[r[15], 7000]], conf: true, h: 800001 });
    add(3, { outs: [[c[0], 1000]], conf: true, h: 800002 });
    add(4, { outs: [[r[40], 9000]], conf: true, h: 800003 });
    const steps = [];
    assert.equal(await scan(w, io, { onStep: () => steps.push(scanProgress(w)) }), 'done');
    assert.equal(count(/^\/api\/address\/\w+$/), 36 + 21, '0-35 de recepción y 0-20 de cambio');
    assert.equal(count(/\/txs$/), 0, 'la búsqueda no pide listas (salvo lo que espera)');
    assert.deepEqual(w.chains.map(ch => ch.used), [15, 0]);
    assert.deepEqual(totals(w), { bal: 13000, pend: 0, used: 3, k: 3, n: 57 });
    assert.ok(!w.mine.has(r[40]));
    assert.deepEqual(steps.at(-1), { done: 57, total: 57 });
    assert.ok(steps.every((p, i) => !i || p.done >= steps[i - 1].done), 'el progreso solo avanza');
    assert.equal(steps[0].total, 40);
    assert.equal(steps.find(p => p.done === 4).total, 44, 'el total crece al aparecer una usada: «Buscando… 4/44»');
    assert.equal(steps.find(p => p.done === 16).total, 56);
  }
});

test('tope de 200 direcciones por cartera y de 3 carteras', async () => {
  const s = spec(), { io, add, count } = sim({ latency: 10 }), w = newWallet(s);
  const r = await addrsOf(s, 0, 0, 260);
  r.forEach((a, i) => add(10 + i, { outs: [[a, 1000]], conf: true, h: 700000 + i }));
  assert.equal(await scan(w, io), 'done');
  assert.equal(count(/^\/api\/address\/\w+$/), W.ADDRS);
  assert.equal(w.capped, true, 'avisa de que no ha llegado al final');
  assert.equal(scanNext(w), null);
  assert.equal(scanProgress(w).total, W.ADDRS);
  // 3 carteras como mucho y sin repetir (la misma clave con el mismo tipo)
  const keys = [Z, `wpkh(${Z}/0/*)`, `wpkh(${Z}/1/*)`, `tr(${Z}/<0;1>/*)`, Z];
  const l = loadWallets(JSON.stringify(keys.map(k => ({ k }))));
  assert.equal(l.length, W.KEYS);
  assert.equal(new Set(l.map(x => x.id)).size, 3);
});

test('fallos: espera creciente, se para a los 3 seguidos y luego sigue donde iba', async () => {
  let down = true, n429 = 0;
  const S = sim({ fail: (p, st) => (down ? Object.assign(new Error('HTTP 503'), { status: 503 }) : null) }), { io, st, count } = S;
  const w = newWallet(spec()), sleeps = [], sleep = io.sleep;
  io.sleep = async (ms, sg) => { sleeps.push(ms); return sleep(ms, sg); };
  assert.equal(await scan(w, io), 'failed');
  assert.equal(st.log.length, 3, 'tres intentos y se para: no insiste');
  assert.deepEqual(sleeps, [15000, 30000]);
  assert.equal(w.err.status, 503); assert.equal(w.phase, 'failed');
  assert.deepEqual(scanProgress(w), { done: 0, total: 40 }, 'no da por buscada la que falló');
  down = false; w.fails = 0;
  assert.equal(await scan(w, io), 'done');
  assert.equal(count(/^\/api\/address\/\w+$/), 3 + 40);
  // 429 con Retry-After: se espera lo que pide
  const T = sim({ fail: () => (n429++ < 1 ? Object.assign(new Error('HTTP 429'), { status: 429, retryAfter: 120 }) : null) }), w2 = newWallet(spec()), sl = [];
  const s2 = T.io.sleep; T.io.sleep = async (ms, sg) => { sl.push(ms); return s2(ms, sg); };
  assert.equal(await scan(w2, T.io), 'done');
  assert.equal(sl[0], 120000);
  assert.ok(T.st.log[1].t - T.st.log[0].t >= 120000);
});

test('cancelar la búsqueda: se para enseguida y se reanuda sin repetir', async () => {
  const S = sim(), { io, st, count } = S, w = newWallet(spec()), ctl = new AbortController();
  const p = scan(w, io, { signal: ctl.signal, onStep: () => { if (scanProgress(w).done === 14) ctl.abort(); } });
  assert.equal(await p, 'stopped');
  assert.equal(w.phase, 'stopped');
  assert.deepEqual(scanProgress(w), { done: 14, total: 40 });
  assert.equal(st.log.length, 14);
  assert.equal(await scan(w, io), 'done');
  assert.equal(count(/^\/api\/address\/\w+$/), 40, 'ninguna dos veces');
});

test('sondeo: lo que espera, lo que tiene saldo y la ventana de 5 + 2; nada antes de 2 min', async () => {
  const s = spec(), S = sim(), { io, st, add } = S, w = newWallet(s);
  const r = await addrsOf(s, 0, 0, 30), c = await addrsOf(s, 1, 0, 25);
  add(1, { outs: [[r[2], 50000]], conf: true, h: 800000 });                  // con saldo
  add(2, { outs: [[r[0], 1000]], conf: true, h: 800001 });                   // usada y vacía
  add(3, { ins: [[r[0], 1000]], outs: [[EXT, 900]], conf: true, h: 800002 });
  await scan(w, io);
  const key = it => it.c + ':' + it.i;
  // al acabar la búsqueda: solo lo que se miró hace 2 min o más (las de cambio, las últimas, aún no)
  const now0 = pollSet(w, st.clock);
  assert.ok(now0.every(it => st.clock - w.info.get(w.byIdx[it.c][it.i]).at >= W.AGAIN));
  assert.ok(!now0.map(key).includes('1:0') && !now0.map(key).includes('1:1'));
  st.clock += 10 * 60000;
  assert.deepEqual(pollSet(w, st.clock).map(key), ['0:2', '0:3', '0:4', '0:5', '0:6', '0:7', '1:0', '1:1']);
  st.clock += 30 * 60000;
  assert.deepEqual(pollSet(w, st.clock).map(key), ['0:2', '0:3', '0:4', '0:5', '0:6', '0:7', '1:0', '1:1', '0:0'], 'y una usada y vacía, como mucho, cada 30 min');
  // una ronda sin novedades: solo /api/address (ninguna lista)
  const before = st.log.length, out = await pollRound(w, io);
  assert.equal(out.asked, 9); assert.equal(st.log.length - before, 9);
  assert.ok(st.log.slice(before).every(x => !x.path.endsWith('/txs')));
  assert.deepEqual(out.events, []);
  // la siguiente, enseguida: nada (todo mirado hace menos de 2 min)
  assert.equal((await pollRound(w, io)).asked, 0);
  void c;
});

test('un pago llega, se confirma; la ventana avanza; /txs solo cuando algo cambia', async () => {
  const s = spec(), S = sim(), { io, st, add, confirm } = S, w = newWallet(s);
  const r = await addrsOf(s, 0, 0, 30);
  await scan(w, io);
  st.clock += W.POLL.visible;
  add(1, { outs: [[r[0], 25000]] });
  let before = st.log.length, out = await pollRound(w, io);
  const asked = st.log.slice(before).map(x => x.path);
  assert.equal(out.events.length, 1);
  assert.equal(out.events[0].kind, 'new'); assert.equal(out.events[0].net, 25000); assert.equal(out.events[0].conf, false);
  assert.equal(eventText(out.events[0], walletName(w)).title, 'Pago entrante');
  assert.equal(asked.filter(p => p.endsWith('/txs')).length, 1, 'la lista solo de la que cambió');
  assert.ok(asked.includes(`/api/address/${r[5]}`), 'la ventana avanza: entra la 5');
  assert.equal(asked.length, 7 + 1 + 1);
  assert.deepEqual(w.chains.map(ch => ch.used), [0, -1]);
  assert.deepEqual(totals(w), { bal: 0, pend: 25000, used: 1, k: 1, n: 40 });
  // se confirma
  st.clock += W.POLL.visible; confirm(1, TIP + 1);
  before = st.log.length; out = await pollRound(w, io);
  assert.deepEqual(out.events.map(e => [e.kind, e.net, e.h]), [['conf', 25000, TIP + 1]]);
  assert.equal(st.log.slice(before).filter(x => x.path.endsWith('/txs')).length, 1);
  assert.deepEqual(lastOf(w), { id: id(1), t: 1.7e9 + TIP + 1, v: 25000, c: 1 });
  // y luego, nada: ninguna lista
  st.clock += W.POLL.visible;
  before = st.log.length; out = await pollRound(w, io);
  assert.deepEqual(out.events, []);
  assert.equal(st.log.slice(before).filter(x => x.path.endsWith('/txs')).length, 0);
});

test('lo que ya esperaba al empezar no se avisa como nuevo; su confirmación, sí', async () => {
  const s = spec(), S = sim(), { io, st, add, confirm, count } = S, w = newWallet(s);
  const r = await addrsOf(s, 0, 0, 1);
  add(1, { outs: [[r[1], 3000]] });
  await scan(w, io);
  assert.equal(count(/\/txs$/), 1, 'la búsqueda pide la lista solo de la que espera');
  assert.equal(recentTxs(w).length, 1);
  st.clock += W.POLL.visible;
  assert.deepEqual((await pollRound(w, io)).events, []);
  st.clock += W.POLL.visible; confirm(1, TIP + 2);
  assert.deepEqual((await pollRound(w, io)).events.map(e => e.kind), ['conf']);
});

test('reemplazado (RBF) y desaparecido', async () => {
  const s = spec(), S = sim(), { io, st, add, drop } = S, w = newWallet(s);
  const r = await addrsOf(s, 0, 0, 3);
  await scan(w, io);
  st.clock += W.POLL.visible; add(1, { outs: [[r[0], 40000]] });
  assert.deepEqual((await pollRound(w, io)).events.map(e => e.kind), ['new']);
  st.clock += W.POLL.visible; drop(1); add(2, { outs: [[r[0], 39000]] });
  const ev = (await pollRound(w, io)).events;
  assert.deepEqual(ev.map(e => [e.kind, e.net, e.was]), [['replaced', 39000, id(1)]]);
  assert.equal(eventText(ev[0], 'Ahorro').title, 'Pago reemplazado');
  // la nueva desaparece: una ronda sin ella no basta; a la segunda, sí
  st.clock += W.POLL.visible; drop(2);
  assert.deepEqual((await pollRound(w, io)).events, []);
  st.clock += W.POLL.visible;
  const g = (await pollRound(w, io)).events;
  assert.deepEqual(g.map(e => [e.kind, e.net]), [['gone', 39000]]);
  st.clock += W.POLL.visible;
  assert.deepEqual((await pollRound(w, io)).events, [], 'una sola vez');
});

test('un gasto con cambio: un aviso, con lo que sale de toda la cartera', async () => {
  const s = spec(), S = sim(), { io, st, add } = S, w = newWallet(s);
  const r = await addrsOf(s, 0, 0, 1), c = await addrsOf(s, 1, 0, 0);
  add(1, { outs: [[r[0], 100000]], conf: true, h: 800000 });
  await scan(w, io);
  st.clock += W.POLL.visible;
  add(2, { ins: [[r[0], 100000]], outs: [[EXT2, 60000], [c[0], 39000]] });
  const out = await pollRound(w, io);
  assert.deepEqual(out.events.map(e => [e.kind, e.net]), [['new', -61000]]);
  assert.equal(eventText(out.events[0], 'Ahorro').body, 'Sale un pago de 61.000 sats de Ahorro (sin confirmar)');
  assert.deepEqual(w.chains.map(ch => ch.used), [0, 0]);
  assert.equal(totals(w).pend, -61000);
});

test('walletNets y walletEvents: sumas de la cartera y sin repetir', () => {
  const mine = new Set([R0, C0]);
  const list = [{ txid: id(1), vin: [{ prevout: { scriptpubkey_address: R0, value: 5000 } }], vout: [{ scriptpubkey_address: C0, value: 3000 }, { scriptpubkey_address: EXT, value: 1500 }], status: { confirmed: false } },
    { txid: id(2), vin: [], vout: [{ scriptpubkey_address: R0.toUpperCase(), value: 7 }, { scriptpubkey_address: R0, value: 1.5 }], status: { confirmed: true, block_height: 5, block_time: 9 } },
    { txid: 'malo' }, null];
  const n = walletNets(list, mine);
  assert.deepEqual([...n.values()], [{ txid: id(1), conf: false, h: 0, time: 0, net: -2000 }, { txid: id(2), conf: true, h: 5, time: 9, net: 7 }]);
  const w = { seen: new Map() };
  assert.equal(walletEvents(w, [{ kind: 'new', txid: id(1), net: -5000, conf: false }], n)[0].net, -2000);
  assert.deepEqual(walletEvents(w, [{ kind: 'new', txid: id(1), net: 3000, conf: false }], n), [], 'la misma tx desde otra dirección');
  assert.deepEqual(walletEvents(w, [{ kind: 'new', txid: id(1), net: 3000, conf: true, h: 9 }], n).map(e => e.kind), ['conf'], 'vista ya confirmada desde otra: es su confirmación');
  assert.deepEqual(walletEvents(w, [{ kind: 'conf', txid: id(1), net: 3000 }], n), []);
  assert.deepEqual(walletEvents(w, [{ kind: 'balance', txid: id(3), net: 1 }]), []);
});

test('ritmo entre rondas: 2,5 min a la vista, 10 en segundo plano con avisos, nada sin ellos', () => {
  assert.equal(roundDelay({ hidden: true, notify: false }), null);
  assert.equal(roundDelay({ rand: () => 0.5 }), W.POLL.visible);
  assert.equal(roundDelay({ hidden: true, notify: true, rand: () => 0.5 }), W.POLL.hidden);
  assert.equal(roundDelay({ rand: () => 0 }), W.POLL.visible * 0.9);
  assert.equal(roundDelay({ fails: 2, rand: () => 0.5 }), W.POLL.visible * 4);
  assert.equal(roundDelay({ fails: 9, rand: () => 0.5 }), W.POLL.max);
  assert.equal(roundDelay({ retry: 900, rand: () => 0.5 }), 900000);
});

// Lo medido (con el reloj de mentira) para el informe: búsqueda y una hora en reposo, con un servidor rápido y
// con uno de Electrum (3,5 s por dirección), una y tres carteras.
test('medido: peticiones por minuto en la búsqueda y en reposo', async () => {
  const res = {};
  for (const [name, latency, nW] of [['rápido', 300, 1], ['electrum', 3500, 1], ['electrum×3', 3500, 3]]) {
    const { io, st } = sim({ latency });
    const ws = [spec(), spec(`tr(${Z}/<0;1>/*)`), spec(`pkh(${Z}/<0;1>/*)`)].slice(0, nW).map(s => newWallet(s));
    const t0 = st.clock;
    await Promise.all(ws.map(w => scan(w, io)));
    const scanMin = (st.clock - t0) / 60000, scanN = st.log.length;
    assert.equal(st.maxIn, 1);
    const t1 = st.clock, n1 = st.log.length;
    while (st.clock - t1 < 3600000) {
      for (const w of ws) await pollRound(w, io);
      st.clock += roundDelay({ rand: () => 0 });                       // lo más seguido que puede ir
    }
    const idle = (st.log.length - n1) / ((st.clock - t1) / 60000);
    assert.ok(peak(st.log) <= W.RATE, `${name}: pico ${peak(st.log)}`);
    assert.ok(idle <= 3 * nW, `${name}: ${idle}`);
    res[name] = { scan: `${scanN} en ${scanMin.toFixed(1)} min = ${(scanN / scanMin).toFixed(1)}/min`, idle: idle.toFixed(2) + '/min', peak: peak(st.log) };
  }
  console.log('# medido', JSON.stringify(res));
});

test('«Ver las txs»: las listas de las 3 usadas más recientes, sin repetir antes de 2 min', async () => {
  const s = spec(), S = sim(), { io, st, add, count } = S, w = newWallet(s);
  const r = await addrsOf(s, 0, 0, 6), c = await addrsOf(s, 1, 0, 1);
  [0, 2, 4, 6].forEach((i, k) => add(1 + k, { outs: [[r[i], 1000 + k]], conf: true, h: 800000 + k }));
  add(9, { outs: [[c[1], 5]], conf: true, h: 800009 });
  await scan(w, io);
  assert.deepEqual(recentUsed(w).map(x => x.c + ':' + x.i), ['0:6', '1:1', '0:4']);
  assert.deepEqual(await loadRecent(w, io), [], 'lo viejo no se avisa');
  assert.equal(count(/\/txs$/), 3);
  assert.deepEqual(recentTxs(w).map(t => t.h), [800009, 800003, 800002]);
  await loadRecent(w, io);
  assert.equal(count(/\/txs$/), 3, 'otra vez enseguida: nada');
  st.clock += W.AGAIN; await loadRecent(w, io);
  assert.equal(count(/\/txs$/), 6);
});

test('privacidad: solo /api/address/:dirección y nunca la clave en una petición', async () => {
  const s = spec(), S = sim(), { io, st, add } = S, w = newWallet(s);
  const r = await addrsOf(s, 0, 0, 0);
  add(1, { outs: [[r[0], 1]] });
  await scan(w, io); st.clock += W.POLL.visible; await pollRound(w, io); await loadRecent(w, io);
  assert.ok(st.log.length > 40);
  for (const { path } of st.log) {
    assert.match(path, /^\/api\/address\/(bc1q[0-9a-z]{38})(\/txs)?$/);
    assert.ok(!path.includes('pub') && !path.includes(Z.slice(4, 20)));
  }
});

test('lo que se guarda: solo si se pide, solo la clave y lo mínimo; se valida al leerlo', () => {
  const s = spec(), w = newWallet(s, { n: '  Ahorro\n', t: 1764950000000, ok: 'mempool.polarzero.dev', keep: true });
  w.info.set(R0, { stats: { bal: 5 } }); w.mine.add(R0); w.c = 3; w.l = { id: id(1), t: 1.7e9, v: 5, c: 1 };
  const tmp = newWallet(spec(`tr(${Z}/<0;1>/*)`));                      // sin «Recordarla»: no se guarda
  const raw = saveWallets([w, tmp]);
  assert.deepEqual(JSON.parse(raw), [{ k: Z, n: 'Ahorro', t: 1764950000000, ok: 'mempool.polarzero.dev', c: 3, l: { id: id(1), t: 1.7e9, v: 5, c: 1 } }]);
  assert.ok(!raw.includes(R0), 'ni una dirección derivada');
  const back = loadWallets(raw)[0];
  assert.deepEqual([back.id, back.n, back.ok, back.keep, back.c, back.z], [w.id, 'Ahorro', 'mempool.polarzero.dev', true, 3, 0]);
  // una xpub sin tipo: se guarda el elegido
  const X = 'xpub68Gmy5EdvgibQVfPdqkBBCHxA5htiqg55crXYuXoQRKfDBFA1WEjWgP6LHhwBZeNK1VTsfTFUHCdrfp1bgwQ9xv5ski8PX9rL2dZXvgGDnw';   // BIP 32, vector 1, m/0H
  const px = parseKey(X);
  assert.ok(px.ok);
  {
    const wx = newWallet(px.spec, { type: 'p2wpkh', keep: true });
    assert.equal(wx.type, 'p2wpkh');
    assert.equal(JSON.parse(saveWallets([wx]))[0].ty, 'p2wpkh');
    assert.equal(loadWallets(saveWallets([wx]))[0].type, 'p2wpkh');
    assert.notEqual(newWallet(px.spec).id, wx.id, 'la misma clave con otro tipo es otra cartera');
  }
  assert.equal(newWallet(s, { type: 'p2pkh' }).type, 'p2wpkh', 'una zpub siempre es P2WPKH');
  // lo que no cuadra, fuera
  for (const bad of ['', 'nada', '{}', '[1,2]', JSON.stringify([{ k: 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi' }]),
    JSON.stringify([{ k: Z.slice(0, -1) + 'a' }]), 'x'.repeat(20000)]) assert.deepEqual(loadWallets(bad), [], bad.slice(0, 30));
  const odd = loadWallets(JSON.stringify([{ k: Z, n: 7, t: -1, ok: 5, z: 'yes', c: 1.5, l: { id: 'x' }, ty: 'p2tr' }]))[0];
  assert.deepEqual([odd.n, odd.t, odd.ok, odd.z, odd.c, odd.l, odd.type], ['', 0, '', 0, null, null, 'p2wpkh']);
});

test('frases: qué es lo pegado, por qué no vale y qué ve el servidor', () => {
  assert.equal(whatText(spec()), '✓ Clave pública extendida (zpub) · SegWit (P2WPKH) · recepción y cambio');
  assert.equal(whatText(spec(`tr([73c5da0a/86h/0h/0h]${Z}/1/*)`)), '✓ Descriptor de zpub6rFR…GutZYs · Taproot (P2TR) · solo cambio · 73c5da0a/86h/0h/0h');
  assert.equal(walletName(newWallet(spec())), 'Cartera zpub6rFR…GutZYs');
  for (const why of ['xprv', 'network', 'multisig', 'xpub-checksum', 'xpub-bad', 'key', 'desc-checksum', 'hardened', 'single', 'tree', 'multipath', 'unsupported', 'long', 'empty', 'format']) assert.ok(keyWhy(why).length > 10, why);
  assert.match(keyWhy('xprv'), /clave privada/);
  assert.match(serverText({ name: 'mempool.polarzero.dev', own: false, pub: false }), /quien lo opera ve tu IP junto a todas las direcciones/);
  assert.match(serverText({ name: 'mempool.space', own: false, pub: true }), /servidor público/);
  assert.match(serverText({ name: 'nodo.casa', own: true, pub: false }), /el servidor que elegiste/);
  assert.equal(serverText(null), '');
});
