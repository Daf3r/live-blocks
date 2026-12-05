// node --test tests/addrwatch.test.mjs   (cálculos puros de «Direcciones»: lista, respuestas del servidor,
// qué ha cambiado entre rondas, ritmo y frases). Las respuestas son las de esplora (mempool.space) y las de
// un mempool sobre Electrum (como el nodo por defecto), simuladas y una real recortada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ADDR_MAX, POLL, loadAddrs, saveAddrs, cleanList, cleanLast, listFile, readListFile, mergeLists, normStats, normAddrTxs, diffTxs,
  lastActivity, pollDelay, fmtAmt, fmtSigned, eventText, nameOf, errWhy, errText, whyText } from '../src/addrwatch.js';

const A = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', G = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
const P2TR = 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0', OTHER = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy';
const id = n => n.toString(16).padStart(64, '0');
// una tx con la forma de esplora: ins/outs = [[dirección, sats]]
function tx(n, { ins = [[OTHER, 100000]], outs = [], conf = false, h = 0, time = 0 } = {}) {
  return { txid: id(n), vin: ins.map(([a, v]) => ({ txid: id(9999), vout: 0, prevout: { scriptpubkey_address: a, value: v } })),
    vout: outs.map(([a, v]) => ({ scriptpubkey_address: a, value: v })), status: conf ? { confirmed: true, block_height: h, block_time: time } : { confirmed: false } };
}
// una ronda: lo que dice el servidor → lo que se sabe ahora y los avisos
const round = (st, list, o = {}) => diffTxs(st, normAddrTxs(list, A), o);

