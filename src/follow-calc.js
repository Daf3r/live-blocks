// Cálculos puros de «Siguiendo» (txs seguidas): sin DOM ni red, para poder probarlos
// (tests/follow.test.mjs). Aquí «i» son los bloques que una tx tiene por delante: 0 = entra en el
// próximo; null = aún no se sabe.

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

// La nota de una tx: una línea de texto corta. Fuera saltos de línea y caracteres de control.
export function cleanNote(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/[\x00-\x1f\x7f\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
}

// CSV de las txs seguidas (para una hoja de cálculo). Las notas son texto libre: se entrecomillan,
// y las que empezarían una fórmula (= + - @) llevan un apóstrofo delante.
const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function watchCsv(list) {
  const rows = [['txid', 'estado', 'bloque', 'seguida_desde', 'confirmada', 'nota']];
  const iso = t => (t > 0 ? new Date(t).toISOString() : '');
  for (const w of list) rows.push([w.id, w.c ? 'confirmada' : w.gone ? 'no está en el mempool' : 'sin confirmar', w.c > 1 ? w.c : '', iso(w.t), iso(w.ct), w.n || '']);
  return rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

// Copia de seguridad de los ajustes: de un JSON ajeno solo se aceptan las claves conocidas, con
// valores de texto y de tamaño razonable. Devuelve { clave: valor } o null si no es una copia.
export function pickBackup(obj, keys, max = 8000) {
  if (!obj || typeof obj !== 'object' || obj.app !== 'live-blocks' || !obj.data || typeof obj.data !== 'object') return null;
  const out = {};
  for (const k of keys) { const v = obj.data[k]; if (typeof v === 'string' && v.length <= max) out[k] = v; }
  return out;
}
