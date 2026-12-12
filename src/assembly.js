// Vista en vivo. Los datos y el reloj son los de Scene. Nunca se inventan transacciones
// a partir de los percentiles de un bloque o del tamaño agregado del mempool.
import { pack, cellsFor } from './pack.js';
import { legendRate } from './color.js';
import { nf, fix, ago, fmtHM } from './format.js';
import { T, getLang } from './i18n.js';
import { createLayers } from './block-layers.js';
import { createMoments } from './moment.js';
import { difference, matchesFilter } from './inspection.js';
import { facet, smallFace, shine } from './tiles.js';

const clamp = x => Math.min(1, Math.max(0, x));
const ease = x => (x = clamp(x), x * x * (3 - 2 * x));
const mix = (a, b, t) => a + (b - a) * t;
const side = e => cellsFor(e.vsize || 140);
const size = e => e.vsize || 0;
const fund = 1e6;
const buildMs = 2220, rewindMs = 1120, turnAt = 325, slow = 1.78;
const manualMs = rewindMs+(buildMs-turnAt)*slow;
const nextBuild = 1680, nextLabel = 1850, sealMs = 2800;

// Las coordenadas son celdas, independientes de la pantalla. Al cambiar la plantilla
// se conservan los huecos de las tx intactas. Solo se reempaqueta si ya no cabe una pieza.
export function mosaic(items, old) {
  const ordered = items.slice().sort((a,b) => b.rate - a.rate);
  let weight = 0, area = 0;
  for (const e of ordered) { weight += size(e); area += side(e) ** 2; }
  // En una plantilla parcial, el espacio sin usar queda visible al pie.
  let cols = Math.max(1, Math.min(512, Math.ceil(Math.sqrt(1.045 * area / (clamp(weight / fund) || 1)))));
  if (old && old.edge <= 1024 && Math.abs(cols - old.cols) <= 5 && Math.abs(old.tiles.size - ordered.length) < 120) {
    const n = old.edge, map = new Uint8Array(n * n), tiles = new Map(), fresh = [];
    const put = (e,x,y,s) => {
      for (let j = y; j < y + s; j++) map.fill(1, j*n + x, j*n + x + s);
      tiles.set(e.id, { e,x,y,s,rate:e.rate });
    };
    let level = 0;
    for (const e of ordered) {
      const t = old.tiles.get(e.id), s = side(e);
      if (t && t.s === s && t.rate === e.rate) put(e,t.x,t.y,s);
      else fresh.push({ e, s, row:Math.floor(level / n) });
      level += s*s;
    }
    if (fresh.length < 80) {
      for (const { e,s,row } of fresh.sort((a,b) => b.s - a.s)) {
        let placed = false;
        for (let d = 0; d < 2*n && !placed; d++) {
          const y = row + (d % 2 ? -(d+1)/2 : d/2);
          if (y < 0 || y+s > n) continue;
          scan: for (let x = 0; x+s <= n; x++) {
            for (let j = y; j < y+s; j++) for (let k = x; k < x+s; k++) {
              if (map[j*n+k]) { x = k; continue scan; }
            }
            put(e,x,y,s); placed = true; break;
          }
        }
        if (!placed) break;
      }
      if (tiles.size === ordered.length) return { tiles, edge:n, cols:old.cols, weight };
    }
  }
  // Reservar los cuadrados pequeños para sellar la última fila sin una torre al final.
  let end = ordered.length, tail = 0;
  while (end && tail < cols * 28) tail += side(ordered[--end]) ** 2;
  const rest = ordered.splice(end);
  ordered.push(...rest.filter(e => side(e) > 5), ...rest.filter(e => side(e) <= 5));
  const tiles = new Map(), sizes = ordered.map(side);
  let { pos, rows } = pack(sizes, cols, -1, true);
  if (rows > cols + 2) {
    cols = Math.ceil(Math.sqrt(cols * rows));
    ({ pos, rows } = pack(sizes, cols, -1, true));
  }
  ordered.forEach((e,i) => tiles.set(e.id, { e, x:pos[i*3], y:pos[i*3+1], s:pos[i*3+2], rate:e.rate }));
  return { tiles, edge:Math.max(rows,cols), cols, weight };
}

function at(t, m, r) {
  const unit = r.w / m.edge;
  return { x:r.x + (t.x + (m.edge-m.cols)/2)*unit, y:r.y+t.y*unit, s:t.s*unit };
}

// El caudal es una muestra de la cola. Su posición se deriva del id, no del fotograma.
function stream(list, r, portrait) {
  const width = portrait ? r.h : r.w, breadth = portrait ? r.w : r.h;
  const unit = portrait ? Math.min(4,Math.max(2.5,width/19)) : Math.min(width/78,breadth/38);
  const points = new Map();
  for (let i = list.length-1; i >= 0 && points.size < 110; i--) {
    const e = list[i], hash = parseInt(e.id.slice(-8),16) >>> 0;
    const u = (hash % 65536) / 65536, v = (hash >>> 16) / 65536;
    const s = Math.max(3.5, Math.min(10, side(e)) * unit * (1.28 - u*.65));
    const a = u * (width-s), b = (breadth-s) * (.5 + (v-.5)*(1-.8*u));
    const x = r.x + (portrait ? b : a), y = r.y + (portrait ? a : b);
    let fit = true;
    for (const p of points.values()) {
      if (x < p.x+p.s+2 && p.x < x+s+2 && y < p.y+p.s+2 && p.y < y+s+2) { fit = false; break; }
    }
    if (fit) points.set(e.id,{ x,y,s,e, phase:u*2*Math.PI, lane:v,
      speed:(.58+v*.47)*(portrait ? .88 : 1)*(1-.22*clamp(side(e)/16)) / 1000 });
  }
  return points;
}

// El caudal recorre órbitas cerradas. El id fija el carril y el reloj da la fase.
// Un giro nunca inserta una transacción en la plantilla ni altera su tarifa.
const phase = id => (parseInt(id.slice(-6),16) || 0) / 16777216;
export function drift(p,r,time) {
  const a = p.phase + time*p.speed, front = .5 + .5*Math.cos(a);
  const u = .5 + Math.asin(.93*Math.sin(a)) / 2.41;
  const bend = Math.sin(u*5.6 - time*.0017);
  const v = .5 + (p.lane-.5)*(.72-.32*u) + .16*bend + .24*(front-.5);
  const s = Math.min(r.h,r.w,p.s*(.53+.56*front));
  return { x:r.x+u*(r.w-s), y:r.y+clamp(v)*(r.h-s), s, front };
}

// Curva cuadrática. La trayectoria se calcula desde el origen capturado, incluso si
// la siguiente actualización de la plantilla llega durante el vuelo.
export function pathAt(from,end,gate,t) {
  const k = ease(t), u = 1-k, arc = 2*u*k;
  const s = mix(from.s,end.s,k) + arc*16;
  return {
    x:from.x*u*u + gate.x*arc + end.x*k*k,
    y:from.y*u*u + gate.y*arc + end.y*k*k,
    s
  };
}

// Un frente curvo recorre la plantilla en franjas. La misma función al revés
// permite desarmarla sin aleatoriedad ni discontinuidades al cambiar de pantalla.
function schedule(t,m,vertical) {
  const along = ((vertical ? t.y : t.x)+t.s/2)/m.edge;
  const across = ((vertical ? t.x : t.y)+t.s/2)/m.edge;
  const u = phase(t.e.id), bend = Math.sin(across*7+along*2);
  return {
    vertical, across, bend, lead:.085+.095*u,
    delay:1250*(1-along) + 66*(1+bend) + 86*u,
    duration:550+Math.min(190,t.s*16)
  };
}

export function cascade(t,m,r,p,age,vertical,cue=schedule(t,m,vertical)) {
  const k = clamp((age-cue.delay)/cue.duration);
  if (!k) return null;
  if (k === 1) return p;
  const f = 1-ease(k), arc = k*(1-k);
  const lane = (.5+(cue.across-.5)*.78+.12*arc*cue.bend)*r.w;
  const lead = vertical ? .27*p.s : -r.w*cue.lead;
  const light = Math.max(0,1-((k-.88)/.12)**2);
  const s = p.s*(1-.54*f) + Math.min(1.4,p.s*.08)*light;
  return {
    x:mix(p.x+p.s/2,r.x+(vertical ? lane : lead),f)-s/2,
    y:mix(p.y+p.s/2,r.y+(vertical ? lead : lane),f)-s/2,
    s, alpha:ease(k*2.15), light:light*.38
  };
}

