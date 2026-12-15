// Tomar las mismas escenas y respuestas que la pizarra. Los archivos impresos
// se generan sin navegador, sin consultar la red y sin cambiar las lecciones.
import {evaluations} from '../../src/class-evaluation.js';
import {lessons,readings,phases} from '../../src/class-curriculum.js';
import {foundations} from '../../src/class-foundations.js';
import {classQR} from '../../src/class-qr.js';
import {lessonPlan,classPage} from '../../src/class-plan.js';

function content(lesson){
  const plan=lessonPlan(lesson.id,60);
  const activities=[0,1].map(lang=>plan.flatMap(({key,field,exercise,from,to},i)=>{
    if(!exercise)return [];
    const {question,lead,solution,round,reflect}=classPage({lesson,lang,minutes:60},{i,trial:0});
    const paper=lead.replace(/\bToca /g,'Marca ').replace(/\bTap /g,'Mark ');
    return [{key,field,from,to,question,lead:paper,solution,items:round.items,reflect}];
  }));
  const {start,example}=foundations[lesson.id];
  const script=scene=>scene.lead.map((s,i)=>s+' '+scene.guide[i]);
  const sheets=['es','en'].map(lang=>{
    const url='https://live-blocks.polarzero.dev/?demo=1&learn=work-'+lesson.id+'&lang='+lang;
    return {url,qr:classQR(url)};
  });
  return {...lesson,review:evaluations[lesson.id].versions,activities,sheets,
    try:activities.map(([a])=>a.lead+'  '+a.items.map((s,i)=>String.fromCharCode(65+i)+') '+s).join('  ·  ')),
    tryTitle:activities.map(([a])=>a.question),
    definition:script(start),example:script(example),exampleTitle:example.question};
}

const minutes=Object.fromEntries(phases(60).map(p=>[p.field,p.to-p.from]));
console.log(JSON.stringify({lessons:lessons.map(content),readings,minutes}));
