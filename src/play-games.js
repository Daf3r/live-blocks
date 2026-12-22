// Los juegos de las clases. Cada uno devuelve su contenido y, si tiene partes, qué hacen Atrás y Siguiente.
import {nf,fix,trim0} from './format.js';
import {drawAuction,drawBasket,drawRide,drawYears,drawQueue,drawReal,drawSupply,picture,yearX,W} from './play-art.js';
import * as m from './play-model.js';
import {snapshot} from './class-model.js';

const whole=v=>nf.format(Math.round(v));
const short=(v,d=2)=>trim0(fix(v,d));

// Tres rondas: lo de siempre, el doble de fichas y las mismas fichas repartidas primero a tres.
function auction(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),tools=el('div','pl-tools'),table=el('table','pl-table');
  line.setAttribute('role','status');
  const start=[['Seis personas quieren pan y solo hay tres. Cada una tiene 10 fichas. Mano arriba significa «yo lo pago».','Six people want bread and there are only three loaves. Each has 10 tokens. A raised hand means “I’ll pay that”.'],
    ['Ahora todos reciben el doble: 20 fichas. Panes hay los mismos. ¿A cuánto se venderán?','Now everyone gets double: 20 tokens. Same three loaves. What will they sell for?'],
    ['Otra vez 120 fichas, pero las nuevas llegaron a tres personas. A las demás, todavía no.','120 tokens again, but the new ones reached three people. The rest do not have them yet.']];
  const end=[['Tres panes vendidos a 7. Tres personas se quedan sin pan.','Three loaves sold at 7. Three people go without.'],
    ['Con el doble de fichas, el pan cuesta el doble: 14. Comen las mismas tres personas.','With twice the tokens, bread costs twice as much: 14. The same three people eat.'],
    ['Quienes recibieron primero se llevan todo el pan. Las demás tienen lo mismo que antes y ya no les alcanza.','Those who got them first take all the bread. The rest have what they had before, and it is no longer enough.']];
  let round=0,price=1;
  const done=[];
  function paint(focus){
    const spec=m.auctions[round],up=m.hands(round,price),sold=m.isSold(round,price),count=up.filter(Boolean).length;
    if(sold&&!done[round])done[round]=price;
    drawAuction(canvas,{chips:spec.chips,first:spec.first,up,price,sold},lang);
    line.textContent=L(sold?end[round]:price===spec.step?start[round]:[`A ${price} fichas todavía hay ${count} manos para 3 panes. Hay que subir más.`,`At ${price} tokens there are still ${count} hands for 3 loaves. Go higher.`]);
    canvas.setAttribute('aria-label',line.textContent);
    const raise=button(L(['Subir el precio a ','Raise the price to '])+(price+spec.step),()=>{price+=spec.step;paint(true);},'pl-main');
    const next=button(L(['Empezar la ronda ','Start round '])+(round+2),()=>{round++;price=m.auctions[round].step;paint(true);},'pl-main');
    const again=button(L(['Repetir desde el principio','Start over']),()=>{round=0;price=1;done.length=0;paint(true);});
    tools.replaceChildren(sold?(round<2?next:again):raise);
    if(sold&&round===2)ready();
    if(focus)tools.firstChild.focus({preventScroll:true});
    table.hidden=!done.length;
    table.replaceChildren(row(el,'th',[L(['Ronda','Round']),L(['Fichas','Tokens']),L(['Panes','Loaves']),L(['Precio','Price'])]),
      ...done.map((v,i)=>row(el,'td',[i+1,m.auctions[i].chips.reduce((a,b)=>a+b),m.LOAVES,v])));
  }
  paint();
  return {main:canvas,side:[line,tools,table]};
}
const row=(el,tag,cells)=>{const r=el('tr');cells.forEach(v=>r.append(el(tag,'',String(v))));return r;};

function slider(el,label,{min,max,value,step=1},run){
  const input=el('input'),out=el('b','num'),name=el('span','',label);
  Object.assign(input,{type:'range',min,max,step,value});
  input.oninput=()=>run(+input.value);
  const node=el('label','pl-range',null,name,out,input);
  return {node,input,out};
}
function choices(el,button,list,chosen,run){
  const nodes=list.map(([value,text])=>{
    const b=button(text,()=>{for(const n of nodes)n.setAttribute('aria-pressed',String(n===b));run(value);});
    b.setAttribute('aria-pressed',String(value===chosen));return b;
  });
  return el('div','pl-chips',null,...nodes);
}

