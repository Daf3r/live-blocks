// Datos visibles junto al enunciado, separados de las opciones de respuesta.
// El grupo controla el ritmo. Ningún resultado depende del tiempo de la animación.
import {quantity} from './class-figures.js';

export function createScenario(el,top,retryRoute){
  const panel=el('div','cl-scenario');
  panel.hidden=true;
  top.append(panel);
  let current='';
  function timePair(page){
    const pair=el('div','cl-clock-pair');
    for(const {height,time} of page.clocks){
      const label=(page.lang?'Block ':'Bloque ')+quantity(height,page.lang);
      const digits=el('time','',time.slice(0,6),el('b','',time.slice(6)));
      digits.dateTime=time;
      pair.append(el('div','',null,el('span','',label+' · UTC'),digits));
    }
    return pair;
  }
  function route(lang,reveal,retry){
    const t=(es,en)=>lang?en:es;
    const names=el('div','cl-path-names');
    const state=el('strong'),note=el('span'),status=el('div','cl-path-state',null,state,note);
    status.setAttribute('role','status');
    status.setAttribute('aria-atomic','true');
    const rail=el('div','cl-path',null,names,status);
    const capacity=retry?4:2;
    rail.dataset.state=!reveal?'pending':retry?'paid':'failed';
    const leg=n=>el('span','cl-leg',null,el('b','',n+' →'));
    names.append(el('b','','Ana'),leg(5),el('b','','Leo'),leg(capacity),el('b','','Sol'));
    names.setAttribute('role','img');
    names.setAttribute('aria-label',t('Capacidad de Ana a Leo, 5 fichas. De Leo a Sol, ','Room from Ana to Leo, 5 tokens. From Leo to Sol, ')+capacity);
    state.textContent=(retry?t('Intento 2','Attempt 2'):t('Intento 1','Attempt 1'))+' · '+
      (!reveal?t('Pendiente','Pending'):retry?t('Completado','Completed'):t('Fallido','Failed'));
    note.textContent=!reveal?t('Envío de 3 fichas','Sending 3 tokens'):
      retry?t('Sol recibió 3 fichas.','Sol received 3 tokens.'):t('Sol no recibió el pago.','Sol did not receive the payment.');
    if(reveal&&!retry){
      const more=el('button','',t('Probar con espacio para 4','Try with room for 4'));
      more.type='button';
      more.onclick=retryRoute;
      rail.append(more);
    }
    return rail;
  }
  return function refresh(page,id,reveal){
    const kind=page?.clocks?'clocks':id==='lightning'&&page.key==='pair'?'route':
      id==='relay'&&['demonstrate','build','pair'].includes(page.key)?'nodes':'';
    const key=kind&&[kind,page.key,page.lang,page.retry,kind==='route'&&reveal].join('-');
    if(key===current)return;
    current=key;
    panel.hidden=!kind;
    panel.replaceChildren();
    if(!kind)return;
    panel.lang=page.lang?'en':'es';
    if(kind==='clocks')panel.append(timePair(page));
    if(kind==='route')panel.append(route(page.lang,reveal,page.retry));
    if(kind==='nodes'){
      const limits={demonstrate:{A:1,B:3,C:5},build:{A:2,B:4,C:1,D:6},pair:{B:3}};
      const label=page.lang?'New round · Minimum rates in sat/vB':'Nueva ronda · Mínimos en sat/vB';
      const rates=Object.entries(limits[page.key]).map(([name,rate])=>name+' '+rate);
      panel.append(el('b','cl-reset-label',label),el('span','',rates.join(' · ')));
    }
  };
}