test('la lista guardada se valida al leerla: direcciones, nombres, cifras, sin repetidas y con máximo', () => {
  const raw = JSON.stringify([
    { a: A.toUpperCase(), n: '  Mi\ncartera  ', t: 1764950000000, k: 3, l: { id: id(1), t: 1796479114, v: 2385, c: 1 } },
    { a: A, n: 'repetida' },                                        // la misma, en minúsculas: fuera
    { a: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5', n: 'mala' },   // suma de control mala
    { a: G, n: 'x'.repeat(90), t: -5, k: 1.5, p: 1, l: { id: 'zz', v: 1 } },
    { a: 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi' },
    null, 7, 'bc1', { n: 'sin dirección' }, { a: 42 },
    { a: P2TR, p: 'yes', l: { id: id(2), t: 'ayer', v: 3e15, c: true } },
  ]);
  const l = loadAddrs(raw);
  assert.deepEqual(l.map(w => w.a), [A, G, P2TR]);
  assert.deepEqual(l[0], { a: A, n: 'Mi cartera', t: 1764950000000, p: 0, k: 3, l: { id: id(1), t: 1796479114, v: 2385, c: 1 } });
  assert.equal(l[1].n.length, 40);
  assert.deepEqual([l[1].t, l[1].k, l[1].p, l[1].l], [0, null, 1, null]);
  assert.deepEqual([l[2].p, l[2].l], [0, { id: id(2), t: 0, v: 0, c: 0 }]);
  for (const bad of [null, '', '{', '{}', '"x"', '[1,2]', 'x'.repeat(16001), 42]) assert.deepEqual(loadAddrs(bad), []);
  // máximo 20
  const many = Array.from({ length: 30 }, (_, i) => ({ a: tr(i), n: String(i) }));
  assert.deepEqual(loadAddrs(JSON.stringify(many)).map(w => w.n), many.slice(0, 20).map(w => w.n));
  assert.equal(loadAddrs(JSON.stringify(Array.from({ length: 30 }, () => ({ a: G })))).length, 1);   // todas iguales: una
  assert.equal(ADDR_MAX, 20);
  assert.equal(cleanLast({ id: id(3), t: 5, v: -1, c: 1 }).v, -1);
  assert.equal(cleanLast({ id: id(0xabc).toUpperCase() }), null);
});

test('guardar y volver a leer da lo mismo, y 20 direcciones con nombres largos caben', () => {
  const l = loadAddrs(JSON.stringify([{ a: A, n: 'Pago de "Juan"', t: 1, k: 0, l: { id: id(7), t: 0, v: -500, c: 0 } }, { a: G }]));
  assert.deepEqual(loadAddrs(saveAddrs(l)), l);
  assert.equal(saveAddrs([{ a: G, n: '', t: 0, p: 0, k: null, l: null }]), `[{"a":"${G}"}]`);
  // el peor caso: 20 direcciones de 62 caracteres, nombres de 40 comillas, último movimiento
  const w = { a: P2TR, n: '"'.repeat(40), t: 1e13, p: 1, k: 123456789, l: { id: id(8), t: 4e9 - 1, v: -21e14, c: 1 } };
  const s = saveAddrs(Array.from({ length: 20 }, () => w));
  assert.ok(s.length < 16000, `${s.length}`);
});

test('archivo de la lista: ida y vuelta, ajenos fuera, y al juntar ni repetidas ni más de 20', () => {
  const l = cleanList([{ a: A, n: 'Mi cartera', t: 5, p: 1, k: 9 }, { a: G, n: 'Génesis' }]);
  const back = readListFile(JSON.parse(listFile(l, { version: '0.4.0', date: '2026-12-05' })));
  assert.deepEqual(back.map(w => [w.a, w.n, w.t, w.p, w.k, w.l]), [[A, 'Mi cartera', 5, 0, null, null], [G, 'Génesis', 0, 0, null, null]]);   // el permiso del servidor público no viaja
  assert.ok(!listFile(l).includes('"k"') && !listFile(l).includes('"p"'));
  for (const bad of [null, {}, { app: 'live-blocks', data: {} }, { app: 'otra', kind: 'addresses', list: [] }, { app: 'live-blocks', kind: 'addresses', list: 'x' }])
    assert.equal(readListFile(bad), null);
  const cur = cleanList([{ a: A }]), many = cleanList(Array.from({ length: 25 }, (_, i) => ({ a: tr(i) })), 500);
  const m = mergeLists(cur, [{ a: A }, ...many]);
  assert.deepEqual([m.list.length, m.added, m.had, m.over], [20, 19, 1, 6]);
  assert.deepEqual(mergeLists([], []).list, []);
});
// direcciones Taproot válidas distintas (de psbt.js), para llenar listas
import { address } from '../src/psbt.js';
function tr(i) { return address('5120' + i.toString(16).padStart(64, '0')); }

test('/api/address: esplora y Electrum dan el mismo saldo; lo que no cuadra, null', () => {
  // mempool.space (esplora), dirección de génesis
  const ms = { address: G, chain_stats: { funded_txo_count: 83655, funded_txo_sum: 5773910941, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 67678 },
    mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 } };
  // el mismo en un mempool sobre Electrum (sin contar salidas)
  const el = { address: G, chain_stats: { funded_txo_count: 0, funded_txo_sum: 5773910941, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 67678 },
    mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 }, electrum: true };
  const a = normStats(ms, G), b = normStats(el, G);
  assert.deepEqual([a.cc, a.mc, a.bal, a.pend], [67678, 0, 5773910941, 0]);
  assert.deepEqual([b.cc, b.mc, b.bal, b.pend], [67678, 0, 5773910941, 0]);
  assert.equal(a.sig, b.sig);
  // gastando en el mempool: lo pendiente va con signo
  const s = normStats({ chain_stats: { funded_txo_sum: 5000, spent_txo_sum: 1000, tx_count: 3 }, mempool_stats: { funded_txo_sum: 200, spent_txo_sum: 4000, tx_count: 2 } }, A);
  assert.deepEqual([s.bal, s.pend, s.cc, s.mc], [4000, -3800, 3, 2]);
  assert.notEqual(s.sig, normStats({ chain_stats: { funded_txo_sum: 5000, spent_txo_sum: 1000, tx_count: 3 }, mempool_stats: { funded_txo_sum: 200, spent_txo_sum: 4001, tx_count: 2 } }, A).sig);
  // bech32: el servidor puede contestar en mayúsculas o minúsculas; base58 no
  assert.ok(normStats({ ...ms, address: A.toUpperCase() }, A));
  assert.equal(normStats(ms, '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2'), null);            // de otra dirección
  assert.equal(normStats({ ...ms, address: G.toLowerCase() }, G), null);
  // basura
  const c = ms.chain_stats;
  for (const bad of [null, [], 'x', {}, { chain_stats: null }, { chain_stats: { ...c, tx_count: -1 } }, { chain_stats: { ...c, funded_txo_sum: '5773910941' } },
    { chain_stats: { ...c, funded_txo_sum: 3e15 } }, { chain_stats: { ...c, tx_count: 1.5 } }, { chain_stats: { ...c, spent_txo_sum: 6e9 } }, { chain_stats: { ...c, funded_txo_sum: NaN } }])
    assert.equal(normStats(bad, G), null, JSON.stringify(bad));
  // sin mempool_stats: cero en espera
  assert.deepEqual(normStats({ chain_stats: c }, G).mc, 0);
  assert.deepEqual(normStats({ chain_stats: c, mempool_stats: { tx_count: 'x', funded_txo_sum: -4 } }, G).pend, 0);
});

