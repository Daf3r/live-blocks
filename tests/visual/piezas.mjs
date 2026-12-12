// Regresión de la paleta y del audio con una plantilla densa, sin conexiones externas.
// Como servidor.mjs, usa localhost:3000. Se puede dar un resumen público sin txids
// como segundo argumento para probar la geometría con otras distribuciones.
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';

const { chromium, webkit } = createRequire(import.meta.url)('playwright');
const [out, sample] = process.argv.slice(2), wk = process.env.WEBKIT_PATH;
if (out) await mkdir(out,{recursive:true});
const base = 'http://localhost:3000', node = base+'/nodo-local';
const txid = i => i.toString(16).padStart(64,'0');
const data = sample ? JSON.parse(await readFile(sample,'utf8')).slice(1) :
  Array.from({length:7010},(_,i)=>({
    rate:i<380 ? 1 : [.144,.1444,.1451,.146,.1488][i%5],
    vsize:i<4 ? 28000 : 125,
  }));
const txs = data.map(({rate,vsize,time,fee},i)=>({txid:txid(i+1),fee:fee ?? Math.round(rate*vsize),rate,vsize,time}));
const summary = [{txid:txid(0),fee:0,rate:0,vsize:150},...txs];
const block = {height:900000,id:'cd'.repeat(32),timestamp:Math.floor(Date.now()/1000),weight:3995000,tx_count:summary.length};
const browser = await (wk ? webkit : chromium).launch({executablePath:wk || process.env.CHROMIUM_PATH});
const errors = [];
try {
  for (const [width,height] of [[1440,900],[390,844]]) {
    const p = await browser.newPage({viewport:{width,height},locale:'es',isMobile:width<500,hasTouch:width<500,reducedMotion:'reduce'});
    let ws;
    p.setDefaultTimeout(14000);
    p.on('pageerror',err=>errors.push(err.message));
    p.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
    const shot = async name => { if(out) await p.screenshot({path:path.join(out,name+'-'+width+'.png')}); };
    await p.addInitScript(node=>{
      localStorage.setItem('lb.api',node);
      localStorage.setItem('lb.backup','0');
      localStorage.setItem('lb.guide','1');
    },node);
    await p.routeWebSocket('**/*', socket=>{
      if(socket.url()!==node.replace('http:','ws:')+'/api/v1/ws'){errors.push(socket.url());return socket.close();}
      ws=socket;
    });
    await p.route('**/*',r=>{
      const url = r.request().url();
      if (!url.startsWith(base+'/')) { errors.push(url); return r.abort(); }
      if (!url.startsWith(node+'/api/')) return r.continue();
      const q=url.slice(node.length+4), reply=json=>r.fulfill({json});
      if(q==='/v1/blocks')return reply([block]);
      if(q==='/blocks/tip/height')return reply(block.height);
      if(q==='/mempool')return reply({count:txs.length,vsize:1e6});
      if(q==='/v1/fees/recommended')return reply({fastestFee:1,hourFee:.14});
      if(q.endsWith('/summary'))return reply(summary.map((t,i)=>({...t,txid:txid(i+100000)})));
      return reply([]);
    });
    await p.goto(base+'/?lang=es');
    await p.waitForSelector('#a-report:enabled');
    assert.ok(ws);
    ws.send(JSON.stringify({'projected-block-transactions':{sequence:1,blockTransactions:txs}}));
    await p.waitForFunction(n=>document.querySelector('#a-txs').innerText===n,new Intl.NumberFormat('es',{useGrouping:'always'}).format(txs.length)+' txs');
    await p.waitForSelector('#lg-t button.auto',{state:'attached'});
    if (!sample) await p.waitForFunction(()=>document.querySelector('#legend-ticks').innerText.includes('0,14'));
    await shot('tarifas');
    const seen=await p.evaluate(()=>{
      const cells=[...window.__scene.pool.values()].filter(e=>e.band);
      const colors=new Map();
      for (const c of cells) {
        if(colors.has(c.rate) && colors.get(c.rate)!==c.col) throw Error('una tarifa tiene dos colores');
        colors.set(c.rate,c.col);
      }
      return [...new Set(cells.filter(e=>e.rate>=.14 && e.rate<.15).map(e=>e.col))];
    });
    console.log(width,await p.innerText('#legend-ticks'),seen.length,'tonos en [0,14 y 0,15)');
    if(!sample)assert.equal(seen.length,5);
    // La escala es reversible sin ratón. El filtro sigue leyendo tarifas.
    await p.press('#lg-t button','Enter');
    await p.waitForFunction(()=>document.querySelector('#legend-ticks').textContent.includes('100+'));
    await p.press('#lg-t button','Enter');
    await p.waitForSelector('#lg-t button.auto');
    await p.press('#lbar','ArrowLeft');
    const range = await p.evaluate(()=>window.__scene.band);
    assert.ok(range && range.hi > range.lo);
    await p.press('#lbar','Escape');
    assert.ok(await p.evaluate(()=>!window.__scene.band));
    await p.click('#a-replay');
    await p.waitForSelector('#rp-play[title="Reproducir"]');
    await p.click('#rp-play');
    const aligned = await p.evaluate(async()=>{
      let start;
      for (let i=0; i<30; i++) {
        await new Promise(requestAnimationFrame);
        const n=document.querySelector('#rp-t').textContent.split(' /')[0];
        if (n!==document.querySelector('#a-txs').textContent.split(' ')[0]) return false;
        start ??= n;
        if (i===29) return n!==start;
      }
    });
    assert.ok(aligned,'la barra y el contador avanzan juntos');
    await p.click('#rp-x');
    await p.click('#settings');
    await p.click('#sec-snd summary');
    const audio=p.locator('#sec-snd');
    await audio.getByRole('button',{name:'Probar sonido'}).click();
    await audio.getByRole('status').filter({hasText:/Ha sonado|navegador|audio/}).waitFor();
    const off=()=>p.evaluate(()=>localStorage.getItem('lb.sound')===null);
    assert.ok(await off(),'la prueba no activa los avisos');
    const tap=audio.getByRole('group',{name:'Al encajar'}).getByRole('button',{name:'Sí'});
    await tap.click();
    assert.equal(await tap.getAttribute('aria-pressed'),'true');
    assert.ok(await off(),'se puede escuchar una muestra sin activar los avisos');
    await shot('sonido');
    await p.click('#sec-gen .sub');
    await p.waitForSelector('#cfg[open]');
    assert.equal(await p.inputValue('#cfg-url'),node);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#cfg',{state:'hidden'});
    await p.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
