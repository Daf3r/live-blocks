// Servir el repositorio en localhost:3000 y ejecutar con Playwright. Las
// tarjetas sociales proceden del kit, nunca de capturas de una sesión.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium, webkit } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE_URL || 'http://localhost:3000';
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/);
const dir = process.argv[2], errors = [], wk = process.env.BROWSER === 'webkit';
if (dir) await mkdir(dir, {recursive:true});
const browser = wk ? await webkit.launch({executablePath:process.env.WEBKIT_PATH})
  : await chromium.launch({executablePath:process.env.CHROMIUM_PATH});

async function review(lang, width, height) {
  const p = await browser.newPage({viewport:{width,height},isMobile:width<760,hasTouch:width<760,locale:lang,reducedMotion:'reduce'});
  p.setDefaultTimeout(18000);
  p.on('request', r => { if (!r.url().startsWith(base+'/') && !r.url().startsWith('blob:')) errors.push(r.url()); });
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
  try {
    await p.goto(base+'/'+lang+'/');
    assert.equal(await p.getAttribute('html','lang'),lang);
    assert.match(await p.title(),/^Live·Blocks: .*Bitcoin/);
    const pic = await p.getAttribute('meta[property="og:image"]','content');
    assert.equal(pic,'https://live-blocks.polarzero.dev/brand/og-'+lang+'.png');
    assert.equal(await p.getAttribute('meta[name="twitter:image"]','content'),pic);
    assert.equal(await p.getAttribute('meta[property="og:title"]','content'),await p.title());
    assert.equal(await p.getAttribute('nav a[aria-current="page"]','lang'),lang);
    assert.deepEqual(await p.locator('.actions a').evaluateAll(links => links.map(a=>a.href)),
      [base+'/?lang='+lang,base+'/?learn=play&lang='+lang]);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth &&
      Array.from(document.images).every(img=>img.complete&&img.naturalWidth)));
    if(dir)await p.screenshot({path:dir+'/intro-'+lang+'-'+width+'.png',fullPage:true});
    await p.locator('.actions a').last().focus();
    assert.ok(await p.locator('.actions a').last().evaluate(a=>a===document.activeElement));
    // El enlace abre la red real; aquí se añade demo para no hacer peticiones fuera.
    await p.goto(base+'/?demo=1&learn=play&lang='+lang);
    await p.locator('#play[open] .pl-card').first().waitFor();
    assert.equal(await p.getAttribute('html','lang'),lang);
    await p.locator('#play .pl-exit').click();
    await p.locator('#intro').waitFor();
    assert.equal(await p.getAttribute('#intro','href'),lang+'/');
    const mark = await p.locator('#intro .signature').boundingBox();
    assert.ok(!mark || mark.width>=156);
    if (mark) assert.ok(mark.x+mark.width<=(await p.locator('#demo-badge').boundingBox()).x);
    assert.equal(await p.locator('#intro .logo i').count(),4);
    assert.ok(await p.evaluate(()=>document.querySelector('header').scrollWidth<=innerWidth+1));
    const manifest = await p.getAttribute('link[rel="manifest"]','href');
    assert.equal(manifest,lang==='en'?'manifest-en.webmanifest':'manifest.webmanifest');
    const other = lang==='es'?'en':'es';
    await p.evaluate(l=>window.__lang(l),other);
    assert.equal(await p.getAttribute('html','lang'),other);
    assert.equal(await p.getAttribute('#intro','href'),other+'/');
    assert.notEqual(await p.getAttribute('link[rel="manifest"]','href'),manifest);
    if (width===390) {
      await p.goto(base+'/?demo=1&learn=work-mempool&lang='+lang+'#practice-60-6-team');
      await p.locator('#cl-token-A7').waitFor();
      assert.equal(await p.getAttribute('#cl-practice','aria-pressed'),'true');
      assert.equal(await p.getAttribute('#cl-step-16','aria-current'),'step');
      assert.equal(new URL(p.url()).hash,'');
    }
    console.log(lang,width,height,'OK');
  } finally { await p.close(); }
}
try {
  for (const [w,h] of [[1440,900],[1024,768],[820,1180],[390,844],[320,568],[568,320]])
    for (const lang of ['es','en']) await review(lang,w,h);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