test('/api/address/:a/txs: lo que llega, lo que sale y la diferencia, de una tx real y de simuladas', () => {
  // real (mempool sobre Electrum, recortada): 2.385 sats a la dirección de génesis
  const real = { txid: '1d8ba4ec12889f418bf61049f6a09d97b32b3f18442b63bf177c33f88ad1f91d', version: 2, locktime: 0, size: 225, weight: 573, fee: 576,
    vin: [{ txid: '699ec6a4852899140b4cfb39d6b9229d806344710e35679e7ef78da06e294ddb', vout: 0, prevout: { value: 1644395, scriptpubkey: '00145e428ea42d7e0681afd7098a61b45c33fb32d6cf', scriptpubkey_address: 'bc1qtepgafpd0crgrt7hpx9xrdzux0an94k06xley8', scriptpubkey_type: 'v0_p2wpkh' }, is_coinbase: false, sequence: 0 }],
    vout: [{ value: 2385, scriptpubkey: '76a91462e907b15cbf27d5425399ebf6f0fb50ebb88f1888ac', scriptpubkey_address: G, scriptpubkey_type: 'p2pkh' },
      { value: 1641434, scriptpubkey: '00147d3bbf40e8bc445f61d065861c7d7d864093d88a', scriptpubkey_address: 'bc1q05am7s8gh3z97cwsvkrpcltaseqf8ky2agr8wl', scriptpubkey_type: 'v0_p2wpkh' }],
    status: { confirmed: true, block_height: 978889, block_hash: '0000000000000000000081fe494066b5854bcad57bca8bfc3fccadc534a138b1', block_time: 1796479114 } };
  assert.deepEqual(normAddrTxs([real], G), [{ txid: real.txid, conf: true, h: 978889, time: 1796479114, got: 2385, gave: 0, net: 2385 }]);
  // gastar desde la dirección con el cambio de vuelta a ella: sale lo pagado
  const spend = tx(5, { ins: [[A, 50000], [A, 30000]], outs: [[OTHER, 60000], [A, 19000]] });
  assert.deepEqual(normAddrTxs([spend], A)[0], { txid: id(5), conf: false, h: 0, time: 0, got: 19000, gave: 80000, net: -61000 });
  // en mayúsculas desde el servidor (bech32) también cuenta
  assert.equal(normAddrTxs([tx(6, { outs: [[A.toUpperCase(), 7]] })], A)[0].got, 7);
  // repetidas, sin txid, importes absurdos, listas que no son listas
  const odd = [tx(5), tx(5), { txid: 'x' }, null, 7, { txid: id(8), vin: 'x', vout: [{ scriptpubkey_address: A, value: -5 }, { scriptpubkey_address: A, value: 1.5 }, { scriptpubkey_address: A, value: 3e15 }, { scriptpubkey_address: A, value: 10 }], status: { confirmed: 'yes', block_height: 5 } }];
  const n = normAddrTxs(odd, A);
  assert.deepEqual(n.map(t => [t.txid, t.got, t.conf, t.h]), [[id(5), 0, false, 0], [id(8), 10, false, 0]]);
  for (const bad of [null, {}, 'x', 5]) assert.equal(normAddrTxs(bad, A), null);
  assert.equal(normAddrTxs(Array.from({ length: 500 }, (_, i) => tx(i + 1)), A).length, 200);
});

