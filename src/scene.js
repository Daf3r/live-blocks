import { feeCss, feeGlow } from './color.js';
import { pack, cellsFor, BLOCK_COLS } from './pack.js';
import { Grid } from './grid.js';
import { T } from './i18n.js';

// Disposición (px CSS). Las etiquetas de cada panel son HTML (main.js) y van en LABEL.
const PAD = 18, LABEL = 50, GAP = 50, GAP_V = 20, TICK_V = 24;   // TICK_V: franja del feed de llegadas (móvil)
const LABEL_IN = 46;            // teléfono de pie: título con «ENTRANDO» al lado y línea de estado (ver computeRects)
const POOL_MAX = 9000;          // txs sin confirmar que guardamos como máximo
const MAX_PIXELS = 16e6;        // tope del lienzo (px físicos): pantallas enormes en HiDPI bajan de densidad antes que de fps
const COINBASE = '#ffffff';
const OUT_ALPHA = 0.34;         // txs fuera del próximo bloque estimado: atenuadas (las grandes, más: dimOf)
const CAN_FILTER = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
const THREAD = 9000;           // ms que dura el hilo de una tx seguida al entrar en su bloque
const BEAT = 800;               // ms mínimos entre dos lotes de cambios del mempool: entre uno y otro, quieto
const TRAIL = [[0.045, 0.30, 0.86], [0.10, 0.16, 0.72], [0.17, 0.07, 0.58]];  // [retraso, alfa, escala]
const SPARK_COLS = ['#f7931a', '#ffb347', '#ffd27a', '#fff2c4', '#ff7a1a'];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// cubetas de fee en escala logarítmica: 64 por octava, de 1/16 a 4096 sat/vB
const FEE_BUCKETS = 1024;
const feeBucket = r => Math.max(0, Math.min(FEE_BUCKETS - 1, Math.floor((Math.log2(Math.max(1e-6, r)) + 4) * 64)));

const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = t => 1 - (1 - t) ** 3;

function makeLayer() { const c = document.createElement('canvas'); return { c, ctx: c.getContext('2d'), valid: false, ox: 0, oy: 0 }; }

// Alto que pide el próximo bloque entero a escala s en un mempool de w px de ancho: sus n celdas, el corte y el
// pasillo (ver cut() y M) y, encima, 34 px para las etiquetas del corte y para que asome la cola.
const bandNeed = (w, s, n = BAND_MAX) => (Math.ceil(n / Math.floor(w / s)) + 2 + Math.max(4, Math.round(6 / s)) + Math.max(1, Math.min(8, Math.round(7 / s)))) * s + 34;
// Cuántas celdas ocupa de verdad un próximo bloque lleno (móvil de pie, ver fitBand). En teoría 40.000 (1 MvB a 25 vB
// la celda), pero cada tx se redondea a un cuadrado de celdas enteras, casi siempre hacia abajo (una de 141 vB, la
// más común, ocupa 4 celdas = 100 vB): con mempools reales salen ~32.500 (+3 % de holgura del empaquetado). Antes se
// reservaba el peor caso (42.400) y en un teléfono de pie ~30 % del alto del mosaico quedaba como una franja vacía
// sobre el corte. Ahora se parte de lo típico (BAND_EST), se mide con cada plantilla y la escala sigue a lo medido:
// sube en cuanto la franja pide más (antes de que se salga) y baja solo al reordenarlo todo (al arrancar y tras cada
// bloque), nunca por debajo de BAND_MIN (un mempool casi vacío no agranda las txs para luego encogerlas).
const BAND_MAX = BLOCK_COLS * BLOCK_COLS * 1.06, BAND_EST = 35000, BAND_MIN = 34000, BAND_STEP = 1000;

// Dónde van los «+ −» del mosaico (px CSS del lienzo): el primer sitio de la lista que cabe dentro de R (lo que
// ocupan los cuadrados, poolBox) sin pisar la línea del corte ni sus etiquetas (cut: cutRects) ni nada de avoid
// (el «1×» y el minimapa de la lupa). En vertical, justo por debajo del corte, a la derecha: dentro del próximo
// bloque, lejos del «1×» (arriba a la izquierda), del minimapa (abajo a la derecha), de la nota pasajera (abajo, al
// centro) y de donde suelen caer los dedos de un pellizco (el centro). Antes iban arriba del todo de R, y con una
// cola fina (la del nodo del dueño) eso era encima de «PRÓXIMO BLOQUE ▾». En horizontal, arriba a la derecha.
// w×h: el par entero (el «−» sale a la izquierda del «+», que no se mueve) → { x, y } de su esquina de arriba a la izquierda
export function ctlSpot({ R, cut = [], avoid = [], vertical = true, w = 94, h = 44, m = 6 }) {
  const hit = (a, b, g) => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
  const inR = p => p.x >= R.x - 0.5 && p.y >= R.y - 0.5 && p.x + w <= R.x + R.w + 0.5 && p.y + h <= R.y + R.h + 0.5;
  const right = R.x + R.w - m - w, left = R.x + m, top = R.y + m, bottom = R.y + R.h - m - h;
  const below = Math.max(R.y, ...cut.filter(r => r.x < R.x + R.w && r.x + r.w > R.x).map(r => r.y + r.h)) + 8;
  const list = vertical ? [[right, below], [left, below], [right, bottom], [left, bottom], [right, top]] : [[right, top], [right, bottom], [left, bottom], [left, top]];
  for (const [x, y] of list) {
    const p = { x: Math.round(x), y: Math.round(y), w, h };
    if (inR(p) && !cut.some(r => hit(p, r, 4)) && !avoid.some(r => hit(p, r, 4))) return { x: p.x, y: p.y };
  }
  return { x: Math.round(right), y: Math.round(top) };      // (un panel diminuto: donde siempre)
}

// Un mismo acabado para la escena, las capas estáticas y la lupa. Agrupar las caras
// por luz evita crear gradientes o cambiar de estilo por cada transacción.
function drawFacets(c, tiles) {
  for (const light of [true, false]) {
    c.globalAlpha = light ? 0.29 : 0.24;
    c.fillStyle = light ? '#fff' : '#140b22';
    c.beginPath();
    for (let i = 0; i < tiles.length; i += 3) {
      const x = tiles[i], y = tiles[i + 1], w = tiles[i + 2];
      const b = Math.max(1, Math.min(6, Math.round(w * 0.065)));
      const a = light ? 0 : w, z = w - a, edge = light ? b : w - b;
      c.moveTo(x + a, y + z);
      c.lineTo(x + a, y + a);
      c.lineTo(x + z, y + a);
      c.lineTo(x + w - edge, y + edge);
      c.lineTo(x + edge, y + edge);
      c.lineTo(x + edge, y + w - edge);
      c.closePath();
    }
    c.fill();
  }
  c.globalAlpha = 0.055;
  c.fillStyle = '#fff';
  c.beginPath();
  for (let i = 0; i < tiles.length; i += 3) {
    const x = tiles[i], y = tiles[i + 1], w = tiles[i + 2];
    if (w < 22) continue;
    c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x, y + w); c.closePath();
  }
  c.fill();
}

