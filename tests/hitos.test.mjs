// Pruebas de src/hitos.js: qué bloques son un hito y cuáles no. Sin dependencias:
//   node tests/hitos.test.mjs
// Sale con código 1 si algo falla.
import { milestones, pickHito } from '../src/hitos.js';

const id = n => String(n).padStart(64, '0');
const mk = (h, fees = 5e6, med = 2, n = 3000) => ({ id: id(h), height: h, tx_count: n, extras: { totalFees: fees, medianFee: med } });
const win = (top, f = mk) => Array.from({ length: 15 }, (_, i) => f(top - i));
const top = 978731, only = (x, y) => h => (h === top ? x : y ?? mk(h));
const cases = [
  ['un bloque cualquiera no es un hito', milestones(mk(top), win(top)), r => r.length === 0],
  ['altura redonda', milestones(mk(979000), win(979000)), r => r.length === 1 && r[0] === 'Altura redonda: #979.000'],
  ['ajuste de dificultad (múltiplo de 2016)', milestones(mk(979776), win(979776)), r => r.length === 1 && /^Ajuste de dificultad/.test(r[0])],
  ['halving: el subsidio nuevo, sin repetir «altura redonda»', milestones(mk(1050000), win(1050000)), r => r.length === 1 && /1,5625 ₿$/.test(r[0])],
  ['faltan 100 para el halving', milestones(mk(1049900), win(1049900)), r => r[0] === 'Faltan 100 bloques para el halving'],
  ['falta 1', milestones(mk(1049999), win(1049999)), r => r[0] === 'Falta 1 bloque para el halving'],
  ['faltan 99: nada', milestones(mk(1049901), win(1049901)), r => r.length === 0],
  ['bloque vacío', milestones(mk(978700, 0, 0, 1), win(978705)), r => r.length === 1 && /^Bloque vacío/.test(r[0])],
  ['récord de fees claro (×1,8) entre 15', milestones(mk(top, 9e6), win(top, only(mk(top, 9e6)))), r => r.length === 1 && r[0] === 'El que más fees recoge de los últimos 15 bloques'],
  ['récord por poco (×1,1): no se anuncia', milestones(mk(top, 5.5e6), win(top, only(mk(top, 5.5e6)))), r => r.length === 0],
  ['el más caro (mediana)', milestones(mk(top, 5e6, 12), win(top, only(mk(top, 5e6, 12)))), r => r.length === 1 && /^El más caro de los últimos 15 bloques \(mediana ~12 sat\/vB\)$/.test(r[0])],
  ['con pocos bloques en memoria no hay récords', milestones(mk(top, 9e6), [mk(top, 9e6), mk(top - 1)]), r => r.length === 0],
  ['un bloque que no está entre los recientes no tiene récords', milestones(mk(900001, 9e9), win(top)), r => r.length === 0],
  ['los bloques de la última visita (sin confirmar aún) no cuentan', milestones({ ...mk(979000), stale: true }, win(979000)), r => r.length === 0],
  ['sin datos: nada, sin romper', [milestones(null), milestones({}), milestones({ height: 'x' })], r => r.every(x => x.length === 0)],
  // pickHito: la nota al anunciar un bloque, contando los que llegaron en pausa o con la pestaña oculta
  ['en vivo, sin nada pendiente: el hito del propio bloque, tal cual', pickHito(mk(979000), [], win(979000)), r => r.text === 'Altura redonda: #979.000' && r.mine && r.height === 979000],
  ['un bloque cualquiera y nada pendiente: sin nota', [pickHito(mk(top), [], win(top)), pickHito(mk(top), [mk(top)], win(top)), pickHito(null, [], [])], r => r.every(x => x === null)],
  ['llegó en pausa un bloque redondo y luego otro: al volver se dice, sin repetir la altura', pickHito(mk(979001), [mk(979000), mk(979001)], win(979001)),
    r => r.text === 'Altura redonda: #979.000' && !r.mine && r.height === 979000],
  ['un ajuste de dificultad que se perdió va con su altura delante', pickHito(mk(979778), [mk(979776), mk(979777), mk(979778)], win(979778)),
    r => r.text === '#979.776 · Ajuste de dificultad: aquí empieza un periodo nuevo' && !r.mine],
  ['el halving llegó en pausa y detrás otro bloque: no se pierde', pickHito(mk(1050001), [mk(1050000), mk(1050001)], win(1050001)), r => /^#1\.050\.000 · Halving: .*1,5625 ₿$/.test(r.text)],
  ['una cuenta atrás que se perdió ya no es verdad: no se dice', pickHito(mk(1049902), [mk(1049900), mk(1049901)], win(1049902)), r => r === null],
  ['…pero el halving de ahora sí, aunque antes se perdiera «Falta 1»', pickHito(mk(1050000), [mk(1049999), mk(1050000)], win(1050000)), r => r.mine && /^Halving/.test(r.text)],
  ['gana el más notable: un ajuste perdido antes que el «bloque vacío» de ahora', pickHito(mk(979777, 0, 0, 1), [mk(979776)], win(979777)),
    r => /^#979\.776 · Ajuste/.test(r.text)],
  ['a igual clase, el del bloque que se anuncia', pickHito(mk(979001, 0, 0, 1), [mk(978999, 0, 0, 1)], win(979001)), r => r.mine && /^Bloque vacío/.test(r.text)],
  ['entre dos perdidos de la misma clase, el más reciente', pickHito(mk(979002), [{ ...mk(978999), tx_count: 1 }, { ...mk(979001), tx_count: 1 }], win(979002)), r => r.text === '#979.001 · Bloque vacío: solo la coinbase'],
  ['un bloque perdido que ya no está en la cadena (reorg, otro servidor) no cuenta', [pickHito(mk(top), [mk(979000)], win(top)), pickHito(mk(979001), [mk(979000)], win(979001, h => (h === 979000 ? { ...mk(h), stale: true } : mk(h))))],
    r => r.every(x => x === null)],
  ['el mismo bloque apuntado dos veces, o el que se anuncia, no se duplica', pickHito(mk(979000), [mk(979000), mk(979000)], win(979000)), r => r.mine && r.text === 'Altura redonda: #979.000'],
  ['récord de fees de un bloque que se perdió: con su altura', pickHito(mk(top), [mk(top - 2, 9e6)], win(top, h => (h === top - 2 ? mk(h, 9e6) : mk(h)))), r => r.text === `#978.729 · El que más fees recoge de los últimos 15 bloques`],
];
let bad = 0;
for (const [name, got, ok] of cases) { const pass = ok(got); if (!pass) bad++; console.log((pass ? '✓ ' : '✗ ') + name + (pass ? '' : '  → ' + JSON.stringify(got))); }
console.log(bad ? `${bad} fallos` : `${cases.length} casos bien`);
process.exit(bad ? 1 : 0);
