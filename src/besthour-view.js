// «¿Cuándo me conviene enviar?»: una subvista de Herramientas con el patrón de fees de los bloques
// recientes por día de la semana y hora —un mapa de calor, su tabla y un resumen en palabras—, la
// mejor ventana de las próximas 24 h según ese patrón y la fee de ahora al lado, que es la que manda.
// Las cuentas están en besthour.js (puras, con tests).
//
// Red: una sola petición, GET /api/v1/mining/blocks/fee-rates/1m (~200 KB, un punto cada 30 min con la
// mediana de fee de esos bloques), al servidor que se esté usando y solo al abrir la vista. Si falla
// por red o 5xx se reintenta una vez a los 2,5 s; si el servidor no la tiene (4xx o respuesta rara)
// se dice y no se le vuelve a preguntar en esta sesión, ni se pregunta a ningún otro. El resultado se
// guarda en memoria (6 h) y nada en el navegador. No lleva txid, dirección ni nada tuyo.
import { nf, fix, fmtRate, fmtDayMonth, isUtc, ago, dateLocale } from './format.js';
import { T, N, tr } from './i18n.js';
import { legendGradientStops, legendGradient } from './color.js';
import { parseFeeRates, aggregate, sufficiency, patternSummary, nextWindow, nowVsTypical, colorRange, posIn, rampAt, blocksIn, zoneOk, partsAt, MIN_DAYS } from './besthour.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const PATH = '/api/v1/mining/blocks/fee-rates/1m', MS = 15000, MAX = 2e6, FRESH = 6 * 3600e3, COOL = 60e3, RETRY = 2500, TICK = 15000;
const ON_DAYS = [N`los lunes`, N`los martes`, N`los miércoles`, N`los jueves`, N`los viernes`, N`los sábados`, N`los domingos`];
const hh = h => String(h).padStart(2, '0') + ':00';
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const pctOf = x => new Intl.NumberFormat(loc(), { style: 'percent', maximumFractionDigits: 0 }).format(x);   // «30 %» con espacio que no parte la línea
const loc = dateLocale;                                          // «lunes», «Monday», «segunda-feira», «lundi»
// Las 168 etiquetas del mapa comparten solo siete días por idioma y formato.
const weekdayNames = new Map();
function dayName(d, style) {
  const key = loc() + style;
  if (!weekdayNames.has(key)) {
    const fmt = new Intl.DateTimeFormat(loc(), { weekday: style, timeZone: 'UTC' });
    weekdayNames.set(key, Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2024, 0, 1 + i)))));   // 1-1-2024 fue lunes
  }
  return weekdayNames.get(key)[d];
}
const localZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; } };

