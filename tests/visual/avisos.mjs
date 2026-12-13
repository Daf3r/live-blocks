// PORT=3183 CHROMIUM_PATH=/ruta/chromium node tests/visual/avisos.mjs [/tmp/capturas]
// Permiso, bandeja y nodo simulados. IndexedDB, navegación y ajustes son los de la página real.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive:true });
const base = 'http://127.0.0.1:' + (process.env.PORT || 3000), node = base + '/nodo';
const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH });
const errors = [];
const id = 'ab'.repeat(32), hash = 'cd'.repeat(32), height = 912345;
const block = { id:hash, height, timestamp:Math.floor(Date.now()/1000)-3, tx_count:2, weight:1600 };

async function check([lang,w,h,size]) {
  const context = await browser.newContext({ viewport:{ width:w, height:h }, locale:lang, isMobile:w<900,
    hasTouch:w<900, reducedMotion:'reduce' });
  const p = await context.newPage();
  p.setDefaultTimeout(24000);
  p.on('pageerror', e => errors.push(e.stack));
  await p.addInitScript(({node,size,id,hash,height}) => {
    localStorage.setItem('lb.api',node);
    localStorage.setItem('lb.backup','0');
    localStorage.setItem('lb.text',String(size));
    localStorage.setItem('lb.guide','1');
    localStorage.setItem('lb.watch',JSON.stringify([{id, c:height, hash, n:'SECRET', prev:{ at:Date.now()-10000,c:0,rate:2,cut:3 } }]));
    class FakeNotification { static permission = 'granted'; }
    Object.defineProperty(window,'Notification',{ value:FakeNotification, configurable:true });
    window.shown = [];
    const registration = { active:true, async showNotification(title,o) { window.shown.push({title,...o}); },
      async getNotifications({ tag }) { return window.shown.filter(n => n.tag === tag); } };
    navigator.serviceWorker.getRegistration = async () => registration;
  },{node,size,id,hash,height});
  await p.routeWebSocket('**/*', socket => {
    if (!socket.url().startsWith(node.replace('http','ws')+'/')) errors.push(socket.url());
  });
  await p.route('**/*', r => {
    const url = r.request().url();
    if (!url.startsWith(base + '/')) { errors.push(url); return r.abort(); }
    if (!url.startsWith(node+'/api/')) return r.continue();
    const path = url.slice(node.length+4);
    const reply = json => r.fulfill({json});
    if (path === '/v1/blocks') return reply([block]);
    if (path === '/blocks/tip/height') return reply(height);
    if (path === '/mempool') return reply({count:0,vsize:0});
    if (path === '/v1/fees/recommended') return reply({fastestFee:4,hourFee:1});
    if (path.endsWith('/summary')) return reply([{txid:'ff'.repeat(32),fee:0,vsize:250},{txid:id,fee:450,vsize:150}]);
    return reply([]);
  });
  await p.goto(base+'/?lang='+lang+'#notice=alerts');
  await p.waitForSelector('#sec-av:focus');
  assert.equal(new URL(p.url()).hash,'');
  const shot = async key => {
    await p.locator('#notice-'+key).evaluate(n=>n.scrollIntoView({block:'start'}));
    const overflow = await p.evaluate(() => [...document.querySelectorAll('#tools-body,.nc-group,.nc-range')].filter(n => n.clientWidth && n.scrollWidth>n.clientWidth+1).map(n=>[n.id,n.scrollWidth-n.clientWidth]));
    if (dir) await p.screenshot({ path:dir+'/avisos-'+w+'-'+key+'.png' });
    assert.deepEqual(overflow, [], lang+' '+key+' '+JSON.stringify(overflow));
  };
  const emit = tag => p.evaluate(async ({tag,id}) => {
    const { show } = await import('./src/notify.js');
    return show('SECRET', {tag,body:'SECRET',data:{tx:id},vibrate:[100]});
  },{tag,id});
  const latest = () => p.evaluate(() => window.shown.at(-1));
  const prefs = () => p.evaluate(() => JSON.parse(localStorage.getItem('lb.notices')));
  const navigate = data => p.evaluate(detail=>window.dispatchEvent(new CustomEvent('lb-notification',{detail})),data);

  // Prueba desde el control real, con permiso y bandeja locales simulados.
  if (lang === 'es' || lang === 'en') {
    await p.locator('.nv-s:visible button').nth(1).click();
    await p.locator('.nv-t:visible').click();
    await p.waitForFunction(() => window.shown.at(-1)?.tag === 'lb-test');
    const test = await latest();
    assert.equal(test.title, lang === 'es' ? 'Prueba de Live·Blocks' : 'Live·Blocks test');
    assert.equal(test.icon, 'icon-192.png');
    assert.doesNotMatch(JSON.stringify(test), /SECRET|ababab/);
    await p.locator('.nv-s:visible button').first().click();
  }
  await p.press('#notice-preview summary','Enter');
  assert.equal(await p.textContent('.nc-example b'),'Live·Blocks');
  assert.equal((await emit(id)).ok,true);
  assert.doesNotMatch(JSON.stringify(await latest()),/SECRET|ababab/);
  assert.deepEqual((await latest()).data,{section:'following'});
  await p.locator('#notice-preview button').last().click();
  assert.equal((await prefs()).details,true);
  await emit(id);
  assert.equal((await latest()).title,'SECRET');
  await shot('preview');
  await p.click('#notice-quiet summary');
  await p.check('#nc-personal');
  await p.fill('#nc-personal-from','07:00');
  await p.locator('#nc-personal-from').blur();
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('lb.notices')).personal.from==='07:00');
  assert.equal((await prefs()).network.on,false);
  await p.check('#nc-network');
  await p.fill('#nc-network-from','00:00');
  await p.fill('#nc-network-to','00:00');
  await p.locator('#nc-network-to').blur();
  await shot('quiet');
  assert.equal((await emit('lb-fee-hi')).why,'quiet');
  await p.uncheck('#nc-network');
  assert.equal((await emit('lb-fee-hi')).ok,true);
  assert.equal((await emit(id)).why,'quiet');
  await p.click('#notice-history summary');
  await p.check('#nc-keep');
  await emit(id);
  await p.waitForSelector('.nc-log li');
  assert.doesNotMatch(await p.textContent('.nc-log'), /SECRET|ababab/);
  await shot('history');
  await p.click('#notice-history button:last-child');
  await p.waitForSelector('.nc-log li',{state:'detached'});
  await p.click('#notice-connections summary');
  await p.waitForSelector('#notice-connections .nc-host');
  const destinations = await p.innerText('#notice-connections');
  assert.match(destinations,/127\.0\.0\.1/);
  assert.match(destinations,/push\.polarzero\.dev/);
  assert.doesNotMatch(destinations,/SECRET|ababab|\/nodo/);
  await shot('connections');
  await p.uncheck('#nc-personal');
  await navigate({section:'following'});
  await p.waitForSelector('.fw-delta:visible');
  await navigate({section:'alerts'});
  await p.waitForSelector('#sec-av:focus');
  const mask = p.locator('#sec-gen .tl-seg').nth(1);
  await mask.locator('button').last().click();
  await p.waitForSelector('body.shield');
  assert.equal((await emit(id)).why,'quiet');
  assert.equal(await p.isVisible('#notice-history'),false);
  assert.equal(await p.isVisible('#notice-connections'),false);
  await navigate({section:'following'});
  assert.equal(await p.isVisible('.fw-delta'),false);
  assert.equal(await p.evaluate(()=>new Promise(resolve=>{
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = e => resolve(e.data);
    navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{ data:{lb:'presentation'}, ports:[port2] }));
  })),true);
  // Una segunda pestaña con detalles activados no debe delatar un pago al presentar.
  const other = await p.context().newPage();
  await other.route('**/otra', r => r.fulfill({ contentType:'text/html', body:'<!doctype html>' }));
  await other.goto(base+'/otra');
  const elsewhere = () => other.evaluate(async id => {
    const { show } = await import('./src/notify.js');
    return show('SECRET', { tag:id, body:'SECRET', data:{tx:id} });
  }, id);
  await other.evaluate(async () => {
    const { initNotices } = await import('./src/notice-policy.js');
    initNotices({ get:k => localStorage.getItem(k) }, () => false, () => false);
    class FakeNotification { static permission = 'granted'; }
    Object.defineProperty(window,'Notification',{ value:FakeNotification, configurable:true });
    navigator.serviceWorker.getRegistration = async () => ({ active:true, async showNotification() {} });
  });
  assert.equal((await elsewhere()).why,'presentation');
  await p.bringToFront();
  await mask.locator('button').first().click();
  await p.waitForSelector('body.shield',{state:'detached'});
  assert.equal((await emit(id)).ok,true);
  assert.equal((await latest()).title,'SECRET');
  assert.equal((await elsewhere()).ok,true);
  await other.close();
  // El borrado ofrecido en Ajustes también vacía IndexedDB y las preferencias de avisos.
  await p.evaluate(async () => {
    const { createStore, wipeBrowser } = await import('./src/store.js');
    const { forgetSwLang } = await import('./src/swlang.js');
    await wipeBrowser({ store:createStore(), forgetIdb:forgetSwLang });
  });
  assert.equal(await prefs(),null);
  assert.equal(await p.evaluate(async () => (await indexedDB.databases()).some(d=>d.name==='lb')),false);
  console.log(lang,w,size,'%, vista previa, horarios independientes, historial, conexiones, regreso, presentación');
  await context.close();
}
try {
  for (const item of [['es',1366,768,100],['pt',390,844,100],['fr',320,568,200],['en',844,390,125]]) await check(item);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