test('rondas: la primera solo apunta; luego, pago nuevo en espera, confirmado y nada más', () => {
  const old = tx(1, { outs: [[A, 1000]], conf: true, h: 900000, time: 1 });
  let r = round(null, [old], { cc: 1, tip: 900005 });
  assert.deepEqual(r.events, []);
  assert.equal(r.maxH, 900000);
  // nada cambia: nada que decir
  r = round(r, [old], { cc: 1, tip: 900005 });
  assert.deepEqual(r.events, []);
  // llega un pago (sin confirmar)
  const pay = tx(2, { outs: [[A, 150000], [OTHER, 5]] });
  r = round(r, [pay, old], { cc: 1, tip: 900006 });
  assert.deepEqual(r.events, [{ kind: 'new', txid: id(2), net: 150000, conf: false, h: 0 }]);
  assert.equal(r.known.get(id(2)).tip, 900006);
  // sigue esperando: silencio, y recuerda desde qué bloque espera
  r = round(r, [pay, old], { cc: 1, tip: 900007 });
  assert.deepEqual(r.events, []);
  assert.equal(r.known.get(id(2)).tip, 900006);
  // se confirma
  const payC = tx(2, { outs: [[A, 150000], [OTHER, 5]], conf: true, h: 900008, time: 2 });
  r = round(r, [payC, old], { cc: 2, tip: 900008 });
  assert.deepEqual(r.events, [{ kind: 'conf', txid: id(2), net: 150000, h: 900008 }]);
  // y no se vuelve a avisar
  assert.deepEqual(round(r, [payC, old], { cc: 2, tip: 900009 }).events, []);
});

test('rondas: lo que llega y se confirma entre dos rondas, gastos, y viejas que aparecen no son nuevas', () => {
  const a = tx(1, { outs: [[A, 1000]], conf: true, h: 900000 }), b = tx(2, { outs: [[A, 2000]], conf: true, h: 899990 });
  let r = round(null, [a], { cc: 5, tip: 900001 });
  // una confirmada nueva por encima de lo visto: se avisa, ya confirmada
  const c = tx(3, { ins: [[A, 1000]], outs: [[OTHER, 800]], conf: true, h: 900002 });
  r = round(r, [c, a], { cc: 6, tip: 900002 });
  assert.deepEqual(r.events, [{ kind: 'new', txid: id(3), net: -1000, conf: true, h: 900002 }]);
  // una vieja que antes no venía en la lista (por debajo de lo ya visto): ni se nombra
  r = round(r, [c, a, b], { cc: 6, tip: 900003 });
  assert.deepEqual(r.events, []);
  // en el mismo bloque que la última vista: sí es nueva (dos pagos en un bloque)
  const d = tx(4, { outs: [[A, 3000]], conf: true, h: 900002 });
  r = round(r, [d, c, a], { cc: 7, tip: 900003 });
  assert.deepEqual(r.events.map(e => e.txid), [id(4)]);
  // dirección vacía: la primera ronda sin nada, y lo primero que llega ya confirmado se avisa
  let e = round(null, [], { cc: 0, tip: 900000 });
  e = round(e, [tx(9, { outs: [[A, 5]], conf: true, h: 900001 })], { cc: 1, tip: 900001 });
  assert.deepEqual(e.events.map(x => [x.kind, x.conf, x.net]), [['new', true, 5]]);
});

