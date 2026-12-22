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
  if(kind==='auction')while(!/Repetir|Start over/.test(await page.locator('#play .pl-tools').innerText())){await page.locator('#play .pl-tools button').first().click();if(/vendidos|cuesta|se llevan|loaves sold|costs|take all/.test(await page.locator('#play .pl-side>.pl-line').innerText()))await snap('ronda');}
  if(kind==='melt'){await page.locator('#play input').fill('8');await snap('8');}
  if(kind==='supply'){await page.locator('#play input').fill('4');await snap('4');}
  if(kind==='ride'){await page.locator('#play .pl-tools button').nth(2).click();await snap('techo');for(let i=0;i<4;i++)await main.click();await snap('final');}
  if(kind==='years'){await page.locator('#play .pl-tools button').nth(2).click();await page.locator('#play canvas').hover();await snap('todo');}
  if(kind==='block'){await page.locator('#play .pl-chips button').nth(1).click();for(let i=0;i<4;i++)if(!/Repetir|Repeat/.test(await main.innerText()))await main.click();await snap('atasco');}
  if(kind==='live'){await main.click();await snap('comparado');}
  if(kind==='choice'){await page.locator('#play .pl-option').nth(1).click();await snap('elegida');}
  if(kind==='cases'){for(let i=0;i<9;i++){await main.click();if(!i)await snap('respuesta');const before=await page.locator('#play .pl-label').innerText();if(before.match(/\d+/g)[0]===before.match(/\d+/g)[1])break;await page.keyboard.press('ArrowRight');}}
  if(kind==='spot'){for(let i=0;i<5;i++){await page.locator('#play .pl-bubble').nth(1).click();await main.click();await snap('mensaje'+(i+1));if(i<4)await page.locator('#play .pl-next').click();}}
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
      for(const [i,s] of l.steps.entries()){
        let n=0;
        const snap=async tag=>{await check(page,`${view} ${l.id} ${i+1} ${tag}`);await page.screenshot({path:`${out}/${view}-${l.id}-${i+1}-${n++}-${tag}.png`});};
        assert.equal(new URL(page.url()).searchParams.get('learn'),'play-'+l.id);
        if(s.kind==='live')await page.locator('#play canvas').waitFor();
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
