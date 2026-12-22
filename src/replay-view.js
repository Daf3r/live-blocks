import { replayPlan, shownAt } from './replay.js';
import { momentPlayer, timelinePlayer } from './moment-player.js';
import { difference } from './inspection.js';
import { nf, numStr, fix, fmtHM, isUtc } from './format.js';
import { T } from './i18n.js';

const pad = n => String(n).padStart(2,'0');
const duration = s => Math.floor(s/60)+':'+pad(Math.floor(s%60));
function cursor(timeline,p) {
  const time = new Date(timeline.stamp(p));
  const when = fmtHM(time)+':'+pad(time.getSeconds())+(isUtc() ? ' UTC' : '');
  const reading = duration(timeline.seconds*p)+' / '+duration(timeline.seconds)+' · '+when;
  return timeline.key(p)<0 ? T`Sin datos · ${reading}` : T`Cronología · ${reading}`;
}

// Las marcas no capturan gestos ni cambian el paso del control nativo.
function track(timeline,bar,el) {
  const line = el('div','rp-track'), marks = el('div','rp-marks');
  marks.setAttribute('aria-hidden','true');
  function mark(kind,start,end=start) {
    const pos = at => 100*(at-timeline.first)/(timeline.last-timeline.first);
    const tick = el('i',kind);
    tick.style.left = pos(start)+'%';
    if (end>start) tick.style.width = (pos(end)-pos(start))+'%';
    marks.append(tick);
  }
  for (const [a,b] of timeline.gaps) mark('gap',a,b);
  for (const f of timeline.events) if (f.mined && f.at>timeline.first) mark('mined',f.at);
  bar.before(line); line.append(bar,marks);
  bar.max = String(Math.ceil(timeline.seconds*10));
  return () => { line.replaceWith(bar); bar.max = '1000'; };
}

