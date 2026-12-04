// Formato de cifras y fechas (español) compartido por la interfaz.
// useGrouping 'always': en español «1.128», no «1128» (por defecto no agrupa los números de 4 cifras)
export const nf = new Intl.NumberFormat('es', { useGrouping: 'always' });
const fixers = [];
export const fix = (v, d) => (fixers[d] ||= new Intl.NumberFormat('es', { useGrouping: 'always', minimumFractionDigits: d, maximumFractionDigits: d })).format(v);
export const fmtRate = r => (r == null || !isFinite(r) ? '—' : r < 1 ? fix(r, 2) : r < 10 ? fix(r, 1) : nf.format(Math.round(r)));
export const fmtBTC = sats => (sats >= 1e8 ? fix(sats / 1e8, 3) : sats >= 1e6 ? fix(sats / 1e8, 4) : fix(sats / 1e8, 6)) + ' ₿';
export const fmtSize = v => (v >= 1000 ? fix(v / 1000, 1) + ' kvB' : nf.format(Math.round(v || 0)) + ' vB');
export const fmtVsize = v => (v >= 1e6 ? fix(v / 1e6, 1) + ' MvB' : nf.format(Math.round(v / 1e3)) + ' kvB');
export const fmtUSD = v => '$' + (v >= 100 ? nf.format(Math.round(v)) : fix(v, 2));
export function ago(ts) {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return `hace ${Math.floor(s)} s`;
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `hace ${Math.floor(s / 86400)} d`;
}
// Cronómetro desde el último bloque (m:ss); pasadas 3 h deja de ser un cronómetro: «hace 5 h».
export const clock = ts => { const s = Math.max(0, Math.floor(Date.now() / 1000 - ts)); return s >= 10800 ? ago(ts) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// Fechas y horas: en la hora local o, si se elige (lb.utc), en UTC y diciéndolo. «hace N min» no cambia.
let utc = false;
export const setUtc = on => { utc = !!on; };
export const isUtc = () => utc;
const mk = o => [new Intl.DateTimeFormat('es', o), new Intl.DateTimeFormat('es', { ...o, timeZone: 'UTC' })];
const F = { date: mk({ dateStyle: 'medium', timeStyle: 'short' }), short: mk({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), day: mk({ dateStyle: 'medium' }),
  dm: mk({ day: 'numeric', month: 'short' }), hm: mk({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) };
const fmt = (k, d, tag = true) => F[k][utc ? 1 : 0].format(d) + (utc && tag ? ' UTC' : '');
export const fmtDate = ts => fmt('date', new Date(ts * 1000));
export const fmtShort = ts => fmt('short', new Date(ts * 1000));            // «3 dic, 14:05»
export const fmtDay = ts => fmt('day', new Date(ts * 1000), false);         // solo el día: sin etiqueta
export const fmtDayMonth = d => fmt('dm', d, false);
export const fmtHM = (d, tag = false) => fmt('hm', d, tag);                 // «14:05»

// Halving: puro protocolo (210 000 bloques por era), nada inventado.
export const HALVING = 210_000;
export const subsidy = h => Math.floor(5_000_000_000 / 2 ** Math.floor(h / HALVING));   // sats

// URL de esta página con otros parámetros. Siempre limpia: sin parámetros no queda un «?» colgando
// (que es lo que dejan `location.search = ''` y una URL que ya lo traía).
export function pageUrl(params) {
  const qs = params.toString();
  return location.pathname + (qs ? '?' + qs : '') + location.hash;
}

// Versión visible en ⚙ (y en el diagnóstico): se sube a mano con cada tanda de cambios.
export const VERSION = '0.4.0';
