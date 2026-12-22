// Ilustraciones de las clases jugables. Cada escena se dibuja en 640 × 360 y cambia con el
// paso (b). Los textos del dibujo miden 26 o más: en un teléfono de 390 px siguen leyéndose.
// Se apoyan en los objetos del aula (class-objects.js) para que todo parezca de la misma mano.
import {illustrate} from './class-objects.js';

export const W=640,H=360;
const ink='#f7f1e8',dim='#b9aea3',or='#f7931a',gold='#ffc43d',green='#5fce93',red='#ff6b5e',blue='#6cb8ff',violet='#8b63f0',dark='#17111c';
const stops=[[67,56,202],[139,63,208],[219,58,140],[250,92,84],[255,152,41],[255,226,120]];
// Del violeta (paga poco) al amarillo (paga mucho), como el mosaico. De 1 a 20 sat/vB.
export function tint(fee){
  const v=Math.min(.999,Math.max(0,(fee-1)/19))*5,i=Math.floor(v),k=v-i;
  return 'rgb('+stops[i].map((n,j)=>Math.round(n+(stops[i+1][j]-n)*k)).join()+')';
}
export const pale=fee=>fee>=8;                     // sobre estos tonos la letra va oscura

function pen(c){
  const box=(x,y,w,h,r,fill,stroke,n=3)=>{c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=n;c.stroke();}};
  const disc=(x,y,r,fill,stroke,n=3)=>{c.beginPath();c.arc(x,y,r,0,2*Math.PI);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=n;c.stroke();}};
  const oval=(x,y,a,b,fill)=>{c.beginPath();c.ellipse(x,y,a,b,0,0,2*Math.PI);c.fillStyle=fill;c.fill();};
  const line=(pts,color,n=4)=>{c.beginPath();for(const [x,y] of pts)c.lineTo(x,y);c.strokeStyle=color;c.lineWidth=n;c.stroke();};
  const shape=(pts,fill)=>{c.beginPath();for(const [x,y] of pts)c.lineTo(x,y);c.closePath();c.fillStyle=fill;c.fill();};
  const text=(s,x,y,n=28,color=ink,align='center')=>{c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.font='750 '+n+'px system-ui,sans-serif';c.fillText(s,x,y);};
  const fade=(a,run)=>{c.save();c.globalAlpha=a;run();c.restore();};
  const thing=(kind,x,y,s)=>illustrate(c,kind,x,y,s);
  const arrow=(x1,y1,x2,y2,color=ink,n=6)=>{
    const a=Math.atan2(y2-y1,x2-x1),h=16;
    line([[x1,y1],[x2,y2]],color,n);
    line([[x2-h*Math.cos(a-.6),y2-h*Math.sin(a-.6)],[x2,y2],[x2-h*Math.cos(a+.6),y2-h*Math.sin(a+.6)]],color,n);
  };
  const piece=(x,y,s,fee,name)=>{
    box(x,y,s,s,s*.09,tint(fee));
    box(x,y,s,s*.06,s*.04,'#ffffff66');box(x,y+s*.93,s,s*.07,s*.04,'#00000030');
    if(name)text(name,x+s/2,y+s/2,s*.42,pale(fee)?'#150609':'#fff');
  };
  const tag=(s,x,y,n=30,fill='#ffe7b3')=>{
    c.font='750 '+n+'px system-ui,sans-serif';
    const w=c.measureText(s).width+n*1.3;
    box(x-w/2,y-n*.78,w,n*1.56,n*.3,fill);disc(x-w/2+n*.38,y,n*.12,dark);text(s,x+n*.18,y+1,n,'#2a1705');
  };
  const sign=(s,x,y,n=26)=>{c.font='750 '+n+'px system-ui,sans-serif';box(x,y,c.measureText(s).width+28,n*1.75,12,'#0c0812cc');text(s,x+14,y+n*.9,n,ink,'left');};
  function person(x,y,s,{skin='#f2b98a',hair='#3b2430',shirt=violet,cut='short',mood='ok'}={}){
    const hy=y-s*.6,r=s*.21;
    if(cut==='long'){box(x-r*1.28,hy-r*1.2,r*2.56,s*.55,r*1.1,hair);}
    if(cut==='bun')disc(x,hy-r*1.28,r*.5,hair);
    if(cut==='curly')for(const [a,b] of [[-1,-.35],[-.72,-.9],[0,-1.12],[.72,-.9],[1,-.35]])disc(x+a*r,hy+b*r,r*.48,hair);
    box(x-s*.34,y-s*.32,s*.68,s*.33,[s*.18,s*.18,s*.04,s*.04],shirt);
    box(x-s*.08,y-s*.45,s*.16,s*.18,s*.06,skin);
    disc(x,hy,r,skin);
    if(cut!=='bald'){c.beginPath();c.arc(x,hy-r*.08,r*1.06,Math.PI*1.02,Math.PI*1.98);c.quadraticCurveTo(x+r*.3,hy-r*.5,x-r*1.05,hy-r*.12);c.fillStyle=hair;c.fill();}
    disc(x-r*.38,hy+r*.08,r*.1,'#2a1a22');disc(x+r*.38,hy+r*.08,r*.1,'#2a1a22');
    c.beginPath();
    if(mood==='sad')c.arc(x,hy+r*.72,r*.28,Math.PI*1.15,Math.PI*1.85);
    else if(mood==='oh')c.arc(x,hy+r*.5,r*.15,0,2*Math.PI);
    else c.arc(x,hy+r*.32,r*.32,Math.PI*.15,Math.PI*.85);
    c.strokeStyle='#5b2a2a';c.lineWidth=Math.max(2,s*.018);c.stroke();
  }
  const bill=(x,y,w,s)=>{const h=w*.52;box(x+3,y+5,w,h,w*.06,'#257a52');box(x,y,w,h,w*.06,green);box(x+w*.06,y+w*.06,w*.88,h-w*.12,w*.04,null,'#2f9465',2.5);disc(x+w/2,y+h/2,h*.31,'#dff7e8');if(s)text(s,x+w/2,y+h/2+1,h*.36,'#14583a');};
  const bread=(x,y,s)=>{
    box(x-s*.45,y-s*.1,s*.9,s*.42,s*.1,'#b5702f');
    c.beginPath();c.ellipse(x,y-s*.06,s*.48,s*.28,0,Math.PI,0);c.lineTo(x+s*.44,y+s*.24);c.lineTo(x-s*.44,y+s*.24);c.closePath();c.fillStyle='#e6a654';c.fill();
    for(const k of [-.22,0,.22])line([[x+(k-.05)*s,y-s*.2],[x+(k+.05)*s,y-s*.04]],'#fbd9a0',s*.055);
  };
  const plate=(x,y,s)=>{
    oval(x,y+s*.07,s*.52,s*.2,'#00000055');oval(x,y,s*.5,s*.2,'#e9edf5');oval(x,y-s*.015,s*.4,s*.145,'#cfd6e4');
    oval(x-s*.15,y-s*.06,s*.17,s*.1,'#fff6df');oval(x+s*.13,y-s*.04,s*.17,s*.085,'#7a3f2a');
    for(const [a,b] of [[.05,-.06],[.14,-.02],[.2,-.07]])oval(x+a*s,y+b*s,s*.03,s*.018,'#a3603f');
    oval(x-s*.02,y-s*.11,s*.12,s*.06,'#fff');disc(x-s*.02,y-s*.118,s*.035,gold);
    for(const [a,b] of [[-.27,-.0],[-.22,.03],[-.3,-.04]])oval(x+a*s,y+b*s,s*.05,s*.028,'#62c06a');
  };
  const shell=(x,y,s,color='#ff8f7a')=>{
    c.beginPath();c.moveTo(x-s*.14,y);c.quadraticCurveTo(x-s*.56,y-s*.3,x-s*.4,y-s*.56);
    for(let i=0;i<4;i++){const a=x-s*.4+i*s*.2;c.quadraticCurveTo(a+s*.1,y-s*(i===1||i===2?.96:.84),a+s*.2,y-s*(i===1?.72:i===3?.56:.68));}
    c.quadraticCurveTo(x+s*.56,y-s*.3,x+s*.14,y);c.closePath();c.fillStyle=color;c.fill();
    for(const k of [-.26,-.09,.09,.26])line([[x+k*s*.35,y-s*.08],[x+k*s*1.15,y-s*.56]],'#fff3ec99',Math.max(1.5,s*.035));
    box(x-s*.17,y-s*.07,s*.34,s*.12,s*.05,'#d8614f');
  };
  const bottle=(x,y,s)=>{
    box(x-s*.07,y-s*.98,s*.14,s*.1,s*.02,blue);box(x-s*.055,y-s*.9,s*.11,s*.12,s*.02,'#d7efff');
    box(x-s*.17,y-s*.8,s*.34,s*.8,[s*.12,s*.12,s*.05,s*.05],'#bfe4ff');box(x-s*.17,y-s*.52,s*.34,s*.26,0,'#2f7fd1');
    c.beginPath();c.moveTo(x,y-s*.49);c.quadraticCurveTo(x+s*.1,y-s*.35,x,y-s*.3);c.quadraticCurveTo(x-s*.1,y-s*.35,x,y-s*.49);c.fillStyle='#e8f6ff';c.fill();
    box(x-s*.12,y-s*.74,s*.04,s*.68,s*.02,'#ffffffb0');
  };
  return {c,box,disc,oval,line,shape,text,fade,thing,arrow,piece,tag,sign,person,bill,bread,plate,bottle,shell};
}

