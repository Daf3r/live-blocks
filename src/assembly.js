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
    if (fit) points.set(e.id,{ x,y,s,e });
  }
  return points;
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
  let tracking = null;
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
    dirty = false;
  }

  function refresh(now, data, motion) {
    const next = [], waiting = [];
    for (const e of scene.pool.values()) {
      if (e.dead || e.gone || e.ghost || e.where !== 'pool') continue;
      if (e.band && (!data.ids || data.ids.has(e.id))) next.push(e);
      else waiting.push(e);
    }
    const newBlock = last !== scene.block;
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
    if (newBlock && !sealed) before = null;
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

  function paint(e, p, alpha = 1, mark = false) {
    if (p.s < .5 || alpha <= 0) return;
    const x = Math.round(p.x*dpi), y = Math.round(p.y*dpi), gap = p.s*dpi > 3 ? Math.ceil(dpi*.55) : 0;
    const w = Math.max(1, Math.round((p.x+p.s)*dpi)-x-gap), h = Math.max(1, Math.round((p.y+p.s)*dpi)-y-gap);
    const muted = !matchesFilter(e, scene.band, scene.pick);
    c.globalAlpha = muted ? .16*alpha : alpha;
    c.fillStyle = e.unknown ? '#737684' : e.col;
    c.fillRect(x,y,w,h);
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

  const interpolate = (a,b,k) => ({ x:mix(a.x,b.x,k),y:mix(a.y,b.y,k),s:mix(a.s,b.s,k) });
  function draw(now, motion) {
    hits = [];
    c.clearRect(0,0,cv.width,cv.height);
    if (scene.replay) {
      stage.classList.remove('sealing');
      const { n, sorted, changes } = scene.replay;
      for (let i = 0; i < n; i++) {
        const e = sorted[i];
        const extra = changes && !e.coinbase && !last.meta.candidate.ids.has(e.id);
        paint(e, at(block.tiles.get(e.id),block,target),changes && !extra ? .16 : 1,extra);
      }
      c.globalAlpha = 1;
      return false;
    }
    const elapsed = now-sealed, seal = sealed && motion && elapsed < 2900;
    const transfer = seal ? ease((elapsed-1050)/1250) : 1;
    stage.classList.toggle('sealing',!!seal && elapsed < 2250);
    const settle = seal ? ease(elapsed/800) : 1;
    const entering = !before?.tiles.size;
    const a = motion ? seal ? ease((elapsed-1550)/1350) : ease((now-changed)/(entering ? 1250 : 775)) : 1;
    const r = { x:mix(target.x,cube.x,transfer), y:mix(target.y,cube.y,transfer), w:mix(target.w,cube.w,transfer) };
    for (const p of queue.values()) {
      const was = before?.tiles.get(p.e.id);
      const from = was && !seal ? at(was,before,target) : prevQueue?.get(p.e.id);
      const offset = motion ? Math.min(77,portrait ? flow.h : flow.w) : 0;
      const start = from || { x:p.x-(portrait ? 0 : offset), y:p.y-(portrait ? offset : 0), s:p.s };
      paint(p.e, interpolate(start,p,a), from ? 1 : a);
    }
    if (!seal && a < 1 && before) {
      for (const t of before.tiles.values()) if (!board.tiles.has(t.e.id) && !queue.has(t.e.id)) paint(t.e, at(t,before,target),1-a);
    }
    const moving = [];
    if (!seal || a > 0) for (const t of board.tiles.values()) {
      const end = at(t,board,target), old = before?.tiles.get(t.e.id);
      if (a === 1) paint(t.e,end);
      else if (seal || entering) {
        const f = clamp((a-.46*t.y/board.edge)/.54);
        paint(t.e, { x:end.x,y:end.y-(1-f)*end.s,s:end.s*f }, f);
      } else if (old) {
        paint(t.e,interpolate(at(old,before,target),end,a),1,old.rate !== t.rate);
      } else {
        const lane = (parseInt(t.e.id.slice(-4),16) || 0) / 65535;
        const from = prevQueue?.get(t.e.id) || { x:flow.x+flow.w*(portrait ? lane : 0), y:flow.y+flow.h*(portrait ? 0 : lane), s:Math.max(6,end.s) };
        const gate = { x:flow.x+flow.w*(portrait ? .5 : 1), y:flow.y+flow.h*(portrait ? 1 : .5),s:Math.max(7,end.s) };
        const p = interpolate(interpolate(from,gate,a),interpolate(gate,end,a),a);
        p.s += Math.sin(Math.PI*a)*6;
        moving.push([t.e,p]);
      }
    }
    for (const [e,p] of moving) paint(e,p,1,true);
    depth(r,seal ? ease((elapsed-690)/480) : 1);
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
      } else paint(t.e,p,settle);
    }
    c.globalAlpha = 1;
    if (!seal) sealed = 0;
    return seal || a < 1;
  }


  function pause(on) {
    const data = state();
    frozen = on ? { ...data, ids:data.ids && new Set(data.ids) } : null;
  }

  function frame(now) {
    const data = frozen || state();
    const motion = !reduce.matches && !scene.eco && !data.paused;
    const frozenFlight = sealed && motion && now-sealed < 2900;
    const fresh = dirty || last !== scene.block || (!frozenFlight && (projected !== !!data.ids || packAt !== scene.lastPack));
    const closing = !!sealed && motion && now-sealed < 1700;
    const next = [data.paused, data.height, data.delta, scene.band, scene.pick, scene.outline, scene.mark?.e, scene.ring?.e, scene.flight, motion, scene.block.ents[1]?.col, scene.replay, scene.replay?.changes, closing, getLang()];
    const update = !status || next.some((v,i) => v !== status[i]);
    if (update) facts = null;
    status = next;
    if (fresh) refresh(now,data,motion);
    if (fresh || update || now > nextTick || (scene.replay && replayed !== scene.replay.n && (now > nextTick-860 || Math.abs(replayed-scene.replay.n)>99))) {
      labels(data,!!sealed && motion && now-sealed < 1700);
      nextTick = now+950;
    }
    if (board && (fresh || update || moved || active || scene.replay?.n !== replayN)) {
      replayN = scene.replay?.n;
      active = draw(now,motion);
      if (tracking) magnify();
      moved = false;
    }
  }

  function hit(ev) {
    const r = cv.getBoundingClientRect();
    const x = (ev.clientX-r.left)*cv.clientWidth/r.width, y = (ev.clientY-r.top)*cv.clientHeight/r.height;
    return hits.findLast(p => x >= p.x && x < p.x+p.s && y >= p.y && y < p.y+p.s);
  }
  function clear() {
    hovered = key = null; moved = true; hide(); cv.style.cursor = '';
  }
  cv.onpointermove = ev => {
    if (ev.pointerType !== 'mouse' || tracking) return;
    const p = hit(ev);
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
    hits = []; sealed = 0; queue.clear(); stage.classList.remove('sealing');
  } };
}
