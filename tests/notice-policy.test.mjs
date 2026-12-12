// node --test tests/notice-policy.test.mjs — reglas compartidas por los avisos locales y el sonido.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeIdb } from './helpers/fake-idb.mjs';
import { initNotices, getPolicy, preferences, scheduled, isQuiet, kindOfNotice,
  content, savePolicy, recent, history, record, syncFailed } from '../src/notice-policy.js';
import { show } from '../src/notify.js';
import { forgetSwLang } from '../src/swlang.js';
import { sinceVisit } from '../src/follow.js';

function device() {
  const map = new Map();
  const s = { frozen:false, locked:false, masked:false, map, get:k => map.get(k) ?? null,
    set(k, v) { map.set(k,v); return true; } };
  globalThis.indexedDB = fakeIdb();
  initNotices(s, () => s.masked, () => s.locked);
  return s;
}
const mirror = () => globalThis.indexedDB.dbs.get('lb')?.stores.get('kv').get('notices');
const slot = (from = '22:00', to = '06:00') => ({ on:true, from, to });
const at = (h,m) => new Date(2026, 4, 7, h, m, 59).getTime();
const tx = 'ef'.repeat(32);

test('valores seguros al empezar, al importar basura y con horas inválidas', () => {
  const empty = preferences();
  assert.equal(empty.history, false);
  assert.equal(empty.details, false);
  assert.equal(empty.network.on || empty.personal.on, false);
  for (const raw of ['-', null, '1', '[]', '{}', '{"details":"1","history":1}', '{"details":true}' + ' '.repeat(500)]) {
    assert.deepEqual(preferences(raw), empty);
  }
  for (const bad of ['24:00', '11:60', '8:47', null, ['07:00'], '10:01:22']) {
    const p = preferences(JSON.stringify({ personal:slot(bad, '07:04'), network:slot('16:26', bad) }));
    assert.deepEqual(p, empty);
  }
});

test('horas locales, intervalos [inicio, fin), madrugada y día completo', () => {
  const night = slot(), day = slot('06:00','22:00');
  for (const [h,m,want] of [[0,0,true],[5,59,true],[6,0,false],[21,59,false],[22,0,true],[23,59,true]]) {
    assert.equal(scheduled(night, at(h,m)), want);
    assert.equal(scheduled(day, at(h,m)), !want);
    assert.equal(scheduled(slot('13:30','13:30'), at(h,m)), true);
    assert.equal(scheduled({ ...day, on:false }, at(h,m)), false);
  }
  assert.equal(scheduled(night, NaN), false);
});

test('horario automático por familia, pruebas a mano y pantalla pública independientes', async () => {
  const s = device();
  await savePolicy({ network:slot(), personal:slot('06:00','22:00') });
  assert.equal(isQuiet('network', at(5,59)), true);
  assert.equal(isQuiet('personal', at(5,59)), false);
  assert.equal(isQuiet('network', at(6,0)), false);
  assert.equal(isQuiet('personal', at(6,0)), true);
  assert.deepEqual(await show('privado', { tag:isQuiet('network') ? 'lb-fee-hi' : tx }), { ok:false, why:'quiet' });
  s.masked = true;
  assert.equal(isQuiet('personal', at(5,59)), true);
  assert.equal(isQuiet('network', at(6,0)), false);
  assert.equal(isQuiet('test', at(6,0)), false);
  assert.equal(kindOfNotice('lb-test'), 'test');
  assert.equal(kindOfNotice('lb-fee-lo'), 'network');
  assert.equal(kindOfNotice('lb-fee-hi'), 'network');
  assert.equal(kindOfNotice(tx), 'personal');
  assert.equal(kindOfNotice('desconocido'), 'personal');
  assert.equal(await savePolicy({ details:true }), false);
});

test('ni texto, ni identificadores ocultos en el contenido mínimo, tampoco al presentar', async () => {
  const s = device();
  const opts = { body:'Privado', data:{ tx }, actions:[{ title:'Privado' }], tag:tx };
  for (const [tag, section] of [[tx,'following'],['lb-gone-' + tx,'following'],['lb-a-' + tx,'addresses'],
    ['lb-addr','addresses'],['lb-addr-more','addresses'], ['lb-w-' + tx,'addresses'],['lb-w-more','addresses'],
    ['lb-fee-lo','fee'],['lb-fee-hi','fee']]) {
    const m = content('Privado', { ...opts, tag });
    assert.equal(m.title, 'Live·Blocks');
    assert.deepEqual(m.options.data, { section });
    assert.equal(m.options.tag, 'lb-' + section);
    assert.doesNotMatch(JSON.stringify(m), /Privado|efefefef/);
  }
  assert.equal(await savePolicy({ details:true }), true);
  assert.deepEqual(content('Privado', opts), { title:'Privado', options:opts });
  s.masked = true;
  assert.doesNotMatch(JSON.stringify(content('Privado', opts)), /Privado|efefefef/);
});

