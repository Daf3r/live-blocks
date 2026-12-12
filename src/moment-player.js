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
