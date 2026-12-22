// Formato de cifras y fechas compartido por la interfaz, en el idioma elegido (i18n.js): en español
// y portugués «978.742» y «0,10»; en inglés «978,742» y «0.10»; en francés «978 742» y «0,10».
// useGrouping 'always': en español «1.128», no «1128» (por defecto no agrupa los números de 4 cifras)
import { T, getLang, onLang } from './i18n.js';
// fechas en inglés: «3 Dec, 14:05», con reloj de 24 h; portugués con el formato de Brasil
const NUM = { es: 'es', en: 'en-US', pt: 'pt-BR', fr: 'fr' }, DATE = { es: 'es', en: 'en-GB', pt: 'pt-BR', fr: 'fr' };
export const numLocale = () => NUM[getLang()] || 'es';
export const dateLocale = () => DATE[getLang()] || 'es';
let loc = numLocale(), cur = new Intl.NumberFormat(loc, { useGrouping: 'always' }), fixers = [];
export const nf = { format: v => cur.format(v) };
export const fix = (v, d) => (fixers[d] ||= new Intl.NumberFormat(loc, { useGrouping: 'always', minimumFractionDigits: d, maximumFractionDigits: d })).format(v);
// Quita los ceros de cola de un decimal ya formateado («3,1250» → «3,125»; «2,0» → «2»), con la coma o el punto del idioma.
const DEC = { en: '.' };
export const dec = () => DEC[getLang()] || ',';                            // el separador decimal del idioma
export const trim0 = s => (s.includes(dec()) ? s.replace(/0+$/, '').replace(/[.,]$/, '') : s);
export const numStr = v => String(v).replace('.', dec());                  // un número de JS, con el decimal del idioma
export const fmtRate = r => (r == null || !isFinite(r) ? '—' : r < 1 ? fix(r, 2) : r < 10 ? fix(r, 1) : nf.format(Math.round(r)));
export const fmtBTC = sats => (sats >= 1e8 ? fix(sats / 1e8, 3) : sats >= 1e6 ? fix(sats / 1e8, 4) : fix(sats / 1e8, 6)) + ' ₿';
export const fmtSize = v => (v >= 1000 ? fix(v / 1000, 1) + ' kvB' : nf.format(Math.round(v || 0)) + ' vB');
// El tamaño de una cola o de un bloque, en redondo. Por debajo de 1 kvB (un mempool casi vacío: testnet,
// regtest) se dice en vB, como fmtSize: «320 vB», nunca «0 kvB»; y lo que redondea a 1.000 kvB ya es «1,0 MvB».
export const fmtVsize = v => (v >= 999500 ? fix(v / 1e6, 1) + ' MvB' : v < 999.5 ? fmtSize(Math.max(0, v)) : nf.format(Math.round(v / 1e3)) + ' kvB');
export const fmtUSD = v => '$' + (v >= 100 ? nf.format(Math.round(v)) : fix(v, 2));
// Lo que cuesta un pago corriente (unos 141 vB), en dólares. Sin tarifa o sin precio, null: quien llama enseña sat/vB.
export function payCost(rate, usd) {
  const cents = rate * 141 * usd / 1e6;
  if (!(cents > 0 && cents < Infinity)) return null;
  return cents < 1 ? T`menos de 1 ¢` : cents < 1.5 ? T`1 centavo` : cents < 99.5 ? T`${Math.round(cents)} centavos` : fmtUSD(cents / 100);
}
export function ago(ts) {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return T`hace ${Math.floor(s)} s`;
  if (s < 3600) return T`hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return T`hace ${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return T`hace ${Math.floor(s / 86400)} d`;
}
// Cronómetro desde el último bloque (m:ss); pasadas 3 h deja de ser un cronómetro: «hace 5 h».
export const clock = ts => { const s = Math.max(0, Math.floor(Date.now() / 1000 - ts)); return s >= 10800 ? ago(ts) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// Fechas y horas: en la hora local o, si se elige (lb.utc), en UTC y diciéndolo. «hace N min» no cambia.
let utc = false;
export const setUtc = on => { utc = !!on; };
export const isUtc = () => utc;
const mk = o => [new Intl.DateTimeFormat(dateLocale(), o), new Intl.DateTimeFormat(dateLocale(), { ...o, timeZone: 'UTC' })];
const build = () => ({ date: mk({ dateStyle: 'medium', timeStyle: 'short' }), short: mk({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), day: mk({ dateStyle: 'medium' }),
  dm: mk({ day: 'numeric', month: 'short' }), hm: mk({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) });
let F = build();
onLang(() => { loc = numLocale(); cur = new Intl.NumberFormat(loc, { useGrouping: 'always' }); fixers = []; F = build(); });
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
export const VERSION = '0.25.0';
// Marca de publicación (fecha y letra): cambia en CADA despliegue, aunque la versión no. Es lo que permite saber,
// desde Ajustes → App o el diagnóstico, si la app instalada (que en un iPhone sigue viva días sin recargar) ya
// corre lo último. Sin paso de compilación no puede ponerse sola: se sube a mano al publicar (tests/format.test.mjs).
export const BUILD = '2026-12-22b';
export const VER = `v${VERSION} · ${BUILD}`;
