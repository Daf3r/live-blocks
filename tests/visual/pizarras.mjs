// Con servidor local en :3000. El directorio opcional guarda cada escena.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {lessons} from '../../src/class-curriculum.js';
import {lessonPlan,classPage} from '../../src/class-plan.js';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const browser=process.env.BROWSER==='webkit'?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const dir=process.argv[2], base='http://localhost:3000/', errors=[];
if(dir)await mkdir(dir,{recursive:true});
async function run(width,height,lang){
  const mobile=width<760;
  const p=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,locale:lang?'en':'es',reducedMotion:'reduce'});
  p.setDefaultTimeout(7000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  p.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('blob:'))errors.push(r.url());});
  const key=id=>p.locator('#cl-'+id);
  const click=id=>key(id).click();
  const feedback=p.locator('.cl-feedback');
  async function check(name,save=false){
    const issues=await p.evaluate(()=>{
      const nodes=document.querySelectorAll('#classroom,.cl-work-board,.cl-head,.cl-bottom,.cl-actions,.cl-actions button,.cl-captions,.cl-question,.cl-feedback,.cl-exercise,.cl-rack,.cl-rack button');
      const clipped=[...document.querySelectorAll('.cl-exercise,.cl-rack,.cl-rack button')].filter(n=>n.clientHeight&&n.scrollHeight>n.clientHeight+2);
      if(clipped.length)return clipped.map(n=>[n.className,n.clientHeight,n.scrollHeight]);
      const wide=[...nodes].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.id||n.className);
      const buttons=[...document.querySelectorAll('.cl-actions button:not([hidden])')];
      for(const b of buttons){
        const r=b.getBoundingClientRect();
        if(!r.width||r.left<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)wide.push([b.id,r.x,r.bottom]);
      }
      const canvas=document.querySelector('.cl-surface canvas[role=img]');
      if(!canvas.getAttribute('aria-label')||canvas.closest('.cl-surface').getBoundingClientRect().height<100)wide.push('canvas');
      return wide;
    });
    assert.deepEqual(issues,[],name+' '+JSON.stringify(issues));
    if(dir&&save)await p.screenshot({path:dir+'/'+width+'-'+name+'.png'});
  }
  try{
    await p.goto(base+'?demo=1&learn=center&lang='+(lang?'en':'es'));
    await key('step-1').waitFor();
    const open=async id=>{
      if(mobile)await click('topic');
      await click('topic-'+id);
      assert.equal(await p.locator('.cl-pop[open]').count(),0);
    };
    // Usar los controles del DOM para recorrer todas las combinaciones sin esperar
    // dos fotogramas de Playwright por pulsación. Las actividades usan clic real.
    const press=id=>key(id).evaluate(b=>{
      if(!b.getClientRects().length||b.disabled)throw Error('Oculto '+b.id);
      b.click();
    });
    for(const lesson of lessons){
      await open(lesson.id);
      const plan=lessonPlan(lesson.id,60),work={lesson,lang,minutes:60};
      assert.equal(await p.locator('.cl-steps button').count(),plan.length);
      for(const [i,entry] of plan.entries()){
        const name=lesson.id+'-'+entry.key;
        const page=classPage(work,{i,trial:0,numbers:false},1);
        await press('teach');
        assert.equal(await key('title').textContent(),page.question);
        if(page.diagram){
          assert.equal(await feedback.textContent(),page.ask);
          assert.ok((await p.locator('.cl-surface canvas[role=img]').getAttribute('aria-label')).includes(page.captions[2]));
        }
        await check(name,true);
        for(let n=0;n<page.attempts;n++){
          await press('next');
          if(page.diagram==='nodeCheck'&&n===0){
            const middle=classPage(work,{i,trial:1});
            assert.equal(await feedback.textContent(),middle.middle);
            assert.ok((await key('next').textContent()).includes(middle.action));
          }
        }
        assert.equal(await feedback.textContent(),page.result);
        await check(name+'-revealed');
        await press('practice');
        if(page.round){
          assert.equal(await p.locator('.cl-rack button:enabled').count(),4);
          const pictures=await p.locator('.cl-rack canvas[aria-hidden=true]').evaluateAll(
            list=>list.map(el=>el.parentElement.dataset.art));
          assert.deepEqual(pictures,page.round.pictures.map(item=>item.kind||item));
          assert.equal(pictures.length,4);
          if(page.round.prior)assert.match(await p.locator('.cl-exercise>span').textContent(),/^(Antes|Before) /);
          await press('next');
          assert.equal(await feedback.textContent(),page.hint);
          for(const idx of page.round.solutions.at(-1))await press('piece-'+idx);
          assert.equal(await p.locator('.cl-rack [aria-pressed=true]').count(),page.round.solutions.at(-1).length);
          await press('next');
          assert.equal(await feedback.textContent(),page.result);
          if(page.reflect)assert.equal(await p.locator('.cl-reflect').textContent(),page.reflect);
          await check(name+'-solved');
          if(i<page.count-1)await press('next');
          continue;
        }
        if(!page.custom&&!page.direct)for(let n=0;n<page.attempts;n++)await press('next');
        const task=page.challenge?page.question:page.ask;
        assert.equal(await key('title').textContent(),task);
        assert.equal(await feedback.textContent(),lang?'Choose one of the two answers.':'Elige una de las dos respuestas.');
        await check(name+'-practice');
        // Elegir a los protagonistas de la compra y los equipos directamente en la pizarra.
        const respond=async n=>{
          if(!['purchase','nodeCheck','mineCheck'].includes(page.diagram))return press('answer-'+n);
          const ink=p.locator('.cl-surface canvas:last-child'),box=await ink.boundingBox();
          const position={x:box.width*(n ? .87 : .13),y:box.height*.45};
          if(mobile)await ink.tap({position});else await ink.click({position});
        };
        await respond(1-page.correct);
        assert.equal(await key('title').textContent(),task);
        assert.ok((await feedback.textContent()).includes(page.hint));
        await respond(page.correct);
        assert.equal(await feedback.textContent(),page.result);
        await check(name+'-solved');
        if(page.followUp){
          const team=classPage(work,{i,trial:0,team:true});
          await press('next');
          assert.equal(await key('title').textContent(),team.question);
          await check(name+'-team',true);
          if(team.lists){
            for(const n of [7,8,9])await click('token-A'+n);
            assert.equal(await p.locator('.cl-lists button[aria-pressed=true]').count(),3);
            await click('teach');
            assert.equal(await p.locator('.cl-lists button[aria-pressed=true]').count(),0);
            await click('practice');
            assert.equal(await p.locator('.cl-lists button[aria-pressed=true]').count(),3);
          }
          await press('why');
          assert.equal(await feedback.textContent(),team.hint);
          await press('next');
          assert.equal(await feedback.textContent(),team.result);
          await press('teach');
          assert.equal(await feedback.textContent(),team.ask);
          await press('next');
          await check(name+'-compare');
          if(team.lists)assert.equal(await p.locator('.cl-lists button.cl-unique').count(),2);
          assert.equal(await feedback.textContent(),team.result);
          await press('prev');
          assert.equal(await key('title').textContent(),page.question);
          await press('next');
          assert.equal(await feedback.textContent(),team.result);
          await press('practice');
        }
        if(i<page.count-1)await press('next');
      }
      for(const field of ['demonstrate','extend']){
        await click('step-'+(plan.findIndex(p=>p.field===field)+1));
        await click('activity');
        if(await p.locator('.cl-pop[open]').count())await click('return');
        else await click('lab');
        await p.locator('.cl-work-board').waitFor();
        assert.ok(await feedback.evaluate(n=>n.classList.contains('cl-ok')));
      }
      console.log(width,lesson.id,plan.length,'OK');
    }
    await click('step-2');await click('teach');
    await click('why');await key('side-guide').waitFor();await click('work-board');
    await click('tools');
    const ink=p.locator('.cl-surface canvas:last-child');
    await ink.click();
    assert.ok(await key('undo').isEnabled());
    await click('practice');await click('step-3');await open('mempool');await open('lightning');
    assert.equal(await key('step-3').getAttribute('aria-current'),'step');
    await click('step-2');await click('teach');await click('tools');
    assert.ok(await key('undo').isEnabled());
    await click('options');await click('share');
    const url=await p.locator('.cl-pop input').inputValue();
    assert.equal(url,base+'?demo=1&learn=work-lightning&lang='+(lang?'en':'es')+'#practice-60-example');
    await p.locator('.cl-qr').waitFor();
    await p.goto(url);
    await p.locator('.cl-work-board').waitFor();
    assert.equal(await key('practice').getAttribute('aria-pressed'),'true');
    assert.match(await p.locator('.cl-progress').textContent(),/2 \/ 21/);
    assert.equal(new URL(p.url()).hash,'');
    await click('teach');await click('tools');
    assert.ok(await key('undo').isDisabled());
    await click('step-21');await click('next');await click('next');
    assert.equal(await key('topic-bitcoin').getAttribute('aria-current'),'page');
  }finally{await p.close();}
}
try{
  for(const v of [[1366,768,0],[390,844,1]])await run(...v);
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