const folk=[
  {skin:'#8d5a3c',hair:'#1e1418',shirt:or,cut:'curly'},{skin:'#f2b98a',hair:'#6b3a22',shirt:violet,cut:'long'},
  {skin:'#c98a5e',hair:'#241a20',shirt:'#2fa3a0',cut:'short'},{skin:'#f5cba7',hair:'#c9853a',shirt:'#e05a87',cut:'bun'},
  {skin:'#6f432c',hair:'#120c10',shirt:'#4c7df0',cut:'short'},{skin:'#dba274',hair:'#8a8a92',shirt:'#c04f3f',cut:'bald'}];

const scenes={
  // El mismo plato, antes y hoy: lo que cambia es cuántos billetes hacen falta (b: cuántas veces).
  lunch(p,b,t){
    p.box(20,18,290,324,20,'#221a2b');p.box(330,18,290,324,20,'#2b1d18');
    p.text(t('Antes','Back then'),165,50,30,dim);p.text(t('Hoy','Today'),475,50,30,dim);
    p.plate(165,176,200);p.plate(475,176,200);
    p.bill(115,248,100);
    if(!b)p.text('?',475,275,84,gold);
    else for(let i=0;i<Math.min(10,Math.ceil(b-.04));i++){
      const x=352+i%5*32,y=226+Math.floor(i/5)*44+i%2*8,part=Math.min(1,b-i);
      p.c.save();p.c.beginPath();p.c.rect(x-2,y-2,100*part+(part===1?8:0),70);p.c.clip();p.bill(x,y,96);p.c.restore();
    }
  },
  // Un billete no cambia de número. Cambia lo que cabe en la canasta.
  shrink(p,b,t){
    p.bill(34,112,190,'10');
    p.text(t('El mismo billete','The same note'),129,248,26,dim);
    p.arrow(246,162,300,162,dim);
    p.box(322,52,290,236,18,'#2b1d18');
    const n=[6,3,1][b];
    for(let i=0;i<6;i++){
      const x=374+i%3*93,y=122+Math.floor(i/3)*106;
      if(i<n)p.bread(x,y,86);else p.fade(.16,()=>p.bread(x,y,86));
    }
    p.text([t('Hace años: 6 panes','Years ago: 6 loaves'),t('Después: 3 panes','Later: 3 loaves'),t('Ahora: 1 pan','Now: 1 loaf')][b],467,322,28,b===2?red:ink);
  },
  // Cuatro causas distintas de que suba un precio.
  causes(p,b,t){
    const on=i=>b===0||b===i+1?1:.22;
    const col=(i,name,run)=>p.fade(on(i),()=>{const x=10+i*157;p.box(x,20,149,320,16,['#1c2a24','#2f2419','#1c2434','#2c1b30'][i]);run(x+74);p.text(name,x+74,308,25);});
    col(0,t('Más dinero','More money'),x=>{for(let i=0;i<6;i++)p.bill(x-60+i%2*44-(i>3?6:0),62+Math.floor(i/2)*58+i%2*14,74);});
    col(1,t('Menos pan','Less bread'),x=>{
      p.disc(x+36,72,22,gold);
      p.shape([[x-68,232],[x-30,204],[x+24,214],[x+68,198],[x+68,270],[x-68,270]],'#a8743c');
      for(const k of [-46,-14,18,46]){p.line([[x+k,232],[x+k+8,172]],'#8a5a28',5);p.line([[x+k+6,190],[x+k+18,178]],'#8a5a28',5);}
      p.line([[x-54,250],[x-30,240],[x-14,256],[x+12,244],[x+34,258]],'#6b431c',3);
    });
    col(2,t('Más gastos','Higher costs'),x=>{
      p.box(x-66,136,82,72,8,'#e9edf5');p.bread(x-25,174,52);p.box(x+18,158,48,50,[6,14,6,6],or);p.box(x+36,166,22,20,4,'#cfe9ff');
      p.disc(x-40,212,16,'#0d0a10','#aeb6c6',6);p.disc(x+42,212,16,'#0d0a10','#aeb6c6',6);
      pump(p,x-44,86,52);p.arrow(x+22,112,x+22,64,red,7);
    });
    col(3,t('Más gente','More people'),x=>{
      p.bread(x,78,66);
      for(let i=0;i<5;i++){const y=i<2?204:262;p.person(x+(i<2?i*52-26:(i-3)*44),y,82,{...folk[i],mood:i%2?'ok':'oh'});}
    });
  },
  // Doblar y luego caer a la mitad deja donde se empezó.
  three,
  swing(p,b){
    if(b>2)return fall(p,b-3);
    const bar=(x,v,c)=>{const h=v*1.1;p.box(x,296-h,110,h,10,c);p.text(String(v),x+55,296-h-24,38);};
    p.line([[40,298],[600,298]],'#5b4f66',4);
    bar(66,100,or);
    if(b>0){p.arrow(188,190,252,116,green,8);p.text('+100 %',200,64,32,green);bar(266,200,or);}else p.fade(.3,()=>p.text('?',321,220,70));
    if(b>1){p.arrow(388,116,452,190,red,8);p.text('−50 %',462,92,32,red);bar(466,100,or);}else p.fade(.3,()=>p.text('?',521,220,70));
    p.text('1',121,330,26,dim);p.text('2',321,330,26,dim);p.text('3',521,330,26,dim);
  },
  // Un bloque es como un autobús: sale cada cierto tiempo y caben los que caben.
  bus(p,b,t){
    const q=[4,17,8,2,12,6,15,3,10,7,19,5,13,9,2,11,3,14],best=[...q].sort((x,y)=>y-x);
    p.box(0,304,W,56,0,'#221a2b');for(let i=0;i<8;i++)p.box(14+i*84,328,44,6,3,'#6d5f7b');
    if(!b){
      p.person(92,304,190,{...folk[1]});p.thing('phone',176,196,86);p.piece(158,176,36,12);
      p.arrow(232,196,296,196,dim);
      p.text(t('La fila de pagos','The payment line'),466,150,28,dim);
      q.slice(0,8).forEach((f,i)=>p.piece(318+i*39,236-(i%2)*4,34,f));
      p.piece(318,190,34,12);p.text(t('El tuyo','Yours'),410,208,26);
      return;
    }
    const wait=b===1?q.slice(0,8):best.slice(12);
    p.text(b===1?t('Esperan','Waiting'):t('Se quedan','Left behind'),74,60,b===1?26:23,dim);
    wait.forEach((f,i)=>p.piece(22+i%2*56,84+Math.floor(i/2)*54,48,f,String(f)));
    p.box(150,82,474,198,[24,40,20,20],or);p.box(150,236,474,16,0,'#c96a10');p.disc(606,258,9,'#ffe9a8');
    for(let i=0;i<12;i++){
      const x=170+i%6*70,y=98+Math.floor(i/6)*68;
      p.box(x-3,y-3,66,66,8,'#2a1705');if(b>1)p.piece(x,y,60,best[i],String(best[i]));
    }
    for(const x of [246,536]){p.disc(x,284,30,'#0d0a10');p.disc(x,284,13,'#aeb6c6');}
    p.text(b===1?t('El bloque: 12 asientos','The block: 12 seats'):t('El bloque sale lleno','The block leaves full'),387,46,30);
    // Quien arma el bloque cobra las ofertas de quienes suben.
    if(b>2){p.box(168,90,436,154,18,'#141018f2',gold,4);p.person(250,238,132,folk[2]);p.arrow(436,168,340,168,gold,7);p.thing('stacks',516,172,120);}
  },
  // Qué son las doce palabras, para qué sirven y qué pasa si alguien las tiene.
  words(p,b,t){
    const list=(x,y)=>{p.box(x-62,y-84,124,168,12,'#fff3d6');for(let i=0;i<12;i++){p.text(String(i+1),x-46+i%2*58,y-64+Math.floor(i/2)*25.5,13,'#b88a5a');p.box(x-34+i%2*58,y-68+Math.floor(i/2)*25.5,30,8,3,'#8a5a2a');}};
    p.box(12,16,616,328,20,b===2?'#3a1a22':'#1c1826');
    if(b===0){
      p.thing('wallet',170,156,210);p.arrow(282,156,352,156,dim);list(456,156);
      p.text(t('Tu cartera','Your wallet'),170,302,28);p.text(t('Tus 12 palabras','Your 12 words'),456,302,28);
    }else if(b===1){
      p.thing('phone',108,156,160);p.line([[56,84],[160,228]],red,12);p.arrow(186,156,232,156,dim);list(316,156);p.arrow(402,156,448,156,dim);p.thing('wallet',528,156,170);
      p.text(t('Se rompe','It breaks'),108,302,26);p.text(t('Las palabras','The words'),316,302,26);p.text(t('Otro teléfono','New phone'),528,302,26);
    }else if(b===3){
      p.thing('bank',150,156,170);p.arrow(262,156,330,156,dim);p.thing('phone',400,156,170);p.thing('lock',520,166,110);
      p.text(t('Lo guarda una empresa','A company holds it'),170,302,26);p.text(t('Tu contraseña','Your password'),470,302,26);
    }else{
      thief(p,120,256,190);list(316,156);p.arrow(402,156,448,156,red);p.thing('stacks',532,156,150);
      p.text(t('Quien las tenga…','Whoever has them…'),180,310,26);p.text(t('se lo lleva','takes it all'),532,310,26);
    }
  },
  // Pagan lo mismo, pero uno ocupa cuatro lugares.
  weight(p,b,t){
    if(b===3){
      p.box(16,20,296,322,18,'#1e1826');p.box(328,20,296,322,18,'#1e1826');
      p.piece(114,78,100,12);p.piece(426,78,100,12);
      p.text(t('Envía','Sends'),164,226,26,dim);p.text(t('Envía','Sends'),476,226,26,dim);
      p.text('10',164,266,44);p.text(t('10.000','10,000'),476,266,44);
      p.text(t('1 asiento','1 seat'),164,314,26,gold);p.text(t('1 asiento','1 seat'),476,314,26,gold);
      return;
    }
    p.box(16,20,296,322,18,'#1e1826');p.box(328,20,296,322,18,'#1e1826');
    p.piece(84,66,160,b?3:9);p.piece(436,106,80,b?12:9);
    if(b){for(const k of [1]){p.line([[84+80*k,66],[84+80*k,226]],'#ffffff66',3);p.line([[84,66+80*k],[244,66+80*k]],'#ffffff66',3);}}
    p.text(t('Paga 12','Pays 12'),164,258,30);p.text(t('Paga 12','Pays 12'),476,258,30);
    if(b)p.text(t('Ocupa 4 asientos','Takes 4 seats'),164,b>1?294:300,26,dim),p.text(t('Ocupa 1 asiento','Takes 1 seat'),476,b>1?294:300,26,dim);
    if(b>1)p.text(t('3 por asiento','3 per seat'),164,326,28,'#d79bff'),p.text(t('12 por asiento','12 per seat'),476,326,28,gold);
  },
  // Tres anzuelos: prisa, premio y miedo.
  hooks(p,b,t){
    p.thing('phone',320,196,300);p.person(320,300,150,{...folk[1],mood:b>1?'sad':'oh'});
    const hook=(x,y,on,name,run)=>p.fade(on?1:.16,()=>{
      p.line([[x,0],[x,y-46]],'#cfc6da',4);p.box(x-66,y-46,132,132,20,'#2d2038','#cfc6da',4);run(x,y);p.text(name,x,y+114,28);
      p.c.beginPath();p.c.arc(x,y-50,9,0,2*Math.PI);p.c.strokeStyle='#cfc6da';p.c.lineWidth=4;p.c.stroke();});
    hook(96,96,b>=0,t('Prisa','Rush'),(x,y)=>p.thing('clock',x,y+18,100));
    hook(544,96,b>=1,t('Premio','Prize'),(x,y)=>gift(p,x,y+20,86));
    if(b>1)p.fade(1,()=>{p.box(16,236,190,106,18,'#4a1a22',red,4);siren(p,62,288,60);p.text(t('Miedo','Fear'),140,290,28);});
    else p.fade(.16,()=>{p.box(16,236,190,106,18,'#4a1a22',red,4);siren(p,62,288,60);});
  }
};
// Cuanto más cae, más tiene que subir para volver.
// Tres preguntas que sirven para cualquier cosa.
function three(p,b,t){
  [[t('¿Cuántos hay?','How many?'),'#2b1d18',()=>{for(let i=0;i<9;i++)p.piece(60+i%3*40,112+Math.floor(i/3)*40,35,19-i*1.6);}],
   [t('¿Para qué sirve?','What is it for?'),'#1c2a34',()=>{p.thing('phone',320,176,150);}],
   [t('¿Y después?','Who is next?'),'#24123a',()=>{p.person(500,232,100,folk[1]);p.fade(.45,()=>p.person(566,232,100,folk[4]));p.text('?',566,102,52,gold);}]
  ].forEach(([name,back,draw],i)=>p.fade(!b||b===i+1?1:.25,()=>{p.box(16+i*206,40,196,280,18,back,b===i+1?gold:null,4);draw();p.text(name,114+i*206,288,22);}));
}
function fall(p,b){
  const bar=(x,v,c)=>{const h=v*1.1;p.box(x,296-h,110,h,Math.min(10,h/2),c);p.text(String(v),x+55,296-h-24,38);};
  p.line([[40,298],[600,298]],'#5b4f66',4);
  bar(66,100,or);p.arrow(188,190,252,240,red,8);p.text('−75 %',262,170,32,red);bar(266,25,or);
  if(b){p.arrow(388,240,452,190,green,8);p.text('× 4',398,170,38,green);bar(466,100,or);}else p.fade(.3,()=>p.text('?',521,220,70));
}
function pump(p,x,y,s){p.box(x-s*.4,y-s*.5,s*.8,s,s*.12,red);p.box(x-s*.26,y-s*.34,s*.52,s*.32,s*.06,'#ffe1dc');p.line([[x+s*.4,y-s*.2],[x+s*.62,y-s*.05],[x+s*.62,y+s*.4]],red,s*.1);}
function thief(p,x,y,s){p.person(x,y,s,{...folk[2],mood:'ok'});const k=s/190;p.box(x-58*k,y-136*k,116*k,36*k,16*k,'#120b10');p.disc(x-22*k,y-118*k,9*k,'#fff');p.disc(x+22*k,y-118*k,9*k,'#fff');}
function gift(p,x,y,s){p.box(x-s*.42,y-s*.12,s*.84,s*.56,s*.06,'#e0457b');p.box(x-s*.48,y-s*.26,s*.96,s*.2,s*.05,'#ff6fa0');p.box(x-s*.08,y-s*.26,s*.16,s*.7,0,gold);p.disc(x-s*.15,y-s*.36,s*.13,null,gold,s*.07);p.disc(x+s*.15,y-s*.36,s*.13,null,gold,s*.07);}
function siren(p,x,y,s){p.box(x-s*.4,y+s*.22,s*.8,s*.18,s*.05,'#d7cfe2');p.box(x-s*.28,y-s*.3,s*.56,s*.54,[s*.28,s*.28,0,0],red);p.box(x-s*.16,y-s*.16,s*.1,s*.3,s*.05,'#ffd0ca');for(const [a,b,c,d] of [[-.5,-.3,-.38,-.2],[.5,-.3,.38,-.2],[0,-.58,0,-.42]])p.line([[x+a*s,y+b*s],[x+c*s,y+d*s]],red,s*.07);}

