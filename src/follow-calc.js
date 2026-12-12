// Cálculos puros de «Siguiendo» (txs seguidas): sin DOM ni red, para poder probarlos
// (tests/follow.test.mjs). Aquí «i» son los bloques que una tx tiene por delante: 0 = entra en el
// próximo; null = aún no se sabe.

import { nf } from './format.js';
import { T } from './i18n.js';

export const WATCH_MAX = 20, NOTE_MAX = 40;

// Orden por urgencia: primero lo que pide atención (ya no está en el mempool, lleva mucho
// esperando), luego lo que antes entra, después lo que aún no se sabe y al final lo confirmado.
// w: { c: altura de confirmación o 0, gone, stuck, i }
export function urgency(w) {
  if (w.c) return 5;
  if (w.gone) return 0;
  if (w.stuck) return 1;
  if (w.i == null) return 4;
  return w.i === 0 ? 2 : 3;
}
export function byUrgency(a, b) {
  const ra = urgency(a), rb = urgency(b);
  if (ra !== rb) return ra - rb;
  if (ra === 5) return b.c - a.c;                                // lo último confirmado, arriba
  if (ra === 1) return (b.i ?? 99) - (a.i ?? 99);                // atascadas: la más lejos, antes
  if (ra === 3) return a.i - b.i;                                // en cola: la que antes entra, antes
  return 0;                                                      // lo demás, en el orden en que se siguieron
}

// Espera aproximada en minutos para una tx con «i» bloques por delante. avgMs: lo que tarda un
// bloque en esta época (si se sabe); se acota para que una racha rara no dispare la cifra. Se
// redondea a 5 min (a 10 por encima de una hora): es una estimación, no una promesa. rest = está
// al fondo de la cola (más allá de lo que el servidor estima): no se da cifra.
export function etaMinutes(i, avgMs = 600000, rest = false) {
  if (!Number.isInteger(i) || i < 0 || rest) return null;
  const per = Math.min(20, Math.max(5, (avgMs > 0 ? avgMs : 600000) / 60000)), m = (i + 1) * per, step = m > 60 ? 10 : 5;
  return Math.max(step, Math.round(m / step) * step);
}
export function etaText(min) {
  if (min == null) return '';
  return min < 60 ? `≈ ${min} min` : `≈ ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

// ¿Lleva demasiado esperando? h0: altura cuando se empezó a seguir; tip: altura de ahora; cut: fee
// mínima del próximo bloque. waited = bloques minados desde entonces. Atascada: más de 3 bloques
// y sigue sin entrar en el próximo. low: paga menos que el corte (esperará, sin más).
export function stuckInfo({ h0, tip, i, rate, cut }) {
  const waited = h0 > 0 && tip >= h0 ? tip - h0 : 0, out = i == null || i > 0;
  return { waited, stuck: out && waited > 3, low: out && rate > 0 && cut > 0 && rate < cut };
}

// «¿Y ahora qué?»: del estado de una tx a la clave de un consejo de una línea (o null si aún no hay
// nada que decir). s: { conf: nº de confirmaciones (0 = sin confirmar; true = confirmada, sin cifra),
// gone, i, rest, stuck, low, rbf: true | false | undefined (no se sabe) }.
export function nextStep(s) {
  if (!s) return null;
  if (s.conf) return s.conf === true ? 'mined' : s.conf >= 6 ? 'done' : 'conf';
  if (s.gone) return 'gone';
  if (!Number.isInteger(s.i) || s.i < 0) return null;            // aún no se sabe dónde está
  if (s.i === 0) return 'next';
  if (s.stuck || s.low || s.rest) return s.rbf === true ? 'rbf' : s.rbf === false ? 'cpfp' : 'bump';
  return 'queue';
}
// Las frases: 14 palabras o menos, sin prometer plazos. n: confirmaciones (para 'conf' y 'done').
export function nextStepText(key, n = 0) {
  switch (key) {
    case 'mined': return T`Listo: ya está en un bloque.`;
    case 'conf': return T`Listo: ${n} ${n === 1 ? T`confirmación` : T`confirmaciones`}. Con 6 se suele dar por definitiva.`;
    case 'done': return T`Listo: ${nf.format(n)} confirmaciones. No hay nada más que hacer.`;
    case 'gone': return T`Mira en tu monedero: pudo ser reemplazada o descartada.`;
    case 'next': return T`Podría entrar en el próximo bloque. La tarifa de corte puede cambiar.`;
    case 'queue': return T`Espera: avanza en la cola con cada bloque.`;
    case 'rbf': return T`Si corre prisa, sube la fee desde tu monedero (RBF). Si no, espera.`;
    case 'cpfp': return T`No señaliza RBF. Si corre prisa, una hija puede pagar por ella (CPFP).`;
    case 'bump': return T`Si corre prisa: subir la fee (RBF, si lo permite) o CPFP.`;
    default: return '';
  }
}

// La nota de una tx: una línea de texto corta. Fuera saltos de línea y caracteres de control.
export function cleanNote(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/[\x00-\x1f\x7f\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
}

// CSV de las txs seguidas (para una hoja de cálculo). Las notas son texto libre: se entrecomillan,
// y las que empezarían una fórmula (= + - @) llevan un apóstrofo delante.
const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function watchCsv(list) {
  const rows = [['txid', T`estado`, T`bloque`, T`seguida_desde`, T`confirmada`, T`nota`]];
  const iso = t => (t > 0 ? new Date(t).toISOString() : '');
  for (const w of list) rows.push([w.id, w.c ? T`confirmada` : w.gone ? T`no está en el mempool` : T`sin confirmar`, w.c > 1 ? w.c : '', iso(w.t), iso(w.ct), w.n || '']);
  return rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

// Copia de seguridad de los ajustes: de un JSON ajeno solo se aceptan las claves conocidas, con
// valores de texto y de tamaño razonable. Devuelve { clave: valor } o null si no es una copia.
export function pickBackup(obj, keys, max = 8000, limits = {}) {
  if (!obj || typeof obj !== 'object' || obj.app !== 'live-blocks' || !obj.data || typeof obj.data !== 'object') return null;
  const out = {};
  for (const k of keys) {
    const v = obj.data[k];
    if (typeof v === 'string' && v.length <= (limits[k] ?? max)) out[k] = v;
  }
  return out;
}