test('historial optativo, metadatos mínimos y estados observables, fuera de la copia', async () => {
  const s = device();
  await record('personal', { ok:true });
  assert.equal(globalThis.indexedDB.opens, 0);
  assert.deepEqual(await history(), []);
  await savePolicy({ history:true, personal:slot(), network:slot('08:00','09:00'), note:'Privado' });
  assert.deepEqual(Object.keys(mirror()).sort(), ['details','events','history','personal']);
  assert.deepEqual(mirror().personal, slot());
  for (const r of [{ok:true, listed:true}, {ok:true, listed:false}, {ok:true}, {why:'quiet'}, {why:'default'}, {why:'error'}]) {
    await record('personal', { ...r, tx, note:'Privado' });
  }
  const events = await history();
  assert.deepEqual(events.map(e => e.state), ['failed','blocked','muted','requested','requested','listed']);
  for (const e of events) assert.deepEqual(e, { at:e.at - e.at % 60000, via:'local', kind:'personal', state:e.state });
  assert.doesNotMatch(JSON.stringify(mirror()), /Privado|efefefef/);
  assert.deepEqual(JSON.parse(s.map.get('lb.notices')), getPolicy());
  assert.doesNotMatch(s.map.get('lb.notices'), /events|Privado|efefefef/);
  s.masked = true;
  assert.deepEqual(await history(true), []);
  await record('personal', { ok:true });
  s.masked = false;
  assert.deepEqual(await history(), events);
  assert.deepEqual(await history(true), []);
  assert.deepEqual(mirror().events, []);
  await record('test', { ok:true });
  await savePolicy({ ...getPolicy(), history:false });
  assert.deepEqual(mirror().events, []);
  assert.equal(indexedDB.openConnections, 0);
});

test('solo los 30 más recientes de siete días, se descartan fechas futuras y valores extraños', async () => {
  const now = Math.floor(Date.now()/60000)*60000;
  const e = { at:now, kind:'personal', via:'push', state:'silent' };
  const rows = [{...e,tx}, {...e, at:now-7*86400000}, {...e, at:now+60000}, {...e, at:now-10},
    {...e,kind:tx}, {...e,via:tx}, {...e,state:tx}, null];
  assert.deepEqual(recent(rows, now), [e]);
  device();
  await savePolicy({ history:true });
  for (let i=0; i<35; i++) await record(i < 5 ? 'network' : 'personal', { ok:true });
  assert.equal(mirror().events.length, 30);
  assert.ok((await history()).every(r => r.kind === 'personal'));
  mirror().events.push(...rows);
  await history();
  assert.equal(mirror().events.length, 30);
});

test('sin datos locales ni permisos no se reactiva el historial tras borrar', async () => {
  const s = device();
  await savePolicy({ history:true });
  assert.equal(await forgetSwLang(), true);
  await record('test', { ok:true });
  assert.equal(indexedDB.dbs.size, 0);
  s.locked = true;
  assert.equal(await savePolicy({ history:true }), false);
  s.locked = false;
  s.frozen = true;
  assert.equal(await savePolicy({ details:true }), false);
  assert.equal(indexedDB.dbs.size, 0);
  assert.equal(indexedDB.openConnections, 0);
});

test('almacenamiento bloqueado o con error, aviso de fallo y ninguna alta persistente', async () => {
  const s = device();
  s.set = () => false;
  assert.equal(await savePolicy({ details:true }), false);
  assert.equal(syncFailed(), true);
  assert.equal(indexedDB.dbs.size, 0);
  device();
  globalThis.indexedDB = fakeIdb('fail');
  assert.equal(await savePolicy({ history:true }), false);
  assert.equal(await history(), null);
  Object.defineProperty(globalThis, 'indexedDB', { configurable:true, get:() => { throw new Error('SecurityError'); } });
  try { assert.equal(await savePolicy({ details:true }), false); }
  finally { delete globalThis.indexedDB; }
});

test('resumen de Siguiendo solo cuando consta un cambio comparable', () => {
  assert.equal(sinceVisit([]), '');
  assert.equal(sinceVisit([{ c:100 }, { review:true, prev:{ c:0 }, c:100 }, { prev:{ c:1 }, c:1 }]), '');
  const summary = sinceVisit([{ c:101, prev:{ c:0 } }, { prev:{ c:99 }, c:100 }, { gone:true, prev:{ gone:false } }]);
  assert.match(summary, /Nuevas inclusiones · 1/);
  assert.match(summary, /Otros pagos con cambios · 2/);
});
