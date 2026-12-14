// Controles nativos para trabajar sobre la pizarra con ratón, tacto o teclado.
import {objectCanvas} from './class-objects.js';
import {measure,tileName} from './class-experiments.js';

export function createTiles({el,button,pic,toggleTile,records,s}){
  const board=el('section','cl-exercise'),rack=el('div','cl-rack');
  const heading=el('strong'),previous=el('span'),value=el('strong');
  const meter=el('div','cl-meter'),summary=el('div','cl-tally',null,heading,value);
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
    board.lang=lang?'en':'es';
    board.dataset.kind=r.type;
    board.classList.toggle('cl-solved',s.reveal);
    previous.textContent=before.length?t('Antes','Before')+' · '+names(before)+'   /   '+
      t('Ahora','Now')+' · '+(names(picks)||'—'):picks.length?
      t('Toca de nuevo para quitar la tarjeta','Tap again to remove the card'):
      t('Puedes cambiar tu respuesta','You can change your answer');
    if(s.reveal)previous.textContent=page.reflect||t('Solución','Solution')+' · '+(pick&&page.key==='try'?picks.map(i=>r.items[i]).join(' · '):names(picks));
    previous.classList.toggle('cl-reflect',!!page.reflect&&s.reveal);
    board.classList.toggle('cl-over',block?space>r.capacity:count!=null&&picks.length>count);
    heading.textContent=block?t('Espacio','Space')+'  '+space+' / '+r.capacity:
      total?(r.size?r.size+t(' fichas',' tokens'):t('Tu suma','Your sum')):
      order?t('Ordena las 4 tarjetas','Order all 4 cards'):count===1?t('Elige una opción','Pick one option'):
        t('Elige '+count+' opciones','Pick '+count+' options');
    value.textContent=block?sum+(sum===1?' sat':' sats'):total?
      (picks.length?picks.map(i=>r.items[i]).join(' + ')+' = '+sum:'0'):
      pick?picks.length+t(' de ',' of ')+count:names(picks)||'—';
    // Con una cantidad fija, cada espacio representa una elección.
    const slots=block?r.capacity:count||4;
    const cells=block?picks.flatMap(i=>Array(r.payments[i][0]).fill(i)):picks;
    if(meter.childElementCount!==slots)meter.replaceChildren(...Array.from({length:slots},()=>el('i')));
    for(const [i,d] of Array.from(meter.children).entries()){
      const piece=block||count?cells[i]:picks.includes(i)?i:null;
      if(piece==null)delete d.dataset.piece;
      else d.dataset.piece=tileName(piece);
    }
    for(const [i,{b,stamp,picture,data,note}] of controls.entries()){
      const kind=r.pictures?.[i];
      if(picture.dataset.art!==kind){
        if(kind){
          picture.dataset.art=kind;
          picture.replaceChildren(objectCanvas(kind),stamp);
        }else{
          delete picture.dataset.art;
          picture.replaceChildren(stamp);
        }
      }
      const rank=picks.indexOf(i),chosen=rank!==-1;
      stamp.textContent=tileName(i);
      data.textContent=block?r.payments[i][1]+(r.payments[i][1]===1?' sat':' sats'):r.items[i];
      note.textContent=block?r.payments[i][0]+(r.payments[i][0]===1?t(' espacio',' space'):t(' espacios',' spaces')):
        order&&chosen?t('Posición ','Position ')+(rank+1):chosen?(s.reveal?'✓':t('Marcada','Selected')):'+';
      b.setAttribute('aria-label',tileName(i)+' · '+r.items[i]+(order&&chosen?' · '+note.textContent:''));
      b.setAttribute('aria-pressed',String(chosen));
      b.disabled=s.reveal||s.tool!=='point';
    }
  }
  return {render};
}
