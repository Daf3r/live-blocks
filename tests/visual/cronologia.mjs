// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/cronologia.mjs [directorio]
// Usa la demo local. Para ejercitar el límite se adelanta solo el reloj de la
// asamblea mediante su entrada pública frame(t), sin modificar las respuestas.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.LIVE_BLOCKS_URL || 'http://localhost:3000', out = process.argv[2];
if (out) await mkdir(out,{recursive:true});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const errors = [];
const p = await browser.newPage({viewport:{width:390,height:844},locale:'es',isMobile:true,hasTouch:true});
await p.addInitScript(()=>{ try { localStorage.setItem('lb.guide','1'); } catch { /* sin almacenamiento */ } });
p.setDefaultTimeout(12000);
p.on('pageerror',e=>errors.push(e.message));
p.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
p.on('request',r=>{ if (!r.url().startsWith(base+'/') && !/^(blob|data):/.test(r.url())) errors.push(r.url()); });
const wait = () => p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
const shot = async name => { if (out) await p.screenshot({path:path.join(out,name+'.png')}); };
const open = async () => {
  await p.tap('#a-replay');
  await p.tap('.rp-browse');
  await p.waitForSelector('#rp.timeline');
  await wait();
};
const exit = async () => {
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rp',{state:'hidden'});
  await wait();
};
try {
  await p.goto(base+'/?demo=1&lang=es&every=3600');
  await p.waitForFunction(()=>window.__scene?.assembly?.building==='ready');
  await p.waitForFunction(()=>window.__scene.assembly.replay()?.timeline?.events.length>1);
  await open();
  assert.match(await p.innerText('#rp-t'),/Cronología/);
  assert.match(await p.innerText('#rp-chapters'),/Faltan datos/);
  assert.equal(await p.locator('#rp-bar').inputValue(),'0');
  await p.keyboard.press('ArrowRight');
  assert.ok(await p.evaluate(()=>window.__scene.replay.p>0));
  await p.keyboard.press('ArrowLeft');
  assert.equal(await p.locator('#rp-bar').inputValue(),'0');
  await p.tap('#rp-play');
  await p.waitForFunction(()=>window.__scene.replay.p>.02);
  await p.press('#rp-play','p');
  const pos = () => p.evaluate(()=>window.__scene.replay.p);
  const paused = await pos();
  await p.waitForTimeout(240);
  assert.equal(await pos(),paused);
  await exit();

  // Pausa en directo y vuelta sin falsear el intervalo no observado.
  await p.tap('#a-pause');
  await p.waitForSelector('#a-pause[aria-pressed=true]');
  await p.waitForTimeout(600);
  await p.tap('#a-pause');
  await p.waitForSelector('#a-pause[aria-pressed=false]');
  await p.waitForTimeout(500);
  await open();
  assert.match(await p.innerText('#rp-chapters'),/intervalos sin datos/);
  await p.evaluate(()=>{
    const m=window.__scene.replay.moment, bar=document.querySelector('#rp-bar');
    const [a,b]=m.gaps.at(-1);
    bar.value=String((a+b-2*m.first)/2/(m.last-m.first)*bar.max);
    bar.dispatchEvent(new Event('input'));
  });
  await wait();
  assert.equal(await p.innerText('#a-empty'),'Sin datos');
  assert.doesNotMatch(await p.innerText('#assembly'),/NaN|undefined/);
  await shot('intervalo');
  await exit();

  // Adelantar el reloj de forma continua. Cada 30 s se vuelve a observar
  // la plantilla real de la demo. La reproducción transcurre en tiempo real.
  await p.evaluate(()=>{
    const scene=window.__scene, frame=scene.assembly.frame;
    const now=performance.now();
    for (let i=1;i<=605;i+=2) {
      if (i%15===0) scene.lastPack++;
      frame(now+i*1000);
    }
    const done=performance.now();
    scene.assembly.frame=stamp=>frame(now+605000+Math.max(0,stamp-done));
  });
  await p.waitForFunction(()=>window.__scene.assembly.replay()?.timeline?.complete);
  await open();
  const summary = p.getByRole('button',{name:'Ver los últimos 10 minutos en 15 segundos'});
  await summary.waitFor();
  for (const [width,height] of [[1920,1080],[1440,900],[1024,768],[820,1180],[568,320],[320,568],[390,844]]) {
    await p.setViewportSize({width,height});
    await p.waitForTimeout(180);
    const visible = await p.evaluate(()=>{
      const r=s=>document.querySelector(s).getBoundingClientRect(), bar=r('#rp');
      const inside = el => {
        const b=el.getBoundingClientRect();
        return b.x>=0 && b.right<=innerWidth+1 && b.bottom<=innerHeight+1 && el.scrollWidth<=el.clientWidth+1;
      };
      return r('#a-square').bottom<bar.top && r('.a-metrics').bottom<=bar.top+1 &&
        [...document.querySelectorAll('#rp,#rp button,#rp-bar,#rp-t')].every(inside);
    });
    assert.ok(visible,'barra sin recortes en '+width+' × '+height);
    await shot('cronologia-'+width);
  }
  await p.setViewportSize({width:320,height:568});
  for (const [lang,title] of [['fr','Chronologie'],['pt','Linha do tempo'],['en','Timeline'],['es','Cronología']]) {
    await p.evaluate(l=>window.__lang(l),lang);
    await wait();
    assert.ok((await p.innerText('#rp-t')).includes(title),lang);
    assert.ok(await p.evaluate(()=>[...document.querySelectorAll('#rp button,#rp-t')].every(el=>el.scrollWidth<=el.clientWidth+1)));
    await shot('cronologia-'+lang);
  }
  const start=Date.now();
  await summary.tap();
  assert.equal(await p.innerText('#rp-speed'),'40×');
  await p.waitForFunction(()=>window.__scene.replay.p===1,null,{timeout:19000});
  const ms=Date.now()-start;
  assert.ok(ms>=14900 && ms<17500,'resumen en 15 s: '+ms);
  await p.press('#rp-bar','Home');
  assert.equal(await pos(),0);
  await p.press('#rp-bar','End');
  assert.equal(await pos(),1);
  await p.evaluate(()=>window.__src.emit('server',{base:'https://servidor.invalid'}));
  await p.waitForSelector('#rp',{state:'hidden'});
  assert.ok(await p.evaluate(()=>!window.__scene.assembly.replay()?.timeline));
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.waitForFunction(()=>!window.__scene.assembly.building);
  await p.tap('#a-replay');
  await p.waitForSelector('#rp:not(.instant)');
  assert.equal(await p.locator('.rp-browse').count(),0);
  await exit();
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.evaluate(()=>localStorage.setItem('lb.eco','1'));
  await p.reload();
  await p.waitForSelector('#a-replay:enabled');
  await p.tap('#a-replay');
  await p.waitForSelector('#rp:not(.instant)');
  assert.equal(await p.locator('.rp-browse').count(),0);
  await exit();
  assert.deepEqual(errors,[]);
  console.log('Cronología, huecos, pausa, giro, teclado, resumen, servidor y movimiento reducido en Chromium');
} finally { if (errors.length) console.error(errors); await browser.close(); }
