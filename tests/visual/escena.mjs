// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/escena.mjs [directorio]
// Con la demo servida en :3000. Sin datos personales ni llamadas externas.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const { chromium, webkit } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
if (out) await mkdir(out,{recursive:true});
const wk = process.env.WEBKIT_PATH;
const browser = await (wk ? webkit : chromium).launch({executablePath:wk || process.env.CHROMIUM_PATH});
const errors = [];
async function run(width,height,lang='es') {
  const mobile = width <= 760;
  const p = await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
    reducedMotion:width===390 ? 'reduce' : 'no-preference'});
  const shot = async name => out && p.screenshot({path:path.join(out,name+'-'+width+'.png')});
  await p.addInitScript(()=>{ try { localStorage.setItem('lb.guide','1'); } catch { /* sin almacenamiento */ } });
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>{ console.error(e.message); errors.push(e.message); });
  p.on('request',r=>{if (!r.url().startsWith('http://localhost:3000/') && !/^(blob|data):/.test(r.url())) errors.push(r.url());});
  await p.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.diag=text;}}});
  });
  await p.goto('http://localhost:3000/?demo=1&every=120&lang='+lang);
  await p.waitForSelector('body.live #a-replay:enabled');
  const press = (scope,name)=> p.locator(scope).getByRole('button',{name,exact:true}).click();
  if (width!==320) {
    if (!mobile) {
      // Pulsar y soltar en fotogramas distintos mientras se desmonta la plantilla.
      await p.waitForFunction(()=>window.__scene?.assembly?.building==='ready');
      await p.evaluate(()=>window.__scene.assembly.rebuild());
      await p.waitForTimeout(360);
      const txid = await p.evaluate(async ()=>{
        const cv = document.getElementById('assembly-canvas'), r = cv.getBoundingClientRect();
        const a = __scene.assembly;
        const e = [...__scene.pool.values()].find(e=>e.band && a.position(e)?.s>9);
        const pos = a.position(e);
        const event = {clientX:r.left+pos.x,clientY:r.top+pos.y,isPrimary:true,
          button:0,pointerType:'mouse',pointerId:1,bubbles:true};
        cv.dispatchEvent(new PointerEvent('pointerdown',event));
        await new Promise(resolve=>setTimeout(resolve,420));
        cv.dispatchEvent(new PointerEvent('pointerup',event));
        cv.dispatchEvent(new MouseEvent('click',event));
        return e.id;
      });
      await p.waitForSelector('#txv-lens:visible');
      assert.equal(await p.getAttribute('#txv-id','data-id'),txid);
    } else {
      await p.waitForFunction(()=>[...__scene.pool.values()].some(e=>e.band && __scene.assembly.position(e)?.s>9));
      const pos=await p.evaluate(()=>{
        const a = __scene.assembly;
        const e = [...__scene.pool.values()].find(e=>e.band && a.position(e)?.s>9);
        const {x,y} = a.position(e);
        return {x,y};
      });
      await p.tap('#assembly-canvas',{position:pos});
    }
    await p.click('#txv-lens');
    await p.waitForSelector('#a-lens:visible');
    await p.click('#a-steps');
    await p.waitForSelector('#a-journey li');
    assert.ok((await p.innerText('#a-journey')).includes('próximo bloque'));
    await press('#a-journey','Solo resaltar');
    await p.keyboard.press('Escape');
    await p.waitForSelector('#a-journey',{state:'detached'});
    await p.waitForSelector('#a-lens',{state:'hidden'});
    await p.click('#a-steps'); await p.waitForSelector('#a-journey li'); await p.waitForTimeout(280); await shot('recorrido');
    assert.equal(await p.innerText('#a-journey button[aria-pressed=true]'),'Solo resaltar');
    await press('#a-journey','Seguir con lupa'); await press('#a-journey','Cerrar');
    await p.waitForSelector('#a-lens:visible');
    await p.keyboard.press('Escape');
    await p.waitForSelector('#a-steps',{state:'hidden'});
    await p.click('#a-report');
    await p.locator('.rp-bars button:enabled').first().click();
    const n=Number(await p.innerText('.rp-bars button[aria-pressed=true] b').then(t=>t.replace(/\D/g,'')));
    await p.click('.rp-show');
    await p.waitForFunction(()=>!document.body.classList.contains('live') && !!__scene.band);
    assert.equal(await p.evaluate(()=>{const {lo,hi}=__scene.band;return __scene.block.ents.filter(e=>!e.coinbase&&!e.unknown&&e.rate>=lo&&e.rate<hi).length;}),n);
    await p.keyboard.press('Escape'); await p.waitForFunction(()=>!__scene.band);
    if (mobile) await p.tap('#zc-in');
    else {
      const r = await p.evaluate(()=>__scene.blockRect);
      const cv=await p.locator('#scene').boundingBox();
      await p.mouse.move(cv.x+r.x+r.w*.6,cv.y+r.y+r.h*.6); await p.mouse.wheel(0,-240);
    }
    await p.waitForFunction(()=>__scene.zoom?.z>1.1);
    await p.keyboard.press('Escape'); await p.waitForTimeout(220);
    assert.equal(await p.evaluate(()=>!!__scene.zoom),false);
    await p.click('#view-live');
  }
  if (await p.isVisible('#settings')) await p.click('#settings');
  else { await p.click('#tools-btn'); await p.fill('#tools-q','audio'); await p.press('#tools-q','Enter'); }
  await p.waitForSelector('#sec-esc');
  for (const k of ['esc','snd']) {
    await p.click('.cf-index button[aria-controls=sec-'+k+']');
    if (k==='snd') { if (!await p.isVisible('.av-sty')) await p.click('.av-sm summary'); await press('.av-sty','Ambient'); }
    else if (lang==='es') {
      for (const [label,value] of [['Económica',0],['Cinemática',2],['Auto',null],['Equilibrada',1]]) {
        await press('.quality',label);
        if (value!=null) await p.waitForFunction(v=>__scene.quality===v,value);
      }
    }
    await p.waitForTimeout(280); await shot(k);
    assert.ok(await p.locator('#sec-'+k).evaluate(e=>e.scrollWidth<=e.clientWidth+1),'sin recorte '+width+' · '+k);
  }
  assert.equal(await p.evaluate(()=>localStorage.getItem('lb.snd')),'ambient');
  if (lang==='es') {
    assert.equal(await p.evaluate(()=>localStorage.getItem('lb.detail')),'balanced');
    await press('#sec-app','Copiar diagnóstico');
    await p.waitForFunction(()=>window.diag?.includes('WS:'));
    assert.ok(!/[0-9a-f]{64}/.test(await p.evaluate(()=>window.diag)));
  }
  console.log(width,height,lang,width===320?'· preferencias y audio':'· preferencias, recorrido, informe, zoom y audio');
  await p.close();
}
try {
  for (const size of [[1440,900],[390,844],[320,568,'fr']]) await run(...size);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
