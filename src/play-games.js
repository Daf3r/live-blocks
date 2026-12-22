// Los juegos de las clases. Cada uno devuelve su contenido y, si tiene partes, qué hacen Atrás y Siguiente.
import {nf,fix,trim0} from './format.js';
import {drawAuction,drawBasket,drawChain,drawGain,drawIsle,drawMarket,drawRide,drawYears,drawQueue,drawReal,drawScene,drawSupply,picture,tileOf,yearX,W} from './play-art.js';
import * as m from './play-model.js';
import {snapshot} from './class-model.js';
import {rank} from './plain.js';

const whole=v=>nf.format(Math.round(v));
const short=(v,d=2)=>trim0(fix(v,d));

// Un plato y dos precios escritos por quien juega. No se guardan ni salen de aquí.
function meal(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),extra=el('p','pl-small');
  line.setAttribute('role','status');
  const field=(text,id)=>{
    const input=el('input','num');Object.assign(input,{type:'text',inputMode:'decimal',maxLength:9,autocomplete:'off',id:'pl-'+id,placeholder:'0'});
    input.oninput=paint;return {input,node:el('label','pl-field',null,el('span','',L(text)),input)};
  };
  const before=field(['Antes pagaba','I used to pay'],'before'),now=field(['Ahora pago','Now I pay'],'now');
  const read=f=>+f.input.value.trim().replace(',','.')||0;
  function paint(){
    const x=m.times(read(before),read(now)),up=Math.round((x-1)*100);
    drawScene(canvas,'lunch',x||0,lang);
    line.textContent=!x?L(['Piensa en una comida que repites. ¿Cuánto pagabas antes? ¿Y ahora?','Think of a meal you often have. What did you use to pay? And now?']):
      x>=1.95?L([`Tu comida cuesta ${short(x,1)} veces lo de antes.`,`Your meal costs ${short(x,1)} times what it did.`]):
      up>0?L([`Tu comida cuesta un ${up} % más que antes.`,`Your meal costs ${up}% more than before.`]):
      up?L([`Tu comida cuesta un ${-up} % menos. No es lo habitual.`,`Your meal costs ${-up}% less. That is unusual.`]):L(['Tu comida cuesta lo mismo. No es lo habitual.','Your meal costs the same. That is unusual.']);
    extra.textContent=x?L(['El plato es el mismo. Lo que cambió es cuántos billetes hacen falta.','The meal is the same. What changed is how many notes it takes.']):L(['Usa tu moneda. No se guarda.','Use your own currency. It is not saved.']);
    canvas.setAttribute('aria-label',line.textContent);ready(!!x);
  }
  paint();
  return {main:canvas,side:[line,el('div','pl-fields',null,before.node,now.node),extra,button(L(['No me acuerdo: usar un ejemplo','I don’t remember: use an example']),()=>{before.input.value='4';now.input.value='10';paint();})]};
}

// Tres rondas: lo de siempre, el doble de fichas y las mismas fichas repartidas primero a tres.
function auction(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),extra=el('p','pl-small'),tools=el('div','pl-tools'),table=el('table','pl-table');
  line.setAttribute('role','status');
  const start=[['Seis personas quieren pan y solo hay tres. Cada una tiene 10 fichas. Mano arriba significa «yo lo pago».','Six people want bread and there are only three loaves. Each has 10 tokens. A raised hand means “I’ll pay that”.'],
    ['Ahora todos reciben el doble: 20 fichas. Panes hay los mismos. ¿A cuánto se venderán?','Now everyone gets double: 20 tokens. Same three loaves. What will they sell for?'],
    ['Otra vez 120 fichas, pero las nuevas llegaron a tres personas. A las demás, todavía no.','120 tokens again, but the new ones reached three people. The rest do not have them yet.']];
  const end=[['Tres panes vendidos a 7. Tres personas se quedan sin pan.','Three loaves sold at 7. Three people go without.'],
    ['Con el doble de fichas, el pan cuesta el doble: 14. Comen las mismas tres personas.','With twice the tokens, bread costs twice as much: 14. The same three people eat.'],
    ['Vendidos a 12, todos a quienes recibieron primero. Las demás ofrecieron sus 10 fichas y no les alcanzó.','Sold at 12, all to those who got the tokens first. The rest offered all 10 of theirs, and it was not enough.']];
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
    extra.hidden=!(sold&&round===2);
    extra.textContent=L(['Cuando el dinero nuevo llegue a las demás, el pan ya costará 14, como en la ronda 2.','By the time the new money reaches the rest, bread will already cost 14, as in round 2.']);
    if(focus)tools.firstChild.focus({preventScroll:true});
    table.hidden=!done.length;
    table.replaceChildren(row(el,'th',[L(['Ronda','Round']),L(['Fichas','Tokens']),L(['Panes','Loaves']),L(['Precio','Price'])]),
      ...done.map((v,i)=>row(el,'td',[i+1,m.auctions[i].chips.reduce((a,b)=>a+b),m.LOAVES,v])));
  }
  paint();
  return {main:canvas,side:[line,extra,tools,table]};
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
  let rise=10,paid=false;
  // Un caso real cerca de cada cifra. Las fuentes van en el cierre de la clase.
  const real={2:['Es la subida que buscan muchos bancos centrales.','It is the rise many central banks aim for.'],5:['Como en Colombia en 2024: 5,2 %.','Like Colombia in 2024: 5.2%.'],10:['Como en la zona euro en octubre de 2022: 10,6 %.','Like the euro area in October 2022: 10.6%.'],
    30:['Como en Argentina en 2025: 31,5 %.','Like Argentina in 2025: 31.5%.'],100:['Como en Argentina en 2024: 117,8 %.','Like Argentina in 2024: 117.8%.']};
  const place=el('p','pl-small'),wage=button(L(['Mi sueldo también sube','My wage rises too']),()=>{paid=!paid;wage.setAttribute('aria-pressed',String(paid));paint();});
  wage.setAttribute('aria-pressed','false');
  const time=slider(el,L(['Años que esperas','Years you wait']),{min:0,max:20,value:0},paint);
  const chips=choices(el,button,[2,5,10,30,100].map(v=>[v,v+(lang?'%':' %')]),rise,v=>{rise=v;paint();});
  function paint(){
    const n=+time.input.value,part=m.remains(rise,n);
    time.out.textContent=n;
    drawBasket(canvas,part,lang,paid?whole(100/part):0);
    place.textContent=L(real[rise]);
    const loaves=Math.floor(part*20+1e-9);
    line.textContent=n?L([`En ${n} ${n===1?'año':'años'}, con 100 ${loaves?'compras '+loaves+(loaves===1?' pan':' panes'):'ya no compras ni un pan'}. Hoy compras 20.`,`In ${n} ${n===1?'year':'years'}, 100 ${loaves?'buys '+loaves+(loaves===1?' loaf':' loaves'):'will not buy a single loaf'}. Today it buys 20.`]):L(['Hoy, con 100 compras 20 panes.','Today, 100 buys 20 loaves.']);if(n)ready();
    extra.textContent=n&&paid?L(['Si tu sueldo sube igual que los precios, compra lo mismo. Pierde lo que se queda quieto, y quien cobra siempre igual.','If your wage rises as fast as prices, it buys the same. What sits still loses, and so does anyone whose pay never changes.']):n?L([`Para comprar los 20 te harían falta ${whole(100/part)}.`,`To buy all 20 you would need ${whole(100/part)}.`]):L(['Guardas el billete en un cajón. Mueve los años y mira qué pasa.','You put the note in a drawer. Move the years and see.']);
    canvas.setAttribute('aria-label',line.textContent);
  }
  paint();
  return {main:canvas,side:[line,extra,el('p','pl-label',L(['Cada año los precios suben','Each year prices rise'])),chips,place,time.node,wage]};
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
  return {main:canvas,side:[line,extra,time.node,el('div','pl-tools',null,today),el('p','pl-small',L(['¿Quién lo vigila? Miles de computadoras revisan cada bloque. Si alguien crea de más, lo rechazan.','Who enforces it? Thousands of computers check every block. If anyone creates extra, they reject it.'])),
    el('p','pl-ask',L(['Que haya poco no da valor por sí solo: tu dibujo es único y quizá nadie lo compre. Hace falta que otras personas lo quieran.','Being scarce does not create value by itself: your drawing is unique and maybe nobody will buy it. Other people have to want it.']))]};
}

