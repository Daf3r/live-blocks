// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/herramientas.mjs [directorio]
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const base=process.env.BASE_URL||'http://localhost:3000', out=process.argv[2];
if (out) await mkdir(out,{recursive:true});
const errors=[];
try {
  for (const [width,height,lang,query] of [[390,844,'es','animaciones'],[1440,900,'es','animación'],
    [320,568,'fr','animations'],[844,390,'pt','animacoes'],[820,1180,'en','animations'],[1024,768,'es','movimiento']]) {
    const page=await browser.newPage({viewport:{width,height},locale:lang,isMobile:width<900,hasTouch:width<900,
      reducedMotion:width===320?'reduce':'no-preference'});
    page.setDefaultTimeout(18000);
    page.on('pageerror',e=>errors.push(e.message));
    const shot=async id=>{if(out){await page.waitForTimeout(260);await page.screenshot({path:out+'/'+id+'-'+width+'.png'})}};
    await page.goto(base+'/?demo=1&lang='+lang+'&every=90');
    await page.waitForFunction(()=>document.getElementById('a-fill').value>0);
    await page.click('#tools-btn');
    await page.waitForSelector('#tools-body button');
    await shot('inicio');
    const field=page.locator('#tools-q'), body=page.locator('#tools-body');
    await field.fill('png');
    await page.click('.tl-clear');
    assert.equal(await field.inputValue(),'');
    assert.ok(await field.evaluate(el=>document.activeElement===el));
    await field.fill(query);
    await shot('busqueda');
    assert.ok(await body.locator('button:enabled').count(),query+' debe encontrar los controles de escena');
    assert.equal(await body.locator('button:enabled').first().getAttribute('data-dest'),'esc');
    await field.press('Enter');
    await page.waitForSelector('#sec-esc:focus');
    await shot('escena');
    assert.ok(await body.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.click('#tools-back');
    assert.equal(await field.inputValue(),query);
    await page.keyboard.press('Escape');
    assert.equal(await field.inputValue(),'');
    await page.click('.tl-cfg');
    await page.waitForSelector('#sec-gen');
    await shot('ajustes');
    if(width===390 || width===1440){
      const r=await page.evaluate(async()=>{
        const box=document.getElementById('tools-body'), ctx=document.getElementById('assembly-canvas').getContext('2d');
        const orig=ctx.clearRect, limit=box.scrollHeight-box.clientHeight, start=performance.now();
        let paints=0, ticks=0;
        ctx.clearRect=function(...args){if(args[2]===ctx.canvas.width) paints++;return orig.apply(this,args)};
        await new Promise(done=>{ function scroll(t){
          ticks++;
          box.scrollTop=limit*(.5-.5*Math.cos((t-start)*.004));
          if (t-start>1350)done();else requestAnimationFrame(scroll);
        }requestAnimationFrame(scroll)});
        ctx.clearRect=orig;
        return {ticks,paints,top:box.scrollTop,elapsed:performance.now()-start};
      });
      assert.ok(r.top>0);
      await page.click('#tools-up',{timeout:2500});
      assert.equal(await body.evaluate(n=>n.scrollTop),0);
      assert.ok(r.paints<=r.elapsed/55+3,'la interacción tiene prioridad '+JSON.stringify(r));
    }
    await page.click('#tools-x');
    assert.equal(await body.evaluate(n=>n.childElementCount),0);
    await page.keyboard.press('Control+k');
    await page.waitForSelector('.tl-context');
    assert.ok(await field.evaluate(el=>document.activeElement===el));
    await field.fill('png');
    assert.ok(await body.locator('button:enabled').count());
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#tools').isHidden());
    console.log(width,lang,'OK');
    await page.close();
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
