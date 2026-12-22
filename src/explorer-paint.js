// Los métodos de pintura solo se instalan en la instancia que abre el Explorador
// o exporta su lienzo. El cálculo de la plantilla sigue en Scene en ambas vistas.
import { THREAD, reduceMotion, easeInOut, easeOut, makeLayer } from './scene.js';
import { T } from './i18n.js';
import { matchesFilter } from './inspection.js';
import { facet } from './tiles.js';

const CAN_FILTER = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
const TRAIL = [[0.045, 0.30, 0.86], [0.10, 0.16, 0.72], [0.17, 0.07, 0.58]];  // [retraso, alfa, escala]

export const explorerPaint = {
  // La estela: una línea fina que se afila hacia atrás, del borde por el que entra el mempool al
  // hueco de la tx; la cabeza llega en ~0,65 s y la cola la alcanza y se apaga.
  drawComet(c, now) {
    const f = this.comet, k = (now - f.t) / 650, TAIL = 0.36;
    if (k < 0) return;
    if (k >= 1 + TAIL || f.e.dead) { this.comet = null; return; }
    const P = this.poolRect, e = f.e, tx = e.tx, ty = e.ty;
    const d = this.vertical ? Math.max(60, ty - P.y) : Math.max(60, tx - P.x);
    const sx = this.vertical ? tx - d * 0.3 : P.x, sy = this.vertical ? P.y : ty - d * 0.22;   // entra algo en diagonal
    const at = u => { const q = easeOut(Math.max(0, Math.min(1, u))); return [sx + (tx - sx) * q, sy + (ty - sy) * q]; };
    const [hx, hy] = at(k), [qx, qy] = at(k - TAIL), end = k > 1 ? 1 - (k - 1) / TAIL : 1;
    c.save();
    c.beginPath(); c.rect(P.x, P.y, P.w, P.h); c.clip();
    c.globalCompositeOperation = 'lighter';
    const g = c.createLinearGradient(qx, qy, hx, hy);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, f.col);
    c.globalAlpha = 0.85 * end; c.strokeStyle = g; c.lineCap = 'round'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(qx, qy); c.lineTo(hx, hy); c.stroke();
    if (k < 1) {                                             // la cabeza: un punto claro con un halo corto
      const R = 7, rg = c.createRadialGradient(hx, hy, 0, hx, hy, R);
      rg.addColorStop(0, '#fff'); rg.addColorStop(0.25, f.col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = 0.9; c.fillStyle = rg; c.fillRect(hx - R, hy - R, 2 * R, 2 * R);
    }
    c.restore();
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  },

  // Al señalar una tx, las demás de su panel (solo ese: mempool o bloque) pierden color y un punto
  // de luz, sin ennegrecerse: su fee se sigue leyendo. Se aplica al pintar la capa cacheada del
  // panel. Donde el lienzo no sabe filtrar (Safari antiguo), baja la opacidad.
  dimOn(c, which) {
    const k = this.hvIn === which ? this.hv : 0;
    if (k <= 0.01) return false;
    if (CAN_FILTER) c.filter = `saturate(${Math.round(100 - 48 * k)}%) brightness(${Math.round(100 - 22 * k)}%)`; else c.globalAlpha = 1 - 0.4 * k;
    return true;
  },
  dimOff(c) { if (CAN_FILTER) c.filter = 'none'; c.globalAlpha = 1; },

  // Capa cacheada: si nada se mueve, se reutiliza el bitmap en vez de repintar miles de txs.
  withLayer(L, cacheable, render, blit = true) {
    if (!cacheable) { L.valid = false; render(this.ctx, 0, 0); return; }
    if (!L.valid) {
      L.ctx.setTransform(1, 0, 0, 1, 0, 0);
      L.ctx.clearRect(0, 0, L.c.width, L.c.height);
      L.ctx.translate(-L.ox, -L.oy);
      render(L.ctx);
      L.valid = true; L.ver = (L.ver || 0) + 1;       // (la lupa guarda su propia capa: así sabe cuándo rehacerla)
    }
    if (blit) this.ctx.drawImage(L.c, L.ox, L.oy);
  },

  drawReplay(c) {
    const R = this.replay, d = this.dpr, B = this.layers.block;
    // capa propia que solo crece: al avanzar se le suman las que entran; si se retrocede (o cambia el resaltado), se rehace
    const RL = this.replayLayer ||= makeLayer(), sig = `${B.c.width}|${B.c.height}|${B.ox}|${B.oy}|${B.ver}`;      // (B.ver cambia con el resaltado o el contorno)
    if (RL.sig !== sig || RL.n > R.n || RL.of !== R) {
      if (RL.c.width !== B.c.width || RL.c.height !== B.c.height) { RL.c.width = B.c.width; RL.c.height = B.c.height; }
      RL.ctx.setTransform(1, 0, 0, 1, 0, 0); RL.ctx.clearRect(0, 0, RL.c.width, RL.c.height);
      RL.sig = sig; RL.n = 0; RL.of = R;
    }
    if (RL.n < R.n) {
      RL.ctx.setTransform(1, 0, 0, 1, -B.ox, -B.oy);
      this.renderEnts(RL.ctx, RL.n ? R.shown.slice(RL.n, R.n) : R.shown, null, 2, false, true);
      RL.n = R.n;
    }
    c.drawImage(RL.c, B.ox, B.oy);
    // las recién llegadas, con un destello blanco que se apaga
    c.fillStyle = '#fff';
    for (let k = R.n - 1; k >= 0 && k > R.n - 400; k--) {
      const a = 1 - (R.p - R.at[k]) / 0.012;
      if (a <= 0) break;
      const e = R.shown[k], h = e.s / 2, x0 = Math.round((e.x - h) * d), y0 = Math.round((e.y - h) * d), w = Math.max(1, Math.round((e.x + h) * d) - x0);
      c.globalAlpha = Math.min(1, a) * 0.8; c.fillRect(x0, y0, w, w);
    }
    c.globalAlpha = 1;
  },

  // Los cuadrados de `arr` a la escala de la lupa, con sus bordes en píxeles enteros. keep(e): cuáles.
  zoomEnts(c, arr, keep, k, ox, oy, L, T, Rt, Bt) {
    const Z = this.zoom, B = this.band, K = this.pick, O = this.outline, gap = Math.max(1, Math.round(Z.z * 0.5));
    let col = null, alpha = -1, lines = null;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (!e.vis || e.dead || e.a < 0.02 || e.s < 0.3 || e.fl || !keep(e)) continue;
      const h = e.s / 2, x0 = Math.round((e.x - h) * k + ox), y0 = Math.round((e.y - h) * k + oy), w = Math.round((e.x + h) * k + ox) - x0;
      if (x0 > Rt || y0 > Bt || x0 + w < L || y0 + w < T) continue;
      const off = !matchesFilter(e, B, K);
      const a = off ? Math.min(1, e.a) * 0.13 : Math.min(1, e.a);
      if (a !== alpha) c.globalAlpha = alpha = a;
      if (e.col !== col) c.fillStyle = col = e.col;
      const g = w > 3 ? Math.min(gap, w >> 2 || 1) : 0, q = Math.max(1, w - g);
      c.fillRect(x0, y0, q, q);
      if (this.quality && !O && q >= 9 && !off && a > 0.6) facet(c,x0,y0,q,q);
      if (O && q >= 9 && !off && a > 0.6) (lines ||= []).push(x0, y0, q);
    }
    if (lines) {
      const lw = Math.min(3, Math.max(1, Math.round(Z.z / 3))), hl = lw / 2;      // con lupa, el contorno crece con ella: si no, se pierde en cuadrados grandes
      c.globalAlpha = 0.85; c.strokeStyle = '#fff'; c.lineWidth = lw; c.beginPath();
      for (let i = 0; i < lines.length; i += 3) c.rect(lines[i] + hl, lines[i + 1] + hl, lines[i + 2] - lw, lines[i + 2] - lw);
      c.stroke();
    }
    c.globalAlpha = 1;
  },
  drawZoom(c) {
    const Z = this.zoom, R = this.zoomRect(), d = this.dpr, k = Z.z * d, pool = Z.which === 'pool';
    const ox = (R.x + R.w / 2) * d - Z.cx * k, oy = (R.y + R.h / 2) * d - Z.cy * k;
    const L = Math.floor(R.x * d), T = Math.floor(R.y * d), Rt = Math.ceil((R.x + R.w) * d), Bt = Math.ceil((R.y + R.h) * d);
    const arr = pool ? this.poolArr : this.replay ? this.replay.shown : this.block.ents;
    // Lo que está quieto se guarda en una capa propia (mientras no cambie la vista ni el panel);
    // encima, cada fotograma, solo lo que se mueve: igual que el dibujo sin lupa.
    const ZL = this.zoomLayer ||= makeLayer(), w = Rt - L, h = Bt - T;
    const key = `${Z.which}|${Z.z}|${Z.cx}|${Z.cy}|${this.layers[Z.which].ver}|${this.replay ? this.replay.n : ''}|${L}|${T}|${w}|${h}`;
    if (ZL.key !== key) {
      if (ZL.c.width !== w || ZL.c.height !== h) { ZL.c.width = w; ZL.c.height = h; }
      ZL.ctx.setTransform(1, 0, 0, 1, 0, 0); ZL.ctx.clearRect(0, 0, w, h); ZL.ctx.translate(-L, -T);
      this.zoomEnts(ZL.ctx, arr, pool ? e => e.where === 'pool' && !e.mov : () => true, k, ox, oy, L, T, Rt, Bt);
      ZL.key = key;
    }
    c.save(); c.beginPath(); c.rect(L, T, w, h); c.clip();
    c.drawImage(ZL.c, L, T);
    if (pool) { if (this.fading.length) this.zoomEnts(c, this.fading, () => true, k, ox, oy, L, T, Rt, Bt); if (this.poolMovers.length) this.zoomEnts(c, this.poolMovers, e => e.where === 'pool', k, ox, oy, L, T, Rt, Bt); }
    else if (this.blockMovers.length) this.zoomEnts(c, this.blockMovers, () => true, k, ox, oy, L, T, Rt, Bt);
    c.globalAlpha = 1;
    if (Z.quiet) { c.restore(); return; }
    // minimapa: el panel entero en pequeño (su capa en caché) y, enmarcado, lo que se está viendo
    const Ly = this.layers[Z.which], { mx, my, mwc, mhc } = this.miniBox(R, d);
    c.fillStyle = 'rgba(5,5,5,0.86)'; c.fillRect(mx - 2, my - 2, mwc + 4, mhc + 4);
    if (Ly.valid) { c.imageSmoothingEnabled = true; c.drawImage(Ly.c, Math.round(R.x * d) - Ly.ox, Math.round(R.y * d) - Ly.oy, Math.round(R.w * d), Math.round(R.h * d), mx, my, mwc, mhc); }
    c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 1; c.strokeRect(mx - 1.5, my - 1.5, mwc + 3, mhc + 3);
    const vw = mwc / Z.z, vh = mhc / Z.z, vx = mx + (Z.cx - R.x) / R.w * mwc - vw / 2, vy = my + (Z.cy - R.y) / R.h * mhc - vh / 2;
    // lo que no se ve, velado; lo que se ve, tal cual y con un marco claro sobre halo oscuro (el naranja se perdía sobre txs naranjas)
    const x0 = Math.max(mx, Math.round(vx)), y0 = Math.max(my, Math.round(vy)), x1 = Math.min(mx + mwc, Math.max(x0 + 2, Math.round(vx + vw))), y1 = Math.min(my + mhc, Math.max(y0 + 2, Math.round(vy + vh)));
    c.fillStyle = 'rgba(5,5,5,0.6)';
    c.fillRect(mx, my, mwc, y0 - my); c.fillRect(mx, y1, mwc, my + mhc - y1); c.fillRect(mx, y0, x0 - mx, y1 - y0); c.fillRect(x1, y0, mx + mwc - x1, y1 - y0);
    const lw = Math.max(1, Math.round(1.5 * d));
    c.strokeStyle = 'rgba(0,0,0,0.75)'; c.lineWidth = lw + 2; c.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    c.strokeStyle = '#fff'; c.lineWidth = lw; c.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    c.restore();
  },
  // Las marcas (señalada, seguida ★, abierta…) se pintan con el código de siempre: a las txs del
  // panel ampliado se les prestan, mientras dura el trazo, sus coordenadas de pantalla.
  marksZoomed(c, now) {
    const set = new Set([this.hoverEnt, this.selEnt, this.ring?.e, this.ghostEnt, this.mark?.e, ...this.starEnts.values()]), keep = [];
    for (const e of set) {
      if (!e || !this.inZoom(e)) continue;
      const p = this.screenOf(e);
      keep.push([e, e.x, e.y, e.s, e.vis]);
      e.x = p.x; e.y = p.y; e.s = p.s; if (p.out) e.vis = false;
    }
    const th = this.threads; this.threads = [];
    try { this.drawMarks(c, now); } finally { this.threads = th; for (const [e, x, y, s, v] of keep) { e.x = x; e.y = y; e.s = s; e.vis = v; } }
  },

  draw(now) {
    const c = this.ctx, d = this.dpr, P = this.poolRect;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(d, 0, 0, d, 0, 0);
    this.drawSlot(c, now);
    this.drawPoolEdge(c);
    c.setTransform(1, 0, 0, 1, 0, 0);

    const clipPool = x => { x.save(); x.beginPath(); x.rect(Math.floor(P.x * d) - 1, Math.floor(P.y * d) - 1, Math.ceil(P.w * d) + 2, Math.ceil(P.h * d) + 2); x.clip(); };
    const zw = this.zoom?.which;                         // con lupa, ese panel lo pinta drawZoom (su capa sigue al día para el minimapa)
    const dimP = !zw && this.dimOn(c, 'pool');
    this.withLayer(this.layers.pool, true, x => { clipPool(x); this.renderEnts(x, this.poolArr, 'pool', false, true); x.restore(); }, zw !== 'pool');
    if (dimP) this.dimOff(c);
    if (zw !== 'pool' && (this.poolMovers.length || this.fading.length || this.dust.length)) {
      clipPool(c);
      if (this.fading.length) this.renderEnts(c, this.fading);
      if (this.poolMovers.length) this.renderEnts(c, this.poolMovers, 'pool');
      if (this.dust.length) { c.setTransform(d, 0, 0, d, 0, 0); this.drawDust(c); c.setTransform(1, 0, 0, 1, 0, 0); }
      c.restore();
    }

    c.setTransform(d, 0, 0, d, 0, 0);
    if (zw !== 'pool') this.drawFrontier(c, now);
    if (this.old) this.drawOld(c, now);
    c.setTransform(1, 0, 0, 1, 0, 0);
    // El bloque: la capa cacheada guarda las txs que ya están en su sitio; las que aterrizan se
    // le suman una a una (sin repintar las demás) y encima solo se pinta lo que se mueve.
    const B = this.layers.block;
    if (!B.valid) {
      B.ctx.setTransform(1, 0, 0, 1, 0, 0);
      B.ctx.clearRect(0, 0, B.c.width, B.c.height);
      B.ctx.translate(-B.ox, -B.oy);
      this.renderEnts(B.ctx, this.block.ents, null, 2);
      B.valid = true; B.ver = (B.ver || 0) + 1; this.landed.length = 0;
    } else if (this.landed.length) {
      B.ver = (B.ver || 0) + 1;
      B.ctx.setTransform(1, 0, 0, 1, -B.ox, -B.oy);
      this.renderEnts(B.ctx, this.landed, 'block', 2, false, true);
      this.landed.length = 0;
    }
    const dimB = !zw && !this.replay && !this.reveal && this.dimOn(c, 'block');
    if (this.replay && zw !== 'block') this.drawReplay(c);
    else if (zw !== 'block') {
      this.drawBlock(c, now, B.ox, B.oy, true);
      if (dimB) this.dimOff(c);
      if (this.blockMovers.length) this.renderEnts(c, this.blockMovers, 'block');
    } else if (this.reveal) this.reveal = null;
    if (zw) this.drawZoom(c);
    if (this.flyers.length) this.drawFlyers(c);

    c.setTransform(d, 0, 0, d, 0, 0);
    if (this.shine) this.drawShine(c, now);
    if (this.sparks.length) this.drawSparks(c);
    if (this.wave) this.drawWave(c, now);
    if (this.fx.length) this.drawFx(c, now);
    if (this.comet) this.drawComet(c, now);
    this.publicFrame?.(this.cv);
    if (zw) this.marksZoomed(c, now); else this.drawMarks(c, now);
    if (this.labelsOn || this.journey) this.drawLabels(c, now);
  },

  // Hueco del bloque con forma de cubo: cara frontal + caras superior y lateral
  // tintadas con los fees del bloque actual.
  drawSlot(c, now) {
    const S = this.box, D = this.depth;
    if (!S) return;
    const hot = this.loading ? (reduceMotion.matches ? 0.5 : 0.5 + 0.5 * Math.sin(now / 200)) : this.pulse;
    const x0 = S.x, y0 = S.y, x1 = S.x + S.w, y1 = S.y + S.h;
    const face = (pts, base, tint, alpha) => {
      c.beginPath(); c.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
      c.closePath();
      c.fillStyle = base; c.fill();
      c.globalAlpha = alpha; c.fillStyle = tint; c.fill(); c.globalAlpha = 1;
    };
    // Luz rasante en las dos caras del cubo, teñida por las tarifas del bloque.
    const top = c.createLinearGradient(x0, y0, x1, y0);
    top.addColorStop(0, '#663407'); top.addColorStop(0.28, '#ffcb68');
    top.addColorStop(0.58, '#9a530d'); top.addColorStop(1, '#ffe4a4');
    const side = c.createLinearGradient(x1, y0, x1, y1);
    side.addColorStop(0, '#b06b24'); side.addColorStop(0.42, '#4b271a');
    side.addColorStop(1, '#170f1a');
    face([x0, y0, x0 + D, y0 - D, x1 + D, y0 - D, x1, y0], top, this.faces[0], 0.43);
    face([x1, y0, x1 + D, y0 - D, x1 + D, y1 - D, x1, y1], side, this.faces[1], 0.32);
    c.fillStyle = '#0a0907';
    c.fillRect(x0, y0, S.w, S.h);
    const fb = this.freeBand;
    if (fb && !this.flight && !this.loading) {       // lo que el bloque dejó sin usar: trama tenue y su porcentaje
      c.save(); c.beginPath(); c.rect(x0, fb.y + 3, S.w, fb.h - 3); c.clip();
      c.strokeStyle = 'rgba(247,147,26,.07)'; c.lineWidth = 1; c.beginPath();
      for (let k = -fb.h; k < S.w; k += 9) { c.moveTo(x0 + k, fb.y + fb.h); c.lineTo(x0 + k + fb.h, fb.y); }
      c.stroke(); c.restore();
      if (fb.pct >= 1 && S.w >= 70) {
        c.font = '600 10px ui-sans-serif, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#938d83'; c.fillText(T`libre ${fb.pct} %`, x0 + S.w / 2, fb.y + fb.h / 2 + 1); c.textAlign = 'start';
      }
    }
    // aristas
    c.lineWidth = 1;
    c.strokeStyle = `rgba(255,198,103,${0.56 + 0.44 * hot})`;
    c.beginPath();
    c.moveTo(x0 - 0.5, y1 + 0.5); c.lineTo(x0 - 0.5, y0 - 0.5); c.lineTo(x0 + D - 0.5, y0 - D - 0.5);
    c.lineTo(x1 + D + 0.5, y0 - D - 0.5); c.lineTo(x1 + D + 0.5, y1 - D + 0.5); c.lineTo(x1 + 0.5, y1 + 0.5); c.closePath();
    c.moveTo(x0 - 0.5, y0 - 0.5); c.lineTo(x1 + 0.5, y0 - 0.5); c.lineTo(x1 + 0.5, y1 + 0.5);
    c.moveTo(x1 + 0.5, y0 - 0.5); c.lineTo(x1 + D + 0.5, y0 - D - 0.5);
    c.stroke();
    if (hot > 0.01) {
      c.save();
      c.shadowColor = '#f7931a'; c.shadowBlur = 46 * hot;
      c.strokeStyle = `rgba(255,170,60,${hot})`; c.lineWidth = 2;
      c.strokeRect(x0 - 1, y0 - 1, S.w + 2, S.h + 2);
      c.restore();
    }
  },

  // borde del mempool que da al bloque: la "cabeza de la cola"
  drawPoolEdge(c) {
    const P = this.poolRect;
    if (!P) return;
    const g = this.vertical
      ? c.createLinearGradient(0, P.y + P.h - 40, 0, P.y + P.h)
      : c.createLinearGradient(P.x + P.w - 60, 0, P.x + P.w, 0);
    g.addColorStop(0, 'rgba(247,147,26,0)'); g.addColorStop(1, 'rgba(247,147,26,0.05)');
    c.fillStyle = g;
    if (this.vertical) c.fillRect(P.x, P.y + P.h - 40, P.w, 40); else c.fillRect(P.x + P.w - 60, P.y, 60, P.h);
    c.strokeStyle = 'rgba(247,147,26,0.22)'; c.lineWidth = 1; c.setLineDash([2, 4]);
    c.beginPath();
    if (this.vertical) { c.moveTo(P.x, P.y + P.h + 2.5); c.lineTo(P.x + P.w, P.y + P.h + 2.5); }
    else { c.moveTo(P.x + P.w + 2.5, P.y); c.lineTo(P.x + P.w + 2.5, P.y + P.h); }
    c.stroke(); c.setLineDash([]);
  },

  drawFrontier(c, now) {
    const F = this.frontier;
    if (!F) this.fRects = null;                    // (en pleno vuelo de un bloque se quedan las de antes: los «+ −» no saltan)
    if (!F || this.flight || this.fEdge == null) return;
    // la frontera se desliza hacia su nueva posición y brilla un momento cuando cambia la plantilla
    const P = this.poolRect, edge = this.fEdge, e = Math.round(edge) + 0.5, gl = this.fGlow;
    const g = F.v ? c.createLinearGradient(P.x, 0, P.x + P.w, 0) : c.createLinearGradient(0, P.y, 0, P.y + P.h);
    g.addColorStop(0, `rgba(247,147,26,${0.15 + 0.3 * gl})`); g.addColorStop(0.5, `rgba(255,${170 + 60 * gl | 0},${60 + 120 * gl | 0},${0.85 + 0.15 * gl})`); g.addColorStop(1, `rgba(247,147,26,${0.15 + 0.3 * gl})`);
    if (gl > 0.02) { c.save(); c.shadowColor = '#f7931a'; c.shadowBlur = 14 * gl; }
    c.strokeStyle = g; c.lineWidth = 1.5 + 1.5 * gl; c.setLineDash([4, 4]); c.lineDashOffset = reduceMotion.matches ? 0 : -gl * 16;
    c.beginPath();
    if (F.v) { c.moveTo(P.x, e); c.lineTo(P.x + P.w, e); } else { c.moveTo(e, P.y - 4); c.lineTo(e, P.y + P.h + 4); }
    c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
    if (gl > 0.02) c.restore();
    if (this.fLight) {                             // la luz: un tramo corto y brillante que viaja por la línea
      const p = Math.min(1, Math.max(0, (now - this.fLight) / 2600)), L = F.v ? P.w : P.h + 8, o = (F.v ? P.x : P.y - 4) + L * easeInOut(p), r = Math.min(70, L * 0.22);
      const lg = F.v ? c.createLinearGradient(o - r, 0, o + r, 0) : c.createLinearGradient(0, o - r, 0, o + r), a = Math.sin(Math.PI * p);
      lg.addColorStop(0, 'rgba(255,214,150,0)'); lg.addColorStop(0.5, `rgba(255,232,190,${0.9 * a})`); lg.addColorStop(1, 'rgba(255,214,150,0)');
      c.save();
      c.strokeStyle = lg;                          // sin shadowBlur ni mezcla: a 4K costaban tres fotogramas de cada cuatro
      c.beginPath();
      if (F.v) { c.moveTo(Math.max(P.x, o - r), e); c.lineTo(Math.min(P.x + P.w, o + r), e); } else { c.moveTo(e, Math.max(P.y - 4, o - r)); c.lineTo(e, Math.min(P.y + P.h + 4, o + r)); }
      c.globalAlpha = 0.25; c.lineWidth = 7; c.stroke();       // halo
      c.globalAlpha = 1; c.lineWidth = 2; c.stroke();
      c.restore();
    }
    c.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    c.textBaseline = 'middle';
    // lo que ocupan la línea y sus etiquetas (px CSS del lienzo): main.js aparta de ahí los «+ −» (cutRects)
    const fr = this.fRects = [F.v ? { x: P.x, y: e - 4, w: P.w, h: 8 } : { x: e - 4, y: P.y - 4, w: 8, h: P.h + 8 }];
    if (!F.v) {           // etiquetas en el margen inferior, a ambos lados de la frontera
      const y = P.y + P.h + 9;
      c.textAlign = 'left'; c.fillStyle = '#f5a84a'; c.fillText(T`PRÓXIMO BLOQUE ▸`, edge + 6, y);
      fr.push({ x: edge + 6, y: y - 7, w: c.measureText(T`PRÓXIMO BLOQUE ▸`).width, h: 14 });
      if (edge - P.x > 90 && this.stats.out) { c.textAlign = 'right'; c.fillStyle = '#6b7491'; c.fillText(T`◂ EN ESPERA`, edge - 6, y); }
    } else {
      // las dos por encima de la línea, sobre la cola atenuada: ninguna pisa el mosaico del próximo bloque
      // more: tras el rótulo, en naranja y a 11 px (la cifra de la cola, waitNote), si cabe hasta room px de ancho
      const pill = (txt, y, fg, left, more = '', room = Infinity) => {
        const tw = c.measureText(txt).width, F11 = '700 11px ui-sans-serif, system-ui, sans-serif', F10 = c.font;
        let mw = 0;
        if (more) { c.font = F11; mw = c.measureText(more).width + 7; c.font = F10; if (tw + 10 + mw > room) { more = ''; mw = 0; } }
        const w = tw + 10 + mw, x = left ? P.x - 1 : P.x + P.w + 1 - w;
        c.fillStyle = 'rgba(8,10,16,0.85)'; c.fillRect(x, y - 7, w, 14);
        c.textAlign = 'left'; c.fillStyle = fg; c.fillText(txt, x + 5, y);
        if (more) { c.font = F11; c.fillStyle = '#ffb347'; c.fillText(more, x + 5 + tw + 7, y + 0.5); c.font = F10; }
        fr.push({ x, y: y - 7, w, h: 14 });
      };
      const up = edge - 11 > P.y, note = up ? this.waitNote : '';
      if (up || edge + 10 < P.y + P.h) pill(T`PRÓXIMO BLOQUE ▾`, up ? edge - 11 : edge + 10, '#f5a84a', false);
      if (up && (this.stats.out || note)) pill(T`▴ EN ESPERA`, edge - 11, '#8a93ad', true, note, P.w - (fr.length > 1 ? fr[1].w : 0) - 10);
    }
    c.textAlign = 'start';
  },

  // El bloque anterior se encoge y cae hacia el historial (o se funde si no hay animación).
  drawOld(c, now) {
    const o = this.old;
    if (o.t0 == null) o.t0 = now;
    const dur = o.kind === 'drop' ? 950 : 260, p = Math.min(1, (now - o.t0) / dur);
    if (p >= 1) { this.old = null; return; }
    let r = o.r, a = 1 - p;
    if (o.kind === 'drop') {
      // a dónde va (su tarjeta en la cadena) se mide de vez en cuando, no en cada fotograma: medir obliga a maquetar
      if (!o.T || now - o.Tt > 120) { o.T = this.historyTarget?.(o.id) || { x: o.r.x + o.r.w * 0.35, y: this.H + 30, w: o.r.w * 0.2, h: o.r.h * 0.2 }; o.Tt = now; }
      const T = o.T;
      const q = easeInOut(p);
      r = { x: o.r.x + (T.x - o.r.x) * q, y: o.r.y + (T.y - o.r.y) * q, w: o.r.w + (T.w - o.r.w) * q, h: o.r.h + (T.h - o.r.h) * q };
      a = 1 - p * p * 0.9;
    }
    c.globalAlpha = a;
    c.drawImage(o.img, r.x, r.y, r.w, r.h);
    if (o.kind === 'drop') { c.strokeStyle = 'rgba(247,147,26,0.8)'; c.lineWidth = 1; c.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1); }
    c.globalAlpha = 1;
  },

  // Txs en vuelo: estela luminosa (modo aditivo) y el cuadrado encima.
  drawFlyers(c) {
    const d = this.dpr, fl = this.flyers;
    // estelas: tres pasadas en modo aditivo… si el equipo va holgado (≈ 60 fps); si no, una o ninguna
    const passes = !this.quality || this.lag > 27 ? 0 : this.quality === 1 || this.lag > 21 ? 1 : TRAIL.length;
    c.globalCompositeOperation = 'lighter';
    for (let p = 0; p < passes; p++) {
      const [lag, alpha, sc] = TRAIL[p];
      c.globalAlpha = alpha;
      let col = null;
      for (const e of fl) {
        const f = e.fl, q = e.q;
        if (!(q > 0.02 && q < 0.985)) continue;
        const t = Math.max(0, q - lag), u = 1 - t;
        const x = u * u * f.x0 + 2 * u * t * f.mx + t * t * e.tx, y = u * u * f.y0 + 2 * u * t * f.my + t * t * e.ty;
        const s = Math.max(1, e.s * sc * d), h = s / 2;
        if (e.col !== col) c.fillStyle = col = e.col;
        c.fillRect(Math.round(x * d - h), Math.round(y * d - h), Math.round(s), Math.round(s));
      }
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    this.renderEnts(c, fl);
  },

  // Reflejo que barre el bloque cuando termina de asentarse.
  drawShine(c, now) {
    const p = Math.max(0, (now - this.shine) / 900), R = this.blockRect;
    if (p >= 1) { this.shine = 0; return; }
    const x = R.x - R.w * 0.6 + (R.w * 2.2) * easeInOut(p);
    const g = c.createLinearGradient(x - R.w * 0.3, R.y, x + R.w * 0.3, R.y + R.h * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,240,210,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.save();
    c.beginPath(); c.rect(R.x, R.y, R.w, R.h); c.clip();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = g; c.fillRect(R.x, R.y, R.w, R.h);
    c.restore();
    // y el borde del cubo se enciende al sellarse: un trazo de luz que se apaga
    const S = this.box, k = (1 - p) * (1 - p);
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = `rgba(247,147,26,${0.22 * k})`; c.lineWidth = 9 * k + 2;        // halo (sin shadowBlur: sale caro a pantalla grande)
    c.strokeRect(S.x + 0.5, S.y + 0.5, S.w - 1, S.h - 1);
    c.strokeStyle = `rgba(255,190,110,${0.8 * k})`; c.lineWidth = 1 + 2 * k;
    c.strokeRect(S.x + 0.5, S.y + 0.5, S.w - 1, S.h - 1);
    c.restore();
  },

  // Ondas: 'in' al aterrizar o entrar en la plantilla (más amplia e intensa cuanto más
  // paga; las urgentes sueltan chispas de su color), 'out' se encoge al salir de ella.
  drawFx(c, now) {
    const P = this.poolRect;
    c.save();
    c.beginPath(); c.rect(P.x - 8, P.y - 8, P.w + 16, P.h + 16); c.clip();
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      if (now < f.t) continue;
      const out = f.kind === 'out', k = (now - f.t) / (out ? 520 : 420 + 380 * f.k);
      if (k >= 1) { this.fx.splice(i, 1); continue; }
      if (!f.fired) { f.fired = true; if (f.k > 0.8) this.burstAt(f.x, f.y, f.glow || f.col, 8 + Math.round(8 * (f.k - 0.8) / 0.2)); }
      if (!out && f.glow && f.k > 0.5 && k < 0.7) {         // halo al aterrizar (las que pagan bien)
        const g = 1 - k / 0.7, R = f.s / 2 + 5 + 16 * f.k;
        const rg = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, R);
        rg.addColorStop(0, f.glow); rg.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 0.5 * g * g * f.k; c.fillStyle = rg;
        c.fillRect(f.x - R, f.y - R, 2 * R, 2 * R);
        c.globalCompositeOperation = 'source-over';
      }
      const r = out ? f.s / 2 + 1 + 9 * (1 - easeOut(k)) : f.s / 2 + 1.5 + easeOut(k) * (3 + 14 * f.k);
      c.globalAlpha = (1 - k) ** 1.5 * (out ? 0.55 : 0.3 + 0.6 * f.k);
      c.lineWidth = out ? 1 : 1 + 1.5 * f.k;
      c.strokeStyle = f.col;
      c.strokeRect(f.x - r, f.y - r, 2 * r, 2 * r);
    }
    c.restore();
    c.globalAlpha = 1;
  },

  drawDust(c) {
    let col = null;
    c.globalCompositeOperation = 'lighter';
    for (const p of this.dust) {
      const k = p.age / p.life, s = p.s * (1 - 0.65 * k);
      c.globalAlpha = p.a * 0.9 * (1 - k) ** 1.4;
      if (p.col !== col) c.fillStyle = col = p.col;
      c.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
  },

  drawLabels(c, now) {
    c.save();
    for (const [id, label] of this.labelsOn || []) {
      const e = this.find(id, false)?.e;
      if (!e?.vis || e.dead) continue;
      const p = this.screenOf(e), r = p.s / 2 + 3;
      if (p.out) continue;
      c.lineWidth = 2; c.strokeStyle = '#fff'; c.shadowBlur = 6; c.shadowColor = '#000';
      c.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x,p.y,10,0,Math.PI*2); c.fill();
      c.shadowBlur = 0; c.fillStyle = '#13131a'; c.textAlign = 'center'; c.font = 'bold 13px monospace'; c.fillText(label,p.x,p.y+4);
    }
    const j = this.journey;
    if (j) {
      const e = this.block.ents.find(t => t.id === j.id);
      if (e) {
        const p = this.screenOf(e), u = Math.max(0,Math.min(1,(now - j.at) / 1600)), k = u*u*(3-2*u);
        const x = P => P.x + P.w*j.x, y = P => P.y + P.h*j.y, R = this.poolRect;
        const px = x(R) + (p.x-x(R))*k, py = y(R)+(p.y-y(R))*k - Math.sin(k*Math.PI)*36;
        const r = Math.max(6, p.s / 2);
        c.fillStyle = e.col; c.strokeStyle = '#fff'; c.lineWidth = 2;
        c.shadowColor = '#fff'; c.shadowBlur = 14;
        c.fillRect(px-r,py-r,2*r,2*r); c.strokeRect(px-r,py-r,2*r,2*r);
        if (u >= 1) this.find(j.id);
      }
      if (!e || now >= j.at + 1600) this.journey = null;
    }
    c.restore();
  },

  drawMarks(c, now) {
    const box = (e, pad, col, w) => {
      if (!e.vis && this.zoom) return;                   // la lupa la deja fuera de lo visible
      const r = Math.max(e.s, 3) / 2 + pad;
      c.lineWidth = w + 2; c.strokeStyle = 'rgba(0,0,0,0.7)'; c.strokeRect(e.x - r, e.y - r, 2 * r, 2 * r);
      c.lineWidth = w; c.strokeStyle = col; c.strokeRect(e.x - r, e.y - r, 2 * r, 2 * r);
    };
    const hv = this.hv, he = this.hoverEnt || this.selEnt;
    if (hv > 0.01) {                                     // el resto de su panel va atenuado (dimOn): ella, otra vez encima, entera
      if (he && he.vis && !he.dead && he.a > 0.05) { const h = he.s / 2; c.fillStyle = he.col; c.fillRect(he.x - h, he.y - h, he.s, he.s); }
    }
    if (this.ring) {
      const e = this.ring.e, k = reduceMotion.matches ? 0.5 : 0.5 + 0.5 * Math.sin((now - this.ring.t) / 140);   // con movimiento reducido no late: se queda quieto
      c.save(); c.shadowColor = '#fff'; c.shadowBlur = 10 + 14 * k;
      box(e, 7 + 5 * k, '#ffffff', 2);
      c.restore();
    }
    const g = this.ghostEnt;
    if (g && g.vis && !g.dead && g.a > 0.05) {           // la fantasma: borde discontinuo que camina y su rótulo
      const r = Math.max(g.s, 5) / 2 + 4, txt = T`TU TX`;
      c.save();
      c.lineWidth = 3.5; c.strokeStyle = 'rgba(0,0,0,0.75)'; c.strokeRect(g.x - r, g.y - r, 2 * r, 2 * r);
      c.setLineDash([4, 3]); if (!reduceMotion.matches) c.lineDashOffset = -(now / 70) % 7;
      c.lineWidth = 1.5; c.strokeStyle = '#ffffff'; c.shadowColor = '#fff'; c.shadowBlur = 8;
      c.strokeRect(g.x - r, g.y - r, 2 * r, 2 * r);
      c.setLineDash([]); c.shadowBlur = 0;
      c.font = '800 9px ui-sans-serif, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const w = c.measureText(txt).width + 10, h = 15, P = this.poolRect;
      const lx = Math.max(w / 2 + 2, Math.min(this.W - w / 2 - 2, g.x)), up = g.y - r - h - 3 > (P ? P.y - 6 : 0), ly = up ? g.y - r - h / 2 - 4 : g.y + r + h / 2 + 4;
      c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(lx - w / 2 - 1, ly - h / 2 - 1, w + 2, h + 2);
      c.fillStyle = '#ffffff'; c.fillRect(lx - w / 2, ly - h / 2, w, h);
      c.fillStyle = '#0a0a0b'; c.fillText(txt, lx, ly + 0.5);
      c.restore();
    }
    const m = this.mark?.e;
    if (m && m.vis && !m.dead && m.a > 0.05) {           // esquinas blancas y halo naranja que respira
      const k = reduceMotion.matches ? 0.5 : 0.5 + 0.5 * Math.sin((now - this.mark.t) / 380), r = Math.max(m.s, 4) / 2 + 5 + 1.5 * k, L = Math.max(4, Math.min(10, r * 0.55));
      c.save();
      c.shadowColor = '#f7931a'; c.shadowBlur = 10 + 12 * k;
      c.strokeStyle = `rgba(247,147,26,${0.45 + 0.35 * k})`; c.lineWidth = 1.5;
      c.strokeRect(m.x - r, m.y - r, 2 * r, 2 * r);
      c.shadowBlur = 0; c.lineCap = 'square';
      for (const [w, col] of [[4, 'rgba(0,0,0,0.75)'], [2, '#ffffff']]) {
        c.strokeStyle = col; c.lineWidth = w;
        c.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          c.moveTo(m.x + sx * r, m.y + sy * (r - L)); c.lineTo(m.x + sx * r, m.y + sy * r); c.lineTo(m.x + sx * (r - L), m.y + sy * r);
        }
        c.stroke();
      }
      c.restore();
    }
    if (this.discrete) return;
    for (const th of this.threads) {                     // el hilo de una tx seguida que acaba de minarse
      const e = th.e, k = Math.min(1, (THREAD - (now - th.t)) / 1500);
      if (k <= 0 || e.dead || Math.hypot(e.x - th.x0, e.y - th.y0) < 6) continue;
      c.save(); c.globalAlpha = k; c.lineCap = 'round';
      for (const [w, col] of [[3.5, 'rgba(0,0,0,0.7)'], [1.25, '#f7931a']]) {
        c.lineWidth = w; c.strokeStyle = col;
        // curva suave (Bézier cuadrática), combada hacia arriba
        const dx = e.x - th.x0, dy = e.y - th.y0, len = Math.hypot(dx, dy), sg = dx >= 0 ? 1 : -1;
        c.beginPath(); c.moveTo(th.x0, th.y0); c.quadraticCurveTo((th.x0 + e.x) / 2 + sg * (dy / len) * len * 0.18, (th.y0 + e.y) / 2 - sg * (dx / len) * len * 0.18, e.x, e.y); c.stroke();
        if (this.lastPack === th.pk) { c.beginPath(); c.arc(th.x0, th.y0, 4, 0, 6.2832); c.stroke(); }      // el aro de origen, solo mientras la cola no se ha reordenado
      }
      c.restore();
    }
    for (const id of this.stars) {                       // las que sigues: un banderín ★ que va con ellas
      let e = this.starEnts.get(id);
      if (!e || e.dead || !this.isLive(e)) { e = this.pool.get(id) || (this.blockIds.has(id) ? this.block.ents.find(x => x.id === id) : null); if (e) this.starEnts.set(id, e); else this.starEnts.delete(id); }
      if (!e || !e.vis || e.dead || e.a <= 0.05) continue;
      const r = Math.max(e.s, 4) / 2 + 3, R = 7.5, top = this.poolRect && e.where === 'pool' ? this.poolRect.y : 0;
      const up = e.y - r - 5 - 2 * R > top - 4, cx = Math.max(R + 2, Math.min(this.W - R - 2, e.x)), cy = up ? e.y - r - 5 - R : e.y + r + 5 + R;
      c.save();
      if (e !== m) { c.lineWidth = 3.5; c.strokeStyle = 'rgba(0,0,0,0.75)'; c.strokeRect(e.x - r, e.y - r, 2 * r, 2 * r); c.lineWidth = 1.5; c.strokeStyle = '#f7931a'; c.strokeRect(e.x - r, e.y - r, 2 * r, 2 * r); }
      c.lineWidth = 3.5; c.strokeStyle = 'rgba(0,0,0,0.75)'; c.beginPath(); c.moveTo(e.x, up ? e.y - r : e.y + r); c.lineTo(cx, up ? cy + R : cy - R); c.stroke();
      c.lineWidth = 1.5; c.strokeStyle = '#f7931a'; c.stroke();
      c.beginPath(); c.arc(cx, cy, R + 1.5, 0, 6.2832); c.fillStyle = 'rgba(0,0,0,0.75)'; c.fill();
      c.beginPath(); c.arc(cx, cy, R, 0, 6.2832); c.fillStyle = '#f7931a'; c.fill();
      c.fillStyle = '#0a0a0b'; c.beginPath();
      for (let i = 0; i < 10; i++) { const q = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? 2.3 : 5.4; c.lineTo(cx + d * Math.cos(q), cy + 0.3 + d * Math.sin(q)); }
      c.fill();
      c.restore();
    }
    if (this.selEnt && this.selEnt !== this.hoverEnt && this.selEnt !== m) box(this.selEnt, 3, '#ffffff', 1.5);
    if (this.hoverEnt) box(this.hoverEnt, 2.5, '#ffffff', 1.5);
  },

  drawSparks(c) {
    c.globalCompositeOperation = 'lighter';
    for (const p of this.sparks) {
      c.globalAlpha = Math.max(0, 1 - p.age / p.life);
      c.fillStyle = p.col;
      c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  },

  drawWave(c, now) {
    const p = Math.max(0, (now - this.wave) / 1100), S = this.box;   // el reloj del frame puede ir un pelo por detrás del arranque
    if (p >= 1) { this.wave = 0; return; }
    const cx = S.x + S.w / 2, cy = S.y + S.h / 2, R = Math.hypot(this.W, this.H) * 0.9;
    const k = easeOut(p);
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = `rgba(247,147,26,${0.55 * (1 - p)})`;
    c.lineWidth = 2 + 16 * (1 - p);
    c.beginPath(); c.arc(cx, cy, S.w * 0.35 + R * k, 0, Math.PI * 2); c.stroke();
    if (p < 0.35) {                               // destello sobre el bloque
      const B = this.blockRect;
      c.globalAlpha = (1 - p / 0.35) * 0.35;
      c.fillStyle = '#ffb347'; c.fillRect(B.x, B.y, B.w, B.h);
    }
    c.restore();
  },
};
