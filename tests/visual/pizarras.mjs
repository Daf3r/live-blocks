// Con servidor local en :3000. El directorio opcional guarda cada escena.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {lessons} from '../../src/class-curriculum.js';
import {paths,workshopPage} from '../../src/class-workshops.js';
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
      const nodes=document.querySelectorAll('#classroom,.cl-work-board,.cl-head,.cl-bottom,.cl-actions,.cl-actions button,.cl-captions,.cl-question,.cl-feedback');
      const wide=[...nodes].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.id||n.className);
      const buttons=[...document.querySelectorAll('.cl-actions button:not([hidden])')];
      for(const b of buttons){
        const r=b.getBoundingClientRect();
        if(!r.width||r.left<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)wide.push([b.id,r.x,r.bottom]);
      }
      const canvas=document.querySelector('.cl-surface canvas[role=img]');
      if(!canvas.getAttribute('aria-label')||canvas.getBoundingClientRect().height<100)wide.push('canvas');
      return wide;
    });
    assert.deepEqual(issues,[],name+' '+JSON.stringify(issues));
    if(dir&&save)await p.screenshot({path:dir+'/'+width+'-'+name+'.png'});
  }
  try{
    await p.goto(base+'?demo=1&learn=guide&lang='+(lang?'en':'es'));
    for(const lesson of lessons){
      await click('work-'+lesson.id);
      await click('teach');
      await click('explore');
      assert.equal(await p.locator('button[id^="cl-scene-"]').count(),paths[lesson.id].length);
      for(const activity of [lesson.activity,lesson.second])assert.ok((await key('work-lab-'+activity).innerText()).length>2);
      await click('scene-0');
      for(const [i,name] of paths[lesson.id].entries()){
        const page=workshopPage({lesson,lang},{i,trial:0,numbers:false},1);
        await click('teach');
        assert.equal(await key('title').innerText(),page.question);
        await check(name,true);
        for(let n=0;n<page.attempts;n++)await click('next');
        assert.equal(await feedback.textContent(),page.result);
        await check(name+'-revealed');
        await click('practice');
        for(let n=0;!page.custom&&n<page.attempts;n++)await click('next');
        assert.equal(await feedback.textContent(),page.ask);
        await check(name+'-practice');
        await click('answer-'+(1-page.correct));
        assert.ok((await feedback.textContent()).includes(page.hint));
        await click('answer-'+page.correct);
        assert.equal(await feedback.textContent(),page.result);
        await check(name+'-solved');
        if(i<page.count-1)await click('next');
      }
      // La actividad puede ocupar la pizarra completa o abrirse encima.
      await click('next');
      if(await p.locator('.cl-pop[open]').count())await click('return');
      else await click('lab');
      await p.locator('.cl-work-board').waitFor();
      assert.ok(await feedback.evaluate(n=>n.classList.contains('cl-ok')));
      await click('topic');
      assert.ok(await key('work-'+lesson.id).evaluate(n=>n.classList.contains('cl-continue')));
      console.log(width,lesson.id,'OK');
    }
    await click('work-lightning');
    await click('explore');await click('scene-1');await click('teach');
    await click('why');await p.locator('.cl-help').waitFor();await click('return');
    await click('tools');
    const ink=p.locator('.cl-surface canvas:last-child');
    await ink.click();
    assert.ok(await key('undo').isEnabled());
    await click('back-guide');await click('work-board');await click('tools');
    assert.ok(await key('undo').isEnabled());
    await click('options');await click('share');
    const url=await p.locator('.cl-pop input').inputValue();
    assert.equal(url,base+'?demo=1&learn=work-lightning&lang='+(lang?'en':'es')+'#practice-2');
    await p.locator('.cl-qr').waitFor();
    await p.goto(url);
    await p.locator('.cl-work-board').waitFor();
    assert.equal(await key('practice').getAttribute('aria-pressed'),'true');
    assert.match(await p.locator('.cl-progress').textContent(),/2 \/ 3/);
    assert.equal(new URL(p.url()).hash,'');
    await click('teach');await click('tools');
    assert.ok(await key('undo').isDisabled());
    await click('back-guide');
    for(let i=0;i<6;i++)await click('work-next');
    await click('work-lightning');
    assert.match(await p.locator('.cl-progress').textContent(),/1 \/ 3/);
  }finally{await p.close();}
}
try{
  for(const v of [[1366,768,0],[390,844,1]])await run(...v);
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