// Dibujos pequeños de las opciones. Lo que no está aquí es un objeto del aula.
const small={
  shell(p){p.shell(50,86,82);},
  boat(p){p.shape([[10,60],[90,60],[76,82],[24,82]],'#b9824a');p.line([[48,60],[48,12]],'#dfe6f5',5);p.shape([[53,14],[53,52],[84,52]],'#fff6df');p.shape([[43,22],[43,52],[20,52]],'#ff8f7a');p.line([[6,90],[26,86],[46,90],[66,86],[94,90]],blue,5);},
  star(p){p.person(50,98,84,folk[3]);p.shell(76,40,34);p.shape([[24,8],[29,20],[42,20],[32,28],[36,41],[24,33],[12,41],[16,28],[6,20],[19,20]],gold);},
  fad(p){p.person(34,92,64,{...folk[1],mood:'sad'});p.arrow(60,50,92,50,dim,6);p.fade(.45,()=>p.shell(78,92,34));},
  beach(p){p.box(6,46,88,44,14,'#e8c383');p.box(6,18,88,30,[14,14,0,0],'#4aa7d8');for(const [x,y] of [[24,68],[48,64],[72,70],[34,86],[60,88],[82,88]])p.shell(x,y,22);},
  storm(p){for(const [x,y,r] of [[34,34,18],[54,28,22],[70,38,16]])p.disc(x,y,r,'#8794b0');p.shape([[50,48],[36,70],[48,70],[42,92],[64,62],[52,62],[58,48]],gold);p.line([[22,58],[16,72]],blue,5);p.line([[76,58],[70,72]],blue,5);},
  copies(p){for(const [x,y,a] of [[30,58,1],[50,74,1],[70,90,1]])p.fade(a,()=>p.shell(x,y,46,'#c3a5ff'));},
  sticker(p){p.box(20,8,60,84,8,'#fff');p.box(26,14,48,56,4,violet);p.person(50,70,56,folk[2]);p.box(30,76,40,8,3,gold);},
  ingot(p){p.shape([[22,38],[78,38],[94,76],[6,76]],gold);p.shape([[22,38],[78,38],[72,28],[28,28]],'#ffe08a');p.text('Au',50,58,24,'#7a4d00');},
  jersey(p){p.shape([[30,14],[70,14],[96,34],[84,52],[74,46],[74,92],[26,92],[26,46],[16,52],[4,34]],'#4c7df0');p.oval(50,14,13,7,'#141018');p.text('10',50,46,28,'#fff');p.line([[34,76],[42,64],[46,78],[54,66],[58,76],[68,70]],'#fff',4);},
  doodle(p){p.box(12,10,76,80,6,'#fff6df');p.disc(70,28,8,gold);p.box(26,50,30,26,2,'#ff8f7a');p.shape([[22,50],[41,32],[60,50]],'#8b63f0');p.line([[70,76],[70,56]],'#5fae6a',5);p.disc(70,52,9,'#62c06a');p.line([[18,78],[82,78]],'#62c06a',4);},
  water(p){p.bottle(50,96,90);},
  song(p){for(const [x,y,a] of [[34,8,.35],[22,18,.6],[10,28,1]])p.fade(a,()=>p.box(x,y,56,64,8,'#8b63f0'));p.disc(28,76,8,'#fff');p.disc(50,70,8,'#fff');p.line([[35,76],[35,46],[57,40],[57,70]],'#fff',5);},
  pump(p){pump(p,42,52,72);},
  exchange(p){p.bill(8,14,66,'$');p.bill(26,52,66);p.arrow(84,20,84,46,gold,6);},
  mail(p){p.box(10,24,80,56,8,'#e9edf5');p.line([[12,28],[50,58],[88,28]],'#7c8aa8',5);},
  qr(p){p.box(12,12,76,76,8,'#fff');for(const [x,y] of [[20,20],[60,20],[20,60]]){p.box(x,y,20,20,2,dark);p.box(x+4,y+4,12,12,1,'#fff');p.box(x+7,y+7,6,6,1,dark);}for(const [x,y] of [[46,22],[46,34],[22,46],[34,46],[46,48],[58,46],[70,50],[48,62],[60,60],[72,64],[56,74],[70,76]])p.box(x,y,7,7,1,dark);},
  paper(p){p.box(14,12,72,78,6,'#e9edf5');p.box(22,20,56,12,2,'#3a3145');p.box(22,40,26,24,3,'#7c8aa8');for(const y of [41,50,59])p.box(54,y,24,4,2,'#9aa6bd');for(const y of [71,80])p.box(22,y,56,4,2,'#9aa6bd');},
  car(p){p.box(8,46,84,26,[10,14,6,6],'#4c7df0');p.shape([[24,47],[36,26],[64,26],[78,47]],'#4c7df0');p.shape([[32,45],[40,32],[49,32],[49,45]],'#cfe9ff');p.shape([[53,45],[53,32],[62,32],[70,45]],'#cfe9ff');for(const x of [28,72])p.disc(x,72,10,'#0d0a10','#aeb6c6',4);},
  bag(p){p.box(36,10,28,20,6,null,'#aeb6c6',5);p.box(16,28,68,54,10,'#2fa3a0');for(const x of [30,64])p.box(x,28,6,54,0,'#1f7c7a');p.disc(30,86,5,'#0d0a10');p.disc(70,86,5,'#0d0a10');},
  fridge(p){p.box(24,6,52,88,8,'#dfe6f5');p.line([[24,38],[76,38]],'#9aa6bd',4);p.box(32,18,5,14,2,'#7c8aa8');p.box(32,46,5,22,2,'#7c8aa8');p.line([[62,48],[52,62],[62,64],[52,82]],red,6);},
  woman(p){p.person(50,96,96,folk[3]);},man(p){p.person(50,96,96,folk[2]);},
  jar(p){p.box(25,30,50,60,12,'#cfe9ff55','#cfe9ff',4);p.box(22,18,56,14,5,'#b9824a');for(const [x,y] of [[40,76],[58,76],[49,64],[38,56],[60,56]])p.disc(x,y,9,gold,'#c4761b',2);},
  up(p){p.line([[14,80],[38,54],[54,66],[84,24]],green,9);p.line([[62,22],[86,22],[86,46]],green,9);},
  down(p){p.line([[14,22],[38,48],[54,36],[84,78]],red,9);p.line([[62,80],[86,80],[86,56]],red,9);},
  zigzag(p){p.line([[10,66],[28,26],[46,76],[64,20],[90,58]],or,9);},
  ticket(p){p.c.save();p.c.translate(50,50);p.c.rotate(-.2);p.box(-42,-25,84,50,7,'#e05a87');p.disc(-42,0,8,'#201a27');p.disc(42,0,8,'#201a27');for(let i=0;i<5;i++)p.box(14,-20+i*9,3,5,1,'#fff');p.shape([[-12,-14],[-8,-4],[3,-4],[-6,3],[-3,14],[-12,7],[-21,14],[-18,3],[-27,-4],[-16,-4]],gold);p.c.restore();},
  bike(p){for(const x of [26,76])p.disc(x,66,18,null,'#dfe6f5',5);p.line([[26,66],[42,38],[68,38],[76,66]],or,6);p.line([[42,38],[52,66],[68,38]],or,6);p.line([[26,66],[52,66]],or,6);p.line([[68,38],[66,26],[78,24]],'#dfe6f5',5);p.line([[34,34],[50,34]],'#dfe6f5',7);},
  sun(p){p.disc(50,48,19,gold);for(let i=0;i<8;i++){const a=i*Math.PI/4;p.line([[50+27*Math.cos(a),48+27*Math.sin(a)],[50+38*Math.cos(a),48+38*Math.sin(a)]],gold,6);}},
  gift(p){gift(p,50,54,84);},siren(p){siren(p,50,52,80);},
  roof(p){p.shape([[8,50],[50,14],[92,50]],'#a77bff');p.box(20,48,60,42,4,'#c9d6ee');p.box(42,62,18,28,2,dark);p.shape([[52,16],[70,32],[58,38],[64,50],[48,34],[56,28]],dark);for(const [x,y] of [[60,58],[70,66],[30,64]])p.oval(x,y,3.5,6,blue);},
  loan(p){p.thing('receipt',42,50,76);p.disc(72,70,21,red);p.text('%',72,71,26,'#fff');},
  ask(p){p.box(10,14,80,58,16,'#cfe9ff');p.shape([[28,68],[30,90],[52,70]],'#cfe9ff');p.text('?',50,44,46,'#1a2a48');},
  raise(p){p.piece(18,30,52,17);p.arrow(84,76,84,28,green,8);},
  wait(p){p.piece(10,38,44,3);p.thing('clock',70,44,54);},
  undo(p){p.piece(24,34,52,8);p.line([[16,18],[84,90]],red,9);},
  stopHand(p){p.shape([[32,10],[68,10],[90,32],[90,68],[68,90],[32,90],[10,68],[10,32]],red);p.box(44,26,12,34,5,'#fff');p.disc(50,72,7,'#fff');},
  words(p){p.box(16,8,68,84,8,'#fff3d6');for(let i=0;i<6;i++){p.box(24,18+i*12,22,5,2,'#b88a5a');p.box(54,18+i*12,22,5,2,'#b88a5a');}p.thing('lock',72,74,42);},
  spread(p){p.bill(6,20,44);p.bill(16,36,44);p.thing('bitcoin',72,62,46);},
  twelve(p){for(let i=0;i<12;i++)p.piece(12+i%4*20,22+Math.floor(i/4)*20,17,19-i*1.4);},
  tell(p){p.person(30,88,62,folk[0]);p.person(74,88,62,folk[3]);p.box(34,6,36,22,8,gold);p.shape([[44,26],[40,36],[54,27]],gold);}
};
function sheet(canvas,w,h){
  const k=Math.min(3,Math.max(1.5,(globalThis.devicePixelRatio||1)*1.5));
  canvas.width=Math.round(w*k);canvas.height=Math.round(h*k);
  const c=canvas.getContext('2d');c.scale(k,k);c.lineCap='round';c.lineJoin='round';
  return pen(c);
}
export const sceneNames=Object.keys(scenes);
export const smallNames=Object.keys(small);
export function drawScene(canvas,name,b=0,lang=0){
  scenes[name](sheet(canvas,W,H),b,(es,en)=>lang?en:es);
  return canvas;
}
export function picture(kind){
  const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');
  const p=sheet(canvas,100,100);
  if(small[kind])small[kind](p);else p.thing(kind,50,50,96);
  return canvas;
}
// Los 21 millones como 21 cuadros. Se llenan según lo emitido.
export function drawSupply(canvas,millions,lang=0){
  const p=sheet(canvas,W,268),s=78;
  for(let i=0;i<21;i++){
    const x=20+i%7*(s+9),y=8+Math.floor(i/7)*(s+9),k=Math.max(0,Math.min(1,millions-i));
    p.box(x,y,s,s,8,'#231b2c','#4a3d58',2.5);
    if(k>0){p.c.save();p.c.beginPath();p.c.rect(x,y+s*(1-k),s,s*k);p.c.clip();p.piece(x,y,s,16);p.c.restore();}
    p.text(lang?'1M':'1 M',x+s/2,y+s/2,26,k>.55?'#2a1300':'#8d7f9b');
  }
  return canvas;
}

