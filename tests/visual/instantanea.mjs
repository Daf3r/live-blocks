// Servidor local :3000. Por defecto se prueba Chromium. WEBKIT_PATH permite
// comprobar el mismo recorrido con MiniBrowser de Playwright en Linux o Mac.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const { chromium, webkit } = createRequire(import.meta.url)('playwright');
const out = process.argv[2], base = 'http://localhost:3000';
if (out) await mkdir(out,{recursive:true});
const wk = process.env.WEBKIT_PATH;
const browser = await (wk ? webkit : chromium).launch({executablePath:wk || process.env.CHROMIUM_PATH});
const errors = [];
const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'es'});
const shot = async name => { if (out) await page.screenshot({path:path.join(out,name+'.png')}); };
page.setDefaultTimeout(16000);
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
page.on('request',r=>{ if (!r.url().startsWith(base+'/') && !/^(blob|data):/.test(r.url())) errors.push(r.url()); });
try {
  await page.addInitScript(()=>{
    localStorage.setItem('lb.guide','1');
    localStorage.setItem('lb.haptic','1');
    window.buzz = [];
    Object.defineProperty(navigator,'vibrate',{value:ms=>window.buzz.push(ms)});
  });
  await page.goto(base+'/?demo=1&lang=es&every=12');
  await page.waitForFunction(()=>window.__scene?.assembly?.building==='ready');
  await page.touchscreen.tap(2,2);
  // Introducir una tx conocida en la muestra y después en la plantilla.
  const id = await page.evaluate(()=>{
    const s = window.__src, t = {...s.tx(),rate:.01,vsize:150,fee:2};
    s.pending.set(t.txid,t);
    s.emit('sample',[t]);
    return t.txid;
  });
  await page.waitForFunction(id=>window.__scene.pool.has(id),id);
  assert.ok(await page.evaluate(id=>window.__scene.assembly.follow(id),id));
  const status = text=>page.waitForFunction(t=>document.getElementById('a-tracking').textContent.includes(t),text);
  await status('En espera');
  await page.evaluate(id=>{
    const s = window.__src;
    Object.assign(s.pending.get(id),{rate:999,fee:149850});
    s.emitTemplate();
  },id);
  await status('En el próximo bloque');
  await shot('seguimiento');
  await status('Confirmada en #900.001');
  await page.waitForSelector('#assembly:not(.sealing) #a-replay:enabled');
  assert.deepEqual(await page.evaluate(()=>window.buzz),[35]);
  await page.waitForTimeout(380);
  assert.ok(await page.evaluate(()=>{
    const lens=document.querySelector('#a-lens').getBoundingClientRect();
    const label=document.querySelector('.a-previous').getBoundingClientRect();
    return lens.width>0 && lens.right<=label.x+1;
  }),'la lupa no tapa la altura ni el minero');
  await shot('confirmada');
  await page.tap('#a-steps');
  await page.waitForSelector('#a-journey li');
  const observed = await page.innerText('#a-journey ol');
  assert.match(observed,/Confirmada en #900.001[\s\S]*En el próximo bloque[\s\S]*En el mempool/);
  assert.ok(!observed.includes(id),'el recorrido no imprime el identificador');
  await page.waitForTimeout(280);
  await shot('recorrido');
  await page.tap('#a-journey .primary');
  await page.waitForSelector('#a-journey',{state:'detached'});
  await page.tap('#a-replay');
  await page.waitForSelector('#rp.instant');
  await page.getByRole('button',{name:'Minado',exact:true}).tap();
  assert.match(await page.innerText('#rp-t'),/instantánea/);
  await page.tap('#rp-speed'); await page.tap('#rp-speed');
  assert.equal(await page.innerText('#rp-speed'),'0,25×');
  await page.tap('#rp-speed');
  assert.equal(await page.innerText('#rp-speed'),'0,5×');
  await page.tap('#rp-play');
  await page.waitForSelector('#assembly.sealing');
  await page.tap('#rp-play');
  const pixels = () => page.locator('#assembly-canvas').evaluate(c=>c.toDataURL());
  await page.waitForTimeout(120);
  const frozen = await pixels();
  await page.waitForTimeout(220);
  assert.ok(frozen===await pixels(),'la cámara lenta se detiene en el mismo fotograma');
  await shot('pausa');
  const seek = async ms=>{
    await page.evaluate(ms=>{
      const bar=document.querySelector('#rp-bar'), m=window.__scene.replay.moment;
      bar.value = String(Math.round(1000*(m.seal+ms-m.first)/(m.last-m.first)));
      bar.dispatchEvent(new Event('input'));
    },ms);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  };
  // Una lectura del lienzo puede saturar un fotograma. Una repetición mantiene
  // el nivel de detalle aunque cambie la carga entre dos búsquedas.
  await page.evaluate(()=>{ window.__scene.lag = 5; });
  await seek(310);
  const seal = await pixels();
  await seek(3400);
  await page.evaluate(()=>{ window.__scene.lag = 150; });
  await seek(310);
  assert.ok(seal===await pixels(),'retroceder al cierre recupera también el cubo saliente');
  for (const [width,height] of [[320,568],[390,844],[568,320],[844,390],[1366,768],[1920,1080],[3840,2160]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(180);
    const fits = await page.evaluate(()=>{
      const r = s=>document.querySelector(s).getBoundingClientRect();
      const b=r('#rp'),q=r('#a-square'),m=r('.a-metrics'),f=r('#a-flow');
      return b.x>=0 && b.right<=innerWidth+1 && b.bottom<=innerHeight+1 &&
        m.bottom<=b.y+1 && q.y>r('main').y && q.bottom<b.y && f.width>0 && f.height>0 &&
        [...document.querySelectorAll('#rp button')].every(el=>{
          const t=el.getBoundingClientRect();
          return t.x>=0 && t.right<=innerWidth+1 && t.bottom<=innerHeight+1;
        });
    });
    assert.ok(fits,'controles accesibles en '+width+' × '+height);
    if (width<=1920) await shot('instantanea-'+width);
  }
  await page.getByRole('button',{name:'Inicio',exact:true}).click();
  await page.waitForSelector('#assembly:not(.sealing)');
  assert.equal(await page.locator('#rp-bar').inputValue(),'0');
  await page.getByRole('button',{name:'Ver armado',exact:true}).click();
  await page.waitForSelector('#rp:not(.instant)');
  await page.getByRole('button',{name:'Ver minado',exact:true}).click();
  await page.waitForSelector('#rp.instant');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#rp',{state:'hidden'});
  assert.equal(await page.locator('#assembly-canvas').evaluate(c=>c.inert),false);
  assert.deepEqual(errors,[]);
  console.log('En espera, candidato, confirmación, vibración, repetición, giro y vuelta al directo en '+(wk?'WebKit':'Chromium'));
} finally { await browser.close(); }
