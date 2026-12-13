import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { course,schedule,journeySteps,payment,rival,snapshot, resultOf, examplePair, slot, packResult, traffic, topics, tasks, topicFor, classLink } from '../src/class-model.js';
import { storyView,storyWord } from '../src/class-journey.js';
import { classQR } from '../src/class-qr.js';
import { copy } from '../src/class-text.js';
import { LANGS } from '../src/i18n.js';

function source(){
  const tx=(id,vsize,rate)=>({id,vsize,rate,col:'#f90',value:789,flags:4,time:60});
  const coinbase={id:'0',coinbase:true};
  const board={edge:5,cols:5,tiles:new Map([
    ['a',{e:tx('a',144,11),s:2,x:0,y:0}],
    ['b',{e:tx('b',250,1),s:2,x:2,y:0}],
    ['0',{e:coinbase,s:1,x:4,y:0}],
    ['x',{e:{id:'x',unknown:true}}],
    ['y',{e:{id:'y',dead:true}}],
  ])};
  const meta={height:120,id:'h1'};
  return {frame:{board,waiting:[tx('c',300,5),{ghost:true,id:'z'}]}, meta, tip:meta, count:9876, source:'s'};
}
function mined(){
  const meta={id:'h2',height:121,previousblockhash:'h1',tx_count:3};
  return {tip:meta,meta,source:'s',mined:[{id:'0',coinbase:true},{id:'a'},{id:'c'}]};
}
test('el aula copia el encaje sin importar direcciones, montos, marcas ni entidades mutables',()=>{
  const s=source(), f=snapshot(s,120000);
  s.frame.board.tiles.get('a').e.rate=99;
  s.frame.board.tiles.clear();s.frame.waiting.length=0;
  assert.equal(f.n,2);assert.equal(f.count,9876);assert.equal(f.pieces.length,3);
  const a=f.pieces[0];
  assert.deepEqual(new Set(f.copies.map(p=>p.original)),new Set(f.pieces.slice(0,f.n)));
  assert.ok(f.copies.every(c=>c.x<100&&c.id===c.original.id));
  assert.equal(f.partial,true); // La plantilla omitió entradas inválidas.
  assert.equal(a.x,126);assert.equal(a.s,40);assert.equal(a.rate,11);assert.equal(a.seconds,60);
  assert.ok(!('value' in a)&&!('flags' in a)&&!('e' in a));
  assert.equal(snapshot({...s,stale:true}),null);
  assert.equal(snapshot(s),null);
  const pair=examplePair(f);
  assert.deepEqual(pair.map(p=>p.size),[300,144]);
  assert.deepEqual(examplePair(f,'rate').map(p=>p.rate),[11,1]);
  assert.equal(examplePair(f,'seconds'),null);
});
test('el resultado ignora coinbase y distingue inclusión de una ausencia en la muestra',()=>{
  const dataSource=source();
  for(const k of ['0','x','y'])dataSource.frame.board.tiles.delete(k);
  const captured=snapshot(dataSource), data=mined(), result=resultOf(captured,data);
  assert.deepEqual([result.same,result.outside,result.other],[1,1,1]);
  assert.deepEqual([...result.included],['a','c']);
  for(const invalid of [{source:'else'},{stale:true},{mined:[]},{mined:data.mined.slice(0,2)}, {tip:{id:'later'}},
    {meta:{...data.meta,previousblockhash:'other'}},{meta:{...data.meta,reorg:true}},{meta:{...data.meta,height:122}}]){
    assert.equal(resultOf(captured,{...data,...invalid}),null);
  }
  assert.equal(resultOf({...captured,partial:true},data),null);
});
test('prácticas reproducibles, dos piezas pequeñas caben, y la propuesta cambia antes del minado',()=>{
  assert.deepEqual([slot(0,false),slot(1,true),slot(2,true),slot(3,false),slot(3,true),slot(4,true)],['','B','B','B','C','C']);
  assert.equal(packResult(['A','B']),null);
  assert.equal(packResult(['constructor']),null);
  assert.deepEqual(packResult(['B','C','C']),{space:0,sats:1000});
  assert.deepEqual(packResult(['A']),{space:0,sats:400});
  for(const rate of [1,2,3,4,5,6,7,8,9]){
    let earlier=true;
    for(let level=0;level<=3;level++){
      const {fits,inside,outside}=traffic(level,rate);
      assert.ok(inside.length<=9);assert.ok(earlier||!fits);
      assert.equal([...inside,...outside].filter(x=>x.id==='A').length,1);
      earlier=fits;
    }
  }
  assert.equal(traffic(3,4).fits,false);assert.equal(traffic(3,5).fits,true);
  assert.equal(traffic(1,2).fits,true);assert.equal(traffic(3,2).fits,false);
});
test('pizarra en los cuatro idiomas, incluidas opciones, pistas y todos los recorridos',()=>{
  for(const [key,values] of Object.entries(copy)){
    assert.equal(values.length,LANGS.length,key);assert.ok(values.every(s=>s.trim()),key);
  }
  for (const name of topics){
    const n=name[0].toUpperCase()+name.slice(1);
    for(const key of [name,'discuss'+n,'extra'+n,'extend'+n])assert.ok(copy[key],key);
    for(const [q,choices,i,why,action] of tasks[name]||[]){
      assert.ok(choices[i]);for(const k of [q,why,action,...choices])assert.ok(copy[k]||['A','B','C'].includes(k),k);
    }
  }
  for(const file of ['classroom.js','class-board.js','class-journey.js']){
    const body=readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
    for(const m of body.matchAll(/\bt\('([a-zA-Z0-9]+)'\)/g))assert.ok(copy[m[1]],m[1]);
    assert.doesNotMatch(body,/\b(fetch|WebSocket|localStorage|indexedDB|sessionStorage)\b/);
  }
});
test('el QR del alumno lleva un ejercicio limpio y de tamaño acotado',()=>{
  assert.equal(topicFor('constructor'),'live');
  assert.equal(classLink('https://local.test','//elsewhere.test/','fit','es'),null);
  for(const t of topics) for(const lang of LANGS){
    const url=classLink('https://live-blocks.polarzero.dev','/?tx=secret&api=https://other/#notice',t,lang);
    assert.equal(url,'https://live-blocks.polarzero.dev/?demo=1&learn='+(t==='live'?'fit':t)+'&lang='+lang);
    const qr=classQR(url);
    assert.equal(qr.length,37);
    assert.ok(qr.every(row=>row.length===37&&row.every(v=>typeof v==='boolean')));
  }
  assert.equal(classQR('x'.repeat(107)),null);
});

