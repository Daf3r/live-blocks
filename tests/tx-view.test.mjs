// Ficha y «Siguiendo» reales, con reloj, DOM y servidor en memoria.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWatch } from '../src/watch.js';
import { createAdvisor } from '../src/advisor.js';
import { setLang, LANGS } from '../src/i18n.js';

globalThis.matchMedia = q => ({ matches: q.includes('reduced-motion') });
globalThis.ResizeObserver = class { observe() {} };
globalThis.addEventListener = globalThis.requestAnimationFrame = () => {};
globalThis.innerWidth = 1024;
const { createTxView } = await import('../src/tx.js');

function node(tag) {
  return {
    tag, children: [], dataset: {}, style: { setProperty() {}, removeProperty() {} },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    append(...kids) { this.children.push(...kids); }, replaceChildren(...kids) { this.children = kids; },
    after(n) { n.parentNode = this; }, remove() {}, focus() {}, contains() { return false; },
    setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; },
    addEventListener(k, fn) { this['on' + k] = fn; },
    querySelectorAll(q) {
      return this.children.filter(n => n?.tag).flatMap(n => {
        const matches = n.tag === q || q === '#' + n.id || n.className?.split(' ').some(k => q === '.' + k);
        return matches ? [n, ...n.querySelectorAll(q)] : n.querySelectorAll(q);
      });
    },
    querySelector(q) { return this.querySelectorAll(q)[0]; },
  };
}

const id = 'ab'.repeat(32), a = '11'.repeat(32), b = '22'.repeat(32), c = '33'.repeat(32);
const confirmed = hash => ({ confirmed: true, hash, height: 102, time: 1.7e9 });
function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1.8e12 });
  const dom = {}, $ = id => dom[id] ||= node('div');
  globalThis.document = { createElement: node, getElementById: $, querySelector: $, addEventListener() {}, hasFocus: () => true };
  const f = { calls: [], status: confirmed(a), detail: confirmed(a), body: $('txv-body'), badge: $('txv-badge') };
  const src = {
    async fetchTx(id, opts) {
      f.calls.push(['tx', opts]);
      return { txid: id, status: await f.detail, vin: [], vout: [], fee: 500, weight: 800, size: 200 };
    },
    async fetchTxStatus(id, opts) { f.calls.push(['status', opts]); if (f.missing) throw { status: 404 }; return f.status; },
    async fetchOutspends() { return null; }, async fetchCpfp() { return null; }
  };
  const scene = { pool: new Map(), blockIds: new Set(), setStars() {}, find() {}, focus() {} };
  const opts = { src, scene, tip: () => 102, proj: () => [] };
  const watch = f.watch = createWatch({ ...opts, store: new Map(), flight: () => false, celebrate() {}, onChange: () => f.panel.onWatch() });
  const panel = f.panel = createTxView({ ...opts, watch, usd: () => null, viewing: () => null,
    findBlock: hash => ({ id: hash }), showBlock: meta => { f.shown = meta.id; } });
  watch.toggle(id, { rate: 2.5, ...confirmed(a) });
  f.run = async ms => { t.mock.timers.tick(ms); await new Promise(r => setImmediate(r)); };
  f.open = () => { panel.open(id, { push: false }); return f.run(0); };
  f.reorg = () => { watch.onBlock({ height: 102, id: b, reorg: true }); panel.onBlock(); };
  return f;
}

test('el detalle abierto retira la confirmación, espera al principal y usa el nuevo hash', async t => {
  const f = fixture(t);
  await f.open();
  assert.equal(f.panel.card().confirmed, true);
  f.reorg();
  assert.equal(f.badge.textContent, 'Volviendo a comprobar');
  assert.equal(f.panel.card(), null);
  assert.equal(f.body.querySelector('.ll'), undefined);
  let resolve;
  f.status = new Promise(r => { resolve = r; });
  await f.run(2500);
  f.watch.onBlocks([{ height: 102, id: c }]);
  resolve(confirmed(b)); await f.run(0);
  assert.equal(f.panel.card(), null, 'la respuesta para B no confirma el pago en C');
  f.status = confirmed(c); await f.run(2500);
  assert.equal(f.panel.card().confirmed, true);
  f.body.querySelector('.ll-h').querySelector('button').onclick();
  assert.equal(f.shown, c);
  assert.deepEqual(f.calls.slice(1), [['status', { main: true }], ['status', { main: true }]]);
});

