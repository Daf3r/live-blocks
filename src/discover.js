// La elección se congela al abrir. Usamos solamente piezas del candidato dibujado,
// sin sondear la red ni guardar los identificadores del recorrido.
import { T } from './i18n.js';
import { nf, ago, fmtHM } from './format.js';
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
  const size = large && nf.format(large.e.vsize)+' vB';
  const rate = high && legendRate(high.e.rate)+' sat/vB';
  return [
    [large, T`Mayor tamaño virtual`, size,
      large && T`Elegiste la pieza más grande de la muestra. Ocupa ${size} de espacio virtual.`],
    [oldest, T`Más tiempo a la vista`, oldest && T`Primera observación ${ago(oldest.at/1000)}`,
      oldest && T`Vimos esta pieza por primera vez a las ${fmtHM(oldest.at,true)}. Puede llevar más tiempo en el mempool.`],
    [recent, T`Recién llegada al próximo bloque`, recent && ago(recent.at/1000),
      recent && T`La vimos entrar en el próximo bloque a las ${fmtHM(recent.at,true)}. Aún podía salir antes del minado.`],
    [moved, T`Cambió de posición`, moved && (moved.moves === 1 ? T`Un movimiento` : T`${nf.format(moved.moves)} movimientos`),
      T`La pieza cambió de sitio al reordenarse el mosaico. Eso por sí solo no confirma la transacción.`],
    [high, T`Tarifa más alta`, rate,
      high && T`Al elegirla, su tarifa de ${rate} era la más alta de la muestra. Esto no garantiza que entre en el bloque.`],
  ];
}

export function discover(el, assembly, note) {
  const title = el('h2','',T`Descubre una transacción`);
  title.id = 'discover-title';
  const list = el('div','discover-list');
  const refresh = el('button','',T`Actualizar`), exit = el('button','',T`Cerrar`);
  const panel = el('dialog','',null,title,
    el('p','',T`Elige una pieza de la muestra para seguirla con la lupa. Solo usamos datos que ya ves aquí.`),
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
      const row = el('button','',null,tile,el('span','',null,el('b','',name),el('small','',detail || T`Aún sin observar`)));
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
