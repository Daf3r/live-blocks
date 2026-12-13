import {label as l} from './class-library.js';
import {word as t} from './class-text.js';
import {getLang} from './i18n.js';
import {fix,trim0,nf} from './format.js';
import {lessons,readings,phases,workshopMatches} from './class-curriculum.js';
import {icon} from './icons.js';

const headings={
  intro:['Pregunta de apertura','Start with a question'],concept:['Explicación','Explain'],
  demonstrate:['En la pizarra','On the board'],pair:['En equipo','In teams'],
  extend:['Segundo experimento','Second experiment'],discuss:['Defiende tu respuesta','Defend your answer'],
  exit:['Comprobación final','Exit question']
};
export function journeyIcon(){
  const ns='http://www.w3.org/2000/svg';
  function svg(tag,attrs,parent){
    const n=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    if(parent)parent.append(n);
    return n;
  }
  const art=svg('svg',{viewBox:'0 0 456 102','aria-hidden':true,'class':'cl-journey-icon'});
  const path=(d,stroke)=>svg('path',{d,fill:'none',stroke,'stroke-width':3.5,'stroke-linecap':'round','stroke-linejoin':'round'},art);
  path('M57 32V22Q57 15 49 16L12 24Q4 26 4 35V76Q4 83 12 83H61Q70 83 70 74V42Q70 32 61 32H5M70 47H53a9 9 0 0 0 0 18H70M53 56h1','var(--or2)');
  path('M387 34 419 16 451 34V70L419 88 387 70ZM387 34 419 52 451 34M419 52V88','var(--cl-purple)');
  for(const x of [88,296]){
    svg('path',{d:'M'+x+' 51h27m39 0h28','stroke-dasharray':'0 12','stroke-linecap':'round',stroke:'var(--or2)','stroke-width':3.7},art);
    for(const i of [0,1,2])path('M'+(x+34+i*9)+' 46l5 5-5 5','var(--or2)');
  }
  const colors=['var(--or2)','#df4655','var(--cl-purple)'];
  [22,12,25,11,15,23,17,11,11,22,12,24,23,11,17,12].forEach((s,i)=>{
    svg('rect',{x:190+26*(i%4)-s/2,y:13+26*Math.floor(i/4)-s/2,width:s,height:s,rx:2,fill:colors[[0,1,2,0,2,0,1,2,1,2,0,1,0,1,2,0][i]]},art);
  });
  return art;
}

