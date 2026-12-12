// Vista en vivo. Los datos y el reloj son los de Scene. Nunca se inventan transacciones
// a partir de los percentiles de un bloque o del tamaño agregado del mempool.
import { pack, cellsFor } from './pack.js';
import { nf, fix, ago, fmtRate } from './format.js';
import { T, getLang } from './i18n.js';
import { matchesFilter } from './inspection.js';

const clamp = x => Math.min(1, Math.max(0, x));
const ease = x => (x = clamp(x), x * x * (3 - 2 * x));
const mix = (a, b, t) => a + (b - a) * t;
const side = e => cellsFor(e.vsize || 140);
const size = e => e.vsize || 0;
const fund = 1e6;
const buildMs = 2220;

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
  for (let i = list.length-1; i >= 0 && points.size < 110 && i >= list.length-300; i--) {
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
      speed:(.58+v*.47)*(portrait ? .88 : 1) / 1000 });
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

// El frente se apoya en la pared opuesta a la cola. Cada pieza viaja una sola
// vez y termina en las coordenadas exactas del mosaico.
function cascade(t,m,r,p,age,vertical) {
  const along = (vertical ? t.y : t.x)/m.edge, across = (vertical ? t.x : t.y)/m.edge;
  const delay = 1280*(1-along) + 115*Math.sin(across*8) + 200*phase(t.e.id);
  const k = clamp((age-delay)/620);
  if (k === 0) return null;
  const d = 1-k, f = d*d*(1+2*k), s = p.s*(.35+.65*k);
  const h = (.5+(across-.5)*.45)*r.w;
  return { x:mix(p.x,r.x+(vertical?h:-.12*r.w),f), y:mix(p.y,r.y+(vertical?-10:h),f), s, k };
}

