// Ilustraciones de la historia. El lienzo usa las mismas coordenadas que la
// tinta de la pizarra. El texto alternativo se construye a partir del mismo estado.
import { course, payment, rival } from './class-model.js';
import { word as t } from './class-text.js';
import { nf } from './format.js';

export function storyWord({i,numbers},field) {
  const {key}=course[i];
  const simple=!numbers&&((key==='changeBack'&&['Lead','Result'].includes(field))||
    (key==='feeRate'&&['Lead','Do','Ask','Result','Hint'].includes(field)));
  return t(key+(simple?'Simple':'')+field);
}

export function storyView({i,trial,numbers}){
  const key=course[i].key, advanced=trial>0;
  const p=payment(advanced);
  const feeText=o=>o.fee+' sats ÷ '+o.size+' vB = '+o.rate+' sat/vB';
  switch(key){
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
  const {key}=course[s.i], on=s.trial>0, u=on?progress:0;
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
  function cube(x,y,w,mark=false){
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
    if(mark)pay(-5.6,3.3,21);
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
  if(key==='pool'){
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
