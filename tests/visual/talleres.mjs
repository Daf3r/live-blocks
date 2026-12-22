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
    const wide=await p.evaluate(()=>[...document.querySelectorAll('.cl-pop,.cl-pop button,.cl-filters,.cl-catalog,.cl-side-guide,.cl-find,.cl-head,.cl-work-board,.cl-bottom,.cl-slide,.cl-steps,.cl-actions')]
      .filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+2).map(n=>[n.id||n.className,n.scrollWidth,n.clientWidth]));
    assert.deepEqual(wide,[],name+width+' '+JSON.stringify(wide));
  };
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  p.setDefaultTimeout(7000);
  if(lang==='fr')await p.addInitScript(()=>localStorage.setItem('lb.theme','light'));
  try{
    await p.goto('http://localhost:3000/?demo=1&learn=center&lang='+lang);
    await key('step-20').waitFor();await snap('centro');
    assert.equal(await key('title').textContent(),lessons[0].question[lang==='en'?1:0]);
    assert.equal(await p.locator('.cl-pop[open]').count(),0);
    const catalog=async()=>{await click('options');await click('catalog');await key('find').waitFor();};
    await catalog();await snap('talleres');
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
    await key('find').press('Enter');await key('topic-mining').waitFor();
    assert.equal(await key('title').evaluate(n=>n.closest('[lang]').lang),'en');
    await snap('mineria');await click('why');
    assert.equal(await key('length-60').getAttribute('aria-pressed'),'true');
    await click('phase-demonstrate');
    assert.equal(await key('step-7').getAttribute('aria-current'),'step');
    if(width<=960)await click('why');
    await snap('guion');
    await p.keyboard.press('Escape');await catalog();
    assert.equal(await key('find').inputValue(),'mineria');
    assert.ok(await key('work-mining').evaluate(n=>n.classList.contains('cl-continue')));
    await key('find').fill('zzque');await p.locator('.cl-library .cl-note:visible').waitFor();
    await click('clear-find');await click('script-0');await click('work-lightning');
    await catalog();
    assert.ok(await key('work-lightning').evaluate(n=>document.activeElement===n));
    await click('return');await click('options');await click('open-center');await click('featured');await snap('pizarra');
    await click('step-7');await click('activity');await click('back-guide');
    assert.equal(await key('step-7').getAttribute('aria-current'),'step');
    await click('length-30');assert.equal(await p.locator('.cl-steps button').count(),14);
    await click('length-45');assert.equal(await p.locator('.cl-steps button').count(),17);
    await click('length-60');await click('phase-discuss');
    if(width>960)await click('work-board');
    await click('practice');await snap('mempool');
    await click('why');
    assert.ok((await key('feedback').textContent()).length>12);
    await click('teach');await click('why');await click('length-30');
    assert.equal(await key('step-13').getAttribute('aria-current'),'step');
    await click('work-board');
    await click('close');
    await p.waitForSelector('#classroom',{state:'detached'});
    if(width===390){
      await p.locator('#view-learn').click();await p.locator('#play .pl-also button').click();await key('step-13').waitFor();
      assert.equal(await key('step-13').getAttribute('aria-current'),'step');
      await click('topic');await p.keyboard.press('Escape');
      await p.keyboard.press('Escape');await p.waitForSelector('#classroom',{state:'detached'});
      assert.ok(await p.locator('#view-learn').evaluate(n=>n===document.activeElement));
    }
    if([320,390,1440].includes(width)){
      const select=idx=>width<=390?key('piece-'+idx).tap():p.keyboard.press(String(idx+1));
      await p.goto('http://localhost:3000/?demo=1&learn=work-bitcoin&lang=es#practice-30-try');
      await key('piece-0').waitFor();
      assert.equal(await key('title').textContent(),'¿Con qué puede pagar Ana?');
      const tally=p.locator('.cl-tally strong');
      assert.deepEqual(await tally.allTextContents(),['Elige 2 opciones','0 de 2']);
      assert.equal(await p.locator('.cl-rack [aria-pressed=true],.cl-rack :focus').count(),0);
      const allVisible=()=>p.evaluate(()=>{
        const slide=document.querySelector('.cl-slide').getBoundingClientRect();
        return Array.from(document.querySelectorAll('.cl-rack button')).every(button=>{
          const b=button.getBoundingClientRect();
          return b.height>=42&&b.top>=slide.top-1&&b.bottom<=slide.bottom+1;
        });
      });
      assert.ok(await allVisible(),'Se ven las cuatro opciones al entrar en el paso 3');
      await snap('pagar');
      await select(0);await click('next');
      assert.match(await key('feedback').textContent(),/libro es algo que se compra.*quitarlo/);
      assert.equal(await key('piece-0').locator('small').textContent(),'Marcada');
      assert.ok(await allVisible(),'La pista deja a la vista las cuatro tarjetas');
      await snap('pista-libro');
      await select(0);await select(1);
      assert.equal(await tally.last().textContent(),'1 de 2');
      assert.match(await key('feedback').textContent(),/Elige una más/);
      await click('next');
      assert.match(await key('feedback').textContent(),/Vas bien/);
      await select(3);
      assert.equal(await tally.last().textContent(),'2 de 2');
      assert.equal(await key('piece-1').locator('small').textContent(),'Marcada');
      await click('next');
      assert.equal(await key('piece-1').locator('small').textContent(),'✓');
      assert.match(await key('feedback').textContent(),/bitcoin o con dólares/);
      await snap('compra-resuelta');
      await click('teach');
      assert.equal(await tally.last().textContent(),'0 de 2');
      await click('next');
      assert.match(await key('feedback').textContent(),/bitcoin o con dólares/);

      // El paso del nodo abre la simulación de red y conserva el estado
      // de la explicación mientras el profesor consulta los dibujos.
      await click('step-5');await click('next');
      assert.match(await key('feedback').textContent(),/recibió P/);
      await snap('enviado');
      await click('why');
      const legend=key('side-guide').locator('details:has(.cl-guide-terms)');
      await legend.locator('summary').click();
      await legend.locator('canvas').first().waitFor();
      assert.equal(await legend.locator('canvas').count(),6);
      assert.match(await legend.locator('a').getAttribute('href'),/dibujos-es[.]pdf$/);
      await snap('dibujos');
      await click('work-board');await click('next');
      assert.match(await key('feedback').textContent(),/mempool/);
      await snap('revisado');
      await click('practice');await click('teach');
      await click('activity');
      const graph=p.locator('.cl-graph');
      await graph.waitFor();
      const layer=await graph.locator('canvas:visible').boundingBox();
      const wires=await graph.locator('svg:visible').boundingBox();
      for(const k in layer)assert.ok(Math.abs(wires[k]-layer[k])<1,'Alineación de la red '+k);
      await click('action-1');await click('action-0');
      await snap('nodos');
      await click('return-guide');await key('side-guide').waitFor();
      assert.equal(await key('teach').getAttribute('aria-pressed'),'true');
      assert.equal(await key('step-5').getAttribute('aria-current'),'step');
      assert.match(await key('feedback').textContent(),/mempool/);
      // Cantidades, conversión y pago. Probar ratón/teclado y tacto, con dos
      // combinaciones exactas y una corrección sin salir de la actividad.
      await click('work-board');await click('step-8');await click('practice');
      await key('piece-0').waitFor();
      assert.ok(await allVisible(),'Se puede ordenar sin desplazar la pizarra');
      const ordered=()=>p.locator('.cl-meter i[data-piece]').allTextContents();
      for(const i of [2,1,0,0,3,0])await select(i);
      const sequence=['1 sat','1.000 sats','100.000 sats','1 BTC'];
      assert.deepEqual(await ordered(),sequence);
      assert.ok((await p.locator('.cl-tally[role=status] .sr').textContent()).includes(sequence.join(', ')));
      await snap('orden');
      await click('next');await click('next');
      const operation=p.locator('.cl-conversion');
      assert.equal(await operation.locator('b').last().textContent(),'? BTC');
      await click('answer-0');
      assert.equal(await operation.locator('b').last().textContent(),'? BTC');
      await click('answer-1');
      assert.equal(await operation.locator('b').last().textContent(),'0,001 BTC');
      assert.equal(await operation.locator('.cl-places').textContent(),'0,00100000BTC');
      assert.equal(await operation.locator('.cl-trailing').count(),5);
      assert.match(await p.locator('.cl-surface canvas[role=img]').getAttribute('aria-label'),/0,01 BTC = 1\.000\.000 sats/);
      await snap('conversion');
      await click('next');
      assert.ok(await operation.isHidden());
      assert.ok(await allVisible(),'Se ven los cuatro grupos de monedas');
      await select(3);
      assert.equal(await tally.last().textContent(),'Faltan 300 sats');
      const ratio=await p.locator('.cl-meter').evaluate(m=>m.firstChild.getBoundingClientRect().width/m.getBoundingClientRect().width);
      assert.ok(Math.abs(ratio-.7)<.012,'700 sats ocupan el 70 % del precio');
      await select(2);
      assert.equal(await tally.last().textContent(),'Sobran 200 sats');
      await select(2);await select(1);
      assert.equal(await tally.last().textContent(),'Pago exacto');
      await snap('libro');
      // Evaluar no altera la selección del libro ni muestra explicaciones por adelantado.
      await key('evaluate').press('Enter');
      const dialog=p.locator('.cl-review[open]'),answers=dialog.locator('li p');
      await dialog.waitFor();
      assert.equal(await dialog.locator('li').count(),3);
      assert.equal(await answers.count(),0);
      assert.match(await dialog.innerText(),/125\.000/);
      await snap('evaluar');
      for(let n=1;n<=3;n++){
        await dialog.locator('.cl-review-actions button:last-child').click();
        assert.equal(await answers.count(),n);
      }
      await dialog.locator('select').selectOption('fees');
      assert.equal(await answers.count(),0);
      await p.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.equal(await tally.last().textContent(),'Pago exacto');
      await click('next');await click('rewind');
      for(const i of [0,1,2])await select(i);
      await click('next');
      assert.equal(await key('comparison').textContent(),'200 + 300 + 500 = 1.000 sats');
      await click('next');
      assert.doesNotMatch(await tally.last().textContent(),/1\.200/);
      await select(2);await select(3);await click('next');
      assert.match(await key('feedback').textContent(),/1\.200/);
      await p.goto('http://localhost:3000/?demo=1&learn=work-mempool&lang=es#practice-30-build');
      await key('piece-0').waitFor();
      assert.equal(await key('practice').getAttribute('aria-pressed'),'true');
      await select(0);await select(1);await click('next');
      assert.match(await key('feedback').textContent(),/espacio/);
      await select(1);await select(2);
      assert.equal(await p.locator('.cl-meter i[data-piece=A]').count(),3);
      await click('teach');
      assert.equal(await p.locator('.cl-rack [aria-pressed=true]').count(),0);
      await click('practice');await click('next');
      assert.match(await key('feedback').textContent(),/9 sats/);
      await click('next');await select(1);
      assert.match(await p.locator('.cl-exercise>span').textContent(),/Antes · A [+] C.*Ahora · B/);
      await snap('comparar');
      await select(2);await click('next');
      assert.match(await p.locator('.cl-reflect').textContent(),/empatan/);
      await snap('debate');
      await click('rewind');assert.equal(await p.locator('.cl-rack [aria-pressed=true]').count(),0);
      if(width===390){
        await p.setViewportSize({width:844,height:390});
        await snap('horizontal');
        const steps=await p.locator('.cl-step-track').boundingBox(),title=await key('title').boundingBox();
        assert.ok(steps.y+steps.height<=title.y+1);
      }
    }
    if([320,390,1440].includes(width)){
      const go=path=>p.goto('http://localhost:3000/?demo=1&lang=es&learn=work-'+path);
      await go('lightning#practice-30-pair');
      const state=()=>p.locator('.cl-path').getAttribute('data-state');
      assert.equal(await state(),'pending');
      await click('answer-0');
      assert.equal(await state(),'failed');
      await p.locator('.cl-path button').click();
      assert.equal(await state(),'pending');
      await click('answer-1');
      assert.equal(await state(),'paid');
      await go('lightning#practice-30-pair-retry');
      await p.waitForFunction(()=>!location.hash);
      assert.equal(await state(),'pending');
      await click('answer-1');
      assert.equal(await state(),'paid');
      // Se fija la pareja del alumno. Su elección no pasa a la sala ni al profesor.
      await go('mempool#practice-30-demonstrate');
      await click('activity');
      await key('predict:enabled').waitFor({timeout:12000});
      const option=await key('answer-0').boundingBox();
      assert.ok(option.y+option.height<=height+1);
      await click('predict');
      assert.equal(await key('ask-group').count(),0);
      await click('predict-1');await click('return');await click('predict');
      assert.equal(await key('predict-1').getAttribute('aria-pressed'),'true');
      await snap('prediccion');
      await click('return');await click('teach');await click('predict');
      await key('ask-group').waitFor();
      assert.equal(await key('predict-1').getAttribute('aria-pressed'),'false');
      await click('return');await click('practice');await click('hold');await click('predict');
      assert.equal(await key('predict-1').getAttribute('aria-pressed'),'false');
    }
    console.log(lang,width,'OK');
  }finally{await p.close()}
}
try{
  for(const v of [[320,568,'en'],[390,844,'es'],[1440,900,'es'],[820,1180,'fr'],[1024,768,'pt'],[1920,1080,'es']])await run(...v);
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
