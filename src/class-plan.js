// La pizarra y el guion recorren la misma clase. Los identificadores de
// escena son estables aunque se quite o se añada el debate al cambiar de plan.
import {phases} from './class-curriculum.js';
import {foundationPage} from './class-foundations.js';
import {paths,workshopHeader,workshopPage,practiceLink} from './class-workshops.js';
import {cases} from './class-cases.js';
import {amount} from './class-figures.js';
import {teams} from './class-teams.js';
import {exercises,exercisePage} from './class-experiments.js';

export const headings={
  intro:['Desde cero','Start here'],concept:['Explicación','Explanation'],
  demonstrate:['Laboratorio','Lab'],pair:['En parejas','In pairs'],
  extend:['Experimento','Experiment'],discuss:['Debate','Discussion'],
  exit:['Cierre','Review']
};
export const pickOne=['Elige una de las dos respuestas.','Choose one of the two answers.'];

export function lessonPlan(id,minutes=60){
  const list=paths[id];
  // Seguimos el libro desde el precio hasta la primera confirmación. Respetamos los índices de los QR antiguos.
  const concepts=id==='bitcoin'?['denomination','node','duplicate','mining']:list;
  return phases(minutes).flatMap(({field,from,to})=>{
    const extra=exercises[field];
    const keys=field==='intro'?['start','example',...extra]:field==='concept'?[...concepts,...extra]:
      field==='exit'?[...extra,field]:[field,...extra];
    // El caso inicial de experimento y debate incluye una segunda ronda en equipo.
    const offsets=field==='extend'||field==='discuss'?[0,7,11,15]:field==='demonstrate'?[0,1,3,5]:null;
    const time=i=>from+(offsets?offsets[i]:Math.round((to-from)*i/keys.length));
    return keys.map((key,i)=>({field,key,from:time(i),to:time(i+1),exercise:extra.includes(key),
      index:field==='concept'&&list.includes(key)?list.indexOf(key):undefined}));
  });
}

export function classPage(work,s,depth=1){
  const {lesson,lang,minutes}=work,plan=lessonPlan(lesson.id,minutes);
  const {index,field,key,from,to,exercise}=plan[s.i];
  const meta={field,from,to,count:plan.length,phase:headings[field][lang]};
  if(index!=null){
    const page=workshopPage(work,{trial:0,...s,i:index},depth);
    if(key==='duplicate')page.activity='network';
    if(key==='pool'){
      page.question=lang?'Where is payment P waiting?':'¿Dónde espera el pago P?';
      page.lead=lang?'The loose squares are payments on the waiting list. This mined block was accepted. A candidate alone gives zero confirmations. Find the square marked P.':'Los cuadros sueltos son pagos en espera. Este bloque fue minado y aceptado. Un bloque candidato solo es una propuesta y da cero confirmaciones. Busca el cuadro con la letra P.';
    }
    return {...page,...meta,direct:['pool','funds','send','verify','relay','trail','evict','clash'].includes(key)};
  }
  const base={...workshopHeader(work),...meta};
  if(exercise){
    const page=exercisePage(lesson,field,key,lang,s.selection);
    return {...base,...page};
  }
  if(field==='concept'){
    const page=foundationPage(lesson.id,key,lang,depth);
    page.activity='network';
    if(key==='node'){
      page.attempts=2;
      if(s.trial===1){
        page.action=lang?'Check payment':'Revisar el pago';
        page.middle=lang?'The node received P. Is the signature valid? Has the money already been spent?':'El nodo recibió P. ¿La firma es válida? ¿Ya se gastó ese dinero?';
        page.captions=[...page.captions.slice(0,2),page.middle];
      }
    }
    return {...base,...page};
  }
  if(field==='intro'){
    const phase=key==='start'?meta.phase:(lang?'First example':'Primer ejemplo');
    return {...base,...foundationPage(lesson.id,key,lang,depth),phase};
  }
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
      ask:lists?(lang?'Tap to cross out each confirmed payment. Tap again to undo.':'Toca los pagos confirmados para tacharlos. Si te equivocas, vuelve a tocarlos.'):
        (lang?'Talk it over, then press “Compare results”.':'Comenten sus respuestas y pulsen «Comparar resultados».'),
      captions:[a[0],b[0],describe(a),describe(b)]};
  }
  const retry=lesson.id==='lightning'&&field==='pair'&&!!s.retry;
  const task=cases[lesson.id][retry?'retry':field][lang],end=field==='exit';
  const question=end?['Para terminar','One last question'][lang]:task.question;
  const lead=end?lesson.exit[lang]:task.lead;
  const result=end?lesson.answer[lang]:task.result;
  const balances=task.sats&&s.reveal?task.options.map((option,i)=>option+' = '+amount(task.sats[i],'sats',lang)):task.options;
  return {...base,...task,key,retry,question,lead,result,custom:true,challenge:true,attempts:1,middle:'',
    action:lang?'Reveal answer':'Ver respuesta',ask:pickOne[lang],deep:'',
    captions:['A','B',...balances],activity,followUp:second?(lang?'Team challenge':'Reto en equipo'):''};
}

