// Playwright desde la raíz con el servidor estático en localhost:3000.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {lessons} from '../../src/class-curriculum.js';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const dir=process.argv[2];
if(dir)await mkdir(dir,{recursive:true});
const browser=process.env.BROWSER==='webkit'?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const errors=[];
async function run(width,height,lang){
  const p=await browser.newPage({viewport:{width,height},locale:lang,isMobile:width<760,hasTouch:width<760,reducedMotion:'reduce'});
  const key=id=>p.locator('#cl-'+id);
  const click=id=>key(id).click();
  const snap=async name=>{
    await p.waitForTimeout(100);
    if(dir)await p.screenshot({path:dir+'/'+name+width+'.png'});
    const wide=await p.evaluate(()=>[...document.querySelectorAll('.cl-pop,.cl-pop button,.cl-filters,.cl-catalog,.cl-script,.cl-find')]
      .filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+2).map(n=>[n.id||n.className,n.scrollWidth,n.clientWidth]));
    assert.deepEqual(wide,[],name+width+' '+JSON.stringify(wide));
  };
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  p.setDefaultTimeout(7000);
  if(lang==='fr')await p.addInitScript(()=>localStorage.setItem('lb.theme','light'));
  try{
    await p.goto('http://localhost:3000/?demo=1&learn=center&lang='+lang);
    await key('featured').waitFor();await snap('centro');
    await click('home-teachers');await key('find').waitFor();await snap('talleres');
    assert.equal(await p.locator('.cl-catalog button').count(),lessons.length);
    assert.equal(await key('find').evaluate(n=>document.activeElement===n),false);
    if(width<=960){
      await click('class-tools');
      assert.ok(await key('free-board').evaluate(n=>document.activeElement===n));
      assert.ok((await key('return').boundingBox()).y>=0);
    }
    await click('minutes-60');await click('script-1');
    await key('find').fill('mineria');
    assert.equal(await p.locator('.cl-catalog button').count(),1);
    await key('find').press('Enter');await p.locator('.cl-work-board').waitFor();
    assert.equal(await key('title').evaluate(n=>n.closest('[lang]').lang),'en');
    await snap('mineria');await click('back-guide');
    assert.equal(await key('minutes-60').getAttribute('aria-pressed'),'true');
    await click('work-next');await click('work-next');await snap('guion');
    await p.keyboard.press('Escape');await click('topic');await key('find').waitFor();
    assert.equal(await key('find').inputValue(),'mineria');
    await click('work-mining');await click('back-guide');assert.match(await p.locator('.cl-script .cl-state').innerText(),/3 \/ 7/);
    await click('work-index');await key('find').fill('zzque');
    await p.locator('.cl-library .cl-note:visible').waitFor();
    await click('clear-find');await click('script-0');
    await click('work-lightning');await click('topic');
    assert.equal(await key('work-lightning').evaluate(n=>document.activeElement===n),true);
    await click('return');await click('featured');await snap('pizarra');await click('back-guide');await click('work-next');await click('work-next');await snap('mempool');
    await click('run');await click('back-guide');
    assert.match(await p.locator('.cl-script .cl-state').innerText(),/3 \/ 7/);
    await click('minutes-30');assert.match(await p.locator('.cl-script .cl-state').innerText(),/3 \/ 5/);
    await click('work-index');await click('return');await click('home-self');await click('close');
    await p.waitForSelector('#classroom',{state:'detached'});
    if(width===390){
      await p.locator('#view-learn').click();await key('featured').waitFor();
      await click('featured');await click('topic');await click('return');
      await p.keyboard.press('Escape');await p.waitForSelector('#classroom',{state:'detached'});
      assert.ok(await p.locator('#view-learn').evaluate(n=>n===document.activeElement));
    }
    console.log(lang,width,'OK');
  }finally{await p.close()}
}
try{
  for(const v of [[390,844,'es'],[1440,900,'es'],[320,568,'en'],[820,1180,'fr'],[1024,768,'pt'],[1920,1080,'es']])await run(...v);
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