// La misma botella, con más o menos gente y más o menos botellas.
function market(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),extra=el('p','pl-small pl-hold');
  line.setAttribute('role','status');
  const moved=new Set();
  const b=slider(el,L(['Botellas','Bottles']),{min:1,max:12,value:12},()=>touch('b')),n=slider(el,L(['Gente que la quiere','People who want one']),{min:1,max:12,value:3},()=>touch('n'));
  const touch=k=>{moved.add(k);paint();};
  const set=(bottles,people)=>{b.input.value=bottles;n.input.value=people;moved.add('b').add('n');paint();};
  function paint(){
    const bottles=+b.input.value,people=+n.input.value,r=m.market(bottles,people),out=people-bottles;
    b.out.textContent=bottles;n.out.textContent=people;
    drawMarket(canvas,{bottles,people,...r},lang);
    line.textContent=out<=0?L(['Hay para todos. Nadie necesita ofrecer más: cuesta 1.','There is enough for everyone. Nobody needs to offer more: it costs 1.']):L([`${out===1?'Una persona se queda':out+' personas se quedan'} sin agua. La botella sube a ${r.price}.`,`${out===1?'One person goes':out+' people go'} without. The bottle rises to ${r.price}.`]);
    extra.textContent=moved.size<2?L(['Mueve los dos controles y mira el precio.','Move both controls and watch the price.']):L(['La botella es la misma. Su precio es un acuerdo entre quien compra y quien vende, y nadie lo garantiza.','The bottle is the same. Its price is an agreement between buyers and sellers, and nobody guarantees it.']);
    canvas.setAttribute('aria-label',line.textContent);if(moved.size>1)ready();
  }
  paint();
  return {main:canvas,side:[line,extra,b.node,n.node,el('div','pl-tools',null,button(L(['En la tienda','At the shop']),()=>set(12,3)),button(L(['En un concierto','At a concert']),()=>set(2,12)))]};
}