function melt(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),extra=el('p','pl-small');
  line.setAttribute('role','status');
  let rise=10;
  const time=slider(el,L(['Años que esperas','Years you wait']),{min:0,max:20,value:0},paint);
  const chips=choices(el,button,[2,5,10,30,100].map(v=>[v,v+(lang?'%':' %')]),rise,v=>{rise=v;paint();});
  function paint(){
    const n=+time.input.value,part=m.remains(rise,n);
    time.out.textContent=n;
    drawBasket(canvas,part,lang);
    const loaves=Math.floor(part*20+1e-9);
    line.textContent=n?L([`En ${n} ${n===1?'año':'años'}, con 100 ${loaves?'compras '+loaves+(loaves===1?' pan':' panes'):'ya no compras ni un pan'}. Hoy compras 20.`,`In ${n} ${n===1?'year':'years'}, 100 ${loaves?'buys '+loaves+(loaves===1?' loaf':' loaves'):'will not buy a single loaf'}. Today it buys 20.`]):L(['Hoy, con 100 compras 20 panes.','Today, 100 buys 20 loaves.']);if(n)ready();
    extra.textContent=n?L([`Para comprar los 20 te harían falta ${whole(100/part)}.`,`To buy all 20 you would need ${whole(100/part)}.`]):L(['Guardas el billete en un cajón. Mueve los años y mira qué pasa.','You put the note in a drawer. Move the years and see.']);
    canvas.setAttribute('aria-label',line.textContent);
  }
  paint();
  return {main:canvas,side:[line,extra,el('p','pl-label',L(['Cada año los precios suben','Each year prices rise'])),chips,time.node]};
}

function supply(step,{el,L,lang,button,art,read,ready}){
  const canvas=art(),line=el('p','pl-line'),extra=el('p','pl-small'),tip=read().tip?.height;
  line.setAttribute('role','status');
  const time=slider(el,L(['Año','Year']),{min:0,max:8,value:0},n=>{ready();paint(m.issued(n*210000),n);});
  function paint(amount,n){
    drawSupply(canvas,amount/1e6,lang);
    const y=n==null?L(['Hoy','Today']):m.eras[n],q=short(amount/1e6,1);
    time.out.textContent=(n>4?'≈ ':'')+y;time.input.setAttribute('aria-valuetext',y);
    line.textContent=!amount?L(['Con Bitcoin hay un tope: 21 millones. Cada cuadro es un millón, y al empezar no había ninguno.','Bitcoin has a cap: 21 million. Each square is one million, and at the start there were none.']):L([`${n==null?'Hoy existen':n>4?'Hacia '+y+' existirán':'En '+y+' existían'} ${q} de los 21 millones.`,`${n==null?'Today there are':n>4?'Around '+y+' there will be':'In '+y+' there were'} ${q} of the 21 million.`]);
    canvas.setAttribute('aria-label',line.textContent);
    if(n==null)extra.textContent=L(['Cada vez aparecen menos. El tope no se mueve.','Fewer and fewer appear. The cap does not move.']);
    else{const r=short(m.reward(n),4);extra.textContent=L([`Desde entonces aparecen unos ${r} nuevos cada diez minutos.${n?' Es la mitad que antes.':' Mueve el año.'}`,`From then on, about ${r} new ones appear every ten minutes.${n?' That is half as many as before.':' Move the year.'}`]);}
  }
  const today=tip>0&&button(L(['Ver hoy','See today']),()=>{ready();paint(m.issued(tip+1),null);});
  paint(0,0);
  return {main:canvas,side:[line,extra,time.node,el('div','pl-tools',null,today),el('p','pl-ask',L(['Que haya poco no basta. ¿Qué más hace falta para que algo valga?','Being scarce is not enough. What else gives something value?']))]};
}