// La repetición observada comparte la barra con la reconstrucción por hora o
// tarifa. Solo esta última filtra las piezas del bloque por orden de entrada.
export function openReplay({scene,live,clip,host,reduce,note,el,ready,landed,sceneScale}) {
  const $ = id => document.getElementById(id);
  const block = scene.block;
  let timeline = clip?.timeline && timelinePlayer(clip.timeline,clip.stream);
  clip = clip?.data ? momentPlayer(clip.data,clip.stream) : null;
  const missing = block.ents.some(e => e.unknown) || !block.ents.slice(1).some(e => e.vsize > 0);
  if (missing && !timeline) {
    note(T`Este servidor no da el detalle del bloque: no hay qué repetir.`); return;
  }
  const plan = replayPlan(block.ents);
  if (!plan || !scene.startReplay(plan, shownAt)) { note(T`Espera a que el bloque termine de llegar.`); return; }
  ready();
  const rp = { plan, speed:1, p:0, playing:!reduce.matches, last:0 };
  const rpBox = $('rp'), rpBar = $('rp-bar'), rpPlay = $('rp-play'), speed = $('rp-speed');
  const chapters = $('rp-chapters');
  let instant = !!clip, ticket, switchBack, compare, browse, untrack, back, forward;
  let browsing = false;
  let delta = live && difference(block.meta?.candidate, block.ents.map(e=>e.id), host);

  function rpSync(force = true) {
    if (instant) scene.replay.p = rp.p;
    else {
      const before = scene.replay.n;
      scene.setReplay(rp.p);
      if (!force && scene.replay.n > before && rp.p < 1) {
        const e = scene.replay.sorted[before];
        landed?.(e,scene.assembly?.pan(e),scene.replay.n-before);
      }
    }
    const {n,changes} = scene.replay, end = rp.p >= 1, now = performance.now();
    if (!force && !end && now - (rp.shownAt || 0) < 100) return;      // la barra y la cuenta, 10 veces por segundo: el cubo, cada fotograma
    rp.shownAt = now;
    if (!instant) {
      scene.replay.displayCount = n;
      scene.assembly?.syncReplay();
    }
    if (browsing) {
      back.disabled = rp.p <= 0;
      forward.disabled = end;
    }
    const txt = browsing ? cursor(timeline,rp.p)
      : instant ? T`Repetición instantánea · ${fix(rp.p * clip.seconds,1)} / ${fix(clip.seconds,1)} s`
      : changes ? T`${nf.format(changes.extra.length)} fuera de la plantilla · ${nf.format(changes.waiting.length)} sin incluir`
      : T`${nf.format(n)} / ${nf.format(plan.order.length)} txs · ${plan.compact ? T`por llegada · pausas breves` : plan.mode === 'time' ? T`×30, por hora de llegada` : T`orden por fee`}`;
    rpBar.value = String(Math.round(rp.p * rpBar.max)); rpBar.setAttribute('aria-valuetext', txt);
    $('rp-t').textContent = txt;
    const lbl = end ? T`Repetir desde el principio` : rp.playing ? T`Pausar la repetición` : rp.p ? T`Seguir la repetición` : T`Reproducir`;
    if (rpPlay.title !== lbl) { rpPlay.textContent = end ? '↻' : rp.playing ? '❚❚' : '▶'; rpPlay.title = lbl; rpPlay.setAttribute('aria-label', lbl); }
  }

  function tick(now) {
    const delta = Math.max(0,now-rp.last);
    const seconds = browsing ? timeline.seconds : instant ? clip.seconds : plan.secs;
    if (rp.last) rp.p = Math.min(1,rp.p + (browsing ? delta : Math.min(100,delta))*rp.speed/(1000*seconds));
    rp.last = now;
    if (rp.p >= 1) rp.playing = false;
    rpSync(false);
    if (rp.playing) ticket = requestAnimationFrame(tick);
  }
  function seek(p,play,changes = null) {
    cancelAnimationFrame(ticket);
    scene.replay.changes = changes;
    compare?.setAttribute('aria-pressed',String(!!changes));
    rp.p = p; rp.playing = play; rp.last = 0;
    rpSync();
    if (play) ticket = requestAnimationFrame(tick);
  }
  function button(label,action) {
    const b = el('button','',label);
    b.type = 'button'; b.onclick = action;
    chapters.append(b);
    return b;
  }
  function mode(observed,changes = null) {
    const focus = chapters.contains(document.activeElement);
    untrack?.(); untrack = null;
    if (browsing || observed === 'timeline') setSpeed(1);
    browsing = observed === 'timeline';
    instant = !!observed;
    scene.replay.moment = browsing ? timeline : observed ? clip : null;
    sceneScale?.();
    rpBox.classList.toggle('instant',instant);
    rpBox.classList.toggle('timeline',browsing);
    chapters.replaceChildren();
    switchBack = compare = browse = null;
    if (browsing) {
      untrack = track(timeline,rpBar,el);
      back = button('←',()=>seek(timeline.move(rp.p,-1),false));
      forward = button('→',()=>seek(timeline.move(rp.p,1),false));
      back.title = T`Cambio anterior`; forward.title = T`Siguiente cambio`;
      for (const b of [back,forward]) b.setAttribute('aria-label',b.title);
      if (timeline.complete) {
        button(T`Ver los últimos 10 minutos en 15 segundos`,()=>{ setSpeed(40); seek(0,true); });
      } else {
        button(timeline.gaps.length ? T`Hay intervalos sin datos` : T`Faltan datos para los 10 min`).disabled = true;
      }
      if (missing) button(T`Volver a lo vivo`,()=>scene.stopReplay());
      else button(clip ? T`Ver minado` : T`Ver armado`,()=>mode(!!clip));
    } else if (observed) {
      button(T`Inicio`,()=>seek(0,false));
      button(T`Minado`,()=>seek(Math.max(0,(clip.seal-clip.first-400)/(clip.last-clip.first)),false));
      button(T`Ver armado`,()=>mode(false));
    } else {
      const time = plan.mode === 'time';
      button(time ? T`Ya esperaban` : T`Tarifas altas`,()=>seek(time ? plan.head ?? .04 : .25,false));
      button(time ? T`Llegadas` : T`Tarifas medias`,()=>seek(.6,false));
      button(T`Completo`,()=>seek(1,false));
      if (clip) switchBack = button(T`Ver minado`,()=>mode(true));
    }
    if (!browsing && delta) {
      compare = button(T`Cambios`,()=>{
        if (instant) mode(false,delta);
        else seek(1,false,scene.replay.changes ? null : delta);
      });
      compare.title = T`Resaltar las transacciones minadas que no estaban en la plantilla`;
    }
    if (!browsing && live && (instant || !clip) && !scene.eco && !reduce.matches) {
      browse = button(T`Cronología`,()=>{
        if (!timeline) note(T`No vimos cómo se armó este bloque. Deja la vista En vivo abierta y vuelve a intentarlo con el siguiente.`);
        else if (!scene.eco && !reduce.matches) mode('timeline');
      });
      browse.className = 'rp-browse';
      browse.title = timeline ? T`Ver cómo se armó, paso a paso` : T`Sin datos`;
    }
    seek(changes ? 1 : 0,!browsing && !changes && !reduce.matches && !scene.eco,changes);
    if (focus) (changes ? compare : rpPlay).focus({preventScroll:true});
  }
  function setSpeed(value) {
    rp.speed = value;
    speed.textContent = numStr(value) + '×';
  }
  setSpeed(1);
  speed.onclick = () => {
    const speeds = browsing ? [1,2,5,10,20,40,.5] : [1,2,.25,.5];
    setSpeed(speeds[(speeds.indexOf(rp.speed)+1)%speeds.length]);
  };
  rpPlay.onclick = () => seek(rp.p >= 1 ? 0 : rp.p,!rp.playing);
  rpBar.oninput = () => seek(rpBar.value/rpBar.max,false);
  rpBox.onkeydown = ev => {
    if (ev.metaKey || ev.altKey || ev.ctrlKey) return;
    if (ev.key === 'p' || ev.key === ' ' && ev.target === rpBar) {
      ev.stopPropagation(); ev.preventDefault(); rpPlay.click();
    } else if (browsing && ev.target !== rpBar && ['ArrowLeft','ArrowRight'].includes(ev.key)) {
      ev.stopPropagation(); ev.preventDefault();
      seek(timeline.move(rp.p,ev.key === 'ArrowLeft' ? -1 : 1),false);
    }
  };
  function hidden() { if (document.hidden && browsing && rp.playing) seek(rp.p,false); }
  document.addEventListener('visibilitychange',hidden);
  $('rp-x').onclick = () => scene.stopReplay();

  function placeReplay() {
    if (live) {
      rpBox.hidden = false;
      rpBox.classList.remove('wide');
      rpBox.style.left = rpBox.style.width = rpBox.style.top = '';
      rpSync(); return;
    }
    const B = scene.box, wide = B.w >= 260 && !scene.vertical && !scene.rail;
    rpBox.classList.toggle('wide', wide);
    rpBox.style.left = (wide ? B.x + 8 : 12) + 'px'; rpBox.style.width = wide ? B.w - 16 + 'px' : 'calc(100% - 24px)';
    rpBox.style.top = (wide ? (scene.H - (B.y + B.h + scene.depth) >= 56 ? B.y + B.h + scene.depth + 8 : B.y + B.h - 46) : scene.poolRect.y + 4) + 'px';   // bajo el cubo si hay sitio; si no, sobre su última fila
    rpBox.hidden = false; rpPlay.title = '';
    rpSync();
    if (wide) {                                         // con la altura real (el texto puede ir en otra fila): bajo el cubo si cabe; si no, sobre su última fila
      const hh = rpBox.offsetHeight, below = B.y + B.h + 6;
      if (scene.H - below >= hh + 4) rpBox.style.top = below + 'px';
      else {
        // En ventanas bajas la barra va en el mempool para no tapar los cuadrados de la repetición.
        const P = scene.poolRect, w = Math.min(P.w, 390);
        rpBox.style.left = P.x + (P.w - w) / 2 + 'px';
        rpBox.style.width = w + 'px';
        rpBox.style.top = Math.max(8, P.y + P.h - rpBox.offsetHeight) + 'px';
      }
    } else if (scene.rail) {
      const P = scene.poolRect;
      rpBox.style.left = P.x + 'px'; rpBox.style.width = P.w + 'px';
      rpBox.style.top = Math.max(6, P.y + P.h - rpBox.offsetHeight) + 'px';
    } else if (scene.vertical && B.x >= 278) {                          // móvil: junto al cubo (columna del autor y las cifras), no encima del mempool
      rpBox.style.left = '12px'; rpBox.style.width = B.x - 24 + 'px';
      rpBox.style.top = Math.max(scene.poolRect.y + scene.poolRect.h + 4, B.y + B.h + scene.depth - rpBox.offsetHeight) + 'px';
    } else if (scene.vertical) {
      rpBox.style.top = Math.max(2, scene.poolRect.y + scene.poolRect.h - rpBox.offsetHeight) + 'px';
    }
  }

  mode(missing ? 'timeline' : instant);
  scene.W = -1; scene.resize();
  placeReplay();
  rpPlay.focus({preventScroll:true});
  if (!live && plan.mode === 'fee') note(T`Este servidor no da horas de llegada fiables: orden por fee.`);
  return {
    plan, place:placeReplay,
    resetSource() {
      if (instant) { scene.stopReplay(); return; }
      clip = timeline = delta = null;
      browse?.remove(); browse = null;
      compare?.remove(); switchBack?.remove();
      compare = switchBack = null;
      if (scene.replay.changes) seek(1,false);
    },
    close() {
      cancelAnimationFrame(ticket);
      const had = rpBox.contains(document.activeElement);
      rpBox.hidden = true;
      rpBox.classList.remove('instant','timeline');
      untrack?.();
      rpBox.onkeydown = null;
      document.removeEventListener('visibilitychange',hidden);
      chapters.replaceChildren();
      speed.onclick = rpPlay.onclick = rpBar.oninput = $('rp-x').onclick = null;
      if (!scene.vertical && !scene.rail) { scene.W = -1; scene.resize(); }
      if (had) $(live ? 'a-replay' : 'blk-rep').focus({preventScroll:true});
    }
  };
}
