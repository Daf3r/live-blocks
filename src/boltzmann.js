// Entropía de una tx a la manera de Boltzmann (LaurentMT, 2015-2017): de cuántas formas se pueden
// emparejar sus entradas con sus salidas sin que nadie reciba más de lo que pone. Función pura, sin
// DOM y sin red. Mira solo importes: no sabe nada de huellas, tipos de script ni de lo que pasa antes
// o después, así que es una cota de la ambigüedad «sobre el papel», no una medida de privacidad.
//
// Una «interpretación» reparte las entradas en grupos (cada uno, de alguien) y da a cada grupo un
// grupo de salidas, de modo que lo que entra en cada grupo ≥ lo que sale (la diferencia es su parte
// de la comisión). N = número de interpretaciones; entropía = log2(N); probabilidad de enlace
// entrada → salida = interpretaciones en que van juntas / N; enlace determinista = probabilidad 1.
// Como en el original (opciones por defecto PRECHECK, LINKABILITY, MERGE_INPUTS): se juntan las
// entradas de una misma dirección, se ignoran las salidas de valor 0 y no se suponen «comisiones
// entre participantes» (las de JoinMarket). Eficiencia = N / N del coinjoin perfecto más cercano.
//
// Cálculo: recuento por subconjuntos con memoria (el grupo de la primera entrada que queda, con
// todas las salidas que le caben) y, para la matriz, cuántos caminos pasan por cada grupo. El coste
// crece como 3^(entradas + salidas): se corta por número de pasos (igual en cualquier aparato), y
// pasado el límite se dice que no se ha calculado; nunca se da un número a medias.

export const LIMITS = { txos: 12, steps: 2.5e6 };        // entradas (tras juntar) o salidas; pasos del recuento y de la matriz

const bits = m => { const l = []; for (let k = 0; m; k++, m >>>= 1) if (m & 1) l.push(k); return l; };
const pop = m => { let c = 0; for (; m; m &= m - 1) c++; return c; };
const sums = vals => { const s = new Float64Array(1 << vals.length); for (let m = 1; m < s.length; m++) { const low = m & -m; s[m] = s[m ^ low] + vals[31 - Math.clz32(low)]; } return s; };

// Interpretaciones de un coinjoin perfecto de a entradas y b salidas (todas iguales, sin comisión,
// una cantidad múltiplo de la otra): cada grupo de s entradas se lleva r·s salidas.
export function perfect(a, b) {
  if (a > b) [a, b] = [b, a];
  if (!(a >= 1) || b % a) return null;
  const r = b / a, C = (n, k) => { if (k < 0 || k > n) return 0; let x = 1; for (let i = 1; i <= k; i++) x = x * (n - k + i) / i; return Math.round(x); };
  const memo = new Map(), P = (k, M) => {
    if (!k) return M ? 0 : 1;
    const key = k * 1e4 + M; if (memo.has(key)) return memo.get(key);
    let t = 0; for (let s = 1; s <= k; s++) t += C(k - 1, s - 1) * C(M, r * s) * P(k - s, M - r * s);
    memo.set(key, t); return t;
  };
  return P(a, b);
}
// Estructura del coinjoin perfecto más cercano (igual que get_closest_perfect_coinjoin)
export const closest = (a, b) => { if (a > b) [a, b] = [b, a]; return b % a === 0 ? [a, b] : [a, a * (1 + Math.floor(b / a))]; };

