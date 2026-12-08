import { T, N, tr } from './i18n.js';
import { nf, numStr } from './format.js';
import { coinjoinOf, classify, matchOf } from './txtype.js';
// Privacidad de una tx: qué puede deducir de ella quien mire la cadena. Función pura, sin DOM y
// sin red: solo lee la tx que ya está cargada (no se consulta el historial de ninguna dirección).
// Son heurísticas conocidas del análisis de cadena y todas fallan a veces: aquí se formulan como
// indicios, nunca como certezas, y «sin indicios» es un resultado tan válido como cualquier otro.
// El estudio que hay detrás, con fuentes y grado de confianza, está en docs/analisis-de-cadena.md.
//   · reutilización de dirección dentro de la tx (lo único que no es probabilístico);
//   · propiedad común de las entradas (Nakamoto 2008; Meiklejohn et al. 2013);
//   · cambio: importe redondo, «cambio óptimo»/UIH1 y tipo de script, con el peso de lo que miden
//     Möser y Narayanan (2022) en 35 millones de txs con el cambio conocido: el importe redondo
//     falla del 0,6 al 1,2 % (vale por dos), UIH1 el 2,6 % y el tipo el 3,1 % (una cada una).
//     «Probable» pide dos votos de ventaja; el tipo solo no pasa de «salidas de tipos distintos»;
//   · coinjoin (txtype.js): Whirlpool, WabiSabi y salidas iguales (Schnoering y Vazirgiannis 2023;
//     Svenda et al. 2026); entonces las dos anteriores se apagan, porque ahí no valen;
//   · tipo de tx (txtype.js): cierre de Lightning, HTLC y multifirma revelan su script;
//   · gasto posterior: salidas de esta tx gastadas juntas en otra (con el /outspends ya cargado);
//   · Taproot gastado por script (BIP 341): las condiciones de gasto quedan a la vista;
//   · huella del wallet: solo rasgos raros (nSequence distinto entre entradas, BIP 125; orden BIP 69
//     cuando el azar lo explicaría menos de 1 vez de cada 720), como dato menor;
//   · forma de colaboración (txtype.js): con forma de Stonewall exacta o de posible PayJoin, juntar
//     entradas es lo esperable y pesa 5 puntos menos; se dice a favor de qué juega;
//   · una parte que cuadra sola (una entrada que sale igual en una salida): se lee aparte;
//   · PQSB (script.js): un script poscuántico experimental marca la tx como rara;
//   · datos dudosos: si faltan las entradas, si sus importes no cuadran con la comisión del servidor o
//     si dos entradas «de la misma dirección» firman con claves distintas, no se afirma reutilización y
//     se dice; con la tx sin confirmar y sin firmas que lo confirmen, la reutilización baja a «media».
// Comprobado con las 6.637 txs no coinbase de los bloques 978704 a 978706 (tests/tools/calibrate.mjs):
// lo que llevan casi todas las txs (locktime 0, nSequence final, versión 1 o 2, RBF) no distingue a
// nadie y no se enseña. Fuera, por no poder comprobarse con una sola tx o por no distinguir a nadie:
// payjoin (con dos salidas, «ni UIH1 ni UIH2» es imposible: exigiría que saliera más de lo que entra),
// posición del cambio, firmas de R baja (el 40 % de las txs P2WPKH las llevan todas), redondeo de la
// comisión y las huellas que comparan con la tx siguiente (pedirla sería red nueva).

