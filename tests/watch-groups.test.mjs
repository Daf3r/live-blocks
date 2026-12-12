// node --test tests/watch-groups.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWatch } from '../src/watch.js';
import { changeText, createFollow, paymentGroups } from '../src/follow.js';
import { addEvent, confEvent, lineOf, loadLog, saveLog, stats } from '../src/journal.js';

const id = 'ab'.repeat(32), other = 'cd'.repeat(32), hash = 'ef'.repeat(32), replacement = '22'.repeat(32);
const el = () => ({ hidden: true, dataset: {}, style: { setProperty() {} }, classList: { toggle() {}, add() {}, remove() {}, contains() {} }, append() {}, remove() {} });
globalThis.document = { hidden: false, hasFocus: () => true, addEventListener() {}, getElementById: el, createElement: el };
globalThis.addEventListener = () => {};
globalThis.innerWidth = 900;

function setup(t, saved = []) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1.8e12 });
  const data = new Map([['lb.watch', JSON.stringify(saved)]]);
  const store = { get: k => data.get(k), set: (k, v) => data.set(k, v), del: k => data.delete(k) };
  const f = { cut: 3, tip: 104, log: [], parties: [], calls: [], status: { confirmed: false } };
  const src = {
    async fetchTx(i, opts) { return { status: await this.fetchTxStatus(i, opts), fee: 400, weight: 400 }; },
    async fetchTxStatus(i, opts) { f.calls.push([i, opts]); if (f.error) throw f.error; return f.status; } };
  const log = e => { f.log = addEvent(f.log, e.k === 'conf' ? confEvent(e) : { ...e, t: Date.now() }).list; };
  f.load = () => createWatch({ src, scene: { pool: new Map(), setStars() {} }, store, log, onChange: () => f.update?.(), celebrate: (...a) => f.parties.push(a),
    tip: () => f.tip, flight: () => false, proj: () => [{ feeRange: [f.cut] }, { feeRange: [1] }] });
  f.watch = f.load();
  f.run = async ms => { t.mock.timers.tick(ms); await new Promise(r => setImmediate(r)); };
  return f;
}

test('la comparación usa dos lecturas, distingue los huecos y nunca atribuye una causa', t => {
  const f = setup(t), w = f.watch;
  w.toggle(id, { rate: 4 });
  assert.equal(changeText(w.info(id)), '');
  w.remember();
  f.cut = 5;
  assert.equal(changeText(w.info(id)), 'Tu tarifa sigue en 4 sat/vB. El corte pasó de 3 a 5.');
  const reloaded = f.load();
  assert.equal(changeText(reloaded.info(id)), '', 'sin datos actuales no se inventa un cambio');
  assert.ok(reloaded.info(id).prev.gap);
  t.mock.timers.tick(120000);
  assert.match(changeText(w.info(id)), /sin seguimiento/);
});

test('la primera inclusión no cumple tres confirmaciones, desagrupar conserva pagos y notas', t => {
  const f = setup(t), w = f.watch;
  w.toggle(id, { confirmed: true, height: 104, hash });
  w.toggle(other, { confirmed: true, height: 101 });
  w.setNote(id, 'Mañana');
  assert.equal(w.group([id, other], '  Cobros\nde  hoy ', 3), true);
  assert.equal(w.group([id], '', 1), false);
  assert.equal(w.group([id], 'un grupo', 0), false);
  assert.equal(w.info(id).met, false);
  assert.equal(w.info(other).met, true);
  assert.deepEqual(paymentGroups(w.cards()), [{ name: 'Cobros de hoy', goal: 3, total: 2, met: 1 }]);
  const restored = f.load();
  assert.equal(restored.info(id).group, 'Cobros de hoy');
  f.tip = 106;
  assert.equal(restored.info(id).met, true);
  restored.ungroup('Cobros de hoy');
  assert.deepEqual(paymentGroups(restored.cards()), []);
  assert.equal(restored.info(id).n, 'Mañana');
  assert.equal(restored.list.length, 2);
  assert.equal(f.calls.length, 0);
});

test('reorganización: revisa solo el bloque afectado, descarta el dato antiguo y corrige historial y meta', async t => {
  const f = setup(t), w = f.watch;
  w.toggle(id, { rate: 4 }); w.toggle(other, { confirmed: true, height: 100 });
  w.group([id, other], 'Grupo', 3);
  f.status = { confirmed: true, height: 102, hash };
  w.onBlock(); await f.run(2500);
  assert.equal(w.info(id).met, true);
  assert.equal(stats(f.log).conf, 1);
  w.onBlock({ height: 102, id: replacement, reorg: true });
  assert.equal(w.info(id).review, 102);
  assert.equal(w.cards()[0].id, id);
  assert.equal(w.info(id).c, 0);
  assert.equal(w.info(other).c, 100);
  assert.equal(paymentGroups(w.cards())[0].met, 1);
  const restored = loadLog(saveLog({ off: false, list: f.log })).list;
  assert.equal(stats(restored).conf, 0);
  assert.equal(lineOf(restored[0]).tag, 'Volviendo a comprobar');
  await f.run(2500);
  assert.equal(w.info(id).review, 102, 'la respuesta del bloque antiguo no basta');
  f.status = { confirmed: true, height: 104, hash: 'aa'.repeat(32) };
  await f.run(25000);
  assert.equal(w.info(id).confs, 1);
  assert.equal(w.info(id).met, false);
  assert.equal(f.log.length, 1);
  assert.equal(f.log[0].h, 104);
  assert.equal(stats(f.log).conf, 1);
  assert.equal(f.parties.length, 1, 'sin segundo festejo al corregir el bloque');
  assert.ok(f.calls.every(([i, opts]) => i === id && opts.main === true));
  assert.equal(w.lastChecked, Date.now());
});

