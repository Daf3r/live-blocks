// Lo primero que hace cualquiera es tocar un cuadrado. Esto le dice qué tiene delante sin siglas
// ni unidades: cuánto paga frente a los demás y qué le espera. Las cifras van aparte, para quien las quiera.
import { T } from './i18n.js';
import { nf } from './format.js';

// Qué parte paga menos y qué parte paga más. Con pocos cuadrados no se compara nada.
export function rank(rate, rates) {
  const all = rates.filter(r => r >= 0), n = all.length;
  if (n < 20 || !(rate >= 0)) return null;
  const below = all.filter(r => r < rate).length / n, above = all.filter(r => r > rate).length / n;
  if (above < .05 && below >= .5) return 'top';
  if (below < .1) return above < .5 ? 'same' : 'low';
  return Math.min(9, Math.floor(below * 10 + 1e-9));
}

// En pantalla solo están los que caben en el próximo bloque (rates). Detrás esperan muchos más, que pagan
// menos o lo mismo que los últimos en entrar. Por eso, a la altura de esos últimos no se da una proporción.
export function queue(rate, rates, waiting) {
  const all = rates.filter(r => r >= 0).sort((a, b) => a - b), n = all.length;
  if (n < 20 || !(rate >= 0) || !(waiting > n * 1.2)) return null;
  const last = all[Math.floor(n * .05)];
  if (rate <= last * 1.01) return rate < last * .99 ? 'under' : 'last';
  const over = all.filter(r => r >= rate).length;
  return { share:Math.floor(100 * (waiting - over) / waiting), late:over > n * .75 };
}

// where: el que da scene.where(). Devuelve [comparación, destino]; cualquiera de los dos puede faltar.
// waiting: cuántos esperan en total, si rates son solo los del próximo bloque.
export function plain({ rate, rates = [], where, height, waiting }) {
  if (where === 'coinbase') return [T`Es el pago a quien minó este bloque.`, null];
  const done = where === 'block', q = done ? null : queue(rate, rates, waiting), r = q ? null : rank(rate, rates);
  const pays = q ? (q.share >= 99 ? T`Paga más que casi todos los que esperan.`
      : q.share ? T`Paga más que ${q.share} de cada 100 que esperan.`
      : where === 'wait' ? (q === 'under' ? T`Paga menos que los que van a entrar.` : T`Paga por entrar lo mismo que muchos.`)
      : T`Paga lo justo para entrar.`)
    : r == null ? null
    : r === 'top' ? (done ? T`Fue de los que más pagaron por entrar.` : T`Es de los que más pagan por entrar.`)
    : r === 'low' ? (done ? T`Fue de los que menos pagaron por entrar.` : T`Es de los que menos pagan por entrar.`)
    : r === 'same' ? (done ? T`Pagó por entrar lo mismo que muchos.` : T`Paga por entrar lo mismo que muchos.`)
    : done ? T`Pagó más por entrar que ${r} de cada 10.` : T`Paga más por entrar que ${r} de cada 10.`;
  const next = done ? (height != null ? T`Ya está en el bloque ${nf.format(height)}.` : null)
    : where === 'next' || where === 'likely' ? (q && (q.late || !q.share) ? T`Por ahora entra, pero va de los últimos.` : T`Por ahora entra en el próximo bloque.`)
    : where === 'wait' ? T`Por ahora le toca esperar.` : null;
  return [pays, next];
}

// Compara un cuadrado de la escena con los que esperan o con los de su bloque.
export function plainTile(scene, id) {
  const e = scene.find(id, false)?.e;
  if (!e || e.unknown || e.ghost) return [null, null];
  const where = scene.where(e), mined = e.where === 'block', waiting = !mined && scene.projMode ? scene.waiting : null;
  const others = mined ? scene.block.ents : [...scene.pool.values()].filter(x => !waiting || x.band);
  return plain({ rate:e.rate, where, waiting, height:mined ? scene.block.meta?.height : null,
    rates:others.filter(x => !x.unknown && !x.ghost && !x.coinbase).map(x => x.rate) });
}
