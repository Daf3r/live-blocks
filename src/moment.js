// Repetición de la escena observada. Solo se conservan los cambios de plantilla
// y sus tiempos. No se capturan píxeles, fichas, filtros ni datos de seguimiento.
const WINDOW = 15000, MAX_EVENTS = 24, MAX_TILES = 72000;
function encode(m,publicTx) {
  if (!m) return null;
  const coords = new Float32Array(3*m.tiles.size), txs = [];
  let i = 0;
  for (const t of m.tiles.values()) {
    txs.push(publicTx(t.e));
    coords[i++] = t.x; coords[i++] = t.y; coords[i++] = t.s;
  }
  return {txs,coords,edge:m.edge,cols:m.cols,weight:m.weight};
}
const relative = (p,r) => ({x:(p.x-r.x)/r.w,y:(p.y-r.y)/r.h,s:(p.s || 0)/r.w});

// El clip cerrado y la observación en curso están acotados por separado.
// Una pantalla que lleva días abierta no retiene los bloques anteriores.
export function createMoments() {
  const mosaics = new WeakMap(), publicTxs = new WeakMap();
  let events = [], latest = null, tiles = 0;
  function publicTx(e) {
    const old = publicTxs.get(e);
    if (old && old.rate === e.rate && old.col === e.col && old.vsize === e.vsize && old.flags === e.flags && old.time === e.time && old.where === e.where) return old;
    const copy = {id:e.id,col:e.col,rate:e.rate,vsize:e.vsize,coinbase:e.coinbase,unknown:e.unknown,flags:e.flags,time:e.time,where:e.where};
    publicTxs.set(e,copy);
    return copy;
  }
  function snapshot(m) {
    if (!m) return null;
    if (!mosaics.has(m)) mosaics.set(m,encode(m,publicTx));
    return mosaics.get(m);
  }
  // Solo En vivo en movimiento pide el registro largo. El cierre preciso
  // también funciona si no se ha podido descargar ese módulo.
  let timeline, loading;
  function watch(stamp,on) {
    if (on && !loading) loading = import('./timeline.js').then(m=>{ timeline = m.createTimeline(); }).catch(()=>{});
    return timeline?.observe(stamp,on);
  }
  function reset(all = true) {
    events = []; latest = null; tiles = 0;
    if (all) timeline?.reset();
  }
  function push(now,view,ending,timelineOnly = false) {
    const {board,block,before,waiting,flights,flow,target,meta,data,sealed,buildAt,changed,manual,partial} = view;
    if (!meta?.id || !flow.w || !flow.h || !target.w || !target.h) return;
    if (meta.reorg || (!timelineOnly && sealed && events.length && events.at(-1).meta.height+1 !== meta.height)) { reset(); return; }
    if (!board.tiles.size && !sealed) return;
    if (latest && latest.id !== meta.id) latest = null;
    const moves = [];
    for (const f of flights.values()) {
      moves.push({e:publicTx(f.e),start:f.start,ms:f.ms,fade:f.fade,back:f.back,
        from:relative(f.from,f.back ? target : flow),gate:relative(f.gate,flow)});
    }
    const previous = events.at(-1);
    const item = {
      at:now,board:snapshot(board),block:snapshot(block),before:snapshot(before),
      outgoing:sealed ? previous?.block : null,
      move:moves,waiting:waiting.map(publicTx),changed,buildAt,manual,partial,sealed,immersive:view.immersive,
      prior:previous?.waiting,meta:{height:meta.height,miner:meta.extras?.pool?.name,timestamp:meta.timestamp},
      count:data.count,delta:data.delta && {in:data.delta.in,out:data.delta.out,gone:data.delta.gone}
    };
    timeline?.push(item);
    // Reanudar el registro largo no duplica una plantilla ni vuelve a sellar
    // el bloque de la repetición corta si se pausó durante el cierre.
    if (timelineOnly) return;
    events.push(item);
    tiles += item.board.txs.length;
    const start = now+(sealed ? ending : 0)-WINDOW;
    while (events.length>1 && (events[1].at<=start || events.length>MAX_EVENTS || tiles>MAX_TILES)) {
      tiles -= events.shift().board.txs.length;
    }
    if (!sealed) return;
    if (events.length < 2 || events[0].at >= now) { latest = null; return; }
    const first = Math.max(start,events[0].at), last = now+ending;
    // El cierre también contiene la plantilla siguiente. Es la única referencia
    // disponible si esa plantilla no cambia antes de volver a minarse.
    latest = {id:meta.id,first,last,seal:now,seconds:(last-first)/1000,events:events.slice()};
  }
  return {push,reset,watch,interrupt() { timeline?.interrupt(); },get timeline() { return timeline?.clip(); },get latest() {return latest;}};
}
