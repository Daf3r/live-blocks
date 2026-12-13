// Dos espacios cuadrados en la pizarra, con la misma geometría al cambiar de pantalla.
import { ageColor, group } from './block-layers.js';
import { legendGradient } from './color.js';
import { difference } from './inspection.js';

// Los enlaces apuntan al comienzo de un tema. Los talleres también se abren por separado.
export const topics=['intro','live','nodes','fit','build','traffic','privacy'];
export const chapters=[
  {id:'intro',answers:[false,true],title:'poolUnit',terms:'basicTerms',steps:['pool','sizeMap'],minutes:[5,10],lab:'live',practice:5,longOnly:true},
  {id:'wallet',answers:[true,false],title:'walletUnit',terms:'fundTerms',steps:['funds','send'],minutes:[5,10]},
  {id:'rules',answers:[false,true],title:'rulesUnit',terms:'fundTerms',steps:['verify','clash','relay'],minutes:[10,10],lab:'nodes',practice:4},
  {id:'fees',answers:[true,false],title:'feesUnit',terms:'spaceTerms',steps:['changeBack','feeRate'],minutes:[10,15],lab:'build',practice:4},
  {id:'demand',answers:[true,false],title:'demandUnit',terms:'spaceTerms',steps:['wave','evict'],minutes:[5,10],lab:'traffic',practice:5,longOnly:true},
  {id:'mining',answers:[false,true],title:'miningUnit',terms:'blockTerms',steps:['linked','proof','mineP'],minutes:[10,15],lab:'fit',practice:3},
  {id:'chain',answers:[false,true],title:'confirmations',terms:'blockTerms',steps:['depth','branch'],minutes:[5,10]},
  {id:'evidence',answers:[true,false],title:'evidenceUnit',terms:'privacyTerms',steps:['trail','receipt'],minutes:[10,10],lab:'privacy',practice:3,recap:2}
];
export const course=chapters.flatMap((unit,n)=>unit.steps.map((key,index)=>({
  key,chapter:unit.title,unit,index,n
})));
export const firstStep=id=>course.findIndex(step=>step.unit.id===id);
export const topicFor=name=>name==='class'||firstStep(name)>=0?'intro':topics.includes(name)?name:'live';

export function schedule(minutes){
  let start=0;
  return chapters.map(unit=>{
    const from=start;
    start+=unit.minutes[minutes===90?1:0];
    const lab=unit.longOnly&&minutes!==90?null:unit.lab||null;
    const practice=lab?unit.practice:0;
    const pair=unit.longOnly?0:start-from-unit.minutes[0];
    const recap=unit.recap||0;
    const phases=[['walk',start-from-practice-pair-recap-2]];
    if(lab)phases.push([lab,practice]);
    if(pair)phases.push([unit.id+'Pair',pair]);
    phases.push(['caseLink',2]);
    if(recap)phases.push(['exitTalk',recap]);
    return {name:unit.id,title:unit.title,from,to:start,lab,phases};
  });
}

const rightChoice={
  pool:0,sizeMap:1,funds:0,send:1,verify:1,clash:1,relay:0,changeBack:1,feeRate:0,
  wave:0,evict:1,linked:0,proof:1,mineP:1,depth:0,branch:1,trail:1,receipt:0,
};
export const journeySteps=i=>['depth','wave','proof'].includes(course[i].key)?2:1;

// Son dos ensayos independientes de los tiempos y tarifas reales de la red.
export function queueTrial(trial){
  const capacity=3, start=3, arrivals=trial>=1?3:0, included=trial>=2?capacity:0;
  return {capacity,waiting:start+arrivals-included,included};
}
export const draws=[34,62,7];
export const target=10;
export const proofFits=trial=>draws[trial]<target;


// Cada variante es un ejemplo previo a firmar. En ambos se cumple
// entrada = pago de Leo + cambio de Ana + comisión.
export function payment(higher=false){
  const input=2000, paid=1000, fee=higher?400:200, size=100;
  return {input,paid,fee,size,change:input-paid-fee,rate:fee/size};
}
export const rival={fee:600,size:200,rate:3};
// Un enlace de ejercicio nunca hereda parámetros, búsquedas, ids ni el servidor elegido.
export function classLink(origin, path, topic, lang) {
  const url = new URL(path, origin);
  if (url.origin !== origin || !['https:', 'http:'].includes(url.protocol)) return null;
  url.search = new URLSearchParams({ demo: '1', learn: topic === 'live' ? 'fit' : firstStep(topic)>=0 ? topic : topicFor(topic), lang });
  url.hash = '';
  return url.href;
}

const valid = e => e?.id && !e.coinbase && !e.dead && !e.gone && !e.unknown && !e.ghost;
function entry(e, x, y, s, now) {
  const k = group('age',e,null,now);
  const seconds = k < 0 ? null : Math.floor(now/1000-e.time);
  return { id:e.id, x, y, s, col:e.col, size:e.vsize > 0 ? e.vsize : null,
    rate:Number.isFinite(e.rate) && e.rate >= 0 ? e.rate : null, seconds,
    age:k < 0 ? '#797a86' : ageColor(k,seconds) };
}

