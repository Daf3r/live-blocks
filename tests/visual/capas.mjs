// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/capas.mjs [directorio]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium }=createRequire(import.meta.url)('playwright');
const base=process.env.BASE_URL||'http://localhost:3000', out=process.argv[2];
if (out) await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const issues=[];
try {
  for (const [width,height,lang] of [[1440,900,'es'],[390,844,'es'],[320,568,'fr'],[568,320,'pt'],[1024,768,'en'],[820,1180,'pt'],[1920,1080,'es']]) {
    const p=await browser.newPage({viewport:{width,height},locale:lang,isMobile:width<900,hasTouch:width<900,
      reducedMotion:width===1440||width===390?'no-preference':'reduce'});
    await p.addInitScript(()=>{ try { localStorage.setItem('lb.guide','1'); } catch { /* sin almacenamiento */ } });
    p.on('pageerror',e=>issues.push(e.message));
    p.on('request',r=>{if(new URL(r.url()).origin!==new URL(base).origin && r.url().startsWith('http')) issues.push(r.url());});
    p.setDefaultTimeout(23000);
    await p.goto(base+'/?demo=1&every=120&lang='+lang);
    await p.waitForFunction(()=>document.getElementById('a-fill').value>0);
    const shot=async id=>{
      await p.waitForTimeout(440);
      const bad=await p.evaluate(()=>{
        const main=document.querySelector('main').getBoundingClientRect();
        const list=['.a-changes','#a-count','#a-activity','#a-color','.a-title','.a-metrics','#a-flow','#a-square','#a-cube','#a-key','.a-by'];
        return list.filter(sel=>{
          const e=document.querySelector(sel), b=e.getBoundingClientRect();
          return b.width && (b.x<-.5 || b.right>innerWidth+1 || b.top<main.top-1 || b.bottom>main.bottom+1 || e.scrollWidth>b.width+4 || (sel==='#a-flow' && b.height<16));
        });
      });
      if(bad.length) issues.push([width,id,bad]);
      if(out) await p.screenshot({path:out+'/'+id+'-'+width+'.png'});
    };
    await shot('tarifa');
    for (const layer of (width===1440||width===390?['age','stability','recent','type']:['age'])) {
      await p.click('#a-color');
      await p.click('[data-layer='+layer+']');
      await p.waitForSelector('#a-key:not([hidden])');
      await shot(layer);
      assert.equal(await p.locator('.a-wipe').count(),0);
    }
    await p.click('#a-color');
    await p.waitForSelector('.layer-totals');
    await p.keyboard.press('Escape');
    await p.waitForSelector('#a-picker',{state:'detached'});
    if(width===1440) {
      await p.waitForFunction(()=>!document.getElementById('a-activity').hidden);
      await p.waitForTimeout(3000);
      await p.click('#a-discover');
      assert.ok(await p.locator('.discover-list button:enabled').count()>=3);
      await p.keyboard.press('Escape');
    }
    await p.click('#view-immersive');
    await p.waitForSelector('body.kiosk');
    await shot('inmersivo');
    console.log(width,lang,issues.length);
    await p.close();
  }
  assert.deepEqual(issues,[]);
} finally {await browser.close();}
