// Ilustraciones de la historia. El lienzo usa las mismas coordenadas que la
// tinta de la pizarra. El texto alternativo se construye a partir del mismo estado.
import { course, payment, rival, draws, proofFits, queueTrial } from './class-model.js';
import { word } from './class-text.js';
import { drawWorkshop } from './class-diagrams.js';
import { nf } from './format.js';

export function storyWord({i,numbers},field,t=word) {
  const {key}=course[i];
  const simple=!numbers&&((key==='changeBack'&&['Lead','Result'].includes(field))||
    (key==='feeRate'&&['Lead','Do','Ask','Result','Hint'].includes(field)));
  return t(key+(simple?'Simple':'')+field);
}

export function storyView({i,trial,numbers},t=word){
  const key=course[i].key, advanced=trial>0;
  const p=payment(advanced);
  const feeText=o=>o.fee+' sats ÷ '+o.size+' vB = '+o.rate+' sat/vB';
  switch(key){
    case 'sizeMap':return [t('tiny'),t('bigTile'),advanced?'8 '+t('tokens'):t('unseen'),advanced?'2 '+t('tokens'):t('unseen')];
    case 'funds':return [t('available'),t('selected'),'8 + 12',advanced?'20 '+t('tokens'):'0'];
    case 'clash':return [t('sameFund'),t('attempts'),'20 '+t('tokens'),t(advanced?'clashOnly':'otherP')];
    case 'wave':{
      const q=queueTrial(trial);
      return [t('waiting'),t('blockSpace'),String(q.waiting),q.included+' / '+q.capacity];
    }
    case 'linked':return [t('waiting'),t('candidate'),t('depends'),advanced?t('bothOk'):'—'];
    case 'proof':return [t('drawValue'),t('goalNumber'),String(draws[trial]),t(proofFits(trial)?'found':'notFound')];
    case 'branch':return [t('twoPaths'),'',t(advanced?'pathB':'pathA'),''];
    case 'trail':return [t('openBook'),t('owner'),t('hiddenNames'),advanced?t('unsure'):'?'];
    case 'receipt':return [t('newProposal'),t(advanced?'laterBlock':'awaitBlock'),'R, S',advanced?'S':'—'];
    case 'pool':return ['Mempool',t('mined'),advanced?t('copyP'):t('pendingP')+' · P',t('noPayment')];
    case 'send':return [t('walletP'),t('node'),t(advanced?'arrivedP':'notYetSent'),''];
    case 'verify':return [t(advanced?'sigValid':'sigInvalid'),t('mempoolA'),'P',t(advanced?'copyP':'noPayment')];
    case 'relay':return [t('mempoolA'),t('mempoolB'),t('copyP'),t(advanced?'copyP':'noPayment')];
    case 'changeBack':{
      const value=n=>numbers?nf.format(n)+' sats':String(n/100);
      return [t('spending'),t('split'),value(p.input),
        ['Leo '+value(p.paid),t('moneyBack')+' '+value(p.change),t('paidFee')+' '+value(p.fee)].join(', ')];
    }
    case 'feeRate':return numbers?['P','Q',feeText(p),feeText(rival)]:
      ['P','Q',t('perSpace')+' · '+p.rate,t('perSpace')+' · '+rival.rate];
    case 'evict':return [t('mempoolA'),t('mempoolB'),t(advanced?'noPayment':'copyP'),t('copyP')];
    case 'mineP':return [t('mempoolB'),t(advanced?'mined':'candidate'),t(advanced?'noPayment':'copyP'),'P'];
    case 'depth':return [t('chainP'),'',t(['oneConf','twoConf','threeConf'][trial]),''];
  }
}

