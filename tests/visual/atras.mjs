// NODE_PATH=$(npm root -g) node tests/visual/atras.mjs [carpeta] — servidor local en :3000.
// El botón Atrás del navegador (o del teléfono) deshace un paso: no saca de la app ni deja entradas muertas.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const base=process.env.BASE_URL||'http://localhost:3000', out=process.argv[2];
if(out)await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH}), errors=[];
async function open(path,view={width:390,height:844}){
  const p=await browser.newPage({viewport:view,locale:'es-ES',hasTouch:view.width<760,isMobile:view.width<760,reducedMotion:'reduce'});
  p.setDefaultTimeout(9000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>localStorage.setItem('lb.guide','1'));
  await p.goto(base+'/?demo=1&lang=es'+path);
  return p;
}
const state=p=>p.evaluate(()=>({live:document.body.classList.contains('live'),kiosk:document.body.classList.contains('kiosk'),
  play:document.querySelector('#play')?(document.querySelector('#play .pl-class')?'clase':'portada'):'',room:!!document.querySelector('#classroom')}));
const until=(p,want,what)=>p.waitForFunction(want=>{
  const s={live:document.body.classList.contains('live'),kiosk:document.body.classList.contains('kiosk'),
    play:document.querySelector('#play')?(document.querySelector('#play .pl-class')?'clase':'portada'):'',room:!!document.querySelector('#classroom')};
  return Object.entries(want).every(([k,v])=>s[k]===v);
},want).catch(async()=>assert.fail(what+': '+JSON.stringify(await state(p))+' '+p.url()));
const back=p=>p.evaluate(()=>history.back()), forward=p=>p.evaluate(()=>history.forward());

async function modes(view){
  const p=await open('',view);
  await p.waitForSelector('body.live #view-explorer');
  await p.click('#view-explorer');await until(p,{live:false},'abre el Explorador');
  await back(p);await until(p,{live:true},'Atrás vuelve a En vivo');
  assert.equal(new URL(p.url()).searchParams.has('view'),false);
  await forward(p);await until(p,{live:false},'Adelante, otra vez al Explorador');
  await p.click('#view-immersive');await until(p,{kiosk:true},'inmersivo');
  await back(p);await until(p,{kiosk:false,live:false},'Atrás sale del inmersivo al Explorador');
  await p.click('#view-immersive');await until(p,{kiosk:true},'inmersivo otra vez');
  await p.keyboard.press('Escape');await until(p,{kiosk:false,live:false},'Escape sale');
  await p.waitForFunction(()=>!history.state?.screen);
  await back(p);await until(p,{live:true},'sin pulsaciones muertas tras Escape');
  // Aprender: clase → portada → app, y se retoma donde se dejó.
  await p.click('#view-learn');await until(p,{play:'portada'},'Aprender');
  await p.locator('.pl-card').nth(3).click();await until(p,{play:'clase'},'clase');
  await p.locator('.pl-asks button').first().click();
  await p.click('.pl-next');await p.click('.pl-next');await p.click('.pl-next');
  const step=await p.innerText('.pl-when');
  await back(p);await until(p,{play:'portada'},'de la clase a la portada');
  assert.match(await p.locator('.pl-card').nth(3).innerText(),/sigue en el paso/);
  if(out)await p.screenshot({path:out+'/portada-'+view.width+'.png'});
  await p.locator('.pl-card').nth(3).click();await until(p,{play:'clase'},'retoma');
  assert.equal(await p.innerText('.pl-when'),step);
  await p.reload();await until(p,{play:'clase'},'recargar');assert.equal(await p.innerText('.pl-when'),step);
  await back(p);await until(p,{play:'portada'},'Atrás tras recargar');
  await back(p);await until(p,{play:'',live:true},'de la portada a la app');
  // El botón Salir desde dentro no deja entradas de la clase detrás.
  await p.click('#view-learn');await p.locator('.pl-card').first().click();await until(p,{play:'clase'},'otra clase');
  await p.click('.pl-exit');await until(p,{play:''},'Salir');
  await p.waitForFunction(()=>!new URL(location.href).searchParams.has('learn')&&!history.state?.play?.length);
  await p.waitForSelector('#note:visible');assert.match(await p.innerText('#note'),/Datos simulados/);
  // Talleres.
  await p.click('#view-learn');await p.locator('.pl-also button').click();await until(p,{room:true,play:''},'talleres');
  await back(p);await until(p,{room:false,live:true},'Atrás cierra los talleres');
  await p.click('#view-learn');await p.locator('.pl-also button').click();await until(p,{room:true,play:''},'talleres otra vez');
  await p.locator('#cl-close').click();await until(p,{room:false},'cerrar');await p.waitForFunction(()=>!history.state?.room);
  // Desde el Explorador, Aprender devuelve al Explorador.
  await p.click('#view-explorer');await until(p,{live:false},'Explorador');
  await p.click('#view-learn');await until(p,{play:'portada'},'Aprender desde el Explorador');
  await back(p);await until(p,{play:'',live:false},'vuelve al Explorador');
  await back(p);await until(p,{live:true},'y a En vivo');
  assert.ok(!/demo|learn/.test(await p.getAttribute('#demo-badge','href')));
  await p.close();console.log('Modos y clases '+view.width);
}
async function links(){
  // Un enlace directo a una clase: Atrás no la cierra a medias, y la portada queda a un botón.
  const p=await open('&learn=play-estafas#step-3');await until(p,{play:'clase'},'enlace directo');
  await p.locator('.pl-quiet').first().click();await until(p,{play:'portada'},'Clases');
  await p.locator('.pl-card').first().click();await until(p,{play:'clase'},'otra');
  await back(p);await until(p,{play:'portada'},'vuelve a la portada');
  await p.click('.pl-exit');await until(p,{play:'',live:true},'sale');
  assert.equal(new URL(p.url()).searchParams.has('learn'),false);
  await p.close();
  // Una tx abierta en el Explorador sigue cerrándose con Atrás sin cambiar de vista.
  const q=await open('&view=explorer',{width:1280,height:800});
  await q.waitForFunction(()=>window.__scene?.block?.ents?.length>9);
  const at=await q.evaluate(()=>{const s=window.__scene,e=s.block.ents.filter(e=>!e.coinbase).sort((a,b)=>b.vsize-a.vsize)[0],p=s.screenOf(e),r=s.cv.getBoundingClientRect();return {x:r.left+p.x+p.s/2,y:r.top+p.y+p.s/2};});
  await q.mouse.click(at.x,at.y);await q.waitForSelector('#txv:visible');
  await back(q);await q.waitForSelector('#txv',{state:'hidden'});await until(q,{live:false},'la vista no cambia');
  await q.close();console.log('Enlaces directos');
}
try{await Promise.all([modes({width:390,height:844}),modes({width:1280,height:800}),links()]);assert.deepEqual(errors,[]);}
finally{if(errors.length)console.error(errors);await browser.close();}
