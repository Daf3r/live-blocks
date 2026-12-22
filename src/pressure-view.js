import { T } from './i18n.js';
import { nf, fix, fmtRate, fmtVsize } from './format.js';
import { depths, cuts, changes, cutoffLabel } from './pressure.js';

const rhythms=()=>[T`En calma`,T`Medio`,T`Alto`,T`Máximo`];
const queues=()=>[T`Fila corta`,T`Fila media`,T`Fila larga`,T`Fila muy larga`];
const demand=()=>[T`Poca competencia`,T`Competencia moderada`,T`Competencia alta`,T`Competencia muy alta`];
const rate=n=>n==null?'—':fmtRate(n)+' sat/vB';
const volume=q=>q<1?fmtVsize(q*1e6):fix(q,q<10?2:1)+' MvB';
const delta=(n,unit)=>n==null?'':(n>0?'+':'')+fix(n,2)+' '+unit+' / min';

// El histograma y la cola no llegan a la vez. Descarta muestras parciales
// o desfasadas más del 5 %. Se mide espacio, no número de transacciones.
export function lowShare(hist,q,age) {
  if (!hist?.length || !Number.isFinite(age) || age<0 || age>=90000 || !Number.isFinite(q) || q<=0) return null;
  let low=0, total=0;
  for (const [fee,vb] of hist) {
    if (!Number.isFinite(fee) || fee<0 || !Number.isFinite(vb) || vb<=0) return null;
    total+=vb;
    if (fee<cuts[1]) low+=vb;
  }
  if (Math.abs(total/1e6-q)>q*.05) return null;
  return Math.round(100*low/total);
}

export function meter({el,button,demo,simulate}) {
  const trend=changes(), icon=el('span','pressure-meter'), title=el('b'), size=el('span','a-queue');
  icon.setAttribute('aria-hidden','true');
  icon.append(...depths.map(()=>el('i')));
  button.append(icon,title,size,el('i','a-chevron'));
  let now, change, flow, panel, render, selected=null, histogram, histAt;
  function open() {
    if (!now || panel || button.inert || document.querySelector('dialog[open]')) return;
    const heading=el('h2','',T`Presión del mempool`);
    heading.id='pressure-title';
    const close=el('button','layer-close','×');
    close.setAttribute('aria-label',T`Cerrar`);
    panel=el('dialog','pressure-panel');
    panel.id='pressure-panel';
    panel.setAttribute('aria-labelledby',heading.id);
    const lead=el('strong'), cause=el('p','pressure-cause'), share=el('span','pressure-share');
    const summary=el('div','pressure-summary',null,lead,cause);
    summary.id='pressure-summary';
    panel.setAttribute('aria-describedby',summary.id);
    const row=()=>{
      const bar=el('div','pressure-scale',null,...depths.map(()=>el('i')));
      bar.setAttribute('aria-hidden','true');
      const label=el('span'), value=el('b','num'), diff=el('small','num');
      const box=el('div','pressure-row',null,label,value,bar,diff);
      return {box,update(name,text,level,change){
        label.textContent=name;
        value.textContent=text;
        box.dataset.level=level??'';
        diff.textContent=change;
      }};
    };
    const depth=row(), price=row(), speed=el('b','num');
    const steps=el('div','pressure-steps'), detail=el('p','pressure-detail');
    const guide=el('p','pressure-guide',demo?T`Demo · Elige el ritmo de la cola.`:T`Ritmo de la cola · Consulta cada nivel.`);
    guide.id='pressure-guide';
    steps.setAttribute('role','group');
    steps.setAttribute('aria-labelledby',guide.id);
    detail.setAttribute('role','status');
    const controls=rhythms().map((name,i)=>{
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
    steps.onkeydown=ev=>{
      const i=controls.indexOf(ev.target);
      if (i<0) return;
      const next={ArrowRight:(i+1)%4,ArrowLeft:(i+3)%4,Home:0,End:3}[ev.key];
      if (next!=null) { ev.preventDefault(); controls[next].focus(); }
    };
    const levels=el('div','pressure-levels',null,guide,steps,detail,
      el('small','',T`El nivel más alto entre cola y tarifa marca el ritmo. Un bloque equivale a 1 MvB aproximadamente.`));
    panel.append(el('div','layer-head',null,heading,close),
      el('div','pressure-signals',null,summary,el('div','pressure-values',null,depth.box,price.box),
        el('div','pressure-flow',null,el('span','',T`Entrada`),speed),share),
      levels);
    if (demo) {
      const view=el('button','pressure-show',T`Ver en la escena`);
      view.onclick=()=>panel.close();
      levels.append(view);
    }
    render=()=>{
      const r=now;
      if (!r) { panel.close(); return; }
      panel.dataset.level=r.lvl;
      lead.dataset.level=r.competition??'';
      lead.textContent=r.competition==null?T`Sin corte reciente`:demand()[r.competition];
      cause.textContent=r.fallback?T`La tarifa rápida es una referencia. Falta el corte para medir la competencia.`:
        r.cut==null?T`Solo conocemos la cola. Falta el corte para medir la competencia.`:
        T`Según la tarifa de corte estimada para el próximo bloque.`;
      depth.update(queues()[r.depth],volume(r.q),r.depth,delta(change?.q,'MvB'));
      price.update(r.fallback?T`Tarifa rápida`:cutoffLabel(r),rate(r.cut),r.cut==null?null:r.price,delta(change?.cut,'sat/vB'));
      speed.textContent=flow==null?'—':nf.format(Math.round(flow))+' vB/s';
      const pct=lowShare(histogram,r.q,performance.now()-histAt);
      share.hidden=pct==null;
      share.textContent=pct==null?'':T`≈ ${pct} % del volumen en espera paga menos de ${cuts[1]} sat/vB.`;
      const n=selected??r.lvl;
      controls.forEach((b,i)=>{
        b.setAttribute('aria-pressed',String(i===n));
        if (i===r.lvl) b.setAttribute('aria-current','true'); else b.removeAttribute('aria-current');
      });
      const text=n===0?T`Menos de 4 MvB y menos de 8 sat/vB.`:T`Desde ${depths[n]} MvB o ${cuts[n]} sat/vB.`;
      if (detail.textContent!==text) detail.textContent=text;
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
  return (reading,inflow,locked,animate,hist,receivedAt)=>{
    now=reading; flow=inflow; histogram=hist; histAt=receivedAt;
    change=trend(now,Date.now());
    button.hidden=!now;
    button.inert=locked;
    button.classList.toggle('running',animate);
    if (!now || locked) panel?.close();
    if (!now) return;
    // Un solo color, el del precio: una fila larga y barata salía en rojo con letras verdes.
    const name=cutoffLabel(now), value=queues()[now.depth], level=String(now.competition??'');
    if (button.dataset.level!==level) button.dataset.level=level;
    if (title.textContent!==name) title.textContent=name;
    if (size.textContent!==value) size.textContent=value;
    button.setAttribute('aria-label',name+' · '+value+' · '+volume(now.q)+
      (now.competition==null?'':' · '+rate(now.cut)));
    render?.();
  };
}
