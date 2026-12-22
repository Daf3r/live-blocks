// La elección se congela al abrir. Usamos solamente piezas del candidato dibujado,
// sin sondear la red ni guardar los identificadores del recorrido.
import { T } from './i18n.js';
import { nf, fix, ago, fmtHM } from './format.js';
import { legendRate } from './color.js';
import { icon } from './icons.js';

export function discoveries(tiles, activity, now = Date.now()) {
  let large, oldest, recent, moved, high;
  const observed = t => Number.isFinite(t) && t > 0 && t <= now;
  for (const { e } of tiles || []) {
    if (!e?.id || e.coinbase || e.unknown || e.ghost || e.dead || e.gone) continue;
    if (Number.isFinite(e.vsize) && e.vsize > (large?.e.vsize ?? 0)) large = {e};
    if (Number.isFinite(e.rate) && e.rate > (high?.e.rate ?? 0)) high = {e};
    const a = activity?.(e.id);
    if (!a) continue;
    if (observed(a.first) && a.first < (oldest?.at ?? Infinity)) oldest = {e,at:a.first};
    // Una carga inicial, por reciente que sea, no es una entrada observada.
    if (observed(a.entered) && now-a.entered < 60000 && a.entered > (recent?.at ?? 0)) recent = {e,at:a.entered};
    if (Number.isSafeInteger(a.moves) && a.moves > (moved?.moves ?? 0)) moved = {e,moves:a.moves};
  }
  return {large,oldest,recent,moved,high};
}

function choices({large,oldest,recent,moved,high}) {
  const size = large && T`${fix(large.e.vsize/1e4,1)} % del bloque`;
  const rate = high && legendRate(high.e.rate)+' sat/vB';
  return [
    [large, T`El que más ocupa`, size,
      large && T`Es el que más sitio ocupa: ${size}.`],
    [oldest, T`El que lleva más rato aquí`, oldest && T`Lo vimos llegar ${ago(oldest.at/1000)}`,
      oldest && T`Lo vimos por primera vez a las ${fmtHM(oldest.at,true)}. Puede que ya esperara desde antes.`],
    [recent, T`El último en entrar`, recent && ago(recent.at/1000),
      recent && T`Lo vimos entrar en el próximo bloque a las ${fmtHM(recent.at,true)}. Todavía puede salir.`],
    [moved, T`El que más se ha movido`, moved && (moved.moves === 1 ? T`Un movimiento` : T`${nf.format(moved.moves)} movimientos`),
      T`Cambió de sitio al reordenarse el bloque. Eso no significa que esté confirmado.`],
    [high, T`El que más paga`, rate,
      high && T`Al elegirlo, era el que más pagaba por entrar: ${rate}. Eso no garantiza que entre.`],
  ];
}

export function discover(el, assembly, note) {
  const title = el('h2','',T`Descubre un pago`);
  title.id = 'discover-title';
  const list = el('div','discover-list');
  const refresh = el('button','',T`Actualizar`), exit = el('button','',T`Cerrar`);
  const panel = el('dialog','',null,title,
    el('p','',T`Elige uno y síguelo con la lupa.`),
    list,el('div','acts',null,refresh,exit));
  panel.id = 'a-discovery';
  panel.setAttribute('aria-labelledby',title.id);
  const show = () => {
    const picks = discoveries(assembly.candidates(), id => assembly.activity?.(id));
    list.replaceChildren();
    if (!Object.values(picks).some(Boolean)) {
      list.append(el('p','',T`Esperando transacciones…`));
      return;
    }
    for (const [item,name,detail,why] of choices(picks)) {
      const tile = el('i');
      const row = el('button','',null,tile,el('span','',null,el('b','',name),el('small','',detail || T`Todavía ninguno`)));
      if (item) {
        tile.style.backgroundColor = item.e.col;
        tile.style.width = Math.min(30,10+Math.sqrt(item.e.vsize || 0)/3)+'px';
        row.append(icon('search',18));
        row.onclick = () => {
          panel.close();
          if (!assembly.follow(item.e.id,why)) return note(T`La transacción ya no está en la muestra.`);
          const steps = document.getElementById('a-steps');
          requestAnimationFrame(() => steps.focus({preventScroll:true}));
        };
      } else row.disabled = true;
      list.append(row);
    }
  };
  refresh.onclick = show;
  exit.onclick = () => panel.close();
  panel.onclose = () => panel.remove();
  panel.onkeydown = ev => ev.stopPropagation();
  show();
  document.body.append(panel);
  panel.showModal();
}