// boltzmann(tx) → { ok: true, n, entropy, eff, lpm, det, origins, merged, fee } o { ok: false, reason }
//   lpm[o][i]: probabilidad de que la salida o se pague con la entrada i (índices originales de la tx;
//              las salidas de valor 0 quedan con null);
//   det: [[o, i]] enlaces deterministas; origins[o]: cuántas entradas pueden haber pagado la salida o;
//   merged: cuántas entradas se juntaron por compartir dirección.
// reason: 'data' (faltan importes o no cuadran), 'big' (pasa de LIMITS).
export function boltzmann(tx, { steps: maxSteps = LIMITS.steps, txos = LIMITS.txos } = {}) {
  if (!tx || !Array.isArray(tx.vin) || !Array.isArray(tx.vout) || !tx.vin.length || !tx.vout.length) return { ok: false, reason: 'data' };
  if (tx.vin.some(i => i.coinbase) || (tx.nIn ?? tx.vin.length) !== tx.vin.length || (tx.nOut ?? tx.vout.length) !== tx.vout.length) return { ok: false, reason: 'data' };
  if (!tx.vin.every(i => Number.isSafeInteger(i.value) && i.value > 0) || !tx.vout.every(o => Number.isSafeInteger(o.value) && o.value >= 0)) return { ok: false, reason: 'data' };
  // entradas de una misma dirección: un solo dueño, un solo grupo
  const groups = [], at = new Map();
  tx.vin.forEach((x, k) => { const key = x.address || x.script || '#' + k; if (!at.has(key)) { at.set(key, groups.length); groups.push({ v: 0, ins: [] }); } const g = groups[at.get(key)]; g.v += x.value; g.ins.push(k); });
  const outs = tx.vout.map((o, k) => ({ v: o.value, k })).filter(o => o.v > 0);
  const sumI = groups.reduce((s, g) => s + g.v, 0), sumO = outs.reduce((s, o) => s + o.v, 0), fee = sumI - sumO;
  if (fee < 0 || !outs.length) return { ok: false, reason: 'data' };
  const n = groups.length, m = outs.length, merged = tx.vin.length - n;
  const result = (N, L) => {
    const lpm = tx.vout.map(() => null), det = [], origins = tx.vout.map(() => 0);
    outs.forEach((o, oi) => {
      lpm[o.k] = tx.vin.map(() => 0);
      groups.forEach((g, gi) => { const p = L ? L[oi][gi] / N : 1; for (const i of g.ins) { lpm[o.k][i] = p; if (p > 0) origins[o.k]++; if (p === 1) det.push([o.k, i]); } });
    });
    const [a, b] = closest(n, m), pc = N > 1 ? perfect(a, b) : null;
    return { ok: true, n: N, entropy: Math.log2(N), eff: N > 1 && pc ? N / pc : 0, lpm, det, origins, merged, fee, ins: n, outs: m };
  };
  // casos sin nada que repartir: una sola entrada (todo sale de ella) o una salida que nadie más pudo pagar
  if (n === 1 || m === 1 && groups.every(g => g.v > fee)) return result(1, null);
  if (n > txos || m > txos) return { ok: false, reason: 'big', ins: n, outs: m };

  const vi = groups.map(g => g.v), vo = outs.map(o => o.v), SI = sums(vi), SO = sums(vo), SH = 2 ** m;
  const memo = new Map();
  let used = 0;
  const BIG = {};
  // f(I, O): de cuántas formas se reparten las entradas I con las salidas O
  const f = (I, O) => {
    if (!I) return O ? 0 : 1;
    const key = I * SH + O, got = memo.get(key);
    if (got !== undefined) return got;
    let total = 0;
    if (SI[I] >= SO[O]) {
      const low = I & -I, rest = I ^ low, vO = SO[O];
      for (let sub = rest; ; sub = (sub - 1) & rest) {
        const S = low | sub, vS = SI[S], Ir = I ^ S, lo = vO - SI[Ir];
        if (lo <= vS) {
          for (let T = O; ; T = (T - 1) & O) {
            if (++used > maxSteps) throw BIG;
            const vT = SO[T];
            if (vT <= vS && vT >= lo) total += f(Ir, O ^ T);
            if (!T) break;
          }
        }
        if (!sub) break;
      }
    }
    memo.set(key, total);
    return total;
  };
  const ALL_I = 2 ** n - 1, ALL_O = SH - 1;
  let N;
  try { N = f(ALL_I, ALL_O); } catch (e) { if (e === BIG) return { ok: false, reason: 'big', ins: n, outs: m }; throw e; }
  if (!(N >= 1) || !Number.isSafeInteger(N)) return { ok: false, reason: 'big', ins: n, outs: m };
  if (N === 1) return result(1, null);
  // matriz: caminos que llegan a cada estado × caminos que salen tras cada grupo
  const F = new Map([[ALL_I * SH + ALL_O, 1]]), W = new Map();
  const states = [...memo.entries()].filter(([, v]) => v > 0).map(([k]) => k).sort((a, b) => pop(Math.floor(b / SH)) - pop(Math.floor(a / SH)));
  for (const key of states) {
    const w0 = F.get(key);
    if (!w0) continue;
    const I = Math.floor(key / SH), O = key % SH, low = I & -I, rest = I ^ low, vO = SO[O];
    for (let sub = rest; ; sub = (sub - 1) & rest) {
      const S = low | sub, vS = SI[S], Ir = I ^ S, lo = vO - SI[Ir];
      if (lo <= vS) {
        for (let T = O; ; T = (T - 1) & O) {
          if (++used > maxSteps) return { ok: false, reason: 'big', ins: n, outs: m };
          const vT = SO[T];
          if (vT <= vS && vT >= lo) {
            const nk = Ir * SH + (O ^ T), c = Ir ? memo.get(nk) || 0 : (O ^ T ? 0 : 1);
            if (c) { if (Ir) F.set(nk, (F.get(nk) || 0) + w0); const ek = S * SH + T; W.set(ek, (W.get(ek) || 0) + w0 * c); }
          }
          if (!T) break;
        }
      }
      if (!sub) break;
    }
  }
  const L = vo.map(() => vi.map(() => 0));
  for (const [ek, w] of W) {
    const S = Math.floor(ek / SH), T = ek % SH, bi = bits(S), bo = bits(T);
    if ((used += bi.length * bo.length) > maxSteps) return { ok: false, reason: 'big', ins: n, outs: m };
    for (const o of bo) for (const i of bi) L[o][i] += w;
  }
  return result(N, L);
}
