// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/presion.mjs [directorio]
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.env.BASE_URL||'http://localhost:3000', out=process.argv[2];
if(out) await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const issues=[];
// En el cliente real, con respuestas locales, elegir un nivel solo consulta su umbral.
async function compareSignals(){
  const node=base+'/nodo-local', page=await browser.newPage({viewport:{width:390,height:844},locale:'es',hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(14000);
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{if (['warning','error'].includes(m.type())) issues.push(m.text());});
  const block={id:'ab'.repeat(32),height:922000,timestamp:Math.floor(Date.now()/1000),weight:1600,tx_count:2};
  const projected=fee=>[{blockVSize:999000,nTx:2450,feeRange:[fee,fee+10]}];
  let ws;
  await page.addInitScript(node=>{
    localStorage.setItem('lb.api',node);
    localStorage.setItem('lb.backup','0');
    localStorage.setItem('lb.guide','1');
  },node);
  await page.routeWebSocket('**/*',socket=>{ws=socket;});
  await page.route('**/*',route=>{
    const url=route.request().url();
    if (!url.startsWith(base+'/')) {issues.push(url); return route.abort();}
    if (!url.startsWith(node+'/api/')) return route.continue();
    const path=url.slice(node.length+4);
    const reply=json=>route.fulfill({json});
    if (path==='/v1/blocks') return reply([block]);
    if (path==='/blocks/tip/height') return reply(block.height);
    if (path==='/mempool') return reply({count:85000,vsize:31.9e6,fee_histogram:[[10,1e6],[.14,30.9e6]]});
    if (path==='/v1/fees/recommended') return reply({fastestFee:1});
    if (path==='/v1/fees/mempool-blocks') return reply(projected(.14));
    if (path.endsWith('/summary')) return reply([{txid:'01'.repeat(32),vsize:250,fee:0},{txid:'23'.repeat(32),vsize:150,fee:450}]);
    return reply([]);
  });
  const shot=async name=>{if(out) await page.screenshot({path:out+'/'+name+'.png'});};
  await page.goto(base+'/?lang=es&view=live&screen=1');
  const badge=page.locator('#a-pressure');
  await page.waitForSelector('#a-pressure[data-level="0"]:has-text("Entrar es barato")');
  await badge.click();
  await page.waitForSelector('.pressure-summary:has-text("Poca competencia")');
  assert.match(await page.innerText('.pressure-values'),/31,9 MvB/);
  assert.match(await page.innerText('.pressure-values'),/0,14 sat\/vB/);
  assert.match(await page.innerText('.pressure-share'),/97 %/);
  await shot('cola-larga');
  await page.click('.pressure-steps [data-level="3"]');
  assert.equal(await badge.getAttribute('data-level'),'0');
  assert.match(await page.innerText('.pressure-detail'),/50 sat\/vB/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#pressure-panel',{state:'detached'});
  await page.click('#kexit');
  await page.click('#view-explorer');
  await page.waitForSelector('#press:has-text("Entrar es barato")');
  assert.match(await page.getAttribute('#press','title'),/0,14 sat\/vB/);
  await shot('explorador');
  await page.click('#view-live');
  await page.click('#view-immersive');
  await badge.click();
  ws.send(JSON.stringify({'mempool-blocks':projected(34),mempoolInfo:{size:2000,bytes:1.2e6}}));
  await page.waitForSelector('.pressure-summary:has-text("Competencia alta")');
  assert.equal(await page.isVisible('.pressure-share'),false);
  assert.match(await page.innerText('.pressure-values'),/Fila corta/);
  await shot('competencia');
  ws.send(JSON.stringify({'mempool-blocks':[],fees:{fastestFee:74}}));
  await page.waitForSelector('.pressure-summary:has-text("Sin corte reciente")');
  assert.match(await page.innerText('.pressure-values'),/Tarifa rápida/);
  assert.equal(await badge.getAttribute('data-level'),'','sin corte no hay color de precio');
  assert.match(await badge.innerText(),/Precio sin datos/);
  await shot('sin-corte');
  ws.send(JSON.stringify({fees:{}}));
  await page.waitForSelector('.pressure-summary:has-text("Solo conocemos la cola")');
  assert.equal(await badge.getAttribute('data-level'),'');
  await page.close();
}

try{
  for (const [width,height,lang] of [[1440,900,'es'],[390,844,'es'],[320,568,'fr'],[568,320,'pt'],[820,1180,'en'],[1024,768,'fr'],[844,390,'es'],[1920,1080,'es'],[375,667,'en']]){
    const reduce=width<380 || width===1024;
    const page=await browser.newPage({viewport:{width,height},locale:lang,reducedMotion:reduce?'reduce':'no-preference',
      isMobile:width<=844,hasTouch:width<=844});
    page.setDefaultTimeout(16000);
    page.on('pageerror',e=>{issues.push(e.message);console.log(e.message)});
    page.on('console',m=>{if (['warning','error'].includes(m.type())) issues.push(m.text());});
    page.on('request',r=>{if(r.url().startsWith('http') && new URL(r.url()).origin!==new URL(base).origin) issues.push(r.url());});
    await page.goto(base+'/?demo=1&view=live&screen=1&lang='+lang+'&pressure=3&every=90&layer=age');
    assert.match(await page.title(),/Live·Blocks/);
    assert.equal(new URL(page.url()).origin,new URL(base).origin);
    const btn=page.locator('#a-pressure');
    await page.waitForSelector('#a-pressure:has(.a-queue:not(:empty))');   // el color es el del precio; la fila la dice el texto
    await page.waitForFunction(()=>document.getElementById('a-fill').value>0);
    const shot=async name=>{
      if(out) await page.screenshot({path:out+'/'+name+'-'+width+'.png'});
    };
    await page.waitForTimeout(400);
    await shot('escena');
    const bad=await page.evaluate(()=>{
      const area=document.querySelector('main').getBoundingClientRect();
      const errors=[];
      for(const s of ['#a-pressure','#a-color','#a-count','#a-activity','#a-flow','#a-key','.a-title','.a-metrics','#a-square','.a-mined']) {
        const e=document.querySelector(s), b=e.getBoundingClientRect();
        if(b.width>0 && (b.x<-.5 || b.right>innerWidth+1 || b.top<area.top-1 || b.bottom>area.bottom+1 ||
          e.scrollWidth>b.width+4 || s==='#a-flow' && b.height<18)) errors.push([s,Math.round(b.top-area.top),Math.round(b.height),e.scrollWidth-Math.round(b.width)]);
      }
      return errors;
    });
    if(bad.length) issues.push([width,bad]);
    console.log(width,bad);
    assert.equal(await btn.evaluate(e=>e.classList.contains('running') && matchMedia('(prefers-reduced-motion: reduce)').matches),false);
    if (width===1440) await btn.press('Enter');
    else await btn.click();
    await page.waitForSelector('#pressure-panel[open]');
    await page.waitForTimeout(260);
    await shot('niveles');
    if(width===1440){
      await page.keyboard.press('Tab');
      await page.keyboard.press('End');
      assert.equal(await page.locator('.pressure-steps button:focus').getAttribute('data-level'),'3');
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('.pressure-steps button:focus').getAttribute('data-level'),'0');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.pressure-steps [aria-current=true][data-level="0"]');
      await page.waitForSelector('.pressure-share:visible');
    }
    if(await page.locator('#pressure-panel').evaluate(e=>e.scrollWidth>e.clientWidth+1)) issues.push([width,'panel']);
    if(width===1440 || width===390){
      for(const i of [0,1,2,3]){
        await page.click('.pressure-steps button[data-level="'+i+'"]');
        await page.waitForSelector('.pressure-steps [aria-current=true][data-level="'+i+'"]');
        assert.match(await btn.textContent(),[/Fila corta/,/Fila media/,/Fila larga/,/Fila muy larga/][i]);
      }
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('#pressure-panel',{state:'detached'});
    assert.ok(await page.locator('body.kiosk').count());
    if(width===1440) assert.equal(await page.locator('#a-pressure:focus').count(),1);
    if(width===1440 && new URL(base).hostname==='localhost'){
      await page.evaluate(()=>window.__src.emit('status',{state:'error',ws:false}));
      await btn.waitFor({state:'hidden'});
      await page.evaluate(()=>window.__src.emit('status',{state:'ok',ws:true}));
      await btn.waitFor({state:'visible'});
    }
    await page.close();
  }
  if (new URL(base).hostname==='localhost') await compareSignals();
  assert.deepEqual(issues,[]);
}finally{await browser.close()}
