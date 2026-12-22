// Vista de transacción propia de live-blocks: un panel lateral (hoja inferior en móvil) que
// cuenta la tx con el mismo lenguaje que el resto de la página, sin imitar a ningún explorador:
//   · la tx es su cuadrado (color = lo que paga, tamaño = sus vbytes), como en el mempool;
//   · una línea de vida mempool → próximo bloque → cadena por la que avanza ese cuadrado;
//   · «por dentro»: entradas y salidas como dos mosaicos de cuadrados a escala de su valor
//     (misma escala a ambos lados: lo que entra ocupa lo mismo que lo que sale más la comisión).
// Los datos salen del servidor configurado (API esplora/mempool: /api/tx/:txid y opcionales).
// SEGURIDAD: todo lo que viene del servidor (direcciones, scripts, OP_RETURN) se inserta con
// textContent o atributos de texto; aquí no hay ni un innerHTML.
import { TXID } from './api.js';
import { tilePicker } from './neighbors.js';
import { plainTile } from './plain.js';
import { legendRate, feeCss, feePos, posFee, legendGradient } from './color.js';
import { swallow } from './tools.js';
import { cellsFor } from './pack.js';
import { analyze, beyondTargets, clueText, whatIf as pvWhatIf, weighText, doubtText } from './privacy.js';   // (whatIf a secas es el de la fee, más abajo)
import { confText } from './txtype.js';
import { nf, fix, fmtRate, fmtBTC, fmtUSD, ago, fmtDate, subsidy, pageUrl } from './format.js';
import { cpfpChild } from './calc.js';
import { nextStep, nextStepText } from './follow-calc.js';
import { T, N, tr } from './i18n.js';
const CHILD_VB = 140;      // una hija típica: una entrada y una salida SegWit

const MAX_IO = 17;                    // cuadrados por lado; el resto se agrupa en uno «+N» (18 = 3 filas de 6)
const SQ = 50;                        // lado en px del cuadrado de mayor valor
let pvMore = null;                     // privacy-more.js, una vez cargado («Análisis completo»)
const POLL_MS = 10000;                // una tx sin confirmar se vuelve a consultar cada 10 s

// ---------- utilidades de DOM (sin HTML en cadenas) ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
  return el;
}
// ---------- lectura de scripts ----------
const short = (a, n = 6, m = 4) => (a.length > n + m + 2 ? a.slice(0, n) + '…' + a.slice(-m) : a);
const fmtAmt = v => (v < 1e5 ? nf.format(v) + ' sats' : fmtBTC(v));
const fmtFull = v => fix(v / 1e8, 8) + ' ₿';
// ₿ con 4 cifras significativas (0,2047 · 0,014 · 1,78 · 0,0003186): misma unidad, sin ceros de relleno
const TYPES = { v0_p2wpkh: 'P2WPKH', v0_p2wsh: 'P2WSH', v1_p2tr: 'P2TR', p2pkh: 'P2PKH', p2sh: 'P2SH', p2pk: 'P2PK',
  op_return: 'OP_RETURN', multisig: 'MULTISIG', anchor: 'P2A', p2a: 'P2A', unknown: 'SCRIPT', nonstandard: N`NO ESTÁNDAR`, empty: N`VACÍO` };
const typeName = k => tr(TYPES[k]) || (k ? k.replace(/^v\d_/, '').toUpperCase().slice(0, 12) : 'SCRIPT');
const hexBytes = hex => new Uint8Array((hex.match(/../g) || []).map(b => parseInt(b, 16)));

// Dato de un OP_RETURN: el texto si es legible; si no, el hexadecimal.
function opReturn(asm) {
  const hex = asm.split(' ').filter(t => /^(?:[0-9a-f]{2})+$/.test(t)).join('');
  if (!hex) return { text: '', hex: '' };
  let text = '';
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(hexBytes(hex)); } catch { /* no es UTF-8 */ }
  const legible = text && [...text].filter(c => c >= ' ' && c !== '\x7f' && c !== '�').length >= text.length * 0.9;
  return { text: legible ? text.replace(/[\x00-\x1f\x7f]/g, ' ').trim() : '', hex };
}
// Mensaje del minero en la coinbase: los tramos de texto ASCII de su scriptsig.
function coinbaseText(hex) {
  const txt = String.fromCharCode(...hexBytes(hex)).match(/[\x20-\x7e]{4,}/g);
  return txt ? txt.join(' ').trim().slice(0, 120) : '';
}

