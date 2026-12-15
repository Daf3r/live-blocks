import {openReview} from './class-review.js';
import {createScenario} from './class-scenario.js';
import {openMap,examples} from './class-map.js';
// La lista, el guion y los pasos comparten una única pizarra. Los talleres
// no abren un diálogo al cambiar de tema, de ejemplo o de modo.
import {lessons,phases,readings} from './class-curriculum.js';
import {classPage,headings,lessonPlan} from './class-plan.js';
import {word as t} from './class-text.js';
import {label as l} from './class-library.js';
import {icon} from './icons.js';
import {terms,lessonTerms} from './class-legend.js';
import {objectCanvas} from './class-objects.js';
import {createTiles} from './class-tiles.js';
import {amount,quantity} from './class-figures.js';

const titles=[
  ['Bitcoin y dinero','Carteras','Seguridad','Viaje de un pago','La mempool','Nodos','Comisiones','Congestión','Minería','Confirmaciones','Privacidad','Lightning'],
  ['Bitcoin and money','Wallets','Safety','Payment journey','Mempool','Nodes','Fees','Congestion','Mining','Confirmations','Privacy','Lightning']
];
const marks=['classBitcoin','wallet','classSafe','classSend','classPool','classNodes','fee','classTraffic','classMine','layers','classPrivacy','classBolt'];
const pressed=(b,value)=>b.setAttribute('aria-pressed',String(value));
function label(b,text){
  b.title=text;b.setAttribute('aria-label',text);
}
function symbol(b,key){
  if(b.dataset.symbol===key)return;
  b.dataset.symbol=key;
  b.querySelector('svg').replaceWith(icon(key,18));
}

