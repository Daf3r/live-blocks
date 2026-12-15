import {getLang} from './i18n.js';
import {word as t} from './class-text.js';
import {label as l} from './class-library.js';
import {chapters,offers,firstStep} from './class-model.js';
import {roles,diagram,simulation} from './class-simulation.js';
import {session,invitation} from './class-session.js';
import {exercise,variant,shuffle,bump,extensions} from './class-exercises.js';
import {series} from './class-history.js';
import {nf,fix,trim0} from './format.js';
import {icon} from './icons.js';
import {journeyIcon,teaching} from './class-hub.js';

const same=(a,b)=>a&&b&&a.length===b.length&&a.every((n,i)=>n===b[i]);
const select=(b,on)=>b.setAttribute('aria-pressed',String(on));
const quantities=v=>trim0(fix(v/100,2))+' sat/vB';
const liveQuestion=a=>({
  context:'#'+nf.format(a[1])+' → #'+nf.format(a[1]+1)+'\nA · '+nf.format(a[2])+' vB · '+quantities(a[3])+'\nB · '+nf.format(a[4])+' vB · '+quantities(a[5]),
  prompt:l('inBlock'),options:['A','B',t('both'),l('neither')]
});
const activityName=key=>['live','traffic','privacy','build','fit','nodes'].includes(key)?t(key):l(key);
export function activities({el,button,panel,qr,dialog,openTopic,level,setLevel,printCase,register,teach,role,plan,board,workshops,demo}){
  const block=(...kids)=>el('div','cl-flow',null,...kids);
  const row=(...kids)=>el('div','cl-flex',null,...kids);
  const text=value=>el('p','',value);
  const label=value=>el('strong','cl-message',value);
  const note=value=>el('p','cl-note',value);
  const state=value=>el('b','cl-state',value);
  const Fold=(name,...kids)=>el('details','cl-explain',null,el('summary','',name),...kids);
  const output=()=>{const a=el('div','cl-answer');a.setAttribute('role','status');return a;};
  const primary=(...args)=>{const b=button(...args);b.classList.add('cl-primary');return b;};
  const setFeedback=(target,good,body)=>{
    target.classList.toggle('cl-ok',good);target.textContent=(good?t('success')+' ':'')+body;
    target.scrollIntoView({block:'nearest'});
  };
  const go=key=>button('open-'+key,activityName(key),()=>launch(key),'go');
  let room=null, update=null, guestRole=-1, path=[], prediction=null, personal=null;
  const badge=button('room-status',l('group'),()=>invite(),'qr');
  const backGuide=button('back-guide',l('backGuide'),()=>teacher.resume(),'book');
  badge.hidden=backGuide.hidden=true;register(badge);register(backGuide);
  const teacher=teaching({el,button,show,block,row,primary,text,note,label,state,output,select,workshops,backGuide,
    center:()=>center(fromStart),plan,invite:()=>invite(),freeBoard:()=>board('intro')});
  function show(title,body){
    const p=panel(title,[body]);
    p.classList.add('cl-activity');
    return p;
  }
  function corner(pop){
    pop.querySelector('#cl-return').remove();
    pop.prepend(button('return',t('back'),()=>pop.close(),'cross',true));
  }
  function focus(n){n.tabIndex=-1;n.focus({preventScroll:true});n.closest('dialog')?.scrollTo(0,0);}
  let fromStart=false;
  function center(initial=false){
    fromStart=initial===true;
    const menu=block(note(l('journey')),journeyIcon());
    const pop=show(l('home'),menu);
    pop.classList.add('cl-home');corner(pop);
    if(fromStart&&!room){
      pop.querySelector('#cl-return').onclick=()=>dialog.close();
      pop.oncancel=e=>{e.preventDefault();dialog.close();};
    }
    const openTeachers=()=>{role(true);teacher.library();};
    const start=()=>{role(false);board('intro');};
    const featured=primary('featured',l('featured'),()=>{role(true);teacher.workshop('mempool');},'go');
    menu.append(featured);
    for(const [name,symbol,action] of [['teachers','board',openTeachers],['self','book',start],['lab','layers',hub]]){
      const b=button('home-'+name,l(name),action,symbol);
      b.classList.add('cl-home-item');
      b.removeAttribute('aria-label');
      b.querySelector('span').append(el('small','',l(name+'Desc')));
      b.append(icon('prev',16));menu.append(b);
    }
    menu.append(row(button('home-level',l('path')+' · '+l('d'+level()),()=>levels(()=>center(fromStart)),'layers'),
      button('home-live',t(demo?'demo':'live'),()=>{role(true);openTopic('live');},'pulse')));
  }
  function levels(back){
    const picks=[0,1,2].map(i=>{
      const b=button('depth-'+i,l('d'+i),()=>{setLevel(i);p.close();back?.();});
      b.append(note(l('desc'+i)));select(b,level()===i);return b;
    });
    const p=show(l('path'),block(...picks));p.classList.add('cl-levels');
  }
  function lesson(n){
    const unit=chapters[n], current=level(), [first,second]=unit.steps;
    const main=current===0?[l('tiny'+firstStep(unit.id)),t(first+'Try')]:
      current===1?[t(first+'Deep'),t(second+'Try')]:[l('more'+n),t(second+'Deep')];
    const secondLab=['classify','fees','nodes','packs','timeline','network','timeline','classify'][n];
    const body=block(row(button('change-depth',l('d'+current),()=>levels(()=>lesson(n)),'layers')),
      text(main[0]),text(main[1]),Fold(current===2?l('practice'):l('d2'),text(current===2?t(second+'Try'):l('more'+n))),
      row(go(extensions[n]),go(secondLab)),primary('try-topic',t('caseBtn'),()=>challenge(n),'quiz'));
    show(t(unit.title),body);
  }
  function hub(){
    const menu=el('div','cl-options');
    for(const name of ['network','timeline','channel','fees','packs','classify','safe','units','assessment'])menu.append(go(name));
    menu.append(button('shared',l('group'),()=>invite(hub),'qr'));
    show(l('lab'),menu).querySelector('#cl-return').onclick=center;
  }
  function launch(key){
    if(key==='network')return network();
    if(key==='timeline')return history();
    if(key==='fees')return feeLab();
    if(key==='packs')return construction();
    if(key==='classify')return order();
    if(key==='assessment')return challenge(null);
    if(key==='lab')return hub();
    if(key==='center')return center();
    if(key.startsWith('work-'))return teacher.workshop(key.slice(5));
    if(key==='workshop')return teacher.workshop();
    if(key==='guide'){role(true);return teacher.library();}
    if(['units','safe','channel'].includes(key))return teacher.mini(key);
    openTopic(key);
  }
  function protect(e){e.preventDefault();e.returnValue=true;}
  function stop(){
    window.removeEventListener('beforeunload',protect);
    room?.close();room=null;badge.hidden=true;update=null;
  }
  function requestExit(){
    if(!room?.connected||room.guest){dialog.close();return;}
    const keep=primary('keep',l('keepRoom'),()=>pop.close());
    const close=button('end',l('stop'),()=>{stop();dialog.close();});
    const pop=show(l('group'),block(text(l('confirmEnd')),row(keep,close)));
    pop.querySelector('#cl-return').hidden=true;
    keep.focus();
  }
  dialog.querySelector('#cl-close').onclick=requestExit;
  dialog.oncancel=e=>{if(e.defaultPrevented)return;e.preventDefault();requestExit();};
  window.addEventListener('pagehide',stop);
  dialog.addEventListener('close',()=>{stop();window.removeEventListener('pagehide',stop);},{once:true});
  function listen(pop,fn){
    update=event=>{if(pop.open&&pop.isConnected)fn(event);};
    const own=update;
    pop.addEventListener('close',()=>{if(update===own)update=null;},{once:true});
  }
  function connect(code,back){
    const loading=show(l('group'),text(l('connecting')));
    loading.addEventListener('close',()=>{if(room&&!room.connected)stop();},{once:true});
    room=session(code,event=>{
      if(['failure','ended','roomFull','roomGone'].includes(event)){
        const current=room.guest||loading.open||dialog.querySelector('.cl-room[open]');
        stop();
        if(current){
          const retry=event!=='roomGone'&&button('try-room',t('again'),()=>connect(code,back));
          show(l('group'),block(text(l(event)),retry,go('lab')));
        }
        else {
          badge.hidden=false;
          badge.querySelector('span').textContent=l(event);
          badge.setAttribute('aria-label',l(event));
        }
        return;
      }
      badge.hidden=false;badge.querySelector('span').textContent=l('group')+' · '+room.n;
      badge.setAttribute('aria-label',badge.textContent);
      if(event==='start'){
        window.addEventListener('beforeunload',protect);
        return invite(back);
      }
      if(room.guest&&event==='activity')return guest();
      update?.(event);
    });
  }
  function invite(back,code,resume=false){
    if(room?.guest)return guest();
    const body=block();
    const pop=show(l('group'),body);
    pop.classList.add('cl-room');
    if(!room?.connected){
      body.append(text(l('explain')),note(l('consent')),
        primary('connect',l(code!=null?'connect':'create'),()=>connect(code,back),'qr'));
      return;
    }
    const url=invitation(room.code,getLang()), count=state('');
    const notice=()=>count.textContent=l('count')+' · '+room.n+' / 60';
    notice();listen(pop,notice);
    const controls=qr(url,l('group'));
    const end=button('end',l('stop'),()=>{stop();pop.close();});
    if(resume){
      pop.querySelector('#cl-return').hidden=true;
      pop.oncancel=e=>{e.preventDefault();back();};
    }
    body.append(count,...controls.filter(Boolean),note(l('explain')),row(back?primary('start-poll',l(resume?'returnPoll':'vote'),back):go('network'),end));
  }

  function tally(target,a,options){
    target.replaceChildren();
    if(!room||!same(room.a,a)||!room.totals.length)return;
    const total=room.totals.reduce((x,v)=>x+v,0);
    // Los papeles se escogen en cada móvil. La sala desconoce el tamaño del equipo activo.
    const caption=a[0]===0?l('poll')+' · '+total+'   ·   '+l('count')+' · '+room.n:
      l(room.atClose!=null?'closedVotes':'poll')+' · '+total+' / '+(room.atClose??room.n);
    target.append(note(caption));
    if(total)room.totals.forEach((v,i)=>{
      const bar=el('meter');bar.max=total;bar.value=v;bar.setAttribute('aria-label',options[i]);
      target.append(el('div','cl-vote',null,el('span','',options[i]),bar,el('b','num',String(v))));
    });
  }
  function guest(){
    const {a,end}=room;
    const body=block();
    const pop=show(l('group'),body);
    pop.classList.add('cl-room');
    pop.querySelector('#cl-return').hidden=true;
    function leave(){stop();pop.close();}
    pop.oncancel=leave;
    if(a){
      const sim=a[0]===0, quiz=a[0]===1;
      const q=sim?simulation(a.slice(1)):quiz?exercise(a[1],a[2]):liveQuestion(a);
      const gate=el('div','cl-answers'), feedback=output(), stats=el('div','cl-stats');
      if(sim){
        const who=el('select');who.setAttribute('aria-label',l('role'));
        [l('all'),...roles()].forEach((v,i)=>{const opt=el('option','',v);opt.value=i-1;who.append(opt);});
        who.value=guestRole;
        who.onchange=()=>{guestRole=Number(who.value);refresh();};
        body.append(row(el('label','',l('role')+' ',who)),diagram(q),
          state(l('turn')+' · '+q.names[q.active]+(q.rate?' · '+q.rate+' sat/vB':'')));
      }else body.append(state(quiz?t(chapters[a[1]].title):l('predict')),text(q.context));
      body.append(label(q.prompt));
      if(q.note)body.append(text(q.note));
      const choices=q.options.map((v,i)=>button('vote-'+i,v,()=>room?.cast(i)));
      gate.append(...choices);
      body.append(gate,feedback,stats);
      function refresh(){
        const turn=!sim||guestRole===-1||guestRole===q.active;
        choices.forEach((b,i)=>{
          b.disabled=!turn||q.disabled===i||room.vote!==null||end!==null;
          select(b,room.vote===i);
        });
        feedback.textContent=end!==null?l('actual')+' · '+q.options[end]+(quiz?' · '+q.why:''):
          room.vote!==null?l('voted'):q.result?'':turn?l('respond'):l('waitTurn')+' '+q.names[q.active]+'.';
        if(end!==null)tally(stats,a,q.options);
      }
      refresh();listen(pop,refresh);
    }else body.append(text(l('waiting')));
    body.append(button('leave',l('leave'),leave));
  }

  function network(){
    const body=block(), pop=show(l('network'),body);
    pop.classList.add('cl-network');corner(pop);
    function draw(first=false){
      const m=simulation(path), a=[0,...path], stats=el('div','cl-stats');
      const prompt=label(m.prompt);
      const choice=m.options.map((v,i)=>{
        const b=button('action-'+i,v,()=>{
          path.push(i);
          if(path.length===7)path.push(Math.floor(Math.random()*2));
          draw();
        });
        b.disabled=i===m.disabled;return b;
      });
      const caption=l('sim')+' · '+m.phase+' '+l('of')+' 4';
      const heading=note(caption+(path.length?' · '+m.names[m.active]+' · '+m.rate+' sat/vB':''));
      const tools=row(button('reset',l('restart'),()=>{path=[];draw();},'replay'),
        button('invite',l(room?'group':'invite'),()=>invite(network,undefined,!!room),'qr'));
      tools.classList.add('cl-scene-tools');
      const graph=diagram(m);graph.setAttribute('aria-hidden','false');graph.setAttribute('role','img');
      graph.setAttribute('aria-label',m.names.join(', ')+(m.detail.length?'. '+m.detail.join('. '):''));
      body.replaceChildren(heading,graph,prompt);
      if(m.note)body.append(text(m.note));
      if(choice.length)body.append(el('div','cl-answers',null,...choice));
      else body.append(button('other-miner',l('retryMiner'),()=>{path[7]=1-path[7];draw();},'compare'));
      if(m.detail.length)body.append(Fold(t('data'),text(m.detail.join(' · ')),note(l('simplified'))));
      if(room?.connected){
        body.append(stats);
        if(!same(a,room.a))room.post(a);
        else tally(stats,a,m.options);
        listen(pop,()=>tally(stats,a,m.options));
      }
      body.append(tools);
      if(!first)focus(prompt);
    }
    draw(true);
  }


  // Un reto de dos rondas o una evaluación con los ocho temas en orden variable.
  // Cuenta solo el primer intento. Los fallos se pueden corregir antes de seguir.
  function challenge(topic){
    const final=topic===null, order=final?shuffle(chapters.map((_,i)=>i)):[topic,topic];
    const wrong=new Set();
    let index=0,previous,seed,sharing=false;
    function render(resume=false){
      const n=order[index];
      if(!resume){seed=variant(n,previous);previous=seed;}
      const q=exercise(n,seed),a=[1,n,seed], reason=output(),stats=el('div','cl-stats');
      const progress=final?(index+1)+' / 8':l('round')+' '+(index+1)+' / 2';
      const prompt=label(q.prompt),context=text(q.context);context.id='cl-condition';
      const body=block(state(progress+' · '+t(chapters[n].title)),context,prompt);
      body.classList.add('cl-problem');
      const pop=show(final?l('assessment'):t('caseLink'),body);
      const goNext=primary('case-more',index<order.length-1?t('next'):final?t('check'):l('repeat'),()=>{
        if(index===order.length-1){
          if(!final){index=0;render();return;}
          const results=block(state(l('progress')),label((8-wrong.size)+' / 8'));
          if(wrong.size)results.append(text(l('review')),...[...wrong].map(j=>button('missed-'+j,t(chapters[j].title),()=>lesson(j),'book')));
          results.append(row(button('retry-final',t('again'),()=>challenge(null),'replay'),go('network')));
          show(l('complete'),results);return;
        }
        index++;render();
      },'go');
      goNext.hidden=true;
      let resolved=false;
      const options=q.options.map((name,i)=>button('case-'+i,name,()=>{
        if(resolved)return;
        const right=i===q.right;
        if(!right)wrong.add(n);
        else{
          resolved=true;goNext.hidden=false;
          if(sharing&&room&&same(a,room.a))room.finish(i);
        }
        options.forEach((b,j)=>{select(b,j===i);b.disabled=right;});
        setFeedback(reason,right,right?q.why:q.hints[i]);
        if(right)goNext.focus();
      }));
      const picks=el('div','cl-answers',null,...options);
      picks.setAttribute('role','group');picks.setAttribute('aria-label',q.prompt);
      body.append(picks,reason,goNext);
      if(teach()){
        const poll=button('ask-group',l(room?'vote':'invite'),()=>{
          if(!room){invite(()=>{sharing=true;render(true);});return;}
          sharing=true;render(true);
        },'qr');
        if(room&&sharing){
          body.append(stats);
          if(resume&&same(a,room.a)){
            tally(stats,a,q.options);
            if(room.end!==null){
              resolved=true;goNext.hidden=false;
              options.forEach((b,j)=>{select(b,j===room.end);b.disabled=true;});
              setFeedback(reason,true,q.why);
            }
          }else room.post(a);
          listen(pop,()=>tally(stats,a,q.options));
          body.append(button('see-invite',l('group'),()=>invite(()=>render(true),undefined,true),'qr'));
        }else body.append(poll);
      }
      if(!final)body.append(button('sheet',l('sheet'),()=>printCase(chapters[n]),'book'));
      focus(prompt);
    }
    render();
  }

  // Conservar solo las dos piezas elegidas mientras la captura siga vigente. La verificación
  // se apoya en resultOf(), que descarta muestras incompletas, saltos y cambios de servidor.
  function predict(frame,read,practice=null){
    // Practicar mantiene las letras A y B de la comparación que ya está en pantalla.
    // No envía votos a una sala ni revela la elección del docente.
    let p=practice?personal:prediction;
    if(!frame?.height||frame.partial){
      show(l('predict'),block(text(l('missing')),go('timeline')));return;
    }
    if(p?.frame!==frame||practice&&practice.some((piece,i)=>p.pair[i]!==piece)){
      const pieces=practice||frame.pieces.filter(p=>p.size>0&&p.rate!=null).sort((a,b)=>a.rate-b.rate);
      if(pieces.length<2||pieces.some(piece=>piece.rate==null)){
        show(l('predict'),block(text(l('missing')),go('timeline')));return;
      }
      const pair=[pieces[0],pieces.at(-1)];
      p={frame,pair,a:[2,frame.height,...pair.flatMap(p=>[p.size,Math.round(p.rate*100)])],pick:null};
      if(practice)personal=p;else prediction=p;
    }
    const {a,pair}=p,q=liveQuestion(a);
    const body=block(state(t(demo?'demo':'live')),text(q.context),label(q.prompt));
    const pop=show(l('predict'),body);
    pop.classList.add('cl-forecast');
    const stats=el('div','cl-stats'), status=output();
    const buttons=q.options.map((name,i)=>button('predict-'+i,name,()=>{p.pick=i;refresh();}));
    const share=button('ask-group',l(room?'vote':'invite'),()=>{
      const open=()=>{if(!read().arrived)room.post(a);predict(frame,read);};
      if(room)open();else invite(open);
    },'qr');
    body.append(el('div','cl-answers',null,...buttons),status);
    if(!practice)body.append(stats,share);
    body.append(go('timeline'));
    let sent=false;
    function refresh(){
      const {news,arrived}=read();
      const hit=pair.map(piece=>news?.included.has(piece.id));
      const result=hit[0]?hit[1]?2:0:hit[1]?1:3;
      const closed=news||arrived;
      buttons.forEach((b,i)=>{select(b,p.pick===i);b.disabled=!!closed;});
      const sharing=!practice&&room&&same(a,room.a);
      share.hidden=!!closed||!!sharing;
      const own=p.pick!==null?l('prediction')+' · '+q.options[p.pick]+'\n':'';
      const message=own+(news?l('actual')+' · '+q.options[result]+' · #'+nf.format(news.height):arrived?l('unverified'):l('pending'));
      if(status.textContent!==message)status.textContent=message;
      if(news&&sharing&&!sent&&room.end===null){sent=true;room.finish(result);}
      if(sharing)tally(stats,a,q.options);
    }
    refresh();listen(pop,refresh);
    const timer=setInterval(refresh,1100);
    pop.addEventListener('close',()=>clearInterval(timer),{once:true});
    return pair;
  }

  function order(){
    const body=block(text(l('order'))), timeline=el('ol','cl-sequence'), set=block(), outcome=output();
    const pop=show(l('classify'),body);
    let step=0;
    for(const i of shuffle([0,1,2,3,4])){
      const b=button('step-'+i,l('order'+i),()=>{
        if(i!==step){setFeedback(outcome,false,t(['sendLead','sendHint','verifyLead','minePLead','minePResult'][step]));return;}
        timeline.append(el('li','',l('order'+i)));step++;b.hidden=true;
        outcome.textContent=step===5?t('minePResult'):'';
        (set.querySelector('button:not([hidden])')||again).focus();
      });
      set.append(b);
    }
    const again=button('retry',l('restart'),order,'replay');
    body.append(timeline,set,outcome,again);
    return pop;
  }

  function construction(){
    const body=block(text(l('multi'))), stats=output(), outcome=output(), choices=row(), list=block();
    const found=new Set(), pieces=new Set();
    function count(){
      const arr=Array.from(pieces).sort();
      const size=arr.reduce((total,key)=>total+offers[key].size,0);
      const fees=arr.reduce((total,key)=>total+offers[key].rate*offers[key].size,0);
      stats.textContent=size+' / 400 vB · '+fees+' sats';
      return {key:arr.join(' + '),size,fees};
    }
    for(const [key,o] of Object.entries(offers)){
      const b=button('piece-'+key,key+' · '+o.size+' vB · '+o.size*o.rate+' sats',()=>{
        if(!pieces.delete(key))pieces.add(key);
        select(b,pieces.has(key));count();outcome.textContent='';
      });
      select(b,false);choices.append(b);
    }
    const check=primary('check',l('check'),()=>{
      const {key,size,fees}=count();
      if(size!==400||found.has(key)){
        setFeedback(outcome,false,l(size<400?'small':size>400?'max':'again'));return;
      }
      found.add(key);list.append(text(key+' · '+fees+' sats'));
      setFeedback(outcome,true,l('possible')+' '+found.size+' / 2');
      if(found.size===2){list.append(note(t('feeRateDeep')));check.hidden=true;}
      pieces.clear();for(const b of choices.children)select(b,false);count();
    });
    count();body.append(choices,stats,check,outcome,list,button('reset',l('restart'),construction,'replay'));
    show(l('packs'),body);
  }

  function feeLab(){
    const body=block(text(l('feeDemo'))), answer=output(), targets=row();
    for(const [i,target] of [2,4,8].entries()){
      const b=button('bump-'+i,l(['patient','compare','urgent'][i])+' · '+target+' sat/vB',()=>{
        for(const child of targets.children)select(child,child===b);
        const {replacement,child}=bump(target);
        answer.replaceChildren(state('RBF · '+l('bump')),
          text(replacement+' sats ÷ 200 vB = '+target+' sat/vB'),
          state('CPFP · '+l('child')+' · '+child+' sats'),
          text('(200 + '+child+') sats ÷ 300 vB = '+target+' sat/vB'));
      });
      targets.append(b);
    }
    targets.children[1].click();
    body.append(targets,answer,text(l('more3')),note(l('simOnly')),go('traffic'));
    show(l('fees'),body);
  }

  function history(){
    const dates=row(), body=block(), pop=show(l('timeline'),block(dates,body,note(l('history'))));
    let which=2,index=0,explanation='';
    function render(){
      [...dates.children].forEach((b,i)=>select(b,i===which));
      const blocks=series[which], entry=blocks[index];
      const btc=v=>trim0(fix(v/1e8,8))+' BTC';
      const previous=blocks[index-1];
      const time=new Date(entry.timestamp*1000).toISOString().slice(0,19).replace('T',' ')+' UTC';
      const data=el('dl','cl-facts');
      const diff=previous?entry.timestamp-previous.timestamp:0;
      for(const [name,value] of [
        ['TX',nf.format(entry.count)],[l('median'),entry.median+' sat/vB'],[l('subsidy'),btc(entry.reward-entry.fees)],
        [t('feesUnit'),btc(entry.fees)],[l('reward'),btc(entry.reward)]]){
        data.append(el('dt','',name),el('dd','num',value));
      }
      const title=label('#'+nf.format(entry.height));
      body.replaceChildren(title,note(time+(diff?' · +'+Math.floor(diff/60)+' min '+diff%60+' s':'')),data);
      if(explanation)body.append(text(explanation));
      if(index<2){
        const options=index?[t('yes'),t('no')]:[l('same'),l('half')];
        body.append(state(l('prediction')),text(l(index?'nextFee':'forecast')),
          row(...options.map((v,i)=>button('history-'+i,v,()=>{
            const next=blocks[index+1];
            const right=index?Number(next.fees<=entry.fees):Number(next.reward-next.fees<entry.reward-entry.fees);
            const compare=index?[entry.fees,next.fees]:[entry.reward-entry.fees,next.reward-next.fees];
            explanation=(i===right?t('success')+' ':'')+l('actual')+' · '+options[right]+'\n'+compare.map(btc).join(' → ');
            index++;render();
          }))));
      }else body.append(text(l('historyTip')),button('history-again',t('again'),()=>{index=0;explanation='';render();},'replay'));
      body.append(Fold(l('halving'),text(l('more5')),note(entry.id)));
      focus(title);
    }
    [2020,2023,2024].forEach((year,i)=>dates.append(button('year-'+year,String(year),()=>{
      which=i;index=0;explanation='';render();
    })));
    render();return pop;
  }
  return {demo,center,hub,levels,lesson,launch,challenge,invite,predict,teacher,resetPrediction(){prediction=personal=null;}};
}
