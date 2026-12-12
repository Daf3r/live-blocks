// CHROMIUM_PATH=/ruta/chromium node tests/visual/informe.mjs [/tmp/capturas]
// Toda la actividad de Bitcoin, permisos y entrega de avisos se simula aquí.
// El cliente y la interfaz son los reales. Una petición externa falla la prueba.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
const { chromium, webkit } = createRequire(import.meta.url)('playwright');
const browser = process.env.WEBKIT_PATH ? await webkit.launch({executablePath:process.env.WEBKIT_PATH})
  : await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const dir = process.argv[2];
if (dir) await mkdir(dir, {recursive:true});
const base = process.env.BASE_URL || 'http://localhost:3000', node = base+'/nodo-local', errors = [];
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/);
const id = n => createHash('sha256').update('local-'+n).digest('hex');
const hash = id('block'), height = 922000, timestamp = Math.floor(Date.now()/1000)-126;
const summary = Array.from({length:2401}, (_,i) => {
  const vsize = 128 + (i*59)%557;
  return {txid:id(i), vsize, time:i%4 ? timestamp-(i%4)*1800 : null, fee:i ? Math.round(vsize * 10**(((i*71)%100)/45-.38)) : 0,
    flags: i%3===1 ? 1 : i%7===0 ? 131072 : i%13===0 ? 16777216 : 0};
});
const block = {id:hash,height,timestamp,tx_count:summary.length,weight:summary.reduce((n,t)=>n+4*t.vsize,0),
  extras:{pool:{name:'Pool local'}, medianFee:5.3,feeRange:[.4,2,5.3,10,68]}};
