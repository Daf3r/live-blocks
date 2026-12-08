import { T, N, tr } from './i18n.js';
import { nf } from './format.js';
// «Qué parece esta tx»: el tipo que le daría quien analiza la cadena, con su confianza y lo que se ve.
// Función pura, sin red. Solo describe la forma: nunca dice quién la hizo ni lo da por seguro, y no
// nombra a ningún servicio real. Reglas y fuentes en docs/analisis-de-cadena.md (sección 3):
//   · coinjoin: Schnoering y Vazirgiannis 2023 (Whirlpool, WabiSabi, JoinMarket) y Svenda et al. 2026
//     (mínimo de entradas de WabiSabi y filtros de falsos positivos: sin RBF, con salidas Taproot);
//   · Lightning: BOLT 3 (nLockTime con byte alto 0x20 y nSequence con byte alto 0x80 en el cierre
//     forzado; el cooperativo, versión 2 y un 2-de-2, se confunde con cualquier otro 2-de-2);
//   · datos: sobre «OP_0 OP_IF» (inscripciones), OP_RETURN OP_13 (Runes), BIP 47 (notificación);
//   · forma: consolidación y pago por lotes con los cocientes de mempool.space (5:1).
//   · colaboración: Stonewall / Stonewall x2 por su reparto exacto, y PayJoin (Stowaway) solo como
//     sospecha, con una regla estrecha que no da falsos positivos en la muestra (ver payjoinOf);
//   · PQSB: firmas poscuánticas experimentales, por la huella de su script (script.js).
// Lo que no se puede ver con una tx, no se intenta: la mayoría de los payjoins, MuSig2/FROST por clave
// y silent payments son indistinguibles de un pago corriente por diseño.

const POOLS = [100000, 1000000, 5000000, 50000000, 2500000, 25000000];     // Whirlpool (Samourai) y Ashigaru (0,025 y 0,25 ₿)
const keyOf = o => o.address || o.script || '';
// denominaciones estándar de WabiSabi (DenominationBuilder.cs): 2ⁿ, 3ⁿ, 2·3ⁿ, 10ⁿ, 2·10ⁿ, 5·10ⁿ, desde 5.000 sats
const pow = (v, b) => { if (!(v >= 1) || v % 1) return false; while (v % b === 0) v /= b; return v === 1; };
export const stdDenom = v => v >= 5000 && Number.isSafeInteger(v) && (pow(v, 2) || pow(v, 3) || (v % 2 === 0 && pow(v / 2, 3))
  || pow(v, 10) || (v % 2 === 0 && pow(v / 2, 10)) || (v % 5 === 0 && pow(v / 5, 10)));

// Coinjoin por la forma. → null o { kind: 'whirlpool'|'wabisabi'|'equal', strong, outs: [índices], value, n }
// strong = false: podría serlo (3 o 4 salidas iguales); no cambia la nota, solo se dice.
export function coinjoinOf(tx) {
  if (!tx || !Array.isArray(tx.vin) || !Array.isArray(tx.vout) || tx.vin.length < 2) return null;
  const ins = tx.vin;
  if (!ins.every(i => i.type || i.script)) return null;
  const pay = tx.vout.map((o, n) => ({ ...o, n })).filter(o => o.type !== 'op_return' && o.value > 0 && o.type !== 'anchor');
  const inKeys = new Set(ins.map(keyOf));
  // nadie que mezcle repite dirección: ni entre salidas, ni de una entrada a una salida
  if (new Set(pay.map(keyOf)).size !== pay.length || pay.some(o => inKeys.has(keyOf(o)))) return null;
  const by = new Map();
  for (const o of pay) by.set(o.value, (by.get(o.value) || []).concat(o));
  let best = null;
  for (const g of by.values()) if (!best || g.length > best.length || g.length === best.length && g[0].value > best[0].value) best = g;
  if (!best) return null;
  const nums = l => l.map(o => o.n), n = best.length, v = best[0].value;
  if (ins.length === 5 && tx.vout.length === 5 && n === 5 && POOLS.includes(v) && inKeys.size === 5) return { kind: 'whirlpool', strong: true, outs: nums(best), value: v, n };
  // WabiSabi: muchas entradas, la mayoría de salidas en denominaciones estándar y repetidas, solo
  // P2WPKH/P2TR (con alguna Taproot), sin RBF
  if (ins.length >= 15 && pay.length >= 10 && inKeys.size >= 10 && Math.min(...pay.map(o => o.value)) >= 5000
    && pay.every(o => o.type === 'v0_p2wpkh' || o.type === 'v1_p2tr') && pay.some(o => o.type === 'v1_p2tr')
    && ins.every(i => i.sequence == null || i.sequence >= 0xfffffffe)) {
    const std = pay.filter(o => stdDenom(o.value)), rep = pay.filter(o => by.get(o.value).length >= 2);
    if (std.length >= (pay.length - 1) / 2 && rep.length >= pay.length / 3) return { kind: 'wabisabi', strong: true, outs: nums(rep), value: v, n, denoms: new Set(rep.map(o => o.value)).size };
  }
  // salidas iguales a direcciones distintas, de al menos tantas direcciones de entrada (JoinMarket y parecidos)
  if (n >= 3 && v >= 5000 && pay.length <= 2 * n + 1 && inKeys.size >= n) return { kind: 'equal', strong: n >= 5, outs: nums(best), value: v, n };
  return null;
}

