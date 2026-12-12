// node --test tests/   (cálculos puros de «Siguiendo»)
import test from 'node:test';
import assert from 'node:assert/strict';
import { byUrgency, urgency, etaMinutes, etaText, stuckInfo, cleanNote, watchCsv, pickBackup, WATCH_MAX, NOTE_MAX } from '../src/follow-calc.js';

test('orden por urgencia: lo que pide atención, lo que antes entra, lo confirmado al final', () => {
  const l = [
    { id: 'conf-vieja', c: 900000 }, { id: 'cola-3', c: 0, i: 3 }, { id: 'nueva', c: 0, i: null }, { id: 'proximo', c: 0, i: 0 },
    { id: 'atascada-2', c: 0, i: 2, stuck: true }, { id: 'no-esta', c: 0, gone: true }, { id: 'cola-1', c: 0, i: 1 },
    { id: 'conf-nueva', c: 900010 }, { id: 'atascada-6', c: 0, i: 6, stuck: true },
  ];
  assert.deepEqual([...l].sort(byUrgency).map(w => w.id), ['no-esta', 'atascada-6', 'atascada-2', 'proximo', 'cola-1', 'cola-3', 'nueva', 'conf-nueva', 'conf-vieja']);
  assert.equal(urgency({ c: 5, gone: true, stuck: true }), 5);    // confirmada manda sobre todo lo demás
  // estable: dos iguales conservan su orden
  assert.deepEqual([{ id: 'a', c: 0, i: 0 }, { id: 'b', c: 0, i: 0 }].sort(byUrgency).map(w => w.id), ['a', 'b']);
});

test('ETA: bloques por delante × lo que tarda un bloque, redondeada y acotada', () => {
  assert.equal(etaMinutes(0), 10);
  assert.equal(etaMinutes(2), 30);
  assert.equal(etaMinutes(6), 70);
  assert.equal(etaMinutes(0, 12.2 * 60000), 10);                   // 12,2 → 10 (a 5 min)
  assert.equal(etaMinutes(3, 12.2 * 60000), 50);                   // 48,8 → 50
  assert.equal(etaMinutes(1, 60 * 60000), 40);                     // una racha lenta se acota a 20 min/bloque
  assert.equal(etaMinutes(1, 1000), 10);                           // y una rápida, a 5
  assert.equal(etaMinutes(0, 5 * 60000), 5);
  assert.equal(etaMinutes(null), null);
  assert.equal(etaMinutes(-1), null);
  assert.equal(etaMinutes(7, 600000, true), null);                 // al fondo de la cola: sin cifra
  assert.equal(etaMinutes(2, NaN), 30);
  assert.equal(etaText(10), '≈ 10 min');
  assert.equal(etaText(70), '≈ 1 h 10 min');
  assert.equal(etaText(120), '≈ 2 h');
  assert.equal(etaText(null), '');
});

test('atascada: más de 3 bloques sin entrar; baja: paga menos que el corte', () => {
  assert.deepEqual(stuckInfo({ h0: 100, tip: 103, i: 2, rate: 2, cut: 1 }), { waited: 3, stuck: false, low: false });
  assert.deepEqual(stuckInfo({ h0: 100, tip: 104, i: 2, rate: 0.5, cut: 1 }), { waited: 4, stuck: true, low: true });
  assert.deepEqual(stuckInfo({ h0: 100, tip: 110, i: 0, rate: 0.5, cut: 1 }), { waited: 10, stuck: false, low: false });   // ya entra en el próximo
  assert.deepEqual(stuckInfo({ h0: 0, tip: 110, i: 3, rate: 5, cut: 1 }), { waited: 0, stuck: false, low: false });        // no se sabe desde cuándo
  assert.equal(stuckInfo({ h0: 100, tip: 105, i: null, rate: null, cut: 1 }).stuck, true);
  assert.equal(stuckInfo({ h0: 120, tip: 110, i: 3 }).waited, 0);
});

test('nota: una línea corta, sin caracteres de control', () => {
  assert.equal(cleanNote('  pago\n del\talquiler  '), 'pago del alquiler');
  assert.equal(cleanNote('x'.repeat(100)).length, NOTE_MAX);
  assert.equal(cleanNote(null), '');
  assert.equal(cleanNote({}), '');
  assert.equal(cleanNote('<b>hola</b>'), '<b>hola</b>');           // es texto: se pinta con textContent
  assert.equal(WATCH_MAX, 20);
});