// Solo la selección geométrica y los datos públicos que se muestran o comparan.
// El identificador se usa en memoria para contrastar la captura con el bloque siguiente.
export function snapshot(data, now=Date.now()) {
  if (!data.frame || data.stale) return null;
  const { board, waiting, partial } = data.frame;
  const pieces = [], u=100/board.edge;
  for (const {e,x,y,s} of board.tiles.values()) {
    if (!valid(e)) continue;
    pieces.push(entry(e,126+(x+(board.edge-board.cols)/2)*u,y*u,s*u,now));
  }
  const n=pieces.length;
  // La plantilla también es parte de la mempool. En el primer mensaje del
  // nodo puede ser lo único conocido. Las dos vistas apuntan al mismo pago.
  const queue=waiting.filter(e=>valid(e)&&!board.tiles.has(e.id)).slice(-108);
  const total=Math.min(144-queue.length,n);
  const sample=new Set(total>=2 ? examplePair({pieces}) : []);
  for(let j=0;sample.size<total&&j<total;j++)sample.add(pieces[Math.floor(j*n/total)]);
  const copies=[], rows=Math.max(4,Math.ceil(Math.sqrt(queue.length+total))), step=100/rows;
  const slots=[...sample].map(original=>({original})).concat(queue.map(e=>({e})));
  // Separar los dos ejemplos para dejar espacio a sus etiquetas.
  if(slots.length>5){
    const last=slots.length-3;
    [slots[1],slots[last]]=[slots[last],slots[1]];
  }
  slots.forEach(({original,e},i)=>{
    const size=Math.min(step*.92,Math.max(step*.24,Math.sqrt((original?.size||e?.vsize||100)/1000)*step));
    const dx=(step-size)*(.5+.32*Math.sin(10*i+2)), dy=(step-size)*(.5+.35*Math.cos(3*i));
    const x=i%rows*step+dx, y=Math.floor(i/rows)*step+dy;
    if(original)copies.push({...original,x,y,s:size,original});
    else pieces.push(entry(e,x,y,size,now));
  });
  if (!pieces.length) return null;
  return { pieces,n,copies,gradient:legendGradient,partial:!!partial || n!==board.tiles.size || !!data.partial, count:data.count, at:now,
    height:data.meta?.height, parent:data.meta?.id, source:data.source };
}

export function resultOf(frame, data) {
  const {meta,tip,mined,source}=data;
  if (!frame?.parent || !meta || !tip || data.stale || meta.id!==tip.id || source!==frame.source ||
      meta.height!==frame.height+1 || meta.reorg || (meta.previousblockhash && meta.previousblockhash!==frame.parent) ||
      mined?.length!==meta.tx_count || !mined?.[0]?.coinbase || mined.some(e=>!e.id) || frame.partial) return null;
  const ids = new Set(frame.pieces.slice(0,frame.n).map(e=>e.id));
  if (!ids.size) return null;
  const actual=mined.map(e=>e.id);
  const diff=difference({ids,source},actual,source);
  return { height:meta.height, hash:meta.id, included:new Set(actual.slice(1)),
    same:diff.matched.length, outside:diff.waiting.length, other:diff.extra.length };
}

export function examplePair(frame, by='size') {
  let min=null,max=null;
  for (const p of frame?.pieces || []) {
    const v=p[by];
    if (v==null || !Number.isFinite(v)) continue;
    if (!min || min[by]>v) min=p;
    if (!max || max[by]<v) max=p;
  }
  if (!min || min[by]===max[by]) return null;
  return max.x<min.x?[max,min]:[min,max];
}

// Un último hueco, transacciones independientes y tarifas constantes por vB.
// En Construye, las dos pequeñas caben juntas, o bien una grande por sí sola.
export const tasks={
  intro:course.map(({key},i)=>[key+'Title',[key+'A',key+'B'],rightChoice[key],key+'Result',i===course.length-1?'toPool':'next']),
  fit: [
    ['room',['both','one'],1,'oneFits','compare'],
    ['miner',['A','B'],1,'double','followB'],
    ['confirmed',['yes','notYet'],1,'proposed','arrive'],
    ['change',['A','B','C'],2,'replaced','mine'],
    ['winner',['A','B','C'],2,'settled','again']
  ],
  nodes: [
    ['whichNode',['A','B','both'],0,'oneNode','propagate'],
    ['twice',['one','two'],0,'copies','again']
  ],
  privacy: [
    ['reuse',['A','B'],0,'trace','revealNext'],
    ['identity',['yes','no'],1,'uncertain','again']
  ]
};
export function slot(i, revealed) {
  if(i===4 || (i===3 && revealed)) return 'C';
  if(i>=2 || (i===1 && revealed)) return 'B';
  return '';
}
export const offers = {
  A: { size:400, rate:1 }, B:{ size:200, rate:2 }, C:{ size:200, rate:3 }
};
export function packResult(picks) {
  let space=400, sats=0;
  for (const k of new Set(picks)) {
    const entry=Object.hasOwn(offers,k) && offers[k];
    if (!entry || space<entry.size) return null;
    space-=entry.size;
    sats+=entry.rate*entry.size;
  }
  return {space,sats};
}

// Ejemplo de un bloque de 9 pagos independientes de igual tamaño.
// Un empate favorece al que ya estaba. No se usa para predecir la red.
export function traffic(level, rate) {
  const existing=[6,5,4,3,2,1,1,1].slice(0,5+level);
  const more=[4,5,6,7,8,9].slice(0,level*2);
  const all=[...existing,...more].map((v,i)=>({rate:v,id:String(i)}));
  all.push({rate,id:'A'});
  all.sort((a,b)=>b.rate-a.rate);
  return { inside:all.slice(0,9), outside:all.slice(9), fits:all.slice(0,9).some(p=>p.id==='A') };
}
