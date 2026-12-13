import { word as t } from './class-text.js';
import { label as l } from './class-library.js';

export const roles=()=>[l('wallet'),...['A','B','C'].map(c=>t('node')+' '+c),l('miner')+' 1',l('miner')+' 2',l('shop')];
const rates=[1,3,6], limits=[1,3,5];

// Solo se simula la propagación inicial a los vecinos dibujados. Las reglas de la
// mempool local no cambian las reglas para validar el bloque que se reciba después.
export function simulation(path){
  const turn=path.length,rate=rates[path[0]], names=roles();
  const nodes=limits.map((min,i)=>{
    const choice=path[1+i];
    return choice==null?null:choice===1?'off':rate>=min||choice===2?'sent':'omit';
  });
  const known=[nodes.slice(0,2).includes('sent'),nodes[2]==='sent'];
  const choices=['include','other','double'];
  const miners=known.map((has,i)=>!has&&path[4+i]===0?'other':choices[path[4+i]]);
  const detail=[...nodes,...miners].map((v,i)=>v?names[i+1]+' · '+l(v):'').filter(Boolean);
  const base={turn,rate,nodes,known,miners,names,detail,active:Math.min(turn,6),phase:turn===0?1:turn<4?2:turn<6?3:4};
  if(!turn)return {...base,prompt:l('pay'),options:rates.map(x=>x+' sat/vB')};
  if(turn<4)return {...base,prompt:l('relay'),note:l('min')+' '+limits[turn-1]+' sat/vB',options:['normal','unplug','allow'].map(l)};
  if(turn<6)return {...base,prompt:l('which'),note:l(known[turn-4]?'conflict':'unknown'),
    options:choices.map(l),disabled:known[turn-4]?-1:0};
  if(turn===6)return {...base,prompt:l('sell'),options:[l('sellNow'),l('wait')]};
  const win=path[7], pick=miners[win], result=pick==='double'?'invalid':pick==='include'?'confirmed':'skipped';
  return {...base,active:4+win,prompt:l('winner')+' · '+names[4+win],options:[],result,
    note:l(result)+' '+l(path[6]===0?'risk':pick==='include'?'deliver':'held')};
}

