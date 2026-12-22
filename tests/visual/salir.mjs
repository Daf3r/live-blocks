// CHROMIUM_PATH=/usr/bin/chromium node tests/visual/salir.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  for (const [w,h,exit] of [[1440,900,'button'],[390,844,'touch'],[1024,768,'k'],[1280,720,'lock'],[1280,800,'browser']]) {
    const page=await browser.newPage({viewport:{width:w,height:h},hasTouch:exit==='touch',isMobile:exit==='touch',
      reducedMotion:exit==='touch'?'reduce':'no-preference'});
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{ try { localStorage.setItem('lb.guide','1'); } catch { /* sin almacenamiento */ } });
    page.setDefaultTimeout(24000);
    if (exit==='browser') await page.addInitScript(()=>{
      const media=matchMedia.bind(window);
      window.matchMedia=q=>q==='(display-mode: fullscreen)'?{matches:true}:media(q);
    });
    await page.goto((process.env.BASE_URL || 'http://localhost:3000')+'/?demo=1&lang=es&screen=1&view=live'+(exit==='lock'?'&lock=1':''));
    await page.waitForSelector('body.kiosk #kexit');
    await page.waitForFunction(()=>document.getElementById('a-fill').value>0);
    await page.mouse.move(8,16);
    if (exit==='touch') await page.touchscreen.tap(4,124);
    if (exit!=='browser') {
      await page.click('#kfull');
      await page.waitForFunction(()=>!!document.fullscreenElement);
    }
    if (exit==='k') await page.keyboard.press('k');
    else if (exit==='touch') await page.tap('#kexit');
    else await page.click('#kexit');
    await page.waitForSelector('body.live:not(.kiosk)');
    await page.waitForTimeout(430);
    assert.equal(await page.evaluate(()=>!!document.fullscreenElement),false,exit+' debe cerrar también la pantalla completa de la página');
    assert.equal(new URL(page.url()).searchParams.has('screen'),false);
    if (exit==='browser') assert.match(await page.innerText('#note'),/F11/);
    assert.deepEqual(errors,[]);
    console.log(exit,w,'OK');
    await page.close();
  }
} finally {await browser.close();}
