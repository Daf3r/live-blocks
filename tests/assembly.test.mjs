import test from 'node:test';
import assert from 'node:assert/strict';
import { mosaic, drift, pathAt, cascade, flightLimit } from '../src/assembly.js';
import { cellsFor } from '../src/pack.js';

const tx = (i,vsize=140,rate=10) => ({ id:i.toString(16).padStart(64,'0'), vsize, rate });
function check(items, m) {
  const used = new Uint8Array(m.edge ** 2);
  assert.equal(m.tiles.size,items.length);
  assert.equal(m.weight,items.reduce((w,t)=>w+t.vsize,0));
  for (const e of items) {
    const p = m.tiles.get(e.id);
    assert.ok(p);
    assert.equal(p.e,e);
    assert.equal(p.s,cellsFor(e.vsize));
    assert.ok(p.x >= 0 && p.y >= 0 && p.x+p.s <= m.edge && p.y+p.s <= m.edge);
    for (let j=p.y;j<p.y+p.s;j++) for (let i=p.x;i<p.x+p.s;i++) {
      const k = j*m.edge+i;
      assert.equal(used[k],0,'dos transacciones en el mismo lugar');
      used[k] = 1;
    }
  }
}

test('una plantilla vacía no inventa transacciones y una parcial conserva el hueco libre',()=>{
  check([],mosaic([]));
  const tiny = [tx(0),tx(1)], m = mosaic(tiny);
  check(tiny,m);
  assert.ok(m.edge > m.tiles.get(tiny[0].id).s * 25);
});

test('la sustitución de un cuadrado no recoloca los que siguen en la plantilla',()=>{
  const items = Array.from({length:2000},(_,i)=>tx(i,400,100-i/30));
  const first = mosaic(items);
  const changed = items.slice(1).concat(tx(3000,400,120));
  const second = mosaic(changed,first);
  check(changed,second);
  assert.ok(!second.tiles.has(items[0].id));
  for (const t of items.slice(1)) assert.deepEqual(first.tiles.get(t.id),second.tiles.get(t.id));
  assert.ok(second.tiles.get(changed.at(-1).id).y < second.tiles.get(items.at(-1).id).y);
});

test('tamaños mezclados, cambios de tarifa y cierre del bloque mantienen áreas disjuntas e ids únicos',()=>{
  const items = Array.from({length:2800},(_,i)=>tx(i, 80+(i*43)%330+(i%41 ? 0 : 4200), (i*17)%107));
  const original = items.slice(), initial = mosaic(items);
  check(items,initial);
  assert.deepEqual(items,original,'no altera la colección de Scene');
  const next = items.slice(14).concat(tx(3000,15190,28),tx(3001,370,12));
  next[3].rate = 130;
  const updated = mosaic(next,initial);
  check(next,updated);
  assert.equal(updated.tiles.get(next[3].id).rate,130);
  const mined = [tx(4000,211,0), ...next.slice(20), ...Array.from({length:100},(_,i)=>tx(5000+i))];
  check(mined,mosaic(mined,updated));
});

test('los elementos sin tarifa o tamaño no alteran la suma de vbytes observados',()=>{
  const m = mosaic([{id:'unknown'},tx(7,200,3)]);
  assert.equal(m.weight,200);
  assert.equal(m.tiles.size,2);
  assert.ok(Number.isFinite(m.edge));
});

test('el movimiento en espera depende del reloj y no invade el candidato ni en móvil',()=>{
  for (const box of [{x:0,y:150,w:400,h:210},{x:15,y:30,w:360,h:34},{x:40,y:10,w:165,h:6}]) {
    for (const lane of [0,.23,.73,.999]) {
      const p = Object.freeze({ phase:lane*6, speed:.00073, lane, s:20 });
      const sample = drift(p,box,1234);
      assert.notDeepEqual(drift(p,box,2080), sample);
      for (let t=0; t<15000; t+=19) {
        const {x,y,s,front}=drift(p,box,t);
        assert.ok(x>=box.x && y>=box.y && s>0 && front>=0 && front<=1);
        assert.ok(x+s<=box.x+box.w+.0001 && y+s<=box.y+box.h+.0001);
      }
      assert.deepEqual(drift(p,box,1234),sample,'se puede congelar un fotograma');
    }
  }
});

test('un vuelo conserva origen, tamaño y destino aunque el reloj salte al volver a la pestaña',()=>{
  const start = {x:2,y:250,s:8}, end = {x:550,y:132,s:12}, gate={x:360,y:210};
  for (const [a,b] of [[start,end],[end,start]]) {
    assert.deepEqual(pathAt(a,b,gate,-.5),a);
    assert.deepEqual(pathAt(a,b,gate,0),a);
    assert.deepEqual(pathAt(a,b,gate,1),b);
    assert.deepEqual(pathAt(a,b,gate,80),b);
    const mid = pathAt(a,b,gate,.5);
    assert.equal(mid.x,(a.x+2*gate.x+b.x)/4);
    assert.equal(mid.y,(a.y+2*gate.y+b.y)/4);
    assert.ok(mid.s > Math.max(a.s,b.s));
  }
});

test('el frente de armado se puede invertir y todas las piezas acaban en su celda',()=>{
  const tiles = mosaic(Array.from({length:2000},(_,i)=>tx(i*7919,80+(i*17)%600)));
  for (const vertical of [true,false]) {
    const r = {x:16,y:50,w:vertical ? 358 : 570}, unit = r.w/tiles.edge;
    let started = 0, settled = 0;
    for (const t of tiles.tiles.values()) {
      const dest = Object.freeze({x:r.x+t.x*unit,y:r.y+t.y*unit,s:t.s*unit});
      const at = time=>cascade(t,tiles,r,dest,time,vertical);
      assert.equal(at(0),null);
      const mid = at(1110);
      if (mid) {
        started++;
        if (mid === dest) settled++;
        else {
          assert.ok(mid.alpha>=0 && mid.alpha<=1 && mid.s>0 && mid.light>=0 && mid.light<=1);
          assert.ok(vertical ? mid.y<dest.y : mid.x<dest.x);
        }
      }
      assert.deepEqual(at(2220),dest);
      assert.deepEqual(at(1110),mid);
    }
    assert.ok(settled>0 && started>settled && started<tiles.tiles.size);
  }
});

test('una ráfaga tiene menos vuelos en móvil y reduce las estelas con fotogramas lentos',()=>{
  assert.equal(flightLimit(550,false,16.7),7);
  assert.equal(flightLimit(358,true,16.7),4);
  for (const portrait of [true,false]) {
    assert.ok(flightLimit(220,portrait,16.7)<=3);
    assert.ok(flightLimit(550,portrait,26)<=3);
    assert.equal(flightLimit(550,portrait,40),2);
  }
});
