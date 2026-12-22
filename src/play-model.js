// Reglas de los juegos de las clases. Sin pantalla ni red: todo se puede comprobar en los tests.
import {HALVING,subsidy} from './format.js';

// ---------- La subasta ----------
// Cada persona paga hasta una parte de lo que tiene. Se venden tres panes cuando quedan tres manos.
// En la última ronda, quien no recibió nada ofrece todo lo que tiene. Aun así no le alcanza.
const limit=[.9,.8,.7,.6,.5,.4],last=[1,1,1,.6,.5,.4];
export const LOAVES=3;
export const auctions=[
  {step:1,chips:[10,10,10,10,10,10]},
  {step:2,chips:[20,20,20,20,20,20]},
  {step:2,chips:[10,10,10,30,30,30],first:[0,0,0,1,1,1],limit:last}
];
export const hands=(round,price)=>auctions[round].chips.map((n,i)=>Math.round(n*(auctions[round].limit||limit)[i])>=price);
export const isSold=(round,price)=>hands(round,price).filter(Boolean).length<=LOAVES;
export function soldAt(round){
  let price=auctions[round].step;
  while(!isSold(round,price))price+=auctions[round].step;
  return price;
}

// ---------- El plato ----------
// Cuántas veces cuesta lo de antes. Sin moneda: solo se comparan dos números.
export const times=(before,now)=>before>0&&now>0&&Number.isFinite(now/before)?now/before:null;

// ---------- La canasta ----------
export const remains=(yearly,years)=>1/(1+yearly/100)**years;

// ---------- La botella ----------
// Lo que pagaría cada persona, en el orden en que llegan. Compran las que más ofrecen: el precio
// sube hasta que quedan tantas manos como botellas. Si sobran botellas, se queda en lo mínimo.
export const thirst=[4,9,2,14,6,20,3,11,7,26,5,17];
export function market(bottles,people){
  const pay=thirst.slice(0,people),order=pay.map((v,i)=>[v,i]).sort((a,b)=>b[0]-a[0]);
  return {price:people>bottles?order[bottles][0]+1:1,gets:pay.map((_,i)=>order.findIndex(o=>o[1]===i)<bottles)};
}

// ---------- La isla de las conchas ----------
// El mismo mercado, pero aquí quien juega decide qué pasa. Cada suceso cambia cuántas hay o cuánta gente las quiere.
export const tides=[{id:'boat',people:4},{id:'star',people:3},{id:'fad',people:-4},{id:'beach',shells:5},{id:'storm',shells:-2},{id:'copies',shells:3}];
export function isle(on){
  const sum=k=>tides.reduce((n,t)=>n+(on.has(t.id)&&t[k]||0),0),shells=4+sum('shells'),people=5+sum('people');
  return {shells,people,...market(shells,people)};
}
// fixed: ya pasó y no se puede quitar. closed: ese día no puede pasar.
export const quests=[{fixed:[],closed:[],ok:s=>s.price>=10},{fixed:['boat','star'],closed:['fad'],ok:s=>s.price===1},{fixed:['storm'],closed:['beach','copies'],ok:s=>s.price===1}];

// ---------- ¿Quién compra después? ----------
// lengths: cuántas ofertas llegan en cada partida antes de que no venga nadie. offer(0) es lo que pagaste.
export const chains={sticker:{offer:i=>10*2**i,left:1,lengths:[3,1,4,2]},bike:{offer:i=>60+5*i,left:60,lengths:[2,1,3]}};

// ---------- ¿Subió de verdad? ----------
// Compraste por 100 y vendes por 150. Un pan costaba 10 y ahora cuesta más.
export const loaves=(up,care=0)=>(150-care)/(10*(1+up));

