// Controles nativos para trabajar sobre la pizarra con ratón, tacto o teclado.
import {objectCanvas} from './class-objects.js';
import {measure,tileName} from './class-experiments.js';
import {amount,quantity} from './class-figures.js';

export function createTiles({el,button,pic,toggleTile,records,s}){
  const board=el('section','cl-exercise'),rack=el('div','cl-rack');
  const heading=el('strong'),previous=el('span'),value=el('strong');
  const book=objectCanvas('book'),pencil=objectCanvas('pencil');
  const sequence=el('span','sr'),meter=el('div','cl-meter');
  const summary=el('div','cl-tally',null,heading,value,sequence);
  summary.setAttribute('role','status');summary.setAttribute('aria-atomic','true');
  meter.setAttribute('aria-hidden','true');
  previous.id='cl-comparison';
  board.tabIndex=-1;
  board.setAttribute('aria-describedby','cl-lead '+previous.id+' cl-feedback');
  const controls=[0,1,2,3].map(i=>{
    const b=button('piece-'+i,'',()=>toggleTile(i));
    const stamp=el('b'),data=el('span','cl-data'),note=el('small');
    const picture=el('span','cl-piece-art',null,stamp);
    b.replaceChildren(picture,data,note);rack.append(b);
    return {b,stamp,picture,data,note};
  });
  board.append(summary,meter,rack,previous);
  board.setAttribute('aria-labelledby','cl-title');
  board.hidden=true;pic.after(board);

  // Representar lo que se está midiendo. Las sumas no muestran el objetivo
  // oculto de un problema. Solo el precio explícito del libro tiene una meta.
  function showMeter(r,picks,sum){
    const order=r.type==='order',block=r.type==='block',total=r.type==='total';
    const cells=block?picks.flatMap(i=>Array(r.payments[i][0]).fill(i)):picks;
    // En las sumas hay un segmento adicional que representa lo que falta.
    const slots=block?r.capacity:total?r.values.length+1:r.count;
    if(meter.childElementCount!==slots)meter.replaceChildren(...Array.from({length:slots},()=>el('i')));
    const limit=total?(r.price?r.target:r.values.reduce((a,b)=>a+b)):0;
    for(const [pos,d] of Array.from(meter.children).entries()){
      const i=cells[pos];
      if(i==null)delete d.dataset.piece;
      else d.dataset.piece=tileName(i);
      d.textContent=order?(i==null?pos+1:r.compareAmounts?r.items[i]:tileName(i)):'';
      if(total){
        const remaining=pos===r.values.length?Math.max(0,limit-sum):0;
        d.style.flexGrow=String(i==null?remaining:r.values[i]);
      }else d.style.removeProperty('flex-grow');
    }
  }
  function render(page){
    const r=page?.round;
    board.hidden=!r;
    if(!r)return;
    pic.hidden=true;
    const {lang}=page,picks=s.selection;
    const t=(es,en)=>lang?en:es;
    const {value:sum,space}=measure(r,picks);
    const order=r.type==='order',block=r.type==='block',total=r.type==='total';
    const names=ids=>ids.map(tileName).join(order?' → ':' + ');
    const pick=r.type==='pick',count=r.count;
    const before=r.prior?records.previous(s.work.lesson.id,r.prior,s.teach):[];
    const fmt=n=>amount(n,r.unit,lang);
    const label=i=>total?fmt(r.values[i]):r.items[i];
    const seq=ids=>ids.map(i=>quantity(r.values[i],lang)).join(' + ');
    board.lang=lang?'en':'es';
    board.dataset.kind=r.type;
    board.classList.toggle('cl-solved',s.reveal);
    board.classList.toggle('cl-over',block?space>r.capacity:(r.price&&sum>r.target)||(count!=null&&picks.length>count));
    board.classList.toggle('cl-exact',r.price&&sum===r.target);
    if(r.price){
      const diff=r.target-sum;
      const price=t('Libro · ','Book · ')+fmt(r.target);
      if(heading.textContent!==price)heading.replaceChildren(book,price);
      value.textContent=diff>0?t('Faltan ','Still need ')+fmt(diff):diff<0?
        (lang?fmt(-diff)+' over':'Sobran '+fmt(-diff)):
        t('Pago exacto','Exact payment');
    }else if(r.stationery){
      heading.replaceChildren(book,'+',pencil,picks.length+t(' de 2',' of 2'));
      value.textContent=fmt(sum);
    }else{
      heading.textContent=block?t('Espacio del bloque','Block space')+'  '+space+' / '+r.capacity:
        total?(r.size?r.size+t(' tarjetas',' cards'):t('Tu suma','Your sum')):
        order?(r.compareAmounts?t('De menor a mayor','Smallest to largest'):t('Tu orden','Your order')):
        count===1?t('Elige una opción','Pick one option'):t('Elige '+count+' opciones','Pick '+count+' options');
      value.textContent=block?amount(sum,'sats',lang):total?fmt(sum):picks.length+t(' de ',' of ')+count;
    }
    sequence.textContent=order&&picks.length?' · '+picks.map(label).join(', '):'';
    previous.textContent=before.length?t('Antes','Before')+' · '+names(before)+'   /   '+
      t('Ahora','Now')+' · '+(names(picks)||'—'):picks.length?
      t('Toca de nuevo para quitar la tarjeta','Tap again to remove the card'):
      t('Puedes cambiar tu respuesta','You can change your answer');
    if(total){
      if(picks.length>1||(r.price&&picks.length))previous.textContent=(picks.length>1?seq(picks)+' = ':t('Llevas ','So far '))+fmt(sum);
      else if(before.length)previous.textContent=t('Antes sumaste ','Before you had ')+fmt(measure(r,before).value);
      else if(r.price)previous.textContent=t('Toca una tarjeta para añadir sus monedas','Tap a card to add its coins');
      else if(r.scale>1)previous.textContent=t('Cada moneda vale ','Each coin is worth ')+fmt(r.scale);
    }
    if(s.reveal&&r.compareAmounts)previous.textContent=t('1 BTC = 100.000.000 sats','1 BTC = 100,000,000 sats');
    else if(s.reveal&&(!total||page.reflect))previous.textContent=page.reflect||t('Solución','Solution')+' · '+
      (pick&&page.key==='try'?picks.map(label).join(' · '):names(picks));
    previous.classList.toggle('cl-reflect',!!page.reflect&&s.reveal);
    showMeter(r,picks,sum);

    for(const [i,{b,stamp,picture,data,note}] of controls.entries()){
      const art=r.pictures[i];
      if(controls[i].art!==art){
        controls[i].art=art;
        picture.dataset.art=art.kind||art;
        picture.replaceChildren(objectCanvas(art),stamp);
      }
      const rank=picks.indexOf(i),chosen=rank!==-1;
      stamp.textContent=tileName(i);
      data.textContent=block?amount(r.payments[i][1],'sats',lang):label(i);
      note.textContent=block?r.payments[i][0]+(r.payments[i][0]===1?t(' espacio',' space'):t(' espacios',' spaces')):
        order&&chosen?t('Posición ','Position ')+(rank+1):chosen?(s.reveal?'✓':t('Marcada','Selected')):
        s.reveal?'':total||order?t('Añadir','Add'):t('Elegir','Choose');
      b.setAttribute('aria-label',tileName(i)+' · '+label(i)+(order&&chosen?' · '+note.textContent:''));
      b.setAttribute('aria-pressed',String(chosen));
      b.disabled=s.reveal||s.tool!=='point';
    }
  }
  return {render};
}
