// node --test tests/servers.test.mjs — qué es cada servidor (src/servers.js), decidido en un solo sitio:
// por defecto, público conocido, el de un enlace (?api=) sin confirmar, o el que elegiste. Ningún texto
// llama «tu nodo» a un servidor: no se sabe si lo es.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEFAULT_API, PUBLIC_API, isPublic, fromLink, serverInfo, pauseWhy, hostOf } from '../src/servers.js';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const MINE = 'https://mempool.mi-casa.example', LINK = 'https://example.invalid';

test('públicos: mempool.space y sus subdominios, y las instancias conocidas; nada que solo se le parezca', () => {
  for (const u of [PUBLIC_API, 'https://www.mempool.space', 'https://MEMPOOL.SPACE', 'https://mempool.space:443', 'https://mempool.emzy.de', 'https://mempool.bisq.services', 'https://x.mempool.emzy.de'])
    assert.equal(isPublic(u), true, u);
  for (const u of [DEFAULT_API, MINE, 'https://mempool.space.evil.example', 'https://evilmempool.space', 'https://mempool-space.example', 'http://localhost:8999', 'no es una url', '', null])
    assert.equal(isPublic(u), false, String(u));
});

test('clasificación: por defecto, público, el guardado en ⚙ y el de un enlace', () => {
  const def = serverInfo({ base: DEFAULT_API });
  assert.deepEqual(def, { name: 'mempool.polarzero.dev', def: true, pub: false, link: false, hold: false, own: false, backup: false });
  const pub = serverInfo({ base: PUBLIC_API, saved: PUBLIC_API });
  assert.equal(pub.pub, true); assert.equal(pub.own, false);
  // mempool.space guardado en ⚙ y también en el enlace: es el tuyo, no hay nada que confirmar
  assert.equal(serverInfo({ base: PUBLIC_API, asked: PUBLIC_API, saved: PUBLIC_API }).hold, false);
  // el que guardaste en ⚙: lo elegiste tú (own), aunque llegue también por ?api=
  for (const o of [{ base: MINE, saved: MINE }, { base: MINE, asked: MINE, saved: MINE }]) {
    const s = serverInfo(o);
    assert.equal(s.own, true); assert.equal(s.link, false); assert.equal(s.hold, false);
  }
  // un público que no es mempool.space exacto, guardado: público, nunca «tuyo»
  const emzy = serverInfo({ base: 'https://mempool.emzy.de', saved: 'https://mempool.emzy.de', backup: true });
  assert.equal(emzy.pub, true); assert.equal(emzy.own, false); assert.equal(emzy.backup, true);
  assert.equal(hostOf('https://a.example:8443/x'), 'a.example:8443/x');
});

test('el de un enlace: en espera hasta confirmarlo, y la confirmación no cambia nada más', () => {
  for (const saved of [null, MINE, DEFAULT_API, PUBLIC_API]) {
    const s = serverInfo({ base: LINK, asked: LINK, saved });
    assert.equal(s.link, true, String(saved)); assert.equal(s.hold, true); assert.equal(s.own, false);
    const ok = serverInfo({ base: LINK, asked: LINK, saved, ok: true });
    assert.equal(ok.link, true); assert.equal(ok.hold, false); assert.equal(ok.own, true);
  }
  // un público conocido que no es mempool.space exacto, desde un enlace: también se confirma
  const w = serverInfo({ base: 'https://www.mempool.space', asked: 'https://www.mempool.space' });
  assert.equal(w.hold, true); assert.equal(w.pub, true); assert.equal(w.own, false);
  // mempool.space desde un enlace, si no es el guardado en ⚙: como cualquier otro (y sigue siendo público)
  for (const saved of [null, MINE, DEFAULT_API]) {
    const m = serverInfo({ base: PUBLIC_API, asked: PUBLIC_API, saved });
    assert.equal(m.link, true, String(saved)); assert.equal(m.hold, true); assert.equal(m.pub, true); assert.equal(m.own, false);
    assert.equal(pauseWhy(m), 'link');
    const ok = serverInfo({ base: PUBLIC_API, asked: PUBLIC_API, saved, ok: true });
    assert.equal(ok.hold, false); assert.equal(ok.pub, true); assert.equal(ok.own, false, 'confirmado sigue siendo público, no «tuyo»');
  }
  assert.equal(fromLink({ base: DEFAULT_API, asked: DEFAULT_API, saved: MINE }), false, 'el por defecto no hay que confirmarlo');
  assert.equal(fromLink({ base: MINE, asked: null, saved: MINE }), false);
});

