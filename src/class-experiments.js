import {rounds,debrief} from './class-rounds.js';

// Los nombres también se usan en los enlaces de práctica. No dependen del número de diapositiva.
export const exercises={
  intro:['try'],concept:['connect'],demonstrate:['build','adjust'],pair:['partners','swap'],
  extend:['experiment','repeat'],discuss:['defend','contrast'],exit:['apply']
};
const prompts={
  try:['Prueba con las fichas. Explica una elección.','Try the tiles. Explain one choice.'],
  connect:['Explica qué relación hay entre las fichas.','Explain how the tiles are related.'],
  build:['Haz una predicción. Ponla a prueba con las fichas.','Make a prediction. Test it with the tiles.'],
  adjust:['Cambia una condición. ¿Sirve la solución anterior?','Change one condition. Does the previous solution still work?'],
  partners:['Una persona propone y la otra comprueba.','One partner proposes and the other checks.'],
  swap:['Cambien de papel. Justifiquen qué debe cambiar.','Swap roles. Explain what needs to change.'],
  experiment:['Anoten una hipótesis y prueben dos estrategias.','Write a hypothesis and test two strategies.'],
  repeat:['Repitan la prueba. Registren la diferencia.','Repeat the test. Record the difference.'],
  defend:['Cada equipo debe defender su propuesta con evidencia.','Each team must defend its proposal with evidence.'],
  contrast:['Busquen un contraejemplo y revisen su conclusión.','Find a counterexample and revisit your conclusion.'],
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
function feedback(r,picks,en){
  if(!picks.length)return r.type==='order'?
    (en?'Start with the first step. Then pick the one that follows.':'Elige primero el paso inicial y después el que le sigue.'):
    (en?'Select a tile to test your idea. Tap it again to remove it.':'Elige una ficha para probar tu idea. Tócala de nuevo para quitarla.');
  if(isSolved(r,picks))return en?'Explain your choice, then check it.':'Explica tu elección y comprueba la respuesta.';
  const {value,space}=measure(r,picks);
  if(r.type==='block'){
    if(space>r.capacity)return en?'Over capacity. Remove a payment or trade it for a smaller one.':'Te pasaste del espacio. Retira un pago o cámbialo por otro más pequeño.';
    if(space<r.capacity)return en?'Space remains. Can you add another payment or try a different combination?':'Queda espacio. ¿Puedes añadir otro pago o probar una combinación distinta?';
    return en?'The block is full. Try swapping payments to earn more fees.':'El bloque se llenó. Prueba a cambiar algún pago para sumar más comisiones.';
  }
  if(r.type==='total'){
    const gap=r.target-value;
    if(!gap)return en?'The sum works. Check the number of tokens requested.':'La suma coincide. Revisa cuántas fichas se piden.';
    return (en?(gap>0?'Still missing ':'Over by '):(gap>0?'Faltan ':'Sobran '))+Math.abs(gap)+
      (en?'. Try swapping a token.':'. Prueba a cambiar una ficha.');
  }
  if(r.type==='order'){
    const i=r.solutions[0].findIndex((v,n)=>picks[n]!==v);
    return (en?'Check position ':'Revisa la posición ')+(i+1)+(en?'. Tap a tile again to remove it.':'. Vuelve a tocar una ficha para quitarla.');
  }
  const solution=r.solutions[0],extra=picks.find(i=>!solution.includes(i));
  if(extra!=null)return (en?'Look at tile ':'Revisa la ficha ')+tileName(extra)+(en?'. Does it meet every condition?':'. ¿Cumple todas las condiciones?');
  return en?'Another tile also fits. Read the conditions again.':'Hay otra ficha que también cumple. Revisa las condiciones.';
}

export function exercisePage(lesson,field,key,lang,picks=[]){
  const n=exercises[field].indexOf(key),source=rounds[lesson.id][field][n];
  const [question,lead,result]=source.copy.slice(3*lang,3*lang+3);
  const type=source.values?'total':source.payments?'block':source.answer.startsWith('>')?'order':'pick';
  const [target,size]=Array.isArray(source.target)?source.target:[source.target];
  const items=source.items?.[lang]||source.values?.map(String)||source.payments.map(([w,v])=>
    w+(lang?(w===1?' space':' spaces'):(w===1?' espacio':' espacios'))+' · '+v+(v===1?' sat':' sats'));
  const round={type,items,values:source.values,payments:source.payments,capacity:source.capacity,
    target,size,solutions:solutions(source),prior:n?exercises[field][0]:null};
  const ask=prompts[key][lang],hint=feedback(round,picks,lang);
  const solution=round.solutions.map(seq=>seq.map(tileName).join(type==='order'?' → ':' + ')).join(lang?' or ':' o ');
  const reflect=debrief[lesson.id][key]?.[lang];
  const guide=ask+' '+(reflect?
    (lang?'Compare both attempts on the board. Ask a different person to answer the follow-up.':'Comparen los dos intentos en la pizarra. Pide a otra persona que responda la pregunta final.'):
    (lang?'Before checking, ask for the reason behind one tile and let another person challenge it.':'Antes de comprobar, pide que justifiquen una ficha y deja que otra persona cuestione esa decisión.'));
  return {key,question,lead,round,ask,guide,hint,result,solution,reflect,attempts:1,custom:true,options:[],correct:null,
    action:lang?'Check':'Comprobar',captions:items,deep:'',activity:field==='extend'?lesson.second:lesson.activity};
}
