// Formato de cifras y fechas (español) compartido por la interfaz.
// useGrouping 'always': en español «1.128», no «1128» (por defecto no agrupa los números de 4 cifras)
export const nf = new Intl.NumberFormat('es', { useGrouping: 'always' });
export const fix = (v, d) => new Intl.NumberFormat('es', { useGrouping: 'always', minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
export const fmtRate = r => (r == null || !isFinite(r) ? '—' : r < 1 ? fix(r, 2) : r < 10 ? fix(r, 1) : nf.format(Math.round(r)));
export const fmtBTC = sats => (sats >= 1e8 ? fix(sats / 1e8, 3) : sats >= 1e6 ? fix(sats / 1e8, 4) : fix(sats / 1e8, 6)) + ' ₿';
export const fmtSize = v => (v >= 1000 ? fix(v / 1000, 1) + ' kvB' : nf.format(Math.round(v || 0)) + ' vB');
export const fmtVsize = v => (v >= 1e6 ? fix(v / 1e6, 1) + ' MvB' : nf.format(Math.round(v / 1e3)) + ' kvB');
export const fmtUSD = v => '$' + (v >= 100 ? nf.format(Math.round(v)) : fix(v, 2));
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function ago(ts) {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return `hace ${Math.floor(s)} s`;
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `hace ${Math.floor(s / 86400)} d`;
}
export const clock = ts => { const s = Math.max(0, Math.floor(Date.now() / 1000 - ts)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const dateFmt = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
export const fmtDate = ts => dateFmt.format(new Date(ts * 1000));

// Halving: puro protocolo (210 000 bloques por era), nada inventado.
export const HALVING = 210_000;
export const subsidy = h => Math.floor(5_000_000_000 / 2 ** Math.floor(h / HALVING));   // sats

// URL de esta página con otros parámetros. Siempre limpia: sin parámetros no queda un «?» colgando
// (que es lo que dejan `location.search = ''` y una URL que ya lo traía).
export function pageUrl(params) {
  const qs = params.toString();
  return location.pathname + (qs ? '?' + qs : '') + location.hash;
}