// Cinco años de precio real sin decir de qué. En el primero hay que pagar un arreglo.
function ride(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),purse=el('div','pl-purse'),tools=el('div','pl-tools'),ending=el('div','pl-ending');
  line.setAttribute('role','status');
  const news=[['Tienes 1.000 ahorrados. Todo el mundo habla de una cosa que no para de subir. ¿Cuánto metes?','You saved 1,000. Everyone talks about something that keeps rising. How much do you put in?'],
    ['Cayó a la cuarta parte. Además se rompió el techo y pagaste 200.','It fell to a quarter. Your roof also broke and you paid 200.'],
    ['Casi se duplicó, pero vale menos de la mitad que al principio.','It nearly doubled, but is still worth less than half of where it began.'],
    ['Se multiplicó por cuatro. Vuelve a salir en todas partes.','It went up fourfold. It is all over the news again.'],
    ['Subió otra vez: vale el triple que al principio. ¿Sales, entras o esperas?','It rose again: three times where it began. Get out, get in or wait?'],
    ['Cayó 64 %. Cinco años después está casi donde empezó.','It fell 64%. Five years later it is almost where it began.']];
  let g;
  function reset(){g=null;paint();}
  function go(next){g=next;paint(true);}
  function paint(focus){
    const i=g?.i||0,last=i===m.ride.length-1;
    drawRide(canvas,m.ride,i,lang);
    line.textContent=L(news[i])+(i===1&&g.sold>0?L([' Tuviste que vender barato para pagarlo.',' You had to sell cheap to pay for it.']):'');
    canvas.setAttribute('aria-label',L([`Año ${i}: los 1.000 del principio valen ${whole(m.ride[i]*10)}.`,`Year ${i}: the first 1,000 is worth ${whole(m.ride[i]*10)}.`]));
    const cell=(name,v)=>el('div','',null,el('span','',L(name)),el('b','num',whole(v)));
    purse.replaceChildren(...(g?[cell(['En efectivo','In cash'],g.cash),cell(['Invertido','Invested'],g.units*m.ride[i]),cell(['Total','Total'],m.worth(g))]:[]));
    purse.hidden=!g;ending.hidden=!last;
    if(!g)tools.replaceChildren(...[[0,['Nada','Nothing']],[.5,['La mitad','Half']],[1,['Todo','Everything']]].map(([v,t])=>button(L(t),()=>go(m.year(m.begin(v))),'pl-main')));
    else if(!last)tools.replaceChildren(button(L(['Lo dejo así','Leave it']),()=>go(m.year(g)),'pl-main'),button(L(['Vendo todo','Sell it all']),()=>go(m.year(m.move(g,'out')))),button(L(['Meto todo','Put it all in']),()=>go(m.year(m.move(g,'in')))));
    else{
      ready();
      tools.replaceChildren(button(L(['Jugar otra vez','Play again']),reset));
      const list=[[['Tú','You'],m.worth(g)],[['Quien no metió nada','Who put in nothing'],m.hold(0)],[['Quien metió la mitad y esperó','Who put in half and waited'],m.hold(.5)],[['Quien metió todo y esperó','Who put in everything and waited'],m.hold(1)]];
      const max=Math.max(...list.map(v=>v[1]));
      ending.replaceChildren(el('p','pl-reveal',L(['Era bitcoin, de enero de 2018 a enero de 2023.','It was bitcoin, from January 2018 to January 2023.'])),
        ...list.map(([t,v],k)=>{const bar=el('i');bar.style.width=v/max*100+'%';return el('div','pl-result'+(k?'':' pl-you'),null,el('span','',L(t)),el('b','num',whole(v)),bar);}),
        el('p','pl-small',L(['Todos pagaron el techo. Quien tenía todo dentro vendió en el peor momento.','Everyone paid for the roof. Whoever had it all in sold at the worst moment.'])));
    }
    if(focus)tools.firstChild.focus({preventScroll:true});
  }
  paint();
  return {main:canvas,side:[line,purse,tools,ending]};
}

