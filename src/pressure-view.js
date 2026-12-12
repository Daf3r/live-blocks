import { T } from './i18n.js';
import { nf, fix, fmtRate } from './format.js';
import { depths, cuts, changes } from './pressure.js';

const names=()=>[T`En calma`,T`Con cola`,T`Saturada`,T`En llamas`];
const labels=()=>[
  T`La cola y la tarifa están por debajo del primer umbral.`,
  T`Se acumulan transacciones o sube la tarifa para entrar.`,
  T`La espera puede crecer para las transacciones con menor tarifa.`,
  T`Hay mucha competencia por espacio o una cola muy grande.`,
];
const rate=n=>n==null?'—':fmtRate(n)+' sat/vB';
const volume=q=>fix(q,q<10?2:1)+' MvB';
const delta=(n,unit)=>n==null?'—':(n>0?'+':'')+fix(n,2)+' '+unit;
export function meter({el,button,demo,simulate}) {
  const trend=changes(), icon=el('span','pressure-meter'), title=el('b'), size=el('span','num');
  icon.setAttribute('aria-hidden','true');
  icon.append(...depths.map(()=>el('i')));
  button.append(icon,title,size,el('i','a-chevron'));
  let now, change, flow, panel, render, selected=null;
  function open() {
    if (!now || panel || button.inert || document.querySelector('dialog[open]')) return;
    const heading=el('h2','',T`Presión del mempool`);
    heading.id='pressure-title';
    const close=el('button','layer-close','×');
    close.setAttribute('aria-label',T`Cerrar`);
    panel=el('dialog','pressure-panel');
    panel.id='pressure-panel';
    panel.setAttribute('aria-labelledby',heading.id);
    const lead=el('strong'), cause=el('p','pressure-cause');
    const row=(label)=>el('div','',null,el('span','',label),el('b','num'),el('small'));
    const depth=row(T`En espera`), price=row(T`Tarifa de corte`), speed=row(T`Entrada`);
    const steps=el('div','pressure-steps'), detail=el('p','pressure-detail');
    const controls=names().map((name,i)=>{
      const rocks=el('span','pressure-rocks',null,...depths.slice(0,i+1).map(()=>el('i')));
      rocks.setAttribute('aria-hidden','true');
      const b=el('button','',null,rocks,el('b','',name));
      b.type='button'; b.dataset.level=i;
      b.onclick=()=>{
        selected=i;
        if (demo) simulate(i);
        render();
      };
      return b;
    });
    steps.append(...controls);
    panel.append(el('div','layer-head',null,heading,close),
      el('div','pressure-summary',null,lead,cause),el('div','pressure-values',null,depth,price,speed),
      el('p','',demo?T`Demo · Toca un nivel para simular la cola en la escena.`:T`Toca un nivel para ver qué lo activa.`),
      steps,detail,el('small','',T`Un bloque equivale aproximadamente a 1 MvB. El nivel más alto de las dos medidas determina el ritmo de la cola.`));
    if (demo) {
      const view=el('button','pressure-show',T`Ver en la escena`);
      view.onclick=()=>panel.close();
      panel.append(view);
    }
    render=()=>{
      const r=now;
      if (!r) { panel.close(); return; }
      lead.textContent=names()[r.lvl];
      panel.dataset.level=r.lvl;
      cause.textContent=!r.lvl?(r.cut==null?T`Solo hay datos de la cola.`:labels()[0]):
        r.depth===r.price?T`Suben el nivel tanto la cola como la tarifa.`:
        r.depth>r.price?T`El tamaño de la cola marca el nivel.`:T`La tarifa marca el nivel.`;
      depth.children[1].textContent=volume(r.q);
      price.children[0].textContent=r.fallback?T`Tarifa rápida`:T`Tarifa de corte`;
      price.children[1].textContent=rate(r.cut);
      speed.children[1].textContent=flow==null?'—':nf.format(Math.round(flow))+' vB/s';
      depth.lastElementChild.textContent=change?delta(change.q,'MvB')+' / min':'';
      price.lastElementChild.textContent=change && change.cut!=null?delta(change.cut,'sat/vB')+' / min':'';
      const n=selected??r.lvl;
      controls.forEach((b,i)=>{
        b.setAttribute('aria-pressed',String(i===n));
        if (i===r.lvl) b.setAttribute('aria-current','true'); else b.removeAttribute('aria-current');
      });
      const a=depths[n], b=cuts[n];
      detail.textContent=n===0?T`Menos de 4 MvB y menos de 8 sat/vB.`:T`Desde ${a} MvB o ${b} sat/vB.`;
      detail.append(' '+labels()[n]);
    };
    close.onclick=()=>panel.close();
    panel.onkeydown=ev=>ev.stopPropagation();
    panel.onclose=()=>{panel.remove(); panel=render=selected=null;};
    panel.onclick=e=>{
      const b=panel.getBoundingClientRect();
      if (e.target===panel && (e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom)) panel.close();
    };
    document.body.append(panel); render(); panel.showModal();
  }
  button.onclick=open;
  return (reading,inflow,locked,animate)=>{
    now=reading; flow=inflow;
    change=trend(now,Date.now());
    button.hidden=!now;
    button.inert=locked;
    button.classList.toggle('running',animate);
    if (!now || locked) panel?.close();
    if (!now) return;
    const name=names()[now.lvl], value=volume(now.q);
    if (button.dataset.level!==String(now.lvl)) button.dataset.level=now.lvl;
    if (title.textContent!==name) title.textContent=name;
    if (size.textContent!==value) size.textContent=value;
    button.setAttribute('aria-label',T`Presión del mempool`+' · '+name+' · '+value);
    render?.();
  };
}
