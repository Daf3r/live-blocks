// Portada del enlace. Sirve la app en local y ejecuta CHROMIUM_PATH=/ruta/chromium
// node tests/visual/portada.mjs og.jpg. Usa el motor de mosaico con una muestra fija.
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const p=await browser.newPage({viewport:{width:1200,height:630}});
  const base=process.env.BASE_URL||'http://localhost:3000';
  await p.goto(base+'/?demo=1&lang=es');
  const jpeg=await p.evaluate(async()=>{
    const {pack}=await import('/src/pack.js'), {feeCss}=await import('/src/color.js');
    const {facet}=await import('/src/tiles.js');
    const cv=document.createElement('canvas');
    cv.width=1200;cv.height=630;
    const c=cv.getContext('2d'), fg='#faf9f6', dim='#bbc1d0', accent='#ffad4d';
    const square=(x,y,w,col)=>{
      c.fillStyle=col;c.fillRect(x,y,w,w);facet(c,x,y,w,w);
    };
    const text=(str,x,y,size,weight,col,spacing=0,font='system-ui')=>{
      c.font=weight+' '+size+'px '+font;
      c.letterSpacing=spacing+'px';c.fillStyle=col;c.fillText(str,x,y);
    };
    c.fillStyle='#0b0d13';c.fillRect(0,0,1200,630);
    let seed=104;
    const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const cols=48, cell=11, sizes=Array.from({length:1300},()=>{
      const k=next();
      return k<.39?1:k<.72?2:k<.89?3:k<.953?4:k<.983?5:k<.996?6:8;
    });
    const {pos}=pack(sizes,cols);
    for (const [x,y,s] of pos) {
      if(y+s>cols)continue;
      const progress=(y+s*.5)/cols, variation=.18*(next()-.5);
      const col=feeCss(10**(1.65-2.45*progress+variation));
      const distance=Math.max(0,1-x/12);
      const fly=distance>0 && next()<distance*.78;
      const dx=fly?Math.round(38+next()*142*distance):0;
      const dy=fly?Math.round((next()-.5)*42):0;
      const left=620+x*cell-dx, top=51+y*cell+dy;
      if (fly && (left<556 || top+s*cell>=598))continue;
      if (fly) {
        const trail=c.createLinearGradient(left-40,0,left,0);
        trail.addColorStop(0,'transparent');trail.addColorStop(1,col);
        c.fillStyle=trail;c.globalAlpha=.27;
        c.fillRect(left-40,top,40,s*cell-2);c.globalAlpha=1;
      }
      square(left,top,s*cell-2,col);
    }
    ['#ff9e32','#ffcd6c','#9759ec','#ef6386'].forEach((col,i)=>square(57+i%2*25,62+(i>>1)*25,22,col));
    text('LIVE·BLOCKS',122,98,32,850,fg,1);
    text('Del mempool',51,246,70,850,fg,-3.7);
    text('al bloque.',51,324,78,850,accent,-3.8);
    text('Sigue las transacciones de',56,413,29,500,dim,-.55);
    text('Bitcoin en tiempo real.',56,453,29,550,fg,-.55);
    text('live-blocks.polarzero.dev',57,565,22,500,dim,0,'monospace');
    return cv.toDataURL('image/jpeg',.94).split(',')[1];
  });
  await writeFile(process.argv[2]||'portada.jpg',Buffer.from(jpeg,'base64'));
}finally{await browser.close()}