test('CSV: comillas, separadores y fórmulas neutralizadas', () => {
  const id = 'a'.repeat(64);
  const csv = watchCsv([{ id, c: 900001, t: Date.UTC(2026, 0, 2, 3, 4, 5), ct: Date.UTC(2026, 0, 2, 3, 30, 0), n: 'pago, "alquiler"' }, { id: 'b'.repeat(64), c: 0, n: '=HYPERLINK("x")' }, { id: 'c'.repeat(64), c: 1, gone: true }]);
  const rows = csv.trimEnd().split('\r\n');
  assert.equal(rows[0], 'txid,estado,bloque,seguida_desde,confirmada,nota');
  assert.equal(rows[1], `${id},confirmada,900001,2026-01-02T03:04:05.000Z,2026-01-02T03:30:00.000Z,"pago, ""alquiler"""`);
  assert.equal(rows[2], `${'b'.repeat(64)},sin confirmar,,,,"'=HYPERLINK(""x"")"`);
  assert.equal(rows[3], `${'c'.repeat(64)},confirmada,,,,`);
  assert.equal(rows.length, 4);
});

test('copia de seguridad: solo claves conocidas, texto y tamaño razonable', () => {
  const keys = ['lb.theme', 'lb.watch'];
  assert.deepEqual(pickBackup({ app: 'live-blocks', data: { 'lb.theme': 'light', 'lb.api': 'http://mi-nodo.local', 'lb.watch': 7, otra: 'x' } }, keys), { 'lb.theme': 'light' });
  assert.deepEqual(pickBackup({ app: 'live-blocks', data: { 'lb.watch': 'x'.repeat(9000) } }, keys), {});
  const maxList = 'x'.repeat(24000);
  const data = { 'lb.watch': maxList, 'lb.theme': 'x'.repeat(8001), 'lb.log': 'actividad' };
  const restore = () => pickBackup({ app: 'live-blocks', data }, keys, 8000, { 'lb.watch': 24000 });
  assert.deepEqual(restore(), { 'lb.watch': maxList });
  data['lb.watch'] += 'x';
  assert.deepEqual(restore(), {});
  assert.equal(pickBackup({ app: 'otra', data: {} }, keys), null);
  assert.equal(pickBackup([], keys), null);
  assert.equal(pickBackup(null, keys), null);
  assert.equal(pickBackup({ app: 'live-blocks', data: 'x' }, keys), null);
});

test('nextStep: del estado al consejo, y frases de 14 palabras o menos', async () => {
  const { nextStep, nextStepText } = await import('../src/follow-calc.js');
  const { words } = await import('../src/learn-text.js');
  assert.equal(nextStep(null), null);
  assert.equal(nextStep({ conf: 1 }), 'conf'); assert.equal(nextStep({ conf: 5 }), 'conf');
  assert.equal(nextStep({ conf: 6 }), 'done'); assert.equal(nextStep({ conf: 900000 }), 'done');
  assert.equal(nextStep({ conf: true }), 'mined');                       // confirmada, sin saber cuántas
  assert.equal(nextStep({ conf: 2, gone: true, i: 3 }), 'conf');         // confirmada manda sobre todo
  assert.equal(nextStep({ gone: true, i: 0 }), 'gone');
  assert.equal(nextStep({}), null); assert.equal(nextStep({ i: null }), null); assert.equal(nextStep({ i: -1 }), null);
  assert.equal(nextStep({ i: 0, low: true, stuck: true }), 'next');      // entra en el próximo: esperar
  assert.equal(nextStep({ i: 2 }), 'queue');
  assert.equal(nextStep({ i: 2, low: true, rbf: true }), 'rbf');
  assert.equal(nextStep({ i: 2, stuck: true, rbf: false }), 'cpfp');
  assert.equal(nextStep({ i: 7, rest: true }), 'bump');                  // no se sabe si señaliza RBF
  assert.equal(nextStep({ i: 1, low: true }), 'bump');
  for (const k of ['mined', 'conf', 'done', 'gone', 'next', 'queue', 'rbf', 'cpfp', 'bump']) {
    const t = nextStepText(k, k === 'done' ? 123456 : 3);
    assert.ok(t.length > 10 && words(t) <= 14, `${k}: ${words(t)} palabras`);
    assert.ok(!/seguro|garantiz|en \d+ min/i.test(t), `${k}: promete`);
  }
  assert.match(nextStepText('conf', 1), /1 confirmación\./); assert.match(nextStepText('conf', 3), /3 confirmaciones\./);
  assert.match(nextStepText('done', 123456), /123\.456 confirmaciones/);
  assert.equal(nextStepText(null), ''); assert.equal(nextStepText('otra'), '');
});
