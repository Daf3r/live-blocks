// Un lienzo común a explicación y práctica. Todas las posiciones, incluida
// la tinta, se guardan en el espacio lógico del dibujo, nunca en píxeles.
import {illustrate} from './class-objects.js';
import { drawJourney } from './class-journey.js';
import { facet } from './tiles.js';
import { slot, offers, traffic } from './class-model.js';
import { palette } from './color.js';

const W=226, H=100, unit=100/6, hole={x:126+2*unit,y:2*unit,s:2*unit};
const home={A:[12,29],B:[59,65],C:[64,1]};
const colors=['#ffdc71','#ffbb42','#fc882a','#f45a50','#de446c','#bb397f','#9a3da4','#7744c0','#6243c4','#5443b5','#353782'];
const accessible=['#fff5a2','#fbe674','#edce55','#bac34a','#7ab76d','#4faf85','#2b9698','#287bae','#2268a6','#20468b','#263375'];
const tone=n=>(palette()==='cb'?accessible:colors)[n];
const fixed=[[3,0,2,1],[0,1,2,2],[4,3,2,3],[1,4,2,5]];
const scatter=[[2,7,13,8],[20,12,9,6],[35,1,16,5],[48,19,11,8],[1,30,8,7],[0,47,10,9],
  [50,38,13,6],[70,42,16,5],[91,37,9,4],[48,55,9,9],[5,68,12,8],[22,72,14,7],
  [40,73,14,9],[2,89,7,10],[18,90,9,10],[32,90,11,8],[49,93,6,9],[94,60,6,7],[94,79,6,9]];
const contains=(p,x,y)=>x>=p.x&&x<=p.x+p.s&&y>=p.y&&y<=p.y+p.s;
const center=p=>[p.x+p.s/2,p.y+p.s/2];
const keyOf=p=>p.id;
const avg=(x,y,u)=>x+(y-x)*u;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const shade=id=>tone({A:8,B:4,C:1}[id]);
function lessonPieces(s) {
  const items=[], {topic,i,reveal,picks}=s;
  const tile=(x,y,size,index,label='')=>items.push({x,y,s:size,col:tone(index),label,id:label});
  if (topic==='nodes') {
    for (const start of [0,126]) {
      // Las coordenadas y el área táctil de P se mueven con el monitor.
      for(const [x,y,size,index] of scatter)tile(start+6+x*.64,17+y*.44,size*.43,index);
      tile(start+44,42,13,6);
      if(!start||i)tile(start+15,28,22,1,'P');
    }
  } else if (topic==='privacy') {
    for (const offset of [0,126]) {
      tile(offset+6,35,30,6,'X');
      tile(offset+64,35,30,offset?2:6,offset?'Y':'X');
    }
  } else if (topic==='traffic') {
    const q=traffic(s.level,s.rate);
    for(const [entries,start] of [[q.outside,0],[q.inside,126]])entries.forEach((p,k)=>{
      const e={x:start+(k%3)*100/3,y:Math.floor(k/3)*100/3,s:100/3,col:tone(10-p.rate),id:p.id};
      e.label=p.id==='A'?'A':String(p.rate);items.push(e);
    });
  } else {
    for (const a of scatter)tile(...a);
    for (const [a,b,d,n] of fixed) tile(126+a*unit,b*unit,unit*d,n);
    for(let x=0;x<6;x++) for (let y=0;y<6;y++) {
      if ((x>=2&&x<4&&y>=2&&y<4)||fixed.some(([a,b])=>x>=a&&x<a+2&&y>=b&&y<b+2)) continue;
      tile(126+unit*x,unit*y,unit,y+(x*7+y)%3);
    }
    const build=topic==='build';
    for(const id of (!build&&i<3?['A','B']:['A','B','C'])) {
      let [x,y]=home[id];
      const size=build?hole.s*Math.sqrt(offers[id].size/400):hole.s;
      if (build&&picks.includes(id)) {
        // Dos pagos de 200 vB consumen todo el espacio de 400 vB.
        // Se compactan como áreas contiguas para no simular un hueco extra.
        x=hole.x+(id==='C'?hole.s/2:0);y=hole.y;
        if (id!=='A') {
          items.push({id,label:id,x,y,s:hole.s,w:hole.s/2,col:shade(id)});continue;
        }
      } else if (!build&&slot(i,reveal)===id) { x=hole.x;y=hole.y; }
      items.push({id,label:id,x,y,s:size,col:shade(id)});
    }
  }
  return items;
}

