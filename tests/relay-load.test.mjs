// node --test tests/relay-load.test.mjs — carga del relé de avisos con servicios FALSOS locales:
// 5.000 suscripciones (cada alta, un sobre sellado como los de la app) y un bloque de 4.000 txs que
// confirma 200 de ellas. Mide el tiempo, la memoria del relé (en su propio proceso, con las banderas
// de producción) y las peticiones al nodo, y comprueba que esas peticiones por bloque son las mismas
// con 500 que con 5.000: calcular la etiqueta (HMAC) de cada txid del bloque no cambia eso.
// Las cifras salen como diagnóstico (# …) al pasar el test; la memoria depende de la versión de Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fakeNode, fakePush, op, rid } from './helpers/relay-fakes.mjs';

const CHILD = fileURLToPath(new URL('./helpers/relay-child.mjs', import.meta.url));
const MB = n => (n / 1048576).toFixed(1);

async function run(t, n, { confirm = 200, filler = 3800 } = {}) {
  const node = await fakeNode(), push = await fakePush();
  const cfg = { mempool: node.url, maxSubs: 20000, maxTxids: 40000, perMin: 1e9, globalPerMin: 1e9, createsPerHour: 1e9, globalCreatesPerHour: 1e9, lookupsPerMin: 1e9, lookupsPerHour: 1e9, lookupsPerKeyHour: 1e9 };
  // las mismas banderas y MALLOC_ARENA_MAX que la unidad systemd (relay/live-blocks-relay.service)
  const child = fork(CHILD, { execArgv: ['--max-old-space-size=48', '--max-semi-space-size=2', '--expose-gc'],
    env: { ...process.env, MALLOC_ARENA_MAX: '2', RELAY_TEST_CFG: JSON.stringify(cfg), RELAY_TEST_PUSH: push.url }, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  let seq = 0;
  const waiting = new Map();
  const ready = new Promise(r => child.once('message', r));
  child.on('message', m => { if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
  const ask = cmd => new Promise(r => { const id = ++seq; waiting.set(id, r); child.send({ id, cmd }); });
  t.after(async () => { if (child.connected) await ask('quit'); await node.close(); await push.close(); });
  const { port, seal, vapid } = await ready;
  const base = `http://127.0.0.1:${port}`;
  await ask('gc');
  const idle = (await ask('stats')).mem;

  // n suscripciones, cada una con su tx (todas distintas): la peor carga para el conjunto vigilado
  const txs = Array.from({ length: n }, () => { const tx = rid(); node.mempool.add(tx); return tx; });
  const t0 = Date.now();
  let i = 0;
  await Promise.all(Array.from({ length: 32 }, async () => {
    while (i < n) {
      const k = i++, s = push.sub();
      const r = await op(base, seal, { op: 'sub', tx: txs[k], e: s.endpoint, p: s.keys.p256dh, a: s.keys.auth, vk: vapid });
      assert.equal(r.in?.s, 200, r.text);
    }
  }));
  const subMs = Date.now() - t0;
  assert.equal((await ask('poll')).out, true);                         // la punta, la primera vez
  await ask('gc');
  const loaded = (await ask('stats')).mem;

  // el bloque: 200 de las vigiladas entre 3.800 más
  node.mine(txs.slice(0, confirm), filler);
  const before = { ...node.hits }, total0 = node.total();
  const p = await ask('poll'), f = await ask('flush');
  assert.equal(p.out, true);
  const perBlock = node.total() - total0;
  const st = (await ask('stats')).out;
  await ask('save');
  const after = (await ask('stats')).mem;
  assert.equal(push.got.length, confirm, 'un aviso por cada tx confirmada');
  assert.ok(push.got.every(g => g.msg && txs.includes(g.msg.tx)), 'todos descifran bien');
  assert.ok(push.peak <= 8, `envíos a la vez: ${push.peak}`);
  assert.equal(st.subs, n - confirm);
  return { n, idle, loaded, after, subMs, blockMs: p.ms, sendMs: f.ms, perBlock, hits: { tip: node.hits.tip - before.tip, block: node.hits.block - before.block, txids: node.hits.txids - before.txids, status: node.hits.status - before.status } };
}

test('5.000 suscripciones y un bloque que confirma 200: memoria acotada y 3 peticiones al nodo, como con 500', { timeout: 120e3 }, async t => {
  const big = await run(t, 5000), small = await run(t, 500);
  for (const r of [small, big]) {
    t.diagnostic(`${r.n} suscripciones: RSS en reposo ${MB(r.idle.rss)} MB · con todas ${MB(r.loaded.rss)} MB (heap ${MB(r.loaded.heap)} MB) · tras el bloque y guardar ${MB(r.after.rss)} MB · altas selladas ${r.subMs} ms · bloque (4.000 HMAC + 200 cifrados) ${r.blockMs.toFixed(0)} ms · 200 avisos ${r.sendMs.toFixed(0)} ms · peticiones al nodo por bloque ${r.perBlock} (${JSON.stringify(r.hits)})`);
  }
  assert.equal(big.perBlock, 3, 'punta + bloque + lista de txids');
  assert.deepEqual(big.hits, small.hits, 'las peticiones al nodo por bloque no dependen de cuántas suscripciones haya');
  assert.equal(big.hits.status, 0, 'ninguna consulta tx a tx al ver el bloque');
  assert.ok(big.idle.rss < 64 * 1048576, `en reposo, menos de 64 MB (${MB(big.idle.rss)})`);
  assert.ok(big.after.rss < 100 * 1048576, `con 5.000, por debajo del techo de 100 MB (${MB(big.after.rss)})`);
  assert.ok(big.blockMs + big.sendMs < 10e3, 'el bloque y sus avisos, en segundos');
});
