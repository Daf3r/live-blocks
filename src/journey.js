// Solo observaciones de la lupa actual. Ninguna consulta, identificador ni persistencia.
import { T } from './i18n.js';
import { dateLocale, isUtc, nf } from './format.js';

function label(e) {
  if (e.conf > 1) return nf.format(e.conf)+' '+T`confirmaciones`;
  if (e.phase === 'mined') return T`Confirmada en #${nf.format(e.height)}`;
  if (e.move) return T`Cambió de posición en el mosaico`;
  if (e.phase === 'candidate') return T`En el próximo bloque`;
  if (e.phase === 'pool') return T`En el mempool`;
  return T`Fuera de la muestra`;
}

export function journey(el,entries,camera,setCamera,done,choice) {
  const heading = el('h2','',T`Recorrido de la transacción`);
  heading.id = 'journey-title';
  const list = el('ol');
  const fmt = new Intl.DateTimeFormat(dateLocale(),{hourCycle:'h23',hour:'2-digit',minute:'2-digit',
    second:'2-digit',timeZone:isUtc() ? 'UTC' : undefined});
  const update = () => {
    list.replaceChildren(...entries.map(e => {
      const stamp = el('time','',fmt.format(e.time)+(isUtc() ? ' UTC' : ''));
      stamp.dateTime = new Date(e.time).toISOString();
      return el('li','',null,el('span','',label(e)),stamp);
    }));
  };
  const group = el('div','sgc');
  group.setAttribute('role','group');
  group.setAttribute('aria-label',T`Lupa`);
  for (const [flag,name] of [[true,T`Seguir con lupa`],[false,T`Solo resaltar`]]) {
    const button = el('button','',name);
    button.setAttribute('aria-pressed',String(flag === camera));
    button.onclick = () => {
      for (const b of group.children) b.setAttribute('aria-pressed',String(b === button));
      setCamera(flag);
    };
    group.append(button);
  }
  const exit = el('button','primary',T`Cerrar`);
  const panel = el('dialog','',null,heading,choice && el('p','journey-choice',choice),el('p','',T`Últimos cambios que viste desde que empezaste a seguir la pieza. Se borran al dejar de seguirla.`),group,list,exit);
  panel.id = 'a-journey';
  panel.setAttribute('aria-labelledby',heading.id);
  const close = () => panel.close();
  exit.onclick = close;
  panel.onclose = () => { panel.remove(); done(); };
  panel.onkeydown = e => e.stopPropagation();
  document.body.append(panel);
  update();
  panel.showModal();
  return {update,close};
}
