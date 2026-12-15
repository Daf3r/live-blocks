// Material manipulable de las clases. Las unidades son las de class-objects:
// el dibujo cabe en 100 × 100 y la etiqueta de la tarjeta da el dato exacto.
export function drawExercise(kind,value,art){
  const {ctx,rect,disc,path,label,gradient,tilt,floor,navy,white,ice,amber,gold,mint,blue,pink,violet,draw}=art;
  const brass='#a95018',apricot='#ffdb75';
  function token(x,y,r,hue){
    disc(x,y+r*.17,r,hue?'#384987':brass);
    disc(x,y,r,hue||gradient('#fff297','#ff9628',x-r,y-r,2*r,2*r),hue?ice:white,r*.075);
    disc(x,y,r*.72,null,hue?'#5654a0':'#c57120',r*.09);
    path([[x-r*.35,y-r*.32],[x-r*.14,y-r*.46]],white,r*.12);
  }
  // El último grupo va centrado. Las fichas no se tapan unas a otras.
  function grid(n,cx,cy,w,h,cols,paint){
    const rows=Math.ceil(n/cols),d=Math.min(w/cols,h/rows);
    for(let i=0;i<n;i++){
      const row=Math.floor(i/cols),inRow=Math.min(cols,n-row*cols);
      paint(cx+(i%cols-(inRow-1)/2)*d,cy+(row-(rows-1)/2)*d,d,i);
    }
  }
  function stack(x,y,r,n){
    for(let i=0;i<n;i++){
      const top=y-r*.38*i;
      rect(x-r,top-r*.32,2*r,r*.72,r*.32,gradient('#d0791a','#ffbf42',x-r,top,2*r,0),brass,1.5);
      path([[x-r*.5,top],[x-r*.5,top+r*.23]],white,1.6);
      if(i===n-1){
        ctx.beginPath();ctx.ellipse(x,top-r*.16,r,r*.39,0,0,2*Math.PI);
        ctx.fillStyle=amber;ctx.fill();ctx.lineWidth=1.7;ctx.strokeStyle=white;ctx.stroke();
      }
    }
  }
  function square(x,y,d,color){
    rect(x-.44*d,y-.38*d,.88*d,.88*d,.16*d,navy);
    rect(x-.44*d,y-.47*d,.88*d,.83*d,.14*d,gradient(white,color,x-d*.2,y-d*.63,d*.4,d*.68));
  }
  function arrow(x,y,w,c){
    path([[x,y],[x+w,y]],c,4);
    path([[x+w-7,y-7],[x+w,y],[x+w-7,y+7]],c,4);
  }
  switch(kind){
    case 'sat':token(50,52,26);label(1,50,52,27,'#75360f');break;
    case 'stack':floor();stack(50,73,31,5);break;
    case 'stacks':
      floor();stack(49,69,23,7);stack(26,80,22,4);stack(74,80,22,3);break;
    case 'balance':
      draw('phone',47,50,99);
      draw(value,50,48,43);
      rect(34,74,26,3,1.5,ice);
      token(78,72,19);break;
    case 'tokens':
      if(value===0){disc(50,50,29,null,blue,4);label('0',50,50,37,white);break;}
      grid(value,50,49,94,94,value<=9?3:4,(x,y,d)=>token(x,y,.432*d));break;
    case 'numbered':draw('coin',50,50,99);label(value,50,49,49,'#75360f');break;
    case 'pencil':
      tilt(50,50,.63);
      rect(39,3,22,73,4,amber,white,1.6);rect(52,4,9,72,3,'#e78225');
      rect(39,3,22,11,3,pink);rect(39,14,22,8,1,ice);
      path([[39,75],[50,97],[61,75]],'#ffdfa9');path([[46,89],[50,97],[54,89]],navy);break;
    case 'people':
      draw('person',28,50,54);draw('person',72,50,54);break;
    case 'badSignature':
      draw('sign',50,50,92);
      disc(74,74,21,pink);path([[65,65],[83,83]],navy,5);path([[65,83],[83,65]],navy,5);break;
    case 'safeCopy':
      draw('home',41,43,80);draw('backup',67,66,66);break;
    case 'cup':
      draw('coffee',50,50,91);disc(78,27,18,navy,gold,2);label(value,78,27,23,apricot);break;
    case 'feeTag':
      draw('fee',50,50,94);disc(60,55,24,navy);label(value,60,55,36,apricot);break;
    case 'spaceIn':
    case 'spaceOut':
      draw('size',46,45,77);disc(74,74,21,kind==='spaceIn'?mint:pink);
      path([[63,74],[85,74]],navy,5);
      if(kind==='spaceIn')path([[74,63],[74,85]],navy,5);
      break;
    case 'threshold':
      draw('node',50,50,98);
      label(value,39,40,32,apricot);
      for(let i=0;i<6;i++)rect(11+i*9.5,56,7,5,1,i<value?gold:'#6c7790');
      break;
    case 'spent':
      draw('receipt',44,47,90);
      disc(72,70,24,'#b32b4d',pink,3);path([[61,70],[83,70]],white,6);break;
    case 'copy':
    case 'compare':
      draw('receipt',37,44,75);draw('receipt',62,58,75);
      if(kind==='compare')draw('search',68,69,58);
      break;
    case 'lock':
      rect(27,12,46,67,23,null,ice,9);
      rect(12,40,76,53,10,amber,white,2);
      disc(50,62,9,navy);rect(46,61,8,19,3,navy);break;
    case 'offline':
      draw('node',50,50,94);path([[13,87],[85,10]],navy,12);path([[13,87],[85,10]],pink,7);break;
    case 'nodeSet':
      if(value==='AB'){
        path([[30,28],[69,28],[69,68]],mint,4);
        draw({kind:'nodeSet',value:'A'},30,32,55);draw({kind:'nodeSet',value:'B'},70,69,55);
      }else{
        draw('node',50,50,98);label(value,39,41,36,ice);
      }
      break;
    case 'conflict':
    case 'twoPayments':
    case 'linkedPayments':
      if(kind==='linkedPayments')path([[30,25],[70,25],[70,68]],mint,5);
      draw('message',30,33,58);draw({kind:'message',value:'Q'},70,68,58);
      if(kind==='conflict'){
        disc(50,50,16,'#a71c40',pink,2);label('!',50,50,24,white);
      }
      break;
    case 'send':
      draw({kind:'tokens',value:value[0]},28,46,56);
      arrow(52,46,14,white);label(value[1],85,46,34,ice);
      if(value[2])draw('fee',66,79,42);
      break;
    case 'destination':
      rect(6,19,88,63,9,amber,white,2);
      path([[10,24],[50,52],[90,24]],brass,4);
      disc(50,53,26,navy,white,2);label(value,50,53,37,white);break;
    case 'destinations':
      [...value].forEach((id,i)=>draw({kind:'destination',value:id},[24,76,50][i],i===2?72:30,49));break;
    case 'queue':
      grid(value,50,50,96,90,value<=3?value:value<=6?3:value<=9?3:4,(x,y,d,i)=>square(x,y,Math.min(57,d),[gold,pink,violet,blue][i%4]));
      break;
    case 'spaces':
      // Misma escala por unidad de espacio para todas las ofertas.
      for(let i=0;i<value;i++)square(50+(i-(value-1)/2)*24,50,24,blue);
      break;
    case 'rate':
      rect(8,86,84,6,3,ice);
      for(let i=0;i<8;i++)rect(18,76-9*i,64,7,2,i<value?gradient(gold,pink,0,72,0,-58):'#727f9a50');
      break;
    case 'flow':
    case 'sum':
      value.forEach((n,j)=>{
        const y=29+42*j,flow=kind==='flow';
        if(flow){
          path([[4,y],[22,y]],j?pink:mint,5);
          if(!j)path([[13,y-9],[13,y+9]],mint,5);
        }
        grid(n,flow?62:50,y,flow?60:80,40,flow?3:4,(x,a,d)=>flow?square(x,a,d,j?pink:mint):token(x,a,.41*d,j?blue:null));
      });
      break;
    case 'area':{
      // Una celda ocupa lo mismo al comparar dos filas de pagos.
      const [n,units]=value,cols=units===1?2:units===2?2:1,rows=Math.ceil(n/cols),d=15.5;
      for(let i=0;i<n;i++){
        const a=50+(i%cols-(cols-1)/2)*(units+.22)*d,b=50+(Math.floor(i/cols)-(rows-1)/2)*1.18*d;
        rect(a-d*units/2,b-d/2,d*units,d,.16*d,i%2?blue:gold);
        for(let j=1;j<units;j++)rect(a+(j-units/2)*d-1,b-d/2,2,d,0,navy);
      }
      break;
    }
    case 'work':
      draw('miner',50,38,76);
      for(let i=0;i<value;i++)disc(50+(i-(value-1)/2)*18,83,7,gold,white,1.5);
      break;
    case 'trial':
      draw('miner',50,37,85);rect(18,54,64,40,7,navy,apricot,2);label(value,50,74,31,apricot);break;
    case 'rules':
      value.forEach((ok,i)=>{
        const x=25+i*50;
        draw(i?'receipt':'miner',x,34,49);
        disc(x,75,18,ok?mint:pink);
        if(ok)path([[x-9,75],[x-3,81],[x+10,68]],navy,5);
        else for(const k of [-1,1])path([[x-k*7,68],[x+k*7,82]],navy,5);
      });
      break;
    case 'dice':
      for(let j=0;j<value;j++){
        const x=value===1?50:28+j*44,y=value===1?50:30+j*40;
        ctx.save();tilt(x,y,j?.19:-.16);
        rect(x-20,y-17,40,40,7,'#a5a1c0');rect(x-20,y-22,40,40,7,white,ice,2);
        disc(x,y-2,6.5,'#c53157');ctx.restore();
      }
      break;
    case 'linked':{
      const blocks=Array.from({length:value},(_,i)=>[
        50+(i-(value-1)/2)*16,50+(value===1?0:i%2?-18:18)
      ]);
      if(value>1)path(blocks,blue,4);
      for(const [x,y] of blocks)draw('block',x,y,value===1?74:36);
      break;
    }
    case 'height':
      draw('block',50,48,94);
      rect(10,44,81,36,6,navy,apricot,2);label(value,50,62,String(value).length>3?23:29,white);break;
    case 'hour':
    case 'timer':{
      const time=kind==='timer';
      if(time){rect(40,2,20,12,4,ice);rect(45,10,10,10,1,ice);}
      disc(50,53,40,navy,ice,5);
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6;disc(50+32*Math.sin(a),53-32*Math.cos(a),2,ice);
      }
      const angle=2*Math.PI*(time?(value%3600)/3600:value/12);
      if(time){
        ctx.beginPath();ctx.moveTo(50,53);ctx.arc(50,53,28,-Math.PI/2,angle-Math.PI/2);ctx.fillStyle='#ffb23959';ctx.fill();
      }else path([[50,53],[50,26]],white,4);
      path([[50,53],[50+24*Math.sin(angle),53-24*Math.cos(angle)]],gold,6);disc(50,53,5,apricot);break;
    }
    case 'spend':{
      const [name,receipt]=value;
      draw(receipt?'store':'wallet',32,49,59);
      arrow(55,49,16,ice);
      disc(82,50,16,receipt?gold:mint);label(name,82,50,21,navy);
      break;
    }
    case 'inputs':
      value.forEach((n,i)=>{
        const x=value.length===1?50:i?74:26;
        rect(x-21,19,42,62,5,white);rect(x-15,28,30,5,1,'#7454a4');
        label(n,x,56,28);
      });break;
    case 'route':
      value.forEach((n,i)=>{
        const y=28+44*i;
        rect(5,y-12,90,24,12,navy,ice,1.5);
        rect(9,y-8,82*n/8,16,8,i?blue:gold);
        disc(50,y,12,navy,ice,1.2);label(n,50,y,17,white);
      });break;
    case 'link':
      arrow(35,50,29,white);
      [...value].forEach((name,i)=>{
        const x=18+64*i;disc(x,50,17,i?blue:gold);label(name,x,50,22);
      });
      break;
    default:throw new Error('Unknown classroom object: '+kind);
  }
}