test('rondas: reemplazada (RBF), desaparecida (dos rondas seguidas) o simplemente fuera de la lista', () => {
  const base = [tx(1, { outs: [[A, 1000]], conf: true, h: 900000 })];
  const p = tx(2, { outs: [[A, 50000]] });
  let r = round(round(null, base, { cc: 1, tip: 900000 }), [p, ...base], { cc: 1, tip: 900001 });
  // reemplazada: desaparece y en la misma ronda llega otra en el mismo sentido → un solo aviso
  const q = tx(3, { outs: [[A, 49000]] });
  const rr = round(r, [q, ...base], { cc: 1, tip: 900001 });
  assert.deepEqual(rr.events, [{ kind: 'replaced', txid: id(3), net: 49000, conf: false, h: 0, was: id(2) }]);
  // reemplazada por una que ya se confirmó: es «nueva, confirmada» (no hay nada que lamentar)
  const qc = tx(3, { outs: [[A, 49000]], conf: true, h: 900002 });
  const rc = round(r, [qc, ...base], { cc: 2, tip: 900002 });
  assert.deepEqual(rc.events.map(e => [e.kind, e.conf, e.was]), [['new', true, id(2)]]);
  // desaparecida sin reemplazo: la primera vez se espera (puede ser otro servidor del balanceador)...
  let g = round(r, base, { cc: 1, tip: 900001 });
  assert.deepEqual(g.events, []);
  assert.equal(g.known.get(id(2)).miss, 1);
  // ...y si vuelve, como si nada
  const back = round(g, [p, ...base], { cc: 1, tip: 900001 });
  assert.deepEqual(back.events, []);
  assert.equal(back.known.get(id(2)).miss, undefined);
  // si sigue sin estar, se dice
  g = round(g, base, { cc: 1, tip: 900002 });
  assert.deepEqual(g.events, [{ kind: 'gone', txid: id(2), net: 50000 }]);
  assert.deepEqual(round(g, base, { cc: 1, tip: 900003 }).events, []);   // y una sola vez
  // con la lista cortada (más historia de la que cabe) y sin llegar al bloque en que esperaba: no se puede saber
  const many = Array.from({ length: 10 }, (_, i) => tx(100 + i, { outs: [[A, 1]], conf: true, h: 900010 - i }));
  let t = round(null, [p, ...many], { cc: 500, tip: 899990 });
  t = round(t, many, { cc: 500, tip: 900011 });
  assert.equal(t.known.has(id(2)), false);                       // se olvida…
  assert.deepEqual(t.events, []);                                // …sin avisar
  // con la lista cortada pero que sí llega a ese bloque: se puede saber
  let u = round(null, [p, ...many], { cc: 500, tip: 900005 });
  u = round(round(u, many, { cc: 500, tip: 900006 }), many, { cc: 500, tip: 900007 });
  assert.deepEqual(u.events.map(e => e.kind), ['gone']);
  // un gasto reemplazado no se empareja con un cobro nuevo (sentido contrario)
  const out = tx(20, { ins: [[A, 1000]], outs: [[OTHER, 900]] });
  let v = round(round(null, base, { cc: 1, tip: 900000 }), [out, ...base], { cc: 1, tip: 900000 });
  v = round(v, [tx(21, { outs: [[A, 7]] }), ...base], { cc: 1, tip: 900000 });
  assert.deepEqual(v.events.map(e => e.kind), ['new']);
  v = round(v, [tx(21, { outs: [[A, 7]] }), ...base], { cc: 1, tip: 900000 });
  assert.deepEqual(v.events.map(e => [e.kind, e.net]), [['gone', -1000]]);
});

test('el último movimiento: lo que espera manda; si no, el confirmado más alto', () => {
  assert.equal(lastActivity([]), null);
  assert.equal(lastActivity(null), null);
  const l = normAddrTxs([tx(1, { outs: [[A, 5]], conf: true, h: 10, time: 100 }), tx(2, { outs: [[A, 6]], conf: true, h: 12, time: 120 })], A);
  assert.deepEqual(lastActivity(l), { id: id(2), t: 120, v: 6, c: 1 });
  const p = normAddrTxs([tx(3, { ins: [[A, 9]] }), ...l.map((t, i) => tx(i + 1, { outs: [[A, 5]], conf: true, h: 10 + i }))], A);
  assert.deepEqual(lastActivity(p), { id: id(3), t: 0, v: -9, c: 0 });
});

test('ritmo: cada minuto a la vista, cada 3 en segundo plano con avisos, nada sin ellos ni sin direcciones', () => {
  const mid = { rand: () => 0.5 };
  assert.equal(pollDelay({ n: 3, ...mid }), POLL.visible);
  assert.equal(pollDelay({ n: 3, hidden: true, notify: true, ...mid }), POLL.hidden);
  assert.equal(pollDelay({ n: 3, hidden: true, notify: false, ...mid }), null);
  assert.equal(pollDelay({ n: 0, ...mid }), null);
  assert.equal(pollDelay(), null);
  assert.equal(pollDelay({ n: 1, fails: 1, ...mid }), 120000);
  assert.equal(pollDelay({ n: 1, fails: 2, ...mid }), 240000);
  assert.equal(pollDelay({ n: 1, fails: 9, ...mid }), POLL.max);
  assert.equal(pollDelay({ n: 1, retry: 300, ...mid }), 300000);
  assert.equal(pollDelay({ n: 1, retry: 99999, ...mid }), 900000);       // Retry-After con tope
  assert.equal(pollDelay({ n: 1, retry: 'x', ...mid }), POLL.visible);
  assert.equal(pollDelay({ n: 1, rand: () => 0 }), 54000);              // ±10 %
  assert.equal(pollDelay({ n: 1, rand: () => 1 }), 66000);
});