const scatter=[
  [6,16,10,6],[21,6,15,3],[41,12,8,2],[62,6,17,5],[83,20,11,1],
  [4,32,16,5],[24,26,9,4],[52,21,8,2],[70,29,12,3],[87,40,7,6],
  [7,55,11,7],[23,46,7,2],[68,51,18,5],[88,57,8,3],[3,76,14,6],
  [20,68,17,5],[40,72,12,4],[55,69,9,7],[68,77,14,2],[85,72,9,1],
  [26,89,7,2],[46,88,8,5],[57,84,8,3]
];
const amber='#ffb441',sky='#7fa4ff',mint='#57d6af',rose='#fa657a';
const clamp=x=>Math.max(0,Math.min(x,1));
export function drawJourney(ctx,s,progress,styles,tone){
  const {key}=s.scene||course[s.i], on=s.trial>0, u=on?progress:0;
  const t=s.scene?.word||word;
  const fg=styles.getPropertyValue('--fg'),sub=styles.getPropertyValue('--dim');
  const line=styles.getPropertyValue('--line2'),base=styles.getPropertyValue('--bg2');
  const orange=styles.getPropertyValue('--or2'),dark='#201523';
  function box(x,y,w,h,r,fill,stroke,lw=.7){
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke();}
  }
  function path(points,color,width=.8,fill=false){
    ctx.beginPath();for(const [a,b] of points)ctx.lineTo(a,b);
    if(fill){ctx.closePath();ctx.fillStyle=color;ctx.fill();}
    else {ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();}
  }
  function text(x,y,value,size=7,color=fg,max=102){
    ctx.font='700 '+size+'px system-ui,sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;
    ctx.fillText(value,x,y+.35,max);
  }
  function tile(x,y,w,c){
    const g=ctx.createLinearGradient(x,y,x+w*.64,y+w);
    g.addColorStop(0,'#ffffff5c');g.addColorStop(.46,'#ffffff00');g.addColorStop(1,'#18032037');
    box(x,y,w,w,w*.08,c);
    box(x,y,w,w,w*.08,g,'#ffffff26',.24);
  }
  function pay(x,y,w=26,letter='P',accent=amber){
    ctx.save();
    const d=w/2;
    box(x-d-1.6,y-d-1.6,w+3.2,w+3.2,w*.15,base);
    tile(x-d,y-d,w,accent);text(x,y,letter,w*.62,dark);ctx.restore();
  }
  function check(x,y,yes){
    box(x-7,y-7,14,14,7,yes?mint:rose,base,1.3);
    if(yes)path([[x-3.2,y],[x-1,y+2.4],[x+3.4,y-2.6]],dark,1.7);
    else for(const a of [1,-1])path([[x-2.6,y-2.6*a],[x+2.6,y+2.6*a]],dark,1.65);
  }
  function pool(x,fade=1,full=0){
    ctx.save();ctx.translate(x,0);
    ctx.globalAlpha=fade;
    if(full>0){
      for(let j=0;j<36;j++){
        const d=15.3,row=Math.floor(j/6),col=j%6;
        ctx.globalAlpha=clamp(full*2-row*.2);
        tile(4+col*d,4+row*d,d-1.2,tone(1+(col+row*3)%5));
      }
      ctx.globalAlpha=1-full;
    }
    for(const [a,b,c,k] of scatter)tile(a,b,c,tone(k));
    ctx.restore();
  }
  function cube(x,y,w,mark=false,letter='P'){
    ctx.save();ctx.translate(x,y);ctx.scale(w/80,w/80);
    path([[-40,-31],[-29,-40],[40,-40],[29,-31]],'#ffce71',1,true);
    path([[29,-31],[40,-40],[40,29],[29,38]],'#a54657',1,true);
    for(let j=0;j<6;j++) {
      const d=11.5*j;
      path([[-40+d,-31],[-29+d,-40]],'#753c3f',.45);
      path([[29,-31+d],[40,-40+d]],'#521d49',.5);
    }
    for(let a=0;a<6;a++)for(let b=0;b<6;b++){
      if(a>=2&&a<4&&b>=2&&b<4)continue;
      tile(-40+a*11.5,-31+b*11.5,10.95,tone(Math.min(8,b+(a*7+b)%3)));
    }
    if(mark)pay(-5.6,3.3,21,letter);
    else tile(-17,-8,22.45,tone(4));
    ctx.restore();
  }
  function wallet(x){
    ctx.save();ctx.translate(x,0);
    box(-38,19,73,63,9,'#272039','#8d76b6');
    for(const [i,c] of [amber,rose].entries()){
      ctx.save();ctx.translate(-29+i*7,13+i*6);ctx.rotate(i?.064:-.12);
      box(0,0,57,37,4,c);box(6,6,13,4,1,dark);ctx.restore();
    }
    const g=ctx.createLinearGradient(-32,26,29,80);
    g.addColorStop(0,'#a487ec');g.addColorStop(1,'#493891');
    box(-38,30,75,55,8,g,'#caadfd',.7);
    box(13,47,29,19,6,'#292144','#bf9df4');
    box(18,52,8,8,4,amber);
    box(-28,44,25,25,13,'#302052');
    text(-15.5,56,'₿',16,'#ffc16b');ctx.restore();
  }
  function route(){
    path([[100,50],[125,50],[120,45]],sub,.9);
    path([[125,50],[120,55]],sub,.9);
  }
  function arc(from,to,w){
    if(u>0&&u<1)pay(from+(to-from)*u,50-23*Math.sin(u*Math.PI),w);
  }
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  if(s.scene?.custom){
    drawWorkshop(s.scene,u,{ctx,box,path,text,tile,pay,check,route,cube,tone,wallet,
      fg,sub,base,line,orange,dark,amber,sky,mint,rose});
  }else if(key==='pool'){
    pool(0,1-u*.77);cube(176,50,89);
    pay(49,48,26+8*u);
    if(on)check(203,80,true);
  }else if(key==='send'){
    wallet(49);
    box(142,18,68,51,6,'#272544',sky,1.3);
    box(147,23,58,40,3,'#17182b');
    path([[176,69],[176,79],[161,79],[191,79]],sky,4);
    route();
    if(!on||u<1)text(176,43,'···',14,sky);
    pay(66+110*u,62-19*u-28*Math.sin(u*Math.PI),25);
  }else if(key==='verify'){
    box(22,11,57,77,6,'#fff1db','#cdb97d');
    pay(50,33,23);
    for(const y of [51,56])box(31,y,36,1.7,.65,'#aa9588');
    path([[32,72],[40,64],[37,74],[45,69],[47,74],[56,68],[62,71]],on?'#087352':'#bf3052',1.6);
    check(71,72,on);route();pool(126);
    if(on&&u===1)pay(175,48);
    arc(79,175,23);
  }else if(key==='relay'||key==='evict'||key==='mineP'){
    const gone=key==='evict', mined=key==='mineP';
    pool(0,1,gone?u:0);
    if(mined)cube(176,50,84,true);
    else pool(126);
    if(!gone)route();
    if(key==='relay'||!on||u<1)pay(49,48,26-((gone||mined)?u*22:0));
    if(gone||key==='relay'&&u===1)pay(175,48);
    if(key==='relay')arc(49,175,23);
    if(mined&&on)check(202,81,true);
  }else if(key==='changeBack'){
    ctx.save();ctx.translate(19,-3);ctx.scale(.61,.61);wallet(49);ctx.restore();
    text(49,67,s.numbers?nf.format(payment().input)+' sats':'20',9);
    for(let j=0;j<20;j++)box(14+(j%10)*7,78+Math.floor(j/10)*7,5.45,5.45,1,amber);
    route();
    const p=payment(on);
    const rows=[['Leo',p.paid,amber],[t('moneyBack'),p.change,sky],[t('paidFee'),p.fee,mint]];
    rows.forEach(([name,value,c],n)=>{
      const y=15+31*n;
      text(149,y,name,7,fg,46);
      text(203,y,nf.format(s.numbers?value:value/100),8.5,fg,40);
      const v=n===0?10:n===1?8-2*u:2+2*u;
      for(let j=0;j<10;j++){
        const x=128+j*9.5;
        box(x,y+6,7.8,7.8,1,line);
        ctx.save();ctx.globalAlpha=clamp(v-j);tile(x,y+6,7.8,c);ctx.restore();
      }
    });
  }else if(key==='feeRate'){
    const p=payment(on);
    for(const [x,o,w,id] of [[50,p,30,'P'],[176,rival,30*Math.SQRT2,'Q']]){
      const wins=o.rate>(id==='P'?rival.rate:p.rate);
      pay(x,29,w,id,id==='P'?amber:sky);
      if(!s.numbers){
        const rate=id==='P'?2+2*u:rival.rate;
        for(let j=0;j<4;j++){
          const bx=x-32+j*16;
          box(bx,63,14,8,1.5,line);
          if(rate>j)box(bx,63,14*clamp(rate-j),8,1.5,id==='P'?amber:sky);
        }
        text(x,84,o.rate,9,fg);
        continue;
      }
      text(x,63,o.fee+' sats ÷ '+o.size+' vB',7.3,sub);
      if(wins)box(x-36,73,72,21,6,'#ffb44120',orange,.65);
      text(x,83,o.rate+' sat/vB',9,wins?orange:fg);
    }
  }else if(key==='sizeMap'){
    for(const [x,w,v,c] of [[50,27,8,sky],[176,56,2,amber]]){
      tile(x-w/2,35-w/2,w,c);
      box(x-32,71,64,22,6,line);
      ctx.save();ctx.translate(x,82);ctx.scale(1,Math.abs(1-2*u));
      text(0,0,u>.5?v+' '+t('tokens'):'?',9,fg,55);ctx.restore();
    }
  }else if(key==='funds'){
    ctx.save();ctx.translate(126,0);wallet(50);ctx.restore();
    for(const [y,v,c] of [[28,8,amber],[72,12,mint]]){
      box(11,y-19,76,38,6,line);
      for(let j=0;j<v;j++){
        const a=19+(j%4)*8.4,b=y-11+Math.floor(j/4)*8;
        const d=clamp(u*1.65-.05*j);
        tile(a+(162-a)*d,b+(49-b)*d-15*Math.sin(Math.PI*d),7.2-6*d,c);
      }
      if(on&&u===1)check(35,y,true);
      text(70,y,v,12);
    }
    route();
    if(on&&u>.5)pay(191,69,30,'20');
  }else if(key==='clash'){
    wallet(49);pay(67,64,26,'20');
    path([[91,51],[109,51],[127,23],[157,23]],sub,1.2);
    path([[109,51],[127,77],[157,77]],on?rose:sub,1.2);
    pay(176,23,35);check(195,36,true);
    pay(176+3*Math.sin(u*4*Math.PI),77,35,'R',sky);
    if(on)check(195,90,false);
  }else if(key==='wave'){
    const q=queueTrial(s.trial), d=s.trial===2?u:0;
    box(126,29,99,42,6,null,sub);
    for(let i=0;i<q.capacity;i++){
      const x=19+31*i;
      box(134+i*30,37,26,26,3,line);
      tile(x-12.5+128*d,37.5,25,tone(i+1));
      if(on){
        const k=s.trial===1?u:1;
        ctx.save();ctx.globalAlpha=k;
        tile(x-12.5,70-32.5*d+15*(1-k),25,tone(i+5));ctx.restore();
      }
    }
    route();
    if(d===1)check(211,69,true);
  }else if(key==='linked'){
    path([[50,42],[50,58],[45,53]],sub,1.1);path([[50,58],[55,53]],sub,1.1);
    pay(50,23,32,'U',sky);pay(50,77,32,'V');
    route();
    box(128,23,96,54,7,null,sub);
    for(const [i,id] of ['U','V'].entries()){
      const x=153+46*i;
      box(x-19,31,38,38,4,line);
      if(on){
        const k=clamp(u*1.6-i*.6);
        pay(50+(x-50)*k,23+54*i+(27-54*i)*k,32,id,i?amber:sky);
      }
      text(x,88,i+1,8.8,sub);
    }
  }else if(key==='proof'){
    const win=proofFits(s.trial), accent=win?mint:rose;
    box(14,12,72,61,9,'#202135',accent,1);
    const value=draws[s.trial];
    text(50,42,u>0&&u<1?Math.floor(u*400)%100:value,31,'#fcfcff');
    for(const [j,v] of draws.entries()){
      box(16+j*24,79,20,16,4,j===s.trial?accent:line);
      text(26+j*24,87,j<=s.trial?v:'·',8,j===s.trial?dark:fg);
    }
    path([[124,51],[217,51]],sub,1.2);
    for(const [x,label] of [[124,0],[133.3,10],[217,100]]){
      path([[x,47],[x,55]],sub);text(x,64,label,7);
    }
    box(124,47,9.3,8,2,mint);
    const prev=draws[Math.max(0,s.trial-1)], x=124+.93*(prev+(value-prev)*u);
    path([[x,45],[x-4,37],[x+4,37]],fg,1,true);
    if(!on||u===1)check(x,25,win);
    text(174,85,t(win?'found':'notFound'),8,fg,100);
  }else if(key==='branch'){
    const x=58;
    for(const [i,y] of [[0,25],[1,75]]){
      const chosen=Number(on)===i;
      path([[41,50],[x,50],[x+20,y],[109,y]],chosen?orange:line,chosen?2:1);
      text(83,y-12,i?'B':'A',8.4,chosen?orange:sub);
      if(i&&on)path([[130,y],[132+38*u,y]],orange,2);
      cube(113,y,40,!i,'R');
      if(chosen)check(i?207:143,y+9,true);
    }
    cube(23,50,38);
    if(on){ctx.save();ctx.globalAlpha=u;cube(177,84-9*u,40);ctx.restore();}
  }else if(key==='trail'){
    box(17,7,69,86,5,'#fff1db','#c7b392');
    for(const y of [17,22,81])box(26,y,50,1.6,.6,'#ad9275');
    for(const [i,id] of ['X','Y'].entries()){
      const y=37+27*i;
      pay(38,y,19,id,i?sky:amber);text(64,y,i?8:10,9,dark);
      path([[86,y],[107,y],[136,26+48*i],[150,26+48*i]],sub,1.1);
      const x=174,cy=26+48*i;
      box(x-20,cy-20,40,40,20,line,sub);
      text(x,cy,u>.5?'?':id,19,u>.5?orange:fg);
    }
    if(on){
      const cy=26+48*u;
      box(151,cy-23,46,46,23,null,orange,1.8);
      path([[192,cy+15],[203,cy+25]],orange,3.4);
    }
  }else if(key==='receipt'){
    cube(50,50,88,false);
    pay(44,54,25,'R',sky);pay(70,28,21,'S');
    route();
    if(!on){
      ctx.save();ctx.setLineDash([3,3]);box(133,9,85,83,8,null,sub);ctx.restore();
      text(176,50,'?',27,sub);
    }else{
      ctx.save();ctx.globalAlpha=u;cube(176,50,88,true,'S');ctx.restore();
      if(u===1)check(204,82,true);
    }
  }else if(key==='depth'){
    for(let i=0;i<3;i++){
      const x=35+i*78;
      if(i>0)path([[x-49,46],[x-29,46]],line,1.4);
      if(i<=s.trial){
        const active=i===s.trial&&on;
        ctx.save();ctx.globalAlpha=active?progress:1;
        cube(x,44+(active?9*(1-progress):0),62,i===0);
        text(x,89,'+'+1,9,i===0?orange:fg);ctx.restore();
      }else{
        ctx.save();ctx.setLineDash([2,3]);box(x-27,15,54,57,4,null,line,1.1);ctx.restore();
      }
    }
  }
  ctx.restore();
}