function prior(h) {
  return {id:id(h),previousblockhash:id(h-1),height:h,timestamp:timestamp-(height-h)*560,
    tx_count:1900 + h%100,weight:3820000,extras:{medianFee:6.2}};
}
const old = {...prior(height-300), tx_count:summary.length};
function output(i,value) {
  return {value,scriptpubkey_type:'v0_p2wpkh',scriptpubkey_address:'bc1q'+id(i).slice(0,34),scriptpubkey:'0014'+id(i).slice(0,40)};
}
function tx(txid) {
  const {fee,vsize} = summary.find(t=>t.txid===txid);
  return {txid,fee,version:2,weight:4*vsize,size:vsize+90,
    status:{confirmed:true,block_hash:hash,block_height:height,block_time:timestamp},
    vin:[1,2].map(i=>({txid:id('in'+i),vout:0,prevout:output('reused',1000000),sequence:4294967293})),
    vout:[output('reused',100000),output('out',1900000-fee)]};
}
async function start(width,height,lang='es',text=100,route='') {
  const phone = width<=900;
  const p = await browser.newPage({viewport:{width,height},isMobile:phone,hasTouch:phone,locale:lang,
    deviceScaleFactor:phone ? 2 : 1,reducedMotion:'reduce'});
  const details = [], history = [];
  p.setDefaultTimeout(9000);
  p.on('pageerror',e=>{ errors.push(e.stack); console.error(e.message); });
  await p.addInitScript(({node,text})=>{
    localStorage.setItem('lb.api',node);
    localStorage.setItem('lb.backup','0');
    localStorage.setItem('lb.guide','1');
    localStorage.setItem('lb.text',String(text));
    window.asks=0;
    class LocalNotification {
      static permission = 'default';
      static async requestPermission() { window.asks++; return this.permission = 'denied'; }
    }
    Object.defineProperty(window,'Notification',{value:LocalNotification,configurable:true});
    if (!window.PushManager) Object.defineProperty(window,'PushManager',{value:class {}});
  },{node,text});
  await p.routeWebSocket('**/*',socket=>{
    if (!socket.url().startsWith(node.replace('http','ws')+'/')) errors.push(socket.url());
  });
  await p.route('**/*',r=>{
    const url = r.request().url();
    if (!url.startsWith(base+'/')) { errors.push(url); return r.abort(); }
    if (!url.startsWith(node+'/api/')) return r.continue();
    const route = url.slice(node.length+4);
    const reply = json => r.fulfill({json});
    if (route==='/v1/blocks') return reply([block,prior(block.height-1)]);
    if (route.startsWith('/v1/blocks/')) {
      const h = +route.split('/').pop();
      history.push(h);
      return reply(Array.from({length:15},(_,i)=>prior(h-i)));
    }
    if (route==='/blocks/tip/height') return reply(block.height);
    if (route==='/mempool') return reply({count:0,vsize:0});
    if (route==='/v1/fees/recommended') return reply({fastestFee:4,hourFee:1});
    if (route==='/v1/block/'+old.id) return reply(old);
    if (route==='/v1/block/'+old.id+'/summary') return reply(summary.map(t=>({...t,time:null})));
    if (route.endsWith('/summary')) return reply(summary);
    if (route.endsWith('/outspends')) return reply([{spent:false},{spent:false}]);
    if (/^\/tx\/[0-9a-f]{64}$/.test(route)) { details.push(route); return reply(tx(route.slice(4))); }
    if (route.includes('/address/')) errors.push(route);
    return reply([]);
  });
  await p.goto(base+'/?lang='+lang+'&view=explorer'+route);
  await p.waitForFunction(()=>window.__scene?.block.ents.length>500);
  return {p,details,history};
}
async function capture(p,name,selector) {
  await p.waitForTimeout(160);
  const over = await p.locator(selector).evaluate(n=>n.scrollWidth-n.clientWidth);
  if (dir) await p.screenshot({path:path.join(dir,name+'.png')});
  assert.ok(over<=1,name+' desborda '+over+'px');
}
async function main(width,h) {
  const {p,details,history} = await start(width,h);
  const shot = (name,s='#tools-body') => capture(p,name+'-'+width,s);
  try {
    await p.press('#fee-open','Enter');
    await p.waitForSelector('.fee-guide');
    await p.click('#tools-x');
    await p.click('#blk-rep'); await p.waitForSelector('.rp-shield');
    await shot('informe','#rep');
    const brief = p.locator('.rp-brief'), go = brief.locator('.rp-history');
    assert.match(await brief.innerText(),/9 min 20 s/);
    assert.match(await brief.innerText(),/33,3 %/);
    assert.match(await brief.innerText(),/600 de 1.800 con hora · 600 sin hora/);
    assert.deepEqual(history,[]);
    await go.press('Enter');
    await p.waitForSelector('.rp-past table');
    assert.equal(history.length,10);
    assert.equal(history[0],height-2);
    assert.match(await brief.innerText(),/Mayor que en 144 de 144/);
    assert.match(await brief.innerText(),/Menor que en 144 de 144/);
    await shot('informe-144','#rep');
    await go.click();
    assert.equal(await brief.locator('table').isVisible(),false);
    await go.click();
    assert.equal(history.length,10);
    await go.click();
    await p.click('.rp-tags button');
    const active = '.rp-tags button[aria-pressed=true]';
    assert.match(await p.innerText(active),/RBF/);
    assert.equal(details.length,0);
    const row=p.locator('.rp-shield').first();
    const txid=await row.getAttribute('data-tx');
    await row.click();
    await p.waitForSelector('.pv-c:focus');
    assert.deepEqual(details,['/tx/'+txid]);
    assert.equal(await p.isVisible('#txv.preview'),false);
    await shot('privacidad','#txv-body');
    await p.locator('.pv-f').first().click();
    const ev = p.locator('.pv-why:visible .pv-ev summary').first();
    await ev.click();
    await p.waitForTimeout(1450);
    assert.ok(await p.isVisible('.pv-why:visible .pv-ev[open]'));
    await shot('evidencia','#txv-body');
    await p.click('#txv-back');
    await p.waitForSelector('.rp-shield:focus');
    assert.equal(await p.getAttribute('.rp-shield:focus','data-tx'),txid);
    assert.match(await p.innerText(active),/RBF/);
    await p.keyboard.press('Escape'); await p.waitForSelector('.rp-clear',{state:'hidden'});
    await p.keyboard.press('Escape'); await p.waitForSelector('#rep',{state:'hidden'});
    await p.click('#tools-btn'); await p.waitForSelector('.tl-t');
    await shot('herramientas');
    await p.fill('#tools-q','transacciones explorar'); await p.press('#tools-q','Enter');
    await p.locator('.xp-select select').first().selectOption('block');
    await p.locator('.xp-pin').first().click();
    await p.locator('.xp-pin').nth(1).click();
    await p.locator('.xp-shield').nth(2).click();
    await p.waitForSelector('.pv-c:focus');
    await p.goBack(); await p.waitForSelector('.xp-shield:focus');
    assert.equal(await p.locator('.xp-cell').count(),2);
    await shot('lista');
    await p.click('#tools-x'); await p.click('#tools-btn');
    await p.fill('#tools-q','relay avisos');
    if (await p.locator('#tools-body button').count()) {
      await p.press('#tools-q','Enter');
      await p.waitForSelector('.pf-own[open]');
      await shot('relay');
      await p.click('.pf-own .fw-acts button');
      assert.equal(await p.getAttribute('.pf-own input[type=url]','aria-invalid'),'true');
      await p.fill('.pf-own input[type=url]','https://test.invalid');
      await p.fill('.pf-own input[type=text]','abcd');
      await p.press('.pf-own input[type=text]','Enter');
      await p.waitForSelector('.pf-own input[type=text][aria-invalid=true]');
      await p.click('.pf-own summary');
      await p.locator('.nv-s button').nth(2).click();
      await p.waitForSelector('.nv-c:visible');
      await shot('consentimiento');
      await p.click('.nv-c .fw-acts button:last-child');
      assert.equal(await p.evaluate(()=>window.asks),0);
      await p.locator('.nv-s button').nth(1).click();
      await p.waitForSelector('.nv-st[data-k=ko]');
      assert.equal(await p.evaluate(()=>window.asks),1);
      await shot('permiso');
    } else assert.ok(process.env.WEBKIT_PATH,'Falta el acceso a Relay');
    await p.click('#tools-x');
    const notice = data=>p.evaluate(data=>window.dispatchEvent(new CustomEvent('lb-notification',{detail:data})), data);
    await notice({section:'fee'}); await p.waitForSelector('#al-lo');
    await p.click('.al-go');
    await p.waitForSelector('#al-error:visible');
    await p.fill('#al-lo','2,01'); await p.fill('#al-hi','2,03');
    await p.press('#al-hi','Enter');
    assert.equal(await p.getAttribute('#al-hi','aria-invalid'),'true');
    await p.fill('#al-lo','2'); await p.fill('#al-hi','6'); await p.click('.al-go');
    await p.waitForSelector('.al-off:visible');
    await notice({section:'fee'}); await p.waitForSelector('.al-off:visible');
    assert.equal(await p.inputValue('#al-lo'),'2');
    await notice({section:'alerts'}); await p.waitForSelector('#sec-av:focus');
    await shot('avisos');
    const hasRelay = !!await p.locator('.pf-own').count();
    if (hasRelay) {
      await p.click('.pf-own summary');
      await p.fill('.pf-own input[type=url]','https://test.invalid');
    }
    await p.click('#sec-gen button[lang=en]');
    await p.waitForFunction(()=>document.querySelector('#tools-t').textContent==='Settings');
    if (hasRelay) assert.equal(await p.inputValue('.pf-own input[type=url]'),'https://test.invalid');
    await p.click('#tools-back');
    assert.equal(await p.innerText('.tl-cfg'),'Settings');
    await p.click('.tl-cfg'); await p.click('#sec-gen button[lang=es]');
    await p.waitForFunction(()=>document.querySelector('#tools-t').textContent==='Ajustes');
    await notice({section:'addresses'});
    await p.waitForFunction(()=>document.querySelector('#tools-t').textContent.includes('Direcciones'));
    await notice({tx:txid}); await p.waitForSelector('.pv-c');
    assert.ok(!p.url().includes(txid));
    assert.equal(await p.isVisible('#tools'),false);
    assert.equal(await p.isVisible('#txv-back'),false);
    assert.equal(await p.isVisible('#txv.preview'),false);
    await notice({section:'alerts'}); await p.waitForSelector('#sec-av:focus');
    assert.equal(await p.isVisible('#txv'),false);
    const mask = p.locator('#sec-gen .tl-seg').filter({hasText:'Vista discreta'}).getByText('Sí',{exact:true});
    await mask.click();
    await p.waitForSelector('body.shield');
    assert.equal(await p.isVisible('.pf-own summary'),false);
    assert.equal(await p.isVisible('.nv-route'),false);
    assert.ok(await p.locator('.nv-s button').nth(2).isDisabled());
    const seen = details.length;
    await notice({tx:id(15)});
    await p.waitForTimeout(150);
    assert.equal(await p.isVisible('#txv'),false);
    assert.equal(details.length,seen);
    console.log(width,'Informe, privacidad y evidencia, regreso, A/B, relé, permisos y notificaciones');
  } finally { await p.close(); }
}
async function historic() {
  const {p,history} = await start(390,844,'es',100,'&block='+old.id);
  try {
    await p.waitForFunction(id=>window.__scene.block.meta?.id===id,old.id);
    await p.click('#blk-rep'); await p.waitForSelector('.rp-brief');
    const brief = p.locator('.rp-brief'), go = brief.locator('.rp-history');
    assert.equal(await brief.getByText('Sin datos',{exact:true}).count(),2);
    assert.match(await brief.innerText(),/2.400 sin hora/);
    assert.deepEqual(history,[]);
    await p.route(node+'/api/v1/blocks/*',r=>r.fulfill({json:[]}),{times:1});
    await go.click(); await p.waitForSelector('.rp-history:has-text("Reintentar")');
    assert.equal(await brief.locator('table').count(),0);
    await go.click(); await p.waitForSelector('.rp-past table');
    assert.equal(history[0],old.height-1);
    assert.match(await brief.innerText(),/9 min 20 s/);
    assert.equal(await brief.getByText('Sin datos',{exact:true}).count(),1);
    await capture(p,'informe-historico','#rep');
    console.log('Bloque histórico sin horas de tx, reintento explícito e intervalo recuperado');
  } finally { await p.close(); }
}
try {
  await historic();
  for (const w of [1366,390]) await main(w,w===390 ? 844 : 768);
  for (const [w,h,l,t] of [[320,568,'fr',200],[844,390,'pt',125],[1024,768,'en',150]]) {
    const {p}=await start(w,h,l,t);
    await p.click('#blk-rep'); await p.waitForSelector('.rp-open');
    await capture(p,'texto-'+w,'#rep');
    await p.locator('.rp-shield').first().click(); await p.waitForSelector('.pv-c:focus');
    await capture(p,'tx-'+w,'#txv-body');
    await p.click('#txv-x'); await p.click('#tools-btn'); await p.click('.tl-cfg');
    await capture(p,'ajustes-'+w,'#tools-body');
    console.log(w,l,t+'%');
    await p.close();
  }
  const {p}=await start(390,844,'es',100,'#notice='+id(20));
  await p.waitForSelector('.pv-c');
  assert.ok(!p.url().includes(id(20)));
  assert.equal(await p.isVisible('#txv.preview'),false);
  console.log('Arranque desde una notificación');
  assert.deepEqual(errors,[]);
} finally { if (errors.length) console.error(errors); await browser.close(); }
