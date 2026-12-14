// Ilustraciones vectoriales en las mismas coordenadas que la pizarra y la tinta.
// u también puede saltar de 0 a 1 con movimiento reducido.
export function drawFoundation({diagram,lang},u,art){
  const {ctx,box,path,text,tile,pay,check,route,cube,wallet,fg,sub,line,base,dark,amber,sky,rose,mint}=art;
  const violet='#a486ff',paper='#fff3dd',ink='#302243',swatch='#30254b';
  const arc=Math.sin(Math.PI*u);
  function fade(amount,paint){
    if(amount<=0)return;
    ctx.save();ctx.globalAlpha*=amount;paint();ctx.restore();
  }
  function gradient(x,y,w,a,b){
    const g=ctx.createLinearGradient(x-w/2,y-w/2,x+w/2,y+w/2);
    g.addColorStop(0,a);g.addColorStop(1,b);return g;
  }
  function coin(x,y,w=31){
    box(x-w/2,y-w/2+2,w,w,w/2,'#ae5627');
    box(x-w/2,y-w/2,w,w,w/2,gradient(x,y,w,'#ffed95','#ff9025'),'#ffda79',.7);
    box(x-w*.4,y-w*.4,w*.8,w*.8,w*.4,null,'#bf601e',.65);
    text(x,y,'₿',w*.59,'#6a3016');
  }
  function book(x,y,w=34){
    const h=w*1.23;
    ctx.save();ctx.translate(x,y);ctx.rotate(-.11);
    box(-w/2,4-h/2,w,h,3,'#412873','#9470e5');
    box(-w/2+2,2-h/2,w-2,h,2,paper);
    box(-w/2,-3-h/2,w,h,2.7,gradient(0,0,w,'#b398ff','#6b45c5'),'#caacfa');
    path([[-w*.33,-h/2-2],[-w*.33,h/2-4]],'#573499',1.1);
    for(let i=0;i<2;i++)box(-w*.18,-h*.29+4*i,w*(.5-i*.12),1.6,1,paper);
    for(let i=0;i<4;i++)tile(w*(.05+.13*(i%2)),w*(.08+.13*(i>>1)),w*.117,[amber,paper,violet,rose][i]);
    ctx.restore();
  }
  function person(x,y,color,hair){
    box(x-21,y-23,42,48,20,hair);
    box(x-23,y+10,46,26,11,color);
    box(x-6,y+3,12,16,6,'#e48c60');
    box(x-16,y-15,32,30,13,'#ffbe86');
    box(x-16,y-17,23,8,5,hair);
    for(const i of [-1,1])box(x+6*i-1.2,y-4,2.4,4,1.2,ink);
    path([[x-3,y+5],[x,y+6.4],[x+3,y+5]],ink,1.1);
  }
  function badge(x,y,value,color=mint,w=42){
    box(x-w/2,y-8,w,16,5,swatch,color,.65);
    text(x,y,value,9,color,w-5);
  }
  function key(x,y){
    box(x-25,y-10,20,20,10,amber);
    box(x-20,y-5,10,10,5,swatch);
    path([[x-6,y],[x+22,y],[x+22,y+9]],amber,5);
    path([[x+12,y],[x+12,y+7]],amber,4);
  }
  function slip(x,value,color=violet){
    box(x-34,11,68,82,6,swatch,color,.8);
    box(x-30,7,60,78,4,paper);
    box(x-21,15,18,4,1,color);
    for(const y of [25,31,73])box(x-21,y,42,2,1,'#c1aeac');
    if(value)text(x,51,value,15,ink,50);
  }
  function screen(x,color){
    box(x-6,66,12,15,2,color);
    box(x-21,79,42,4,2,color);
    box(x-40,16,80,54,6,swatch,color,1.4);
    box(x-35,21,70,42,3,dark);
  }
  function row(x,y,count,w,color){
    for(let i=0;i<count;i++)tile(x+(i-count/2)*(w+2)+1,y-w/2,w,color);
  }
  function waiting(moving){
    const cells=[[14,18,17],[47,12,12],[67,21,19],[8,47,12],[74,52,12],[21,70,14],[52,71,21]];
    for(const [i,[x,y,w]] of cells.entries())tile(x,y,w,[rose,violet,sky][i%3]);
    cube(176,50,80);
    const d=moving?u:0;
    pay(46+124.4*d,47+6.3*d-22*arc,moving?28-7*d:25+10*u);
    fade(u,()=>check(moving?204:61,moving?80:61,true));
  }
  switch(diagram){
    case 'purchase':
      person(29,45,violet,'#5d3853');person(197,45,sky,'#503128');
      path([[96,44],[130,44],[125,39]],sub,1.1);
      path([[130,44],[125,49]],sub,1.1);
      path([[130,56],[96,56],[101,61]],sub,1.1);
      path([[96,56],[101,51]],sub,1.1);
      coin(72+82*u,42-20*arc,32);
      book(154-82*u,56+19*arc,29);
      break;
    case 'price':{
      const price=lang?'1,000':'1.000',sum=lang?'2,000':'2.000';
      book(50,38);book(155,38);book(197,38);
      badge(50,81,price,amber,44);
      fade(1-u,()=>{badge(155,81,price,amber,40);badge(197,81,price,amber,40);});
      fade(u,()=>{badge(176,81,sum,amber,57);check(81,81,true);});
      break;
    }
    case 'wallet':
      wallet(50);slip(176,'✓');badge(50,72,'',violet,58);
      key(50,71);fade(u,()=>check(82,25,true));
      break;
    case 'available':
      row(50,46,2,25,rose);row(176,46,3,22,mint);
      for(const sign of [-1,1])path([[19,46-23*sign],[81,46+23*sign]],fg,2.7);
      fade(u,()=>badge(176,81,'3'));
      break;
    case 'access':
      box(20,41,60,44,2,sky);
      path([[9,42],[50,9],[91,42]],violet,1,true);
      box(38,50,24,35,2,swatch);text(50,65,'X',12,paper);
      fade(u,()=>{box(38,50,24,35,2,mint);check(50,67,true);});
      ctx.save();ctx.translate(176-91*u,62-14*arc);ctx.scale(-1,1);key(0,0);ctx.restore();
      break;
    case 'scam':
      slip(50,'');for(const y of [41,51,61])text(50,y,'• • • •',9,ink);
      box(139,17,74,49,9,swatch,sky);
      path([[150,66],[150,78],[165,66]],sky,1,true);
      text(176,42,'?',26,paper);
      fade(u,()=>{check(75,73,true);check(202,65,false);});
      break;
    case 'order':
    case 'review':{
      const changed=diagram==='review';
      for(const [i,x] of [50,176].entries()){
        slip(x,'',i?sky:violet);
        text(x,43,changed?(i?'Y':'X'):'Leo',13,ink);
        row(x,61,2,12,amber);
        fade(u,()=>check(x+27,43,!changed||!i));
      }
      route();break;
    }
    case 'waiting':
    case 'include':
      if(diagram==='include')route();
      waiting(diagram==='include');break;
    case 'nodes':
      screen(50,mint);screen(176,sky);route();
      pay(50,42,26);if(u)pay(50+126*u,42-17*arc,26);
      fade(u,()=>check(205,61,true));
      break;
    case 'limits':
      for(const [i,x] of [50,176].entries()){
        const n=i?4:2;
        text(x,22,n,15,fg);
        for(let j=0;j<5;j++)box(x-39+16*j,41,14,22,2,j<n?sky:base,line);
        fade(u,()=>{
          path([[x+8,35],[x+8,70]],fg,1.2);
          badge(x+8,80,'3',amber,24);check(x+34,23,!i);
        });
      }
      badge(113,51,'3',amber,26);
      break;
    case 'cost':
      row(50,46,3,24,amber);row(176,46,1,24,mint);
      text(113,47,'+',18,fg);fade(u,()=>badge(113,81,'3 + 1 = 4',mint,62));
      break;
    case 'space':
      for(const [i,x] of [50,153,199].entries()){
        box(x-21,24,42,42,4,swatch,i?sky:amber,1);
        if(i===0){row(x,36,2,15,amber);row(x,54,2,15,amber);}
        else row(x,45,2,15,sky);
        fade(u,()=>badge(x,81,i?'2':'4',i?sky:mint,26));
      }
      break;
    case 'capacity':
      for(let j=0;j<3;j++){
        box(135+28*j,23,26,26,3,base,sub,1);
        tile(11+28*j+126*u,25-19*arc,22,amber);
      }
      row(50,66,2,22,violet);
      fade(u,()=>badge(50,89,'2',mint,29));
      break;
    case 'flow':
      for(let i=0;i<4;i++){
        const y=14+i*23;
        fade(i<2?1-u*.7:1,()=>tile(41,y-7,18,amber));
        if(i<2){
          tile(167,y-7,18,sky);
          fade(u,()=>{path([[63,y+2],[163,y+2]],sub,1.2);check(113,y+2,true);});
        }
      }
      fade(u,()=>badge(113,73,'+2'));
      break;
    case 'build':
      cube(176,50,80);
      // Reservar nueve huecos de la cara frontal para las piezas que llegan.
      box(158.7,41.7,34.8,34.8,1,dark);
      for(let i=0;i<9;i++){
        const col=i%3,row=Math.floor(i/3),x=11+col*29,y=12+row*28;
        const tx=159+col*11.5,ty=42+row*11.5;
        box(tx,ty,11,11,1,swatch,line,.35);
        tile(x+(tx-x)*u,y+(ty-y)*u-10*arc,20-9.05*u,[violet,rose,amber][col]);
      }
      fade(u,()=>check(205,79,true));break;
    case 'verifyBlock':
      cube(50,50,77);check(44,53,false);
      screen(176,sky);route();
      fade(1-u,()=>text(176,42,'?',21,paper));
      fade(u,()=>check(176,42,false));break;
    case 'chain':
      cube(50,50,73,true,'1');cube(176,50,73,true,'2');
      fade(u,()=>{
        for(let i=0;i<3;i++)box(86+18*i,44,18,12,6,null,i===1?sky:amber,2.3);
        path([[95,50],[114,50]],amber,2);
        path([[113,50],[132,50]],sky,2);
      });
      break;
    case 'first':
      cube(176,50,71);route();
      pay(50+121*u,49+4*u-22*arc,35-16*u);
      badge(50,84,'0',rose,28);fade(u,()=>badge(176,84,'1',mint,28));break;
    case 'public':
      slip(50,'');text(50,42,'X',12,ink);row(50,60,2,13,amber);
      person(176,45,violet,swatch);badge(176,43,'?',paper,32);
      fade(u,()=>check(76,66,true));break;
    case 'post':
      slip(50,'X');box(28,14,44,16,2,paper);text(50,22,'Ana',10,ink);
      slip(176,'X',sky);row(176,67,2,10,amber);
      fade(u,()=>{
        for(const x of [50,176])box(x-12,39,24,24,7,null,'#b63f57',1.7);
        path([[62,51],[164,51]],'#da536d',1.7);
      });
      break;
    case 'lightning':
      for(let j=0;j<3;j++){
        const y=10+29*j;
        box(24,y,52,22,11,gradient(50,y,45,'#ffda77','#cd672c'),'#ffc076');
        for(let i=0;i<3;i++)path([[39+11*i,y+2],[35+11*i,y+10]],'#a65424',2);
      }
      route();
      box(135,25,82,50,18,swatch,violet,1.1);
      path([[148,50],[205,50]],violet,2.5);
      for(const [i,x] of [148,205].entries())pay(x,50,18,i?'L':'A',i?sky:amber);
      path([[181,32],[164,53],[175,53],[171,68],[187,47],[177,47]],amber,1,true);
      for(let i=0;i<3;i++)fade(Math.min(1,u*3-i),()=>check(147+i*29,84,true));
      break;
    case 'split':
      box(5,16,216,60,18,swatch,violet,.9);
      path([[113,24],[113,68]],violet,1.4);
      row(50,34,4,18,amber);row(50,57,4,18,amber);row(176,46,2,18,sky);
      fade(u,()=>badge(113,83,'8 + 2 = 10',mint,73));break;
  }
}
