import test from 'node:test';
import assert from 'node:assert/strict';
import { createMoments } from '../src/moment.js';
import { momentPlayer } from '../src/moment-player.js';
import { flightDuration } from '../src/assembly.js';

const flow = {x:10,y:200,w:200,h:100}, target = {x:220,y:10,w:500,h:500};
const tx = id => ({id,col:'#fa2',rate:4,vsize:120,private:'secreto'});
const map = list => new Map(list.map(e=>[e.id,e]));
function mosaic(list) {
  const tiles = new Map(list.map((e,i)=>[e.id,{e,x:i%100,y:Math.floor(i/100),s:1}]));
  return {tiles,edge:100,cols:100,weight:list.length*120};
}
function event(at,height=1,sealed=0) {
  return {board:mosaic([tx('a')]),block:mosaic([tx('b')]),before:null,waiting:[tx('q')],
    flights:new Map(),flow,target,meta:{id:'b'+height,height,timestamp:1234,source:'privado'},
    data:{count:5,delta:{in:1,out:0,gone:1}},sealed,buildAt:null,changed:at,manual:false,partial:false};
}
const end = 3540;

test('solo se puede revivir un cierre observado y consecutivo, durante un máximo de 15 s',()=>{
  const h = createMoments();
  h.push(1,event(1,1,1),end);
  assert.equal(h.latest,null);
  h.push(40,event(40),end);
  h.push(20000,event(20000,2,20000),end);
  assert.equal(h.latest.seconds,15);
  assert.equal(h.latest.seal,20000);
  assert.equal(h.latest.last,20000+end);
  assert.equal(h.latest.id,'b2');
  h.push(30000,event(30000,2),end);
  assert.equal(h.latest.id,'b2');
  h.push(30500,event(30500,4,30500),end);
  assert.equal(h.latest,null);
  h.push(35000,event(35000,4),end);
  const reorg = event(36000,5,36000);
  reorg.meta.reorg = true;
  h.push(36000,reorg,end);
  assert.equal(h.latest,null);
});

test('dos cierres sin actualizaciones intermedias conservan el candidato y dejan intacto el primer clip',()=>{
  const h = createMoments();
  h.push(100,event(100),end);
  h.push(20000,event(20000,2,20000),end);
  const first = h.latest;
  h.push(45000,event(45000,3,45000),end);
  assert.equal(first.events.at(-1).at,20000);
  assert.equal(h.latest.id,'b3');
  assert.equal(h.latest.seconds,15);
  assert.equal(h.latest.events[0].at,20000);
});

test('el registro aísla los datos visibles y conserva coordenadas y tarifas al retroceder',()=>{
  const h = createMoments(), a = event(1000), b = event(3000,2,3000);
  const item = a.board.tiles.get('a').e;
  a.flights.set('a',{e:item,start:1010,ms:900,from:{x:110,y:220,s:5},gate:{x:210,y:240}});
  a.data.selection = 'secreto'; a.tracking = 'secreto';
  h.push(1000,a,end);
  item.rate = 999; item.col = 'red'; a.board.tiles.get('a').x = 88;
  b.before = a.board;
  h.push(3000,b,end);
  const clip = h.latest;
  assert.equal(clip.seconds,5.54);
  assert.doesNotMatch(JSON.stringify(clip),/secreto|privado|tracking|selection/);
  const player = momentPlayer(clip,map);
  const start = player.at(-2,flow,target,false);
  assert.equal(start.now,1000);
  assert.deepEqual(start.flights.get('a').from,{x:110,y:220,s:5});
  assert.equal(start.flights.get('a').gate.s,0);
  start.flights.clear();
  const last = player.at(2,flow,target,false);
  assert.equal(last.now,3000+end);
  assert.equal(last.before.tiles.get('a').x,0);
  assert.equal(last.outgoing.tiles.get('b').e.id,'b');
  const jump = momentPlayer(clip,map).at(.4,flow,target,false);
  assert.deepEqual(jump.outgoing,last.outgoing);
  const back = player.at(0,flow,target,false);
  assert.equal(back.board.tiles.get('a').e.rate,4);
  assert.equal(back.board.tiles.get('a').e.col,'#fa2');
  assert.equal(back.flights.size,1);
  const mobile = player.at(.05,{x:0,y:10,w:320,h:40},{x:0,y:50,w:320,h:320},true);
  assert.deepEqual(mobile.flights.get('a').from,{x:160,y:18,s:8});
  h.reset();
  assert.equal(h.latest,null);
});

test('con muchas plantillas la memoria queda limitada por cambios y número de celdas',()=>{
  for (const count of [10,5000]) {
    const h = createMoments(), list = Array.from({length:count},(_,i)=>tx(String(i)));
    let before;
    for (let i=1;i<=32;i++) {
      const frame = event(i,i===32?2:1,i===32?i:0);
      frame.before = before;
      before = frame.board = mosaic(list);
      h.push(i,frame,end);
    }
    assert.ok(h.latest.events.length<=24);
    assert.ok(h.latest.events.reduce((sum,x)=>sum+x.board.txs.length,0)<=72000);
    assert.equal(h.latest.events.at(-1).at,32);
  }
});

test('una pieza más grande tarda más, el tráfico alto acorta el viaje sin saltos',()=>{
  for (const seed of [0,.5,1]) {
    for (const count of [0,1,40,80,8000]) {
      assert.ok(flightDuration(12,count,seed)>flightDuration(1,count,seed));
      assert.ok(flightDuration(1,count,seed)>600);
      assert.ok(flightDuration(48,count,seed)<1200);
    }
    assert.ok(flightDuration(5,1,seed)>flightDuration(5,70,seed));
    assert.equal(flightDuration(5,80,seed),flightDuration(5,2000,seed));
  }
});

test('reanudar el registro largo no vuelve a sellar ni modifica la repetición corta',()=>{
  const h=createMoments();
  h.push(100,event(100),end);
  h.push(1000,event(1000,2,1000),end);
  const clip=h.latest;
  h.push(1200,event(1200,2,1000),end,true);
  assert.equal(h.latest,clip);
  assert.equal(h.latest.events.length,2);
  assert.equal(h.latest.seal,1000);
});