function years(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),extra=el('p','pl-small'),rows=m.prices,last=rows.length-1;
  line.setAttribute('role','status');
  const money=v=>lang?'$'+whole(v):whole(v)+' $';
  let from=4,to=5,hover=null;
  const a=slider(el,L(['Entras en enero de','You join in January']),{min:0,max:last-1,value:from},v=>{from=v;if(to<=from)to=from+1;ready();paint();});
  const b=slider(el,L(['Sales en enero de','You leave in January']),{min:1,max:last,value:to},v=>{to=v;if(from>=to)from=to-1;ready();paint();});
  const draw=()=>drawYears(canvas,rows,{from,to,hover},money,lang);
  function paint(){
    a.input.value=from;b.input.value=to;a.out.textContent=rows[from][0];b.out.textContent=rows[to][0];
    for(const [s,i] of [[a,from],[b,to]])s.input.setAttribute('aria-valuetext',String(rows[i][0]));
    const v=m.between(from,to)*100,down=rows.slice(from+1,to+1).filter((r,i)=>r[1]<rows[from+i][1]).length;
    line.textContent=L([`Si metes 100 en ${rows[from][0]} y los sacas en ${rows[to][0]}, recibes ${whole(v)}.`,`Put in 100 in ${rows[from][0]}, take it out in ${rows[to][0]}, and you get ${whole(v)}.`]);
    extra.textContent=to-from>1?L([`En el camino hubo ${down} ${down===1?'año':'años'} de caída, de ${to-from}.`,`Along the way, ${down} of ${to-from} years ended lower.`]):v<100?L(['Un solo año bastó para perder.','A single year was enough to lose.']):L(['Un solo año, y salió bien. Nadie lo sabía al entrar.','A single year, and it went well. Nobody knew that going in.']);
    canvas.setAttribute('aria-label',line.textContent);
    draw();
  }
  canvas.onpointermove=e=>{const box=canvas.getBoundingClientRect(),x=(e.clientX-box.left)/box.width*W;hover=rows.reduce((n,_,i)=>Math.abs(yearX(i)-x)<Math.abs(yearX(n)-x)?i:n,0);draw();};
  canvas.onpointerleave=()=>{hover=null;draw();};
  const jump=(t,f,g)=>button(L(t),()=>{from=f;to=g;ready();paint();});
  const table=el('table','pl-table',null,row(el,'th',[L(['Enero de','January']),L(['Precio aproximado','Approximate price'])]),...rows.map(([y,v])=>row(el,'td',[y,money(v)])));
  paint();
  a.node.classList.add('pl-from');b.node.classList.add('pl-to');
  return {main:canvas,side:[line,extra,a.node,b.node,el('p','pl-label',L(['La gráfica muestra el precio de un bitcoin. Cada raya vale diez veces más que la de abajo.','The chart shows the price of one bitcoin. Each line is worth ten times the one below.'])),el('div','pl-tools',null,jump(['El peor año','Worst year'],4,5),jump(['El mejor año','Best year'],3,4),jump(['Todo el recorrido','Whole period'],0,last)),
    el('details','pl-more',null,el('summary','',L(['Ver los precios','See the prices'])),table)]};
}

