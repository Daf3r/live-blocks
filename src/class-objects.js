// Objetos del aula. El mismo dibujo sirve en la pizarra, la historia y las
// tarjetas. Cada pieza tiene su propio espacio de 100 × 100, centrado en (x,y).
import {drawExercise} from './class-exercise-art.js';
const navy='#182442',glass='#10203b',gold='#ffb33d',white='#fff6dc',ice='#cfedff',mint='#52efca';
const violet='#9974f6',blue='#6cc8ff',pink='#fa6883';
export function illustrate(ctx,picture,x,y,size,{spin=0,lit=false}={}){
  const kind=typeof picture==='string'?picture:picture.kind;
  ctx.save();
  ctx.translate(x-size/2,y-size/2);ctx.scale(size/100,size/100);
  ctx.lineCap='round';ctx.lineJoin='round';
  function gradient(a,b,x=10,y=6,w=70,h=80){
    const g=ctx.createLinearGradient(x,y,x+w,y+h);
    g.addColorStop(0,a);g.addColorStop(1,b);return g;
  }
  function rect(x,y,w,h,r,fill,stroke,width=1){
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
  }
  function disc(x,y,r,fill,stroke,width){rect(x-r,y-r,2*r,2*r,r,fill,stroke,width);}
  function path(coords,color,width){
    ctx.beginPath();
    for(const [x,y] of coords)ctx.lineTo(x,y);
    if(width){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
    else{ctx.closePath();ctx.fillStyle=color;ctx.fill();}
  }
  function label(value,x,y,n,ink=navy){
    ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='800 '+n+'px system-ui,sans-serif';
    ctx.fillText(value,x,y+n*.04);
  }
  function tilt(x,y,r){
    ctx.translate(x,y);ctx.rotate(r);ctx.translate(-x,-y);
  }
  function floor(x=50,y=88,w=92){
    ctx.beginPath();ctx.ellipse(x,y,w/2,4,0,0,2*Math.PI);
    ctx.fillStyle='#060e2545';ctx.fill();
  }
  const amber=gradient('#fff29b','#ff8c1a'),steel=gradient('#e7f4ff','#819fd8');
  function key(){
    rect(31,44,59,12,4,'#9e5724');
    rect(77,49,12,21,2,'#9e5724');rect(59,49,10,15,2,'#9e5724');
    rect(30,41,61,12,3,amber);rect(77,47,12,20,2,amber);rect(59,48,10,13,2,amber);
    disc(28,50,22,'#a15e30');disc(28,47,22,amber,'#ffe391',1.7);
    disc(25,47,9,navy,'#ce7728',3);path([[47,45],[87,45]],'#fff6b1',2);
  }
  function paper(){
    rect(16,9,68,86,7,'#a96a4a');rect(16,5,68,86,6,gradient('#fffef0','#f5d6ac'),white,1.5);
    rect(24,14,30,6,2,'#7d6097');
    for(let i=0;i<4;i++)rect(24,29+i*12,51-i%2*10,4,2,'#bb9285');
  }
  switch(kind){
    case 'node':{
      // El centro útil de la pantalla está en (39,44). La torre y su luz
      // quedan visibles cuando la clase superpone un pago o una lista.
      floor();
      path([[60,58],[65,85],[82,85],[82,65]],'#57659c',3);
      path([[31,70],[47,70],[49,85],[29,85]],gradient('#364e83','#a9c7ee',0,70,0,15));
      rect(17,84,44,6,2,'#415581');rect(17,83,44,4,2,steel);
      rect(78,11,21,76,4,'#3d5793','#9abbe9',1.2);
      rect(75,14,21,74,3,steel,ice,1);
      rect(77,17,17,63,2,gradient('#395887','#132449'));
      rect(80,21,11,2,1,navy);rect(80,26,11,2,1,navy);
      disc(85.5,39,4.1,navy);disc(85.5,39,2.1,lit?mint:blue);
      for(let i=0;i<6;i++)rect(80,51+i*4,11,1.75,.7,'#6888ba');
      rect(1,14,76,60,5,'#425998');
      rect(1,12,76,59,5,steel,ice,1.2);
      rect(3.6,14.4,70.8,51.4,3,navy);
      rect(5.5,16.2,67,47.7,2,gradient('#213c65','#0d1a36'));
      path([[7,17],[40,17],[10,63],[6,63]],'#ffffff09');
      rect(34,67,10,1.7,.8,'#47638d');disc(70,68,1.35,lit?mint:navy);
      if(lit)rect(5.5,16.2,67,47.7,2,null,mint,1.25);
      break;
    }
    case 'wallet':
    case 'phone':{
      floor(50,96,64);
      rect(20,2,60,95,10,'#564188','#bda5ff',1.5);
      rect(19,23,2,10,1,'#9477ed');rect(79,26,2,15,1,'#9477ed');
      rect(20,1,59,94,10,navy,'#e0d7ff',1.4);
      rect(23.5,4.7,52,86.5,7,gradient('#564aa2','#1c1943'));
      rect(38,6.7,23,4.3,2.15,'#101731');disc(56,8.85,1,'#6281b7');
      rect(39,86,21,2,1,ice);
      if(kind==='phone')break;
      rect(30,28,38,33,4,'#2a1f58');
      ctx.save();tilt(50,34,-.19);rect(32,23,31,20,2,amber);rect(35,26,9,2,1,'#b35824');ctx.restore();
      ctx.save();tilt(50,34,.09);rect(36,27,31,20,2,pink);ctx.restore();
      rect(29,33,40,27,4,gradient('#ccafff','#7350d6',36,34,18,27),'#efd5ff');
      disc(41,46.5,9.2,'#452782');label('₿',41,46.5,13,white);
      rect(56,41,15,11,2.5,'#422c83','#d1b2ff');disc(60.5,46.5,2.3,gold);
      for(const [a,k] of [[40,-1],[59,1]]){
        disc(a,73,7,'#ffffff24');
        path([[a,73+3*k],[a,73-3*k],[a-2.4,73-.4*k]],ice,1.55);
        path([[a,73-3*k],[a+2.4,73-.4*k]],ice,1.55);
      }
      break;
    }
    case 'miner':{
      floor(50,87);
      for(const x of [25,61]){
        ctx.beginPath();ctx.moveTo(x,36);ctx.bezierCurveTo(x-6,-1,x+21,2,x+15,33);
        ctx.lineWidth=4;ctx.strokeStyle='#c76925';ctx.stroke();
        ctx.lineWidth=1.5;ctx.strokeStyle='#ffcd60';ctx.stroke();
      }
      rect(16,20,70,30,4,'#c16a32');rect(15,18,67,20,3,amber,'#ffe5a7');
      for(let j=0;j<3;j++)rect(20+7*j,22,4,6,1,navy);
      rect(51,22,23,6,2,navy);
      for(let j=0;j<4;j++)disc(55+5*j,25,1.25,j===3?gold:mint);
      path([[3,40],[14,31],[89,31],[98,40],[98,77],[89,85],[3,85]],'#ac5329');
      path([[3,40],[14,31],[89,31],[98,40]],'#ffd988');
      for(let i=0;i<12;i++)path([[16+i*6,34],[13+i*6,38]],'#d98130',2);
      rect(2,39,93,46,4,gradient('#fff6c7','#f6832a',8,36,22,56),'#ffe195',1.5);
      for(const x of [26,71]){
        rect(x-20,42,40,40,4,navy);
        disc(x,62,18,'#0b162c','#a6b6d6',1.6);
        ctx.save();ctx.translate(x,62);ctx.rotate(spin*Math.PI*2);
        for(let j=0;j<7;j++){
          ctx.rotate(2*Math.PI/7);ctx.beginPath();ctx.moveTo(-2,-3);
          ctx.quadraticCurveTo(-9,-14,3,-16);ctx.quadraticCurveTo(1,-11,5,-4);
          ctx.fillStyle='#91a9d5';ctx.fill();
        }
        ctx.restore();disc(x,62,5.6,navy);disc(x,62,3.5,gold);
      }
      break;
    }
    case 'message':
      rect(5,21,90,65,8,'#ad602b');rect(5,17,90,65,8,amber,'#ffedac',2);
      path([[8,77],[48,42],[92,77]],'#db7728',2.6);
      path([[7,23],[50,56],[93,23]],'#ffe697');
      path([[7,23],[50,56],[93,23]],'#db7728',2.6);
      disc(50,50,17,'#924021');label(picture.value||'P',50,50,23,white);break;
    case 'key':
      tilt(50,50,-.57);key();break;
    case 'backup':
      tilt(50,50,-.08);paper();
      rect(23,26,56,50,2,'#ffedce');
      for(let i=0;i<12;i++)rect(24+18*(i%3),29+12*Math.floor(i/3),14,5,2,'#ab837a');
      rect(55,54,26,28,13,null,navy,5);rect(47,66,43,30,6,navy,ice);
      disc(68,78,5,gold);rect(66,79,4,10,1,gold);break;
    case 'receipt':
    case 'sign':
      paper();
      path([[24,79],[34,70],[30,83],[45,74],[46,81],[62,77]],'#5848b2',3);
      if(kind==='sign'){
        tilt(70,50,.57);
        rect(62,8,17,62,4,'#542a97');rect(62,9,12,62,3,violet);
        rect(62,18,17,6,1,gold);path([[62,69],[70,87],[79,69]],'#e49a44');disc(70,85,3,navy);
      }
      break;
    case 'address':
      // Destino ficticio. Sin datos de cobro ni códigos escaneables.
      rect(4,18,92,66,8,gradient('#ffe89f','#ffb033'),'#ffe8b2',2);
      rect(12,31,50,6,2,navy);rect(12,43,35,5,2,'#b3643a');
      rect(12,55,52,5,2,'#b3643a');
      disc(74,53,15,navy);path([[60,58],[74,82],[88,58]],navy);disc(74,52,6.5,white);break;
    case 'block':
    case 'pool':
      if(kind==='block'){
        path([[9,26],[27,9],[91,9],[73,26]],'#ffe394');
        path([[73,26],[91,9],[91,72],[73,90]],'#ab4256');
      }
      for(let i=0;i<16;i++){
        const j=i%4,k=Math.floor(i/4),color=[gold,pink,'#dd4885',violet][k];
        if(kind==='block')rect(9+16*j,26+16*k,15,15,2,color);
        else rect(6+23*j+i%3*2,5+k*21+j%3*3,12+i%4,12+i%4,2,color);
      }
      if(kind==='pool')rect(5,79,90,14,4,steel,ice);
      break;
    case 'bitcoin':
    case 'coin':
      disc(50,54,40,'#af5526');disc(50,49,40,amber,'#ffdf91',2);
      disc(50,49,33,null,'#c8732e',2.5);
      if(kind==='bitcoin')label('₿',50,49,49,'#7a3914');
      break;
    case 'book':
    case 'notebook':{
      const notebook=kind==='notebook';
      tilt(50,50,-.11);rect(15,9,70,84,6,'#342463');rect(18,12,66,77,5,white);
      rect(15,6,70,76,5,notebook?steel:gradient('#b499ff','#6435c7'),notebook?ice:'#dcbaff');
      if(notebook){
        for(let j=0;j<6;j++)rect(9,16+j*11,14,5,2,navy);
        for(let j=0;j<5;j++)rect(31,21+j*10,42,3,1,'#435782');
      }else{
        rect(24,7,3,73,1,'#6947ae');
        for(let j=0;j<2;j++)rect(35,20+j*8,37-10*j,3,1.5,white);
        for(let i=0;i<4;i++)rect(46+i%2*12,44+Math.floor(i/2)*12,11,11,2,[gold,white,violet,pink][i]);
      }
      break;
    }
    case 'cash':
      tilt(50,50,-.18);rect(4,28,92,53,5,'#358c79');
      rect(4,23,92,52,5,gradient('#b2f7b6','#5cc79e'),mint,2);
      rect(11,30,78,38,3,null,'#38896d',2);
      disc(50,49,19,'#286c61');label('$',50,48,31,white);
      for(const a of [21,79])disc(a,49,4,'#38896d');break;
    case 'person':
      rect(15,7,70,85,35,'#693b55');
      rect(9,63,82,33,18,violet);rect(40,51,20,23,9,'#da845e');
      rect(23,19,54,45,20,'#ffbe86');rect(22,15,42,14,7,'#693b55');
      for(const a of [40,60])rect(a,37,4,7,2,navy);
      path([[44,52],[50,55],[56,52]],navy,2.6);break;
    case 'store':
      rect(11,31,78,58,3,steel);rect(21,52,25,37,1,navy);rect(53,52,27,24,2,'#3d5793');
      for(let i=0;i<5;i++){
        const c=i%2?white:pink;
        path([[17+i*13,14],[31+i*13,14],[24+i*18,35],[5+i*18,35]],c);
        disc(14+i*18,35,9,c);
      }
      break;
    case 'chat':
      rect(5,12,90,63,15,gradient(ice,blue));
      path([[20,68],[20,90],[47,71]],blue);
      for(let j=0;j<3;j++)disc(29+21*j,44,6,navy);break;
    case 'search':
      path([[62,61],[88,87]],'#b95727',14);path([[62,60],[87,84]],gold,11);
      disc(39,39,30,glass,ice,8);disc(39,39,26,null,blue,3);
      path([[23,39],[29,29],[39,23]],ice,4);break;
    case 'fee':
      tilt(50,50,-.63);
      path([[5,24],[70,24],[96,50],[70,76],[5,76]],amber);
      disc(72,50,6,navy);label('₿',37,50,35);break;
    case 'clock':
      disc(50,50,41,glass,steel,7);
      for(let j=0;j<4;j++){tilt(50,50,Math.PI/2);rect(48,16,4,7,2,ice);}
      path([[50,29],[50,50],[69,59]],gold,5);disc(50,50,5,white);break;
    case 'coffee':
      rect(59,41,32,28,12,null,ice,9);
      rect(10,36,60,47,13,steel);rect(8,33,64,11,5,'#fff6dd');
      rect(13,36,54,6,3,'#844e34');rect(6,83,81,7,3,ice);
      for(const a of [28,43,58])path([[a,24],[a-4,16],[a,8]],'#92accf',4);
      break;
    case 'channel':
      rect(4,24,92,52,24,'#35224c',violet,4);
      path([[18,50],[82,50]],violet,4);disc(18,50,7,gold);disc(82,50,7,blue);
      path([[59,9],[28,56],[46,56],[40,91],[72,43],[54,43]],amber);break;
    case 'size':
      for(let j=0;j<4;j++)rect(11+41*(j%2),10+41*Math.floor(j/2),37,37,4,steel);
      break;
    case 'ruler':
      tilt(50,50,-.65);rect(3,31,94,38,3,amber);
      for(let j=0;j<9;j++)rect(9+10*j,32,3,j%2?11:20,1,navy);
      break;
    case 'colors':
      for(let j=0;j<4;j++)rect(10+20*j,19,18,62,4,[violet,pink,gold,mint][j]);
      break;
    case 'home':
      rect(16,38,68,51,3,steel);path([[4,44],[50,7],[96,44]],violet);rect(37,51,25,38,2,navy);
      break;
    case 'bank':
      rect(8,77,84,11,3,steel);path([[3,33],[50,9],[97,33]],ice);
      for(let j=0;j<4;j++)rect(15+j*20,35,11,42,1,steel);
      break;
    case 'chart':
      rect(11,10,78,80,6,navy,ice,2);
      path([[21,63],[39,44],[55,54],[77,28]],mint,6);
      break;
    case 'twoBlocks':
      path([[16,50],[84,50]],blue,7);
      for(const a of [24,76])illustrate(ctx,'block',a,50,53);
      break;
    case 'twoNodes':
      path([[16,50],[84,50]],blue,4);
      for(const a of [23,77])illustrate(ctx,'node',a,50,45);
      break;
    case 'chain':
      path([[12,50],[86,50]],blue,6);
      for(let j=0;j<3;j++)illustrate(ctx,'block',17+j*33,50,35);
      break;
    case 'network':
      path([[50,23],[22,74],[78,74],[50,23]],'#6888ba',5);
      for(const [a,b] of [[50,23],[22,74],[78,74]])illustrate(ctx,'node',a,b,43);
      break;
    default:
      drawExercise(kind,picture.value,{
        ctx,rect,disc,path,label,gradient,tilt,floor,navy,white,ice,amber,gold,mint,blue,pink,violet,
        draw:(object,a,b,w)=>illustrate(ctx,object,a,b,w)
      });
  }
  ctx.restore();
}

// Los controles siempre tienen texto propio. Su miniatura es decorativa y
// se vuelve a dibujar únicamente cuando cambia la pieza representada.
export function objectCanvas(kind){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=192;
  canvas.setAttribute('aria-hidden','true');
  illustrate(canvas.getContext('2d'),kind,96,96,188);
  return canvas;
}