export function createStudio({el,button,dialog,root,head,top,area,select,exit,more,draw,progress,marker,
  tray,status,foot,actions,rewind,back,next,choice,s,extras,records,jump,changeDuration,reset,showHint,toggleTile,togglePayment,retryRoute}){
  const small=matchMedia('(max-width:960px)');
  const topics=el('nav','cl-sidebar'), guide=el('aside','cl-side-guide');
  const sheet=el('div','cl-slide'), steps=el('div','cl-steps');
  const curtain=button('dismiss',t('back'),closeMobile,'cross',true);
  topics.id='cl-sidebar';topics.setAttribute('aria-label',l('teachers'));
  guide.id='cl-side-guide';guide.setAttribute('aria-label',l('classScript'));
  steps.setAttribute('role','group');
  topics.hidden=guide.hidden=sheet.hidden=steps.hidden=curtain.hidden=true;
  const below=button('show-example',l('classPicture'),()=>{
    sheet.scrollTop=sheet.scrollHeight;
    const target=s.scene?.round&&!s.reveal?area.querySelector('.cl-exercise'):
      lists.hidden?next.hidden?choice[0]:next:lists.querySelector('button:enabled')||next;
    target.focus({preventScroll:true});
  },'go',true);
  below.hidden=true;
  root.append(topics,guide,sheet,curtain,below);
  function overflow(){
    below.hidden=!active||!curtain.hidden||sheet.scrollHeight-sheet.clientHeight-sheet.scrollTop<12;
  }
  sheet.onscroll=overflow;
  const track=el('div','cl-step-track',null,steps);
  const mapButton=el('button');
  mapButton.type='button';
  mapButton.setAttribute('aria-haspopup','dialog');
  mapButton.onclick=()=>openMap(dialog,s.work.lesson.id,s.work.lang);
  const review=el('button');
  review.type='button';
  review.id='cl-evaluate';
  review.setAttribute('aria-haspopup','dialog');
  review.onclick=()=>openReview(el,dialog,s.work.lesson.id,s.work.lang);
  const lessonTools=el('div','cl-lesson-tools',null,mapButton,track,review);
  lessonTools.hidden=true;
  progress.after(lessonTools);
  function alignSteps(){
    const active=steps.children[s.i];
    if(!active||track.scrollWidth<=track.clientWidth)return;
    const card=active.getBoundingClientRect(),rail=track.getBoundingClientRect();
    if(card.left<rail.left+16||card.right>rail.right-16){
      track.scrollLeft+=card.left-rail.left-(rail.width-card.width)/2;
    }
  }
  const teacher=extras.teacher;
  // Superficie de dos nodos. Los botones siguen siendo operables por teclado y
  // el lienzo de tinta se conserva por encima cuando se activa Dibujar.
  const pic=area.querySelector('canvas'),lists=el('div','cl-lists');
  lists.hidden=true;pic.after(lists);
  const tiles=createTiles({el,button,pic,toggleTile,records,s});
  const scenario=createScenario(el,top,retryRoute);
  const conversion=el('div','cl-conversion'),start=el('b'),factor=el('span'),end=el('b');
  const reference=el('div','cl-reference'),digits=el('div','cl-places');
  const decimal=el('span'),places=Array.from({length:8},()=>el('i'));
  digits.append(decimal,...places,el('span','','BTC'));
  digits.setAttribute('aria-hidden','true');
  conversion.hidden=true;
  conversion.append(reference,el('div','cl-equation',null,start,factor,end),digits);
  pic.parentElement.before(conversion);
  function showConversion(page){
    conversion.hidden=!page?.sats;
    if(conversion.hidden)return;
    const {lang,correct,sats,options,subtract}=page;
    conversion.lang=lang?'en':'es';
    const balance=amount(sats[correct],'sats',lang);
    // En Carteras hay que calcular la comisión antes de convertirla a BTC.
    reference.textContent=subtract?subtract.map(n=>quantity(n,lang)).join(' − ')+' = '+(s.reveal?balance:'? sats'):
      '1 BTC = '+amount(100000000,'sats',lang);
    start.textContent=subtract&&!s.reveal?'? sats':balance;
    factor.textContent='÷ '+quantity(100000000,lang)+' =';
    end.textContent=s.reveal?options[correct]:'? BTC';
    conversion.classList.toggle('cl-converted',s.reveal);
    // Mostrar los ocho decimales solo al comprobar. La fracción con
    // los ceros finales atenuados sigue valiendo exactamente lo mismo.
    digits.hidden=!s.reveal;
    decimal.textContent=lang?'0.':'0,';
    const fraction=String(sats[correct]).padStart(8,'0');
    places.forEach((slot,i)=>{
      slot.textContent=s.reveal?fraction[i]:'';
      slot.classList.toggle('cl-trailing',s.reveal&&i>=fraction.replace(/0+$/,'').length);
    });
  }
  const rows=[[1,2,3,4,5,6,7,8,9],[2,3,4,5,6,10]];
  function updateLists(page){
    lists.hidden=!page?.lists;pic.hidden=!lists.hidden;
    if(lists.hidden)return;
    if(!lists.childElementCount){
      for(const [i,values] of rows.entries()){
        const column=el('section','',null,el('strong','',null,objectCanvas(page.pictures[i]),el('span')),el('div'));
        const name=i?'B':'A';
        for(const value of values){
          const id=name+value;
          const b=button('token-'+id,String(value),()=>togglePayment(id));
          b.dataset.payment=id;column.lastChild.append(b);
        }
        lists.append(column);
      }
    }
    lists.lang=page.lang?'en':'es';
    for(const [i,col] of Array.from(lists.children).entries()){
      let count=0;
      const label=page.columns[i][0];
      for(const b of col.querySelectorAll('button')){
        const id=b.dataset.payment,n=Number(id.slice(1));
        const confirmed=n>=7&&n<=9;
        const crossed=s.reveal?confirmed:s.crossed.includes(id);
        pressed(b,crossed);
        b.disabled=s.reveal||s.tool!=='point';
        b.setAttribute('aria-label',label+' · '+n);
        b.classList.toggle('cl-unique',s.reveal&&!confirmed&&!rows[1-i].includes(n));
        if(!crossed)count++;
      }
      col.firstChild.lastChild.textContent=label+' · '+count;
      col.setAttribute('aria-label',col.firstChild.textContent);
    }
  }
  const entries=lessons.map((d,i)=>{
    if(i%4===0)topics.append(el('h3','',l('guideGroup'+i/4)));
    const b=button('topic-'+d.id,'',()=>{
      closeMobile();
      if(s.work.lesson.id!==d.id)teacher.workshop(d.id);
    },marks[i]);
    topics.append(b);return b;
  });
  const run=button('activity',l('classActivity'),()=>extras.launch(s.scene.activity||s.work.lesson.activity),'board');
  more.before(run);run.hidden=true;
  const badge=head.querySelector('#cl-room-status'),win=head.querySelector('.cl-window');
  let active=false,menu=false,folded=false,identity='',pageKey='',language=-1;
  const compact=()=>small.matches||dialog.classList.contains('cl-large')&&innerWidth<1160;
  function align(){
    if(!active||menu||topics.hidden)return;
    const current=entries[lessons.indexOf(s.work.lesson)];
    const a=topics.getBoundingClientRect(),b=current.getBoundingClientRect();
    if(compact()){
      if(b.left<a.left+10||b.right>a.right-10)topics.scrollLeft+=b.left-a.left-(a.width-b.width)/2;
    }else if(b.top<a.top||b.bottom>a.bottom){
      topics.scrollTop+=b.top-a.top-(a.height-b.height)/2;
    }
    fade();
  }
  function fade(){
    topics.classList.toggle('cl-before',topics.scrollLeft>2);
    topics.classList.toggle('cl-after',topics.scrollWidth-topics.clientWidth-topics.scrollLeft>2);
  }
  topics.onscroll=fade;
  function sync(){
    if(!active)return;
    const narrow=compact(),hide=folded&&!narrow;
    root.classList.toggle('cl-folded',hide);
    root.classList.toggle('cl-narrow',narrow);
    topics.classList.toggle('cl-grid',menu);
    topics.hidden=hide||!guide.hidden;
    const overlay=menu||!guide.hidden&&(narrow||hide);
    curtain.hidden=!overlay;
    for(const n of [sheet,tray,foot])n.inert=overlay;
    select.setAttribute('aria-expanded',String(narrow?menu:!hide&&guide.hidden));
    label(select,menu||!guide.hidden?t('back'):hide||narrow?l('classIndex'):l('classCollapse'));
    symbol(select,menu?'cross':narrow?'grid':'classMenu');
    more.setAttribute('aria-expanded',String(s.teach?!guide.hidden:status.textContent===s.scene.hint));
    if(!menu)align();
    overflow();
  }
  function closeMobile(){
    menu=false;guide.hidden=true;sync();
  }
  function toggle(){
    if(!guide.hidden){closeMobile();return;}
    if(compact())menu=!menu;
    else folded=!folded;
    sync();
    if(menu){topics.scrollLeft=topics.scrollTop=0;entries[lessons.indexOf(s.work.lesson)].focus({preventScroll:true});}
  }
  function showGuide(){
    if(!s.teach){showHint();return;}
    menu=false;
    guide.hidden=!guide.hidden;
    if(!guide.hidden)writeGuide();
    sync();
    if(!guide.hidden)guide.querySelector('button').focus({preventScroll:true});
  }
  function pictureGuide(id,lang){
    const list=el('dl','cl-guide-terms');
    const download=el('a','',lang?'Print all 16 drawings (PDF) ↓':'Imprimir los 16 dibujos (PDF) ↓');
    download.href=new URL('../dibujos-'+(lang?'en':'es')+'.pdf',import.meta.url).href;
    download.download=lang?'Live-Blocks-picture-guide.pdf':'Live-Blocks-dibujos.pdf';
    const title=el('summary','',lang?'What each drawing means':'Qué significa cada dibujo');
    const legend=el('details','',null,title,list,download);
    legend.addEventListener('toggle',()=>{
      if(!legend.open||list.childElementCount)return;
      for(const kind of lessonTerms[id]){
        const [name,meaning]=terms[kind][lang];
        list.append(el('dt','',null,objectCanvas(kind),el('span','',name)),el('dd','',meaning));
      }
    });
    return legend;
  }
  function writeGuide(){
    const {lesson,lang,minutes}=s.work,page=s.scene;
    const close=button('work-board',l('openBoard'),()=>{closeMobile();more.focus({preventScroll:true});},'cross',true);
    const heading=el('div','cl-side-head',null,el('strong','',l('classScript')),close);
    const info=el('div','cl-brief');info.lang=lang?'en':'es';
    const fold=(name,body)=>el('details','',null,el('summary','',name),el('p','',body));
    info.append(el('b','',page.phase+' · '+page.from+'–'+page.to+' min'),
      el('p','',page.guide||lesson[page.field][lang]));
    info.append(pictureGuide(lesson.id,lang));
    const [worked,prompt,reason]=examples[lesson.id][lang+1];
    info.append(fold(lang?'Worked example':'Ejemplo resuelto',worked),fold(prompt,reason));
    if(page.field==='concept')info.append(fold(lesson.focus[lang],lesson.prompt[lang]));
    if(page.followUp||page.team){
      info.append(el('p','cl-round-time',lang?
        '2 min to predict, 3 min to test both sides and 2 min to compare. Two more tasks follow.':
        '2 min para predecir, 3 min para probar ambos lados y 2 min para comparar. Después vienen dos actividades.'));
    }
    if(page.key==='start')info.append(el('p','cl-reminder',l('reminder')));
    info.append(el('b','',page.word('askGroup')),el('p','',page.round||page.field==='exit'?page.lead:page.challenge?page.question+' '+page.lead:page.ask),
      fold(page.word('reply'),page.round?page.solution+' · '+page.result:page.result));
    if(page.reflect)info.append(fold(lang?'Follow-up question':'Pregunta para debatir',page.reflect));
    if(page.deep)info.append(fold(page.word('extra'),page.deep));
    info.append(fold(l('cheat'),page.plain||page.hint||lesson.simple[lang]),fold(lang?'Lesson goal':'Objetivo de la clase',lesson.goal[lang]));
    const times=el('div','cl-side-time');
    times.setAttribute('role','group');times.setAttribute('aria-label',t('duration'));
    for(const n of [30,45,60]){
      const b=button('length-'+n,n+' min',()=>{
        if(n===minutes)return;
        changeDuration(n);
        guide.querySelector('#cl-length-'+n)?.focus({preventScroll:true});
      });
      pressed(b,n===minutes);times.append(b);
    }
    const plan=lessonPlan(lesson.id,minutes);
    const list=el('div','cl-side-plan');list.lang=info.lang;
    for(const {field,from,to} of phases(minutes)){
      const selected=field===page.field;
      const b=button('phase-'+field,headings[field][lang],()=>{
        const i=plan.findIndex(x=>x.field===field);
        if(i!==s.i||page.team)jump(i,true,false);
        if(compact()||folded){closeMobile();next.focus({preventScroll:true});}
        else guide.querySelector('#cl-work-board')?.focus({preventScroll:true});
      });
      b.append(el('small','',from+'–'+to+' min'));
      list.append(b);
      if(selected)b.setAttribute('aria-current','step');
    }
    const sources=el('details','',null,el('summary','',l('read')));
    for(const id of lesson.sources){
      const [name,language,href]=readings[id],a=el('a','',name+' · '+language.toUpperCase());
      a.href=href;a.target='_blank';a.rel='noreferrer';sources.append(a);
    }
    const restart=el('details','',null,el('summary','',l('classAgain')),
      button('reset-work',l('classAgain'),reset,'replay'));
    const fallback=lesson.id==='mempool'&&page.field==='demonstrate'?
      [button('alternative',t('fit'),()=>{closeMobile();extras.launch('fit');},'replay')]:[];
    guide.replaceChildren(heading,times,info,...fallback,list,sources,teacher.download(),teacher.download(true),restart);
    guide.scrollTop=0;
  }
  function enter(){
    active=true;root.classList.add('cl-work-board');
    sheet.append(top,area);root.insertBefore(sheet,tray);foot.before(status);
    win.prepend(badge);
    draw.before(more);draw.after(run,rewind);
    select.removeAttribute('aria-haspopup');select.setAttribute('aria-controls',topics.id);
    more.removeAttribute('aria-haspopup');more.setAttribute('aria-controls',guide.id);
    label(exit,l('classExit'));exit.querySelector('span').textContent=l('classExit');
    symbol(exit,'classExit');
    sheet.hidden=lessonTools.hidden=track.hidden=steps.hidden=run.hidden=false;
    progress.setAttribute('aria-live','polite');
    sync();
  }
  function leave(){
    if(!active)return;
    active=false;menu=false;guide.hidden=curtain.hidden=true;
    for(const n of [sheet,tray,foot])n.inert=false;
    below.hidden=true;pageKey=identity='';
    more.hidden=false;scenario(null);updateLists(null);tiles.render(null);showConversion(null);root.classList.remove('cl-with-tiles');
    root.classList.remove('cl-work-board','cl-folded','cl-narrow','cl-case-board');
    head.after(top,area);
    foot.insertBefore(status,actions);
    head.insertBefore(badge,head.querySelector('#cl-back-guide'));
    select.setAttribute('aria-haspopup','dialog');more.setAttribute('aria-haspopup','dialog');
    for(const b of [select,more]){b.removeAttribute('aria-expanded');b.removeAttribute('aria-controls');}
    more.before(draw);back.after(rewind);
    symbol(select,'book');symbol(more,'quiz');symbol(exit,'cross');
    label(exit,exitLabel);exit.querySelector('span').textContent=exitLabel;
    progress.removeAttribute('aria-live');
    lessonTools.hidden=track.hidden=steps.hidden=run.hidden=topics.hidden=guide.hidden=sheet.hidden=true;
    guide.replaceChildren();steps.replaceChildren();
  }
  const exitLabel=exit.title;
  function refresh(page){
    if(!active)enter();
    scenario(page,s.work.lesson.id,s.reveal);updateLists(page);tiles.render(page);showConversion(page);
    root.classList.toggle('cl-with-tiles',!!page.round);
    label(below,page.round?(page.lang?'Show cards':'Ver las tarjetas'):l('classPicture'));
    const {lang,lesson,minutes}=s.work,index=lessons.indexOf(lesson);
    const id=lesson.id+'-'+lang+'-'+minutes;
    if(language!==lang){
      language=lang;
      entries.forEach((b,i)=>{
        b.querySelector('span').textContent=titles[lang][i];
        b.lang=lang?'en':'es';label(b,lessons[i].title[lang]);
      });
    }
    if(identity!==id){
      identity=id;
      entries.forEach((b,n)=>{if(n===index)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
      const plan=lessonPlan(lesson.id,minutes);
      steps.setAttribute('aria-label',page.word('step'));
      steps.replaceChildren(...plan.map(({key},i)=>{
        const other=classPage(s.work,{i,trial:0,numbers:s.numbers});
        const b=button('step-'+(i+1),String(i+1),()=>jump(i));
        label(b,(i+1)+' · '+other.phase+' · '+other.question);
        b.classList.toggle('cl-section',i>0&&plan[i].field!==plan[i-1].field);
        b.dataset.key=key;return b;
      }));
      align();
    }
    const addr=id+'-'+page.key+(page.team?'-team':'')+(page.retry?'-retry':'');
    if(pageKey!==addr){
      pageKey=addr;sheet.scrollTop=0;
      if(!guide.hidden)writeGuide();
    }
    if(!s.teach&&!guide.hidden)closeMobile();
    review.textContent=lang?'Assess':'Evaluar';
    label(review,lang?'Assess · open questions for this workshop':'Evaluar · preguntas abiertas de este taller');
    mapButton.textContent=lang?'Map':'Mapa';
    label(mapButton,lang?'Map, worked example and final challenge':'Mapa, ejemplo resuelto y reto final');
    const currentPhase=titles[lang][index]+' · '+page.phase;
    if(marker.textContent!==currentPhase)marker.textContent=currentPhase;
    const position=page.word('step')+' '+(s.i+1)+' / '+page.count+' · '+(page.to-page.from)+' min';
    if(progress.textContent!==position)progress.textContent=position;
    for(const [i,b] of Array.from(steps.children).entries()){
      if(i===s.i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
      b.classList.toggle('cl-complete',i===s.i?s.reveal:records.checked(lesson.id,b.dataset.key,s.teach));
    }
    symbol(more,s.teach?'book':'quiz');
    const help=s.teach?l('classScript'):t('hint');
    label(more,help);more.querySelector('span').textContent=help;
    more.hidden=!s.teach&&s.reveal;
    more.setAttribute('aria-controls',s.teach?guide.id:status.id);
    const name=page.activity||lesson.activity;
    const title=name==='live'&&extras.demo?t('demo'):['live','traffic','nodes','privacy'].includes(name)?t(name):l(name);
    const runName=l(page.round?'lab':'classActivity');
    run.querySelector('span').textContent=runName;
    run.title=title;run.setAttribute('aria-label',(page.round?runName:l('openActivity'))+' · '+title);
    run.classList.toggle('cl-suggest',!page.round&&(page.field==='demonstrate'||page.field==='extend'));
    run.hidden=!tray.hidden;
    root.classList.toggle('cl-case-board',!!page.challenge);
    status.scrollTop=0;
    sync();alignSteps();
  }
  function cancel(){
    if(!active)return false;
    if(menu||!guide.hidden){closeMobile();select.focus({preventScroll:true});return true;}
    if(!tray.hidden){draw.click();return true;}
    if(folded&&!compact()){folded=false;sync();return true;}
    return false;
  }
  function resize(){
    if(!active)return;
    if(!compact())menu=false;
    sync();alignSteps();
  }
  const observer=new ResizeObserver(resize);
  for(const node of [dialog,sheet,area,top])observer.observe(node);
  dialog.addEventListener('close',()=>observer.disconnect(),{once:true});
  dialog.addEventListener('cancel',e=>{if(e.target===dialog&&cancel())e.preventDefault();},true);
  dialog.addEventListener('keydown',e=>{
    if(!active||menu||!guide.hidden||e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey||e.repeat)return;
    if(e.target.closest('dialog')!==dialog||e.target.matches('input,select,textarea'))return;
    if(e.key==='ArrowRight'&&!next.hidden){e.preventDefault();next.click();}
    else if(e.key==='ArrowLeft'&&!back.hidden){e.preventDefault();back.click();}
    else if(s.scene.round&&!s.reveal&&/^[1-4]$/.test(e.key)){
      e.preventDefault();root.querySelector('#cl-piece-'+(Number(e.key)-1)).click();
    }
    else if(['1','2'].includes(e.key)&&next.hidden){e.preventDefault();choice[+e.key-1].click();}
  });
  return {refresh,leave,showGuide,toggle,closeMobile,beforeStep(){if(compact()||folded)closeMobile();}};
}