// ---------- Diez años de verdad ----------
// Septiembre de 2016 y de 2026. Casas e inflación: Estados Unidos (S&P Case-Shiller y BLS, en FRED). Oro: Banco Mundial,
// dólares por onza. Bitcoin: mempool.space. Teléfono: precio de salida y de segunda mano (Swappa) del mismo modelo.
export const decade={home:[183.925,335.754],gold:[1327,4319],phone:[649,61],bitcoin:[612.5,78193],prices:[241.428,336.94]};
export const grown=(k,now)=>100*(now||decade[k][1])/decade[k][0];

// ---------- Los 21 millones ----------
export const eras=['2009','2012','2016','2020','2024','2028','2032','2036','2040'];
export function issued(blocks){
  let sats=0;
  for(let era=0;blocks>0;era++){const n=Math.min(blocks,HALVING);sats+=n*subsidy(era*HALVING);blocks-=n;}
  return sats/1e8;
}
export const reward=era=>subsidy(era*HALVING)/1e8;

// ---------- El precio ----------
// Dólares por bitcoin cerca del 1 de enero de cada año. Fuente: historial público de mempool.space.
export const prices=[[2014,684.5],[2015,314],[2016,424.4],[2017,979.8],[2018,15444.3],[2019,3809.2],[2020,7193],
  [2021,28880],[2022,46464.5],[2023,16541.6],[2024,42269],[2025,93375],[2026,87497]];
// El último dato apuntado. Con la red real, la app pone en su lugar el precio de ahora.
export const latest={y:'2026-12-22',usd:47230};
export const withToday=usd=>[...prices,[null,usd>0?usd:latest.usd]];
export const between=(from,to,rows=prices)=>rows[to][1]/rows[from][1];
// Índice de precios de Estados Unidos (CPI-U, BLS) en enero de los años en que empieza o acaba el juego.
const cpi={2015:233.707,2018:247.867,2020:257.971,2021:261.582,2023:299.17,2026:325.252};
// Tres comienzos posibles, cinco años cada uno. El primer valor se pone en 100.
export const starts=[2018,2021,2015],YEARS=5;
export const track=start=>{const i=prices.findIndex(p=>p[0]===start);return prices.slice(i,i+YEARS+1).map(([,v])=>v/prices[i][1]*100);};
export const buys=(cash,start)=>cash*cpi[start]/cpi[start+YEARS];
export const ROOF=200,SAVINGS=1000,SLICE=200;
export const worth=g=>g.cash+g.units*g.path[g.i];
// Con un plan se mete la misma cantidad cada año, mientras quede efectivo y sin contar el último.
const feed=g=>{if(!g.plan||g.i>=YEARS)return g;const put=Math.min(SLICE,g.cash);return {...g,cash:g.cash-put,units:g.units+put/g.path[g.i]};};
export function begin(part,start=starts[0]){
  const path=track(start),plan=part==='bit',put=plan?0:SAVINGS*part;
  return feed({start,path,plan,i:0,cash:SAVINGS-put,units:put/path[0]});
}
// Pasa un año. En el primero se rompe el techo: se paga con lo guardado y, si no alcanza, vendiendo.
export function year(g){
  const next={...g,i:g.i+1};
  if(next.i===1){
    const cash=Math.min(next.cash,ROOF);
    next.cash-=cash;next.sold=ROOF-cash;next.units-=next.sold/next.path[1];
  }
  return feed(next);
}
export function move(g,choice){
  if(choice==='out')return {...g,cash:worth(g),units:0,plan:false};
  if(choice==='in')return {...g,cash:0,units:worth(g)/g.path[g.i],plan:false};
  return g;
}
export function hold(part,start){let g=begin(part,start);while(g.i<YEARS)g=year(g);return worth(g);}

