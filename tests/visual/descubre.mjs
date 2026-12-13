// LB_URL=http://127.0.0.1:3186 CHROMIUM_PATH=/usr/bin/chromium node tests/visual/descubre.mjs [directorio]
// Cliente real con Esplora y WebSocket locales. Antes de pulsar Detalles ni siquiera debe salir un txid.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.LB_URL || 'http://localhost:3000', node = base+'/nodo-local';
const out = process.argv[2];
if (out) await mkdir(out,{recursive:true});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const errors = [];
const height = 922000;
const block = { id:'cd'.repeat(32), height, timestamp:Math.floor(Date.now()/1000),weight:1600,tx_count:2 };
const txs = Array.from({length:900},(_,i)=>[
  i.toString(16).padStart(6,'0').padEnd(64,'a'),(i+50)*10,i===0?10500:1000
]);
async function run(width,height,lang) {
  const mobile = width<=760;
  const page = await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,locale:lang,reducedMotion:'reduce'});
  const shot = async name => out && page.screenshot({path:path.join(out,name+'-'+width+'.png')});
  page.setDefaultTimeout(17000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if (['error','warning'].includes(m.type())) errors.push(m.text()); });
  await page.addInitScript(node=>{
    localStorage.setItem('lb.api',node); localStorage.setItem('lb.backup','0'); localStorage.setItem('lb.guide','1');
  },node);
  let ws;
  const sent = [];
  await page.routeWebSocket('**/*',socket=>{
    if (socket.url()!==node.replace('http','ws')+'/api/v1/ws') { errors.push(socket.url()); return socket.close(); }
    socket.onMessage(msg=>{ if (/[a-f0-9]{64}/.test(String(msg))) sent.push(msg); });
    ws = socket;
  });
  await page.route('**/*',route=>{
    const url = route.request().url();
    if (!url.startsWith(base+'/')) { errors.push(url); return route.abort(); }
    if (!url.startsWith(node+'/api/')) return route.continue();
    const key = url.slice(node.length+4), reply = json=>route.fulfill({json});
    if (key==='/v1/blocks') return reply([block]);
    if (key==='/blocks/tip/height') return reply(block.height);
    if (key==='/mempool') return reply({count:txs.length,vsize:910000});
    if (key==='/v1/fees/recommended') return reply({fastestFee:4,hourFee:1});
    if (key.endsWith('/summary')) return reply([
      {txid:'01'.repeat(32),vsize:250,fee:0},{txid:'02'.repeat(32),vsize:150,fee:250}]);
    const id = key.match(/[a-f0-9]{64}/)?.[0];
    if (id && id!==block.id) sent.push(id);
    if (key==='/tx/'+id) return reply({txid:id,fee:700,weight:4000,size:1200,version:2,
      status:{confirmed:false},vin:[{txid:'04'.repeat(32),vout:0,prevout:{value:2000,scriptpubkey_type:'v0_p2wpkh'}}],
      vout:[{value:1300,scriptpubkey_type:'v0_p2wpkh'}]});
    return reply([]);
  });
  await page.goto(base+'/?lang='+lang);
  await page.waitForSelector('body.live #a-report:enabled');
  assert.ok((await page.title()).includes('Live·Blocks'));
  assert.equal(await page.locator('vite-error-overlay,nextjs-portal').count(),0);
  ws.send(JSON.stringify({'projected-block-transactions':{sequence:1,blockTransactions:txs}}));
  await page.waitForFunction(()=>document.querySelector('#a-fill').value>0);
  await page.press('#a-discover','Enter');
  await page.waitForSelector('#a-discovery .discover-list button:enabled');
  assert.equal(await page.locator('#a-discovery .discover-list button').count(),5);
  assert.ok(await page.locator('.discover-list button').nth(2).isDisabled());
  await shot('descubre');
  await page.locator('.discover-list button').first().press('Enter');
  await page.waitForSelector('#a-lens:visible');
  assert.match(await page.innerText('#a-tracking'),/^000000/);
  await page.click('#a-steps'); await page.waitForSelector('#a-journey .journey-choice');
  await shot('recorrido');
  await page.keyboard.press('Escape'); await page.waitForSelector('#a-journey',{state:'detached'});
  await page.keyboard.press('Escape'); await page.waitForSelector('#a-lens',{state:'hidden'});
  assert.deepEqual(sent,[]);
  if (mobile) {
    const tap = async()=>{
      const pos = await page.evaluate(()=>{
        const a = __scene.assembly;
        const e = [...__scene.pool.values()][Math.floor(__scene.pool.size/2)];
        const {x,y} = a.position(e);
        return {x,y};
      });
      await page.tap('#assembly-canvas',{position:pos});
      await page.waitForSelector('#txv.near .near-grid');
    };
    await tap();
    assert.ok(await page.locator('.near-grid button').count()>3);
    const selected = ()=>page.getAttribute('#txv-id','data-id');
    const original = await selected();
    await page.locator('.near-grid button[aria-pressed=false]').first().tap();
    const id = await selected();
    assert.notEqual(original,id);
    assert.equal(await page.locator('.near-grid button[aria-pressed=true]').count(),1);
    assert.ok(await page.locator('#txv-body').evaluate(b=>b.scrollHeight<=b.clientHeight+1 && b.scrollWidth<=b.clientWidth+1));
    assert.ok(await page.locator('.near-grid button').first().evaluate(b=>b.offsetHeight>=44 && b.offsetWidth>=44));
    assert.equal(new URL(page.url()).searchParams.has('tx'),false);
    await shot('vecinas');
    await page.tap('#txv-lens'); await page.waitForSelector('#a-lens:visible');
    assert.ok((await page.innerText('#a-tracking')).includes(id.slice(0,6)));
    await page.keyboard.press('Escape');
    await tap();
    await page.locator('.near-grid button[aria-pressed=false]').first().press('Enter');
    assert.deepEqual(sent,[],'ni señalar ni seguir con lupa consulta al servidor');
    const lookup = await selected();
    await page.tap('#txv-details');
    await page.waitForSelector('#txv:not(.preview) #txv-watch:visible');
    assert.deepEqual([...new Set(sent)],[lookup]);
    assert.equal(new URL(page.url()).searchParams.get('tx'),lookup);
  }
  await page.close();
  console.log(width+' × '+height+' · '+lang+' · lupa, recorrido y consultas');
}
try {
  for (const [w,h,l] of [[390,844,'es'],[320,568,'fr'],[568,320,'pt'],[1440,900,'en']]) await run(w,h,l);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
