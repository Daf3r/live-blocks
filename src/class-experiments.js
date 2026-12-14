import {rounds,debrief} from './class-rounds.js';
import {amount} from './class-figures.js';

// Los nombres también se usan en los enlaces de práctica. No dependen del número de diapositiva.
export const exercises={
  intro:['try'],concept:['connect'],demonstrate:['build','adjust'],pair:['partners','swap'],
  extend:['experiment','repeat'],discuss:['defend','contrast'],exit:['apply']
};
const prompts={
  try:['Prueba con las fichas. Explica una elección.','Try the tiles. Explain one choice.'],
  connect:['Pide al grupo que explique qué eligió primero y por qué.','Ask the group what they chose first and why.'],
  build:['Haz una predicción. Ponla a prueba con las tarjetas.','Make a prediction. Test it with the cards.'],
  adjust:['Cambia una condición. ¿Sirve la solución anterior?','Change one condition. Does the previous solution still work?'],
  partners:['Una persona propone y la otra comprueba.','One partner proposes and the other checks.'],
  swap:['Cambien de papel. Justifiquen qué debe cambiar.','Swap roles. Explain what needs to change.'],
  experiment:['Pregúntales qué creen que pasará. Prueben dos ideas.','Ask what they think will happen. Try two ideas.'],
  repeat:['Repitan la prueba. Registren la diferencia.','Repeat the test. Record the difference.'],
  defend:['Pide a cada equipo que señale el dato que le ayudó a decidir.','Ask each team which detail helped them decide.'],
  contrast:['¿Qué cambió? ¿Seguirían dando la misma respuesta?','What changed? Would you give the same answer now?'],
  apply:['Resuélvelo sin ayuda y explica la regla con otro ejemplo.','Solve it on your own and explain the rule with a new example.']
};

export const tileName=i=>'ABCD'[i];
export function measure(round,picks){
  let value=0,space=0;
  for(const i of picks){
    if(round.payments){
      space+=round.payments[i][0];value+=round.payments[i][1];
    }else if(round.values)value+=round.values[i];
  }
  return {space,value};
}

// Hay cuatro fichas. Enumerar los subconjuntos evita privilegiar una respuesta
// concreta cuando dos combinaciones llenan el mismo bloque o suman lo mismo.
function solutions(row){
  if(row.answer)return [Array.from(row.answer.replace('>',''),c=>'ABCD'.indexOf(c))];
  const fits=[];
  for(let mask=1;mask<16;mask++){
    const picks=[0,1,2,3].filter(i=>mask&(1<<i));
    const {space,value}=measure(row,picks);
    if(row.values){
      const [target,size]=Array.isArray(row.target)?row.target:[row.target];
      if(value===target&&(!size||size===picks.length))fits.push({picks,value});
    }else if(space<=row.capacity)fits.push({picks,value});
  }
  const best=Math.max(...fits.map(x=>x.value));
  return fits.filter(x=>x.value===best).map(x=>x.picks);
}
export function isSolved(round,picks){
  return round.solutions.some(seq=>seq.length===picks.length&&seq.every((v,i)=>
    round.type==='order'?picks[i]===v:picks.includes(v)));
}
// La instrucción cambia con la cantidad elegida. Solo comprobar o pedir una
// pista evalúa la elección del alumno.
function nextAction(r,picks,en){
  const n=picks.length,missing=r.count==null||!n?0:r.count-n;
  if(!n){
    if(r.type==='order')return en?'Tap the cards one at a time in the order you think is right.':'Toca las tarjetas una por una en el orden que creas correcto.';
    if(r.type==='block')return en?'Tap a payment to add it. Watch how much space it takes up.':'Toca un pago para añadirlo al bloque. Mira cuánto espacio ocupa.';
    if(r.price)return en?'Tap a group to pay with those coins. Tap it again to take it out.':'Toca un grupo para añadir sus monedas. Vuelve a tocarlo para quitarlo.';
    if(r.type==='total')return en?'Pick a card to add its value. Your sum appears above.':'Elige una tarjeta para sumar lo que vale. Arriba verás cuánto llevas.';
  }
  if(r.price){
    const sum=measure(r,picks).value;
    if(sum>r.target)return en?'Tap a selected group to take it out.':'Toca un grupo marcado para quitarlo.';
    if(sum<r.target)return en?'What could you add to pay the exact price?':'¿Cuánto más necesitas para pagar el precio justo?';
  }
  if(missing>0)return missing===1?(en?'Pick one more.':'Elige una más.'):(en?'Pick '+missing+' more.':'Elige '+missing+' más.');
  if(missing<0)return en?'Too many selected. Tap a card again to remove it.':'Elegiste demasiadas. Toca otra vez la que quieras quitar.';
  return en?'Press “Check” when you’re ready.':'Cuando termines, pulsa «Comprobar».';
}
function feedback(r,picks,en,clue){
  if(!picks.length)return clue;
  if(isSolved(r,picks))return en?'Press “Check” to see why this works.':'Pulsa «Comprobar» para ver la explicación.';
  const {value,space}=measure(r,picks);
  if(r.type==='block'){
    if(space>r.capacity)return en?'Over capacity. Remove a payment or trade it for a smaller one.':'Te pasaste del espacio. Retira un pago o cámbialo por otro más pequeño.';
    if(space<r.capacity)return en?'Space remains. Can you add another payment or try a different combination?':'Queda espacio. ¿Puedes añadir otro pago o probar una combinación distinta?';
    return en?'The block is full. Try swapping payments to earn more fees.':'El bloque se llenó. Prueba a cambiar algún pago para sumar más comisiones.';
  }
  if(r.type==='total'){
    const gap=r.target-value;
    if(!gap)return en?'The sum works. Check how many cards you need.':'La suma coincide. Revisa cuántas tarjetas se piden.';
    return (en?(gap>0?'Still missing ':'Over by '):gap>0?(gap===1?'Falta ':'Faltan '):(gap===-1?'Sobra ':'Sobran '))+amount(Math.abs(gap),r.unit,en)+
      (en?'. Try swapping a card.':'. Prueba a cambiar una tarjeta.');
  }
  if(r.type==='order'){
    const i=r.solutions[0].findIndex((v,n)=>picks[n]!==v);
    if(i===picks.length)return (en?'So far so good. ':'Vas bien. ')+nextAction(r,picks,en);
    return (en?'Check card number ':'Revisa la posición ')+(i+1)+'. '+clue;
  }
  const solution=r.solutions[0],extra=picks.find(i=>!solution.includes(i));
  if(extra!=null){
    const item=r.items[extra].replace(/^[«“]|[»”]$/g,'');
    if(r.purchase)return en?
      'The '+item.toLowerCase()+' is something you buy. Tap it again to remove it. What could Ana pay with?':
      'El '+item.toLowerCase()+' es algo que se compra. Tócalo otra vez para quitarlo. ¿Con qué paga Ana?';
    return (en?'Check “'+item+'”. ':'Revisa «'+item+'». ')+clue;
  }
  return (en?'Good start. ':'Vas bien. ')+nextAction(r,picks,en)+' '+clue;
}

