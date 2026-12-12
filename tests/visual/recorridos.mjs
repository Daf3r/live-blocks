// Flujos completos en la demo local. Mismo Playwright opcional que capturas.mjs.
// Ejecutar sobre la copia del repositorio con el servidor de desarrollo en :3000.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
if (out) await mkdir(out,{recursive:true});
const base = 'http://localhost:3000';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const errors = [];
async function open(width,height,every=120,motion='reduce') {
  const mobile = width<800;
  const p = await browser.newPage({viewport:{width,height},locale:'es',hasTouch:mobile,isMobile:mobile,reducedMotion:motion});
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if (m.type()==='error' || m.type()==='warning') errors.push(m.text());});
  p.on('request',r=>{if (!r.url().startsWith(base+'/') && !/^(blob|data):/.test(r.url())) errors.push(r.url());});
  await p.goto(base+'/?demo=1&view=explorer&lang=es&every='+every);
  assert.match(await p.title(),/live.blocks/i);
  await p.waitForSelector('#first-replay:enabled');
  assert.ok(await p.evaluate(()=>[document.body,document.querySelector('main')].every(n=>getComputedStyle(n).backgroundImage==='none')), 'Fondo liso');
  await p.waitForFunction(()=>window.__scene?.block.ents.length && window.__scene?.pool.size > 100);
  assert.equal(await p.locator('vite-error-overlay,nextjs-portal').count(),0);
  return p;
}
async function shot(p,name) {
  if (out) await p.screenshot({path:path.join(out,name+'.png')});
}
async function nextBlock(p) {
  const old = await p.innerText('#s-height');
  await p.waitForFunction(h=>document.querySelector('#s-height').innerText!==h,old);
}
async function tool(p,label) {
  await p.click('#tools-btn'); await p.fill('#tools-q',label);
  await p.locator('#tools-body button').first().click();
}
async function tapSquare(p) {
  const [x,y] = await p.evaluate(()=>{
    const scene=window.__scene, r=scene.cv.getBoundingClientRect();
    const e=scene.block.ents.filter(t=>t.vis && !t.coinbase && t.y>scene.blockRect.y+scene.blockRect.h*0.5).sort((a,b)=>b.s-a.s)[0];
    return [e.x+r.x,e.y+r.y];
  });
  await p.touchscreen.tap(x,y);
  await p.waitForSelector('#txv.preview .tx-hero');
}
async function phone(width,height) {
  const p = await open(width,height);
  await shot(p,'inicio-'+width);
  await p.click('#first-ok');
  await tapSquare(p);
  await p.waitForTimeout(250);
  const [top,h,y] = await p.evaluate(()=>{
    const scene=window.__scene, sheet=document.querySelector('#txv').getBoundingClientRect();
    return [sheet.top,sheet.height,scene.screenOf(scene.mark.e).y+scene.cv.getBoundingClientRect().top];
  });
  assert.ok(h<=height*.36,[width,height,h]);
  assert.ok(y<top,'el cuadrado sigue visible');
  assert.equal(await p.locator('#txv .tx-sqw').first().evaluate(n=>getComputedStyle(n).backgroundImage),'none');
  await shot(p,'resumen-'+width);
  await p.click('#txv-details'); await p.waitForSelector('#txv:not(.preview)');
  await p.click('#txv-x');
  await p.click('#blk-expand');
  await p.waitForFunction(()=>window.__scene.blockRect.w>window.innerWidth*.68);
  await shot(p,'ampliado-'+width);
  await tapSquare(p);
  await p.click('#txv-locate');
  await p.waitForFunction(()=>window.__scene.zoom?.which==='block');
  await p.keyboard.press('Escape');
  await p.click('#blk-expand');
  await p.click('#thumb-menu'); await p.click('#thumb-follow');
  await p.waitForSelector('.xp-open'); await shot(p,'lista-'+width);
  await p.click('#tools-x');
  await p.click('#s-fast'); await p.waitForSelector('.fee-guide');
  await shot(p,'tarifas-'+width);
  await p.click('.fee-guide .xp-primary');
  await p.fill('#adv-vb','200'); await p.fill('#adv-rate','3');
  assert.match(await p.innerText('.adv-c'),/600 sats/);
  await p.waitForFunction(()=>window.__scene.ghostEnt?.rate===3);
  await shot(p,'simular-'+width);
  await p.fill('#adv-rate','10.49');
  assert.equal(await p.innerText('.adv-f b'),'10,49');
  assert.match(await p.innerText('.adv-c'),/2\.098 sats/);
  await p.click('#tools-x');
  await tool(p,'Reto de tres');
  await shot(p,'reto-'+width);
  for (const i of [1,2,0]) await p.locator('.lesson-tx').nth(i).click();
  await p.waitForSelector('.lesson-result:visible');
  await p.close();
  console.log('Móvil',width,'ficha',h,'px');
}
async function resumeLive() {
  const p = await open(1366,768,5);
  await p.click('#first-ok');
  await p.keyboard.press('p'); await p.waitForSelector('#pz:visible');
  const h = await p.innerText('#blk-h');
  await nextBlock(p); await nextBlock(p);
  assert.equal(await p.innerText('#blk-h'), h);
  assert.equal(await p.isVisible('#new-tip'),false);
  const tip = await p.innerText('#s-height');
  await p.keyboard.press('p');
  await p.waitForFunction(t=>document.querySelector('#blk-h').innerText.includes(t), tip);
  await p.close(); console.log('Pausa de dos bloques y vuelta a la punta');
}
async function desktop() {
  const p=await open(1366,768,6);
  await p.click('#first-ok'); await p.click('#blk-next');
  await p.waitForFunction(()=>window.__scene.block.meta?.height===899999);
  await p.click('#blk-rep'); await p.waitForSelector('.rep .big button');
  await nextBlock(p);
  assert.match(await p.innerText('#rep-t'),/899.999/);
  assert.ok(await p.evaluate(()=>document.querySelector('#rep').getBoundingClientRect().right < window.__scene.blockRect.x));
  await p.locator('.rep .big button').first().focus();
  await p.waitForFunction(()=>window.__scene.labelsOn?.length);
  await shot(p,'informe');
  await p.locator('.rep .big button').nth(1).click();
  await p.click('#txv-back'); await p.waitForSelector('.rep .big button:focus');
  await p.click('#new-tip'); await p.waitForSelector('#rep',{state:'hidden'});
  await p.waitForFunction(()=>window.__scene.block.meta?.height>=900001);
  await p.click('#blk-rep'); await p.click('.forecast summary');
  await p.click('.forecast-tabs .extra');
  await p.waitForSelector('.forecast-row');
  await p.locator('.forecast-row').first().scrollIntoViewIfNeeded();
  await shot(p,'plantilla');
  await p.locator('.forecast-row').first().click();
  await p.waitForSelector('#txv-back:visible'); await p.goBack();
  await p.waitForSelector('.forecast[open] .forecast-row:focus');
  await p.click('.rep .vs-go');
  await p.waitForSelector('#rp');
  await p.click('#rp-speed'); await p.locator('#rp-chapters button').nth(1).click();
  const value = await p.inputValue('#rp-bar');
  await nextBlock(p);
  assert.equal(await p.inputValue('#rp-bar'),value);
  assert.equal(await p.isVisible('#rp'),true);
  await p.setViewportSize({width:1024,height:768}); await shot(p,'repeticion');
  await p.click('#rp-x'); await p.click('#new-tip');
  await tool(p,'Explorar transacciones');
  await p.waitForSelector('.xp-open');
  await p.locator('.xp-pin').first().click();
  await p.locator('.xp-pin').nth(1).click();
  assert.equal(await p.locator('.xp-cell').count(),2);
  await p.locator('.xp-select select').nth(2).selectOption('rbf');
  await p.locator('.xp-bounds input').first().fill('2'); await p.click('.xp-bounds .xp-primary');
  assert.ok(await p.evaluate(()=>window.__scene.band.lo===2 && !!window.__scene.pick));
  await shot(p,'comparacion');
  await p.close(); console.log('PC · informe, plantilla, pausa y comparación');
}
async function keyboard(p) {
  await p.click('#first-ok');
  await p.focus('#blk-rep'); await p.keyboard.press('Control+k');
  await p.waitForSelector('.tl-context button');
  assert.equal((await p.innerText('.tl-context button')).trim(),'Informe');
  await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'blk-rep');
  await p.keyboard.press('Control+k'); await p.waitForSelector('.tl-context');
  await p.keyboard.press('Enter'); await p.waitForSelector('#rep:visible');
  await p.click('#rep .x');
  await p.waitForSelector('#rep',{state:'hidden'});
  await p.waitForFunction(()=>[...window.__scene.pool.values()].some(e=>e.vis && !e.dead));
  assert.ok(!await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('/tx.js'))));
  await p.click('#explore'); await p.waitForSelector('.xp-open');
  await p.locator('.xp-select select').first().selectOption('block');
  await p.locator('.xp-open').first().focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('#txv:visible');
  await p.keyboard.press('Control+k'); await p.waitForSelector('.tl-context');
  assert.match(await p.innerText('.tl-context'),/Localizar/);
  await shot(p,'teclado');
  await p.keyboard.press('Escape');
  if (await p.isVisible('#txv')) await p.click('#txv-x');
  assert.ok(!await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('/video.js'))));
  console.log('Paleta, foco, acceso por lista y carga bajo demanda');
}
async function advanced() {
  const p=await open(1366,768,12);
  await keyboard(p);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await tool(p,'Grabar el próximo bloque');
  await p.waitForSelector('#rec:not([hidden])');
  await p.click('#blk-next');
  await p.waitForFunction(()=>window.__scene.block.meta?.height===899999);
  await p.click('#blk-rep'); await p.waitForSelector('#rep:visible');
  const h=await p.innerText('#rep-t');
  await p.waitForSelector('#rec button.primary:visible',{timeout:35000});
  assert.equal(await p.innerText('#rep-t'),h);
  await shot(p,'grabacion');
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#rec button.primary')]);
  assert.match(file.suggestedFilename(),/live-blocks-90000[1-9]-.*\.(webm|mp4|png)/i);
  if (out) await file.saveAs(path.join(out,file.suggestedFilename()));
  console.log('Grabación con informe abierto',file.suggestedFilename());
  await p.close();
}
async function offline() {
  const p=await open(1024,768);
  await p.context().setOffline(true);
  await p.click('#first-ok'); await p.click('#tools-btn');
  await p.waitForSelector('.basic');
  await shot(p,'offline');
  await p.context().setOffline(false);
  await p.locator('.basic button').nth(2).click();
  await p.waitForSelector('#tools:visible');
  await p.close(); console.log('Sin conexión y reintento');
}
async function touchAndText() {
  const p=await open(390,844);
  await p.click('#first-ok');
  const [x,y,id] = await p.evaluate(()=>{
    const scene=window.__scene, r=scene.cv.getBoundingClientRect();
    const e=scene.block.ents.filter(t=>t.vis && !t.coinbase).sort((a,b)=>b.s-a.s)[0];
    return [e.x+r.x,e.y+r.y,e.id];
  });
  const touch=async (type,down)=>p.evaluate(({type,down,x,y})=>{
    const target=document.querySelector('#scene');
    const t=new Touch({identifier:1,target,clientX:x,clientY:y});
    target.dispatchEvent(new TouchEvent(type,{touches:down?[t]:[],changedTouches:[t],bubbles:true,cancelable:true}));
  },{type,down,x,y});
  await touch('touchstart',true); await p.waitForSelector('.precision');
  await shot(p,'lupa');
  await touch('touchend',false);
  await p.waitForSelector('#txv.preview:visible');
  await p.setViewportSize({width:844,height:390});
  await p.waitForFunction(()=>window.__scene.rail);
  assert.equal(await p.evaluate(()=>window.__scene.mark.e.id),id);
  await shot(p,'apaisado');
  await p.setViewportSize({width:390,height:844});
  await p.waitForFunction(()=>!window.__scene.rail);
  await p.click('#txv-x');
  await p.click('#tools-btn');
  await p.fill('#tools-q','Texto');
  await p.locator('#tools-body button').filter({hasText:'200%'}).first().click();
  await p.click('#tools-x');
  await tapSquare(p); await shot(p,'grande');
  await p.click('#txv-details');
  const nativeZoom = await p.evaluate(() => {
    const body = document.querySelector('#txv-body');
    const allowed = el => /auto|manipulation|pinch-zoom/.test(getComputedStyle(el).touchAction);
    for (let el=body; el; el=el.parentElement) if (!allowed(el)) return false;
    return body.dispatchEvent(new Event('gesturestart',{bubbles:true,cancelable:true}));
  });
  assert.ok(nativeZoom, 'los gestos de la ficha llegan al navegador');
  await shot(p,'texto');
  await p.click('#txv-x');
  await p.click('#tools-btn');
  await p.fill('#tools-q','Vista discreta');
  await p.locator('#tools-body button').filter({hasText:'Sí'}).first().click();
  await p.click('#tools-x');
  await tapSquare(p);
  assert.ok(!new URL(p.url()).searchParams.has('tx'));
  assert.equal(await p.isVisible('#txv-id'),false);
  await shot(p,'discreta');
  await p.close();
  console.log('Lupa, giro, texto al 200 % y privacidad de la ficha');
}

try {
  await offline(); await touchAndText(); await advanced();
  for (const [w,h] of [[390,844],[320,568]]) await phone(w,h);
  await resumeLive(); await desktop();
  assert.deepEqual(errors,[]);
} finally { if (errors.length) console.error(errors); await browser.close(); }
