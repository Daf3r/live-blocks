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

// El formato que este navegador sabe grabar ([tipo MIME, extensión]) o null: sin él no hay botón.
export function videoType() {
  if (typeof MediaRecorder !== 'function' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
  return TYPES.find(([t]) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || null;
}

// scene: la escena (su lienzo, .cv). box: el aviso de grabación. info(): { height, txs, demo }.
// locked(): pantalla bloqueada (no se graba). say(texto): nota breve.
// tell(texto): para lectores de pantalla. rest(): a dónde vuelve el foco al descartar.
export function createVideo({ scene, box, info, locked, say, tell, rest, seconds = 10 }) {
  const type = videoType();
  const dot = el('i', 'rec-d'), txt = el('span', 'rec-t'), bStop = el('button', '', T`Parar`), bSave = el('button', 'primary', T`Descargar`), bX = el('button', 'x', '×');
  for (const b of [bStop, bSave, bX]) b.type = 'button';
  bX.setAttribute('aria-label', T`Descartar el vídeo`); bX.title = T`Descartar`;
  box.replaceChildren(dot, txt, bStop, bSave, bX);
  let rec = null, stream = null, raf = 0, tick = 0, t0 = 0, chunks = [], blob = null, name = '';

  function ui() {
    box.hidden = !rec && !blob;
    box.classList.toggle('on', !!rec);
    bStop.hidden = !rec; bSave.hidden = bX.hidden = !blob || !!rec;
    if (rec) txt.replaceChildren(el('span', 'rec-w', T`Grabando · `), `${Math.max(0, Math.ceil(seconds - (performance.now() - t0) / 1000))} s`);   // en móvil, solo la cuenta
    else if (blob) txt.replaceChildren(el('span', 'rec-w', T`Listo · `), blob.size >= 1e6 ? fix(blob.size / 1e6, 1) + ' MB' : Math.max(1, Math.round(blob.size / 1e3)) + ' kB');   // en móvil, solo el tamaño
  }
  function discard() { const had = box.contains(document.activeElement); blob = null; chunks = []; ui(); if (had) rest?.(); }

  // La franja: el logo, qué se ve (en el orden en que está en pantalla), la fecha y el dominio.
  function strip(c, W, y, h, u) {
    const I = info(), pad = 14 * u, mid = y + h / 2, narrow = W < 900 * u;
    c.fillStyle = '#0a0a0b'; c.fillRect(0, y, W, h);
    c.fillStyle = '#2b2b31'; c.fillRect(0, y, W, Math.max(1, Math.round(u)));
    const q = 6 * u, g = 2 * u, lx = pad, ly = mid - q - g / 2;                       // el logo: cuatro cuadrados
    [['#f7931a', 0, 0], ['#ffd27a', 1, 0], ['#b23fb5', 0, 1], ['#ffb347', 1, 1]].forEach(([col, i, j]) => { c.fillStyle = col; c.fillRect(lx + i * (q + g), ly + j * (q + g), q, q); });
    c.textBaseline = 'middle'; c.textAlign = 'left';
    let x = lx + 2 * q + g + 10 * u;
    c.font = `800 ${13 * u}px ${SANS}`; c.fillStyle = '#f5f1e8';
    if (!narrow) { c.fillText('LIVE·BLOCKS', x, mid); x += c.measureText('LIVE·BLOCKS').width + 16 * u; }
    const what = T`Mempool${I.txs ? ' ' + nf.format(I.txs) + T` txs` : ''} ${scene.vertical ? '↓' : '→'} bloque ${I.height != null ? '#' + nf.format(I.height) : ''}${I.demo ? ' · demo' : ''}`;
    c.font = `600 ${12 * u}px ${MONO}`; c.fillStyle = '#ffb347';
    c.fillText(what, x, narrow ? mid - 8 * u : mid);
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

  function start() {
    if (!type || rec || locked?.()) return false;
    discard();
    try {
      const src = scene.cv, dpr = scene.dpr || 1, sh0 = Math.round(46 * dpr);
      // el margen de arriba del lienzo es el sitio de los rótulos de la página (que no se graban): se recorta
      const y0 = Math.round(Math.max(0, Math.min(scene.poolRect?.y ?? 0, scene.blockRect?.y ?? scene.slot?.y ?? 0) - 44) * dpr), sh = src.height - y0;
      const long = Math.max(src.width, sh + sh0), short = Math.min(src.width, sh + sh0), k = Math.min(1, 1920 / long, 1080 / short);
      const aux = document.createElement('canvas'), W = aux.width = even(src.width * k), H = aux.height = even((sh + sh0) * k), hs = Math.round(sh0 * k), c = aux.getContext('2d', { alpha: false });
      let last = -1e9;
      const frame = now => {
        raf = requestAnimationFrame(frame);
        if (now - last < (scene.lag > 26 ? 64 : 31)) return;   // 30 fps; si el equipo ya va justo pintando la escena, 15
        last = now;
        c.fillStyle = '#050505'; c.fillRect(0, 0, W, H - hs);
        c.drawImage(src, 0, y0, src.width, sh, 0, 0, W, H - hs);
        captions(c, y0 / dpr, dpr * k);
        strip(c, W, H - hs, hs, dpr * k);
      };
      frame(performance.now());
      stream = aux.captureStream(30);
      rec = new MediaRecorder(stream, { mimeType: type[0], videoBitsPerSecond: 6e6 });
      const I = info(), d = new Date();
      name = `live-blocks-${I.height ?? 'mempool'}-${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}.${type[1]}`;
      rec.ondataavailable = ev => { if (ev.data?.size) chunks.push(ev.data); };
      rec.onerror = () => { stop(); say?.(T`No se pudo grabar el vídeo.`); };
      rec.onstop = () => {
        blob = chunks.length ? new Blob(chunks, { type: type[0].split(';')[0] }) : null;
        chunks = []; rec = null; ui();
        if (!blob) { say?.(T`No se pudo grabar el vídeo.`); return; }
        tell?.(T`Vídeo listo. Puedes descargarlo.`);
        const a = document.activeElement;                    // el foco pasa a «Descargar» solo si estaba aquí o en ningún sitio
        if (!a || a === document.body || box.contains(a) || !a.isConnected || a.hidden) bSave.focus({ preventScroll: true });
      };
      t0 = performance.now(); rec.start();
      tick = setInterval(() => { if (performance.now() - t0 >= seconds * 1000) stop(); else ui(); }, 250);
      ui();
      tell?.(T`Grabando ${seconds} segundos de vídeo.`);
      bStop.focus({ preventScroll: true });                  // con teclado: Enter para parar
      return true;
    } catch { halt(); rec = null; ui(); say?.(T`Este navegador no pudo empezar la grabación.`); return false; }
  }
  // Captura PNG de la escena entera, con los mismos rótulos y la misma franja que el vídeo. Local:
  // se dibuja en un lienzo aparte y se descarga; nada sale del equipo.
  function photo() {
    if (locked?.()) return false;
    try {
      const src = scene.cv, dpr = scene.dpr || 1, sh0 = Math.round(46 * dpr);
      const y0 = Math.round(Math.max(0, Math.min(scene.poolRect?.y ?? 0, scene.blockRect?.y ?? scene.slot?.y ?? 0) - 44) * dpr), sh = src.height - y0;
      const k = Math.min(1, 4096 / Math.max(src.width, sh + sh0));
      const aux = document.createElement('canvas'), W = aux.width = Math.round(src.width * k), H = aux.height = Math.round((sh + sh0) * k), hs = Math.round(sh0 * k), c = aux.getContext('2d', { alpha: false });
      c.fillStyle = '#050505'; c.fillRect(0, 0, W, H - hs);
      c.drawImage(src, 0, y0, src.width, sh, 0, 0, W, H - hs);
      captions(c, y0 / dpr, dpr * k);
      strip(c, W, H - hs, hs, dpr * k);
      const I = info();
      aux.toBlob(b => {
        if (!b) { say?.(T`No se pudo crear la imagen.`); return; }
        const url = URL.createObjectURL(b), a = document.createElement('a');
        a.href = url; a.download = `live-blocks-escena-${I.height ?? 'mempool'}.png`; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        say?.(T`Captura guardada ✓`); lastPhoto = { w: W, h: H, size: b.size };
      }, 'image/png');
      return true;
    } catch { say?.(T`No se pudo crear la imagen.`); return false; }
  }
  let lastPhoto = null;
  function halt() { cancelAnimationFrame(raf); clearInterval(tick); stream?.getTracks().forEach(t => t.stop()); stream = null; }
  function stop() { if (!rec) return; const r = rec; halt(); try { if (r.state !== 'inactive') r.stop(); } catch { rec = null; ui(); } }

  bStop.onclick = stop;
  bX.onclick = discard;
  bSave.onclick = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });   // sin nadie mirando la escena no se pinta: se cierra con lo grabado
  ui();
  return { supported: !!type, ext: type?.[1] || '', get isOn() { return !!rec; }, get blob() { return blob; }, get lastPhoto() { return lastPhoto; }, start, stop, discard, photo };
}
