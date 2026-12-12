import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimeline } from '../src/timeline.js';
import { timelinePlayer } from '../src/moment-player.js';

const tx = (id,rate=1) => ({id,rate,col:'#faa',vsize:120});
const list = Array.from({length:30},(_,i)=>tx('a'+i));
function mosaic(txs) {
  const coords = new Float32Array(txs.length*3);
  for (let i=0; i<txs.length; i++) {
    coords[3*i]=i%10; coords[3*i+1]=Math.floor(i/10); coords[3*i+2]=1;
  }
  return {txs,coords,edge:10,cols:10,weight:txs.length*120};
}
const block = mosaic([tx('minada')]);
function add(h,at,board=mosaic(list),extra={}) {
  h.observe(at,true);
  h.push({board,block,waiting:[tx('q')],meta:{height:1},partial:false,count:44,
    delta:{in:2,out:3,gone:0},selection:'privado',tracking:'privado',...extra});
}
const stream = txs => new Map(txs.map(e=>[e.id,e]));
const rect = {x:0,y:0,w:400,h:400};

test('la cronología solo duplica las piezas que cambiaron entre referencias',()=>{
  const h=createTimeline();
  add(h,0);
  assert.equal(h.clip(),null);
  const txs=list.slice(0,-1);
  txs[2]=tx('a2',43); txs[3]=tx('nueva');
  const board=mosaic(txs);
  board.coords[5*3+1]=9;
  add(h,1000,board);
  const clip=h.clip(), diff=clip.events[1].board;
  assert.equal(clip.seconds,1);
  assert.equal(clip.complete,false);
  assert.doesNotMatch(JSON.stringify(clip),/privado|tracking|selection/);
  assert.deepEqual(diff.removed,['a3','a29']);
  assert.deepEqual(diff.txs.map(e=>e.id),['a2','nueva','a5']);
  const player=timelinePlayer(clip,stream);
  const initial=player.at(-1,rect,rect,false);
  const after=player.at(5,rect,rect,false);
  assert.equal(after.board.tiles.size,29);
  assert.equal(after.board.tiles.get('a5').y,9);
  assert.equal(after.board.tiles.get('a2').e.rate,43);
  assert.equal(initial.board.tiles.get('a2').e.rate,1);
  assert.ok(initial.board.tiles.has('a29'));
  assert.deepEqual(player.at(0,rect,rect,false),initial);
  h.reset();
  assert.equal(h.clip(),null);
  assert.deepEqual(player.at(1,rect,rect,false),after,'el recorte abierto es independiente');
});

test('diez minutos observados, sin sumar pausas ni completar a mano la muestra',()=>{
  for (const partial of [true,false]) {
    const h=createTimeline();
    for (let i=0;i<600;i++) add(h,1000*i,undefined,{partial:i===230 && partial});
    assert.equal(h.clip().complete,false);
    add(h,600000);
    const clip=h.clip();
    assert.equal(clip.seconds,600);
    assert.equal(clip.complete,!partial);
    assert.equal(clip.events.filter(e=>!e.board.removed).length,16);
    for (let i=601;i<=840;i++) add(h,1000*i);
    const next=h.clip();
    assert.equal(next.complete,true);
    assert.equal(next.first,240000);
    assert.equal(next.last-next.first,600000);
    assert.equal(clip.events.length,601);
  }
});

test('pausa, falta de red y suspensión dejan huecos sin celdas inventadas',()=>{
  const h=createTimeline();
  add(h,1000); h.observe(2000,true);
  h.interrupt(); h.observe(3000,false); h.observe(4000,false);
  add(h,5000);
  h.observe(6000,true); add(h,10000);
  const clip=h.clip(), m=timelinePlayer(clip,stream);
  assert.deepEqual(clip.gaps,[[2000,5000],[6000,10000]]);
  assert.equal(clip.complete,false);
  assert.equal(m.key(0),0);
  assert.equal(m.key(.25),-1);
  assert.equal(m.at(.25,rect,rect,false).board.tiles.size,0);
  assert.equal(m.at(.75,rect,rect,false).gap,true);
  assert.equal(m.key(m.move(0,1)),1);
  assert.equal(m.move(1,-1),4/9);
  assert.equal(m.key(1),2);
  add(h,720000);
  assert.equal(h.clip(),null,'tras una suspensión larga no se retoma una plantilla caducada');
});

test('ir y volver a un cambio da el mismo estado al cambiar de bloque y pantalla',()=>{
  const h=createTimeline(), mined=mosaic([tx('b2')]);
  for (let i=0;i<=120;i++) {
    const items=list.slice(); items[3]=tx('a3',i+5);
    add(h,1250*i,mosaic(items),i<70 ? {} : {meta:{height:2},block:mined,sealed:i===70});
  }
  const clip=h.clip(), m=timelinePlayer(clip,stream);
  for (const n of [0,2,35,76,74,69,70,120,0,57,116,4]) {
    const p=n/120;
    const v=m.at(p,rect,{...rect},true);
    assert.equal(v.board.tiles.get('a3').e.rate,n+5);
    assert.equal(v.meta.height,n<70 ? 1 : 2);
    assert.equal(v.mined,n===70);
    assert.ok(v.block.tiles.has(n<70 ? 'minada' : 'b2'));
    assert.equal(m.key(m.move(p,-1)),Math.max(0,n-1));
    assert.equal(m.key(m.move(p,1)),Math.min(120,n+1));
  }
});

test('el límite por piezas cuenta cola, bloques y bajas, y no deja parches huérfanos',()=>{
  const h=createTimeline(), many=mosaic(Array.from({length:5000},(_,i)=>tx('t'+i)));
  for (let i=0;i<90;i++) add(h,i*1000,many,{block:{...many},waiting:many.txs});
  const clip=h.clip();
  assert.ok(clip.events.reduce((n,f)=>n+f.cost,0)<=360000);
  assert.ok(clip.events[0].at>0);
  assert.ok(clip.events.every(f=>f.waiting.length<=72));
  assert.equal(clip.events[0].board.removed,undefined);
  assert.ok(timelinePlayer(clip,stream).at(0,rect,rect,false).board.tiles.has('t4999'));
  h.reset();
  for (let i=0;i<2700;i++) add(h,i*50);
  const fast=h.clip();
  assert.ok(fast.events.length<=1024);
  assert.equal(fast.events[0].board.removed,undefined);
  assert.equal(fast.events.at(-1).at,2699*50);
  assert.equal(fast.complete,false);
});