// ---------- Los juegos ----------
const fresh=(canvas,h=H)=>sheet(canvas,W,h);
const words=lang=>(es,en)=>lang?en:es;
// Seis personas, tres panes. La mano levantada es quien todavía paga ese precio.
export function drawAuction(canvas,{chips,up,price,sold,first},lang=0){
  const p=fresh(canvas),t=words(lang);
  p.box(150,16,340,104,16,'#2b1d18');
  if(!sold)for(let i=0;i<3;i++)p.bread(212+i*74,66,64);
  else p.text(t('Vendidos','Sold'),286,68,30,green);
  p.tag(String(price),438,68,34);
  chips.forEach((n,i)=>{
    const x=62+i*103,y=296,s=112,look=folk[i],on=up[i];
    p.fade(on||!sold?1:.42,()=>{
      if(on&&!sold){p.line([[x+30,y-26],[x+42,y-92]],look.shirt,15);p.disc(x+43,y-100,10,look.skin);}
      p.person(x,y,s,{...look,mood:sold?(on?'ok':'sad'):on?'ok':'oh'});
      if(on&&sold)p.bread(x+4,y-122,50);
    });
    if(first?.[i])p.box(x-48,302,96,48,12,null,gold,4);
    p.thing('coin',x-22,326,30);p.text(String(n),x+16,327,28);
  });
  return canvas;
}
// Veinte panes. Los que ya no alcanzan se apagan. Con el sueldo, dos filas: el suyo sube con los precios.
export function drawBasket(canvas,part,lang=0,wage=0){
  const p=fresh(canvas),t=words(lang),n=part*20;
  const loaves=(count,put,s)=>{for(let i=0;i<20;i++){
    const [x,y]=put(i),k=Math.max(0,Math.min(1,count-i));
    p.fade(.16,()=>p.bread(x,y,s));
    if(k>0){p.c.save();p.c.beginPath();p.c.rect(x-s*.55,y-s*.52,s*1.1*k,s*1.04);p.c.clip();p.bread(x,y,s);p.c.restore();}
  }};
  if(!wage){
    p.bill(20,116,172,'100');p.text(t('Tus 100','Your 100'),106,240,26,dim);p.arrow(208,162,246,162,dim);
    p.box(258,20,366,320,18,'#2b1d18');
    loaves(n,i=>[306+i%5*68,66+Math.floor(i/5)*78],58);
    return canvas;
  }
  [[t('En el cajón','In the drawer'),'100',n],[t('Tu sueldo','Your wage'),wage,20]].forEach(([name,money,count],k)=>{
    const y=14+k*172;
    p.box(12,y,616,160,18,k?'#1c2a24':'#2b1d18');
    p.bill(28,y+20,140,String(money));p.text(name,98,y+126,24,dim);
    loaves(count,i=>[214+i%10*42,y+50+Math.floor(i/10)*62],36);
  });
  return canvas;
}
// Botellas a un lado, gente al otro y un precio en medio. Quien compra se lleva la suya.
export function drawMarket(canvas,{bottles,people,price,gets},lang=0){
  const p=fresh(canvas),t=words(lang);
  p.box(12,84,300,264,18,'#1d2433');p.box(328,84,300,264,18,'#24123a');
  for(const y of [206,326])p.box(26,y,272,8,4,'#53617c');
  for(let i=0;i<bottles;i++)p.bottle(50+i%6*45,206+Math.floor(i/6)*120,96);
  for(let i=0;i<people;i++){
    const x=364+i%6*46,y=206+Math.floor(i/6)*122,on=gets[i];
    p.fade(on?1:.42,()=>p.person(x,y,88,{...folk[(i*5+1)%6],mood:on?'ok':'sad'}));
    if(on)p.bottle(x+18,y+4,42);
  }
  p.tag(t('Una botella: ','One bottle: ')+price,320,42,34);
  return canvas;
}
// Conchas en la arena, gente que las quiere y lo que vale cada una.
export function drawIsle(canvas,{shells,people,price,gets},lang=0){
  const p=fresh(canvas),t=words(lang);
  p.box(12,84,300,264,18,'#e8c383');p.box(12,84,300,58,[18,18,0,0],'#3f97c9');p.line([[14,142],[60,136],[110,144],[164,136],[216,144],[268,136],[310,142]],'#e9f7ff',6);
  p.box(328,84,300,264,18,'#1d2433');
  for(let i=0;i<shells;i++)p.shell(48+i%6*46,226+Math.floor(i/6)*96+i%2*8,44);
  for(let i=0;i<people;i++){
    const x=364+i%6*46,y=206+Math.floor(i/6)*122,on=gets[i];
    p.fade(on?1:.42,()=>p.person(x,y,88,{...folk[(i*5+1)%6],mood:on?'ok':'sad'}));
    if(on)p.shell(x+16,y+4,30);
  }
  p.tag(t('Una concha: ','One shell: ')+price,320,42,34);
  return canvas;
}
// Una cosa que pasa de mano en mano. holder: quién la tiene. next: cuántas ofertas se han visto. gone: ya no viene nadie más.
export function drawChain(canvas,{kind,offer,seen,holder,gone,mood='ok'},lang=0){
  const p=fresh(canvas),t=words(lang);
  p.line([[24,262],[616,262]],'#5b4f66',4);
  for(let k=0;k<6;k++){
    const x=68+k*101,known=k<=seen;
    if(known){
      p.fade(k===holder||k===0||k===seen?1:.5,()=>p.person(x,258,108,{...folk[(k+2)%6],mood:k===holder?mood:'ok'}));
      if(k===holder){p.box(x-38,56,76,82,14,'#33283f',gold,4);p.c.save();p.c.translate(x-32,62);p.c.scale(.64,.68);small[kind](p);p.c.restore();}
      p.text(String(offer(k)),x,296,32,k===holder?gold:ink);
      p.text(k?'':t('Tú','You'),x,332,24,dim);
    }else if(gone){if(k===seen+1){p.line([[x-24,186],[x+24,234]],red,9);p.line([[x+24,186],[x-24,234]],red,9);p.text(t('Nadie','Nobody'),x,296,24,red);}}
    else p.fade(k===seen+1?.7:.3,()=>p.text('?',x,212,72,'#8d7f9b'));
  }
  return canvas;
}
// Lo que comprabas con 100 y lo que compras con lo que te dieron al vender.
export function drawGain(canvas,money,n,lang=0){
  const p=fresh(canvas),t=words(lang);
  [[t('Al comprar','When you bought'),100,10,'#24202e'],[t('Al vender','When you sold'),money,n,n>=10?'#1c2a24':'#3a1c22']].forEach(([name,cash,count,back],k)=>{
    const y=14+k*172;
    p.box(12,y,616,160,18,back);p.bill(28,y+20,140,String(cash));p.text(name,98,y+126,24,dim);
    for(let i=0;i<15;i++){
      const x=222+i%8*52,z=y+50+Math.floor(i/8)*62,s=44,part=Math.max(0,Math.min(1,count-i));
      p.fade(.14,()=>p.bread(x,z,s));
      if(part>0){p.c.save();p.c.beginPath();p.c.rect(x-s*.55,z-s*.52,s*1.1*part,s*1.04);p.c.clip();p.bread(x,z,s);p.c.restore();}
    }
  });
  return canvas;
}
// Un precio sin nombre ni fecha. Solo se ve hasta hoy, y la altura se ajusta a lo que ya pasó.
export function drawRide(canvas,values,i,lang=0){
  const p=fresh(canvas),t=words(lang),k0=204/Math.max(300,...values.slice(0,i+1)),X=k=>64+k*104,Y=v=>302-v*k0;
  p.line([[30,304],[614,304]],'#5b4f66',3);
  if(i<5){p.box(X(i)+44,48,590-X(i),248,14,'#1c1624');p.text('?',(X(i)+44+634)/2,174,70,'#6d5f7b');}
  p.line([[30,Y(100)],[X(i)+20,Y(100)]],'#ffffff30',2);
  p.text(t('Lo que valen los 1.000 del principio','What the first 1,000 is worth'),30,26,24,dim,'left');
  p.line(values.slice(0,i+1).map((v,k)=>[X(k),Y(v)]),or,5);
  values.slice(0,i+1).forEach((v,k)=>{
    const under=k&&v<values[k-1]&&Y(v)<256;
    p.disc(X(k),Y(v),k===i?12:8,k===i?gold:or,'#141018',3);
    p.text(Math.round(v*10).toLocaleString(lang?'en':'es',{useGrouping:'always'}),X(k)+(k===5?-10:!k?6:k<i&&Y(v)-Y(values[k+1])>40&&!under?-18:0),Y(v)+(under?36:-28),k===i?34:26,k===i?ink:dim);
    p.text(k?t('Año ','Yr ')+k:t('Hoy','Now'),X(k),332,26,dim);
  });
  return canvas;
}
// Precio al empezar cada año y hoy, en escala de diez en diez. El tramo elegido va en naranja.
export const yearX=i=>136+i*36;
export function drawYears(canvas,rows,{from,to,hover=null},money,lang=0){
  const p=fresh(canvas),Y=v=>300-(Math.log10(v)-2)/3*262,pts=rows.map(([,v],i)=>[yearX(i),Y(v)]);
  for(const v of [100,1000,10000,100000]){p.line([[122,Y(v)],[626,Y(v)]],'#ffffff1c',2);p.text(lang?'$'+(v<1000?v:v/1000+'k'):(v<1000?v:v/1000+' mil')+' $',114,Y(v),24,dim,'right');}
  rows.forEach(([y],i)=>{if(!y)p.text(lang?'Now':'Hoy',yearX(i)-4,334,26,dim);else if(i%3===0&&i<rows.length-2)p.text(String(y),yearX(i),334,26,dim);});
  p.line(pts,'#7b6d88',4);
  p.line(pts.slice(from,to+1),or,6);
  for(const [i,color] of [[from,blue],[to,gold]]){p.line([[pts[i][0],pts[i][1]],[pts[i][0],300]],color+'88',2);p.disc(...pts[i],11,color,'#141018',3);}
  if(hover!=null){
    p.line([[pts[hover][0],34],[pts[hover][0],300]],'#ffffff66',2);p.disc(...pts[hover],9,ink,'#141018',3);
    const s=(rows[hover][0]||(lang?'Now':'Hoy'))+' · '+money(rows[hover][1]);
    p.c.font='750 26px system-ui,sans-serif';
    const w=p.c.measureText(s).width+28,x=Math.max(98,Math.min(626-w,pts[hover][0]-w/2));
    p.box(x,2,w,42,10,'#33283f');p.text(s,x+14,24,26,ink,'left');
  }
  return canvas;
}
// La fila a la izquierda y el último bloque a la derecha. El número es lo que ofrece cada pago.
export function drawQueue(canvas,{waiting,closed,height},lang=0){
  const p=fresh(canvas),t=words(lang);
  const tile=(e,x,y,s)=>{
    if(e.mine){p.box(x-4,y-4,s+8,s+8,8,'#fff');p.piece(x,y,s,e.fee);p.text(e.id,x+s/2,y+s*.29,s*.4,pale(e.fee)?'#150609':'#fff');p.text(String(e.fee),x+s/2,y+s*.7,s*.4,pale(e.fee)?'#150609':'#fff');}
    else p.piece(x,y,s,e.fee,String(e.fee));
  };
  p.text(t('En la fila: ','In line: ')+waiting.length,166,24,26,dim);
  waiting.slice(0,30).forEach((e,i)=>tile(e,12+i%6*53,48+Math.floor(i/6)*60,45));
  p.box(350,44,278,284,12,'#0d0912',or,4);
  p.text(height?t('Bloque ','Block ')+height:t('Próximo bloque','Next block'),489,24,26);
  if(closed)closed.forEach((e,i)=>tile(e,362+i%4*65,66+Math.floor(i/4)*84,60));
  else p.text(t('12 asientos','12 seats'),489,186,30,dim);
  return canvas;
}
// El bloque que la red prepara ahora. Lo que paga menos que tu oferta se apaga. «mine» es el pago adoptado.
export function drawReal(canvas,pieces,offer,mine){
  const p=sheet(canvas,360,360);
  for(const e of pieces){
    p.c.globalAlpha=offer!=null&&!(e.rate<offer)?.2:1;
    p.c.fillStyle=e.col;
    p.c.fillRect(e.x*3.6,e.y*3.6,Math.max(.8,e.s*3.6-.7),Math.max(.8,e.s*3.6-.7));
  }
  p.c.globalAlpha=1;
  const e=mine&&pieces.find(v=>v.id===mine);
  if(e){const s=e.s*3.6,x=e.x*3.6+s/2,y=e.y*3.6+s/2,q=Math.max(12,s/2+4);p.box(x-q,y-q,2*q,2*q,5,null,'#000',8);p.box(x-q,y-q,2*q,2*q,5,null,'#fff',4);}
  return canvas;
}
// El pago adoptado, solo: su color dice cuánto ofrece.
export function tileOf(color){
  const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');
  const p=sheet(canvas,100,100);
  p.box(14,14,72,72,8,color);p.box(14,14,72,5,3,'#ffffff66');p.box(14,81,72,5,3,'#00000030');
  return canvas;
}