export function createTxView({ src, scene, demo, server, locked, onRate, usd, proj, tip, viewing, findBlock, showBlock, onOpen, onClose, keyboard, shareUrl, watch, onImage, learn, bell }) {
  const $ = id => document.getElementById(id);
  // 🔔 junto a «Seguir»: el aviso con la app cerrada (Web Push) de esta tx. Se activa en su tarjeta,
  // aquí mismo (bell.card, pushcard.js), que sale sola al seguirla; este botón la trae a la vista.
  const bellBtn = document.createElement('button'); bellBtn.type = 'button'; bellBtn.id = 'txv-bell'; bellBtn.hidden = true; bellBtn.textContent = '🔔';
  bellBtn.setAttribute('aria-label', T`Aviso con la app cerrada`);
  const root = $('txv'), body = $('txv-body'), badge = $('txv-badge'), idEl = $('txv-id'), copyBtn = $('txv-copy'), ext = $('txv-ext'), live = $('txv-live'), watchBtn = $('txv-watch'), imgBtn = $('txv-img');
  const narrow = matchMedia('(max-width:760px)'), reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const stage = document.querySelector('main'), flow = document.getElementById('flow');
  let cur = null, seq = 0, opener = null, sideVotes = 0, hideTimer;

  // ---------- abrir / cerrar ----------
  // push: añade una entrada al historial del navegador (atrás vuelve a la tx anterior o cierra)
  function open(txid, { push = true, full = false, privacy = false, near } = {}) {
    txid = String(txid || '').toLowerCase();
    if (!(demo ? scene.find(txid, false) : TXID.test(txid))) return false;
    if (cur?.txid === txid && !cur.near && !near) {
      if (full || privacy) setPreview(false);
      root.focus({ preventScroll: true });
      if (privacy && !scene.discrete && !demo) { cur.jump = true; jumpToPrivacy(cur); }
      return true;
    }
    const was = !!cur;
    if (!was) opener = document.activeElement;
    onOpen?.(); onRate?.(null);
    stopPoll();
    root.classList.toggle('near',!!near);
    if (near) {
      // En una tableta puede quedar abierta otra ficha. Retiramos su enlace.
      if (was && !cur.near) url(null,'replaceState');
      // Solo Detalles abre una consulta. Elegir una vecina no publica su ID.
      cur = {txid,near:true,phase:'local'};
      setPreview(true);
      body.replaceChildren(tilePicker(h,near,demo,scene.discrete,id => {
        if (!cur?.near) return;
        cur.txid = id;
        mark(true); head();
        $('txv-lens').hidden = !scene.assembly?.canFollow(id);
        requestAnimationFrame(reframe);
      },id => plainTile(scene,id)));
      side(true);
      show(was);
      return true;
    }
    const reviewState = watch?.info?.(txid)?.review ? 'review' : null;
    cur = { txid, jump:privacy && !scene.discrete && !demo, seq: ++seq, run: 0, reviewState, phase: reviewState || 'loading', tx: null, cpfp: null, spends: null, boom: false };
    if (push && !scene.discrete) url(txid, 'pushState');
    $('txv-locate').hidden = !scene.blockIds.has(txid) || (!scene.discrete && watch?.has(txid));
    setPreview(!full && !privacy && !!scene.find(txid,false) && (sheet.matches || shortScreen.matches));
    cur.from = mark(true);                          // su cuadrado en la escena, si está a la vista
    $('txv-lens').hidden = !scene.assembly?.canFollow(txid);
    side(true);
    head();
    render();
    show(was);
    if (!reviewState) load();
    return true;
  }

  function close({ history = true, restore = true } = {}) {
    if (!cur) return;
    if (cur.near) history = false;
    stopPoll();
    cur = null;
    stage.style.removeProperty('--lift');
    cover();
    scene.focus(null);
    if (history) url(null, 'replaceState');
    root.classList.remove('in');
    const done = () => { root.hidden = true; root.classList.remove('out'); };
    clearTimeout(hideTimer);
    if (reduce.matches) done(); else { root.classList.add('out'); hideTimer = setTimeout(done, 240); }
    onClose?.(); onRate?.(null);
    // El foco vuelve a quien abrió la vista solo si se va con el teclado. Con ratón o dedo (X,
    // tirador, clic fuera) no: en un móvil, enfocar por script el lienzo deja una tx «seleccionada»
    // y enfocar el buscador abre el teclado.
    if (restore && keyboard?.() && opener?.isConnected) opener.focus({ preventScroll: true });
    else if (root.contains(document.activeElement)) document.activeElement.blur();
    opener = null;
  }

  function url(txid, method) {
    const q = new URLSearchParams(location.search);
    if (txid) q.set('tx', txid); else q.delete('tx');
    try { window.history[method](null, '', pageUrl(q)); } catch { /* p. ej. file:// */ }
  }

  function show(was) {
    clearTimeout(hideTimer);
    root.hidden = false;
    root.classList.remove('out', 'in');
    body.scrollTop = 0;
    const to = cur.from && body.querySelector('.tx-sq')?.getBoundingClientRect();   // medido en su sitio final
    if (!was && !reduce.matches) { void root.offsetWidth; root.classList.add('in'); }
    if (to && !reduce.matches) fly(cur, to);
    root.focus({ preventScroll: true });
  }

  // El cuadrado de la tx salta de la escena al panel: es el mismo cuadrado, visto de cerca.
  function fly(c, to) {
    const z = +document.documentElement.style.zoom || 1;       // con zoom de página (modo pantalla) las medidas llegan en px de pantalla
    const e = c.from, cv = scene.cv.getBoundingClientRect();
    const p = scene.assembly?.position(e) || e, s0 = Math.max(6, p.s);
    to = { left: to.left / z, top: to.top / z, width: to.width / z, height: to.height / z };
    const x0 = cv.left / z + p.x - s0 / 2, y0 = cv.top / z + p.y - s0 / 2;
    const g = h('i', { class: 'tx-ghost', 'aria-hidden': 'true' });
    g.style.left = x0 + 'px'; g.style.top = y0 + 'px'; g.style.width = g.style.height = s0 + 'px'; g.style.setProperty('--c', e.col);
    document.body.append(g);
    const dx = to.left - x0, dy = to.top - y0, lift = Math.min(90, 30 + Math.hypot(dx, dy) * 0.12), mid = (s0 + to.width) / 2;
    c.flying = true;                                // el del panel espera a que aterrice este
    body.querySelector('.tx-sq')?.classList.add('held');
    const land = () => {
      g.remove(); c.flying = false; c.landed = true;
      if (c !== cur) return;
      const sq = body.querySelector('.tx-sq');
      if (sq) { sq.classList.remove('held'); sq.classList.add('landed', 'thump'); }
    };
    if (!g.animate) return land();
    const px = v => v + 'px';
    g.animate([
      { left: px(x0), top: px(y0), width: px(s0), height: px(s0), offset: 0, easing: 'cubic-bezier(.3,0,.7,1)' },
      { left: px(x0 + dx * 0.5), top: px(y0 + dy * 0.5 - lift), width: px(mid), height: px(mid), offset: 0.5, easing: 'cubic-bezier(.3,0,.3,1)' },
      { left: px(to.left), top: px(to.top), width: px(to.width), height: px(to.height), offset: 1 },
    ], { duration: 540, fill: 'forwards' }).finished.then(land, land);
  }

  function stopPoll() { if (cur) clearTimeout(cur.timer); }

  // ---------- la tx en la escena ----------
  // Si el cuadrado está a la vista se destaca, y el panel se pone en el lado contrario.
  function mark(attention = false) {
    const e = scene.find(cur.txid, attention)?.e;
    const seen = e && (scene.assembly ? scene.assembly.position(e) : !(e.where === 'pool' && !e.vis)) ? e : null;
    if (scene.mark?.e !== seen) scene.focus(seen);
    return seen;
  }
  function side(now = false) {
    const e = scene.mark?.e;
    const want = !!e && !scene.vertical && (scene.assembly?.position(e) || e).x > scene.W / 2;         // la tx está a la derecha: panel a la izquierda
    if (root.classList.contains('preview')) reframe();
    if (want === root.classList.contains('left')) { sideVotes = 0; cover(); return; }
    if (!now && ++sideVotes < 2) return;                             // sin bailes: solo si se mantiene
    sideVotes = 0;
    root.classList.toggle('left', want);
    cover();
    if (!now && !reduce.matches && !narrow.matches) { root.classList.remove('in'); void root.offsetWidth; root.classList.add('in'); }
  }

  // Lo que queda debajo del panel (rótulos, feed) se retira entero: nada asoma a medias.
  function cover() {
    const on = !!cur && !scene.vertical && !narrow.matches, left = root.classList.contains('left');
    stage.classList.toggle('txl', on && left);
    stage.classList.toggle('txr', on && !left);
    const w = Math.min(420, stage.clientWidth - 20) + 14, x0 = flow.offsetLeft - flow.offsetWidth / 2;   // .flow se centra con translate
    flow.classList.toggle('cut', on && (left ? x0 < w : x0 + flow.offsetWidth > stage.clientWidth - w));
  }

  // ---------- datos ----------
  // Primero la tx; si existe, sus consultas opcionales (familia CPFP solo si está sin confirmar,
  // y qué salidas se han gastado). Se pinta dándoles un instante para entrar en el primer dibujo.
  // Si el nodo no contesta (red, plazo o 5xx) se reintenta una vez sola antes de dar el error.
  async function load({ status, main = !!status } = {}) {
    const c = cur, via = c.via, run = ++c.run, mine = () => c === cur && c.run === run;
    if (demo) { c.phase = 'ok'; head(); render(); return; }
    // Si la tx está en la escena (existe seguro), lo opcional no espera: sale a la vez que ella
    // (la familia, solo si está en el mempool). Si viene de un enlace o del buscador, después.
    let shown = 0, later;
    const asked = {};
    const extra = (key, get) => {
      const p = asked[key] = get(c.txid, { via }).then(r => {
        if (!mine()) return;
        if (!r) { if (asked[key] === p) asked[key] = null; return; }
        c[key] = r;
        if (!shown) return;                                  // aún no se ha pintado: entra en el primer dibujo
        clearTimeout(later);                                 // si no, se repinta (sin animación) al acabar la de entrada
        later = setTimeout(() => { if (mine() && c.phase === 'ok') render(false); }, Math.max(80, 1400 - (performance.now() - shown)));
      });
    };
    const extras = confirmed => {
      if (!asked.spends && !c.spends) extra('spends', (id, o) => src.fetchOutspends(id, o));
      if (!confirmed && !asked.cpfp && !c.cpfp) extra('cpfp', (id, o) => src.fetchCpfp(id, o));
    };
    const seen = scene.find(c.txid, false)?.e;
    if (seen && !main) extras(seen.where !== 'pool');
    let tx = null, err = null;
    for (let n = 0; n < 2 && !tx; n++) {
      if (n) await new Promise(r => setTimeout(r, err.late ? 0 : 900));
      if (!mine()) return;
      try { tx = await src.fetchTx(c.txid, main ? { main: true } : { via }); }
      catch (e) { err = e; if (!(e.kind === 'network' || e.status >= 500)) break; }
    }
    if (!mine()) return;
    if (!tx) {
      c.phase = err.status === 404 || err.status === 400 ? 'missing' : 'error';
      c.err = err;
      head(); render(!c.pre);
      return;
    }
    c.tx = status ? { ...tx, status } : tx;
    if (!main) extras(tx.status.confirmed);                  // lo que no se pidió antes o falló a la primera
    await Promise.race([Promise.all(Object.values(asked)), new Promise(r => setTimeout(r, 400))]);
    if (!mine()) return;
    c.phase = 'ok';
    head(); render(!c.pre);                                  // con el avance ya en pantalla, el detalle se suma sin repetir la entrada
    shown = performance.now();
    if (!c.tx.status.confirmed) schedule();
  }

  function schedule(ms = POLL_MS) {
    clearTimeout(cur.timer);
    if (!cur.reviewState) cur.timer = setTimeout(check, ms);
  }

  // Tras una reorganización manda «Siguiendo»: valida el hash vigente en el principal y
  // espera dos ausencias antes de darla por perdida. La ficha no abre otro sondeo.
  function onWatch() {
    const c = cur;
    if (!c || c.near) return;
    const w = watch?.info?.(c.txid);
    if (!w && c.reviewState) {
      if (c.phase === 'review') return retry(c);
      c.reviewState = null;
      if (c.phase === 'ok' && !c.tx.status.confirmed) schedule();
      return head();
    }
    if (!w || (!w.review && !c.reviewState) || c.reviewState === w.st) return head();
    stopPoll(); c.run++; c.boom = false; c.reviewState = w.st;
    if (w.review) { c.phase = 'review'; c.cpfp = c.spends = null; }
    else if (w.gone) c.phase = 'gone';
    else {
      const status = w.c ? { confirmed: true, height: w.c, hash: w.hash, time: w.time } : { confirmed: false };
      // Si se abrió durante la revisión solo falta el cuerpo de la tx, no su estado.
      if (!c.tx) { c.phase = 'loading'; head(); render(false); return load({ status }); }
      c.tx = { ...c.tx, status }; c.phase = 'ok';
    }
    head(); render(false);
  }

  // Otra vez, sin cerrar ni volver a animar la vista. via = 'backup': se la pide al respaldo público.
  function retry(c, via = null) {
    if (c !== cur) return;
    stopPoll();
    const main = !!c.reviewState && !via;
    c.phase = 'loading'; c.err = null; c.via = via; c.reviewState = null;
    head(); render(false);
    if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
    load({ main });
  }

  // ¿Sigue sin confirmar? Se consulta el estado; si confirma, se celebra (con sobriedad).
  async function check() {
    const c = cur, run = c?.run;
    if (!c || c.phase !== 'ok' || demo || c.tx.status.confirmed) return;
    if (document.hidden) return schedule();
    try {
      const st = await src.fetchTxStatus(c.txid, watch?.has(c.txid) ? { main: true } : { via: c.via });
      if (c !== cur || c.run !== run) return;
      if (st.confirmed) {
        c.tx.status = st; c.boom = true;          // el cuadrado recorre el último tramo de la línea de vida
        head(); hero_(c); life(c, view(c), false);
        return;
      }
    } catch (e) {
      if (c !== cur || c.run !== run) return;
      if (e.status === 404) { c.phase = 'gone'; head(); render(); return; }   // ya no está en el mempool
    }
    schedule();
  }

  // ---------- cabecera ----------
  function head(v) {
    const c = cur, pre = !v && !c.tx && !demo && (c.phase === 'loading' || c.phase === 'error') ? sceneTx(c) : null;
    const st = v?.status || c.tx?.status || (demo && c.phase === 'ok' ? demoTx(c)?.status : null) || pre?.status || {};
    if (scene.discrete) {
      delete idEl.dataset.id; idEl.textContent = ''; idEl.removeAttribute('aria-label');
      ext.removeAttribute('href');
    } else if (idEl.dataset.id !== c.txid) { idEl.dataset.id = c.txid; idEl.setAttribute('aria-expanded', 'false'); idEl.textContent = short(c.txid, 12, 12); }
    if (!scene.discrete) idEl.setAttribute('aria-label', T`txid ${c.txid}. Pulsa para verlo entero`);
    if (c.near) {
      badge.className = 'txv-badge';
      badge.textContent = T`Elige un cuadrado`;
      ext.hidden = shareBtn.hidden = imgBtn.hidden = live.hidden = watchBtn.hidden = bellBtn.hidden = true;
      return;
    }
    const [cls, txt] = pre ? (st.confirmed ? ['ok', T`✓ CONFIRMADA`] : ['pend', T`SIN CONFIRMAR`])
      : c.phase === 'review' ? ['wait', T`Volviendo a comprobar`]
      : c.phase === 'loading' ? ['wait', T`BUSCANDO…`]
      : c.phase === 'missing' ? ['bad', T`NO ENCONTRADA`] : c.phase === 'gone' ? ['bad', T`FUERA DEL MEMPOOL`] : c.phase === 'error' ? ['bad', T`SIN RESPUESTA`]
      : st.confirmed ? ['ok', T`✓ CONFIRMADA`] : ['pend', T`SIN CONFIRMAR`];
    badge.className = 'txv-badge ' + cls + (c.boom ? ' stamp' : '');
    badge.textContent = txt;
    if (cls === 'bad') setPreview(false);
    ext.hidden = shareBtn.hidden = demo || scene.discrete;            // en la demo no hay enlace que valga fuera de aquí
    imgBtn.hidden = !onImage || c.phase !== 'ok';
    if (!demo && !scene.discrete) ext.href = `${src.explorer}/tx/${c.txid}`;      // servidor ya validado (http/https) + txid hexadecimal
    live.hidden = !(c.phase === 'ok' && !demo && !st.confirmed);
    // Seguir: para las que aún esperan (o para dejar de seguir una que ya sigues)
    const on = !!watch?.has(c.txid);
    watchBtn.hidden = demo || !watch || !(c.phase === 'ok' && c.tx) || (st.confirmed && !on);
    watchBtn.setAttribute('aria-pressed', String(on));
    if (!watchBtn.t) watchBtn.textContent = on ? T`★ Siguiendo` : T`☆ Seguir`;
    const bs = on && !watchBtn.hidden && !st.confirmed && bell ? bell.state(c.txid) : null;
    if (!bellBtn.parentNode) watchBtn.after(bellBtn);
    bellBtn.hidden = !bs; bellBtn.setAttribute('aria-pressed', String(!!bs?.on));
    bellBtn.title = bs?.on ? T`Aviso activado: ver, probar o quitar` : T`Aviso con la app cerrada`;
    bellBtn.setAttribute('aria-label', bellBtn.title);
    watchBtn.title = on ? T`Dejar de seguirla` : T`La marco con ★ en la escena y te aviso aquí cuando se confirme (se guarda solo en este navegador)`;
    c.pc?.update({ show: on && !st.confirmed && c.phase === 'ok' && !demo });
  }

  // ---------- cuerpo ----------
  function render(anim = true) {
    const c = cur;
    if (c.near) return;
    body.classList.toggle('still', !anim);
    // Mientras llega el detalle (o si no llega) se enseña lo que la escena ya sabe de ella:
    // lo que paga, lo que ocupa, lo que mueve y por dónde va. El resto se suma después.
    const pre = !demo && !c.tx && (c.phase === 'loading' || c.phase === 'error') ? sceneTx(c) : null;
    if (pre) {
      c.pre = true;
      const tail = c.phase === 'loading' ? skeleton(true) : problem(c, true);
      body.replaceChildren(hero(pre), life(c, pre, anim), tail);
      // el error no puede quedarse fuera de la vista (hoja baja en un móvil pequeño)
      if (c.phase === 'error') body.scrollTop = body.scrollHeight;
      return;
    }
    if (c.phase === 'review') return body.replaceChildren(h('div', { class: 'sk', role: 'status', 'aria-label': T`Volviendo a comprobar` }, h('i', { class: 'sk-b sk-life' })));
    if (c.phase === 'loading') return body.replaceChildren(skeleton());
    if (c.phase !== 'ok') return body.replaceChildren(problem(c));
    const keep = body.scrollTop, v = demo ? demoTx(c) : view(c);
    if (!v) return body.replaceChildren(problem({ ...c, phase: 'simgone' }));
    const io = !demo && inside(c);
    // la privacidad se calcula una vez (aquí, sin red) y vale para el chip de la cabecera y para su panel
    c.pv = demo ? null : analyze(c.tx, { spends: c.spends, uses: c.beyond?.uses });
    const rest = [io, !demo && family(c), !demo && privacy(c, io, c.pv), !demo && more(c, v),
      demo && h('p', { class: 'sim-note', text: T`Simulada: con un servidor real (⚙) se ve por dentro.` })].filter(Boolean);
    if (c.pre) { c.pre = false; if (!anim) rest.forEach(n => n.classList.add('late')); }       // lo recién llegado entra con un fundido
    // el aviso con la app cerrada, justo debajo de por dónde va (una vez por tx: conserva su estado)
    if (!c.pc && !demo && bell?.card) c.pc = bell.card(c.txid, { copy: () => navigator.clipboard.writeText(c.txid), onHide: () => (bellBtn.hidden ? watchBtn : bellBtn).focus() });
    if (c.pc) c.pc.update({ show: !!watch?.has(c.txid) && !v.status.confirmed });
    const had = c.pc?.root.contains(document.activeElement) ? document.activeElement : null;    // al repintar no se pierde el foco
    const pw = c.pubAsk && !watch?.has(c.txid) && !v.status.confirmed ? pubCard(c) : null;      // «estás usando un servidor público», antes de seguirla
    const active = document.activeElement;
    const focusKey = active?.closest?.('.pv-c') ? active.dataset?.pvKey : null;
    const panelFocus = active?.classList?.contains('pv-c');
    body.replaceChildren(...[hero(v, c.pv), life(c, v, anim), pw, c.pc?.root, ...rest].filter(Boolean));
    body.scrollTop = keep;
    if (had && had !== document.activeElement) had.focus({ preventScroll: true });
    if (focusKey || panelFocus) {
      const dest = [...body.querySelectorAll('[data-pv-key]')].find(b => b.dataset.pvKey === focusKey) || body.querySelector('.pv-c');
      dest?.focus({ preventScroll: true });
    }
    jumpToPrivacy(c);
  }

  function jumpToPrivacy(c) {
    if (!c.jump || c.phase !== 'ok' || !c.tx) return;
    c.jump = false;
    const chip = body.querySelector('.pv-chip');
    if (chip) { chip.click(); return; }
    const note = h('p', { class:'pv-note', role:'status', tabindex:-1, text:T`No hay suficientes datos para evaluar la privacidad de esta tx.` });
    body.prepend(note); body.scrollTop = 0; note.focus({ preventScroll:true });
  }

  // Mientras llega: si la tx está en la escena ya se sabe su color y su tamaño (su cuadrado).
  // rest = true: solo lo que falta (el interior), debajo del avance.
  function skeleton(rest) {
    const e = cur.from, slow = h('p', { class: 'sk-t slow', text: T`Es de las gordas o el nodo va con calma. Tick tock.` });
    if (rest) return h('div', { class: 'sk', 'aria-label': T`Buscando el detalle…`, role: 'status' }, h('i', { class: 'sk-b sk-flow' }), slow);
    return h('div', { class: 'sk', 'aria-label': T`Buscando la transacción…`, role: 'status' },
      h('div', { class: 'sk-hero' }, e ? h('div', { class: 'tx-sqw' }, square(e.col, e.vsize, 'pend')) : h('i', { class: 'sk-b sk-sq' }),
        h('div', {}, h('i', { class: 'sk-b sk-l1' }), h('i', { class: 'sk-b sk-l2' }))),
      h('i', { class: 'sk-b sk-life' }), h('i', { class: 'sk-b sk-flow' }), slow);
  }

  // El cuadrado de la tx: color = lo que paga, lado según sus vbytes (de 38 a 84 px).
  function square(col, vsize, state) {
    const sq = h('button', { type: 'button', class: 'tx-sq ' + state + (cur.flying ? ' held' : cur.landed ? ' landed' : ''), title: T`Localizarla en la escena`,
      'aria-label': T`Localizar la transacción en la escena`, onclick: () => { mark(true); } });
    const side = 34 + Math.min(14, cellsFor(vsize)) * 3.6;
    sq.style.setProperty('--c', col); sq.style.width = sq.style.height = side + 'px';
    return sq;
  }

  // Corto y útil: qué pasa y qué se puede hacer. Sin rutas, sin el hash y sin el nombre del nodo
  // (puede ser uno privado). mini = debajo del avance: sin el dibujo, que ya hay bastante.
  function problem(c, mini) {
    const e = c.err, alt = src.backup && !src.onBackup ? src.backup.replace(/^https?:\/\//, '') : null;
    const why = navigator.onLine === false ? T`Parece que no hay conexión.`
      : e?.status === 429 ? T`Demasiadas consultas seguidas: dale un momento.`
      : e?.both ? T`Y el respaldo tampoco.`
      : e?.late ? T`Tarda demasiado en contestar.`
      : e?.status ? T`Contesta con un error (HTTP ${e.status}).`
      : e?.kind === 'format' ? T`No se entiende su respuesta.` : T`No se pudo conectar.`;
    const [icon, title, text] = c.phase === 'missing'
      ? ['∅', T`Este nodo no la conoce`, T`Reemplazada (RBF), descartada o aún sin propagar. Revisa el txid.`]
      : c.phase === 'gone'
      ? ['✕', T`Salió del mempool`, T`Sin confirmar: reemplazada (RBF) o descartada.`]
      : c.phase === 'simgone'
      ? ['∅', T`Ya no está en la simulación`, T`Se minó y salió de pantalla.`]
      : ['⚠', c.via && alt ? T`${alt} no responde` : T`El nodo no responde`, why];
    // con el respaldo apagado no se consulta a nadie más… salvo que lo pida quien mira, con este botón
    const other = c.phase === 'error' && alt && !src.auto;
    return h('div', { class: 'prob ' + c.phase + (mini ? ' mini' : ''), role: 'alert' },
      !mini && h('div', { class: 'prob-i', 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('i', {}), h('i', {}), h('b', { text: icon })),
      h('h3', { text: title }), h('p', { text }),
      c.phase !== 'simgone' && h('div', { class: 'prob-a' },
        h('button', { type: 'button', class: 'btn', text: T`Reintentar`, onclick: () => retry(cur) }),
        other && h('button', { type: 'button', class: 'btn alt', text: T`Probar con ${alt}`, title: T`Pedirle esta transacción a ${alt}`, onclick: () => retry(cur, 'backup') })));
  }

  const feeRate = tx => (tx.weight ? tx.fee / (tx.weight / 4) : 0);

  // Lo que la vista necesita saber de la tx, venga del servidor o (demo) de la simulación.
  function view(c) {
    const tx = c.tx, cb = tx.vin[0]?.coinbase === true, rate = feeRate(tx);
    return { cb, rate, eff: c.cpfp?.rate ?? rate, fee: tx.fee, vsize: Math.ceil(tx.weight / 4), weight: tx.weight, size: tx.size,
      version: tx.version, locktime: tx.locktime, status: tx.status,
      taproot: tx.vin.some(i => i.type === 'v1_p2tr'), segwit: tx.vin.some(i => i.witness),
      rbf: !cb && tx.vin.some(i => i.sequence < 0xfffffffe), sumOut: tx.vout.reduce((a, o) => a + o.value, 0),
      sumIn: cb ? 0 : tx.vin.reduce((a, i) => a + i.value, 0), nIn: tx.nIn, nOut: tx.nOut };
  }
  function demoTx(c) {
    const e = scene.find(c.txid, false)?.e;
    if (!e) return null;
    c.where = scene.where(e);
    const inBlock = e.where === 'block', m = scene.block.meta;
    return { sim: true, cb: !!e.coinbase, rate: e.rate, eff: e.rate, fee: Math.round(e.fee || 0), vsize: Math.round(e.vsize), value: e.value,
      status: { confirmed: inBlock, height: inBlock ? m?.height : undefined, hash: inBlock ? m?.id : null, time: inBlock ? m?.timestamp : undefined } };
  }
  // El avance: lo que la escena ya sabe de una tx real (su cuadrado), con la misma forma.
  // De la coinbase no hay avance (su reparto no está en la escena), ni de lo que llegó sin tamaño.
  function sceneTx(c) {
    if (c.reviewState) return null;                  // la escena aún puede mostrar el bloque sustituido
    const e = scene.find(c.txid, false)?.e;
    if (!e || e.unknown || e.ghost || e.coinbase || !(e.vsize > 0) || !(e.rate >= 0)) return null;
    return { ...demoTx(c), sim: false, pre: true };
  }
  const model = c => (demo ? demoTx(c) : c.tx ? view(c) : sceneTx(c));

  // repinta solo el cuadrado y las cifras (p. ej. al confirmarse), sin tocar lo demás
  function hero_(c) { body.querySelector('.tx-hero')?.replaceWith(hero(view(c), c.pv)); }

  // El veredicto de privacidad, a la vista en la cabecera: un toque baja a su panel. Se distingue por el
  // icono (lleno, medio, vacío) y por la palabra, no solo por el color. «Coinjoin probable» se explica solo.
  function pvChip(r) {
    const b = h('button', { type: 'button', class: 'pv-chip pv-' + r.grade, title: T`Ver el análisis de privacidad` },
      h('i', { class: 'pv-i', 'aria-hidden': 'true' }), r.coinjoin ? null : h('span', { class: 'pv-k', text: T`Privacidad` }), h('b', { text: r.label }), h('span', { class: 'pv-go', 'aria-hidden': 'true', text: '›' }));
    b.addEventListener('click', () => {
      if (root.classList.contains('preview')) setPreview(false);
      const t = body.querySelector('.pv-c');
      if (!t) return;
      body.scrollTo({ top: t.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 8, behavior: reduce.matches ? 'auto' : 'smooth' });
      t.tabIndex = -1; t.focus({ preventScroll: true });
      t.classList.remove('pv-hey'); void t.offsetWidth; t.classList.add('pv-hey');
    });
    return b;
  }

  // ---------- la tx: su cuadrado y sus cifras ----------
  function hero(v, pv) {
    const u = usd(), sq = square(v.cb ? '#ffffff' : feeCss(v.eff), v.vsize, v.status.confirmed ? 'ok' : 'pend');
    const kv = (k, val, sub) => h('div', {}, h('dt', { text: k }), h('dd', {}, h('b', { class: 'num', text: val }), sub ? h('small', { text: sub }) : null));
    const sub = v.cb && v.status.height != null ? subsidy(v.status.height) : 0;
    const [said, goes] = plainTile(scene, cur.txid);
    const tags = v.sim ? [[T`Simulada`, 'sim']] : v.pre ? [] : [
      [v.cb ? T`Coinbase` : v.taproot ? 'Taproot' : v.segwit ? 'SegWit' : 'Legacy', 'hi', T`Tipo de transacción`],
      !v.cb && !v.status.confirmed && v.rbf ? ['RBF', '', T`Señaliza RBF: puede reemplazarse por otra con más comisión`] : null,
    ].filter(Boolean);
    return h('section', { class: 'tx-hero' },
      h('div', { class: 'tx-sqw' }, sq),
      h('div', { class: 'tx-fig' },
        // En la ficha completa el destino ya lo cuenta la línea de vida
        said && h('div', { class: 'tx-say' }, h('b', { text: said }), goes && h('span', { text: ' ' + goes })),
        h('p', { class: 'tx-rate' },
          v.cb ? h('b', { text: T`Coinbase` }) : [h('b', { class: 'num', text: legendRate(v.eff) }), h('u', { text: 'sat/vB' })],
          !v.cb && Math.abs(v.eff - v.rate) > 0.05 && h('small', { title: T`Sola paga ${legendRate(v.rate)} sat/vB; con su familia (CPFP), ${legendRate(v.eff)}`, text: 'CPFP' }),
          h('span', { class: 'tx-tags' }, tags.map(([t, cls, tt]) => h('i', { class: 'tchip ' + (cls || ''), title: tt, text: t })))),
        h('dl', { class: 'tx-kv' },
          v.cb ? [kv(T`Subsidio`, fmtBTC(sub)), kv(T`Comisiones`, fmtBTC(Math.max(0, v.sumOut - sub)))]
            : kv(T`Comisión`, `${nf.format(v.fee)} sats`, u ? `≈ ${fmtUSD(v.fee / 1e8 * u)}` : ''),
          kv(T`Tamaño`, `${nf.format(v.vsize)} vB`),
          !v.cb && (v.sim ? v.value != null && kv(T`Mueve`, fmtBTC(v.value))
            : v.pre ? v.value > 0 && kv(T`Mueve`, fmtBTC(v.value), u ? `≈ ${fmtUSD(v.value / 1e8 * u)}` : '')
            : kv(T`Mueve`, fmtBTC(v.sumOut), u ? `≈ ${fmtUSD(v.sumOut / 1e8 * u)}` : ''))),
        pv && !v.pre && !v.sim ? pvChip(pv) : null));
  }

  // Lo secundario, plegado: quien lo quiera lo abre.
  function more(c, v) {
    const e = scene.pool.get(c.txid), st = v.status;
    const rows = [
      [T`Peso`, `${nf.format(v.weight)} WU`], ['Bytes', nf.format(v.size)], [T`Versión`, String(v.version)],
      ['Locktime', v.locktime ? nf.format(v.locktime) : 'no'], v.cb ? null : [T`Señal RBF`, v.rbf ? T`sí` : 'no'],
      [T`Entradas`, nf.format(v.nIn)], [T`Salidas`, nf.format(v.nOut)],
      v.cb ? null : [T`Entra`, fmtFull(v.sumIn)], [T`Sale`, fmtFull(v.sumOut)],
      st.confirmed && st.time ? [T`Minada`, fmtDate(st.time)] : null,
      !st.confirmed && e?.time ? [T`Vista`, fmtDate(e.time)] : null,
    ].filter(Boolean);
    const d = h('details', { class: 'tx-more' }, h('summary', { text: T`Más detalles` }),
      h('dl', {}, rows.map(([k, val]) => h('div', {}, h('dt', { text: k }), h('dd', { class: 'num', text: val })))));
    d.open = !!c.more;
    d.addEventListener('toggle', () => { c.more = d.open; });
    return d;
  }

  // Posición estimada de una tx sin confirmar en la cola de próximos bloques que estima el
  // servidor: { i, n, rest, deep }. i = 0 es el próximo bloque; -1, que no hay estimación.
  // El último tramo, si pesa más que un bloque, no es un bloque: es «el resto» de la cola
  // (rest = true, con deep bloques de cola dentro), y ahí no se promete ninguna hora.
  function position(rate) {
    const e = scene.pool.get(cur.txid), P = proj(), n = P.length;
    if (demo) return { i: cur.where === 'next' || cur.where === 'likely' ? 0 : -1, n: 0 };
    if (!n) return { i: -1, n };
    return place(rate, P, scene.projMode && e ? e : null);
  }
  // Lo mismo para una fee cualquiera (e = la tx en la plantilla real del servidor, si se conoce)
  function place(rate, P, e = null) {
    const n = P.length;
    if (!n) return { i: -1, n };
    let i = e?.band ? 0 : P.findIndex(p => rate >= (p.feeRange[0] ?? p.medianFee));
    if (i < 0) i = n - 1;                                         // paga menos que todo lo estimado: al fondo
    if (i === 0 && e && !e.band && n > 1) i = 1;                  // la plantilla real manda
    const last = P[n - 1], rest = i === n - 1 && last.blockVSize > 1.5e6;
    return { i, n, rest, deep: rest ? Math.ceil(last.blockVSize / 1e6) : 0 };
  }
  const eta = blocks => { const m = blocks * 10; return m < 60 ? `≈ ${m} min` : `≈ ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };

  // ---------- línea de vida: mempool → próximo bloque → cadena ----------
  // El nodo se crea una vez por tx y después solo se actualiza: así el cuadrado avanza con una
  // transición cuando cambia de tramo (o cuando se confirma) en vez de saltar.
  function life(c, v, anim) {
    if (!c.life) {
      const run = h('i', { class: 'll-run' });
      c.life = h('section', { class: 'll', 'aria-live': 'polite' },
        h('div', { class: 'll-track', 'aria-hidden': 'true' }, h('i', { class: 'll-fill' }),
          ['MEMPOOL', T`PRÓXIMO BLOQUE`, T`CADENA`].map((t, i) => h('i', { class: 'll-s s' + i }, h('span', { text: t }))), run),
        h('div', { class: 'll-cap' }));
      c.life.style.setProperty('--p', '0%');
      if (anim && !reduce.matches) requestAnimationFrame(() => requestAnimationFrame(() => { if (c === cur) life(c, model(c) || v, false); }));
      else c.lifeReady = true;
    } else c.lifeReady = true;
    const el = c.life, st = v.status, P = proj(), cut = P[0]?.feeRange[0];
    let p, cap, queue = [], waits = false;
    if (st.confirmed) {
      const confs = tip() != null && st.height != null ? Math.max(1, tip() - st.height + 1) : null;
      const here = viewing()?.id === st.hash;
      p = 100;
      cap = [
        h('div', { class: 'll-h' },
          h('b', { text: T`${c.boom ? T`¡Confirmada! ` : ''}Bloque #${nf.format(st.height ?? 0)}` }),
          here ? h('span', { class: 'll-here', text: T`en pantalla` })
            : !demo && st.hash && h('button', { type: 'button', class: 'btn sm', text: T`Ver el bloque ▸`, 'aria-label': T`Ver el bloque ${nf.format(st.height)}`, onclick: () => goBlock(st) })),
        h('p', { class: 'll-confs' },
          confs != null && h('span', { class: 'cf', role: 'img', title: T`Con 6 confirmaciones se da por enterrada`, 'aria-label': `${nf.format(confs)} ${confs === 1 ? T`confirmación` : T`confirmaciones`}` },
            [0, 1, 2, 3, 4, 5].map(i => h('i', { class: i < confs ? 'on' : '' }))),
          confs != null && h('span', {}, h('b', { class: 'num', text: confs < 6 ? `${confs}/6` : nf.format(confs) }), T` confirmaciones`),
          st.time ? h('span', { class: 'ago', 'data-ts': String(st.time), title: fmtDate(st.time), text: ago(st.time) }) : null),
        h('p', { class: 'll-now', text: nextStepText(nextStep({ conf: confs ?? true }), confs) }),
      ];
    } else {
      const { i, n, rest, deep } = position(v.eff), e = scene.pool.get(c.txid), ratio = cut > 0 ? v.eff / cut : null;
      waits = i > 0;
      p = i === 0 ? 50 : i < 0 ? 8 : rest ? 4 : 50 - (i / n) * 40;
      queue = n > 1 ? P.slice(1).map((b, k) => ({ at: 50 - ((k + 1) / n) * 40, col: feeCss(b.medianFee), rest: k + 1 === n - 1 && b.blockVSize > 1.5e6, me: k + 1 === i })) : [];
      const bar = h('div', { class: 'feebar', role: 'img', 'aria-label': T`Paga ${legendRate(v.eff)} sat/vB${cut != null ? T`; el corte del próximo bloque está en ${legendRate(cut)} sat/vB` : ''}` });
      const scale = h('i', { class: 'feebar-g' }); scale.style.background = legendGradient;
      const me = h('i', { class: 'me' }); me.style.left = (feePos(v.eff) * 100).toFixed(1) + '%';
      bar.append(scale, me);
      if (cut != null) { const k = h('i', { class: 'cut' }); k.style.left = (feePos(cut) * 100).toFixed(1) + '%'; bar.append(k); }
      // lo que le falta para el próximo bloque (solo informativo)
      const gap = i > 0 && cut > v.eff ? cut - v.eff : 0, more = Math.ceil(gap * v.vsize), u = usd();
      const step = nextStepText(nextStep({ i, rest, low: gap > 0, rbf: !!v.rbf }));
      const title = i < 0 ? (demo ? T`◂ A la cola` : T`En el mempool`) : i === 0 ? T`▸ Próximo bloque` : rest ? T`◂ Al fondo de la cola` : T`◂ En cola: bloque +${i + 1}`;
      cap = [
        h('div', { class: 'll-h' }, h('b', { text: title }),
          i >= 0 && h('span', { class: 'll-eta num', title: rest ? T`Más allá de los ${n - 1} bloques estimados: ≈ ${nf.format(deep)} bloques más de cola a fee mínima. Nadie puede prometer una hora` : T`A un bloque cada ~10 minutos, si nada se le cuela por delante`,
            text: rest ? T`+${nf.format(n - 1 + deep)} bloques · sin hora` : eta(i + 1) })),
        !v.cb && bar,
        h('p', { class: 'll-sub' },
          h('span', {}, T`paga `, h('b', { class: 'num', text: legendRate(v.eff) })),
          cut != null && h('span', {}, T`corte `, h('b', { class: 'num', text: legendRate(cut) })),
          ratio != null && h('span', { class: 'num ' + (ratio >= 1 ? 'up' : 'down'), text: `${ratio >= 10 ? nf.format(Math.round(ratio)) : fix(ratio, ratio < 0.1 ? 2 : 1)}×` })),
        gap > 0 && h('p', { class: 'll-tip' },
          h('span', {}, T`Próximo bloque: `, h('b', { class: 'num', text: `≥ ${legendRate(cut)} sat/vB` }), T` · le faltan `, h('b', { class: 'num', text: `${nf.format(more)} sats` }), u ? ` (${fmtUSD(more / 1e8 * u)})` : '')),
        // «¿y ahora qué?»: una línea según el estado (follow-calc.js); de una tx que aún no se ha enviado no se aconseja nada
        !v.pre && !v.cb && step && h('p', { class: 'll-now', text: step,
          title: !waits ? '' : v.rbf ? T`Señaliza RBF: quien la envió puede reemplazarla por otra con más comisión` : T`No señaliza RBF: lo seguro es CPFP, gastar una de sus salidas con una hija que pague por las dos` }),
      ];
    }
    el.className = 'll ' + (st.confirmed ? 'ok' : p === 50 ? 'next' : 'wait') + (c.boom ? ' boom' : '');
    // la cola entre el mempool y el próximo bloque: un escalón por bloque estimado, del color de su fee
    const track = el.querySelector('.ll-track'), sig = queue.map(q => q.at.toFixed(1) + q.col + q.rest + q.me).join();
    if (track.dataset.q !== sig) {
      track.dataset.q = sig;
      track.querySelectorAll('.ll-q').forEach(n => n.remove());
      for (const q of queue) { const t = h('i', { class: 'll-q' + (q.rest ? ' rest' : '') + (q.me ? ' me' : '') }); t.style.left = q.at + '%'; t.style.setProperty('--q', q.col); track.querySelector('.ll-s').before(t); }
    }
    el.style.setProperty('--c', v.cb ? '#ffffff' : feeCss(v.eff));
    if (c.lifeReady) el.style.setProperty('--p', p + '%');
    el.querySelectorAll('.ll-s').forEach((n, i) => n.classList.toggle('on', c.lifeReady && p >= i * 50));
    const capEl = el.querySelector('.ll-cap');
    if (!capEl.contains(document.activeElement) || !c.lifeReady) capEl.replaceChildren(...cap.filter(Boolean));
    whatIf(c, v, waits && !demo && !v.cb && !v.pre && !v.sim && cut > v.eff && v.eff > 0 && !locked?.());      // solo si hoy no entra en el próximo bloque
    return el;
  }

  // ---------- «¿Y si sube la fee?» ----------
  // Un deslizador sobre la misma escala de fee que la barra de arriba y la leyenda: dice en qué bloque
  // estimado caería esta tx pagando más y cuánto costaría de más. Es aritmética con lo que ya hay en
  // memoria (los bloques estimados, el tamaño y el precio): no pide nada, no firma y no envía nada.
  function whatIf(c, v, on) {
    if (!on) { if (c.wi) { c.wi.root.remove(); c.wi = null; onRate?.(null); } return; }
    if (!c.wi) {
      const inp = h('input', { type: 'range', min: '0', max: '1000', step: '1', value: '0', 'aria-label': T`Fee hipotética, en sat/vB` });
      const out = h('p', { class: 'wi-o', 'aria-live': 'polite' }), cost = h('p', { class: 'wi-c' });
      const next = h('button', { type: 'button', class: 'pv-bb', text: T`Lo justo para el próximo bloque` });
      const cp = h('p', { class: 'wi-c wi-k' });
      const note = h('p', { class: 'pv-note' });
      const w = c.wi = { inp, out, cost, cp, next, note, rate: null, root: h('details', { class: 'tx-more wi' }, h('summary', { text: T`¿Y si sube la fee?` }), h('div', { class: 'wi-b' }, inp, out, cost, cp, next, note)) };
      inp.oninput = () => { if (cur === c) { w.rate = Math.max(w.v.eff, posFee(+inp.value / 1000)); paintIf(c); } };
      next.onclick = () => { if (cur === c) { w.rate = w.just; paintIf(c); inp.focus({ preventScroll: true }); } };
      w.root.ontoggle = () => { if (cur !== c) return; if (w.root.open && w.rate == null) w.rate = w.just ?? w.v.eff; paintIf(c); if (w.root.open) w.root.scrollIntoView({ block: 'nearest' }); };
    }
    c.wi.v = v;
    if (c.wi.root.parentNode !== c.life) c.life.append(c.wi.root);
    paintIf(c);
  }
  function paintIf(c) {
    const w = c.wi, v = w.v, P = proj(), cut = P[0]?.feeRange[0], u = usd();
    w.just = cut > v.eff ? Math.ceil(cut * 100) / 100 : null;                       // lo mínimo que hoy entra en el próximo
    w.next.hidden = w.just == null;
    w.note.textContent = T`Solo es un cálculo: aquí no se firma ni se envía nada.` + (v.rbf ? '' : T` Sin RBF, la subida la pagaría una hija (CPFP).`);
    if (!w.root.open) { onRate?.(null); return; }
    const rate = Math.max(v.eff, w.rate ?? v.eff), same = rate <= v.eff * 1.0005;
    const { i, n, rest, deep } = place(rate, P);
    const where = i < 0 ? T`en el mempool` : i === 0 ? T`▸ próximo bloque · ` + eta(1) : rest ? T`◂ al fondo de la cola (+${nf.format(n - 1 + deep)} bloques) · sin hora` : T`◂ bloque +${i + 1} · ${eta(i + 1)}`;
    const more = Math.ceil((rate - v.eff) * v.vsize), total = Math.ceil(rate * v.vsize);
    w.inp.value = String(Math.round(feePos(rate) * 1000));
    w.inp.setAttribute('aria-valuetext', `${fmtRate(rate)} sat/vB`);
    w.inp.style.setProperty('--c', feeCss(rate));
    const at = (feePos(v.eff) * 100).toFixed(1);                                  // por debajo de lo que ya paga no se puede bajar: ese tramo, apagado
    w.inp.style.setProperty('--g', `linear-gradient(90deg,rgba(12,12,13,.7) 0 ${at}%,transparent ${at}%),${legendGradient}`);
    w.out.replaceChildren(same ? T`Lo que paga ahora, ` : T`Con `, h('b', { class: 'num', text: fmtRate(rate) }), ' sat/vB: ', h('b', { text: where }));
    w.cost.hidden = same;
    w.cost.replaceChildren(h('b', { class: 'num', text: `+${nf.format(more)} sats` }), u ? ` (${fmtUSD(more / 1e8 * u)})` : '', T` de más · `, h('span', { class: 'num', text: `${nf.format(total)} sats` }), T` en total`);
    // Asistente CPFP: si no puedes (o no quieres) reemplazarla, lo que debería pagar una hija que gaste
    // una de sus salidas para que el conjunto llegue a esa fee. Cuenta también los padres que aún esperan.
    const anc = (c.cpfp?.ancestors || []).filter(a => a.fee >= 0 && a.weight > 0);
    const pack = { fee: v.fee + anc.reduce((t, a) => t + a.fee, 0), vsize: v.vsize + anc.reduce((t, a) => t + Math.ceil(a.weight / 4), 0) };
    const kid = same ? null : cpfpChild(pack, rate, CHILD_VB);
    w.cp.hidden = !kid;
    if (kid) w.cp.replaceChildren(T`Con una hija (CPFP) de ~`, h('span', { class: 'num', text: String(CHILD_VB) }), T` vB: debería pagar ≈ `, h('b', { class: 'num', text: `${fmtRate(kid.rate)} sat/vB` }),
      ' (', h('span', { class: 'num', text: `${nf.format(kid.fee)} sats` }), u ? `, ${fmtUSD(kid.fee / 1e8 * u)}` : '', ')', anc.length ? T`, contando ${anc.length === 1 ? T`su padre` : T`sus ${anc.length} padres`} sin confirmar.` : '.');
    onRate?.(same ? null : rate);
  }

  async function goBlock(st) {
    const c = cur, run = c.run;
    const meta = findBlock(st.hash) || await src.fetchBlockMeta(st.hash) || { id: st.hash, height: st.height, timestamp: st.time || 0, tx_count: 0 };
    if (c === cur && c.run === run) showBlock(meta);
  }

  // ---------- por dentro: lo que entra ↓ la tx ↓ lo que sale ----------
  // Cada entrada y cada salida es un cuadrado con el área a escala de su valor (la misma escala
  // arriba y abajo), rotulado con su importe y su dirección abreviada. La comisión es un cuadrado
  // más. Al tocar uno se lee entero (dirección, tipo de script, si está gastada).
  function inside(c) {
    const tx = c.tx, cb = tx.vin[0]?.coinbase === true, sum = (a, x) => a + x.value, u = usd();
    const sumIn = cb ? 0 : tx.vin.reduce(sum, 0), sumOut = tx.vout.reduce(sum, 0), rate = feeRate(tx);
    const ins = [], outs = [];
    if (cb) ins.push({ kind: 'cb', value: sumOut, msg: coinbaseText(tx.vin[0].scriptsig) });
    else {
      tx.vin.slice(0, MAX_IO).forEach((i, n) => ins.push({ kind: 'in', n, value: i.value, address: i.address, type: i.type, link: i.txid }));
      if (tx.vin.length > MAX_IO) ins.push({ kind: 'more', n: tx.nIn - MAX_IO, value: tx.vin.slice(MAX_IO).reduce(sum, 0) });
    }
    tx.vout.slice(0, MAX_IO).forEach((o, n) => outs.push({ kind: o.type === 'op_return' ? 'opret' : 'out', n, value: o.value, address: o.address, type: o.type,
      data: o.type === 'op_return' ? opReturn(o.asm) : null, spend: o.type === 'op_return' ? null : c.spends?.[n] }));
    if (tx.vout.length > MAX_IO) outs.push({ kind: 'more', n: tx.nOut - MAX_IO, value: tx.vout.slice(MAX_IO).reduce(sum, 0) });
    if (!cb && tx.fee > 0) outs.push({ kind: 'fee', value: tx.fee, rate });
    const top = Math.max(1, ...ins.concat(outs).filter(r => r.kind !== 'more').map(r => r.value));
    // una sola unidad en todo el diagrama, rotulada una vez: sats si todo es pequeño; si no, ₿
    // y en ₿, todas las cifras con los mismos decimales (lo exacto se lee al tocar el cuadrado)
    const big = Math.max(top, sumIn, sumOut), inSats = big < 1e6, unit = inSats ? 'sats' : '₿';
    const dec = big >= 1e10 ? 2 : big >= 1e8 ? 3 : big >= 1e7 ? 4 : 5, least = 10 ** (8 - dec);
    const amt = v => (inSats ? nf.format(v) : v > 0 && v < least / 2 ? '<' + fix(least / 1e8, dec) : fix(v / 1e8, dec));

    const read = h('div', { class: 'io-read', 'aria-live': 'off' });
    const idle = () => read.replaceChildren(h('p', { class: 'io-hint', text: T`Toca un cuadrado para verlo entero.` }));
    let picked = null, pickedShow = null;
    const show = (r, left) => {
      const amount = h('p', { class: 'io-v' }, h('b', { class: 'num', text: fmtFull(r.value) }), u ? h('small', { text: ` ≈ ${fmtUSD(r.value / 1e8 * u)}` }) : null);
      let kicker, main = null, chips = [], act = null;
      if (r.kind === 'cb') { kicker = T`Sats nuevos`; main = r.msg ? T`El minero dejó escrito: «${r.msg}»` : T`Subsidio más las comisiones del bloque.`; chips = [[T`Coinbase`, 'hi']]; }
      else if (r.kind === 'fee') { kicker = T`Comisión`; main = T`Para el minero: ${fmtRate(r.rate)} sat/vB.`; }
      else if (r.kind === 'more') { kicker = T`${nf.format(r.n)} ${left ? T`entradas` : T`salidas`} más`; main = T`Agrupadas en un solo cuadrado.`; }
      else if (r.kind === 'opret') { kicker = T`Salida ${r.n + 1}`; main = r.data.text ? `«${r.data.text.slice(0, 240)}»` : r.data.hex ? '0x' + r.data.hex.slice(0, 160) : T`Sin datos.`; chips = [['OP_RETURN', 'op']]; }
      else {
        const spent = r.spend?.spent;
        kicker = left ? T`Entrada ${r.n + 1} de ${nf.format(tx.nIn)}` : T`Salida ${r.n + 1} de ${nf.format(tx.nOut)}`;
        main = r.address || T`Script sin dirección estándar`;
        chips = [[typeName(r.type)], !left && r.spend ? [spent ? T`Gastada` : T`Sin gastar`, spent ? 'spent' : 'utxo'] : null].filter(Boolean);
        if (left && r.link) act = [T`De dónde viene ▸`, () => open(r.link)];
        else if (spent && r.spend.txid) act = [T`Dónde se gastó ▸`, () => open(r.spend.txid)];
      }
      read.replaceChildren(
        h('p', { class: 'io-k' }, h('span', { text: kicker }), chips.map(([t, cls]) => h('i', { class: 'tchip ' + (cls || ''), text: t }))),
        h('p', { class: 'io-addr' + (r.kind === 'in' || r.kind === 'out' ? ' mono' : ''), text: main }),
        h('div', { class: 'io-foot' }, amount, act && h('button', { type: 'button', class: 'btn sm', text: act[0], onclick: act[1] })));
    };

    // una fila de cuadrados rotulados; `left` = entradas
    const sideOf = r => (r.kind === 'more' ? 22 : Math.max(5, Math.round(Math.sqrt(r.value / top) * SQ)));
    const tiles = (list, left) => {
      const g = h('div', { class: 'io-g', role: 'group', 'aria-label': left ? T`Entradas` : T`Salidas` }, list.map((r, k) => tile(r, k, left)));
      g.style.setProperty('--h', Math.max(14, ...list.map(sideOf)) + 'px');      // la fila mide lo que su cuadrado mayor
      return g;
    };
    const tile = (r, k, left) => {
      const side = sideOf(r);
      const label = r.kind === 'cb' ? T`nuevos` : r.kind === 'fee' ? 'fee' : r.kind === 'more' ? T`${nf.format(r.n)} más` : r.kind === 'opret' ? 'OP_RETURN' : r.address ? short(r.address, 5, 4) : typeName(r.type).toLowerCase();
      const what = r.kind === 'cb' ? T`Coinbase` : r.kind === 'fee' ? T`Comisión` : r.kind === 'more' ? T`${nf.format(r.n)} más` : r.kind === 'opret' ? T`Salida ${r.n + 1}, OP_RETURN` : `${left ? T`Entrada` : T`Salida`} ${r.n + 1}, ${r.address || typeName(r.type)}`;
      const sq = h('i', { class: `mq ${r.kind}${r.spend ? (r.spend.spent ? ' spent' : ' utxo') : ''}` }, r.kind === 'more' ? '+' : null);
      sq.style.width = sq.style.height = side + 'px';
      const b = h('button', { type: 'button', class: 'io-t', 'aria-label': `${what}: ${fmtAmt(r.value)}${r.spend ? (r.spend.spent ? T`, gastada` : T`, sin gastar`) : ''}`, 'aria-pressed': 'false' },
        h('span', { class: 'io-sq' }, sq),
        h('b', { class: 'num', text: amt(r.value) }),
        h('small', { text: label }));
      b.style.setProperty('--d', (left ? 60 : 380) + Math.min(k, 18) * 26 + 'ms');
      if (r.kind !== 'fee') b.dataset.io = (left ? 'in:' : 'out:') + (r.kind === 'more' ? 'more' : r.kind === 'cb' ? 0 : r.n);
      const see = () => show(r, left);
      b.addEventListener('click', () => { picked?.setAttribute('aria-pressed', 'false'); picked = b; pickedShow = see; b.setAttribute('aria-pressed', 'true'); see(); });
      b.addEventListener('focus', see);
      b.addEventListener('mouseenter', see);
      b.addEventListener('mouseleave', () => (pickedShow || idle)());
      return b;
    };
    idle();
    const mid = h('div', { class: 'io-mid', 'aria-hidden': 'true' }, h('i', {}), h('b', { class: 'mo-tx' }), h('i', {}));
    mid.querySelector('.mo-tx').style.setProperty('--c', cb ? '#ffffff' : feeCss(c.cpfp?.rate ?? rate));
    const headRow = (t, n, v) => h('p', { class: 'io-h' }, h('span', {}, t, n != null ? h('em', { class: 'num', text: nf.format(n) }) : null), h('b', { class: 'num', text: `${amt(v)} ${unit}` }));
    // leyenda mínima: solo lo que de verdad aparece dibujado
    const has = k => outs.some(o => (k === 'utxo' ? o.spend && !o.spend.spent : k === 'spent' ? o.spend?.spent : o.kind === k));
    const key = [has('utxo') && ['out utxo', T`sin gastar`], has('spent') && ['out spent', T`gastada`], has('opret') && ['opret', T`dato`], has('fee') && ['fee', T`fee al minero`]].filter(Boolean);
    return h('section', { class: 'in-c' },
      h('h3', { class: 'ct' }, T`Por dentro`),
      headRow(cb ? T`Nacen` : T`Entran`, cb ? null : tx.nIn, cb ? sumOut : sumIn), tiles(ins, true),
      mid,
      headRow(T`Salen`, tx.nOut, sumOut), tiles(outs, false),
      key.length > 1 && h('p', { class: 'io-key', 'aria-hidden': 'true' }, key.map(([cls, t]) => h('span', {}, h('i', { class: 'mq ' + cls }), t))),
      read);
  }

  // ---------- privacidad: lo que deja ver esta tx (cálculo local, ver privacy.js) ----------
  // Cada hallazgo señala en el diagrama de arriba las entradas y salidas de las que habla: al
  // pasar el puntero o enfocarlo, y fijo al pulsarlo (o tocarlo). Lo señalado lleva un cerco y el
  // resto se atenúa: no depende del color. Al pulsarlo se despliega además su porqué (uno cada vez).
  function privacy(c, io, r) {
    if (!r) return null;
    const wi = r.grade !== 'buena' && !r.coinjoin ? pvWhatIf(c.tx, { spends: c.spends, uses: c.beyond?.uses })[0] : null;   // lo que más la mejoraría
    const tiles = io ? [...io.querySelectorAll('.io-t[data-io]')] : [], btns = new Map();
    const hits = f => { const set = new Set(); if (f) for (const [side, l] of [['in', f.ins], ['out', f.outs]]) for (const n of l) set.add(`${side}:${n < MAX_IO ? n : 'more'}`); return set; };
    const mark = f => { const set = hits(f); io?.classList.toggle('pv-on', set.size > 0); for (const t of tiles) t.classList.toggle('pv-hit', set.has(t.dataset.io)); };
    const pinned = () => r.findings.find(f => f.id === c.pvPick && (f.ins.length || f.outs.length)) || null;
    const where = f => { const part = (l, one, many) => (l.length ? `${l.length === 1 ? one : many} ${l.length > 6 ? T`${l.slice(0, 5).map(n => n + 1).join(', ')} y ${l.length - 5} más` : l.map(n => n + 1).join(', ')}` : ''); return [part(f.ins, T`entrada`, T`entradas`), part(f.outs, T`salida`, T`salidas`)].filter(Boolean).join('; '); };
    const item = (f, k) => {
      // con el modo aprender encendido, el porqué de cada hallazgo está a la vista sin tener que pulsarlo
      const refs = !!io && (f.ins.length || f.outs.length) > 0, open = c.pvPick === f.id || !!learn?.();
      // «Ver evidencia»: cuánto fiarse, en qué se apoya, cuándo falla y de dónde sale (privacy.js)
      const ev = f.conf && h('details', { class: 'pv-ev' }, h('summary', { text: T`Ver evidencia` }),
        h('span', { text: confText(f.conf).replace(/^./, x => x.toUpperCase()) + '.' }),
        f.clues?.length ? h('span', {}, h('b', { text: T`Pistas: ` }), f.clues.map(clueText).join(', ') + (f.against?.length ? T` (en contra: ${f.against.map(clueText).join(', ')})` : '') + '.') : null,
        f.fp && h('span', {}, h('b', { text: T`Cuándo falla: ` }), f.fp),
        f.src && h('span', {}, h('b', { text: T`Fuente: ` }), f.src + '.'));
      if (ev) {
        const summary = ev.querySelector('summary');
        summary.dataset.pvKey = 'evidence-' + f.id;
        ev.open = !!c.evidence?.has(f.id);
        ev.ontoggle = () => {
          if (!ev.isConnected) return;
          c.evidence ||= new Set();
          if (!ev.open) { c.evidence.delete(f.id); return; }
          if (c.evidence.has(f.id)) return;   // al repintar no se cambia la posición de lectura
          c.evidence.add(f.id);
          ev.scrollIntoView({ block:'nearest', behavior:reduce.matches ? 'auto' : 'smooth' });
        };
      }
      const why = h('div', { class: 'pv-why', id: 'pv-why-' + k, hidden: !open }, h('p', {}, h('b', { text: T`Qué significa: ` }), f.why),
        f.tip && h('p', {}, h('b', { text: T`Qué puedes hacer: ` }), f.tip), ev);
      const b = h('button', { type: 'button', class: 'pv-f', 'aria-expanded': String(open), 'aria-controls': why.id, title: refs ? T`Por qué, y señalarlo en el diagrama` : T`Por qué` },
        f.text, h('small', { class: 'pv-proof', text: [f.conf && confText(f.conf), refs && where(f)].filter(Boolean).join(' · ') }));
      b.dataset.pvKey = 'finding-' + f.id;
      btns.set(f, { b, why });
      if (refs) {
        b.addEventListener('mouseenter', () => mark(f));
        b.addEventListener('mouseleave', () => mark(pinned()));
        b.addEventListener('focus', () => mark(f));
        b.addEventListener('blur', () => mark(pinned()));
      }
      b.addEventListener('click', () => {
        c.pvPick = c.pvPick === f.id ? null : f.id;
        for (const [g, x] of btns) { const on = c.pvPick === g.id || !!learn?.(); x.b.setAttribute('aria-expanded', String(on)); x.why.hidden = !on; }
        mark(pinned() || (refs && (b.matches(':focus-visible') || matchMedia('(hover:hover)').matches && b.matches(':hover')) ? f : null));   // en táctil, quitarlo lo quita
        if (!c.pvPick || !refs) return;
        // si el diagrama ha quedado arriba, fuera de la vista, se baja lo que se pueda sin perder el hallazgo
        const B = body.getBoundingClientRect(), need = B.top + 6 - io.getBoundingClientRect().top, room = B.bottom - 10 - why.getBoundingClientRect().bottom;
        if (need > 0 && room > 0) body.scrollBy({ top: -Math.min(need, room), behavior: reduce.matches ? 'auto' : 'smooth' });
      });
      return h('li', { class: 'pv-' + f.sev }, b, why);
    };
    const list = r.findings.length ? h('ul', { class: 'pv-l' }, r.findings.map(item)) : null;
    mark(pinned());
    const how = h('details', { class: 'tx-more pv-how' }, h('summary', { text: T`Cómo mejorarlo` }), h('ul', {}, r.tips.map(t => h('li', { text: t }))));
    how.open = !!c.pvHow;
    how.addEventListener('toggle', () => { c.pvHow = how.open; });
    // «Análisis completo»: la nota paso a paso, el mapa de enlaces, la entropía, «qué cambiaría si…»…
    // (privacy-more.js, que solo se descarga al abrirlo; todo se calcula aquí, sin red)
    // Ya cargado, se pinta en el acto (al repintar la vista no salta nada); la primera vez, al llegar.
    const mb = h('div', { class: 'pv-mb' }), more = h('details', { class: 'tx-more pv-more' }, h('summary', { text: T`Análisis completo` }), mb);
    const put = m => { if (cur === c) { m.fill(mb, { c, tx: c.tx, r, spends: c.spends, uses: c.beyond?.uses, io }); if (!more.open) m.paint(io, null); } };
    const fill = () => (pvMore ? put(pvMore) : import('./privacy-more.js').then(m => { pvMore = m; put(m); })
      .catch(() => mb.replaceChildren(h('p', { class: 'pv-note', text: T`No se han podido cargar los detalles.` }))));
    more.open = !!c.pvMore;
    more.addEventListener('toggle', () => {
      c.pvMore = more.open;
      if (more.open) fill(); else pvMore?.paint(io, null);
    });
    if (more.open) fill();
    how.querySelector('summary').dataset.pvKey = 'how';
    more.querySelector('summary').dataset.pvKey = 'more';
    return h('section', { class: 'pv-c pv-' + r.grade, tabindex:-1, 'aria-labelledby':'pv-label' },
      h('h3', { class: 'ct', id:'pv-label' }, T`Privacidad`, h('span', { class:'pv-count', text:T`Hallazgos · ${r.findings.length}` })),
      h('p', { class: 'pv-g' }, h('i', { class: 'pv-i', 'aria-hidden': 'true' }), h('b', { text: r.label }),
        h('span', { text: r.findings.length ? T`lo que deja ver esta tx` : T`nada llamativo en esta tx` })),
      h('p', { class: 'pv-note', text: c.beyond?.uses ? T`Indicios estadísticos, no pruebas.` : T`Indicios estadísticos, no pruebas. Solo mira esta tx, no el resto de tu historial.` }),
      r.type && h('p', { class: 'pv-type' }, h('span', { text: T`Parece: ` }), h('b', { text: r.type.label }), h('span', { text: ` · ${confText(r.type.conf)}` })),
      // por qué esa nota (lo que más resta), lo que juega a favor y si los datos son dudosos
      r.weighs.length && r.fixed == null ? h('p', { class: 'pv-sum' }, h('b', { text: T`Por qué «${r.label}»: ` }), weighText(r)) : null,
      r.pros.length ? h('p', { class: 'pv-pro' }, h('b', { text: T`A favor: ` }), r.pros.join(' ')) : null,
      r.doubt ? h('p', { class: 'pv-doubt', role: 'note', text: doubtText(r.doubt) }) : null,
      list,
      wi && h('p', { class: 'pv-wi1' }, h('b', { text: T`Qué cambiaría: ` }), `${wi.text} (${wi.from} → ${wi.to}).`),
      r.tips.length ? how : null,
      more,
      beyond(c));
  }

  // «Mirar más allá»: lo único de este bloque que pregunta algo, y solo si se pide y se confirma. Le
  // pregunta al servidor principal (nunca al respaldo) cuántas veces se han usado las direcciones de
  // las entradas y del cambio probable: 6 como mucho, una vez, sin guardar nada. Quien pregunta le
  // enseña al servidor qué direcciones le interesan, y eso se dice antes, con el nombre del servidor.
  function beyond(c) {
    const st = c.beyond || (c.beyond = { phase: 'idle', uses: null });
    const targets = st.targets || beyondTargets(c.tx, c.pv);
    const sv = server?.();
    if (!sv || !src.fetchAddrUses || (!targets.length && st.phase === 'idle')) return null;
    const n = targets.length, dirs = n === 1 ? T`una dirección` : T`${n} direcciones`;
    const go = (phase, focus) => { st.phase = phase; render(false); body.querySelector(focus || '.pv-b')?.focus({ preventScroll: true }); body.querySelector('.pv-b')?.scrollIntoView({ block: 'nearest' }); };
    const btn = (text, cls, fn) => h('button', { type: 'button', class: cls, text, onclick: fn });
    const ask = async () => {
      st.targets = targets; go('loading');
      const got = await Promise.all(targets.map(a => src.fetchAddrUses(a)));
      if (cur !== c) return;
      const uses = new Map(targets.map((a, k) => [a, got[k]]).filter(([, v]) => v != null));
      if (!uses.size) return go('error', '.pv-b .pv-bb');
      st.uses = uses; st.asked = uses.size; st.reused = [...uses.values()].filter(v => v > 1).length;
      go('done');
    };
    if (st.phase === 'idle') return h('div', { class: 'pv-b' }, btn(T`Mirar más allá…`, 'pv-bb', () => go('ask', '.pv-b .pv-bb')),
      h('span', { text: T`¿se han usado más veces estas direcciones?` }));
    if (st.phase === 'ask') {
      if (sv.backup) return h('div', { class: 'pv-b ask', role: 'group', 'aria-label': T`Mirar más allá` }, h('p', { text: T`Ahora mismo responde el respaldo, y a ese no se le pregunta por direcciones.` }), h('div', { class: 'pv-ba' }, btn(T`Cerrar`, 'pv-bb', () => go('idle', '.pv-b .pv-bb'))));
      const text = sv.own
        ? T`Se le preguntará a ${sv.name}, el servidor que tú elegiste, cuántas veces se han usado ${dirs} de esta tx (entradas y cambio). Aquí no se guarda nada.`
        : T`${sv.name} no es tu servidor: si preguntas, sabrá que te interesan ${dirs} de esta tx (entradas y cambio). Aquí no se guarda nada.`;
      return h('div', { class: 'pv-b ask', role: 'group', 'aria-label': T`Mirar más allá` }, h('p', { text }),
        h('div', { class: 'pv-ba' }, sv.own ? [btn(T`Preguntar`, 'pv-bb main', ask), btn(T`Cancelar`, 'pv-bb', () => go('idle', '.pv-b .pv-bb'))]
          : [btn(T`Cancelar`, 'pv-bb main', () => go('idle', '.pv-b .pv-bb')), btn(T`Preguntar igualmente`, 'pv-bb', ask)]));
    }
    if (st.phase === 'loading') return h('div', { class: 'pv-b', role: 'status', tabindex: '-1' }, h('span', { text: T`Preguntando a ${sv.name}…` }));
    if (st.phase === 'error') return h('div', { class: 'pv-b' }, h('span', { text: T`${sv.name} no ha respondido.` }), btn(T`Reintentar`, 'pv-bb', ask));
    return h('div', { class: 'pv-b', role: 'status', tabindex: '-1' }, h('span', { text: T`Más allá de esta tx, según ${sv.name}: ${st.asked === 1 ? (st.reused ? T`la dirección consultada se ha usado más de una vez.` : T`la dirección consultada solo se ha usado aquí.`) : T`de ${st.asked} direcciones, ${st.reused ? (st.reused === 1 ? T`una se ha usado más de una vez.` : T`${st.reused} se han usado más de una vez.`) : T`ninguna se ha usado más de una vez.`}`}` }));
  }

  // ---------- familia sin confirmar (CPFP): también son cuadrados ----------
  function family(c) {
    const r = c.cpfp;
    if (!r || !(r.ancestors.length || r.descendants.length)) return null;
    const sq = (a, who) => {
      const rate = a.weight ? a.fee / (a.weight / 4) : 0;
      const b = h('button', { type: 'button', class: 'fam-q', title: `${who}: ${legendRate(rate)} sat/vB · ${short(a.txid)}`, 'aria-label': T`${who} ${a.txid}, ${legendRate(rate)} sat/vB. Abrir`, onclick: () => open(a.txid) });
      b.style.setProperty('--c', feeCss(rate));
      return b;
    };
    const me = h('i', { class: 'fam-q me', title: T`Esta transacción` }); me.style.setProperty('--c', feeCss(feeRate(c.tx)));
    return h('section', { class: 'fam' },
      h('h3', { class: 'ct', title: T`Las hijas pagan por sus madres (CPFP)` }, T`Familia`),
      h('div', { class: 'fam-row' }, r.ancestors.map(a => sq(a, T`Ancestro`)), r.ancestors.length ? h('u', { text: '›' }) : null, me,
        r.descendants.length ? h('u', { text: '›' }) : null, r.descendants.map(a => sq(a, T`Descendiente`))),
      r.rate != null && h('p', { class: 'fam-t' }, T`Juntas: `, h('b', { class: 'num', text: legendRate(r.rate) }), ' sat/vB'));
  }

  // ---------- eventos ----------
  $('txv-x').onclick = () => close();
  copyBtn.onclick = () => {
    const done = ok => {
      copyBtn.classList.toggle('ok', ok); copyBtn.classList.toggle('ko', !ok);
      copyBtn.title = ok ? T`Copiado` : T`No se pudo copiar`; copyBtn.setAttribute('aria-label', copyBtn.title);
      clearTimeout(copyBtn.t);
      copyBtn.t = setTimeout(() => { copyBtn.classList.remove('ok', 'ko'); copyBtn.title = T`Copiar el txid`; copyBtn.setAttribute('aria-label', copyBtn.title); }, 1600);
    };
    if (navigator.clipboard && cur) navigator.clipboard.writeText(cur.txid).then(() => done(true), () => done(false)); else done(false);
  };
  // Compartir: el enlace a esta tx (hoja de compartir del sistema si la hay; si no, al portapapeles).
  // El enlace lo arma main.js y nunca lleva un servidor privado (?api= de un nodo propio o local).
  const shareBtn = $('txv-share');
  shareBtn.onclick = async () => {
    if (!cur) return;
    const link = shareUrl(cur.txid), say = (t, cls) => {
      shareBtn.textContent = t; shareBtn.className = cls;
      clearTimeout(shareBtn.t); shareBtn.t = setTimeout(() => { shareBtn.textContent = T`Compartir`; shareBtn.className = ''; }, 1800);
    };
    if (navigator.share && narrow.matches) { try { await navigator.share({ title: T`Transacción de Bitcoin · Live·Blocks`, url: link }); } catch { /* cancelado */ } return; }
    try { await navigator.clipboard.writeText(link); say(T`Enlace copiado ✓`, 'ok'); } catch { say(T`No se pudo copiar`, 'ko'); }
  };
  imgBtn.onclick = () => onImage?.();
  // Antes de seguir una tx con el mempool.space público como servidor: seguirla repite la consulta (tu IP y el
  // txid) cada ~30 s en un servidor que no es tuyo. Se dice y se pide confirmación; con tu nodo o el de por defecto, no.
  function pubCard(c) {
    const sv = server?.(), name = sv?.name || 'mempool.space';
    const go = h('button', { type: 'button', class: 'btn', text: T`Seguir de todos modos`, onclick: () => { c.pubAsk = false; c.pubOk = true; render(false); follow(); } });
    const no = h('button', { type: 'button', class: 'btn alt', text: T`Cancelar`, onclick: () => { c.pubAsk = false; render(false); watchBtn.focus({ preventScroll: true }); } });
    const title = T`${name} es un servidor público`;
    return h('div', { class: 'pc pw', role: 'alertdialog', 'aria-label': title },
      h('b', { text: title }),
      sv?.backup ? h('p', { text: T`Tu servidor no responde: ahora contesta el respaldo.` }) : null,
      h('p', { text: T`Seguirla le envía tu IP y este txid cada ~30 s hasta que se confirme. Con tu nodo (⚙ → Servidor) no lo ve nadie más.` }),
      h('div', { class: 'pc-a' }, go, no));
  }
  // Seguir / dejar de seguir (lista local, máx. 20)
  watchBtn.onclick = () => {
    if (!cur?.tx || scene.discrete) return;
    setPreview(false);  // el aviso del servidor y las opciones de seguimiento van en la ficha completa
    if (server?.()?.pub && !watch?.has(cur.txid) && !cur.pubOk) {          // servidor público: primero se avisa
      cur.pubAsk = true; render(false);
      const w = body.querySelector('.pw'); w?.querySelector('.btn')?.focus({ preventScroll: true }); w?.scrollIntoView({ block: 'nearest' });
      return;
    }
    follow();
  };
  function follow() {
    if (!cur?.tx) return;
    const v = view(cur), r = watch.toggle(cur.txid, { rate: v.eff, fee: v.fee, vsize: v.vsize, confirmed: v.status.confirmed, height: v.status.height, hash: v.status.hash });
    clearTimeout(watchBtn.t); watchBtn.t = 0;
    if (r === 'on') bell?.followed?.(cur.txid);              // con «avisar siempre así», se activa solo (el permiso, en este mismo gesto)
    if (r === 'full') { watchBtn.textContent = T`Máximo 20: quita alguna`; watchBtn.t = setTimeout(() => { watchBtn.t = 0; if (cur) head(); }, 2200); return; }
    head();
    if (r === 'on') cur.pc?.reveal(false);                   // la tarjeta del aviso, a la vista (sin quitarle el foco a «Seguir»)
  }
  bellBtn.onclick = () => { if (cur && bell?.quick?.(cur.txid)) { cur.pc?.reveal(false); return; } if (cur?.pc) cur.pc.reveal(true); else if (cur) bell?.open?.(cur.txid); };
  idEl.onclick = () => {                            // el txid, abreviado o entero
    const full = idEl.getAttribute('aria-expanded') !== 'true';
    idEl.setAttribute('aria-expanded', String(full));
    idEl.textContent = full ? cur.txid : short(cur.txid, 12, 12);
  };
  const shortScreen = matchMedia('(orientation:landscape) and (max-height:520px) and (max-width:1000px)');
  const detail = $('txv-details');
  function reframe() {
    const e = scene.mark?.e;
    const shift = e && cur && sheet.matches && !shortScreen.matches && root.classList.contains('preview')
      ? Math.max(0, stage.getBoundingClientRect().top + (scene.assembly?.position(e) || scene.screenOf(e)).y + 28 - (innerHeight - root.offsetHeight)) : 0;
    stage.style.setProperty('--lift', -Math.round(shift) + 'px');
  }
  function setPreview(on) {
    root.classList.toggle('preview', on);
    $('txv-grab').setAttribute('aria-label', on && !cur?.near ? T`Detalles` : T`Cerrar la transacción`);
    detail.textContent = on ? T`Detalles` : T`Resumen`;
    detail.setAttribute('aria-expanded', String(!on));
    body.scrollTop = 0;
    requestAnimationFrame(reframe);
  }
  detail.onclick = () => {
    if (cur?.near) {
      if (!scene.discrete) open(cur.txid,{full:true});
    } else setPreview(!root.classList.contains('preview'));
  };
  new ResizeObserver(reframe).observe(root);
  addEventListener('resize', () => { if (cur) requestAnimationFrame(() => side(true)); });
  let grabY;
  root.addEventListener('touchstart', ev => { grabY = ev.touches.length === 1 ? ev.touches[0].clientY : null; }, { passive:true });
  root.addEventListener('touchend', ev => {
    if (!cur?.near && grabY != null && root.classList.contains('preview') && grabY - ev.changedTouches[0].clientY > 32) setPreview(false);
    grabY = null;
  }, { passive:true });
  $('txv-grab').onclick = () => !cur?.near && root.classList.contains('preview') ? setPreview(false) : close();
  // En móvil es una hoja con velo: tocar fuera la cierra, y ese toque no abre nada de debajo.
  const sheet = matchMedia('(max-width:760px)');
  document.addEventListener('pointerdown', ev => {
    if (!cur || !sheet.matches || root.contains(ev.target) || !$('tools').hidden || ev.target.closest?.('dialog')) return;
    swallow(ev); close();
  }, true);
  // foco atrapado: Tab da la vuelta dentro del panel
  root.addEventListener('keydown', ev => {
    if (ev.key !== 'Tab') return;
    const f = [...root.querySelectorAll('button:not([tabindex="-1"]), a[href], summary')].filter(el => el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1], at = document.activeElement;
    if (ev.shiftKey && (at === first || at === root)) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && at === last) { ev.preventDefault(); first.focus(); }
  });

  return {
    open, close,
    get isOpen() { return !!cur; },
    get txid() { return cur?.txid || null; },
    // la escala de color ha cambiado: se repinta lo que lleve color de fee
    recolor() { if (cur?.phase === 'ok') render(false); },
    // Lo que la tarjeta para compartir necesita saber de la tx abierta (o null si no hay)
    card() {
      if (!cur || cur.phase !== 'ok') return null;
      const v = demo ? demoTx(cur) : view(cur);
      if (!v) return null;
      const st = v.status || {}, t = tip();
      return { txid: cur.txid, cb: !!v.cb, rate: v.eff, fee: v.fee, vsize: v.vsize, value: v.sumOut ?? v.value ?? null, confirmed: !!st.confirmed, height: st.height ?? null,
        confs: st.confirmed && st.height != null && t != null ? Math.max(1, t - st.height + 1) : 0, pos: st.confirmed ? null : position(v.eff) };
    },
    // la lista de seguidas ha cambiado (p. ej. desde el menú): el botón se pone al día
    onWatch,
    // el aviso con la app cerrada ha cambiado (activándose, activo, un fallo, una prueba): la 🔔 y su tarjeta
    onPush() { if (cur && cur.phase === 'ok') head(); },
    onLearn() { if (cur) render(false); },                    // el modo aprender despliega (o recoge) los porqués
    // cada segundo: la tx puede haber aparecido en pantalla, haberse movido o (demo) minado
    tick() {
      if (!cur) return;
      if (!scene.mark || !scene.isLive(scene.mark.e)) mark();
      $('txv-lens').hidden = !scene.assembly?.canFollow(cur.txid);
      side();
      if (demo && cur.phase === 'ok') { const e = scene.find(cur.txid, false)?.e; if (!e || scene.where(e) !== cur.where) { const v = demoTx(cur); if (v) { head(v); life(cur, v, false); } else render(false); } }
    },
    // bloque nuevo: ¿se ha confirmado? (y las confirmaciones de una ya confirmada suben)
    onBlock() {
      if (!cur || cur.phase !== 'ok' || demo) return;
      if (cur.tx.status.confirmed) { cur.boom = false; head(); life(cur, view(cur), false); } else schedule(1500);
    },
    // cambia la estimación de los próximos bloques: se actualiza la posición de una sin confirmar
    onProjected() {
      if (!cur || cur.phase !== 'ok' || demo || cur.tx.status.confirmed || !cur.life) return;
      life(cur, view(cur), false);
    },
  };
}