export class Scene {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.pool = new Map();        // txid → ent sin confirmar
    this.poolArr = [];            // mismas ents, en orden de maquetado
    this.fading = [];             // ents que desaparecen (sustituidas, expulsadas…)
    this.block = { ents: [], rows: BLOCK_COLS, meta: null };
    this.blockIds = new Set();
    this.active = new Set();      // solo se procesan las ents en movimiento
    this.flyers = [];
    this.fx = [];                 // destellos de llegada
    this.old = null;              // instantánea del bloque saliente
    this.snap = null;             // lienzo de esa instantánea (se reutiliza de un bloque a otro)
    this.reveal = null;           // el bloque entra fundiéndose de arriba abajo {t0, sweep}
    this.landed = [];             // txs del bloque recién asentadas: pasan a la capa cacheada
    this.blockMovers = [];
    this.flight = null;           // coreografía en curso {t0, end, kind}
    this.projMode = false;        // ¿tenemos el próximo bloque proyectado del servidor?
    this.feeHint = null;          // respaldo: fee mínimo del próximo bloque (mempool-blocks)
    this.bandMin = 0; this.pick = null; this.eco = false; this.outline = false;
    this.queue = [];              // txs de /recent esperando a ver si llegan por la proyección
    this.newbies = [];            // txs nuevas a la espera del próximo lote (aún sin hueco)
    this.goners = [];             // las que ya no están en el mempool: se disuelven en el próximo lote
    this.due = [];                // con hueco reservado, esperando su momento de entrar
    this.batchGap = 2000; this.lastBatch = 0; this.unseen = 0;
    this.tplAt = 0; this.tplGap = 2000; this.tplDirty = false;   // ritmo al que el servidor rehace la plantilla
    this.gB = null; this.gQ = null;             // rejillas: franja del próximo bloque y cola
    this.F = 0; this.Fq = 0; this.M = 2; this.slack = 0;   // fondo de la franja, corte (profundidad) y pasillo
    this.frontD = 0; this.needCompact = false; this.depthTab = null; this.bandMed = 0; this.calm = false; this.urgent = false;
    this.comets = false; this.comet = null; this.cometAt = -Infinity; this.onComet = null;
    this.diff = { in: 0, out: 0, gone: 0 }; this.quietUntil = 0;
    this.fEdge = null; this.fV = 0; this.fGlow = 0;          // frontera animada
    this.dust = [];                             // fragmentos de las txs que se disuelven
    this.poolMovers = [];
    this.arrivals = [];           // instantes de llegadas nuevas (último minuto)
    this.serverNow = 0;
    this.pulse = 0; this.shine = 0; this.loading = false;
    this.wave = 0; this.sparks = [];       // onda de choque y chispas del bloque minado
    this.faces = ['#3a2306', '#24170a'];   // caras 3D del bloque (tintadas con sus fees)
    this.hoverEnt = null; this.hv = 0; this.hovAt = 0; this.selEnt = null; this.ring = null; this.mark = null; this.ghostEnt = null; this.ghostN = 0;
    this.stars = []; this.starEnts = new Map(); this.threads = [];
    this.frontier = null;
    this.stats = { band: 0, bandVsize: 0, out: 0, hidden: 0 };
    this.layers = { pool: makeLayer(), block: makeLayer() };
    this.poolMoving = 0; this.blockMoving = 0;
    this.lag = 16;                // ms por fotograma (media móvil)
    this.dirty = true; this.poolDirty = false; this.afterBlock = false; this.lastPack = 0;
    this.t0 = performance.now(); this.last = this.t0;
    this.replay = null; this.onReplay = null;  // repetición del bloque: { sorted, at, p, n, shown } (ver startReplay)
    this.zoom = null; this.onZoom = null;      // lupa: { which: 'pool'|'block', z, cx, cy } (centro de lo visible, en px de la escena) o null
    this.waitNote = '';                        // móvil sin sitio sobre el corte: «+N txs» va dentro de «▴ EN ESPERA» (main.js)
    this.onLayout = null; this.onSettle = null; this.historyTarget = null; this.onArrive = null; this.onTemplate = null;
    this.bandEst = BAND_EST; this.fitWanted = false;   // móvil de pie: celdas de la franja del próximo bloque (fitBand)
    this.lowH = 0; this.low = false;           // vertical bajo: por debajo de lowH px de alto manda el mosaico; 0 = sin ajustes de móvil (ver computeRects y setLow)
    new ResizeObserver(() => this.resize()).observe(canvas);
    addEventListener('resize', () => this.resize());          // cambios de zoom / devicePixelRatio
    document.addEventListener('visibilitychange', () => { this.last = performance.now(); this.dirty = true; });
    this.loop = t => this.frame(t);
    this.resize();
    requestAnimationFrame(this.loop);
  }

  // ---------- geometría ----------
  resize() {
    // con zoom de página (modo kiosco) la escena sigue midiendo en px de CSS y el zoom se suma a la
    // densidad del lienzo: todo crece a la vez y los píxeles siguen siendo los de la pantalla
    const z = +document.documentElement.style.zoom || 1, b = this.cv.getBoundingClientRect();
    const r = { width: b.width / z, height: b.height / z };
    if (!r.width || !r.height) return;
    const dpr = Math.min(3, (window.devicePixelRatio || 1) * z, Math.max(1, Math.sqrt(MAX_PIXELS / (r.width * r.height))));
    if (r.width === this.W && r.height === this.H && dpr === this.dpr) return;
    this.dpr = dpr; this.W = r.width; this.H = r.height;
    this.cv.width = Math.round(r.width * dpr);
    this.cv.height = Math.round(r.height * dpr);
    const cut = this.endFlight();
    this.threads.length = 0;
    this.old = null;
    const anchor = this.anchor();
    this.setZoom(null);
    this.computeRects();
    this.applyBlockTargets('instant');
    this.relayoutPool('instant');
    this.restoreAnchor(anchor);
    this.dirty = true;
    // girar o redimensionar en pleno aterrizaje lo da por terminado: que nadie se quede esperando
    // el final de una animación que ya no va a llegar (el sello del bloque, p. ej.)
    if (cut) this.onSettle?.(cut);
  }

  // Por debajo de h px de alto, la escena en vertical se aprieta (0 = nunca, ni ajuste de móvil: modo pantalla y fondo transparente)
  setLow(h) {
    if (h === this.lowH) return;
    this.lowH = h;
    if (this.W) { this.W = -1; this.resize(); }
  }

  // La mayor escala del mosaico (a medios píxeles físicos, hasta 3 px) con la que el próximo bloque entero cabe en h px; 0 = ninguna
  fitCell(w, h) {
    const d2 = 2 * this.dpr, n = this.inline ? this.bandEst || BAND_EST : BAND_MAX;
    for (let k = Math.floor(3 * d2); k >= d2 / 2; k--) if (bandNeed(w, k / d2, n) <= h + 1e-6) return k / d2;      // (con tolerancia: el panel se calcula a la medida justa)
    return 0;
  }

  // Móvil de pie: ¿pide la franja del próximo bloque (cells celdas) otra escala? Sube en cuanto hace falta (con un 3 %
  // de margen, más el redondeo a BAND_STEP: antes de que se salga por arriba); baja solo si shrink (al reordenarlo todo). true = hay que remaquetar.
  fitBand(cells, shrink) {
    if (!this.inline || !this.projMode) return false;
    const want = Math.min(BAND_MAX, Math.max(BAND_MIN, Math.ceil(cells * 1.03 * 1.03 / BAND_STEP) * BAND_STEP)), est = this.bandEst || BAND_EST;
    if (want > est || (shrink && want < est - 1.5 * BAND_STEP)) { this.bandEst = want; return true; }
    return false;
  }
  // La escala cambia ahí mismo solo sin nada a medias (un bloque volando, la lupa, la repetición); si no, al acabar (frame)
  canFit() { return !this.flight && !this.zoom && !this.replay; }
  // inline: desde compact(), que ya está reordenando el mempool con la escala nueva
  applyFit(inline = false) {
    this.fitWanted = false;
    const key = () => `${this.cell}|${this.lanes}|${this.depthMax}|${this.slot?.h}|${this.bcell}`, k = key();
    this.computeRects();
    if (key() === k) return false;
    this.applyBlockTargets('instant');
    if (!inline) { this.needCompact = true; this.poolDirty = true; this.urgent = true; }
    this.dirty = true;
    return true;
  }

  computeRects() {
    let { W, H } = this;
    if (!W) return;
    // estrecho o más alto que ancho (tableta de pie, ventana a media pantalla) = en vertical (el mempool arriba)…
    // salvo un móvil apaisado, que es todo ancho y nada de alto
    const flat = H < 320 && W > H * 1.8;
    this.inline = false;
    // Móvil apaisado (style.css, último bloque; main.js, railFn): columna a la derecha con la cabecera, el bloque y el
    // pie; la escena va en horizontal aunque el lienzo mida menos de 700 de ancho (un iPhone SE). Ver «rail», abajo.
    const rail = this.rail = (this.railFn && this.railFn()) || null;
    const v = this.vertical = !rail && ((W < 700 && !flat) || W < H * 0.97);
    const gutter = !v && !rail && W >= 980 && this.dock ? 326 : 0;
    W -= gutter;
    const rows = Math.max(BLOCK_COLS, this.block.rows || 0);
    const D = this.depth = v || rail ? 7 : 15;    // profundidad del "cubo" del bloque
    // Vertical y bajo (un móvil pequeño, o con las barras del navegador): manda el mosaico. La fila de
    // llegadas no sale, el cubo cede y los márgenes se aprietan: el mempool pasa del 40 % del alto visible.
    // narrow: vertical por estrecho (un móvil); ahí el reparto entre mosaico y cubo se ajusta a la escala (abajo).
    const low = this.low = v && !!this.lowH && H < this.lowH, narrow = this.narrow = v && !!this.lowH && W < 700;
    let cell;
    if (rail) {
      // ---- móvil apaisado: el mosaico, a la izquierda y a todo lo alto (con su propia escala, abajo: la mayor con
      // la que el próximo bloque entero llena su ancho); en la columna, entre la cabecera y el pie, el rótulo del
      // bloque, el cubo (pegado a la izquierda: a su derecha van «Informe» e «Imagen», style.css) y la fila de llegadas.
      // rail (px CSS del lienzo): x0–x1, lo útil de la columna; top, donde acaba la cabecera; bot, lo que ocupa el pie;
      // l y b, los márgenes seguros de la izquierda y de abajo (la isla y la barra de inicio); lh, alto del rótulo.
      const x = Math.max(PAD, rail.l), top = 26, bottom = H - Math.max(PAD + 4, rail.b + 14);      // (abajo, las etiquetas del corte)
      const rw = rail.x1 - rail.x0, ly = rail.top + 4, cy = ly + rail.lh + D + 3, FEED = 24, BTN = 78;
      const area = Math.max(36, Math.min(rw - D - BTN, H - rail.bot - 4 - FEED - cy));
      cell = area / BLOCK_COLS;
      this.slot = { x: rail.x0, y: cy, w: area, h: area };
      this.poolRect = { x, y: top, w: Math.max(40, rail.x0 - 26 - x), h: Math.max(40, bottom - top) };
      this.labels = { pool: { x, y: 1, w: this.poolRect.w }, block: { x: rail.x0, y: ly, w: rw, side: true }, feed: { x: rail.x0, y: cy + area + 5, w: rw } };
    } else if (!v) {
      const top = LABEL + D, availH = H - top - PAD - 4;
      const maxW = Math.min(W * 0.46, W - 2 * PAD - GAP - D - 160);
      // El bloque cede algo de ancho (como mucho un 12 %) para que, con el próximo bloque lleno, a la
      // izquierda quede hueco (~220 px) donde contar la cola: la franja ocupa ≈ lado²/alto y ~55 px
      // más de pasillo y muestra; lado² / alto + lado ≤ ancho − lo fijo.
      // Reserva sitio para la línea de tiempo de la repetición. El mempool conserva su altura.
      const timeBar = this.replay && H >= 515 ? 135 : 0;
      const a0 = Math.min(maxW, availH - timeBar), room = W - 2 * PAD - GAP - D - 275;
      const fit = room > 0 ? availH / 2 * (Math.sqrt(1 + 4 * room / availH) - 1) : 0;
      cell = Math.max(0.5, (flat ? a0 : Math.max(a0 * 0.88, Math.min(a0, fit))) / BLOCK_COLS);      // móvil apaisado: pequeño, pero entero
      const area = cell * BLOCK_COLS;
      this.slot = { x: W - PAD - D - area, y: top, w: area, h: area };
      this.poolRect = { x: PAD, y: top, w: this.slot.x - GAP - PAD, h: availH };
      // con un bloque muy pequeño su rótulo no cabe encima: se ensancha hacia la izquierda (y el del mempool le deja sitio)
      const lw = Math.max(area + D, Math.min(300, W * 0.42)), lx = W - PAD - lw;
      this.labels = { pool: { x: PAD, y: 6, w: Math.min(this.poolRect.w, lx - PAD - 12) }, block: { x: lx, y: 6, w: lw },
        feed: { x: PAD, y: top + availH, w: Math.min(272, this.poolRect.w) } };
    } else {
      // En vertical manda el mempool, que es donde se ve llegar cada tx: el bloque va abajo,
      // más pequeño y con su etiqueta al lado si cabe; el mempool lleva su propia escala
      // (más grande), la mayor con la que le cabe el próximo bloque entero y algo de cola.
      // Teléfono de pie (inline): «ENTRANDO» va en la fila del título del mempool (main.js, placeFeed) y no en una
      // propia, y el mosaico empieza justo bajo su línea de estado; abajo, el cubo a 12 px de la cadena
      const inline = this.inline = narrow && W <= 520;
      const gap = low ? 16 : GAP_V, pad = low || inline ? 12 : PAD;
      // Bloque ampliado: la cabecera de la cola queda en una sola fila.
      const top = inline ? (this.expanded ? 28 : LABEL_IN) : LABEL + (low ? 0 : TICK_V);
      const w = W - 2 * PAD, avail = H - top - gap - D - pad;
      let area = Math.min(w - D, 300, Math.max(Math.min(low ? 84 : 96, avail * 0.4), avail * (low ? 0.27 : 0.36)));      // el cubo, algo más de un tercio del alto (bajo: algo más de un cuarto)
      // Móvil: la escala del mosaico va a saltos (medios píxeles físicos), así que el reparto se ajusta al
      // salto: el cubo cede lo justo (nunca por debajo de un quinto del alto; en un teléfono de pie, del 18 %) para que el próximo bloque
      // entero quepa un salto más grande, y el mosaico llena su hueco en vez de dejar media franja vacía.
      if (narrow) {
        // (y sin pasar del ancho con el que su rótulo va al lado: si no, el rótulo sube encima del cubo y le quita al
        // mempool sus 50 px, con lo que el salto contado aquí ya no cabe; pasaba en 390×844 al ganar alto la cabecera)
        area = Math.min(area, Math.max(80, w - D - 12 - 150));
        const min = Math.min(area, Math.max(80, avail * (inline ? 0.18 : 0.2))), s = this.fitCell(w, avail - min);
        if (s) area = Math.max(min, Math.min(area, avail - bandNeed(w, s, inline ? this.bandEst || BAND_EST : BAND_MAX)));
        // el bloque va a medios píxeles físicos (bcell, abajo): con un cubo que no cae en un salto, lo que sobra
        // quedaba como una franja vacía bajo el cubo (hasta 33 px a 3×, 50 a 2×). Se ajusta aquí, y lo que sobra es del mempool
        const d2 = 2 * this.dpr, q = Math.floor(area / BLOCK_COLS * d2 + 1e-6) / d2 * BLOCK_COLS;
        if (q * this.dpr >= 2 * BLOCK_COLS - 1e-6) area = q;
      }
      if (this.expanded) area = Math.max(40, Math.min(w - D, avail - LABEL - 26));
      const side = !this.expanded && w - area - D - 12 >= 150;
      cell = area / BLOCK_COLS;
      this.slot = { x: side ? W - PAD - D - area : (W - area - D) / 2, y: H - pad - area, w: area, h: area };
      this.poolRect = { x: PAD, y: top, w, h: Math.max(20, this.slot.y - D - gap - (side ? 0 : LABEL) - top) };
      this.labels = { pool: { x: PAD, y: 4, w }, feed: inline ? { x: PAD, y: 4, w, inline } : low ? null : { x: PAD, y: LABEL - 2, w },
        block: side ? { x: PAD, y: this.slot.y - D, w: this.slot.x - PAD - 12, side } : { x: PAD, y: this.slot.y - D - LABEL + 2, w } };
    }
    if (gutter) {
      for (const r of [this.slot, this.poolRect, this.labels.pool, this.labels.block, this.labels.feed]) if (r) r.x += gutter;
    }
    // bloques con más filas que columnas se encogen para caber; en horizontal el mempool usa
    // la misma escala que el bloque para que las txs no cambien de tamaño al volar.
    // Las celdas se ajustan a medios píxeles físicos: así todas las txs de 2 celdas (las más
    // comunes) miden lo mismo y no aparecen vetas por redondeo
    // (por debajo de 2 píxeles físicos por celda el ajuste se comería demasiado bloque: escala exacta)
    const d2 = 2 * this.dpr, raw = cell * Math.min(1, BLOCK_COLS / rows);
    this.bcell = !(v && this.expanded) && raw * this.dpr >= 2 ? Math.floor(raw * d2 + 1e-6) / d2 : Math.max(0.25, raw);
    const P = this.poolRect;
    // en vertical el mempool tiene escala propia: ~1 MvB más un 30 % de holgura (cola y texto);
    // si el ajuste a medio píxel le quitara mucho (pantallas de densidad 1), se ajusta a cuartos
    const pr = Math.min(3, Math.sqrt(P.w * P.h / (1.3 * BLOCK_COLS * BLOCK_COLS)));
    const pq = Math.floor(pr * d2) / d2;
    // (móvil apaisado: como en vertical, pero el próximo bloque llena el ancho del panel y sus carriles van a lo alto)
    const pc = this.cell = v && this.expanded ? Math.max(0.5, pr) : rail ? Math.max(this.bcell, this.fitCell(P.h, P.w)) : !v ? this.bcell : Math.max(this.bcell, (narrow && this.fitCell(P.w, P.h)) || (pq >= pr * 0.85 ? pq : Math.floor(pr * 2 * d2) / (2 * d2)));
    this.M = Math.max(1, Math.min(8, Math.round(7 / pc)));               // pasillo entre la franja y la cola (~7 px)
    this.lanes = Math.max(4, Math.floor((v ? P.w : P.h) / pc));        // carriles a lo largo del borde que da al bloque
    this.laneOff = v ? (P.w - this.lanes * pc) / 2 : 0;
    this.depthMax = (v ? P.h : P.w) / pc;
    const bw = this.bcell * BLOCK_COLS, bh = this.bcell * (this.block.rows || BLOCK_COLS);
    // el bloque se pega al lado del mempool (horizontal) o se centra (vertical); el marco 3D lo abraza
    const bx = v ? this.slot.x + (this.slot.w - bw) / 2 : this.slot.x;
    this.blockRect = { x: bx, y: this.slot.y, w: bw, h: bh };
    // El cubo mide lo que el bloque llena de verdad: lleno (por peso) se ciñe al mosaico, sin banda
    // negra debajo; a medias, el alto entero es el bloque completo y lo que sobra se rotula «libre N %».
    const wt = this.block.ents.length ? this.block.meta?.weight : 0, fill = wt > 0 ? Math.min(1, wt / 4e6) : 0;
    const boxH = fill ? Math.min(this.slot.h, Math.max(bh, bh / fill)) : this.slot.h;
    this.box = { x: bx, y: this.slot.y, w: bw, h: boxH };
    this.freeBand = fill && boxH - bh >= 24 ? { y: this.slot.y + bh, h: boxH - bh, pct: Math.round((1 - fill) * 100) } : null;
    this.sizeLayer(this.layers.pool, this.poolRect, 2);
    this.sizeLayer(this.layers.block, this.slot, 2);
    this.free = null; // Se vuelve a medir con la nueva posición del mosaico.
    this.onLayout?.({ pool: this.poolRect, block: this.slot, labels: this.labels, vertical: v, depth: D, rail: !!rail });
  }
  // Móvil apaisado: la columna (railFn) cambió sin que cambie el lienzo (otra cabecera, otro rótulo): otro reparto
  railCheck() {
    if (!this.W || !this.railFn) return;
    if (JSON.stringify(this.railFn() || null) !== JSON.stringify(this.rail || null)) { this.W = -1; this.resize(); }
  }

  sizeLayer(L, R, m) {
    const d = this.dpr;
    L.ox = Math.floor((R.x - m) * d); L.oy = Math.floor((R.y - m) * d);
    const w = Math.ceil((R.w + 2 * m) * d) + 1, h = Math.ceil((R.h + 2 * m) * d) + 1;
    if (L.c.width !== w || L.c.height !== h) { L.c.width = w; L.c.height = h; }
    L.valid = false;
  }

  // ---------- entidades ----------
  makeEnt(t) {
    const rate = t.rate ?? (t.vsize ? t.fee / t.vsize : 0);
    return {
      id: t.txid, fee: t.fee, vsize: t.vsize, value: t.value, rate, time: t.time, flags: t.flags,
      cells: cellsFor(t.vsize || 140), col: feeCss(rate), fcol: '#fff',
      x: 0, y: 0, s: 0, a: 0, vx: 0, vy: 0, z: 1, tx: 0, ty: 0, ts: 0, ta: 1, flash: 0, fd: 1.6, hold: 0,
      born: performance.now(), band: false, vis: true, where: 'pool', fl: null, spawn: null,
      gl: 0, gd: 0, gs: 1, g: null, placed: false, mov: false, dead: false, gone: false,
      dim: 1, cross: 0, at: 0, wait: false, fresh: false, quiet: false, tk: 0, moved: false,
    };
  }

  ghost(e) { return { x: e.x, y: e.y, s: e.s, a: e.a, col: e.col, vis: true, where: 'pool', flash: 0 }; }
  // Efectos efímeros (ondas, fantasmas que se apagan). Con la pestaña oculta no hay fotogramas
  // que los consuman, así que no se crean: una pestaña olvidada no acumula memoria.
  addFx(f) { if (!document.hidden && this.fx.length < 600) this.fx.push(f); }
  fade(e) { if (!document.hidden && this.fading.length < 4000) this.fading.push(this.ghost(e)); }
  split() { return this.projMode || this.feeHint != null; }
  has(id) { return this.pool.has(id) || this.blockIds.has(id); }

  // Intensidad de una tx según lo que paga frente a la fee típica (mediana) del próximo
  // bloque: ~0,1 si le toca esperar, 0,4 en la mediana, >0,8 si paga 4× la mediana (con
  // prisa). Relativa a la mediana y no al corte: con el mempool vacío el corte es ~0,1 y
  // entonces casi todo parecería urgente.
  heat(rate) {
    const ref = Math.max(0.1, this.bandMed || (this.projMode ? this.bandMin : this.feeHint) || 1);
    return Math.max(0.08, Math.min(1, 0.4 + Math.log2(Math.max(1e-3, rate) / ref) / 4.5));
  }

  // marca una ent como "en movimiento": se pinta cada frame por encima de la capa cacheada
  wake(e) {
    this.active.add(e);
    if (e.where === 'pool' && !e.mov) { e.mov = true; this.layers.pool.valid = false; }
  }

  // kind: cómo entra en escena ('fresh' recién llegada, 'promo' entra en la plantilla desde el
  // mempool profundo, 'intro'/'bulk'/'fade' sin fanfarria). quiet: en ráfagas, entrada discreta.
  // fresh: es una llegada nueva al mempool (cuenta para el ritmo y el feed).
  // Aún no se dibuja: el próximo lote (ver tidy) le reserva su hueco y le da su momento de entrar.
  spawn(t, band, kind, quiet = false, fresh = kind === 'fresh') {
    const e = this.makeEnt(t);
    // sin proyección del servidor, la franja la decide el fee de corte de mempool-blocks
    e.band = this.projMode ? band : this.feeHint == null || e.rate >= this.feeHint;
    e.spawn = kind; e.quiet = quiet; e.fresh = fresh;
    this.pool.set(e.id, e);
    this.poolArr.push(e);
    this.newbies.push(e);
    // con la pestaña oculta no hay lotes que limpien: lo que entra y sale sin dibujarse se purga aquí
    if (document.hidden && ++this.unseen % 1024 === 0) { this.newbies = this.newbies.filter(x => !x.dead); this.poolArr = this.poolArr.filter(x => !x.dead && x.where === 'pool'); }
    this.poolDirty = true;
    return e;
  }

  // Se va del mempool (minada, sustituida, expulsada): se disuelve y deja un hueco.
  kill(e) {
    this.pool.delete(e.id);
    this.active.delete(e);
    this.release(e);
    e.dead = true;
    if (e.vis && e.a > 0.05 && !e.spawn) { if (reduceMotion.matches || this.calm || document.hidden) this.fade(e); else this.dissolve(e); }
    if (this.hoverEnt === e) this.hoverEnt = null;
    if (this.selEnt === e) this.selEnt = null;
    this.layers.pool.valid = false;
    this.poolDirty = true;
  }

  isFresh(t) { return t.time == null || this.serverNow - t.time < 45; }

  // Txs nuevas vistas por /api/mempool/recent (una muestra). Si tenemos la proyección
  // esperamos un poco: si la tx entra en el próximo bloque, llegará por ahí con su sitio.
  addTx(t) {
    if (document.hidden || this.has(t.txid)) return;          // es una muestra: sin nadie mirando, no se guarda
    const now = performance.now();
    this.queue.push({ t, at: this.projMode ? now + 2500 : Math.max(now, this.t0 + 3500) });
  }

  flushQueue(now) {
    let i = 0;
    while (i < this.queue.length && this.queue[i].at <= now) {
      const { t } = this.queue[i++];
      if (!this.has(t.txid)) this.spawn(t, false, 'fresh');
    }
    if (i) this.queue.splice(0, i);
  }

  // Contenido estimado del próximo bloque (lista completa o delta). Aquí solo se anota quién
  // entra, quién sale y quién ya no está; el dibujo cambia en el siguiente lote (tidy), todo a
  // la vez: las que entran avanzan y se encienden al cruzar el corte, las que salen retroceden
  // y se apagan, y las que ya no están en el mempool se disuelven.
  applyProjection(p) {
    const list = p.full || p.added || [];
    for (const t of list) if (t.time > this.serverNow) this.serverNow = t.time;
    const now = performance.now(), d = this.diff;
    if (this.tplAt && now - this.tplAt < 6000) this.tplGap += (Math.max(300, now - this.tplAt) - this.tplGap) * 0.3;
    this.tplAt = now; this.tplDirty = true;
    // Enorme (miles, p. ej. al reconectar): se reordena todo de una vez, deslizándose.
    if (!p.full && (p.added?.length || 0) + (p.removed?.length || 0) > 1500 && this.projMode) this.needCompact = true;
    const add = t => {
      if (this.blockIds.has(t.txid)) return;
      const e = this.pool.get(t.txid);
      if (!e) { this.spawn(t, true, this.isFresh(t) ? 'fresh' : 'promo'); d.in++; return; }
      this.setRate(e, t.rate);
      if (e.gone) { e.gone = false; d.gone--; }
      if (!e.band) { e.band = true; d.in++; }
    };
    // si paga claramente más que el corte, no la ha echado el fee: se fue del mempool
    // (minada, sustituida por RBF o en conflicto); si no, vuelve a la cola
    // (con la pestaña oculta los bloques no se dibujan uno a uno: lo que sale de la plantilla
    // suele haberse minado, así que se retira en vez de dejarlo en la cola para siempre)
    const drop = (e, min) => {
      if (!e || !e.band || e.gone || e.ghost) return;
      if (document.hidden) { this.kill(e); d.gone++; }
      else if (e.rate > min * 1.25 + 0.01) { e.gone = true; this.goners.push(e); d.gone++; }
      else { e.band = false; d.out++; }
    };
    if (p.full) {
      const intro = !this.projMode;
      this.projMode = true;
      const ids = new Set();
      let min = Infinity;
      for (const t of p.full) { ids.add(t.txid); if (t.rate > 0 && t.rate < min) min = t.rate; }
      if (intro) {                 // primera carga: todo a la vez, ordenado, en ola desde el bloque
        this.needCompact = true;
        this.quietUntil = now + 3000;
        for (const t of p.full) {
          if (this.blockIds.has(t.txid)) continue;
          const e = this.pool.get(t.txid);
          if (e) { e.band = true; this.setRate(e, t.rate); } else this.spawn(t, true, 'intro');
        }
        for (const e of this.pool.values()) if (!ids.has(e.id) && !e.ghost) e.band = false;
      } else {
        for (const t of p.full) add(t);
        for (const e of [...this.pool.values()]) if (!ids.has(e.id)) drop(e, min);
      }
      if (this.quietUntil > now) d.in = d.out = d.gone = 0;      // al arrancar o tras un bloque no se resume
    } else {
      for (const t of p.added || []) add(t);
      for (const id of p.removed || []) drop(this.pool.get(id), this.bandMin);
      for (const c of p.changed || []) {          // cambia su fee efectivo (CPFP, aceleración…)
        const e = this.pool.get(c.txid);
        if (e && c.rate != null && c.rate !== e.rate) { this.setRate(e, c.rate); if (!e.spawn) this.glow(e, 0.5); }
      }
    }
    this.poolDirty = true;
  }

  // resumen de cada actualización de la plantilla (no al arrancar ni justo tras un bloque)
  reportDiff(now) {
    const d = this.diff;
    if ((d.in > 0 || d.out > 0 || d.gone > 0) && now > this.quietUntil && this.split()) {
      this.onTemplate?.({ in: Math.max(0, d.in), out: Math.max(0, d.out), gone: Math.max(0, d.gone) });
      this.fGlow = Math.max(this.fGlow, Math.min(1, 0.3 + (d.in + d.out + d.gone) / 30));   // la frontera brilla según el tamaño del cambio
    }
    d.in = d.out = d.gone = 0;
  }

  glow(e, k) {
    if (reduceMotion.matches || !e.vis) return;
    e.flash = Math.max(e.flash, k); e.fcol = feeGlow(e.rate); e.fd = 1.6;
    this.wake(e);
  }

  setRate(e, rate) {
    if (rate == null || rate === e.rate) return;
    e.rate = rate; e.col = feeCss(rate);
    this.layers.pool.valid = false; this.dirty = true;
  }

  // La escala de color ha cambiado (color.js, setScale): todo lo pintado toma su color nuevo.
  recolor() {
    for (const e of this.pool.values()) e.col = feeCss(e.rate);
    for (const e of this.block.ents) if (!e.coinbase) e.col = feeCss(e.rate);
    if (this.faceRates) this.faces = this.faceRates.map(feeCss);
    this.layers.pool.valid = this.layers.block.valid = false; this.dirty = true;
  }

  setFeeHint(rate) {
    if (rate === this.feeHint) return;
    this.feeHint = rate;
    if (!this.projMode) this.poolDirty = true;
  }

  evict() {
    const extra = this.pool.size - POOL_MAX;
    if (extra <= 0) return;
    const out = [...this.pool.values()].filter(e => !e.band && !e.ghost).sort((a, b) => a.rate - b.rate || a.born - b.born);
    for (let i = 0; i < Math.min(extra, out.length); i++) {
      const e = out[i];
      this.pool.delete(e.id); this.active.delete(e); this.release(e); e.dead = true;
      if (e.vis && e.a > 0.05) this.fade(e);
    }
  }

  // ---------- rejillas del mempool ----------
  // Dos rejillas (grid.js), una a cada lado del corte: la franja del próximo bloque (gB, pegada
  // al bloque, de la profundidad 0 a la del corte Fq) y la cola (gQ, detrás del corte y de un
  // pasillo de M celdas por el que pasa la línea). Así la frontera es siempre una recta: nada
  // brillante queda detrás ni nada apagado delante. Dentro de cada una, cada tx tiene un hueco
  // fijo y va a la profundidad que le toca por su fee.
  // Los cambios se aplican por lotes (tidy), no de uno en uno: se retira lo que sale, se coloca lo
  // que entra (desalojando solo a lo que paga menos), se cierran huecos hacia el bloque y todo se
  // mueve a la vez; hasta el lote siguiente el mosaico queda quieto. Reordenar todo por fee
  // (compact) mueve miles de cuadrados a sitios lejanos: solo al arrancar, tras cada bloque y al
  // cambiar el tamaño.
  gridOk() { return !!this.gB && !this.needCompact && this.gB.L === this.lanes; }
  release(e) { if (e.placed) e.g.take(e); }

  // profundidad que corresponde a una fee: la parte de la franja (o de la cola) que paga más
  // (tablas que prepara indexBand)
  depthFor(rate) {
    const T = this.depthTab;
    return T && T.total ? Math.round(this.tight() * T.above[feeBucket(rate)] / T.total) : 0;
  }
  // fondo justo de la franja: sus celdas más el ~3 % de huecos que deja cualquier empaquetado
  tight() { return Math.ceil(this.gB.cells * 1.03 / this.gB.L) + 1; }
  depthQ(rate) {
    const T = this.depthTab;
    return T && T.qTotal ? Math.round(this.gQ.end() * T.qAbove[feeBucket(rate)] / T.qTotal) : 0;
  }

  // Tras cada maquetado: histogramas de vbytes por fee (escala logarítmica, ~1 % por cubeta) de
  // la franja y de la cola → profundidad que toca a cada fee, y fee mediana (por vbytes) del
  // próximo bloque, que es la referencia de "cuánto se nota" cada llegada. O(n), sin ordenar.
  indexBand() {
    const mk = () => new Float64Array(FEE_BUCKETS);
    const T = this.depthTab ||= { hist: mk(), above: mk(), total: 0, qHist: mk(), qAbove: mk(), qTotal: 0 };
    const h = T.hist, q = T.qHist; h.fill(0); q.fill(0);
    let total = 0, qt = 0;
    for (const e of this.poolArr) {
      if (!e.placed || e.dead) continue;
      const v = e.vsize || 0, b = feeBucket(e.rate);
      if (e.g === this.gQ) { q[b] += v; qt += v; } else { h[b] += v; total += v; }
    }
    T.total = total; T.qTotal = qt;
    let acc = 0, qa = 0, med = 0;
    for (let b = FEE_BUCKETS - 1; b >= 0; b--) {
      T.above[b] = acc; acc += h[b];
      T.qAbove[b] = qa; qa += q[b];
      if (!med && total && acc >= total / 2) med = 2 ** (b / 64 - 4);
    }
    this.bandMed = med;
  }

  // Sitio en la franja según su fee. Si no hay hueco cerca de su profundidad, desaloja lo mínimo
  // (solo txs que pagan menos; una grande —consolidación— puede mover a alguna que pague más para
  // no acabar al fondo con una fee alta) y las desalojadas van al hueco más cercano. Si la franja
  // está llena, crece por detrás (y el corte con ella).
  // l0: carril preferido (la tx ya estaba a la vista): se busca sitio cerca, sin cruzar el mempool.
  putBand(e, l0 = -1) {
    const G = this.gB, s = e.gs, R = this.calm ? 10 : 24;         // (en una avalancha se busca menos lejos)
    const back = Math.max(this.tight(), s), hi = this.split() ? back : Infinity;
    const d0 = Math.min(this.depthFor(e.rate), back - s);
    const spot = G.near(s, d0, l0, 0, hi, Math.max(6, Math.round(back * 0.12)));
    if (spot) { G.put(e, spot[0], spot[1]); return; }
    const r = e.rate, big = s >= 6;
    if (this.oust(G, e, d0, l0, hi, x => (x.rate >= r ? (big ? 6 + x.gs * x.gs : Infinity) : 1 + x.gs * x.gs * 0.12), R, !this.calm)) return;
    // todo lo de su sitio paga más: al fondo, entre las más pequeñas (que caben en cualquier hueco)
    if (s > 1 && s <= back && this.oust(G, e, back - s, l0, hi, x => (x.gs >= s ? Infinity : 1 + x.gs * x.gs * 0.12 + (x.rate > r ? 1 : 0)), R)) return;
    const p = G.near(s, back, l0, 0, Infinity, Infinity, 0.05);
    G.put(e, p[0], p[1]);
  }

  // e se queda con el sitio menos costoso cerca de (l0, d0) y las desalojadas van al hueco libre
  // más cercano; si no lo hay, al fondo (la franja crece). relay: en vez de saltar al fondo una
  // que paga bastante, se corre la fila (así el orden por fee se mantiene).
  oust(G, e, d0, l0, hi, cost, R = 3, relay = false) {
    const sh = G.shove(e.gs, d0, l0, 0, hi, R, cost);
    if (!sh) return false;
    const [l, d, out] = sh;
    for (const x of out) G.take(x);
    G.put(e, l, d);
    for (const x of [...out].sort((a, b) => b.gs - a.gs)) {
      let p = G.near(x.gs, x.gd, x.gl, 0, hi, 32), y = x;
      if (!p) {
        if (relay) y = this.relay(G, x, Math.min(hi, G.end()), e);
        p = G.near(y.gs, Math.min(hi, G.end()), y.gl, 0, Infinity, Infinity, 0.05);
      }
      G.put(y, p[0], p[1]);
    }
    return true;
  }

  // x (sin sitio) ocupa el de otra de su mismo tamaño que paga menos, a medio camino del fondo;
  // y esa, el de otra. Devuelve la que se queda sin sitio: la que menos paga de la fila, que es
  // a la que le toca el fondo. Como son del mismo tamaño, no se abre ni un hueco.
  relay(G, x, back, keep) {
    const L = G.L, own = G.own, s = x.gs;
    for (let hop = 0; hop < 2; hop++) {
      const dT = Math.round(x.gd + (back - x.gd) / 2);
      if (dT - x.gd < 6) break;
      let y = null;
      scan: for (let r = 0; r <= 6; r++) for (const d of r ? [dT + r, dT - r] : [dT]) {
        if (d <= x.gd || d + s > back) continue;
        const o = d * L;
        for (let i = 0; i <= 24; i++) for (const l of i ? [x.gl + i, x.gl - i] : [x.gl]) {
          const c = l >= 0 && l < L ? own[o + l] : null;
          if (c && c !== keep && c.gs === s && c.rate < x.rate && c.gd > x.gd) { y = c; break scan; }
        }
      }
      if (!y) break;
      const l = y.gl, d = y.gd;
      G.take(y); G.put(x, l, d);
      x = y;
    }
    return x;
  }

  // Sitio en la cola: las que salen de la plantilla, justo detrás del corte y en su carril
  // (retroceden en línea recta); las que llegan, a la profundidad de su fee. Si no hay hueco,
  // desalojan a las de ese sitio, que se van más atrás.
  putQueue(e, d0, l0 = -1) {
    const G = this.gQ, s = e.gs, r = e.rate;
    let spot = G.near(s, d0, l0, 0, Infinity, 8);
    if (!spot) {
      const sh = G.shove(s, d0, l0, 0, Infinity, 2, x => 1 + x.gs * 0.25 + (x.rate > r ? 3 : 0));
      if (sh) {
        const [l, d, out] = sh;
        for (const x of out) G.take(x);
        G.put(e, l, d);
        for (const x of [...out].sort((a, b) => b.gs - a.gs)) {
          const p = G.near(x.gs, x.gd + 1, x.gl, Math.max(0, x.gd - 1), Infinity, Infinity, 0.1);     // el hueco más cercano de detrás
          G.put(x, p[0], p[1]);
        }
        return;
      }
      spot = G.near(s, d0, l0);
    }
    G.put(e, spot[0], spot[1]);
  }

  // Gravedad hacia el bloque (o hacia el corte, en la cola): los huecos los ocupan las de detrás,
  // que avanzan en recto o, si a un lado pueden avanzar más, de lado (hasta W carriles: como
  // arena que se asienta). Así los huecos "viajan" hacia el fondo, como en una cola que avanza,
  // y el fondo queda parejo.
  // from: profundidad a partir de la cual se mira a los lados; tail: solo se repasa ese fondo.
  gravity(G, W = 1, from = 0, tail = false) {
    const list = [];
    for (const e of this.poolArr) if (e.placed && e.g === G && !e.dead && (!tail || e.gd >= from)) list.push(e);
    list.sort((a, b) => (a.gd - b.gd) || (a.gl - b.gl));
    const drop = (e, l, d) => { while (d > 0 && G.canAt(e, l, d - 1)) d--; return d; };
    for (const e of list) {
      const l0 = e.gl, d0 = e.gd;
      if (!d0) continue;
      let bl = l0, bd = drop(e, l0, d0), bs = bd;
      for (let k = 1, w = d0 >= from ? W : 1; k <= w; k++) for (const l of [l0 - k, l0 + k]) {
        if (bs <= k * 0.3 || !G.canAt(e, l, d0)) continue;
        const d = drop(e, l, d0), sc = d + k * 0.3;
        if (sc < bs - 0.5) { bs = sc; bl = l; bd = d; }
      }
      if (bd !== d0 || bl !== l0) { G.take(e); G.put(e, bl, bd); }
    }
  }

  // El fondo de la franja se iguala: lo que sobresale de la profundidad justa pasa al hueco
  // libre más cercano de más adelante. Así el borde que da al corte queda parejo.
  trim() {
    const G = this.gB, L = G.L, tight = this.tight(), lim = tight + 3;      // (3 filas de más son el relieve normal)
    for (let pass = 0; pass < 8; pass++) {        // las desalojadas (siempre más pequeñas) pasan a su vez
      const end = G.end();
      if (end <= lim) return;
      const seen = new Set();
      for (let d = end - 1; d >= lim; d--) { const o = d * L; for (let l = 0; l < L; l++) { const x = G.own[o + l]; if (x) seen.add(x); } }
      let n = 0;
      for (const e of [...seen].sort((a, b) => (b.gd + b.gs) - (a.gd + a.gs) || a.gs - b.gs)) {
        const l0 = e.gl, d0 = e.gd, s = e.gs;
        G.take(e);
        const p = G.near(s, tight - s, l0, 0, tight, 40);
        if (p) { G.put(e, p[0], p[1]); n++; }
        // una grande que asoma no cabe en ningún hueco: se hace sitio entre las pequeñas
        else if (s >= 3 && s <= tight && this.oust(G, e, tight - s, l0, tight, x => (x.gs >= s ? Infinity : 1 + x.gs * x.gs * 0.12), s >= 8 ? 4 * s : 24)) n++;
        else G.put(e, l0, d0);
      }
      if (!n) return;
    }
  }

  // El corte va un poco por detrás del fondo justo de la franja (holgura: ahí caen las que no
  // encuentran hueco hasta que lo hay) y no se mueve con cada lote: retrocede solo si la franja
  // no cabe y avanza cuando lleva un rato sobrando sitio. Si se mueve, la cola entera va con él.
  cut(now) {
    const want = this.split() ? this.tight() + Math.max(4, Math.round(6 / this.cell)) : 0;
    if (now || this.F > this.Fq) { this.Fq = Math.max(this.F, want); this.slack = 0; }
    else if (Math.max(this.F, want) < this.Fq - 2 && ++this.slack >= 4) { this.Fq = Math.max(this.F, want); this.slack = 0; }
    else if (Math.max(this.F, want) >= this.Fq - 2) this.slack = 0;
  }

  // cifras, corte (profundidad y línea) y hueco libre al fondo
  measure() {
    const R = this.poolRect, c = this.cell, v = this.vertical, split = this.split(), gQ = this.gQ;
    let nBand = 0, bandVsize = 0, hidden = 0, min = Infinity, total = 0;
    for (const e of this.poolArr) {
      if (!e.placed || e.dead || e.ghost) continue;            // el fantasma ocupa sitio pero no cuenta
      total++;
      if (e.gd + e.gs + (e.g === gQ ? this.Fq + this.M : 0) > this.depthMax + 0.01) hidden++;
      if (e.band) { nBand++; bandVsize += e.vsize || 0; if (e.rate < min) min = e.rate; }
    }
    const qEnd = gQ.end(), used = qEnd ? this.Fq + this.M + qEnd : this.F;
    this.frontD = split ? this.Fq : 0;
    this.bandMin = nBand ? min : 0;
    this.stats = { band: split ? nBand : 0, bandVsize, out: total - (split ? nBand : 0), hidden, total };
    const ld = this.Fq + this.M / 2;                           // la línea va por el centro del pasillo
    const F = split && nBand && this.Fq + this.M < this.depthMax - 0.5 ? { edge: v ? R.y + R.h - ld * c : R.x + R.w - ld * c, v } : null;
    if (F && (this.fEdge == null || !this.frontier || this.frontier.v !== F.v)) { this.fEdge = F.edge; this.fV = 0; }
    this.frontier = F;
    const fdp = Math.max(0, this.depthMax - used) * c;
    this.free = v ? { x: R.x, y: R.y, w: R.w, h: fdp } : { x: R.x, y: R.y, w: fdp, h: R.h };
  }

  // las de la cola, atenuadas; las grandes más, para que no pesen más que el próximo bloque
  dimOf(e) { return OUT_ALPHA - 0.14 * Math.max(0, Math.min(1, (e.gs * this.cell - 12) / 48)); }

  aim(e, now, mode = 'tween') {
    const R = this.poolRect, c = this.cell, v = this.vertical, s = e.gs, size = s * c, q = e.g === this.gQ;
    const dep = e.gd + (q ? this.Fq + this.M : 0);
    const x = (v ? R.x + this.laneOff + e.gl * c : R.x + R.w - (dep + s) * c) + size / 2;
    const y = (v ? R.y + R.h - (dep + s) * c : R.y + e.gl * c) + size / 2;
    const vis = dep + s <= this.depthMax + 0.01;
    if (!e.spawn) {
      if (!vis && e.vis && e.a > 0.05) this.fade(e);          // se va al fondo: se apaga
      if (vis && !e.vis) { e.x = x; e.y = y; e.s = size; e.a = 0; e.vx = e.vy = 0; e.vis = true; this.wake(e); }   // asoma: aparece en su sitio
    }
    e.vis = vis; e.dim = this.dimOf(e);
    this.target(e, x, y, size, q ? e.dim : 1, mode, now, dep);
  }

  // ---------- maquetado del mempool ----------
  relayoutPool(mode = 'tween') {
    this.poolDirty = false; this.urgent = false; this.tplDirty = false;
    if (!this.poolRect) return;
    const now = performance.now();
    if (this.goners.length) { this.calm = this.goners.length > 80; for (const e of this.goners) if (e.gone && !e.dead) this.kill(e); this.goners.length = 0; this.poolDirty = false; }
    this.evict();
    if (this.newbies.length > 1200) this.needCompact = true;       // avalancha (p. ej. al reconectar): todo de una vez, sin fanfarria
    if (!this.gridOk() || mode === 'flow') { this.needCompact = false; this.compact(mode, now); }
    else this.tidy(mode, now);
    if (this.gB && this.fitBand(this.gB.cells, false)) this.fitWanted = true;      // la franja pide más sitio: otra escala (frame)
    this.indexBand();
    if (mode === 'instant' || reduceMotion.matches) { this.fEdge = this.frontier?.edge ?? null; this.fV = 0; }
    this.layers.pool.valid = false;
    this.dirty = true;
  }

  // Orden completo por fee: lo más caro pegado al bloque; a un lado del corte lo que entraría
  // en el próximo bloque (brillante) y al otro lo que sigue esperando (atenuado).
  compact(mode, now) {
    let L = this.lanes;
    const hint = this.feeHint, split = this.split();
    const arr = [...this.pool.values()];
    if (!this.projMode) for (const e of arr) e.band = hint == null || e.rate >= hint;
    // móvil de pie: la escala, a la medida de esta plantilla (fitBand); al arrancar, antes de colocar nada
    if (this.inline && this.projMode) {
      let n = 0;
      for (const e of arr) if (e.band && !e.ghost) n += Math.min(e.cells, L) ** 2;
      const was = this.bandEst;
      if (this.fitBand(n, true)) {
        if (this.canFit()) { if (this.applyFit(true)) L = this.lanes; }
        else if (this.bandEst > was) this.fitWanted = true;      // crecer no espera (la franja se saldría)…
        else this.bandEst = was;                                  // …encoger sí: en el próximo reordenado, no al soltar la lupa
      }
    }
    const many = this.newbies.length > 60;
    const B = [], Q = [];
    for (const e of arr) {
      e.gs = Math.min(e.cells, L); e.placed = false; e.g = null;
      if (e.spawn) { e.at = 0; if (many && (e.spawn === 'fresh' || e.spawn === 'promo') && mode !== 'flow') { e.spawn = 'bulk'; e.quiet = true; } }
      (split && !e.band ? Q : B).push(e);
    }
    this.newbies.length = 0;
    this.gB = this.fill(B, L, true); this.gQ = this.fill(Q, L, false);
    this.poolArr = B.concat(Q);
    this.trim();
    this.F = this.gB.end();
    this.cut(true);
    this.measure();
    if (mode !== 'tween' || this.fEdge == null) { this.fEdge = this.frontier?.edge ?? null; this.fV = 0; }
    this.aimKey = '';
    for (const e of this.poolArr) { e.moved = false; this.aim(e, now, mode); }
    this.diff.in = this.diff.out = this.diff.gone = 0;
  }

  // Empaqueta una lista por fee (lo que más paga, delante). align: las grandes se adelantan lo
  // que miden para acabar a la altura de su fee en vez de asomar por detrás del resto.
  fill(list, L, align) {
    list.sort((a, b) => (b.rate - a.rate) || (a.born - b.born));
    if (align) {
      let acc = 0;
      for (const e of list) { e.ord = acc / L - (e.gs > 3 ? e.gs : 0); acc += e.gs * e.gs; }
      list.sort((a, b) => a.ord - b.ord);
    }
    const { pos, rows } = pack(list.map(e => e.gs), L, -1, true);
    const G = new Grid(L, Math.max(64, rows + 32));
    for (let i = 0; i < list.length; i++) G.put(list[i], pos[3 * i], pos[3 * i + 1]);
    return G;
  }

  // Un lote: todo lo que ha cambiado desde el anterior se recoloca de una vez.
  tidy(mode, now) {
    const d = this.diff;
    if (!this.projMode) {          // sin proyección: la franja la marca el fee de corte
      const hint = this.feeHint;
      for (const e of this.pool.values()) {
        const b = hint == null || e.rate >= hint;
        if (b !== e.band) { e.band = b; if (!e.spawn) { if (b) d.in++; else d.out++; } }
      }
    }
    const split = this.split(), gB = this.gB, gQ = this.gQ;
    const arr = this.poolArr = this.poolArr.filter(e => !e.dead && e.where === 'pool');
    const ins = [], outs = [], nb = [], nq = [];
    for (const e of arr) {
      const q = split && !e.band;
      if (!e.placed) { e.gs = Math.min(e.cells, this.lanes); (q ? nq : nb).push(e); }
      else if ((e.g === gQ) !== q) (q ? outs : ins).push(e);
    }
    this.newbies.length = 0;
    // Cambio grande (cientos de golpe: pico de fees): cada tx va a su sitio pero sin destellos,
    // ondas ni polvo por tx, que serían un caos.
    const calm = this.calm = ins.length + outs.length + nb.length + nq.length > 160;
    const bySize = (a, b) => (b.gs - a.gs) || (b.rate - a.rate);
    for (const e of outs) { e.l0 = e.gl; gB.take(e); }
    for (const e of ins) { e.l0 = e.gl; gQ.take(e); e.cross = calm ? 0.25 : 0.5; }
    for (const e of ins.sort(bySize)) this.putBand(e, e.l0);
    for (const e of nb.sort(bySize)) this.putBand(e);
    this.gravity(gB, 16, this.tight() - 30);
    this.trim();
    this.gravity(gB, 16, this.tight() - 30, true);
    // el corte sigue a la franja: retrocede en cuanto hace falta y avanza cuando sobra sitio un rato
    this.F = gB.end();
    this.cut(false);
    for (const e of outs.sort(bySize)) this.putQueue(e, 0, e.l0);
    for (const e of nq.sort(bySize)) this.putQueue(e, this.depthQ(e.rate));
    this.gravity(gQ, 8);
    this.measure();
    this.stagger(nb.concat(nq), now, mode);
    // solo se reapunta lo que ha cambiado de hueco (o todo, si se ha movido el corte o la escala)
    const key = this.Fq + '|' + this.M + '|' + this.cell + '|' + this.depthMax + '|' + this.poolRect.x + '|' + this.poolRect.y + '|' + this.poolRect.w + '|' + this.poolRect.h + '|' + this.vertical;
    const all = mode !== 'tween' || key !== this.aimKey;
    this.aimKey = key;
    for (const e of arr) if (all || e.moved) { e.moved = false; this.aim(e, now, mode); }
    this.calm = false;
    this.reportDiff(now);
  }

  // Cuándo entra cada llegada del lote: las que estrena la plantilla, con el movimiento; las
  // recién llegadas al mempool, de una en una justo después (ya tienen el hueco abierto). Nada
  // se inventa: solo se escalona el momento en que se dibuja cada tx real.
  stagger(list, now, mode) {
    if (!list.length) return;
    const still = mode === 'instant' || reduceMotion.matches, fresh = [];
    for (const e of list) {
      if (e.spawn === 'promo' && !e.band) e.spawn = 'fade';
      if (this.calm) e.quiet = true;
      if (still || e.ghost) e.at = now;
      else if (now - e.born > 3500) { e.spawn = 'fade'; e.at = now; }       // atrasadas (pestaña oculta): sin fanfarria
      else if (e.spawn === 'fresh') fresh.push(e);
      else e.at = now + Math.random() * 200;
    }
    const n = fresh.length;
    if (!n) return;
    const gap = Math.min(4000, Math.max(400, now - (this.lastBatch || now - 2000)));
    this.lastBatch = now;
    this.batchGap = this.batchGap * 0.7 + gap * 0.3;
    const span = Math.max(300, Math.min(1100, this.batchGap * 0.55));
    for (let i = n - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0, t = fresh[i]; fresh[i] = fresh[j]; fresh[j] = t; }
    for (let i = 0; i < n; i++) { fresh[i].at = now + 180 + span * (i + Math.random() * 0.7) / n; fresh[i].quiet = this.calm; }
    // Ráfaga: a más de ~12 por segundo cada entrada ya no se aprecia. Solo las que más pagan
    // entran con destello y onda; el resto, discretas (el feed las agrupa).
    const budget = Math.max(4, Math.round(12 * span / 1000));
    if (n > budget && !this.calm) {
      const thr = fresh.map(e => e.rate).sort((a, b) => b - a)[budget - 1];
      let loud = 0;
      for (const e of fresh) e.quiet = !(e.rate >= thr && loud++ < budget);
    }
  }

  // Las que esperan su momento de entrar (ya con el hueco reservado).
  flushDue(now) {
    const D = this.due;
    let keep = 0;
    for (let i = 0; i < D.length; i++) {
      const e = D[i];
      if (e.dead || e.where !== 'pool' || !e.spawn) { e.wait = false; continue; }
      if (e.at > now) { D[keep++] = e; continue; }
      e.wait = false;
      if (now - e.at > 3000) e.spawn = 'fade';                 // la pestaña estuvo oculta
      this.appear(e, now);
    }
    D.length = keep;
  }

  appear(e, now, depth = 0, wave = false) {
    const kind = e.spawn;
    this.spawnAt(e, kind, now, depth, wave);
    e.spawn = null;
    if (e.fresh) {
      e.fresh = false;
      const A = this.arrivals;
      A.push(now);
      while (A.length && A[0] < now - 60000) A.shift();          // solo el último minuto
      this.onArrive?.(e, this.heat(e.rate), e.quiet || kind !== 'fresh');
      if (kind === 'fresh') this.maybeComet(e, now);
    }
    this.wake(e);
  }

  // Cometa: una tx recién llegada que se sale de lo normal —paga 20 veces la mediana del próximo
  // bloque (y al menos 10 sat/vB: con el mempool vacío casi todo sería «20 veces») o pesa 100 kvB—
  // cruza el mempool con una estela breve hasta su hueco. Como mucho uno por minuto; con movimiento
  // reducido no hay estela, solo el aviso (onComet).
  maybeComet(e, now) {
    if (!this.comets || !e.vis || now - this.cometAt < 60000 || now < this.t0 + 8000) return;
    const med = this.bandMed, rich = med > 0 && e.rate >= 20 * med && e.rate >= 10, big = e.vsize >= 100000;
    if (!rich && !big) return;
    this.cometAt = now;
    if (!reduceMotion.matches && !document.hidden) {
      this.comet = { e, t: now + 60, col: feeGlow(e.rate) };
      // la tx espera a su estela: asoma cuando la cabeza llega, y su onda de llegada, justo después
      const land = now + 60 + 650 * 0.8, fx = this.fx[this.fx.length - 1];
      e.hold = land; e.a = 0; e.x = e.tx; e.y = e.ty;
      if (fx && fx.kind === 'in' && fx.x === e.tx && fx.y === e.ty) fx.t = land + 160;
    }
    this.onComet?.(e, rich ? 'rich' : 'big', med);
  }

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
  }

  target(e, x, y, s, a, mode, now, depth) {
    if (e.spawn) {
      e.tx = x; e.ty = y; e.ts = s; e.ta = a;
      if (e.at > now) { e.x = x; e.y = y; if (!e.wait) { e.wait = true; this.due.push(e); } return; }
      const wave = mode === 'flow' && e.spawn === 'promo';   // tras un bloque: entran en bloque, sin anillos
      this.appear(e, now, depth, wave);
      if (wave) e.hold = now + 300 + 900 * Math.min(1, depth / Math.max(1, this.depthMax)) + Math.random() * 120;
      return;
    }
    if (e.tx === x && e.ty === y && e.ts === s && e.ta === a) return;
    e.tx = x; e.ty = y; e.ts = s; e.ta = a;
    if (mode === 'instant' || reduceMotion.matches || !e.vis) {
      e.x = x; e.y = y; e.s = s; e.a = a; e.vx = e.vy = 0; e.hold = 0;
      this.layers[e.where === 'pool' ? 'pool' : 'block'].valid = false; this.dirty = true;
      return;
    }
    if (mode === 'flow') {
      // tras un bloque, el resto del mempool avanza en ola hacia el hueco que ha quedado
      e.hold = now + 380 + 650 * Math.min(1, depth / Math.max(1, this.depthMax)) + Math.random() * 90;
    }
    this.wake(e);
  }

  spawnAt(e, kind, now, depth, wave = false) {
    e.x = e.tx; e.y = e.ty; e.vx = e.vy = 0;
    if (reduceMotion.matches || kind === 'instant' || !e.vis) { e.s = e.ts; e.a = e.ta; return; }
    const P = this.poolRect, v = this.vertical;
    // entra desde más atrás (lejos del bloque), a px de su hueco, y avanza hasta él
    const from = px => { if (v) e.y = Math.max(P.y + e.ts / 2, e.ty - px); else e.x = Math.max(P.x + e.ts / 2, e.tx - px); };
    if (kind === 'intro') {        // primera carga: ola desde el borde del bloque hacia fuera
      e.s = 0; e.a = e.ta;
      e.hold = now + 120 + 1100 * Math.min(1, depth / Math.max(1, this.depthMax)) + Math.random() * 140;
    } else if (kind === 'fresh') {
      // Recién llegada: aparece un poco más atrás, algo mayor y encendida en el color claro de su
      // fee, y cae a su hueco (muelle; las que pagan mucho rebotan) mientras el destello se apaga;
      // al llegar, onda (y halo y chispas si va con prisa). Cuanto más paga, más se nota; las
      // baratas, discretas. Las grandes no deslumbran: se ve su trayecto. Las que van a la cola
      // entran ya atenuadas. En ráfagas (quiet) la entrada se reduce a un parpadeo en su sitio.
      const k = this.heat(e.rate), gr = e.ta < 1, big = Math.min(1, 20 / e.ts);
      if (e.quiet) { e.s = e.ts * 0.5; e.a = gr ? e.ta : 0.8; e.flash = (0.3 + 0.3 * k) * big * (gr ? 0.5 : 1); e.fd = 2.2; }
      else {
        from(Math.min(96, 10 + e.ts * (0.8 + 0.5 * k)));
        e.s = e.ts + Math.min(e.ts * (0.7 + 0.8 * k), 6 + 8 * k); e.a = gr ? e.ta * 0.5 : 0.7;
        e.z = e.ts > 20 ? 1 : k > 0.7 ? 0.5 : 0.75;
        e.flash = (0.55 + 0.45 * k) * big * (gr ? 0.4 : 1); e.fd = 1.5 - 0.5 * k;
        if (!gr || k > 0.5) this.addFx({ x: e.tx, y: e.ty, s: e.ts, t: now + 220 + 60 * (1 - k), col: e.col, glow: feeGlow(e.rate), k: gr ? Math.min(k, 0.3) : k, kind: 'in' });
      }
      e.fcol = feeGlow(e.rate);
    } else if (kind === 'promo') {
      // entra en la plantilla desde el mempool profundo: asoma detrás del corte, apagada, avanza
      // hasta su sitio y se enciende al cruzarlo (tras un bloque, en ola desde más atrás)
      const q = e.quiet || wave || this.calm, F = this.frontier;
      if (F && !wave) from(Math.max(16, (v ? e.ty : e.tx) - F.edge + e.ts / 2 + this.M * this.cell / 2 + 4 + Math.random() * 28));
      else from((v ? P.h : P.w) * (q ? 0.25 : 0.5));
      e.s = e.ts; e.a = 0; e.fcol = feeGlow(e.rate);
      if (F) e.cross = q ? 0.3 : 0.6; else e.flash = q ? 0.45 : 0.8;
    } else { e.s = e.ts * 0.5; e.a = e.ta * 0.6; }   // 'fade', 'bulk': crece en su sitio
  }

  // se deshace en fragmentos de su color que se dispersan y apagan
  dissolve(e) {
    if (this.dust.length > 2500) { this.fade(e); return; }
    const g = e.s > 9 ? 3 : 2, q = e.s / g;
    for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) {
      const ox = (i + 0.5) * q - e.s / 2, oy = (j + 0.5) * q - e.s / 2;
      const sp = 14 + Math.random() * 36, ang = Math.atan2(oy || 0.01, ox || 0.01) + (Math.random() - 0.5);
      this.dust.push({ x: e.x + ox, y: e.y + oy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 18, s: q, a: e.a,
        age: 0, life: 0.6 + Math.random() * 0.45, col: feeGlow(e.rate) });
    }
  }

  // ---------- bloque ----------
  // La maqueta de un bloque: sus txs ordenadas por fee (coinbase primero) y dónde cae cada una en
  // la rejilla (pos = [x, y, lado…] en celdas). No depende del tamaño de la pantalla ni del modo
  // de color, así que se calcula una vez por bloque y se guarda (la miniatura sale de ella).
  layout(txs) {
    const list = txs.map(t => ({ ...t, rate: t.rate ?? (t.vsize ? t.fee / t.vsize : 0) }));
    const ordered = [list[0], ...list.slice(1).sort((a, b) => b.rate - a.rate)];
    const n = ordered.length, sizes = new Uint8Array(n);
    for (let i = 0; i < n; i++) sizes[i] = cellsFor(ordered[i].vsize || 250);
    const { pos, rows } = pack(sizes, BLOCK_COLS, -1, true);
    return { ordered, pos, rows, ids: new Set(ordered.map(t => t.txid)),
      face: n > 1 ? [ordered[1 + Math.floor((n - 1) * 0.05)].rate, ordered[1 + Math.floor((n - 1) * 0.5)].rate] : null, fromPool: 0 };
  }

  // `layout`: la maqueta de este bloque si ya se tiene (de layout() o de un setBlock anterior):
  // con ella no se vuelve a ordenar ni a empaquetar.
  setBlock(meta, txs, { animate = false, first = false, layout = null } = {}) {
    const motion = !reduceMotion.matches;
    const anchor = this.anchor();
    this.endFlight(); this.stopReplay();
    if (this.zoom) this.setZoom(null);
    this.old = this.block.ents.length ? { img: this.snapshot(), r: { ...this.blockRect }, t0: null, kind: animate && motion ? 'drop' : 'fade', id: this.block.meta?.id } : null;
    for (const e of this.block.ents) this.active.delete(e);
    this.landed.length = 0; this.reveal = null; this.threads.length = 0;

    const lay = layout || this.layout(txs);
    const { ordered, pos, rows } = lay;
    let fromPool = 0, killed = false;
    const ents = new Array(ordered.length);
    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i];
      let e = animate ? this.pool.get(t.txid) : null;
      if (e && (e.spawn || !e.placed)) { this.kill(e); e = null; }      // aún no se había dibujado: se «imprime» en el bloque
      if (e) {                                    // ya estaba en el mempool visible: volará al bloque
        this.pool.delete(t.txid);
        this.release(e);
        if (e.mov) { e.mov = false; this.layers.pool.valid = false; }
        e.fee = t.fee; e.vsize = t.vsize; e.value = t.value; e.rate = t.rate; e.col = feeCss(t.rate); if (t.flags != null) e.flags = t.flags;
        e.fromPool = true; fromPool++;
        // una tx que sigues entra en el bloque: un hilo une unos segundos su sitio en la cola con el del bloque
        if (this.stars.includes(t.txid) && e.vis) {
          const p = this.poolRect;
          (meta.routes ||= new Map()).set(t.txid, { x: (e.x - p.x) / p.w, y: (e.y - p.y) / p.h });
          if (!this.discrete) this.threads.push({ e, x0: e.x, y0: e.y, t: performance.now(), pk: this.lastPack });
        }
      } else {
        // bloque que no se anima (arranque, historial, reintento): si alguna de sus txs seguía
        // dibujada en el mempool, ya está confirmada y se va de él
        const stale = animate || !this.pool.size ? null : this.pool.get(t.txid);
        if (stale) { this.kill(stale); killed = true; }
        e = this.makeEnt(t); e.fromPool = false;
      }
      e.unknown = !!t.unknown;
      e.where = 'block'; e.band = true; e.vis = true; e.hold = 0; e.ta = 1; e.spawn = null; e.vx = e.vy = 0; e.z = 1; e.fcol = '#fff'; e.fd = 1.6; e.quiet = false;
      e.cells = pos[3 * i + 2]; e.gx = pos[3 * i]; e.gy = pos[3 * i + 1];
      if (i === 0) { e.col = COINBASE; e.coinbase = true; }
      ents[i] = e;
    }
    this.block = { ents, rows, meta };
    // caras del cubo: con sus fees; un bloque sin más tx que la coinbase vuelve a las neutras
    this.faceRates = lay.face;
    this.faces = lay.face ? lay.face.map(feeCss) : ['#3a2306', '#24170a'];
    this.blockIds = lay.ids;
    if (animate) { this.needCompact = true; this.quietUntil = performance.now() + 6000; }
    if (this.hoverEnt && !this.isLive(this.hoverEnt)) this.hoverEnt = null;
    if (this.selEnt && !this.isLive(this.selEnt)) this.selEnt = null;
    if (this.ring && !this.isLive(this.ring.e)) this.ring = null;
    if (this.mark && !this.isLive(this.mark.e)) this.mark = null;      // la marca de una tx del bloque que se va
    const scale = this.cell + '|' + this.lanes + '|' + this.depthMax;
    this.computeRects();
    this.applyBlockTargets(!motion ? (this.old ? 'fade' : 'instant') : animate ? 'fly' : first ? 'build' : 'fade');
    // la escala del mempool sigue a la del bloque: solo se remaqueta si ha cambiado (un bloque con
    // más filas que columnas), si el bloque se ha llevado txs o si ha habido que retirar alguna
    if (animate || killed || scale !== this.cell + '|' + this.lanes + '|' + this.depthMax) this.poolDirty = true;
    if (animate) this.afterBlock = motion;
    if (anchor?.which === 'pool') this.restoreAnchor(anchor);
    this.dirty = true;
    lay.fromPool = fromPool;
    return lay;
  }

  isLive(e) { return e.where === 'pool' ? this.pool.get(e.id) === e : this.blockIds.has(e.id) && this.block.ents.includes(e); }

  applyBlockTargets(mode = 'instant') {
    const R = this.blockRect, c = this.bcell, ents = this.block.ents;
    if (!R || !ents.length) return;
    const rows = this.block.rows || 1;
    let end = 0;
    const n = ents.length;
    for (let i = 0; i < n; i++) {
      const e = ents[i], s = e.cells * c, rank = i / n;    // orden del bloque = orden de fee
      e.tx = R.x + e.gx * c + s / 2; e.ty = R.y + e.gy * c + s / 2; e.ts = s; e.ta = 1;
      if (mode === 'fly' && e.fromPool) {
        // vuelo en arco, por orden de fee: la franja del mempool se vacía desde el borde
        // del bloque hacia fuera mientras el bloque se llena de arriba abajo
        const dx = e.tx - e.x, dy = e.ty - e.y, len = Math.hypot(dx, dy) || 1;
        // Una onda por fila. Desfase fijo para que cada trayectoria sea reproducible.
        const phase = (i * 37 % 101) / 101;
        const tracked = !this.discrete && this.stars.includes(e.id ?? e.txid);
        const bend = Math.min(108, (0.08 + 0.1 * phase) * len);
        e.fl = { d: tracked ? 0.54 : 0.08 + 0.76 * rank + 0.08 * phase, dur: tracked ? 1.08 : 0.62 + 0.14 * phase,
                 x0: e.x, y0: e.y, s0: e.s || e.ts, mx: (e.x + e.tx) / 2 + (dy / len) * bend, my: (e.y + e.ty) / 2 - (dx / len) * bend };
        e.a = Math.max(e.a, 0.6);
      } else if (mode === 'fly' || mode === 'build') {
        // las que no habíamos visto se "imprimen" en su sitio, al mismo ritmo
        const base = mode === 'fly' ? 0.39 : 0.04, span = mode === 'fly' ? 0.8 : 0.72;
        e.fl = { d: base + span * (mode === 'fly' ? rank : e.gy / rows) + 0.08 * (i % 11) / 11, dur: 0.34, mat: true, x0: e.tx, y0: e.ty, s0: 0 };
        e.x = e.tx; e.y = e.ty; e.s = 0; e.a = 1;
      } else {
        // 'fade' e 'instant': cada tx, ya en su sitio. El fundido de 'fade' se hace con la capa
        // entera (ver drawBlock): cuesta lo mismo con 500 txs que con 10 000
        e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 1; e.flash = 0;
      }
      if (e.fl) { end = Math.max(end, e.fl.d + e.fl.dur); this.active.add(e); }
    }
    this.flight = mode === 'fly' || mode === 'build' ? { t0: null, end, kind: mode } : null;
    this.reveal = mode === 'fade' ? { t0: null, sweep: reduceMotion.matches ? 0 : 260 } : null;
    this.landed.length = 0;
    this.layers.block.valid = false;
  }

  // Corta la coreografía en curso (llega otro bloque, cambia el tamaño): todo a su sitio.
  // Devuelve qué se estaba animando ('fly' | 'build') o null.
  endFlight() {
    if (!this.flight) return null;
    const kind = this.flight.kind;
    for (const e of this.block.ents) if (e.fl) { e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 1; e.vx = e.vy = 0; e.flash = 0; }
    this.flight = null;
    this.landed.length = 0;
    this.layers.block.valid = false;
    return kind;
  }

  setLoading(on) { this.loading = on; this.dirty = true; }

  // Lo que se ve del bloque ahora mismo, para despedirlo (se encoge hacia la cadena o se funde).
  // El lienzo se reutiliza; si la capa cacheada está al día se copia en vez de repintar cada tx.
  snapshot() {
    const R = this.blockRect, d = this.dpr, L = this.layers.block;
    const c = this.snap ||= document.createElement('canvas');
    const w = Math.ceil(R.w * d) + 2, h = Math.ceil(R.h * d) + 2;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.clearRect(0, 0, w, h);
    const ox = Math.round(R.x * d), oy = Math.round(R.y * d);
    if (L.valid && !this.landed.length && !this.blockMoving) this.drawBlock(x, performance.now(), L.ox - ox, L.oy - oy, false);
    else { x.translate(-ox, -oy); this.renderEnts(x, this.block.ents); }
    return c;
  }

  // ---------- bucle ----------
  frame(now) {
    requestAnimationFrame(this.loop);
    if (this.eco && now - this.last < 30) return;      // ahorro de energía: la mitad de fotogramas (30 por segundo)
    const raw = now - this.last, dt = Math.min(0.05, Math.max(0, raw / 1000));
    this.last = now;
    if (document.hidden) return;
    // cuánto está tardando de verdad cada fotograma (media móvil, sin contar parones): si el
    // equipo no llega, lo accesorio (estelas del vuelo) se aligera antes de perder fluidez
    if (raw > 0 && raw < 250) this.lag += (raw - this.lag) * 0.12;
    if (this.queue.length) this.flushQueue(now);
    if (this.due.length) this.flushDue(now);
    if (this.fitWanted && this.canFit()) this.applyFit();
    // Los cambios del mempool van por lotes: como mucho uno cada BEAT (lo urgente —un bloque, el
    // asesor— no espera tanto). Y si la plantilla va cambiando a su ritmo, lo demás (las txs
    // sueltas que llegan a la cola) espera a su siguiente cambio: un solo movimiento por ciclo.
    const rush = this.urgent || this.needCompact;
    if (this.poolDirty && now - this.lastPack > (rush ? 120 : BEAT)
        && (rush || this.tplDirty || !this.projMode || now - this.tplAt > Math.max(1200, Math.min(3500, this.tplGap * 1.3)))) {
      this.lastPack = now;
      this.relayoutPool(this.afterBlock ? 'flow' : 'tween');
      this.afterBlock = false;
    }
    if (this.flight && this.flight.t0 == null) this.flight.t0 = now;   // empieza al primer frame visible

    let pm = 0, bm = 0;
    const fly = this.flyers, pmv = this.poolMovers, bmv = this.blockMovers; fly.length = 0; pmv.length = 0; bmv.length = 0;
    for (const e of this.active) {
      const had = e.fl;
      if (!this.step(e, dt, now)) {
        this.active.delete(e);
        if (e.mov) { e.mov = false; this.layers.pool.valid = false; }     // quieta: pasa a la capa cacheada
        continue;
      }
      if (e.where === 'pool') { pm++; pmv.push(e); }
      else {
        bm++;
        if (e.fl && !e.fl.mat) fly.push(e); else bmv.push(e);
        if (had && !e.fl) this.landed.push(e);                           // acaba de llegar: a la capa cacheada del bloque
      }
    }
    this.poolMoving = pm; this.blockMoving = bm;
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const e = this.fading[i]; e.a -= dt * 2.4;
      if (e.a <= 0.02) this.fading.splice(i, 1);
    }
    if (this.flight && (now - this.flight.t0) / 1000 > this.flight.end + 0.04) {
      const k = this.flight.kind;
      this.flight = null;
      if (k === 'fly') { this.pulse = 1; if (!reduceMotion.matches) { this.shine = now; this.burst(140); } }
      this.onSettle?.(k);
    }
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 0.8);
    if (this.ring && now - this.ring.t > 6000) this.ring = null;
    if (this.threads.length && now - this.threads[0].t > THREAD) this.threads.length = 0;
    if (this.sparks.length) this.stepSparks(dt);
    if (this.dust.length) this.stepDust(dt);
    let fMoving = false;
    if (this.frontier && this.fEdge != null) {
      // la línea del corte se mueve con el mismo muelle que los cuadrados: va con la cola
      const T = this.frontier.edge, n = dt > 0.02 ? 2 : 1, h = dt / n;
      for (let i = 0; i < n; i++) { this.fV += (144 * (T - this.fEdge) - 24 * this.fV) * h; this.fEdge += this.fV * h; }
      if (Math.abs(T - this.fEdge) < 0.1 && Math.abs(this.fV) < 0.6) { this.fEdge = T; this.fV = 0; } else fMoving = true;
    }
    if (this.fGlow > 0) this.fGlow = Math.max(0, this.fGlow - dt * 0.9);
    // una luz lenta recorre la línea del corte cada pocos segundos; entre pasada y pasada no se repinta nada
    if (this.fLight) { if (now - this.fLight > 2600 || !this.frontier) { this.fLight = 0; this.fRest = now; } }
    else if (this.frontier && !this.flight && !reduceMotion.matches && !this.eco && now - (this.fRest || 0) > 6500) this.fLight = now;

    // velo del resaltado: entra tras una pausa corta sobre la misma zona y sale al apartar el puntero
    const hE = this.hoverEnt || this.selEnt, hT = hE && !this.flight && (this.hv > 0 || now - this.hovAt > 450) ? 1 : 0;
    if (this.hv !== hT) this.hv = reduceMotion.matches ? hT : hT ? Math.min(1, this.hv + dt * 7) : Math.max(0, this.hv - dt * 5);
    if (hE) this.hvIn = hE.where === 'block' ? 'block' : 'pool';
    const hMoving = this.hv !== hT || (hE && !this.hv && !this.flight);
    const z = this.zoom, target = z?.follow;
    if (target) {
      if (!target.vis || target.dead || target.where !== z.which) { z.follow = null; this.onAnchorLost?.(null); }
      else if (target.mov) { z.cx = target.x; z.cy = target.y; this.clampZoom(); }
    }
    const busy = this.dirty || hMoving || this.active.size || this.fading.length || this.fx.length || this.old || this.flight
      || this.pulse > 0 || this.shine || this.ring || this.loading || this.wave || this.sparks.length || this.dust.length
      || fMoving || this.fGlow > 0 || this.fLight || this.mark || this.ghostEnt || this.reveal || this.landed.length || this.comet || this.threads.length;
    if (busy || this.journey) { this.draw(now); this.dirty = false; }
  }

  step(e, dt, now) {
    const f = e.fl;
    if (f) {
      const T = this.flight?.t0 == null ? -1 : (now - this.flight.t0) / 1000 - f.d;
      if (T < 0) { e.x = f.x0; e.y = f.y0; e.s = f.s0; e.q = 0; return true; }
      const p = Math.min(1, T / f.dur);
      if (f.mat) { e.s = e.ts * easeOut(p); e.a = 1; }
      else {
        const q = e.q = easeInOut(p), u = 1 - q;
        e.x = u * u * f.x0 + 2 * u * q * f.mx + q * q * e.tx;
        e.y = u * u * f.y0 + 2 * u * q * f.my + q * q * e.ty;
        e.s = (f.s0 + (e.ts - f.s0) * q) * (1 + (e.ts > 14 ? 0.12 : 0.3) * Math.sin(Math.PI * q));
        e.a = Math.min(1, e.a + dt * 3);
      }
      if (p >= 1) { e.fl = null; e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = 1; e.vx = e.vy = 0; e.flash = f.mat ? 0.55 : 0.9; }
      return true;
    }
    if (e.hold > now) return true;
    // muelle amortiguado: arranca suave, frena suave y, si cambia el destino a mitad de
    // camino, sigue con su velocidad (sin tirones). z < 1 = un pequeño rebote al llegar
    const w = 12, z = e.z, n = dt > 0.02 ? 2 : 1, h = dt / n;
    for (let i = 0; i < n; i++) {
      e.vx += (w * w * (e.tx - e.x) - 2 * z * w * e.vx) * h; e.x += e.vx * h;
      e.vy += (w * w * (e.ty - e.y) - 2 * z * w * e.vy) * h; e.y += e.vy * h;
    }
    const k = 1 - Math.exp(-dt * 10);
    let ta = e.ta, ka = 7;
    if (e.where === 'pool' && (e.dim < 1 || e.cross) && this.frontier) {
      // En el mempool el brillo lo da el sitio, no el destino: mientras se mueve, una tx está
      // encendida a un lado del corte y apagada al otro, y cambia al cruzarlo.
      const dx = e.tx - e.x, dy = e.ty - e.y;
      if (dx * dx + dy * dy > 0.3) {
        const f = Math.max(0, Math.min(1, 0.5 + ((this.vertical ? e.y : e.x) - this.fEdge) / Math.max(6, e.s)));
        ta = e.dim + (1 - e.dim) * f; ka = 14;
        if (e.cross && f > 0.6) { e.flash = Math.max(e.flash, e.cross); e.cross = 0; }
      } else if (e.cross) { if (e.ta === 1) e.flash = Math.max(e.flash, e.cross); e.cross = 0; }
    }
    e.s += (e.ts - e.s) * k; e.a += (ta - e.a) * (1 - Math.exp(-dt * ka));
    if (e.flash > 0) e.flash = Math.max(0, e.flash - dt * e.fd);
    if (Math.abs(e.tx - e.x) < 0.05 && Math.abs(e.ty - e.y) < 0.05 && Math.abs(e.vx) < 0.6 && Math.abs(e.vy) < 0.6
        && Math.abs(e.ts - e.s) < 0.04 && Math.abs(e.ta - e.a) < 0.01 && e.flash === 0) {
      e.x = e.tx; e.y = e.ty; e.s = e.ts; e.a = e.ta; e.vx = e.vy = 0; e.z = 1; e.hold = 0;
      return false;
    }
    return true;
  }

  // ---------- dibujo ----------
  // Pinta cuadrados en píxeles físicos (bordes nítidos en HiDPI). Como van ordenados por
  // fee, fillStyle apenas cambia; los destellos blancos se pintan al final.
  // skipFlying: true = sin las que vuelan desde el mempool; 2 = sin ninguna que aún no haya
  // llegado (tampoco las que se «imprimen»). flat = sin destello (para la capa cacheada).
  renderEnts(c, arr, only, skipFlying, skipMoving, flat) {
    const d = this.dpr, B = this.band, K = this.pick, O = this.outline;
    let col = null, alpha = -1, flashes = null, bevels = null, lines = null;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if ((only && e.where !== only) || !e.vis || e.dead || e.a < 0.02 || e.s < 0.3 || (skipFlying && e.fl && (skipFlying === 2 || !e.fl.mat))
          || (skipMoving && e.mov)) continue;
      const off = (B && !(e.rate >= B.lo && e.rate < B.hi)) || (K && !K(e));      // fuera de lo resaltado (tramo de fee o rasgo): atenuada
      const a = off ? Math.min(1, e.a) * 0.13 : Math.min(1, e.a);
      if (a !== alpha) c.globalAlpha = alpha = a;
      if (e.col !== col) c.fillStyle = col = e.col;
      const h = e.s / 2, x0 = Math.round((e.x - h) * d), y0 = Math.round((e.y - h) * d);
      const w = Math.round((e.x + h) * d) - x0, g = e.s * d > 3.6 ? 1 : 0;
      c.fillRect(x0, y0, Math.max(1, w - g), Math.max(1, w - g));
      if (!this.eco && w >= (this.detail ? 12 : Math.max(14, 9 * d)) && !off && a > 0.6) (bevels ||= []).push(x0, y0, w - g);
      if (O && w >= 9 && !off && a > 0.6) (lines ||= []).push(x0, y0, w - g);        // (las apagadas de la cola, sin relieve)
      if (e.flash > 0.02 && !flat) (flashes ||= []).push(e);
    }
    if (bevels) drawFacets(c, bevels);
    if (lines) {                        // alto contraste: cada tx con su contorno claro
      c.globalAlpha = 0.45; c.strokeStyle = '#fff'; c.lineWidth = 1;
      c.beginPath();
      for (let i = 0; i < lines.length; i += 3) c.rect(lines[i] + 0.5, lines[i + 1] + 0.5, lines[i + 2] - 1, lines[i + 2] - 1);
      c.stroke();
    }
    if (flashes) {
      let fc = null;
      for (const e of flashes) {
        if (e.fcol !== fc) c.fillStyle = fc = e.fcol || '#fff';
        const h = e.s / 2, x0 = Math.round((e.x - h) * d), y0 = Math.round((e.y - h) * d);
        c.globalAlpha = Math.min(1, e.flash * e.a);
        c.fillRect(x0, y0, Math.max(1, Math.round((e.x + h) * d) - x0), Math.max(1, Math.round((e.y + h) * d) - y0));
      }
    }
    c.globalAlpha = 1;
  }

  // Al señalar una tx, las demás de su panel (solo ese: mempool o bloque) pierden color y un punto
  // de luz, sin ennegrecerse: su fee se sigue leyendo. Se aplica al pintar la capa cacheada del
  // panel. Donde el lienzo no sabe filtrar (Safari antiguo), baja la opacidad.
  dimOn(c, which) {
    const k = this.hvIn === which ? this.hv : 0;
    if (k <= 0.01) return false;
    if (CAN_FILTER) c.filter = `saturate(${Math.round(100 - 48 * k)}%) brightness(${Math.round(100 - 22 * k)}%)`; else c.globalAlpha = 1 - 0.4 * k;
    return true;
  }
  dimOff(c) { if (CAN_FILTER) c.filter = 'none'; c.globalAlpha = 1; }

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
  }

  // ---------- repetición: cómo se llenó el bloque que se mira ----------
  // No mueve nada: mientras dura, el cubo se pinta solo con las txs que «ya han entrado» según el
  // plan (replay.js) y el avance p (0–1), que lleva quien la controla (main.js).
  startReplay(plan, shownAt) {
    const ents = this.block.ents;
    if (!plan || this.flight || plan.order.length !== ents.length) return false;
    const sorted = Array.from(plan.order, i => ents[i]);
    sorted.forEach((e, k) => { e.rp = k; });
    this.replay = { sorted, shownAt, at: plan.at, p: 0, n: 0, shown: [] };
    this.reveal = null; this.dirty = true;
    return true;
  }
  setReplay(p) {
    const R = this.replay; if (!R) return 0;
    R.p = Math.max(0, Math.min(1, p));
    const n = R.shownAt(R.at, R.p);
    if (n < R.n) R.shown.length = n; else for (let k = R.n; k < n; k++) R.shown.push(R.sorted[k]);
    R.n = n; this.dirty = true;
    return n;
  }
  stopReplay() { if (!this.replay) return; this.replay = null; this.dirty = true; this.onReplay?.(); }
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
  }

  // ---------- lupa: acercarse a una zona del mempool o del bloque ----------
  // La lupa no escala un bitmap: repinta los cuadrados de ese panel con sus coordenadas ampliadas
  // (bordes nítidos a cualquier aumento). Sin lupa (zoom = null) no se toca nada del dibujo normal.
  zoomRect(which = this.zoom?.which) { return which === 'block' ? this.blockRect : which === 'pool' ? (this.zoom?.which === 'pool' ? this.zoom.R : this.poolBox()) : null; }
  // El mosaico del mempool no llena su panel (al lado van las cifras de la cola): la lupa trabaja
  // sobre lo que ocupan los cuadrados, hasta el borde que da al bloque. Se recalcula como mucho 2 veces por segundo.
  poolBox() {
    const now = performance.now(), P = this.poolRect;
    if (this.pbox && now - this.pbox.t < 500 && this.pbox.P === P) return this.pbox.R;
    let lo = Infinity;
    const v = this.vertical;
    for (const e of this.poolArr) if (e.where === 'pool' && e.vis && !e.dead && e.a > 0.1) { const q = (v ? e.y : e.x) - e.s / 2; if (q < lo) lo = q; }
    // (como poco 140 px, o el panel entero si mide menos: con un mempool casi vacío en un móvil la lupa seguía
    // pudiendo ponerse en horizontal, pero en vertical la caja medía lo que dos filas y no llegaba a los 96 px de canZoom)
    const far = v ? P.y + P.h : P.x + P.w, start = Math.max(v ? P.y : P.x, Math.min(far - Math.min(140, v ? P.h : P.w), (lo === Infinity ? far : lo) - 4));
    const R = v ? { x: P.x, y: start, w: P.w, h: far - start } : { x: start, y: P.y, w: far - start, h: P.h };
    this.pbox = { t: now, P, R };
    return R;
  }
  panelAt(x, y) {
    for (const w of ['block', 'pool']) { const R = this.zoomRect(w); if (R && x >= R.x && x <= R.x + R.w && y >= R.y && y <= R.y + R.h) return w; }
    return null;
  }
  // z: aumento (1–12; ≤ 1 la quita). (ax, ay): el punto de la pantalla que se queda quieto (el del puntero).
  anchor() {
    const Z = this.zoom;
    if (!Z || Z.quiet) return null;
    const R = this.zoomRect(), chosen = this.mark?.e || this.selEnt;
    const e = chosen && this.inZoom(chosen) ? chosen : this.hit(R.x + R.w / 2, R.y + R.h / 2, 8);
    return { which: Z.which, z: Z.z, id: e?.id, x: (Z.cx - R.x) / R.w, y: (Z.cy - R.y) / R.h };
  }
  restoreAnchor(a) {
    if (!a) return;
    const e = a.id && this.find(a.id, false)?.e;
    this.setZoom(a.which, a.z);
    const Z = this.zoom;
    if (!Z) return;
    const R = this.zoomRect();
    Z.cx = R.x + R.w * a.x; Z.cy = R.y + R.h * a.y;
    if (e && this.inZoom(e)) {
      Z.cx = e.tx ?? e.x; Z.cy = e.ty ?? e.y;
      Z.follow = e;
    } else if (a.id) this.onAnchorLost?.(e);
    this.clampZoom(); this.onZoom?.(Z);
  }
  setZoom(which, z = 1, ax = null, ay = null, quiet = false) {      // quiet: sin minimapa (la cámara que se acerca sola al bloque)
    const R = which ? this.zoomRect(which) : null, old = this.zoom;
    // (un panel diminuto, como el mempool de un móvil muy bajo, no se amplía: no habría dónde mirar)
    if (!R || !(z > 1.02) || !this.canZoom(which)) { if (old) { this.zoom = null; this.dirty = true; this.onZoom?.(null); } return; }
    z = Math.min(12, z);
    const cur = old && old.which === which ? old : { z: 1, cx: R.x + R.w / 2, cy: R.y + R.h / 2, R };
    if (ax == null) { ax = R.x + R.w / 2; ay = R.y + R.h / 2; }
    // el punto de la escena bajo (ax, ay) antes del cambio sigue bajo (ax, ay) después
    const lx = cur.cx + (ax - R.x - R.w / 2) / cur.z, ly = cur.cy + (ay - R.y - R.h / 2) / cur.z;
    this.zoom = { which, z, cx: lx - (ax - R.x - R.w / 2) / z, cy: ly - (ay - R.y - R.h / 2) / z, R: cur.R, quiet };
    this.clampZoom(); this.dirty = true; this.onZoom?.(this.zoom);
  }
  canZoom(which) { const R = this.zoomRect(which); return !!R && R.w >= 96 && R.h >= 96; }
  // soft: px de pantalla que el borde cede (con el dedo, el mosaico se deja llevar un poco más allá y vuelve: touch.js)
  clampZoom(soft = 0) {
    const Z = this.zoom, R = this.zoomRect(); if (!Z || !R) return;
    const hw = R.w / (2 * Z.z), hh = R.h / (2 * Z.z), s = soft / Z.z;
    Z.cx = Math.max(R.x + hw - s, Math.min(R.x + R.w - hw + s, Z.cx)); Z.cy = Math.max(R.y + hh - s, Math.min(R.y + R.h - hh + s, Z.cy));
  }
  panZoom(dx, dy, soft = 0) { const Z = this.zoom; if (!Z) return; Z.follow = null; Z.cx -= dx / Z.z; Z.cy -= dy / Z.z; this.clampZoom(soft); this.dirty = true; this.onZoom?.(Z); }
  // cuánto se ha pasado del borde, en px de pantalla y con el signo del arrastre que lo llevó hasta ahí
  zoomOver() {
    const Z = this.zoom, R = this.zoomRect(); if (!Z || !R) return { x: 0, y: 0 };
    const hw = R.w / (2 * Z.z), hh = R.h / (2 * Z.z);
    return { x: (Math.max(R.x + hw, Math.min(R.x + R.w - hw, Z.cx)) - Z.cx) * Z.z, y: (Math.max(R.y + hh, Math.min(R.y + R.h - hh, Z.cy)) - Z.cy) * Z.z };
  }
  // que una tx (señalada con el teclado, p. ej.) quede dentro de lo visible
  zoomReveal(e) {
    const Z = this.zoom; if (!Z || !e || (e.where === 'block' ? 'block' : 'pool') !== Z.which) return;
    const R = this.zoomRect(), hw = R.w / (2 * Z.z), hh = R.h / (2 * Z.z), m = e.s / 2 + 6 / Z.z;
    if (e.x - m < Z.cx - hw) Z.cx = e.x - m + hw; else if (e.x + m > Z.cx + hw) Z.cx = e.x + m - hw;
    if (e.y - m < Z.cy - hh) Z.cy = e.y - m + hh; else if (e.y + m > Z.cy + hh) Z.cy = e.y + m - hh;
    this.clampZoom(); this.dirty = true; this.onZoom?.(Z);
  }
  inZoom(e) { return !!this.zoom && (e.where === 'block' ? 'block' : 'pool') === this.zoom.which; }
  // Dónde se ve una tx en la pantalla: { x, y, s, out } (out: la lupa la deja fuera de lo visible).
  screenOf(e) {
    const Z = this.zoom;
    if (!Z || !this.inZoom(e)) return { x: e.x, y: e.y, s: e.s, out: false };
    const R = this.zoomRect(), x = R.x + R.w / 2 + (e.x - Z.cx) * Z.z, y = R.y + R.h / 2 + (e.y - Z.cy) * Z.z, h = e.s * Z.z / 2;
    return { x, y, s: e.s * Z.z, out: x + h < R.x || x - h > R.x + R.w || y + h < R.y || y - h > R.y + R.h };
  }
  // Los cuadrados de `arr` a la escala de la lupa, con sus bordes en píxeles enteros. keep(e): cuáles.
  zoomEnts(c, arr, keep, k, ox, oy, L, T, Rt, Bt) {
    const Z = this.zoom, B = this.band, K = this.pick, O = this.outline, gap = Math.max(1, Math.round(Z.z * 0.5));
    let col = null, alpha = -1, bevels = null, lines = null;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (!e.vis || e.dead || e.a < 0.02 || e.s < 0.3 || e.fl || !keep(e)) continue;
      const h = e.s / 2, x0 = Math.round((e.x - h) * k + ox), y0 = Math.round((e.y - h) * k + oy), w = Math.round((e.x + h) * k + ox) - x0;
      if (x0 > Rt || y0 > Bt || x0 + w < L || y0 + w < T) continue;
      const off = (B && !(e.rate >= B.lo && e.rate < B.hi)) || (K && !K(e));
      const a = off ? Math.min(1, e.a) * 0.13 : Math.min(1, e.a);
      if (a !== alpha) c.globalAlpha = alpha = a;
      if (e.col !== col) c.fillStyle = col = e.col;
      const g = w > 3 ? Math.min(gap, w >> 2 || 1) : 0, q = Math.max(1, w - g);
      c.fillRect(x0, y0, q, q);
      if (q >= 12 && !off && a > 0.6) (bevels ||= []).push(x0, y0, q);
      if (O && q >= 9 && !off && a > 0.6) (lines ||= []).push(x0, y0, q);
    }
    if (bevels) drawFacets(c, bevels);
    if (lines) {
      const lw = Math.min(3, Math.max(1, Math.round(Z.z / 3))), hl = lw / 2;      // con lupa, el contorno crece con ella: si no, se pierde en cuadrados grandes
      c.globalAlpha = 0.85; c.strokeStyle = '#fff'; c.lineWidth = lw; c.beginPath();
      for (let i = 0; i < lines.length; i += 3) c.rect(lines[i] + hl, lines[i + 1] + hl, lines[i + 2] - lw, lines[i + 2] - lw);
      c.stroke();
    }
    c.globalAlpha = 1;
  }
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
  }
  // El minimapa de la lupa sobre R, abajo a la derecha: en px físicos (lo que pinta drawZoom) y, con su marco, en px CSS
  miniBox(R, d = this.dpr) {
    const Rt = Math.ceil((R.x + R.w) * d), Bt = Math.ceil((R.y + R.h) * d);
    const mw = Math.round(Math.min(92, Math.max(34, R.w * 0.2)) * d), mh = Math.max(Math.round(12 * d), Math.round(mw * R.h / R.w)), pad = Math.round(8 * d);
    const mwc = mh > R.h * d * 0.45 ? Math.round(mw * (R.h * d * 0.45) / mh) : mw, mhc = Math.min(mh, Math.round(R.h * d * 0.45));
    return { mx: Rt - mwc - pad, my: Bt - mhc - pad, mwc, mhc };
  }
  miniRect(R = this.zoomRect('pool'), d = this.dpr) { const m = this.miniBox(R, d); return { x: (m.mx - 2) / d, y: (m.my - 2) / d, w: (m.mwc + 4) / d, h: (m.mhc + 4) / d }; }
  // La línea del corte y sus etiquetas tal y como se pintaron la última vez (px CSS del lienzo; [] si no hay corte)
  cutRects() { return this.fRects || []; }
  // Los «+ −» del mosaico sobre R (ctlSpot): ni el corte ni sus etiquetas, ni el «1×» (arriba a la izquierda de R:
  // ~90×50 a R.x+8, R.y+8; su sitio se guarda aunque aún no esté, para que el par no salte al ampliar) ni el minimapa
  ctlPlace(R = this.zoomRect('pool')) {
    return ctlSpot({ R, cut: this.cutRects(), avoid: [{ x: R.x, y: R.y, w: 128, h: 62 }, this.miniRect(R)], vertical: this.vertical });
  }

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
  }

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
  }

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
  }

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
  }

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
      c.textAlign = 'left'; c.fillStyle = '#f5a84a'; c.fillText(T`CANDIDATO ▸`, edge + 6, y);
      fr.push({ x: edge + 6, y: y - 7, w: c.measureText(T`CANDIDATO ▸`).width, h: 14 });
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
      if (up || edge + 10 < P.y + P.h) pill(T`CANDIDATO ▾`, up ? edge - 11 : edge + 10, '#f5a84a', false);
      if (up && (this.stats.out || note)) pill(T`▴ EN ESPERA`, edge - 11, '#8a93ad', true, note, P.w - (fr.length > 1 ? fr[1].w : 0) - 10);
    }
    c.textAlign = 'start';
  }

  // El bloque anterior se encoge y cae hacia el historial (o se funde si no hay animación).
  // Pinta la capa del bloque en (ox, oy) píxeles físicos. Si el bloque acaba de cambiar entra
  // fundiéndose de arriba abajo, por franjas: unas pocas copias de la capa por fotograma, haya
  // las txs que haya. advance = false: solo copiar el estado actual (para la instantánea).
  drawBlock(c, now, ox, oy, advance) {
    const L = this.layers.block, rv = this.reveal;
    if (!rv) { c.drawImage(L.c, ox, oy); return; }
    if (rv.t0 == null) { if (!advance) return; rv.t0 = now; }
    const t = now - rv.t0, FADE = 300, N = rv.sweep ? 24 : 1, H = L.c.height, W = L.c.width;
    if (t >= rv.sweep + FADE) { if (advance) this.reveal = null; c.drawImage(L.c, ox, oy); return; }
    for (let k = 0; k < N; k++) {
      const a = Math.min(1, Math.max(0, (t - rv.sweep * (k / N)) / FADE));
      if (a <= 0) break;
      const y0 = Math.round(k * H / N), y1 = Math.round((k + 1) * H / N);
      c.globalAlpha = a * (2 - a);                    // sale deprisa y frena al llegar
      c.drawImage(L.c, 0, y0, W, y1 - y0, ox, oy + y0, W, y1 - y0);
    }
    c.globalAlpha = 1;
  }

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
  }

  // Txs en vuelo: estela luminosa (modo aditivo) y el cuadrado encima.
  drawFlyers(c) {
    const d = this.dpr, fl = this.flyers;
    // estelas: tres pasadas en modo aditivo… si el equipo va holgado (≈ 60 fps); si no, una o ninguna
    const passes = this.lag > 27 ? 0 : this.lag > 21 ? 1 : TRAIL.length;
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
  }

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
  }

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
  }

  burstAt(x, y, col, n) {
    if (reduceMotion.matches || this.sparks.length > 600) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 50 + Math.random() * 110;
      this.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.4 + Math.random() * 0.4, age: 0, s: 1 + Math.random() * 1.8, col });
    }
  }

  stepDust(dt) {
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const p = this.dust[i];
      p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 2; p.vy *= 1 - dt * 2;
      if (p.age >= p.life) this.dust.splice(i, 1);
    }
  }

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
  }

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
  }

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
  }

  // ---------- el momento del bloque minado ----------
  boom() { if (!reduceMotion.matches) { this.wave = performance.now(); this.burst(70); } this.pulse = 1; this.dirty = true; }

  burst(n) {
    const S = this.box;
    if (!S || reduceMotion.matches) return;
    for (let i = 0; i < n; i++) {
      const side = Math.random() * 4 | 0, t = Math.random();
      const x = side === 0 ? S.x + t * S.w : side === 1 ? S.x + S.w : side === 2 ? S.x + t * S.w : S.x;
      const y = side === 0 ? S.y : side === 1 ? S.y + t * S.h : side === 2 ? S.y + S.h : S.y + t * S.h;
      const nx = side === 1 ? 1 : side === 3 ? -1 : 0, ny = side === 0 ? -1 : side === 2 ? 1 : 0;
      const sp = 70 + Math.random() * 260;
      this.sparks.push({ x, y, vx: nx * sp + (Math.random() - 0.5) * 120, vy: ny * sp + (Math.random() - 0.5) * 120 - 40,
        life: 0.7 + Math.random() * 0.8, age: 0, s: 1.2 + Math.random() * 2.6, col: SPARK_COLS[i % SPARK_COLS.length] });
    }
  }

  stepSparks(dt) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.age += dt; p.vy += 420 * dt; p.vx *= 1 - dt * 1.5;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.age >= p.life) this.sparks.splice(i, 1);
    }
  }

  drawSparks(c) {
    c.globalCompositeOperation = 'lighter';
    for (const p of this.sparks) {
      c.globalAlpha = Math.max(0, 1 - p.age / p.life);
      c.fillStyle = p.col;
      c.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }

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
  }

  // ---------- interacción ----------
  // Al pararse sobre una tx (un instante, para que cruzar la escena no la apague) el resto se atenúa.
  setHover(e) { if (e !== this.hoverEnt) { if (e && !this.hoverEnt) this.hovAt = performance.now(); this.hoverEnt = e; this.dirty = true; } }
  select(e) { if (e !== this.selEnt) { if (e && !this.selEnt && !this.hoverEnt) this.hovAt = performance.now(); this.selEnt = e; this.dirty = true; } }      // con el teclado, lo mismo

  all(fn) {
    for (const e of this.block.ents) fn(e);
    for (const e of this.poolArr) if (e.where === 'pool' && e.vis && this.pool.get(e.id) === e) fn(e);
  }

  hit(x, y, tol = 0) {
    const Z = this.zoom, zin = Z && this.panelAt(x, y) === Z.which;
    if (Z) {                                             // con lupa: dentro del panel ampliado se busca donde cae de verdad el puntero
      const R = this.zoomRect();
      if (zin) { x = Z.cx + (x - R.x - R.w / 2) / Z.z; y = Z.cy + (y - R.y - R.h / 2) / Z.z; tol /= Z.z; }
    }
    let best = null, bd = tol * tol;
    const test = e => {
      if (e.a < 0.1 || e.s <= 0) return;
      const h = e.s / 2 + 0.5, dx = Math.abs(x - e.x), dy = Math.abs(y - e.y);
      if (dx <= h && dy <= h) { best = e; bd = -1; return; }
      if (bd >= 0 && tol) { const d = (dx - h) ** 2 + (dy - h) ** 2; if (d < bd) { bd = d; best = e; } }
    };
    const rn = this.replay ? this.replay.n : Infinity;   // en la repetición, solo las que ya han entrado
    if (!Z || zin === (Z.which === 'block')) for (const e of this.block.ents) { if (e.rp >= rn) continue; test(e); if (bd < 0) return best; }
    if (!Z || zin === (Z.which === 'pool')) for (const e of this.poolArr) if (e.where === 'pool' && e.vis && !e.dead) { test(e); if (bd < 0) return best; }
    return best;
  }

  // vecina más cercana en una dirección (navegación con flechas)
  neighbor(e, dx, dy) {
    let best = null, bs = Infinity;
    this.all(o => {
      if (o === e || o.a < 0.1) return;
      const vx = o.x - e.x, vy = o.y - e.y, along = vx * dx + vy * dy;
      if (along < 0.5) return;
      const sc = along + Math.abs(vx * dy - vy * dx) * 2.2;
      if (sc < bs) { bs = sc; best = o; }
    });
    return best;
  }

  // Busca una tx en lo que hay dibujado. attention: la señala con un anillo que late unos segundos.
  find(id, attention = true) {
    const e = this.pool.get(id) || this.block.ents.find(x => x.id === id);
    if (!e) return null;
    if (e.where === 'pool' && !e.vis) return { hidden: true, e };
    if (attention) { this.ring = { e, t: performance.now() }; e.flash = 1; this.wake(e); }
    return { e };
  }

  // Tramo de fee resaltado desde la leyenda ({lo, hi} en sat/vB, o null): el resto se atenúa.
  setBand(b) { this.band = b; this.layers.pool.valid = this.layers.block.valid = false; this.dirty = true; }
  // Rasgo resaltado (fn(e) → bool, o null): las que no lo cumplen se atenúan, igual que con el tramo.
  setPick(fn) { this.pick = fn; this.layers.pool.valid = this.layers.block.valid = false; this.dirty = true; }
  setOutline(on) { this.outline = !!on; this.layers.pool.valid = this.layers.block.valid = false; this.dirty = true; }
  repick() { if (this.pick) { this.layers.pool.valid = this.layers.block.valid = false; this.dirty = true; } }
  pickStats(fn) {
    let n = 0, vs = 0, nb = 0, flags = false;
    for (const e of this.pool.values()) if (!e.dead && e.vis && !e.ghost && e.where === 'pool') { if (e.flags != null) flags = true; if (fn && fn(e)) { n++; vs += e.vsize || 0; } }
    for (const e of this.block.ents) { if (e.flags != null) flags = true; if (fn && fn(e)) nb++; }
    return { n, vs, nb, flags };
  }
  bandStats(lo, hi) {
    let n = 0, vs = 0;
    for (const e of this.pool.values()) if (!e.dead && e.vis && !e.ghost && e.where === 'pool' && e.rate >= lo && e.rate < hi && (!this.pick || this.pick(e))) { n++; vs += e.vsize || 0; }
    return { n, vs };
  }

  // Tx fantasma (asesor de fee): un cuadrado que no existe en el servidor, puesto donde caería
  // una tx con ese fee y tamaño. Cae como una llegada más, lleva su rótulo, no cuenta en las
  // cifras y la plantilla del servidor no la toca. t = { rate, vsize, band } o null (quitarla).
  setGhost(t) {
    const old = this.ghostEnt;
    this.ghostEnt = null;
    if (old && !old.dead && this.pool.get(old.id) === old) this.kill(old);
    this.dirty = true;
    if (!t) return null;
    const e = this.spawn({ txid: 'fantasma-' + (++this.ghostN), fee: Math.ceil(t.rate * t.vsize), vsize: t.vsize, value: null, rate: t.rate }, t.band, 'fresh', false, false);
    e.ghost = true; this.urgent = true;
    return (this.ghostEnt = e);
  }

  // Las txs que sigues (ids): llevan un banderín ★ mientras estén dibujadas, en la cola o en su bloque.
  setStars(ids) { this.stars = ids; this.starEnts.clear(); this.dirty = true; }

  // Tx destacada mientras su detalle está abierto: un marcador que la sigue allá donde vaya.
  focus(e) { this.mark = e ? { e, t: performance.now() } : null; this.dirty = true; }

  // ¿Dónde está esta tx? (para el tooltip)
  where(e) {
    if (e.where === 'block') return e.coinbase ? 'coinbase' : 'block';
    if (this.projMode) return e.band ? 'next' : 'wait';
    return this.feeHint != null ? (e.band ? 'likely' : 'wait') : 'pool';
  }

  arrivalsPerMin() {
    const cut = performance.now() - 60000;
    while (this.arrivals.length && this.arrivals[0] < cut) this.arrivals.shift();
    return this.arrivals.length;
  }
}