export function createAssembly(scene, { state, box, reduce, open, tip, hide }) {
  const $ = id => document.getElementById('a-' + id);
  const stage = document.getElementById('assembly');
  const cv = document.getElementById('assembly-canvas'), c = cv.getContext('2d');
  const text = (key, value) => { if ($(key).textContent !== value) $(key).textContent = value; };
  let board, block, last, projected, flow, target, cube, portrait, dpi, dirty = true;
  let partial, replayed, replayN, facts, prior, frozen;
  let packAt, changed = 0, sealed = 0, nextTick = 0, status = '', key, hovered;
  let queue = new Map(), before, prevQueue, hits = [], active, moved;
  let tracking = null, buildAt = null, clock = 0, queueStart = 0, pointer;
  const flights = new Map(), poolPositions = new Map();
  const rebuild = $('rebuild');
  let manual = false;
  function buildAge(now) {
    if (buildAt == null) return null;
    const dt = now-buildAt;
    if (!manual) return dt;
    return dt < 0 ? buildMs*ease(-dt/900) : dt/1.65;
  }
  rebuild.onclick = () => {
    if (frozen || scene.replay || scene.eco || reduce.matches || !board?.tiles.size || sealed) return;
    clear(); release(); flights.clear(); pointer = null;
    // Retrocede desde la plantilla visible. El segundo toque salta al presente.
    manual = !manual;
    buildAt = manual ? clock+900 : null;
    moved = true;
  };
  function rebuildState(motion) {
    rebuild.hidden = !motion;
    rebuild.disabled = !!(frozen || !board.tiles.size || sealed || (!manual && buildAt != null));
    rebuild.classList.toggle('running',manual);
    const title = manual ? T`Mostrar el candidato completo` : T`Volver a armar el candidato`;
    rebuild.title = title; rebuild.setAttribute('aria-label',title);
  }
  const lens = $('lens'), glass = lens.querySelector('canvas');
  function release() {
    const was = !!tracking;
    tracking = null; lens.hidden = true;
    return was;
  }
  function follow(id) {
    if (!hits.some(p => p.e.id === id)) return false;
    clear(); tracking = id; moved = true;
    return true;
  }
  // La lupa recorta el mismo fotograma, incluso durante el viaje al bloque minado.
  function magnify() {
    const p = hits.find(h => h.e.id === tracking);
    if (!p) { release(); return; }
    const inside = p.x >= target.x-1 && p.x <= target.x+target.w && p.y >= target.y-1 && p.y <= target.y+target.w;
    const w = Math.min(138, .32*cv.clientWidth, .38*cv.clientHeight, target.w*.56);
    const zoom = Math.max(1.25, Math.min(4, w*.56/p.s));
    const x = p.x+p.s/2, y = p.y+p.s/2, span = w/zoom, n = Math.round(w*dpi);
    if (glass.width !== n) { glass.width = glass.height = n; lens.style.width = w+'px'; }
    const left = inside ? target.x : 3, top = inside ? target.y : 3;
    const right = inside ? left+target.w : cv.clientWidth-3, bottom = inside ? top+target.w : cv.clientHeight-3;
    lens.style.left = Math.max(left,Math.min(right-w,x-w/2))+'px';
    lens.style.top = Math.max(top,Math.min(bottom-w,y-w/2))+'px';
    const g = glass.getContext('2d');
    g.clearRect(0,0,n,n);
    g.imageSmoothingEnabled = false;
    g.drawImage(cv,(x-span/2)*dpi,(y-span/2)*dpi,span*dpi,span*dpi,0,0,n,n);
    const size = Math.min(.76*n, p.s*zoom*dpi);
    g.lineWidth = 2*dpi; g.strokeStyle = '#fff';
    g.strokeRect((n-size)/2,(n-size)/2,size,size);
    lens.hidden = false;
  }
  lens.onclick = release;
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
    const next = [], waiting = [];
    for (const e of scene.pool.values()) {
      if (e.dead || e.gone || e.ghost || e.where !== 'pool') continue;
      if (e.band && (!data.ids || data.ids.has(e.id))) next.push(e);
      else waiting.push(e);
    }
    const newBlock = last !== scene.block, resized = dirty;
    if (newBlock) {
      if (motion && !scene.replay && last?.meta && scene.block.meta?.height === last.meta.height + 1 && board?.tiles.size) sealed = now;
      else sealed = 0;
      last = scene.block; block = mosaic(last.ents, sealed ? board : null);
    }
    if (dirty) { layout(); sealed = 0; }
    packAt = scene.lastPack;
    projected = !!data.ids;
    partial = !projected || next.length !== data.ids.size;
    before = board; prevQueue = queue;
    queue = stream(waiting, flow, portrait);
    board = mosaic(next, newBlock ? null : before);
    changed = now;
    plan(now,motion,resized);
    for (const id of poolPositions.keys()) if (!queue.has(id)) poolPositions.delete(id);
  }

  function plan(now, motion, resized) {
    if (!motion || resized || sealed || scene.replay || !board.tiles.size) {
      flights.clear(); poolPositions.clear(); pointer = null; buildAt = null; manual = false;
    }
    if (!motion || scene.replay || !board.tiles.size) return;
    if (!before?.tiles.size || sealed) buildAt = now + (sealed ? 1550 : 0);
    if (manual || buildAt != null && buildAge(now) < buildMs) return;
    for (const [id,f] of flights) {
      if (f.back ? !queue.has(id) : !board.tiles.has(id)) flights.delete(id);
    }
    let n = 0;
    function launch(e,from,back) {
      const u = phase(e.id), size = Math.min(26,Math.max(7,side(e)*2));
      const gate = portrait
        ? { x:flow.x+flow.w*(.22+.56*u), y:flow.y+flow.h }
        : { x:flow.x+flow.w, y:flow.y+flow.h*(.15+.7*u) };
      if (!from) from = { x:flow.x+flow.w*(portrait?u:0), y:flow.y+flow.h*(portrait?0:u), s:size };
      const wait = Math.min(460,60*n++);
      flights.set(e.id,{ e,from,gate,back,start:now+wait,ms:800+u*270 });
    }
    for (const {e} of board.tiles.values()) {
      if (before.tiles.has(e.id)) continue;
      if (n < 72) launch(e,poolPositions.get(e.id),false);
    }
    for (const {e} of queue.values()) {
      const prev = before.tiles.get(e.id);
      if (prev && n < 96) launch(e,at(prev,before,target),true);
    }
  }

  function metrics(data,closing) {
    const R = scene.replay;
    const view = closing || R ? block : board;
    const sample = view === board && partial;
    const est = sample && !view.tiles.size && data.estimate;
    const count = R?.n ?? view.tiles.size;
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
    text('rate', fmtRate(est ? est.feeRange?.[0] : min) + ' sat/vB');
    text('pct', ready && v != null ? fix(Math.min(100,100*v/fund),1)+' %' : '— %');
    $('fill').value = v || 0;
    $('empty').hidden = !!count || !!R || closing;
    if (!count) text('empty', !sample ? T`Sin transacciones` : T`Esperando transacciones…`);
  }

  function labels(data, closing) {
    const m = last?.meta, height = m?.height ?? data.height;
    metrics(data,closing);
    text('height', height == null ? '#—' : '#' + nf.format(height + (closing || scene.replay ? 0 : 1)));
    text('count', data.count == null ? '—' : nf.format(data.count));
    $('count').classList.toggle('many', data.count >= 1e6);
    text('last', m ? '#' + nf.format(m.height) : '#—');
    text('miner', m?.extras?.pool?.name || '—');
    text('ago', m?.timestamp ? ago(m.timestamp) : '—');
    text('in', data.delta ? '+' + nf.format(data.delta.in) : '—');
    const out = data.delta && data.delta.out + data.delta.gone;
    text('out', data.delta ? '−' + nf.format(out) : '—');
    text('arrivals', data.delta?.in === 1 ? T`entró` : T`entraron`);
    text('departures', out === 1 ? T`salió` : T`salieron`);
    const btn = $('pause'), title = data.paused ? T`Volver a lo vivo` : T`Pausar la escena`;
    btn.setAttribute('aria-pressed', String(data.paused)); btn.title = title; btn.setAttribute('aria-label',title);
    btn.disabled = !data.height;
    $('report').disabled = !m || closing;
    $('replay').disabled = !m || closing || !!scene.flight || last.ents.length < 2;
  }

  function paint(e, p, alpha = 1, mark = false, light = 0) {
    if (p.s < .5 || alpha <= 0) return;
    const x = Math.round(p.x*dpi), y = Math.round(p.y*dpi), gap = p.s*dpi > 3 ? Math.ceil(dpi*.55) : 0;
    const w = Math.max(1, Math.round((p.x+p.s)*dpi)-x-gap), h = Math.max(1, Math.round((p.y+p.s)*dpi)-y-gap);
    const muted = !matchesFilter(e, scene.band, scene.pick);
    c.globalAlpha = muted ? .16*alpha : alpha;
    c.fillStyle = e.unknown ? '#737684' : e.col;
    c.fillRect(x,y,w,h);
    if (light > .01 && !muted) {
      c.globalAlpha = alpha*.55*light; c.fillStyle = '#fff';
      c.fillRect(x,y,w,h); c.globalAlpha = alpha;
    }
    if (mark || e === hovered || e === scene.mark?.e || e === scene.ring?.e || key === e.id || scene.outline && !muted) {
      c.strokeStyle = '#fff'; c.lineWidth = 1.5*dpi;
      c.strokeRect(x,y,w,h);
    }
    if (alpha > .65 || tracking === e.id) hits.push({ x:p.x,y:p.y,s:p.s,e });
  }

  function depth(r, k) {
    if (!k || !block.tiles.size) return;
    const {x,y,w} = r, d = .06*w*k;
    c.save(); c.scale(dpi,dpi); c.globalAlpha = 1;
    c.fillStyle = last.ents[Math.floor(last.ents.length*.03)]?.col || '#555';
    c.beginPath(); c.moveTo(x,y); c.lineTo(x+d,y-d); c.lineTo(x+w+d,y-d); c.lineTo(x+w,y); c.fill();
    c.fillStyle = '#0004'; c.fill();
    c.fillStyle = last.ents.at(-1)?.col || '#555';
    c.beginPath(); c.moveTo(x+w,y); c.lineTo(x+w+d,y-d); c.lineTo(x+w+d,y+w-d); c.lineTo(x+w,y+w); c.fill();
    c.fillStyle = '#0006'; c.fill();
    c.restore();
  }

  // Las estelas son trazos continuos, sin cuadrados extra ni zonas de interacción.
  function line(a,b,w,color,alpha) {
    c.globalAlpha = alpha; c.strokeStyle = color; c.lineWidth = w*dpi;
    c.beginPath();
    c.moveTo((a.x+a.s/2)*dpi,(a.y+a.s/2)*dpi);
    c.lineTo((b.x+b.s/2)*dpi,(b.y+b.s/2)*dpi);
    c.stroke();
  }
  function river(now,motion,progress) {
    queueStart = hits.length;
    for (const p of queue.values()) {
      const e = p.e, id = e.id;
      const locked = (hovered === e || key === id) && poolPositions.get(id);
      const pos = motion ? locked || drift(p,flow,now) : p;
      poolPositions.set(id,pos);
      if (flights.has(id)) continue;
      const alpha = motion ? .7+.3*(pos.front ?? 1) : 1;
      if (motion && !locked && pos.front > .55 && pos.s >= 6 && matchesFilter(e,scene.band,scene.pick)) {
        const tail = drift(p,flow,now-130);
        line(tail,pos,Math.max(1,pos.s*.45),e.col,.18*pos.front);
        line(tail,pos,1,e.col,.55*pos.front);
      }
      paint(e,pos,prevQueue?.has(id) ? alpha : alpha*progress);
    }
    c.globalAlpha = 1;
  }

  function fly(now) {
    for (const [id,f] of flights) {
      const t = (now-f.start)/f.ms;
      const end = f.back ? poolPositions.get(id) : at(board.tiles.get(id),board,target);
      if ((t >= 1 && f.back) || t > 1.75) {
        flights.delete(id); paint(f.e,end); continue;
      }
      const shown = matchesFilter(f.e,scene.band,scene.pick);
      const p = pathAt(f.from,end,f.gate,t);
      if (shown && t > 0 && t < 1) {
        // La estela sigue la curva y se acorta al frenar la pieza.
        let b = p;
        for (let j=1;j<=10;j++) {
          const a = pathAt(f.from,end,f.gate,t-j*.018);
          const k = 1-j/11;
          line(a,b,p.s*.58*k,'#110c22',.48*k);
          line(a,b,p.s*.4*k,f.e.col,.9*k);
          line(a,b,1.35,'#fff',.85*k);
          b = a;
        }
      }
      if (shown && t > 0) {
        const k = clamp((t-1)/.65);
        c.globalAlpha = .9*(1-k); c.lineWidth = 1.8*dpi; c.strokeStyle = '#15101e';
        c.strokeRect((p.x-1)*dpi,(p.y-1)*dpi,(p.s+1)*dpi,(p.s+1)*dpi);
        if (t >= 1) {
          const d = 3+ease(k)*Math.min(34,target.w*.06);
          c.strokeStyle = '#fff'; c.globalAlpha = .8*(1-k)**2;
          c.strokeRect((p.x-d)*dpi,(p.y-d)*dpi,(p.s+d*2)*dpi,(p.s+d*2)*dpi);
        }
      }
      paint(f.e,p,1,shown && t >= 0 && t < 1.5);
    }
    c.globalAlpha = 1;
  }

  // La onda solo deforma las piezas cercanas a una llegada o al puntero.
  // La posición de cada pieza en la plantilla queda intacta.
  function impulses(now) {
    const out = [];
    if (pointer && now-pointer.at < 500) out.push({...pointer,k:(now-pointer.at)/500});
    for (const [id,f] of flights) {
      const k = (now-f.start-f.ms)/600;
      if (f.back || k < 0 || k >= 1 || !matchesFilter(f.e,scene.band,scene.pick)) continue;
      const p = at(board.tiles.get(id),board,target);
      out.push({ x:p.x+p.s/2,y:p.y+p.s/2,k });
      if (out.length >= 4) break;
    }
    return out;
  }
  function ripple(p,waves) {
    const radius = Math.min(130,target.w*.23);
    let light = 0;
    for (const w of waves) {
      const x = p.x+p.s/2-w.x, y = p.y+p.s/2-w.y;
      if (Math.abs(x)>radius || Math.abs(y)>radius) continue;
      const d = Math.sqrt(x*x+y*y);
      if (d < 1 || d >= radius) continue;
      const amp = Math.max(0,1-Math.abs(w.k*1.3-d/radius-.08)*4.5)*(1-w.k);
      if (amp <= 0) continue;
      const shift = Math.min(4,p.s*.47)*amp/d;
      p.x += x*shift; p.y += y*shift;
      light = Math.max(amp,light);
    }
    return light;
  }

  const interpolate = (a,b,k) => ({ x:mix(a.x,b.x,k),y:mix(a.y,b.y,k),s:mix(a.s,b.s,k) });
  function draw(now, motion, replaySecs) {
    hits = [];
    c.clearRect(0,0,cv.width,cv.height);
    if (scene.replay) {
      stage.classList.remove('sealing');
      const { n, sorted, changes, p, at:times } = scene.replay;
      const playing = motion && replaySecs && !changes && p < 1;
      for (let i = 0; i < n; i++) {
        const e = sorted[i];
        const extra = changes && !e.coinbase && !last.meta.candidate.ids.has(e.id);
        const pos = at(block.tiles.get(e.id),block,target);
        const k = playing ? ease((p-times[i])*replaySecs/.36) : 1;
        if (k < 1) pos.y -= (1-k)*Math.min(pos.y-target.y, .17*target.w);
        paint(e,pos,changes && !extra ? .16 : .4+.6*k,extra,1-k);
      }
      c.globalAlpha = 1;
      return !!playing;
    }
    const elapsed = now-sealed, seal = sealed && motion && elapsed < 2900;
    const transfer = seal ? ease((elapsed-1050)/1250) : 1;
    stage.classList.toggle('sealing',!!seal && elapsed < 2250);
    const settle = seal ? ease(elapsed/800) : 1;
    if (!motion || buildAge(now) > buildMs) { buildAt = null; manual = false; }
    if (!motion) flights.clear();
    const age = buildAge(now);
    const a = motion ? ease((now-changed)/540) : 1;
    const lift = seal ? ease((elapsed-610)/480) : 1;
    const r = { x:mix(target.x,cube.x,transfer), y:mix(target.y+target.w*.06*lift,cube.y,transfer),
                w:mix(target.w*(1-.06*lift),cube.w,transfer) };
    const waves = motion && !seal && age == null ? impulses(now) : [];
    const flying = flights.size > 0;
    if (!seal && a < 1 && before && age == null) {
      for (const t of before.tiles.values()) if (!board.tiles.has(t.e.id) && !queue.has(t.e.id)) paint(t.e,at(t,before,target),1-a);
    }
    if (age == null || age >= 0) for (const t of board.tiles.values()) {
      if (flights.has(t.e.id)) continue;
      const end = at(t,board,target);
      if (age != null) {
        const p = cascade(t,board,target,end,age,portrait);
        if (p) paint(t.e,p,.15+.85*p.k);
      } else if (a === 1 || !before) paint(t.e,end,1,false,ripple(end,waves));
      else {
        const old = before.tiles.get(t.e.id);
        if (old) {
          const pos = interpolate(at(old,before,target),end,a);
          paint(t.e,pos,1,old.rate !== t.rate,ripple(pos,waves));
        }
        else paint(t.e,end,a);
      }
    }
    depth(r,lift);
    if (settle < 1) for (const t of before.tiles.values()) if (!block.tiles.has(t.e.id)) paint(t.e,at(t,before,target),1-settle);
    for (const t of block.tiles.values()) {
      const from = settle < 1 && before.tiles.get(t.e.id), p = at(t,block,r);
      if (from) {
        const origin = at(from,before,target);
        if (Math.hypot(p.x-origin.x,p.y-origin.y) > target.w*.08) {
          // Una reconciliación grande se funde. Miles de cruces a la vez ocultan las entradas.
          paint(from.e,origin,1-settle);
          paint(t.e,p,settle);
        } else paint(t.e,interpolate(origin,p,settle));
      } else {
        const band = seal ? Math.max(0,1-6*Math.abs((elapsed-800)/600 - (t.x+t.y)/(2*block.edge))) : 0;
        paint(t.e,p,settle,false,band);
      }
    }
    river(now,motion,a);
    fly(now);
    if (!seal) sealed = 0;
    return seal || a < 1 || age != null || flying || waves.length > 0;
  }

  function pause(on) {
    const data = state();
    frozen = on ? { ...data, ids:data.ids && new Set(data.ids), clock } : null;
  }

  function frame(now) {
    const live = state(), data = frozen || live;
    const replaySecs = live.replaySecs;
    if (frozen && !scene.replay) now = frozen.clock;
    clock = now;
    const motion = !reduce.matches && !scene.eco && !data.offline;
    const frozenFlight = sealed && motion && now-sealed < 2900;
    const fresh = dirty || last !== scene.block || (!frozenFlight && !frozen &&
      (projected !== !!data.ids || packAt !== scene.lastPack));
    const closing = !!sealed && motion && now-sealed < 1700;
    const next = [data.paused, data.height, data.delta, scene.band, scene.pick, scene.outline, scene.mark?.e, scene.ring?.e, scene.flight, motion, scene.block.ents[1]?.col, scene.replay, scene.replay?.changes, replaySecs, closing, getLang()];
    const update = !status || next.some((v,i) => v !== status[i]);
    if (update) facts = null;
    status = next;
    const wasBuilding = buildAt != null, wasSealed = !!sealed;
    if (fresh) refresh(now,data,motion);
    if (fresh || update || now > nextTick || (scene.replay && replayed !== scene.replay.n && (now > nextTick-860 || Math.abs(replayed-scene.replay.n)>99))) {
      labels(data,!!sealed && motion && now-sealed < 1700);
      nextTick = now+950;
    }
    if (!board) return;
    if (fresh || update || moved || (!data.paused && active) || scene.replay?.n !== replayN) {
      replayN = scene.replay?.n;
      active = draw(now,motion,replaySecs);
      if (fresh || update || wasBuilding !== (buildAt != null) || wasSealed !== !!sealed || manual !== rebuild.classList.contains('running')) rebuildState(motion);
      moved = false;
    } else if (motion && !data.paused && queue.size && !scene.replay) {
      // Entre actualizaciones solo se vuelve a pintar la cola.
      hits.length = queueStart;
      c.clearRect(Math.floor(flow.x*dpi)-2, Math.floor(flow.y*dpi)-2,
        Math.ceil(flow.w*dpi)+4, Math.ceil(flow.h*dpi)+4);
      river(now,true,1);
    } else return;
    if (tracking) magnify();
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
    const p = hit(ev); clear(); release();
    if (p) open(p.e.id);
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
  return { frame, pause, position, follow, release, reset() {
    release();
    clear(); dirty = true; board = last = before = facts = prevQueue = block = null;
    hits = []; sealed = 0; manual = false; buildAt = pointer = null; queue.clear(); flights.clear(); poolPositions.clear();
    stage.classList.remove('sealing');
  } };
}