// --- formas de colaboración (Samourai/Ashigaru) y piezas que cuadran solas. Solo importes y direcciones:
// nada aquí sabe quién firmó. Calibrado con las 6.637 txs de los bloques 978704 a 978706 (sección 9 de
// docs/analisis-de-cadena.md; tests/tools/calibrate.mjs lo repite y tests/fixtures/calibracion-formas.json
// guarda lo que salió).
const zeros = v => { let n = 0; while (v > 0 && v % 10 === 0) { v /= 10; n++; } return n; };
const MIN_SW = 5000;           // sats: por debajo, «dos salidas iguales» son polvo o sellos de protocolo
const known = tx => tx.vin.every(i => (i.type || i.script) && Number.isSafeInteger(i.value) && i.value > 0);
// sumas de todos los subconjuntos (máscara → suma); n ≤ 16
const subsetSums = vals => { const s = new Float64Array(1 << vals.length); for (let m = 1; m < s.length; m++) { const low = m & -m; s[m] = s[m ^ low] + vals[31 - Math.clz32(low)]; } return s; };
const bitsOf = m => { const l = []; for (let k = 0; m; k++, m >>>= 1) if (m & 1) l.push(k); return l; };

// Stonewall (una cartera) o Stonewall x2 (dos que colaboran): siempre 4 salidas, dos de ellas del mismo
// importe (el pago y su señuelo) a direcciones nuevas, y las entradas en dos grupos que cubren cada uno
// ese importe; cada grupo se lleva una salida igual y un cambio y paga la MITAD de la comisión. Esa
// mitad exacta es la firma: en la muestra, las 2 txs con 4 salidas y un par igual la cumplen y ningún
// otro reparto la cumple por casualidad (la ventana es de 1 sat). Las entradas de una misma dirección van
// siempre al mismo grupo, como hace el wallet. Por la forma no se distingue una cartera de dos.
// → null o { strong, value, outs: [índices de las iguales], groups: [[entradas], [entradas]] | null, half }
//   strong = false: la forma (4 salidas, un par igual) sin el reparto a medias: «parecido a Stonewall».
export function stonewallOf(tx) {
  if (!tx || !Array.isArray(tx.vin) || !Array.isArray(tx.vout) || tx.vin.length < 2 || tx.vout.length !== 4 || !known(tx)) return null;
  const outs = tx.vout.map((o, n) => ({ ...o, n }));
  if (outs.some(o => !(o.value > 0) || o.type === 'op_return' || o.type === 'anchor' || !keyOf(o))) return null;
  const inKeys = new Set(tx.vin.map(keyOf));
  if (new Set(outs.map(keyOf)).size !== 4 || outs.some(o => inKeys.has(keyOf(o)))) return null;
  const by = new Map();
  for (const o of outs) by.set(o.value, (by.get(o.value) || []).concat(o.n));
  if ([...by.values()].some(l => l.length > 2)) return null;
  const pairs = [...by].filter(([v, l]) => l.length === 2 && v >= MIN_SW).sort((a, b) => b[0] - a[0]);
  if (!pairs.length) return null;
  const [E, eq] = pairs[0], rest = outs.filter(o => o.value !== E).map(o => o.value);
  const fee = tx.vin.reduce((s, i) => s + i.value, 0) - outs.reduce((s, o) => s + o.value, 0);
  const res = { strong: false, value: E, outs: eq, groups: null, half: 0 };
  // grupos completos por dirección, y el reparto: un lado se lleva E + rest[0], el otro E + rest[1]
  const at = new Map(), groups = [];
  tx.vin.forEach((x, k) => { const key = keyOf(x); if (!at.has(key)) { at.set(key, groups.length); groups.push({ v: 0, ins: [] }); } groups[at.get(key)].v += x.value; groups[at.get(key)].ins.push(k); });
  if (fee < 0 || groups.length < 2 || groups.length > 16) return res;
  const S = subsetSums(groups.map(g => g.v)), side = E + rest[0], full = (1 << groups.length) - 1;
  for (let m = 1; m < full; m++) {
    const a = S[m] - side, b = fee - a;                  // lo que sobra en cada lado: su parte de la comisión
    if (a >= 0 && b >= 0 && Math.abs(a - b) <= 1) {
      const pick = new Set(bitsOf(m)), ga = [], gb = [];
      groups.forEach((g, k) => (pick.has(k) ? ga : gb).push(...g.ins));
      return { ...res, strong: true, groups: [ga.sort((x, y) => x - y), gb.sort((x, y) => x - y)], half: Math.floor(fee / 2) };
    }
  }
  return res;
}