test('pausa de Direcciones y Carteras: sin servidor, enlace sin confirmar, respaldo o sin red', () => {
  assert.equal(pauseWhy(null), 'off');
  assert.equal(pauseWhy(serverInfo({ base: LINK, asked: LINK })), 'link');
  assert.equal(pauseWhy(serverInfo({ base: LINK, asked: LINK, backup: true })), 'link');
  assert.equal(pauseWhy(serverInfo({ base: MINE, saved: MINE, backup: true })), 'backup');
  assert.equal(pauseWhy(serverInfo({ base: LINK, asked: LINK, ok: true })), null);
  assert.equal(pauseWhy(serverInfo({ base: DEFAULT_API })), null);
});

test('cableado: una sola regla para main.js, addrs.js, wallets.js, tx.js y review.js', () => {
  const main = read('src/main.js');
  assert.match(main, /import \{ DEFAULT_API, PUBLIC_API, hostOf, serverInfo \} from '\.\/servers\.js';/);
  assert.match(main, /const srv = \(\) => serverInfo\(\{ base, asked, saved,/);
  assert.ok(!/own: base !==|pub: base ===|const ownNode|const DEFAULT_API|const PUBLIC_API|const hostOf/.test(main), 'sin clasificaciones copiadas en main.js');
  assert.match(main, /server: \(\) => \(kLock \? null : srv\(\)\),/, 'Direcciones y Carteras');
  assert.match(main, /reviewView\(\{ server: \(\) => \(demo \? null : srv\(\)\)/, 'Revisar mi tx');
  assert.match(main, /server: \(\) => \(demo \|\| kLock \? null : \(s => \(\{ \.\.\.s, pub: s\.pub \|\| s\.backup \}\)\)\(srv\(\)\)\)/, 'vista de tx');
  for (const f of ['addrs.js', 'wallets.js']) assert.match(read('src/' + f), /const halted = \(\) => pauseWhy\(sv\(\)\);/, f);
  // «tu nodo» no se dice de ningún servidor (sí en consejos como «Con tu nodo (⚙ Servidores)…»)
  assert.ok(!/T`Tu nodo`|T`tu nodo`/.test(main));
});

test('P1: el servidor de un enlace no recibe tus txs seguidas, direcciones ni carteras hasta confirmarlo', () => {
  const main = read('src/main.js'), watch = read('src/watch.js');
  // la confirmación vive en memoria (let linkOk) y solo la cambia el botón
  assert.match(main, /let linkOk = false;/);
  assert.equal([...main.matchAll(/linkOk = true/g)].length, 1, 'solo «Usar este servidor» la da');
  const at = main.indexOf('function linkStrip()'), strip = main.slice(at, main.indexOf('\nlinkStrip();', at));
  assert.ok(at > 0 && strip.length > 100);
  assert.ok(!/store\.|localStorage|sessionStorage|history\.|params\.set/.test(strip), 'la confirmación no se guarda ni va en la URL');
  assert.match(strip, /q\.delete\('api'\); location\.assign/, '«Ignorar» recarga sin ?api=');
  assert.match(strip, /watch\?\.resume\(\); addrs\?\.resume\(\)/);
  // Siguiendo: sin consultas mientras tanto (watch.js mira hold() antes de cada una)
  assert.match(main, /hold: \(\) => kLock \|\| !demo && srv\(\)\.hold,/);
  assert.match(watch, /async function check\(w\) \{\n\s+if \(hold\?\.\(\)\) return;/);
  assert.match(watch, /if \(busy \|\| demo \|\| hold\?\.\(\) \|\|/);
  // ni lb.last con ese servidor, ni ⚙ lo ofrece para guardar sin confirmarlo
  assert.match(main, /function saveLast\(ev\) \{\n\s+if \(demo \|\| srv\(\)\.hold \|\|/);
  assert.match(main, /const shown = srv\(\)\.hold \? saved : base;/);
  // sin excepción para mempool.space: la regla no lo nombra
  assert.ok(!/PUBLIC_API/.test(read('src/servers.js').match(/export const fromLink = .*/)[0]));
  // los enlaces que se comparten siguen sin llevar ?api= salvo el de mempool.space
  assert.match(main, /else if \(base === PUBLIC_API\) q\.set\('api', base\);/);
  // Direcciones y Carteras: en pausa con su motivo, y se reanudan al confirmar
  for (const f of ['addrs.js', 'wallets.js']) assert.ok(read('src/' + f).includes("why === 'link' ? T`En pausa hasta que confirmes el servidor del enlace.`"), f);
  assert.match(read('src/addrs.js'), /resume\(\) \{ if \(off\) return; if \(list\.length\) schedule\(500\); wl\?\.resume\(\); \}/);
  assert.match(read('src/wallets.js'), /resume: wake,/);
  assert.match(read('index.html'), /<div id="lnk" class="lnk" hidden><\/div>/);
});
