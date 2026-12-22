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

// where: el que da scene.where(). Devuelve [comparación, destino]; cualquiera de los dos puede faltar.
export function plain({ rate, rates = [], where, height }) {
  if (where === 'coinbase') return [T`Es el pago a quien minó este bloque.`, null];
  const r = rank(rate, rates), done = where === 'block';
  const pays = r == null ? null
    : r === 'top' ? (done ? T`Fue de los que más pagaron por entrar.` : T`Es de los que más pagan por entrar.`)
    : r === 'low' ? (done ? T`Fue de los que menos pagaron por entrar.` : T`Es de los que menos pagan por entrar.`)
    : r === 'same' ? (done ? T`Pagó por entrar lo mismo que muchos.` : T`Paga por entrar lo mismo que muchos.`)
    : done ? T`Pagó más por entrar que ${r} de cada 10.` : T`Paga más por entrar que ${r} de cada 10.`;
  const next = done ? (height != null ? T`Ya está en el bloque ${nf.format(height)}.` : null)
    : where === 'next' || where === 'likely' ? T`Por ahora entra en el próximo bloque.`
    : where === 'wait' ? T`Por ahora le toca esperar.` : null;
  return [pays, next];
}

// Compara un cuadrado de la escena con los que se ven a su lado: los que esperan o los de su bloque.
export function plainTile(scene, id) {
  const e = scene.find(id, false)?.e;
  if (!e || e.unknown || e.ghost) return [null, null];
  const where = scene.where(e), mined = e.where === 'block';
  const others = mined ? scene.block.ents : [...scene.pool.values()];
  return plain({ rate:e.rate, where, height:mined ? scene.block.meta?.height : null,
    rates:others.filter(x => !x.unknown && !x.ghost && !x.coinbase).map(x => x.rate) });
}