const DUST = 546;                     // sats: umbral de polvo clásico (P2PKH) de Bitcoin Core
const SEV = { alta: 0, media: 1, baja: 2, info: 3 };
const TIPS = {
  reuse: N`Una dirección nueva para cada cobro, y deja que el wallet genere la del cambio (casi todos lo hacen solos).`,
  join: N`Con control de monedas (coin control), paga con una sola moneda cuando alcance; consolida aparte, sabiendo que las enlazas.`,
  change: N`Paga a direcciones del mismo tipo que las tuyas (bc1q con bc1q, bc1p con bc1p) y evita importes redondos si puedes.`,
  cj: N`Un payjoin o un coinjoin rompen estas pistas; después, no juntes lo que salió de ahí.`,
  wallet: N`Un wallet al día (orden aleatorio, mismo nSequence en todas las entradas) deja menos huella.`,
  cospend: N`Lo recibido por separado, gástalo por separado: juntarlo después lo enlaza.`,
  tap: N`Con Taproot, si puedes gastar con la clave no se ve qué condiciones tenía la moneda.`,
  dust: N`No gastes el polvo junto con otras monedas: muchos wallets permiten apartarlo o congelarlo.`,
  node: N`Consulta con tu propio nodo: así nadie más ve qué txs y direcciones miras.`,
  match: N`Que ninguna moneda entre y salga con el mismo importe: elige otra entrada o cambia un poco las cantidades.`,
  stonewall: N`Para un Stonewall, pocas entradas que no se hayan visto juntas y de direcciones sin reutilizar.`,
};
// El porqué de cada hallazgo: en qué se apoya y qué haría con él quien analiza la cadena.
const WHY = {
  'reuse-back': N`La salida que vuelve a una dirección de entrada es del que paga: quien analiza sabe cuánto se pagó de verdad y sigue ese saldo.`,
  'reuse-out': N`Una dirección que cobra varias veces junta esos cobros a la vista de todos: quien sabe de uno, ve los demás y el saldo.`,
  'reuse-in': N`Lo que se cobra en una misma dirección es del mismo dueño, sin margen de duda: se suman sus cobros y se sigue su saldo.`,
  join: N`Para gastar varias entradas hay que firmar con todas sus claves; por eso se asume un solo dueño y se agrupan sus direcciones. Falla en coinjoin y payjoin.`,
  change: N`Sabiendo cuál es el cambio se sabe cuánto se pagó y por dónde sigue el dinero del que paga. Cada pista sola falla a menudo; coincidiendo, menos.`,
  mixed: N`Un wallet se devuelve el cambio a su mismo tipo de dirección; la salida del otro tipo sería entonces el pago.`,
  cospend: N`Gastar dos monedas en una misma tx las atribuye al mismo dueño: lo que esta tx separó, la siguiente lo volvió a juntar.`,
  coinjoin: N`Varias personas aportan entradas y se llevan salidas iguales: no se puede decir cuál es de quién.`,
  'coinjoin-vis': N`Hay servicios que marcan las monedas que salen de un coinjoin, y juntarlas después deshace la mezcla.`,
  tapscript: N`Gastada con la clave, una salida Taproot no se distingue de un pago corriente. Al enseñar el script se ve qué era: multifirma, inscripción, bloqueo temporal…`,
  opreturn: N`Suele ser la marca de un protocolo o servicio (tokens, sellos de tiempo, puentes): acota quién pudo crear la tx.`,
  dust: N`Una salida tan pequeña cuesta casi más gastarla que lo que vale; cuando se gasta, suele ser junto a otras monedas, y las enlaza.`,
  wallet: N`Pocos programas dejan este rasgo: acorta la lista de wallets posibles y ayuda a reconocer otras txs del mismo.`,
  multisig: N`Una multifirma P2SH o P2WSH enseña al gastarse todas sus claves y cuántas firmas pide: pocas monedas se gastan así, y las demás de la misma multifirma se reconocen.`,
  htlc: N`Un HTLC se cobra enseñando un secreto cuyo hash está en el script; ese mismo hash aparece en la otra parte del intercambio (o del pago) y permite enlazarlas.`,
  lightning: N`El cierre de un canal publica su capacidad y el reparto final; un cierre forzado, además, se reconoce sin duda por sus campos.`,
  match: N`Si una moneda entra y sale con el mismo importe, esa parte se separa sola del resto: quien analiza la sigue como un traspaso, y lo que queda tiene menos lecturas posibles.`,
  pqsb: N`Es un esquema de firmas de un solo uso basadas en hashes que se escribe con el Script de hoy; al gastar se publica entero. Que aguante a un ordenador cuántico depende de supuestos que el propio proyecto dice no haber auditado.`,
};
// Cuánto fiarse de cada hallazgo, cuándo falla y de dónde sale (lo que enseña «Ver evidencia»).
const EVID = {
  reuse: ['alta', N`Casi nunca: una dirección es de quien tiene su clave. Excepción: direcciones que un servicio comparte entre muchos a propósito.`, N`Bitcoin wiki, «Privacy»; Harrigan y Fretter 2016`],
  join: ['media', N`Coinjoin, payjoin y las txs que firman varias personas (abrir un canal a dos, por ejemplo) juntan entradas de dueños distintos.`, N`Meiklejohn et al. 2013; Harrigan y Fretter 2016; Möser y Narayanan 2022`],
  change: ['media', N`En 35 millones de txs con el cambio conocido, cada pista señaló el pago en vez del cambio: importe redondo, del 0,6 al 1,2 %; menor que cualquier entrada, 2,6 %; mismo tipo que las entradas, 3,1 %. Un payjoin las engaña a propósito.`, N`Möser y Narayanan 2022 (tabla 4); BIP 78`],
  mixed: ['baja', N`Falla en el 3,1 % de los casos medidos, y no dice nada cuando quien cobra usa el mismo tipo de dirección.`, N`Möser y Narayanan 2022 (tabla 4)`],
  cospend: ['media', N`Si la tx que las gastó juntas era un coinjoin o un payjoin, no hay un solo dueño.`, N`Meiklejohn et al. 2013 (la misma regla, aplicada a la tx siguiente)`],
  coinjoin: ['media', N`Un pago a varias personas con el mismo importe puede parecerlo; la forma 5 × 5 de Whirlpool casi no se confunde.`, N`Schnoering y Vazirgiannis 2023; Svenda et al. 2026`],
  'coinjoin-maybe': ['baja', N`Con tres o cuatro salidas iguales, tanto puede ser un coinjoin como un pago repetido.`, N`Schnoering y Vazirgiannis 2023 (regla de JoinMarket)`],
  tapscript: ['alta', N`Es un hecho, no un indicio: el script está en la tx.`, N`BIP 341`],
  multisig: ['alta', N`Es un hecho, no un indicio: el script está en la tx.`, N`Bitcoin wiki, «Privacy» (scripts poco comunes)`],
  htlc: ['media', N`Otros contratos con hash y plazo (apuestas, custodias) se ven igual.`, N`BOLT 3; Bitcoin wiki, «Atomic swap»`],
  lightning: ['alta', N`Que otro programa use a propósito los mismos valores de nLockTime y nSequence es muy raro.`, N`BOLT 3`],
  opreturn: ['alta', N`Que lleva datos es un hecho; qué servicio los puso no siempre se sabe.`, N`Bitcoin Core (política de OP_RETURN)`],
  dust: ['media', N`Puede ser un resto legítimo y no un intento de enlazar monedas.`, N`Bitcoin wiki, «Privacy» (forced address reuse)`],
  wallet: ['baja', N`Varios programas comparten rasgos: la huella acota la lista, no identifica.`, N`BIP 69; BIP 125; Bitcoin wiki, «Privacy»`],
  match: ['media', N`Puede ser casualidad, sobre todo con importes redondos. En la muestra sale en 15 de 6.637 txs, casi siempre una moneda que pasa entera y otra que paga la comisión.`, N`Bitcoin wiki, «Privacy» (importes exactos); calibración propia`],
  pqsb: ['alta', N`Otro script con tantos OP_CODESEPARATOR y comprobaciones de firma sería rarísimo. Que proteja de verdad no lo dice esta huella.`, N`Espresso Systems, PQSB (2026)`],
};
// La reutilización «de entrada» con la tx sin confirmar y sin firmas que la confirmen: se dice más bajo
const UNCONF = [N`Con la tx sin confirmar, algunos servidores dan los datos de las entradas incompletos o desfasados. Vuelve a mirarla cuando se confirme.`, N`Bitcoin wiki, «Privacy»; los datos del servidor`];
// Nombre corto de cada hallazgo para el desglose de la nota.
const NAME = {
  reuse: N`Reutilización de direcciones`, join: N`Entradas juntas`, change: N`Cambio reconocible`, mixed: N`Salidas de tipos distintos`,
  cospend: N`Salidas gastadas juntas`, tapscript: N`Script Taproot a la vista`, multisig: N`Multifirma a la vista`, htlc: N`Contrato HTLC`,
  lightning: N`Cierre de canal`, opreturn: N`Datos OP_RETURN`, dust: N`Salida de polvo`, wallet: N`Huella del wallet`,
  match: N`Entrada que sale igual`, pqsb: N`Script poscuántico a la vista`,
};
// Las pistas del cambio, con su peso (ver la cabecera)
const CLUE = { round: [2, N`importe no redondo`], uih1: [1, N`menor que cualquier entrada`], type: [1, N`mismo tipo que las entradas`] };
export const clueText = c => tr(CLUE[c]?.[1] || '');

