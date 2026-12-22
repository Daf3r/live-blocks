// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/inmersivo.mjs [directorio]
// Prueba con el servidor del proyecto en :3000. El reposo solo esconde los mandos.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
if (out) await mkdir(out,{recursive:true});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const errors = [];
async function run(width,height,lang='es') {
  const mobile = width <= 760;
  const p = await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
    reducedMotion:width===320 ? 'reduce' : 'no-preference'});
  await p.addInitScript(()=>{ try { localStorage.setItem('lb.guide','1'); } catch { /* sin almacenamiento */ } });
  p.setDefaultTimeout(16000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://localhost:3000/?demo=1&lang='+lang+'&every='+(width===1440?12:60));
  await p.waitForSelector('body.live #a-replay:enabled');
  await p.click('#view-immersive');
  await p.waitForSelector('body.kiosk #kfull');
  await p.click('#kfull');
  await p.waitForFunction(()=>!!document.fullscreenElement);
  await p.mouse.move(width*.46,height*.52);
  await p.waitForSelector('body.kiosk.idle');
  await p.waitForTimeout(1400);
  if (width === 1440) {
    const initial = await p.locator('#a-height').textContent();
    await p.waitForFunction(x => document.getElementById('a-height').textContent !== x,initial,{timeout:20000});
    await p.waitForTimeout(2600);
    assert.ok(await p.locator('body.kiosk.idle').count(),'minar actualiza el tablero sin despertar los mandos');
  }
  if (out) await p.screenshot({path:path.join(out,'inmersivo-'+width+'.png')});
  const bad = await p.evaluate(()=>{
    const hidden = [];
    for (const key of ['count','in','out','height','txs','size','rate','pct','fill','last','miner','ago']) {
      const e = document.getElementById('a-'+key), r = e.getBoundingClientRect();
      let alpha = 1;
      for (let n=e;n;n=n.parentElement) alpha *= Number(getComputedStyle(n).opacity);
      if (alpha < .78 || r.left < -1 || r.top < -1 || r.right > innerWidth+1 || r.bottom > innerHeight+1 || r.width < 1 || r.height < 1) hidden.push(key);
    }
    return hidden;
  });
  assert.equal(await p.locator('#tip').isVisible(),false,'sin tarjeta sobre el bloque en reposo');
  assert.ok(await p.locator('#s-inflow').isVisible(),'caudal en la cabecera');
  assert.equal(await p.locator('#s-inflow').evaluate(e=>e.getBoundingClientRect().left>0),true);
  assert.deepEqual(bad,[],width+' · datos que desaparecen en pantalla completa');
  assert.equal(await p.locator('#kexit').evaluate(e=>getComputedStyle(e).opacity),'0');
  if (mobile) await p.touchscreen.tap(4,height*.53);
  else await p.mouse.move(width*.72,height*.3);
  await p.waitForSelector('body.kiosk:not(.idle)');
  await p.keyboard.press('f');
  await p.waitForFunction(()=>!document.fullscreenElement);
  if (lang==='es') {
    await p.evaluate(()=>window.__kiosk(true,true));
    await p.waitForSelector('#note.in-flow:visible');
    await p.waitForTimeout(380);
    assert.ok(await p.evaluate(()=>{
      const n=document.querySelector('#note').getBoundingClientRect();
      const f=document.querySelector('#a-flow').getBoundingClientRect();
      return n.top>=f.top && n.bottom<=f.bottom && n.left>=f.left && n.right<=f.right;
    }),'el aviso queda en la cola sin tapar el último minado ni el candidato');
    if (out) await p.screenshot({path:path.join(out,'aviso-'+width+'.png')});
    await p.evaluate(()=>window.__kiosk(true,false));
  }
  await p.click('#kexit');
  await p.waitForSelector('body.live:not(.kiosk)');
  await p.close();
  console.log(width,height,lang,'· contexto visible en reposo y mandos recuperables');
}
try {
  for (const size of [[1440,900],[390,844],[320,568,'fr'],[844,390,'pt'],[1024,768,'en']]) await run(...size);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
