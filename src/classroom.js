// Aula. Modal opaco y cargado bajo demanda. La red sigue funcionando detrás
// de la pizarra. Ninguna anotación ni selección se guarda en el navegador.
import { T, getLang } from './i18n.js';
import { nf, fmtHM, trim0, fix } from './format.js';
import { icon } from './icons.js';
import { createBoard } from './class-board.js';
import { word as t } from './class-text.js';
import { storyView, storyWord } from './class-journey.js';
import { classLink, topics, course, chapters, firstStep, journeySteps, topicFor, tasks, slot, snapshot, resultOf, examplePair, packResult, offers, traffic } from './class-model.js';
import { classPage, classPracticeLink, practiceEntry, classProgress, pickOne } from './class-plan.js';
import { isSolved } from './class-experiments.js';
import { createStudio } from './class-studio.js';
import { lessons } from './class-curriculum.js';
import { activities } from './class-activities.js';
import { label as l } from './class-library.js';
import { itinerary,lengths } from './class-exercises.js';
import { classQR } from './class-qr.js';

export function loadStyles() {
  if (document.getElementById('classroom-style'))return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const link=document.createElement('link');
    link.id='classroom-style';link.rel='stylesheet';link.href=new URL('../classroom.css',import.meta.url).href;
    link.onload=resolve;link.onerror=e=>{link.remove();reject(e);};
    document.head.append(link);
  });
}
const ids=['A','B','C'];
const titleFor=k=>k[0].toUpperCase()+k.slice(1);
const rate=v=>v==null?'—':trim0(fix(v,2))+' sat/vB';
const size=v=>v==null?'—':nf.format(v)+' vB';
const age=v=>v==null?t('unknown'):v<60?v+' s':v<3600?Math.floor(v/60)+' min':Math.floor(v/3600)+' h';
const say=k=>ids.includes(k)?k:t(k);
function buttons(el) {
  return (id,text,run,symbol,short=false)=>{
    const b=el('button',short?'cl-icon':'',null,symbol&&icon(symbol,18),el('span','',text));
    b.type='button';b.id='cl-'+id;b.onclick=run;
    if(short||symbol){b.title=text;b.setAttribute('aria-label',text);}
    return b;
  };
}
const change=(b,text)=>{b.querySelector('span').textContent=text;if(b.hasAttribute('aria-label')){b.title=text;b.setAttribute('aria-label',text);}};
const pressed=(button,on)=>button.setAttribute('aria-pressed',String(on));

