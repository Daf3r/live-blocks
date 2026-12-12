function decode(m) {
  if (!m) return null;
  const tiles = new Map(), c = m.coords;
  let i = 0;
  for (const e of m.txs) tiles.set(e.id,{e,x:c[i++],y:c[i++],s:c[i++],rate:e.rate});
  return {tiles,edge:m.edge,cols:m.cols,weight:m.weight};
}
const absolute = (p,r) => ({x:r.x+p.x*r.w,y:r.y+p.y*r.h,s:p.s*r.w});

// Se materializa solo el par de plantillas que toca dibujar al mover la barra.
// Buscar hacia atrás no depende de los fotogramas que ya se reprodujeron.
export function momentPlayer(clip,stream) {
  let last, model, rect, mined;
  return {
    ...clip,
    at(progress,flow,target,portrait) {
      const now = clip.first+(clip.last-clip.first)*Math.min(1,Math.max(0,progress));
      const event = clip.events.findLast(e=>e.at<=now) || clip.events[0];
      if (last !== event || rect !== target) {
        // Si se saltó directamente al cierre, el cubo anterior todavía
        // necesita su capa para terminar de salir por el lateral.
        const outgoing = event.outgoing && (last?.block === event.outgoing ? mined : decode(event.outgoing));
        if (last?.block !== event.block) mined = decode(event.block);
        const previous = last && last.board === event.before ? model.board : decode(event.before);
        const queue = stream(event.waiting,flow,portrait);
        const moves = event.move.map(f=>({...f,from:absolute(f.from,f.back ? target : flow),gate:absolute(f.gate,flow)}));
        model = {...event,board:decode(event.board),block:mined,before:previous,outgoing,queue,moves,
          prevQueue:new Set(event.prior?.map(e=>e.id)),poolPositions:new Map()};
        last = event; rect = target;
      }
      // Los vuelos se consumen al dibujar. Cada búsqueda parte del lote original.
      const flights = new Map();
      for (const f of model.moves) if (now < f.start+f.ms*(f.back ? 1 : 1.65) &&
          (f.back ? model.queue : model.board.tiles).has(f.e.id)) flights.set(f.e.id,{...f});
      return {...model,flights,now};
    }
  };
}

// La cronología muestra estados de la plantilla, sin inventar trayectorias
// entre observaciones. Para ver los vuelos se mantiene la repetición precisa.
export function timelinePlayer(clip,stream) {
  const {events,first,last} = clip;
  const stamp = p => first+(last-first)*Math.max(0,Math.min(1,p));
  function key(p) {
    const now = stamp(p);
    let lo = 0, hi = events.length;
    while (hi-lo>1) {
      const mid = (lo+hi)>>1;
      if (events[mid].at <= now+.001) lo = mid;
      else hi = mid;
    }
    const gap = events[hi]?.gap;
    return gap != null && now>gap ? -1 : lo;
  }
  function move(p,direction) {
    const now = stamp(p);
    const next = direction<0 ? events.findLast(e=>e.at<now-.01) : events.find(e=>e.at>now+.01);
    return next ? Math.max(0,(next.at-first)/(last-first)) : direction<0 ? 0 : 1;
  }
  const empty = {tiles:new Map()};
  const missing = {still:true,gap:true,board:empty,block:empty,partial:true,meta:{}};
  let current = -1, model, target;
  function at(p,flow,rect,portrait) {
    const i = key(p);
    if (i<0) return missing;
    if (current === i && target === rect) return model;
    let base = i;
    while (events[base].board.removed && base!==current) base--;
    let board;
    if (base === current) board = model.board;
    else board = decode(events[base].board);
    if (base < i) {
      const tiles = new Map(board.tiles);
      for (let n=base+1; n<=i; n++) {
        const diff = events[n].board;
        for (const id of diff.removed) tiles.delete(id);
        for (const [id,t] of decode(diff).tiles) tiles.set(id,t);
      }
      const {edge,cols,weight} = events[i].board;
      board = {tiles,edge,cols,weight};
    }
    const e = events[i];
    const block = events[current]?.block === e.block ? model.block : decode(e.block);
    model = {...e,still:true,gap:false,board,block,now:e.at,sealed:0,buildAt:null,
      queue:stream(e.waiting,flow,portrait),flights:new Map(),poolPositions:new Map()};
    current = i; target = rect;
    return model;
  }
  return {...clip,stamp,key,move,at};
}