export function teaching({el,button,show,block,row,primary,text,note,label,state,output,select,launch,workshops,backGuide,demo,center,plan,invite,freeBoard}){
  let lang=getLang()==='en'?1:0,minutes=45,lesson=lessons[4],step=0;
  let query='',scroll=0;
  const progress=new Map();
  function changeTime(n){
    const current=phases(minutes)[step].field;
    minutes=n;
    step=position(current);
  }
  function position(field){
    const steps=phases(minutes),i=steps.findIndex(p=>p.field===field);
    return i<0?steps.length-1:i;
  }
  function durations(onChange){
    const times=row(...[30,45,60].map(n=>{
      const b=button('minutes-'+n,n+' min',()=>{
        if(n===minutes)return;
        changeTime(n);
        for(const choice of times.children)select(choice,choice===b);
        onChange?.();
      });
      select(b,minutes===n);
      return b;
    }));
    times.classList.add('cl-durations');
    times.setAttribute('role','group');times.setAttribute('aria-label',t('duration'));
    return times;
  }
  function backTo(pop,fn,title){
    const b=pop.querySelector('#cl-return');
    b.onclick=()=>fn();
    b.title=title;b.setAttribute('aria-label',title);
    pop.oncancel=e=>{e.preventDefault();fn();};
    pop.prepend(b);
  }
  function download(){
    const link=el('a','cl-guide',l('print')+' · '+(lang?'EN':'ES')+' ↓');
    link.href=new URL('../talleres-'+(lang?'en':'es')+'.pdf',import.meta.url).href;
    link.download='Live-Blocks-'+(lang?'workshops':'talleres')+'.pdf';return link;
  }
  function begin(next){
    lesson=next;
    step=position(progress.get(lesson.id)||'intro');
    toBoard();
  }
  function toBoard(){
    backGuide.hidden=false;
    workshops.open({lesson,lang});
  }
  function libraryView(restore=false){
    const input=el('input');
    input.type='search';input.id='cl-find';input.value=query;input.autocomplete='off';
    input.placeholder=l('findWorkshop');input.setAttribute('aria-label',input.placeholder);
    const clear=button('clear-find',l('clearSearch'),()=>{input.value='';search();input.focus();},'cross',true);
    const field=el('div','cl-find',null,icon('search',20),input,clear);
    const list=el('div','cl-catalog'),empty=note(l('noWorkshop'));
    const count=el('span','num');count.setAttribute('role','status');
    const langBar=row(...['Español','English'].map((v,i)=>{
      const b=button('script-'+i,v,()=>{
        lang=i;
        for(const other of langBar.children)select(other,b===other);
        tools.lastElementChild.replaceWith(download());
        render();
      });
      b.lang=i?'en':'es';b.setAttribute('aria-label',v);select(b,i===lang);return b;
    }));
    langBar.setAttribute('role','group');langBar.setAttribute('aria-label',l('guideLang'));
    const tools=row(button('free-board',l('guideBoard'),freeBoard,'board'),
      button('general-plan',t('plan'),plan,'clock'),button('create-room',l('group'),invite,'qr'),download());
    tools.classList.add('cl-teacher-tools');
    const filters=el('div','cl-filters',null,field,langBar,durations());
    // La búsqueda se añade después de abrir el diálogo para no invocar el teclado móvil.
    const body=block();
    const pop=show(l('teachers'),body);
    pop.classList.add('cl-library');
    backTo(pop,center,l('home'));
    body.append(filters,list,empty,tools);
    const heading=pop.querySelector('h2');
    heading.append(count);
    const jump=button('class-tools',l('classTools'),()=>{
      tools.firstElementChild.focus({preventScroll:true});
      tools.scrollIntoView({block:'nearest'});
    },'settings',true);
    pop.prepend(el('div','cl-catalog-head',null,pop.querySelector('#cl-return'),heading,jump));
    function render(){
      let hits=0;
      list.replaceChildren();
      for(let i=0;i<3;i++){
        const group=el('section','',null,el('h3','',l('guideGroup'+i)));
        for(const [j,d] of lessons.slice(i*4,i*4+4).entries()){
          if(!workshopMatches(d,query))continue;
          hits++;
          const b=button('work-'+d.id,d.title[lang],()=>{scroll=pop.scrollTop;begin(d);});
          const caption=b.querySelector('span');
          caption.lang=lang?'en':'es';
          const current=progress.get(d.id), scene=workshops.position(d.id);
          const description=el('small','',d.question[lang]);
          if(scene||current){
            const at=scene?t('step')+' '+scene:(position(current)+1)+' / '+phases(minutes).length;
            description.textContent=l('resumeWorkshop')+' · '+at;
            description.lang=getLang();
            b.classList.add('cl-continue');
          }
          caption.append(description);
          b.prepend(el('b','num',String(i*4+j+1).padStart(2,'0')));
          b.append(icon('prev',16));
          group.append(b);
        }
        if(group.childElementCount>1)list.append(group);
      }
      count.textContent=String(hits);
      empty.hidden=hits>0;
      list.hidden=hits===0;
    }
    function search(){query=input.value;scroll=0;render();}
    input.oninput=search;
    input.onkeydown=e=>{
      if(e.key==='Enter'&&list.querySelectorAll('button').length===1){
        e.preventDefault();list.querySelector('button').click();
      }
      if(e.key==='Escape'&&input.value){e.preventDefault();clear.click();}
    };
    render();
    pop.querySelector('#cl-return').focus({preventScroll:true});
    pop.scrollTop=0;
    if(restore===true){
      pop.scrollTop=scroll;
      const last=list.querySelector('#cl-work-'+lesson.id);
      last?.focus({preventScroll:true});
      last?.scrollIntoView({block:'nearest'});
    }
  }
  function resume(){
    backGuide.hidden=false;
    const steps=phases(minutes);
    const body=block(), times=durations(resume), copy=el('div','cl-script'), reading=el('details','cl-explain',null,el('summary','',l('read')));
    copy.lang=lang?'en':'es';
    const all=el('details','cl-explain',null,el('summary','',l('fullGuide')));
    const pop=show(lesson.title[lang],body);
    pop.querySelector('h2').lang=lang?'en':'es';
    pop.classList.add('cl-workshop');
    backTo(pop,toBoard,l('openBoard'));
    const value=field=>lesson[field][lang];
    for(const key of lesson.sources){
      const [name,language,href]=readings[key], a=el('a','',name+' · '+language.toUpperCase()+' ↗');
      a.href=href;a.rel='noopener noreferrer';a.target='_blank';reading.append(a);
    }
    for(const [i,p] of steps.entries()){
      const b=button('phase-'+i,p.from+'–'+p.to+' min · '+headings[p.field][lang],()=>{step=i;all.open=false;draw();});
      all.append(b,text(value(p.field)));
    }
    all.lang=lang?'en':'es';
    function leave(){
      progress.delete(lesson.id);workshops.finish(lesson.id);backGuide.hidden=true;libraryView(true);
    }
    function draw(){
      const {field,from,to}=steps[step];
      if(step)progress.set(lesson.id,field);else progress.delete(lesson.id);
      const before=button('work-prev',t('prev'),()=>{step--;draw();},'prev');
      const next=primary('work-next',field==='exit'?l('finish'):t('next'),()=>{
        if(step===steps.length-1)leave();else{step++;draw();}
      },'go');
      const position=state(from+'–'+to+' min · '+(step+1)+' / '+steps.length);
      const heading=label(headings[field][lang]);
      const bar=el('progress');bar.max=minutes;bar.value=to;bar.setAttribute('aria-label',headings[field][lang]);
      before.disabled=step===0;
      const actions=row(before,next);
      copy.replaceChildren(bar,position,heading,text(value(field)));
      if(['concept','demonstrate'].includes(field)){
        copy.append(el('details','cl-explain',null,el('summary','',l('cheat')),text(value('simple'))));
      }
      if(field==='intro')copy.append(note(l('reminder')));
      if(field==='exit')copy.append(el('details','cl-explain',null,el('summary','',l('solution')),text(value('answer'))));
      const key=field==='extend'?lesson.second:['intro','concept'].includes(field)?'board':lesson.activity;
      if(field!=='exit'&&key!=='board'){
        const name=key==='live'&&demo?t('demo'):['live','traffic','nodes','privacy'].includes(key)?t(key):l(key);
        copy.append(button('run',name,()=>launch(key),'board'));
      }
      if(lesson.id==='mempool'&&field==='demonstrate'){
        copy.append(button('alternative',t('fit'),()=>launch('fit'),'replay'));
      }
      copy.append(actions);
      heading.tabIndex=-1;heading.focus({preventScroll:true});pop.scrollTop=0;
    }
    const goal=note(lesson.goal[lang]);goal.lang=copy.lang;
    body.append(times,goal,copy,button('work-board',l('openBoard'),toBoard,'board'),all,reading,
      row(button('work-index',l('index'),()=>libraryView(true),'book'),download()));
    draw();
  }
  function mini(key){
    const body=block(),result=output();
    if(key==='units'){
      const input=el('input');input.type='number';input.inputMode='numeric';input.min=0;input.max=1e8;input.step=1;
      input.setAttribute('aria-label','sats');
      const samples=row(...[1,1000,100000,1e8].map(n=>button('sat-'+n,nf.format(n),()=>{input.value=n;input.oninput();})));
      input.oninput=()=>{
        const v=input.valueAsNumber;
        result.textContent=Number.isInteger(v)&&v>=0&&v<=1e8?nf.format(v)+' sats = '+trim0(fix(v/1e8,8))+' BTC':l('unitsInfo');
      };
      input.value=1000;input.oninput();
      body.append(text(l('unitsInfo')),input,samples,result);
    }else if(key==='safe'){
      let i=0;
      function draw(){
        const next=button('safe-next',i===3?t('again'):t('next'),()=>{i=(i+1)%4;draw();});
        next.hidden=true;result.textContent='';
        const choices=[t('yes'),t('no')].map((s,k)=>button('safe-'+k,s,()=>{
          const right=(i===0)===(k===0);
          result.textContent=(right?t('success'):'')+' '+l('explainSafe'+i);
          result.classList.toggle('cl-ok',right);next.hidden=false;
          choices.forEach((b,j)=>select(b,k===j));
        }));
        body.replaceChildren(state((i+1)+' / 4'),text(l('safety')),label(l('safe'+i)),row(...choices),result,next);
      }
      draw();
    }else{
      let balance=8,count=0,phase=0;
      const bars=el('div','cl-balance');
      function draw(){
        const split=label('Ana · '+balance+'    /    Leo · '+(10-balance));
        bars.replaceChildren(...Array.from({length:10},(_,i)=>el('i',i<balance?'ana':'leo')));
        const move=(name,x)=>button('move-'+name,name+' → '+(x<0?'Leo':'Ana')+' · 2',()=>{
          if(balance+x<0||balance+x>10){result.textContent=l('noBalance');return;}
          balance+=x;count++;result.textContent='';draw();
        });
        body.replaceChildren(text(l('lnInfo')),split,bars,state(l('onchain')+' · '+phase),text(l('offchain')+' · '+count));
        if(phase===1)body.append(row(move('Ana',-2),move('Leo',2)));
        if(phase===2)body.append(text(l('closed')));
        body.append(result,button('channel-next',l(['openChannel','closeChannel','restart'][phase]),()=>{
          phase=(phase+1)%3;if(!phase){count=0;balance=8;}result.textContent='';draw();
        }));
      }
      draw();
    }
    show(l(key),body);
  }
  return {library:libraryView,resume,toBoard,mini,workshop(id){begin(lessons.find(d=>d.id===id)||lessons[4]);}};
}
