// Aula. Modal opaco y cargado bajo demanda. La red sigue funcionando detrás
// de la pizarra. Ninguna anotación ni selección se guarda en el navegador.
import { T, getLang } from './i18n.js';
import { nf, fmtHM, trim0, fix } from './format.js';
import { icon } from './icons.js';
import { createBoard } from './class-board.js';
import { word as t } from './class-text.js';
import { classLink, topics, topicFor, tasks, slot, snapshot, resultOf, examplePair, packResult, offers, traffic } from './class-model.js';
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

export async function open({el,lesson,read,demo,reduce}) {
  const s={topic:topicFor(lesson),teach:topicFor(lesson)==='live',i:0,reveal:false,numbers:false,
    marked:[],frame:null,held:false,zoom:false,layer:'fee',spot:'',tool:'point',picks:[],level:1,rate:2};
  let stale=false,answer='',busy=false,news=null,arrived=false,asked=false,previous=false;
  let item=null, tutor=false, minutes=60, checkingUntil=0;
  const saved=new Map();
  const button=buttons(el);
  const dialog=el('dialog');dialog.id='classroom';dialog.setAttribute('aria-label',T`Aprender`);
  dialog.onkeydown=e=>e.stopPropagation();
  const root=el('div','cl-root');
  const demoLabel=el('b','cl-state');
  const brand=el('div','cl-brand',null,el('span','logo',null,...Array.from({length:4},()=>el('i'))),el('b','','LIVE·BLOCKS'));
  const select=el('select','cl-select');select.setAttribute('aria-label',t('topic'));select.id='cl-topic';
  for(const name of topics)select.add(new Option(name==='live'&&demo?t('demo'):t(name),name));
  select.onchange=()=>switchTo(select.value);
  const exp=button('teach',t('teach'),()=>role(true),'board');
  const play=button('practice',t('practice'),()=>role(false),'hand');
  const modes=el('div','cl-modes',null,exp,play);
  const plan=button('plan',t('plan'),showPlan,'clock');
  const duration=n=>n+' min';
  function updatePlan(){
    plan.querySelector('span').textContent=duration(minutes);
    plan.title=t('plan')+' · '+duration(minutes);
    plan.setAttribute('aria-label',plan.title);
  }
  updatePlan();
  const share=button('share',t('share'),()=>showCode(),'qr',true);
  const full=button('full',t('project'),async()=>{
    try{
      if(document.fullscreenElement===document.documentElement&&previous){await document.exitFullscreen();previous=false;}
      else if(!document.fullscreenElement){await document.documentElement.requestFullscreen();previous=true;}
    }catch{full.hidden=true;}
  },'expand',true);
  full.hidden=!document.fullscreenEnabled||!!document.fullscreenElement;
  const onFull=()=>change(full,document.fullscreenElement?t('regular'):t('project'));
  const exit=button('close',T`Cerrar`,()=>dialog.close(),'cross',true);
  const head=el('div','cl-head',null,brand,select,modes,el('div','cl-window',null,plan,share,full,exit));
  const progress=el('span','cl-progress'),question=el('h2','cl-question');
  question.id='cl-title';question.setAttribute('aria-live','polite');
  const numbers=button('digits',t('data'),()=>{s.numbers=!s.numbers;paintUI();},'ruler');
  const top=el('div','cl-top',null,el('div','cl-line',null,demoLabel,progress,numbers),question);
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
  const hold=button('hold',t('freeze'),()=>{if(s.held)resume();else fixFrame();paintUI();},'pause');
  const pair=button('pair',t('selectPair'),()=>{if(fixFrame()){s.marked=examplePair(s.frame)||[];s.zoom=false;s.tool='point';paintUI();}},'compare');
  const plus=button('zoom',t('zoom'),()=>{s.zoom=!s.zoom;paintUI();},'search',true);
  const another=button('other',t('choose'),()=>{
    if(!fixFrame())return;
    const pieces=s.frame.pieces,index=pieces.indexOf(s.marked.at(-1));
    mark(index<0?pieces.reduce((p,q)=>p.s>=q.s?p:q):pieces[(index+1)%pieces.length]);
  },'locate');
  const evidence=button('result',t('blockEvent'),()=>{asked=!asked;paintUI();},'report');
  const liveTools=el('div','cl-live',null,hold,another,pair,plus,layers,evidence);
  const drawTools=['point','laser','pen','high'].map((key,index)=>button(key,t(['point','laser','draw','high'][index]),()=>{
    s.tool=key;s.spot='';paintUI();
  },key));
  const undo=button('undo',t('undo'),null,'undo',true);
  const clear=button('clear',t('clear'),()=>board.clear(),'eraser',true);
  const tools=el('div','cl-pen',null,...drawTools,undo,clear);
  tools.setAttribute('role','group');tools.setAttribute('aria-label',t('tools'));
  const more=button('why',t('extra'),()=>{tutor=!tutor;paintUI();},'book');
  const notes=el('div','cl-notes');notes.id='cl-notes';
  more.setAttribute('aria-controls',notes.id);
  const status=el('div','cl-feedback');status.setAttribute('role','status');status.setAttribute('aria-atomic','true');
  const back=button('prev',t('prev'),()=>{s.i--;resetStep();paintUI(true);},'prev');
  const choice=ids.map((_,i)=>button('answer-'+i,'',()=>respond(i)));
  const next=button('next',t('reveal'),advance,'go');
  const actions=el('div','cl-actions',null,back,...choice,next);
  const foot=el('div','cl-bottom',null,status,actions);
  const tray=el('div','cl-tray',null,liveTools,tools,more);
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
  root.append(head,top,area,tap,ranges,tray,notes,foot);dialog.append(root);
  document.body.append(dialog);
  let board;
  try{
    dialog.showModal();
    board=createBoard({surface,canvas:pic,ink,s,act:onPiece,undo,freeze:fixFrame,reduce:()=>reduce.matches||document.documentElement.classList.contains('eco')});
    document.addEventListener('fullscreenchange',onFull);
    if(s.topic==='live')tick();
    paintUI();
    const interval=setInterval(tick,1150);
    try { await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true})); }
    finally { clearInterval(interval); }
  } finally {
    document.removeEventListener('fullscreenchange',onFull);
    board?.stop();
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
    answer='';s.reveal=false;s.spot='';s.tool='point';tutor=false;
  }
  function fresh(){
    s.i=0;resetStep();s.picks=[];s.level=1;s.rate=2;
  }
  function role(teach){
    if(s.teach===teach)return;
    s.teach=teach;resetStep();
    if(s.topic==='live'){
      s.i=0;
      if(!teach)makePair();
    }
    paintUI();
  }
  function switchTo(topic){
    const {i,picks,rate,level,reveal,teach}=s;
    saved.set(s.topic,{i,picks,rate,level,reveal,teach});
    s.topic=topicFor(topic);
    fresh();
    const prior=saved.get(s.topic);
    if(prior)Object.assign(s,prior,{teach,reveal:prior.teach===teach&&prior.reveal});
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
    s.held=false;s.marked=[];s.zoom=false;s.tool='point';s.frame=null;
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
  function onPiece(p) {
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
    if(index!==item[2]){answer='try';paintUI();return;}
    s.reveal=true;answer='success';s.spot='';paintUI(true);
    next.focus({preventScroll:true});
  }
  function advance(){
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
    if(next.hidden)choice[0].focus({preventScroll:true});
  }
  function paintUI(animate=false){
    const {topic,teach,held,frame,numbers:details,reveal,marked,i}=s;
    const live=topic==='live', fit=topic==='fit', build=topic==='build', congestionMode=topic==='traffic';
    const dual=topic==='nodes'||topic==='privacy', qa=live&&!teach;
    const ended=fit&&i===4, data=tasks[topic], above=frame?.partial;
    const hasFrame=!!frame;
    item=lessonTask();
    select.value=topic;
    pressed(exp,teach);pressed(play,!teach);pressed(numbers,details);
    change(numbers,t(details?'hide':'data'));
    numbers.hidden=dual||congestionMode;
    plan.hidden=!teach;
    root.classList.toggle('cl-student',!teach);
    demoLabel.textContent=live?[demo?t('sim'):'',stale&&!held?t('offline'):held?t('capture')+' · '+fmtHM(frame.at,true):demo?'':t('now')].filter(Boolean).join(' · '):t('sim');
    demoLabel.classList.toggle('cl-on',live&&!held&&!stale&&!demo);
    progress.textContent=data||qa?t('step')+' '+(i+1)+' / '+(data?.length||2):'';
    if(live&&teach&&hasFrame)progress.textContent=(frame.height!=null?'#'+nf.format(frame.height):'')+(details&&frame.count!=null?' · '+nf.format(frame.count)+' tx':'');
    const prompt=live?(qa?item?.[0]||(!frame?'loading':'tooFew'):marked.length?'what':'inspect'):
      build?'goal':congestionMode?'goalTraffic':item[0];
    if(question.textContent!==t(prompt))question.textContent=t(prompt);
    left.textContent=dual?t(topic==='nodes'?'node':'example')+' A':live?t('poolSample'):t('waiting');
    right.textContent=dual?t(topic==='nodes'?'node':'example')+' B':ended?t('mined'):live&&above?t('sample'):t('candidate');
    if(congestionMode){
      const q=traffic(s.level,s.rate);
      left.textContent+=' · '+q.outside.length;
      right.textContent+=' · '+q.inside.length+'/9';
    }
    surface.classList.toggle('cl-sealed',ended);
    surface.classList.toggle('cl-draw',teach&&s.tool!=='point');
    surface.classList.toggle('cl-zoomed',live&&s.zoom);
    surface.querySelector('.cl-dir').hidden=topic==='privacy'||live&&s.zoom;
    caption.hidden=live&&s.zoom;
    empty.hidden=!live||hasFrame;
    empty.textContent=t(stale?'offline':'loading');
    // Alternativa al dibujo para lector de pantalla. Los botones permiten responder sin arrastrar.
    let sceneText='';
    if(topic==='nodes')sceneText=left.textContent+' · P. '+right.textContent+' · '+(i?'P':t('noPayment'));
    if(topic==='privacy')sceneText=left.textContent+' · X, X. '+right.textContent+' · X, Y.';
    if(fit)sceneText=right.textContent+' · '+(slot(i,reveal)||t('slotFree'));
    if(live)sceneText=marked.map((p,j)=>[ids[j],size(p.size),rate(p.rate),age(p.seconds)].join(' · ')).join('. ');
    pic.setAttribute('aria-label',[t('drawArea'),question.textContent,sceneText||left.textContent+' · '+right.textContent].join(' '));
    row.hidden=live||dual||congestionMode;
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
    hold.hidden=pair.hidden=another.hidden=!teach;
    for(const b of [hold,pair,another,layers])b.disabled=!frame;
    change(hold,t(held?'backLive':'freeze'));
    if(held&&demo)change(hold,t('backDemo'));
    change(another,t(marked.length?'other':'choose'));
    plus.hidden=!marked.length||!teach;
    change(plus,t(s.zoom?'unzoom':'zoom'));pressed(plus,s.zoom);
    evidence.hidden=!held||!arrived||!teach;
    pressed(evidence,asked);
    tools.hidden=!teach;
    drawTools.forEach((b,n)=>{pressed(b,s.tool===['point','laser','pen','high'][n]);});
    more.setAttribute('aria-expanded',String(tutor));
    notes.hidden=!tutor;
    notes.textContent=[teach?t('discuss'+titleFor(topic)):'',t('extra'+titleFor(topic)),
      teach&&minutes===90?t('extend'+titleFor(topic)):''].filter(Boolean).join(' ');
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

  function panel(title,children){
    const h=el('h2','',title);h.id='cl-panel-title';
    const close=button('return',t('back'),()=>pop.close(),'prev');
    const pop=el('dialog','cl-pop',null,h,...children,close);
    pop.setAttribute('aria-labelledby',h.id);
    pop.onclose=()=>{busy=false;pop.remove();tick();};
    busy=true;dialog.append(pop);pop.showModal();
    return pop;
  }
  function showCode(){
    const name=s.topic==='live'?'fit':s.topic;
    const url=classLink(location.origin,location.pathname,name,getLang());
    if(!url)return;
    const grid=classQR(url);
    const qr=el('canvas','cl-qr');
    if(grid){
      qr.width=qr.height=(grid.length+8)*8;
      const ctx=qr.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,qr.width,qr.height);ctx.fillStyle='#090909';
      grid.forEach((r,y)=>r.forEach((v,x)=>{if(v)ctx.fillRect(32+x*8,32+y*8,8,8);}));
      qr.setAttribute('role','img');qr.setAttribute('aria-label','QR · '+t(name));
    }
    const link=el('input');link.value=url;link.readOnly=true;link.setAttribute('aria-label',t('share'));
    const copy=button('copy',t('copy'),async()=>{
      try{await navigator.clipboard.writeText(url);change(copy,t('copied'));}
      catch {link.focus();link.select();}
    },'share');
    panel(t('handout'),[el('strong','',t(name)),grid&&qr,link,el('p','',t('only')),copy]);
  }
  function showPlan(){
    const entries=el('div','cl-plan');
    const choices=[60,90].map(n=>button('time-'+n,duration(n),()=>{
      minutes=n;updatePlan();refresh();paintUI();
    }));
    const times=el('div','cl-modes',null,...choices);
    times.setAttribute('role','group');times.setAttribute('aria-label',t('duration'));
    const guide=el('a','cl-guide',t('guidePdf'));
    guide.href=new URL('../aula.pdf',import.meta.url).href;
    guide.download='Live-Blocks-clase.pdf';
    const pop=panel(t('plan'),[times,el('p','',t('pace')),entries,guide]);
    function refresh(){
      const span=minutes/topics.length;
      choices.forEach((b,i)=>pressed(b,minutes===(i?90:60)));
      entries.replaceChildren(...topics.map((name,n)=>{
        const b=button('lesson-'+name,name==='live'&&demo?t('demo'):t(name),()=>{
          switchTo(name);tutor=true;paintUI();pop.close();
        });
        b.prepend(el('b','num',n*span+'–'+duration((n+1)*span)));
        b.append(el('small','',t((minutes===90?'extend':'discuss')+titleFor(name))));
        if(name===s.topic)b.setAttribute('aria-current','step');
        return b;
      }));
    }
    refresh();
  }
}
