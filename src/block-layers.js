// Una vista alternativa solo cambia la tinta de la plantilla. No se toca e.rate,
// el color del explorador, el orden, el área ni los filtros por tarifa.
import { T } from './i18n.js';
import { palette } from './color.js';
import { FLAG, hasFlag } from './flags.js';
import { fix } from './format.js';

const minute = 60000;
const modes = ['fee','age','recent','stability','type'];
const neutral = '#777e92';
const hues = {
  age:['#ffe582','#ff8856','#bd75ed','#537bde'],
  recent:['#fff29a','#ffa447','#d65eb2','#55579e'],
  stability:['#6763c6','#59c5c4','#ff995b','#ffde72'],
  type:['#ff9655','#c57bff','#478aeb','#5ecabb'],
};
// Dentro de una hora suele caer casi todo el bloque. Conservar el tono de
// cada tramo y graduarlo por minutos permite reconocer oleadas más pequeñas.
const ageRamps=[
  ['#fff6b0','#ffed96','#ffe582','#ffdb71','#ffd162'],
  ['#ffba55','#ffab52','#ff9a4d','#ff8f4f','#ff7955','#f36562','#df526e','#cd4471'],
  ['#da91ed','#c883ec','#b263da','#9e52c9','#8447b8'],
  ['#708fed','#5e80e6','#537bde','#466bc0','#415da8'],
];
export function ageColor(index,seconds) {
  const ramp=ageRamps[index];
  if (!ramp) return neutral;
  const t=index===0?seconds/60:index===1?Math.log(seconds/60)/Math.log(60):
    index===2?(seconds-3600)/82800:(seconds-86400)/259200;
  return ramp[Math.max(0,Math.min(ramp.length-1,Math.floor(t*ramp.length)))];
}
export function keys(mode) {
  switch (mode) {
    case 'age': return ['<1 min','1–60 min','1–24 h','≥24 h'];
    case 'recent': return ['<5 s','5–20 s','20–60 s',T`Resto`];
    case 'stability': return [T`Inicial`,T`Entrada`,T`1 regreso`,T`2+ regresos`];
    case 'type': return ['OP_RETURN','Taproot','SegWit v0',T`Otros`];
    default: return [];
  }
}
export function layerName(mode) {
  return mode==='age' ? T`Antigüedad` : mode==='recent' ? T`Actividad` :
    mode==='stability' ? T`Estabilidad` : mode==='type' ? T`Tipo` : T`Tarifa`;
}
export function colors(mode) {
  if (mode==='fee') return [];
  return palette()==='cb' ? ['#ffe97b','#64d6a0','#3089a5','#534896'] : hues[mode];
}
// Mempool TransactionFlags. Hay transacciones con más de una marca. La
// prioridad es la misma que en la leyenda. Estas son características, no identidades.
export function group(mode,e,record,now) {
  if (mode==='age') {
    const age = now/1000-e.time;
    return !Number.isFinite(e.time) || !(e.time>0) || age<0 ? -1 : age<60 ? 0 : age<3600 ? 1 : age<86400 ? 2 : 3;
  }
  if (mode==='type') {
    const f=e.flags;
    if (!Number.isSafeInteger(f) || f<=0) return -1;
    if (hasFlag(f,FLAG.opReturn)) return 0;
    if (hasFlag(f,16384)) return 1;
    if (hasFlag(f,4096) || hasFlag(f,8192)) return 2;
    return 3;
  }
  if (!record) return -1;
  if (mode==='recent') {
    const dt=record.entered==null ? Infinity : now-record.entered;
    return dt<5000 ? 0 : dt<20000 ? 1 : dt<minute ? 2 : 3;
  }
  return record.returns ? Math.min(3,record.returns+1) : record.entered==null ? 0 : 1;
}

// La primera muestra es el origen, nunca una ráfaga de entradas. Historial
// acotado de las ausentes para detectar reingresos sin retener plantillas.
export function activityLog() {
  const records=new Map(), away=new Map();
  let since=null, last, bins=[], previous;
  function reset() { records.clear(); away.clear(); since=last=previous=null; bins=[]; }
  function observe(board,now) {
    if (last!=null && (now<last || now-last>minute)) reset();
    if (previous===board) { last=now; return; }
    previous=board;
    if (since==null) since=now;
    const bucket=Math.floor(now/2000);
    if (bins.at(-1)?.bucket!==bucket) {
      bins.push({bucket,plus:0,minus:0});
      if (bins.length>31) bins.shift();
    }
    const b=bins.at(-1);
    for (const [id,r] of records) if (!board.tiles.has(id)) {
      records.delete(id); r.turns++; b.minus++;
      away.set(id,r);
    }
    for (const [id,t] of board.tiles) {
      let r=records.get(id);
      if (r) {
        if (r.x!==t.x || r.y!==t.y) r.moves++;
      } else {
        r=away.get(id);
        if (r) { away.delete(id); r.returns++; }
        else r={first:now,turns:0,moves:0,returns:0,entered:null};
        if (last!=null) { r.entered=now; r.turns++; b.plus++; }
        records.set(id,r);
      }
      r.x=t.x; r.y=t.y;
    }
    while (away.size>4096) away.delete(away.keys().next().value);
    last=now;
  }
  function windowAt(board,now) {
    if (since==null || now<last || now-last>minute) return null;
    let added=0;
    for (const [id,r] of records) if (r.entered!=null && now-r.entered<minute)
      added+=board.tiles.get(id)?.e.vsize || 0;
    return {bins, seconds:Math.min(60,Math.floor((now-since)/1000)),
      share:board.weight>0 ? 100*added/board.weight : null};
  }
  return {reset,observe,windowAt,get:id=>records.get(id)};
}

