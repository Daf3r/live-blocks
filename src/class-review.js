import {objectCanvas} from './class-objects.js';
import {lessons} from './class-curriculum.js';
import {evaluations} from './class-evaluation.js';

// La situación y las preguntas permanecen visibles durante la corrección.
// No se recogen respuestas ni se modifica el avance de la pizarra.
export function openReview(el,dialog,id,lang){
  const t=(es,en)=>lang?en:es;
  const pop=el('dialog','cl-pop cl-review');
  pop.lang=lang?'en':'es';
  pop.setAttribute('aria-labelledby','cl-review-title');
  const title=el('h2'),topic=el('select'),list=el('ol'),story=el('p');
  const heading=el('div','cl-review-head',null,el('strong','',t('Evaluación libre','Open assessment')));
  const main=el('div','cl-review-body');
  const actions=el('div','cl-review-actions');
  const back=el('button','',t('Volver a clase','Back to class'));
  const reset=el('button','',t('Ocultar','Hide answers')),next=el('button');
  for(const b of [back,reset,next])b.type='button';
  title.id='cl-review-title';
  title.tabIndex=-1;
  back.onclick=()=>pop.close();
  topic.setAttribute('aria-label',t('Caso del taller','Workshop case'));
  for(const [i,lesson] of lessons.entries()){
    const opt=el('option','',String(i+1).padStart(2,'0')+' · '+lesson.title[lang]);
    opt.value=lesson.id;
    topic.append(opt);
  }
  topic.value=id;
  heading.append(back);
  const note=el('p','cl-review-instruction',t('Explica tus tres respuestas en voz alta o en papel antes de comparar.','Explain all three answers aloud or on paper before comparing.'));
  const banner=el('div','cl-review-story');
  main.append(topic,banner,note,list);
  actions.append(reset,next);
  pop.append(heading,main,actions);
  let revealed=0,steps;
  function update(){
    reset.hidden=!revealed;
    next.textContent=revealed===steps.length?t('Siguiente caso','Next case'):
      t('Ver explicación ','Reveal answer ')+(revealed+1)+' / '+steps.length;
  }
  function start(){
    const task=evaluations[topic.value],content=task.versions[lang];
    revealed=0;
    steps=content.steps;
    title.textContent=content.title;
    story.textContent=content.story;
    banner.replaceChildren(objectCanvas(task.art),title,story);
    list.replaceChildren(...steps.map(([question])=>el('li','',question)));
    main.scrollTop=0;
    update();
  }
  function restart(){start();title.focus({preventScroll:true});}
  reset.onclick=restart;
  topic.onchange=start;
  next.onclick=()=>{
    if(revealed===steps.length){
      topic.selectedIndex=(topic.selectedIndex+1)%lessons.length;
      restart();return;
    }
    const row=list.children[revealed];
    const answer=el('p','',steps[revealed][1]);
    answer.tabIndex=-1;
    row.append(answer);
    revealed++;
    update();
    answer.focus({preventScroll:true});
    row.scrollIntoView({block:'nearest'});
  };
  pop.addEventListener('close',()=>pop.remove(),{once:true});
  start();
  dialog.append(pop);
  pop.showModal();
}