// PayJoin del tipo Stowaway: quien cobra pone una entrada y se lleva esa entrada más el pago. Con 2
// entradas y 2 salidas queda una salida mayor que cualquier entrada… igual que en la mitad de los pagos
// normales que necesitan sus dos monedas (107 de 212 en la muestra), así que eso solo no vale. Lo que sí
// separa: esa salida NO es redonda y la diferencia con una de las entradas SÍ (el importe pagado suele
// serlo). En la muestra: 0 de 212; con la salida redonda también, 4 (pagos redondos con una entrada
// redonda), y por eso se exige que no lo sea. Un Stowaway de importes todos redondos no se ve: es un
// falso negativo a sabiendas. Nunca pasa de «posible».
// → null o { big: índice de la salida, recv: índice de la entrada de quien cobraría, pay: importe }
export function payjoinOf(tx) {
  if (!tx || !Array.isArray(tx.vin) || !Array.isArray(tx.vout) || tx.vin.length !== 2 || tx.vout.length !== 2 || !known(tx)) return null;
  const [a, b] = tx.vin, keys = new Set([keyOf(a), keyOf(b)]);
  if (keys.size !== 2 || tx.vout.some(o => !(o.value > 0) || !keyOf(o) || keys.has(keyOf(o))) || keyOf(tx.vout[0]) === keyOf(tx.vout[1])) return null;
  const big = tx.vout.findIndex(o => o.value > a.value && o.value > b.value);
  if (big < 0 || zeros(tx.vout[big].value) >= 3) return null;
  for (const recv of [0, 1]) {
    const pay = tx.vout[big].value - tx.vin[recv].value;
    if (pay >= 1000 && zeros(pay) >= 3) return { big, recv, pay };
  }
  return null;
}