const zeros = v => { let n = 0; while (v > 0 && v % 10 === 0) { v /= 10; n++; } return n; };
const keyOf = o => o.address || o.script || '';
const sats = v => (v >= 1e5 ? numStr(+(v / 1e8).toFixed(8)) + ' ₿' : nf.format(v) + ' sats');
const msOf = k => { const [m, n] = k.split('/'); return T`${m} de ${n}`; };
const list = l => (l.length <= 1 ? l.join('') : T`${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);    // «1, 3 y 5» (la misma frase que privacy-more.js)

// analyze(tx, { spends, uses }) → { score, grade, label, coinjoin, type, findings, tips, breakdown, fixed }
// o null si no hay nada que analizar (sin datos, coinbase o listas incompletas).
//   findings: [{ id, sev, text, why, tip, ins, outs, cost, conf, fp, src, clues }] (5 como mucho);
//     `ins` y `outs` son los índices de las entradas y salidas a las que se refiere cada hallazgo;
//     `clues` (solo el cambio): las pistas que lo apoyan ('round', 'uih1', 'type').
//   breakdown: [{ id, name, cost }] de todo lo que resta, aunque no quepa entre los 5 hallazgos.
//   fixed: la nota que impone un coinjoin (90, o 55 si además hay reutilización), o null.
//   type: «qué parece esta tx» (txtype.js).
// `spends` (opcional) es la respuesta de /outspends que la vista ya tiene: [{ spent, txid }] por salida.
// `uses` (opcional) es lo que respondió el servidor en «Mirar más allá»: Map dirección → veces que ha
// cobrado. Con ello se ve la reutilización que no cabe en una sola tx.
// Direcciones por las que «Mirar más allá» preguntaría: el cambio probable o posible y las de las
// entradas, sin repetir, 6 como mucho. Vacío si no hay nada que preguntar (o ya se ve la reutilización).
export function beyondTargets(tx, r) {
  if (!tx || !r || r.findings.some(f => f.id === 'reuse')) return [];
  const out = new Set(), ok = a => typeof a === 'string' && /^[a-zA-Z0-9]{14,90}$/.test(a);
  for (const f of r.findings) if (f.id === 'change' || f.id === 'mixed') for (const n of f.outs) if (ok(tx.vout[n]?.address)) out.add(tx.vout[n].address);
  for (const i of tx.vin) if (ok(i.address)) out.add(i.address);
  return [...out].slice(0, 6);
}

// Datos de las entradas que no son de fiar (los da el servidor, que puede ir con retraso con una tx sin
// confirmar, o estar mal): 'missing' (faltan), 'sum' (sus importes no cuadran con la comisión que da el
// mismo servidor), 'keys' (dos entradas «de la misma dirección» firman con claves distintas: imposible).
// En la muestra de calibración, ninguna de las 6.637 txs da 'sum' ni 'keys'.
function doubtOf(tx, known) {
  if (!known) return 'missing';
  const pk = new Map();
  for (const i of tx.vin) if (i.pk && keyOf(i)) { if (pk.has(keyOf(i)) && pk.get(keyOf(i)) !== i.pk) return 'keys'; pk.set(keyOf(i), i.pk); }
  if (tx.served && tx.fee > 0 && tx.vin.every(i => Number.isSafeInteger(i.value) && i.value > 0)
    && tx.vin.reduce((s, i) => s + i.value, 0) - tx.vout.reduce((s, o) => s + (o.value || 0), 0) !== tx.fee) return 'sum';
  return null;
}
const DOUBT = {
  missing: N`Faltan datos de algunas entradas: no se puede ver si reutilizan direcciones ni buscar el cambio, así que la nota puede salir mejor de lo que toca.`,
  sum: N`Los importes de las entradas no cuadran con la comisión que da el servidor: no se afirma ninguna reutilización. Vuelve a mirarla más tarde o con otro servidor.`,
  keys: N`El servidor da la misma dirección a entradas que firman con claves distintas, y eso no puede ser: no se afirma ninguna reutilización. Vuelve a mirarla más tarde o con otro servidor.`,
};
export const doubtText = d => tr(DOUBT[d] || '');
// «reutilización de direcciones (−55) y entradas juntas (−20).»: lo que más resta, para el «por qué» de la nota
const low = s => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLocaleLowerCase() + s.slice(1) : s);
export const weighText = r => list((r?.weighs || []).map(b => `${low(b.name)} (−${b.cost})`)) + '.';    // «(−10)» no se queda solo en una línea

export function analyze(tx, { spends = null, uses = null } = {}) {
  if (!tx || !Array.isArray(tx.vin) || !Array.isArray(tx.vout) || !tx.vin.length || !tx.vout.length) return null;
  if (tx.vin.some(i => i.coinbase)) return null;
  if ((tx.nIn ?? tx.vin.length) !== tx.vin.length || (tx.nOut ?? tx.vout.length) !== tx.vout.length) return null;
  const ins = tx.vin, known = ins.every(i => i.type || i.script);          // ¿trae el servidor las salidas que se gastan?
  const outs = tx.vout.map((o, n) => ({ ...o, n })).filter(o => o.type !== 'op_return');
  const pay = outs.filter(o => o.value > 0 && o.type !== 'anchor' && o.type !== 'p2a');
  const type = classify(tx);
  const found = [], tips = new Set();
  let score = 100;
  const all = l => l.map((_, k) => k), nums = l => l.map(o => o.n);
  const add = (id, sev, cost, text, tip, ins_ = [], outs_ = [], why = WHY[id], extra = {}) => {
    const [conf, fp, src] = EVID[id] || [];
    found.push({ id, sev, text, why: tr(why), tip: tr(TIPS[tip] || ''), ins: ins_, outs: outs_, cost, conf, fp: tr(fp || ''), src: tr(src || ''), ...extra });
    score -= cost; if (tip) tips.add(tip);
  };

  // --- ¿son de fiar los datos de las entradas? (los pone el servidor: no van en la tx)
  const doubt = doubtOf(tx, known), bad = doubt === 'sum' || doubt === 'keys';      // contradictorios: no se usan

  // --- coinjoin: salidas iguales a direcciones distintas, con la forma de un coordinador conocido
  const cjx = known && !bad ? coinjoinOf(tx) : null, cj = cjx?.strong ? cjx : null;

  // --- reutilización de dirección dentro de la tx
  const inKeys = ins.map(keyOf).filter(Boolean), inSet = new Set(inKeys);
  const back = bad ? [] : pay.filter(o => keyOf(o) && inSet.has(keyOf(o)));
  if (back.length) { const bk = new Set(back.map(keyOf)); add('reuse', 'alta', 55, T`Una dirección de entrada vuelve a salir: delata cuál es el cambio.`, 'reuse', all(ins).filter(k => bk.has(keyOf(ins[k]))), nums(back), WHY['reuse-back'], { how: 'back' }); }
  else if (known && !bad && inSet.size < inKeys.length) {
    const cnt = new Map(); for (const k of inKeys) cnt.set(k, (cnt.get(k) || 0) + 1);
    const dup = all(ins).filter(k => cnt.get(keyOf(ins[k])) > 1);
    // Con la tx ya en un bloque, o con dos firmas de la misma clave en cada dirección repetida (en P2WPKH y
    // P2PKH la misma dirección es por fuerza la misma clave), se afirma. Si no, se dice más bajo.
    const keyed = new Map(); for (const k of dup) if (ins[k].pk) keyed.set(keyOf(ins[k]), (keyed.get(keyOf(ins[k])) || 0) + 1);
    const sure = !tx.served || tx.status?.confirmed !== false || [...new Set(dup.map(k => keyOf(ins[k])))].every(a => keyed.get(a) >= 2);
    if (sure) add('reuse', 'alta', 55, T`Varias entradas gastan de la misma dirección: está reutilizada.`, 'reuse', dup, [], WHY['reuse-in'], { how: 'in' });
    else add('reuse', 'media', 30, T`Según el servidor, varias entradas gastan de la misma dirección; con la tx aún sin confirmar, tómalo con cautela.`, 'reuse', dup, [], WHY['reuse-in'], { how: 'in', conf: 'media', fp: tr(UNCONF[0]), src: tr(UNCONF[1]) });
  }

  // --- más allá de esta tx (solo si se preguntó): direcciones usadas más de una vez
  if (uses && !found.length) {
    const seen = o => (uses.get(o.address) || 0) > 1, ri = all(ins).filter(k => ins[k].address && seen(ins[k])), ro = nums(pay.filter(o => o.address && seen(o)));
    const text = ri.length && ro.length ? T`Direcciones de entrada y de salida usadas más de una vez: reutilizadas.`
      : ri.length ? (ri.length === 1 ? T`La dirección de una entrada se ha usado más de una vez: reutilizada.` : T`Las direcciones de ${ri.length} entradas se han usado más de una vez: reutilizadas.`)
      : ro.length === 1 ? T`La dirección de la salida ${ro[0] + 1} se ha usado más de una vez: reutilizada.` : T`Las direcciones de ${ro.length} salidas se han usado más de una vez: reutilizadas.`;
    if (ri.length || ro.length) add('reuse', 'alta', 55, text, 'reuse', ri, ro, WHY['reuse-out'], { how: 'uses' });
  }

  let fixed = null, sw = null, pj = null;
  if (cj) {
    const text = cj.kind === 'whirlpool' ? T`Parece un coinjoin de 5 × 5: salidas idénticas de ${sats(cj.value)}. Aquí no vale unir entradas ni buscar el cambio.`
      : cj.kind === 'wabisabi' ? T`Parece un coinjoin de denominaciones: ${cj.outs.length} salidas en ${cj.denoms} importes repetidos. Aquí no vale unir entradas ni buscar el cambio.`
        : T`Parece un coinjoin: ${cj.n} salidas idénticas de ${sats(cj.value)}. Aquí no vale unir entradas ni buscar el cambio.`;
    add('coinjoin', 'info', 0, text, null, [], cj.outs);
    add('coinjoin-vis', 'info', 0, T`Haber pasado por un coinjoin se ve; lo privado depende de cómo se gaste después.`, 'cj', [], cj.outs, WHY['coinjoin-vis'], { conf: 'alta', fp: '', src: '' });
    score = fixed = back.length || found[0].id === 'reuse' ? 55 : 90;
  } else {
    if (cjx) add('coinjoin-maybe', 'info', 0, T`Podría ser un coinjoin: ${cjx.n} salidas idénticas de ${sats(cjx.value)} a direcciones distintas.`, null, [], cjx.outs, WHY.coinjoin);
    // --- formas de colaboración y partes que cuadran solas (txtype.js), con datos de fiar
    sw = !bad && type?.sw?.strong ? type.sw : null; pj = !bad && type?.pj ? type.pj : null;
    const match = !bad && !['self', 'inscription', 'runes', 'pqsb'].includes(type?.id) ? matchOf(tx) : null;
    // --- propiedad común de las entradas: con forma de Stonewall o de PayJoin, juntarlas es lo esperable
    // (pueden ser de dos personas) y pesa 5 menos; con una parte que cuadra sola, esa duda se pierde
    const n = ins.length;
    if (n >= 2 && inSet.size !== 1) {
      const cons = n >= 5 && pay.length <= 2, soft = sw && !match || pj ? 5 : 0;
      add('join', n >= 4 && !sw && !pj ? 'alta' : 'media', (n >= 10 ? 55 : n >= 4 ? 25 : 10) - soft,
        sw ? T`${nf.format(n)} entradas juntas: en un Stonewall es lo esperable, aunque quien mire puede suponer un solo dueño.`
          : pj ? T`2 entradas juntas: con esta forma también podría ser un PayJoin, y entonces serían de dos personas.`
            : cons ? T`Consolidación: ${nf.format(n)} entradas quedan enlazadas entre sí.` : T`${nf.format(n)} entradas juntas: quien mire supondrá que son del mismo dueño.`, sw ? 'stonewall' : 'join', all(ins));
      tips.add('cj');
    }
    if (match) {
      const v = sats(match.value), num = l => list(l.map(k => k + 1)), i0 = match.ins[0] + 1;
      const outsT = match.outs.length === 1 ? T`la salida ${match.outs[0] + 1}` : match.sum ? T`las salidas ${num(match.outs)}` : T`una de las salidas ${num(match.outs)}`;
      add('match', 'media', 10, !match.sum
        ? (sw ? T`Tiene forma de Stonewall, pero la entrada ${i0} sale igual en ${outsT} (${v}): esa moneda se puede leer como un simple traspaso, y quedan menos lecturas.`
          : T`La entrada ${i0} sale igual en ${outsT} (${v}): esa parte se lee aparte, como un simple traspaso.`)
        : match.ins.length === 1 ? T`La entrada ${i0} vale justo lo que ${outsT} juntas (${v}): esa parte se lee aparte, como un traspaso.`
          : T`Las entradas ${num(match.ins)} suman justo lo que ${outsT} (${v}): esa parte se lee aparte, como un traspaso.`,
      'match', match.ins, match.outs);
    }
    // --- lo que el tipo de tx revela por sí mismo
    if (type?.id === 'ln-force') add('lightning', 'media', 10, T`Cierre forzado de un canal Lightning: se ven el canal, su capacidad y el reparto.`, null, all(ins));
    if (ins.some(i => i.hl)) add('htlc', 'media', 10, T`Gasta un contrato con hash y plazo (HTLC): ese hash puede enlazarla con la otra parte del intercambio.`, null, all(ins).filter(k => ins[k].hl));
    const msIns = all(ins).filter(k => ins[k].ms);
    if (msIns.length && type?.id !== 'ln-force' && type?.id !== 'ln-coop') {
      const kinds = [...new Set(msIns.map(k => ins[k].ms))];
      add('multisig', 'baja', 5, kinds.length === 1 ? T`Revela una multifirma de ${msOf(kinds[0])}: sus claves y su regla quedan publicadas.` : T`Revela multifirmas (${kinds.map(msOf).join(', ')}): sus claves y sus reglas quedan publicadas.`, null, msIns);
    }
    // --- cambio: votos por salida (solo con dos salidas; con más, la señal se diluye). No en
    // cierres de canal ni contratos: ahí las salidas son repartos, no pago y vuelta.
    const types = new Set(pay.map(o => o.type)), inTypes = new Set(ins.map(i => i.type));
    const contract = ['ln-force', 'ln-coop', 'htlc'].includes(type?.id);
    let changed = false;
    if (pay.length === 2 && !back.length && !contract) {
      const [a, b] = pay, why = new Map([[a.n, []], [b.n, []]]);
      const za = zeros(a.value), zb = zeros(b.value);
      if (za >= 3 && za - zb >= 2) why.get(b.n).push('round'); else if (zb >= 3 && zb - za >= 2) why.get(a.n).push('round');
      if (known && n >= 2) {                                   // UIH1: una salida menor que cualquier entrada
        const lo = Math.min(...ins.map(i => i.value));
        if (lo > 0 && (a.value < lo) !== (b.value < lo)) why.get((a.value < lo ? a : b).n).push('uih1');
      }
      if (known && inTypes.size === 1 && types.size === 2) why.get((inTypes.has(a.type) ? a : b).n).push('type');
      const w = l => l.reduce((s, c) => s + CLUE[c][0], 0);
      const [x, y] = [...why].sort((p, q) => w(q[1]) - w(p[1])), d = w(x[1]) - w(y[1]);
      const onlyType = x[1].length === 1 && x[1][0] === 'type';   // eso lo cuenta el hallazgo de abajo
      const list = x[1].map(clueText).join(', ');
      changed = d >= 2 || d === 1 && !onlyType;
      if (d >= 2) add('change', 'media', 25, T`Cambio probable: la salida ${x[0] + 1} (${list}).`, 'change', [], [x[0]], WHY.change, { clues: x[1], against: y[1] });
      else if (d === 1 && !onlyType) add('change', 'baja', 8, T`Posible cambio: la salida ${x[0] + 1} (${list}).`, 'change', [], [x[0]], WHY.change, { clues: x[1], against: y[1], conf: 'baja' });
    }
    // --- tipos de script mezclados entre las salidas
    if (!changed && !back.length && !contract && pay.length >= 2 && types.size > 1 && known && inTypes.size === 1 && pay.filter(o => inTypes.has(o.type)).length === 1) {
      add('mixed', 'media', 10, T`Salidas de tipos distintos: la que coincide con las entradas parece el cambio.`, 'change', [], nums(pay.filter(o => inTypes.has(o.type))));
    }
  }

  // --- gasto posterior: salidas de esta tx que acabaron juntas en una misma tx (dato duro)
  if (Array.isArray(spends)) {
    const by = new Map();
    for (const o of pay) { const sp = spends[o.n]; if (sp?.spent && sp.txid) by.set(sp.txid, (by.get(sp.txid) || []).concat(o.n)); }
    const groups = [...by.values()].filter(g => g.length >= 2).sort((a, b) => b.length - a.length);
    if (groups.length) {
      const g = groups[0], list = g.length <= 3 ? T`Las salidas ${g.slice(0, -1).map(n => n + 1).join(', ')} y ${g[g.length - 1] + 1}` : T`${g.length} salidas`;
      add('cospend', 'alta', 25, T`${list} se gastaron juntas después: quedan enlazadas${cj ? T` y deshacen parte de la mezcla` : ''}.`, 'cospend', [], groups.flat());
    }
  }

  // --- Taproot gastado enseñando un script (BIP 341): con la clave no se habría visto nada
  const taps = all(ins).filter(k => ins[k].tap === 'script');
  if (taps.length) add('tapscript', 'baja', 5, taps.length === 1 ? T`Una entrada Taproot se gasta enseñando su script: sus condiciones quedan publicadas.` : T`${taps.length} entradas Taproot se gastan enseñando su script: sus condiciones quedan publicadas.`, 'tap', taps);

  // --- firma poscuántica experimental (PQSB): un script que casi nadie usa marca la tx
  const pqs = all(ins).filter(k => ins[k].pq);
  if (pqs.length) add('pqsb', 'baja', 5, T`Gasta un script poscuántico experimental (PQSB): casi nadie lo usa, así que la tx se reconoce a simple vista. La nota mide privacidad, no seguridad cuántica.`, null, pqs);

  // --- datos y polvo
  if (tx.vout.some(o => o.type === 'op_return')) add('opreturn', 'baja', 5, T`Lleva un OP_RETURN: datos públicos que pueden señalar un servicio.`, null, [], all(tx.vout).filter(k => tx.vout[k].type === 'op_return'));
  if (pay.some(o => o.value < DUST)) add('dust', 'baja', 5, T`Tiene una salida de polvo: gastarla con otras monedas las enlazaría.`, 'dust', [], nums(pay.filter(o => o.value < DUST)));

  // --- huella del wallet: un solo hallazgo, como mucho tres rasgos
  // (versión 1, locktime 0 o nSequence final no cuentan: los llevan entre el 20 % y el 90 % de las txs)
  const marks = [], seq = new Set(ins.map(i => i.sequence));
  if (seq.size > 1) marks.push(T`nSequence distinto entre entradas`);
  // orden BIP 69 (entradas por txid e índice, salidas por importe y script): solo cuenta si por azar
  // saldría menos de 1 vez de cada 720
  const fact = n => { let r = 1; for (let i = 2; i <= Math.min(n, 12); i++) r *= i; return r; };
  if (!cj && fact(ins.length) * fact(tx.vout.length) >= 720 && ins.every(i => i.txid)
    && ins.every((x, k) => !k || ins[k - 1].txid < x.txid || ins[k - 1].txid === x.txid && ins[k - 1].vout <= x.vout)
    && tx.vout.every((x, k) => !k || tx.vout[k - 1].value < x.value || tx.vout[k - 1].value === x.value && tx.vout[k - 1].script <= x.script)) marks.push(T`entradas y salidas en orden BIP 69`);
  if (marks.length) add('wallet', 'baja', Math.min(10, marks.length * 3), T`Huella del wallet: ${marks.slice(0, 3).join(', ')}. Puede sugerir qué programa la creó.`, 'wallet', all(ins));

  score = Math.max(5, Math.min(95, Math.round(score / 5) * 5));       // nunca «100»: una tx no demuestra nada
  const grade = score >= 80 ? 'buena' : score >= 50 ? 'media' : 'debil';
  const breakdown = found.filter(f => f.cost > 0).map(f => ({ id: f.id, name: tr(NAME[f.id] || ''), cost: f.cost }));
  found.sort((p, q) => SEV[p.sev] - SEV[q.sev]);
  if (found.some(f => f.sev !== 'info') || !found.length) tips.add('node');
  // lo que juega a favor (la forma de colaboración, si es de fiar)
  const pros = [];
  if (sw) pros.push(T`Forma de Stonewall: no se sabe cuál de las dos salidas de ${sats(sw.value)} es el pago, y pudo hacerse entre dos carteras.`);
  if (pj) pros.push(T`Puede ser un PayJoin: si lo es, las entradas son de dos personas y el pago no es lo que parece.`);
  return {
    score, grade, coinjoin: !!cj, type, breakdown, fixed, pros, doubt,
    // lo que más resta, de más a menos (3 como mucho): el «por qué» de la nota
    weighs: [...breakdown].sort((a, b) => b.cost - a.cost).slice(0, 3),
    label: cj ? T`Coinjoin probable` : !found.length ? T`Sin indicios` : { buena: T`Buena`, media: T`Media`, debil: T`Débil` }[grade],
    findings: found.slice(0, 5),
    tips: [...tips].slice(0, 3).map(k => tr(TIPS[k])),
  };
}

// «Qué cambiaría si…»: el mismo análisis sobre copias de la tx con una cosa distinta. Solo lo que
// tiene arreglo para quien paga y solo si la nota mejora. No comprueba que esa otra tx fuera posible
// (firmas, comisión exacta): es una comparación, no una receta.
// → [{ key, text, from, to }] de más a menos mejora (3 como mucho).
export function whatIf(tx, { spends = null, uses = null } = {}) {
  const r = analyze(tx, { spends, uses });
  if (!r || r.coinjoin) return [];
  const copy = () => ({ ...tx, vin: tx.vin.map(i => ({ ...i })), vout: tx.vout.map(o => ({ ...o })) });
  const fresh = (o, k) => { o.address = 'nueva' + k + 'x'.repeat(14); o.script = 'nueva' + k; };
  const out = [], has = id => r.findings.find(f => f.id === id) || null;
  const run = (key, text, t, opts = { spends, uses }) => { const s = analyze(t, opts); if (s && s.score > r.score) out.push({ key, text, from: r.score, to: s.score }); };
  const reuse = has('reuse'), change = has('change'), mixed = has('mixed');
  if (reuse?.how === 'back') { const t = copy(); reuse.outs.forEach((n, k) => fresh(t.vout[n], k)); run('fresh', T`Con el cambio a una dirección nueva`, t); }
  if (reuse?.how === 'uses') run('unused', T`Si esas direcciones no se hubieran usado antes`, tx, { spends, uses: null });
  if (reuse?.how === 'in') { const t = copy(); reuse.ins.forEach((k, j) => { fresh(t.vin[k], 'e' + j); t.vin[k].pk = null; }); run('distinct', T`Si cada entrada viniera de una dirección distinta`, t); }
  const match = has('match');
  if (match) { const t = copy(); for (const k of match.ins) t.vin[k].value += 1; t.fee = (tx.fee || 0) + match.ins.length; run('nomatch', T`Si ninguna entrada saliera igual en una salida`, t); }
  // pagar con una sola moneda: solo si se sabe cuál es el cambio y una entrada alcanza para el resto
  const chg = change?.outs[0] ?? (reuse?.how === 'back' ? reuse.outs[0] : null);
  if (has('join') && chg != null && tx.vin.every(i => i.value > 0)) {
    const payV = tx.vout.reduce((s, o, n) => s + (n === chg ? 0 : o.value), 0), fee = Math.max(0, tx.fee || 0);
    const fit = tx.vin.map((i, k) => [i.value, k]).filter(([v]) => v >= payV + fee).sort((a, b) => a[0] - b[0])[0];
    if (fit) {
      const t = copy(), rest = fit[0] - payV - fee;
      t.vin = [t.vin[fit[1]]]; t.nIn = 1;
      if (rest >= DUST) { fresh(t.vout[chg], 'c'); t.vout[chg].value = rest; } else t.vout.splice(chg, 1);
      t.nOut = t.vout.length;
      run('one', T`Pagando solo con la entrada ${fit[1] + 1}, que alcanzaba`, t, { spends: null, uses: null });
    }
  }
  // cambio del mismo tipo que el pago
  const cn = mixed?.outs[0] ?? (change?.clues?.includes('type') ? change.outs[0] : null);
  if (cn != null) {
    const other = tx.vout.find((o, n) => n !== cn && o.type !== 'op_return' && o.value > 0);
    if (other) { const t = copy(); t.vout[cn].type = other.type; fresh(t.vout[cn], 't'); t.vin.forEach(i => { i.type = other.type; }); run('type', T`Con monedas y cambio del mismo tipo que el pago`, t); }
  }
  if (has('cospend')) run('apart', T`Si esas salidas se hubieran gastado por separado`, tx, { spends: null, uses });
  if (has('tapscript')) { const t = copy(); t.vin.forEach(i => { if (i.tap === 'script') { i.tap = 'key'; i.env = false; i.hl = false; i.ms = null; } }); run('key', T`Si las entradas Taproot se hubieran gastado con la clave`, t); }
  return out.sort((a, b) => b.to - a.to).slice(0, 3);
}