export function classPracticeLink(origin,path,work,i,team=false,retry=false){
  const {lesson,minutes=60}=work;
  const slot=lessonPlan(lesson.id,minutes)[i];
  if(!Number.isInteger(i)||!slot||team&&(slot.exercise||!teams[lesson.id][slot.field]))return null;
  if(retry&&(team||lesson.id!=='lightning'||slot.key!=='pair'))return null;
  const url=practiceLink(origin,path,work,slot.index??0);
  // Un nombre estable permite insertar y reordenar escenas sin romper nuevos QR.
  return url?url.split('#')[0]+'#practice-'+minutes+'-'+slot.key+(team?'-team':retry?'-retry':''):null;
}

// Estas posiciones corresponden a la versión que usaba números en los QR.
// No deben cambiar cuando se reorganiza el guion de las clases actuales.
const legacyCases={
  30:['demonstrate','pair','exit'],
  45:['demonstrate','pair','extend','exit'],
  60:['demonstrate','pair','extend','discuss','exit']
};
export function practiceEntry(id,hash){
  const m=/^#practice-(?:(30|45|60)-)?([1-9]|[a-zA-Z]+)(-team|-retry)?$/.exec(hash);
  if(!m||!Object.hasOwn(paths,id))return null;
  const minutes=Number(m[1]||60),plan=lessonPlan(id,minutes);
  // El primer formato enlazaba solo a dibujos. El segundo añadía los casos.
  const legacy=m[1]?[...paths[id],...legacyCases[minutes]]:paths[id];
  const key=Number(m[2])?legacy[Number(m[2])-1]:m[1]&&m[2];
  const index=plan.findIndex(row=>row.key===key),slot=plan[index];
  if(!slot)return null;
  if(m[3]==='-retry')return id==='lightning'&&slot.key==='pair'?{index,minutes,retry:true}:null;
  if(m[3])return !slot.exercise&&teams[id][slot.field]?{index,minutes,team:true}:null;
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
    const round=s.scene.retry?'retry':!!s.scene.team;
    row.rounds.set(row.key,round);
    row.steps.set(row.key+'-'+s.teach+'-'+round,{trial:s.trial,reveal:s.reveal,crossed:s.crossed||[],selection:s.selection||[],answer});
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
      const key=plan[i].key,variant=round??row?.rounds.get(key)??false;
      return {i,team:variant===true,retry:variant==='retry',trial:0,reveal:false,crossed:[],selection:[],answer:'',...row?.steps.get(key+'-'+teach+'-'+variant)};
    },
    previous(id,key,teach){
      const saved=records.get(id)?.steps.get(key+'-'+teach+'-false');
      return saved?.reveal?saved.selection:[];
    },
    checked(id,key,teach){
      const row=records.get(id);
      return !!row?.steps.get(key+'-'+teach+'-'+row.rounds.get(key))?.reveal;
    },
    lastMode(id){return records.get(id)?.teach;},
    clear(id){records.delete(id);}
  };
}