let lastClass=null;
export async function open({el,lesson,read,demo,reduce}) {
  const special=lessons.some(d=>lesson==='work-'+d.id)||['center','guide','workshop','units','channel','safe','network','timeline','assessment','packs','classify','lab','boost','join'].includes(lesson);
  const entry=special?lesson:null;
  if(special)lesson=entry==='join'?'intro':'class';
  let depth=Number(/^#level-([012])$/.exec(location.hash)?.[1]??1);
  const join=entry==='join'&&demo?/^#class-([0-9a-f]{32})$/.exec(location.hash)?.[1]:null;
  const linkedWorkshop=demo&&entry?.startsWith('work-')?entry.slice(5):null;
  let startPractice=linkedWorkshop?practiceEntry(linkedWorkshop,location.hash):null;
  let pending=entry==='center'?lastClass:null;
  const records=classProgress();
  if(join||startPractice||/^#level-[012]$/.test(location.hash))history.replaceState(history.state,'',location.pathname+location.search);
  const s={topic:topicFor(lesson),teach:lesson==='class'||topicFor(lesson)==='live',trial:0,i:Math.max(0,firstStep(lesson)),reveal:false,numbers:depth===2,
    marked:[],frame:null,held:false,zoom:false,layer:'fee',spot:'',tool:'point',picks:[],level:1,rate:2};
  let stale=false,answer='',busy=false,news=null,arrived=false,asked=false,previous=false;
  let item=null, drawing=false, minutes=60, checkingUntil=0;
  const saved=new Map();
  let activePanel=null;
  const button=buttons(el);
  const dialog=el('dialog');dialog.id='classroom';dialog.setAttribute('aria-label',T`Aprender`);
  dialog.onkeydown=e=>e.stopPropagation();
  const root=el('div','cl-root');
  const demoLabel=el('b','cl-state');
  const wordmark=el('img','signature');wordmark.src='brand/firma-oscuro.svg';wordmark.alt='Live·Blocks';
  const brand=el('div','cl-brand',null,wordmark);
  const select=button('topic',t('library'),()=>s.work?studio.toggle():showContents(),'book');
  const options=button('options',t('options'),showOptions,'settings');
  for(const b of [select,options])b.setAttribute('aria-haspopup','dialog');
  const exp=button('teach',t('teach'),()=>role(true),'board');
  const play=button('practice',t('practice'),()=>role(false),'hand');
  const modes=el('div','cl-modes',null,exp,play);
  const plan=button('plan',t('plan'),showPlan,'clock');
  const duration=n=>n>=240?n/60+' h':n+' min';
  const period=()=>itinerary(minutes).find(v=>v.name===course[s.i]?.unit.id);
  const labelPhase=key=>['network','timeline','classify','fees','explore'].includes(key)?l(key):labName(key);
  const shortStep=()=>{
    if(minutes>=60||s.topic!=='intro')return null;
    const plan=itinerary(minutes),index=plan.findIndex(v=>v.name===course[s.i].unit.id);
    if(index<0||course[s.i].index!==course[s.i].unit.steps.length-1)return null;
    return plan[index+1]?firstStep(plan[index+1].name):-1;
  };
  function updatePlan(){
    plan.querySelector('span').textContent=t('plan')+' · '+duration(minutes);
    plan.title=t('plan')+' · '+duration(minutes);
    plan.setAttribute('aria-label',plan.title);
  }
  updatePlan();
  const share=button('share',t('share'),showCode,'qr');
  const big=button('large',t('enlarge'),()=>pressed(big,dialog.classList.toggle('cl-large')),'ruler');
  dialog.classList.toggle('cl-large',document.body.classList.contains('large-type'));
  pressed(big,dialog.classList.contains('cl-large'));
  const full=button('full',t('project'),async()=>{
    try{
      if(document.fullscreenElement===document.documentElement&&previous){await document.exitFullscreen();previous=false;}
      else if(!document.fullscreenElement){await document.documentElement.requestFullscreen();previous=true;}
    }catch{full.hidden=true;}
  },'expand');
  full.hidden=!document.fullscreenEnabled||!!document.fullscreenElement;
  const onFull=()=>change(full,document.fullscreenElement?t('regular'):t('project'));
  const exit=button('close',T`Cerrar`,()=>dialog.close(),'cross',true);
  const head=el('div','cl-head',null,brand,select,modes,el('div','cl-window',null,options,exit));
  const progress=el('span','cl-progress'),question=el('h2','cl-question');
  question.id='cl-title';question.setAttribute('aria-live','polite');
  const numbers=button('digits',t('data'),()=>{s.numbers=!s.numbers;paintUI();},'ruler');
  const lead=el('p','cl-lead');lead.id='cl-lead';
  question.setAttribute('aria-describedby',lead.id);
  const top=el('div','cl-top',null,el('div','cl-line',null,demoLabel,progress,numbers),question,lead);
  const left=el('b'),right=el('b'),caption=el('div','cl-captions',null,left,right);
  const pic=el('canvas'),ink=el('canvas');
  pic.setAttribute('role','img');ink.setAttribute('aria-hidden','true');
  const surface=el('div','cl-surface',null,pic,el('span','cl-dir',null,icon('go',22)),ink);
  const readout=el('div','cl-readout'),empty=el('div','cl-empty');
  const legend=el('div','cl-legend');
  const image=el('div','cl-image',null,caption,surface,empty);
  const area=el('div','cl-area',null,image);
  const chips=ids.map((id,index)=>button('pick-'+id,id,()=>pick(id,index)));
  const row=el('div','cl-chips',null,...chips);
  const layers=button('layer',t('age'),()=>{s.layer=s.layer==='fee'?'age':'fee';paintUI();},'layers');
  const hold=button('hold',t('freeze'),()=>{
    if(!s.teach){resetStep();resume();}
    else if(s.held)resume();
    else fixFrame();
    paintUI();
  },'pause');
  const pair=button('pair',t('selectPair'),()=>{if(fixFrame()){s.marked=examplePair(s.frame)||[];s.zoom=false;s.tool='point';paintUI();}},'compare');
  const plus=button('zoom',t('zoom'),()=>{s.zoom=!s.zoom;paintUI();},'search',true);
  const another=button('other',t('choose'),()=>{
    if(!fixFrame())return;
    const pieces=s.frame.pieces,index=pieces.indexOf(s.marked.at(-1));
    mark(index<0?pieces.reduce((p,q)=>p.s>=q.s?p:q):pieces[(index+1)%pieces.length]);
  },'locate');
  const evidence=button('result',t('blockEvent'),()=>{asked=!asked;paintUI();},'report');
  const predict=button('predict',l('predict'),()=>{
    if(!fixFrame())return;
    const picks=extras.predict(s.frame,()=>({news,arrived}),s.teach?null:s.marked);
    if(picks&&s.teach){s.marked=picks;paintUI();}
  },'quiz');
  const liveTools=el('div','cl-live',null,hold,another,pair,plus,layers,predict,evidence);
  const drawTools=['point','laser','pen','high'].map((key,index)=>button(key,t(['point','laser','draw','high'][index]),()=>{
    s.tool=key;s.spot='';paintUI();
  },key));
  const undo=button('undo',t('undo'),null,'undo',true);
  const clear=button('clear',t('clear'),()=>board.clear(),'eraser',true);
  const tools=el('div','cl-pen',null,...drawTools,undo,clear);
  tools.setAttribute('role','group');tools.setAttribute('aria-label',t('tools'));
  const more=button('why',t('teaching'),showHelp,'quiz');
  more.setAttribute('aria-haspopup','dialog');
  const draw=button('tools',t('inkTools'),()=>{
    drawing=!drawing;
    s.tool=drawing?'pen':'point';
    paintUI();
  },'pen');
  tools.id='cl-pens';draw.setAttribute('aria-controls',tools.id);
  const status=el('div','cl-feedback');status.setAttribute('role','status');status.setAttribute('aria-atomic','true');
  const back=button('prev',t('prev'),()=>{if(s.work)return s.team?goStep(s.i,false,false):goStep(s.i-1);s.i--;resetStep();paintUI(true);focusAction();},'prev');
  const rewind=button('rewind',t('rewind'),()=>{resetStep();paintUI();focusAction();},'replay',true);
  status.id='cl-feedback';
  const choice=ids.map((_,i)=>button('answer-'+i,'',()=>respond(i)));
  for(const b of choice)b.setAttribute('aria-describedby',status.id);
  const next=button('next',t('reveal'),advance,'go');
  const actions=el('div','cl-actions',null,back,rewind,...choice,next);
  const foot=el('div','cl-bottom',null,status,actions);
  // El taller recomendado es opcional. Al volver se recuperan la escena y los trazos.
  let inLab=false;
  const labName=name=>t(name==='live'&&demo?'demo':name);
  const lab=button('lab',t('activities'),()=>{
    if(inLab==='workshop')return extras.teacher.toBoard();
    if(inLab)switchTo('intro');
    else {
      const name=period()?.lab;
      if(!topics.includes(name)){extras.launch(name);return;}
      switchTo(name,undefined,true);
    }
    focusAction();
  },'book');
  const challenge=button('challenge',t('caseBtn'),()=>extras.challenge(course[s.i].n),'quiz');
  challenge.setAttribute('aria-haspopup','dialog');
  const explore=button('explore',l('explore'),()=>extras.lesson(course[s.i].n),'layers');
  const support=el('div','cl-support',null,draw,more,explore,challenge,lab);
  const tray=el('div','cl-tray',null,liveTools,support,tools);
  const tap=el('div','cl-meta',null,legend,readout,row);
  function slider(key,max,min,name){
    const range=el('input');range.id='cl-'+key;range.type='range';range.min=min;range.max=max;
    const value=el('b');
    range.oninput=()=>{s[key]=+range.value;s.reveal=false;answer='';paintUI(true);};
    const root=el('label','cl-range',null,el('span','',t(name)),range,value);
    return {root,refresh(){range.value=s[key];value.textContent=key==='level'?(s.level===0?t('quieter'):s.level===3?t('busy'):s.level+'/3'):s.rate+' sat/vB';range.setAttribute('aria-valuetext',value.textContent);}};
  }
  const congestion=slider('level',3,0,'demand'),fee=slider('rate',9,1,'priceA');
  const ranges=el('div','cl-ranges',null,congestion.root,fee.root);
  root.append(head,top,area,tap,ranges,tray,foot);dialog.append(root);
  const extras=activities({el,button,dialog,panel,qr:qrControls,
    openTopic:key=>{activePanel?.close();switchTo(key,undefined,s.work?'workshop':s.topic==='intro');},
    level:()=>depth,setLevel:n=>{depth=n;s.numbers=n===2;paintUI();},
    role,demo,plan:showPlan,
    board:name=>{activePanel?.close();switchTo('intro',firstStep(name));focusAction();},
    workshops:{
      open(work,guide,restore){
        activePanel?.close();studio.closeMobile();
        // Si volvemos de una actividad del paso actual, switchTo aún no
        // ha guardado el último cambio entre Explicar y Practicar.
        const sameLesson=s.work?.lesson.id===work.lesson.id;
        const last=restore&&!sameLesson?records.lastMode(work.lesson.id):undefined;
        const mode=startPractice?false:pending?.teach??last??s.teach;
        switchTo('workshop',startPractice?.index??pending?.index,false,work,mode);
        pending=startPractice=null;
        if(guide&&s.teach)studio.showGuide();
        else focusAction();
      },
      position(id,minutes){
        records.save(s,answer);
        return records.position(id,minutes);
      }
    },
    printCase:showChallenge,register:b=>head.insertBefore(b,modes),teach:()=>s.teach});
  const levelButton=button('track','',()=>extras.levels(),'layers');
  const laboratory=button('lab-menu',l('lab'),extras.hub,'board');
  const home=button('center',l('home'),extras.center,'book',true);
  head.insertBefore(home,select);
  head.insertBefore(levelButton,modes);head.insertBefore(laboratory,modes);
  const studio=createStudio({el,button,dialog,root,head,top,area,select,exit,more,draw,progress,marker:demoLabel,
    tray,status,foot,actions,rewind,back,next,choice,s,extras,records,jump:goStep,changeDuration,
    retryRoute(){
      records.save(s,answer);resetStep();s.retry=true;paintUI(true);
      root.querySelector('#cl-title').scrollIntoView({block:'nearest'});
      focusAction();
    },
    toggleTile(index){
      if(!s.scene?.round||s.reveal||s.tool!=='point')return;
      const remove=s.selection.includes(index);
      s.selection=remove?s.selection.filter(i=>i!==index):s.scene.round.count===1?[index]:[...s.selection,index];
      answer='';paintUI();
    },
    togglePayment(id){
      s.crossed=s.crossed.includes(id)?s.crossed.filter(v=>v!==id):[...s.crossed,id];
      paintUI();
    },
    reset(){
      records.clear(s.work.lesson.id);
      board.clear();resetStep();s.i=0;s.team=false;studio.closeMobile();paintUI();focusAction();
    },
    showHint(){answer=answer==='hint'?'':'hint';paintUI();}
  });
  // Otro QR del mismo taller puede cambiar solo el fragmento sin recargar la pestaña.
  function followPractice(){
    const target=practiceEntry(linkedWorkshop,location.hash);
    if(!target||!dialog.open)return;
    history.replaceState(history.state,'',location.pathname+location.search);
    for(const popup of dialog.querySelectorAll('dialog[open]'))popup.close();
    startPractice=target;
    extras.teacher.configure(target.minutes,getLang()==='en'?1:0);
    extras.teacher.workshop(linkedWorkshop);
  }
  document.body.append(dialog);
  let board;
  try{
    dialog.showModal();
    board=createBoard({surface,canvas:pic,ink,s,act:onPiece,undo,freeze:fixFrame,reduce:()=>reduce.matches||document.documentElement.classList.contains('eco')});
    document.addEventListener('fullscreenchange',onFull);
    if(linkedWorkshop)window.addEventListener('hashchange',followPractice);
    if(s.topic==='live')tick();
    paintUI();
    if(pending)extras.teacher.configure(pending.minutes,pending.lang);
    if(startPractice)extras.teacher.configure(startPractice.minutes);
    if(entry==='join')extras.invite(null,join||'');
    else if(entry==='center')extras.teacher.workshop(pending?.id);
    else if(entry)extras.launch(entry==='boost'?'fees':entry);
    const interval=setInterval(tick,1150);
    try { await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true})); }
    finally { clearInterval(interval); }
  } finally {
    if(s.work)lastClass={id:s.work.lesson.id,minutes:s.work.minutes,index:s.i,team:s.team,retry:s.retry,teach:s.teach,lang:s.work.lang};
    document.removeEventListener('fullscreenchange',onFull);
    window.removeEventListener('hashchange',followPractice);
    activePanel?.close();board?.stop();
    if(previous&&document.fullscreenElement===document.documentElement)await document.exitFullscreen().catch(()=>{});
    dialog.remove();
  }

  function lessonTask() {
    if(s.topic!=='live')return tasks[s.topic]?.[s.i]||null;
    if(s.teach||s.marked.length!==2)return null;
    const by=s.i?'rate':'size';
    return [s.i?'costlier':'larger',['A','B'],s.marked[0][by]>s.marked[1][by]?0:1,
      s.i?'rateWhy':'largerWhy',s.i?'again':'compare'];
  }
  function resetStep(){
    answer='';s.reveal=false;s.retry=false;s.trial=0;s.spot='';s.tool='point';s.crossed=[];s.selection=[];drawing=false;
  }
  function fresh(){
    s.i=0;resetStep();s.picks=[];s.level=1;s.rate=2;
  }
  function loadStep(step,team){
    const {answer:feedback,...state}=records.restore(s.work,s.teach,step,team);
    Object.assign(s,state);answer=feedback;
  }
  function goStep(i,keepGuide=false,team){
    if(!keepGuide)studio.beforeStep();
    records.save(s,answer);
    resetStep();loadStep(i,team);paintUI();
    if(!keepGuide)focusAction();
  }
  function changeDuration(n){
    records.save(s,answer);
    s.work.minutes=n;extras.teacher.configure(n,s.work.lang);
    resetStep();loadStep();paintUI();
  }
  function role(teach){
    if(s.teach===teach)return;
    if(s.work){
      studio.closeMobile();records.save(s,answer);
      s.teach=teach;resetStep();loadStep(s.i);paintUI();return;
    }
    s.teach=teach;resetStep();
    if(s.topic==='live'){
      s.i=0;
      if(!teach)makePair();
    }
    paintUI();
  }
  function switchTo(topic,step,fromUnit=false,work=null,mode=s.teach){
    inLab=fromUnit;
    const {i,picks,rate,level,reveal,teach,trial}=s;
    if(s.work)records.save(s,answer);
    else saved.set(s.topic,{i,picks,rate,level,reveal,teach,trial});
    s.work=work;s.team=false;
    s.topic=work?'workshop':topicFor(topic);
    fresh();
    if(work){
      s.teach=mode;
      if(startPractice){
        // Un enlace comparte el enunciado. Solo se reinicia este intento.
        s.i=startPractice.index;s.retry=!!startPractice.retry;s.team=!!startPractice.team;
      }else loadStep(step,pending?.retry?'retry':pending?.team);
      dialog.scrollTop=0;paintUI();return;
    }
    const prior=saved.get(s.topic);
    if(prior){
      Object.assign(s,prior,{teach});
      if(prior.teach!==teach)resetStep();
    }
    if(step!=null){s.i=step;resetStep();}
    dialog.scrollTop=0;
    if(s.topic==='live'){
      tick();
      if(!s.teach)makePair();
    }
    paintUI();
  }
  function fixFrame(){
    if(s.topic!=='live'||s.held)return true;
    if(!s.frame||stale)return false;
    s.held=true;paintUI();return true;
  }
  function resume(){
    extras.resetPrediction();s.held=false;s.marked=[];s.zoom=false;s.tool='point';s.frame=null;
    news=null;arrived=asked=false;checkingUntil=0;board.clear();tick();
  }
  function makePair(){
    s.zoom=false;
    if(!s.frame||!fixFrame())return;
    if(s.i)s.layer='fee';
    s.marked=examplePair(s.frame,s.i?'rate':'size')||[];
    if(!s.marked.length&&s.i){s.i=0;s.marked=examplePair(s.frame)||[];}
  }
  function tick(){
    if(document.hidden||(!s.held&&(busy||s.topic!=='live')))return;
    const data=read();
    stale=data.stale;
    if(!s.held){
      s.frame=snapshot(data);
      if(s.frame&&!s.teach)makePair();
      paintUI();return;
    }
    const seen=data.tip?.height>s.frame.height;
    const invalid=news&&(!data.tip||data.tip.height===news.height&&data.tip.id!==news.hash||data.tip.height<news.height||data.source!==s.frame.source);
    if(invalid)news=null;
    const result=seen&&!news&&resultOf(s.frame,data);
    // La cabecera puede llegar antes de la lista completa de transacciones.
    if(seen&&!arrived&&!s.frame.partial)checkingUntil=performance.now()+6000;
    const overdue=checkingUntil&&performance.now()>=checkingUntil;
    if(result||overdue||!seen||invalid)checkingUntil=0;
    if(result||seen!==arrived||invalid||overdue){
      arrived=seen;
      if(result)news=result;
      if(s.topic==='live')paintUI();
    }
  }
  function mark(p) {
    s.marked=s.marked.includes(p)?s.marked.filter(o=>o!==p):[...s.marked.slice(-1),p];
    s.tool='point';s.zoom=false;paintUI();
  }
  // Solo se elige sobre el lienzo si los dos dibujos corresponden a las dos respuestas.
  function canPickSide(page){
    return page.challenge||['pool','receive','reuse'].includes(page.key)||
      ['purchase','price','wallet','access','scam','waiting','nodeCheck','mineCheck','nodes','limits','space','build','first'].includes(page.diagram);
  }
  function onPiece(p) {
    if(s.topic==='intro'||s.work){
      if(s.scene?.team||s.scene?.round)return;
      if(!s.teach&&(s.scene?.custom||s.scene?.direct)){
        // En la escena del minero el bloque central no es ninguna de las respuestas.
        const [leftEdge,rightEdge]=s.scene.diagram==='mineCheck'?[83,141]:[100,126];
        if(canPickSide(s.scene)&&(p.x<=leftEdge||p.x>=rightEdge))respond(p.x<=leftEdge?0:1);
        return;
      }
      if(p.missed&&!s.trial){answer='wrongSide';paintUI();return;}
      if(s.trial<(s.scene?.attempts??journeySteps(s.i)))advance();
      return;
    }
    if(s.topic==='live'){
      if(s.teach){if(fixFrame())mark(p);}
      else if(s.marked.includes(p))respond(s.marked.indexOf(p));
    } else if(ids.includes(p.id)&&s.topic!=='traffic')pick(p.id,ids.indexOf(p.id));
  }
  function pick(id,index){
    if(s.topic==='build'){
      const picks=s.picks.includes(id)?s.picks.filter(k=>k!==id):[...s.picks,id];
      answer=packResult(picks)?'':'full';s.reveal=false;
      if(!answer)s.picks=picks;
      paintUI(true);return;
    }
    if(!s.teach&&!s.reveal&&item?.[1].includes(id)){respond(index);return;}
    if(s.topic==='live')return;
    else s.spot=s.spot===id?'':id;
    s.tool='point';paintUI();
  }
  function respond(index) {
    if(!item||s.reveal)return;
    if(index!==item[2]){
      answer='try';paintUI();
      if(s.work&&!actions.contains(document.activeElement))choice[index].focus({preventScroll:true});
      keepVisible();return;
    }
    if(s.scene)s.trial=s.scene.attempts;
    s.reveal=true;answer='success';s.spot='';paintUI(true);
    focusAction();
  }
  // El texto grande o una pista nueva pueden desplazar la respuesta fuera de la pantalla.
  function keepVisible(){
    const active=document.activeElement;
    if(actions.contains(active))active.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function focusAction(){
    const target=s.scene?.round&&!s.reveal?root.querySelector('.cl-exercise'):
      s.scene?.lists&&!s.reveal?root.querySelector('.cl-lists button'):next.hidden?choice.find(b=>!b.hidden):next;
    (target||select).focus({preventScroll:true});
    keepVisible();
  }
  function advance(){
    if(s.scene?.round&&!s.reveal){
      const {round}=s.scene;
      if(s.teach&&!s.selection.length)s.selection=round.solutions[0].slice();
      if(!isSolved(round,s.selection)){
        answer='try';paintUI();focusAction();return;
      }
      s.trial=1;s.reveal=true;s.tool='point';drawing=false;answer='';paintUI(true);focusAction();return;
    }
    if(s.topic==='intro'||s.work){
      const attempts=s.scene?.attempts??journeySteps(s.i);
      if(s.trial<attempts){
        s.trial++;s.tool='point';drawing=false;answer='';
        s.reveal=(s.teach||s.team)&&s.trial===attempts;
        paintUI(true);
      }else if(s.work&&s.reveal){
        if(s.scene.followUp)goStep(s.i,false,true);
        else if(s.i+1<s.scene.count)goStep(s.i+1);
        else extras.teacher.workshop(lessons[(lessons.indexOf(s.work.lesson)+1)%lessons.length].id);
        return;
      }else if(s.reveal&&shortStep()!==null){
        const to=shortStep();
        if(to<0){showPlan();return;}
        s.i=to;resetStep();paintUI();dialog.scrollTop=0;
      }else if(s.reveal&&s.i===course.length-1){
        switchTo('live');
      }else if(s.reveal){
        s.i++;resetStep();paintUI();
        dialog.scrollTop=0;
      }
      focusAction();return;
    }
    if(!s.reveal){
      if(s.topic==='build'){
        if(s.teach)s.picks=['B','C'];
        else if(packResult(s.picks).sats!==1000){answer='smaller';paintUI();return;}
      }
      if(s.topic==='traffic'&&traffic(s.level,s.rate).fits){
        if(!s.teach){answer=s.level===3?'lower':'tryTraffic';paintUI();return;}
        s.level=3;s.rate=2;
      }
      s.spot='';s.reveal=true;answer='';s.tool='point';
    }else{
      if(item&&item[4]!=='again'){s.i++;resetStep();}
      else {fresh();board.clear();}
      if(s.topic==='live')makePair();
    }
    paintUI(true);
    if(next.hidden)focusAction();else keepVisible();
  }
  function paintUI(animate=false){
    const {topic,teach,held,frame,numbers:details,reveal,marked,i}=s;
    const live=topic==='live', fit=topic==='fit', build=topic==='build', congestionMode=topic==='traffic';
    const dual=topic==='nodes'||topic==='privacy', qa=live&&!teach;
    const ended=fit&&i===4, data=tasks[topic], above=frame?.partial;
    const hasFrame=!!frame;
    const page=s.scene=s.work?classPage(s.work,s,depth):null;
    item=page?[null,page.options,page.correct]:lessonTask();
    const intro=topic==='intro'||!!page,step=page||(intro?course[i]:null);
    if(!page)studio.leave();
    change(select,page?l('workshops'):t('library'));
    for(const node of [top,caption,status,...choice,pic])node.lang=page?(page.lang?'en':'es'):getLang();
    if(!page)next.lang=getLang();
    root.classList.toggle('cl-intro',intro);
    if(intro&&support.parentNode!==foot)foot.prepend(support);
    if(!intro&&support.parentNode!==tray)tray.insertBefore(support,tools);
    tray.hidden=intro&&!drawing;
    pressed(exp,teach);pressed(play,!teach);pressed(numbers,details);
    change(numbers,t(details?'hide':'data'));
    numbers.hidden=dual||congestionMode||intro&&!['changeBack','feeRate'].includes(step.key);
    plan.hidden=!teach;
    change(levelButton,l('d'+depth));
    explore.hidden=!intro||!!page;
    predict.hidden=!live;predict.disabled=!frame||stale&&!held||!teach&&marked.length!==2;
    root.classList.toggle('cl-student',!teach);
    root.classList.toggle('cl-live-study',qa);
    if(!page)demoLabel.textContent=live?[demo?t('sim'):'',stale&&!held?t('offline'):held?t('capture')+' · '+fmtHM(frame.at,true):demo?'':t('now')].filter(Boolean).join(' · '):t(topic)+' · '+t('sim');
    demoLabel.classList.toggle('cl-on',live&&!held&&!stale&&!demo);
    if(!page)progress.textContent=data||qa?t('step')+' '+(i+1)+' / '+(data?.length||2):'';
    if(!page&&intro){
      demoLabel.textContent=t(step.chapter)+' · '+t('exampleLabel');
      progress.textContent=t('step')+' '+(step.index+1)+' / '+step.unit.steps.length;
    }
    lab.hidden=!inLab;
    challenge.hidden=true;
    if(inLab)change(lab,inLab==='workshop'?l('openBoard'):t('backUnit'));
    if(live&&teach&&hasFrame)progress.textContent=(frame.height!=null?'#'+nf.format(frame.height):'')+(details&&frame.count!=null?' · '+nf.format(frame.count)+' tx':'');
    const prompt=live?(qa?item?.[0]||(!frame?'loading':'tooFew'):marked.length?'what':'inspect'):
      build?'goal':congestionMode?'goalTraffic':item[0];
    const heading=page?(workshopChoice(page)&&!page.challenge?page.ask:page.question):t(prompt);
    if(question.textContent!==heading)question.textContent=heading;
    lead.hidden=!intro;
    lead.textContent=page?page.lead:intro?(depth===0&&!details?l('tiny'+i):storyWord(s,'Lead')):'';
    left.textContent=dual?t(topic==='nodes'?'node':'example')+' A':live?t('poolSample'):t('waiting');
    right.textContent=dual?t(topic==='nodes'?'node':'example')+' B':ended?t('mined'):live&&above?t('sample'):t('candidate');
    if(congestionMode){
      const q=traffic(s.level,s.rate);
      left.textContent+=' · '+q.outside.length;
      right.textContent+=' · '+q.inside.length+'/9';
    }
    const view=page?page.captions:intro?storyView(s):null;
    if(intro)[left.textContent,right.textContent]=view;
    caption.classList.toggle('cl-single',intro&&['depth','branch'].includes(step.key));
    surface.classList.toggle('cl-sealed',ended);
    surface.classList.toggle('cl-draw',teach&&s.tool!=='point');
    surface.classList.toggle('cl-zoomed',live&&s.zoom);
    surface.querySelector('.cl-dir').hidden=intro||topic==='privacy'||live&&s.zoom;
    caption.hidden=!!page?.round||!!page?.challenge||live&&s.zoom;
    empty.hidden=!live||hasFrame;
    empty.textContent=t(stale?'offline':'loading');
    // Alternativa al dibujo para lector de pantalla. Los botones permiten responder sin arrastrar.
    let sceneText=intro?[view[0],view[2],view[1],view[3]].filter(Boolean).join('. '):'';
    if(page?.round)sceneText=page.captions.join(' · ');
    if(page?.diagram)sceneText=reveal?page.result:view[2];
    if(topic==='nodes')sceneText=left.textContent+' · P. '+right.textContent+' · '+(i?'P':t('noPayment'));
    if(topic==='privacy')sceneText=left.textContent+' · X, X. '+right.textContent+' · X, Y.';
    if(fit)sceneText=right.textContent+' · '+(slot(i,reveal)||t('slotFree'));
    if(live)sceneText=marked.map((p,j)=>[ids[j],size(p.size),rate(p.rate),age(p.seconds)].join(' · ')).join('. ');
    pic.setAttribute('aria-label',[page?.example||t(intro?'exampleLabel':'drawArea'),question.textContent,sceneText||left.textContent+' · '+right.textContent].join(' '));
    row.hidden=intro||live||dual||congestionMode;
    tap.hidden=intro;
    ranges.hidden=!congestionMode;
    if(congestionMode){congestion.refresh();fee.refresh();}
    chips.forEach((b,n)=>{
      b.hidden=fit&&n===2&&i<3;
      if(b.hidden||row.hidden)return;
      const id=ids[n],o=build?offers[id]:{size:400,rate:n+1};
      let label=nf.format(o.rate*o.size)+' sats';
      if(fit&&i===0)label=details?size(400):'';
      else if(details)label=size(o.size)+' · '+o.rate+' sat/vB';
      change(b,id+(label?'  '+label:''));
      pressed(b,build?s.picks.includes(id):s.spot===id);
    });
    legend.hidden=!live||s.zoom||!frame;
    if(!legend.hidden){
      const aged=s.layer==='age';
      legend.classList.toggle('cl-age',aged);
      const ramp=el('i');
      if(!aged)ramp.style.backgroundImage=frame.gradient;
      legend.replaceChildren(el('span','',t(aged?'short':'low')),ramp,el('span','',t(aged?'long':'higher')));
      if(aged)legend.append(el('span','cl-unknown',t('unknown')));
    }
    change(layers,t(s.layer));layers.setAttribute('aria-label',t('scale')+' · '+t(s.layer));
    let info='';
    if(live){
      if(!teach&&!reveal)info='';
      else if(marked.length)info=marked.map((p,j)=>{
        const metrics=details||reveal?[size(p.size),rate(p.rate),age(p.seconds)]:
          [p.x>=126?(above?t('sample'):t('candidate')):t('waiting'),s.layer==='age'?age(p.seconds):size(p.size)];
        return ids[j]+' · '+metrics.join(' · ');
      });
      else if(frame)info=details?nf.format(frame.pieces.length)+' tx · '+t('frame'):'';
    }else if(build){
      const sum=packResult(s.picks);
      info=t('hole')+' '+size(sum.space)+'    '+t('sum')+' '+nf.format(sum.sats)+' sats';
    }else if(congestionMode)info=t(traffic(s.level,s.rate).fits?'fits':'waits');
    else if(fit&&i===0)info=details?t('hole')+' · 400 vB':t('same');
    if(Array.isArray(info))readout.replaceChildren(...info.map(value=>el('span','',value)));
    else readout.textContent=info;
    readout.hidden=!info;
    liveTools.hidden=!live;
    pair.hidden=another.hidden=!teach;
    for(const b of [hold,pair,another,layers])b.disabled=!frame;
    const action=!teach?'replay':held?'play':'pause';
    if(live&&hold.dataset.action!==action){
      hold.firstElementChild.replaceWith(icon(action,18));
      hold.dataset.action=action;
    }
    change(hold,t(!teach?'newSample':held?(demo?'backDemo':'backLive'):'freeze'));
    change(another,t(marked.length?'other':'choose'));
    plus.hidden=!marked.length||!teach;
    change(plus,t(s.zoom?'unzoom':'zoom'));pressed(plus,s.zoom);
    evidence.hidden=!held||!arrived||!teach;
    pressed(evidence,asked);
    surface.classList.remove('cl-ready');
    tools.hidden=!teach||!drawing;
    draw.hidden=!teach;
    draw.setAttribute('aria-expanded',String(drawing));
    change(draw,t(drawing?'hideTools':'inkTools'));
    change(more,t(!teach?'lessonHelp':'teaching'));
    drawTools.forEach((b,n)=>{pressed(b,s.tool===['point','laser','pen','high'][n]);});
    if(intro){
      if(page)renderWorkshop(page,animate);else renderStory(animate);
      return;
    }
    rewind.hidden=true;
    status.hidden=false;
    const choosing=!teach&&!!item&&!reveal;
    back.hidden=!item||!i;
    choice.forEach((b,n)=>{
      b.hidden=!choosing||!item[1][n];if(!b.hidden)change(b,say(item[1][n]));
    });
    next.hidden=choosing||live&&(teach||!item);
    if(!next.hidden)change(next,t(reveal?(item?.[4]||'again'):teach?'reveal':'test'));
    actions.hidden=next.hidden&&!choosing&&back.hidden;
    let hint='';
    if (live&&asked&&arrived&&teach) {
      hint=news?'#'+nf.format(news.height)+' · '+[t('matches')+' '+news.same,t('notIn')+' '+news.outside,t('added')+' '+news.other,
        ...marked.map((p,j)=>ids[j]+' · '+t(news.included.has(p.id)?'inBlock':'notIn'))].join('   '):t(checkingUntil?'checking':'unknownBlock');
    } else if (reveal)hint=(answer?t(answer)+' ':'')+t(item?.[3]||(build?'best':'waits'));
    else if(answer)hint=t(answer)+(answer==='try'?' '+t(live?(i?'rateWhy':'largerWhy'):'tip'+titleFor(topic)):'');
    else if (live&&teach)hint=t(marked.some(p=>frame?.copies.some(c=>c.original===p))?'sameTx':marked.length?'fact':'tipLive');
    else if(choosing)hint=t('guide');
    else if(build)hint=t('tipBuild');
    else if(congestionMode)hint=t(!traffic(s.level,s.rate).fits?'tipTraffic':s.level===3?'lower':'tryTraffic');
    else if(dual)hint=t('tip'+titleFor(topic));
    else if(fit)hint=t(i===0?'units':'tipFit');
    if(status.textContent!==hint)status.textContent=hint;
    status.classList.toggle('cl-ok',reveal);
    foot.hidden=!hint&&actions.hidden;
    board.refresh(animate);
  }

  // Al practicar, la pregunta se queda a la vista incluso si se pide una pista.
  function workshopChoice(page){
    return !s.teach&&!page.round&&!page.team&&(page.custom||page.direct||s.trial===page.attempts);
  }
  function renderWorkshop(page,animate){
    const {trial,reveal,teach,i}=s;
    const done=trial===page.attempts;
    const choosing=!reveal&&workshopChoice(page);
    const text=reveal?page.result+(depth===2&&page.deep?' '+page.deep:''):
      answer==='hint'?page.hint:
      page.round?(answer==='try'?page.hint:teach&&!s.selection.length?
        (page.lang?'Ask the group to choose, or press “Show solution”.':'Pide al grupo que elija en la pantalla o pulsa «Ver solución».'):page.ask):
      page.team||(page.diagram&&teach)?page.middle||page.ask:
      choosing?answer==='try'?page.word('try')+' '+page.hint:pickOne[page.lang]:
      answer?page.word(answer):page.middle||'';
    status.hidden=false;status.classList.toggle('cl-ok',reveal);
    if(status.textContent!==text)status.textContent=text;
    foot.hidden=actions.hidden=false;
    back.hidden=i===0;
    rewind.hidden=!trial&&!page.retry&&!answer&&!s.crossed.length&&!s.selection.length;
    choice.forEach((b,n)=>{
      b.hidden=!choosing||n>=page.options.length;
      if(!b.hidden)change(b,(page.challenge?ids[n]+' · ':'')+page.options[n]);
    });
    next.hidden=choosing;
    next.lang=done&&!page.followUp?getLang():status.lang;
    if(!choosing)change(next,page.round&&teach&&!done&&!s.selection.length?(page.lang?'Show solution':'Ver solución'):!done?page.action:page.followUp||(i===page.count-1?l('classNext'):t('next')));
    surface.classList.toggle('cl-ready',!page.round&&!page.team&&!done&&(!choosing||canPickSide(page)));
    studio.refresh(page);
    board.refresh(animate);
  }
  function renderStory(animate){
    const {trial,i,reveal,teach}=s, done=trial===journeySteps(i);
    const choosing=done&&!teach&&!reveal;
    const text=reveal?storyWord(s,'Result')+(depth===2?' '+t(course[i].key+'Deep'):''):choosing?(answer?t('try')+' '+storyWord(s,'Hint')+' ':'')+storyWord(s,'Ask'):
      trial?storyWord(s,'Middle'):answer?t(answer):'';
    status.hidden=!text;status.classList.toggle('cl-ok',reveal);
    if(text!==status.textContent)status.textContent=text;
    foot.hidden=actions.hidden=false;
    back.hidden=i===0;
    rewind.hidden=!trial;
    choice.forEach((b,n)=>{
      b.hidden=!choosing||!item[1][n];
      if(!b.hidden)change(b,t(item[1][n]));
    });
    next.hidden=choosing;
    const step=course[i], last=step.index===step.unit.steps.length-1;
    if(last&&reveal){
      challenge.hidden=false;
      const companion=period()?.lab;
      if(companion){lab.hidden=false;change(lab,labelPhase(companion));}
    }
    const go=last&&i<course.length-1?'nextUnit':item[4];
    if(!choosing)change(next,done?(shortStep()===-1?l('endPlan'):t(go)):storyWord(s,trial?'More':'Do'));
    surface.classList.toggle('cl-ready',!done);
    board.refresh(animate&&(!reveal||teach));
  }
  function showContents(){
    const menu=el('div','cl-index');
    const quick=el('div','cl-quick',null,
      button('choose-level',l('d'+depth),()=>extras.levels(),'layers'),button('lab-menu-small',l('lab'),extras.hub,'board'));
    menu.append(button('go-center',l('home'),extras.center,'book'),quick);
    menu.append(button('guide',l('teachers'),()=>extras.launch('guide'),'board'));
    if(s.teach)menu.append(button('see-plan',t('plan')+' · '+duration(minutes),showPlan,'clock'));
    const open=(topic,i)=>{pop.close();switchTo(topic,i);};
    const here=(b,yes)=>{if(yes)b.setAttribute('aria-current','step');return b;};
    const section=(title,n,items,current)=>{
      const summary=el('summary','',null,el('span','',n+' '),el('b','',t(title)));
      const group=el('details','',null,summary,...items);
      group.open=current;
      group.ontoggle=()=>{
        if(!group.open)return;
        for(const other of menu.querySelectorAll('details'))if(other!==group)other.open=false;
        if(group.isConnected)group.scrollIntoView({block:'nearest'});
      };
      menu.append(group);
    };
    for(const [n,{title,steps}] of chapters.entries()){
      const list=steps.map(key=>{
        const i=course.findIndex(item=>item.key===key);
        return here(button('chapter-'+i,t(key+'Title'),()=>open('intro',i)),s.topic==='intro'&&s.i===i);
      });
      list.push(button('explore-'+n,l('explore'),()=>extras.lesson(n),'layers'),
        button('challenge-'+n,t('caseLink'),()=>extras.challenge(n),'quiz'));
      section(title,'0'+(n+1),list,s.topic==='intro'&&course[s.i].chapter===title);
    }
    const workshops=topics.filter(k=>k!=='intro'&&k!=='live');
    section('activities','+',workshops.map(name=>
      here(button('go-'+name,t(name),()=>open(name)),s.topic===name)),workshops.includes(s.topic));
    const live=button('go-live',t(demo?'demo':'jump'),()=>open('live'),'pulse');
    menu.append(here(live,s.topic==='live'));
    menu.append(button('final',l('assessment'),()=>extras.challenge(null),'quiz'));
    const pop=panel(t('library'),[menu]);
  }
  function showChallenge(unit){
    const name=unit.id;
    let round=0;
    const progress=el('b','cl-state'),condition=el('strong','cl-condition');
    const prompt=el('p','',t(name+'Question'));
    const decision=el('div','cl-decision');
    const reason=el('div','cl-outcome');
    reason.setAttribute('role','status');
    reason.setAttribute('aria-atomic','true');
    const toggle=button('case-more',t('caseNext'),()=>{round=1-round;render();condition.focus();},'go');
    const answers=[true,false].map(value=>button('case-'+(value?'yes':'no'),t(value?'yes':'no'),()=>{
      const correct=unit.answers[round];
      answers.forEach((b,i)=>pressed(b,(i===0)===value));
      reason.classList.toggle('cl-ok',correct===value);
      reason.textContent=(correct===value?t('success'):t(correct?'yes':'no')+'.')+' '+t(name+'Reason'+round);
      toggle.hidden=false;
      toggle.scrollIntoView({block:'nearest'});
    }));
    condition.tabIndex=-1;
    condition.id='cl-condition';
    prompt.id='cl-case-question';
    decision.setAttribute('role','group');
    decision.setAttribute('aria-labelledby',prompt.id);
    for(const b of answers)b.setAttribute('aria-describedby',condition.id);
    decision.append(...answers);
    const body=el('div','cl-case',null,progress,el('p','',t(name+'Rule')),condition,prompt,decision,reason,toggle);
    function render(){
      progress.textContent=t('caseRound')+' '+(round?'B':'A')+' · '+t(unit.title);
      condition.textContent=t(name+'Case'+round);
      for(const b of answers)pressed(b,false);
      reason.textContent='';toggle.hidden=true;
      change(toggle,t(round?'again':'caseNext'));
    }
    render();
    panel(t('caseLink'),[body]);
  }

  function showOptions(){
    const group=el('div','cl-options',null,big,s.work?button('topics',t('library'),showContents,'book'):plan,share,
      button('invite-group',l('group'),()=>extras.invite(),'qr'),full);
    if(s.work){
      const {lesson}=s.work;
      const name=s.scene.activity===lesson.second?lesson.activity:lesson.second;
      const caption=name==='live'&&demo?t('demo'):['live','traffic','nodes','privacy'].includes(name)?t(name):l(name);
      group.prepend(button('catalog',l('classSearch'),()=>extras.teacher.library(true),'book'),
        button('work-level',l('path')+' · '+l('d'+depth),()=>extras.levels(),'layers'));
      group.append(button('other-lab',caption,()=>extras.launch(name),'board'),
        button('all-labs',l('lab'),extras.hub,'board'),button('open-center',l('home'),extras.center,'book'));
    }
    const pop=panel(t('options'),[group]);
    group.onclick=e=>{if(full.contains(e.target))pop.close();};
  }
  function showHelp(){
    if(s.work)return studio.showGuide();
    const {topic,teach,i}=s, story=topic==='intro', key=story?course[i].key:titleFor(topic);
    const fold=(label,body)=>el('details','',null,el('summary','',label),el('p','',body));
    const guide=el('div','cl-help');
    const terms=story?course[i].unit.terms:
      topic==='privacy'?'privacyTerms':topic==='live'||topic==='nodes'?'basicTerms':'spaceTerms';
    if(teach){
      guide.append(el('b','',t('askGroup')),el('p','',story?storyWord(s,'Ask'):t('discuss'+key)));
      if(story)guide.append(fold(t('reply'),storyWord(s,'Result')));
      guide.append(fold(t('experiment'),t(story?key+'Try':'extend'+key)));
      if(story){
        const {from,to,phases}=period()||{from:0,to:0,phases:[]};
        const timing=el('details','cl-timing',null,el('summary','',t('useTime')+' · '+duration(to-from)));
        const list=el('ol');
        for(const [phase,time] of phases){
          list.append(el('li','',null,el('b','num',duration(time)),el('span','',labelPhase(phase))));
        }
        timing.append(list,el('p','',t('timingHelp')));
        guide.append(to?timing:el('p','',l('notInPlan')));
      }
    }else guide.append(el('p','',story?storyWord(s,'Hint'):t('tip'+key)));
    guide.append(fold(t('terms'),t(terms)),fold(t('extra'),t(story?key+'Deep':'extra'+key)));
    panel(t(teach?'teaching':'lessonHelp'),[guide]);
  }

  function panel(title,children){
    if(activePanel){activePanel.close();activePanel.remove();}
    const h=el('h2','',title);h.id='cl-panel-title';
    const close=button('return',t('back'),()=>pop.close(),'prev');
    const ret=head.querySelector('#cl-back-guide');
    const shortcut=ret&&!ret.hidden?button('return-guide',l('backGuide'),()=>ret.click(),'book'):null;
    const pop=el('dialog','cl-pop',null,h,...children,shortcut,close);
    pop.setAttribute('aria-labelledby',h.id);
    activePanel=pop;
    pop.onclose=()=>{
      pop.remove();
      if(activePanel!==pop)return;
      activePanel=null;busy=false;tick();
    };
    busy=true;dialog.append(pop);pop.showModal();
    return pop;
  }
  function showCode(){
    if(s.work){
      const url=classPracticeLink(location.origin,location.pathname,s.work,s.i,s.team,s.retry);
      if(!url)return;
      const [graphic,link,copy]=qrControls(url,s.scene.question);
      panel(t('handout'),[el('strong','',s.scene.question),graphic,link,el('p','',l('workshopShare')),copy]);
      return;
    }
    const unit=s.topic==='intro'?course[s.i].unit:null;
    const name=unit?unit.id:s.topic==='live'?'fit':s.topic;
    const label=t(unit?unit.title:name);
    let url=classLink(location.origin,location.pathname,name,getLang());
    if(!url)return;
    if(unit&&depth!==1)url+='#level-'+depth;
    const [graphic,link,copy]=qrControls(url,label);
    panel(t('handout'),[el('strong','',label),graphic,link,el('p','',t(unit?'practiceTopic':'only')),copy]);
  }
  function qrControls(url,label){
    const grid=classQR(url);
    const qr=el('canvas','cl-qr');
    if(grid){
      qr.width=qr.height=(grid.length+8)*8;
      const ctx=qr.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,qr.width,qr.height);ctx.fillStyle='#090909';
      grid.forEach((r,y)=>r.forEach((v,x)=>{if(v)ctx.fillRect(32+x*8,32+y*8,8,8);}));
      qr.setAttribute('role','img');qr.setAttribute('aria-label','QR · '+label);
    }
    const link=el('input');link.value=url;link.readOnly=true;link.setAttribute('aria-label',t('share'));
    const copy=button('copy',t('copy'),async()=>{
      try{await navigator.clipboard.writeText(url);change(copy,t('copied'));}
      catch {link.focus();link.select();}
    },'share');
    return [grid&&qr,link,copy];
  }
  function showPlan(){
    const entries=el('div','cl-plan');
    const explain=el('p','cl-note');
    const choices=lengths.map(n=>button('time-'+n,duration(n),()=>{
      minutes=n;updatePlan();refresh();paintUI();
    }));
    const times=el('div','cl-flex cl-times',null,...choices);
    times.setAttribute('role','group');times.setAttribute('aria-label',t('duration'));
    const guide=el('a','cl-guide',t('guidePdf'));
    guide.href=new URL('../aula.pdf',import.meta.url).href;
    guide.download='Live-Blocks-clase.pdf';
    const pop=panel(t('plan'),[times,explain,entries,button('plan-lab',l('lab'),extras.hub,'board'),guide]);
    pop.classList.add('cl-activity');
    function refresh(){
      const periods=itinerary(minutes);
      explain.textContent=minutes>=240?l('course'):l('demo'+minutes)+' · '+l('length');
      choices.forEach((b,i)=>pressed(b,minutes===lengths[i]));
      entries.replaceChildren(...periods.map(({name,title,from,to,lab})=>{
        const b=button('lesson-'+name,t(title),()=>{
          pop.close();switchTo('intro',firstStep(name));
        });
        b.prepend(el('b','num',from+'–'+duration(to)));
        const active=s.topic==='intro'?course[s.i].unit.id===name:s.topic===lab;
        const task=t(title+(minutes>=90?90:60));
        b.append(el('small','',lab?labelPhase(lab)+' · '+task:task));
        if(active)b.setAttribute('aria-current','step');
        return b;
      }));
    }
    refresh();
  }
}
