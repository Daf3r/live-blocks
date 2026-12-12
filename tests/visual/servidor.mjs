// Flujos que la demo omite. El cliente real de la app recibe respuestas locales de
// Esplora y cambios de bloque por WebSocket. Nunca se consulta una red Bitcoin.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost:3000', node = base + '/nodo-local';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const id = 'ab'.repeat(32), hash = 'cd'.repeat(32), replacement = 'ef'.repeat(32);
const slowHash = '99'.repeat(32);
let completeBlock;
const height = 922000, timestamp = Math.floor(Date.now()/1000);
const block = { id:hash, height, timestamp, weight:1600, tx_count:2 };
const page = await browser.newPage({viewport:{width:390,height:844},locale:'es',hasTouch:true,isMobile:true,reducedMotion:'reduce'});
const errors = [];
page.setDefaultTimeout(10000);
page.on('pageerror', e=>errors.push(e.message));
let ws, pending = false, missing = false, checks = 0, requests = 0;
try {
  await page.addInitScript(({node,id,hash,height})=>{
    localStorage.setItem('lb.api',node);
    localStorage.setItem('lb.backup','0');
    localStorage.setItem('lb.guide','1');
    localStorage.setItem('lb.watch',JSON.stringify([{id,c:height,hash,n:'Nombre privado'}]));
  },{node,id,hash,height});
  await page.routeWebSocket('**/*', socket => {
    if (socket.url() !== node.replace('http','ws')+'/api/v1/ws') {
      errors.push(socket.url()); return socket.close();
    }
    ws = socket;
  });
  await page.route('**/*', route=>{
    const url = route.request().url();
    if (!url.startsWith(base+'/')) { errors.push(url); return route.abort(); }
    if (!url.startsWith(node+'/api/')) return route.continue();
    const path = url.slice(node.length+4);
    const reply = json=>route.fulfill({json});
    const status = pending ? {confirmed:false} : {confirmed:true,block_height:height,block_hash:hash,block_time:timestamp};
    if (path==='/v1/blocks') return reply([block]);
    if (path==='/blocks/tip/height') return reply(height);
    if (path==='/mempool') return reply({count:1,vsize:150});
    if (path==='/v1/fees/recommended') return reply({fastestFee:4,hourFee:1});
    if (path.includes(slowHash) && path.endsWith('/summary')) {
      completeBlock = () => reply([{txid:'11'.repeat(32),vsize:250,fee:0},
        {txid:'33'.repeat(32),vsize:150,fee:800}]);
      return;
    }
    if (path.endsWith('/summary')) return reply([
      {txid:'01'.repeat(32),vsize:250,fee:0}, {txid:pending?'23'.repeat(32):id,vsize:150,fee:450}]);
    if (path.endsWith('/status')) { checks++; return reply(status); }
    if (path.startsWith('/tx/') && path.endsWith('/outspends')) return reply([{spent:false}]);
    if (/^\/tx\/[a-f0-9]{64}$/.test(path)) {
      requests++;
      if (missing) return route.fulfill({status:404,body:'missing'});
      return reply({txid:id,fee:450,weight:600,size:205,version:2,status,
        vin:[{txid:'02'.repeat(32),vout:0,prevout:{value:2000,scriptpubkey_type:'v0_p2wpkh'}}],
        vout:[{value:1550,scriptpubkey_type:'v0_p2wpkh'}]});
    }
    return reply([]);
  });

  // La vista inicial sin una plantilla no genera cuadrados de relleno.
  await page.goto(base+'/?lang=es');
  await page.waitForSelector('#a-report:enabled');
  const send = p => ws.send(JSON.stringify({'projected-block-transactions':p}));
  const first = '33'.repeat(32), second = '44'.repeat(32);
  ws.send(JSON.stringify({'mempool-blocks':[{blockVSize:350,nTx:2,feeRange:[2,5]}]}));
  await page.waitForFunction(()=>document.querySelector('#a-size').textContent==='350 vB');
  assert.ok(await page.isVisible('#a-empty'));
  send({sequence:10,blockTransactions:[[first,800,150],[second,400,200]]});
  await page.waitForFunction(()=>document.querySelector('#a-empty').hidden);
  assert.equal(await page.innerText('#a-txs'),'2 txs');
  assert.equal(await page.innerText('#a-rate'),'2,0 sat/vB');
  await page.click('#a-pause');
  send({sequence:11,delta:{removed:[first],changed:[[second,8]]}});
  await page.waitForTimeout(1000);
  assert.equal(await page.innerText('#a-txs'),'2 txs');
  await page.click('#a-pause');
  await page.waitForFunction(()=>document.querySelector('#a-txs').textContent==='1 tx');
  assert.equal(await page.innerText('#a-rate'),'8,0 sat/vB');
  send({sequence:16,delta:{added:[]}});
  await page.waitForFunction(()=>document.querySelector('#a-label').textContent==='Muestra');
  send({sequence:17,blockTransactions:[]});
  await page.waitForFunction(()=>document.querySelector('#a-txs').textContent==='0 txs');
  assert.equal(await page.innerText('#a-empty'),'Sin transacciones');
  console.log('Resumen, plantilla, pausa, cambio de tarifa, resincronización y bloque vacío');
  // La plantilla del siguiente bloque se adelanta a la descarga de este.
  // Una actualización aún por empaquetar no debe vaciar el mosaico anterior.
  send({sequence:18,blockTransactions:[[first,800,150],[second,400,200]]});
  await page.waitForFunction(()=>document.querySelector('#a-txs').textContent==='2 txs');
  send({sequence:19,delta:{changed:[[second,7]]}});
  ws.send(JSON.stringify({block:{...block,id:slowHash,height:height+1}}));
  send({sequence:20,blockTransactions:[['55'.repeat(32),900,300]]});
  await page.waitForSelector('#blk-msg:visible');
  await page.waitForTimeout(550);
  assert.equal(await page.innerText('#a-txs'),'2 txs');
  assert.equal(await page.innerText('#a-last'),'#922.000');
  assert.ok(await page.isDisabled('#a-report'));
  await completeBlock();
  await page.waitForSelector('#blk-msg',{state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('#a-last').textContent==='#922.001');
  await page.waitForFunction(()=>document.querySelector('#a-txs').textContent==='1 tx');
  assert.equal(await page.innerText('#a-size'),'300 vB');
  console.log('Descarga lenta con la plantilla de la altura siguiente ya recibida');
  await page.goto(base+'/?lang=es&tx='+id);
  const badge = page.locator('#txv-badge');
  await page.waitForSelector('#txv-watch[aria-pressed=true]:visible');
  assert.match(await badge.innerText(),/CONFIRMADA/);
  assert.ok(ws, 'la app usa el servidor de prueba');
  pending = true;
  ws.send(JSON.stringify({block:{...block,id:replacement}}));
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('lb.watch'))[0].review);
  await page.waitForFunction(()=>document.querySelector('#txv-badge').textContent.includes('Volviendo a comprobar'));
  await page.waitForFunction(()=>document.querySelector('#txv-badge').textContent.includes('SIN CONFIRMAR'));
  assert.equal(checks,1, 'la ficha reutiliza la consulta de Siguiendo');
  assert.equal(JSON.parse(await page.evaluate(()=>localStorage.getItem('lb.watch')))[0].c,0);
  console.log('Reorganización con la ficha de un pago seguido abierta');

  await page.click('#txv-x');
  await page.click('#tools-btn');
  await page.fill('#tools-q','Vista discreta');
  await page.locator('#tools-body button').filter({hasText:'Sí'}).first().click();
  await page.fill('#tools-q','Servidor');
  assert.doesNotMatch(await page.innerText('#tools-body'),/nodo-local|Nombre privado/);
  await page.locator('#tools-body').getByText('Servidor',{exact:true}).first().click();
  assert.equal(await page.isVisible('#cfg'),false);
  assert.equal(await page.inputValue('#cfg-url'),'');
  if (await page.isVisible('#tools')) await page.click('#tools-x');
  missing=true;
  const input = page.locator('#q');
  await input.focus();
  await input.fill('11'.repeat(32));
  await input.press('Enter');
  const retry=page.locator('#txv .prob .btn').first();
  await retry.waitFor({state:'visible'});
  assert.equal(await page.isVisible('#txv-id'),false);
  const prev = requests;
  await retry.click();
  await retry.waitFor({state:'visible'});
  assert.ok(requests>prev);
  assert.ok(!new URL(page.url()).searchParams.has('tx'));
  assert.deepEqual(errors,[]);
  console.log('Servidor oculto y reintento visible en vista discreta');
} finally { await browser.close(); }
