// node --test tests/play.test.mjs — las clases de 30 a 60 minutos: tiempos, textos, dibujos y reglas de los juegos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {lessons,starts} from '../src/play-lessons.js';
import {sceneNames,smallNames} from '../src/play-art.js';
import {games,compared} from '../src/play-games.js';
import * as m from '../src/play-model.js';

test('cada clase dura entre 30 y 60 minutos, con un tiempo propio que suman sus pasos',()=>{
  for(const l of lessons){
    assert.ok(l.min>=30&&l.min<=60,l.id);
    assert.equal(l.steps.reduce((n,s)=>n+s.min,0),l.min,l.id);
    assert.equal(starts(l)[0],0);
    assert.equal(l.steps.at(-1).kind,'close');
    assert.ok(new Set(l.steps.map(s=>s.kind)).size>=4,l.id+' varía de actividad');
  }
  assert.equal(new Set(lessons.map(l=>l.min)).size,lessons.length,'duraciones distintas');
});

test('todos los textos están en español e inglés y cada paso lleva notas',()=>{
  const pair=v=>Array.isArray(v)&&v.length===2&&v.every(s=>typeof s==='string'&&s.trim());
  const walk=(v,path)=>{
    if(Array.isArray(v)&&v.some(s=>typeof s==='string')&&!/cover$/.test(path)){assert.ok(pair(v),path+' '+JSON.stringify(v));return;}
    if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))walk(x,path+'.'+k);
  };
  for(const l of lessons){walk(l,l.id);for(const s of l.steps)assert.ok(s.notes?.length&&s.t,l.id+' '+s.kind);}
  const es=JSON.stringify(lessons,(k,v)=>pair(v)?v[0]:v);
  assert.doesNotMatch(es,/\b(vos|podés|tenés|querés|vosotros|decidid)\b/i,'se trata de tú y de ustedes');
});

test('cada paso, opción e idea tiene un dibujo que existe',()=>{
  const objects=fs.readFileSync(new URL('../src/class-objects.js',import.meta.url),'utf8')+fs.readFileSync(new URL('../src/class-exercise-art.js',import.meta.url),'utf8');
  const has=k=>smallNames.includes(k)||objects.includes(`case '${k}'`);
  for(const l of lessons){
    assert.ok(sceneNames.includes(l.cover[0]));
    for(const s of l.steps){
      if(s.kind==='scene')assert.ok(sceneNames.includes(s.art),s.art);
      else assert.ok(games[s.kind]||['choice','cases','close'].includes(s.kind),s.kind);
      for(const v of [...(s.options||[]),...(s.cases||[]),...(s.ideas||[]),...(s.messages||[])])if(!Array.isArray(v))assert.ok(has(v.pic),`${l.id} ${v.pic}`);
      for(const v of [...(s.news||[]),...(s.twist?[s.twist]:[])])assert.ok(has(v.pic),`${l.id} ${v.pic}`);
      for(const c of s.cases||[]){
        const options=c.options||s.options;
        if(c.a==null)assert.equal(c.why.length,options.length,'un caso abierto responde a cada opción');
        else for(const a of [c.a].flat())assert.ok(options[a]);
      }
      if(s.twist)assert.ok(s.options.every(o=>o.then),'el imprevisto responde a cada opción');
    }
  }
});

test('la subasta: el doble de fichas dobla el precio, y quien recibe antes se lleva el pan',()=>{
  assert.deepEqual([0,1,2].map(m.soldAt),[7,14,12]);
  const total=m.auctions.map(a=>a.chips.reduce((x,y)=>x+y));
  assert.equal(total[1],2*total[0]);assert.equal(total[2],total[1]);
  assert.deepEqual(m.hands(0,7),m.hands(1,14));
  assert.deepEqual(m.hands(2,12),[false,false,false,true,true,true]);
  assert.ok(m.soldAt(2)>m.auctions[2].chips[0],'a quien no recibió no le alcanza ni con todo lo que tiene');
  assert.ok(m.soldAt(2)<m.soldAt(1),'y el pan subirá más cuando el dinero llegue a todos');
});

test('el plato y la canasta',()=>{
  assert.equal(m.times(4,10),2.5);assert.equal(m.times(0,10),null);assert.equal(m.times(4,0),null);assert.equal(m.times(NaN,3),null);
});

