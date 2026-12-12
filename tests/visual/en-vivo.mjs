// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/en-vivo.mjs [directorio]
// Requiere el servidor local del proyecto en :3000 y Playwright (como recorridos.mjs).
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost:3000', out = process.argv[2];
if (out) await mkdir(out,{recursive:true});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const errors = [];
async function open(width,height,locale='es',motion=false) {
  const mobile = width <= 760;
  const p = await browser.newPage({viewport:{width,height},locale,isMobile:mobile,hasTouch:mobile,reducedMotion:motion?'no-preference':'reduce'});
  p.setDefaultTimeout(14000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
  p.on('request',r=>{ if (!r.url().startsWith(base+'/') && !/^(blob|data):/.test(r.url())) errors.push(r.url()); });
  await p.goto(base+'/?demo=1&every='+(motion?9:100)+'&lang='+locale);
  await p.waitForSelector('body.live #a-replay:enabled');
  await p.waitForFunction(()=>document.querySelector('#a-fill').value>0);
  return p;
}
async function shot(p,id) {
  if (out) await p.screenshot({path:path.join(out,id+'.png')});
}
async function check(p) {
  const ok = await p.evaluate(()=>{
    const rect = id=>document.querySelector(id).getBoundingClientRect();
    const square = rect('#a-square'), metrics=rect('.a-metrics'), small=rect('#a-cube');
    const main = rect('main'), flow = rect('#a-flow'), title = rect('.a-title');
    const inside = r => r.top>=main.top-1 && r.bottom<=main.bottom+1 && r.x>=-1 && r.right<=innerWidth+1;
    return [square,metrics,small,title,flow].every(inside) && Math.abs(square.width-square.height)<1 &&
      square.width>small.width*1.5 && (small.top>=metrics.bottom || small.left>square.right) &&
      (flow.right<=square.left+1 || flow.bottom<=title.top+1) && rect('#modes').right<=innerWidth &&
      getComputedStyle(document.body).backgroundImage==='none' && document.querySelector('#first').hidden;
  });
  assert.ok(ok,'escena completa a '+JSON.stringify(p.viewportSize()));
}
async function layoutAndControls() {
  for (const [w,h,l] of [[320,568,'fr'],[390,844,'es'],[844,390,'pt'],[820,1180,'en'],[1440,900,'es']]) {
    const p = await open(w,h,l);
    await check(p);
    if (w===390 || w===1440) {
      await p.waitForSelector('#a-in:not(:text-is("—"))');
      await shot(p,'vivo-'+w);
      await p.click('#a-pause');
      await p.waitForSelector('#a-pause[aria-pressed=true]');
      const txs = await p.innerText('#a-txs');
      await p.waitForTimeout(1100);
      assert.equal(await p.innerText('#a-txs'),txs);
      await p.keyboard.press('p');
      await p.waitForSelector('#a-pause[aria-pressed=false]');
      await p.click('#assembly-canvas',{position:await p.evaluate(()=>{
        const s=window.__scene, e=[...s.pool.values()].find(e=>e.band && s.assembly.position(e)?.s>8);
        const {x,y}=s.assembly.position(e);
        return {x,y};
      })});
      await p.waitForSelector('#txv-lens:visible');
      await p.click('#txv-lens');
      await p.waitForSelector('#a-lens:visible');
      await shot(p,'lupa-'+w);
      await p.keyboard.press('Escape');
      await p.waitForSelector('#a-lens',{state:'hidden'});
      await p.click('#a-report');
      await p.waitForSelector('#rep');
      await p.keyboard.press('Escape');
      await p.click('#a-replay');
      await p.locator('#rp-chapters button').nth(1).click();
      await p.waitForFunction(()=>document.querySelector('#a-label').textContent==='Repetición');
      await shot(p,'repeticion-'+w);
      await p.click('#rp-speed');
      assert.equal(await p.innerText('#rp-speed'),'2×');
      await p.click('#rp-x');
      await p.click('#view-immersive');
      await p.waitForSelector('body.kiosk');
      await p.click('#kexit');
      await p.click('#view-explorer');
      await p.waitForSelector('#scene:visible');
      assert.equal(new URL(p.url()).searchParams.get('view'),'explorer');
      await p.click('#view-live');
      await p.waitForSelector('#assembly-canvas');
      assert.equal(new URL(p.url()).searchParams.has('view'),false);
      await p.locator('#history button:visible').first().click();
      await p.waitForSelector('#scene:visible');
      assert.ok(new URL(p.url()).searchParams.has('block'));
      await p.click('#view-live');
      await p.waitForFunction(()=>!new URL(location.href).searchParams.has('block'));
    }
    await p.close();
    console.log(w+' × '+h+' · '+l);
  }
}
async function mine() {
  const p = await open(1366,768,'es',true);
  await p.waitForSelector('#assembly.sealing');
  await shot(p,'sellado');
  await p.waitForSelector('#assembly:not(.sealing) #a-replay:enabled');
  await p.waitForFunction(()=>document.querySelector('#a-height').textContent==='#900.002');
  assert.equal(await p.innerText('#a-last'),'#900.001');
  const size = await p.evaluate(()=>window.__scene.block.ents.reduce((s,e)=>s+e.vsize,0));
  assert.ok(size<=1e6,'la demo reserva sitio para la coinbase y las transacciones privadas');
  await p.click('#a-replay');
  const changes = p.getByRole('button',{name:'Cambios',exact:true});
  await changes.click();
  await p.waitForSelector('#rp-chapters button[aria-pressed=true]');
  assert.match(await p.innerText('#rp-t'),/fuera de la plantilla/);
  await shot(p,'cambios');
  await p.click('#rp-play');
  assert.equal(await changes.getAttribute('aria-pressed'),'false');
  await p.close();
  console.log('Minado, candidato siguiente y diferencias con la plantilla observada');
}
try {
  await mine();
  await layoutAndControls();
  assert.deepEqual(errors,[]);
} finally { if (errors.length) console.error(errors); await browser.close(); }