export function createBoard({surface,canvas,ink,s,act,undo,freeze,reduce}) {
  const ctx=canvas.getContext('2d'), pen=ink.getContext('2d');
  let width=0,ppi=1,objects=[],motion=0,moveAt=0,origins=new Map(),pointer=null,laser=null,drag=null;
  let inkKey='', zoom=1,ox=0,oy=0;
  const pages=new Map();
  const lines=()=>pages.get(inkKey)||[];
  const coords=e=>{
    const box=canvas.getBoundingClientRect();
    return [(e.clientX-box.left)*W/box.width,(e.clientY-box.top)*H/box.height];
  };
  const world=([x,y])=>[(x-ox)/zoom,(y-oy)/zoom];
  const drawPoint=([x,y])=>[x*zoom+ox,y*zoom+oy];
  const hit=xy=>{
    const [x,y]=world(xy);
    for(let i=objects.length-1;i>=0;i--){
      const p=objects[i];
      if(s.topic!=='live'&&!p.label) continue;
      if(p.w?x>=p.x&&x<p.x+p.w&&y>=p.y&&y<p.y+p.s:contains(p,x,y))return p.original||p;
    }
    return null;
  };
  function label(c,x,y,size,text,col){
    c.font='800 '+size+'px system-ui,sans-serif';c.fillStyle=col;
    c.textAlign='center';c.textBaseline='middle';c.fillText(text,x,y+.28);
  }
  function tile(p,x,y,w,h,color,focus) {
    const gap=Math.min(w*.14,h*.14,Math.max(.42,1/ppi)/zoom);
    const side=w-gap,height=h-gap;
    ctx.fillStyle=color;
    ctx.fillRect(x+gap/2,y+gap/2,side,height);
    if (side*ppi*zoom>6) facet(ctx,x+gap/2,y+gap/2,side,height);
    if (p.label) label(ctx,x+w/2,y+h/2,Math.min(w*.64,h*.48),p.label,
      (p.col===tone(1)||p.col===tone(0)||p.col===tone(2)||p.col===accessible[3])?'#2c1405':'#fff');
    if (focus) {
      ctx.strokeStyle='#fff';ctx.lineWidth=1.2;ctx.strokeRect(x+.65,y+.65,w-1.3,h-1.3);
    }
  }
  function paint(now=performance.now()) {
    if (!width)return;
    const duration=s.scene?.diagram==='nodeCheck'&&!s.teach?1400:
      ['nodeCheck','mineCheck'].includes(s.scene?.diagram)?900:560;
    const raw=moveAt<0?1:Math.min(1,Math.max(0,(now-moveAt)/duration)), t=raw*raw*(3-2*raw);
    ctx.setTransform(ppi,0,0,ppi,0,0);ctx.clearRect(0,0,W+2,H+2);
    ctx.save();ctx.translate(ox,oy);ctx.scale(zoom,zoom);
    const live=s.topic==='live', styles=getComputedStyle(surface), fg=styles.getPropertyValue('--fg');
    if(s.topic==='intro'||s.scene){
      if(!s.scene?.round)drawJourney(ctx,s,t,styles,tone);
      ctx.restore();
      if(t<1&&!motion)motion=requestAnimationFrame(n=>{motion=0;paint(n);});
      return;
    }
    if(s.topic==='fit'||s.topic==='build'){
      ctx.save();
      const {x,y,s:n}=hole;
      ctx.fillStyle='rgba(245,160,40,.09)';ctx.fillRect(x,y,n,n);
      ctx.beginPath();ctx.rect(x,y,n,n);ctx.clip();
      ctx.strokeStyle='rgba(240,150,30,.15)';ctx.lineWidth=.73;
      for(let j=-n;j<n;j+=4){ctx.beginPath();ctx.moveTo(x+j,y+n);ctx.lineTo(x+j+n,y);ctx.stroke();}
      ctx.setLineDash([1.65,1.18]);ctx.strokeStyle=styles.getPropertyValue('--or');ctx.lineWidth=.65;
      ctx.strokeRect(x+.65,y+.65,n-1.3,n-1.3);
      if(s.topic==='fit'||!s.picks.length) label(ctx,x+n/2,y+n/2,n*.48,'?',styles.getPropertyValue('--or'));
      ctx.restore();
    }
    if(s.topic==='traffic'){
      ctx.save();ctx.lineWidth=.5;ctx.setLineDash([2,1.5]);ctx.strokeStyle=fg;ctx.globalAlpha=.21;
      for(const start of [0,126])for(let i=0;i<9;i++){
        const step=100/3,x=start+i%3*step,y=Math.floor(i/3)*step;
        ctx.strokeRect(x+1.5,y+1.5,step-3,step-3);
      }
      ctx.restore();
    }
    if(s.topic==='nodes'){
      for(const x of [50,176])illustrate(ctx,'node',x,50,100,{lit:x===50||s.i>0});
    }
    if(s.topic==='privacy') for(const center of [50,176]) {
      ctx.strokeStyle=fg;ctx.lineWidth=1;ctx.beginPath();
      ctx.moveTo(center-10,50);ctx.lineTo(center+10,50);
      ctx.moveTo(center+5,45);ctx.lineTo(center+10,50);ctx.lineTo(center+5,55);ctx.stroke();
    }
    for (const p of objects) {
      if(drag?.moved&&p===drag.obj)continue;
      const old=t<1&&p.id&&origins.get(keyOf(p));
      const x=old?avg(old.x,p.x,t):p.x, y=old?avg(old.y,p.y,t):p.y;
      const w=old?avg(old.w||old.s,p.w||p.s,t):p.w||p.s,h=old?avg(old.s,p.s,t):p.s;
      if(x*zoom+ox>W||y*zoom+oy>H||(x+w)*zoom+ox<0||(y+h)*zoom+oy<0)continue;
      const focus=!live&&p.id&&s.spot===p.id;
      if (!live&&s.spot&&!focus)ctx.globalAlpha=.43;
      tile(p,x,y,w,h,live&&s.layer==='age'?p.age:p.col,focus);
      ctx.globalAlpha=1;
    }
    if(drag?.moved) {
      const p=drag.obj;tile(p,drag.x-p.s/2,drag.y-p.s/2,p.s,p.s,p.col,true);
    }
    ctx.restore();
    if(live) {
      const used=[];
      const selected=s.marked.map((p,i)=>[i,p]);
      for(const copy of s.frame?.copies||[]){
        const i=s.marked.indexOf(copy.original);
        if(i!==-1)selected.push([i,copy]);
      }
      for (const [index,p] of selected) {
        const [x,y]=drawPoint(center(p));
        if(x<0||x>W||y<0||y>H)continue;
        const r=Math.max(1.75,p.s*zoom*.55);
        const tx=clamp(x+(x>W-25?-12:12),8,W-8);
        let ty=clamp(y+(y>50?-12:12),8,H-8);
        if(used.some(([a,b])=>Math.hypot(tx-a,ty-b)<16))ty=clamp(ty+(ty>50?-17:17),8,H-8);
        used.push([tx,ty]);
        ctx.strokeStyle='#20172d';ctx.lineWidth=1.6;
        ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(x,y);ctx.stroke();
        ctx.strokeStyle='#fff';ctx.lineWidth=.8;ctx.stroke();
        ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.lineWidth=1.9;ctx.strokeStyle='#1c122c';ctx.stroke();
        ctx.lineWidth=.85;ctx.strokeStyle='#fff';ctx.stroke();
        ctx.beginPath();ctx.arc(tx,ty,6.5,0,Math.PI*2);ctx.fillStyle='#19151f';ctx.fill();ctx.stroke();
        label(ctx,tx,ty,8,index?'B':'A','#fff');
      }
    }
    if(t<1&&origins.size&&!motion)motion=requestAnimationFrame(n=>{motion=0;paint(n);});
    else if(t===1)origins.clear();
  }
  function trace(){
    pen.setTransform(ppi,0,0,ppi,0,0);pen.clearRect(0,0,W+2,H+2);
    undo.disabled=!lines().length;
    if(!s.teach)return;
    pen.lineJoin=pen.lineCap='round';
    pen.save();pen.translate(ox,oy);pen.scale(zoom,zoom);
    for(const {pts,high} of lines()){
      pen.beginPath();pen.moveTo(...pts[0]);
      for(const p of pts)pen.lineTo(...p);
      if(pts.length===1)pen.lineTo(pts[0][0]+.1,pts[0][1]+.1);
      if(!high){pen.strokeStyle='#131d21da';pen.lineWidth=2.15/zoom;pen.stroke();}
      pen.strokeStyle=high?'rgba(255,218,48,.53)':'#65fbd4';pen.lineWidth=(high?6:1.15)/zoom;pen.stroke();
    }
    pen.restore();
    if(laser){
      pen.beginPath();pen.arc(...laser,1.75,0,Math.PI*2);pen.fillStyle='#f13852';pen.fill();
      pen.lineWidth=.8;pen.strokeStyle='#fff';pen.stroke();
      pen.beginPath();pen.arc(...laser,4.6,0,Math.PI*2);pen.fillStyle='#ff335737';pen.fill();
    }
  }
  function refresh(animate=false){
    const story=s.topic==='intro'||s.scene;
    const key=s.work?'work-'+s.work.lesson.id+'-'+s.scene.key+(s.team?'-team':''):s.topic+'-'+s.i+'-'+(story?s.trial:s.topic==='fit'?slot(s.i,s.reveal):s.topic==='build'?s.picks.join(''):s.topic==='traffic'?s.level+'-'+s.rate:'');
    if(key!==inkKey){pointer=drag=laser=null;inkKey=key;}
    if(!s.teach||s.tool!=='laser')laser=null;
    const live=s.topic==='live';
    if(story){
      objects=[];origins.clear();moveAt=animate&&!reduce()?performance.now():-600;
    }else if(animate&&!live&&!reduce()&&objects.length){
      origins=new Map(objects.filter(p=>p.id).map(p=>[keyOf(p),p]));moveAt=performance.now();
    }else origins.clear();
    objects=live?(s.frame?s.frame.pieces.concat(s.frame.copies):[]):story?[]:lessonPieces(s);
    zoom=1;ox=oy=0;
    if(live&&s.zoom&&s.marked.length){
      const p=s.marked[s.marked.length-1], [x,y]=center(p);
      zoom=clamp(36/p.s,2,10);
      ox=clamp(W/2-x*zoom,W-W*zoom,0);oy=clamp(H/2-y*zoom,H-H*zoom,0);
    }
    paint();trace();
  }
  function resize(){
    const box=surface.getBoundingClientRect();
    width=Math.round(box.width*Math.min(2.5,devicePixelRatio||1));ppi=width/W;
    for(const c of [canvas,ink]){c.width=width;c.height=Math.round(ppi*H);}
    paint();trace();
  }
  function begin(e) {
    if(e.button!==0||pointer!=null)return;
    pointer=e.pointerId;ink.setPointerCapture(pointer);
    const point=coords(e);
    if(s.teach&&['pen','high'].includes(s.tool)){
      if(!freeze()){pointer=null;return;}
      const strokes=lines();strokes.push({pts:[world(point)],high:s.tool==='high'});
      if(strokes.length>50)strokes.shift();
      pages.set(inkKey,strokes);trace();return;
    }
    if(s.teach&&s.tool==='laser'){laser=point;trace();return;}
    const isPool=s.scene?s.scene.key==='pool':s.i===0;
    const obj=s.topic==='intro'||s.scene?{id:'intro',x:point[0],missed:isPool&&Math.hypot(point[0]-49,point[1]-48)>22}:hit(point);
    if (s.topic==='live'&&obj)freeze();
    drag={obj,point,moved:false};
  }
  function move(e) {
    const point=coords(e);
    if(s.teach&&s.tool==='laser'){laser=point;trace();return;}
    if(pointer!==e.pointerId)return;
    if(drag) {
      if(s.topic==='build'&&drag.obj&&Math.hypot(point[0]-drag.point[0],point[1]-drag.point[1])>1.6){
        drag.moved=true;[drag.x,drag.y]=point;paint();
      }
    }else{
      const path=lines().at(-1)?.pts;
      if(path&&path.length<1000){path.push(world(point));trace();}
    }
  }
  function end(e) {
    if(pointer!==e.pointerId)return;
    pointer=null;const picked=drag;drag=null;
    if(laser&&e.pointerType!=='mouse'){laser=null;trace();}
    if(e.type==='pointerup'&&picked?.obj) {
      const p=picked.obj, xy=coords(e);
      if(p.id==='intro'){
        if(Math.hypot(xy[0]-picked.point[0],xy[1]-picked.point[1])<5)act(p);
      }else if (!picked.moved || contains(hole,...xy)!==s.picks.includes(p.id))act(p);
    }
    if(picked?.moved)paint();
  }
  ink.onpointerdown=begin;ink.onpointermove=move;
  ink.onpointerup=ink.onpointercancel=ink.onlostpointercapture=end;
  ink.onpointerleave=()=>{laser=null;trace();};
  undo.onclick=()=>{lines().pop();trace();};
  const observer=new ResizeObserver(resize);observer.observe(surface);
  return {refresh, clear(prefix=s.work?'work-'+s.work.lesson.id:s.topic){
      for(const k of pages.keys())if(k.startsWith(prefix+'-'))pages.delete(k);
      pointer=laser=drag=null;trace();
    },
    stop(){observer.disconnect();cancelAnimationFrame(motion);pages.clear();objects=[];origins.clear();}};
}
