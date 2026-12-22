// node --test tests/play.test.mjs — las clases de 30 a 60 minutos: tiempos, textos, dibujos y reglas de los juegos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {lessons,starts} from '../src/play-lessons.js';
import {sceneNames,smallNames} from '../src/play-art.js';
import {games} from '../src/play-games.js';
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
      for(const c of s.cases||[])assert.ok(s.options[c.a]);
    }
  }
});

test('la subasta: el doble de fichas dobla el precio, y quien recibe antes se lleva el pan',()=>{
  assert.deepEqual([0,1,2].map(m.soldAt),[7,14,10]);
  const total=m.auctions.map(a=>a.chips.reduce((x,y)=>x+y));
  assert.equal(total[1],2*total[0]);assert.equal(total[2],total[1]);
  assert.deepEqual(m.hands(0,7),m.hands(1,14));
  assert.deepEqual(m.hands(2,10),[false,false,false,true,true,true]);
});

test('la canasta y la emisión',()=>{
  assert.equal(m.remains(100,1),.5);assert.equal(m.remains(10,0),1);
  assert.equal(m.issued(210000),10.5e6);assert.equal(m.issued(840000),19687500);
  assert.ok(m.issued(7e6)<=21e6);assert.equal(m.reward(4),3.125);
});

test('el precio: los textos del juego cuadran con los datos',()=>{
  const r=m.ride;
  assert.ok(r[1]>23&&r[1]<26);assert.ok(r[2]/r[1]>1.8&&r[2]/r[1]<2&&r[2]<50);
  assert.ok(r[3]/r[2]>3.9&&r[3]/r[2]<4.1);assert.ok(r[4]>290&&r[4]<310);
  assert.equal(Math.round((1-r[5]/r[4])*100),64);
  assert.equal(m.hold(0),800);assert.ok(m.hold(1)<250);assert.ok(m.hold(.5)>800);
  const all=m.year(m.begin(1));assert.equal(all.cash,0);assert.equal(all.sold,200);assert.ok(m.worth(all)>0);
  const steps=m.prices.slice(1).map((_,i)=>m.between(i,i+1));
  assert.equal(Math.min(...steps),m.between(4,5));assert.equal(Math.max(...steps),m.between(3,4));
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
