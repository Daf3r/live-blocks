import { T, N, tr } from './i18n.js';
import { nf, numStr } from './format.js';
// Privacidad de una tx: qué puede deducir de ella quien mire la cadena. Función pura, sin DOM y
// sin red: solo lee la tx que ya está cargada (no se consulta el historial de ninguna dirección).
// Son heurísticas conocidas del análisis de cadena y todas fallan a veces: aquí se formulan como
// indicios, nunca como certezas, y «sin indicios» es un resultado tan válido como cualquier otro.
//   · reutilización de dirección dentro de la tx (lo único que no es probabilístico);
//   · propiedad común de las entradas (Nakamoto 2008; Meiklejohn et al. 2013);
//   · cambio: importe redondo, tipo de script y «cambio óptimo»/UIH1 (Möser y Narayanan 2022).
//     Una sola no basta: «probable» pide que dos coincidan en la misma salida;
//   · coinjoin: solo con salidas de valor idéntico y scripts distintos (Schnoering y Vazirgiannis
//     2023); entonces las dos anteriores se apagan, porque ahí no valen;
//   · gasto posterior: salidas de esta tx gastadas juntas en otra (con el /outspends ya cargado);
//   · Taproot gastado por script (BIP 341): las condiciones de gasto quedan a la vista;
//   · huella del wallet: solo rasgos raros (nSequence distinto entre entradas, BIP 125; orden BIP 69
//     cuando el azar lo explicaría menos de 1 vez de cada 720), como dato menor.
// Pesos y umbrales calibrados con 1.050 txs reales (bloques 978704 a 978706): lo que llevan casi
// todas las txs (locktime 0, nSequence final, versión 1) no distingue a nadie y no se enseña.
// Fuera, por no poder comprobarse con una sola tx o por no distinguir a nadie: payjoin (con dos salidas,
// «ni UIH1 ni UIH2» es imposible: exigiría que saliera más de lo que entra; y una entrada de sobra
// es casi siempre una consolidación), posición del cambio, firmas de R baja (la mitad de las txs
// llevan alguna de 72 bytes), redondeo de la comisión y denominaciones de WabiSabi.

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
};

const zeros = v => { let n = 0; while (v > 0 && v % 10 === 0) { v /= 10; n++; } return n; };
const keyOf = o => o.address || o.script || '';
const sats = v => (v >= 1e5 ? numStr(+(v / 1e8).toFixed(8)) + ' ₿' : nf.format(v) + ' sats');

// analyze(tx, { spends }) → { score, grade, label, coinjoin, findings: [{ id, sev, text, why, ins, outs }], tips: [texto] }
// o null si no hay nada que analizar (sin datos, coinbase o listas incompletas). `ins` y `outs` son
// los índices de las entradas y salidas a las que se refiere cada hallazgo. `spends` (opcional) es
// la respuesta de /outspends que la vista ya tiene: [{ spent, txid }] por salida.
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

