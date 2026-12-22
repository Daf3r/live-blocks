// NODE_PATH=$(npm root -g) node tests/visual/tres-modos.mjs [carpeta] — servidor local en :3000.
// Lo que En vivo, Inmersivo y Explorador comparten: el mismo color, un solo Inmersivo y un aviso de bloque que no tapa nada.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const base=process.env.BASE_URL||'http://localhost:3000', out=process.argv[2];
if(out)await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH}), errors=[];
async function open(query,[width,height]=[1440,900]){
  const p=await browser.newPage({viewport:{width,height},isMobile:width<900,hasTouch:width<900});
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>errors.push(query+' '+e.message));
  p.on('request',r=>{if(!r.url().startsWith(base+'/')&&!/^(blob|data):/.test(r.url()))errors.push(r.url());});
  await p.addInitScript(()=>localStorage.setItem('lb.guide','1'));
  await p.goto(base+'/?demo=1&lang=es'+query);
  await p.waitForFunction(()=>window.__scene?.pool.size>400&&__scene.waiting>0);
  return p;
}
const mode=p=>p.evaluate(()=>({live:document.body.classList.contains('live'),kiosk:document.body.classList.contains('kiosk'),q:location.search}));
const until=(p,live,kiosk,what)=>p.waitForFunction(([l,k])=>document.body.classList.contains('live')===l&&document.body.classList.contains('kiosk')===k,[live,kiosk])
  .catch(async()=>assert.fail(what+' '+JSON.stringify(await mode(p))));

// El mismo dato, el mismo color, se entre por donde se entre.
async function color(){
  await Promise.all(['','&view=explorer','&screen=1'].map(async q=>{
    const p=await open('&every=900'+q);
    await p.waitForFunction(()=>/adaptativo/.test(document.querySelector('.legend').textContent));
    await p.close();
  }));
  const p=await open('&every=900&color=abs');
  await p.waitForTimeout(1500);
  assert.doesNotMatch(await p.locator('.legend').textContent(),/adaptativo/,'quien elige absoluto lo conserva');
  await p.close();
  console.log('Mismo color en los tres modos');
}
async function immersive(){
  const p=await open('&every=900&view=explorer&pressure=3');
  await p.waitForSelector('#press:has-text("Entrar")');
  await p.keyboard.press('k');await until(p,true,true,'desde el Explorador se abre el mismo Inmersivo');
  assert.equal(await p.locator('header .stats').isVisible(),false,'sin cifras en la cabecera');
  const pill=p.locator('#a-pressure');
  await pill.waitFor();
  assert.match(await pill.innerText(),/Entrar .*\n?.*Fila/s);
  assert.equal(await pill.evaluate(e=>getComputedStyle(e).color===getComputedStyle(e.querySelector('b')).color),true,'un solo color');
  if(out)await p.screenshot({path:out+'/inmersivo.png'});
  await p.keyboard.press('k');await until(p,false,false,'al salir, el Explorador');
  await p.click('#view-immersive');await until(p,true,true,'desde el botón');
  await p.keyboard.press('t');await p.waitForSelector('body.tv');
  await p.keyboard.press('t');await until(p,true,true,'de Exhibición a Inmersivo');
  await p.evaluate(()=>history.back());await until(p,false,false,'Atrás, el Explorador');
  await p.close();
  const q=await open('&every=900&screen=1',[390,844]);
  await until(q,true,true,'?screen=1 abre el Inmersivo de En vivo');
  await q.keyboard.press('Escape');await until(q,true,false,'y al salir queda En vivo');
  await q.close();
  const r=await open('&every=900&view=explorer&screen=1');
  await until(r,false,true,'un enlace que pide el Explorador lo abre');
  await r.close();
  console.log('Un solo Inmersivo');
}
async function notice(size,query=''){
  const p=await open('&every=9'+query,size), name=size[0]+query.replace(/\W/g,'');
  await p.waitForFunction(()=>!document.getElementById('toast').hidden,null,{polling:100,timeout:30000});
  await p.waitForTimeout(900);
  const box=await p.evaluate(()=>{
    const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.left,y:r.top,r:r.right,b:r.bottom,w:r.width};};
    const t=document.getElementById('toast');
    return {t:rect('#toast'),square:rect('#a-square'),main:rect('main'),text:t.innerText,over:t.scrollWidth-t.clientWidth,shown:getComputedStyle(t).opacity};
  });
  if(out)await p.screenshot({path:out+'/aviso-'+name+'.png'});
  const {t,square:s,main:m}=box;
  assert.ok(t.w>150&&Number(box.shown)>.9,name+' se ve');
  assert.ok(t.r<=s.x+1||t.x>=s.r-1||t.b<=s.y+1||t.y>=s.b-1,name+' no tapa el bloque '+JSON.stringify(box));
  assert.ok(t.x>=m.x&&t.r<=m.r+1&&t.y>=m.y&&t.b<=m.b&&box.over<=0,name+' cabe '+JSON.stringify(box));
  assert.match(box.text,/#900\.00\d[\s\S]*(bloque|confirmado)/);
  assert.doesNotMatch(await p.innerText('#assembly'),/en común/);
  await p.close();
  console.log('Aviso',name);
}
// La lista del Explorador deja a la vista los dos bloques, y en la pantalla no hay letra de menos de 11 px.
async function explorer(size){
  const p=await open('&every=900&pressure=3&view=explorer',size), name=size.join('x');
  await p.waitForFunction(()=>window.__scene?.pool.size>400&&window.__scene.frontier);
  await p.waitForTimeout(1200);
  const tiny=await p.evaluate(()=>{
    const bad=[], walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    while(walk.nextNode()){
      const n=walk.currentNode,e=n.parentElement,f=parseFloat(getComputedStyle(e).fontSize);
      if(n.data.trim()&&e.checkVisibility({visibilityProperty:true})&&e.getClientRects().length&&f<11)bad.push(f+' '+n.data.trim().slice(0,30));
    }
    return bad;
  });
  assert.deepEqual(tiny,[],name+' letra');
  if(size[0]>=1280){
    await p.click('#explore');await p.waitForSelector('#tools .explore');await p.waitForTimeout(500);
    const box=await p.evaluate(()=>{const r=document.getElementById('tools').getBoundingClientRect();return {l:r.left,r:r.right,w:r.width,edge:window.__scene.frontier.edge,over:document.getElementById('tools').scrollWidth-r.width};});
    assert.ok(box.l<20&&box.r<=box.edge&&box.w>=296&&box.over<=1,name+' lista '+JSON.stringify(box));
  }
  if(out)await p.screenshot({path:out+'/explorador-'+name+'.png'});
  await p.close();console.log('Explorador',name);
}
try{
  const sizes=[[[1440,900]],[[390,844]],[[844,390]],[[320,568]],[[1024,768],'&screen=1'],[[390,844],'&screen=1'],[[1920,1080],'&tv=1'],[[820,1180]]];
  await Promise.all([color(),immersive()]);
  for(let i=0;i<sizes.length;i+=4)await Promise.all(sizes.slice(i,i+4).map(a=>notice(...a)));
  await Promise.all([[1440,900],[1280,800],[1920,1080],[1024,768],[390,844]].map(explorer));
  assert.deepEqual(errors,[]);
}finally{if(errors.length)console.error(errors);await browser.close();}