const pays=[['A','ticket',['Las entradas','The tickets'],['En el próximo bloque','In the next block']],['B','home',['El alquiler','The rent'],['En 2 bloques','Within 2 blocks']],['C','gift',['Un regalo','A gift'],['En 4 bloques','Within 4 blocks']]];
function block(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),tools=el('div','pl-tools'),list=el('div','pl-pays');
  line.setAttribute('role','status');
  const names=[['Día tranquilo','Quiet day'],['Día de atasco','Jammed day'],['El atasco cede','The jam clears']];
  let day=0,g,offers;
  const tabs=choices(el,button,names.map((n,i)=>[i,L(n)]),0,v=>{day=v;reset();});
  tabs.classList.add('pl-days');
  const cards=pays.map(([id,pic,name,due])=>{
    const out=el('b','num'),state=el('span','pl-due'),less=button('−',()=>change(id,-1),'pl-step-btn'),more=button('+',()=>change(id,1),'pl-step-btn');
    less.setAttribute('aria-label',L(['Bajar la oferta de ','Lower the offer for '])+L(name));more.setAttribute('aria-label',L(['Subir la oferta de ','Raise the offer for '])+L(name));
    const node=el('div','pl-pay',null,picture(pic),el('div','',null,el('b','',id+' · '+L(name)),state),el('div','pl-stepper',null,less,out,more));
    return {id,due,node,out,state,less,more};
  });
  list.append(el('div','pl-pay-head',null,el('span','',L(['Tu pago y su prisa','Your payment and its deadline'])),el('span','',L(['Ofrece','Offers']))),...cards.map(c=>c.node));
  const over=()=>m.mine.every(p=>g.inside[p.id])||g.height>=4;
  function reset(){offers={A:5,B:5,C:5};g=m.openDay(day,offers);paint();}
  function change(id,by){
    offers[id]=Math.max(1,Math.min(20,offers[id]+by));
    g=g.height?m.raise(g,offers):m.openDay(day,offers);paint();
  }
  function close(){g=m.closeBlock(g,offers);paint(true);}
  function paint(focus){
    const end=over();if(end)ready();
    drawQueue(canvas,g,lang);
    for(const c of cards){
      const at=g.inside[c.id],fee=g.waiting.find(e=>e.id===c.id)?.fee??1,due=m.mine.find(p=>p.id===c.id).due;
      c.out.textContent=g.paid[c.id]??offers[c.id];
      c.less.disabled=!!at||end||offers[c.id]<=(g.height?fee:1);c.more.disabled=!!at||end||offers[c.id]>=20;
      c.node.classList.toggle('pl-ok',at<=due);c.node.classList.toggle('pl-late',at>due||!at&&g.height>=due);
      const need=end&&m.enough(day,c.id,{...offers,...g.paid});
      c.state.textContent=!at?(end?L([`No entró. Hacían falta ${need}.`,`Not included. It needed ${need}.`]):g.height>=due?L(['Llega tarde','Running late']):L(c.due)):
        L([`Bloque ${at}, ${at<=due?'a tiempo':'tarde'}.`,`Block ${at}, ${at<=due?'on time':'late'}.`])+(need&&at<=due?' '+(need<g.paid[c.id]?L([`Bastaba con ${need}.`,`${need} was enough.`]):L(['Justo lo necesario.','Just enough.'])):need?' '+L([`Hacían falta ${need}.`,`It needed ${need}.`]):'');
    }
    const late=m.mine.filter(p=>!(g.inside[p.id]<=p.due)).length,total=Object.values(g.paid).reduce((a,b)=>a+b,0);
    line.textContent=end?(late?L([`${late===1?'Un pago llegó':late+' pagos llegaron'} tarde. En total pagaste ${total}.`,`${late} ${late===1?'payment was':'payments were'} late. You paid ${total} in total.`]):L([`Todo a tiempo, por ${total} en total.`,`All on time, for ${total} in total.`])):
      g.height?L(['Llegaron pagos nuevos. Puedes subir los que siguen en la fila.','New payments arrived. You can raise the ones still in line.']):L(['A, B y C son tus pagos. Decide cuánto ofrece cada uno: suben los doce que más ofrecen.','A, B and C are your payments. Decide what each offers: the twelve highest get on.']);
    canvas.setAttribute('aria-label',line.textContent);
    tools.replaceChildren(end?button(L(['Repetir este día','Repeat this day']),reset,'pl-main'):button(L(['Cerrar el bloque ','Close block '])+(g.height+1),close,'pl-main'));
    if(focus)tools.firstChild.focus({preventScroll:true});
  }
  reset();
  return {main:canvas,side:[tabs,line,list,tools]};
}

