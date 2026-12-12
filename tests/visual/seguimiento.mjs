// PORT=3213 CHROMIUM_PATH=/ruta/chromium node tests/visual/seguimiento.mjs [/tmp/capturas]
// Datos inventados, nodo local simulado. En el navegador se usa el menú real.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const base = 'http://127.0.0.1:' + (process.env.PORT || 3000), node = base + '/nodo';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const errors = [], height = 912345, hash = 'cd'.repeat(32), id = 'ab'.repeat(32);
const addr = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
const tx = '0200000001' + id + '0000000000ffffffff01e803000000000000160014' + 'ee'.repeat(20) + '00000000';
async function check([lang, width, heightPx, size]) {
  const touch = width <= 900, ctx = await browser.newContext({ viewport: { width, height: heightPx },
    locale: lang, isMobile: touch, hasTouch: touch, reducedMotion: touch ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', e => errors.push(e.stack));
  await p.addInitScript(({ node, size, id, height, hash }) => {
    localStorage.setItem('lb.api', node);
    localStorage.setItem('lb.backup', '0');
    localStorage.setItem('lb.guide', '1');
    localStorage.setItem('lb.text', String(size));
    localStorage.setItem('lb.watch', JSON.stringify([{ id, c: 0, n: 'Luna' },
      { id: 'ef'.repeat(32), c: height, hash, group: 'Café', goal: 3 },
      { id: 'ac'.repeat(32), c: height - 3, group: 'Café', goal: 3 }]));
    const e = Array.from({ length: 15 }, (_, k) => ({ id: (k + 32).toString(16).repeat(32), t: Date.now() - k * 60000,
      ...(k % 2 ? { k: 'inok', a: 'bc1qw508…8f3t4', v: 8900 } : { k: 'conf', w: 70 * k, f: 800, h: height - k }) }));
    localStorage.setItem('lb.log', JSON.stringify({ v: 1, e }));
  }, { node, size, id, height, hash });
  await p.routeWebSocket('**/*', socket => {
    if (!socket.url().startsWith(node.replace('http', 'ws') + '/')) errors.push(socket.url());
  });
  await p.route('**/*', r => {
    const url = r.request().url();
    if (!url.startsWith(base + '/')) { errors.push(url); return r.abort(); }
    if (!url.startsWith(node + '/api/')) return r.continue();
    const path = url.slice(node.length + 4), reply = json => r.fulfill({ json });
    if (path === '/v1/blocks') return reply([{ id: hash, height, timestamp: Math.floor(Date.now() / 1000) - 3, tx_count: 2, weight: 1600 }]);
    if (path === '/blocks/tip/height') return reply(height);
    if (path === '/mempool') return reply({ count: 0, vsize: 0 });
    if (path === '/v1/fees/recommended') return reply({ fastestFee: 4, hourFee: 1 });
    if (path === '/tx/' + id) return reply({ txid: id, fee: 450, weight: 600, status: { confirmed: false } });
    if (path.endsWith('/summary')) return reply([{ txid: 'ff'.repeat(32), fee: 0, vsize: 250 }]);
    if (path === '/address/' + addr) return reply({ chain_stats: { tx_count: 0, funded_txo_sum: 0, spent_txo_sum: 0 } });
    if (path.endsWith('/hex') || path.includes('Luna')) errors.push(path);
    return reply([]);
  });
  await p.goto(base + '/?lang=' + lang);
  const tool = async key => {
    if (await p.isVisible('#tools-x')) await p.click('#tools-back');
    else await p.click('#tools-btn');
    const label = await p.evaluate(async k => (await import('./src/i18n.js')).tr(k), key);
    await p.fill('#tools-q', label);
    await p.locator('#tools-body [data-id]').filter({ hasText: label }).first().click();
  };
  const shot = async name => {
    const overflow = await p.evaluate(() => [...document.querySelectorAll('#tools-body,.fw-c,.ad-add,.rs-r,.rv-out,.rv')].filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map(n => [n.className, n.scrollWidth - n.clientWidth]));
    if (dir) await p.locator('#tools').screenshot({ path: dir + '/' + name + '-' + width + '.png', animations: 'disabled' });
    assert.deepEqual(overflow, [], lang + ' ' + name + ' ' + JSON.stringify(overflow));
  };

  await tool('Siguiendo');
  await p.waitForSelector('.fw-c');
  await shot('siguiendo');
  const filters = p.locator('.fw-filter button');
  assert.equal(await filters.count(), 3);
  await filters.nth(1).click();
  assert.equal(await p.locator('.fw-c:visible').count(), 1);
  assert.ok(!await p.isVisible('.fw-follow > .fw-acts'));
  await p.click('.fw-c:visible .fw-pen');
  const note = p.locator('.fw-c:visible .fw-n');
  await note.fill('Descartar');
  await note.press('Escape');
  assert.equal(await note.inputValue(), 'Luna');
  assert.ok(await p.isVisible('.fw-c:visible .fw-pen:focus'));
  await filters.nth(2).click();
  assert.equal(await p.locator('.fw-c:visible').count(), 2);
  await filters.first().click();
  await p.click('.fw-new-group');
  await p.press('.fw-editor input[type=text]', 'Escape');
  assert.ok(await p.isVisible('.fw-new-group:focus'));

  await tool('Direcciones');
  await p.waitForSelector('#ad-in');
  await shot('direcciones');
  const chooser = p.waitForEvent('filechooser');
  await p.click('.ad .fw-acts button:visible');
  await (await chooser).setFiles({ name: 'lista.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
    app: 'live-blocks', kind: 'addresses', list: [{ a: addr, n: 'Café' }] })) });
  await p.waitForSelector('.ad-c');
  await p.click('.ad-jump');
  assert.ok(await p.isVisible('#ad-in:focus'));
  await p.click('.ad-c .fw-pen');
  await p.fill('.ad-c input', 'Descartar');
  await p.press('.ad-c input', 'Escape');
  assert.equal(await p.textContent('.ad-nm'), 'Café');
  await p.click('.ad-c .ad-a');
  assert.equal(await p.textContent('.ad-c .ad-a'), addr);
  await shot('direccion');

  await tool('Tu actividad');
  await p.waitForSelector('.rs-r');
  await shot('actividad');
  assert.equal(await p.locator('.rs-r').count(), 6);
  await p.click('.rs-more');
  assert.equal(await p.locator('.rs-r').count(), 15);
  assert.equal(await p.locator('.rs-r:nth-child(7) button:focus').count(), 1);
  await p.click('.rs-log-filter button:last-child');
  assert.equal(await p.locator('.rs-r:not([data-k=inok])').count(), 0);
  await p.click('.rs-per button:last-child');
  assert.equal(await p.locator('.rs-bars i').count(), 30);
  await p.locator('.rs-l').evaluate(n => n.scrollIntoView({ block: 'start' }));
  await shot('registro');

  await tool('Revisar mi tx antes de enviarla');
  const ta = p.locator('#rv-in');
  await ta.waitFor();
  await shot('revisar');
  await ta.fill(tx);
  await ta.press('Control+Enter');
  await p.waitForSelector('.rv-h:focus');
  await p.click('.rv-io button.rv-a');
  assert.equal(await p.locator('.rv-io button.rv-a').first().textContent(), id + ':0');
  await p.click('.rv-miss .pv-bb');
  await shot('revision');
  await p.press('.rv-miss .pv-bb', 'Escape');
  assert.equal(await p.locator('.rv-miss .ask').count(), 0);
  assert.ok(await p.isVisible('.rv-miss .pv-bb:focus'));
  await ta.fill('01');
  assert.equal(await p.locator('.rv-out > *').count(), 0);
  await ta.press('Control+Enter');
  assert.equal(await ta.getAttribute('aria-invalid'), 'true');
  const field = await ta.elementHandle();
  await p.click('#tools-x');
  assert.equal(await field.evaluate(n => n.value), '');
  if (width === 1440) {
    // No se autoriza una dirección o un nombre que hayan cambiado con la pregunta abierta.
    const consent = await p.evaluate(async addr => {
      const { createAddrs } = await import('./src/addrs.js');
      let panel, calls = 0;
      const tools = { isOpen: true, show: (_, view) => { panel = view; document.body.append(panel); } };
      const watch = createAddrs({ tools, store: { get: () => null }, server: () => ({ name: 'nodo', pub: true }), get: () => { calls++; } });
      watch.open(addr);
      const submit = panel.querySelector('.ad-add .fw-go');
      const asking = () => !!panel.querySelector('.ad-add [role=alertdialog]');
      submit.click();
      const states = [asking()];
      const name = panel.querySelector('#ad-nm');
      name.value = 'Otro'; name.dispatchEvent(new Event('input')); states.push(asking());
      submit.click(); states.push(asking());
      const input = panel.querySelector('#ad-in');
      input.value = ''; input.dispatchEvent(new Event('input')); states.push(asking());
      panel.remove();
      return { states, calls };
    }, addr);
    assert.deepEqual(consent, { states: [true, false, true, false], calls: 0 });

    // Si el archivo termina de leerse cuando ya se salió, no debe volver a aparecer su texto.
    const delayed = await p.evaluate(async tx => {
      const { reviewView } = await import('./src/review.js');
      const view = reviewView(), file = view.querySelector('input[type=file]');
      let resolve;
      const pending = new Promise(r => { resolve = r; });
      Object.defineProperty(file, 'files', { value: [{ size: tx.length, arrayBuffer: () => pending }] });
      file.dispatchEvent(new Event('change'));
      view.dispose();
      resolve(new TextEncoder().encode(tx).buffer);
      await pending;
      return [view.querySelector('textarea').value, view.querySelector('.rv-out').childElementCount];
    }, tx);
    assert.deepEqual(delayed, ['', 0]);
  }
  console.log(lang, width, size, '%, seguimiento, direcciones, actividad y revisión local');
  await ctx.close();
}
try {
  for (const item of [['es', 1440, 900, 100], ['pt', 390, 844, 100], ['fr', 320, 568, 200],
    ['en', 820, 390, 125], ['fr', 1024, 768, 100], ['es', 1920, 1080, 100]]) await check(item);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
