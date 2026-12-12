// Vídeo local de la escena: unos segundos del lienzo (mempool y bloque) con una franja al pie que
// dice qué se ve y dónde. Todo ocurre en el navegador: canvas.captureStream() + MediaRecorder, el
// archivo sale de un blob: y no se sube ni se guarda nada. Como mucho 30 fps y 1080p. La franja
// solo lleva el dominio público del sitio, nunca el servidor al que estás conectado.
import { nf, fix } from './format.js';
import { T, N, tr } from './i18n.js';

const SITE = 'live-blocks.polarzero.dev';
const TYPES = [['video/mp4;codecs=avc1.42E01E', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm;codecs=vp8', 'webm'], ['video/webm', 'webm'], ['video/mp4', 'mp4']];
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Code", Menlo, Consolas, "Liberation Mono", monospace';
const MONTHS = [N`ene`, N`feb`, N`mar`, N`abr`, N`may`, N`jun`, N`jul`, N`ago`, N`sep`, N`oct`, N`nov`, N`dic`];
const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const even = v => Math.max(2, Math.round(v / 2) * 2);
const utc = d => `${d.getUTCDate()} ${tr(MONTHS[d.getUTCMonth()])} ${d.getUTCFullYear()} · ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;

// El formato que este navegador sabe grabar ([tipo MIME, extensión]) o null para ofrecer la tarjeta PNG.
export function videoType() {
  if (typeof MediaRecorder !== 'function' || typeof HTMLCanvasElement === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
  return TYPES.find(([t]) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || null;
}

// El bloque de la llegada queda congelado en un lienzo independiente. Solo pasan la altura,
// el modo y las celdas públicas del bloque. No hay etiquetas, direcciones ni txs seguidas.
function blockCard(scene, portrait, height, mode) {
  const canvas = document.createElement('canvas');
  canvas.width = portrait ? 720 : 1280; canvas.height = portrait ? 1280 : 720;
  const c = canvas.getContext('2d', { alpha: false }), block = scene.block;
  const x = portrait ? 68 : 704, room = canvas.width - x - 60;
  const text = (s, y, font, color) => { c.fillStyle = color; c.font = font; c.fillText(s, x, y, room); };
  c.fillStyle = '#08080b'; c.fillRect(0, 0, canvas.width, canvas.height);
  text('LIVE·BLOCKS', portrait ? 100 : 113, '800 27px ' + SANS, '#fff4da');
  c.fillStyle = '#f7931a'; c.fillRect(x, portrait ? 125 : 138, 56, 4);
  text([T`Bloque`, mode].filter(Boolean).join(' · '), portrait ? 202 : 221, '700 27px ' + SANS, '#ffb347');
  text('#' + nf.format(height), portrait ? 282 : 313, '800 77px ' + MONO, '#f5f1e8');
  text(T`${nf.format(block.ents.length)} txs`, portrait ? 990 : 385, '700 38px ' + MONO, '#ffb347');
  text(T`Cada cuadrado es una transacción.`, portrait ? 1045 : 446, '500 25px ' + SANS, '#ddd9d1');
  text(block.estimated ? T`Tamaños estimados en bytes virtuales.` : T`Más área, más bytes virtuales.`, portrait ? 1083 : 484, '500 25px ' + SANS, '#ddd9d1');
  text(utc(new Date()), portrait ? 1173 : 589, '500 22px ' + MONO, '#aea89d');
  text(SITE, portrait ? 1210 : 625, '600 23px ' + SANS, '#f5f1e8');

  const left = 68, top = portrait ? 354 : 98, side = 560;
  const cell = side / Math.max(block.rows, Math.round(scene.blockRect?.w / scene.bcell) || 200);
  const tiles = block.ents.map(({ gx, gy, cells, col }) => ({
    x: left + Math.round(gx * cell), y: top + Math.round(gy * cell),
    s: Math.max(1, Math.round((gx + cells) * cell) - Math.round(gx * cell) - 1), col,
  }));
  const face = (points, color) => {
    c.fillStyle = color; c.beginPath();
    for (const [u, v] of points) c.lineTo(left + u, top + v);
    c.closePath(); c.fill();
  };
  face([[0, 0], [22, -22], [side + 22, -22], [side, 0]], '#db8734');
  face([[side, 0], [side + 22, -22], [side + 22, side - 22], [side, side]], '#783714');
  c.strokeStyle = '#ffb347'; c.strokeRect(left - 2, top - 2, side + 4, side + 4);
  // La misma llegada en cualquier pantalla. La onda de cuadrados avanza por orden de tarifa.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function paint(p) {
    c.fillStyle = '#101015'; c.fillRect(left, top, side, side);
    const end = still ? tiles.length : Math.ceil(Math.min(1, 0.03 + p * 1.55) * tiles.length);
    const active = still ? 0 : Math.max(0, (1 - p * 1.55) * 0.15);
    for (let i = 0; i < end; i++) {
      const t = tiles[i], rise = active && Math.max(0, 1 - (end - i) / (active * tiles.length));
      c.fillStyle = t.col;
      c.fillRect(t.x, t.y + Math.min(top + side - t.y - t.s, Math.round(42 * rise * rise)), t.s, t.s);
    }
  }
  return { canvas, paint };
}

// scene: la escena (su lienzo, .cv). box: el aviso de grabación. info(): { height, txs, demo }.
// locked(): pantalla bloqueada (no se graba). say(texto): nota breve.
// tell(texto): para lectores de pantalla. rest(): a dónde vuelve el foco al descartar.
export function createVideo({ scene, box, info, locked, say, tell, rest, seconds = 10 }) {
  const type = videoType();
  const dot = el('i', 'rec-d'), txt = el('span', 'rec-t'), bStop = el('button', '', T`Parar`), bSave = el('button', 'primary', T`Descargar`), bX = el('button', 'x', '×');
  for (const b of [bStop, bSave, bX]) b.type = 'button';
  bX.title = T`Descartar`;
  box.replaceChildren(dot, txt, bStop, bSave, bX);
  let rec = null, stream = null, raf = 0, tick = 0, t0 = 0, blob = null, name = '', armed = null, version = 0;
  let reservedHeight = null;
  const mode = I => [I.demo && T`Demo`, (I.replay ?? scene.replay) && T`Repetición`].filter(Boolean).join(' · ');

  function ui() {
    box.hidden = !rec && !blob && !armed;
    box.classList.toggle('on', !!rec);
    bStop.hidden = !rec && !armed; bSave.hidden = bX.hidden = !blob || !!rec;
    bStop.textContent = armed ? T`Cancelar` : T`Parar`;
    bSave.textContent = blob?.type === 'image/png' ? T`Descargar PNG` : T`Descargar`;
    bX.setAttribute('aria-label', blob?.type === 'image/png' ? T`Descartar` : T`Descartar el vídeo`);
    if (armed) {
      const target = reservedHeight == null ? T`Próximo bloque` : '#' + nf.format(reservedHeight);
      txt.replaceChildren(el('span', 'rec-w', target + ' · '), (type ? '' : 'PNG ') + (armed === 'portrait' ? '9:16' : '16:9'));
    }
    else if (rec) txt.replaceChildren(el('span', 'rec-w', T`Grabando · `), `${Math.max(0, Math.ceil(seconds - (performance.now() - t0) / 1000))} s`);
    else if (blob) txt.replaceChildren(el('span', 'rec-w', T`Listo · `), blob.size >= 1e6 ? fix(blob.size / 1e6, 1) + ' MB' : Math.max(1, Math.round(blob.size / 1e3)) + ' kB');
  }
  function discard() {
    const had = box.contains(document.activeElement);
    version++; armed = null; reservedHeight = null; blob = null;
    if (rec) { stop(); rec = null; }
    ui(); if (had) rest?.();
  }

  // La franja: el logo, qué se ve (en el orden en que está en pantalla), la fecha y el dominio.
  function strip(c, W, y, h, u) {
    const I = info(), badge = mode(I), pad = 14 * u, mid = y + h / 2, narrow = W < 900 * u;
    c.fillStyle = '#0a0a0b'; c.fillRect(0, y, W, h);
    c.fillStyle = '#2b2b31'; c.fillRect(0, y, W, Math.max(1, Math.round(u)));
    const q = 6 * u, g = 2 * u, lx = pad, ly = mid - q - g / 2;                       // el logo: cuatro cuadrados
    [['#f7931a', 0, 0], ['#ffd27a', 1, 0], ['#b23fb5', 0, 1], ['#ffb347', 1, 1]].forEach(([col, i, j]) => { c.fillStyle = col; c.fillRect(lx + i * (q + g), ly + j * (q + g), q, q); });
    c.textBaseline = 'middle'; c.textAlign = 'left';
    let x = lx + 2 * q + g + 10 * u;
    c.font = `800 ${13 * u}px ${SANS}`; c.fillStyle = '#f5f1e8';
    if (!narrow) { c.fillText('LIVE·BLOCKS', x, mid); x += c.measureText('LIVE·BLOCKS').width + 16 * u; }
    const what = T`Mempool${I.txs ? ' ' + nf.format(I.txs) + T` txs` : ''} ${scene.vertical ? '↓' : '→'} bloque ${I.height != null ? '#' + nf.format(I.height) : ''}${badge ? ' · ' + badge : ''}`;
    c.font = `600 ${12 * u}px ${MONO}`; c.fillStyle = '#ffb347';
    c.fillText(what, x, narrow ? mid - 8 * u : mid, W - x - pad - (narrow ? 0 : 340 * u));
    c.font = `500 ${11 * u}px ${SANS}`; c.fillStyle = '#aea89d';
    if (narrow) c.fillText(`${utc(new Date())} · ${SITE}`, x, mid + 9 * u);
    else { c.textAlign = 'right'; c.fillText(`${utc(new Date())}   ·   ${SITE}`, W - pad, mid); c.textAlign = 'left'; }
  }

  // Los rótulos de la página no están en el lienzo: en el vídeo, dos discretos para saber qué es qué.
  // top: cuánto se ha recortado por arriba (px de página). u: px del vídeo por px de página.
  function captions(c, top, u) {
    const P = scene.poolRect, B = scene.blockRect || scene.slot, I = info();
    if (!P || !B) return;
    const tag = (t, n, x, y) => {
      c.textBaseline = 'alphabetic'; c.textAlign = 'left';
      c.font = `800 ${11 * u}px ${SANS}`; c.fillStyle = '#f5f1e8';
      try { c.letterSpacing = `${1.6 * u}px`; } catch { /* sin letterSpacing: sale más junto */ }
      c.fillText(t, x * u, (y - top) * u);
      const w = c.measureText(t).width;
      try { c.letterSpacing = '0px'; } catch { /* idem */ }
      if (n) { c.font = `800 ${13 * u}px ${MONO}`; c.fillStyle = '#f7931a'; c.fillText(n, x * u + w + 8 * u, (y - top) * u); }
    };
    if (!scene.vertical) { tag('MEMPOOL', '', P.x, Math.min(P.y, B.y) - 22); tag(T`BLOQUE`, I.height != null ? '#' + nf.format(I.height) : '', B.x, Math.min(P.y, B.y) - 22); }
    else {
      tag('MEMPOOL', '', P.x, P.y - 22);
      if (B.x > P.x + 90) { tag(T`BLOQUE`, '', P.x, B.y + 16); if (I.height != null) tag('', '#' + nf.format(I.height), P.x - 8, B.y + 38); }   // el bloque a un lado: su rótulo, a la izquierda
      else tag(T`BLOQUE`, I.height != null ? '#' + nf.format(I.height) : '', B.x, B.y - 22);
    }
  }

  // La escena avisa justo antes de pintar las marcas personales, incluso en una repetición.
  // Para la foto basta un fotograma. Para el vídeo se escucha solo mientras dura la grabación.
  function sceneShot(photo) {
    const src = scene.cv, dpr = scene.dpr || 1, sh0 = Math.round(46 * dpr);
    const y0 = Math.round(Math.max(0, Math.min(scene.poolRect?.y ?? 0, scene.blockRect?.y ?? scene.slot?.y ?? 0) - 44) * dpr), sh = src.height - y0;
    const long = Math.max(src.width, sh + sh0), short = Math.min(src.width, sh + sh0);
    const k = photo ? Math.min(1, 4096 / long) : Math.min(1, 1920 / long, 1080 / short), round = photo ? Math.round : even;
    const canvas = document.createElement('canvas'), W = canvas.width = round(src.width * k), H = canvas.height = round((sh + sh0) * k);
    const hs = Math.round(sh0 * k), c = canvas.getContext('2d', { alpha: false });
    const before = scene.publicFrame;
    let last = -1e9;
    scene.publicFrame = source => {
      const now = performance.now();
      if (now - last < (scene.lag > 26 ? 64 : 31)) return;
      last = now;
      c.fillStyle = '#050505'; c.fillRect(0, 0, W, H - hs);
      c.drawImage(source, 0, y0, source.width, sh, 0, 0, W, H - hs);
      captions(c, y0 / dpr, dpr * k);
      strip(c, W, H - hs, hs, dpr * k);
    };
    try { scene.draw(performance.now()); }
    finally { if (photo) scene.publicFrame = before; }
    return { canvas };
  }

  function arm(format) {
    if (locked?.() || rec || !['portrait', 'landscape'].includes(format)) return false;
    discard(); armed = format; ui();
    const message = type ? T`Esperando el próximo bloque. Mantén visible esta pestaña.`
      : T`Sin vídeo en este navegador. El próximo bloque se guardará como tarjeta PNG.`;
    say?.(message); tell?.(message);
    bStop.focus({ preventScroll: true });
    return true;
  }

  function ready(data, filename, id) {
    if (id !== version || locked?.()) return;
    blob = data; name = filename; ui();
    if (!blob) { say?.(T`No se pudo crear la imagen.`); return; }
    tell?.(blob.type === 'image/png' ? T`Tarjeta PNG lista para descargar.` : T`Vídeo listo. Puedes descargarlo.`);
    const a = document.activeElement;
    if (!a || a === document.body || box.contains(a) || !a.isConnected || a.hidden) bSave.focus({ preventScroll: true });
  }

  // Se reserva al recibir el aviso, antes de pedir el resumen. La espera sigue siendo cancelable.
  function reserveArrival(height) {
    if (!armed || reservedHeight != null || locked?.() || !Number.isSafeInteger(height) || height < 0) return null;
    reservedHeight = height; ui();
    return version;
  }

  function nextBlock(block = scene.block) {
    if (!armed || locked?.() || rec) return false;
    const height = block?.meta?.height ?? info().height;
    if (!Number.isSafeInteger(height) || height < 0 || !block?.ents?.length || (reservedHeight != null && reservedHeight !== height)) return false;
    const portrait = armed === 'portrait';
    armed = null; reservedHeight = null;
    try { return record(blockCard({block}, portrait, height, mode(block === scene.block ? info() : {...info(), replay:false})), height); }
    catch { ui(); say?.(T`No se pudo crear la imagen.`); return false; }
  }

  function start() {
    if (!type || rec || armed || document.hidden || locked?.()) return false;
    discard();
    try { return record(sceneShot(false), info().height); }
    catch { halt(); ui(); say?.(T`Este navegador no pudo empezar la grabación.`); return false; }
  }

  function record({ canvas, paint }, height) {
    const id = version, d = new Date(), stamp = d.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    const base = `live-blocks-${height ?? 'mempool'}-${stamp}`;
    const png = () => {
      ui(); paint(1);
      canvas.toBlob(b => ready(b, base + '.png', id), 'image/png');
      return true;
    };
    if (paint && (!type || document.hidden)) return png();
    try {
      t0 = performance.now();
      if (paint) {
        let last = -1e9;
        const frame = now => {
          raf = requestAnimationFrame(frame);
          if (now - last < (scene.lag > 26 ? 64 : 31)) return;
          last = now; paint(Math.max(0, (now - t0) / (seconds * 1000)));
        };
        frame(t0);
      }
      stream = canvas.captureStream(30);
      rec = new MediaRecorder(stream, { mimeType: type[0], videoBitsPerSecond: 6e6 });
      const chunks = [];
      let failed = false;
      rec.ondataavailable = ev => { if (ev.data?.size) chunks.push(ev.data); };
      rec.onerror = () => { if (id === version) { failed = true; stop(); } };
      rec.onstop = () => {
        if (id !== version) return;
        halt(); rec = null;
        if (failed || !chunks.length) {
          if (paint) png(); else { ui(); say?.(T`No se pudo grabar el vídeo.`); }
          return;
        }
        ready(new Blob(chunks, { type: type[0].split(';')[0] }), base + '.' + type[1], id);
      };
      rec.start();
      tick = setInterval(() => {
        if (performance.now() - t0 >= seconds * 1000) stop();
        else { if (!paint) scene.dirty = true; ui(); }
      }, 250);
      ui(); tell?.(T`Grabando ${seconds} segundos de vídeo.`);
      if (!paint) bStop.focus({ preventScroll: true });
      return true;
    } catch {
      halt(); rec = null;
      if (paint) return png();
      ui(); say?.(T`Este navegador no pudo empezar la grabación.`); return false;
    }
  }

  function photo() {
    if (locked?.()) return false;
    try {
      const { canvas } = sceneShot(true), I = info();
      canvas.toBlob(b => {
        if (!b || locked?.()) { say?.(T`No se pudo crear la imagen.`); return; }
        download(b, `live-blocks-escena-${I.height ?? 'mempool'}.png`);
        say?.(T`Captura guardada ✓`); lastPhoto = { w: canvas.width, h: canvas.height, size: b.size };
      }, 'image/png');
      return true;
    } catch { say?.(T`No se pudo crear la imagen.`); return false; }
  }
  let lastPhoto = null;
  function halt() {
    scene.publicFrame = null;
    cancelAnimationFrame(raf); clearInterval(tick);
    stream?.getTracks().forEach(t => t.stop()); stream = null;
  }
  function stop() {
    if (armed) { discard(); return; }
    if (!rec) return;
    const r = rec; halt();
    try { if (r.state !== 'inactive') r.stop(); } catch { rec = null; ui(); }
  }
  function download(data, filename) {
    const url = URL.createObjectURL(data), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  bStop.onclick = stop;
  bX.onclick = discard;
  bSave.onclick = () => { if (blob && !locked?.()) download(blob, name); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && rec) stop(); });
  ui();
  return { supported: !!type, ext: type?.[1] || '', get isOn() { return !!rec; }, get armed() { return armed; }, get armId() { return version; },
    get blob() { return blob; }, get lastPhoto() { return lastPhoto; }, start, stop, discard, photo, arm, reserveArrival, nextBlock };
}
