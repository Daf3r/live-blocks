// Reglas de los juegos de las clases. Sin pantalla ni red: todo se puede comprobar en los tests.
import {HALVING,subsidy} from './format.js';

// ---------- La subasta ----------
// Cada persona paga hasta una parte de lo que tiene. Se venden tres panes cuando quedan tres manos.
const limit=[.9,.8,.7,.6,.5,.4];
export const LOAVES=3;
export const auctions=[
  {step:1,chips:[10,10,10,10,10,10]},
  {step:2,chips:[20,20,20,20,20,20]},
  {step:2,chips:[10,10,10,30,30,30],first:[0,0,0,1,1,1]}
];
export const hands=(round,price)=>auctions[round].chips.map((n,i)=>Math.round(n*limit[i])>=price);
export const isSold=(round,price)=>hands(round,price).filter(Boolean).length<=LOAVES;
export function soldAt(round){
  let price=auctions[round].step;
  while(!isSold(round,price))price+=auctions[round].step;
  return price;
}

// ---------- La canasta ----------
export const remains=(yearly,years)=>1/(1+yearly/100)**years;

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
export const between=(from,to)=>prices[to][1]/prices[from][1];
// El juego recorre enero de 2018 a enero de 2023, con el primer valor puesto en 100.
export const ride=prices.slice(4,10).map(([,v])=>v/prices[4][1]*100);
export const ROOF=200, SAVINGS=1000;
export const worth=g=>g.cash+g.units*ride[g.i];
export function begin(part){return {i:0,cash:SAVINGS*(1-part),units:SAVINGS*part/ride[0]};}
// Pasa un año. En el primero se rompe el techo: se paga con lo guardado y, si no alcanza, vendiendo.
export function year(g){
  const next={...g,i:g.i+1};
  if(next.i===1){
    const cash=Math.min(next.cash,ROOF);
    next.cash-=cash;next.sold=ROOF-cash;next.units-=next.sold/ride[1];
  }
  return next;
}
export function move(g,choice){
  if(choice==='out')return {...g,cash:worth(g),units:0};
  if(choice==='in')return {...g,cash:0,units:worth(g)/ride[g.i]};
  return g;
}
export function hold(part){let g=begin(part);while(g.i<ride.length-1)g=year(g);return worth(g);}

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