export function exercisePage(lesson,field,key,lang,picks=[]){
  const n=exercises[field].indexOf(key),source=rounds[lesson.id][field][n];
  const [question,lead,result,clue]=source.copy.slice(4*lang,4*lang+4);
  const type=source.values?'total':source.payments?'block':source.answer.startsWith('>')?'order':'pick';
  const [target,size]=Array.isArray(source.target)?source.target:[source.target];
  const items=source.items?.[lang]||source.values?.map(String)||source.payments.map(([w,v])=>
    w+(lang?(w===1?' space':' spaces'):(w===1?' espacio':' espacios'))+' · '+v+(v===1?' sat':' sats'));
  const round={type,items,pictures:source.pictures,unit:source.unit,scale:source.scale,
    purchase:lesson.id==='bitcoin'&&key==='try',compareAmounts:lesson.id==='bitcoin'&&key==='connect',
    price:lesson.id==='bitcoin'&&key==='build',stationery:lesson.id==='bitcoin'&&key==='adjust',values:source.values,payments:source.payments,capacity:source.capacity,
    target,size,solutions:solutions(source),prior:n?exercises[field][0]:null};
  round.count=type==='pick'||type==='order'?round.solutions[0].length:size;
  const ask=nextAction(round,picks,lang),hint=feedback(round,picks,lang,clue);
  const solution=round.solutions.map(seq=>seq.map(tileName).join(type==='order'?' → ':' + ')).join(lang?' or ':' o ');
  const reflect=debrief[lesson.id][key]?.[lang];
  const guide=prompts[key][lang]+' '+(reflect?
    (lang?'Compare both attempts on the board. Ask a different person to answer the follow-up.':'Comparen los dos intentos en la pizarra. Pide a otra persona que responda la pregunta final.'):
    (lang?'Before checking, ask someone why they picked that card. Invite a classmate to explain it in their own words.':'Antes de comprobar, pregunta «¿Qué te ayudó a elegir esa tarjeta?». Invita a alguien más a explicarlo con sus palabras.'));
  return {key,question,lead,round,ask,guide,hint,plain:clue,result,solution,reflect,attempts:1,custom:true,options:[],correct:null,
    action:lang?'Check':'Comprobar',captions:items,deep:'',activity:field==='extend'?lesson.second:lesson.activity};
}