export function createLayers({el,loadFail,repaint}) {
  const get=k=>document.getElementById('a-'+k);
  const log=activityLog(), btn=get('color'), chart=get('spark'), legend=get('key');
  let mode=new URLSearchParams(location.search).get('layer');
  if (!modes.includes(mode)) mode='fee';
  let shown, board, now=0, counts=[], signature, marks, painted;
  const swatch=col=>{
    const i=el('i'); i.style.background=col; return i;
  };
  function choose(key) {
    if (key===mode) return;
    mode=key; signature=null; repaint();
  }
  btn.onclick=async()=>{
    const panel=await import('./layer-picker.js').catch(loadFail);
    if (!panel || !btn.isConnected || btn.disabled || document.querySelector('dialog[open]')) return;
    panel.pickLayer({el,mode,modes,counts,choose,swatch});
  };
  function show(next,lang) {
    const sig=next+lang+palette();
    if (sig===signature) return;
    signature=sig;
    const ink=colors(next), name=layerName(next);
    btn.replaceChildren(el('span','a-chip',null,...ink.map(swatch)),el('b','',name),el('i','a-chevron'));
    btn.setAttribute('aria-label',T`Color de los cuadrados`+' · '+name);
    btn.title=T`Color de los cuadrados`;
    legend.replaceChildren(...keys(next).map((v,i)=>el('span','',null,swatch(ink[i]),v)));
    legend.hidden=!ink.length;
  }
  function refresh(m,time,lang,suspended) {
    board=m; now=time;
    const next=suspended?'fee':mode;
    btn.disabled=suspended;
    show(next,lang);
    shown=next;
    if (shown==='fee') { marks=null; return; }
    const ink=colors(shown), graduated=shown==='age' && palette()!=='cb';
    counts=[0,0,0,0,0];
    let changed=false;
    if (!marks || marks.size!==m.tiles.size || m!==painted) marks=new Map();
    painted=m;
    for (const [id,t] of m.tiles) {
      const i=group(shown,t.e,log.get(id),now);
      counts[i<0?4:i]++;
      const col=graduated ? ageColor(i,now/1000-t.e.time) : ink[i] || neutral;
      if (marks.get(id)!==col) changed=true;
      marks.set(id,col);
    }
    if (counts[4]) {
      if (!legend.querySelector('.a-na')) legend.append(el('span','a-na',null,swatch(neutral),T`Sin datos`));
    } else legend.querySelector('.a-na')?.remove();
    return changed;
  }
  function info(e) {
    if (!marks || !board.tiles.has(e.id) || e.where==='block') return null;
    const i=group(shown,e,log.get(e.id),now);
    return {col:marks.get(e.id),label:layerName(shown)+' · '+(keys(shown)[i] || T`Sin datos`)};
  }
  function spark(m,at,hide) {
    const stats=!hide && log.windowAt(m,at);
    get('activity').hidden=!stats || stats.share==null;
    if (!stats || stats.share==null) return;
    const value=stats.seconds ? fix(stats.share,1)+' %' : '—';
    const time=stats.seconds+' s';
    const txt=T`Espacio renovado en ${time}`+' · '+value;
    get('rotation').textContent=value+' · '+time;
    get('activity').title=txt;
    chart.setAttribute('aria-label',txt);
    const g=chart.getContext('2d'), bucket=Math.floor(at/2000);
    g.clearRect(0,0,240,48);
    const data=stats.bins.filter(b=>bucket-b.bucket<30);
    let max=1;
    for(const b of data) max=Math.max(max,b.plus,b.minus);
    g.fillStyle='#787f9b88'; g.fillRect(0,23,240,2);
    for (const b of data) {
      const x=232-8*(bucket-b.bucket);
      if (b.plus) { g.fillStyle='#48daa1'; g.fillRect(x,22,6,-Math.ceil(22*b.plus/max)); }
      if (b.minus) { g.fillStyle='#ff686f'; g.fillRect(x,26,6,Math.ceil(22*b.minus/max)); }
    }
  }
  return {log,refresh,info,spark, get marks(){return marks;}, get mode(){return mode;},
    reset(){log.reset();board=painted=marks=signature=null;get('activity').hidden=true;}};
}
