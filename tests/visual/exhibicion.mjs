// BASE_URL=http://localhost:3000 CHROMIUM_PATH=/usr/bin/chromium node tests/visual/exhibicion.mjs [capturas]
// Demostración y cliente real con un servidor simulado en el mismo origen.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE_URL || 'http://localhost:3000', out = process.argv[2];
if (out) await mkdir(out,{recursive:true});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const errors = [], id = 'ab'.repeat(32);

async function page(width,height,locale,reduce=true) {
  const mobile = width <= 760;
  const p = await browser.newPage({viewport:{width,height},locale,isMobile:mobile,hasTouch:mobile,
    reducedMotion:reduce?'reduce':'no-preference'});
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
  p.on('request',r=>{ if (!r.url().startsWith(base+'/')) errors.push(r.url()); });
  return p;
}
async function capture(p,name) {
  if (out) await p.screenshot({path:path.join(out,name+'.png')});
}
async function layout(p) {
  const bad = await p.evaluate(()=>{
    const rect = el=>el.getBoundingClientRect(), issues=[];
    const box = s=>rect(document.querySelector(s)), main=box('main'), strip=box('body>footer');
    for (const sel of ['.a-title','#a-square','#a-flow','.a-metrics','#a-count','#a-cube','#a-miner']) {
      const r=box(sel);
      if (!r.width || !r.height || r.top<main.top-3 || r.bottom>main.bottom+3 || r.left< -3 || r.right>innerWidth+3) issues.push(sel);
    }
    const stats=box('header .stats'), tv=box('#ktv');
    if (tv.width && stats.right>tv.left) issues.push('TV');
    if (box('#a-flow').bottom>box('.a-title').top+1 && box('#a-flow').right>box('#a-square').left+1) issues.push('cola');
    if (innerWidth>=960 && innerHeight>=640 || innerWidth>=761 && innerHeight>=innerWidth) {
      const cards=[...document.querySelectorAll('#history .blk')].filter(el=>el.offsetWidth);
      if (main.bottom>strip.top+.5 || cards.length<3) issues.push('historial');
      for (const el of cards) {
        const n=el.querySelector('b'), thumb=rect(el.querySelector('canvas'));
        if (!thumb.width || rect(n).right>rect(el).right || n.scrollWidth>n.clientWidth+1 ||
            rect(el).right>innerWidth || rect(el).bottom>innerHeight) issues.push(n.textContent);
      }
    }
    return issues;
  });
  assert.deepEqual(bad,[],JSON.stringify(p.viewportSize()));
}
async function display(width,height,lang) {
  const p=await page(width,height,lang,width!==1440);
  try {
    await p.goto(base+'/?demo=1&tv=1&every=120&lang='+lang);
    await p.waitForSelector('body.tv.shield.kiosk.klock.live');
    await p.waitForFunction(()=>document.querySelector('#a-fill').value>0 && document.querySelector('#tv-context b').textContent.includes('txs'));
    assert.match(await p.title(),/Live·Blocks/);
    await layout(p);
    if (width===1440 || width===390) {
      await p.waitForSelector('body.idle');
      await p.waitForTimeout(350);
      assert.equal(await p.locator('#kexit').evaluate(el=>getComputedStyle(el).opacity),'0');
      assert.equal(await p.locator('#assembly').evaluate(el=>getComputedStyle(el).animationName==='tvDrift'),width===1440);
      await layout(p);
    }
    await capture(p,'tv-'+width);
    await p.keyboard.press('t');
    await p.waitForSelector('body.live:not(.tv,.kiosk,.shield)');
    assert.ok(!new URL(p.url()).searchParams.has('tv'));
    console.log(width,height,lang,'· pantalla, cifras y salida');
  } finally {await p.close();}
}
async function switches() {
  const p=await page(1280,720,'es');
  try {
    await p.addInitScript(()=>localStorage.setItem('lb.detail','1'));
    await p.addInitScript(()=>localStorage.setItem('lb.guide','1'));
    await p.goto(base+'/?demo=1&every=120');
    await p.waitForSelector('#a-replay:enabled');
    await p.click('#view-immersive');
    await p.waitForSelector('#ktv');
    await layout(p);
    await capture(p,'inmersivo');
    await p.click('#ktv');
    await p.waitForSelector('body.tv.shield');
    assert.equal(await p.evaluate(()=>window.__scene.detail),false);
    await p.keyboard.press('t');
    await p.waitForSelector('body.kiosk:not(.tv,.shield)');
    assert.equal(await p.evaluate(()=>window.__scene.detail),true);
    await p.click('#kexit');
    await p.click('#view-explorer');
    await p.keyboard.press('t');
    await p.waitForSelector('body.live.tv');
    await p.keyboard.press('Escape');
    await p.waitForSelector('body:not(.kiosk,.tv,.live)');
    assert.equal(new URL(p.url()).searchParams.get('view'),'explorer');
    await p.click('#tools-btn');
    await p.fill('#tools-q','Vista discreta');
    await p.locator('#tools-body button').filter({hasText:'Sí'}).first().click();
    await p.waitForSelector('body.shield');
    await p.fill('#tools-q','TV');
    await p.locator('#tools-body button').filter({hasText:'(TV)'}).first().click();
    await p.waitForSelector('body.tv.shield');
    await p.click('#kexit');
    await p.waitForSelector('body.shield:not(.kiosk,.tv,.live)');
    console.log('Botón, menú y teclado · vuelta a la vista, calidad y privacidad anteriores');
  } finally {await p.close();}
}
async function recovery() {
  const p=await page(1366,768,'es'), node=base+'/mi-servidor', calls=[];
  const block={height:910000,id:'12'.repeat(32),weight:4000,tx_count:2,timestamp:Math.floor(Date.now()/1000)};
  let ws, connections=0;
  try {
    await p.addInitScript(({id,node})=>{
      localStorage.setItem('lb.api',node);
      localStorage.setItem('lb.watch',JSON.stringify([{id,n:'Privado'}]));
      localStorage.setItem('lb.eco','1');
    },{id,node});
    await p.routeWebSocket('**/*',socket=>{
      ws=socket;
      if (++connections===2) ws.send(JSON.stringify({block:{...block,id:'34'.repeat(32),height:block.height+1}}));
    });
    await p.route(node+'/api/**',route=>{
      const url=route.request().url().slice(node.length);
      calls.push(url);
      const reply=json=>route.fulfill({json});
      if (url==='/api/v1/blocks') return reply([block]);
      if (url==='/api/blocks/tip/height') return reply(block.height);
      if (url==='/api/mempool') return reply({count:13,vsize:2100});
      if (url.endsWith('/summary')) return reply([{txid:'11'.repeat(32),vsize:250,fee:0},{txid:'22'.repeat(32),vsize:100,fee:200}]);
      return reply([]);
    });
    await p.goto(base+'/?tv=1&view=explorer&tx='+id+'&block=45&vs=7#notice='+id);
    await p.waitForSelector('body.tv.shield');
    await p.waitForFunction(()=>document.querySelector('#a-last').textContent==='#910.000');
    assert.equal(new URL(p.url()).search,'?tv=1');
    assert.equal(await p.evaluate(()=>window.__scene.eco),true);
    for (const key of ['Control+k','/','p','i','ArrowLeft']) await p.keyboard.press(key);
    await p.evaluate(tx=>dispatchEvent(new CustomEvent('lb-notification',{detail:{tx}})),id);
    await p.mouse.click(580,375);
    await p.waitForSelector('body.tv.shield:not(.paused)');
    for (const selector of ['#lnk','#watch','#txv','#tools','#note','#a-lens']) assert.equal(await p.isVisible(selector),false);
    assert.doesNotMatch(await p.innerText('body'),/Privado|mi-servidor|abababab/);
    await ws.close();
    await p.waitForFunction(()=>document.querySelector('#a-last').textContent==='#910.001');
    assert.ok(connections>=2);
    assert.ok(!calls.some(url=>url.includes(id) || url.includes('/address/') || url.includes('/block-height/')), calls.join(','));
    assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).sort()),['lb.api','lb.eco','lb.watch']);
    console.log('Cliente real · sin enlaces personales, escrituras ni consultas privadas y reconexión automática');
  } finally {await p.close();}
}
try {
  await switches();
  await recovery();
  for (const size of [[1440,900,'es'],[320,568,'fr'],[390,844,'pt'],[844,390,'es'],[820,1180,'fr'],[1024,768,'en'],[1920,1080,'es'],[3840,2160,'fr']]) await display(...size);
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