test('la botella: más gente sube el precio, más botellas lo bajan',()=>{
  assert.equal(m.market(12,3).price,1);assert.equal(m.market(5,5).price,1);
  for(let b=1;b<=12;b++)for(let n=1;n<=12;n++){
    const r=m.market(b,n);
    assert.equal(r.gets.filter(Boolean).length,Math.min(b,n));
    if(n<12)assert.ok(m.market(b,n+1).price>=r.price);
    if(b<12)assert.ok(m.market(b+1,n).price<=r.price);
    if(n>b)assert.ok(m.thirst.slice(0,n).filter(v=>v>=r.price).length<=b,'al precio de venta no quedan más manos que botellas');
  }
});

test('la canasta y la emisión',()=>{
  assert.equal(m.remains(100,1),.5);assert.equal(m.remains(10,0),1);
  assert.equal(m.issued(210000),10.5e6);assert.equal(m.issued(840000),19687500);
  assert.ok(m.issued(7e6)<=21e6);assert.equal(m.reward(4),3.125);
});

test('cinco años: tres comienzos, un mismo techo y un plan que gasta el efectivo',()=>{
  for(const start of m.starts){
    const path=m.track(start);
    assert.equal(path.length,m.YEARS+1);assert.equal(path[0],100);
    assert.equal(m.hold(0,start),800);assert.ok(m.buys(800,start)<800);
    for(const plan of ['bit',.5,1]){let g=m.begin(plan,start);while(g.i<m.YEARS){g=m.year(g);assert.ok(g.cash>=0&&g.units>=0&&Number.isFinite(m.worth(g)));}}
  }
  // El texto dice que el sobre 1 es el tramo de cinco años que menos subió.
  const all=m.prices.slice(0,-m.YEARS).map((_,i)=>m.between(i,i+m.YEARS));
  assert.equal(all.length,8);assert.equal(Math.min(...all),m.between(4,9));assert.equal(m.starts[0],2018);
  const g=m.year(m.begin(1));assert.equal(g.cash,0);assert.equal(g.sold,200);
  let slow=m.begin('bit');const put=[slow.units*100];
  assert.equal(slow.cash,800);slow=m.year(slow);assert.equal(slow.cash,400);while(slow.i<m.YEARS)slow=m.year(slow);assert.equal(slow.cash,0);assert.equal(put[0],200);
  assert.equal(m.move(m.begin('bit'),'out').plan,false,'vender o meter todo termina el plan');
});

test('el precio: hasta hoy, con el dato de la red si lo hay',()=>{
  assert.equal(m.withToday(50000).at(-1)[1],50000);assert.equal(m.withToday(null).at(-1)[1],m.latest.usd);
  const steps=m.prices.slice(1).map((_,i)=>m.between(i,i+1));
  assert.equal(Math.min(...steps),m.between(4,5));assert.equal(Math.max(...steps),m.between(3,4));
  assert.equal(Math.round((1-m.between(4,5))*100),75,'la caída de 2018 que cuenta la clase');
  for(const v of lessons.flatMap(l=>l.steps).flatMap(s=>s.news||[]))assert.ok(v.from>0&&v.to>0&&v.from!==v.to);
  const news=lessons.flatMap(l=>l.steps).find(s=>s.news).news,up=news.filter(v=>v.to>v.from).length;
  assert.ok(up>=2&&news.length-up>=2,'no se acierta diciendo siempre lo mismo');
});

test('las estafas: decir siempre «trampa» no basta',()=>{
  const {messages}=lessons.find(l=>l.id==='estafas').steps.find(s=>s.messages);
  const safe=messages.filter(v=>!v.trap);
  assert.ok(safe.length/messages.length>.33);
  for(const v of messages)assert.equal(v.lines.some(x=>x.bad),v.trap,v.who[0]);
});

test('la misma pregunta al empezar y al terminar, y un camino entre las clases',()=>{
  for(const l of lessons){assert.ok(l.ask.options.length>=3&&l.ask.end);if(l.next)assert.ok(lessons.some(v=>v.id===l.next&&v.id!==l.id));}
  assert.equal(lessons.filter(l=>!l.next).length,1);
});