// Una parte de la tx que cuadra sola, sin comisión: una entrada que sale igual en una salida, o varias
// entradas que suman justo lo que unas salidas (≤ 16 por lado). Quien analiza la separa del resto como un
// simple traspaso. Solo importes de 5.000 sats o más: por debajo están los sellos de inscripciones y
// tokens (546, 600…), que coinciden por diseño. En la muestra (sin contar inscripciones, Runes y txs a
// la misma dirección): 15 de 6.637 txs, 14 con una moneda que pasa entera mientras otra paga la comisión
// y 1 con una entrada que vale justo lo que dos salidas iguales. Con varias entradas, solo si la parte
// que cuadra es la única de su tamaño (si no, son importes redondos que cuadran de muchas formas).
// → null o { ins: [índices], outs: [índices], value, sum } (sum: las salidas suman el importe; si no,
//   cada una de ellas vale lo mismo que la entrada)
export function matchOf(tx) {
  if (!tx || !Array.isArray(tx.vin) || !Array.isArray(tx.vout) || tx.vin.length < 2 || !known(tx)) return null;
  const inKeys = new Set(tx.vin.map(keyOf));
  const outs = tx.vout.map((o, n) => ({ v: o.value, n, ok: o.value >= MIN_SW && o.type !== 'op_return' && !inKeys.has(keyOf(o)) })).filter(o => o.ok);
  if (!outs.length || tx.vout.filter(o => o.value > 0 && o.type !== 'op_return').length < 2) return null;
  const at = new Map();
  for (const o of outs) at.set(o.v, (at.get(o.v) || []).concat(o.n));          // si hay dos salidas iguales, las dos
  for (let k = 0; k < tx.vin.length; k++) if (tx.vin[k].value >= MIN_SW && at.has(tx.vin[k].value)) return { ins: [k], outs: at.get(tx.vin[k].value), value: tx.vin[k].value, sum: false };
  const ins = tx.vin.map((i, k) => ({ v: i.value, n: k })).filter(i => i.v >= MIN_SW);
  if (ins.length < 2 || outs.length < 2 || ins.length > 16 || outs.length > 16) return null;
  const SO = subsetSums(outs.map(o => o.v)), SI = subsetSums(ins.map(i => i.v)), want = new Map();
  const allI = (1 << ins.length) - 1, allO = (1 << outs.length) - 1;
  for (let m = 1; m < allO; m++) if (!want.has(SO[m])) want.set(SO[m], m);
  // la más pequeña, y solo si es la única de su tamaño: si varias cuadran igual (importes redondos, como
  // 4 × 1.000.000 en un Stonewall de ejemplo), no se sabe qué parte «se lee aparte» y no se dice nada
  let best = null, ties = 0;
  for (let m = 1; m <= allI; m++) {
    const o = want.get(SI[m]);
    if (o === undefined || m === allI && ins.length === tx.vin.length) continue;
    const size = bitsOf(m).length + bitsOf(o).length;
    if (!best || size < best.size) { best = { size, m, o }; ties = 0; } else if (size === best.size) ties++;
  }
  return best && !ties ? { ins: bitsOf(best.m).map(k => ins[k].n), outs: bitsOf(best.o).map(k => outs[k].n), value: SI[best.m], sum: true } : null;
}