// Cinco cosas para guardar diez años. Se elige al empezar la clase y se abre al final, con lo que pasó de verdad.
const goods=[['home',['Una casa','A house']],['gold',['Oro','Gold']],['shirt',['Una camiseta firmada','A signed shirt']],['phone',['Un teléfono nuevo','A new phone']],['bitcoin',['Bitcoin','Bitcoin']]];
const face={gold:'ingot',shirt:'jersey'};
function tiles(el,L,mine,pick,under){
  const list=goods.map(([id,t])=>{const b=el('button','pl-option',null,picture(face[id]||id),el('b','',L(t)),under&&el('span','num pl-grown'+under(id)[1],under(id)[0]));b.type='button';b.setAttribute('aria-pressed',String(id===mine));b.onclick=()=>{for(const n of list)n.setAttribute('aria-pressed',String(n===b));pick(id);};return b;});
  return list;
}
function bet(step,{el,L,ready,memo}){
  const line=el('p','pl-line',L(['Solo una. ¿Cuál crees que valdrá más?','Only one. Which do you think will be worth more?'])),reply=el('p','pl-reply'),mine=memo.get('bet');
  reply.setAttribute('role','status');
  const pick=id=>{memo.set('bet',id);reply.hidden=false;reply.textContent=L(['Guardada en el cofre. Lo abrimos al final de la clase. Antes, di por qué la elegiste.','It is in the chest. We open it at the end of class. First, say why you picked it.']);ready();reply.scrollIntoView({block:'nearest'});};
  reply.hidden=true;
  const list=tiles(el,L,mine,pick);if(mine)pick(mine);
  return {main:el('div','pl-options pl-five',null,...list),side:[line,reply],wide:true};
}
function chest(step,{el,L,button,read,demo,ready,memo}){
  const line=el('p','pl-line'),reply=el('p','pl-reply'),box=el('div','pl-options pl-five'),tools=el('div','pl-tools'),end=el('div','pl-ending'),mine=memo.get('bet');
  line.setAttribute('role','status');reply.setAttribute('role','status');reply.hidden=end.hidden=true;
  const all=whole(m.grown('prices')),now=(!demo&&read().usd)||m.latest.usd;
  const said={home:['Es la media de Estados Unidos. En ella se puede vivir, y también hay que arreglarla.','That is the United States average. You can live in it, and you also have to repair it.'],
    gold:['Cada año se saca poco y mucha gente lo quiere para guardar.','Little is mined each year and many people want it as savings.'],
    shirt:['Nadie lleva esa cuenta. Depende de quién la firmó y de si alguien lo recuerda.','Nobody keeps that count. It depends on who signed it and whether anyone remembers them.'],
    phone:['Cada año sale otro mejor, y se fabrican millones.','A better one comes out every year, and millions are made.'],
    bitcoin:[`Fue lo que más subió. Por el camino cayó dos veces a menos de la mitad, y hoy esos 100 serían ${whole(m.grown('bitcoin',now))}.`,`It rose the most. Along the way it twice fell to less than half, and today that 100 would be ${whole(m.grown('bitcoin',now))}.`]};
  const under=id=>id==='shirt'?['100 → ?','']:['100 → '+whole(m.grown(id)),m.grown(id)>m.grown('prices')?' pl-more-than':' pl-less-than'];
  const tell=id=>{reply.hidden=false;reply.replaceChildren(...[id===mine&&el('b','',L(['Tu apuesta. ','Your bet. '])),el('span','',L(said[id]))].filter(Boolean));};
  line.textContent=mine?L([`Elegiste: ${L(goods.find(g=>g[0]===mine)[1]).toLowerCase()}. Alguien guardó 100 en cada una en 2016. ¿Qué tiene hoy?`,`You picked: ${L(goods.find(g=>g[0]===mine)[1]).toLowerCase()}. Someone put 100 in each in 2016. What do they have now?`]):L(['Alguien guardó 100 en cada una en 2016. ¿Qué tiene hoy?','Someone put 100 in each in 2016. What do they have now?']);
  box.append(...tiles(el,L,mine,()=>{}));for(const b of box.children)b.disabled=true;
  tools.append(button(L(['Abrir el cofre','Open the chest']),()=>{
    box.replaceChildren(...tiles(el,L,mine,tell,under));tools.hidden=true;end.hidden=false;
    line.textContent=L([`De septiembre de 2016 a septiembre de 2026. Lo que costaba 100 pasó a costar ${all}: por debajo de eso, perdiste.`,`From September 2016 to September 2026. What cost 100 came to cost ${all}: below that, you lost.`]);
    tell(mine||'bitcoin');ready();line.scrollIntoView({block:'nearest'});
  },'pl-main'));
  end.append(el('p','pl-ask',L(['¿Y en los próximos diez años? Nadie lo sabe, y en 2016 tampoco lo sabía nadie. Otras monedas de entonces ya no valen nada.','And the next ten years? Nobody knows, and nobody knew in 2016 either. Other coins from back then are now worth nothing.'])));
  return {main:box,side:[line,tools,reply,end],wide:true};
}

// Tres retos en una isla: subir el precio, bajarlo sin que nadie se vaya, y algo raro que nadie quiere.
function isle(step,{el,L,lang,button,art,ready}){
  const canvas=art(),count=el('p','pl-label'),line=el('p','pl-line pl-two-lines'),extra=el('p','pl-small pl-hold'),box=el('div','pl-tides');
  line.setAttribute('role','status');
  const text={boat:['Llega un barco','A boat arrives'],star:['Una famosa lleva una','A celebrity wears one'],fad:['Se pasa la moda','The fad passes'],beach:['Aparece otra playa','Another beach turns up'],storm:['Una tormenta se lleva dos','A storm takes two'],copies:['Alguien hace copias iguales','Someone makes perfect copies']};
  const goal=[['Haz que una concha valga 10 o más.','Make one shell worth 10 or more.'],['Hay 12 personas y valen 12. Haz que valgan 1 sin que nadie se vaya.','There are 12 people and they cost 12. Bring them down to 1 without anyone leaving.'],['Solo quedan dos conchas en toda la isla. Haz que valgan 1.','Only two shells are left on the whole island. Make them worth 1.']];
  const won=[['¡Lo lograste! La concha es la misma: cambió lo que hay alrededor.','You did it! The shell is the same: what changed is everything around it.'],['¡Lo lograste! Todos la siguen queriendo, pero ahora hay de sobra.','You did it! Everyone still wants one, but now there are plenty.'],['¡Lo lograste! Quedan dos y casi nadie las quiere. Que haya pocas no basta.','You did it! Two are left and hardly anyone wants them. Being scarce is not enough.']];
  let q=0,on=new Set();const done=new Set(),last=m.quests.length-1;
  function load(n){q=n;on=new Set(m.quests[q].fixed);paint();}
  function paint(){
    const s=m.isle(on),quest=m.quests[q],ok=quest.ok(s),first=ok&&!done.has(q);
    if(ok)done.add(q);
    drawIsle(canvas,s,lang);
    count.textContent=L([`Reto ${q+1} de ${m.quests.length}`,`Challenge ${q+1} of ${m.quests.length}`]);
    line.textContent=L(ok?won[q]:goal[q]);line.classList.toggle('pl-won',ok);
    extra.textContent=L([`${s.shells} ${s.shells===1?'concha':'conchas'}, ${s.people} ${s.people===1?'persona':'personas'}. ${ok?'Quita y pon sucesos para ver qué cambia.':'Toca lo que quieras que pase. Se puede deshacer.'}`,`${s.shells} ${s.shells===1?'shell':'shells'}, ${s.people} ${s.people===1?'person':'people'}. ${ok?'Switch events on and off to see what changes.':'Tap what you want to happen. You can undo it.'}`]);
    canvas.setAttribute('aria-label',L([`Una concha vale ${s.price}.`,`One shell is worth ${s.price}.`]));
    m.tides.forEach((t,i)=>{const b=box.children[i];b.setAttribute('aria-pressed',String(on.has(t.id)));b.disabled=quest.fixed.includes(t.id)||quest.closed.includes(t.id);});
    ready(done.has(q),first);
  }
  for(const t of m.tides){
    const n=t.people||t.shells,b=el('button','pl-tide',null,picture(t.id),el('span','',null,el('b','',L(text[t.id])),el('i','num',(n>0?'+':'−')+Math.abs(n)+' '+L(t.people?['personas','people']:['conchas','shells']))));
    b.type='button';b.onclick=()=>{if(!on.delete(t.id))on.add(t.id);paint();};box.append(b);
  }
  load(0);
  return {main:canvas,side:[count,line,extra,box],
    next(){if(q===last||!done.has(q))return false;load(q+1);return true;},
    back(){if(!q)return false;load(q-1);return true;}};
}