// Solo unas pocas piezas atraviesan la escena. Las demás aparecen directamente
// en su celda con la misma transición que los cambios de la plantilla.
export function flightLimit(width,portrait,lag) {
  if (lag > 30) return 2;
  if (width < 280 || lag > 22) return 3;
  return portrait ? 4 : 7;
}

// Los cambios grandes aceleran la entrada, sin que una pieza pesada
// alcance a una ligera que salió con ella.
export function flightDuration(cells,arrivals,seed) {
  return 790+Math.min(260,cells*22)+130*seed-175*clamp(arrivals/80);
}

export function createAssembly(scene, { state, box, reduce, open, tip, hide, landed, milestone, el, loadFail }) {
  const $ = id => document.getElementById('a-' + id);
  const stage = document.getElementById('assembly');
  const cv = document.getElementById('assembly-canvas'), c = cv.getContext('2d');
  const text = (key, value) => {
    const node = $(key);
    if (node.textContent === value) return;
    if ((key === 'last' || key === 'height') && lastMotion && !observing && !scene.replay && scene.quality) {
      node.animate?.([{opacity:.45,translate:'0 .16em'},{opacity:1,translate:'0 0'}],{duration:290,easing:'ease-out'});
    }
    node.textContent = value;
  };
  let board, block, last, projected, flow, target, cube, portrait, dpi, dirty = true;
  let partial, replayed, replayP, facts, prior, frozen;
  let packAt, changed = 0, sealed = 0, nextTick = 0, status = '', key, hovered;
  let waiting = [], queue = new Map(), before, prevQueue, hits = [], active, moved;
  let lensPos, tracking = null, buildAt = null, clock = 0, wall, queueStart = 0, pointer, pressed;
  const flights = new Map(), poolPositions = new Map();
  const rebuild = $('rebuild'), progress = $('progress');
  const moments = createMoments();
  document.addEventListener('visibilitychange', () => { if (document.hidden) moments.interrupt(); });
  let manual = false, riverAt = 0, observing = false, immersive = false, lastMotion;
  // La carga actual regula las estelas en directo. En cámara lenta, volver
  // al mismo instante debe recuperar los mismos trazos y ondas.
  const pace=[.84,1,1.24,1.55];
  let replayLag, driftExtra=0, driftSpeed=1, surgeAt=-Infinity, level=null, easingOff=false;
  let colorDirty=true, timeAt=0, wipe, verdict, pulse=0;
  // En el cambio de color se funde una sola copia del mosaico anterior.
  // Se descarta en cuanto termina la transición, incluso si se cambia de nuevo.
  function dissolve() {
    wipe?.cancel();
    if (!target || !lastMotion || scene.ambient || frozen || scene.replay || sealed || scene.quality<2 || !cv.animate) return;
    const tile=el('canvas','a-wipe');
    tile.width=tile.height=Math.round(target.w*dpi);
    tile.setAttribute('aria-hidden','true');
    tile.getContext('2d').drawImage(cv,-Math.round(target.x*dpi),-Math.round(target.y*dpi));
    $('square').append(tile);
    wipe=tile.animate([{opacity:1,clipPath:'inset(0 0 0 0)'},{opacity:0,clipPath:'inset(0 0 0 100%)'}],
      {duration:360,easing:'ease-out'});
    wipe.onfinish=wipe.oncancel=()=>{tile.remove(); if (wipe?.effect?.target===tile) wipe=null;};
  }
  const layers=createLayers({el,loadFail,repaint:()=>{
    colorDirty=moved=true;
    dissolve();
  }});
  const detailLag = () => observing ? replayLag : scene.lag;
  function record(data, timelineOnly = false) {
    moments.push(clock,{board,block,before,waiting,flights,flow,target,meta:last?.meta,
      data,sealed,buildAt,changed,manual,partial,immersive},nextBuild+buildMs,timelineOnly);
  }
  function buildAge(now,start=buildAt,reverse=manual) {
    if (start == null) return null;
    const dt = now-start;
    if (!reverse) return dt;
    // Invertir el avance con las primeras piezas aún visibles en la entrada.
    return dt < 0 ? mix(turnAt,buildMs,ease(-dt/rewindMs)) : turnAt+dt/slow;
  }
  rebuild.onclick = () => {
    if (frozen || scene.replay || scene.eco || reduce.matches || !board?.tiles.size || sealed) return;
    clear(); release(); pointer = null;
    for (const [id,f] of flights) {
      const tile = board.tiles.get(id);
      if (tile && f.pos) tile.entry = f.pos;
    }
    flights.clear();
    // Retrocede desde la plantilla visible. El segundo toque salta al presente.
    manual = !manual;
    buildAt = manual ? clock+rewindMs : null;
    record(state());
    moved = true;
  };
  function rebuildState(motion) {
    rebuild.hidden = !motion;
    rebuild.disabled = !!(frozen || !board.tiles.size || sealed || (!manual && buildAt != null));
    rebuild.classList.toggle('running',manual);
    const title = manual ? T`Mostrar el candidato completo` : T`Volver a armar el candidato`;
    rebuild.title = title; rebuild.setAttribute('aria-label',title);
  }
  const tracker = $('tracking'), lens = $('lens'), glass = lens.querySelector('canvas');
  const steps = $('steps');
  let confirmed, diary, choice, camera = true, entries = [], previous;
  steps.onclick = async () => {
    const run = entries;
    const view = await import('./journey.js').catch(loadFail);
    if (!view || !tracking || run !== entries || diary) return;
    diary = view.journey(el,run,camera,on => {
      camera = on; lensPos = null; moved = true;
    },() => { if (run === entries) diary = null; },choice);
  };
  function release() {
    const was = !!tracking;
    lensPos = tracking = confirmed = null;
    tracker.hidden = lens.hidden = steps.hidden = true;
    diary?.close();
    diary = previous = choice = null; entries = [];
    $('discovery')?.close();
    if (was) moved = true;
    return was;
  }
  // Una pieza en tránsito puede carecer de coordenadas durante varios fotogramas.
  function canFollow(id) {
    if (board?.tiles.has(id) || block?.tiles.has(id) || queue.has(id)) return true;
    const e = scene.pool.get(id);
    return !!e && !e.dead && !e.gone && !e.ghost && e.where === 'pool';
  }
  function follow(id,reason) {
    if (!canFollow(id)) return false;
    if (tracking !== id) release();
    clear(); choice = reason; camera = true; tracking = id; moved = true;
    return true;
  }
  // La lupa recorta el mismo fotograma, incluso durante el viaje al bloque minado.
  function magnify(motion) {
    const meta = last.meta, t = board.tiles.get(tracking);
    if (block.tiles.has(tracking)) confirmed = meta.height;
    else if (confirmed && (confirmed >= meta.height || meta.reorg)) confirmed = null;
    const conf = confirmed ? meta.height-confirmed+1 : 0;
    const phase = conf ? 'mined' : t ? 'candidate' : queue.has(tracking) ? 'pool' : 'absent';
    if (phase !== previous?.phase || previous.conf !== conf || previous.height !== confirmed ||
        t && (previous.x !== t.x || previous.y !== t.y)) {
      const move = phase === 'candidate' && phase === previous?.phase;
      const change = {phase,move,x:t?.x,y:t?.y,conf,height:confirmed,time:Date.now()};
      entries.unshift(change);
      if (entries.length > 12) entries.pop();
      previous = change;
      diary?.update();
    }
    const state = confirmed ? T`Confirmada en #${nf.format(confirmed)}`
      : board.tiles.has(tracking) ? T`En el candidato` : queue.has(tracking) ? T`En espera` : T`Fuera de la muestra`;
    const label = (scene.discrete ? '' : tracking.slice(0,6)+' · ')+state;
    if (tracker.firstChild.textContent !== label) {
      tracker.firstChild.textContent = label;
      tracker.setAttribute('aria-label',label+' · '+T`Cerrar la lupa`);
    }
    steps.hidden = tracker.hidden = false;
    const p = hits.find(h => h.e.id === tracking);
    if (!p || !camera) { lens.hidden = true; lensPos = null; return; }
    const inside = p.x >= target.x-1 && p.x <= target.x+target.w && p.y >= target.y-1 && p.y <= target.y+target.w;
    const landing = confirmed ? sealed ? ease((clock-sealed-1280)/(sealMs-1280)) : 1 : 0;
    const full = Math.min(138, .32*cv.clientWidth, .38*cv.clientHeight, target.w*.56);
    const w = mix(full, Math.min(full,cube.w),landing);
    const zoom = Math.max(1.25, Math.min(4+10*landing,w*.56/p.s));
    const x = p.x+p.s/2, y = p.y+p.s/2, span = w/zoom, n = Math.round(w*dpi);
    if (glass.width !== n) { glass.width = glass.height = n; lens.style.width = w+'px'; }
    const box = landing === 1 ? cube : inside ? target : null;
    const left = box?.x ?? 3, top = box?.y ?? 3;
    const right = box ? left+box.w : cv.clientWidth-3, bottom = box ? top+box.w : cv.clientHeight-3;
    const toX = Math.max(left,Math.min(right-w,x-w/2));
    const toY = Math.max(top,Math.min(bottom-w,y-w/2));
    if (motion && lensPos && landing < 1) {
      const k = 1-Math.exp(-(clock-lensPos.time)/48);
      lensPos.x = mix(lensPos.x,toX,k); lensPos.y = mix(lensPos.y,toY,k);
    } else lensPos = { x:toX,y:toY };
    lensPos.time = clock;
    lens.style.transform = `translate3d(${lensPos.x}px,${lensPos.y}px,0)`;
    const g = glass.getContext('2d');
    g.clearRect(0,0,n,n);
    g.imageSmoothingEnabled = false;
    g.drawImage(cv,(x-span/2)*dpi,(y-span/2)*dpi,span*dpi,span*dpi,0,0,n,n);
    const size = Math.min(.76*n, p.s*zoom*dpi);
    g.lineWidth = 2*dpi; g.strokeStyle = '#fff';
    g.strokeRect((n-size)/2,(n-size)/2,size,size);
    lens.hidden = false;
  }
  tracker.onclick = lens.onclick = release;
  cv.addEventListener('wheel',ev => {
    if (ev.ctrlKey || ev.metaKey) return;
    const p = hit(ev);
    if (ev.deltaY > 0) release();
    else if (p && !tracking) follow(p.e.id);
  },{passive:true});
  const ro = new ResizeObserver(() => { dirty = true; });
  for (const el of [cv, $('square'), $('cube'), $('flow')]) ro.observe(el);

  function layout() {
    const root = box(cv);
    function rect(id) {
      const r = box($(id));
      return { x:r.left-root.left, y:r.top-root.top, w:r.width, h:r.height };
    }
    dpi = Math.min(2.5, scene.dpr || 1);
    cv.width = Math.round(root.width*dpi); cv.height = Math.round(root.height*dpi);
    target = rect('square'); cube = rect('cube'); flow = rect('flow');
    portrait = cube.y >= target.y + target.w;
    if (!portrait) flow.w = Math.max(0,flow.w-4);
    dirty = false;
  }

  function refresh(now, data, motion) {
    const next = [], pool = [];
    for (const e of scene.pool.values()) {
      if (e.dead || e.gone || e.ghost || e.where !== 'pool') continue;
      if (e.band && (!data.ids || data.ids.has(e.id))) next.push(e);
      else pool.push(e);
    }
    const newBlock = last !== scene.block;
    if (newBlock) {
      if (motion && !scene.replay && last?.meta && !scene.block.meta?.reorg &&
          scene.block.meta?.height === last.meta.height + 1 && board?.tiles.size) sealed = now;
      else { sealed = 0; moments.reset(); }
      last = scene.block; block = mosaic(last.ents, sealed ? board : null);
      verdict=null; wipe?.cancel();
      const meta=last.meta;
      if (!scene.replay && meta?.candidate && !meta.reorg && last.ents.length===meta.tx_count && last.ents[0]?.coinbase) {
        const d=difference(meta.candidate,last.ents.map(e=>e.id),data.source);
        if (d) {
          block.predicted=meta.candidate.ids;
          verdict={until:now+7500,source:data.source,matched:d.matched.length,extra:d.extra.length,left:d.waiting.length};
        }
      }
      if (sealed && milestone?.(last.meta)) block.milestone = true;
    }
    packAt = scene.lastPack;
    projected = !!data.ids;
    partial = !projected || next.length !== data.ids.size;
    before = board; prevQueue = queue;
    // Si se mina en pleno armado, reconciliar desde lo que estaba en pantalla.
    // Celdas normalizadas para que el origen también sobreviva a un giro.
    if (sealed && (buildAt != null || flights.size)) {
      const tiles = new Map();
      for (const p of hits) if (board.tiles.has(p.e.id)) {
        tiles.set(p.e.id,{e:p.e,x:(p.x-target.x)/target.w,y:(p.y-target.y)/target.w,s:p.s/target.w});
      }
      before = {tiles,edge:1,cols:1};
    }
    waiting = pool.slice(-300);
    if (tracking) {
      const i = pool.findIndex(e => e.id === tracking);
      if (i >= 0) waiting = waiting.filter(e=>e.id !== tracking).concat(pool[i]);
    }
    queue = stream(waiting, flow, portrait);
    board = mosaic(next, newBlock ? null : before);
    if (newBlock || partial || data.offline) layers.log.reset();
    pulse=newBlock ? 0 : clamp(Math.log1p(data.delta?.in||0)/4);
    changed = now;
    if (newBlock || !board.tiles.size) { flights.clear(); pointer = null; buildAt = null; manual = false; }
    plan(now,motion,data.delta?.in || 0);
    if (newBlock || !motion || scene.replay) recent.clear();
    else if (before?.tiles.size && buildAt == null) {
      for (const [id,time] of recent) if (!board.tiles.has(id) || now-time >= 2600) recent.delete(id);
      for (const id of board.tiles.keys()) {
        if (recent.size >= 128) break;
        if (!before.tiles.has(id) && !flights.has(id)) recent.set(id,now);
      }
    }
    // Un halo por lote, detrás del plano. Sin sombras por celda.
    if (motion && !scene.replay && !scene.ambient && !scene.outline && scene.quality === 2 && !frozen &&
        (sealed || !newBlock && flights.size && now-lastGlow > 2200)) {
      lastGlow = now;
      const color = block.milestone && sealed ? '#ffd49159' : immersive ? '#f69f363d' : '#f69f3626';
      glow?.cancel();
      glow = $('square').animate?.([{}, {boxShadow:'0 0 '+(sealed ? 70 : 38)+'px '+color,offset:.32}, {}],
        {duration:sealed ? 1650 : 2100,easing:'ease-in-out'});
    }
    for (const id of poolPositions.keys()) if (!queue.has(id)) poolPositions.delete(id);
  }

  function plan(now, motion, arrivals) {
    if (!motion || scene.replay || !board.tiles.size) return;
    if (sealed || !before?.tiles.size) {
      buildAt = now + (sealed ? nextBuild : 0);
      return;
    }
    const turns = new Map();
    for (const [id,f] of flights) {
      if (f.back ? !queue.has(id) : !board.tiles.has(id)) {
        turns.set(id,f.pos);
        flights.delete(id);
      }
    }
    const limit = flightLimit(target.w,portrait,scene.lag);
    let n = 0;
    function launch(e,from,back) {
      if (flights.size >= limit) return;
      const u = phase(e.id), size = Math.min(22,Math.max(6,side(e)*1.7));
      const gate = portrait
        ? { x:flow.x+flow.w*(.22+.56*u), y:flow.y+flow.h }
        : { x:flow.x+flow.w, y:flow.y+flow.h*(.15+.7*u) };
      if (!from) from = { x:flow.x+flow.w*(portrait?u:0), y:flow.y+flow.h*(portrait?0:u), s:size };
      const turn = turns.get(e.id);
      const wait = turn ? 0 : n*(portrait ? 115 : 85)+u*52;
      flights.set(e.id,{ e,from:turn || from,gate,back,start:now+wait,
        fade:!turn && !back && !prevQueue.has(e.id), ms:flightDuration(side(e),arrivals,u) });
      n++;
    }
    // Prioridad a una pieza que ya se estaba siguiendo o estaba en el aire.
    for (const id of new Set([tracking,...turns.keys()])) {
      if (!id) continue;
      const t = board.tiles.get(id), old = before.tiles.get(id);
      if (t && !old) launch(t.e,poolPositions.get(id),false);
      else if (!t && old && queue.has(id)) launch(old.e,at(old,before,target),true);
    }
    // El espacio restante se reparte entre la entrada de mayor tamaño,
    // una salida hacia la cola y las piezas que siguen por tarifa.
    if (flights.size < limit) {
      let largest;
      for (const {e} of board.tiles.values()) {
        if ((!largest || size(e)>size(largest)) && !before.tiles.has(e.id) && !flights.has(e.id)) largest=e;
      }
      if (largest) launch(largest,poolPositions.get(largest.id),false);
    }
    if (flights.size < limit) for (const {e} of queue.values()) {
      const old=before.tiles.get(e.id);
      if (old && !flights.has(e.id)) { launch(e,at(old,before,target),true); break; }
    }
    for (const {e} of board.tiles.values()) {
      if (flights.size >= limit) break;
      if (!before.tiles.has(e.id) && !flights.has(e.id)) launch(e,poolPositions.get(e.id),false);
    }
    for (const {e} of queue.values()) {
      if (flights.size >= limit) break;
      const prev = before.tiles.get(e.id);
      if (prev && !flights.has(e.id)) launch(e,at(prev,before,target),true);
    }
  }

  function metrics(data,closing,frame) {
    const R = frame ? null : scene.replay;
    const view = closing || R ? frame?.block || block : frame?.board || board;
    const sample = !closing && !R && (frame ? frame.partial : partial);
    const est = sample && !view.tiles.size && data.estimate;
    const count = R?.displayCount ?? R?.n ?? view.tiles.size;
    if (facts === view && replayed === count && prior === est) return;
    facts = view; replayed = count; prior = est;
    const n = est ? est.nTx : count;
    let v = est ? est.blockVSize : view.weight, min = Infinity;
    if (R) v = 0;
    for (const {e} of view.tiles.values()) {
      if (R && e.rp >= count) continue;
      if (R) v += size(e);
      if (!e.coinbase && !e.unknown) min = Math.min(min,e.rate);
    }
    const ready = !sample || !!count || !!est;
    text('label', R ? T`Repetición` : data.paused ? T`En pausa` : closing ? T`Minado` : sample && count ? T`Muestra` : T`Bloque candidato`);
    text('txs', ready && n != null ? nf.format(n) + (n === 1 ? T` tx` : T` txs`) : '— txs');
    text('size', ready && v != null ? (v < 1000 ? nf.format(v)+' vB' : nf.format(Math.round(v/1000))+' kvB') : '— kvB');
    text('rate', legendRate(est ? est.feeRange?.[0] : min) + ' sat/vB');
    text('pct', ready && v != null ? fix(Math.min(100,100*v/fund),1)+' %' : '— %');
    $('fill').value = v || 0;
    $('empty').hidden = !!count || !!R || closing;
    if (!count) text('empty', frame?.gap ? T`Sin datos` : !sample ? T`Sin transacciones` : T`Esperando transacciones…`);
  }

  function labels(data, closing, frame) {
    const m = frame?.meta || last?.meta, height = m?.height ?? data.height;
    metrics(data,closing,frame);
    text('height', height == null ? '#—' : '#' + nf.format(height + (closing || !frame && scene.replay ? 0 : 1)));
    text('count', data.count == null ? '—' : nf.format(data.count));
    $('count').classList.toggle('many', data.count >= 1e6);
    text('last', m?.height != null ? '#' + nf.format(m.height) : '#—');
    text('miner', frame?.meta.miner || m?.extras?.pool?.name || '—');
    text('ago', m?.timestamp ? frame?.still ? fmtHM(m.timestamp*1000,true) : ago(m.timestamp) : '—');
    text('in', data.delta ? '+' + nf.format(data.delta.in) : '—');
    const out = data.delta && data.delta.out + data.delta.gone;
    text('out', data.delta ? '−' + nf.format(out) : '—');
    text('arrivals', data.delta?.in === 1 ? T`entró` : T`entraron`);
    text('departures', out === 1 ? T`salió` : T`salieron`);
    const recap=!frame && !scene.replay && verdict && verdict.source===data.source && clock<verdict.until;
    $('verdict').hidden=!recap;
    if (recap) {
      const match=nf.format(verdict.matched), extra=nf.format(verdict.extra), left=nf.format(verdict.left);
      text('verdict',T`Minado · ${match} en común · +${extra} · −${left}`);
      $('verdict').title=T`${extra} añadidas y ${left} fuera del bloque respecto al último candidato observado.`;
    }
    if (frame) return;
    const btn = $('pause'), title = data.paused ? T`Volver a lo vivo` : T`Pausar la escena`;
    btn.setAttribute('aria-pressed', String(data.paused)); btn.title = title; btn.setAttribute('aria-label',title);
    btn.disabled = !data.height;
    $('report').disabled = !m || closing || data.holding;
    $('replay').title = T`Repetir` + (moments.latest ? ' · '+Math.round(moments.latest.seconds)+' s' : '');
    $('replay').disabled = !m || closing || data.holding || !!scene.flight || last.ents.length < 2;
  }

  // Cada mosaico conserva sus propios destinos mientras el rectángulo no cambie.
  // Las ondas y los vuelos usan posiciones temporales y nunca modifican el destino.
  function destination(t,m) {
    if (t.box !== target) {
      t.box = target;
      t.dest = at(t,m,target);
      t.dest.e = t.e;
    }
    return t.dest;
  }

  // Luz de llegada. Solo guardamos piezas que acabamos de ver entrar.
  const recent = new Map(), faces = [];
  let glow, lastGlow = -Infinity;
  let lighting = false, collecting = false, relief = 0, lightTime, sweep;
  function reflect(now) {
    lightTime = now;
    sweep = (now % 9200) / 3400;
  }
  function glint(x,y,w,h) {
    return sweep - ((x+w*.5)/dpi-target.x + ((y+h*.5)/dpi-target.y)*.55)/target.w;
  }
  function body(x,y,w,h,col,detail,joined) {
    if (detail && w >= 5 && h >= 5 && w < 12 && h < 12 && (portrait ? y : x) >= relief) {
      smallFace(c,x,y,w,h,col);
      return;
    }
    const joint = joined && w > 1 && h > 1 ? .35 : 0;
    c.fillStyle = col;
    c.fillRect(x,y,w-joint,h-joint);
    if (detail && w >= 12 && h >= 12) facet(c,x,y,w,h);
  }
  function heat(x,y,w,h,born) {
    const k = clamp(1-(lightTime-born)/2600);
    if (k <= 0) return;
    const energy=observing ? 0 : pulse*clamp(1-(lightTime-changed)/2300);
    c.globalAlpha = (.27+.22*energy+.09*clamp(w/(26*dpi)))*k*k;
    c.fillStyle = '#fff1c1';
    c.fillRect(x,y,w,h);
    c.globalAlpha = 1;
  }
  // En reposo se actualizan solo las caras tocadas por la luz.
  function polish(now) {
    reflect(now);
    c.globalAlpha = 1;
    for (const f of faces) {
      const {x,y,w,h} = f, t = f.gloss ? glint(x,y,w,h) : 0;
      if (!f.lit && f.born == null && (t <= 0 || t >= 1)) continue;
      body(x,y,w,h,f.col,true,f.joined);
      shine(c,x,y,w,h,t);
      if (f.born != null) {
        heat(x,y,w,h,f.born);
        if (now-f.born >= 2600) f.born = null;
      }
      f.lit = t > 0 && t < 1;
    }
  }
  function paint(e, p, alpha = 1, mark = false, light = 0) {
    if (p.s < .5 || alpha <= 0) return;
    const x = Math.round(p.x*dpi), y = Math.round(p.y*dpi), gap = Math.min(Math.floor(p.s*dpi/3.5),Math.ceil(dpi*.55));
    const w = Math.max(1, Math.round((p.x+p.s)*dpi)-x-gap), h = Math.max(1, Math.round((p.y+p.s)*dpi)-y-gap);
    const muted = !matchesFilter(e, scene.band, scene.pick);
    c.globalAlpha = muted ? .16*alpha : alpha;
    const detail = !muted && !e.unknown && !scene.outline && !!scene.quality;
    const col = layers.marks && !observing && e.where!=='block' && layers.marks.get(e.id) || e.col;
    body(x,y,w,h,e.unknown ? '#737684' : col,detail && alpha === 1,!gap);
    const outline = mark || e.id === tracking || e === hovered || e === scene.mark?.e || e === scene.ring?.e || key === e.id || scene.outline && !muted && Math.min(w,h) >= 7*dpi;
    if (detail && lighting && !outline && alpha === 1) {
      const gloss = p.s >= (scene.quality > 1 ? 15 : 32);
      const born = !observing && recent.size ? recent.get(e.id) : null;
      if (gloss || born != null) {
        const t = gloss ? glint(x,y,w,h) : 0;
        shine(c,x,y,w,h,t);
        if (born != null) heat(x,y,w,h,born);
        if (collecting) faces.push({x,y,w,h,col,gloss,born,joined:!gap,lit:t>0 && t<1});
      }
    }
    if (light > .01 && !muted) {
      c.globalAlpha = alpha*.55*light; c.fillStyle = '#fff';
      c.fillRect(x,y,w,h); c.globalAlpha = alpha;
    }
    if (outline) {
      c.strokeStyle = '#fff'; c.lineWidth = 1.5*dpi;
      c.strokeRect(x,y,w,h);
    }
    if (alpha > .65 || tracking === e.id) hits.push(p.e === e ? p : { x:p.x,y:p.y,s:p.s,e });
  }

  // El canto prolonga el color de las piezas del borde. Se calcula una vez
  // por bloque en coordenadas de la cuadrícula, también al cambiar de escala.
  function edges(m) {
    const top = [], right = [];
    for (const t of m.tiles.values()) {
      for (let i=t.x; i<t.x+t.s; i++) if (!top[i] || t.y < top[i].y) top[i] = t;
      for (let j=t.y; j<t.y+t.s; j++) if (!right[j] || t.x > right[j].x) right[j] = t;
    }
    return [top,right];
  }

  function depth(r,k,block) {
    if (!k || !block.tiles.size) return;
    const {x,y,w} = r, d = .06*w*k;
    const [top,right] = block.edges ||= edges(block);
    function plane(row,side) {
      c.save(); c.scale(dpi,dpi); c.globalAlpha = 1;
      if (side) c.transform(1,-1,0,1,x+w,y);
      else c.transform(1,0,-1,1,x,y);
      const unit = w/block.edge;
      for (let i=0; i<row.length;) {
        const t = row[i], a = i*unit;
        do i++; while (i<row.length && t === row[i]);
        c.fillStyle = t?.e.col || '#686878';
        if (side) c.fillRect(0,a,d,i*unit-a);
        else c.fillRect(a,-d,i*unit-a,d);
      }
      const shade = side ? c.createLinearGradient(0,0,d,0) : c.createLinearGradient(0,0,0,-d);
      shade.addColorStop(0,side ? '#14092170' : '#fff3');
      shade.addColorStop(1,side ? '#10041cbc' : '#41112866');
      c.fillStyle = shade;
      if (side) c.fillRect(0,0,d,w);
      else c.fillRect(0,-d,w,d);
      c.restore();
    }
    plane(top,false); plane(right,true);
  }

  // Las estelas son trazos continuos, sin cuadrados extra ni zonas de interacción.
  function line(a,b,w,color,alpha) {
    c.globalAlpha = alpha; c.strokeStyle = color; c.lineWidth = w*dpi;
    c.beginPath();
    c.moveTo((a.x+a.s/2)*dpi,(a.y+a.s/2)*dpi);
    c.lineTo((b.x+b.s/2)*dpi,(b.y+b.s/2)*dpi);
    c.stroke();
  }
  function river(now,motion,progress,{queue,prevQueue,flights,poolPositions}) {
    queueStart = hits.length;
    // Variar la fase por tiempo transcurrido evita saltos cuando cambia el nivel.
    // La reproducción usa su propio reloj y no recibe señales del directo.
    const surge=motion && level!=null && !observing && !scene.outline && scene.quality>0 && detailLag()<30 ?
      (now-surgeAt)/1850 : Infinity;
    if (!observing) now+=driftExtra;
    const tails = motion && !scene.ambient && scene.quality > 1 && detailLag() < 25;
    for (const p of queue.values()) {
      const e = p.e, id = e.id;
      const prev = poolPositions.get(id);
      const locked = motion && prev && (hovered === e || key === id);
      const time = locked ? prev.time : now-(prev?.offset || 0);
      const pos = motion ? drift(p,flow,time) : { ...p };
      // Onda de presión sobre las piezas de la cola que ya se ven. Al bajar
      // de nivel recorre el camino inverso. La zona táctil sigue a la pieza.
      let glow=0;
      if (!locked && surge>=0 && surge<1 && flow.w>0 && flow.h>0) {
        const u=portrait ? (pos.y-flow.y)/flow.h : (pos.x-flow.x)/flow.w;
        const front=(easingOff ? 1-surge : surge)*1.54-.27;
        glow=ease(1-4*Math.abs(front-u));
        const squeeze=glow*(easingOff?-.10:.26)*Math.sin(Math.PI*clamp(u));
        if (portrait) pos.x+=squeeze*(flow.x+(flow.w-pos.s)/2-pos.x);
        else pos.y+=squeeze*(flow.y+(flow.h-pos.s)/2-pos.y);
      }
      pos.time = time; pos.offset = now-time;
      poolPositions.set(id,pos);
      if (flights.has(id)) continue;
      const alpha = motion ? .7+.3*(pos.front ?? 1) : 1;
      if (tails && !locked && pos.front > .55 && pos.s >= 6 && matchesFilter(e,scene.band,scene.pick)) {
        const tail = drift(p,flow,time-115);
        line(tail,pos,Math.max(1,pos.s*.45),e.col,.18*pos.front);
        line(tail,pos,1,e.col,.55*pos.front);
      }
      paint(e,pos,prevQueue?.has(id) ? alpha : alpha*progress,false,glow*.83);
    }
    c.globalAlpha = 1;
  }

  // La estela sigue el tramo recién recorrido. Se afina en la cola y se
  // acorta al frenar. En una ráfaga basta un trazo por transacción.
  function trail(f,end,p,t) {
    const dt = (portrait ? 105 : 125)/f.ms, tail = pathAt(f.from,end,f.gate,t-dt);
    const w = Math.min(6,.33*p.s);
    if (scene.ambient) return;
    if (scene.quality < 2 || detailLag() > 24) {
      line(tail,p,w*.55,f.e.col,.64);
      return;
    }
    const mid = pathAt(f.from,end,f.gate,t-dt/2);
    const x = p.x+p.s/2, y = p.y+p.s/2, a = tail.x+tail.s/2, b = tail.y+tail.s/2;
    const len = Math.hypot(x-a,y-b);
    if (len < 1) return;
    const dx = (b-y)/len, dy = (x-a)/len;
    const mx = 2*mid.x+mid.s-(x+a)/2, my = 2*mid.y+mid.s-(y+b)/2;
    c.save(); c.scale(dpi,dpi);
    const fill = c.createLinearGradient(a,b,x,y);
    fill.addColorStop(0,'transparent'); fill.addColorStop(.7,f.e.col); fill.addColorStop(1,'#fff');
    c.globalAlpha = .78; c.fillStyle = fill;
    c.beginPath(); c.moveTo(a,b);
    c.quadraticCurveTo(mx,my,x+dx*w,y+dy*w);
    c.lineTo(x-dx*w,y-dy*w); c.quadraticCurveTo(mx,my,a,b); c.fill();
    c.strokeStyle = '#fff'; c.globalAlpha = .52; c.lineWidth = 1;
    c.beginPath(); c.moveTo(a,b); c.quadraticCurveTo(mx,my,x,y); c.stroke();
    c.restore();
  }

  function fly(now,blend,{flights,board,before,poolPositions}) {
    for (const [id,f] of flights) {
      const t = (now-f.start)/f.ms;
      let end = f.back ? poolPositions.get(id) : at(board.tiles.get(id),board,target);
      const old = !f.back && blend < 1 && before.tiles.get(id);
      if (old) end = interpolate(at(old,before,target),end,blend);
      if ((t >= 1 && f.back) || t > 1.65) {
        flights.delete(id); paint(f.e,end); continue;
      }
      const shown = matchesFilter(f.e,scene.band,scene.pick);
      if (!f.back && t >= 1 && !f.landed && !observing) {
        f.landed = true;
        if (shown) {
          if (recent.size < 128) recent.set(id,now);
          landed?.(f.e,(end.x+end.s/2-target.x)/target.w,flights.size);
        }
      }
      const p = pathAt(f.from,end,f.gate,t);
      f.pos = p;
      const alpha = f.fade ? ease(t*7) : 1;
      if (shown && t > 0 && t < 1) trail(f,end,p,t);
      // Al caer, una compresión muy breve alrededor del centro. La pieza
      // conserva su área real y el color vuelve a la tarifa de la plantilla.
      const impact = f.back ? 0 : Math.max(0,1-((t-1.04)/.13)**2);
      const d = impact*Math.min(1.6,.1*p.s);
      p.x += d; p.y += d; p.s -= 2*d;
      paint(f.e,p,alpha,false,.72*impact);
      if (shown && t > 0) {
        const k = ease((t-.86)/(f.back ? .14 : .45));
        const x = (p.x-.5)*dpi, y = (p.y-.5)*dpi, w = p.s*dpi;
        c.globalAlpha = ease(t*10)*(1-k);
        c.lineWidth = 2.6*dpi; c.strokeStyle = '#100b1baf'; c.strokeRect(x,y,w,w);
        c.lineWidth = 1.15*dpi; c.strokeStyle = '#fff'; c.strokeRect(x,y,w,w);
      }
    }
    c.globalAlpha = 1;
  }

  // La onda solo deforma las piezas cercanas a una llegada o al puntero.
  // La posición de cada pieza en la plantilla queda intacta.
  function impulses(now,{flights,board}) {
    const out = [];
    if (pointer && now-pointer.at < 500) out.push({...pointer,k:(now-pointer.at)/500});
    for (const [id,f] of flights) {
      const k = (now-f.start-f.ms)/600;
      if (f.back || k < 0 || k >= 1 || !matchesFilter(f.e,scene.band,scene.pick)) continue;
      const p = f.pos || at(board.tiles.get(id),board,target);
      out.push({ x:p.x+p.s/2,y:p.y+p.s/2,k,weight:clamp(p.s/38) });
      if (out.length >= (scene.quality < 2 || detailLag() > 24 ? 1 : 3)) break;
    }
    return out;
  }
  function ripple(e,p,waves,mark=false) {
    if (!waves.length) return paint(e,p,1,mark);
    let light = 0, sx = 0, sy = 0;
    for (const w of waves) {
      const radius = Math.min(130,target.w*.23)*(1+(w.weight || 0)*.83);
      const x = p.x+p.s/2-w.x, y = p.y+p.s/2-w.y;
      if (Math.abs(x)>radius || Math.abs(y)>radius) continue;
      const d = Math.sqrt(x*x+y*y);
      if (d < 1 || d >= radius) continue;
      const amp = Math.max(0,1-Math.abs(w.k*1.3-d/radius-.08)*4.5)*(1-w.k);
      if (amp <= light) continue;
      const shift = Math.min(3,p.s*.38)*ease(amp)/d;
      sx = x*shift; sy = y*shift; light = amp;
    }
    paint(e,light ? {x:p.x+sx,y:p.y+sy,s:p.s} : p,1,mark,light*.88);
  }

  const far = (a,b) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y) > target.w*.11;
  const interpolate = (a,b,k) => ({ x:mix(a.x,b.x,k),y:mix(a.y,b.y,k),s:mix(a.s,b.s,k) });
  // Una sola capa para el bloque anterior, el traslado y la miniatura en reposo.
  // Al escalar el conjunto no parpadean los huecos de un píxel entre las piezas.
  const layer = document.createElement('canvas');
  let cached;
  function snapshot(r,start,moving,block) {
    const x = Math.floor(r.x*dpi)-1, y = Math.floor((r.y-.06*r.w)*dpi)-1;
    const side = Math.ceil(r.w*dpi*1.06)+3;
    if (layer.width !== side) layer.width = layer.height = side;
    const g = layer.getContext('2d');
    g.clearRect(0,0,side,side);
    g.drawImage(cv,-x,-y);
    cached = {block,r,x,y,moving,quality:scene.quality,hits:hits.slice(start)};
  }

  function moveLayer(r,alpha) {
    const from = cached.r, scale = r.w/from.w;
    const x = r.x*dpi+(cached.x-from.x*dpi)*scale;
    const y = r.y*dpi+(cached.y-from.y*dpi)*scale;
    c.globalAlpha = alpha;
    c.drawImage(layer,x,y,layer.width*scale,layer.height*scale);
    // Las zonas de toque siguen a la imagen durante todo el trayecto.
    if (alpha === 1) for (const p of cached.hits) {
      hits.push({e:p.e,x:r.x+(p.x-from.x)*scale,y:r.y+(p.y-from.y)*scale,s:p.s*scale});
    }
  }

  function mined(r,lift,seal,elapsed,settle,{block,before}) {
    const clean = !scene.band && !scene.pick && !scene.outline &&
      ![tracking,hovered?.id,key,scene.mark?.e?.id,scene.ring?.e?.id].some(id => id && block.tiles.has(id));
    const saved = clean && cached?.block === block && cached.quality === scene.quality;
    if (saved && !seal && !cached.moving) {
      c.globalAlpha = 1;
      c.drawImage(layer,cached.x,cached.y);
      for (const p of cached.hits) hits.push(p);
      return;
    }
    const fade = saved && cached.moving && seal && elapsed >= 1560 ? 1-ease((elapsed-sealMs+180)/180) : 0;
    if (fade === 1) return moveLayer(r,1);
    if (seal && cached && !saved && !scene.band && !scene.pick && elapsed < 820) {
      const k = ease(elapsed/820), d = layer.width*k;
      c.globalAlpha = 1-k;
      c.drawImage(layer,cached.x+d*(portrait ? .25 : .08),cached.y+d*.77,layer.width-d*.64,layer.height-d*.64);
    }
    const start = hits.length;
    depth(r,lift,block);
    const front = (elapsed-930)/570;
    if (settle < 1) for (const t of before.tiles.values()) if (!block.tiles.has(t.e.id)) {
      const p=at(t,before,target), d=settle*p.s*.4;
      paint(t.e,{x:p.x+d,y:p.y+d+.016*target.w*settle,s:p.s-2*d},1-settle);
    }
    for (const t of block.tiles.values()) {
      const from = settle < 1 && before.tiles.get(t.e.id), p = at(t,block,r);
      if (from) {
        const origin = at(from,before,target);
        if (far(p,origin) && tracking !== t.e.id) {
          // Una reconciliación grande se funde. Miles de cruces a la vez ocultan las entradas.
          paint(from.e,origin,1-settle);
          paint(t.e,p,settle);
        } else paint(t.e,interpolate(origin,p,settle));
      } else {
        const dist = (t.x+t.y+t.s)/(2*block.edge);
        const crest = Math.max(0,1-7*Math.abs(front-dist));
        const band = seal && !scene.ambient && !scene.outline ? crest*(block.milestone ? .96 : .64) : 0;
        const extra=seal && block.predicted && !t.e.coinbase && !block.predicted.has(t.e.id);
        const accent=extra && !scene.ambient && !scene.outline ? .8*Math.sin(Math.PI*clamp((elapsed-240)/1160)) : 0;
        paint(t.e,p,settle,false,Math.max(accent,band));
      }
    }
    // Capturar tras el destello y antes de pintar el candidato siguiente.
    if (fade > 0) moveLayer(r,fade);
    else if (clean && (!seal || elapsed >= 1560 && elapsed < nextBuild)) snapshot(r,start,seal,block);
    else if (!seal || elapsed >= 820) cached = null;
  }

  function draw(now, motion, replaySecs) {
    hits.length = 0;
    lighting = false;
    faces.length = 0;
    c.clearRect(0,0,cv.width,cv.height);
    if (scene.replay) {
      stage.classList.remove('sealing');
      const { n, sorted, changes, p, at:times } = scene.replay;
      const animate = motion && replaySecs && !changes && p < 1;
      for (let i = 0; i < n; i++) {
        const e = sorted[i];
        const extra = changes && !e.coinbase && !last.meta.candidate.ids.has(e.id);
        const pos = at(block.tiles.get(e.id),block,target);
        const k = animate ? ease((p-times[i])/Math.min(1-times[i],.4/replaySecs)) : 1;
        if (k < 1) {
          if (portrait) pos.y -= (1-k)*Math.min(pos.y-target.y, .16*target.w);
          else pos.x -= (1-k)*Math.min(pos.x-target.x, .16*target.w);
        }
        paint(e,pos,changes && !extra ? .16 : .4+.6*k,extra,1-k);
      }
      c.globalAlpha = 1;
      return false;
    }
    return animate(now,motion,{board,block,before,queue,prevQueue,flights,poolPositions,changed,sealed,buildAt,manual});
  }

  function animate(now,motion,view) {
    const {board,before,flights,changed,sealed,buildAt,manual} = view;
    const elapsed = now-sealed, seal = !!sealed && elapsed < sealMs;
    const transfer = seal ? ease((elapsed-1280)/(sealMs-1280)) : 1;
    stage.classList.toggle('sealing',seal);
    const settle = seal ? ease((elapsed-120)/810) : 1;
    let age = buildAge(now,buildAt,manual);
    if (age >= buildMs) age = null;
    if (manual && !observing) {
      const k = (now-buildAt+rewindMs)/manualMs;
      progress.setAttribute('stroke-dashoffset',(100*(1-k)).toFixed(1));
    }
    const a = motion ? ease((now-changed)/540) : 1;
    const lift = seal ? ease((elapsed-775)/595) : 1;
    const cinema = !scene.ambient && scene.quality && ((view.immersive ?? immersive) || scene.cinema);
    const arc = transfer*(1-transfer)*(cinema ? 1.25 : 1);
    const rise = Math.max(0,Math.min(target.w*.38,cube.y-.06*cube.w-target.y));
    const r = {
      x:mix(target.x,cube.x,transfer) + (portrait ? target.w*arc*.52 : 0),
      y:mix(target.y+target.w*.06*lift,cube.y,transfer) - (portrait ? 0 : arc*rise),
      w:mix(target.w/(1+.06*lift),cube.w,transfer)
    };
    // En pantalla completa el bloque se acerca al tomar relieve y vuelve
    // a su escala de destino antes de llegar al lateral.
    if (seal && scene.quality) {
      // El bloque se recoge hacia el centro y se eleva antes de trasladarse.
      const press = .04*Math.sin(Math.PI*clamp((elapsed-475)/650))**2;
      const zoom = r.w*((cinema ? .055 : .012)*ease(elapsed/920)-press)*(1-transfer);
      r.x -= zoom*.53; r.y -= zoom*.47; r.w += zoom;
    }
    const waves = motion && !scene.ambient && !seal && age == null ? impulses(now,view) : [];
    const flying = flights.size > 0;
    // En el armado las miniaturas adquieren el relieve en el mismo sentido
    // que la cascada, cuando ya están llegando a sus celdas.
    relief = age == null ? 0 : ((portrait ? target.y : target.x) + target.w*clamp((buildMs-age)/760))*dpi;
    lighting = motion && !scene.ambient && !seal;
    reflect(now);
    collecting = !observing && !flying && !waves.length && a === 1 && age == null;
    if (!seal && a < 1 && before && age == null) {
      for (const t of before.tiles.values()) if (!board.tiles.has(t.e.id) && !flights.has(t.e.id)) paint(t.e,destination(t,before),1-a);
    }
    if (age == null || age >= 0) for (const t of board.tiles.values()) {
      if (flying && flights.has(t.e.id)) continue;
      const end = destination(t,board);
      if (age != null) {
        if (t.cue?.vertical !== portrait) t.cue = schedule(t,board,portrait);
        const p = cascade(t,board,target,end,age,portrait,t.cue);
        if (!p) continue;
        if (t.entry) {
          const k = ease((now-buildAt+rewindMs)/240);
          if (k < 1) { paint(t.e,interpolate(t.entry,p,k)); continue; }
          t.entry = null;
        }
        paint(t.e,p,p.alpha,false,p.light);
      } else if (a === 1 || !before) ripple(t.e,end,waves);
      else {
        const old = before.tiles.get(t.e.id);
        if (old) {
          const start = destination(old,before);
          if (start.x === end.x && start.y === end.y && start.s === end.s) {
            ripple(t.e,end,waves,old.rate !== t.rate);
          } else if (far(start,end) && tracking !== t.e.id) {
            paint(t.e,start,1-a);
            paint(t.e,end,a);
          } else {
            ripple(t.e,interpolate(start,end,a),waves,old.rate !== t.rate);
          }
        }
        else paint(t.e,end,a,false,4*a*(1-a));
      }
    }
    collecting = lighting = false;
    relief = 0;
    mined(r,lift,seal,elapsed,settle,view);
    river(now,motion,a,view);
    fly(now,a,view);
    return seal || a < 1 || age != null || flying || waves.length > 0;
  }

  function pause(on) {
    if (!on && frozen) { layers.log.reset(); colorDirty=true; }
    const data = state();
    wall = null;
    frozen = on ? { ...data, ids:data.ids && new Set(data.ids) } : null;
  }

  // El reloj visual no consume el tiempo en pausa ni el de una pestaña suspendida.
  // La fuente de datos sí sigue al día y puede traer un bloque nuevo al volver.
  function frame(stamp,defer=false) {
    const live = state(), data = frozen || live;
    const replaySecs = live.replaySecs, replay = scene.replay;
    immersive = live.kiosk;
    if (replay?.moment) {
      if (!observing) {
        layers.refresh(board,timeAt,getLang(),true);
        layers.spark(board,timeAt,true);
        moments.interrupt();
        clear(); release(); cv.inert = true; observing = true; replayLag = scene.lag;
        cached = facts = pointer = null; status = '';
      }
      if (dirty) { layout(); cached = null; status = ''; }
      const point = replay.moment.key?.(replay.p) ?? replay.p;
      if (replayP === point && status[6] === replay.moment && !moved && status[2] === getLang() &&
          status[3] === scene.band && status[4] === scene.pick && status[5] === scene.outline) return;
      replayP = point; moved = false;
      const v = replay.moment.at(replay.p,flow,target,portrait);
      const closing = !!v.sealed && v.now-v.sealed < nextLabel;
      if (status[0] !== v.board || status[1] !== closing || status[2] !== getLang()) {
        facts = null;
        labels(v,closing,v);
      }
      status = [v.board,closing,getLang(),scene.band,scene.pick,scene.outline,replay.moment];
      hits.length = 0;
      c.clearRect(0,0,cv.width,cv.height);
      if (v.gap) { stage.classList.remove('sealing'); return; }
      if (v.outgoing && v.now-v.sealed < 820 && cached?.block !== v.outgoing) {
        mined(cube,1,false,0,1,{block:v.outgoing});
        hits.length = 0;
        c.clearRect(0,0,cv.width,cv.height);
      }
      animate(v.now,!v.still,v);
      return;
    }
    if (observing) {
      colorDirty=true; cv.inert = observing = false; cached = facts = wall = null; status = '';
      dirty = true; moved = true;
    }
    if (!frozen && wall != null) {
      const dt=Math.min(100,Math.max(0,stamp-wall));
      clock+=dt;
      const speed=scene.ambient ? .68 : data.level==null || scene.eco || reduce.matches || scene.lag>30 ? 1 : pace[data.level];
      driftSpeed+=(speed-driftSpeed)*dt/1050;
      driftExtra+=dt*(driftSpeed-1);
    }
    wall = stamp;
    const now = clock, motion = !reduce.matches && !scene.eco && !data.offline;
    if (motion && !scene.ambient && !frozen && !replay && data.level!=null) {
      if (level!=null && level!==data.level) {
        easingOff=data.level<level;
        surgeAt=now;
      } else if (data.level>=2 && data.delta!==status[3] && data.delta?.in>=6 && now-surgeAt>6000) {
        easingOff=false; surgeAt=now;
      }
      level=data.level;
    } else if (!frozen) { level=null; surgeAt=-Infinity; }
    const wasBuilding = buildAt != null, wasSealed = !!sealed;
    if (lastMotion && !motion) moments.reset(reduce.matches || scene.eco);
    const resume = moments.watch(performance.timeOrigin+stamp, motion && !frozen && !replay && !!live.recordable);
    if (glow && (!motion || frozen || replay || scene.outline || scene.quality < 2)) { glow.cancel(); glow = null; }
    lastMotion = motion;
    if (!motion || scene.replay) {
      recent.clear(); flights.clear(); pointer = null; buildAt = null; manual = false; sealed = 0;
    }
    // Conservar una plantilla durante el armado. Terminar antes de aplicar el lote
    // pendiente para que ese lote no vuelva a arrancar la transición de minado.
    if (sealed && now-sealed >= sealMs) sealed = 0;
    if (buildAt != null && buildAge(now) >= buildMs) { buildAt = null; manual = false; }
    const resized = dirty;
    if (resized) {
      layout(); flights.clear(); poolPositions.clear(); pointer = lensPos = cached = null;
    }
    // Durante la descarga ya se conocen los ids del próximo candidato, pero
    // Scene aún tiene la cola anterior. No cruzar dos alturas en el mismo mosaico.
    const repack = !data.holding && !sealed && buildAt == null &&
      (projected !== !!data.ids || packAt !== scene.lastPack);
    const fresh = !last || (!frozen || scene.replay) && (last !== scene.block || repack);
    const closing = !!sealed && now-sealed < nextLabel;
    const next = [data.paused, data.holding, data.height, data.delta, scene.band, scene.pick, scene.outline, scene.mark?.e, scene.ring?.e, scene.flight, motion, scene.quality, scene.replay, scene.replay?.changes, replaySecs, closing, getLang(), scene.ambient];
    const update = !status || next.some((v,i) => v !== status[i]);
    if (update) facts = null;
    status = next;
    if (fresh) refresh(now,data,motion);
    else if (resized) queue = stream(waiting,flow,portrait);
    if (motion && !frozen && !replay && (fresh || resume && projected)) record(data,!fresh);
    if (fresh || update || colorDirty || wasSealed !== !!sealed || now > nextTick) {
      if (!frozen && !data.offline) timeAt=Date.now();
      if (data.offline || replay) layers.log.reset();
      else if (!frozen && !partial && !data.holding) layers.log.observe(board,timeAt);
      const off=!!replay;
      $('color').inert=!!sealed;
      if (colorDirty || fresh || update || wasSealed || layers.mode==='recent' || layers.mode==='age') {
        const difference=layers.refresh(board,timeAt,getLang(),off);
        if (colorDirty || difference || wasSealed && !sealed) moved=true;
      }
      layers.spark(board,timeAt,off || partial || data.offline);
      colorDirty=false;
    }
    if (fresh || update || now > nextTick || (replay && replayed !== (replay.displayCount ?? replay.n))) {
      labels(data,!!sealed && now-sealed < nextLabel);
      nextTick = now+950;
    }
    if (!board) return;
    if (pointer && now-pointer.at >= 500) pointer=null;
    if (defer && !resized && !fresh && !update && !moved && !replay && !frozen &&
        !tracking && !hovered && !pointer && !manual && wasBuilding===(buildAt!=null) && wasSealed===!!sealed) return;
    if (resized || fresh || update || moved || (!data.paused && active) || scene.replay?.p !== replayP) {
      replayP = scene.replay?.p;
      active = draw(now,motion,replaySecs);
      if (fresh || update || wasBuilding !== (buildAt != null) || wasSealed !== !!sealed || manual !== rebuild.classList.contains('running')) rebuildState(motion);
      moved = false;
    } else if (motion && !data.paused && (queue.size || faces.length) && !scene.replay) {
      // Reservar la frecuencia completa para los vuelos y la interacción.
      if (!tracking && !hovered && stamp-riverAt < 32) return;
      riverAt = stamp;
      if (faces.length) polish(now);
      hits.length = queueStart;
      c.clearRect(Math.floor(flow.x*dpi)-2, Math.floor(flow.y*dpi)-2,
        Math.ceil(flow.w*dpi)+4, Math.ceil(flow.h*dpi)+4);
      river(now,true,1,{queue,prevQueue,flights,poolPositions});
    } else return;
    if (tracking) magnify(motion);
  }

  function coords(ev) {
    const r = cv.getBoundingClientRect();
    return { x:(ev.clientX-r.left)*cv.clientWidth/r.width, y:(ev.clientY-r.top)*cv.clientHeight/r.height };
  }
  function hit(ev, {x,y}=coords(ev)) {
    return hits.findLast(p => x >= p.x && x < p.x+p.s && y >= p.y && y < p.y+p.s);
  }
  function clear() {
    hovered = key = null; moved = true; hide(); cv.style.cursor = '';
  }
  // Una pieza puede haberse desplazado cuando el navegador emite el clic.
  cv.onpointerdown = ev => {
    pressed = null;
    if (!ev.isPrimary || ev.button !== 0) return;
    const p = hit(ev);
    pressed = { id:p?.e.id, x:ev.clientX, y:ev.clientY };
    if (!p || ev.pointerType !== 'touch' || scene.replay) return;
    // Un recorte del fotograma al apoyar el dedo. No retener toda la escena en la ficha.
    const near = hits.filter(q => q !== p && q.x < p.x+p.s+24 && q.y < p.y+p.s+24 &&
      q.x+q.s > p.x-24 && q.y+q.s > p.y-24);
    pressed.near = [p,...near].map(({x,y,s,e}) => ({x,y,s,id:e.id,col:e.col,
      vsize:e.vsize,rate:e.rate,unknown:e.unknown,coinbase:e.coinbase}));
  };
  cv.onpointercancel = () => { pressed = null; };
  cv.onpointermove = ev => {
    if (tracking) return;
    const pos = coords(ev);
    if (target && !frozen && !sealed && !scene.replay && !scene.eco && !reduce.matches) {
      const {x,y} = pos;
      if (x >= target.x && x < target.x+target.w && y >= target.y && y < target.y+target.w &&
          (!pointer || clock-pointer.at > 140 && Math.hypot(x-pointer.x,y-pointer.y)>32)) {
        pointer = {x,y,at:clock}; moved = true;
      }
    }
    if (ev.pointerType !== 'mouse') return;
    const p = hit(ev,pos);
    if (!p) return clear();
    moved = true; hovered = p.e; cv.style.cursor = 'pointer';
    tip(p.e,ev.clientX,ev.clientY);
  };
  cv.onpointerleave = cv.onblur = clear;
  cv.onclick = ev => {
    const start = pressed;
    pressed = null;
    if (start ? Math.hypot(start.x-ev.clientX,start.y-ev.clientY) > 10 : ev.pointerType === 'touch') return;
    clear(); release();
    const id = start ? start.id : hit(ev)?.e.id;
    if (id) open(id,start?.near);
  };
  cv.onkeydown = ev => {
    if (ev.key === 'Escape') return clear();
    if (ev.key === 'Enter' && key) { open(key); return; }
    if (!ev.key.startsWith('Arrow') || !hits.length) return;
    ev.preventDefault(); ev.stopPropagation();
    const dir = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : -1;
    const i = hits.findIndex(p => p.e.id === key);
    const focus = hits[(i+dir+hits.length)%hits.length];
    key = focus.e.id; moved = true;
    const r = cv.getBoundingClientRect(), k = r.width/cv.clientWidth;
    tip(focus.e,r.left+k*focus.x,r.top+k*focus.y);
  };
  function position(e) {
    const p = hits.find(h => h.e === e);
    return p && { x:p.x+p.s/2 + cv.parentNode.offsetLeft, y:p.y+p.s/2, s:p.s };
  }
  return { frame, pause, position, canFollow, follow, release,
    // Lectura síncrona. El aula toma copias y nunca retiene entidades de Scene.
    classroom() {
      if (!board || manual || sealed || scene.replay || last !== scene.block) return null;
      return { board, waiting, partial };
    },
    candidates() { return !sealed && !scene.replay && board ? board.tiles.values() : null; },
    idle() { if (hovered && !key) clear(); },
    pan(e) {
      const t = block?.tiles.get(e?.id);
      return t ? (t.x + (block.edge-block.cols+t.s)/2)/block.edge : .5;
    },
    // Barra y cifras usan el mismo avance, incluso si la escena dibuja a 30 Hz.
    syncReplay() { if (block && last === scene.block) metrics(state(),false); },
    replay() {
      if (reduce.matches || scene.eco) return null;
      const data = moments.latest?.id === scene.block.meta?.id ? moments.latest : null;
      const timeline = moments.timeline;
      return data || timeline ? {data,stream,timeline} : null;
    },
    interrupt() { moments.interrupt(); layers.log.reset(); colorDirty=true; },
    activity:id=>layers.log.get(id),
    layerInfo:e=>layers.info(e),
    forget() { verdict=null; $('verdict').hidden=true; moments.reset(); layers.reset(); colorDirty=true; release(); },
    recolor() { colorDirty=true; if (cached?.block === block) cached = null; facts = null; moved = true; },
    reset() {
      driftExtra=0; driftSpeed=1; level=null; surgeAt=-Infinity;
      wipe?.cancel(); verdict=null; layers.reset(); colorDirty=true; moments.reset(); cv.inert = observing = false; status = '';
      faces.length = 0; recent.clear(); glow?.cancel(); lastGlow = -Infinity;
      release(); clear();
      dirty = true; board = last = before = facts = prevQueue = block = null;
      hits = []; waiting = []; cached = wall = pressed = null;
      sealed = 0; manual = false; buildAt = pointer = null;
      queue.clear(); flights.clear(); poolPositions.clear();
      stage.classList.remove('sealing');
    }
  };
}
