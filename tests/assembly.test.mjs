import test from 'node:test';
import assert from 'node:assert/strict';
import { mosaic } from '../src/assembly.js';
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