test('el bloque: entran las doce ofertas más altas y lo de fuera sigue esperando',()=>{
  for(const day of m.days.keys()){
    let g=m.openDay(day,{A:12,B:8,C:1});const before=g.waiting.length;
    g=m.closeBlock(g);
    assert.equal(g.closed.length,Math.min(m.SEATS,before));
    const left=g.waiting.filter(e=>g.closed.every(c=>c.id!==e.id));
    assert.equal(left.length,g.waiting.length);
    for(const k of ['A','B','C'])assert.ok(m.enough(day,k,{A:12,B:8,C:4})>=1);
  }
  assert.equal(m.enough(0,'C',{A:1,B:1}),1,'un día tranquilo basta con lo mínimo');
  assert.ok(m.enough(1,'A',{B:8,C:4})>m.enough(1,'C',{A:12,B:8}),'la prisa cuesta más');
  const g=m.openDay(1,{A:5,B:5,C:5}),lower=m.raise(g,{A:1,B:9});
  assert.equal(lower.waiting.find(e=>e.id==='A').fee,5);assert.equal(lower.waiting.find(e=>e.id==='B').fee,9);
});

test('la red real se compara sin contar lo que no se sabe',()=>{
  const r=m.standing([{rate:1},{rate:2},{rate:3},{rate:null}],2.5);
  assert.equal(r.total,3);assert.equal(r.below,2);assert.equal(m.standing([],1),null);
});

test('el pago adoptado: tres para elegir y dónde está ahora',()=>{
  const next=Array.from({length:50},(_,i)=>({id:'n'+i,rate:i+1})),waiting=Array.from({length:40},(_,i)=>({id:'w'+i,rate:.1+i/100}));
  const [a,b,c]=m.adoptable(next,waiting);
  assert.ok(a.rate>b.rate&&b.rate>c.rate);assert.ok(c.id.startsWith('w'));
  assert.equal(m.adoptable(next.slice(0,5)),null);assert.equal(m.adoptable(next)[2].id,'n0');
  assert.deepEqual(m.whereIs('x',{next,mined:[{id:'x'}],height:9}),{at:'block',height:9});
  assert.equal(m.whereIs('n3',{next}).at,'next');assert.equal(m.whereIs('w3',{next,waiting}).at,'line');
  assert.equal(m.whereIs('z',{next,waiting}).at,'gone');assert.equal(m.whereIs('z',{next:null}),null,'mientras se sella un bloque no se sabe');
  assert.equal(m.cost(1,100000).sats,141);assert.ok(Math.abs(m.cost(1,100000).usd-.141)<1e-9);assert.equal(m.cost(1,null).usd,null);
});

test('la isla: cada reto se resuelve, y ninguno viene resuelto',()=>{
  const ids=m.tides.map(t=>t.id);
  for(const q of m.quests){
    const free=ids.filter(x=>!q.fixed.includes(x)&&!q.closed.includes(x));let wins=0;
    for(let b=0;b<1<<free.length;b++){
      const s=m.isle(new Set([...q.fixed,...free.filter((_,j)=>b>>j&1)]));
      assert.ok(s.shells>=1&&s.shells<=12&&s.people>=1&&s.people<=12,'cabe en el dibujo');
      if(q.ok(s))wins++;
    }
    assert.ok(wins>0);assert.ok(!q.ok(m.isle(new Set(q.fixed))));
  }
  assert.ok(m.isle(new Set(['storm'])).shells===2,'el tercer reto dice que quedan dos');
  assert.deepEqual([m.isle(new Set(['boat','star'])).people,m.isle(new Set(['boat','star'])).price],[12,12],'lo que dice el segundo');
});

test('de mano en mano, en panes y en diez años',()=>{
  for(const c of Object.values(m.chains))for(const n of c.lengths){assert.ok(n>=1&&n<=4,'cabe en el dibujo');assert.ok(c.offer(n)>c.offer(0));}
  assert.equal(m.loaves(0),15);assert.equal(m.loaves(.5),10);assert.ok(m.loaves(1)<10);assert.ok(m.loaves(.4,20)<10);
  assert.ok(m.grown('home')>m.grown('prices')&&m.grown('gold')>m.grown('home')&&m.grown('phone')<10);
  const falls=m.prices.slice(1).filter(([y,v],i)=>y>2017&&v<m.prices[i][1]/2);
  assert.equal(falls.length,2,'las dos caídas que cuenta el cofre');
});

test('el pago adoptado: con la red tranquila, ofrecer lo normal no es ofrecer poco',()=>{
  const calm=[...Array(10).fill(9),...Array(10).fill(3),...Array(80).fill(.21)];
  assert.match(compared(.21,calm)[0],/lo mismo que muchos/);
  assert.match(compared(.1,calm)[0],/de los que menos/);
  assert.match(compared(3,calm)[0],/más que 8 de cada 10/);
  assert.match(compared(9,calm)[0],/de los que más/);
  assert.doesNotMatch(compared(1,[1,2])[0],/que/,'con pocos pagos no se compara');
});
