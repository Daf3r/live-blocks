// La pizarra y el guion recorren la misma clase. Los identificadores de
// escena son estables aunque se quite o se añada el debate al cambiar de plan.
import {phases} from './class-curriculum.js';
import {paths,workshopPage,practiceLink} from './class-workshops.js';
import {cases} from './class-cases.js';
import {teams} from './class-teams.js';

export const headings={
  intro:['Apertura','Opening'],concept:['Explicación','Explanation'],
  demonstrate:['Laboratorio','Lab'],pair:['En parejas','In pairs'],
  extend:['Experimento','Experiment'],discuss:['Debate','Discussion'],
  exit:['Cierre','Review']
};
const prompts={
  demonstrate:['Predice el resultado y ponlo a prueba en la actividad.','Make a prediction and test it in the activity.'],
  pair:['Comparen sus respuestas y expliquen cómo llegaron a ellas.','Compare your answers and explain how you got them.'],
  extend:['Cambia una condición y comprueba qué ocurre.','Change one condition and check what happens.'],
  discuss:['Elige una respuesta y defiéndela con una prueba.','Choose an answer and support it with evidence.'],
  exit:['Explica tu decisión con tus propias palabras.','Explain your decision in your own words.']
};

export function lessonPlan(id,minutes=60){
  const list=paths[id];
  return phases(minutes).flatMap(slot=>{
    const {field}=slot;
    if(field==='intro')return [{...slot,key:list[0],index:0}];
    if(field==='concept')return list.slice(1).map((key,n)=>({...slot,key,index:n+1}));
    return [{...slot,key:field}];
  });
}

export function classPage(work,s,depth=1){
  const {lesson,lang,minutes}=work,plan=lessonPlan(lesson.id,minutes);
  const {index,field,key,from,to}=plan[s.i];
  const page=workshopPage(work,{...s,i:index??0},depth);
  const base={...page,field,from,to,count:plan.length,phase:headings[field][lang]};
  if(index!=null)return {...base,direct:['pool','funds','send','verify','relay','trail','evict','clash'].includes(key)};
  const second=teams[lesson.id][field]?.[lang];
  const activity=field==='extend'?lesson.second:lesson.activity;
  if(s.team&&second){
    const [a,b]=second.columns,describe=c=>c.slice(1,s.reveal?3:2).join(' · ');
    const lists=lesson.id==='mempool'&&field==='discuss';
    let result=second.result;
    if(lists&&s.reveal&&s.crossed?.length){
      const exact=s.crossed.length===3&&['A7','A8','A9'].every(id=>s.crossed.includes(id));
      if(!exact)result=lang?
        'Check your marks. Only 7, 8 and 9 in A were confirmed. Each node now has six payments, but only five match. Compare 1 and 10.':
        'Revisa tus marcas. Solo se confirmaron 7, 8 y 9 en A. Quedan seis pagos en cada nodo y solo cinco coinciden. Compara el 1 y el 10.';
    }
    return {...base,...second,result,key,team:true,lists,custom:true,challenge:true,activity,attempts:1,middle:'',
      phase:lang?'Team challenge':'Reto en equipo',options:[],correct:null,deep:'',
      action:lang?'Compare results':'Comparar resultados',
      ask:lists?(lang?'Tap a payment to cross it out. Tap again to undo.':'Toca un pago para tacharlo. Vuelve a tocarlo para deshacer.'):
        (lang?'Work through both sides. Explain your reasoning before comparing.':'Resuelvan ambos lados. Expliquen el razonamiento antes de comparar.'),
      captions:[a[0],b[0],describe(a),describe(b)]};
  }
  const task=cases[lesson.id][field][lang],end=field==='exit';
  const question=end?['¿Cómo lo explicarías?','How would you explain it?'][lang]:task.question;
  const lead=end?lesson.exit[lang]:task.lead;
  const result=end?lesson.answer[lang]:task.result;
  return {...base,...task,key,question,lead,result,custom:true,challenge:true,attempts:1,middle:'',
    action:lang?'Reveal answer':'Ver respuesta',ask:prompts[field][lang],deep:'',
    captions:['A','B',...task.options],activity,followUp:second?(lang?'Team challenge':'Reto en equipo'):''};
}

export function classPracticeLink(origin,path,work,i,team=false){
  const {lesson,minutes=60}=work;
  const slot=lessonPlan(lesson.id,minutes)[i];
  if(!Number.isInteger(i)||!slot||team&&!teams[lesson.id][slot.field])return null;
  const url=practiceLink(origin,path,work,slot.index??0);
  // Los enlaces de las 30 escenas ya impresas mantienen su numeración.
  return url?url.split('#')[0]+'#practice-'+minutes+'-'+(i+1)+(team?'-team':''):null;
}

export function practiceEntry(id,hash){
  const m=/^#practice-(?:(30|45|60)-)?([1-9])(-team)?$/.exec(hash);
  if(!m||!Object.hasOwn(paths,id))return null;
  const minutes=Number(m[1]||60),index=Number(m[2])-1;
  const slot=(m[1]?lessonPlan(id,minutes):paths[id])[index];
  if(!slot)return null;
  if(m[3])return teams[id][slot.field]?{index,minutes,team:true}:null;
  return {index,minutes};
}

// Una posición por taller y un intento por modo y escena, sin guardar datos
// de la red, de la sala o del lienzo. Se descartan al cerrar Aprender.
export function classProgress(){
  const records=new Map();
  function save(s,answer){
    if(!s.work)return;
    const id=s.work.lesson.id;
    const row=records.get(id)||{steps:new Map(),rounds:new Map()};
    row.key=s.scene.key;
    row.teach=s.teach;
    const team=!!s.scene.team;
    row.rounds.set(row.key,team);
    row.steps.set(row.key+'-'+s.teach+'-'+team,{trial:s.trial,reveal:s.reveal,crossed:s.crossed||[],answer});
    records.set(id,row);
  }
  function locate(row,plan){
    const i=plan.findIndex(x=>x.key===row?.key);
    return i<0&&row?plan.findIndex(x=>x.field==='exit'):Math.max(0,i);
  }
  return {save,
    position(id,minutes){
      const row=records.get(id);
      if(!row)return null;
      const plan=lessonPlan(id,minutes);
      return (locate(row,plan)+1)+' / '+plan.length;
    },
    restore(work,teach,step,round){
      const id=work.lesson.id,plan=lessonPlan(id,work.minutes),row=records.get(id);
      const i=step??locate(row,plan);
      const key=plan[i].key,team=round??row?.rounds.get(key)??false;
      return {i,team,trial:0,reveal:false,crossed:[],answer:'',...row?.steps.get(key+'-'+teach+'-'+team)};
    },
    checked(id,key,teach){
      const row=records.get(id);
      return !!row?.steps.get(key+'-'+teach+'-'+row.rounds.get(key))?.reveal;
    },
    lastMode(id){return records.get(id)?.teach;},
    clear(id){records.delete(id);}
  };
}
