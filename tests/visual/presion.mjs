// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/presion.mjs [directorio]
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.env.BASE_URL||'http://localhost:3000', out=process.argv[2];
if(out) await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const issues=[];
try{
  for (const [width,height,lang] of [[1440,900,'es'],[390,844,'es'],[320,568,'fr'],[568,320,'pt'],[820,1180,'en'],[1024,768,'fr'],[844,390,'es'],[1920,1080,'es'],[375,667,'en']]){
    const reduce=width<380 || width===1024;
    const page=await browser.newPage({viewport:{width,height},locale:lang,reducedMotion:reduce?'reduce':'no-preference',
      isMobile:width<=844,hasTouch:width<=844});
    page.setDefaultTimeout(16000);
    page.on('pageerror',e=>{issues.push(e.message);console.log(e.message)});
    page.on('request',r=>{if(r.url().startsWith('http') && new URL(r.url()).origin!==new URL(base).origin) issues.push(r.url());});
    await page.goto(base+'/?demo=1&view=live&screen=1&lang='+lang+'&pressure=3&every=90&layer=age');
    const btn=page.locator('#a-pressure');
    await page.waitForSelector('#a-pressure[data-level="3"]');
    await page.waitForFunction(()=>document.getElementById('a-fill').value>0);
    const shot=async name=>{
      if(out) await page.screenshot({path:out+'/'+name+'-'+width+'.png'});
    };
    await page.waitForTimeout(400);
    await shot('escena');
    const bad=await page.evaluate(()=>{
      const area=document.querySelector('main').getBoundingClientRect();
      const errors=[];
      for(const s of ['#a-pressure','#a-color','#a-count','#a-verdict','#a-activity','#a-flow','#a-key','.a-title','.a-metrics','#a-square','.a-mined']) {
        const e=document.querySelector(s), b=e.getBoundingClientRect();
        if(b.width>0 && (b.x<-.5 || b.right>innerWidth+1 || b.top<area.top-1 || b.bottom>area.bottom+1 ||
          e.scrollWidth>b.width+4 || s==='#a-flow' && b.height<18)) errors.push([s,Math.round(b.top-area.top),Math.round(b.height),e.scrollWidth-Math.round(b.width)]);
      }
      return errors;
    });
    if(bad.length) issues.push([width,bad]);
    console.log(width,bad);
    assert.equal(await btn.evaluate(e=>e.classList.contains('running') && matchMedia('(prefers-reduced-motion: reduce)').matches),false);
    await btn.click();
    await page.waitForSelector('#pressure-panel[open]');
    await shot('niveles');
    if(await page.locator('#pressure-panel').evaluate(e=>e.scrollWidth>e.clientWidth+1)) issues.push([width,'panel']);
    if(width===1440 || width===390){
      for(const i of [0,1,2,3]){
        await page.click('.pressure-steps button[data-level="'+i+'"]');
        await page.waitForSelector('#a-pressure[data-level="'+i+'"]');
        assert.equal(await page.locator('.pressure-steps [aria-current=true]').getAttribute('data-level'),String(i));
      }
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('#pressure-panel',{state:'detached'});
    assert.ok(await page.locator('body.kiosk').count());
    if(width===1440 && new URL(base).hostname==='localhost'){
      await page.evaluate(()=>window.__src.emit('status',{state:'error',ws:false}));
      await btn.waitFor({state:'hidden'});
      await page.evaluate(()=>window.__src.emit('status',{state:'ok',ws:true}));
      await btn.waitFor({state:'visible'});
    }
    await page.close();
  }
  assert.deepEqual(issues,[]);
}finally{await browser.close()}