// Una figurita que solo se compra para revenderla, y una bici que además sirve. ¿Qué queda cuando no viene nadie más?
function chain(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),extra=el('p','pl-small'),end=el('p','pl-ask'),tools=el('div','pl-tools'),plays={sticker:0,bike:0};
  line.setAttribute('role','status');end.hidden=true;
  end.textContent=L(['Casi todo se compra un poco para usarlo y un poco por si sube. Pregúntate: si nadie me lo comprara, ¿me seguiría sirviendo?','We buy most things partly to use and partly in case they rise. Ask yourself: if nobody would buy it from me, would it still be useful?']);
  let kind='sticker',i=1,state='open';
  const start=k=>{if(state!=='open')plays[kind]++;kind=k;i=1;state='open';paint(true);};
  function paint(focus){
    const c=m.chains[kind],length=c.lengths[plays[kind]%c.lengths.length],card=kind==='sticker',price=c.offer(i),paid=c.offer(0),last=c.offer(length);
    // Al vender, la figurita sigue de mano en mano hasta quien ya no encuentra a nadie. La bici se queda con quien la usa.
    const holder=state!=='sold'?0:card?length:i,seen=state==='sold'?holder:state==='stuck'?length:i;
    drawChain(canvas,{kind,offer:c.offer,seen,holder,gone:state==='stuck'||state==='sold'&&card,mood:card&&state!=='open'?'sad':'ok'},lang);
    if(state==='open'){
      line.textContent=i>1?L([`Llega otra persona y te ofrece ${price}.`,`Someone else comes and offers you ${price}.`]):card?L([`Compraste una figurita por ${paid}. No sirve para nada, pero dicen que mañana valdrá más. Te ofrecen ${price}.`,`You bought a trading card for ${paid}. It is no use, but they say it will be worth more tomorrow. You are offered ${price}.`]):L([`Compraste una bici por ${paid} para ir al trabajo. Te ofrecen ${price}.`,`You bought a bike for ${paid} to get to work. You are offered ${price}.`]);
      extra.textContent=L(['¿Vendes o esperas a la siguiente persona?','Do you sell, or wait for the next person?']);
    }else if(state==='sold'){
      line.textContent=L([`Vendiste por ${price}. Ganaste ${price-paid}.`,`You sold for ${price}. You made ${price-paid}.`]);
      extra.textContent=card?L([`Quien pagó ${last} no encontró a nadie más. Tiene una figurita que vale ${c.left}. Lo que ganaste salió de quienes vinieron después.`,`Whoever paid ${last} found nobody else. They hold a card worth ${c.left}. What you made came from those who arrived later.`]):L(['Quien te la compró ya va en bici. Tú vuelves a pie.','Whoever bought it is already riding. You walk home.']);
    }else{
      line.textContent=L(['Hoy no vino nadie.','Nobody came today.']);
      extra.textContent=card?L([`Todos la compraban para venderla más cara. Ahora vale ${c.left} y la tienes tú.`,`Everyone bought it to sell it for more. Now it is worth ${c.left} and you have it.`]):L(['No pasa nada: mañana vas al trabajo en bici. Te sirve igual.','No problem: tomorrow you ride to work. It is just as useful.']);
    }
    canvas.setAttribute('aria-label',line.textContent);
    if(state!=='open'&&!card){end.hidden=false;ready();}
    tools.replaceChildren(...(state==='open'?[button(L([`Vendo por ${price}`,`Sell for ${price}`]),()=>{state='sold';paint(true);},'pl-main'),button(L(['Espero','Wait']),()=>{if(i>=length)state='stuck';else i++;paint(true);},'pl-main')]:
      [button(card?L(['Ahora con una bici','Now with a bike']):L(['Otra vez con la figurita','The card again']),()=>start(card?'bike':'sticker'),card?'pl-main':''),button(L(['Repetir','Repeat']),()=>start(kind))]));
    if(focus)tools.firstChild.focus({preventScroll:true});
  }
  paint();
  return {main:canvas,side:[line,extra,tools,end]};
}

// Más billetes no es lo mismo que más cosas. La cuenta se hace en panes.
function gain(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),extra=el('p','pl-small');
  line.setAttribute('role','status');
  let care=0;
  const up=slider(el,L(['Mientras tanto, los precios subieron','Meanwhile, prices rose']),{min:0,max:100,step:10,value:0},()=>{if(+up.input.value>=50)ready();paint();});
  const keep=button(L(['Y cuidarla costó 20','And looking after it cost 20']),()=>{care=care?0:20;keep.setAttribute('aria-pressed',String(!!care));paint();});
  keep.setAttribute('aria-pressed','false');
  function paint(){
    const x=+up.input.value/100,n=m.loaves(x,care),s=short(n,1);
    up.out.textContent=whole(x*100)+(lang?'%':' %');
    drawGain(canvas,150-care,n,lang);
    line.textContent=n>10.05?L([`Ganaste: antes comprabas 10 panes y ahora ${s}.`,`You gained: you could buy 10 loaves and now ${s}.`]):n>9.95?L(['Te quedaste igual: 10 panes antes y 10 ahora.','You broke even: 10 loaves then and 10 now.']):L([`Perdiste: tienes más billetes, pero compras ${s} panes y no 10.`,`You lost: you have more notes, but they buy ${s} loaves, not 10.`]);
    extra.textContent=L(['Compraste una bici antigua por 100 y la vendes por 150. Mueve el control hasta que dejes de ganar.','You bought a vintage bike for 100 and sell it for 150. Move the control until you stop gaining.']);
    canvas.setAttribute('aria-label',line.textContent);
  }
  paint();
  return {main:canvas,side:[line,extra,up.node,keep]};
}