// Los pagos reales que la red prepara para el próximo bloque. Primero se apuesta y luego se compara.
function live(step,{el,L,button,art,read,demo,ready}){
  const canvas=art('pl-square'),line=el('p','pl-line'),extra=el('p','pl-small'),tools=el('div','pl-tools');
  line.setAttribute('role','status');
  let pieces=null,shown=false;
  const offer=slider(el,L(['Tu oferta','Your offer']),{min:0,max:m.offers.length-1,value:3},paint);
  function load(){
    const shot=snapshot(read());
    pieces=shot?shot.pieces.slice(0,shot.n).filter(e=>e.col).map(e=>({...e,x:e.x-126})):null;
    if(!pieces?.length)pieces=null;
    shown=false;paint();
  }
  function paint(){
    const v=m.offers[+offer.input.value],unit=short(v)+' sat/vB',r=pieces&&m.standing(pieces,v);
    offer.out.textContent=unit;offer.input.setAttribute('aria-valuetext',unit);offer.node.hidden=!r;
    canvas.hidden=!r;
    if(!r){line.textContent=L(['Ahora no llegan datos de la red. Puedes intentarlo otra vez o seguir.','No network data right now. You can try again or move on.']);extra.textContent='';tools.replaceChildren(button(L(['Intentar otra vez','Try again']),load));return;}
    drawReal(canvas,pieces,shown?v:null);
    line.textContent=shown?L([`Pasarías por delante de ${whole(r.below)} de ${whole(r.total)} pagos.`,`You would go ahead of ${whole(r.below)} of ${whole(r.total)} payments.`]):L(['Estos pagos esperan entrar en el próximo bloque. ¿Cuánto ofrecerías tú?','These payments are waiting for the next block. How much would you offer?']);
    extra.textContent=(shown?L([`Casi todos los de este bloque ofrecen ${short(r.floor)} o más. La mitad, ${short(r.middle)} o más.`,`Nearly all in this block offer ${short(r.floor)} or more. Half offer ${short(r.middle)} or more.`]):L(['El amarillo ofrece más; el violeta, menos. Se mide en sat/vB: cuántos sats, o pedacitos de bitcoin, por cada unidad de espacio.','Yellow offers more, violet less. It is measured in sat/vB: how many sats, tiny bits of bitcoin, per unit of space.']))+(demo?L([' Datos simulados.',' Simulated data.']):'');
    canvas.setAttribute('aria-label',line.textContent);
    tools.replaceChildren(shown?button(L(['Mirar la fila de ahora','Look at the line now']),load):button(L(['Comparar con la red','Compare with the network']),()=>{shown=true;ready();paint();tools.firstChild.focus({preventScroll:true});},'pl-main'));
  }
  load();
  // Al entrar por un enlace la red puede tardar unos segundos en llegar.
  const wait=pieces?0:setInterval(()=>{if(!canvas.isConnected||!canvas.hidden)clearInterval(wait);else if(snapshot(read()))load();},1000);
  return {main:canvas,side:[line,extra,offer.node,tools]};
}

function spot(step,{el,L,button,icon,ready}){
  const phone=el('div','pl-phone'),line=el('p','pl-line'),extra=el('p','pl-small'),tools=el('div','pl-tools'),count=el('p','pl-label');
  line.setAttribute('role','status');
  let i=0,answer=null;
  function show(){
    const msg=step.messages[i],marks=new Set();
    answer=null;ready(false);
    count.textContent=L([`Mensaje ${i+1} de ${step.messages.length}`,`Message ${i+1} of ${step.messages.length}`]);
    const lines=msg.lines.map(({t,bad},k)=>{
      const b=button(L(t),()=>{if(answer!==null)return;marks.has(k)?marks.delete(k):marks.add(k);b.setAttribute('aria-pressed',String(marks.has(k)));},'pl-bubble');
      b.setAttribute('aria-pressed','false');
      return {b,bad,k,node:el('div','pl-said',null,b)};
    });
    phone.replaceChildren(el('div','pl-who',null,picture(msg.pic),el('b','',L(msg.who))),...lines.map(v=>v.node));
    line.textContent=L(['Toca lo que te haga sospechar. Después decide.','Tap anything that looks suspicious. Then decide.']);
    extra.textContent='';
    const judge=trap=>{
      answer=trap;
      const bad=lines.filter(v=>v.bad),hit=bad.filter(v=>marks.has(v.k)).length;
      for(const v of lines){v.b.disabled=true;v.node.classList.toggle('pl-bad',!!v.bad);if(v.bad)v.node.append(el('p','pl-why',null,icon('search',18),el('span','',L(v.bad))));}
      line.textContent=(trap===msg.trap?L(['Bien visto. ','Well spotted. ']):'')+(msg.trap?L(['Es una trampa.','It is a trick.']):L(['Es un mensaje normal.','It is a normal message.']))+(msg.trap?L([` Marcaste ${hit} de ${bad.length} señales.`,` You marked ${hit} of ${bad.length} clues.`]):'');
      extra.textContent=L(msg.act);
      tools.replaceChildren();ready(true,true);extra.scrollIntoView({block:'nearest'});
    };
    tools.replaceChildren(button(L(['Es trampa','It’s a trick']),()=>judge(true),'pl-main'),button(L(['Es de fiar','It’s safe']),()=>judge(false),'pl-main'));
  }
  show();
  return {main:phone,side:[count,line,extra,tools],
    next(){if(answer===null||i===step.messages.length-1)return false;i++;show();return true;},
    back(){if(!i)return false;i--;show();return true;}};
}
export const games={auction,melt,supply,ride,years,block,live,spot};
