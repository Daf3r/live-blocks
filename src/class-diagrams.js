// Ilustraciones propias para el aula. El tablero lógico de 226 × 100 y sus
// dos centros (50 y 176) son comunes a los doce talleres y al curso de mempool.
import {illustrate} from './class-objects.js';
import {amount} from './class-figures.js';
import {drawFoundation} from './class-foundation-art.js';

function drawChoices({options,correct,pictures,sats,lang},u,{ctx,box,text,pay,check,amber,sky,mint,line,base,fg}){
  options.forEach((value,i)=>{
    const x=i?176:50,active=i===correct,accent=i?sky:amber;
    ctx.save();
    if(!active)ctx.globalAlpha*=1-u*(sats ? .14 : .34);
    const fill=ctx.createLinearGradient(0,6,0,94);
    fill.addColorStop(0,accent);fill.addColorStop(1,base);
    box(x-48,6,96,88,6,base);
    ctx.save();ctx.globalAlpha*=.13;
    box(x-48,6,96,88,6,fill);ctx.restore();
    box(x-48,6,96,88,6,null,u&&active?mint:line,u&&active?1.4:.7);
    illustrate(ctx,pictures[i],x,35-(sats?u*1.5:0),48+u*(active&&!sats?2:0));
    pay(x-36,19,14,i?'B':'A',accent);
    if(u){ctx.save();ctx.globalAlpha*=u;check(x+36,19,active);ctx.restore();}
    const words=value.split(' ');
    if(value.length>14&&words.length>1){
      let cut=1;
      for(let j=2;j<words.length;j++){
        if(Math.abs(words.slice(0,j).join(' ').length-value.length/2)<Math.abs(words.slice(0,cut).join(' ').length-value.length/2))cut=j;
      }
      text(x,67,words.slice(0,cut).join(' '),9,fg,86);
      text(x,80,words.slice(cut).join(' '),9,fg,86);
    }else text(x,73-(sats?u*10:0),value,sats?11:10,fg,86);
    if(sats&&u){
      ctx.save();ctx.globalAlpha*=u;
      text(x,81,amount(sats[i],'sats',lang),8.3,active?mint:fg,87);
      ctx.restore();
    }
    ctx.restore();
  });
}
function drawTeam({columns,pictures},u,{ctx,box,path,text,fg,line,amber,sky,mint}){
  columns.forEach(([label,data,outcome],i)=>{
    const x=i?176:50,accent=i?sky:amber;
    box(x-49,3,98,94,6,null,line);
    text(x,15,label,8.4,accent,87);
    illustrate(ctx,pictures[i],x,46-7*u,47-13*u);
    text(x,81-17*u,data,10,fg,89);
    if(u){
      ctx.save();ctx.globalAlpha*=u;
      path([[x-41,74],[x+41,74]],line);
      text(x,85,outcome,9,mint,88);ctx.restore();
    }
  });
}

