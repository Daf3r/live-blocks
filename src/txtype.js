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
// Lo que no se puede ver con una tx, no se intenta: payjoin, MuSig2/FROST por clave y silent payments
// son indistinguibles de un pago corriente por diseño.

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
  // Lightning (BOLT 3)
  const lt = tx.locktime >>> 0, s0 = ins[0]?.sequence >>> 0;
  if (ins.length === 1 && (tx.version === 2 || tx.version === 3) && lt >>> 24 === 0x20 && s0 >>> 24 === 0x80) {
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
  return { id, label: lab, conf, means: tr(means), ev: ev.slice(0, 3), traits: traits.slice(0, 3), cj };
}
