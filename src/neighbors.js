// Un botón grande por dirección. Cada pieza mantiene su lado respecto al toque,
// aunque la plantilla o los vuelos avancen mientras se abre la ficha.
import { T } from './i18n.js';
import { nf } from './format.js';
import { legendRate } from './color.js';

export function neighbors(snapshot) {
  const cells = Array(9).fill(null), distance = Array(9).fill(Infinity);
  const center = snapshot[0];
  if (!center) return cells;
  cells[4] = center;
  const used = new Set([center.id]);
  for (const p of snapshot) {
    if (!p.id || used.has(p.id)) continue;
    used.add(p.id);
    const x = p.x-center.x+(p.s-center.s)/2;
    const y = p.y-center.y+(p.s-center.s)/2;
    const dx = Math.abs(x), dy = Math.abs(y);
    if (!dx && !dy) continue;
    const col = dx < dy*.4142 ? 0 : Math.sign(x);
    const row = dy < dx*.4142 ? 0 : Math.sign(y);
    const i = 4+3*row+col, d = dx*dx+dy*dy;
    if (d < distance[i]) { cells[i] = p; distance[i] = d; }
  }
  return cells;
}

export function tilePicker(h, snapshot, demo, discrete, choose) {
  const cells = neighbors(snapshot);
  const place = [
    T`Arriba a la izquierda`,T`Arriba`,T`Arriba a la derecha`,
    T`Izquierda`,T`Pieza inicial`,T`Derecha`,
    T`Abajo a la izquierda`,T`Abajo`,T`Abajo a la derecha`,
  ];
  const grid = h('div',{class:'near-grid',role:'group','aria-label':T`Piezas cercanas`});
  const info = h('div',{class:'near-info','aria-live':'polite','aria-atomic':'true'});
  const buttons = [], max = Math.max(...cells.map(p=>p?.s || 0));
  const chooseAt = i => {
    const p = cells[i];
    for (const [index,button] of buttons.entries()) button?.setAttribute('aria-pressed',String(index===i));
    const label = h('span',{text:place[i]});
    const rate = p.unknown ? T`Dato no disponible` : p.coinbase ? T`Coinbase` : legendRate(p.rate);
    info.replaceChildren(label,h('strong',{text:rate}),
      h('span',{text:p.unknown || p.coinbase ? '' : 'sat/vB'}),
      h('b',{text:p.unknown ? '' : nf.format(p.vsize)+' vB'}));
    choose(p.id);
  };
  cells.forEach((p,i)=>{
    if (!p) { grid.append(h('i',{'aria-hidden':'true'})); return; }
    const facts = p.unknown ? T`Dato no disponible` :
      (p.coinbase ? T`Coinbase` : legendRate(p.rate)+' sat/vB')+' · '+nf.format(p.vsize)+' vB';
    const face = h('i',{'aria-hidden':'true'});
    face.style.backgroundColor = p.unknown ? '#737684' : p.col;
    face.style.width = (46+40*p.s/max)+'%';
    const b = buttons[i] = h('button',{type:'button','aria-label':place[i]+' · '+facts,
      onclick:()=>chooseAt(i)},face);
    b.onkeydown = ev => {
      const step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-3,ArrowDown:3}[ev.key];
      if (!step) return;
      ev.preventDefault(); ev.stopPropagation();
      for (let n=i+step; n>=0 && n<9; n+=step) {
        if (Math.abs(step)===1 && Math.floor(i/3)!==Math.floor(n/3)) break;
        if (buttons[n]) { buttons[n].focus(); break; }
      }
    };
    grid.append(b);
  });
  chooseAt(4);
  const hint = discrete ? T`Vista discreta` : demo ? T`Simulada` : T`Al pulsar «Detalles», el servidor recibe el ID.`;
  return h('section',{class:'near-picker'},grid,h('div',{class:'near-readout'},info,h('p',{text:hint})));
}