const INFO = {
  'cj-whirlpool': [N`Coinjoin de 5 × 5 (tipo Whirlpool)`, N`Cinco personas aportan una moneda y se llevan una igual: cada salida puede ser de cualquiera de las cinco entradas.`],
  'cj-wabisabi': [N`Coinjoin de denominaciones (tipo WabiSabi)`, N`Muchas personas juntan monedas y salen importes estándar repetidos: dentro de cada importe no se sabe qué salida es de quién.`],
  'cj-equal': [N`Coinjoin de salidas iguales (tipo JoinMarket)`, N`Varias salidas idénticas a direcciones distintas: entre ellas no se sabe cuál es de quién; las demás suelen ser cambios, y esos sí se pueden seguir.`],
  'cj-maybe': [N`Podría ser un coinjoin pequeño`, N`Tres o cuatro salidas iguales a direcciones distintas: puede ser un coinjoin o un pago repetido a varias personas.`],
  'ln-force': [N`Cierre forzado de un canal Lightning`, N`Se reconoce siempre: delata que había un canal, cuánto tenía y cómo se repartió al cerrar.`],
  'ln-coop': [N`Posible cierre cooperativo de un canal Lightning`, N`Gasta una multifirma de 2 de 2 con la forma de un cierre; otras multifirmas de dos se ven igual.`],
  htlc: [N`Gasto de un contrato con hash y plazo (HTLC)`, N`Lo usan Lightning y los intercambios atómicos: el mismo hash aparece en la otra parte del intercambio y las enlaza.`],
  multisig: [N`Gasto de una multifirma`, N`Al gastar se publican todas las claves y la regla: eso distingue a quien la usa del resto.`],
  inscription: [N`Inscripción (Ordinals)`, N`Lleva datos en el testigo: el contenido es público para siempre y marca el tipo de uso.`],
  runes: [N`Operación de Runes`, N`Un OP_RETURN con la marca de Runes: es un movimiento de tokens y sus datos se leen enteros.`],
  bip47: [N`Notificación de un código de pago (BIP 47)`, N`Avisa a quien cobra de un código de pago: enlaza al que paga con ese código a la vista de todos.`],
  self: [N`Movimiento a la misma dirección`, N`Todo vuelve a las direcciones de entrada: no hay ningún pago a otra persona, y se ve.`],
  consolidation: [N`Consolidación`, N`Muchas monedas se juntan en una o dos: todas quedan enlazadas como del mismo dueño.`],
  batch: [N`Pago por lotes`, N`Una o pocas entradas pagan a muchos: todos los que cobran quedan enlazados al mismo pagador.`],
  sweep: [N`Pago sin cambio (o traspaso)`, N`Una sola salida: o se pagó todo de una vez, o se movió a otra cartera; no hay cambio que buscar.`],
  simple: [N`Pago con cambio`, N`La forma más común: un pago y la vuelta. Saber cuál es cuál es lo que buscan las heurísticas del cambio.`],
  multi: [N`Pago a varios`, N`Tres o cuatro salidas: varios pagos o pagos con cambio; cuanto más se parezcan, menos se distinguen.`],
  other: [N`Sin forma típica`, N`No encaja en ninguna forma conocida; eso también es raro y puede llamar la atención.`],
  pqsb: [N`Posible firma poscuántica experimental (PQSB)`, N`Firmas de un solo uso basadas en hashes, hechas con el Script de hoy para aguantar a un ordenador cuántico. El propio proyecto dice que es experimental y que no está auditado: no se puede dar por hecho que proteja.`],
  stonewall: [N`Stonewall (o Stonewall x2)`, N`Parece un pago por lotes, pero dos salidas iguales esconden cuál es el pago. Puede ser de una cartera (Stonewall) o de dos que colaboran (Stonewall x2): por la forma no se distingue.`],
  'stonewall-like': [N`Parecido a un Stonewall`, N`Cuatro salidas, dos de ellas iguales, pero sin el reparto exacto de un Stonewall: también puede ser un pago a varios.`],
  payjoin: [N`Posible PayJoin (tipo Stowaway)`, N`Quien cobra pondría también una entrada: entonces las entradas no son de un solo dueño y lo pagado no es ninguna de las salidas. Por la forma solo se sospecha.`],
};
const msOf = k => { const [m, n] = k.split('/'); return T`${m} de ${n}`; };      // '2/3' → «2 de 3»
const CONF = { alta: N`confianza alta`, media: N`confianza media`, baja: N`confianza baja` };
export const confText = c => tr(CONF[c] || '');

