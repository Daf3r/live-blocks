// Recorre las clases de 30 a 60 minutos de principio a fin, las juega y guarda una captura por paso.
// NODE_PATH=$(npm root -g) node tests/visual/clases.mjs /tmp/salida [clase] [movil|escritorio] [es|en]
import {createRequire} from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {lessons} from '../../src/play-lessons.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const [out='/tmp/clases',only='',where='',lang='es']=process.argv.slice(2);
const base=process.env.BASE||'http://127.0.0.1:3000';
fs.mkdirSync(out,{recursive:true});
const views={escritorio:{width:1440,height:900},movil:{width:390,height:844}};
const browser=await chromium.launch(),errors=[];
async function check(page,name){
  const bad=await page.evaluate(()=>{
    const d=document.querySelector('#play'),w=d.clientWidth,list=[];
    if(d.querySelector('.pl-main-area').scrollWidth>d.querySelector('.pl-main-area').clientWidth+1)list.push('desborda a lo ancho');
    for(const n of d.querySelectorAll('button,p,h2,canvas,input')){const r=n.getBoundingClientRect();if(r.width&&(r.left<-1||r.right>w+1))list.push('fuera: '+(n.textContent||n.tagName).slice(0,30));}
    for(const b of d.querySelectorAll('button')){const r=b.getBoundingClientRect();if(r.width&&r.height<(b.closest('.pl-bar')?24:44))list.push('bajo: '+b.textContent.slice(0,20)+' '+Math.round(r.height));if(b.scrollWidth>b.clientWidth+2)list.push('cortado: '+b.textContent.slice(0,30));}
    return list;
  });
  if(bad.length)errors.push(name+' → '+bad.join('; '));
}
async function play(page,kind,snap){
  const main=page.locator('#play .pl-main').first();
  const tools=page.locator('#play .pl-tools button'),next=page.locator('#play .pl-next'),line=()=>page.locator('#play .pl-side>.pl-line').innerText();
  if(kind==='meal'){await page.locator('#play input').nth(0).fill('3,5');await page.locator('#play input').nth(1).fill('9');await snap('escrito');}
  if(kind==='auction')while(!/Repetir|Start over/.test(await page.locator('#play .pl-tools').innerText())){await tools.first().click();if(/endidos|cuesta|old at|costs/.test(await line()))await snap('ronda');}
  if(kind==='melt'){await page.locator('#play input').fill('8');await snap('8');await page.locator('#play .pl-side>button').click();await snap('sueldo');}
  if(kind==='supply'){await page.locator('#play input').fill('4');await snap('4');}
  if(kind==='bet'){await page.locator('#play .pl-option').nth(1).click();await snap('apuesta');}
  if(kind==='isle'){const card=n=>page.locator('#play .pl-tide').nth(n).click();await card(0);await card(4);await snap('reto1');await next.click();await snap('reto2-inicio');await card(3);await card(5);await snap('reto2');await next.click();await card(2);await snap('reto3');}
  if(kind==='chain'){await main.click();await snap('vendida');await tools.nth(1).click();await tools.nth(1).click();await snap('nadie');await tools.first().click();await tools.nth(1).click();await tools.nth(1).click();await snap('bici');}
  if(kind==='gain'){await page.locator('#play input').fill('50');await snap('50');await page.locator('#play .pl-side>button').click();await page.locator('#play input').fill('100');await snap('100');}
  if(kind==='chest'){await main.click();await snap('abierto');await page.locator('#play .pl-option').nth(4).click();await snap('bitcoin');}
  if(kind==='market'){await tools.nth(1).click();await snap('concierto');}
  if(kind==='ride')for(const [k,plan] of [[0,1],[2,3]]){await tools.nth(k).click();await snap('sobre'+(k+1));await tools.nth(plan).click();await snap('techo');for(let i=0;i<4;i++)await main.click();await snap('final'+(k+1));await page.locator('#play .pl-main-area').evaluate(n=>n.scrollTo(0,1e5));await snap('sobres'+(k+1));if(!k)await tools.first().click();}
  if(kind==='years'){await tools.nth(3).click();await page.locator('#play canvas').hover();await snap('todo');await tools.nth(2).click();await page.locator('#play .pl-in').focus();await page.keyboard.press('ArrowLeft');await snap('ultimo');}
  if(kind==='news')for(let i=0;i<5;i++){await main.click();await snap('noticia'+(i+1));if(i<4)await next.click();}
  if(kind==='adopt'){await page.locator('#play .pl-option').nth(2).click();await snap('adoptado');}
  if(kind==='block'){await page.locator('#play .pl-chips button').nth(1).click();for(let i=0;i<4;i++)if(!/Repetir|Repeat/.test(await main.innerText()))await main.click();await snap('atasco');}
  if(kind==='live'){await main.click();await snap('comparado');}
  if(kind==='choice'){await page.locator('#play .pl-option').nth(1).click();await snap('elegida');const twist=page.locator('#play .pl-twist button');if(await twist.count()){await twist.click();await snap('imprevisto');}}
  if(kind==='cases')for(let i=0;i<9;i++){await main.click();await snap('caso'+(i+1));const [a,b]=(await page.locator('#play .pl-label').first().innerText()).match(/\d+/g);if(a===b)break;await page.keyboard.press('ArrowRight');}
  if(kind==='spot')for(let i=0;;i++){await page.locator('#play .pl-bubble').nth(1).click();await main.click();await snap('mensaje'+(i+1));const [a,b]=(await page.locator('#play .pl-label').first().innerText()).match(/\d+/g);if(a===b)break;await next.click();}
  if(kind==='forge'){for(const k of [1,5,9])await page.locator('#play .pl-chips button').nth(k).click();await main.click();await snap('senales');}
  if(kind==='close'){await page.locator('#play .pl-again button').first().click();await snap('otra-vez');await page.locator('#play .pl-main-area').evaluate(n=>n.scrollTo(0,1e5));await snap('abajo');}
}
try{
  await Promise.all(Object.entries(views).filter(([n])=>!where||where===n).map(async([view,viewport])=>{
    const page=await browser.newPage({viewport,locale:lang==='es'?'es-ES':'en-US',reducedMotion:'reduce',hasTouch:view==='movil'});
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>{errors.push(view+' error '+e.message);console.log(e.message);});
    page.on('console',e=>{if(e.type()==='error')errors.push(view+' consola '+e.text());});
    await page.goto(`${base}/?demo=1&lang=${lang}&learn=play`);
    await page.locator('#play .pl-card').first().waitFor();
    await check(page,view+' portada');await page.screenshot({path:`${out}/${view}-portada.png`});
    for(const [k,l] of lessons.entries()){
      if(only&&only!==l.id)continue;
      await page.locator('#play .pl-card').nth(k).click();
      await page.locator('#play .pl-asks').waitFor();await check(page,`${view} ${l.id} pregunta`);await page.screenshot({path:`${out}/${view}-${l.id}-0-pregunta.png`});
      await page.locator('#play .pl-asks button').first().click();
      for(const [i,s] of l.steps.entries()){
        let n=0;
        const snap=async tag=>{await check(page,`${view} ${l.id} ${i+1} ${tag}`);await page.screenshot({path:`${out}/${view}-${l.id}-${i+1}-${n++}-${tag}.png`});};
        assert.equal(new URL(page.url()).searchParams.get('learn'),'play-'+l.id);
        if(['live','adopt'].includes(s.kind))await page.locator('#play .pl-stage canvas').waitFor({timeout:30000});   // en la demo, un bloque sellándose tarda
        await snap('inicio');
        await play(page,s.kind,snap);
        for(let b=1;b<(s.beats?.length||1);b++){await page.keyboard.press('ArrowRight');await snap('parte'+(b+1));}
        await page.locator('#play .pl-next').click();
      }
      await page.locator('#play .pl-card').first().waitFor();                                 // al terminar vuelve a la portada
    }
    await page.keyboard.press('Escape');await page.locator('#play').waitFor({state:'detached'});
    assert.ok(!page.url().includes('learn='));
    await page.close();
  }));
}finally{await browser.close();}
if(errors.length){console.log([...new Set(errors)].join('\n'));process.exitCode=1;}else console.log('Clases: sin errores ni desbordes.');