// Cinco años de precio real sin decir de qué ni desde cuándo. En el primero hay que pagar un arreglo.
function ride(step,{el,L,lang,button,art,ready}){
  const canvas=art(),line=el('p','pl-line'),purse=el('div','pl-purse'),tools=el('div','pl-tools'),ending=el('div','pl-ending');
  line.setAttribute('role','status');
  const plans=[[0,['Nada','Nothing']],['bit',['200 cada año','200 a year']],[.5,['La mitad','Half']],[1,['Todo','Everything']]];
  let g=null,start=null,plan=null;
  const go=next=>{g=next;paint(true);};
  // Lo que se cuenta cada año sale del dato, no de un texto escrito para un solo comienzo.
  function tale(i){
    const x=g.path[i]/g.path[i-1],p=whole(Math.abs(x-1)*100);
    const what=x<.5?[`Cayó un ${p} %. Hay quien dice que esto se acabó.`,`It fell ${p}%. Some say it is over.`]:x<1?[`Bajó un ${p} %.`,`It fell ${p}%.`]:
      x<1.95?[`Subió un ${p} %.`,`It rose ${p}%.`]:[`Se multiplicó por ${short(x,1)}. Sale en todas partes.`,`It went up ${short(x,1)} times over. It is all over the news.`];
    const roof=i===1?[' Además se rompió tu techo y pagaste 200.',' Your roof also broke and you paid 200.']:['',''];
    const cheap=i===1&&g.sold>0?[' Tuviste que vender para pagarlo.',' You had to sell to pay for it.']:['',''];
    return L([0,1].map(k=>what[k]+roof[k]+cheap[k]));
  }
  function paint(focus){
    const i=g?.i||0,last=i===m.YEARS;
    drawRide(canvas,g?.path||[100],i,lang);
    line.textContent=g?.i?tale(i):start?L(['Tienes 1.000 ahorrados. Te hablan de una cosa que sube y baja mucho. ¿Cuánto metes?','You saved 1,000. People tell you about something that rises and falls a lot. How much do you put in?']):L(['Elige un sobre. Cada uno empieza en un año distinto, y no dice cuál.','Pick an envelope. Each one starts in a different year, and does not say which.']);
    canvas.setAttribute('aria-label',L([`Año ${i}: los 1.000 del principio valen ${whole((g?.path[i]||100)*10)}.`,`Year ${i}: the first 1,000 is worth ${whole((g?.path[i]||100)*10)}.`]));
    const cell=(name,v)=>el('div','',null,el('span','',L(name)),el('b','num',whole(v)));
    purse.replaceChildren(...(g?[cell(['En efectivo','In cash'],g.cash),cell(['Invertido','Invested'],g.units*g.path[i]),cell(['Total','Total'],m.worth(g))]:[]));
    purse.hidden=!g;ending.hidden=!last;
    if(!start)tools.replaceChildren(...m.starts.map((y,k)=>button(L(['Sobre ','Envelope '])+(k+1),()=>{start=y;paint(true);},'pl-main')));
    else if(!g)tools.replaceChildren(...plans.map(([v,t])=>button(L(t),()=>{plan=v;go(m.year(m.begin(v,start)));},'pl-main')));
    else if(!last)tools.replaceChildren(button(L(g.plan&&g.cash>0?['Sigo metiendo 200','Keep adding 200']:['Lo dejo así','Leave it']),()=>go(m.year(g)),'pl-main'),button(L(['Vendo todo','Sell it all']),()=>go(m.year(m.move(g,'out')))),button(L(['Meto todo','Put it all in']),()=>go(m.year(m.move(g,'in')))));
    else{
      ready();
      tools.replaceChildren(button(L(['Abrir otro sobre','Open another envelope']),()=>{g=start=null;paint(true);}));
      const bars=(list,mine)=>{const max=Math.max(...list.map(v=>v[1]));return list.map(([t,v],k)=>{const bar=el('i');bar.style.width=v/max*100+'%';return el('div','pl-result'+(k===mine?' pl-you':''),null,el('span','',L(t)),el('b','num',whole(v)),bar);});};
      const same=plan||.5,name={bit:['meter 200 cada año','adding 200 a year'],.5:['meter la mitad y esperar','putting in half and waiting'],1:['meter todo y esperar','putting in everything and waiting']}[same];
      ending.replaceChildren(el('p','pl-reveal',L([`Era bitcoin, de enero de ${start} a enero de ${start+m.YEARS}.`,`It was bitcoin, from January ${start} to January ${start+m.YEARS}.`])),
        ...bars([[['Tú','You'],m.worth(g)],[['Quien no metió nada','Who put in nothing'],m.hold(0,start)],[['Quien metió 200 cada año','Who added 200 a year'],m.hold('bit',start)],[['Quien metió la mitad y esperó','Who put in half and waited'],m.hold(.5,start)],[['Quien metió todo y esperó','Who put in everything and waited'],m.hold(1,start)]],0),
        el('p','pl-small',L([`Todos pagaron el techo. El efectivo tampoco quedó igual: en Estados Unidos, esos 800 compraban lo que ${whole(m.buys(800,start))} al empezar.`,`Everyone paid for the roof. Cash did not stay the same either: in the United States, that 800 bought what ${whole(m.buys(800,start))} did at the start.`])),
        el('p','pl-ask',L([`El mismo plan, ${name[0]}, en los tres sobres:`,`The same plan, ${name[1]}, in all three envelopes:`])),
        ...bars(m.starts.map((y,k)=>[[`Sobre ${k+1}: de ${y} a ${y+m.YEARS}`,`Envelope ${k+1}: ${y} to ${y+m.YEARS}`],m.hold(same,y)]),m.starts.indexOf(start)),
        el('p','pl-small',L(['El sobre 1 es el tramo de cinco años que menos subió. Quien entra no sabe qué sobre le tocó.','Envelope 1 is the five-year stretch that rose least. Nobody knows which envelope they got when they join.'])));
    }
    if(focus)tools.firstChild.focus({preventScroll:true});
  }
  paint();
  return {main:canvas,side:[line,purse,tools,ending]};
}

