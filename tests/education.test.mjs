import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classQR} from '../src/class-qr.js';
import {lessons,readings,phases,workshopMatches} from '../src/class-curriculum.js';
import {evaluations} from '../src/class-evaluation.js';
import {terms,lessonTerms} from '../src/class-legend.js';
import {words} from '../src/class-library.js';
import {paths,practiceLink,workshopPage} from '../src/class-workshops.js';
import {lessonPlan,classPage,classPracticeLink,practiceEntry,classProgress} from '../src/class-plan.js';
import {isSolved,measure} from '../src/class-experiments.js';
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
  for(const lang of ['es','en'])for(const material of ['talleres','fichas']){
    assert.equal(readFileSync(new URL('../'+material+'-'+lang+'.pdf',import.meta.url)).subarray(0,5).toString(),'%PDF-');
  }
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
test('el repaso explica por qué el pago espera y por qué puede fallar un bloque',()=>{
  const queued=exercise(0,0),planned=exercise(0,1),confirmed=exercise(0,2);
  assert.match(queued.why,/nodo A.*espera/);
  assert.match(planned.why,/cambiar su propuesta/);
  assert.equal(queued.options[queued.right],planned.options[planned.right]);
  assert.notEqual(confirmed.options[confirmed.right],queued.options[queued.right]);
  const invalid=exercise(5,2);
  assert.notEqual(invalid.context,invalid.why);
  assert.match(invalid.why,/rechaza todo el bloque/);
  assert.ok(invalid.hints.filter(Boolean).every(hint=>!hint.includes('pago P')));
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

test('cada taller se puede empezar desde cero y practicar antes del contenido técnico',()=>{
  const diagrams=new Set();
  for(const lesson of lessons){
    for(const lang of [0,1]){
      const work={lesson,lang,minutes:30};
      const start=classPage(work,{i:0}),example=classPage(work,{i:1});
      assert.equal(start.question,lesson.question[lang]);
      assert.notEqual(start.question,example.question);
      assert.notEqual(start.guide,example.guide);
      for(const [i,page] of [start,example].entries()){
        diagrams.add(page.diagram);
        assert.ok(page.diagram&&page.custom&&!page.challenge);
        assert.equal(page.options.length,2);
        assert.notEqual(page.options[0],page.options[1]);
        assert.equal(page.captions.length,3);
        const easy=classPage(work,{i},0);
        assert.notEqual(easy.lead,page.lead);
        for(const text of [page.lead,easy.lead,page.question,page.guide,page.hint,page.ask,page.action,page.deep,
          page.result,...page.captions,...page.options,page.options[page.correct]])assert.ok(text?.trim());
      }
    }
  }
  assert.equal(diagrams.size,24);
  assert.equal(lessons[0].question[0],'¿Qué es Bitcoin?');
  assert.deepEqual(lessonPlan('bitcoin').slice(0,8).map(row=>row.key),['start','example','try','denomination','node','duplicate','mining','connect']);
  assert.equal(lessonPlan('bitcoin')[practiceEntry('bitcoin','#practice-1').index].key,'duplicate');
});

test('la compra se sigue desde la firma hasta la confirmación, también con los QR de papel',()=>{
  const lesson=lessons.find(l=>l.id==='bitcoin');
  for(const minutes of [30,45,60])for(const lang of [0,1]){
    const work={lesson,minutes,lang};
    const get=(id,trial=0)=>classPage(work,{i:practiceEntry(lesson.id,'#practice-'+minutes+'-'+id).index,trial});
    const node=get('node'),arrived=get('node',1),miner=get('mining');
    assert.equal(node.attempts,2);
    assert.notEqual(arrived.action,node.action);
    assert.equal(arrived.middle,arrived.captions[2]);
    assert.equal(node.correct,1);
    assert.equal(miner.correct,0);
    assert.match(node.result,/mempool/);
    assert.match(miner.result,/confirma/);
    assert.equal(get('1').key,'duplicate');
    assert.equal(get('2').key,'denomination');
    for(const scene of [node,get('duplicate'),miner])assert.equal(scene.activity,'network');
  }
});
test('los pictogramas acompañan a las mismas respuestas en ambos idiomas',()=>{
  const seen=new Set();
  for(const lesson of lessons){
    const {id}=lesson;
    for(const key of lessonTerms[id]){
      seen.add(key);
      assert.equal(terms[key].length,2);
      for(const item of terms[key])assert.ok(item.length===2&&item.every(s=>s.trim()));
    }
    let activities=0,choices=0,teams=0;
    lessonPlan(id).forEach(({key},i)=>{
      const [es,en]=[0,1].map(lang=>classPage({lesson,minutes:60,lang},{i,trial:0}));
      const pictures=page=>page.round?.pictures||page.pictures;
      assert.deepEqual(pictures(es),pictures(en));
      if(!(es.challenge||es.round))return;
      assert.ok(pictures(es)?.every(Boolean),id+' '+key);
      if(es.round)activities++;
      else choices++;
      if(es.followUp){
        const [a,b]=[0,1].map(lang=>classPage({lesson,minutes:60,lang},{i,trial:0,team:true}));
        assert.ok(a.team&&b.team);
        assert.deepEqual(a.pictures,b.pictures);
        assert.equal(a.pictures.length,2);
        teams++;
      }
      const r=es.round;
      if(r?.values)assert.deepEqual(r.pictures.map(p=>p.value*r.scale),r.values);
      if(r?.payments)assert.deepEqual(r.pictures.map(p=>p.value),r.payments.map(([space])=>space));
      assert.equal(pictures(es).length,es.round?4:2,id+' '+key);
      if(id==='bitcoin'&&key==='try')assert.deepEqual(pictures(es),['book','bitcoin','notebook','cash']);
      if(id==='payment'&&key==='build')assert.deepEqual(pictures(es),['person','node','node','miner']);
    });
    assert.deepEqual([activities,choices,teams],[11,5,2],id);
  }
  assert.deepEqual(seen,new Set(Object.keys(terms)));
});

test('se puede comparar cada saldo en sats sin dar la respuesta antes de tiempo',()=>{
  for(const id of ['bitcoin','wallet'])for(const lang of [0,1]){
    const lesson=lessons.find(l=>l.id===id);
    const i=lessonPlan(id).findIndex(p=>p.key===(id==='bitcoin'?'demonstrate':'extend'));
    const step=reveal=>classPage({lesson,minutes:60,lang},{i,trial:+reveal,reveal});
    const page=step(false),solution=step(true);
    assert.deepEqual(page.captions.slice(2),page.options);
    assert.deepEqual(page.options.map(option=>Math.round(parseFloat(option.replace(',','.'))*1e8)),page.sats);
    for(const caption of solution.captions.slice(2))assert.match(caption,/BTC = [\d,.]+ sats$/);
  }
});

test('doce clases de distinta duración con cierre, laboratorios, casos y respuesta razonada',()=>{
  for(const [minutes,total] of [[30,176],[45,212],[60,248]]){
    let count=0;
    for(const lesson of lessons){
      const plan=lessonPlan(lesson.id,minutes);
      count+=plan.length;
      assert.deepEqual(plan.slice(0,3).map(p=>[p.key,p.field,p.from,p.to]),[
        ['start','intro',0,2],['example','intro',2,4],['try','intro',4,6]
      ]);
      for(const [i,step] of plan.entries()){
        assert.equal(step.from,i?plan[i-1].to:0);
        assert.ok(step.to>step.from);
      }
      assert.equal(plan.at(-1).to,minutes);
      assert.deepEqual([...new Set(plan.map(p=>p.field))],phases(minutes).map(p=>p.field));
      assert.equal(new Set(plan.map(p=>p.key)).size,plan.length);
      for(const lang of [0,1]){
        const work={lesson,minutes,lang};
        for(const [i,{field,key}] of plan.entries()){
          const a=classPage(work,{i,trial:0});
          assert.equal(a.key,key);
          assert.equal(a.count,plan.length);
          if(!a.challenge)continue;
          assert.equal(a.activity,field==='extend'?lesson.second:lesson.activity);
          assert.equal(a.options.length,2);
          assert.notEqual(a.options[0],a.options[1]);
          for(const v of [a.question,a.lead,a.result,a.ask,a.hint,a.action,a.options[a.correct],...a.captions]){
            assert.ok(v?.trim()&&!v.includes('undefined'),lesson.id+'/'+field+' '+v);
          }
          if(field==='exit'){
            assert.equal(a.lead,lesson.exit[lang]);
            assert.equal(a.result,lesson.answer[lang]);
          }
        }
      }
    }
    assert.equal(count,total);
  }
});
test('cada QR abre el mismo caso en simulación, incluso con planes cortos o enlaces anteriores',()=>{
  const origin='https://live-blocks.polarzero.dev';
  for(const lesson of lessons){
    const id=lesson.id;
    for(const minutes of [30,45,60]){
      const work={lesson,minutes,lang:1},plan=lessonPlan(id,minutes);
      for(const [index] of plan.entries()){
        const url=classPracticeLink(origin,'/?tx=secret#class-0123',work,index);
        assert.equal(url,origin+'/?demo=1&learn=work-'+id+'&lang=en#practice-'+minutes+'-'+plan[index].key);
        assert.ok(url.length<=106);
        assert.deepEqual(practiceEntry(id,new URL(url).hash),{index,minutes});
      }
      const old=[...paths[id],'demonstrate','pair'];
      if(minutes>=45)old.push('extend');
      if(minutes===60)old.push('discuss');
      old.push('exit');
      for(const [i,key] of old.entries()){
        const index=plan.findIndex(p=>p.key===key);
        assert.deepEqual(practiceEntry(id,'#practice-'+minutes+'-'+(i+1)),{index,minutes});
        if(['extend','discuss'].includes(key)){
          assert.deepEqual(practiceEntry(id,'#practice-'+minutes+'-'+(i+1)+'-team'),{index,minutes,team:true});
        }
      }
      for(const index of [-1,.1,plan.length])assert.equal(classPracticeLink(origin,'/',work,index),null);
      assert.equal(classPracticeLink(origin,'//other.test',work,0),null);
    }
    for(const [i,key] of paths[id].entries()){
      const index=lessonPlan(id).findIndex(s=>s.key===key);
      assert.deepEqual(practiceEntry(id,'#practice-'+(i+1)),{index,minutes:60});
    }
  }
  for(const hash of ['#practice-3','#practice-30-6','#practice-91-1','#practice-start','#practice-60-start-team','#practice-60-duplicate','#practice-30-discuss','#practice-0','#practice-45-2xxx','#practice-60-9']){
    assert.equal(practiceEntry('mempool',hash),null);
  }
  assert.equal(practiceEntry('__proto__','#practice-1'),null);
});
test('explicar, practicar, cambiar de taller y acortar la clase no mezclan los intentos',()=>{
  const records=classProgress(),work={lesson:lessons[4],minutes:60,lang:0};
  const s={work,teach:true,trial:1,reveal:true,i:15};
  s.scene=classPage(work,s);
  records.save(s,'');
  assert.equal(records.position('mempool',60),'16 / 20');
  assert.equal(records.restore(work,false).reveal,false);
  assert.equal(records.restore(work,true,1).reveal,false);
  assert.equal(records.restore({...work,lesson:lessons[0]},true).i,0);
  work.minutes=30;
  assert.equal(records.restore(work,true).i,12);
  assert.equal(records.restore(work,true).reveal,false);
  work.minutes=60;
  assert.equal(records.restore(work,true).reveal,true);
  records.save({...s,teach:false,reveal:false,trial:0},'try');
  assert.equal(records.restore(work,false).answer,'try');
  assert.equal(records.restore(work,true).answer,'');
  records.clear('mempool');
  assert.equal(records.position('mempool',60),null);
  assert.equal(records.restore(work,false).i,0);
});

test('las 24 rondas en equipo muestran los datos y reservan los resultados para después de comparar',()=>{
  for(const [minutes,total] of [[30,0],[45,12],[60,24]]){
    let count=0;
    for(const lesson of lessons){
      const plan=lessonPlan(lesson.id,minutes);
      for(const [i,{field}] of plan.entries()){
        const work={lesson,minutes,lang:0};
        const url=classPracticeLink('https://live-blocks.polarzero.dev','/',work,i,true);
        if(plan[i].exercise||!['extend','discuss'].includes(field)){
          assert.equal(url,null);continue;
        }
        count++;
        assert.deepEqual(practiceEntry(lesson.id,new URL(url).hash),{minutes,index:i,team:true});
        assert.ok(classQR(url));
        for(const lang of [0,1]){
          work.lang=lang;
          const initial={i,trial:0,team:true};
          const a=classPage(work,initial);
          const b=classPage(work,{...initial,trial:1,reveal:true});
          assert.ok(a.team&&a.columns.length===2);
          for(const [j,c] of a.columns.entries()){
            assert.equal(c.length,3);
            assert.equal(a.captions[j+2],c[1]);
            assert.equal(b.captions[j+2],c[1]+' · '+c[2]);
          }
          assert.ok(a.question&&a.lead&&a.ask&&a.hint&&a.result);
          const basic=classPage(work,{i,trial:0});
          assert.ok(basic.followUp);
          const records=classProgress();
          records.save({work,teach:true,scene:basic,trial:1,reveal:true},'');
          records.save({work,teach:true,scene:b,trial:1,reveal:true},'');
          assert.equal(records.restore(work,true).team,true);
          assert.equal(records.restore(work,false).team,true);
          assert.equal(records.restore(work,false).reveal,false);
          assert.equal(records.restore(work,true,i,false).team,false);
        }
      }
    }
    assert.equal(count,total);
  }
});

test('las 132 prácticas tienen fichas, solución y explicación en ambos idiomas',()=>{
  for(const [minutes,perLesson] of [[30,7],[45,9],[60,11]]){
    for(const lesson of lessons){
      const plan=lessonPlan(lesson.id,minutes);
      assert.equal(plan.filter(step=>step.exercise).length,perLesson);
      for(const [i,step] of plan.entries()){
        if(!step.exercise)continue;
        const pages=[0,1].map(lang=>classPage({lesson,lang,minutes},{i,trial:0}));
        assert.deepEqual(pages[0].round.solutions,pages[1].round.solutions);
        assert.notEqual(pages[0].question,pages[1].question);
        for(const page of pages){
          const {round}=page;
          const label=lesson.id+' / '+step.key;
          assert.equal(round.items.length,4,label);
          for(const v of [page.question,page.lead,page.ask,page.result,page.hint,page.guide,page.solution,...round.items]){
            assert.ok(v?.trim()&&!v.includes('undefined'),label);
          }
          assert.ok(round.solutions.length,label);
          assert.ok(!isSolved(round,[]));
          for(const answer of round.solutions){
            assert.equal(new Set(answer).size,answer.length);
            assert.ok(answer.every(v=>Number.isInteger(v)&&v>=0&&v<4));
            assert.ok(isSolved(round,answer));
            assert.ok(!isSolved(round,answer.slice(1)));
            assert.equal(isSolved(round,answer.toReversed()),round.type!=='order');
          }
          if(round.prior){
            assert.equal(plan[i-1].key,round.prior);
            assert.deepEqual(round.items,classPage({lesson,minutes,lang:page.lang},{i:i-1}).round.items);
            assert.ok(page.reflect.endsWith('?'));
            assert.notEqual(page.lead,classPage({lesson,minutes,lang:page.lang},{i:i-1}).lead);
          }
        }
      }
    }
  }
});

test('paso 3 de Bitcoin y dinero separa lo que se compra de las dos formas de pagar',()=>{
  const work={lesson:lessons.find(x=>x.id==='bitcoin'),lang:0,minutes:30};
  const {index:i}=practiceEntry('bitcoin','#practice-30-try');
  assert.equal(i,2);
  const page=selection=>classPage(work,{i,selection});
  const {question,lead,round}=page([]);
  assert.equal(question,'¿Con qué puede pagar Ana?');
  assert.match(lead,/dólares o con bitcoin/);
  assert.equal(round.count,2);
  assert.deepEqual(round.items,['Libro','Bitcoin','Cuaderno','Dólares']);
  assert.match(page([0]).hint,/libro es algo que se compra.*quitarlo/);
  assert.match(page([3,2]).hint,/cuaderno es algo que se compra/);
  assert.match(page([1]).ask,/Elige una más/);
  assert.match(page([1]).hint,/Vas bien/);
  assert.match(page([0,1,3]).ask,/demasiadas/);
  assert.ok(!isSolved(round,[1])&&!isSolved(round,[0,2]));
  assert.ok(isSolved(round,[3,1]));
  assert.match(page([3,1]).result,/bitcoin o con dólares/);
});

test('las pistas de las 132 prácticas corresponden a cada ejercicio y guían el siguiente intento',()=>{
  for(const lang of [0,1]){
    const clues=new Set();
    for(const lesson of lessons){
      const work={lesson,minutes:60,lang};
      for(const [i,step] of lessonPlan(lesson.id).entries()){
        if(!step.exercise)continue;
        const page=selection=>classPage(work,{i,selection});
        const {round,hint,plain}=page([]);
        assert.equal(hint,plain);
        clues.add(hint);
        for(const correct of round.solutions){
          if(round.count!=null)assert.equal(correct.length,round.count);
          assert.match(page(correct).ask,lang?/Check/:/Comprobar/);
        }
        const first=round.solutions[0][0];
        if(round.type==='order'){
          const wrong=(first+1)%4;
          assert.ok(page([wrong]).hint.includes(plain));
          assert.match(page([first]).hint,lang?/good/i:/Vas bien/);
        }
        if(round.type==='pick'&&round.count===1)assert.match(page([first]).ask,lang?/Check/:/Comprobar/);
      }
    }
    assert.equal(clues.size,132);
  }
});

test('en parejas la cuenta de la mempool tiene un único escenario en la pizarra',()=>{
  const lesson=lessons.find(x=>x.id==='mempool');
  const {index:i}=practiceEntry('mempool','#practice-30-pair');
  const page=classPage({lesson,lang:0,minutes:30},{i});
  assert.deepEqual(page.lead.match(/\d+/g),['9','4','3']);
  assert.equal(page.options[page.correct],'10 pagos');
  assert.match(lesson.pair[0],/llegan 2 y se confirman 3, quedan 8/);
});

test('el bloque admite empates y cada variante conserva el intento de su propio modo',()=>{
  const work={lesson:lessons.find(x=>x.id==='mempool'),lang:0,minutes:30};
  const i=practiceEntry('mempool','#practice-30-build').index;
  const page=classPage(work,{i}),changed=classPage(work,{i:i+1,selection:[0,2]});
  assert.deepEqual(measure(page.round,[0,2]),{space:4,value:9});
  assert.ok(isSolved(page.round,[0,2]));
  assert.ok(isSolved(page.round,[3,1]));
  assert.ok(!isSolved(page.round,[0,1]));
  assert.match(changed.hint,/espacio/);
  assert.ok(!isSolved(changed.round,[0,2]));
  assert.ok(isSolved(changed.round,[2,1]));
  const records=classProgress();
  const state={work,i,scene:page,teach:true,reveal:false,selection:[1,3]};
  records.save(state,'');
  assert.deepEqual(records.previous('mempool','build',true),[]);
  records.save({...state,reveal:true},'');
  assert.deepEqual(records.previous('mempool','build',true),[1,3]);
  assert.deepEqual(records.previous('mempool','build',false),[]);
  assert.deepEqual(records.restore(work,true,i+1).selection,[]);
  assert.deepEqual(records.restore(work,true,i).selection,[1,3]);
  records.clear('mempool');
  assert.deepEqual(records.previous('mempool','build',true),[]);
});

test('una suma exacta también respeta el número de tarjetas cuando se especifica',()=>{
  const work={lesson:lessons[0],lang:0,minutes:30};
  const i=practiceEntry('bitcoin','#practice-30-build').index;
  const {round}=classPage(work,{i});
  assert.ok(isSolved(round,[0,1,2]));
  assert.ok(isSolved(round,[1,3]));
  const second=classPage(work,{i:i+1,selection:[0,1,3]});
  assert.ok(!isSolved(second.round,[0,1,3]));
  assert.match(second.hint,/cuántas tarjetas/);
  assert.match(second.reflect,/tres tarjetas/);
  assert.match(classPage(work,{i,selection:[3]}).hint,/Faltan 300 sats/);
  assert.match(classPage(work,{i,selection:[2,3]}).hint,/Sobran 200 sats/);
  assert.ok(isSolved(second.round,[2,3]));
});

test('CPFP depende del control de cada salida y no del rol del emisor',()=>{
  const lesson=lessons.find(d=>d.id==='fees');
  for(const lang of [0,1])for(const minutes of [30,45,60]){
    const page=key=>classPage({lesson,lang,minutes},{i:practiceEntry('fees','#practice-'+minutes+'-'+key).index});
    const both=page('partners'),one=page('swap');
    assert.deepEqual(both.round.items,one.round.items);
    assert.ok(isSolved(both.round,[2,0]));
    assert.ok(!isSolved(both.round,[0]));
    assert.ok(isSolved(one.round,[0]));
    assert.ok(!isSolved(one.round,[2,0]));
    assert.match(both.result,/CPFP/);
    assert.match(one.result,/RBF/);
  }
});
test('el experimento de horas muestra marcas UTC consecutivas y la práctica corta usa espacio del bloque',()=>{
  for(const lang of [0,1]){
    const page=(id,minutes,key)=>classPage({lesson:lessons.find(d=>d.id===id),minutes,lang},{i:practiceEntry(id,'#practice-'+minutes+'-'+key).index});
    const c=page('chain',45,'extend');
    assert.deepEqual(c.clocks.map(d=>d.time),['19:23:23','19:23:43']);
    assert.equal(c.clocks[1].height,c.clocks[0].height+1);
    assert.match(c.options[c.correct],/^20 /);
    assert.match(c.result,/nod/);
    const size=page('traffic',30,'partners');
    assert.ok(isSolved(size.round,[0,2]));
    assert.match(size.round.items[0],/400 vB/);
    assert.match(size.round.items[2],/2 × 200 vB/);
    assert.match(page('privacy',30,'pair').question,/transac/);
  }
});
test('segundo intento de Lightning por QR, con la respuesta separada por modo',()=>{
  const work={lesson:lessons.find(d=>d.id==='lightning'),minutes:30,lang:0};
  const i=practiceEntry('lightning','#practice-30-pair').index;
  const link=classPracticeLink('https://live-blocks.polarzero.dev','/',work,i,false,true);
  assert.ok(classQR(link));
  assert.deepEqual(practiceEntry('lightning',new URL(link).hash),{index:i,minutes:30,retry:true});
  assert.equal(practiceEntry('fees','#practice-30-pair-retry'),null);
  assert.equal(practiceEntry('lightning','#practice-30-start-retry'),null);
  assert.equal(classPracticeLink('https://live-blocks.polarzero.dev','/',work,0,false,true),null);
  const records=classProgress();
  for(const retry of [false,true]){
    const scene=classPage(work,{i,retry});
    assert.equal(scene.correct,+retry);
    records.save({work,scene,teach:true,trial:1,reveal:true},'');
  }
  const student=records.restore(work,false);
  assert.ok(student.retry&&!student.reveal&&!student.team);
  assert.ok(records.restore(work,true,i,false).reveal);
  assert.match(classPage(work,student).question,/Pendiente/);
});

test('Evaluar ofrece tres preguntas abiertas y tres explicaciones por taller e idioma',()=>{
  assert.deepEqual(Object.keys(evaluations),lessons.map(lesson=>lesson.id));
  const titles=new Set();
  for(const {art,versions} of Object.values(evaluations)){
    assert.ok(art);
    assert.equal(versions.length,2);
    for(const {title,story,steps} of versions){
      assert.ok(story.length>50);
      assert.equal(steps.length,3);
      titles.add(title);
      for(const [prompt,reason] of steps){
        assert.match(prompt,/\?$/);
        assert.ok(reason.length>25);
      }
    }
  }
  assert.equal(titles.size,24);
  const [es,en]=evaluations.bitcoin.versions;
  assert.match(es.story,/125\.000 sats/);
  assert.match(en.story,/125,000 sats/);
  assert.match(es.steps[0][1],/0,00125 BTC/);
  assert.match(es.steps[1][1],/claves privadas/);
  assert.match(es.steps[2][1],/cadena activa.*no demuestra/);
  assert.match(en.steps[2][1],/active chain.*does not prove/);
});