test('una respuesta «pendiente» de una rama sustituida tampoco resuelve la revisión', async t => {
  const f = fixture(t);
  let resolve;
  await f.open();
  f.status = new Promise(r => { resolve = r; });
  f.reorg(); await f.run(2500);
  f.watch.onBlocks([{ height: 102, id: c }]);
  resolve({ confirmed: false }); await f.run(0);
  assert.equal(f.badge.textContent, 'Volviendo a comprobar');
  assert.equal(f.watch.info(id).review, 102);
  f.status = { confirmed: false }; await f.run(2500);
  assert.equal(f.badge.textContent, 'SIN CONFIRMAR');
});

test('vuelve al mempool sin otro sondeo y una respuesta tardía no recupera el bloque antiguo', async t => {
  const f = fixture(t);
  let resolve;
  f.detail = new Promise(r => { resolve = r; });
  await f.open();
  f.reorg();
  f.detail = confirmed(a); f.status = { confirmed: false };
  await f.run(2500);
  resolve(confirmed(a)); await f.run(10000);
  assert.equal(f.badge.textContent, 'SIN CONFIRMAR');
  assert.equal(f.panel.card().confirmed, false);
  assert.deepEqual(f.calls.slice(1), [['status', { main: true }], ['tx', { main: true }]]);
  f.status = confirmed(b); await f.run(17500);
  assert.equal(f.panel.card().confirmed, true);
});

test('abrir durante la revisión espera dos ausencias antes de ofrecer Reintentar', async t => {
  const f = fixture(t);
  f.reorg(); f.missing = true;
  await f.open(); await f.run(2500);
  assert.equal(f.badge.textContent, 'Volviendo a comprobar');
  await f.run(27500);
  assert.equal(f.badge.textContent, 'FUERA DEL MEMPOOL');
  assert.equal(f.body.querySelector('.prob-a').querySelector('button').textContent, 'Reintentar');
  assert.deepEqual(f.calls, [['status', { main: true }], ['status', { main: true }]]);
});

test('la tarifa manual conserva las centésimas en los cuatro idiomas y coincide con el coste', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.document = { createElement: node };
  let root;
  const advisor = createAdvisor({ tools: { show(_, n) { root = n; } }, scene: { setGhost() {} },
    fees: () => ({ fastestFee: 11 }), usd: () => null, proj: () => [], offline: () => false, onRate() {} });
  advisor.open();
  const vb = root.querySelector('#adv-vb'), rate = root.querySelector('#adv-rate');
  vb.value = '200'; vb.oninput();
  rate.value = '10.49'; rate.validity = { valid: true };
  t.after(() => setLang('es'));
  for (const lang of LANGS) {
    await setLang(lang); rate.oninput();
    assert.equal(root.querySelector('.adv-f').querySelector('b').textContent, lang === 'en' ? '10.49' : '10,49');
    assert.match(root.querySelector('.adv-c').textContent, /^2[., ]098 sats$/);
  }
});

test('la ficha táctil mantiene la selección local al cambiar de pieza, recibir eventos y cerrar', async t => {
  const f = fixture(t);
  const near = [id,b].map((id,i)=>({id,x:i*5,y:0,s:5,col:'#fff',rate:i+1,vsize:200}));
  f.panel.open(id,{near});
  const [center,right] = f.body.querySelectorAll('button');
  assert.equal(center['aria-pressed'],'true');
  assert.equal(f.panel.txid,id);
  f.panel.onWatch();
  right.onclick();
  assert.equal(f.panel.txid,b);
  assert.equal(center['aria-pressed'],'false');
  assert.equal(right['aria-pressed'],'true');
  assert.equal(f.panel.card(),null);
  f.panel.onWatch(); f.panel.onLearn(); f.panel.onBlock();
  await f.run(30000);
  f.panel.close();
  assert.equal(f.panel.isOpen,false);
  assert.deepEqual(f.calls,[]);
});