test('importes exactos y frases de cada aviso, con el nombre y sin prometer nada', () => {
  assert.equal(fmtAmt(546), '546 sats');
  assert.equal(fmtAmt(1), '1 sat');
  assert.equal(fmtAmt(99999), '99.999 sats');
  assert.equal(fmtAmt(150000), '0,0015 BTC');
  assert.equal(fmtAmt(-123456789), '1,23456789 BTC');
  assert.equal(fmtAmt(100000000), '1 BTC');
  assert.equal(fmtAmt(5773910941), '57,73910941 BTC');
  assert.equal(fmtAmt(NaN), '0 sats');
  assert.equal(fmtSigned(150000), '+0,0015 BTC');
  assert.equal(fmtSigned(-546), '−546 sats');
  assert.equal(fmtSigned(0), '0 sats');
  const t = e => eventText(e, 'Mi cartera').body;
  assert.equal(t({ kind: 'new', net: 150000, conf: false }), 'Llega un pago de 0,0015 BTC a Mi cartera (sin confirmar)');
  assert.equal(t({ kind: 'new', net: -61000, conf: false }), 'Sale un pago de 61.000 sats de Mi cartera (sin confirmar)');
  assert.equal(t({ kind: 'conf', net: 150000, h: 978889 }), 'Confirmado: el pago de 0,0015 BTC a Mi cartera, en el bloque #978.889');
  assert.equal(t({ kind: 'conf', net: 150000, h: 0 }), 'Confirmado: el pago de 0,0015 BTC a Mi cartera');
  assert.equal(t({ kind: 'new', net: 2385, conf: true, h: 978889 }), 'Mi cartera ha recibido 2.385 sats (ya confirmado, en el bloque #978.889)');
  assert.match(t({ kind: 'replaced', net: 49000 }), /reemplazado.*ahora llegan 49\.000 sats/);
  assert.match(t({ kind: 'gone', net: -1000 }), /que salía de Mi cartera ya no está en el mempool/);
  assert.match(t({ kind: 'balance', net: -5 }), /−5 sats/);
  assert.match(t({ kind: 'since', n: 3 }), /3 movimientos desde la última vez/);
  assert.match(t({ kind: 'since', n: 1 }), /un movimiento/);
  for (const k of ['new', 'conf', 'replaced', 'gone', 'balance', 'since']) {
    const x = eventText({ kind: k, net: 7, n: 2, h: 5 }, 'N');
    assert.ok(x.title && x.body && x.body.includes('N'), k);
  }
  assert.deepEqual(eventText({ kind: 'raro' }, 'N'), { title: '', body: '' });
  assert.equal(nameOf({ a: P2TR, n: '' }), 'bc1p0xlx…k5jj0');
  assert.equal(nameOf({ a: P2TR, n: 'Ahorro' }), 'Ahorro');
});

test('errores y motivos, en una frase', () => {
  assert.deepEqual(errWhy({ status: 404 }), { why: 'http', status: 404 });
  assert.deepEqual(errWhy({ kind: 'format', message: 'respuesta demasiado grande en /x' }), { why: 'big' });
  assert.deepEqual(errWhy({ kind: 'format', message: 'respuesta no válida' }), { why: 'format' });
  assert.deepEqual(errWhy({ kind: 'format', big: true, message: 'réponse trop volumineuse' }), { why: 'big' });   // la marca de api.js, en cualquier idioma
  assert.deepEqual(errWhy({ kind: 'network' }), { why: 'net' });
  assert.deepEqual(errWhy(null), { why: 'net' });
  assert.equal(errText(null, 'x'), '');
  for (const e of [{ why: 'http', status: 429 }, { why: 'http', status: 500 }, { why: 'big' }, { why: 'format' }, { why: 'net' }]) assert.match(errText(e, 'mempool.example'), /mempool\.example/);
  for (const w of ['empty', 'chars', 'case', 'checksum', 'network', 'long', 'txid', 'lightning', 'xpub', 'xprv', 'wif', 'sp', 'format', 'program', 'version']) assert.ok(whyText(w).length > 10, w);
  assert.equal(whyText('xprv'), whyText('wif'));
  assert.match(whyText('wif'), /clave privada/);
});
