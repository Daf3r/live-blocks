// El informe lee la maqueta y las alturas ya disponibles. Las únicas consultas
// de esta prueba van al doble local de fetch, nunca a un nodo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockHistory, blockInterval, compareHistory, observations, windowSize } from '../src/block-insights.js';
import { MempoolSource, requestLog } from '../src/api.js';

const id = h => h.toString(16).padStart(64,'0');
const block = h => ({ id:id(h), height:h, timestamp:1700000000 + h*600, previousblockhash:h ? id(h-1) : null,
  tx_count:h+100, weight:3600000, extras:{ medianFee:2 } });
const list = (h,n) => Array.from({ length:n }, (_,i) => block(h-i));
const tip = block(200), prev = list(199,144);
const coinbase = { vsize:99999, time:tip.timestamp-86400 };
const tx = (seconds, vsize=100) => ({ time:tip.timestamp-seconds, vsize });

test('el intervalo compara solo bloques contiguos de la misma cadena, por sus horas declaradas', () => {
  assert.equal(blockInterval(tip,prev[0]),600);
  assert.equal(blockInterval(tip,{...prev[0], timestamp:tip.timestamp}),0);
  assert.equal(blockInterval(tip,{...prev[0], timestamp:tip.timestamp+15}),-15);
  for (const p of [undefined,prev[1],{...prev[0],id:id(777)},{...prev[0],stale:true},{...prev[0],timestamp:0},
    {...prev[0],timestamp:Infinity},{...prev[0],timestamp:Date.now()}]) assert.equal(blockInterval(tip,p),null);
  assert.equal(blockInterval({...tip,stale:true},prev[0]),null);
  assert.equal(blockInterval(block(0)),null);
  for (const h of [NaN,-1,0,1.5,1e15]) assert.equal(windowSize({height:h}),0);
});

test('la espera es estrictamente mayor que 1 h y usa solo las txs con una hora válida, sin coinbase', () => {
  const txs = [coinbase,tx(3601),tx(3600),tx(0),tx(-1),{vsize:100},{vsize:100,time:0},{vsize:100,time:NaN}];
  assert.deepEqual(observations(tip,txs),{n:7,known:3,older:1,space:{count:7,sum:700,total:700}});
  assert.equal(observations({timestamp:0},txs).known,0);
  assert.equal(observations(tip,[coinbase,{vsize:100}]).known,0);
  assert.equal(observations(tip,[coinbase,tx(3599)]).older,0);
  for (const a of [null,[],[coinbase]]) assert.equal(observations(tip,a),null);
});

test('las diez mayores se miden en vB, sin inventar tamaños ni reordenar la maqueta', () => {
  const sizes = [600,100,1000,500,200,300,400,700,900,800,1100,1200];
  const all = [coinbase,...sizes.map(v=>tx(1,v))], saved = structuredClone(all);
  assert.deepEqual(observations(tip,all).space,{count:10,sum:7500,total:7800});
  assert.deepEqual(all,saved);
  for (const size of [0,NaN,null,undefined,-5,Infinity,1e7])
    assert.equal(observations(tip,[...all,{vsize:size}]).space,null);
  const unknown = observations(tip,[coinbase,{...tx(3800),unknown:true}]);
  assert.equal(unknown.known,0); assert.equal(unknown.space,null);
});

test('mediana de 144 bloques anteriores, sin incluir el actual ni aceptar huecos o cifras parciales', () => {
  const comparison = compareHistory(tip,prev);
  assert.deepEqual(comparison,[
    {key:'count',value:300,median:227.5,unusual:144},
    {key:'full',value:90,median:90,unusual:0},
    {key:'rate',value:2,median:2,unusual:0},
  ]);
  assert.deepEqual(compareHistory(tip,[tip,...prev.slice(1)]),[]);
  assert.deepEqual(compareHistory(tip,prev.slice(1)),[]);
  const incomplete = structuredClone(prev);
  delete incomplete[12].extras;
  assert.deepEqual(compareHistory(tip,incomplete),comparison.slice(0,2));
  incomplete[14].id = tip.id;
  assert.deepEqual(compareHistory(tip,incomplete),[]);
});

test('los empates no son extremos y las primeras alturas nunca afirman tener 144 anteriores', () => {
  const score = (n,rate) => compareHistory(tip,prev.map((p,i)=>i<n ? {...p,extras:{medianFee:rate}} : p))[2].unusual;
  assert.equal(score(136,3),0);
  assert.equal(score(137,3),-137);
  assert.equal(score(137,1),137);
  assert.equal(score(144,2),0);
  assert.equal(windowSize(block(3)),3);
  assert.deepEqual(compareHistory(block(3),list(2,3))[0],{key:'count',value:103,median:101,unusual:0});
});

test('lectura local, carga explícita acotada por altura al mismo servidor, caché y recuento sin datos personales', async t => {
  const src = new MempoolSource({base:'https://principal.invalid',backup:'https://otro.invalid',auto:true});
  const recent = prev.slice(0,14), progress = [], calls = [];
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    assert.match(url,/^https:\/\/principal\.invalid\/api\/v1\/blocks\/\d+$/);
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.referrerPolicy,'no-referrer');
    assert.equal(opts.redirect,'error');
    const h = Number(url.split('/').pop());
    calls.push(h);
    return Response.json(list(h,15).reverse());
  });
  const history = blockHistory(src), ctl = new AbortController();
  assert.equal(history.previous(tip,recent).length,14);
  assert.deepEqual(calls,[]);
  assert.equal(await history.load(tip,recent,ctl.signal,n=>progress.push(n)),true);
  assert.deepEqual(calls,[185,170,155,140,125,110,95,80,65]);
  assert.equal(progress.at(-1),144);
  assert.deepEqual(compareHistory(tip,history.previous(tip,recent)),compareHistory(tip,prev));
  assert.equal(history.previous(tip,[]).length,144); // la tira ya avanzó
  assert.equal(await history.load(tip,recent,ctl.signal,()=>{}),true);
  assert.equal(calls.length,9);
  assert.deepEqual(requestLog(),[{who:'main',path:'/api/v1/blocks/:n',n:9}]);
  src.gen++;
  assert.equal(history.previous(tip,recent).length,14);
});

test('cambio de servidor, cancelación, respuestas rotas y series que no avanzan se detienen sin consultar a otro nodo', async () => {
  for (const event of ['switch','abort','wrong','empty','invalid','short']) {
    const ctl = new AbortController();
    let calls = 0;
    const src = {gen:1,http:'https://principal.invalid',async json(path,ms,as,max,base,signal) {
      calls++;
      assert.equal(ms,8000); assert.equal(max,200000);
      assert.equal(base,this.http); assert.equal(signal,ctl.signal);
      const h = Number(path.split('/').pop());
      if (event==='switch') this.gen++;
      if (event==='abort') ctl.abort();
      if (event==='wrong') return [{...block(h),id:id(10000)}];
      if (event==='empty') return [];
      if (event==='invalid') return {message:'no existe'};
      return list(h,event==='short' ? 1 : 15);
    }};
    const history = blockHistory(src);
    assert.equal(await history.load(tip,[],ctl.signal,()=>{}),false);
    assert.equal(calls,event==='short' ? 15 : 1);
    assert.equal(history.previous(tip,[]).length,event==='short' ? 15 : 0);
  }
});