// ---------- El bloque de doce lugares ----------
export const SEATS=12;
export const mine=[{id:'A',due:1},{id:'B',due:2},{id:'C',due:4}];
export const days=[
  {queue:[2,1,4,1,3,2,5,1],more:[[1,3,2,1,2,4],[2,1,1,3,2,1],[1,2,4,1,3,2],[2,1,1,3,1,2]]},
  {queue:[4,17,8,3,12,6,15,5,10,7,18,5,13,9,3,11,4,14,6,9,16,8,12,5,7,10],more:[[9,5,14,7,11,4,8,12,6,10,5],[6,12,9,5,15,8,10,7,4,11,13],[8,5,11,14,6,9,7,12,10,4,5],[7,13,6,9,10,5,8,12,4,11,6]]},
  {queue:[4,15,8,3,12,6,14,5,10,7,16,5,13,9,3,11,4,12,6,9,14,8,11,5,7,10],more:[[2,4,1],[3,1,2],[1,2,1],[2,1,3]]}
];
const line=list=>list.sort((a,b)=>b.fee-a.fee||a.at-b.at);
export function openDay(day,offers){
  let at=0;
  const rivals=days[day].queue.map(fee=>({id:'q'+at,fee,at:at++}));
  return {day,height:0,closed:null,inside:{},paid:{},waiting:line([...rivals,...mine.filter(m=>offers[m.id]).map(m=>({id:m.id,fee:offers[m.id],mine:true,at:at++}))]),at};
}
export const raise=(g,offers)=>({...g,waiting:line(g.waiting.map(e=>e.mine&&offers[e.id]>e.fee?{...e,fee:offers[e.id]}:e))});
// Entran las doce ofertas más altas. Después llegan pagos nuevos.
export function closeBlock(g,offers={}){
  const {waiting}=raise(g,offers);
  const closed=waiting.slice(0,SEATS),height=g.height+1,inside={...g.inside},paid={...g.paid};
  for(const e of closed)if(e.mine){inside[e.id]=height;paid[e.id]=e.fee;}
  let at=g.at;
  const more=(days[g.day].more[height-1]||[]).map(fee=>({id:'q'+at,fee,at:at++}));
  return {day:g.day,height,closed,inside,paid,waiting:line([...waiting.slice(SEATS),...more]),at};
}
// La oferta más baja que habría entrado a tiempo, con las otras dos tal como quedaron.
export function enough(day,id,offers){
  const {due}=mine.find(m=>m.id===id);
  for(let fee=1;fee<=20;fee++){
    let g=openDay(day,{...offers,[id]:fee});
    while(g.height<due&&!g.inside[id])g=closeBlock(g);
    if(g.inside[id])return fee;
  }
  return null;
}

// ---------- La red de verdad ----------
export function standing(pieces,offer){
  const rates=pieces.map(e=>e.rate).filter(v=>v!=null).sort((a,b)=>a-b);
  if(!rates.length)return null;
  return {total:rates.length,below:rates.filter(v=>v<offer).length,floor:rates[Math.floor(rates.length*.05)],middle:rates[Math.floor(rates.length/2)],top:rates.at(-1)};
}
export const offers=[.1,.2,.5,1,1.5,2,3,5,8,12,20,40,80];
// Un pago sencillo de hoy ocupa unas 141 unidades de espacio (una entrada y dos salidas).
export const cost=(rate,usd)=>({sats:Math.round(rate*141),usd:usd>0?rate*141/1e8*usd:null});
// Tres pagos para adoptar: uno que ofrece mucho, uno del montón y uno de los que menos ofrecen.
export function adoptable(next,waiting=[]){
  const known=list=>list.filter(e=>e?.id&&e.rate>0).sort((a,b)=>b.rate-a.rate),a=known(next),b=known(waiting);
  if(a.length<20)return null;
  const high=a[Math.floor(a.length*.08)],mid=a[Math.floor(a.length*.55)],low=b.length>20?b[Math.floor(b.length*.8)]:a.at(-1);
  return high.id!==mid.id&&mid.id!==low.id?[high,mid,low]:null;
}
// Dónde está ahora el pago adoptado: en el último bloque, entre los próximos, en la fila o fuera de la vista.
export function whereIs(id,{next,waiting=[],mined=[],height}){
  if(mined.some(e=>e.id===id))return {at:'block',height};
  if(!next)return null;
  return {at:next.some(e=>e.id===id)?'next':waiting.some(e=>e.id===id)?'line':'gone'};
}
