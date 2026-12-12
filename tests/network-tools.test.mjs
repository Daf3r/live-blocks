// Vistas reales con datos locales. Solo se simulan los elementos y el lienzo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdvisor } from '../src/advisor.js';
import { createAlerts } from '../src/alerts.js';
import { createPulse } from '../src/pulse.js';
import { createTrend } from '../src/trend.js';
import { createBestHour } from '../src/besthour-view.js';

const later = () => new Promise(resolve => setImmediate(resolve));
function node(tag) {
  const flags = new Set();
  return {
    tag, children: [], dataset: {}, style: { setProperty(k, v) { this[k] = v; } },
    classList: { add(k) { flags.add(k); }, remove(k) { flags.delete(k); }, contains: k => flags.has(k),
      toggle(k, on) { on ? flags.add(k) : flags.delete(k); } },
    append(...kids) { this.children.push(...kids); }, replaceChildren(...kids) { this.children = kids; },
    get firstChild() { return this.children[0]; }, focus() { document.activeElement = this; },
    setAttribute(k, v) { this[k] = String(v); }, getAttribute(k) { return this[k] ?? null; }, removeAttribute(k) { delete this[k]; },
    addEventListener(k, fn) { this['on' + k] = fn; },
    querySelectorAll(q) {
      return this.children.filter(n => n?.tag).flatMap(n => {
        const match = n.tag === q || q === '#' + n.id || n.className?.split(' ').some(k => q === '.' + k);
        return match ? [n, ...n.querySelectorAll(q)] : n.querySelectorAll(q);
      });
    },
    querySelector(q) { return this.querySelectorAll(q)[0]; },
  };
}
function fixture(t) {
  const tools = { show(_, root, close) { tools.root = root; t.after(close); } };
  globalThis.document = { createElement: node };
  globalThis.matchMedia = () => ({ matches: false });
  return { tools, get: q => tools.root.querySelector(q) };
}

test('el asesor compara las tarifas y retira el cálculo si un campo no es válido', t => {
  const { tools, get } = fixture(t);
  let shown;
  createAdvisor({ tools, scene: { setGhost() {} }, fees: () => ({ fastestFee: 3, hourFee: 1 }),
    usd: () => null, proj: () => [], offline: () => false, onRate(v) { shown = v; } }).open();
  const [fast, missing, hour] = get('.adv-u').children;
  assert.equal(fast.querySelector('b').textContent, '3,0');
  assert.equal(missing.disabled, true);
  assert.match(hour['aria-label'], /1,0 sat\/vB/);
  const size = get('#adv-vb'), custom = get('#adv-rate');
  size.value = '1'; size.oninput();
  assert.equal(shown, null);
  assert.equal(get('#' + size['aria-describedby']).hidden, false);
  size.value = '200'; size.oninput();
  custom.value = '0'; custom.validity = { valid: false }; custom.oninput();
  assert.equal(shown, null);
  assert.equal(get('.adv-c').textContent, '');
  assert.equal(get('#' + custom['aria-describedby']).hidden, false);
  hour.onclick();
  assert.equal(get('.adv-c').textContent, '200 sats');
  assert.equal(custom.getAttribute('aria-invalid'), null);
});

test('los avisos distinguen los límites guardados de los que se están editando', async t => {
  const { tools, get } = fixture(t), store = new Map();
  store.del = k => store.delete(k);
  const alerts = createAlerts({ tools, store, rate: () => 4, note() {} });
  alerts.open();
  get('#al-lo').value = '2'; get('#al-hi').value = '6';
  await get('.al-go').onclick();
  get('#al-lo').value = '7'; get('#al-lo').oninput();
  alerts.feed(5);
  assert.match(get('.al-saved').textContent, /≤ 2,0 .*≥ 6,0 sat\/vB/);
  await get('.al-go').onclick();
  assert.equal(get('#al-lo')['aria-invalid'], 'true');
  assert.deepEqual(JSON.parse(store.get('lb.alert')), { lo: 2, hi: 6 });
  get('.al-off').onclick();
  assert.equal(get('.al-saved').hidden, true);
  assert.equal(document.activeElement, get('.al-go'));
});

test('Pulso muestra el estado vacío y mantiene las barras entre actualizaciones de memoria', t => {
  const { tools, get } = fixture(t), blocks = [];
  const pulse = createPulse({ tools, src: {}, demo: true, chain: () => blocks, da: () => null,
    meminfo: () => null, fees: () => null });
  pulse.open();
  assert.equal(get('.pu-empty').hidden, false);
  blocks.push(...[2000, 1400, 801].map(timestamp => ({ height: 900001, timestamp })));
  pulse.update();
  assert.equal(get('.pu-empty').hidden, true);
  assert.equal(get('.pu-pace').querySelector('b').textContent, '10:00');
  const bar = get('.pu-iv').firstChild;
  pulse.update();
  assert.equal(get('.pu-iv').firstChild, bar);
});

test('el cursor respeta el eje y el teclado sin repintar la serie ni repetir la consulta', async t => {
  const { tools, get } = fixture(t);
  let paints = 0, asks = 0;
  const ctx = new Proxy({ clearRect() { paints++; }, measureText: () => ({ width: 30 }),
    createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => o[k] ?? (() => {}) });
  Object.assign(globalThis, { window: {}, addEventListener() {}, removeEventListener() {},
    getComputedStyle: () => ({ getPropertyValue: () => '' }) });
  document.documentElement = node('html');
  document.createElement = tag => Object.assign(node(tag), { clientWidth: 300, clientHeight: 160,
    getBoundingClientRect: () => ({ left: 0, width: 300 }), getContext: () => ctx });
  const points = Array.from({length:121}, (_,i) => ({t:Date.now()/1000-(120-i)*59, vsize:1e6+i*1e4}));
  const trend = createTrend({ tools, src: { async fetchStats() { asks++; return points; } }, own: [] });
  trend.open();
  get('.tr-seg').firstChild.onclick();
  await later();
  const cv = get('.tr-cv'), before = paints;
  const key = key => cv.onkeydown({ key, preventDefault() {}, stopPropagation() {} });
  key('Home');
  assert.match(get('.tr-read').textContent, /1,00 MvB/);
  key('ArrowRight');
  assert.match(cv['aria-valuetext'], /1,01 MvB/);
  key('End');
  assert.match(get('.tr-read').textContent, /2,20 MvB/);
  cv.onpointerdown({clientX:40});
  assert.match(get('.tr-read').textContent, /1,00 MvB/);
  assert.equal(paints, before);
  assert.equal(asks, 1);
});

test('el mapa deja la tabla para cuando se abre y mueve una sola parada de tabulación', async t => {
  const { tools, get } = fixture(t);
  const raw = Array.from({length:1350}, (_,i) => ({timestamp:Math.floor(Date.now()/1000)-1800*i, avgFee_50:i%8+1}));
  createBestHour({tools, src:{async json(){return raw;}},fees:()=>null}).open();
  await later();
  const table = get('.bh-tb'), det = get('.bh-det'), map = get('.bh-map');
  assert.equal(table.children.length, 0);
  const cells = map.querySelectorAll('span').filter(n => n.role === 'gridcell');
  map.onkeydown({target:cells[24], key:'End', preventDefault(){},stopPropagation(){}});
  assert.deepEqual(cells.filter(c => c.tabIndex === 0).map(c => c.dataset.i), [47]);
  assert.equal(document.activeElement, cells[47]);
  det.open = true; det.ontoggle();
  assert.equal(table.querySelector('tbody').children.length, 24);
});
