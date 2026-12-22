// CHROMIUM_PATH=/usr/bin/chromium BASE_URL=http://127.0.0.1:3000 node tests/visual/imagen.mjs [capturas]
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { FORMATS } from '../../src/card.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE_URL || 'http://localhost:3000', out = process.argv[2];
const csp = (await readFile(new URL('../../_headers', import.meta.url), 'utf8')).match(/^  Content-Security-Policy: (.+)$/m)[1];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const errors = [];
if (out) await mkdir(out, { recursive: true });

async function open(width, height, lang) {
  const mobile = width < 760 || height < 500;
  const p = await browser.newPage({ viewport: { width, height }, locale: lang, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
  await p.addInitScript(()=>{ try { localStorage.setItem('lb.guide','1'); } catch { /* sin almacenamiento */ } });
  p.setDefaultTimeout(20000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('request', r => { if (!r.url().startsWith(base + '/') && !r.url().startsWith('blob:')) errors.push(r.url()); });
  await p.route(base + '/?**', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': csp } });
  });
  // Esto solo recoge el archivo que se entregaría al selector del sistema.
  if (mobile) await p.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: ({files}) => files[0].type === 'image/png' });
    Object.defineProperty(navigator, 'share', { value: async ({files}) => { window.shared = files[0].size; } });
  });
  await p.goto(base + '/?demo=1&every=180&view=explorer&lang=' + lang);
  await p.waitForFunction(() => window.__scene?.pool.size > 100 && window.__scene.block.ents.length);
  if (await p.isVisible('#first-ok')) await p.click('#first-ok');
  return p;
}

const ready = p => p.waitForSelector('#card-save:enabled');
async function check(p, name) {
  await ready(p);
  if (out) await p.screenshot({ path: join(out, name + '.png') });
  const { issues, meta, label } = await p.evaluate(() => {
    const issues = [], d = document.getElementById('card'), cv = document.getElementById('card-cv');
    for (const el of [d, ...d.querySelectorAll('button,canvas,label')]) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1)) issues.push(el.id || el.textContent);
    }
    const r = cv.getBoundingClientRect();
    if (Math.abs(r.height * cv.width / cv.height - r.width) > 1 || !r.height) issues.push('canvas');
    if (d.scrollHeight > d.clientHeight + 1) issues.push('alto ' + d.scrollHeight + '/' + d.clientHeight);
    return { issues, meta: window.__card.last, label: cv.getAttribute('aria-label') };
  });
  assert.deepEqual(issues, [], name);
  assert.ok(meta.texts.every(t => t.ok && t.x >= 0 && t.x + t.w <= meta.W && t.y < meta.H), JSON.stringify(meta.texts.filter(t => !t.ok)));
  assert.match(label, /D[EÉ]MO/);
  assert.match(label, /live-blocks\.polarzero\.dev/);
  assert.doesNotMatch(label, /127\.0\.0\.1|localhost/);
  assert.ok(label.includes((meta.W * meta.px) + '×' + (meta.H * meta.px)));
  console.log(name, meta.kind, meta.fmt, meta.look, meta.bytes);
  return meta;
}

async function download(p, meta) {
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#card-save')]);
  const buf = await readFile(await dl.path());
  assert.equal(buf.length, meta.bytes);
  assert.equal(buf.subarray(1, 4).toString(), 'PNG');
  const [w, h] = FORMATS[meta.fmt];
  assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [w * meta.px, h * meta.px]);
  if (out) await dl.saveAs(join(out, 'png-' + meta.kind + '-' + meta.fmt + '.png'));
  return dl.suggestedFilename();
}

async function exports() {
  const p = await open(1440, 900, 'es');
  await p.click('#blk-img');
  const block = await check(p, 'editor-bloque');
  await download(p, block);
  await p.click('#card-zoom');
  await check(p, 'ampliada');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#card:not(.expanded)[open]');
  await p.click('#card-kind [data-k=pool]');
  await p.click('#card-fmt [data-f=sq]');
  await p.click('#card-look [data-look=light]');
  await download(p, await check(p, 'editor-mempool'));
  await p.click('#card-kind [data-k=sum]');
  await p.click('#card-fmt [data-f=v]');
  await download(p, await check(p, 'editor-resumen'));
  await p.keyboard.press('Escape');
  await p.waitForSelector('#card', { state: 'hidden' });
  const txid = await p.evaluate(() => window.__scene.block.ents.find(t => !t.coinbase && t.value > 0).id);
  await p.fill('#q', txid);
  await p.press('#q', 'Enter');
  await p.click('#txv-img');
  await p.click('#card-fmt [data-f=st]');
  await p.click('#card-look [data-look=dark]');
  const tx = await check(p, 'editor-tx');
  assert.equal(await download(p, tx), 'live-blocks-tx.png');
  const label = () => p.getAttribute('#card-cv', 'aria-label');
  assert.ok(!(await label()).includes(txid.slice(0,8)));
  assert.doesNotMatch(await label(), /Mueve/);
  await p.locator('#card-hide-id').press('Space');
  await ready(p);
  assert.ok((await label()).includes(txid.slice(0,8)));
  await p.locator('#card-hide').press('Space');
  await ready(p);
  assert.match(await label(), /Mueve/);
  await p.setViewportSize({ width: 390, height: 844 });
  await check(p, 'editor-tx-movil');
  await p.click('#card-x');
  await p.waitForFunction(() => !document.getElementById('card-cv').width);
  await p.close();
}

async function layout(width, height, lang, fmt, k) {
  const p = await open(width, height, lang);
  await p.evaluate(() => document.getElementById('blk-img').click());
  await p.click('#card-kind [data-k=' + k + ']');
  await p.click('#card-fmt [data-f=' + fmt + ']');
  const m = await check(p, lang + '-' + width + '-' + fmt);
  if (width === 390) {
    await p.click('#card-share');
    assert.equal(await p.evaluate(() => window.shared), m.bytes);
    const w = (await p.locator('#card-cv').boundingBox()).width;
    await p.click('#card-zoom');
    assert.ok((await p.locator('#card-cv').boundingBox()).width > w);
  }
  await p.close();
}
try {
  await exports();
  for (const size of [[320,568,'fr','h','pool'], [390,844,'es','v','block'], [844,390,'pt','h','pool'],
    [820,1180,'fr','st','block'], [1024,768,'en','sq','sum'], [1920,1080,'es','h','pool']]) await layout(...size);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