test('el viaje presenta conceptos antes de las cifras y distingue clase y práctica',()=>{
  assert.equal(topicFor('class'),'intro');
  assert.equal(course[0].key,'pool');assert.equal(course.length,9);
  const seen=new Set();
  for(const [i,{key,chapter}] of course.entries()){
    assert.ok(!seen.has(key));seen.add(key);
    assert.ok(copy[chapter]);assert.ok(copy[key+'Try']);assert.ok(copy[key+'Deep']);
    for(const numbers of [true,false]){
      const state={i,numbers,trial:0};
      for(const field of ['Title','Lead','Do','Ask','Hint','Result'])assert.ok(storyWord(state,field),key+field);
      if(!numbers)assert.doesNotMatch(storyWord(state,'Lead'),/vB|sats/);
      const view=storyView(state);
      assert.equal(view.length,4);assert.ok(view.every(v=>typeof v==='string'));
      assert.notDeepEqual(storyView({...state,trial:journeySteps(i)}),view,key);
    }
  }
});
test('la comisión se resta del cambio y se compara por espacio',()=>{
  for(const higher of [false,true]){
    const p=payment(higher);
    assert.equal(p.input,p.paid+p.change+p.fee);
    assert.equal(p.paid,1000);
    assert.equal(p.rate,p.fee/p.size);
    assert.equal(p.rate>rival.rate,higher);
  }
  assert.equal(rival.fee/rival.size,rival.rate);
  assert.ok(payment(true).fee<rival.fee);
});
test('el plan da tiempo a la introducción y conserva la hora final en ambas duraciones',()=>{
  for(const m of [60,90]){
    const plan=schedule(m);
    assert.deepEqual(plan.map(p=>p.name),topics);
    assert.equal(plan[0].from,0);assert.equal(plan[0].to,m/3);
    for(let i=1;i<plan.length;i++)assert.equal(plan[i-1].to,plan[i].from);
    assert.equal(plan.at(-1).to,m);
  }
});
