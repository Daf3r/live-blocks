// El reloj de la escena se detiene al pausar y recorta los fotogramas largos.
// La cronología conserva en cambio la hora de observación y los huecos reales.
// Solo recibe piezas públicas e inmutables del registro de la repetición corta.
const SPAN = 600000, MAX_FRAMES = 1024, MAX_ITEMS = 360000, MAX_STEP = 40;

// Una referencia cada 40 cambios como máximo. Entre ellas solo se guardan las
// bajas y las piezas nuevas, recolocadas o con datos visibles distintos.
function patch(board,previous,index,next) {
  const txs = [], coords = [], removed = [], c = board.coords, old = previous.coords;
  for (const e of previous.txs) if (!next.has(e.id)) removed.push(e.id);
  for (let i=0; i<board.txs.length; i++) {
    const e = board.txs[i], j = index.get(e.id), a = i*3, b = j*3;
    if (previous.txs[j] === e && c[a] === old[b] && c[a+1] === old[b+1] && c[a+2] === old[b+2]) continue;
    txs.push(e);
    coords.push(c[a],c[a+1],c[a+2]);
  }
  if (txs.length + removed.length >= board.txs.length) return board;
  return {...board,txs,coords:new Float32Array(coords),removed};
}

export function createTimeline() {
  let frames, total, previous, index, step, last, gap, active;
  function reset() {
    frames = []; total = step = 0;
    previous = index = last = gap = null;
    active = false;
  }
  reset();
  function interrupt() {
    if (active && frames.length) gap = last;
    active = false;
  }
  // Un fotograma tardío no prolonga artificialmente el último cambio.
  function observe(at,on) {
    if (!on) { interrupt(); return false; }
    if (at < last || at-last > SPAN) reset();
    if (at-last > 2000) interrupt();
    const resume = !active;
    last = at;
    active = true;
    return resume;
  }
  function push({board,block,waiting,meta,partial,count,delta,sealed}) {
    if (!active || !board.txs.length || !block) return;
    const prev = frames.at(-1), next = new Map();
    for (let i=0; i<board.txs.length; i++) next.set(board.txs[i].id,i);
    const diff = prev && prev.block === block && gap == null && step < MAX_STEP-1
      ? patch(board,previous,index,next) : board;
    previous = board; index = next;
    const queue = waiting.slice(-72);
    // Incluir la cola y el bloque en el presupuesto. Cada referencia se
    // puede descartar junto con sus parches sin dejar dependencias colgando.
    const cost = diff.txs.length + queue.length + (diff.removed ? diff.removed.length : block.txs.length);
    if (cost > MAX_ITEMS) { reset(); return; }
    frames.push({at:last,gap,board:diff,block,waiting:queue,meta,partial,count,delta,mined:!!sealed,cost});
    total += cost;
    step = diff.removed ? step+1 : 0;
    gap = null;
    while (frames.length > 1) {
      const end = frames.length-step-1;
      if (!end) break;
      let n = 1;
      while (frames[n].board.removed) n++;
      if (frames[n].at > last-SPAN && frames.length <= MAX_FRAMES && total <= MAX_ITEMS) break;
      for (const f of frames.splice(0,n)) total -= f.cost;
    }
    if (total > MAX_ITEMS) reset();
  }
  function clip() {
    if (!frames.length) return null;
    const first = Math.max(last-SPAN,frames[0].at);
    if (last-first < 1000) return null;
    const seconds = (last-first)/1000;
    const events = frames.slice(), gaps = [];
    for (const e of events) {
      if (e.at > first && e.gap != null && e.gap < e.at) gaps.push([Math.max(e.gap,first),e.at]);
    }
    const complete = seconds === SPAN/1000 && !gaps.length &&
      events.some(e=>e.at>first) && !events.some((e,i)=>e.partial && (events[i+1]?.at ?? last)>first);
    return {events,first,last,seconds,gaps,complete};
  }
  return {observe,push,interrupt,reset,clip};
}
