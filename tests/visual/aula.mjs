// Servidor local en :3000. CHROMIUM_PATH=/usr/bin/chromium node tests/visual/aula.mjs [directorio]
// También admite BROWSER=webkit con Playwright y su motor instalados.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const base='http://localhost:3000/', out=process.argv[2];
if(out)await mkdir(out,{recursive:true});
const browser=process.env.BROWSER==='webkit'?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const errors=[];
async function open(width,height,lang='es',lesson='',every=100){
  const phone=width<=760;
  const p=await browser.newPage({viewport:{width,height},locale:lang,isMobile:phone,hasTouch:phone,
    reducedMotion:phone?'reduce':'no-preference',colorScheme:lang==='fr'?'light':'dark'});
  p.setDefaultTimeout(14000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  p.on('request',r=>{if(!r.url().startsWith(base)&&!/^(blob|data):/.test(r.url()))errors.push(r.url());});
  if(lang==='fr')await p.addInitScript(()=>localStorage.setItem('lb.theme','light'));
  await p.goto(base+'?demo=1&lang='+lang+'&every='+every+(lesson?'&learn='+lesson:''));
  if(!lesson){
    await p.waitForSelector('#a-replay:enabled');
    assert.equal(await p.locator('#classroom-style').count(),0);
    await p.locator('#view-learn').focus();
    await p.keyboard.press('Enter');
  }
  await p.waitForSelector('#classroom[open]');
  return p;
}
const by=(p,key)=>p.locator('#cl-'+key);
const click=(p,key)=>by(p,key).click();
const topic=(p,name)=>by(p,'topic').selectOption(name);
const pressed=async(p,name)=>assert.equal(await by(p,name).getAttribute('aria-pressed'),'true',name);
async function snap(p,name){
  if(out)await p.screenshot({path:path.join(out,name+'.png')});
}
async function fits(p,name){
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const wide=await p.evaluate(()=>[...document.querySelectorAll('body,#classroom,.cl-root,.cl-head,.cl-bottom,.cl-actions,.cl-pop,.cl-tray,.cl-meta,.cl-line,.cl-range,.cl-window')]
    .filter(el=>el.clientWidth>0&&el.scrollWidth>el.clientWidth+2)
    .map(el=>[el.id||el.className,el.clientWidth,el.scrollWidth]));
  assert.deepEqual(wide,[],name+' · '+JSON.stringify(wide));
  assert.ok((await p.locator('.cl-surface').boundingBox()).width>220,name);
}
async function stroke(p,x,y,a,b){
  const box=await p.locator('.cl-surface').boundingBox();
  const move=(x,y,steps)=>p.mouse.move(box.x+x*box.width/226,box.y+y*box.height/100,{steps});
  await move(x,y,2);await p.mouse.down();await move(a,b,8);await p.mouse.up();
}
async function presentation(){
  const p=await open(1440,900,'es','',9);
  await pressed(p,'teach');
  await p.locator('.cl-captions b').filter({hasText:'Posible bloque'}).waitFor();
  await p.waitForSelector('#cl-pair:enabled');
  await click(p,'pair');await click(p,'digits');await click(p,'layer');
  const data=await p.locator('.cl-readout').innerText();
  assert.match(data,/A · .*B · /s);
  await click(p,'pen');await stroke(p,18,12,55,83);
  await p.waitForSelector('#cl-undo:enabled');
  await click(p,'plan');await click(p,'time-90');
  assert.match(await by(p,'lesson-privacy').innerText(),/75–90 min/);
  await snap(p,'plan-largo');
  await click(p,'lesson-fit');await click(p,'next');await click(p,'next');
  await topic(p,'live');
  await p.waitForSelector('#cl-undo:enabled');
  await p.waitForSelector('#cl-result:visible',{timeout:21000});await click(p,'result');
  assert.equal(await p.locator('.cl-readout').innerText(),data);
  await p.locator('.cl-feedback').filter({hasText:'Coinciden'}).waitFor({timeout:7000});
  const status=await p.locator('.cl-feedback').innerText();
  console.log('Captura y bloque siguiente',status);
  assert.match(status,/Coinciden/);
  await snap(p,'captura');
  await p.setViewportSize({width:820,height:1180});
  await fits(p,'rotación');await click(p,'zoom');await click(p,'zoom');await click(p,'undo');
  assert.ok(await by(p,'undo').isDisabled());
  await click(p,'hold');await p.waitForSelector('#cl-other:enabled');await click(p,'practice');
  await p.waitForSelector('#cl-answer-0:visible');
  await click(p,'teach');await topic(p,'fit');
  assert.match(await p.locator('.cl-progress').innerText(),/2 \/ 5/);
  await click(p,'share');
  assert.equal(await p.locator('.cl-pop input').inputValue(),base+'?demo=1&learn=fit&lang=es');
  await p.keyboard.press('Escape');await p.waitForSelector('.cl-pop',{state:'detached'});
  await p.keyboard.press('Escape');await p.waitForSelector('#classroom',{state:'detached'});
  assert.ok(await p.locator('#view-learn').evaluate(el=>el===document.activeElement));
  await p.close();
}
async function longClass(){
  const p=await open(1024,768,'es','live',60);
  await p.waitForSelector('#cl-pair:enabled');
  await click(p,'pair');await click(p,'pen');await stroke(p,10,47,127,78);
  await p.waitForSelector('#cl-undo:enabled');
  const frame=await p.locator('.cl-readout').innerText();
  // Salto del reloj de pared. Comprueba el estado tras una inactividad larga
  // sin simular cada fotograma ni medir el consumo de una hora y media real.
  await p.clock.setFixedTime(new Date(Date.now()+95*60*1000));
  await p.waitForTimeout(1350);
  assert.equal(await p.locator('.cl-readout').innerText(),frame);
  assert.ok(await by(p,'undo').isEnabled());
  await click(p,'close');await p.waitForSelector('#classroom',{state:'detached'});
  await p.locator('#view-explorer').click();
  await p.locator('#tools-btn').click();
  await p.locator('#tools-q').fill('pizarra');
  await p.locator('#tools-body button').filter({hasText:'Pizarra interactiva'}).first().click();
  await p.waitForSelector('#classroom[open]');
  assert.ok(await by(p,'undo').isDisabled());
  await click(p,'close');await p.waitForSelector('#classroom',{state:'detached'});
  assert.equal(await p.locator('body.live').count(),0);
  await p.close();
  console.log('Salto de reloj de 95 min, nueva pizarra desde Herramientas y vuelta a Explorador');
}
async function student(){
  const p=await open(1200,850,'es','fit');
  await pressed(p,'practice');
  await click(p,'answer-0');assert.match(await p.locator('.cl-feedback').innerText(),/otra vez/);
  for(const n of [1,1,1,2,2]){
    await click(p,'answer-'+n);await p.waitForSelector('.cl-ok');
    await click(p,'next');
  }
  await topic(p,'build');
  await stroke(p,72,77,168,54);await pressed(p,'pick-B');
  await click(p,'pick-A');assert.match(await p.locator('.cl-feedback').innerText(),/No cabe/);
  await click(p,'pick-C');await click(p,'next');await p.waitForSelector('.cl-ok');
  await snap(p,'armado');
  await topic(p,'traffic');await by(p,'level').press('End');
  await click(p,'next');await p.waitForSelector('.cl-ok');
  await by(p,'rate').press('End');assert.match(await p.locator('.cl-readout').innerText(),/cabe/);
  await click(p,'next');assert.match(await p.locator('.cl-feedback').innerText(),/baja la tarifa/);
  for(const [name,seq] of [['nodes',[0,0]],['privacy',[0,1]]]){
    await topic(p,name);
    for(const n of seq){
      await click(p,'answer-'+n);await p.waitForSelector('.cl-ok');await click(p,'next');
    }
  }
  await click(p,'close');await p.waitForSelector('#classroom',{state:'detached'});
  assert.equal(new URL(p.url()).searchParams.has('learn'),false);
  await p.close();
  console.log('Práctica, reintento, arrastre, congestión, nodos y privacidad');
}
try{
  await presentation();await student();await longClass();
  for(const [w,h,lang] of [[320,568,'fr'],[390,844,'es'],[568,320,'es'],[760,960,'en'],[820,1180,'pt'],[1024,768,'fr'],[1440,900,'es'],[1920,1080,'es']]){
    const p=await open(w,h,lang,'live');
    await p.waitForSelector('#cl-pair:enabled');await click(p,'pair');await click(p,'digits');
    await fits(p,w+' live');await snap(p,w+'-mempool');
    await click(p,'plan');await click(p,'time-90');await fits(p,w+' plan');await click(p,'lesson-fit');
    await fits(p,w+' fit');await snap(p,w+'-fit');
    for(const name of ['build','traffic','nodes','privacy']){
      await topic(p,name);await fits(p,w+' '+name);
      if(w===390||w===1440)await snap(p,w+'-'+name);
    }
    await click(p,'practice');await fits(p,w+' practice');await click(p,'share');await fits(p,w+' qr');
    assert.equal(await p.locator('.cl-pop input').inputValue(),base+'?demo=1&learn=privacy&lang='+lang);
    await p.close();console.log(w,h,lang);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