// La topología del dibujo es la misma que la de simulation(). Los nombres y el
// estado se repiten en texto para no depender del color ni de la imagen.
function landscape(m){
  const ns='http://www.w3.org/2000/svg';
  function svg(tag,attr,parent){
    const n=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attr))n.setAttribute(k,v);
    if(parent)parent.append(n);
    return n;
  }
  const root=svg('svg',{viewBox:'0 0 650 207','class':'cl-map','aria-hidden':'true',fill:'none',
    'stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round'});
  function path(parent,d,stroke='currentColor'){return svg('path',{d,stroke},parent);}
  function text(parent,x,y,label,anchor='middle'){
    svg('text',{x,y,fill:'currentColor','text-anchor':anchor},parent).textContent=label;
  }
  const wire=svg('g',{class:'cl-wire'},root);
  path(wire,'M70 103H168 M118 103V55Q118 37 136 37H168 M118 103V151Q118 169 136 169H168');
  ['M300 37H314Q323 37 326 49T342 61H365','M300 103H314Q324 103 327 82T345 61H365','M300 169H314Q326 169 329 156T345 144H365'].forEach((d,i)=>{
    path(wire,d,m.nodes[i]==='sent'?'var(--ok)':m.nodes[i]?'var(--mute)':'currentColor');
  });
  path(wire,'M501 61H520Q538 61 538 79V126Q538 144 520 144H501M538 103H584');
  for(const [x,y] of [[118,103],[538,103],[152,37],[152,103],[152,169],[351,61],[351,144],[562,103]]){
    const dot=x===118||x===538;
    svg('circle',{cx:x,cy:y,r:dot?4:9,stroke:'currentColor',fill:'var(--bg2)'},wire);
    if(!dot)path(wire,'M'+(x-4)+' '+y+'h8m-3 -3 3 3-3 3');
  }
  const images=[
    'M21 9V7a3 3 0 0 0-3-3H5a3 3 0 0 0 0 6H20q3 0 3 3v7a2 2 0 0 1-2 2H5a3 3 0 0 1-3-3V7M23 14h-5a2 2 0 0 0 0 4h5M18 16h.01',
    'M4 3h16q2 0 2 2v4q0 2-2 2H4q-2 0-2-2V5q0-2 2-2M4 14h16q2 0 2 2v4q0 2-2 2H4q-2 0-2-2v-4q0-2 2-2M6 7h.3M6 18h.3M17 7h.3M17 18h.3',
    'M2 6.5 12 1 22 6.5v11L12 23 2 17.5zM2 6.5l10 5.8 10-5.8M12 12.3V23',
    'M2 9 5 3h14l3 6v1a3.33 3.33 0 0 1-6.67 0 3.33 3.33 0 0 1-6.66 0A3.33 3.33 0 0 1 2 10zM4 13v8h16v-8M10 21v-5h4v5'
  ];
  for(const [i,name] of m.names.entries()){
    const end=i===0||i===6, miner=i===4||i===5;
    const x=end?(i===0?40:612):miner?365:168, y=end?103:miner?(i===4?61:144):37+(i-1)*66;
    const g=svg('g',{transform:'translate('+x+' '+y+')',class:i===m.active?'current':''},root);
    const color=end?'var(--or2)':miner?'var(--cl-purple)':'currentColor';
    if(!end){
      const ok=m.nodes[i-1]==='sent'||m.miners[i-4]==='include';
      svg('rect',{x:0,y:-27,width:miner?136:132,height:54,rx:8,stroke:ok?'var(--ok)':miner?color:'var(--dim)',
        'stroke-width':miner||ok?2:1,fill:i===m.active?'var(--panel2)':'var(--bg2)'},g);
    }
    const emblem=svg('g',{transform:end?'translate(-32 -39) scale(2.68)':'translate(12 -16) scale(1.31)','stroke-width':1.55},g);
    path(emblem,images[end?(i===0?0:3):miner?2:1],color);
    text(g,end?0:89,end?49:6,name);
    if(i===0&&m.rate)text(g,0,73,m.rate+' sat/vB');
  }
  return root;
}

// En una pantalla estrecha el mismo flujo se lee de arriba abajo. El texto
// conserva un tamaño legible sin obligar al grupo a ampliar toda la página.
function portrait(m){
  const ns='http://www.w3.org/2000/svg';
  function add(tag,attrs,parent){
    const n=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    parent?.append(n);return n;
  }
  const root=add('svg',{viewBox:'0 0 286 183',class:'cl-portrait','aria-hidden':'true'});
  const line=(d,c)=>add('path',{d,stroke:c||'var(--dim)','stroke-width':1.5,fill:'none'},root);
  line('M143 32V40H48V50M143 40V50M143 40H238V50');
  ['M48 78V89H94V100','M143 78V89H94V100','M238 78V89H196V100'].forEach((d,i)=>{
    line(d,m.nodes[i]==='sent'?'var(--ok)':null);
  });
  line('M94 128V139H196V128M143 139V150');
  for(const [i,[x,y]] of [[143,18],[48,64],[143,64],[238,64],[94,114],[196,114],[143,164]].entries()){
    const color=i===0||i===6?'var(--or2)':i>3?'var(--cl-purple)':'var(--dim)';
    const here=m.active===i, ok=m.nodes[i-1]==='sent'||m.miners[i-4]==='include';
    add('rect',{x:x-43,y:y-14,width:86,height:28,rx:6,fill:here?'var(--panel2)':'var(--bg2)',
      stroke:here?'var(--or2)':ok?'var(--ok)':color,'stroke-width':here?2.25:1},root);
    add('text',{x,y:y+5,fill:'currentColor','text-anchor':'middle'},root).textContent=m.names[i];
  }
  return root;
}
export function diagram(m){
  const wrapper=document.createElement('div');
  wrapper.className='cl-graph';
  wrapper.append(landscape(m),portrait(m));
  return wrapper;
}