export function analyze(tx, { spends = null, uses = null } = {}) {
  if (!tx || !Array.isArray(tx.vin) || !Array.isArray(tx.vout) || !tx.vin.length || !tx.vout.length) return null;
  if (tx.vin.some(i => i.coinbase)) return null;
  if ((tx.nIn ?? tx.vin.length) !== tx.vin.length || (tx.nOut ?? tx.vout.length) !== tx.vout.length) return null;
  const ins = tx.vin, known = ins.every(i => i.type || i.script);          // ¿trae el servidor las salidas que se gastan?
  const outs = tx.vout.map((o, n) => ({ ...o, n })).filter(o => o.type !== 'op_return');
  const pay = outs.filter(o => o.value > 0 && o.type !== 'anchor' && o.type !== 'p2a');
  const found = [], tips = new Set();
  let score = 100;
  const all = l => l.map((_, k) => k), nums = l => l.map(o => o.n);
  const add = (id, sev, cost, text, tip, ins_ = [], outs_ = [], why = WHY[id]) => { found.push({ id, sev, text, why: tr(why), tip: tr(TIPS[tip] || ''), ins: ins_, outs: outs_ }); score -= cost; if (tip) tips.add(tip); };

  // --- coinjoin: muchas salidas iguales, cada una a un script distinto, y entradas de varios scripts
  let cj = null;
  if (known && ins.length >= 5) {
    const by = new Map();
    for (const o of pay) by.set(o.value, (by.get(o.value) || []).concat(o));
    let best = null;
    for (const g of by.values()) if (g.length >= 5 && (!best || g.length > best.length)) best = g;
    if (best && new Set(best.map(keyOf)).size === best.length && new Set(ins.map(keyOf)).size >= 5 && pay.length <= 2 * best.length + 1) cj = best;
  }

  // --- reutilización de dirección dentro de la tx
  const inKeys = ins.map(keyOf).filter(Boolean), inSet = new Set(inKeys);
  const back = pay.filter(o => keyOf(o) && inSet.has(keyOf(o)));
  if (back.length) { const bk = new Set(back.map(keyOf)); add('reuse', 'alta', 55, T`Una dirección de entrada vuelve a salir: delata cuál es el cambio.`, 'reuse', all(ins).filter(k => bk.has(keyOf(ins[k]))), nums(back), WHY['reuse-back']); }
  else if (known && inSet.size < inKeys.length) { const cnt = new Map(); for (const k of inKeys) cnt.set(k, (cnt.get(k) || 0) + 1); add('reuse', 'alta', 55, T`Varias entradas gastan de la misma dirección: está reutilizada.`, 'reuse', all(ins).filter(k => cnt.get(keyOf(ins[k])) > 1), [], WHY['reuse-in']); }

  // --- más allá de esta tx (solo si se preguntó): direcciones usadas más de una vez
  if (uses && !found.length) {
    const seen = o => (uses.get(o.address) || 0) > 1, ri = all(ins).filter(k => ins[k].address && seen(ins[k])), ro = nums(pay.filter(o => o.address && seen(o)));
    const text = ri.length && ro.length ? T`Direcciones de entrada y de salida usadas más de una vez: reutilizadas.`
      : ri.length ? (ri.length === 1 ? T`La dirección de una entrada se ha usado más de una vez: reutilizada.` : T`Las direcciones de ${ri.length} entradas se han usado más de una vez: reutilizadas.`)
      : ro.length === 1 ? T`La dirección de la salida ${ro[0] + 1} se ha usado más de una vez: reutilizada.` : T`Las direcciones de ${ro.length} salidas se han usado más de una vez: reutilizadas.`;
    if (ri.length || ro.length) add('reuse', 'alta', 55, text, 'reuse', ri, ro, WHY['reuse-out']);
  }

  if (cj) {
    add('coinjoin', 'info', 0, T`Parece un coinjoin: ${cj.length} salidas idénticas de ${sats(cj[0].value)}. Aquí no vale unir entradas ni buscar el cambio.`, null, [], nums(cj));
    add('coinjoin-vis', 'info', 0, T`Haber pasado por un coinjoin se ve; lo privado depende de cómo se gaste después.`, 'cj', [], nums(cj));
    score = back.length || found[0].id === 'reuse' ? 55 : 90;
  } else {
    // --- propiedad común de las entradas
    const n = ins.length;
    if (n >= 2 && inSet.size !== 1) {
      const cons = n >= 5 && pay.length <= 2;
      add('join', n >= 4 ? 'alta' : 'media', n >= 10 ? 55 : n >= 4 ? 25 : 10,
        cons ? T`Consolidación: ${nf.format(n)} entradas quedan enlazadas entre sí.` : T`${nf.format(n)} entradas juntas: quien mire supondrá que son del mismo dueño.`, 'join', all(ins));
      tips.add('cj');
    }
    // --- cambio: votos por salida (solo con dos salidas; con más, la señal se diluye)
    const types = new Set(pay.map(o => o.type)), inTypes = new Set(ins.map(i => i.type));
    let changed = false;
    if (pay.length === 2 && !back.length) {
      const [a, b] = pay, why = new Map([[a.n, []], [b.n, []]]);
      const za = zeros(a.value), zb = zeros(b.value);
      if (za >= 3 && za - zb >= 2) why.get(b.n).push(T`importe no redondo`); else if (zb >= 3 && zb - za >= 2) why.get(a.n).push(T`importe no redondo`);
      if (known && inTypes.size === 1 && types.size === 2) why.get((inTypes.has(a.type) ? a : b).n).push(T`mismo tipo que las entradas`);
      if (known && n >= 2) {                                   // UIH1: una salida menor que cualquier entrada
        const lo = Math.min(...ins.map(i => i.value));
        if (lo > 0 && (a.value < lo) !== (b.value < lo)) why.get((a.value < lo ? a : b).n).push(T`menor que cualquier entrada`);
      }
      const [x, y] = [...why].sort((p, q) => q[1].length - p[1].length), d = x[1].length - y[1].length;
      const onlyType = d === 1 && x[1].length === 1 && x[1][0] === 'mismo tipo que las entradas';   // eso lo cuenta el hallazgo de abajo
      changed = d >= 2 || d === 1 && !onlyType;
      if (d >= 2) add('change', 'media', 25, T`Cambio probable: la salida ${x[0] + 1} (${x[1].join(', ')}).`, 'change', [], [x[0]]);
      else if (d === 1 && !onlyType) add('change', 'baja', 8, T`Posible cambio: la salida ${x[0] + 1} (${x[1].join(', ')}).`, 'change', [], [x[0]]);
    }
    // --- tipos de script mezclados entre las salidas
    if (!changed && !back.length && pay.length >= 2 && types.size > 1 && known && inTypes.size === 1 && pay.filter(o => inTypes.has(o.type)).length === 1) {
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
  found.sort((p, q) => SEV[p.sev] - SEV[q.sev]);
  if (found.some(f => f.sev !== 'info') || !found.length) tips.add('node');
  return {
    score, grade, coinjoin: !!cj,
    label: cj ? T`Coinjoin probable` : !found.length ? T`Sin indicios` : { buena: T`Buena`, media: T`Media`, debil: T`Débil` }[grade],
    findings: found.slice(0, 5),
    tips: [...tips].slice(0, 3).map(k => tr(TIPS[k])),
  };
}
