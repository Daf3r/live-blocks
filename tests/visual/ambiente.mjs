// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/ambiente.mjs
// Demo local en :3000. El bloque de prueba usa las transacciones de su propio candidato.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const url = new URL('/?demo=1&every=180&lang=es',process.env.BASE_URL || 'http://localhost:3000');
const errors = [];
async function start(search) {
  const p = await browser.newPage({viewport:{width:1440,height:900}});
  await p.addInitScript(()=>{ try { localStorage.setItem('lb.guide','1'); } catch { /* sin almacenamiento */ } });
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('request',r=>{ if (new URL(r.url()).origin!==url.origin) errors.push(r.url()); });
  await p.addInitScript(()=>{
    localStorage.setItem('lb.theme','light');
    localStorage.setItem('lb.night','1');
  });
  await p.goto(url.href + search);
  await p.waitForFunction(()=>window.__scene?.projMode && __scene.block?.ents?.length);
  return p;
}
async function mine(p) {
  await p.evaluate(()=>{
    const txs = [...__src.template].map(id=>__src.pending.get(id)).filter(Boolean);
    const meta = __src.meta(1050000,txs,Date.now()/1000);
    __src.mined.set(meta.id,txs);
    __src.emit('block',meta);
  });
}
try {
  const p = await start('&ambient=1');
  assert.ok(await p.evaluate(()=>__scene.ambient && !localStorage.getItem('lb.ambient')));
  await mine(p);
  const toast = p.locator('#toast[data-fanfare=halving]');
  await toast.waitFor();
  assert.equal(await toast.evaluate(t=>getComputedStyle(t).animationName),'none');
  assert.match(await p.innerText('#sr'),/1,5625 ₿/);
  await p.click('#settings');
  await p.click('.cf-index button[aria-controls=sec-esc]');
  const ambient = p.getByRole('group',{name:'Modo ambiental nocturno'});
  await ambient.getByRole('button',{name:'No'}).press('Enter');
  assert.equal(new URL(p.url()).searchParams.has('ambient'),false);
  assert.deepEqual(await p.evaluate(()=>[document.documentElement.classList.contains('light'),
    __scene.ambient,localStorage.getItem('lb.sound'),localStorage.getItem('lb.night')]),[true,false,null,'1']);
  await ambient.getByRole('button',{name:'Sí'}).press('Space');
  assert.equal(await p.evaluate(()=>localStorage.getItem('lb.ambient')),'1');
  await p.close();
  const tv = await start('&tv=1&ambient=1');
  assert.ok(await tv.evaluate(()=>__scene.ambient));
  await mine(tv);
  assert.equal(await tv.locator('#toast').getAttribute('data-fanfare'),null);
  assert.equal(await tv.evaluate(()=>localStorage.getItem('lb.ambient')),null);
  await tv.close();
  assert.deepEqual(errors,[]);
  console.log('Ambiental, teclado, restauración del tema y halving en directo y TV');
} finally { await browser.close(); }
