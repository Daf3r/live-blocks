// Aprender: portada de las clases y la clase en pantalla. Se carga al abrirla.
// Poco a la vista: el paso, su dibujo y tres botones. Las notas de quien da la clase salen solo al pedirlas.
import {getLang} from './i18n.js';
import {icon} from './icons.js';
import {lessons,find,starts} from './play-lessons.js';
import {drawScene,picture} from './play-art.js';
import {games} from './play-games.js';
import {whereIs} from './play-model.js';

export function loadStyles(){
  if(document.getElementById('play-style'))return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const link=document.createElement('link');
    link.id='play-style';link.rel='stylesheet';link.href=new URL('../play.css',import.meta.url).href;
    link.onload=resolve;link.onerror=e=>{link.remove();reject(e);};
    document.head.append(link);
  });
}
// Al cerrar devuelve qué abrir después: 'center' son los talleres.
const linked=id=>[find(id.replace(/^play-?/,'')),+(/^#step-(\d{1,2})$/.exec(location.hash)?.[1]||1)-1];
export async function open({el,lesson,read,demo}){
  // En portugués y francés las clases salen en español, y la portada lo dice.
  const lang=getLang()==='en'?1:0,L=pair=>pair[lang];
  const only={pt:'Por enquanto, as aulas estão em espanhol e inglês.',fr:'Pour l’instant, les cours sont en espagnol et en anglais.'}[getLang()];
  const dialog=el('dialog');dialog.id='play';dialog.lang=lang?'en':'es';
  dialog.setAttribute('aria-label',L(['Clases','Classes']));
  dialog.onkeydown=key;
  const root=el('div','pl-root');dialog.append(root);
  let current=null,at=0,part=null,then=null,projected=false,clock=null;
  // Solo mientras esto está abierto: hasta dónde llegó en cada clase, qué contestó al empezar y el pago adoptado.
  const reached=new Map(),said=new Map();
  let chosen=null,seen=null,follow=null,asking=false;
  const memo=new Map();         // lo que un paso le deja a otro de la misma clase
  const pet={
    get:()=>chosen,
    set(p){chosen=p;seen=null;follow??=setInterval(pet.where,2000);},
    // Una vez dentro de un bloque ya no cambia. Se mira lo que la app ya tiene: no se pide nada a la red.
    where(){
      if(!chosen||seen?.at==='block')return seen;
      const {frame,mined,meta}=read();
      return seen=whereIs(chosen.id,{next:frame&&[...frame.board.tiles.values()].map(t=>t.e),waiting:frame?.waiting,mined:mined||[],height:meta?.height})||seen;
    }
  };

  function button(text,run,cls='',symbol){
    const b=el('button',cls,null,symbol&&icon(symbol,20),el('span','',text));
    b.type='button';b.onclick=run;return b;
  }
  const art=(cls='')=>{const c=el('canvas','pl-art '+cls);c.setAttribute('role','img');return c;};
  // La dirección siempre dice dónde estás: al recargar o compartirla se vuelve al mismo paso.
  function place(){
    const q=new URLSearchParams(location.search);
    q.set('learn',current?'play-'+current.id:'play');
    history.replaceState(history.state,'',location.pathname+'?'+q+(current&&at?'#step-'+(at+1):''));
  }
  // Atrás del navegador o del teléfono: de la clase a la portada y de la portada a la app.
  // El camino va en history.state para que también sirva tras recargar.
  const trail=[...history.state?.play||[]];let landed=null;
  function enter(from){
    history.replaceState({...history.state,play:[...trail]},'');
    trail.push(from);
    history.pushState({...history.state,play:[...trail]},'',location.href);
  }
  function pop(){
    const to=history.state?.play;
    if(landed)return landed();
    if(!to)return;                                   // cambió solo el #: no es un paso atrás
    if(to.length>trail.length){const q=linked(new URLSearchParams(location.search).get('learn')||'');if(q[0]){trail.push('home');start(...q);}return;}
    let from;while(trail.length>to.length)from=trail.pop();
    if(from==='app')dialog.close();else if(from)home();
  }
  const up=()=>trail.at(-1)==='home'?history.back():home();
  const stop=()=>{clearInterval(clock);clock=null;};
  const exit=()=>button(L(['Salir','Exit']),()=>dialog.close(),'pl-exit','cross');

  // ---------- Portada ----------
  function home(){
    stop();if(current)reached.set(current.id,at);current=null;part=null;place();
    const title=el('h2','pl-title',L(['¿Qué quieres entender hoy?','What do you want to understand today?']));title.tabIndex=-1;
    const cards=lessons.map(l=>{
      const cover=drawScene(el('canvas'),l.cover[0],l.cover[1],lang);cover.setAttribute('aria-hidden','true');
      const b=el('button','pl-card',null,cover,el('span','pl-card-text',null,el('b','',L(l.t)),el('span','',L(l.d)),el('i','',L([`${l.min} min en grupo`,`${l.min} min in a group`])+(reached.get(l.id)?L([` · sigue en el paso ${reached.get(l.id)+1}`,` · continue at step ${reached.get(l.id)+1}`]):''))));
      b.type='button';b.onclick=()=>{enter('home');start(l,reached.get(l.id));};return b;
    });
    root.className='pl-root pl-home';
    root.replaceChildren(el('header','pl-head',null,el('span','pl-name',L(['Aprender','Learn'])),exit()),
      el('div','pl-main-area',null,title,el('p','pl-line',L(['No hace falta saber de Bitcoin. Hazlo por tu cuenta o con un grupo.','No Bitcoin knowledge needed. Do it on your own or with a group.'])),
        only&&Object.assign(el('p','pl-small',only),{lang:getLang()}),el('div','pl-cards',null,...cards),
        el('div','pl-also',null,el('span','',L(['¿Quieres más detalle? Hay 12 talleres y una pizarra con la red en vivo.','Want more detail? There are 12 workshops and a board with the live network.'])),button(L(['Ver los talleres','See the workshops']),()=>{then='center';dialog.close();},'','board'))));
    dialog.scrollTop=0;title.focus({preventScroll:true});
  }

  // ---------- La clase ----------
  function start(l,step=0){current=l;at=Math.max(0,Math.min(l.steps.length-1,step));asking=!at&&!said.has(l.id);show();}
  const minutes=n=>n+' min';
  let notes,note,back,forward;
  function show(focus=true){
    stop();place();
    if(at)asking=false;
    const step=asking?{kind:'ask',min:current.steps[0].min,t:current.ask.t,notes:[['Cada persona se guarda su respuesta. Al terminar se repite la pregunta.','Everyone keeps their answer. The question comes back at the end.']]}:current.steps[at],begin=starts(current)[at];
    root.className='pl-root pl-class';
    const bar=el('nav','pl-bar',null,...current.steps.map((s,i)=>{
      const b=el('button','',null,el('i'));b.type='button';b.style.flexGrow=s.min;
      b.title=(i+1)+'. '+L(s.t)+' · '+minutes(s.min);b.setAttribute('aria-label',b.title);
      if(i===at)b.setAttribute('aria-current','step');
      b.classList.toggle('pl-past',i<at);b.onclick=()=>{at=i;asking=false;show();};return b;
    }));
    bar.setAttribute('aria-label',L(['Pasos de la clase','Class steps']));
    const title=el('h2','pl-title',L(step.t));title.tabIndex=-1;
    note=el('aside','pl-notes',null,el('b','',L([`Si enseñas a un grupo · ${minutes(step.min)}, del ${begin} al ${begin+step.min}`,`If you teach a group · ${minutes(step.min)}, from ${begin} to ${begin+step.min}`])),el('ul','',null,...step.notes.map(n=>el('li','',L(n)))),step.timer&&timer(step.timer));
    note.hidden=true;
    notes=button(L(['Guía','Guide']),()=>{note.hidden=!note.hidden;notes.setAttribute('aria-expanded',String(!note.hidden));},'pl-quiet','book');
    notes.setAttribute('aria-expanded','false');
    const full=button(L(['Pantalla completa','Full screen']),async()=>{
      try{if(document.fullscreenElement){await document.exitFullscreen();projected=false;}else{await document.documentElement.requestFullscreen();projected=true;}}catch{full.hidden=true;}
    },'pl-quiet pl-full','expand');
    full.hidden=!document.fullscreenEnabled;
    back=button(L(['Atrás','Back']),previous,'pl-quiet','prev');
    forward=button('',next,'pl-next','go');ready(!games[step.kind]&&!['choice','cases','ask'].includes(step.kind));
    part=(games[step.kind]||kinds[step.kind])(step,tools);
    const side=part.side.filter(Boolean);
    const body=el('div','pl-step'+(part.wide?' pl-wide':''),null,el('div','pl-stage',null,part.main),el('div','pl-side',null,...side));
    root.replaceChildren(
      el('header','pl-head',null,button(L(['Clases','Classes']),up,'pl-quiet','grid'),el('span','pl-name',L(current.t)),exit()),bar,
      el('div','pl-main-area',null,el('p','pl-when',asking?L(['Antes de empezar','Before you start']):L([`Paso ${at+1} de ${current.steps.length}`,`Step ${at+1} of ${current.steps.length}`])),title,body),
      note,el('footer','pl-foot',null,back,notes,full,forward));
    dialog.scrollTop=0;root.querySelector('.pl-main-area').scrollTop=0;
    if(focus)title.focus({preventScroll:true});
  }
  // Mientras un juego no termina, el botón dice «Saltar» y no compite con los del juego.
  function ready(on=true,focus=false){
    const last=at===current.steps.length-1;
    forward.querySelector('span').textContent=L(!on?['Saltar','Skip']:last?['Terminar','Finish']:['Siguiente','Next']);
    forward.classList.toggle('pl-skip',!on);
    if(focus)forward.focus({preventScroll:true});
  }
  function next(){
    if(!current||part?.next?.())return;
    if(asking){asking=false;said.set(current.id,said.get(current.id));show();}
    else if(at<current.steps.length-1){at++;show();}else{at=0;up();}
  }
  function previous(){
    if(!current||part?.back?.())return;
    if(at){at--;show();}else up();
  }
  function key(e){
    e.stopPropagation();
    if(!current||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,select,summary'))return;
    if(['ArrowRight','PageDown'].includes(e.key)){e.preventDefault();next();}
    if(['ArrowLeft','PageUp'].includes(e.key)){e.preventDefault();previous();}
  }
  function timer(total){
    let left=total,due=0;
    const text=()=>Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
    const time=el('b','num',text()),state=el('span','pl-small');state.setAttribute('role','status');
    const run=button(L(['Empezar','Start']),()=>{
      if(clock){stop();label(['Seguir','Resume']);return;}
      if(!left)left=total;
      state.textContent='';due=Date.now()+left*1000;label(['Pausar','Pause']);
      clock=setInterval(()=>{
        left=Math.max(0,Math.ceil((due-Date.now())/1000));time.textContent=text();
        if(!left){stop();label(['Otra vez','Again']);state.textContent=L(['Tiempo. Cuenten qué decidieron.','Time. Share what you decided.']);}
      },250);time.textContent=text();
    },'','clock');
    const label=t=>{run.querySelector('span').textContent=L(t);};
    return el('div','pl-timer',null,time,run,state);
  }

  // ---------- Pasos sencillos ----------
  const kinds={
    scene(step){
      let beat=0;
      const canvas=art(),line=el('p','pl-line'),dots=el('div','pl-dots',null,...step.beats.map(()=>el('i')));
      line.setAttribute('role','status');dots.setAttribute('aria-hidden','true');dots.hidden=step.beats.length<2;
      const paint=()=>{drawScene(canvas,step.art,beat,lang);line.textContent=L(step.beats[beat]);canvas.setAttribute('aria-label',L(step.t)+' '+line.textContent);[...dots.children].forEach((d,i)=>d.classList.toggle('pl-on',i<=beat));};
      paint();
      return {main:canvas,side:[line,dots],wide:true,
        next(){if(beat===step.beats.length-1)return false;beat++;paint();return true;},
        back(){if(!beat)return false;beat--;paint();return true;}};
    },
    // La misma pregunta al empezar y al terminar. La respuesta no se guarda ni se envía.
    ask(){
      const list=current.ask.options.map((o,k)=>{const b=button(L(o),()=>{said.set(current.id,k);next();},'pl-main');b.setAttribute('aria-pressed',String(said.get(current.id)===k));return b;});
      return {main:el('div','pl-asks',null,...list),side:[el('p','pl-small',L(['No es un examen. Al terminar te la repetimos.','It is not a test. We will ask again at the end.']))],wide:true};
    },
    choice(step){
      const line=el('p','pl-line',step.line?L(step.line):L(['Elige una y mira qué pasa.','Pick one and see what happens.'])),reply=el('p','pl-reply'),more=el('div','pl-twist');
      reply.setAttribute('role','status');reply.hidden=more.hidden=true;
      // Un imprevisto que pone a prueba lo elegido. Una vez abierto, responde a cada opción.
      let open=false;
      const twist=o=>{
        const v=step.twist;if(!v)return;
        more.hidden=false;
        if(!open)more.replaceChildren(button(L(['¿Y si hay un imprevisto?','And if something unexpected happens?']),()=>{open=true;twist(o);more.scrollIntoView({block:'nearest'});}));
        else more.replaceChildren(picture(v.pic),el('p','',null,el('b','',L(v.t)+' '),el('span','',L(o.then)+' '),el('span','pl-dim',L(v.ask))));
      };
      const list=step.options.map(o=>{
        const b=el('button','pl-option',null,picture(o.pic),el('b','',L(o.t)));b.type='button';b.setAttribute('aria-pressed','false');
        b.onclick=()=>{
          for(const n of list)n.setAttribute('aria-pressed',String(n===b));
          reply.hidden=false;reply.className='pl-reply'+(o.ok==null?'':o.ok?' pl-good':' pl-wrong');
          reply.replaceChildren(...[o.ok!=null&&el('b','',L(o.ok?['Buena idea. ','Good idea. ']:['Cuidado. ','Careful. '])),el('span','',L(o.r))].filter(Boolean));
          twist(o);ready();(more.hidden?reply:more).scrollIntoView({block:'nearest'});
        };
        return b;
      });
      return {main:el('div','pl-options',null,...list),side:[line,reply,step.twist&&more],wide:true};
    },
    // Cada caso puede traer sus opciones. «a» es la respuesta, una lista si valen varias, o nada si es para pensarlo.
    cases(step){
      let i=0,done=false;
      const card=el('div','pl-case'),reply=el('p','pl-reply'),count=el('p','pl-label'),buttons=el('div','pl-tools');
      reply.setAttribute('role','status');
      const paint=()=>{
        const c=step.cases[i],options=c.options||step.options,right=c.a==null?null:[c.a].flat();done=false;ready(false);
        count.textContent=L([`Caso ${i+1} de ${step.cases.length}`,`Case ${i+1} of ${step.cases.length}`]);
        card.replaceChildren(picture(c.pic),el('p','',L(c.t)));reply.hidden=true;
        const names=list=>list.map(k=>L(options[k]).toLowerCase()).join(L([' y ',' and ']));
        buttons.replaceChildren(...options.map((o,k)=>{
          const b=button(L(o),()=>{
            done=true;ready();reply.hidden=false;
            for(const n of buttons.children)n.setAttribute('aria-pressed',String(n===b));
            if(!right){reply.className='pl-reply';reply.textContent=L(c.why[k]);return;}
            const ok=right.includes(k),rest=right.filter(v=>v!==k);
            reply.className='pl-reply '+(ok?'pl-good':'pl-wrong');
            reply.replaceChildren(el('b','',ok?L(['Eso es. ','That’s it. '])+(rest.length?L(['También vale: ','Also right: '])+names(rest)+'. ':''):L(['Más bien: ','Rather: '])+names(right)+'. '),el('span','',L(c.why)));
          },'pl-main');b.setAttribute('aria-pressed','false');return b;
        }));
      };
      paint();
      return {main:card,side:[count,buttons,reply],
        next(){if(!done||i===step.cases.length-1)return false;i++;paint();return true;},
        back(){if(!i)return false;i--;paint();return true;}};
    },
    close(step){
      return {main:el('div','pl-ideas',null,...step.ideas.map(v=>el('div','',null,picture(v.pic),el('p','',L(v.t))))),wide:true,
        side:[again(),el('p','pl-tell',null,el('b','',L(['Hoy mismo: ','Today: '])),el('span','',L(step.tell))),step.help&&el('p','pl-reply',L(step.help)),follows(),step.sources&&el('ul','pl-sources',null,...step.sources.map(s=>el('li','',L(s))))]};
    }
  };
  function again(){
    const q=current.ask,before=said.get(current.id),box=el('div','pl-again'),answer=el('p','pl-line');
    answer.setAttribute('role','status');
    const list=q.options.map((o,k)=>{const b=button(L(o),()=>{
      for(const n of list)n.setAttribute('aria-pressed',String(n===b));
      answer.replaceChildren(...[before!=null&&el('span','pl-dim',(before===k?L(['Dijiste lo mismo al empezar. ','You said the same at the start. ']):L(['Al empezar dijiste «','At the start you said “'])+L(q.options[before])+L(['». ','”. ']))),el('span','',L(q.end))].filter(Boolean));
    });b.setAttribute('aria-pressed','false');return b;});
    box.append(el('p','pl-label',before!=null?L(['La pregunta del principio, otra vez','The first question, again']):L(['Una pregunta para terminar','One question to finish'])),el('p','pl-line',L(q.t)),el('div','pl-tools',null,...list),answer);
    return box;
  }
  function follows(){
    const l=current.next&&find(current.next);
    return l&&button(L(['Seguir con: ','Continue with: '])+L(l.t),()=>{reached.delete(current.id);start(l,reached.get(l.id));},'pl-follow','go');
  }
  const tools={el,L,lang,button,art,read,demo,icon,ready,pet,memo};

  dialog.oncancel=e=>{e.preventDefault();if(note&&!note.hidden&&current){note.hidden=true;notes.setAttribute('aria-expanded','false');notes.focus();}else if(current)up();else dialog.close();};
  document.body.append(dialog);
  dialog.showModal();
  // Una dirección con ?learn= ya es su propia entrada; desde la app se añade una para poder volver.
  if(!new URLSearchParams(location.search).has('learn'))enter('app');
  addEventListener('popstate',pop);
  const [wanted,step]=linked(lesson);
  if(wanted)start(wanted,step);else home();
  await new Promise(done=>dialog.addEventListener('close',done,{once:true}));
  stop();clearInterval(follow);dialog.remove();
  if(trail.length){await new Promise(done=>{landed=done;setTimeout(done,700);history.go(-trail.length);});}
  removeEventListener('popstate',pop);
  if(/^#step-\d+$/.test(location.hash))history.replaceState(history.state,'',location.pathname+location.search);
  if(projected&&document.fullscreenElement)try{await document.exitFullscreen();}catch{ /* ya había salido */ }
  return then;
}