export function drawWorkshop(page,u,art){
  if(page.diagram)return drawFoundation(page,u,art);
  if(page.team)return drawTeam(page,u,art);
  if(page.challenge)return drawChoices(page,u,art);
  const {key,lang}=page;
  const {ctx,box,path,text,tile,pay,check,route,cube,tone,fg,sub,base,line,orange,dark,amber,sky,mint,rose}=art;
  const at=u===1;
  const label=(es,en)=>lang?en:es;
  const clamp=n=>Math.max(0,Math.min(n,1));
  function fade(k,paint){
    ctx.save();ctx.globalAlpha*=clamp(k);paint();ctx.restore();
  }
  function card(x,y,w,h,color=sky){
    box(x-w/2,y-h/2,w,h,5,'#232038',color,.7);
  }
  function gauge(x,y,n,max,w,color){
    box(x-w/2,y,w,6,3,line);
    box(x-w/2,y,w*n/max,6,Math.min(3,w*n/max/2),color);
  }
  function bolt(){
    box(102,39,22,22,11,'#35224c','#c487ff',.6);
    path([[116,41],[106,51],[112,51],[110,59],[120,48],[114,48]],amber,1,true);
  }
  if(key==='duplicate'){
    for(const x of [50,176]){
      illustrate(ctx,'node',x,52,99,{lit:u>.8});
      pay(x-11,34,20+2*u);
      text(x-11,55,label('1.000 sats','1,000 sats'),9,'#fff',60);
    }
    if(u)fade(u,()=>{
      text(113,48,'=',21,fg,21);
      check(60,65,true);check(186,65,true);
    });
  }else if(key==='denomination'){
    for(let i=0;i<10;i++){
      const x=16+17*(i%5),y=18+18*Math.floor(i/5);
      tile(x-7,y,14,tone(i%5));text(x,y+7,'100',5.7,i%5<3?dark:'#fff');
    }
    text(50,69,label('1.000 sats','1,000 sats'),11);
    route();
    card(176,47,97,60,amber);
    text(176,31,'₿',21,amber);
    text(176,61,at?label('0,00001 BTC','0.00001 BTC'):'?',at?11:14,'#fff',87);
    if(u>0&&u<1)pay(63+113*u,49-17*Math.sin(Math.PI*u),14,'₿');
    text(113,91,label('1 BTC = 100.000.000 sats','1 BTC = 100,000,000 sats'),7.8,sub,177);
  }else if(key==='receive'){
    illustrate(ctx,'address',50,43,87);
    illustrate(ctx,'key',176,43,91);
    pay(50,80,19,'A',amber);pay(176,80,19,'B',sky);
    if(at){check(86,70,true);check(210,70,false);}
  }else if(key==='backup'){
    illustrate(ctx,'backup',50,50,91);
    fade(1-u*.65,()=>{
      illustrate(ctx,'phone',176,50,95);
      illustrate(ctx,'chat',162,46,69);
      text(162,42,'?',23,dark);
    });
    for(let i=0;i<4;i++)box(92+i*10,44,5,5,2.5,sub);
    if(u)fade(u,()=>{path([[119,24],[119,71]],rose,2.6);check(119,47,false);});
  }else if(key==='threshold'){
    for(const [x,min] of [[50,1],[176,5]]){
      illustrate(ctx,'node',x,37,82,{lit:u===1&&min<=3});
      pay(x-9,22,18,'P',amber);
      text(x-9,41,'3 sat/vB',9,'#fff',49);
      gauge(x,79,3,6,82,amber);
      const px=x-41+82*min/6;
      path([[px,74],[px,88]],fg,1.6);text(px,94,min,7.6);
      if(u)fade(u,()=>check(x+36,21,min<=3));
    }
  }else if(key==='replacement'){
    for(const [x,n,id,c] of [[50,200,'P',sky],[176,800,'R',amber]]){
      fade(id==='P'?1-u*.52:1,()=>{
        pay(x,30,43,id,c);text(x,65,n+' sats',9.6);
        gauge(x,79,n,800,78,c);
      });
      if(u)fade(u,()=>check(x+21,48,id==='R'));
    }
    route();
  }else if(key==='packageFee'){
    for(const [y,id,c,amount] of [[24,'U',sky,'200 sats'],[76,'V',amber,at?label('1.000 sats','1,000 sats'):'?']]){
      pay(26,y,31,id,c);text(71,y,amount,8.7,fg,49);
    }
    path([[26,42],[26,57],[21,52]],sub,1.2);path([[26,57],[31,52]],sub,1.2);
    route();card(176,50,91,78,amber);
    text(176,30,'4 sat/vB',10,'#fff');
    box(140,46,72,9,2,'#4a4262');box(140,46,12,9,2,sky);
    if(u)box(152,46,u*60,9,1,amber);
    text(176,71,at?label('1.200 sats','1,200 sats'):'?',10,'#fff');
  }else if(key==='subsidy'){
    for(const [i,x] of [50,176].entries()){
      cube(x,31,58);
      for(let j=0;j<8;j++){
        const bx=x-38+j*9.6;
        box(bx,65,8.5,7,1,line);
        fade(i&&j>=4?1-u:1,()=>tile(bx,65,8.5,amber));
      }
      text(x,88,i?(at?label('3,125 BTC','3.125 BTC'):'?'):label('6,25 BTC','6.25 BTC'),10);
    }
    route();
  }else if(key==='reuse'){
    for(const x of [50,176]){
      for(const [j,y] of [24,76].entries()){
        const other=x===176&&j;
        card(x,y,75,36,other?sky:amber);
        pay(x-19,y,24,other?'Y':'X',other?sky:amber);
        for(let i=0;i<3;i++)box(x+1,y-8+i*7,25-i*4,2.6,1.2,'#9892bb');
      }
      if(u)fade(u,()=>{path([[x-19,42],[x-19,58]],x===50?mint:rose,2);check(x+28,50,x===50);});
    }
  }else if(key==='channel'||key==='liquidity'){
    const move=key==='channel';
    const slot=(x,i)=>[x-37+(i%5)*15.5,38+Math.floor(i/5)*18];
    for(const [x,c,n] of [[50,amber,move?8:6],[176,sky,move?2:4]]){
      card(x,54,87,51,c);
      text(x,14,n+(move&&at?(x===50?-2:2):0),14);
      for(let i=0;i<10;i++){
        const [a,b]=slot(x,i);
        box(a,b,12.5,12.5,2,'#433c5a');
        if(i<n&&!(move&&x===50&&i>=6))tile(a,b,12.5,c);
      }
    }
    bolt();
    if(move){
      for(let i=0;i<2;i++){
        const k=clamp(u*1.25-i*.25);
        const [a,b]=slot(50,6+i), [tx,ty]=slot(176,2+i);
        tile(a+(tx-a)*k,b+(ty-b)*k-28*Math.sin(Math.PI*k),12.5,k<.8?amber:sky);
      }
    }else{
      text(113,21,'7',10,orange);
      if(u)fade(u,()=>check(113,79,false));
    }
  }else if(key==='settle'){
    card(50,50,83,70,sky);
    for(const [i,name] of ['Ana','Leo'].entries()){
      text(24,35+30*i,name,7.6,'#fff');
      for(let j=0;j<(i?4:6);j++)tile(37+j*8,31+30*i,7,i?sky:amber);
    }
    route();cube(176,50,83);
    if(!at)pay(171,54,24,'?',amber);
    if(u)for(let j=0;j<2;j++)pay(72+u*(87+j*24),35+30*j+(19-30*j)*u,22,j?'4':'6',j?sky:amber);
  }
}
