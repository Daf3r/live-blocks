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
async function open(width,height,locale='es',motion=false,every=motion?9:100,first=false) {
  const mobile = width <= 760;
  const p = await browser.newPage({viewport:{width,height},locale,isMobile:mobile,hasTouch:mobile,reducedMotion:motion?'no-preference':'reduce'});
  p.setDefaultTimeout(14000);
  if (!first) await p.addInitScript(()=>localStorage.setItem('lb.guide','1'));      // ya cerró la tarjeta de bienvenida
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
  p.on('request',r=>{ if (!r.url().startsWith(base+'/') && !/^(blob|data):/.test(r.url())) errors.push(r.url()); });
  await p.goto(base+'/?demo=1&every='+every+'&lang='+locale);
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
// Primera visita: una tarjeta dice qué es cada cuadrado, no tapa el bloque y no vuelve a salir.
async function welcome() {
  for (const [w,h,l] of [[390,844,'es'],[320,568,'fr'],[1440,900,'en']]) {
    const p = await open(w,h,l,false,100,true);
    await p.waitForSelector('#first-learn:visible');
    assert.ok(await p.evaluate(()=>{
      const r=id=>document.querySelector(id).getBoundingClientRect(), card=r('#first'), block=r('#a-square');
      return card.x>=0 && card.right<=innerWidth && card.bottom<=innerHeight+1 && (card.top>=block.bottom || card.bottom<=block.top) && !document.querySelector('#first-replay').getClientRects().length;
    }),'la tarjeta cabe y no tapa el bloque a '+w);
    await shot(p,'primera-'+w);
    if (w===390) { await p.click('#first-learn'); await p.waitForSelector('#play[open]'); }
    else if (w===320) { await p.click('#view-immersive'); await p.waitForSelector('body.kiosk'); }
    else await p.click('#first-ok');
    await p.waitForSelector('#first',{state:'hidden'});
    assert.equal(await p.evaluate(()=>localStorage.getItem('lb.guide')),'1');
    await p.close();
  }
  console.log('Primera visita');
}
async function layoutAndControls() {
  for (const [w,h,l] of [[568,320,'es'],[320,568,'fr'],[390,844,'es'],[844,390,'pt'],[820,1180,'en'],[1440,900,'es']]) {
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
      // Los cuatro modos siguen a la vista en el Explorador y el foco no se mueve del elegido.
      await p.press('#view-live','End');
      await p.waitForSelector('#view-explorer:focus');
      await p.keyboard.press('Enter');
      await p.waitForSelector('#view-explorer:focus[aria-pressed=true]');
      assert.equal(await p.locator('#modes button:visible').count(),4);
      await p.keyboard.press('Home');
      await p.keyboard.press('Enter');
      await p.waitForSelector('#view-live:focus[aria-pressed=true]');
      await p.keyboard.press('ArrowRight');
      await p.waitForSelector('#view-immersive:focus');
      await p.keyboard.press('Enter');
      await p.waitForSelector('#kexit:focus');
      await p.keyboard.press('Escape');
      await p.waitForSelector('#view-immersive:focus');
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
async function movement(width,height) {
  const p = await open(width,height,'es',true,120);
  const building = () => p.evaluate(()=>window.__scene.assembly.building);
  const until = state => p.waitForFunction(s=>{const b=window.__scene?.assembly?.building; return s==='running' ? b>0 : b===s},state);
  const rebuild = () => p.evaluate(()=>window.__scene.assembly.rebuild());
  await until('ready');
  await check(p);
  const drift = await p.evaluate(async()=>{
    const {pool,assembly} = window.__scene;
    const list = [...pool.values()].filter(e=>!e.band);
    const points = list.map(e=>assembly.position(e));
    await new Promise(resolve=>setTimeout(resolve,320));
    return points.filter((from,i)=>{
      const to = assembly.position(list[i]);
      return from && to && Math.hypot(from.x-to.x,from.y-to.y)>2;
    }).length;
  });
  assert.ok(drift>2,'la cola se mueve entre dos lotes');
  const pixels = () => p.evaluate(()=>{
    const cv=document.querySelector('#assembly-canvas'), r=cv.getBoundingClientRect();
    const a=document.querySelector('#a-square').getBoundingClientRect();
    const k=cv.width/r.width;
    const data=cv.getContext('2d').getImageData((a.x-r.x)*k,(a.y-r.y)*k,a.width*k,a.height*k).data;
    let count=0;
    for (let i=3;i<data.length;i+=16) if(data[i]>125) count++;
    return count;
  });
  const full=await pixels();
  const button=await p.locator('#a-discover').boundingBox();
  assert.ok(await p.evaluate(({x})=>['a-label','a-height'].every(id=>document.getElementById(id).getBoundingClientRect().right<x),button));
  await p.click('#tools-btn');
  await p.fill('#tools-q','volver a armar');
  await p.press('#tools-q','Enter');
  await until('running');
  await p.waitForTimeout(1100);
  assert.ok(await pixels()<full*.52,'el mosaico se desarma');
  await p.waitForTimeout(900);
  await shot(p,'montaje-'+width);
  await p.click('#a-pause');
  await p.waitForSelector('#a-pause[aria-pressed=true]');
  const image = () => p.locator('#assembly-canvas').evaluate(cv=>cv.toDataURL());
  const frame = await image();
  const remaining = async()=>Math.round(1000*await building())/10;
  const stopped = await remaining();
  assert.ok(stopped>0 && stopped<100);
  await p.waitForTimeout(3100); // más de lo que faltaba para terminar
  assert.ok(frame===await image(),'la pausa conserva el mismo fotograma');
  assert.equal(await remaining(),stopped);
  await p.setViewportSize({width:width-15,height});
  await p.waitForTimeout(120);
  await p.keyboard.press('p');
  await p.waitForSelector('#a-pause[aria-pressed=false]');
  await p.waitForTimeout(180);
  assert.ok(await building()>0,'retoma el armado al salir de una pausa larga');
  const resumed = await remaining();
  assert.ok(resumed<stopped && resumed>stopped-20,'ni salta ni vuelve al principio después de redimensionar');
  await p.setViewportSize({width,height});
  await until('ready');
  assert.ok(await pixels()>full*.65,'el candidato ha vuelto a armarse');
  await rebuild();
  await until('running');
  await rebuild();
  await until('ready');
  // Un dedo quieto sobre la cola debe abrir la pieza que se tocó.
  const selected = await p.evaluate(async()=>{
    const cv = document.querySelector('#assembly-canvas'), r = cv.getBoundingClientRect();
    const {pool,assembly} = window.__scene;
    const pieces = [...pool.values()].filter(e=>!e.band).map(e=>({e,p:assembly.position(e)})).filter(v=>v.p);
    const {e,p} = pieces.find(({p})=>p.s>5 && !pieces.some(({p:b})=>b!==p &&
      Math.abs(p.x-b.x)<b.s/2+1 && Math.abs(p.y-b.y)<b.s/2+1));
    const event = type=>cv.dispatchEvent(new PointerEvent(type,{isPrimary:true,pointerType:'touch',
      clientX:r.left+p.x,clientY:r.top+p.y,bubbles:true}));
    event('pointerdown');
    await new Promise(resolve=>setTimeout(resolve,510));
    event('pointerup'); event('click');
    return e.id;
  });
  await p.waitForSelector('#txv');
  await p.waitForSelector('#txv-id[data-id]',{state:'attached'});
  assert.equal(await p.getAttribute('#txv-id','data-id'),selected);
  await p.click('#txv-x');
  await p.emulateMedia({reducedMotion:'reduce'});
  await until('');
  await p.emulateMedia({reducedMotion:'no-preference'});
  await until('ready');
  await p.evaluate(()=>localStorage.setItem('lb.eco','1'));
  await p.reload();
  await p.waitForFunction(()=>document.querySelector('#a-fill').value>0);
  assert.equal(await building(),'','el ahorro de energía evita las animaciones');
  await p.close();
  console.log(width+' · caudal, armado, pausa exacta, vuelta, movimiento reducido y ahorro');
}


async function mine() {
  const p = await open(1366,768,'es',true);
  await p.waitForSelector('#assembly.sealing');
  await shot(p,'sellado');
  await p.waitForSelector('#assembly:not(.sealing) #a-replay:enabled');
  await p.waitForFunction(()=>document.querySelector('#a-height').textContent==='#900.002');
  assert.equal(await p.innerText('#a-last'),'#900.001');
  await p.waitForFunction(()=>window.__scene.assembly.building==='ready',null,{timeout:3500});
  await shot(p,'siguiente');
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
  await p.waitForFunction(()=>window.__scene.replay.p>.06);
  await p.click('#rp-play');
  await p.waitForSelector('#rp-play[title="Seguir la repetición"]');
  const snap = () => p.locator('#assembly-canvas').evaluate(cv=>cv.toDataURL());
  const paused = await snap();
  await p.waitForTimeout(370);
  assert.ok(paused===await snap(),'la repetición conserva las piezas en tránsito al pausar');
  await p.close();
  console.log('Minado, candidato siguiente y diferencias con la plantilla observada');
}
try {
  await movement(390,844);
  await movement(1440,900);
  await mine();
  await layoutAndControls();
  await welcome();
  assert.deepEqual(errors,[]);
} finally { if (errors.length) console.error(errors); await browser.close(); }