// classify(tx) → { id, label, conf, means, ev: [texto], traits: [texto], cj } o null
export function classify(tx) {
  if (!tx || !Array.isArray(tx.vin) || !Array.isArray(tx.vout) || !tx.vin.length || !tx.vout.length || tx.vin.some(i => i.coinbase)) return null;
  const ins = tx.vin, nIn = tx.nIn ?? ins.length;
  const pay = tx.vout.filter(o => o.type !== 'op_return' && o.value > 0 && o.type !== 'anchor');
  const ev = [], traits = [];
  let id = null, conf = 'media';
  const set = (i, c) => { if (!id) { id = i; conf = c; } };
  const cj = coinjoinOf(tx);
  if (cj) {
    if (cj.kind === 'whirlpool') ev.push(T`5 entradas de 5 direcciones y 5 salidas de ${nf.format(cj.value)} sats, la denominación de un pozo conocido.`);
    else if (cj.kind === 'wabisabi') ev.push(T`${nf.format(ins.length)} entradas; ${nf.format(cj.outs.length)} salidas en ${nf.format(cj.denoms)} importes estándar repetidos (potencias de 2, de 3 y de 10).`, T`Sin RBF, salidas solo SegWit y Taproot, todas a direcciones distintas.`);
    else ev.push(T`${cj.n} salidas de ${nf.format(cj.value)} sats a direcciones distintas, con entradas de al menos ${cj.n} direcciones.`);
    set(cj.kind === 'equal' && !cj.strong ? 'cj-maybe' : 'cj-' + cj.kind, cj.kind === 'whirlpool' ? 'alta' : cj.strong ? 'media' : 'baja');
  }
  // PQSB (script.js): antes que Lightning, porque su número de un solo uso va en nLockTime y nSequence
  // y alguna vez podría caer en las marcas de un cierre de canal
  const lt = tx.locktime >>> 0, s0 = ins[0]?.sequence >>> 0, pq = ins.find(i => i.pq)?.pq;
  if (pq) {
    ev.push(pq.kind === 'segwit'
      ? T`Gasta un script de ${nf.format(pq.bytes)} bytes con ${pq.sep} OP_CODESEPARATOR y ${pq.csv} OP_CHECKSIGVERIFY, y ${pq.items} elementos en el testigo.`
      : T`Gasta un script no estándar de ${nf.format(pq.bytes)} bytes con ${pq.sep} OP_CODESEPARATOR y ${pq.csv} OP_CHECKSIGVERIFY, firmado en el scriptSig, sin testigo.`);
    if (pq.kind === 'segwit' && s0 >>> 31 && s0 < 0xfffffffd && lt >= 500000000) ev.push(T`nLockTime y nSequence con valores fuera de lo normal: el esquema los usa como número de un solo uso.`);
    ev.push(T`Ninguna de las 26.118 entradas de la muestra de calibración lleva un solo OP_CODESEPARATOR.`);
    set('pqsb', 'alta');
  }
  // Lightning (BOLT 3)
  if (!pq && ins.length === 1 && (tx.version === 2 || tx.version === 3) && lt >>> 24 === 0x20 && s0 >>> 24 === 0x80) {
    ev.push(T`nLockTime y nSequence con las marcas de un cierre de canal (BOLT 3).`);
    set('ln-force', 'alta');
  }
  const ms = ins.map(i => i.ms).filter(Boolean);
  if (!id && ins.length === 1 && ms[0] === '2/2' && ins[0].type === 'v0_p2wsh' && tx.version === 2 && pay.length <= 2) {
    ev.push(T`Gasta una multifirma de 2 de 2, versión 2, con una o dos salidas.`);
    set('ln-coop', 'baja');
  }
  if (ins.some(i => i.hl)) { ev.push(T`Una entrada revela un script con hash y bloqueo temporal.`); set('htlc', 'media'); }
  if (ins.some(i => i.env && i.tap !== 'key')) { ev.push(T`Una entrada Taproot enseña un sobre de datos (OP_0 OP_IF … OP_ENDIF).`); set('inscription', 'alta'); }
  const ops = tx.vout.filter(o => o.type === 'op_return').map(o => o.script || '');
  if (ops.some(s => s.startsWith('6a5d'))) { ev.push(T`OP_RETURN que empieza por OP_13, la marca de Runes.`); set('runes', 'alta'); }
  if (ops.some(s => /^6a4c5001[0-9a-f]{2}0[23]/.test(s))) { ev.push(T`OP_RETURN de 80 bytes con la forma de un código de pago.`); set('bip47', 'media'); }
  if (ms.length) {
    const kinds = [...new Set(ms)];
    ev.push(kinds.length > 1 ? T`Entradas con multifirmas de ${kinds.map(msOf).join(', ')}.` : ms.length === 1 ? T`Una entrada revela una multifirma de ${msOf(kinds[0])}.` : T`${ms.length} entradas revelan una multifirma de ${msOf(kinds[0])}.`);
    if (!id) { id = 'multisig'; conf = 'alta'; }
  }
  // forma
  const inKeys = new Set(ins.map(keyOf));
  if (!id && pay.length && ins.every(i => keyOf(i)) && pay.every(o => inKeys.has(keyOf(o)))) { ev.push(T`Todas las salidas vuelven a una dirección de entrada.`); set('self', 'alta'); }
  // Stonewall y PayJoin (ver stonewallOf y payjoinOf): antes que consolidación y lotes
  const sw = !id ? stonewallOf(tx) : null, pj = !id && !sw ? payjoinOf(tx) : null;
  if (sw) {
    const eq = pairOf(tx, sw);
    ev.push(eq ? T`4 salidas a direcciones nuevas, en dos pares iguales: ${nf.format(eq[0])} y ${nf.format(eq[1])} sats.` : T`4 salidas a direcciones nuevas: dos de ${nf.format(sw.value)} sats y otras dos distintas.`);
    ev.push(sw.strong ? T`Las entradas se reparten en dos grupos (${sw.groups[0].length} y ${sw.groups[1].length}); cada uno paga una salida igual, un cambio y la mitad justa de la comisión (${nf.format(sw.half)} sats).`
      : T`Ningún reparto de las entradas paga la mitad de la comisión por lado, como haría un Stonewall.`);
    if (sw.strong) ev.push(T`Una cartera o dos (Stonewall x2): por la forma no se distingue.`);
    set(sw.strong ? 'stonewall' : 'stonewall-like', sw.strong ? 'media' : 'baja');
  }
  if (pj) {
    ev.push(T`Dos entradas y dos salidas; la salida ${pj.big + 1} es la entrada ${pj.recv + 1} más ${nf.format(pj.pay)} sats justos.`,
      T`La diferencia es redonda y la salida no: así queda cuando quien cobra suma su entrada al pago. Un pago normal casi nunca (0 de 212 en la muestra).`);
    set('payjoin', 'baja');
  }
  if (!id && nIn >= 5 && (pay.length <= 2 || nIn / Math.max(1, pay.length) >= 5)) { ev.push(T`${nf.format(nIn)} entradas para ${pay.length === 1 ? T`una salida` : T`${pay.length} salidas`}.`); set('consolidation', 'alta'); }
  if (!id && pay.length >= 5 && pay.length / nIn >= 5) { ev.push(T`${nIn === 1 ? T`Una entrada` : T`${nf.format(nIn)} entradas`} para ${nf.format(pay.length)} salidas.`); set('batch', 'alta'); }
  if (!id && pay.length === 1) { ev.push(T`Una sola salida con valor.`); set('sweep', 'media'); }
  if (!id && pay.length === 2) { ev.push(T`${nIn === 1 ? T`Una entrada` : T`${nf.format(nIn)} entradas`} y dos salidas con valor.`); set('simple', 'media'); }
  if (!id && pay.length >= 3 && pay.length <= 4) { ev.push(T`${nf.format(pay.length)} salidas con valor.`); set('multi', 'baja'); }
  if (!id) { ev.push(T`${nf.format(nIn)} entradas y ${nf.format(pay.length)} salidas con valor, sin la forma de ningún tipo conocido.`); set('other', 'baja'); }
  // rasgos que no cambian el tipo
  if (tx.version === 3) traits.push(T`versión 3 (TRUC)`);
  if (tx.vout.some(o => o.type === 'anchor') || ins.some(i => i.type === 'anchor')) traits.push(T`ancla P2A (para subir la comisión)`);
  if (ins.some(i => i.type === 'p2pk' || i.type === 'multisig') || tx.vout.some(o => o.type === 'p2pk' || o.type === 'multisig')) traits.push(T`scripts antiguos (P2PK o multifirma sin envolver)`);
  if (ops.length && id !== 'runes' && id !== 'bip47') traits.push(T`lleva datos (OP_RETURN)`);
  const [label, means] = INFO[id];
  let lab = tr(label);
  if (id === 'multisig' && new Set(ms).size === 1) lab = T`Gasto de una multifirma de ${msOf(ms[0])}`;
  return { id, label: lab, conf, means: tr(means), ev: ev.slice(0, 3), traits: traits.slice(0, 3), cj, sw, pj };
}
// Stonewall con dos pares iguales (el de los ejemplos de testnet): los dos importes, de mayor a menor; si no, null
function pairOf(tx, sw) {
  const c = new Map(); for (const o of tx.vout) c.set(o.value, (c.get(o.value) || 0) + 1);
  const two = [...c].filter(([, n]) => n === 2).map(([v]) => v).sort((a, b) => b - a);
  return two.length === 2 && two[0] === sw.value ? two : null;
}
