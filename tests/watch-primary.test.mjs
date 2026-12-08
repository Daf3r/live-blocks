// node --test tests/watch-primary.test.mjs — el sondeo de las txs seguidas (watch.js) va SOLO al servidor
// principal: sin cobertura (hedged) y nunca al respaldo, aunque el principal vaya lento o no responda.
// La vista de una tx (lo que alguien espera ver) sí sigue usando la cobertura. Con un fetch de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MempoolSource } from '../src/api.js';

// lo poco del navegador que toca MempoolSource sin arrancarla
globalThis.document ??= { hidden: false, addEventListener() {}, removeEventListener() {} };
globalThis.location ??= { protocol: 'https:', origin: 'https://live-blocks.example' };

const A = 'https://principal.example', B = 'https://respaldo.example', ID = 'ab'.repeat(32);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// el principal contesta a los `slow` ms; el respaldo, enseguida
function fakeFetch(slow) {
  const calls = [];
  const fetch = (url, { signal } = {}) => {
    calls.push(url);
    const body = url.endsWith('/status') ? { confirmed: true, block_height: 900000, block_time: 1.7e9 }
      : { txid: ID, version: 2, locktime: 0, size: 200, weight: 800, fee: 500, vin: [], vout: [], status: { confirmed: false } };
    const res = () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    if (!url.startsWith(A)) return Promise.resolve(res());
    return new Promise((ok, ko) => { const t = setTimeout(() => ok(res()), slow); signal?.addEventListener('abort', () => { clearTimeout(t); ko(new DOMException('abort', 'AbortError')); }); });
  };
  return { calls, fetch };
}
const withFetch = async (f, fn) => { const old = globalThis.fetch; globalThis.fetch = f; try { return await fn(); } finally { globalThis.fetch = old; } };

test('con cobertura (la vista de tx): si el principal va lento, la misma consulta sale al respaldo', async () => {
  const f = fakeFetch(600), src = new MempoolSource({ base: A, backup: B, auto: true });
  src.slowAt = Date.now();                         // el respaldo acaba de ganar: la cobertura sale a los 250 ms
  await withFetch(f.fetch, () => src.fetchTxStatus(ID));
  assert.ok(f.calls.some(u => u.startsWith(B)), 'la vista sí usa el respaldo');
});

test('txs seguidas (main: true): solo al principal, aunque vaya lento, el respaldo esté caliente o se esté en él', async () => {
  const f = fakeFetch(600), src = new MempoolSource({ base: A, backup: B, auto: true });
  src.slowAt = Date.now();
  await withFetch(f.fetch, async () => {
    const st = await src.fetchTxStatus(ID, { main: true });
    assert.equal(st.confirmed, true);
    const tx = await src.fetchTx('cd'.repeat(32), { main: true });
    assert.ok(tx);
    src.onBackup = true; src.http = B;              // conmutado al respaldo (lo que hace el failover)
    await src.fetchTxStatus(ID, { main: true });
    await sleep(50);
  });
  assert.ok(f.calls.length >= 3);
  assert.deepEqual(f.calls.filter(u => !u.startsWith(A)), [], 'ni una consulta de una tx seguida al respaldo');
});

test('cableado: watch.js consulta con main: true (fetchTx y fetchTxStatus) y el README lo dice', () => {
  const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const watch = read('src/watch.js');
  const calls = [...watch.matchAll(/src\.(fetchTx|fetchTxStatus)\(([^)]*)\)/g)];
  assert.ok(calls.length >= 2);
  for (const [, fn, args] of calls) assert.match(args, /\{ main: true \}/, `${fn} sin main: true en watch.js`);
  assert.match(read('README.md'), /Txs seguidas \| [^\n]*solo al principal/);
});