function years(step,{el,L,lang,button,art,read,demo,ready}){
  const canvas=art(),line=el('p','pl-line'),extra=el('p','pl-small'),usd=demo?0:read().usd,rows=m.withToday(usd),last=rows.length-1;
  line.setAttribute('role','status');
  const money=v=>lang?'$'+whole(v):whole(v)+' $',when=i=>rows[i][0]?L(['enero de ','January '])+rows[i][0]:usd>0?L(['hoy','today']):L(['el 22 de diciembre de 2026','December 22, 2026']);
  let from=4,to=5,hover=null,held=null;
  // Una sola línea con dos puntos: entrar y salir. Se arrastran en ella o en la gráfica.
  const knob=(cls,text,run)=>{const i=el('input',cls);Object.assign(i,{type:'range',min:0,max:last,step:1});i.setAttribute('aria-label',L(text));i.oninput=()=>run(+i.value);return i;};
  const setFrom=v=>{from=Math.min(v,last-1);if(to<=from)to=from+1;ready();paint();},setTo=v=>{to=Math.max(v,1);if(from>=to)from=to-1;ready();paint();};
  const a=knob('pl-in',['Entras','You join'],setFrom),b=knob('pl-out',['Sales','You leave'],setTo),span=el('i');
  const pair=el('div','pl-two',null,span,a,b);
  pair.style.setProperty('--x0',yearX(0)/W);pair.style.setProperty('--x1',yearX(last)/W);
  const legend=el('p','pl-keys'),draw=()=>drawYears(canvas,rows,{from,to,hover},money,lang);
  function paint(){
    a.value=from;b.value=to;a.setAttribute('aria-valuetext',when(from));b.setAttribute('aria-valuetext',when(to));
    pair.style.setProperty('--a',from/last);pair.style.setProperty('--b',to/last);
    legend.replaceChildren(el('span','pl-from',L(['Entras: ','You join: '])+when(from)),el('span','pl-to',L(['Sales: ','You leave: '])+when(to)));
    const v=m.between(from,to,rows)*100,down=rows.slice(from+1,to+1).filter((r,i)=>r[1]<rows[from+i][1]).length;
    line.textContent=L([`Metes 100 y sales con ${whole(v)}.`,`You put in 100 and leave with ${whole(v)}.`]);
    extra.textContent=to-from>1?L([`En el camino, ${down} de los ${to-from} tramos ${down===1?'fue':'fueron'} de caída.`,`Along the way, ${down} of ${to-from} stretches went down.`]):v<100?L(['Un solo tramo bastó para perder.','A single stretch was enough to lose.']):L(['Un solo tramo, y salió bien. Nadie lo sabía al entrar.','A single stretch, and it went well. Nobody knew that going in.']);
    canvas.setAttribute('aria-label',line.textContent);draw();
  }
  const at=e=>{const box=canvas.getBoundingClientRect(),x=(e.clientX-box.left)/box.width*W;return rows.reduce((n,_,i)=>Math.abs(yearX(i)-x)<Math.abs(yearX(n)-x)?i:n,0);};
  canvas.classList.add('pl-drag');
  canvas.onpointerdown=e=>{const i=at(e);held=Math.abs(i-from)<Math.abs(i-to)||i<from?setFrom:setTo;held(i);canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{hover=at(e);if(held)held(hover);else draw();};
  canvas.onpointerup=canvas.onpointercancel=()=>{held=null;hover=null;draw();};
  canvas.onpointerleave=()=>{if(!held){hover=null;draw();}};
  const jump=(t,f,g)=>button(L(t),()=>{from=f;to=g;ready();paint();});
  const table=el('table','pl-table',null,row(el,'th',[L(['Fecha','Date']),L(['Precio aproximado','Approximate price'])]),...rows.map(([,v],i)=>row(el,'td',[when(i),money(v)])));
  paint();
  return {main:el('div','pl-chart',null,canvas,pair),side:[line,extra,legend,el('div','pl-tools',null,jump(['El peor año','Worst year'],4,5),jump(['El mejor año','Best year'],3,4),jump(['El último año','Latest year'],last-1,last),jump(['Todo','All of it'],0,last)),
    el('p','pl-ask',L(['Mirar atrás es fácil: nadie conocía estos números entonces. Otras monedas cayeron y nunca volvieron; aquí solo ves una que sigue.','Looking back is easy: nobody knew these numbers then. Other coins fell and never came back; you only see one that is still here.'])),
    el('details','pl-more',null,el('summary','',L(['Ver los precios','See the prices'])),el('p','pl-small',L(['Es el precio de un bitcoin. En la gráfica, cada raya vale diez veces más que la de abajo.','It is the price of one bitcoin. On the chart, each line is worth ten times the one below.'])),table)]};
}

// Noticias reales. Primero se apuesta y luego se ve qué hizo el precio.
function news(step,{el,L,lang,button,ready}){
  const card=el('div','pl-case'),count=el('p','pl-label'),line=el('p','pl-line'),tools=el('div','pl-tools'),reply=el('div','pl-reply'),total=step.news.length;
  line.setAttribute('role','status');
  const guess=[],money=v=>lang?'$'+whole(v):whole(v)+' $';
  let i=0;
  function paint(){
    const v=step.news[i],up=v.to>v.from,p=whole(Math.abs(v.to/v.from-1)*100),done=guess[i]!=null;
    count.textContent=L([`Noticia ${i+1} de ${total}`,`Story ${i+1} of ${total}`]);
    card.replaceChildren(picture(v.pic),el('span','pl-when-news',L(v.when)),el('p','',L(v.t)));
    line.textContent=done?(guess[i]===up?L(['Acertaste. ','You got it. ']):L(['No esta vez. ','Not this time. ']))+(up?L([`Subió un ${p} % ${v.span[0]}.`,`It rose ${p}% ${v.span[1]}.`]):L([`Bajó un ${p} % ${v.span[0]}.`,`It fell ${p}% ${v.span[1]}.`])):L(['¿Qué hizo el precio de bitcoin en los días siguientes?','What did bitcoin’s price do in the following days?']);
    tools.hidden=done;reply.hidden=!done;
    tools.replaceChildren(...[[true,'up',['Subió','It rose']],[false,'down',['Bajó','It fell']]].map(([v,pic,t])=>{const b=button(L(t),()=>{guess[i]=v;paint();},'pl-main');b.prepend(picture(pic));return b;}));
    if(done){
      const hits=guess.filter((g,k)=>g===(step.news[k].to>step.news[k].from)).length;
      reply.className='pl-reply '+(guess[i]===up?'pl-good':'pl-wrong');
      reply.replaceChildren(...[el('p','num',money(v.from)+' → '+money(v.to)),el('p','',L(v.why)),
        v.later&&el('p','',L([`${v.later.t[0]} había subido un ${whole((v.later.v/v.from-1)*100)} %.`,`${v.later.t[1]} it had risen ${whole((v.later.v/v.from-1)*100)}%.`])),
        i===total-1&&el('p','pl-ask',L([`Acertaste ${hits} de ${total}. A cara o cruz salen 2 o 3. Ni sabiendo la noticia es fácil adivinar el precio.`,`You got ${hits} of ${total}. Flipping a coin gets 2 or 3. Even knowing the news, guessing the price is hard.`]))].filter(Boolean));
    }
    ready(done,done);if(done)reply.scrollIntoView({block:'nearest'});
  }
  paint();
  return {main:card,side:[count,line,tools,reply],
    next(){if(guess[i]==null||i===total-1)return false;i++;paint();return true;},
    back(){if(!i)return false;i--;paint();return true;}};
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

const unit=v=>short(v)+' sat/vB';
// Lo que ofrece un pago frente a los del próximo bloque. Con la red tranquila muchos ofrecen casi lo mismo.
export function compared(rate,rates){
  const n=rank(rate,rates),v=unit(rate);
  return n==null?[`Ofrece ${v}.`,`It offers ${v}.`]:n==='top'?[`Ofrece ${v}: es de los que más.`,`It offers ${v}: among the highest.`]:
    n==='same'?[`Ofrece ${v}, lo mismo que muchos.`,`It offers ${v}, the same as many.`]:n==='low'?[`Ofrece ${v}: es de los que menos.`,`It offers ${v}: among the lowest.`]:
    [`Ofrece ${v}: más que ${n} de cada 10 del próximo bloque.`,`It offers ${v}: more than ${n} in 10 of the next block.`];
}
// Un pago real de la fila, elegido al empezar. play.js lo sigue en memoria mientras la clase está abierta.
function adopt(step,{el,L,button,art,read,demo,ready,pet}){
  const canvas=art('pl-square'),line=el('p','pl-line'),extra=el('p','pl-small'),tools=el('div','pl-options pl-three');
  line.setAttribute('role','status');
  let pieces=null,three=null;
  function load(){
    const shot=snapshot(read()),frame=read().frame;
    pieces=shot?shot.pieces.slice(0,shot.n).filter(e=>e.col).map(e=>({...e,x:e.x-126})):null;
    three=pieces?.length?m.adoptable(pieces,frame.waiting):null;
    paint();
  }
  function choose(e){pet.set({id:e.id,rate:e.rate,col:e.col,height:read().tip?.height,time:Date.now()});paint();}
  function paint(){
    canvas.hidden=!three;tools.hidden=false;
    if(!three){line.textContent=L(['Ahora no llegan datos de la red. Puedes intentarlo otra vez o seguir.','No network data right now. You can try again or move on.']);extra.textContent='';tools.replaceChildren(button(L(['Intentar otra vez','Try again']),load));return;}
    const mine=pet.get();
    drawReal(canvas,pieces,null,mine?.id);
    line.textContent=mine?L(['Este es el tuyo. Al final de la clase miramos si entró en un bloque.','This one is yours. At the end of class we will check whether it got into a block.']):L(['Estos pagos esperan ahora mismo. Elige uno: ¿entrará antes de que acabe la clase?','These payments are waiting right now. Pick one: will it get in before class ends?']);
    extra.textContent=(mine?L(compared(mine.rate,pieces.map(e=>e.rate))):L(['También puedes tocar un cuadrado. Cuanto más amarillo, más ofrece.','You can also tap a square. The yellower it is, the more it offers.']))+(demo?L([' Datos simulados.',' Simulated data.']):'');
    canvas.setAttribute('aria-label',line.textContent);
    tools.replaceChildren(...three.map((e,k)=>{
      const b=el('button','pl-option',null,tileOf(e.col),el('b','',L([['Ofrece mucho','Offers a lot'],['Ofrece lo normal','Offers the usual'],['Ofrece poco','Offers little']][k])));
      b.type='button';b.setAttribute('aria-pressed',String(mine?.id===e.id));b.onclick=()=>choose(e);return b;
    }));
    if(mine)ready();
  }
  canvas.onclick=ev=>{const box=canvas.getBoundingClientRect(),x=(ev.clientX-box.left)/box.width*100,y=(ev.clientY-box.top)/box.height*100,e=pieces?.find(p=>x>=p.x&&x<=p.x+p.s&&y>=p.y&&y<=p.y+p.s);if(e?.rate>0)choose(e);};
  load();
  const wait=three?0:setInterval(()=>{if(!canvas.isConnected||!canvas.hidden)clearInterval(wait);else if(snapshot(read()))load();},1000);
  return {main:canvas,side:[line,tools,extra]};
}

// Los pagos reales que la red prepara para el próximo bloque. Primero se apuesta y luego se compara.
function live(step,{el,L,button,art,read,demo,ready,pet}){
  const canvas=art('pl-square'),line=el('p','pl-line'),price=el('p','pl-price'),extra=el('p','pl-small'),tools=el('div','pl-tools'),mine=el('div','pl-pet');
  line.setAttribute('role','status');
  let pieces=null,shown=false;
  const offer=slider(el,L(['Tu oferta','Your offer']),{min:0,max:m.offers.length-1,value:3},paint);
  function load(){
    const shot=snapshot(read());
    pieces=shot?shot.pieces.slice(0,shot.n).filter(e=>e.col).map(e=>({...e,x:e.x-126})):null;
    if(!pieces?.length)pieces=null;
    shown=false;paint();
  }
  // Un pago sencillo, en dinero de verdad si se conoce el precio de hoy.
  function money(v){
    const {sats,usd}=m.cost(v,demo?m.latest.usd:read().usd),cents=usd*100;
    const real=usd==null?'':cents<1?L([': menos de un centavo de dólar',': less than one US cent']):cents<99.5?L([`: ${whole(cents)} ${Math.round(cents)===1?'centavo':'centavos'} de dólar`,`: ${whole(cents)} US ${Math.round(cents)===1?'cent':'cents'}`]):L([`: ${short(usd)} dólares`,`: ${short(usd)} US dollars`]);
    return L([`Un pago sencillo costaría ${whole(sats)} sats${real}.`,`A simple payment would cost ${whole(sats)} sats${real}.`]);
  }
  function news(){
    const p=pet.get(),s=p&&pet.where();
    mine.hidden=!s;if(!s)return;
    const text=s.at==='block'?L([`El pago que adoptaste entró en el bloque ${whole(s.height)}.`,`The payment you adopted got into block ${whole(s.height)}.`]):
      s.at==='next'?L(['El pago que adoptaste sigue en la fila, pero está entre los próximos en entrar.','The payment you adopted is still in line, but among the next to get in.']):
      s.at==='line'?L(['El pago que adoptaste sigue esperando. Hay quien ofrece más.','The payment you adopted is still waiting. Others offer more.']):
      L(['El pago que adoptaste ya no está a la vista: pudo entrar en un bloque o cambiarse por otro.','The payment you adopted is no longer in view: it may have got into a block or been replaced.']);
    mine.replaceChildren(tileOf(p.col),el('p','',text));
  }
  function paint(){
    const v=m.offers[+offer.input.value],r=pieces&&m.standing(pieces,v);
    offer.out.textContent=unit(v);offer.input.setAttribute('aria-valuetext',unit(v));offer.node.hidden=price.hidden=!r;
    canvas.hidden=!r;news();
    if(!r){line.textContent=L(['Ahora no llegan datos de la red. Puedes intentarlo otra vez o seguir.','No network data right now. You can try again or move on.']);extra.textContent='';tools.replaceChildren(button(L(['Intentar otra vez','Try again']),load));return;}
    drawReal(canvas,pieces,shown?v:null,pet.get()?.id);
    line.textContent=shown?L([`Pasarías por delante de ${whole(r.below)} de ${whole(r.total)} pagos.`,`You would go ahead of ${whole(r.below)} of ${whole(r.total)} payments.`]):L(['Estos pagos esperan entrar en el próximo bloque. ¿Cuánto ofrecerías tú?','These payments are waiting for the next block. How much would you offer?']);
    price.textContent=money(v);
    extra.textContent=(shown?L([`Casi todos los de este bloque ofrecen ${short(r.floor)} o más. La mitad, ${short(r.middle)} o más.`,`Nearly all in this block offer ${short(r.floor)} or more. Half offer ${short(r.middle)} or more.`]):L(['El amarillo ofrece más; el violeta, menos. Se mide en sat/vB: cuántos sats, o pedacitos de bitcoin, por cada unidad de espacio.','Yellow offers more, violet less. It is measured in sat/vB: how many sats, tiny bits of bitcoin, per unit of space.']))+(demo?L([' Datos simulados.',' Simulated data.']):'');
    canvas.setAttribute('aria-label',line.textContent);
    tools.replaceChildren(shown?button(L(['Mirar la fila de ahora','Look at the line now']),load):button(L(['Comparar con la red','Compare with the network']),()=>{shown=true;ready();paint();tools.firstChild.focus({preventScroll:true});},'pl-main'));
  }
  load();
  // Al entrar por un enlace la red puede tardar unos segundos en llegar.
  const wait=pieces?0:setInterval(()=>{if(!canvas.isConnected||!canvas.hidden)clearInterval(wait);else if(snapshot(read()))load();},1000);
  return {main:canvas,side:[mine,line,price,extra,offer.node,tools]};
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
// Quien arma la trampa aprende a verla. El mensaje se compone con piezas y luego se le buscan las señales.
function forge(step,{el,L,button,icon,ready}){
  const phone=el('div','pl-phone'),line=el('p','pl-line'),extra=el('p','pl-small'),tools=el('div','pl-tools');
  line.setAttribute('role','status');
  const pick=step.parts.map(()=>0);
  function paint(shown){
    const said=step.parts.map((p,i)=>p.list[pick[i]]);
    phone.replaceChildren(el('div','pl-who',null,picture('chat'),el('b','',L(['Mensaje nuevo','New message']))),
      ...said.map(v=>el('div','pl-said'+(shown?' pl-bad':''),null,el('p','pl-bubble',L(v.said)),shown&&el('p','pl-why',null,icon('search',18),el('span','',L(v.why))))));
    line.textContent=shown?L(['Así se delata.','That gives it away.']):L(['Elige las piezas. ¿Caería alguien que conoces?','Pick the pieces. Would someone you know fall for it?']);
    extra.textContent=shown?L(['Cambia las piezas y busca otra vez. Todas caen con lo mismo: para, pregunta y comprueba.','Swap the pieces and look again. They all fail against the same thing: stop, ask and check.']):'';
    tools.hidden=shown;if(shown){ready();phone.scrollIntoView({block:'nearest'});}
  }
  tools.append(button(L(['¿Qué la delata?','What gives it away?']),()=>paint(true),'pl-main'));
  const rows=step.parts.map((p,i)=>el('div','pl-part',null,el('p','pl-label',L(p.t)),choices(el,button,p.list.map((v,k)=>[k,L(v.t)]),0,k=>{pick[i]=k;paint(false);})));
  paint(false);
  return {main:phone,side:[line,extra,tools,...rows]};
}
export const games={bet,chest,isle,chain,gain,meal,auction,melt,supply,market,ride,years,news,adopt,block,live,spot,forge};