test('si el hash cambió al volver, un fallo mantiene la revisión hasta conocer el nuevo estado', async t => {
  const f = setup(t, [{ id, c: 104, hash, group: 'A', goal: 3 }]), w = f.watch;
  w.onBlocks([{ height: 104, id: replacement }]);
  f.error = new Error('sin red'); await f.run(2500);
  assert.equal(w.info(id).review, 104);
  assert.equal(w.lastChecked, 0);
  assert.equal(stats(f.log).conf, 0);
  f.error = null; await f.run(28000);
  assert.equal(w.info(id).st, 'pend');
  assert.equal(w.info(id).met, false);
  assert.equal(f.log[0].k, 'pending');
});

test('el formulario distingue la inclusión de la meta, permite editar y desagrupar sin borrar', t => {
  // El DOM mínimo para recorrer los controles como al abrir «Siguiendo».
  const node = tag => ({
    ...el(), tag, hidden: false, children: [], setAttribute(k, v) { this[k] = v; },
    append(...kids) { this.children.push(...kids); }, replaceChildren(...kids) { this.children = kids; },
    contains(n) { return this === n || this.children.some(k => k.contains(n)); },
    focus() { document.activeElement = this; },
  });
  document.createElement = node; document.createElementNS = (_, tag) => node(tag);
  t.after(() => { document.createElement = el; delete document.createElementNS; delete document.activeElement; });
  const f = setup(t), watch = f.watch;
  watch.toggle(id, { confirmed: true, height: 104, hash });
  let root;
  const panel = createFollow({ watch, tools: { isOpen: true, show(name, n) { root = n; } } });
  f.update = panel.update;
  panel.open();
  const flatten = e => [e, ...e.children.flatMap(flatten)];
  const find = fn => flatten(root).find(fn);
  const text = value => find(n => n.textContent === value);
  text('Agrupar pagos').onclick();
  find(n => n.placeholder === 'Cobros de hoy').value = 'Mañana';
  find(n => n.type === 'number').valueAsNumber = 3;
  const submit = () => find(n => n.tag === 'form').onsubmit({ preventDefault() {} });
  submit();
  assert.ok(text('Elige al menos un pago.'));
  find(n => n.type === 'checkbox').checked = true;
  submit();
  assert.ok(text('Incluida'));
  assert.ok(text('0 de 1 alcanzaron la meta de 3'));
  f.tip = 106; panel.update();
  assert.ok(text('Meta de 3 cumplida'));
  assert.ok(text('1 de 1 alcanzaron la meta de 3'));
  text('Editar').onclick();
  assert.equal(find(n => n.type === 'checkbox').checked, true);
  find(n => n.type === 'number').valueAsNumber = 6;
  submit();
  assert.ok(text('Incluida'));
  text('Desagrupar').onclick();
  assert.equal(watch.info(id).group, undefined);
  assert.ok(text('Confirmada'));
});

test('las etiquetas y la lectura guardada se validan y no viajan al servidor ni al historial', async t => {
  const f = setup(t, [{ id, c: 0, group: 'inválido', goal: 50000, prev: { at: 1.8e12, cut: '4', rate: 3 } }]), w = f.watch;
  assert.equal(w.info(id).group, '');
  assert.equal(w.info(id).prev, null);
  w.group([id], 'Pago privado', 2);
  f.status = { confirmed: true, height: 104, hash };
  w.onBlock(); await f.run(2500);
  assert.deepEqual(f.calls, [[id, { main: true }]]);
  assert.equal(JSON.stringify(f.log).includes('Pago privado'), false);
});

test('A → B → C en la misma altura: una respuesta tardía de B no restaura la confirmación', async t => {
  const f = setup(t, [{ id, c: 102, hash, group: 'Pagos', goal: 3 }]), w = f.watch;
  const current = '33'.repeat(32);
  let answer;
  f.status = new Promise(resolve => { answer = resolve; });
  w.onBlock({ height: 102, id: replacement, reorg: true });
  await f.run(2500);
  assert.equal(f.calls.length, 1, 'la consulta salió mientras B era el bloque vigente');
  w.onBlocks([{ height: 102, id: current }]);
  answer({ confirmed: true, height: 102, hash: replacement });
  await f.run(0);
  assert.equal(w.info(id).review, 102);
  assert.equal(w.info(id).confs, null);
  assert.equal(stats(f.log).conf, 0);
  assert.equal(paymentGroups(w.cards())[0].met, 0);
  f.status = { confirmed: true, height: 102, hash: current };
  await f.run(2500);
  assert.equal(w.info(id).confs, 3);
  assert.equal(stats(f.log).conf, 1);
  assert.equal(paymentGroups(w.cards())[0].met, 1);
});

test('A → B → A antes de consultar: la confirmación original vuelve a ser válida', async t => {
  const f = setup(t, [{ id, c: 102, hash, group: 'Pagos', goal: 3 }]), w = f.watch;
  w.onBlock({ height: 102, id: replacement, reorg: true });
  w.onBlock({ height: 102, id: hash, reorg: true });
  f.status = { confirmed: true, height: 102, hash };
  await f.run(2500);
  assert.equal(w.info(id).c, 102);
  assert.equal(w.info(id).met, true);
  assert.equal(stats(f.log).conf, 1);
  assert.equal(f.parties.length, 0);
});

test('la recarga conserva el hash esperado y una respuesta sin hash no resuelve la revisión', async t => {
  const f = setup(t, [{ id, c: 102, hash }]);
  f.watch.onBlock({ height: 102, id: replacement, reorg: true });
  const reloaded = f.load();
  f.status = { confirmed: true, height: 102 };
  await f.run(1500);
  assert.equal(reloaded.info(id).review, 102);
});
