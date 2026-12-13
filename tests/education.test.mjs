import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classQR} from '../src/class-qr.js';
import {lessons,readings,phases,workshopMatches} from '../src/class-curriculum.js';
import {words} from '../src/class-library.js';
import {paths,practiceLink,workshopPage} from '../src/class-workshops.js';
import {LANGS} from '../src/i18n.js';
import {bump,exercise,itinerary,lengths,variant} from '../src/class-exercises.js';
import {chapters,firstStep} from '../src/class-model.js';
import {simulation} from '../src/class-simulation.js';
import {series} from '../src/class-history.js';
import {optionCount,validActivity} from '../src/class-protocol.js';
import worker,{Aula} from '../worker/aula.mjs';

test('doce talleres de 30, 45 y 60 min con guiones, cierre, fuentes y actividades',()=>{
  assert.equal(lessons.length,12);
  assert.equal(new Set(lessons.map(d=>d.id)).size,12);
  for(const minutes of [30,45,60]){
    const steps=phases(minutes);
    assert.equal(steps.at(-1).to,minutes);
    assert.equal(steps.at(-1).field,'exit');
    assert.equal(steps[0].from,0);
    for(const [i,{from,to}] of steps.entries()){
      assert.ok(to>from);
      if(i)assert.equal(steps[i-1].to,from);
    }
    for(const row of lessons){
      assert.ok(firstStep(row.topic)>=0);
      assert.ok(row.activity&&row.second&&row.activity!==row.second);
      for(const key of ['title','question','goal','simple','answer',...steps.map(x=>x.field)]){
        assert.ok(row[key].length===2&&row[key].every(x=>x.length>8),row.id+key);
      }
      assert.ok(row.sources.length>=2);
      for(const k of row.sources)assert.equal(new URL(readings[k][2]).protocol,'https:');
      for(const lang of ['en','es'])assert.ok(classQR('https://live-blocks.polarzero.dev/?demo=1&learn=work-'+row.id+'&lang='+lang));
    }
  }
  for(const lang of ['es','en'])assert.equal(readFileSync(new URL('../talleres-'+lang+'.pdf',import.meta.url)).subarray(0,5).toString(),'%PDF-');
});
test('las 30 escenas tienen explicación, dibujo accesible y práctica en los dos idiomas y tres niveles',()=>{
  assert.deepEqual(Object.keys(paths),lessons.map(row=>row.id));
  assert.equal(new Set(Object.values(paths).flat()).size,30);
  for(const lesson of lessons)for(const lang of [0,1])for(const depth of [0,1,2]){
    for(const [i,key] of paths[lesson.id].entries()){
      const page=trial=>workshopPage({lesson,lang},{i,trial,numbers:depth===2},depth);
      const first=page(0);
      assert.equal(first.key,key);
      assert.equal(first.count,paths[lesson.id].length);
      assert.ok(first.attempts>=1&&first.options[first.correct]);
      assert.equal(new Set(first.options).size,2);
      for(let n=0;n<=first.attempts;n++){
        const step=page(n);
        const fields=[step.title,step.question,step.lead,step.ask,step.hint,step.result,step.deep,
          step.captions[0],step.captions[2],...step.options];
        if(n<first.attempts)fields.push(step.action);
        if(n&&n<first.attempts)fields.push(step.middle);
        for(const text of fields)assert.ok(text&&typeof text==='string'&&!text.includes('undefined'),key+' · '+n);
        assert.equal(step.correct,first.correct);
      }
    }
  }
});
test('el QR de práctica solo lleva la ruta, el idioma y la escena elegida en simulación',()=>{
  const origin='https://live-blocks.polarzero.dev';
  for(const lesson of lessons)for(const lang of [0,1]){
    const workshop={lesson,lang};
    for(const i of paths[lesson.id].keys()){
      const url=practiceLink(origin,'/?tx=secret#class-private',workshop,i);
      assert.equal(url,origin+'/?demo=1&learn=work-'+lesson.id+'&lang='+(lang?'en':'es')+'#practice-'+(i+1));
      assert.ok(classQR(url));
    }
    assert.equal(practiceLink(origin,'//example.org/',workshop,0),null);
    for(const i of [-1,0.5,paths[lesson.id].length])assert.equal(practiceLink(origin,'/',workshop,i),null);
  }
});
test('el buscador de talleres reconoce títulos y preguntas en ambos idiomas sin tildes',()=>{
  const ids=query=>lessons.filter(d=>workshopMatches(d,query)).map(d=>d.id);
  assert.equal(ids(' ').length,12);
  assert.deepEqual(ids('  minERia  '),['mining']);
  assert.deepEqual(ids('mining dificultad'),['mining']);
  assert.deepEqual(ids('CPFP rbf'),['fees']);
  assert.deepEqual(ids('payment channel'),['lightning']);
  assert.deepEqual(ids('adonde cambio'),['wallet']);
  assert.deepEqual(ids('pago inexistente'),[]);
});
test('los planes de demostración, clase y curso asignan tiempos positivos y exactos',()=>{
  assert.deepEqual(lengths,[15,30,60,90,120,240,300,360]);
  for(const n of lengths){
    let time=0;
    for(const period of itinerary(n)){
      assert.equal(period.from,time);
      for(const [,minutes] of period.phases){assert.ok(minutes>0);time+=minutes;}
      assert.equal(time,period.to);
    }
    assert.equal(time,n);
  }
  assert.equal(itinerary(15).length,3);
});
test('las variantes rotan el acierto, permiten repetir posición y explican cada error',()=>{
  for(const [i] of chapters.entries()){
    const locations=new Set(), cases=new Set();
    for(let seed=0;seed<2048;seed++){
      const q=exercise(i,seed);
      assert.deepEqual(q,exercise(i,seed));
      assert.equal(new Set(q.options).size,3);
      assert.ok(q.why&&q.prompt&&q.context);
      q.options.forEach((text,j)=>assert.ok(text&&(j===q.right||q.hints[j])));
      locations.add(q.right);cases.add(q.context);
    }
    assert.equal(locations.size,3);
    assert.ok(cases.size>=3);
    assert.notEqual(exercise(i,1).context,exercise(i,variant(i,1)).context);
  }
  for(const rates of [2,4,8]){
    const {replacement,child}=bump(rates);
    assert.equal(replacement/200,rates);
    assert.equal((child+200)/300,rates);
  }
});
test('la simulación separa la política local, la conexión y la verificación de bloques',()=>{
  assert.deepEqual(simulation([1,0,0,0]).nodes,['sent','sent','omit']);
  assert.deepEqual(simulation([1,1,1,2]).known,[false,true]);
  assert.equal(simulation([0,1,0,0]).disabled,0);
  assert.equal(simulation([1,0,0,0,0,1,0,0]).result,'confirmed');
  assert.equal(simulation([1,0,0,0,2,1,1,0]).result,'invalid');
  assert.equal(simulation([1,0,0,0,2,1,1,1]).result,'skipped');
});
test('nueve bloques consecutivos por tríos, recompensa real y dos halvings',()=>{
  assert.equal(series.length,3);
  for(const rows of series){
    assert.equal(rows.length,3);
    for(const [i,b] of rows.entries()){
      assert.match(b.id,/^[0-9a-f]{64}$/);
      assert.equal(b.height,rows[0].height+i);
      assert.equal(b.reward-b.fees,5000000000/(2**Math.floor(b.height/210000)));
    }
  }
  assert.ok(series[2][1].fees>series[2][1].reward-series[2][1].fees);
});
test('vocabulario de niveles y actividades sin claves huérfanas en los cuatro idiomas',()=>{
  for(const [k,v] of Object.entries(words)){
    assert.ok(v.length===LANGS.length&&v.every(s=>s.trim()),k);
  }
  for(const file of ['classroom','class-activities','class-hub','class-exercises','class-simulation']){
    const code=readFileSync(new URL('../src/'+file+'.js',import.meta.url),'utf8');
    for(const match of code.matchAll(/\bl\('([\w]+)'\)/g))assert.ok(words[match[1]],match[1]);
  }
});
test('la sala solo admite decisiones acotadas y una selección por conexión y ronda',async()=>{
  assert.equal(optionCount([0]),3);
  assert.equal(optionCount([1,2,65535]),3);
  assert.equal(optionCount([2,900000,140,200,130,300]),4);
  assert.ok(validActivity([0,1,1,1,1,1,1,0,1]));
  for(const invalid of [[],[1,8,9],[1,-1,0],[0,3],[0,0,'address'],[1,1,0,'id'],[2,1,1,1,1,Infinity],{name:'A'}])assert.ok(!validActivity(invalid));
  const origin='https://example.test';
  assert.equal((await worker.fetch(new Request(origin+'/aula/v1/create',{headers:{Origin:'https://other.test'}}),{})).status,403);
  function sock(host){
    return {readyState:1,data:{host,seq:0,end:null,expires:Date.now()+9999},messages:[],
      deserializeAttachment(){return this.data;},serializeAttachment(a){this.data=a;},
      send(m){this.messages.push(JSON.parse(m));},close(){this.readyState=3;}};
  }
  const teacher=sock(true),a=sock(false),b=sock(false);
  const room=new Aula({getWebSockets:k=>k==='teacher'?[teacher]:k==='group'?[a,b]:[teacher,a,b],storage:{deleteAlarm:async()=>{}}});
  const send=(w,v)=>room.webSocketMessage(w,JSON.stringify(v));
  send(teacher,[1,4,56]);send(a,[1,0]);send(a,[1,1]);send(b,[9,1]);send(b,[1,2]);
  assert.deepEqual(teacher.messages.at(-1).totals,[1,0,1]);
  assert.ok(!a.messages.some(m=>m.totals));
  send(teacher,[9,2]);assert.deepEqual(a.messages.at(-1).totals,[1,0,1]);
  const count=a.messages.length;
  await room.webSocketClose(b);
  assert.deepEqual(teacher.messages.at(-1),{seq:1,n:1,atClose:2,totals:[1,0,1]});
  assert.equal(a.messages.length,count);
  b.readyState=1;b.data={host:false};
  room.sync(b);room.tally({joined:b});
  assert.deepEqual(b.messages.at(-1),{seq:1,n:2,atClose:2,totals:[1,0,1]});
  assert.equal(a.messages.length,count);
  send(teacher,[0]);send(a,[1,2]);assert.deepEqual(teacher.messages.at(-1).totals,[0,0,0]);
  assert.ok(!('atClose' in teacher.messages.at(-1)));
  send(a,[2,1]);assert.deepEqual(teacher.messages.at(-1).totals,[0,1,0]);
  await room.webSocketClose(teacher);
  assert.equal(a.readyState,3);assert.equal(b.readyState,3);
});