// tools · src (MempoolSource o DemoSource) · demo · fees(): fees recomendadas o null · openAdvisor()
export function createBestHour({ tools, src, demo, fees, openAdvisor }) {
  let open = false, ui = null, period = '4w', cache = null, fail = null, flying = null, view = null, sel = -1, tick = 0;

  // ---------- red ----------
  function load(force = false) {
    if (demo || typeof src.json !== 'function' || flying) return flying;
    if (cache && Date.now() - cache.at < FRESH) return null;
    if (fail?.kind === 'none' || (fail && !force && Date.now() - fail.at < COOL)) return null;
    flying = (async () => {
      for (let i = 0; i < 2; i++) {
        try {
          const backup = !!src.onBackup, data = parseFeeRates(await src.json(PATH, MS, 'json', MAX));
          if (data) { cache = { at: Date.now(), data, backup }; fail = null; } else fail = { at: Date.now(), kind: 'none' };
          return;
        } catch (e) {
          const none = e?.kind === 'format' || (e?.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429);
          fail = { at: Date.now(), kind: none ? 'none' : 'down' };
          if (none || i || !open) return;
          await new Promise(r => setTimeout(r, RETRY));
          if (!open) return;                                  // cerrada mientras: no se insiste
        }
      }
    })().finally(() => { flying = null; view = null; render(); });
    return flying;
  }

  // ---------- la vista ----------
  function build() {
    const u = {};
    const seg = el('div', 'tr-seg sgc'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', T`Periodo`);
    u.per = [['4w', T`4 semanas`], ['1w', T`1 semana`]].map(([k, label]) => {
      const b = el('button', '', label); b.type = 'button';
      b.onclick = () => { if (period === k) return; period = k; view = null; sel = -1; render(); };
      seg.append(b); return [k, b];
    });
    u.zone = el('span', 'bh-z');
    u.top = el('div', 'bh-top', null, seg, u.zone);
    // estados sin mapa
    u.wait = el('div', 'adv-wait', null, el('i', 'sk-b'), el('i', 'sk-b'), el('i', 'sk-b'));
    u.wait.setAttribute('role', 'status'); u.wait.setAttribute('aria-label', T`Pidiendo el histórico de fees de los bloques…`);
    u.msg = el('p', 'bh-msg'); u.msg.setAttribute('role', 'status');
    u.again = el('button', 'adv-again', T`Reintentar`); u.again.type = 'button';
    u.again.onclick = () => { load(true); render(); };
    u.err = el('div', 'bh-err', null, u.msg, u.again);
    // resumen
    u.sumH = el('h3', '', T`Cuándo suele estar barato`);
    u.sumV = el('b', 'bh-v num'); u.sumD = el('span', 'bh-d'); u.sumT = el('p', 'bh-t'); u.sumN = el('p', 'bh-n num'); u.sumP = el('p', 'bh-n num');
    u.sum = el('section', 'bh-s', null, u.sumH, el('p', 'bh-hl', null, u.sumV, u.sumD), u.sumT, u.sumN, u.sumP);
    // mapa
    u.map = el('div', 'bh-map'); u.map.setAttribute('role', 'grid'); u.map.setAttribute('aria-readonly', 'true'); u.map.id = 'bh-map';
    u.keyLo = el('span', 'num'); u.keyHi = el('span', 'num');
    const bar = el('i', 'bh-bar'); bar.style.background = legendGradient;
    u.key = el('div', 'bh-key', null, el('span', 'bh-kw', T`barato`), u.keyLo, bar, u.keyHi, el('span', 'bh-kw', T`caro`));
    u.keyWin = el('span', '', null, el('span', 'bh-mk bh-win'), T`mejor ventana · próximas 24 h`);
    u.keyM = el('p', 'bh-km', null, el('span', '', null, el('span', 'bh-mk bh-now'), T`ahora`), u.keyWin);
    u.key.id = 'bh-key'; u.map.setAttribute('aria-describedby', 'bh-key');
    u.read = el('p', 'bh-read num');
    // la tabla, justo debajo: lo mismo en cifras, para quien no ve el color (o las prefiere)
    u.tab = el('table', 'bh-tb');
    const scroll = el('div', 'bh-tw', null, u.tab);
    scroll.tabIndex = 0; scroll.setAttribute('role', 'region'); scroll.setAttribute('aria-label', T`Por día y hora` + ' · sat/vB');
    u.det = el('details', 'bh-det', null, el('summary', '', T`Ver como tabla`), scroll);
    u.det.ontoggle = () => { if (ui === u && view && u.det.open) drawTable(view); };
    u.mapS = el('section', 'bh-s', null, el('h3', '', T`Por día y hora`, el('span', 'bh-unit', 'sat/vB')), u.map, u.key, u.keyM, u.read, u.det);
    // próximas 24 h y ahora
    u.nxV = el('b', 'bh-v num'); u.nxT = el('p', 'bh-t');
    u.next = el('section', 'bh-s', null, el('h3', '', T`Próximas 24 h`), el('p', 'bh-hl', null, u.nxV), u.nxT);
    u.nowV = el('b', 'bh-v num'); u.nowU = el('span', 'bh-d bh-u'); u.nowT = el('p', 'bh-t');
    u.adv = el('button', 'fw-a bh-go', T`Elegir mi fee con la cola de ahora`); u.adv.type = 'button'; u.adv.title = T`Abre «¿Cuánto pago?»`;
    u.adv.onclick = () => openAdvisor();
    u.now = el('section', 'bh-s', null, el('h3', '', T`Ahora`), el('p', 'bh-hl', null, u.nowV, u.nowU), u.nowT, el('div', 'fw-acts', null, u.adv));
    u.warn = el('p', 'adv-n bh-warn', T`Es un patrón de los bloques pasados, no una garantía: un pico puede llegar a cualquier hora, y lo que pagues lo decide la cola de ahora.`);
    u.src = el('p', 'adv-n bh-src');
    u.body = el('div', 'bh-body', null, u.sum, u.mapS, u.next, u.now, u.warn, u.src);
    u.root = el('div', 'bh', null, u.top, u.wait, u.err, u.body);
    wireMap(u);
    return u;
  }

  // ---------- el mapa: celdas, puntero y teclado ----------
  function wireMap(u) {
    // Si caben, deja juntos el mapa y la cifra al entrar con Tab o elegir con el dedo.
    const reveal = () => {
      if (u.mapS.clientHeight <= u.root.parentElement.clientHeight) u.mapS.scrollIntoView({ block: 'nearest' });
    };
    const cellAt = ev => {
      const n = ev.pointerType === 'mouse' ? ev.target : document.elementFromPoint(ev.clientX, ev.clientY);
      return n && u.map.contains(n) ? n.closest('[role=gridcell]') : null;
    };
    u.map.addEventListener('pointermove', ev => { const c = cellAt(ev); if (c && (ev.pointerType === 'mouse' || ev.buttons)) readout(+c.dataset.i); });
    u.map.addEventListener('pointerdown', ev => { const c = cellAt(ev); if (c) { sel = +c.dataset.i; roving(sel); readout(sel); } });
    u.map.addEventListener('pointerup', ev => {
      if (ev.pointerType === 'mouse') return;
      const c = cellAt(ev);
      if (c) { sel = +c.dataset.i; roving(sel); readout(sel); c.focus({ preventScroll: true }); reveal(); }
    });
    u.map.addEventListener('pointercancel', () => readout(sel));
    u.map.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') readout(sel); });
    u.map.addEventListener('focusin', ev => {
      const i = +ev.target.dataset?.i;
      if (!(i >= 0)) return;
      sel = i; roving(i); readout(i);
      if (!u.map.contains(ev.relatedTarget) && ev.target.matches(':focus-visible')) reveal();
    });
    u.map.addEventListener('keydown', ev => {
      const i = +ev.target.dataset?.i;
      if (!(i >= 0)) return;
      const d = Math.floor(i / 24), h = i % 24;
      const to = { ArrowLeft: h > 0 ? i - 1 : i, ArrowRight: h < 23 ? i + 1 : i, ArrowUp: d > 0 ? i - 24 : i, ArrowDown: d < 6 ? i + 24 : i,
        Home: ev.ctrlKey ? 0 : d * 24, End: ev.ctrlKey ? 167 : d * 24 + 23, PageUp: h, PageDown: 144 + h }[ev.key];
      if (to === undefined) return;
      ev.preventDefault(); ev.stopPropagation();
      sel = to; roving(to); u.cells[to].focus(); readout(to);
    });
  }
  function roving(i) {
    if (ui.stop === i) return;
    if (ui.stop != null) ui.cells[ui.stop].tabIndex = -1;
    ui.cells[i].tabIndex = 0; ui.stop = i;
  }

  // ---------- cifras ----------
  const q = () => !!view?.agg.quantized;
  const fv = v => (v == null ? '—' : q() && v < 0.5 ? '<' + fix(0.5, 1) : !q() ? fmtRate(v) : v < 10 ? fix(v, 1) : nf.format(Math.round(v)));
  const zoneLabel = () => (isUtc() ? 'UTC' : T`hora local`);

  function compute() {
    const zone = isUtc() ? 'UTC' : zoneOk(localZone()), key = `${period}|${zone}|${cache.at}`;
    if (view?.key === key) return view;
    const agg = aggregate(cache.data, { zone, now: Date.now() / 1000, period });
    return (view = { key, zone, agg, ok: sufficiency(agg), sum: patternSummary(agg), range: colorRange(agg) });
  }

  function render() {
    if (!open || !ui) return;
    for (const [k, b] of ui.per) b.setAttribute('aria-pressed', String(k === period));
    ui.top.hidden = true;
    const show = st => { ui.wait.hidden = st !== 'wait'; ui.err.hidden = st !== 'err'; ui.body.hidden = st !== 'body'; };
    if (demo || typeof src.json !== 'function') { ui.msg.textContent = T`En la demo no hay bloques reales: esta vista necesita el histórico de un servidor mempool.`; ui.again.hidden = true; return show('err'); }
    if (!cache) {
      if (flying) return show('wait');
      ui.msg.textContent = fail?.kind === 'none'
        ? T`Tu servidor no da el histórico de fees de los bloques (hace falta mempool con los bloques indexados). No se pregunta a otro servidor en su lugar.`
        : T`No ha llegado el histórico de fees: el servidor no responde.`;
      ui.again.hidden = fail?.kind === 'none';
      return show('err');
    }
    ui.top.hidden = false;
    const V = compute(), A = V.agg;
    ui.zone.textContent = isUtc() ? T`Horas en UTC` : T`Horas en tu zona`;
    if (V.ok === 'none') { ui.msg.textContent = T`No hay bloques de este periodo en tu servidor.`; ui.again.hidden = true; return show('err'); }
    show('body');
    if (ui.drawn !== V.key) { drawMap(V); if (ui.det.open) drawTable(V); ui.drawn = V.key; }
    // resumen
    const S = V.sum;
    ui.sum.hidden = !S;
    if (S) {
      const days = S.day ? tr(S.day.weekend ? N`el fin de semana` : ON_DAYS[S.day.d]) : '';
      const H = S.hours, strong = H?.strong;
      ui.sumV.textContent = strong ? `${hh(H.start)}–${hh(H.end)}` : S.day ? cap(days) : T`Sin hora clara`;
      ui.sumD.textContent = strong && S.day ? cap(days) : '';
      ui.sumT.textContent = strong
        ? (S.day ? T`Las horas más baratas suelen ser entre las ${hh(H.start)} y las ${hh(H.end)}; por días, ${days}.`
          : S.days ? T`Las horas más baratas suelen ser entre las ${hh(H.start)} y las ${hh(H.end)}. De un día a otro apenas cambia.`
            : T`Las horas más baratas suelen ser entre las ${hh(H.start)} y las ${hh(H.end)}. Con menos de dos semanas de datos no se comparan los días.`)
        : S.day ? T`La hora apenas cambia nada; por días, lo más barato suele ser ${days}.`
          : T`En este periodo la fee apenas ha cambiado con la hora o el día: no hay un momento claramente más barato.`;
      ui.sumN.textContent = strong ? T`~${fv(H.v)} sat/vB en esas horas frente a ~${fv(S.base)} en todo el periodo: un ${pctOf(H.saving)} menos.` : '';
      ui.sumN.hidden = !strong;
      ui.sumP.textContent = S.peak ? T`Lo más caro suele ser entre las ${hh(S.peak.start)} y las ${hh(S.peak.end)} (~${fv(S.peak.v)} sat/vB).` : '';
      ui.sumP.hidden = !S.peak;
    }
    renderNow(V);
    // de dónde sale
    const lines = [];
    if (V.ok === 'thin') lines.push(T`Tu servidor solo tiene ${fix(A.spanDays, 1)} días de bloques en este periodo: hacen falta al menos ${MIN_DAYS} para ver un patrón.`);
    const blocks = A.blocks ? T`≈ ${nf.format(A.blocks)} bloques` : T`los bloques`;
    lines.push(T`Mediana de fee de ${blocks} del ${fmtDayMonth(new Date(A.from * 1000))} al ${fmtDayMonth(new Date(A.to * 1000))}, según ${cache.backup ? T`el respaldo (mempool.space)` : tr('tu servidor')}. Una consulta al abrir esta vista, sin txid ni direcciones; se guarda solo en memoria.`);
    if (period === '1w') lines.push(T`Con una semana, cada casilla es un solo día: «4 semanas» da un patrón más fiable.`);
    if (A.age > 3 * 3600) lines.push(T`El dato más reciente es de ${ago(A.to)}: tu servidor no va al día con los bloques.`);
    if (A.quantized && A.cells.some(c => c && c.v < 0.5)) lines.push(T`Tu servidor redondea a enteros: «${fv(0.1)}» es menos de medio sat/vB.`);
    ui.src.textContent = lines.join(' ');
  }

  // «Próximas 24 h» y «Ahora»: lo que cambia con el reloj y con la fee de ahora
  function renderNow(V = view) {
    if (!open || !ui || !V || V.ok === 'none') return;
    const now = Date.now() / 1000, W = nextWindow(V.agg, now, V.zone);
    ui.next.hidden = !W;
    if (W) {
      const pct = pctOf(W.saving);
      ui.nxV.textContent = !W.clear ? T`Tanto da` : W.nowIn ? T`Ahora · hasta las ${hh(W.endHour)}` : W.today ? T`hoy, ${hh(W.startHour)}–${hh(W.endHour)}` : T`mañana, ${hh(W.startHour)}–${hh(W.endHour)}`;
      ui.nxT.textContent = !W.clear ? T`Según el patrón, ninguna de las próximas 24 horas destaca: rondan ~${fv(W.mean)} sat/vB.`
        : W.nowIn ? T`Estás en la mejor ventana de las próximas 24 h según el patrón: ~${fv(W.v)} sat/vB, un ${pct} menos que la media de esas horas.`
          : T`La mejor ventana según el patrón: ~${fv(W.v)} sat/vB, un ${pct} menos que la media de las próximas 24 h.`;
    }
    const F = fees(), fee = F?.fastestFee > 0 ? F.fastestFee : null, C = nowVsTypical(fee, V.agg, now, V.zone);
    ui.nowV.textContent = fee ? `${fmtRate(fee)} sat/vB` : '—';
    ui.nowU.textContent = fee ? T`para el próximo bloque` : '';
    ui.nowT.textContent = !fee ? T`Esperando la fee de ahora…`
      : !C ? T`Es la fee que pide ahora la cola para entrar en el próximo bloque.`
        : C.verdict === 'mas' ? T`Más caro de lo habitual a esta hora (suele rondar ~${fv(C.typ)}). Si no corre prisa, quizá compense esperar.`
          : C.verdict === 'menos' ? T`Más barato de lo habitual a esta hora (suele rondar ~${fv(C.typ)}): si te viene bien, es buen momento.`
            : T`Lo habitual a esta hora (suele rondar ~${fv(C.typ)}).`;
    ui.nowT.dataset.k = C?.verdict || '';
    marks(V, W);
  }

  function drawMap(V) {
    const A = V.agg, R = V.range, rows = [];
    const head = el('div', 'bh-r bh-hd'); head.setAttribute('role', 'row');
    const corner = el('span', 'bh-c0'); corner.setAttribute('role', 'columnheader'); corner.setAttribute('aria-label', T`Día`);
    head.append(corner);
    for (let h = 0; h < 24; h++) { const c = el('span', '', h % 3 ? '' : String(h).padStart(2, '0')); c.setAttribute('role', 'columnheader'); c.setAttribute('aria-label', hh(h)); head.append(c); }
    rows.push(head);
    ui.cells = []; ui.stop = ui.highlight = ui.marked = null;
    for (let d = 0; d < 7; d++) {
      const r = el('div', 'bh-r'); r.setAttribute('role', 'row');
      const lab = el('span', 'bh-c0', dayName(d, 'short')); lab.setAttribute('role', 'rowheader'); lab.setAttribute('aria-label', dayName(d, 'long'));
      r.append(lab);
      for (let h = 0; h < 24; h++) {
        const i = d * 24 + h, s = A.cells[i], c = el('span', s ? '' : 'bh-nil');
        c.setAttribute('role', 'gridcell'); c.dataset.i = i; c.tabIndex = -1;
        if (s) c.style.setProperty('--c', `rgb(${rampAt(legendGradientStops, posIn(s.v, R)).join(',')})`);
        ui.cells.push(c); r.append(c);
      }
      rows.push(r);
    }
    ui.map.replaceChildren(...rows);
    ui.map.setAttribute('aria-label', T`Fee típica por día de la semana y hora (${zoneLabel()}). Flechas para recorrerlo.`);
    ui.keyLo.textContent = R ? fv(R.lo) : ''; ui.keyHi.textContent = R ? fv(R.hi) + '+' : '';
  }

  // las marcas que cambian con la hora (ahora, mejor ventana) y la etiqueta de cada casilla
  function marks(V, W = nextWindow(V.agg, Date.now() / 1000, V.zone)) {
    if (!ui.cells) return;
    const A = V.agg, p = partsAt(Math.floor(Date.now() / 1000), V.zone), nowI = p.day * 24 + p.hour, win = new Set();
    if (W?.clear) for (let k = W.k; k < W.k + 3 && k < W.slots.length; k++) win.add(W.slots[k].day * 24 + W.slots[k].hour);
    const key = [nowI, ...win].join(',');
    if (ui.marked === key) return;
    ui.marked = key;
    ui.keyWin.hidden = !win.size;
    for (const c of ui.cells) {
      const i = +c.dataset.i, s = A.cells[i], isNow = i === nowI, isWin = win.has(i);
      const lab = label(i, s) + (isNow ? T`, ahora` : '') + (isWin ? T`, mejor ventana de las próximas 24 h` : '');
      c.classList.toggle('bh-now', isNow); c.classList.toggle('bh-win', isWin);
      if (c.getAttribute('aria-label') !== lab) c.setAttribute('aria-label', lab);      // sin tocarla si no cambia: no se vuelve a anunciar
    }
    roving(sel >= 0 ? sel : nowI);
    readout(sel);
  }
  const label = (i, s) => (s ? `${dayName(Math.floor(i / 24), 'long')} ${hh(i % 24)}, ~${fv(s.v)} sat/vB` : T`${dayName(Math.floor(i / 24), 'long')} ${hh(i % 24)}, sin datos`);

  function readout(i) {
    if (!ui || !view || ui.highlight === i) return;
    ui.cells[ui.highlight]?.classList.remove('bh-sel');
    ui.highlight = i;
    const s = i >= 0 ? view.agg.cells[i] : null;
    if (i < 0) { ui.read.textContent = matchMedia('(pointer:coarse)').matches ? T`Toca una casilla para ver su cifra.` : T`Pasa por el mapa para ver cada hora.`; return; }
    const day = cap(dayName(Math.floor(i / 24), 'long')), n = s ? blocksIn(view.agg, s.n) : null;
    ui.read.textContent = !s ? T`${day} ${hh(i % 24)} · sin datos` : n ? T`${day} ${hh(i % 24)} · ~${fv(s.v)} sat/vB · ≈ ${nf.format(n)} bloques` : `${day} ${hh(i % 24)} · ~${fv(s.v)} sat/vB`;
    ui.cells[i].classList.add('bh-sel');
  }

  function drawTable(V) {
    if (ui.tableKey === V.key) return;
    ui.tableKey = V.key;
    const A = V.agg, head = el('tr', '', null, el('th', '', tr('Hora')));
    head.firstChild.scope = 'col';
    for (let d = 0; d < 7; d++) { const th = el('th', '', dayName(d, 'short')); th.scope = 'col'; th.abbr = dayName(d, 'long'); head.append(th); }
    const low = [0, 1, 2, 3, 4, 5, 6].map(d => { let m = Infinity; for (let h = 0; h < 24; h++) { const s = A.cells[d * 24 + h]; if (s && s.v < m) m = s.v; } return m; });
    const body = [];
    for (let h = 0; h < 24; h++) {
      const tr_ = el('tr', '', null, el('th', '', hh(h))); tr_.firstChild.scope = 'row';
      for (let d = 0; d < 7; d++) { const s = A.cells[d * 24 + h]; tr_.append(el('td', s && s.v === low[d] ? 'bh-lo' : '', s ? fv(s.v) : '—')); }
      body.push(tr_);
    }
    ui.tab.replaceChildren(el('caption', '', T`Fee típica (sat/vB) por hora y día · ${zoneLabel()}. En negrita, la hora más barata de cada día.`), el('thead', '', null, head), el('tbody', '', null, ...body));
  }

  return {
    get isOpen() { return open; },
    update() { if (open) renderNow(); },
    open() {
      ui = build(); open = true; sel = -1;
      load(); render();
      tools.show(T`¿Cuándo me conviene enviar?`, ui.root, () => { open = false; clearInterval(tick); ui = null; });
      clearInterval(tick); tick = setInterval(() => renderNow(), TICK);       // la fee de ahora y la hora en curso
    },
  };
}
