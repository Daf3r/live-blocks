import { MempoolSource, parseApi, probeServer, normBlock, normProjected, TXID } from './api.js';
import { Candidate, shouldHold, blockTransactions, chimeGate, difference } from './inspection.js';
import { createAssembly } from './assembly.js';
import { Scene } from './scene.js';
import { BLOCK_COLS } from './pack.js';
import { FEE_MIN, FEE_MAX, feeColor, feeCss, rgb, feePos, feePosAbs, posFee, setScale, scale, legendGradient, legendTicks, setPalette } from './color.js';
import { milestones, pickHito, oddBlock, oddText } from './hitos.js';
import { poolIndex } from './calc.js';
import { perm as notifyPerm, installWay, standalone, ios } from './platform.js';
import { syncSwLang, forgetSwLang } from './swlang.js';
import { createStore, wipeBrowser } from './store.js';
import { DEFAULT_API, PUBLIC_API, hostOf, serverInfo } from './servers.js';
import { KINDS, kindOf, flagTags, inflowSpike } from './flags.js';
import { VERSION, VER, nf, fix, trim0, numStr, fmtRate, fmtBTC, fmtSize, fmtVsize, fmtUSD, ago, clock, HALVING, subsidy, pageUrl, setUtc, isUtc, fmtDate, fmtHM } from './format.js';
import { T, N, tr, getLang, setLang, autoLang, onLang } from './i18n.js';

const $ = id => document.getElementById(id);
// Nodo con clase y texto. Las cadenas que vienen del servidor o de la URL (pool, errores, host,
// txid) entran SIEMPRE por aquí (textContent); no hay ni un innerHTML en el proyecto.
const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const params = new URLSearchParams(location.search);
const demo = params.has('demo');
// Ganchos de depuración (window.__scene, __src, __alerts…): solo con ?debug=1 o en local (localhost, 127.0.0.1 y
// live.test, el nombre con el que se prueba la página). En producción no se cuelga nada de window: ni la fuente
// de datos ni su caché de txs quedan a mano de quien abra la consola o de una extensión.
const DEBUG = params.get('debug') === '1' || /^(localhost|127\.0\.0\.1|\[::1\]|live\.test)$/.test(location.hostname);
const debugHook = (name, v) => { if (DEBUG) window[name] = v; };
// Modo pantalla (?screen=1, o el antiguo ?kiosk=1): inmersivo y con todo funcionando; la interfaz se
// aparta sola. Con &lock=1 es pasivo (para dejarlo en una tele): no se toca nada, no se escribe nada
// en este navegador y el nombre del servidor no sale. Se entra y se sale en caliente (setKiosk, abajo).
// ?overlay=1 · solo la escena sobre fondo transparente (OBS, proyector, fondo de pantalla). Es una pantalla bloqueada
// de la que no se sale: no abre nada, no atiende teclas y no guarda nada.
const overlay = params.get('overlay') === '1';
if (overlay) document.documentElement.classList.add('ovl');
let kiosk = overlay || params.get('kiosk') === '1' || params.get('screen') === '1';
let kLock = overlay || (kiosk && params.get('lock') === '1');
// lb.* en este navegador (store.js): con la pantalla bloqueada no se escribe; al borrar, se congela antes
// Si el navegador no deja guardar (lleno, cookies bloqueadas): sigue en memoria y se dice, una vez, cuando lo
// que se pierde al recargar es una lista hecha a mano. Ajustes → Datos lo recuerda mientras siga así.
const SAVE_KO = N`No se pudo guardar en este navegador`;
let saveSaid = false;
const store = createStore({ locked: () => kLock, onFail: k => { if (!saveSaid && ['lb.watch', 'lb.addr', 'lb.xpub', 'lb.alert'].includes(k)) { saveSaid = true; setTimeout(() => note(tr(SAVE_KO), 6000), 4500); } } });      // detrás de la nota de lo que se acaba de hacer («★ La sigues…»)
// ---------- lo que no hace falta para pintar el mosaico ----------
// Al abrir solo se descarga lo que pinta la pantalla principal (los import de arriba). Lo demás llega así:
//  · «lo demás» (UI: avisos, sonido, direcciones, «Siguiendo», aprender…):
//    con el primer toque o la primera tecla, o nada más arrancar si este navegador guarda algo que lo necesita
//    (NEEDS, una tx seguida) o la URL trae ?tx=. Quien solo mira (una tele, la pantalla bloqueada) no lo descarga.
//  · la ficha con su privacidad al tocar el lienzo o abrir una tx; cada panel suelto (imagen, vídeo, informe,
//    comparador, exploración, pulso, asesor de fee, «¿cuándo me conviene?», «qué ve tu
//    servidor», verificar, «revisar mi tx», la demo): al abrirlo.
// Son archivos de esta misma página: no se pide ningún dato. tests/startup.test.mjs vigila el reparto.
// once(carga): la promesa se guarda; si falla (sin red), la siguiente vez se vuelve a intentar.
const once = load => { let p = null; return () => (p ||= Promise.resolve().then(load).catch(e => { p = null; throw e; })); };
const loadFail = () => note(T`No se pudo cargar. Reintenta.`, 6000);
const UI = {
  icons: () => import('./icons.js'), pip: () => import('./pip.js'), trend: () => import('./trend.js'),
  sound: () => import('./sound.js'), learn: () => import('./learn.js'), tools: () => import('./tools.js'),
  watch: () => import('./watch.js'), backup: () => import('./follow-calc.js'),
  push: () => import('./push.js'), pushcard: () => import('./pushcard.js'), avisos: () => import('./avisos.js'), follow: () => import('./follow.js'),
  recap: () => import('./recap.js'), addrs: () => import('./addrs.js'), addr: () => import('./addr.js'), addrwatch: () => import('./addrwatch.js'), alerts: () => import('./alerts.js'),
};
// lo que esos importan a su vez: pedido ya, a la par, y no en cascada
const UI_DEPS = [() => import('./notify.js'), () => import('./seal.js'), () => import('./verify.js'), () => import('./journal.js'), () => import('./besthour.js'), () => import('./learn-text.js')];
const NEEDS = ['lb.watch', 'lb.sound', 'lb.ring', 'lb.push', 'lb.wake', 'lb.addr', 'lb.xpub', 'lb.alert', 'lb.learn'];
const uiMods = once(async () => {
  const names = Object.keys(UI), mods = await Promise.all([...names.map(k => UI[k]()), ...UI_DEPS.map(f => f())]);
  return Object.fromEntries(names.map((k, i) => [k, mods[i]]));
});
let ui = false, M = null;                                // M: los módulos de «lo demás», ya cargados
const loadUi = once(async () => { buildUi(await uiMods()); });
// whenUi(fn): fn ahora si «lo demás» ya está; si no, en cuanto llegue (y si no llega, se dice)
const whenUi = fn => (ui ? fn() : loadUi().then(fn, loadFail));
const lock0 = kLock;                                     // ¿arrancó bloqueada? (los avisos con la app cerrada lo miran una vez)
const needsUi = () => !kLock && (watch?.list.length > 0 || NEEDS.some(k => store.get(k) != null));
const bootUi = () => { if (!ui && needsUi()) loadUi().catch(() => {}); };
if (!kLock && NEEDS.some(k => store.get(k) != null)) uiMods().catch(() => {});      // hará falta: que vaya bajando mientras se monta lo demás
let sound = null, recap = null, addrs = null, sees = null;
let parseAddress = null, keyKind = null, secretIn = null, addrWhy = null;      // addr.js y addrwatch.js: los usa el buscador
// El servidor: ?api= manda sobre lo guardado con ⚙; ambos se validan (solo http/https) y se
// normalizan sin barras finales ni sufijo /api. Si ?api= no vale, se ignora y se avisa.
const askedApi = params.get('api'), asked = parseApi(askedApi), saved = parseApi(store.get('lb.api'));
const base = asked || saved || DEFAULT_API;
const badApi = !demo && !!askedApi && !parseApi(askedApi);
// Respaldo: mempool.space toma el relevo si el principal cae. Con el servidor por defecto va
// activado (salvo que lo apagues); con tu propio mempool, apagado salvo que lo actives.
const custom = base !== DEFAULT_API, backupPref = store.get('lb.backup');
const autoBackup = base !== PUBLIC_API && (custom ? backupPref === '1' : backupPref !== '0');
let host = demo ? 'demo' : hostOf(base);
const privateScreen = () => kLock || document.body.classList.contains('shield');
const hostTxt = () => (privateScreen() && !demo ? (src.onBackup ? T`el respaldo` : T`el servidor`) : host);   // con la pantalla bloqueada el nombre del servidor no sale
// De quién se habla en los avisos: nunca «tu nodo», porque no se sabe si lo es (servers.js)
const subject = () => T`El servidor`;
// Color: ?color=auto|abs manda sobre lo guardado; cualquier otro valor se ignora (y sale de la URL).
const askedColor = params.get('color'), badColor = askedColor != null && askedColor !== 'auto' && askedColor !== 'abs';
if (badColor) params.delete('color');
let colorMode = !badColor && askedColor ? askedColor : store.get('lb.color') === 'auto' ? 'auto' : 'abs';
// ¿Lo ha elegido alguien (la URL o lb.color)? Si no, y el mempool sale de un solo color, nace adaptado (autoColor).
let colorChosen = (!badColor && !!askedColor) || !!store.get('lb.color');
// Paleta: ?palette=cb|std manda sobre lo guardado (lb.palette). «cb» es la pensada para daltonismo.
const askedPal = params.get('palette'), badPal = askedPal != null && askedPal !== 'cb' && askedPal !== 'std';
if (badPal) params.delete('palette');
let pal = !badPal && askedPal ? askedPal : store.get('lb.palette') === 'cb' ? 'cb' : 'std';
setPalette(pal);                                          // antes de crear nada que lleve color de fee
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- estado ----------
const src = demo ? new (await import('./demo.js')).DemoSource() : new MempoolSource({ base, backup: PUBLIC_API, auto: autoBackup });
// Qué es el servidor principal, para todos los módulos (servers.js): { name, def, pub, link, hold, own, backup }.
// linkOk: confirmaste en esta visita el servidor que trajo un enlace (?api=). Solo en memoria: no se guarda
// ni viaja en ningún enlace; al recargar se vuelve a preguntar.
let linkOk = false;
const srv = () => serverInfo({ base, asked, saved, ok: linkOk, backup: !demo && !!src.onBackup });
// En kiosco y pantalla grande todo crece a la vez (1080p ≈ ×1,25 · 4K ≈ ×2,45) para leerse desde lejos.
// Las medidas del DOM llegan en px de pantalla: cssBox() las devuelve en px de CSS.
let pageZoom = 1;
const fitZoom = () => {
  pageZoom = !kiosk ? 1 : Math.max(1, Math.min(3, Math.round((innerWidth >= innerHeight ? Math.min(innerWidth / 1560, innerHeight / 880) : Math.min(innerWidth / 780, innerHeight / 1300)) * 20) / 20));
  document.documentElement.style.zoom = pageZoom === 1 ? '' : String(pageZoom);
};
fitZoom(); addEventListener('resize', fitZoom);            // antes que la escena: su resize ya ve el zoom nuevo
const cssBox = n => { const r = n.getBoundingClientRect(), z = pageZoom; return z === 1 ? r : { left: r.left / z, top: r.top / z, right: r.right / z, bottom: r.bottom / z, width: r.width / z, height: r.height / z }; };
let live = !overlay && !['block','vs','tx'].some(k => params.has(k)) && (params.get('view') === 'live' || !kiosk && params.get('view') !== 'explorer');
document.body.classList.toggle('live', live);
const scene = new Scene($('scene'));
debugHook('__scene', scene); debugHook('__src', src);
const chain = [];                                         // metadatos de bloques, el más nuevo primero
let viewing = null, token = 0, usd = null, inflow = null, lastFees = null, proj = [];
let holding = false, held = [], holdToken = 0, holdTimer;
let paused = false, pauseTx = [], pauseCut = 0, pauseN = 0, pauseT = 0;   // escena en pausa: lo que llega espera (ver setPause)
let fitBlockSub = null;                                     // reajusta el subtítulo del bloque a su hueco

document.body.classList.toggle('is-demo', demo);
// Indicador de servidor de la cabecera: host + (en ámbar) «respaldo» mientras se usa el secundario.
function serverLabel() {
  const bk = !demo && src.onBackup, b = $('settings');
  $('api-label').textContent = bk ? T`respaldo · ${hostTxt()}` : hostTxt();
  b.classList.toggle('bk', bk);
  $('api-label').classList.toggle('keep', bk);
  requestAnimationFrame(() => queueFit());          // el rótulo cambia de ancho: la cabecera se reajusta
  b.title = bk ? T`${privateScreen() ? T`El servidor` : hostOf(base)} ${src.health().why === 'lento' ? T`va lento` : T`no responde`}: usando el respaldo y reintentando` : demo ? T`Ajustes (ahora: demo)` : T`Ajustes · ${hostTxt()}`;
  b.setAttribute('aria-label', demo ? T`Modo demo. Ajustes` : bk ? T`Usando el respaldo ${hostTxt()}: ${privateScreen() ? T`el servidor` : hostOf(base)} no responde. Ajustes` : T`Ajustes. Servidor: ${hostTxt()}`);
  $('dot').classList.toggle('bk', bk);
}
serverLabel();
$('demo-badge').hidden = !demo;

// ---------- leyenda ----------
const paintLegend = () => { $('legend-bar').style.background = legendGradient; document.querySelector('.g-col').style.background = legendGradient; };   // la barra de la leyenda y la de la guía
paintLegend();
function legendScale() {
  $('legend-ticks').replaceChildren(...legendTicks().map(([v, label, major]) => {
    const i = document.createElement('i');         // sin estilos en línea en el HTML: la CSP no los permite
    if (major) i.className = 'maj';
    i.style.left = (feePos(v) * 100).toFixed(1) + '%';
    if (label) { const s = document.createElement('span'); s.textContent = label; i.append(s); }
    return i;
  }));
}
legendScale();
let markRate = null, advRate = null, referenceRate = null;                  // lo que se señala al pasar por una tx; si no, la fee del asesor
function legendMark(rate) {
  const m = $('legend-mark');
  markRate = rate = rate ?? advRate ?? referenceRate;
  if (rate == null) { m.hidden = true; return; }
  m.hidden = false; m.style.left = (feePos(rate) * 100).toFixed(1) + '%';
  m.dataset.v = fmtRate(rate);
  markLabel();
}
// La cifra de la marca va sobre la barra, a la altura del rótulo: se corre lo justo para no
// pisar «FEE · sat/vB» ni «corte» (si entre los dos no cabe, queda solo la marca).
function markLabel() {
  const m = $('legend-mark'), bar = cssBox($('lbar'));
  if (m.hidden || markRate == null || !bar.width) return;
  const w = m.dataset.v.length * 6.2 + 8, x = feePos(markRate) * bar.width;
  let lo = w / 2, hi = bar.width - w / 2;
  const t = cssBox($('lg-t'));
  if (t.width) lo = Math.max(lo, t.right - bar.left + 5 + w / 2);
  for (const n of [$('lg-x'), $('lg-cut')]) { const b = cssBox(n); if (b.width) hi = Math.min(hi, b.left - bar.left - 5 - w / 2); }
  m.style.setProperty('--dx', (lo <= hi ? Math.max(lo, Math.min(hi, x)) - x : 0).toFixed(1) + 'px');
  m.classList.toggle('tight', lo > hi);               // con un resaltado el rótulo es largo: si la cifra no cabe a su lado, no se pinta encima
}
let lastCut = null;
function legendCut(rate) {
  const m = $('legend-cut');
  if (rate == null) { m.hidden = true; return; }
  m.hidden = false; m.style.left = (feePos(rate) * 100).toFixed(1) + '%';
  m.title = T`Corte estimado del próximo bloque: ${fmtRate(rate)} sat/vB`;
  if (lastCut != null && Math.abs(rate - lastCut) > lastCut * 0.01 && !reduce.matches) { m.classList.remove('bump'); void m.offsetWidth; m.classList.add('bump'); }
  lastCut = rate;
}

// Leyenda interactiva: pasar, arrastrar o tocar la barra resalta las txs de ese tramo de fee y
// atenúa el resto. Al pasar el ratón es una vista previa; al pulsar se queda hasta «Restablecer»
// (o Esc). Con el teclado: flechas sobre la barra.
const lbar = $('lbar'), bandEl = $('legend-band'), HALF = 0.07;
let band = null, bandPinned = false, dragT = null, kbT = 0.5;
function setBand(t0, t1, pin = false, exact) {
  if (t0 == null) { band = null; bandPinned = false; }
  else {
    t0 = Math.max(0, t0); t1 = Math.min(1, t1);
    band = { t0, t1, lo: t0 <= 0.001 ? 0 : posFee(t0), hi: t1 >= 0.999 ? Infinity : posFee(t1), ...exact };
    bandPinned = pin;
    bandEl.style.left = (t0 * 100).toFixed(1) + '%'; bandEl.style.width = ((t1 - t0) * 100).toFixed(1) + '%';
  }
  scene.setBand(band);
  bandEl.hidden = !band;
  renderBand();
}
// Resaltar por rasgo (flags.js): con lo que el servidor ya manda en cada tx (sus marcas y cuándo la
// vio), sin pedir nada. Las demás se atenúan, igual que con el tramo de fee.
let pickK = null, pickT = 0, pickNow = 0;
function setPick(k) {
  const kind = k ? kindOf(k) : null;
  pickK = kind ? kind.k : null;
  clearInterval(pickT);
  if (kind) {
    pickNow = Date.now() / 1000;
    // en un bloque, la antigüedad es lo que esperó hasta confirmarse
    scene.setPick(e => kind.test(e, e.where === 'block' ? scene.block.meta?.timestamp || pickNow : pickNow));
    if (kind.group === 'age') pickT = setInterval(() => { pickNow = Date.now() / 1000; scene.repick(); }, 30000);
  } else scene.setPick(null);
  renderBand();
}
function pickView() {
  const box = el('div', 'pk'), sum = el('p', 'pk-sum'), tipP = el('p', 'pk-tip'), btns = [];
  const row = (title, group) => {
    const r = el('div', 'tl-i tl-seg'), seg = el('span', 'sgc');
    r.setAttribute('role', 'group'); r.setAttribute('aria-label', title);
    for (const kind of KINDS.filter(x => x.group === group)) {
      const b = el('button', '', kind.label); b.type = 'button'; b.title = kind.tip;
      b.onclick = () => { setPick(pickK === kind.k ? null : kind.k); sync(); };
      btns.push([kind, b]); seg.append(b);
    }
    r.append(el('span', 'tl-l', title), seg);
    return r;
  };
  const off = el('button', 'fw-a', T`Quitar el resaltado`), fee = el('button', 'fw-a', T`Tramo de fee: en la leyenda`);
  off.type = fee.type = 'button';
  off.onclick = () => { setBand(null); setPick(null); sync(); };
  fee.onclick = () => { tools.close(false); lbar.focus(); setBand(kbT - HALF, kbT + HALF, true); };
  function sync() {
    const kind = pickK && kindOf(pickK), s = scene.pickStats(scene.pick);
    for (const [k, b] of btns) { b.setAttribute('aria-pressed', String(k.k === pickK)); b.disabled = k.group === 'flag' && !s.flags; }
    tipP.textContent = kind ? kind.tip + '.' : s.flags ? T`Elige un rasgo: las demás se atenúan.` : T`Este servidor no manda las marcas de cada tx: solo se puede resaltar por espera.`;
    sum.textContent = kind ? T`${txsN(s.n)} (${fmtVsize(s.vs)}) en el mempool que ves · ${nf.format(s.nb)} en el bloque` : '';
    sum.hidden = !kind; off.hidden = !kind && !band;
  }
  box.append(row(T`Tipo`, 'flag'), row(T`Esperando`, 'age'), tipP, sum, el('div', 'fw-acts', null, off, fee));
  sync();
  const t = setInterval(() => { if (box.isConnected) sync(); else clearInterval(t); }, 2000);
  return box;
}
function renderBand() {
  const t = $('lg-t');
  $('lg-x').hidden = !bandPinned && !pickK;
  lbar.parentNode.classList.toggle('hl', !!band);
  if (!band && pickK) {
    const kind = kindOf(pickK), s = scene.pickStats(scene.pick), name = kind.label, txt = txsN(s.n);
    if (t.dataset.k !== name + txt) { t.dataset.k = name + txt; delete t.dataset.m; t.replaceChildren(el('b', '', name), ` · ${txt}`); }
    t.title = T`${kind.tip}: ${txt} en el mempool que ves, ${nf.format(s.nb)} en el bloque`;
    lbar.setAttribute('aria-valuetext', T`sin filtro`); return;
  }
  if (!band) {
    delete t.dataset.k; t.removeAttribute('title');
    // el modo de color, a la vista y a un toque: la palabra es el interruptor (lo mismo que Herramientas → Color).
    // Hasta que se sabe con cuál nace el mosaico (autoColor) no se dice ninguno: así el rótulo no cambia al llegar los datos.
    const auto = colorMode === 'auto', word = auto ? T`adaptativo` : T`absoluto`;
    const sig = colorChosen ? getLang() + word : '-';
    if (!colorChosen) { if (t.dataset.m !== sig) { t.dataset.m = sig; t.textContent = T`FEE · sat/vB`; } }
    else if (t.dataset.m !== sig) {
      const b = el('button', 'lg-m' + (auto ? ' auto' : ''), word);
      b.type = 'button'; b.setAttribute('aria-label', T`Color` + ': ' + word);
      b.title = auto ? T`El degradé se reparte entre las fees que hay ahora en el mempool` : T`Escala fija, 0,1–100 sat/vB: un color significa siempre lo mismo`;
      b.onclick = () => { setColorMode(auto ? 'abs' : 'auto'); tools?.refresh(); $('lg-t').querySelector('button')?.focus(); };
      t.dataset.m = sig; t.replaceChildren(T`FEE · sat/vB · `, b);
    }
    lbar.setAttribute('aria-valuetext', T`sin filtro`); return;
  }
  const s = scene.bandStats(band.lo, band.hi);
  const range = band.lo === 0 ? `< ${fmtRate(band.hi)}` : band.hi === Infinity ? `≥ ${fmtRate(band.lo)}` : `${fmtRate(band.lo)}–${fmtRate(band.hi)}`;
  const txt = (pickK ? kindOf(pickK).label + ' · ' : '') + T`${nf.format(s.n)} txs`;
  if (t.dataset.k !== range + txt) { t.dataset.k = range + txt; delete t.dataset.m; t.replaceChildren(el('b', 'num', range), ` sat/vB · ${txt}`); }
  t.title = T`${range} sat/vB: ${txt}, ${fmtVsize(s.vs)} en el mempool que ves`;
  lbar.setAttribute('aria-valuenow', Math.round((band.t0 + band.t1) * 50));
  lbar.setAttribute('aria-valuetext', `${range} sat/vB, ${txt}`);
}
const bandAt = ev => { const r = lbar.getBoundingClientRect(); return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); };
lbar.addEventListener('pointerdown', ev => { dragT = kbT = bandAt(ev); lbar.setPointerCapture(ev.pointerId); setBand(dragT - HALF, dragT + HALF, true); });
lbar.addEventListener('pointermove', ev => {
  const t = bandAt(ev);
  if (dragT != null) { if (Math.abs(t - dragT) > 0.03) setBand(Math.min(t, dragT), Math.max(t, dragT), true); }
  else if (!bandPinned && ev.pointerType === 'mouse') setBand(t - HALF, t + HALF);
});
const bandUp = () => { dragT = null; };
lbar.addEventListener('pointerup', bandUp); lbar.addEventListener('pointercancel', bandUp);
lbar.addEventListener('pointerleave', () => { if (!bandPinned && dragT == null) setBand(null); });
lbar.addEventListener('keydown', ev => {
  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { ev.preventDefault(); kbT = Math.max(HALF, Math.min(1 - HALF, kbT + (ev.key === 'ArrowLeft' ? -0.05 : 0.05))); setBand(kbT - HALF, kbT + HALF, true); }
  else if ((ev.key === 'Escape' || ev.key === 'Delete' || ev.key === 'Backspace') && band) { ev.stopPropagation(); setBand(null); }
});
$('lg-x').onclick = () => { setBand(null); setPick(null); lbar.focus(); };
renderBand();

// ---------- color: escala absoluta o adaptativa ----------
// Absoluta (por defecto): 0,1–100 sat/vB, siempre igual; un color significa lo mismo hoy que en
// un pico de fees. Adaptativa: el degradé entero se reparte entre lo que hay ahora en el mempool
// que ves (percentiles 3 y 97, redondeados a cifras limpias) para distinguir matices cuando el
// mercado está plano. Se recalcula cada pocos segundos, con histéresis para que no baile.
const NICE = [0.1, 0.15, 0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000];
let scaleRaf = 0, scaleAt = 0, scaleTarget = null;
function marketScale() {
  const rs = [];
  for (const e of scene.pool.values()) if (!e.dead && e.vis && e.where === 'pool' && e.rate > 0 && !e.ghost) rs.push(e.rate);
  let lo, hi;
  const r = proj[0]?.feeRange;
  if (rs.length >= (r?.length > 1 ? 300 : 40)) { rs.sort((a, b) => a - b); lo = rs[Math.floor(rs.length * 0.03)]; hi = rs[Math.floor(rs.length * 0.97)]; }
  else { if (!(r?.length > 1)) return null; lo = r[0]; hi = r[r.length - 2]; }   // aún con pocas txs a la vista: el próximo bloque estimado
  lo = Math.max(NICE[0], Math.min(lo, 250)); hi = Math.min(NICE[NICE.length - 1], Math.max(hi, lo));
  if (hi / lo < 4) { const mid = Math.sqrt(lo * hi); lo = Math.max(NICE[0], mid / 2); hi = lo * 4; }   // nunca menos de ×4 de extremo a extremo
  let a = NICE[0], b = NICE[NICE.length - 1];
  for (const n of NICE) if (n <= lo * 1.0001) a = n;
  for (let i = NICE.length - 1; i >= 0; i--) if (NICE[i] >= hi * 0.9999) b = NICE[i];
  if (scaleTarget) {                                // histéresis: un extremo solo se mueve si el mercado se aparta de verdad
    const [ca, cb] = scaleTarget, up = NICE[NICE.indexOf(ca) + 1], down = NICE[NICE.indexOf(cb) - 1];
    if (lo >= ca * 0.92 && lo < up * 1.12) a = ca;
    if (hi <= cb * 1.08 && hi > down * 0.88) b = cb;
  }
  return [a, b];
}
// Todo lo que lleva color de fee en el DOM se repinta con la escala nueva (la escena va aparte).
function applyColors() {
  legendScale(); $('legend-ticks').classList.remove('sw');
  legendPos();
  if (lastFees) { setFee('s-fast', lastFees.fastestFee); setFee('s-hour', lastFees.hourFee); }
  for (const c of cards.values()) c.drawn = null;
  renderHistory(); renderProjected(); queueSig = ''; renderQueue(); qhSig = '';
  for (const li of $('feed-list').children) if (li.dataset.r) li.style.setProperty('--c', feeCss(+li.dataset.r));
  txv.recolor();
  if (band) {
    // Mantener los valores, incluso fuera de los extremos de la escala adaptativa.
    const {lo,hi} = band;
    setBand(lo === 0 ? 0 : feePos(lo), hi === Infinity ? 1 : feePos(hi), bandPinned, {lo,hi});
  }
}
function legendPos() {
  if (markRate != null) { $('legend-mark').style.left = (feePos(markRate) * 100).toFixed(1) + '%'; markLabel(); }
  if (lastCut != null && !$('legend-cut').hidden) $('legend-cut').style.left = (feePos(lastCut) * 100).toFixed(1) + '%';
}
function scaleTo(lo, hi, instant = false) {
  scaleTarget = colorMode === 'auto' ? [lo, hi] : null;
  const [a0, b0] = scale();
  if (!scaleRaf && Math.abs(a0 - lo) < 1e-9 && Math.abs(b0 - hi) < 1e-9) return;
  cancelAnimationFrame(scaleRaf); scaleRaf = 0;
  if (instant || reduce.matches || document.hidden) { setScale(lo, hi); scene.recolor(); applyColors(); return; }
  // ~0,6 s: los colores se deslizan a su sitio; las cifras de la leyenda se apagan y vuelven con la escala nueva
  const t0 = performance.now(), la = Math.log(a0), lb = Math.log(b0), da = Math.log(lo) - la, db = Math.log(hi) - lb;
  $('legend-ticks').classList.add('sw');
  const step = now => {
    const k = Math.min(1, (now - t0) / 600), e = k * k * (3 - 2 * k);
    if (k < 1) { setScale(Math.exp(la + da * e), Math.exp(lb + db * e)); scene.recolor(); legendPos(); scaleRaf = requestAnimationFrame(step); }
    else { scaleRaf = 0; setScale(lo, hi); scene.recolor(); applyColors(); }
  };
  scaleRaf = requestAnimationFrame(step);
}
// La escala adaptativa sigue al mercado: como mucho cada 5 s y nunca en plena animación de bloque.
// Con «Absoluto» y fees bajas todo el mempool cae en un mismo tono y deja de decir nada. Si nadie ha
// elegido modo y el 70 % de la superficie cabe en una décima del degradé (un tono), el mosaico nace
// ya en «Adaptativo»: se decide con el primer mempool que llega, antes de pintarlo, sin transición y
// sin aviso (la leyenda lo dice, y esa palabra lo cambia). Una vez por visita y sin guardarlo: lo que
// se ve no cambia de color solo a media sesión.
let autoTries = 0;
function autoColor() {
  if (colorChosen || colorMode !== 'abs' || holding) return;      // también mientras el bloque se monta al cargar: es un repintado, no una animación
  const rs = [];
  let total = 0;
  for (const e of scene.pool.values()) if (!e.dead && e.vis && e.where === 'pool' && e.rate > 0 && !e.ghost) { rs.push(e); total += e.vsize || 0; }
  if (rs.length < 400 || !total) { if (rs.length && ++autoTries > 10) { colorChosen = true; renderBand(); } return; }   // un mempool casi vacío: unos segundos de margen y se queda en absoluto
  colorChosen = true;                                 // decidido, sea lo que sea
  // En vivo conviene distinguir también tarifas próximas dentro de un solo bloque.
  if (live) { setColorMode('auto', false); return; }
  rs.sort((a, b) => a.rate - b.rate);                 // por superficie (vsize), que es lo que se ve: no por número de txs
  // la ventana de una décima del degradé (un tono) que más superficie reúne
  let best = 0;
  for (let i = 0, j = 0, acc = 0; i < rs.length; i++) {
    acc += rs[i].vsize || 0;
    while (feePosAbs(rs[i].rate) - feePosAbs(rs[j].rate) > 0.1) acc -= rs[j++].vsize || 0;
    if (acc > best) best = acc;
  }
  if (best < total * 0.7) renderBand(); else setColorMode('auto', false);     // la leyenda ya dice el modo
}
function colorTick(force = false) {
  autoColor();
  if (colorMode !== 'auto' || scaleRaf) return;
  const now = performance.now();
  if (!force && (now - scaleAt < 5000 || scene.flight || holding || document.hidden)) return;
  const m = marketScale();
  if (!m) return;
  scaleAt = now;
  scaleTo(m[0], m[1], !scaleTarget && now < 10000);      // al cargar, sin transición: ya nace con su escala
}
function setColorMode(mode, byUser = true) {
  if (byUser) { colorChosen = true; store.set('lb.color', mode === 'auto' ? 'auto' : 'abs'); }   // «abs» guardado: no vuelve a adaptarse solo
  if (mode === colorMode) return;
  colorMode = mode;
  if (byUser) {
    if (mode === 'auto') params.set('color', 'auto'); else params.delete('color');
    const q = new URLSearchParams(location.search);
    if (mode === 'auto') q.set('color', 'auto'); else q.delete('color');
    try { history.replaceState(history.state, '', pageUrl(q)); } catch { /* p. ej. file:// */ }
  }
  if (mode === 'abs') scaleTo(FEE_MIN, FEE_MAX);
  else { scaleTarget = null; const m = marketScale(); if (m) { scaleAt = performance.now(); scaleTo(m[0], m[1], !byUser); } }   // el que nace adaptado, sin transición
  if (!band) renderBand();                              // el rótulo de la leyenda dice en qué modo está
}
// Paleta normal o para daltonismo: cambia el degradé entero (escena, leyenda, tarjetas, vista de tx,
// imagen para compartir). Se recuerda en este navegador; en la URL solo si ya venía en ella.
function setPal(name) {
  const same = name === pal;                            // puede venir de ?palette=: elegirla aquí también la guarda
  pal = name; setPalette(name);
  if (name === 'cb') store.set('lb.palette', 'cb'); else store.del('lb.palette');
  const q = new URLSearchParams(location.search);
  if (q.has('palette')) { if (name === 'cb') q.set('palette', 'cb'); else q.delete('palette'); try { history.replaceState(history.state, '', pageUrl(q)); } catch { /* p. ej. file:// */ } }
  if (params.has('palette')) { if (name === 'cb') params.set('palette', 'cb'); else params.delete('palette'); }
  if (!same) { paintLegend(); scene.recolor(); applyColors(); }
}

// Tema: oscuro (por defecto) o claro. La clase la pone src/theme.js antes de pintar; aquí se cambia
// y se recuerda. La escena y la imagen para compartir no cambian: siguen oscuras.
let theme = document.documentElement.classList.contains('light') ? 'light' : 'dark';
const themeMeta = () => { document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f3f0e9' : '#050505'); document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme); };
function setTheme(name) {
  theme = name === 'light' ? 'light' : 'dark';
  document.documentElement.classList.toggle('light', theme === 'light');
  if (theme === 'light') store.set('lb.theme', 'light'); else store.del('lb.theme');
  themeMeta();
}
themeMeta();

// ---------- diálogo «Servidor» (Ajustes → Servidor): principal, respaldo y tu propio mempool ----------
const cfg = $('cfg'), cfgForm = cfg.querySelector('form'), cfgUrl = $('cfg-url'), cfgBk = $('cfg-backup');
let bkTouched = false, testing = 0;
const cfgBad = bad => { $('cfg-err').hidden = !bad; cfgUrl.setAttribute('aria-invalid', String(bad)); };
function cfgSync() {
  const v = parseApi(cfgUrl.value), own = !!cfgUrl.value.trim() && v !== DEFAULT_API;
  $('cfg-main').textContent = own ? (v ? hostOf(v) : '…') : hostOf(DEFAULT_API);
  $('cfg-def').hidden = own;
  // con tu propio servidor el respaldo no se activa solo: lo decides tú
  if (!bkTouched) cfgBk.checked = own ? custom && autoBackup : (custom || backupPref !== '0');
  const same = v === PUBLIC_API;                      // mempool.space no puede respaldarse a sí mismo
  cfgBk.disabled = same; if (same) cfgBk.checked = false;
  $('cfg-res').replaceChildren(); $('cfg-diag').hidden = true; testing++;
}
// Estado de la conexión de ahora (no de lo que se escribe abajo): se refresca mientras el diálogo
// está abierto. La altura se compara con el otro servidor solo si el respaldo está activado: con
// él apagado no se pregunta a nadie más.
let peerInfo, peerAt = 0, peerOn = false, stateTimer = 0;
// «Qué ve tu servidor»: se pinta al desplegarlo y se pone al día mientras siga abierto
const nodeMod = once(() => import('./node.js'));
$('cfg-sees').addEventListener('toggle', () => { if ($('cfg-sees').open) nodeMod().then(m => { sees ||= m.createSees($('cfg-seen'), { demo }); if ($('cfg-sees').open) sees(); }, loadFail); });
const cmpBtn = el('button', 'cmp', T`Comparar`); cmpBtn.type = 'button'; cmpBtn.title = T`Pregunta la altura al respaldo (una petición a mempool.space)`;
cmpBtn.onclick = () => { peerOn = true; cfgState(); };
function cfgState() {
  if ($('cfg-sees').open) sees?.();
  if (demo) return;
  const h = src.health(), set = (id, cls, t, more, node) => {
    const d = $(id), key = `${cls}|${t}|${more}|${!!node}`;
    if (d.dataset.k === key) return;                  // sin cambios: no se rehace (un botón dentro no pierde el clic)
    d.dataset.k = key; d.className = cls; d.replaceChildren(t, more ? el('small', '', more) : '', node || ''); d.title = d.textContent;
  };
  const what = h.why === 'lento' ? T`va lento` : T`no responde`;
  if (h.state === 'ok' && h.onBackup) set('st-now', 'warn', T`Por el respaldo`, h.why === 'a mano' ? '' : `${subject().toLowerCase()} ${what}`);
  else set('st-now', { ok: 'ok', degraded: 'warn', error: 'ko' }[h.state] || '', { ok: gotData ? T`● En vivo` : T`Conectando…`, degraded: T`Conexión parcial`, error: T`Sin conexión` }[h.state] || T`Conectando…`);
  set('st-lat', h.slow || lag ? 'warn' : '', h.restMs == null ? '—' : `${nf.format(h.restMs)} ms`, h.slow || lag ? 'lento' : '');
  set('st-ws', h.ws ? '' : 'warn', h.ws ? T`✓ en vivo` : T`✗ reconectando`, h.ws && h.wsMs != null ? `${nf.format(h.wsMs)} ms` : '');
  // Con qué se compara la altura: estando en el respaldo, con el principal (el tuyo: se le pregunta
  // sin más). Con el principal en uso, al respaldo solo se le pregunta si lo pides («Comparar»);
  // con el respaldo apagado, ni eso.
  const other = h.onBackup ? T`el principal` : T`el respaldo`, ask = h.onBackup || (h.auto && peerOn);
  const p = ask ? peerInfo : null, d = p?.height != null && h.height != null ? p.height - h.height : null;
  set('st-h', d > 0 ? 'warn' : '', h.height == null ? '—' : nf.format(h.height),
    !ask ? (h.auto ? T`respaldo: sin comparar` : T`sin comparar: respaldo apagado`) : !p ? T`comparando…` : d == null ? T`${other} no contesta` : d === 0 ? T`✓ igual que ${other}` : d > 0 ? T`${d} por detrás d${other}` : T`${-d} por delante`,
    !ask && h.auto ? cmpBtn : null);
  if (ask && (performance.now() - peerAt > 30000 || !peerAt)) { peerAt = performance.now(); src.peer().then(v => { peerInfo = v; if (cfg.open) cfgState(); }); }
}
function openServers() {
  if (privateScreen()) return note(T`Vista discreta`);
  nodeMod().catch(() => {});                          // el diálogo lo usa («qué ve tu servidor», el diagnóstico): que vaya llegando
  const shown = srv().hold ? saved : base;           // el de un enlace sin confirmar no se ofrece para guardar
  cfgUrl.value = demo || !shown || shown === DEFAULT_API ? '' : shown; bkTouched = false; cfgBad(false); cfgSync();
  $('cfg-state').hidden = demo; peerInfo = undefined; peerAt = 0; peerOn = false; cfgState();
  clearInterval(stateTimer); stateTimer = setInterval(cfgState, 1000);
  $('cfg-node').open = $('cfg-sees').open = false;
  cfg.showModal(); cfgUrl.select();
}
$('settings').onclick = () => openCfg();                // ⚙ abre Ajustes; «Servidor» es su primera fila
cfgUrl.addEventListener('input', () => { cfgBad(false); cfgSync(); });
cfgBk.addEventListener('change', () => { bkTouched = true; });
$('cfg-ver').textContent = VER;
// Borrar mis datos locales (Ajustes → Datos): todo lo que esta página guarda en este navegador (claves lb.*, la base
// IndexedDB «lb», sw.js y cualquier caché). Lo primero, congelar store: desde ese clic nada vuelve a
// escribir (ni lb.last al irse, ni un sondeo de «Siguiendo» o «Direcciones» durante la espera). Si
// activaste avisos con la app cerrada, antes se borra también lo del servidor de avisos.
async function wipeLocal(res) {
  store.freeze();
  const r = push?.active ? await push.wipe(4000) : { ok: true };
  const wipe = () => wipeBrowser({ store, forgetIdb: () => forgetSwLang() });
  await wipe();
  const q = new URLSearchParams(location.search); q.delete('api');
  const go = () => wipe().finally(() => location.assign(pageUrl(q)));   // otra pasada justo antes de irse: no cuesta nada
  if (r.ok) { go(); return; }
  res.dataset.k = 'ko'; res.hidden = false;
  res.textContent = T`Borrado aquí. El servidor de avisos no respondía: este navegador ya anuló su suscripción (no te llegará nada) y lo que guardaba se borra solo en 72 h como mucho.`;
  setTimeout(go, 4000);
}
// Probar conexión: altura por REST (latencia) y WebSocket; nada interno del nodo
$('cfg-test').onclick = async () => {
  const res = $('cfg-res'), raw = cfgUrl.value.trim(), url = raw ? parseApi(raw) : DEFAULT_API, my = ++testing;
  if (!url) { cfgBad(true); cfgUrl.focus(); return; }
  res.className = ''; res.textContent = T`Probando…`; $('cfg-diag').hidden = true;
  const r = await probeServer(url);
  if (my !== testing) return;                          // cambió la URL o se cerró el diálogo mientras tanto
  res.className = r.ok && r.ws ? 'ok' : r.ok ? 'warn' : 'ko';
  res.replaceChildren(...(r.ok
    ? [el('b', '', r.ws ? '✓' : '!'), T` ${nf.format(r.ms)} ms · bloque ${nf.format(r.height)} · WebSocket ${r.ws ? '✓' : '✗'}`]
    : [el('b', '', '✗'), ' ' + r.error]));
  // causa probable y cómo arreglarlo (plegado)
  nodeMod().then(m => { if (my !== testing) return; const why = m.diagnose(r, url, location.origin); $('cfg-diag').replaceChildren(why || ''); $('cfg-diag').hidden = !why; }, () => {});
};
// clic fuera del diálogo (en el fondo): cancelar
cfg.addEventListener('click', ev => {
  const r = cfg.getBoundingClientRect();
  if (ev.target === cfg && (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)) cfg.close('cancel');
});
// Enter en el campo = Guardar (sin esto, el botón por defecto del formulario sería otro)
cfgUrl.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); cfgForm.requestSubmit(cfgForm.querySelector('[value="save"]')); } });
// Guardar una URL que no vale no cierra el diálogo: se explica qué se espera
cfgForm.addEventListener('submit', ev => {
  if (ev.submitter?.value === 'save' && cfgUrl.value.trim() && !parseApi(cfgUrl.value)) { ev.preventDefault(); cfgBad(true); cfgUrl.focus(); }
});
cfg.addEventListener('close', () => {
  const act = cfg.returnValue, v = parseApi(cfgUrl.value);
  cfg.returnValue = ''; testing++;                 // un Esc posterior no repite la última acción
  clearInterval(stateTimer);
  if (!act || act === 'cancel') return;
  const params = new URLSearchParams(location.search);       // la URL de ahora (puede llevar ?tx=)
  params.delete('api'); params.delete('demo'); params.delete('every');
  if (act === 'demo') params.set('demo', '1');
  else if (act === 'default') { store.del('lb.api'); store.del('lb.backup'); }
  else {
    const own = v && v !== DEFAULT_API ? v : null;
    if (!own) store.del('lb.api');
    else if (!store.set('lb.api', own)) params.set('api', own);    // sin almacenamiento: al menos va en la URL
    // el respaldo solo se guarda si se aparta de lo normal (propio: apagado; por defecto: encendido)
    if (cfgBk.checked === !own || own === PUBLIC_API) store.del('lb.backup'); else store.set('lb.backup', cfgBk.checked ? '1' : '0');
  }
  const to = pageUrl(params);
  // misma URL (p. ej. solo cambió lo guardado): recargar; asignarla no navegaría si lleva #ancla
  if (to === location.pathname + location.search + location.hash) location.reload(); else location.assign(to);
});

// ---------- guía ----------
const guide = $('guide');
let closeTx = null, tools = { isOpen: false, close() {}, refresh() {} }, advisor = null, alerts = null, trend = null, pulse = null, watch = null, follow = null, learn = null, shot = null, report = null, compare = null, video = null, avisos = null, awake = null, push = null;                   // se enlazan al crear la vista de tx y el menú
// Primera visita y móvil: ayuda compacta con acceso directo a la repetición.
const first = $('first'), guideOpen = () => !guide.hidden || !first.hidden;
// Móvil apaisado (style.css, último bloque, con la misma consulta): el mosaico a la izquierda y a la derecha una columna
// con la cabecera, el bloque y el pie (scene.railFn, más abajo). Como en el móvil de pie: la tarjeta de bienvenida y las
// hojas que se bajan con el dedo. No en modo pantalla.
const LAND = matchMedia('(orientation:landscape) and (max-height:520px) and (max-width:1000px)');
function showGuide(open, remember = !open, welcome = false) {
  if (open) { closeTx?.(); tools?.close(false); report?.close(); }   // la guía, una tx, el menú y el informe: nunca a la vez
  const card = open && (welcome || innerWidth < 760 || LAND.matches);
  guide.hidden = !open || card; first.hidden = !card;
  if (remember) store.set('lb.guide', '1');        // ya la has visto: no vuelve a abrirse sola
}
showGuide(!live && !kiosk && !store.get('lb.guide') && !params.has('tx'), false, true);   // nunca a la vez que una tx
$('guide-x').onclick = () => { showGuide(false); $('tools-btn').focus(); };
$('first-ok').onclick = () => showGuide(false);
$('first-replay').onclick = () => {
  showGuide(false);
  // Al cerrar la franja cambia la altura del lienzo. Dejar que se recoloque antes de repetir.
  requestAnimationFrame(() => requestAnimationFrame(startReplay));
};
$('scene').addEventListener('pointerdown', () => { if (!first.hidden && LAND.matches) showGuide(false); }, { passive: true });   // en apaisado la tarjeta flota sobre el mosaico
// Atajos de teclado: la lista entera, en Herramientas (y desde la guía). Solo donde hay teclado.
const KEYS = [
  ['/', N`Buscar una tx o un bloque`], ['Ctrl K', N`Herramientas, con filtro`], ['← →', N`Bloque anterior o siguiente`],
  ['Tab  ↑ ↓ ← →', N`Recorrer las txs`], ['↵', N`Abrir la tx señalada`], ['P', N`Pausar o volver a lo vivo`],
  ['+ − 0', N`Lupa: acercar, alejar y volver a 1×`], ['I', N`Informe del bloque`], ['K', N`Modo pantalla`], ['F', N`Pantalla completa`], ['?', N`Cómo leerlo`],
  ['↓ ↑', N`Recientes, en el buscador`], ['Esc', N`Cerrar o quitar el resaltado`],
];
const hasKeys = matchMedia('(hover:hover) and (pointer:fine)');
function keysView() {
  const dl = el('dl', 'ks');
  for (const [k, what] of KEYS) dl.append(el('dt', '', null, ...k.split('  ').map(g => el('span', '', null, ...g.split(' ').map(x => el('kbd', '', x))))), el('dd', '', tr(what)));
  return dl;
}
$('guide-keys').onclick = () => { showGuide(false); whenUi(() => { tools.open(); tools.show(T`Atajos de teclado`, keysView()); }); };
// Modo aprender (learn.js): apagado no deja nada en el DOM; lb.learn solo existe si está encendido
const seen = n => (n && n.offsetWidth > 1 ? n : null);      // un rótulo recogido a 1 px (cabecera de una fila, cadena sin título) no lleva «?»
const stDt = id => seen($(id)?.closest('.st')?.querySelector('dt'));
$('guide-learn').onclick = () => whenUi(() => { learn.set(true); showGuide(false); note(T`Modo aprender: toca un «?»`); });

// ---------- etiquetas sobre el canvas ----------
// Rótulo estrecho: se aprieta por pasos (ver style.css). Los anchos valen para la letra normal; con el
// texto del navegador ampliado se mide, y se sigue apretando mientras el título no quepa en su línea.
let lblW = 0;
function fitLabels(w = lblW) {
  lblW = w;
  const B = $('lbl-block'), h = B.querySelector('h2');
  const over = n => n.scrollWidth > n.clientWidth + 1;
  const steps = [['nA', 470], ['nB', 450], ['nC', 340], ['nD', 0]];
  for (const [c, min] of steps) B.classList.toggle(c, w < min);
  if (!B.classList.contains('side')) for (const [c] of steps) { if (!over(h)) break; B.classList.add(c); }
  fitPoolLbl();
}
function fitPoolLbl() {                            // las fichas +N/−N son lo primero que cede
  const P = $('lbl-pool'), h = P.querySelector('h2');
  P.classList.remove('nT'); if (h.scrollWidth > h.clientWidth + 1) P.classList.add('nT');
  placeFeed();
}
// Teléfono de pie: «● ENTRANDO 13,4 tx/s ▪+8» va en la fila del título, justo después de «MEMPOOL [estado]» (así el
// mosaico gana la fila entera). Si no cabe entero cede, por este orden, la última llegada (nl) y la palabra (nw); sin
// sitio ni para la cifra, no se ve (nf). Se mide de nuevo cuando cambia el título (el estado) o el reparto.
const feedOver = fd => fd.scrollWidth > fd.clientWidth + 1;
function placeFeed() {
  const fd = $('feed'), FL = scene.labels?.feed;
  if (!FL?.inline || fd.hidden) return;
  const h = $('lbl-pool').querySelector('h2'), r = document.createRange();
  r.selectNodeContents(h);
  const x = Math.ceil(r.getBoundingClientRect().right - $('scene').getBoundingClientRect().left) + 14;
  Object.assign(fd.style, { left: x + 'px', width: Math.max(0, FL.x + FL.w - x) + 'px' });
  fd.classList.remove('nl', 'nw', 'nf');
  for (const c of ['nl', 'nw', 'nf']) { if (!feedOver(fd)) break; fd.classList.add(c); }
}
scene.onLayout = L => {
  if (scene.replay) requestAnimationFrame(placeReplay);
  $('deep').hidden = true;
  requestAnimationFrame(poolLabel);
  const place = (el, r) => { el.style.left = r.x + 'px'; el.style.top = r.y + 'px'; el.style.width = r.w + 'px'; };
  place($('lbl-pool'), L.labels.pool);
  $('explore').hidden = L.vertical || L.rail || L.labels.pool.w < 435 || kiosk;
  // La novedad pertenece a la cola, sin cubrir el título del bloque que se lee.
  $('new-tip').style.left = (L.pool.x + L.pool.w / 2) + 'px';
  $('new-tip').style.top = (L.pool.y + 5) + 'px';
  place($('lbl-block'), L.labels.block);
  $('lbl-block').classList.toggle('side', !!L.labels.block.side);     // móvil: etiqueta junto al bloque
  fitLabels(L.labels.block.w);
  for (const id of ['rec', 'pz', 'snd']) $(id).style.setProperty('--bx', L.labels.block.x + 'px');       // el aviso de vídeo acaba donde empieza el rótulo del bloque
  fitBlockSub?.();
  blockData(viewing);
  // vertical ancho (tableta de pie): los paneles de la derecha (tx, Informe, Herramientas) acaban encima del cubo, no sobre él
  { const m = $('scene').closest('main'), vb = Math.round(scene.H - L.block.y + 18), vw = L.vertical && !kiosk && innerWidth / pageZoom > 760 && scene.H - vb >= 380;
    m.classList.toggle('vw', vw); if (vw) m.style.setProperty('--vb', vb + 'px'); }
  const box = (el, r) => Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  Object.assign($('thermo').style, { top: L.pool.y + 'px', height: L.pool.h + 'px' });
  box($('pool-empty'), L.pool);
  box($('blk-msg'), L.block);
  box($('ghost-pool'), L.pool); box($('ghost-block'), scene.box || L.block);
  const t = $('toast');
  t.style.left = (L.vertical ? innerWidth / pageZoom / 2 : L.pool.x + L.pool.w / 2) + 'px';
  t.style.top = L.pool.y + (L.vertical ? 6 : 10) + 'px';      // sobre el mosaico: no tapa el rótulo ni las cifras del mempool
  t.classList.toggle('mini', L.vertical && L.pool.h < 160);   // mosaico muy bajo (móvil pequeño): solo la altura
  const fd = $('feed'), FL = L.labels.feed;
  fd.hidden = !FL;                                            // vertical bajo (tableta): la fila de llegadas cede su sitio al mosaico
  fd.classList.toggle('v', L.vertical || L.rail);              // (móvil apaisado: una fila, bajo el cubo)
  fd.classList.toggle('in', !!FL?.inline);
  if (FL) Object.assign(fd.style, { left: FL.x + 'px', top: FL.y + 'px', width: FL.w + 'px' });
  placeFeed();
  const f = $('flow');
  f.classList.toggle('v', L.vertical);
  if (L.vertical) Object.assign(f.style, { left: L.block.x + L.block.w / 2 + 'px', top: L.pool.y + L.pool.h + 11 + 'px' });
  else Object.assign(f.style, { left: (L.pool.x + L.pool.w + L.block.x) / 2 + 'px', top: L.block.y + L.block.h / 2 + 'px' });
};
// Por debajo de 540 px de alto de escena (un iPhone en Safari, un SE, la app instalada en uno normal) la
// disposición vertical se aprieta para que mande el mosaico. En modo pantalla y fondo transparente, no.
const LOW_H = 540;
scene.lowH = kiosk ? 0 : LOW_H;
// Móvil apaisado (LAND): dónde queda la columna de la derecha, en px CSS del lienzo (scene.js, computeRects: rail).
// Se mide la cabecera y el pie, que la hoja de estilos pone en esa columna; los márgenes seguros, con la sonda de siempre
// (aquí fija y vigilada: al girar, los márgenes pueden llegar después que el tamaño nuevo, sin que cambie otra cosa).
const saProbe = el('div', 'sa-probe'); document.body.append(saProbe);
scene.railFn = () => {
  if (kiosk || !LAND.matches) return null;
  const hd = document.querySelector('body>header'), M = cssBox($('scene')), a = cssBox(hd), f = cssBox(document.querySelector('body>footer'));
  if (!M.width || a.left < M.left + M.width / 2) return null;            // (aún sin la columna: la hoja de estilos no ha llegado)
  const cs = getComputedStyle(hd), ps = getComputedStyle(saProbe), r = Math.round;
  return { x0: r(a.left - M.left + parseFloat(cs.paddingLeft)), x1: r(a.right - M.left - parseFloat(cs.paddingRight)), top: r(a.bottom - M.top), bot: r(M.bottom - f.top),
    l: r(parseFloat(ps.paddingLeft) || 0), b: r(parseFloat(ps.paddingBottom) || 0), lh: r($('lbl-block').offsetHeight) };
};
{ const ro = new ResizeObserver(() => scene.railCheck());
  for (const n of [document.querySelector('body>header'), document.querySelector('body>footer'), $('lbl-block')]) ro.observe(n);
  ro.observe(saProbe, { box: 'border-box' }); }
scene.computeRects();
document.querySelector('main').classList.add('ready');
// el bloque saliente se encoge hacia la primera tarjeta del historial (la cadena)
scene.historyTarget = id => {
  const c = cards.get(id)?.cv || document.querySelector('#history .blk canvas');
  if (!c) return null;
  const a = cssBox(c), b = cssBox($('scene'));
  if (!a.width) return null;
  return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
};

// ---------- conexión ----------
let errTimer, connState = 'connecting', gotData = false, lastStatus = null, lag = false, lagSaid = 0;
const onStatus = s => {
  connState = s.state; advisor?.update();
  const dot = $('dot');
  // verde solo con conexión viva Y algún dato real en pantalla; hasta entonces, a la espera
  dot.className = 'dot ' + ({ ok: gotData ? (lag ? 'lag' : 'on') : 'wait', degraded: 'warn', error: 'err' }[s.state] || 'wait') + (src.onBackup ? ' bk' : '');
  lastStatus = s;
  const txt = lag && s.state === 'ok' && gotData ? T`Conectado, pero ${src.onBackup ? T`el respaldo` : subject().toLowerCase()} responde despacio (${nf.format(src.health().restMs)} ms)` : { ok: !gotData ? T`Conectando…` : src.onBackup ? T`En vivo por el respaldo (${hostTxt()})` : T`En vivo · tick tock`, degraded: T`Conexión a medias: insistiendo…`, error: T`Sin conexión`, connecting: T`Conectando…` }[s.state];
  dot.title = s.error ? `${txt} · ${s.error}` : txt;
  dot.setAttribute('aria-label', dot.title);
  clearTimeout(errTimer);
  if (s.state === 'ok' || s.state === 'degraded') { details(false); if (s.state === 'ok' && navigator.onLine !== false) setOff(false); else if (offAt && !gotData) setOff(false); return; }
  if (s.state !== 'error') return;
  errTimer = setTimeout(() => setOff(true), 5000);
};
// Sin conexión: una sola franja (#off), haya o no datos en pantalla, con «Reintentar» (el origen reconecta
// solo; el botón lo adelanta, sin recargar: sin red la página se quedaría en blanco). Con datos no se vacía
// nada y la franja dice desde cuándo; sin ellos, «Detalles» despliega lo técnico (#banner) y el mosaico
// fantasma deja de decir «Conectando…».
let offAt = 0, offT = 0, offN = 0;
const offTick = () => {
  $('off-b').textContent = navigator.onLine === false ? T`Sin red` : T`Sin conexión`;
  $('off-t').textContent = !kLock && feesAt ? T`Tarifas · ${fmtHM(new Date(feesAt), true)}` : gotData && Date.now() - offAt >= 60000 ? `· ${ago(offAt / 1000)}` : '';
  $('off-d').hidden = gotData || kLock;
  if (gotData || kLock) details(false);
  if (kLock && !gotData && ++offN % 4 === 0) src.retryNow();      // en modo pantalla nadie va a pulsar «Reintentar»: cada minuto
};
function setOff(on) {
  if (on === !!offAt || (on && demo)) return;
  offAt = on ? Date.now() : 0; offN = 0; clearInterval(offT);
  document.body.classList.toggle('offline', on);
  $('off').hidden = !on;
  if (on) { offTick(); offT = setInterval(offTick, 15000); } else details(false);
  poolLabel();
}
addEventListener('offline', () => { if (gotData) setOff(true); if (offAt) offTick(); });
addEventListener('online', () => { if (lastStatus?.state === 'ok') setOff(false); else if (offAt) offTick(); });      // un corte breve que no llegó a tirar la conexión
// Lo técnico, a petición: a quién se ha llamado, qué contestó y las salidas (respaldo, otro servidor, la demo)
function details(on) {
  const b = $('banner');
  $('off-d').setAttribute('aria-expanded', String(on));
  if (!on) { b.hidden = true; return; }
  const acts = el('div', 'acts'), btn = (t, a) => { const x = el('button', '', t); x.type = 'button'; x.dataset.a = a; return x; };
  const demoLink = el('a', '', T`Ver la demo`); demoLink.href = '?demo=1';
  acts.append(src.backup && !src.onBackup ? btn(T`Usar ${hostOf(src.backup)}`, 'backup') : '', btn(T`Cambiar servidor`, 'cfg'), demoLink);
  const e = lastStatus?.error;
  b.replaceChildren(el('p', '', null, el('code', '', src.onBackup ? `${hostOf(src.primary)} · ${host}` : host), e ? `: ${e}.` : ''), acts);
  b.hidden = false;
}
$('off-d').onclick = () => details($('banner').hidden);
$('off-r').onclick = () => {
  const x = $('off-r');
  src.retryNow();
  x.disabled = true; x.setAttribute('aria-busy', 'true');      // el rótulo no cambia (no baila la franja): late mientras insiste
  setTimeout(() => { x.disabled = false; x.removeAttribute('aria-busy'); }, 6000);
};
src.on('status', onStatus);
// Servidor que responde pero despacio: el punto de la cabecera pasa a ámbar parpadeante (con la cifra en
// su título y en ⚙), sin esperar a que sea tan lento como para pasar al respaldo. Entra a 2 s y sale a 1,2 s
// (para que no parpadee), y solo con una medida reciente: la media se renueva con cada petición ligera.
function lagTick() {
  if (demo || document.hidden || !lastStatus) return;
  const h = src.health(), ms = h.restMs;
  const on = h.state === 'ok' && ms != null && h.restAge != null && h.restAge < 150000 && (lag ? ms >= 1200 : ms >= 2000);
  if (on === lag) return;
  lag = on; onStatus(lastStatus);
  if (cfg.open) cfgState();
  if (on && Date.now() - lagSaid > 600000) { lagSaid = Date.now(); note(T`${subject()} responde despacio (${nf.format(ms)} ms)`); }
}
setInterval(lagTick, 5000);
$('banner').addEventListener('click', ev => {
  const a = ev.target.closest('[data-a]')?.dataset.a;
  if (a === 'cfg') openServers();
  if (a === 'backup') { details(false); src.useBackup(); }
});

// Cambio de servidor en caliente (principal ↔ respaldo): la escena sigue con lo que tiene; la
// plantilla del servidor nuevo llega entera y la sustituye. Lo retenido del anterior se descarta.
src.on('server', s => {
  candidate.reset(); candidateAt = 0; latestChange = null;
  if (scene.replay?.changes) { clearChanges(); rpSync(); }
  host = hostOf(s.base);
  if (report?.isOpen && viewing?.candidate) report.render(viewing, hlPool);
  daInfo = memInfo = null; purging = false;
  held = []; hist = null; histAsk = performance.now() - 22000;   // el servidor nuevo ya manda sus cifras; si no traen la cola, se pide en 3 s
  serverLabel();
  details(false); clearTimeout(errTimer); if (!gotData) setOff(false);      // sin nada en pantalla: vuelve «Conectando…» mientras se prueba el otro
  note(!s.backup ? T`De vuelta en ${hostTxt()}` : s.why === 'a mano' ? T`Respaldo: ${hostTxt()}` : T`${subject()} ${s.why === 'lento' ? T`va lento` : T`no responde`}: usando el respaldo`);
});
// Pico de entrada (apagado por defecto, lb.spike): si lo que entra (vB/s, la cifra que ya manda el
// servidor) dobla la media de los últimos 10 minutos, una nota aquí dentro. Como mucho una cada 10
// minutos. La cuenta es inflowSpike (flags.js); ninguna petición.
let spikeOn = store.get('lb.spike') === '1', spikeAt = 0;
const spikeS = [];
function spikeFeed(v, t = Date.now()) {
  spikeS.push({ t, v });
  while (spikeS.length && t - spikeS[0].t > 600000) spikeS.shift();
  if (!spikeOn || kLock || demo || t - spikeAt < 600000) return;
  const s = inflowSpike(spikeS, t);
  if (!s) return;
  spikeAt = t;
  const msg = T`Pico de entrada: ${nf.format(Math.round(s.cur))} vB/s, ${fix(s.ratio, 1)}× la media de 10 min`;
  note(msg); ticker(T`↑ entrada ×` + fix(s.ratio, 1));
}
function spikeRow() {
  const row = el('div', 'tl-i tl-seg al-spike'), seg = el('span', 'sgc'), no = el('button', '', T`No`), si = el('button', '', T`Sí`);
  row.setAttribute('role', 'group'); row.setAttribute('aria-label', T`Pico de entrada`);
  const sync = () => { no.setAttribute('aria-pressed', String(!spikeOn)); si.setAttribute('aria-pressed', String(spikeOn)); };
  const set = on => { spikeOn = on; if (on) store.set('lb.spike', '1'); else store.del('lb.spike'); sync(); tools.refresh?.(); };
  no.type = si.type = 'button'; no.onclick = () => set(false); si.onclick = () => set(true);
  seg.append(no, si); row.append(el('span', 'tl-l', T`Pico de entrada`), seg); sync();
  return el('div', 'al-x', null, row, el('p', 'adv-n', T`Una nota aquí dentro si lo que entra (vB/s) dobla la media de los últimos 10 minutos. Como mucho, una cada 10 minutos.`));
}
debugHook('__spike', spikeFeed);
// Lento y sin respaldo automático: se dice (una vez cada tanto) y se deja a mano el remedio.
src.on('slow', () => note(T`${subject()} va lento. Puedes activar el respaldo en ⚙`));
// La vuelta al principal espera a un momento tranquilo: nunca a mitad de la animación de un bloque.
setInterval(() => { if (src.returnReady && !holding && !scene.flight && !document.hidden) src.restore(); }, 1000);

// ---------- datos en vivo ----------
let lastTxAt = 0;                                          // cuándo llegó la última tanda de txs (el diagnóstico: ¿la escena está viva?)
src.on('tx', txs => { if (txs.length) lastTxAt = Date.now(); if (paused) { if (pauseTx.length < 6000) pauseTx.push(...txs); } else txs.forEach(t => scene.addTx(t)); });
const candidate = new Candidate();
let latestChange = null;
if (demo) src.on('sample', list => { for (const t of list) if (!scene.has(t.txid)) scene.spawn(t, false, 'bulk', true, false); });
let candidateAt = 0;
src.on('projection-gap', () => { candidate.reset(); latestChange = null; });
src.on('projection', p => {
  candidate.update(p); candidateAt = Date.now();
  if (holding || paused) held.push(p); else { scene.applyProjection(p); if (!scaleTarget) colorTick(true); } });
let mem = null, hist = null, histAt = 0, histAsk = performance.now() - 22000, qhSig = '';   // hist: la cola por tramos de fee (si el servidor la da)
let feesAt = 0, feesSource = '', memAt = 0, memSource = '';
src.on('mempool', m => { memAt = Date.now(); memSource = host; if (m.hist) { hist = m.hist; histAt = performance.now(); histAsk = Math.max(histAsk, histAt); } mem = m; sampleHistory(m, inflow); $('s-count').textContent = nf.format(m.count); $('s-vsize').textContent = fmtVsize(m.vsize); poolLabel(); });
// Lo que el WebSocket trae de paso: ajuste de dificultad estimado y límites del mempool del nodo.
// Si el mínimo para entrar sube por encima del de siempre, el nodo está purgando: se dice una vez.
let daInfo = null, memInfo = null, purging = false;
src.on('da', d => { daInfo = d; pulse?.update(); });
src.on('meminfo', m => {
  memInfo = m;
  const p = m.relayFee != null && m.minFee > m.relayFee * 1.001;
  if (p !== purging) { purging = p; if (gotData) ticker(p ? T`purga: mínimo ${fmtRate(m.minFee)} sat/vB` : T`el mempool ya no purga`); }
  pulse?.update();
});
src.on('inflow', v => { if (!isFinite(v)) return; inflow = v; spikeFeed(v); $('s-inflow').textContent = nf.format(Math.round(v)); });
src.on('fees', f => {
  lastFees = f; feesAt = Date.now(); feesSource = host;
  setFee('s-fast', f.fastestFee); setFee('s-hour', f.hourFee);
  feeTrend(f.fastestFee);
  // ticker: un salto de fee de verdad (≥ 25 %), como mucho uno cada 20 s
  if (tickFee == null) tickFee = f.fastestFee;
  else if (f.fastestFee > 0 && Math.abs(f.fastestFee - tickFee) / tickFee >= 0.25 && performance.now() - tickFeeT > 20000
    && ticker(T`fee ${f.fastestFee > tickFee ? '↑' : '↓'} ${fmtRate(f.fastestFee)} sat/vB`)) { tickFee = f.fastestFee; tickFeeT = performance.now(); }
  updateTitle(); advisor?.update(); if (!kLock) alerts?.feed();
});
src.on('price', p => {
  if (!(p?.USD > 0)) return;
  const first = !usd;
  usd = p.USD;
  const sats = Math.round(1e8 / usd);
  $('st-moscow').hidden = false;
  $('s-moscow').textContent = nf.format(sats);
  $('st-moscow').title = T`«Moscow time»: 1 $ = ${nf.format(sats)} sats (precio de ${hostTxt()})`;
  if (first && viewing?.thumb && !scene.flight) blockLabel(viewing);   // añade el ≈ USD a la cabecera
  advisor?.update();
});
src.on('projected', list => { proj = Array.isArray(list) ? list : []; renderProjected(); txv.onProjected(); scene.setFeeHint(list?.[0]?.feeRange?.[0] ?? null); legendCut(list?.[0]?.feeRange?.[0] ?? null); if (!scaleTarget) colorTick(true); advisor?.update(); watch?.update(); });

// Tendencia de la fee del próximo bloque con lo que la página ya ha visto (nada de red): flecha si
// se ha movido un 10 % o más respecto a hace ~10 min y, en pantallas anchas, la última hora en una línea.
const feeHist = [];
function feeTrend(v) {
  if (!(v > 0)) return;
  const now = Date.now(), last = feeHist[feeHist.length - 1];
  if (!last || now - last.t >= 20000 || last.v !== v) feeHist.push({ t: now, v });
  while (feeHist.length && now - feeHist[0].t > 3600e3) feeHist.shift();
  const arr = $('fee-arr'), cv = $('fee-spark'), span = now - feeHist[0].t;
  // referencia: la muestra más cercana a hace 10 min (con al menos 3 min de historia)
  const ref = span >= 180e3 ? feeHist.reduce((a, p) => (Math.abs(now - p.t - 600e3) < Math.abs(now - a.t - 600e3) ? p : a)) : null;
  const d = ref ? (v - ref.v) / ref.v : 0, dir = d >= 0.1 ? 'up' : d <= -0.1 ? 'dn' : '';
  arr.hidden = !dir;
  if (dir) {
    arr.className = 'arr ' + dir; arr.textContent = dir === 'up' ? '▲' : '▼';
    arr.title = T`${dir === 'up' ? T`Subiendo` : T`Bajando`}: hace ${Math.max(1, Math.round((now - ref.t) / 60000))} min eran ${fmtRate(ref.v)} sat/vB`;
    arr.setAttribute('aria-label', arr.title);
  }
  cv.hidden = span < 240e3;
  if (cv.hidden) return;
  const k = (window.devicePixelRatio || 1) * pageZoom, W = 44, H = 14;
  if (cv.width !== Math.round(W * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k); }
  const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
  let lo = Infinity, hi = -Infinity;
  for (const p of feeHist) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }
  const pad = Math.max((hi - lo) * 0.1, hi * 0.05), y0 = lo - pad, y1 = hi + pad;
  const X = t => 1 + (t - feeHist[0].t) / span * (W - 4), Y = q => H - 1.5 - (q - y0) / (y1 - y0) * (H - 3);
  g.beginPath();
  feeHist.forEach((p, i) => { if (i) { g.lineTo(X(p.t), Y(feeHist[i - 1].v)); g.lineTo(X(p.t), Y(p.v)); } else g.moveTo(X(p.t), Y(p.v)); });   // escalones: la fee cambia a saltos
  g.lineTo(X(now), Y(v));
  const or = getComputedStyle(document.documentElement).getPropertyValue('--or').trim() || '#f7931a';
  g.strokeStyle = or; g.lineWidth = 1.2; g.lineJoin = 'round'; g.stroke();
  g.fillStyle = or; g.beginPath(); g.arc(X(now), Y(v), 1.6, 0, 7); g.fill();
}
function setFee(id, rate) {
  const el = $(id);
  el.querySelector('.chip').style.background = feeCss(rate);
  const v = el.querySelector('.v'), txt = fmtRate(rate), was = v.dataset.r;
  if (v.textContent === txt) return;
  v.textContent = txt; v.dataset.r = rate;
  if (was == null || reduce.matches) return;                // la primera cifra no «cambia»
  v.className = 'v num'; void v.offsetWidth;
  v.className = 'v num chg' + (rate < +was ? ' dn' : ''); v.onanimationend = () => { v.className = 'v num'; };
}
// ---------- ticker: el lema de la cabecera cede el sitio unos segundos al último evento ----------
const TAGLINE = $('tagline').textContent;
let slowFor = null;
let tickT, tickFee = null, tickFeeT = -1e9, tickHold = 0;
function ticker(msg, block) {
  if (block) tickHold = performance.now() + 6000;            // el bloque manda: nada lo pisa mientras se lee
  else if (performance.now() < tickHold) return false;
  const t = $('tagline');
  const put = (txt, ev) => {
    t.textContent = txt; t.classList.toggle('ev', ev);
    if (!reduce.matches) { t.classList.remove('in'); void t.offsetWidth; t.classList.add('in'); }
  };
  put(msg, true);
  clearTimeout(tickT); tickT = setTimeout(() => put(TAGLINE, false), 9000);
  return true;
}

// Ventana flotante (solo donde existe Document Picture-in-Picture): las mismas cifras, siempre encima
let pip = { sync() {}, close() {} };
const pipOptions = {
  data: () => ({
    h: chain[0]?.height, height: chain[0] ? '#' + nf.format(chain[0].height) : '#—',
    ago: chain[0]?.timestamp ? clock(chain[0].timestamp) : '',
    fee: lastFees?.fastestFee > 0 ? fmtRate(lastFees.fastestFee) : '—', chip: lastFees?.fastestFee > 0 ? feeCss(lastFees.fastestFee) : '',
    press: connState === 'error' ? T`SIN CONEXIÓN` : pressLvl ? PRESS[pressLvl][0] : '', lvl: connState === 'error' ? 0 : pressLvl,
  }),
  onChange: () => tools.refresh(),
};
addEventListener('pagehide', () => pip.close());

// Título vivo (pestañas fijadas o en segundo plano): altura y fee; con «⛏» si llegó un bloque sin que miraras.
// «★ Confirmada ·» delante si una tx que sigues se confirmó sin que miraras (y el número en el icono de la app instalada).
let unseen = false, confUnseen = 0;
function updateTitle() {
  const h = chain[0]?.height;
  document.title = `${confUnseen ? T`★ Confirmada · ` : ''}${unseen ? '⛏ ' : ''}${h ? '#' + nf.format(h) + ' · ' : ''}${lastFees ? fmtRate(lastFees.fastestFee) + ' sat/vB · ' : ''}live-blocks`;
  pip.sync();
}

// ---------- llegadas en vivo: ritmo y últimas txs ----------
// Las txs se dibujan al caer en el mempool (escalonadas, ver Scene.drip) y a la vez entran
// aquí. tx/s es una estimación: vB/s del servidor ÷ tamaño medio de las txs que vemos llegar.
// En calma cada tx tiene su fila; en ráfagas (o si llegan de golpe) se muestran sueltas solo
// las que más pagan y el resto se agrupa en una fila «+N txs» que se va actualizando.
const recentVs = [], feedQ = [];
let feedTimer = 0, grp = null;
// Cometas (scene.maybeComet): una tx real que entra pagando muchísimo o enorme cruza el mempool con
// una estela y una nota. En la demo no hay (no son txs reales); con la pantalla bloqueada, tampoco.
// Preferencias (Herramientas → Ajustes → Preferencias). Cada clave solo existe si se enciende.
// · Ahorro de energía (lb.eco): la escena a 30 fotogramas por segundo, sin la luz del corte ni cometas.
//   Se enciende solo si el navegador pide ahorrar datos (Save-Data o prefers-reduced-data).
// · Hora (lb.utc): fechas y horas en UTC en vez de en la hora local.
// · Contraste (lb.contrast): bordes y textos más marcados y cada tx con su contorno.
// · Cámara (lb.cine): al sellarse un bloque nuevo, la escena se acerca a él un momento y vuelve (cineShot).
const ecoAuto = navigator.connection?.saveData === true || matchMedia('(prefers-reduced-data: reduce)').matches;
let discrete = false, maxDetail = store.get('lb.detail') === '1' && !ecoAuto, comfy = store.get('lb.comfy') === '1';
let textSize = [125,150,200].includes(+store.get('lb.text')) ? +store.get('lb.text') : 100;
function reading() {
  document.body.classList.toggle('comfy',comfy);
  document.body.classList.toggle('large-type',textSize >= 150);
  document.documentElement.style.setProperty('--reading',String(textSize/100));
  scene.detail = maxDetail;
}
function shield(on) {
  discrete = on;
  document.body.classList.toggle('shield',on);
  $('q').value = ''; qAct.hidden = true; recShow();
  $('tools-q').value = '';
  if (on) {
    const q = new URLSearchParams(location.search);
    if (q.has('tx')) { q.delete('tx'); history.replaceState(history.state, '', pageUrl(q)); }
    quick(false);
  }
  if (txv.isOpen) txv.close();
  scene.discrete = on;
  if (on) { scene.threads.length = 0; scene.journey = null; }
  serverLabel();
  scene.dirty = true;
  if (on) note(T`Vista discreta. Las alertas externas conservan sus propios ajustes.`);
}
reading();
let eco = ecoAuto || store.get('lb.eco') === '1', hc = store.get('lb.contrast') === '1', cine = store.get('lb.cine') === '1';
setUtc(store.get('lb.utc') === '1');
const applyPrefs = () => { scene.eco = eco; scene.setOutline(hc); document.documentElement.classList.toggle('hc', hc); };
function quality(mode) {
  maxDetail = !ecoAuto && mode === 'detail';
  if (maxDetail) store.set('lb.detail','1'); else store.del('lb.detail');
  reading(); setEco(mode === 'eco');
}
function setEco(on) { if (!on && ecoAuto) { note(T`Tu navegador pide ahorrar datos: se queda encendido.`); return; } eco = !!on; if (eco) store.set('lb.eco', '1'); else store.del('lb.eco'); applyPrefs(); syncComets(); }
function setHc(on) { hc = !!on; if (hc) store.set('lb.contrast', '1'); else store.del('lb.contrast'); applyPrefs(); }
function setCine(on) { cine = !!on; if (cine) store.set('lb.cine', '1'); else store.del('lb.cine'); if (!cine) cineStop(); }
// La cámara usa la lupa (scene.setZoom, sin minimapa): se acerca al bloque recién sellado, espera y
// vuelve. No actúa con «reducir movimiento», con la pantalla bloqueada o en modo pantalla, con la
// escena en pausa, ni si hay una lupa, una repetición, una tx o el informe abiertos. Cualquier gesto la corta.
let cineRun = null;
function cineStop() { if (!cineRun) return; cineRun = null; if (scene.zoom?.quiet) scene.setZoom(null); }
function cineShot() {
  if (live || !cine || cineRun || reduce.matches || kLock || kiosk || paused || document.hidden || scene.zoom || rp || txv.isOpen || report?.isOpen || tools.isOpen || pinned) return;
  const run = cineRun = { t0: performance.now() }, IN = 1100, HOLD = 1500, OUT = 1000, Z = 0.6;
  const ease = k => k * k * (3 - 2 * k);
  const tick = now => {
    if (cineRun !== run) return;
    const t = now - run.t0, k = t < IN ? ease(t / IN) : t < IN + HOLD ? 1 : 1 - ease(Math.min(1, (t - IN - HOLD) / OUT));
    if (t >= IN + HOLD + OUT || (run.set && !scene.zoom?.quiet) || scene.flight) { cineStop(); return; }      // acabó, o alguien quitó la lupa, o llega otro bloque
    const B = scene.blockRect;
    scene.zoom = null;                              // (cada fotograma se fija el aumento entero, siempre desde el centro)
    scene.setZoom('block', 1 + Z * k, B.x + B.w / 2, B.y + B.h * 0.3, true);
    run.set = !!scene.zoom;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function setZone(on) {
  setUtc(on); if (on) store.set('lb.utc', '1'); else store.del('lb.utc');
  renderHistory(); kTick();
  document.querySelectorAll('.ago[data-ts]').forEach(n => { if (n.title) n.title = fmtDate(+n.dataset.ts); });
}
// «Instalar app» (Ajustes → App, y el filtro del menú): con el diálogo del navegador si lo ofrece (beforeinstallprompt);
// en iPhone y iPad, una línea que dice dónde está (allí solo se puede a mano). Ya instalada, no sale.
let installEv = null;
const installNow = () => (kLock ? null : installWay({ standalone: standalone(), ios, prompt: !!installEv }));
const IOS_ADD = N`Compartir → Añadir a pantalla de inicio`;
addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installEv = ev; tools?.refresh(); });
addEventListener('appinstalled', () => { installEv = null; tools?.refresh(); });
async function installApp() {
  const ev = installEv;
  if (!ev || kLock) return;
  installEv = null;
  try { await ev.prompt(); } catch { /* el navegador ya no lo ofrece */ }
  tools?.refresh();
}
// ---------- Ajustes: una sola pantalla ----------
// ⚙ y «Ajustes» en Herramientas abren lo mismo: servidor y apariencia, sonido, avisos, escena, datos, carteras
// y la app. Cada ajuste vive solo aquí (el filtro del menú lo encuentra por su nombre y lo cambia allí mismo).
function cfgView() {
  const box = el('div', 'cf'), secs = {};
  const sec = (id, title, ...kids) => { const s = el('section', 'cf-s', null, el('h3', '', title), ...kids); s.dataset.s = id; s.tabIndex = -1; secs[id] = s; return s; };
  const act = (text, run, title) => { const b = el('button', 'fw-a', text); b.type = 'button'; if (title) b.title = title; b.onclick = run; return b; };
  const gen = el('div'), esc = el('div'), srvN = el('small'), srvB = el('button', 'tl-i sub', null, el('span', 'tl-l', T`Servidor`), srvN);
  srvB.type = 'button'; srvB.onclick = () => { tools.close(false); openServers(); };
  const rows = (host, items, tag) => host.replaceChildren(...items.filter(Boolean).map((it, n) => {
    const row = el('div', 'tl-i tl-seg'), seg = el('span', 'sgc');
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', it.label);
    it.options.forEach((o, k) => { const b = el('button', '', o.label); b.type = 'button'; b.setAttribute('aria-pressed', String(!!o.on)); b.dataset.k = `${tag}${n}-${k}`; if (o.lang) b.lang = o.lang; if (o.title) b.title = o.title;
      b.onclick = async () => { await o.run(); draw(); box.querySelector(`[data-k="${b.dataset.k}"]`)?.focus(); }; seg.append(b); });
    row.append(el('span', 'tl-l', it.label), seg);
    return row;
  }));
  const draw = () => {
    const [lang, ecoIt, hora, hcIt, cam] = prefItems();
    rows(gen, [lang, ...lookItems(), hcIt, hora], 'g');
    rows(esc, [...sceneItems(), cam, ecoIt], 'e');
    srvN.textContent = demo ? 'demo' : src.onBackup ? T`respaldo · ${hostTxt()}` : hostTxt();
    srvB.classList.toggle('bk', !demo && src.onBackup);
  };
  draw();
  // Datos: la copia de seguridad y borrarlo todo (este último, con un segundo toque)
  const bk = el('div', 'tl-i tl-seg', null, el('span', 'tl-l', T`Copia de seguridad`), el('span', 'sgc', null,
    act(T`Guardar`, backupSave, T`Un archivo local con tus ajustes y las txs que sigues (sin la dirección de tu servidor ni tus búsquedas recientes)`),
    act(T`Restaurar…`, backupLoad, T`Elige un archivo de copia de live-blocks`)));
  for (const b of bk.querySelectorAll('button')) b.className = '';
  bk.setAttribute('role', 'group'); bk.setAttribute('aria-label', T`Copia de seguridad`);
  const saveKo = () => { const p = el('p', 'av-r', tr(SAVE_KO)); p.dataset.k = 'ko'; return p; };
  const wipeR = el('p', 'av-r'), wipeB = act(T`Borrar mis datos locales`, () => {
    if (!arm) { wipeB.textContent = T`¿Seguro? Borrar todo`; wipeB.classList.add('warn'); arm = setTimeout(() => { arm = 0; wipeB.textContent = T`Borrar mis datos locales`; wipeB.classList.remove('warn'); }, 3000); return; }
    clearTimeout(arm); wipeB.disabled = true; wipeLocal(wipeR);
  }, T`Todo lo que esta página guarda en este navegador y, si lo activaste, lo del servidor de avisos`);
  let arm = 0;
  wipeR.setAttribute('role', 'status'); wipeR.hidden = true;
  // la app: ayuda, recargar (la PWA de iPhone no tiene gesto de recarga), diagnóstico e instalar si el navegador lo ofrece
  const way = installNow();
  const inst = way === 'prompt' ? act(T`Instalar app`, async () => { await installApp(); inst.remove(); }, T`Añade live-blocks a tu equipo como una app (lo gestiona tu navegador)`)
    : way === 'ios' ? el('p', 'cf-inst', null, el('b', '', T`Instalar app`), M.icons.icon('share', 18), el('span', '', tr(IOS_ADD))) : null;
  const own = push?.can && !demo ? M.avisos.relayPref(push) : null;          // «Tu propio servidor de avisos» (se construye una vez: lo escrito no se pierde)
  box.append(...[
    sec('gen', T`General`, srvB, gen),
    sound.supported && sec('snd', T`Sonido`, avisos.soundSection()),
    !demo && sec('av', T`Avisos`, avisos.section(own)),
    sec('esc', T`Escena`, esc),
    sec('dat', T`Datos`, !demo && bk, el('div', 'fw-acts', null, wipeB), wipeR, store.unsaved > 0 && saveKo()),
    addrs && sec('xp', T`Carteras`, addrs.flagView()),
    sec('app', T`App`, el('div', 'fw-acts', null, act(T`Cómo leerlo`, () => showGuide(true)), act(T`Recargar la app`, () => location.reload()),
      act(T`Copiar diagnóstico`, copyDiag, T`Versión, servidor, pantalla y opciones, sin datos personales: para pedir ayuda`), way === 'prompt' && inst), way === 'ios' && inst, el('p', 'pf-n', VER)),
  ].filter(Boolean));
  // a una sección: arriba del panel y con el foco en su primer mando
  const go = id => requestAnimationFrame(() => { const s = secs[id]; if (!s?.isConnected) return; s.scrollIntoView({ block: 'start' }); (s.querySelector('button:not(:disabled)') || s).focus({ preventScroll: true }); });
  return { box, go };
}
function openCfg(to) {
  if (kLock) return;
  whenUi(() => {
    if (!tools.isOpen) tools.open();
    const v = cfgView();
    tools.show(T`Ajustes`, v.box);
    if (to) v.go(to);
  });
}
// Idioma: el del navegador salvo que se elija otro aquí (lb.lang); el cambio no recarga la página.
async function setLanguage(l) {
  if (l === getLang()) return;
  if (await setLang(l) !== l) { note(T`No se pudo cargar el idioma.`); return; }
  if (l === autoLang()) store.del('lb.lang'); else store.set('lb.lang', l);
  syncSwLang(store.get('lb.lang')).catch(() => {});      // el idioma de los push de sw.js (solo en este navegador)
  if (params.has('lang')) { params.delete('lang'); const q = new URLSearchParams(location.search); q.delete('lang'); history.replaceState(history.state, '', pageUrl(q)); }
}
const prefItems = () => [
  { label: T`Idioma`, options: [
    { label: 'Español', lang: 'es', on: getLang() === 'es', run: () => setLanguage('es') },
    { label: 'English', lang: 'en', on: getLang() === 'en', run: () => setLanguage('en') },
    { label: 'Português', lang: 'pt', on: getLang() === 'pt', run: () => setLanguage('pt') },
    { label: 'Français', lang: 'fr', on: getLang() === 'fr', run: () => setLanguage('fr') }] },
  { label: T`Ahorro de energía`, options: [
    { label: T`Auto`, on: !eco && !maxDetail, run: () => quality('auto') },
    { label: T`Detalle`, on: maxDetail, run: () => quality('detail') },
    { label: T`Sí`, on: eco, run: () => quality('eco'), title: T`30 fotogramas por segundo, sin la luz del corte ni cometas` + (ecoAuto ? T`. Encendido porque tu navegador pide ahorrar datos` : '') }] },
  { label: T`Hora`, options: [
    { label: T`Local`, on: !isUtc(), run: () => setZone(false) },
    { label: 'UTC', on: isUtc(), run: () => setZone(true), title: T`Las imágenes para compartir van siempre en UTC` }] },
  { label: T`Contraste`, options: [
    { label: T`Normal`, on: !hc, run: () => setHc(false) },
    { label: T`Alto`, on: hc, run: () => setHc(true), title: T`Bordes más marcados y cada tx con su contorno` }] },
  { label: T`Cámara`, options: [
    { label: T`Quieta`, on: !cine, run: () => setCine(false) },
    { label: T`Se acerca`, on: cine, run: () => setCine(true), title: T`Con cada bloque nuevo, la escena se acerca un momento. No con «reducir movimiento» ni en modo pantalla` }] },
];
const lookItems = () => [
  { label: T`Vista discreta`, options: [false,true].map(on => ({ label:on ? T`Sí` : T`No`, on:discrete===on, run:()=>shield(on) })) },
  { label: T`Densidad`, options: [false,true].map(on => ({label:on ? T`Cómoda` : T`Compacta`, on:comfy===on, run:()=>{
    comfy=on; if (comfy) store.set('lb.comfy','1'); else store.del('lb.comfy'); reading(); queueFit();
  }})) },
  { label: T`Texto`, options: [100,125,150,200].map(n=>({label:n+'%', on:textSize===n, run:()=>{
    textSize=n; if (n===100) store.del('lb.text'); else store.set('lb.text',String(n)); reading();
  }})) },
  { label: T`Tema`, kw: T`modo noche apariencia`, options: [
    { label: T`Oscuro`, on: theme === 'dark', run: () => setTheme('dark') },
    { label: T`Claro`, on: theme === 'light', run: () => setTheme('light'), title: T`Interfaz clara; la escena sigue oscura, que es donde se leen los colores de fee` }] },
  { label: T`Color`, options: [
    { label: T`Absoluto`, on: colorMode === 'abs', run: () => setColorMode('abs'), title: T`Escala fija, 0,1–100 sat/vB: un color significa siempre lo mismo` },
    { label: T`Adaptativo`, on: colorMode === 'auto', run: () => setColorMode('auto'), title: T`El degradé se reparte entre las fees que hay ahora en el mempool` }] },
  { label: T`Paleta`, options: [
    { label: T`Normal`, on: pal === 'std', run: () => setPal('std'), title: T`Índigo → magenta → naranja → amarillo` },
    { label: T`Daltonismo`, on: pal === 'cb', run: () => setPal('cb'), title: T`Azul → verde → amarillo: se distingue por claridad, sin depender del rojo y el verde` }] },
];
const sceneItems = () => [
  { label: T`Hitos`, options: [
    { label: T`No`, on: !hitos, run: () => setHitos(false) },
    { label: T`Sí`, on: hitos, run: () => setHitos(true), title: T`Una marca en la tira y una nota cuando un bloque tiene algo especial: altura redonda, ajuste de dificultad, halving o récord entre los recientes` }] },
  !demo && { label: T`Cometas`, options: [
    { label: T`No`, on: !comets, run: () => setComets(false) },
    { label: T`Sí`, on: comets, run: () => setComets(true), title: T`Una estela breve cuando entra una tx que paga 20 veces la mediana del próximo bloque o pesa 100 kvB o más. Como mucho una por minuto` }] },
];
let comets = store.get('lb.comets') !== '0';
const syncComets = () => { scene.comets = comets && !demo && !kLock && !eco; };
function setComets(on) { comets = !!on; if (comets) store.del('lb.comets'); else store.set('lb.comets', '0'); syncComets(); }
syncComets(); applyPrefs();
scene.onComet = (e, why, med) => {
  if (kLock || document.hidden) return;
  sound?.play('comet');
  note(why === 'rich' ? T`✦ Entra a ${fmtRate(e.rate)} sat/vB: ×${nf.format(Math.round(e.rate / med))} la mediana del próximo bloque` : T`✦ Entra una tx de ${fmtSize(e.vsize)}`);
};
scene.onArrive = (e, k, quiet) => {
  recentVs.push(e.vsize || 0); if (recentVs.length > 300) recentVs.shift();
  feedQ.push({ e, k, quiet });
  if (!feedTimer) feedTimer = setTimeout(flushFeed, 220);
};
function feedRow(e, k) {
  const li = document.createElement('li');
  li.className = 'in' + (k > 0.8 ? ' hot' : '');
  li.style.setProperty('--c', e.col); li.dataset.r = e.rate;
  li.append(el('i'), el('b', '', fmtRate(e.rate)), el('span', 'v', e.value != null ? fmtBTC(e.value) : ''));
  li.title = `${fmtRate(e.rate)} sat/vB · ${fmtSize(e.vsize)}${k > 0.8 ? T` · con prisa` : ''}`;
  return li;
}
function flushFeed() {
  feedTimer = 0;
  const q = feedQ.splice(0), list = $('feed-list');
  if (!q.length) return;
  const now = performance.now();
  // a ritmo normal, una fila por tx; si llegan más de 2 por tanda (~4 tandas/s), fila suelta
  // solo para la que más paga (si entró con fanfarria) y el resto a la fila de grupo
  let solo = q;
  if (q.length > 2) { const top = q.filter(x => !x.quiet).sort((a, b) => b.e.rate - a.e.rate)[0]; solo = top ? [top] : []; }
  const rest = q.filter(x => !solo.includes(x));
  const live = grp && grp.li.isConnected && now - grp.t < 2500;
  if (rest.length) {
    if (!live) {
      grp = { li: document.createElement('li'), n: 0, vs: 0, lo: Infinity, hi: 0, t: now };
      grp.li.className = 'grp in';
      list.prepend(grp.li);
    }
    for (const { e } of rest) { grp.n++; grp.vs += e.vsize || 0; grp.lo = Math.min(grp.lo, e.rate); grp.hi = Math.max(grp.hi, e.rate); }
    grp.t = now;
    const lo = fmtRate(grp.lo), hi = fmtRate(grp.hi);
    grp.li.style.setProperty('--g', `linear-gradient(90deg,${feeCss(grp.lo)},${feeCss(grp.hi)})`);
    grp.li.style.setProperty('--c', feeCss(grp.hi));
    grp.li.replaceChildren(el('i'), el('b', '', '+' + nf.format(grp.n)), el('span', 'v', `${lo === hi ? lo : lo + '–' + hi} sat/vB`));
    grp.li.title = T`Ráfaga: ${nf.format(grp.n)} txs, ${fmtSize(grp.vs)}, de ${lo} a ${hi} sat/vB`;
    if (!reduce.matches && live) { grp.li.classList.remove('bump'); void grp.li.offsetWidth; grp.li.classList.add('bump'); }
  }
  // durante una ráfaga la fila de grupo se queda arriba y las sueltas entran debajo
  const anchor = grp && grp.li.isConnected && now - grp.t < 2500 && list.firstElementChild === grp.li ? grp.li : null;
  for (const { e, k } of solo.sort((a, b) => a.e.rate - b.e.rate)) { const li = feedRow(e, k); if (anchor) anchor.after(li); else list.prepend(li); }
  while (list.children.length > 5) list.lastChild.remove();
  { const fd = $('feed'); if (fd.classList.contains('in') && !fd.classList.contains('nl') && feedOver(fd)) placeFeed(); }      // la última llegada ya no cabe en la fila del título
  const top = q.reduce((a, b) => (b.e.rate > a.e.rate ? b : a));
  const dot = $('feed-dot');
  dot.style.setProperty('--c', top.e.col);
  if (!reduce.matches) { dot.classList.remove('hit'); void dot.offsetWidth; dot.classList.add('hit'); }
}
function feedRate() {
  const box = $('feed-rate');
  const avg = recentVs.length >= 5 ? recentVs.reduce((a, b) => a + b, 0) / recentVs.length : 0;
  if (inflow != null && avg) {
    setKids(box, [el('em', '', fix(inflow / avg, 1)), T` tx/s`]);
    box.title = T`${nf.format(Math.round(inflow))} vB/s según ${hostTxt()}; tx/s estimado con el tamaño medio (${nf.format(Math.round(avg))} vB) de las txs que ves llegar. La lista es una muestra.`;
  } else {
    setKids(box, [el('em', '', '+' + nf.format(scene.arrivalsPerMin())), '/min']);
    box.title = T`Txs que has visto llegar en el último minuto (una muestra).`;
  }
  placeFeed();
}

// Resumen de los cambios de la plantilla del próximo bloque. mempool.space la recalcula cada
// ~1-2 s, así que los cambios se acumulan por ventanas: el resumen aparece (~3 s, sumando y
// botando con cada actualización), se desvanece y vuelve con lo acumulado mientras tanto.
const tplAcc = { in: 0, out: 0, gone: 0 };
let tplOn = false, tplRest = false;
scene.onTemplate = d => {
  latestChange = d;
  tplAcc.in += d.in; tplAcc.out += d.out; tplAcc.gone += d.gone;
  if (tplOn) renderTpl();
  else if (!tplRest) showTpl();
};
function renderTpl() {
  const box = $('tpl'), d = tplAcc;
  const chip = (n, cls, sign, title) => n ? Object.assign(el('b', cls, sign + nf.format(n)), { title }) : null;
  box.replaceChildren(
    Object.assign(el('span', 'k', '↻'), { title: T`La plantilla del próximo bloque cambia${demo ? ' (simulado)' : ''}` }),
    ...[chip(d.in, 'in', '+', T`Entran en el próximo bloque estimado`),
      chip(d.out, 'out', '−', T`Vuelven a la cola: otras pagan más`),
      chip(d.gone, 'gone', '✕', T`Fuera del mempool: minadas, sustituidas (RBF) o en conflicto`)].filter(Boolean));
  fitPoolLbl();
  if (!reduce.matches) { box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump'); }
}
function showTpl() {
  tplOn = true; renderTpl(); $('tpl').classList.add('show');
  setTimeout(() => {
    tplOn = false; tplRest = true; $('tpl').classList.remove('show');
    tplAcc.in = tplAcc.out = tplAcc.gone = 0;
    setTimeout(() => { tplRest = false; if (tplAcc.in || tplAcc.out || tplAcc.gone) showTpl(); }, 1600);
  }, 3200);
}

// ---------- bloques ----------
function mergeHistory(list) {
  for (const b of list) {
    const i = chain.findIndex(h => h.height === b.height);
    if (i < 0) chain.push(b);
    else if (chain[i].id !== b.id) chain[i] = b;
    else Object.assign(chain[i], b);   // mismo objeto: conserva miniatura y txs aunque se esté descargando
  }
  chain.sort((a, b) => b.height - a.height);
  chain.length = Math.min(chain.length, 15);
}

// ---------- arranque: mosaico fantasma y últimas cifras conocidas ----------
// Mientras no hay datos, el sitio del mempool y el del bloque enseñan un mosaico fantasma y a quién
// se espera. El nombre de un servidor propio no se escribe en pantalla (una captura no lo delata).
const connName = () => (demo ? T`la demo` : kLock ? T`el servidor` : srv().def || srv().pub ? hostOf(base) : T`el servidor`);
function ghosts() {
  for (const [id, on] of [['ghost-pool', !scene.pool.size], ['ghost-block', !scene.block.ents.length && !scene.flight]]) {
    const g = $(id);
    if (on || g.hidden || g.classList.contains('off')) continue;
    g.classList.add('off'); setTimeout(() => { g.hidden = true; }, 500);      // se va con un fundido y deja de animarse
  }
}
// lb.last: las cifras de la última visita a ESTE servidor (altura, últimos bloques, fees, cola). Se
// pintan al instante, atenuadas y con su antigüedad, y el primer dato real las sustituye. Caducan a
// las 6 h; al leerlas se sanean como si vinieran de la red. Nunca txs ni nada que identifique.
const LAST_KEY = 'lb.last', LAST_AGE = 6 * 3600e3, FEE_KEYS = ['fastestFee', 'halfHourFee', 'hourFee', 'economyFee', 'minimumFee'];
const blockLite = b => ({ id: b.id, height: b.height, timestamp: b.timestamp, tx_count: b.tx_count, weight: b.weight, size: b.size,
  extras: b.extras ? { medianFee: b.extras.medianFee, totalFees: b.extras.totalFees, reward: b.extras.reward, feeRange: Array.isArray(b.extras.feeRange) ? b.extras.feeRange.slice(0, 16) : undefined, pool: b.extras.pool?.name != null ? { name: b.extras.pool.name } : undefined } : undefined });
const fin = (v, max = 1e12) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
let stale = 0;                                             // ms de la captura que se está enseñando (0 = datos reales)
let savedTip = null;                                       // el último bloque de la captura guardada
function saveLast(ev) {
  if (demo || srv().hold || stale || !chain.length || connState !== 'ok' || !mem) return;
  // con la pestaña oculta, el turno de cada 20 s solo escribe si ha llegado un bloque (al ocultarla y al cerrarla, siempre)
  if (!ev && document.hidden && savedTip === chain[0].id) return;
  savedTip = chain[0].id;
  store.set(LAST_KEY, JSON.stringify({ v: 1, t: Date.now(), api: base, chain: chain.slice(0, 8).map(blockLite),
    fees: lastFees, mem: { count: mem.count, vsize: mem.vsize }, proj: proj.slice(0, 8) }));
}
function loadLast() {
  if (demo) return;
  let d = null;
  try { d = JSON.parse(store.get(LAST_KEY) || 'null'); } catch { d = null; }
  const age = d && typeof d === 'object' ? Date.now() - d.t : NaN;
  if (!d || d.v !== 1 || d.api !== base || !(age >= 0 && age < LAST_AGE)) { if (d != null || store.get(LAST_KEY)) store.del(LAST_KEY); return; }
  const blocks = (Array.isArray(d.chain) ? d.chain.slice(0, 8) : []).map(b => normBlock(b && typeof b === 'object' ? blockLite(b) : null)).filter(Boolean)
    .filter(b => b.height < 1e8 && b.timestamp > 1e9 && b.timestamp * 1000 <= d.t + 7200e3);
  if (!blocks.length) return;
  stale = d.t;
  document.body.classList.add('stale');
  blocks.forEach(b => { b.stale = true; });
  mergeHistory(blocks); renderHistory(); updateHeight(false);
  const count = fin(d.mem?.count, 1e8), vsize = fin(d.mem?.vsize);
  if (count != null && vsize != null) { $('s-count').textContent = nf.format(Math.round(count)); $('s-vsize').textContent = fmtVsize(vsize); }
  const f = d.fees && typeof d.fees === 'object' ? Object.fromEntries(FEE_KEYS.map(k => [k, fin(d.fees[k], 1e6)]).filter(([, v]) => v != null)) : {};
  if (f.fastestFee != null) setFee('s-fast', f.fastestFee);
  if (f.hourFee != null) setFee('s-hour', f.hourFee);
  const p = normProjected(d.proj);
  if (p?.length) { proj = p.slice(0, 8); renderProjected(); }
}
// llega el primer dato real: fuera la captura
function fresh() {
  if (!gotData) { gotData = true; if (lastStatus) onStatus(lastStatus); }
  if (!stale) return;
  stale = 0;
  document.body.classList.remove('stale');
  for (let i = chain.length - 1; i >= 0; i--) if (chain[i].stale) chain.splice(i, 1);
}
setInterval(() => saveLast(), 20000);
addEventListener('pagehide', saveLast);
document.addEventListener('visibilitychange', ev => { if (document.hidden) saveLast(ev); });

let askedBlock = /^(\d{1,8}|[0-9a-f]{64})$/.test(params.get('block') || '') ? params.get('block') : null;
let askedVs = /^\d{1,8}$/.test(params.get('vs') || '') ? +params.get('vs') : null;
// REST entrega primero la lista ya actualizada y luego el evento de bloque.
// Guardar la punta observada por separado distingue una lectura histórica de ese desfase.
let observedTip = null;
src.on('blocks', list => {
  fresh();
  mergeHistory(list);
  observedTip ??= chain[0];
  watch?.onBlocks?.(list);
  renderHistory();
  if (!viewing && chain.length) {
    showBlock(chain[0], { first: true });
    // enlace con estado (?block=altura|hash): se abre ese bloque; si no existe, se queda el último
    // …y con ?vs=altura, además, el comparador con ese otro bloque (sin pedirlo: si no está, se ofrece)
    const vs = askedVs; askedVs = null;
    const openVs = () => { if (vs != null && !kLock && viewing && vs !== viewing.height && vs <= chain[0].height) startCompare(vs); else blockUrl(viewing); };
    if (askedBlock) { const q = askedBlock; askedBlock = null; openBlock(q).then(ok => { if (!ok) blockUrl(chain[0]); openVs(); }); } else if (vs != null) openVs();
  }
  updateHeight(false);
});

// Abre un bloque por altura o por hash (buscador y ?block=). Devuelve si lo ha encontrado.
async function openBlock(q) {
  const byH = /^\d{1,8}$/.test(q), has = chain.find(b => (byH ? b.height === +q : b.id === q));
  if (has) { if (has.id !== viewing?.id) showBlock(has); return true; }
  if (demo || (byH && chain[0] && +q > chain[0].height)) return false;
  const hash = byH ? await src.fetchBlockHash(+q) : q;
  const meta = hash && await src.fetchBlockMeta(hash);
  if (!meta) return false;
  showBlock(meta);
  return true;
}
// La URL refleja el bloque que se mira (?block=altura) solo si no es el último; siempre limpia.
function blockUrl(meta) {
  const q = new URLSearchParams(location.search);
  if (!meta || meta.id === chain[0]?.id) q.delete('block'); else q.set('block', meta.height);
  if (compare?.h != null && meta) q.set('vs', compare.h); else q.delete('vs');
  const to = pageUrl(q);
  if (to !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', to);
}

const bootUntil = performance.now() + 9000;
src.on('block', b => {
  if (video?.armed) recordArrival(b);
  const previous = observedTip || chain[0];
  observedTip = b;
  const snap = candidate.take(candidateAt, host);
  if (snap && !b.reorg && previous?.height + 1 === b.height && Date.now() - snap.at < 120000) b.candidate = snap;
  // En pausa o con la pestaña oculta el último aviso sigue pendiente de pintar.
  const history = viewing && !lateBlock && viewing.id !== previous?.id && viewing.id !== b.id;
  fresh();
  watch?.onBlock(b); txv.onBlock(); addrs?.onBlock();
  if (histAsk < performance.now()) histAsk = Math.min(histAsk, performance.now() - 19000);   // la cola cambia con el bloque: se vuelve a pedir en unos segundos
  // al arrancar, la lista REST puede venir un bloque por detrás del WebSocket: no es un
  // bloque "recién minado" para quien acaba de abrir la página, así que sin fanfarria
  if (!viewing || (performance.now() < bootUntil && !scene.projMode && !history && !rp && !report?.isOpen && !scene.zoom)) {
    if (b.reorg) for (let i = chain.length - 1; i >= 0; i--) if (chain[i].height >= b.height) chain.splice(i, 1);
    mergeHistory([b]); renderHistory(); updateHeight(false);
    showBlock(chain.find(h => h.id === b.id) || b, { first: true });
    return;
  }
  if (b.reorg) for (let i = chain.length - 1; i >= 0; i--) if (chain[i].height >= b.height) chain.splice(i, 1);
  mergeHistory([b]);
  b = chain.find(h => h.id === b.id) || b;
  renderHistory();
  if (shouldHold({ kiosk, history, report: report?.isOpen || backReport, replay: rp, expanded: scene.expanded,
    detail: txv.isOpen && scene.blockIds.has(txv.txid), blockZoom: scene.zoom?.which === 'block' && !scene.zoom.quiet })) {
    lateBlock = null;   // se eligió leer el bloque actual aunque hubiese una llegada aplazada
    updateHeight(false); blockUrl(viewing);
    $('new-tip').textContent = T`Nuevo bloque · Ver #${nf.format(b.height)}`;
    $('new-tip').hidden = false;
    $('back').hidden = false; $('blk-prev').disabled = false;
    $('seal').textContent = T`HISTÓRICO`; $('seal').classList.add('old');
    if (!document.hidden && !paused) {
      // Retirar las confirmadas sin cambiar el bloque que se está estudiando.
      Promise.resolve(summary(b)).then(txs => {
        if (!txs?.length || viewing?.id === b.id) return;
        stash(b, txs);
        for (const t of txs) { const e = scene.pool.get(t.txid); if (e) scene.kill(e); }
        scene.poolDirty = true;
      }).catch(() => {});
    }
    return;
  }
  // Con la pestaña oculta solo se prepara el primer bloque que llega (su animación espera a que
  // vuelvas); los siguientes no se descargan (~1 MB cada uno): al volver se muestra el último.
  if (paused) { lateBlock = b; missHito(b); pauseCut = held.length; pauseN++; updateHeight(false); pauseUI(); return; }   // en pausa: espera a que vuelvas a lo vivo
  if (document.hidden) {
    missHito(b);
    if (awayBlock) { lateBlock = b; unseen = true; updateHeight(false); return; }
    awayBlock = true;
  }
  arrive(b);
});
let awayBlock = false, lateBlock = null;
// Hitos (hitos.js): marca en la tira, línea en el informe y, al llegar el bloque, una nota. Se
// apagan en Herramientas; con la pantalla bloqueada no salen.
let hitos = store.get('lb.hitos') !== '0', hitoT = 0;
const hitosOf = m => (hitos && !kLock && m ? milestones(m, chain) : []);
function setHitos(on) { hitos = !!on; if (hitos) store.del('lb.hitos'); else store.set('lb.hitos', '0'); clearTimeout(hitoT); away = []; renderHistory(); if (report?.isOpen && viewing) report.render(viewing, hlPool); }
// Los bloques que llegaron sin que miraras (escena en pausa, pestaña oculta) y se quedaron sin su nota de
// hito: al volver solo se anima el último, pero el hito de cualquiera de ellos se dice entonces (pickHito).
let away = [];
const missHito = b => { if (hitos && !kLock && !away.includes(b)) { away.push(b); if (away.length > 40) away.shift(); } };
// La nota del bloque `b` (su hito, uno que se perdió o, si no, `odd`) espera a que se vaya su rótulo.
function hitoSoon(b, live = false) {
  clearTimeout(hitoT);
  const h = hitos && !kLock ? pickHito(b, away, chain) : null;
  // sin hito, y solo en vivo: una nota si el bloque llega casi vacío, muy tarde o muy pronto (hitos.js)
  const odd = h || !live || !hitos || kLock ? null : oddBlock(b, chain.find(m => m.height === b.height - 1 && !m.stale), { demo });
  if (!h && !odd) { if (!document.hidden) away = []; return; }
  hitoT = setTimeout(() => {
    if (kLock || !hitos) return;
    if (document.hidden || chain[0]?.id !== b.id) { if (h) missHito(b); return; }      // no lo has visto: se dirá al volver
    away = [];
    if (Date.now() < personalUntil) return;
    if (h) { note('◆ ' + h.text); if (firstChime(b.height)) sound?.play('hito'); } else note(oddText(odd), 7000);
  }, 7600);
}
function arrive(b) {
  latestChange = null;
  hitoSoon(b, true);
  holding = true; holdToken = token + 1;           // la plantilla espera a que el bloque esté dibujado
  clearTimeout(holdTimer); holdTimer = setTimeout(release, 25000);
  celebrate(b);
  showBlock(b, { animate: true });
}

function release() { holding = false; clearTimeout(holdTimer); if (paused) return; const q = held; held = []; q.forEach(p => scene.applyProjection(p)); }

// ---------- pausa de la escena ----------
// Para mirar con calma: lo que llega (txs, cambios de la plantilla, bloques) espera y la escena se
// queda como está; las cifras de la cabecera y la tira de bloques siguen al día. Al volver se pone
// al día de golpe: primero lo anterior al último bloque, luego ese bloque con su animación.
// Como mucho 10 minutos: más allá, lo guardado crecería sin fin.
const pz = $('pz'), pzN = el('span', 'pz-n'), pzGo = el('button', 'primary', T`Volver a lo vivo`);
pzGo.type = 'button'; pzGo.onclick = () => setPause(false);
pz.append(el('i', 'pz-i'), el('span', 'rec-t', T`En pausa`), pzN, pzGo);
function pauseUI() {
  pz.hidden = !paused;
  pzN.textContent = pauseN ? T`+${pauseN} bloque${pauseN > 1 ? 's' : ''}` : '';
  pzN.hidden = !pauseN;
  document.body.classList.toggle('paused', paused);
}
function setPause(on) {
  on = !!on;
  if (on === paused) return;
  if (on && (kLock || !viewing)) return;
  if (on && !$('rec').hidden) { note(T`Termina antes el vídeo`); return; }
  paused = on; assembly.pause(on); clearTimeout(pauseT);
  if (on) {
    pauseN = 0; pauseCut = 0;
    pauseT = setTimeout(() => { setPause(false); note(T`10 min en pausa: de vuelta a lo vivo`); }, 600000);
    pauseUI(); $('sr').textContent = T`Escena en pausa. Pulsa P para volver a lo vivo.`;
    return;
  }
  const late = lateBlock && (chain.find(h => h.id === lateBlock.id) || chain[0]);
  lateBlock = null;
  const tx = pauseTx; pauseTx = [];
  if (late) held.splice(0, pauseCut).forEach(p => scene.applyProjection(p));
  tx.forEach(t => scene.addTx(t));
  pauseN = 0; pauseUI(); $('sr').textContent = T`De vuelta a lo vivo.`;
  if (late) arrive(late); else if (!holding) release();
}

// Lo que cuesta traer un bloque (~1 MB, y en un nodo propio un bloque antiguo puede tardar
// mucho) no se tira: un mismo bloque no se pide dos veces a la vez, lo que llega cuando ya se
// mira otro se guarda (en su bloque si está en la cadena; si no, los 3 últimos), y la maqueta
// de los últimos que no están en la cadena, también.
const txsN = n => nf.format(n) + (n === 1 ? T` tx` : T` txs`);
const fetching = new Map(), fetched = new Map(), kept = new Map();
const cap = (m, n) => { while (m.size > n) m.delete(m.keys().next().value); };
const stash = (meta, txs) => { if (chain.includes(meta)) meta.raw = txs; else { fetched.set(meta.id, txs); cap(fetched, 3); } };
function summary(meta) {
  const got = meta.raw || fetched.get(meta.id);
  if (got) return got;
  let p = fetching.get(meta.id);
  if (!p) { p = src.fetchBlockSummary(meta.id, meta).finally(() => fetching.delete(meta.id)); fetching.set(meta.id, p); }
  return p;
}

async function showBlock(meta, { animate = false, first = false } = {}) {
  if (live && !first && !animate && meta.id !== chain[0]?.id) setLive(false);
  const my = ++token;
  viewing = meta;
  $('new-tip').hidden = true;
  if (backReport && backReport.id !== meta.id) backReport = null;
  if (!askedBlock) blockUrl(meta);
  unpin();
  blockLabel(meta, { loading: true });
  renderHistory();
  const slow = setTimeout(() => {
    if (my !== token) return;
    scene.setLoading(true);
    blkMsg(T`Descargando ${meta.tx_count ? txsN(meta.tx_count) : T`el bloque`}…`);
  }, live ? 900 : animate ? 0 : 400);
  try {
    // un bloque ya maquetado (está en la cadena con su miniatura) ni se vuelve a pedir ni se
    // vuelve a ordenar y empaquetar: se monta con la maqueta guardada
    const lay = meta.thumb || kept.get(meta.id) || null;
    let txs = lay ? lay.ordered : await summary(meta);
    if (my !== token) {                                     // ya se mira otro bloque: esta respuesta no pinta nada…
      if (!lay && txs?.length) stash(meta, txs);              // …pero no se tira
      return;
    }
    if (!txs?.length) throw new Error(T`respuesta vacía`);
    if (!lay) txs = blockTransactions(meta, txs, scene.pool);
    // Un bloque grande se monta en tres tiempos (leer la respuesta · ordenar y empaquetar · crear
    // sus cuadrados), cediendo el turno entre ellos: ningún fotograma carga con todo a la vez.
    // Con temporizador y no con requestAnimationFrame: también debe avanzar con la pestaña oculta.
    let made = lay;
    if (!made && txs.length > 1200) {
      await new Promise(r => setTimeout(r));
      if (my === token) { made = scene.layout(txs); await new Promise(r => setTimeout(r)); }
      if (my !== token) { stash(meta, txs); return; }
    }
    const r = scene.setBlock(meta, txs, { animate: animate && meta === viewing, first, layout: made });
    meta.thumb = r;
    fetched.delete(meta.id); delete meta.raw;
    if (!chain.includes(meta)) { kept.delete(meta.id); kept.set(meta.id, r); cap(kept, 3); }
    meta.fees = txs.some((t, i) => i && (t.unknown || t.fee == null)) ? null : txs.slice(1).reduce((sum, t) => sum + t.fee, 0);
    meta.txs = txs.length;
    if (animate) meta.fromPool = r.fromPool;
    blkMsg(null);
    blockLabel(meta, { count: animate && !reduce.matches, sealed: !animate, flying: scene.flight?.kind === 'fly' });
    if (animate && !scene.flight) scene.onSettle?.('fly');   // sin animación (movimiento reducido): cuenta igual
    renderHistory();
  } catch (e) {
    if (my !== token) return;
    console.warn('bloque', meta.height, e);
    // corto: qué pasa y el botón; la ruta y el hash se quedan en la consola
    const why = navigator.onLine === false ? T`Parece que no hay conexión.` : e?.late ? T`El nodo tarda demasiado en contestar.`
      : e?.status ? T`El nodo contesta con un error (HTTP ${e.status}).` : e?.kind === 'network' ? T`No se pudo conectar.` : T`La respuesta no se entiende.`;
    blkMsg(T`No se pudo descargar el bloque`, why, () => showBlock(meta, { animate: false }));
    blockLabel(meta, { error: true });
  } finally {
    clearTimeout(slow);
    if (my === token) scene.setLoading(false);
    if (holding && holdToken === my) release();
  }
}

function blkMsg(text, detail, retry) {
  const m = $('blk-msg');
  m.hidden = !text;
  if (!text) return;
  const btn = retry && el('button', '', T`Reintentar`);
  if (btn) { btn.type = 'button'; btn.onclick = retry; }
  m.querySelector('div').replaceChildren(text, detail ? el('small', '', detail) : '', btn || '');
}

// Si queda un hueco bajo el bloque, aprovecharlo sin reducir el mosaico.
function blockData(meta) {
  const box = $('block-data'), r = scene.box, median = meta?.extras?.medianFee, w = meta?.weight;
  box.hidden = true;
  if (!r || scene.vertical || scene.rail || r.w < 380 || scene.H - r.y - r.h < 96 ||
      !meta?.thumb || !(w > 0) || median == null) return;
  const metric = (label, value) => el('div', '', null, el('dt', '', label), el('dd', '', value));
  box.replaceChildren(metric(T`Lleno`, fix(Math.min(100, w / 4e4), 1) + ' %'),
    metric(T`Tamaño`, fmtVsize(w / 4)), metric(T`Fee mediana`, fmtRate(median) + ' sat/vB'));
  Object.assign(box.style, { left: r.x + 'px', width: r.w + 'px', top: r.y + r.h + 18 + 'px' });
  box.hidden = false;
}

// Cabecera del bloque: altura, pool, txs, fees totales (y USD solo si el servidor da precio).
let countAnim = 0;
function blockLabel(meta, o = {}) {
  blockData(o.loading || o.error ? null : meta);
  const latest = meta.id === chain[0]?.id;
  $('blk-h').textContent = '#' + nf.format(meta.height);
  $('back').hidden = latest;
  $('blk-prev').disabled = latest; $('blk-next').disabled = meta.height <= 0;
  if (report?.isOpen) report.render(meta, hlPool);
  const seal = $('seal');
  if (!o.keep) seal.hidden = !!(o.loading || o.error || o.flying);   // el sello se estampa al asentarse (onSettle)
  seal.textContent = latest ? T`MINADO` : T`HISTÓRICO`;
  seal.classList.toggle('old', !latest);
  if (o.sealed) seal.classList.remove('stamp');
  const fees = meta.extras?.totalFees ?? meta.fees;
  const n = meta.txs ?? meta.tx_count;
  // a la vista: pool · txs · hace cuánto; fees y mediana, en el tooltip (y si no cabe, sin pool)
  const sub = $('blk-sub'), pool = meta.extras?.pool?.name;
  sub.title = [fees != null ? T`Fees: ${fmtBTC(fees)}${usd ? ` (≈ ${fmtUSD(fees / 1e8 * usd)})` : ''}` : '',
    meta.extras?.medianFee != null ? T`mediana ~${fmtRate(meta.extras.medianFee)} sat/vB` : ''].filter(Boolean).join(' · ');
  let drop = 0, num = null;
  const render = k => {
    const bits = [];
    if (pool && drop < 1) { const b = el('button', 'pool', pool); b.type = 'button'; b.title = T`Resaltar sus bloques recientes`; b.setAttribute('aria-pressed', String(hlPool === pool)); b.onclick = () => setPool(pool); b.dataset.p = poolIndex(pool); bits.push(b); }
    if (n) bits.push(el('span', '', null, num = el('span', 'num', nf.format(Math.round(n * k))), n === 1 ? T` tx` : T` txs`));
    if (meta.timestamp) { const a = el('span', 'ago' + (latest ? ' ago-tip' : ''), ago(meta.timestamp)); a.dataset.ts = +meta.timestamp || 0; a.title = fmtDate(meta.timestamp); bits.push(a); }   // ago-tip: el último; su tiempo ya corre en la cabecera (style.css)
    if (o.loading) bits.push(el('span', 'loading', '…'));
    sub.replaceChildren(...bits.flatMap((b, i) => { b.classList.add('bit'); return i ? [el('i', 'sep', '·'), b] : [b]; }));
  };
  // en móvil, con la etiqueta al lado del bloque, tampoco debe bajar más que el bloque
  const lbl = $('lbl-block');
  const over = () => sub.scrollWidth > sub.clientWidth + 1 || (lbl.classList.contains('side') && lbl.offsetHeight > scene.slot.h + scene.depth + 12);
  fitBlockSub = () => { fitLabels(); drop = 0; render(1); if (over()) { drop = 1; render(1); } };
  fitBlockSub();
  cancelAnimationFrame(countAnim);
  if (o.count) {                                   // contador: las txs "entran" mientras vuelan
    // solo cambia la cifra: el rótulo se monta una vez (no en cada fotograma)
    const t0 = performance.now();
    render(0);
    const tick = now => { const p = Math.min(1, (now - t0) / 1680); if (num) setText(num, nf.format(Math.round(n * (1 - (1 - p) ** 3)))); if (p < 1) countAnim = requestAnimationFrame(tick); };
    tick(t0);
  } else render(1);
}
$('new-tip').onclick = $('back').onclick = () => {
  if (!chain[0]) return;
  scene.stopReplay(); report?.close(); closeTx?.();
  if (paused) setPause(false);
  if (viewing?.id !== chain[0].id) showBlock(chain[0]);
  $('blk-rep').focus({ preventScroll: true });
};

// ---------- de bloque en bloque (←/→ y ‹ ›), informe y pool resaltado ----------
// Como en la tira de «Confirmados»: a la derecha, el anterior; a la izquierda, el más nuevo. Varias
// pulsaciones seguidas solo descargan el bloque en el que te paras.
let navT = 0, navH = null;
function stepBlock(d) {
  const cur = navH ?? viewing?.height;
  if (cur == null || !chain[0]) return;
  const h = cur + d;
  if (h > chain[0].height) { note(T`Es el último bloque`); return; }
  if (h < 0) return;
  navH = h; setText($('blk-h'), '#' + nf.format(h));
  clearTimeout(navT);
  navT = setTimeout(async () => {
    const q = String(navH); navH = null;
    if (await openBlock(q)) return;
    if (viewing) blockLabel(viewing, { sealed: true });
    note(demo ? T`La demo no guarda bloques más antiguos` : T`No se pudo abrir el bloque ${nf.format(+q)}`);
  }, 170);
}
$('blk-prev').onclick = () => stepBlock(1);
$('blk-next').onclick = () => stepBlock(-1);
$('blk-expand').onclick = () => {
  if (kLock) return;
  scene.expanded = !scene.expanded;
  document.body.classList.toggle('block-focus', scene.expanded);
  $('blk-expand').setAttribute('aria-pressed', String(scene.expanded));
  $('blk-expand').title = scene.expanded ? T`Volver` : T`Ampliar bloque`;
  $('blk-expand').setAttribute('aria-label', $('blk-expand').title);
  if (guideOpen()) showGuide(false);
  scene.W = -1; scene.resize();
};

// Pool resaltado: sus bloques entre los recientes de la tira; otro clic (o Esc) lo quita.
let hlPool = null;
const poolName = m => m.extras?.pool?.name || null;
const poolCount = name => [chain.filter(m => poolName(m) === name).length, chain.length];
function setPool(name) {
  hlPool = name && name !== hlPool ? name : null;
  renderHistory();
  if (viewing) { blockLabel(viewing, { sealed: true, keep: true }); }
  if (hlPool) { const [n, all] = poolCount(hlPool); note(T`${hlPool}: ${n} de los últimos ${all} bloques`); $('history').querySelector('.hl')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}
// Comparador: el otro bloque sale de la cadena o de los pocos que se han pedido para comparar.
// El mosaico de un bloque que aún no se ha abierto: se pide (una petición, la misma que al abrirlo) y se maqueta.
async function loadThumb(meta) {
  try {
    const txs = await summary(meta);
    if (!txs?.length || txs[0].unknown) return false;
    await new Promise(r => setTimeout(r));
    if (!meta.thumb) { meta.thumb = scene.layout(txs); fetched.delete(meta.id); delete meta.raw; }
    return true;
  } catch { return false; }
}
const vsMem = new Map();
// «Verificar este bloque»: las dos únicas peticiones (encabezado y txids) salen al pulsar, al servidor
// activo; las cuentas, en verify.js. En demo los bloques son inventados: no hay nada que verificar.
const verifyMeta = demo ? null : async (meta, onStep) => {
  const [header, txids] = await Promise.all([src.fetchHeader(meta.id).catch(() => null), src.fetchTxids(meta.id).catch(() => null)]);
  if (header == null && txids == null) return null;
  const lib = await import('./verify.js').catch(() => null);      // las cuentas (verify.js) llegan al pulsar, con las dos peticiones
  if (!lib) return null;
  return lib.verifyBlock({ id: meta.id, header, txids, prevId: chain.find(b => b.height === meta.height - 1)?.id ?? null, isGenesis: meta.height === 0, onStep });
};
// ---------- «Ver cómo se llenó»: la repetición del bloque que se mira ----------
// Las txs entran en el cubo por su hora de primera vista (~30× más deprisa) o, si el servidor no da
// horas de fiar, por fee (replay.js). Solo cambia qué se pinta en el cubo; nada se pide ni se mueve.
let rp = null;                                       // { plan, p (0–1), playing, last }
const rpBox = $('rp'), rpBar = $('rp-bar'), rpPlay = $('rp-play');
function rpSync(force = true) {
  const n = scene.setReplay(rp.p), N = rp.plan.order.length, end = rp.p >= 1, now = performance.now();
  if (!force && !end && now - (rp.shownAt || 0) < 100) return;      // la barra y la cuenta, 10 veces por segundo: el cubo, cada fotograma
  rp.shownAt = now;
  const delta = scene.replay?.changes;
  const txt = delta ? T`${nf.format(delta.extra.length)} fuera de la plantilla · ${nf.format(delta.waiting.length)} sin incluir`
    : T`${nf.format(n)} / ${nf.format(N)} txs · ${rp.plan.mode === 'time' ? T`×30, por hora de llegada` : T`orden por fee`}`;
  rpBar.value = String(Math.round(rp.p * 1000)); rpBar.setAttribute('aria-valuetext', txt);
  $('rp-t').textContent = txt;
  const lbl = end ? T`Repetir desde el principio` : rp.playing ? T`Pausar la repetición` : rp.p ? T`Seguir la repetición` : T`Reproducir`;
  if (rpPlay.title !== lbl) { rpPlay.textContent = end ? '↻' : rp.playing ? '❚❚' : '▶'; rpPlay.title = lbl; rpPlay.setAttribute('aria-label', lbl); }
}
function rpTick(now) {
  if (!rp) return;
  if (rp.playing) { rp.p = Math.min(1, rp.p + (rp.last ? Math.min(0.1, (now - rp.last) / 1000) : 0) * rp.speed / rp.plan.secs); if (rp.p >= 1) rp.playing = false; rpSync(false); }
  rp.last = now; requestAnimationFrame(rpTick);
}
async function startReplay() {
  if (kLock || rp) return;
  if (live) assembly.release();
  const block = scene.block;
  const mod = await import('./replay.js').catch(loadFail);
  if (!mod || kLock || rp || block !== scene.block) return;
  const { replayPlan, shownAt } = mod;
  if (scene.block.ents.some(e => e.unknown) || !scene.block.ents.slice(1).some(e => e.vsize > 0)) { note(T`Este servidor no da el detalle del bloque: no hay qué repetir.`); return; }   // solo txids (instancia antigua)
  const plan = replayPlan(scene.block.ents);
  if (!plan || !scene.startReplay(plan, shownAt)) { note(T`Espera a que el bloque termine de llegar.`); return; }
  report?.close();
  unpin();
  rp = { plan, speed: 1, p: 0, playing: !reduce.matches, last: 0 };      // con «reducir movimiento» no arranca sola: la barra o ▶
  const a = plan.mode === 'time' ? [T`Ya esperaban`, T`Llegadas`] : [T`Tarifas altas`, T`Tarifas medias`];
  $('rp-speed').textContent = '1×';
  $('rp-chapters').replaceChildren(...[...a, T`Completo`].map((label, i) => {
    const b = el('button', '', label);
    b.type = 'button';
    b.onclick = () => {
      if (!rp) return;
      rpBar.value = String([plan.mode === 'time' ? 40 : 250, 600, 1000][i]);
      rpBar.oninput();
    };
    return b;
  }));
  const delta = live && difference(block.meta?.candidate, block.ents.map(e => e.id), host);
  if (delta) {
    const b = el('button','',T`Cambios`);
    b.type = 'button';
    b.title = T`Resaltar las transacciones minadas que no estaban en la plantilla`;
    b.setAttribute('aria-pressed','false');
    b.onclick = () => {
      if (!rp || block.meta.candidate.source !== host) return;
      rp.playing = false; rp.p = 1;
      scene.replay.changes = scene.replay.changes ? null : delta;
      b.setAttribute('aria-pressed', String(!!scene.replay.changes));
      rpSync();
    };
    $('rp-chapters').append(b);
  }
  scene.W = -1; scene.resize();
  placeReplay();
  rpSync(); requestAnimationFrame(rpTick);
  rpPlay.focus({ preventScroll: true });
  if (!live && plan.mode === 'fee') note(T`Este servidor no da horas de llegada fiables: orden por fee.`);
}
$('rp-speed').onclick = () => {
  if (!rp) return;
  rp.speed = rp.speed === 2 ? 0.5 : rp.speed * 2;
  $('rp-speed').textContent = numStr(rp.speed) + '×';
};
$('first-replay').addEventListener('focus', () => import('./replay.js').catch(() => {}));
function placeReplay() {
  if (!rp) return;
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
scene.onReplay = () => {
  const had = rpBox.contains(document.activeElement);
  rp = null; rpBox.hidden = true;
  if (!scene.vertical && !scene.rail) { scene.W = -1; scene.resize(); }
  if (had) $(live ? 'a-replay' : 'blk-rep').focus({ preventScroll: true });
};
function clearChanges() {
  if (!scene.replay?.changes) return;
  scene.replay.changes = null;
  $('rp-chapters').querySelector('[aria-pressed]')?.setAttribute('aria-pressed','false');
}
rpPlay.onclick = () => { if (!rp) return; clearChanges(); if (rp.p >= 1) rp.p = 0; rp.playing = rp.p < 1 && !rp.playing; rp.last = 0; rpSync(); };
rpBar.oninput = () => { if (!rp) return; clearChanges(); rp.p = +rpBar.value / 1000; rp.playing = false; rpSync(); };
$('rp-x').onclick = () => scene.stopReplay();
let repFrom = null, backReport = null;
function dockReport(on) {
  if (!!scene.dock === on) return;
  scene.dock = on;
  scene.W = -1; scene.resize();
}
function reportTx(id, forecast) {
  backReport = { id: viewing.id, top: $('rep').scrollTop, tx: id, forecast };
  txv.open(id);
}
function returnToReport() {
  const back = backReport;
  backReport = null;
  if (!back || back.id !== viewing?.id) return;
  toggleReport(true);
  if (back.forecast) report.restore(back.forecast);
  $('rep').scrollTop = back.top;
  [...$('rep').querySelectorAll(back.forecast ? '.forecast-row' : '.big [data-tx]')].find(b => b.dataset.tx === back.tx)?.focus({ preventScroll:true });
}
$('txv-back').onclick = () => { txv.close(); returnToReport(); };
function startCompare(h) {
  if (kLock || !viewing) return;
  if (!report) { needReport().then(() => startCompare(h), loadFail); return; }
  toggleReport(true);
  compare.set(h ?? (viewing.height > 0 ? viewing.height - 1 : 1));
  report.render(viewing, hlPool);
  $('rep').querySelector('[data-k="p"]:not(:disabled),[data-k="b"]')?.focus({ preventScroll: true });   // con teclado se sigue dentro del panel
}
function toggleReport(open = !report?.isOpen) {
  if (!open || !viewing) { report?.close(); return; }
  if (!report) { needReport().then(() => { if (!report.isOpen) toggleReport(true); }, loadFail); return; }      // el informe llega al abrirlo
  if (guideOpen()) showGuide(false);
  closeTx?.(); tools?.close(false);                 // el informe, la guía, una tx y el menú: nunca a la vez
  const was = report.isOpen, from = document.activeElement;
  report.open(viewing, hlPool);
  dockReport(!kiosk);
  $('blk-rep').setAttribute('aria-expanded', 'true');
  if (!was && !kiosk) { repFrom = from && from !== document.body && !$('rep').contains(from) ? from : null; $('rep').focus({ preventScroll: true }); }
}
$('blk-rep').onclick = () => toggleReport();

scene.onSettle = kind => {
  if (kind !== 'fly') return;
  cineShot();
  const seal = $('seal');
  seal.hidden = false; seal.classList.remove('stamp'); void seal.offsetWidth; seal.classList.add('stamp');
  const m = viewing;
  if (m?.fromPool != null && m.txs > 1) {
    $('toast-sub').textContent = T`La app registró ${nf.format(m.fromPool)} de ${nf.format(m.txs - 1)} txs antes del bloque`;
  }
};

// ---------- el momento del bloque ----------
const firstChime = chimeGate();
let blockChime, personalUntil = 0;
let toastTimer, pendingCelebrate = null, spoken = null;
function celebrate(b) {
  if (Date.now() < personalUntil) { updateHeight(true); return; }
  if (document.hidden) { pendingCelebrate = b; unseen = true; updateHeight(false); return; }   // la altura sí se actualiza (título de la pestaña)
  pendingCelebrate = null;
  const t = $('toast');
  $('toast-kicker').textContent = b.reorg ? '⚠ REORG' : demo ? T`⛏ BLOQUE · SIMULADO` : T`⛏ BLOQUE MINADO`;
  $('toast-main').textContent = '#' + nf.format(b.height);
  const pool = b.extras?.pool?.name;
  const med = kiosk && b.extras?.medianFee > 0 ? T`mediana ${fmtRate(b.extras.medianFee)} sat/vB` : '';     // en modo pantalla, el rótulo grande lo cuenta todo
  $('toast-sub').textContent = [pool, b.tx_count ? txsN(b.tx_count) : '', med, b.reorg ? T`sustituye al anterior` : ''].filter(Boolean).join(' · ');
  ticker(`${b.reorg ? '⚠ reorg' : '⛏'} ${nf.format(b.height)}${pool ? ' · ' + pool : ''}`, true);
  // para lectores de pantalla: una frase por bloque, una sola vez (el rótulo grande es solo visual)
  if (spoken !== b.id) {
    spoken = b.id;
    const mf = b.extras?.medianFee;
    $('sr').textContent = [`${b.reorg ? T`Reorganización: bloque` : demo ? T`Bloque simulado` : T`Bloque`} ${nf.format(b.height)}${b.reorg ? T` sustituye al anterior` : pool ? T` minado por ${pool}` : T` minado`}`,
      b.tx_count ? txsN(b.tx_count) : '', mf > 0 ? T`fee mediana ${fmtRate(mf)} sat/vB` : ''].filter(Boolean).join(', ') + '.';
  }
  if (!scene.vertical && !live) kFoot(9000);                 // en vertical el pie taparía el cubo justo cuando llega el bloque
  t.hidden = false; t.classList.remove('go'); void t.offsetWidth; t.classList.add('go');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 7000);
  if (!live) scene.boom();
  clearTimeout(blockChime);
  // Si hay pagos pendientes, deja que la ronda de estado (a los 2,5 s) dé prioridad a su aviso.
  blockChime = setTimeout(() => {
    if (Date.now() >= personalUntil && firstChime(b.height)) sound?.play('block');
  }, watch?.pending ? 4500 : 650);
  if (!live && !reduce.matches) {
    const lg = document.querySelector('.logo'); lg.classList.remove('tick'); void lg.offsetWidth; lg.classList.add('tick');
    const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    const m = document.querySelector('main'); m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake');
  }
  updateHeight(true);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (confUnseen) { confUnseen = 0; updateTitle(); try { navigator.clearAppBadge?.()?.catch?.(() => {}); } catch { /* sin insignia */ } }
  awayBlock = false;
  if (unseen) { unseen = false; updateTitle(); }
  if (paused) return;
  const late = lateBlock && (chain.find(h => h.id === lateBlock.id) || chain[0]);
  lateBlock = null;
  if (late) arrive(late);                          // llegaron más bloques mientras no mirabas: el último, ahora
  else if (pendingCelebrate) { const b = pendingCelebrate; celebrate(b); hitoSoon(b); }   // …o el único, con su hito si lo tiene
});

// la altura de la cabecera sube con estilo
function updateHeight(fx) {
  const top = chain[0];
  if (!top) return;
  const n = $('s-height');
  n.textContent = nf.format(top.height);
  const h = top.height, next = (Math.floor(h / HALVING) + 1) * HALVING, left = next - h, btc = v => trim0(fix(v / 1e8, 4));
  $('s-halving').textContent = nf.format(left);
  $('halv-ring').style.setProperty('--p', ((1 - left / HALVING) * 100).toFixed(1));
  $('st-halving').title = T`Halving en el bloque ${nf.format(next)} (≈ ${nf.format(Math.round(left / 144))} días; llevamos el ${nf.format(Math.round((1 - left / HALVING) * 100))} % de la época): el subsidio pasa de ${btc(subsidy(h))} a ${btc(subsidy(next))} ₿`;
  updateTitle(); pulse?.update();
  if (fx && !reduce.matches) {
    n.classList.remove('roll'); void n.offsetWidth; n.classList.add('roll');
    n.onanimationend = () => n.classList.remove('roll');
  }
}

// ---------- la cadena: próximos bloques e historial ----------
function drawThumb(cv, meta) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height;
  c.clearRect(0, 0, W, H);
  const t = meta.thumb;
  if (t) {
    const cell = W / BLOCK_COLS, P = t.pos, L = t.ordered;
    let col = null;
    for (let i = 0, k = 0; i < L.length; i++, k += 3) {
      const css = i === 0 ? '#fff' : feeCss(L[i].rate);
      if (css !== col) c.fillStyle = col = css;
      const w = P[k + 2] * cell, side = Math.max(1, w - (w > 3 ? 0.6 : 0));
      c.fillRect(P[k] * cell, P[k + 1] * cell, side, side);
    }
  } else feeProfile(c, W, H, meta.extras?.feeRange, meta.weight ? meta.weight / 4e6 : 1, 0.85);
}

// Perfil de fees real (percentiles feeRange) cuando no tenemos las txs: como el bloque se
// dibuja ordenado por fee, la franja superior es lo más caro y la inferior lo más barato.
function feeProfile(c, W, H, range, fill, alpha) {
  const h = H * Math.max(0.05, Math.min(1, fill));
  if (!range?.length) { c.fillStyle = '#2a1a08'; c.fillRect(0, 0, W, h); return; }
  // franjas, no cuadrados: es un resumen (percentiles de fee), no el mosaico del bloque
  const r = [...range].sort((a, b) => b - a), n = Math.min(7, r.length), bh = h / n;
  c.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    c.fillStyle = rgb(feeColor(r[Math.round(i * (r.length - 1) / Math.max(1, n - 1))]));
    const y0 = Math.round(i * bh), y1 = Math.round((i + 1) * bh);
    c.fillRect(0, y0, W, Math.max(1, y1 - y0 - (i < n - 1 ? 1 : 0)));
  }
  c.globalAlpha = 1;
}

// Tarjeta de bloque (miniatura + 2 líneas; lo demás, en su tooltip). Las tarjetas se crean una vez y se actualizan en
// su sitio: conservan el foco del teclado, el hover y las animaciones en curso.
function card(tag, cls) {
  const el = document.createElement(tag);
  el.className = 'blk ' + cls;
  if (tag === 'button') el.type = 'button';
  const cv = document.createElement('canvas'); cv.width = cv.height = 96;
  const txt = document.createElement('span'), head = document.createElement('b'), l1 = document.createElement('span'), l2 = document.createElement('span');
  txt.className = 'txt'; txt.append(head, l1, l2);
  el.append(cv, txt);
  return { el, cv, head, l1, l2, drawn: null };
}
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const flipEase = 'cubic-bezier(.2,.9,.25,1)';

const cards = new Map();                                   // id del bloque → tarjeta
let lastTop = null, lastActive = null, thumbT = 0, thumbBusy = false;
function renderHistory() {
  const box = $('history');
  const was = !reduce.matches && box.children.length ? [...box.children].map(el => [el, cssBox(el).left]) : null;
  const els = chain.map((m, i) => {
    let c = cards.get(m.id);
    if (!c) {
      c = card('button', '');
      c.el.dataset.id = m.id;
      c.el.onclick = () => { const cur = chain.find(h => h.id === m.id); if (cur && cur.id !== viewing?.id) showBlock(cur); };
      c.el.addEventListener('animationend', () => c.el.classList.remove('new'));
      // Los bloques sin abrir enseñan su perfil de fees (franjas). Al detener el ratón encima se trae
      // su mosaico de verdad: de uno en uno y con la misma petición que haría el clic.
      c.el.addEventListener('pointerenter', ev => {
        if (ev.pointerType !== 'mouse' || kLock) return;
        clearTimeout(thumbT);
        thumbT = setTimeout(() => {
          const cur = chain.find(h => h.id === m.id);
          if (!cur || cur.thumb || cur.stale || thumbBusy) return;
          thumbBusy = true;
          loadThumb(cur).then(ok => { thumbBusy = false; if (ok) renderHistory(); });
        }, 350);
      });
      c.el.addEventListener('pointerleave', () => clearTimeout(thumbT));
      c.l1.className = 'ago';
      c.mark = el('i', 'hm'); c.mark.hidden = true; c.el.append(c.mark);
      c.dot = el('i', 'pd'); c.pct = el('span', 'num'); c.l2.className = 'fl'; c.l2.append(c.dot, c.pct);     // pool (color estable) y cuánto se llenó
      cards.set(m.id, c);
    }
    const active = m.id === viewing?.id, mf = m.extras?.medianFee, pool = m.extras?.pool?.name, hs = hitosOf(m);
    c.head.parentNode.dataset.miner = pool || '';
    c.el.classList.toggle('active', active);
    c.mark.hidden = !hs.length;
    c.el.classList.toggle('tip', i === 0);
    c.el.classList.toggle('hl', !!hlPool && pool === hlPool);
    c.el.classList.toggle('old', !!m.stale);             // de la última visita: rejilla fantasma hasta que llegue el bloque real
    if (active) c.el.setAttribute('aria-current', 'true'); else c.el.removeAttribute('aria-current');
    setText(c.head, '#' + nf.format(m.height));
    if (m.timestamp) c.l1.dataset.ts = m.timestamp; else delete c.l1.dataset.ts;
    setText(c.l1, m.timestamp ? ago(m.timestamp) : '');
    const full = m.weight > 0 ? Math.min(100, m.weight / 4e4) : null;
    c.l2.hidden = full == null;
    if (full != null) { setText(c.pct, `${full >= 99.5 ? '100' : fix(full, full >= 10 ? 0 : 1)} %`); c.dot.hidden = !pool; if (pool) c.dot.dataset.p = poolIndex(pool); c.l2.classList.toggle('low', full < 50); }
    const more = [pool, m.tx_count ? txsN(m.tx_count) : '', mf != null ? `~${fmtRate(mf)} sat/vB` : '', full != null ? T`lleno al ${fix(full, 1)} %` : ''].filter(Boolean).join(' · ');
    c.el.setAttribute('aria-label', T`Bloque ${nf.format(m.height)}${pool ? ', ' + pool : ''}${active ? T` (en pantalla)` : ''}${hs.length ? '. ' + hs.join('. ') : ''}`);
    c.el.title = `${active ? T`En pantalla` : T`Ver el bloque`}: ${more}${hs.length ? '\n◆ ' + hs.join('\n◆ ') : ''}`;
    const key = m.thumb || T`perfil`;                       // la miniatura solo se repinta si cambia
    if (c.drawn !== key) { c.drawn = key; drawThumb(c.cv, m); }
    return c.el;
  });
  box.classList.toggle('pooling', !!hlPool && chain.some(m => poolName(m) === hlPool));
  els.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null); });
  while (box.children.length > els.length) box.lastChild.remove();
  for (const [id, c] of cards) if (!c.el.isConnected) cards.delete(id);
  const top = chain[0]?.id, fresh = top && top !== lastTop;
  if (fresh) { if (lastTop) cards.get(top).el.classList.add('new'); lastTop = top; }
  // la cadena avanza: las tarjetas que ya estaban se deslizan a su nuevo sitio
  if (was) for (const [el, x] of was) {
    if (!el.isConnected) continue;
    const dx = x - cssBox(el).left;
    if (Math.abs(dx) > 1) el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 560, easing: flipEase });
  }
  // que el bloque que se está viendo (o el recién llegado) quede a la vista en la cadena
  if (fresh || viewing?.id !== lastActive) {
    lastActive = viewing?.id;
    box.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
  }
}

const projCards = [];
let projSig = null, projPulse = 0;
function renderProjected() {
  const box = $('projected');
  const p0 = proj[0], sig = p0 ? `${p0.nTx}|${Math.round(p0.blockVSize / 1e3)}|${p0.feeRange?.[0]}` : null;
  const changed = projSig != null && sig !== projSig && performance.now() - projPulse > 4500;   // pulso, como mucho cada ~5 s
  if (changed) projPulse = performance.now();
  projSig = sig;
  const list = proj.slice(0, 3);
  while (projCards.length < list.length) {
    const c = card('div', 'next'), i = projCards.length;
    // pasar por la tarjeta resalta en el lienzo las txs de su tramo de fee; un clic lo deja fijo
    const show = pin => { const r = proj[i]?.feeRange; if (r?.length) setBand(feePos(r[0]), i ? feePos(r[r.length - 1]) : 1, pin); };
    c.el.addEventListener('mouseenter', () => { if (!bandPinned) show(false); });
    c.el.addEventListener('mouseleave', () => { if (!bandPinned) setBand(null); });
    c.el.addEventListener('click', () => show(true));
    projCards.push(c); box.prepend(c.el);
  }   // +1 pegado a "ahora", como el mempool al bloque
  while (projCards.length > list.length) projCards.pop().el.remove();
  list.forEach((p, i) => {
    const c = projCards[i], min = p.feeRange?.[0], range = p.feeRange?.length ? p.feeRange : [p.medianFee];
    setText(c.head, `+${i + 1}`);
    setText(c.l1, `≥ ${fmtRate(min ?? p.medianFee)} sat/vB`);
    c.el.title = T`Bloque estimado +${i + 1} (≈ ${(i + 1) * 10} min): ${nf.format(p.nTx)} txs, ${fmtVsize(Math.min(p.blockVSize, 1e6))}, mediana ~${fmtRate(p.medianFee)} sat/vB`;
    const fill = Math.min(1, p.blockVSize / 1e6);
    const key = `${Math.round(fill * 48)}|${range.map(feeCss).join()}`;       // solo se repinta si cambia lo que se ve
    if (c.drawn !== key) {
      c.drawn = key;
      const x = c.cv.getContext('2d'), h = c.cv.height;
      x.clearRect(0, 0, c.cv.width, h);
      x.save(); x.translate(0, h - h * fill);
      feeProfile(x, c.cv.width, h, range, 1, 0.75);
      x.restore();
    }
    if (i === 0 && changed && !reduce.matches) { c.el.classList.remove('pulse'); void c.el.offsetWidth; c.el.classList.add('pulse'); }
  });
  renderQueue();
}

// La cola más allá de +3, de un vistazo: un escalón por bloque estimado (altura y color = su
// fee). El último tramo del servidor no es un bloque sino «el resto» (puede pesar decenas de
// bloques): se dibuja distinto y sin prometer minutos.
let queueSig = '';
function renderQueue() {
  const box = $('queue'), rest = proj.slice(3);
  const sig = rest.map(p => `${fmtRate(p.medianFee)}|${Math.round(p.blockVSize / 1e5)}`).join();
  box.hidden = !rest.length;
  if (sig === queueSig) return;
  queueSig = sig;
  const bars = rest.map((p, k) => {
    const i = k + 3, big = k === rest.length - 1 && p.blockVSize > 1.5e6, nb = Math.ceil(p.blockVSize / 1e6);
    const b = el('i', 'qb' + (big ? ' rest' : ''), null, el('span', '', big ? `+${nf.format(nb)}` : `+${i + 1}`));
    b.style.setProperty('--h', Math.round(7 + feePosAbs(p.medianFee) * 30) + 'px');   // la altura no baila con la escala adaptativa
    b.style.setProperty('--c', feeCss(p.medianFee));
    const range = p.feeRange.length ? `${fmtRate(p.feeRange[0])}–${fmtRate(p.feeRange[p.feeRange.length - 1])}` : fmtRate(p.medianFee);
    b.title = big ? T`El resto de la cola: ${nf.format(p.nTx)} txs · ≈ ${nf.format(nb)} bloques · ${range} sat/vB. Sin hora: paciencia.`
      : T`Bloque +${i + 1} (≈ ${(i + 1) * 10} min): ${nf.format(p.nTx)} txs · ${range} sat/vB`;
    return b;
  });
  box.replaceChildren(...bars.reverse());                    // el más lejano, a la izquierda
  const all = Math.max(1, mem ? queueBlocks() - 3 : rest.reduce((a, p) => a + Math.max(1, Math.round(p.blockVSize / 1e6)), 0));   // el mismo número que el rótulo, menos los tres ya dibujados
  box.setAttribute('aria-label', T`Más allá de +3: ≈ ${nf.format(all)} bloques de cola, hasta ${fmtRate(rest[rest.length - 1]?.medianFee)} sat/vB`);
}

// relojes: "hace X" en etiquetas y tarjetas, y el tic-tac desde el último bloque
// Con la pestaña oculta nadie lo ve: solo sigue lo que no es pintar la página (la ventana flotante, la tx
// fijada, lo que sigues); lo demás (medir y reescribir rótulos) espera, y al volver se pone al día al momento.
function everySecond() {
  const away = document.hidden, top = chain[0];
  if (!away) {
    document.querySelectorAll('.ago[data-ts]').forEach(el => { el.textContent = ago(+el.dataset.ts); });
    if (top?.timestamp) $('s-ago').textContent = clock(top.timestamp);
    if (txv.isOpen) {
      const here = scene.blockIds.has(txv.txid);
      $('txv-route').hidden = !here || discrete || !watch?.has(txv.txid);
      $('txv-locate').hidden = !here || !$('txv-route').hidden;
    }
  }
  pip.sync();
  // media hora sin bloque: el ticker lo comenta (una vez por bloque)
  if (!away && top?.timestamp && gotData && connState === 'ok' && slowFor !== top.id && Date.now() / 1000 - top.timestamp >= 1800 && Date.now() / 1000 - top.timestamp < 7200
    && ticker(T`30 min sin bloque · paciencia`)) slowFor = top.id;
  if (pinned && !scene.isLive(pinned)) unpin();    // la tx fijada ya no está (minada, sustituida…)
  txv.tick(); watch?.update(); follow?.update();
  if (away) return;
  $('blk-img').hidden = !viewing?.thumb || !!scene.flight;   // «Imagen» del bloque: cuando ya está montado
  poolLabel();
  markLabel();
  if (band || pickK) renderBand();
  colorTick();
  placeZc(); syncTouch();                          // el mosaico crece y mengua: «+ −» y los gestos del lienzo, con él
}
setInterval(everySecond, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) everySecond(); });

// los textos que se recalculan cada segundo solo tocan el DOM si cambian
const lastKids = new WeakMap();
const setKids = (node, kids) => {
  const key = kids.map(k => k.nodeType ? k.tagName + '.' + k.className + ':' + k.textContent : k).join('|');
  if (lastKids.get(node) !== key) { lastKids.set(node, key); node.replaceChildren(...kids); }
};
const num = n => el('span', 'num', nf.format(n));

// Presión del mempool con datos reales: bloques de cola (vsize ÷ 1 MvB) y lo que cuesta entrar
// en el próximo bloque. 0 = en calma (no se muestra nada).
const PRESS_ES = [null, [N`CON COLA`, N`Paciencia.`], [N`SATURADA`, N`Stack sats, paga fee.`], [N`EN LLAMAS`, N`Fee market en llamas.`]];
const PRESS = new Proxy(PRESS_ES, { get: (o, k) => (o[k] ? o[k].map(tr) : o[k]) });   // en el idioma de ahora
// Los bloques en cola: UN número para toda la página (el rótulo del mempool, la ficha de congestión, el
// termómetro y la tira): todo lo que espera, en bloques de 1 MvB.
function queueBlocks() { return mem ? Math.round(mem.vsize / 1e6) : 0; }
function pressure() {
  if (!mem) return null;
  const q = mem.vsize / 1e6, cut = proj[0]?.feeRange?.[0] ?? lastFees?.fastestFee ?? 0;
  return { q, cut, lvl: q >= 40 || cut >= 50 ? 3 : q >= 12 || cut >= 20 ? 2 : q >= 4 || cut >= 8 ? 1 : 0 };
}
let pressLvl = 0, pressSeen = false;
function poolLabel() {
  if (!first.hidden) $('first-replay').disabled = !viewing?.thumb || !!scene.flight || !!rp || scene.block.ents.some(e => e.unknown) || !scene.block.ents.some((e, i) => i > 0 && e.vsize > 0);
  const st = scene.stats, P = pressure(), nq = queueBlocks();
  // Una sola línea de estado. Con cola: cuántos bloques y, si casi toda paga lo mismo, cuánto
  // («32 bloques en cola · casi todo paga 0,1–0,15»); sin cola, lo que hay a la vista.
  const bits = [];
  if (nq >= 2) {
    bits.push(num(nq), T` bloques en cola`);
    const dom = scene.projMode && hist && performance.now() - histAt < 90000 ? queueDom(st.bandVsize) : null;   // solo con el dato que ya hay: aquí no se pide nada
    if (dom) bits.push(el('i', 'sep', '·'), T`casi todo paga ${dom.a == null ? '< ' + cutLab(dom.b) : cutLab(dom.a) + '–' + cutLab(dom.b)}`);
  } else if (scene.projMode) bits.push(num(st.band), T` txs → próximo bloque`);
  else if (st.total) bits.push(num(st.total), T` txs vistas`);
  setKids($('pool-sub'), bits);
  const press = $('press'), lvl = P?.lvl || 0;
  press.hidden = !lvl;
  if (lvl) {
    press.className = 'press l' + lvl + (lvl > pressLvl && !reduce.matches ? ' up' : '');
    press.lastElementChild.textContent = PRESS[lvl][0];
    press.title = T`${nf.format(nq)} bloques de cola (${fmtVsize(mem.vsize)}, ${nf.format(mem.count)} txs) · próximo bloque desde ${fmtRate(P.cut)} sat/vB. ${PRESS[lvl][1]}`;
    press.setAttribute('aria-label', T`Mempool ${PRESS[lvl][0].toLowerCase()}: ${press.title}`);
  }
  // favicon vivo: el icono de la pestaña se calienta con el mempool (cuatro SVG estáticos del propio sitio)
  if (P && lvl !== pressLvl) $('icon').href = lvl ? `favicon-${lvl}.svg` : 'favicon.svg';
  if (P && pressSeen && lvl !== pressLvl) ticker(T`mempool ` + (lvl ? PRESS[lvl][0].toLowerCase() : T`en calma`));
  if (P) pressSeen = true;
  pressLvl = lvl;
  const th = $('thermo');
  th.hidden = !P;
  if (P) {
    th.className = 'thermo l' + lvl;
    th.style.setProperty('--f', Math.max(3, Math.min(100, Math.log1p(P.q) / Math.log(61) * 100)).toFixed(1) + '%');
    th.title = T`Congestión: ${nf.format(nq)} ${nq === 1 ? T`bloque` : T`bloques`} de cola · ${lvl ? PRESS[lvl][0].toLowerCase() : T`en calma`}`;
    th.setAttribute('aria-label', th.title);
  }
  feedRate();
  // lo que no cabe en pantalla: datos reales del mempool completo (no inventamos cuadrados)
  const F = scene.free, deep = $('deep');
  // lo que no es hueco: en escritorio el feed ocupa la esquina inferior; en móvil las etiquetas del
  // corte («PRÓXIMO BLOQUE ▾», «▴ EN ESPERA») van por encima de la línea y asoman sobre una cola fina
  const fh = !F ? 0 : !scene.vertical ? $('feed').offsetHeight
    : scene.frontier ? Math.max(0, F.y + F.h - (scene.frontier.edge - 18)) : 0;
  // escritorio con el hueco estrecho: versión mínima (dos líneas cortas, sin barra) antes que nada
  const slim = !scene.vertical && !!F && F.w <= 170;
  const show = mem && F && st.total && (scene.vertical ? F.h - fh >= 32 && F.w > 200 : F.w > 84 && F.h - fh > (slim ? 60 : 110));
  const rest = mem ? Math.max(0, mem.count - st.total) : 0, restVs = mem ? Math.max(0, mem.vsize - st.bandVsize) : 0;
  // Teléfono de pie con el mosaico a la medida (scene.fitBand): sobre el corte apenas queda el hueco de sus rótulos.
  // Entonces la cifra va dentro del rótulo «▴ EN ESPERA» (scene.waitNote), que se mueve con la línea.
  const note = show || !mem || !st.total || !scene.vertical ? '' : !scene.projMode ? nf.format(mem.count) + T` txs`
    : rest < 50 || restVs < 50_000 ? '' : '+' + nf.format(rest) + T` txs`;
  if (note !== scene.waitNote) { scene.waitNote = note; scene.dirty = true; }
  deep.hidden = !show;
  if (show) {
    Object.assign(deep.style, { left: F.x + 'px', top: F.y + 'px', width: F.w + 'px', height: F.h - fh + 'px' });
    deep.classList.toggle('vert', scene.vertical); deep.classList.toggle('slim', slim);
    const H = F.h - fh, clean = scene.projMode && (rest < 50 || restVs < 50_000);
    const qh = !clean && !slim && (!scene.vertical || H >= 78) && renderQh(F.w, scene.projMode ? st.bandVsize : 0);
    if (!qh) $('qh').hidden = true;
    // con sitio de sobra (escritorio ancho): debajo, la cola en las últimas 2 h
    $('trm').hidden = !(!scene.vertical && !slim && !clean && F.w >= 250 && H >= 320 && !live && trend?.mini($('trm'), Math.min(300, Math.floor(F.w - 48))));
    deep.classList.toggle('one', scene.vertical && H < (qh ? 126 : 96));       // poco alto: una sola línea
    const info = $('queue-data');
    info.hidden = kiosk || scene.vertical || clean || F.w < 268 || H < ($('trm').hidden ? 288 : 430);
    if (!info.hidden) {
      const metric = (label, value) => el('div', '', null, el('span', '', label), el('b', '', value));
      const rows = [metric(T`Mempool`, fmtVsize(mem.vsize)), metric(T`Transacciones`, nf.format(mem.count))];
      if (proj[0]?.nTx) rows.push(metric(T`Próximo bloque`, nf.format(proj[0].nTx) + T` txs`));
      if (proj[0]?.feeRange?.[0] != null) rows.push(metric(T`Corte`, fmtRate(proj[0].feeRange[0]) + ' sat/vB'));
      setKids(info, rows);
    }
    const arrow = scene.vertical ? '↑' : '←';
    setKids(deep.querySelector('div'), !scene.projMode
      ? [el('b', '', arrow + ' ', num(mem.count), T` txs`), el('span', '', T`el mempool entero · ${fmtVsize(mem.vsize)}`)]
      : rest < 50 || restVs < 50_000        // casi vacío: todo lo que espera cabe en el próximo bloque
      ? [el('b', '', T`✓ MEMPOOL LIMPIO`), el('span', '', T`todo cabe en el próximo bloque: fees de saldo`)]
      : [el('b', '', arrow + ' ', num(rest), F.w > 195 ? T` más en cola` : T` txs`)]);       // cuántas no caben en pantalla; los bloques de cola los dice el rótulo, una vez
  }
  if (!show) { $('qh').hidden = true; $('trm').hidden = true; }
  // Sin nada que enseñar: a quién se espera; y cuando ya se sabe que falló, lo dice la franja (#off), no «Conectando…»
  const old = stale ? T`últimas cifras: ${ago(stale / 1000)}` : '';
  const msg = scene.pool.size ? null : scene.block.ents.length ? [T`Silencio en la red… esperando txs`]
    : offAt ? old && [old] : [T`Conectando con ${connName()}…`, old && el('small', 'old', old)];
  $('pool-empty').hidden = !msg;
  if (msg) setKids($('pool-empty').querySelector('div'), msg);
  ghosts();
}

// La cola por tramos de fee: una barra apilada con los colores de la leyenda y hasta 3 cortes «redondos»
// elegidos para que los tramos pesen lo más parecido posible. Solo con el dato real del servidor (fee_histogram):
// se pide cuando hay sitio para dibujarla, cada 25 s como mucho, y si falta o caduca no se pinta nada.
const QH_CUTS = [1, 1.5, 2, 3, 5, 7];
let qhDom = { hist: null, skip: -1, dom: null };
const cutLab = c => numStr(c);
function renderQh(w, skip) {
  const box = $('qh'), now = performance.now();
  if (now - histAsk > 25000 && !document.hidden && !scene.flight) {
    histAsk = now;
    src.histogram().then(ok => { if (!ok) histAsk = performance.now() + 275000; });   // este servidor no lo da: reintento cada 5 min
  }
  const fresh = hist && now - histAt < 90000;
  // Casi toda la cola en un mismo tramo: no hay reparto que enseñar; cuál es lo dice el rótulo del mempool (poolLabel)
  const segs = fresh && !queueDom(skip) ? queueSegs(skip, Math.min(4, Math.floor((w - 20) / 48))) : null;
  box.hidden = !segs;
  if (!segs) return false;
  const sig = segs.map(s => `${s.lo}|${fmtVsize(s.vs)}|${feeCss(s.mid)}`).join();
  if (sig !== qhSig) {
    qhSig = sig;
    box.style.setProperty('--w', segs.length * 76 + 'px');
    const bar = el('div', 'qh-b', null, ...segs.map((s, i) => {
      const bit = el('i'), col = el('div', '', null, bit, el('b', '', i ? '≥' + cutLab(s.lo) : '<' + cutLab(s.hi)), el('span', '', fmtVsize(s.vs)));
      col.style.setProperty('--g', Math.max(1, Math.round(s.vs / 1e3)));
      bit.style.setProperty('--c', feeCss(s.mid));
      col.tabIndex = 0; col.setAttribute('role','button');
      const apply = () => {
        if (kLock) return;
        setBand(feePos(s.lo), s.hi === Infinity ? 1 : feePos(s.hi), true);
        band.lo = s.lo; band.hi = s.hi;
        renderBand();
        note(T`${fmtVsize(s.vs)} en cola · ${nf.format(scene.bandStats(s.lo,s.hi).n)} txs visibles`);
      };
      col.onclick = apply;
      col.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apply(); } };
      return col;
    }));
    box.replaceChildren(bar);
    box.setAttribute('aria-label', T`Cola por fee: ` + segs.map((s, i) => `${i ? T`desde ` + cutLab(s.lo) : T`menos de ` + cutLab(s.hi)} sat/vB, ${fmtVsize(s.vs)}`).join('; '));
  }
  return true;
}
// Los tramos, de menos a más fee (como la leyenda), sin los `skip` vB de arriba (el próximo bloque).
let qhCuts = {};
function queueRows(skip) {
  const rows = [];
  let total = 0;
  for (const [fee, v] of hist) {                              // viene de más a menos fee
    const take = Math.min(skip, v); skip -= take;
    if (v - take > 0) { rows.push([fee, v - take]); total += v - take; }
  }
  return [rows.reverse(), total];
}
// ¿Un solo tramo se lleva la cola? El tramo «redondo» más estrecho (como mucho ×3, p. ej. 1–3 sat/vB)
// que reúne al menos el 90 % del volumen. Devuelve sus límites (a = null si no hay nada por debajo), su
// parte y lo que queda por debajo y por encima; null si la cola está repartida.
function queueDom(skip) {
  if (qhDom.hist === hist && qhDom.skip === skip) return qhDom.dom;
  const [rows, total] = queueRows(skip);
  qhDom = { hist, skip, dom: null };
  if (total < 50_000 || !rows.length) return null;
  const lo = rows[0][0], hi = rows[rows.length - 1][0], cuts = [];
  for (let d = Math.floor(Math.log10(Math.max(lo, 0.01))) - 1; d <= Math.ceil(Math.log10(Math.max(hi, 0.01))); d++) for (const m of QH_CUTS) cuts.push(+(m * 10 ** d).toPrecision(2));
  const sum = (a, b) => { let vs = 0, w = 0; for (const [fee, v] of rows) if (fee >= a && fee < b) { vs += v; w += v * Math.log(Math.max(fee, 0.01)); } return { vs, mid: vs ? Math.exp(w / vs) : 0 }; };
  let best = null;
  for (let i = 0; i < cuts.length; i++) for (let j = i + 1; j < cuts.length && cuts[j] / cuts[i] <= 3.01; j++) {
    const share = sum(cuts[i], cuts[j]).vs / total;
    if (share >= 0.9 && (!best || cuts[j] / cuts[i] < best.r - 1e-9 || (Math.abs(cuts[j] / cuts[i] - best.r) < 1e-9 && share > best.share))) best = { a: cuts[i], b: cuts[j], r: cuts[j] / cuts[i], share };
  }
  if (!best) return null;
  const low = sum(0, best.a), main = sum(best.a, best.b), high = sum(best.b, Infinity);
  const dom = { total, share: best.share, a: low.vs >= 1000 ? best.a : null, b: best.b, main, hi: high.vs >= 1000 ? high : null };
  dom.parts = [low.vs >= 1000 && low, main, dom.hi].filter(Boolean);
  return (qhDom.dom = dom);
}
function queueCuts(rows, total, max) {
  if (max < 2 || total < 50_000 || !rows.length) return null;
  const below = c => { let s = 0; for (const [fee, v] of rows) { if (fee >= c) break; s += v; } return s; };
  const lo = rows[0][0], hi = rows[rows.length - 1][0], cand = [];
  for (let d = Math.floor(Math.log10(Math.max(lo, 0.01))); d <= Math.ceil(Math.log10(Math.max(hi, 0.01))); d++) for (const m of QH_CUTS) {
    const c = +(m * 10 ** d).toPrecision(2), f = below(c) / total;
    if (f >= 0.05 && f <= 0.95) cand.push([c, f]);
  }
  // de todos los repartos con cortes «redondos» y tramos de al menos un 5 %, el más parejo (máxima entropía)
  let cuts = [], top = 0;
  const go = (from, pick, last, h) => {
    const rest = 1 - last;
    if (pick.length && rest >= 0.05) { const e = h - rest * Math.log(rest); if (e > top) { top = e; cuts = pick.map(k => cand[k][0]); } }
    if (pick.length < max - 1) for (let k = from; k < cand.length; k++) {
      const d = cand[k][1] - last;
      if (d >= 0.05) go(k + 1, [...pick, k], cand[k][1], h - d * Math.log(d));
    }
  };
  go(0, [], 0, 0);
  return cuts;
}
function queueSegs(skip, max) {
  // los cortes se eligen una vez por dato recibido (no bailan cada segundo); las cifras sí siguen al próximo bloque
  if (qhCuts.hist !== hist || qhCuts.max !== max) qhCuts = { hist, max, cuts: queueCuts(...queueRows(skip), max) };
  const { cuts } = qhCuts;
  if (!cuts?.length) return null;                             // todo en un mismo tramo: una barra de un color no cuenta nada
  let segs = [...cuts, Infinity].map((c, i) => ({ lo: i ? cuts[i - 1] : 0, hi: c, vs: 0, w: 0 }));
  for (const [fee, v] of queueRows(skip)[0]) { const s = segs.find(s => fee < s.hi); s.vs += v; s.w += v * Math.log(Math.max(fee, 0.01)); }
  segs = segs.filter(s => s.vs >= 1000);
  for (const s of segs) s.mid = Math.exp(s.w / s.vs);          // color: la fee media (geométrica, por vB) del tramo
  return segs.length > 1 ? segs : null;
}

// ---------- vista de transacción (panel propio, ver tx.js) ----------
// Menú y ficha tienen cargas independientes. Abrir Herramientas no descarga el análisis
// de privacidad. Si la conexión es lenta solo se abre la última selección.
let requestedTx = 0;
const needTx = once(async () => {
  const [mod] = await Promise.all([import('./tx.js'), loadUi(), import('./privacy.js'), import('./txtype.js')]);
  txv = mod.createTxView({
    src, scene, demo,
    // el aviso con la app cerrada de cada tx (push.js): la 🔔 junto a «Seguir» y su tarjeta en la vista (pushcard.js).
    // En iPhone/iPad sin instalar (o con un iOS viejo) también: la tarjeta dice qué hacer.
    bell: { state: id => (push && !demo && (push.supported || push.installFirst || push.iosOld) ? { on: push.has(id) } : null),
      card: (id, o) => (push && !demo ? M.pushcard.createPushCard({ push, id, ...o }) : null), open: id => follow?.open(id),
      // la 🔔 ya aceptada una vez: activa a la primera (con este clic, el permiso incluido); false si hay que enseñar la tarjeta
      quick: id => { if (!push?.supported || !push.consented || push.has(id) || push.busy(id)) return false; push.on(id).then(r => note(r.ok ? T`🔔 Aviso activado` : push.whyText(r), r.ok ? 3500 : 8000)); return true; },
      followed: id => { if (!push?.supported || !push.auto) return; push.on(id).then(r => note(r.ok ? T`🔔 Aviso activado` : push.whyText(r), r.ok ? 3500 : 8000)); } },
    // a quién se le preguntaría en «Mirar más allá»: su nombre, si lo eligió quien mira, y si ahora responde el respaldo
    locked: () => kLock,
    // la fee de «¿Y si sube la fee?» se señala en la leyenda, como la del asesor
    onRate: r => { if (r !== advRate) { advRate = r; if (!pinned) legendMark(null); } },
    server: () => (demo || kLock ? null : (s => ({ ...s, pub: s.pub || s.backup }))(srv())),      // pub: ¿se consulta un servidor público? (ahora o por respaldo)
    onOpen: () => { if (guideOpen()) showGuide(false); report?.close(); $('txv-back').hidden = !backReport; $('txv-route').hidden = true; $('txv-locate').hidden = true; },      // la guía y una tx nunca a la vez
    onClose: () => { unpin(); scene.setHover(null); queueMicrotask(() => { if (!txv.isOpen) backReport = null; }); },      // al cerrar no queda nada seleccionado en el lienzo
    keyboard: () => kbd,
    onImage: () => openShot('tx'),
    watch: { has: id => !!watch?.has(id), info: id => watch?.info(id), toggle: (id, info) => watch.toggle(id, info) },
    learn: () => !!learn?.on,
    // enlace para compartir: sin ?api= salvo que sea el servidor público; un nodo propio no se filtra
    shareUrl: txid => viewUrl(txid),
    usd: () => usd, proj: () => proj, tip: () => chain[0]?.height, viewing: () => viewing,
    findBlock: hash => chain.find(b => b.id === hash),
    showBlock: meta => { if (meta.id !== viewing?.id) showBlock(meta); },
  });
  return txv;
});
$('scene').addEventListener('pointerdown', () => {
  if (!kLock && navigator.onLine !== false) needTx().catch(() => {});
}, { passive:true });
let txv = {
  isOpen: false, txid: null,
  // (la misma comprobación que hace tx.js: en la demo solo existen las txs dibujadas)
  open(txid, o) {
    const id = String(txid || '').toLowerCase();
    if (!(demo ? scene.find(id, false) : TXID.test(id))) return false;
    const request = ++requestedTx;
    needTx().then(panel => { if (!kLock && request === requestedTx) panel.open(id, o); }, loadFail);
    return true;
  },
  close() {}, recolor() {}, card: () => null, onWatch() {}, onPush() {}, onLearn() {}, onProjected() {}, onBlock() {}, tick() {},
};
closeTx = () => { if (txv.isOpen) txv.close(); };
addEventListener('popstate', () => {               // atrás/adelante del navegador: la URL manda
  const t = new URLSearchParams(location.search).get('tx');
  if (t && txv.open(t, { push: false })) return;
  const back = !!backReport; txv.close({ history: false });
  if (back) returnToReport();
});

// ---------- tooltip (al pasar el ratón o al recorrer con el teclado) ----------
const tip = $('tip'), cv = $('scene');
let pinned = null;
function status(e) {                                // [clase, texto]: en qué punto del camino está la tx
  switch (scene.where(e)) {
    case 'coinbase': return ['ok', '⛏ Coinbase'];
    case 'block': return ['ok', T`✓ Bloque #${nf.format(scene.block.meta?.height)}`];
    case 'next': return ['next', T`▸ Próximo bloque`];
    case 'likely': return ['next', T`▸ Próximo bloque (probable)`];
    case 'wait': return ['wait', T`◂ En cola`];
    default: return ['wait', T`Sin confirmar`];
  }
}
function tipNodes(e) {
  if (e.unknown) return [el('div', 't-rate', T`Dato no disponible`), el('p', 't-fig', T`Este servidor no da el tamaño de las txs.`)];
  if (e.ghost) {                                    // la tx fantasma del asesor: no existe, solo marca el sitio
    const chip = el('i'); chip.style.background = e.col;
    return [el('div', 't-rate', null, chip, el('b', '', fmtRate(e.rate), el('small', '', ' sat/vB')), el('em', '', T`tu tx`)),
      el('p', 't-fig', `${nf.format(Math.round(e.vsize))} vB · ${nf.format(e.fee)} sats`), el('span', 'st wait', T`Simulada: aquí caería`)];
  }
  const r = e.rate, tag = e.coinbase ? '' : Math.round(r) === 21 ? '21 · respect' : r >= 50 ? T`🔥 con prisa` : r > 0 && r <= 0.2 ? '🐢 hodler' : '';
  const [cls, txt] = status(e), chip = el('i'), eta = etaFor(e), tags = flagTags(e.flags);
  chip.style.background = e.col;
  return [
    el('div', 't-rate', null, chip, el('b', '', e.coinbase ? 'coinbase' : fmtRate(r), e.coinbase ? '' : el('small', '', ' sat/vB')), tag ? el('em', '', tag) : ''),
    el('p', 't-fig', [`${nf.format(Math.round(e.vsize))} vB`, e.value != null ? fmtBTC(e.value) : ''].filter(Boolean).join(' · ')),
    !e.coinbase && e.fee > 0 ? el('p', 't-fig', [T`fee ${nf.format(e.fee)} sats`, usd ? `≈ ${fmtUSD(e.fee / 1e8 * usd)}` : ''].filter(Boolean).join(' · ')) : '',
    tags.length ? el('p', 't-fig', tags.join(' · ')) : '',
    el('span', 'st ' + cls, txt),
    eta ? el('span', 't-eta', null, el('b', '', eta[0]), ` ${eta[1]} · `, el('i', '', T`estimado`)) : '',
  ].filter(Boolean);
}
// Cuándo podría confirmarse una tx del mempool, con lo que la página ya sabe (la plantilla del
// próximo bloque y los bloques estimados): ninguna petición. Es una media, no una promesa: los
// bloques salen cuando salen, y la cola cambia. Más allá de lo estimado no se da hora.
function etaFor(e) {
  if (e.where === 'block' || e.coinbase || e.ghost) return null;
  const w = scene.where(e), n = proj.length;
  const mins = k => { const m = k * 10; return m < 60 ? `≈ ${m} min` : `≈ ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
  if (w === 'next' || w === 'likely') return [mins(1), T`de media`];
  if (w !== 'wait' || !n || demo) return null;       // la demo no simula la cola más allá del próximo bloque
  let i = proj.findIndex(p => e.rate >= (p.feeRange?.[0] ?? p.medianFee));
  if (i === 0) i = 1;                                // por fee entraría, pero no está en la plantilla: como pronto, el siguiente
  if (i < 0) i = n - 1;                              // paga menos que todo lo estimado: al fondo
  const last = proj[n - 1];
  if (i >= n - 1 && n > 1 && last.blockVSize > 1.5e6) return [T`+${nf.format(n - 1 + Math.ceil(last.blockVSize / 1e6))} bloques`, T`sin hora`];
  return [mins(i + 1), T`bloque +${i + 1}`];
}
function placeTip(x, y) {
  const w = tip.offsetWidth, h = tip.offsetHeight;
  const W = innerWidth / pageZoom, H = innerHeight / pageZoom;      // todo en px de CSS (con zoom de página, la ventana mide menos)
  tip.style.left = Math.max(8, Math.min(x + 16, W - w - 8)) + 'px';
  tip.style.top = (y + 16 + h > H - 8 ? Math.max(8, y - h - 12) : y + 16) + 'px';
}
function showTip(e, x, y) {
  const fresh = tip.hidden;
  tip.hidden = false;
  tip.replaceChildren(...tipNodes(e));
  tip.style.setProperty('--c', e.col);
  if (fresh && !reduce.matches) { tip.classList.remove('in'); void tip.offsetWidth; tip.classList.add('in'); }
  placeTip(x, y);
  legendMark(e.coinbase || e.unknown ? null : e.rate);
}
function hideTip() { tip.hidden = true; legendMark(null); }
function entScreen(e) { const r = cssBox(cv), p = scene.screenOf(e); return [r.left + p.x + p.s / 2, r.top + p.y + p.s / 2]; }
// con el teclado la tx queda «fijada» (se recorre con las flechas) y se anuncia a los lectores de pantalla
function pin(e) {
  pinned = e; scene.select(e); scene.zoomReveal(e);
  showTip(e, ...entScreen(e));
  $('sr').textContent = e.unknown ? T`Este servidor no da el tamaño de las txs.` : T`${e.coinbase ? T`Coinbase` : fmtRate(e.rate) + ' sat/vB'}, ${nf.format(Math.round(e.vsize))} vB. ${status(e)[1].replace(/^[^\wÀ-ÿ]+/, '')}. Enter para abrirla.`;
}
function unpin() { pinned = null; scene.select(null); hideTip(); }
let kbd = false, kbEnt = null, compareA = null;                      // ¿se maneja con el teclado? · la tx abierta desde él
function entAt(ev, tol) { const r = cv.getBoundingClientRect(), z = pageZoom; return scene.hit((ev.clientX - r.left) / z, (ev.clientY - r.top) / z, tol); }
function openTx(e) { if (kLock) return; kbEnt = kbd ? e : null; unpin(); if (!e.ghost) txv.open(e.id); }

// ---------- lupa: rueda, pellizco o + − 0; arrastrar para moverse; «1×» para volver ----------
// Amplía un panel (mempool o bloque) repintando sus cuadrados, con un minimapa en la esquina (scene.js).
// Con el dedo (arrastrar, pellizcar, inercia) lo lleva touch.js, que llega aparte: sus reglas, allí.
const zm = $('zm'), cvXY = p => { const r = cv.getBoundingClientRect(), z = pageZoom; return [(p.clientX - r.left) / z, (p.clientY - r.top) / z]; };
let zPanel = 'pool', zDrag = null, zMoved = false, finger = false;      // último panel bajo el puntero · arrastre con ratón · ¿hubo arrastre? (ese clic no abre nada) · ¿lo último fue un dedo?
// «+» y «−» a la vista junto al mosaico, en pantallas táctiles: la lupa sin gesto que aprender (y aunque los gestos
// no llegaran). Solo para el mempool; con el cubo ampliado manda su «1×». Se apagan un poco cuando no se usan.
const zc = $('zc'), coarse = matchMedia('(pointer:coarse)');
let zcT = 0;
function zcWake() { zc.classList.remove('idle'); clearTimeout(zcT); zcT = setTimeout(() => zc.classList.add('idle'), 4000); }
function placeZc() {
  const Z = scene.zoom, R = scene.zoomRect('pool');
  const show = (coarse.matches || navigator.maxTouchPoints > 0) && !kiosk && !kLock && !!R && scene.canZoom('pool') && !(Z && (Z.quiet || Z.which !== 'pool'));
  if (zc.hidden !== !show) { zc.hidden = !show; if (show) zcWake(); }
  if (!show) return;
  $('zc-out').hidden = !Z;
  // dónde, con la geometría real de la escena (ctlSpot en scene.js): en vertical, justo por debajo de la línea del
  // corte y de sus etiquetas, a la derecha; nunca sobre «PRÓXIMO BLOQUE ▾», «▴ EN ESPERA», la línea, el «1×» (arriba
  // a la izquierda, con su sitio guardado aunque aún no esté) ni el minimapa. Un dedo que cae en un botón ya no es del
  // lienzo: lejos del centro, donde suelen posarse los de un pellizco. Anclados por la derecha, «+» no se mueve cuando
  // aparece «−» a su izquierda: tocarlo dos veces seguidas acerca dos veces.
  const p = scene.ctlPlace(R);
  const x = Math.round(cv.clientWidth - p.x - 94) + 'px', y = p.y + 'px';
  if (zc.style.right !== x) zc.style.right = x;
  if (zc.style.top !== y) zc.style.top = y;
}
$('zc-in').onclick = () => { zoomBy(1.5, 'pool'); zcWake(); };
$('zc-out').onclick = () => { zoomBy(1 / 1.5, 'pool'); zcWake(); };
cv.addEventListener('pointerdown', ev => { if (ev.pointerType !== 'mouse' && !zc.hidden) zcWake(); }, { passive: true });
addEventListener('resize', () => requestAnimationFrame(() => placeZc()));      // (al girar: con la escena ya recolocada)
scene.onAnchorLost = e => {
  if (e?.where === 'block') {
    note(T`Confirmada · Ver en el bloque`, 9000, () => locateInBlock(e.id));
  }
  else note(T`La transacción ya no está en la muestra.`);
};
scene.onZoom = Z => {
  placeZc();
  zm.hidden = !Z || !!Z.quiet; cv.classList.toggle('zoomed', !!Z && !Z.quiet);
  if (!Z) { cv.style.cursor = ''; zm.classList.remove('tch', 'pulse'); return; }
  if (Z.quiet) return;                              // la cámara: sin controles
  const R = scene.zoomRect();
  $('zm-z').textContent = fix(Z.z, Z.z < 10 ? 1 : 0) + '×';
  zm.classList.toggle('sm', R.w < 220);            // panel pequeño (el cubo en un móvil): solo el botón
  zm.style.left = R.x + (R.w < 220 ? 4 : 8) + 'px'; zm.style.top = R.y + (R.w < 220 ? 4 : 8) + 'px';
  if (!pinned) hideTip();
};
function zoomSet(which, z, ax, ay) {                 // la lupa de `which` a z× (≤ 1 la quita), con (ax, ay) quieto
  if (kLock || kiosk) return;
  cineStop();
  if (live) setLive(false);
  if (scene.zoom && scene.zoom.which !== which) scene.setZoom(null);
  scene.setZoom(which, z, ax, ay);
  if (pinned && scene.zoom) scene.zoomReveal(pinned);
}
function zoomBy(f, which, ax, ay) {
  if (kLock || kiosk) return;
  cineStop();
  which ||= scene.zoom?.which || zPanel;
  zoomSet(which, (scene.zoom?.which === which ? scene.zoom.z : 1) * f, ax, ay);
}
$('zm-1').onclick = () => { scene.setZoom(null); if (kbd || !finger) cv.focus({ preventScroll: true }); };      // (con el dedo no hay foco que devolver, y en iOS el lienzo enfocado por script se queda con su marco)
cv.addEventListener('wheel', ev => {
  if (kLock || kiosk) return;
  const [x, y] = cvXY(ev), w = scene.panelAt(x, y);
  if (!w) return;
  ev.preventDefault();
  zoomBy(Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 0.05 : ev.ctrlKey ? 0.01 : 0.0016)), w, x, y);
}, { passive: false });
cv.addEventListener('pointerdown', ev => {
  zMoved = false;
  if (ev.pointerType !== 'mouse' || ev.button !== 0 || !scene.zoom || scene.zoom.quiet) return;
  if (scene.panelAt(...cvXY(ev)) !== scene.zoom.which) return;
  zDrag = { x: ev.clientX, y: ev.clientY, on: false }; cv.setPointerCapture(ev.pointerId);
});
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { if (zDrag?.on) { zMoved = true; cv.style.cursor = ''; } zDrag = null; });
cv.addEventListener('pointermove', ev => {
  if (ev.pointerType !== 'mouse') return;
  zPanel = scene.panelAt(...cvXY(ev)) || zPanel;
  if (zDrag) {                                      // arrastrar con la lupa puesta mueve lo que se ve
    const dx = (ev.clientX - zDrag.x) / pageZoom, dy = (ev.clientY - zDrag.y) / pageZoom;
    if (!zDrag.on && Math.hypot(dx, dy) < 4) return;
    zDrag.on = true; zDrag.x = ev.clientX; zDrag.y = ev.clientY;
    scene.panZoom(dx, dy); scene.setHover(null); cv.style.cursor = 'grabbing'; if (!pinned) hideTip();
    return;
  }
  const e = entAt(ev);
  scene.setHover(e);
  cv.style.cursor = e ? 'pointer' : scene.zoom && scene.panelAt(...cvXY(ev)) === scene.zoom.which ? 'grab' : '';
  if (pinned) return;
  if (e) showTip(e, ev.clientX / pageZoom, ev.clientY / pageZoom); else hideTip();
});
cv.addEventListener('pointerleave', () => { scene.setHover(null); if (!pinned) hideTip(); });
// clic o toque sobre un cuadrado: su vista de transacción
cv.addEventListener('click', ev => {
  if (!ev.shiftKey || zMoved || kLock) return;
  const e = entAt(ev,0);
  if (e && ev.shiftKey && !e.ghost && !e.coinbase && !kLock) {
    const a = compareA && scene.find(compareA,false)?.e;
    if (!a || a === e) {
      compareA = e.id; scene.labelsOn = [[e.id,'A']]; scene.dirty = true;
      note(T`A seleccionada · Mayús + clic para elegir B`);
    } else {
      compareA = null;
      openExplore(a,e);
    }
    ev.stopImmediatePropagation();
  }
});
cv.addEventListener('click', ev => {
  if (zMoved) { zMoved = false; return; }           // era el final de un arrastre de la lupa
  const e = entAt(ev, ev.pointerType === 'mouse' ? 0 : 12);
  if (e) openTx(e); else unpin();
});
document.addEventListener('pointerdown', ev => { if (pinned && ev.target !== cv) unpin(); });
// Táctil (touch.js): arrastrar mueve el mosaico (entra en la lupa si no estaba), pellizcar la pone y la quita, y
// deslizar deprisa y en horizontal sobre el cubo pasa al bloque anterior o al siguiente (como ← →). Un toque
// sigue siendo el `click` de siempre: abre la tx al momento.
// Los oyentes del lienzo se ponen aquí, al arrancar, y no cuando llega touch.js: Safari en iPhone decide al posarse
// el dedo si ese gesto se le cuenta a la página y si se le puede quitar al navegador, según los oyentes que el
// lienzo tenga EN ESE MOMENTO (uno puesto a medio gesto no cuenta). touch.js (lo que hace cada evento) se pide al
// arrancar en un aparato táctil y, si no, con el primer toque en cualquier sitio; con ratón o teclado, nunca.
// El lienzo empieza con `touch-action:manipulation` y pasa a los suyos (`.tk` → `touch-action:none`) en cuanto
// touch.js está cargado sin fallos (en iOS, esperar a un gesto «probado» dejaba que el navegador se llevara el
// primero). Si el archivo no llega o falla, o si la página está ampliada por el navegador, vuelve a los del
// navegador. La página en sí no se amplía con el dedo (style.css, «una app, no una página»): el pellizco es de la
// lupa en cualquier punto de la escena (fuera de los paneles, el más cercano). Lo que pasa queda en el diagnóstico
// (Ajustes → App → «Copiar diagnóstico», líneas Touch, Page y Scene) y, con ?debug=1, en window.__touch().
// TD: la cuenta de esta visita, sin identificadores (solo números, estados y el tipo de elemento tocado).
const TD = { mod: 'no', err: '', errs: 0, start: 0, move: 0, end: 0, cancel: 0, pcancel: 0, prevented: 0, sync: null, last: '', why: '', lastWhy: '', at: '', cover: 0, coverAt: '', ok: 0 };
// PG: lo mismo fuera del lienzo (línea Page): toques, el último elemento tocado y qué se hizo con él (native: lo
// llevó el navegador; pull: el tirón de la cabecera; sheet: bajar una hoja), cuántas veces se pidió ampliar la página
// (gs) o se encontró ampliada (pz), y la cuenta de cada decisión de pull.js y sheet.js.
const PG = { start: 0, at: '', dec: '', gs: 0, pz: 0, mods: {}, sheet: {}, pull: {} };
const pgLog = k => (d, name) => { PG.dec = `${k}:${name ? name + '.' : ''}${d}`; PG[k][d] = (PG[k][d] || 0) + 1; };
const pageZoomed = () => (window.visualViewport?.scale || 1) > 1.01;      // ampliada por el navegador (al entrar en un campo, o si no hizo caso): sus gestos mandan
const tDesc = n => (n instanceof Element ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\s+/)[0] : '') : n === document ? 'document' : n === window ? 'window' : '?');
let tmod = null, tFirst = null, tBroken = false, tProven = false, pulsed = false;
const SCENE_TOP = '.plabel, #note';                   // lo que hay encima del lienzo y también es «la escena» para el dedo
{
  const near = (R, x, y, m) => !!R && x >= R.x - m && x <= R.x + R.w + m && y >= R.y - m && y <= R.y + R.h + m;
  let lens, magnified;
  function magnify(p, pick) {
    if (!p) {
      lens?.remove(); scene.setHover(null);
      if (pick && magnified && scene.isLive(magnified)) openTx(magnified);
      magnified = null; return;
    }
    if (kLock || pageZoomed()) return false;
    const e = scene.hit(p.x,p.y,3);
    if (!e && !lens?.isConnected) return false;
    magnified = e;
    scene.setHover(e);
    lens ||= el('canvas','precision');
    if (!lens.isConnected) { lens.width = lens.height = 224; lens.setAttribute('aria-hidden','true'); cv.after(lens); }
    lens.style.left = Math.max(6,Math.min(scene.W-118,p.x-56))+'px';
    lens.style.top = (p.y>148 ? p.y-146 : Math.min(scene.H-118,p.y+46))+'px';
    const c = lens.getContext('2d'), d=scene.dpr;
    c.fillStyle='#0c0c10'; c.fillRect(0,0,224,224);
    c.drawImage(cv,(p.x-14)*d,(p.y-14)*d,28*d,28*d,0,0,224,224);
    c.strokeStyle='#fff'; c.lineWidth=3;
    c.beginPath(); c.arc(112,112,13,0,Math.PI*2); c.stroke();
    c.fillStyle='#090a10ee'; c.fillRect(0,150,224,74);
    c.fillStyle='#fff'; c.font='bold 21px monospace'; c.textAlign='center';
    c.fillText(e && !e.unknown && !e.coinbase ? fmtRate(e.rate)+' sat/vB':'—',112,181);
    return true;
  }
  const env = {
    lens: magnify,
    cv, xy: cvXY, still: () => reduce.matches,
    step: d => { tProven = true; TD.ok++; stepBlock(d); },
    set: (w, z, ax, ay) => { zoomSet(w, z, ax, ay); if (scene.zoom && !scene.zoom.quiet) { tProven = true; TD.ok++; } },
    // el panel ampliable bajo el dedo o, fuera de ellos, el más cercano: en el lienzo no hay rincones muertos
    panel: (x, y) => {
      if (kLock || kiosk) { TD.why = 'kiosk'; return null; }
      if (pageZoomed()) { TD.why = 'page-zoom'; return null; }
      const hit = scene.panelAt(x, y);
      if (hit) { if (scene.canZoom(hit)) return hit; TD.why = 'small'; return null; }
      let best = null, bd = Infinity;
      for (const w of ['block', 'pool']) {
        const R = scene.zoomRect(w); if (!R || !scene.canZoom(w)) continue;
        const d = Math.hypot(Math.max(R.x - x, 0, x - R.x - R.w), Math.max(R.y - y, 0, y - R.y - R.h));
        if (d < bd) { bd = d; best = w; }
      }
      if (!best) TD.why = 'small';
      return best;
    },
    onBlock: (x, y) => !kLock && !pageZoomed() && scene.zoom?.which !== 'block' && near(scene.blockRect, x, y, 8),
    zoom: () => (scene.zoom && !scene.zoom.quiet ? scene.zoom : null),
    pan: (dx, dy, soft) => { if (scene.zoom && !scene.zoom.quiet) scene.panZoom(dx, dy, soft); return scene.zoomOver(); },
    moved: () => { zMoved = true; },
    // los rótulos sobre el lienzo (sus botones, la nota pasajera) no lo cortan: un dedo posado en ellos cuenta
    over: e => !!e?.closest?.(SCENE_TOP),
    entered: () => { zm.classList.add('tch'); if (!pulsed) { pulsed = true; zm.classList.add('pulse'); } },      // el «1×», a tamaño de dedo; la primera vez, late
  };
  const tErr = e => { TD.errs++; TD.err = String(e?.message || e).split(location.origin).join('').replace(/[\u0000-\u001f"]/g, ' ').slice(0, 120); };
  const load = once(async () => {
    try { const m = await import('./touch.js'); tmod = m.createTouch({ ...env, first: tFirst }); TD.mod = 'ok'; syncTouch(); }
    catch (e) { TD.mod = 'error'; tErr(e); syncTouch(); throw e; }      // (once: el siguiente toque lo vuelve a pedir)
  });
  // un gesto que acaba: lo que fue, y si el lienzo ya puede quedarse con los gestos
  const done = () => { const r = tmod?.last; if (r) { TD.last = r; if (r === 'dead') TD.lastWhy = TD.why || 'outside'; } syncTouch(); };
  function onTouch(ev) {
    const k = ev.type;
    if (k === 'touchstart') { TD.start++; TD.why = ''; tBroken = false; if (TD.sync == null) TD.sync = !!ev.cancelable; }
    else TD[k === 'touchmove' ? 'move' : k === 'touchend' ? 'end' : 'cancel']++;
    if (!tmod) {                                         // aún no ha llegado: el toque que lo pide sigue desde donde empezó
      if (k === 'touchstart' && !kLock) { tFirst = ev; load().catch(() => {}); }
      else if (k !== 'touchmove' && !ev.touches?.length) tFirst = null;      // (ese gesto ya acabó: no hay nada que seguir)
      return;
    }
    if (tBroken) return;                                 // falló a medio gesto: el resto es del navegador
    let take = false;
    try { take = tmod.handle(ev); } catch (e) { tBroken = true; tProven = false; tErr(e); syncTouch(); return; }
    if (take && ev.cancelable) { ev.preventDefault(); TD.prevented++; }
    if ((k === 'touchend' || k === 'touchcancel') && !ev.touches?.length) done();
  }
  for (const n of [cv, ...document.querySelectorAll(SCENE_TOP)]) {
    for (const k of ['touchstart', 'touchmove', 'touchend']) n.addEventListener(k, onTouch, { passive: false });
    n.addEventListener('touchcancel', onTouch, { passive: true });
  }
  // Safari: si el pellizco es de la lupa, la página no se amplía con él
  for (const k of ['gesturestart', 'gesturechange']) cv.addEventListener(k, ev => { try { if (tmod && !tBroken && tmod.handle(ev) && ev.cancelable) { ev.preventDefault(); if (ev.type === 'gesturestart') PG.gs++; } } catch (e) { tErr(e); } }, { passive: false });
  cv.addEventListener('pointercancel', () => { TD.pcancel++; }, { passive: true });
  const opt = { capture: true, passive: true };
  // el primer toque en cualquier sitio trae el archivo (si no llegó al arrancar); y qué hay bajo el dedo, por si
  // algo tapara el lienzo (solo el tipo de elemento)
  addEventListener('touchstart', ev => {
    const t = ev.touches?.[0];
    if (!TD.at) TD.at = tDesc(ev.target);
    if (ev.target !== cv) { PG.start++; PG.at = tDesc(ev.target); PG.dec = env.over(ev.target) ? 'scene' : 'native'; }
    if (t && ev.target !== cv) { const r = cv.getBoundingClientRect(); if (t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom) { TD.cover++; TD.coverAt = tDesc(ev.target); } }
    if (!tmod && !kLock) load().catch(() => {});
  }, opt);
  if (!kLock && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window)) setTimeout(() => { if (!kLock) load().catch(() => {}); }, 0);
  addEventListener('pointerdown', ev => { finger = ev.pointerType === 'touch'; }, opt);
  window.visualViewport?.addEventListener('resize', () => syncTouch());
}
// ¿El lienzo se queda con los gestos (touch-action:none) o los deja al navegador (manipulation)? Ver arriba.
function syncTouch() {
  const own = !!tmod && !tBroken && !kLock && !kiosk && !pageZoomed();
  if (own !== cv.classList.contains('tk')) cv.classList.toggle('tk', own);
  // sin touch.js (no llegó o falló) no hay lupa con el dedo: la página vuelve a ampliarse con dos dedos, como antes
  document.documentElement.classList.toggle('tkx', TD.mod === 'error' || tBroken);
}
// La lupa propia pertenece al lienzo. Las hojas y los controles conservan el zoom nativo.
if (navigator.maxTouchPoints > 0 && coarse.matches) {
  const root = document.documentElement, pz = () => { const z = pageZoomed(); if (z && !root.classList.contains('pz')) PG.pz++; root.classList.toggle('pz', z); };
  window.visualViewport?.addEventListener('resize', pz); pz();
}
// Qué ha pasado con el dedo en esta visita (diagnóstico y ?debug=1)
function touchInfo() {
  const vv = window.visualViewport, n = x => +(+x || 0).toFixed(2);
  // iter: ¿la TouchList de este navegador se puede recorrer con for…of? (hasta 0.4.0, touch.js lo daba por hecho)
  return { ...TD, ta: getComputedStyle(cv).touchAction, own: cv.classList.contains('tk'), proven: tProven, pts: navigator.maxTouchPoints | 0, standalone: standalone(),
    iter: typeof TouchList !== 'undefined' && TouchList?.prototype ? Symbol.iterator in TouchList.prototype : null,
    vv: vv ? `${n(vv.width)}×${n(vv.height)}@${n(vv.scale)}` : '—', inner: `${innerWidth}×${innerHeight}`, dpr: n(devicePixelRatio || 1),
    canPool: scene.canZoom('pool'), canBlock: scene.canZoom('block'), zoom: scene.zoom ? `${scene.zoom.which} ${n(scene.zoom.z)}×${scene.zoom.quiet ? ' cine' : ''}` : '' };
}
debugHook('__touch', touchInfo);
debugHook('__page', () => structuredClone(PG));
// teclado sobre el canvas: flechas para recorrer txs, Enter para abrir su vista.
// Solo si el foco llega con el teclado (un clic o un toque ya abren la tx que tocan). No se
// pregunta a :focus-visible: en iOS un focus() por script lo da por bueno aunque vengas de un
// toque, y quedaba una tx «seleccionada». Se lleva la cuenta de con qué se está manejando.
addEventListener('keydown', ev => { if (!/^(Shift|Control|Alt|Meta)$/.test(ev.key)) kbd = true; }, true);
for (const t of ['pointerdown', 'touchstart']) addEventListener(t, () => { kbd = false; }, { capture: true, passive: true });
const alive = e => !!e && !e.dead && (e.where === 'block' ? scene.block.ents.includes(e) : scene.pool.get(e.id) === e);
cv.addEventListener('focus', () => {
  if (pinned || !kbd) return;
  const e = alive(kbEnt) ? kbEnt : scene.block.ents[1] || scene.poolArr[0];      // al volver de una tx, la misma
  if (e) pin(e);
});
cv.addEventListener('blur', () => unpin());
cv.addEventListener('keydown', ev => {
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
  if (dir) {
    if (!pinned && !dir[1]) return;                 // sin una tx señalada, ←/→ pasan de bloque (lo lleva el documento)
    ev.preventDefault();
    const cur = pinned || scene.block.ents[1];
    const n = cur && scene.neighbor(cur, ...dir);
    if (n) pin(n);
  } else if (ev.key === 'Enter' && pinned) { ev.preventDefault(); openTx(pinned); }
});

// ---------- buscador de txid ----------
const narrow = matchMedia('(max-width:760px)');
$('search').addEventListener('submit', ev => {
  ev.preventDefault();
  find($('q').value);
  qAct.hidden = true;
});
// Con un txid entero en la caja (p. ej. recién pegado) se ofrece «Ver» o «★ Seguir» de una vez.
// Nada se consulta hasta que eliges.
const qAct = $('q-act'), qTxid = () => { const v = $('q').value.trim().toLowerCase(); return /^[0-9a-f]{64}$/.test(v) && !/^0{8}/.test(v) ? v : null; };
$('q').addEventListener('input', () => { qAct.querySelector('span').textContent = 'txid'; $('q-follow').hidden = discrete; qAct.hidden = demo || !qTxid(); recShow(); });
// Recientes (lb.recent): lo último que abriste desde el buscador, solo txids y alturas, como mucho 8.
// Se quedan en este navegador (no van en la copia de seguridad) y se borran con un toque.
// No se consulta nada hasta que eliges una.
const qRec = $('q-rec'), REC_MAX = 8, recOk = v => typeof v === 'string' && (/^[0-9a-f]{64}$/.test(v) || /^\d{1,8}$/.test(v));
function recList() { if (discrete) return []; try { const a = JSON.parse(store.get('lb.recent') || '[]'); return Array.isArray(a) ? a.filter(recOk).slice(0, REC_MAX) : []; } catch { return []; } }
function recAdd(v) { if (discrete || demo || !recOk(v)) return; store.set('lb.recent', JSON.stringify([v, ...recList().filter(x => x !== v)].slice(0, REC_MAX))); }
function recShow() {
  const list = $('q').value ? [] : recList();
  if (!list.length) { qRec.hidden = true; qRec.replaceChildren(); return; }      // sin recientes, nada: la caja ya dice qué se puede buscar
  qRec.hidden = false;
  const wipe = el('button', 'q-rec-x', T`Borrar`); wipe.type = 'button'; wipe.title = T`Borrar las búsquedas recientes de este navegador`;
  wipe.onclick = () => { store.del('lb.recent'); recShow(); $('q').focus(); };
  qRec.replaceChildren(el('div', 'q-rec-h', null, el('span', '', T`Recientes`), wipe), ...list.map(v => {
    const b = el('button', 'q-rec-i num', v.length === 64 ? `${v.slice(0, 10)}…${v.slice(-8)}` : '#' + nf.format(+v), el('small', '', v.length === 64 ? 'tx' : T`bloque`));
    b.type = 'button'; b.onclick = () => { $('q').value = v; qRec.hidden = true; find(v); };
    return b;
  }));
}
$('q').addEventListener('focus', recShow);
qRec.addEventListener('pointerdown', ev => ev.preventDefault());       // el foco sigue en la caja
$('search').addEventListener('keydown', ev => {                        // ↓ ↑ recorren las recientes
  if ((ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') || qRec.hidden) return;
  const bs = [...qRec.querySelectorAll('.q-rec-i')], i = bs.indexOf(document.activeElement), n = ev.key === 'ArrowDown' ? i + 1 : i - 1;
  ev.preventDefault();
  (n < 0 || n >= bs.length ? $('q') : bs[n]).focus();
});
qAct.addEventListener('pointerdown', ev => ev.preventDefault());       // el foco sigue en la caja (y esto, a la vista)
$('q-follow').onclick = () => {
  const id = qTxid();
  if (!id) return;
  if (!watch) return whenUi(() => $('q-follow').click());
  const r = watch.follow(id);
  if (r === 'full') { note(T`Máximo ${watch.max} txs seguidas: quita alguna.`); return; }
  if (r === 'off') return;
  if (!toldPriv && !store.get('lb.priv')) { store.set('lb.priv', '1'); note(T`${hostTxt()} ve lo que sigues.`); } else if (r === 'on') note(T`★ La sigues: te aviso aquí cuando se confirme`);
  toldPriv = true;
  $('q').value = ''; qAct.hidden = true; $('q').blur();
  whenUi(() => follow.open());
};
// Un solo buscador: txid, altura o hash de bloque, y también una dirección, una xpub o un descriptor (esos
// van a «Direcciones», que los comprueba allí: aquí no se pide nada). Solo consulta al enviar.
let finding = 0, toldPriv = false;
// 'addr' · 'key' (xpub o descriptor) · 'secret' (una clave privada) · null. Sin red: solo se mira la forma.
function qKind(v) {
  if (!v || v.length > 4000 || /^[0-9a-f]{64}$/i.test(v)) return null;
  if (secretIn(v)) return 'secret';
  const a = parseAddress(v);
  if (a.ok) return 'addr';
  if (a.why === 'wif' || a.why === 'xprv') return 'secret';
  return keyKind(v) ? 'key' : null;
}
const qSay = why => {
  const input = $('q');
  if (document.activeElement === input) { const m = el('p', 'q-rec-0 bad', why); m.setAttribute('role', 'alert'); qRec.replaceChildren(m); qRec.hidden = false; } else note(why, 7000);
};
// «Pegar»: lee el portapapeles solo con tu toque; si el navegador no deja, no pasa nada (se pega a mano)
const qPaste = $('q-paste');
qPaste.hidden = !navigator.clipboard?.readText;
qPaste.addEventListener('pointerdown', ev => ev.preventDefault());     // el foco no cambia de sitio (ni sale el teclado)
qPaste.onclick = async () => {
  let t = '';
  try { t = String(await navigator.clipboard.readText() || '').trim().slice(0, 4000); } catch { return; }
  if (!ui) { try { await loadUi(); } catch { loadFail(); return; } }      // qKind necesita addr.js
  if (!t) return;
  const input = $('q');
  if (qKind(t) === 'secret') { input.value = ''; qSay(addrWhy('xprv')); return; }     // una clave privada no llega ni a la caja
  input.value = t; input.classList.remove('bad');
  qAct.hidden = demo || !qTxid(); recShow();
  const kind = qKind(t);
  const label = kind === 'key' ? T`Carteras` : kind === 'addr' ? T`Dirección` :
    /^\d{1,8}$/.test(t) ? T`Bloque` : /^[0-9a-f]{64}$/i.test(t) ? T`Tx o bloque` : null;
  if (label && !demo) {
    qAct.querySelector('span').textContent = label;
    $('q-follow').hidden = !qTxid() || discrete;
    qAct.hidden = false;
  }
};
for (const ev of ['input', 'blur']) $('q').addEventListener(ev, () => $('q').classList.remove('bad'));   // el rojo del error no se queda puesto
async function find(raw) {
  if (!ui) { try { await loadUi(); } catch { loadFail(); return; } }      // la vista de la tx, «Direcciones» y qKind llegan con «lo demás»
  // una dirección, una xpub o un descriptor: a «Direcciones», con lo pegado ya en su caja
  const kind = qKind(raw.trim());
  if (kind === 'secret') { $('q').value = ''; qAct.hidden = true; qSay(addrWhy('xprv')); return; }
  if (kind && discrete) { $('q').value = ''; note(T`Vista discreta`); return; }
  if (kind && addrs && !kLock) { $('q').value = ''; qAct.hidden = true; qRec.hidden = true; $('q').blur(); addrs.open(raw.trim()); return; }
  // también un enlace de la app (…?tx=<txid>) o de un explorador (…/tx/<txid>): se queda con el txid
  const low = raw.trim().toLowerCase(), link = /(?:[?&#]tx=|\/tx\/)([0-9a-f]{64})(?![0-9a-z])/.exec(low);
  const input = $('q'), q = link ? link[1] : low.replace(/^#/, '').replace(/(\d)[.,\s](?=\d{3}\b)/g, '$1');
  const isId = /^[0-9a-f]{64}$/.test(q), isH = /^\d{1,8}$/.test(q);
  if (!isId && !isH) {
    input.classList.remove('bad'); void input.offsetWidth; input.classList.add('bad');
    // el porqué, pegado a la caja (si el foco está en ella) y no en mitad de la escena; a un id casi entero se le dice cuánto le falta
    qSay(/^[0-9a-f]{9,}$/.test(q) ? T`Un txid tiene 64 caracteres: ese tiene ${q.length}.` : addrs ? T`Busca un txid, un bloque o una dirección.` : T`Busca un txid o un bloque.`);
    return;
  }
  // primera búsqueda: una línea, una vez. Lo que buscas lo ve el servidor al que preguntas.
  if (!demo && !toldPriv && !store.get('lb.priv')) { store.set('lb.priv', '1'); note(T`${hostTxt()} ve lo que buscas.`); }
  toldPriv = true;
  if (isH || /^0{8}/.test(q)) {                     // altura, o hash con pinta de bloque
    const my = ++finding, form = $('search');
    form.classList.add('busy');
    const ok = await openBlock(q);
    if (my === finding) form.classList.remove('busy');
    if (ok) { input.value = ''; input.blur(); document.activeElement?.closest?.('#q-rec')?.blur(); if (viewing?.height != null) recAdd(String(viewing.height)); if (txv.isOpen) txv.close(); return; }
    if (isH) { note(demo ? T`Ese bloque no está en la simulación.` : T`No encuentro ese bloque.`); return; }
  }
  if (txv.open(q)) { input.value = ''; recAdd(q); } // la vista dice dónde está (y la señala si está en pantalla)
  else note(T`No está en la simulación.`);          // modo demo: solo existen las txs dibujadas
}

// ---------- cabecera que se adapta ----------
// Las cifras nunca se cortan: si no caben, se pliegan primero las menos importantes
// (tras apretar los márgenes: ritmo de entrada; lema; fee a 1 h; Moscow time). Si aun así no caben (tableta), pasan a su propia fila.
const headerEl = document.querySelector('header'), statsEl = document.querySelector('.stats');
// (el nombre del servidor es lo primero que se pliega: queda en el tooltip de ⚙ y en Herramientas;
// mientras se usa el respaldo no se pliega nunca)
const FOLD = [headerEl, $('api-label'), $('donate-l'), statsEl.querySelector('.p3'), $('tagline'), statsEl.querySelector('.p2'), $('st-moscow')];
let fitQueued = false, fitW = -1;
const EARLY = { es: 1140, pt: 1120 };                       // hasta qué ancho acaba en dos filas (en y fr: 1060)
function fitHeader() {
  fitQueued = false;
  if (live) { headerEl.classList.remove('wrap'); return; }
  // Con el mismo ancho de ventana, lo primero que se aprieta (márgenes y nombre del servidor) no se
  // vuelve a soltar: si no, la cabecera bailaba unos píxeles cada vez que una cifra ganaba un dígito.
  const W = headerEl.clientWidth, keep = W === fitW ? FOLD.slice(0, 2).filter(el => el.classList.contains('fold')) : [];
  fitW = W;
  headerEl.classList.add('fit');                  // ya mide main.js: el CSS deja de suponer (style.css, header:not(.fit))
  headerEl.classList.remove('wrap');
  for (const el of FOLD) el.classList.toggle('fold', keep.includes(el));
  if (narrow.matches) return;                      // en móvil las cifras se desplazan en horizontal
  const fits = () => statsEl.scrollWidth <= statsEl.clientWidth + 1 && headerEl.scrollWidth <= headerEl.clientWidth + 1;   // (lo segundo: con la letra ampliada, los botones también empujan)
  const fold = () => {
    for (const el of FOLD) { if (fits()) break; el.classList.add('fold'); }
    if (!fits()) return false;
    // vuelve lo plegado que quepa, de lo más a lo menos importante
    for (let i = FOLD.length - 1; i >= 0; i--) {
      const el = FOLD[i];
      if (!el.classList.contains('fold') || keep.includes(el)) continue;
      el.classList.remove('fold');
      if (!fits()) el.classList.add('fold');
    }
    return true;
  };
  // Sin cifras todavía, la cabecera vacía cabe en una fila aunque luego no vaya a caber: a los anchos
  // en que siempre acaba en dos se pinta ya en dos, y no salta al llegar el primer dato.
  // Anchos medidos con cifras reales en es y en; pt y fr, por lo que se separan de ellos en la demo
  // (pt, 20 px menos que es; fr, igual que en). Las cifras llegan de una en una.
  const early = W <= (EARLY[getLang()] || 1060) && (!$('s-height').textContent || performance.now() < 8000);
  if (!early && fold()) return;
  for (const el of FOLD) el.classList.remove('fold');
  headerEl.classList.add('wrap');
  fold();
}
const queueFit = () => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(fitHeader); } };
const fitObs = new ResizeObserver(queueFit);
fitObs.observe(headerEl);
for (const st of statsEl.children) fitObs.observe(st);
new MutationObserver(queueFit).observe(statsEl, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
narrow.addEventListener('change', queueFit);
queueFit();

let noteTimer;
function notePlace() {
  const n = $('note');
  // en vertical va al pie del mosaico del mempool: ahí solo tapa cuadrados, ni la etiqueta del bloque ni la escala de fees
  const P = scene.vertical && !kiosk && scene.poolRect, C = P && $('scene').getBoundingClientRect();
  let y = P ? C.top + P.y + P.h - 8 : 0;
  // …y si una hoja (Informe, tx, Herramientas) sube por el centro, encima de ella: nunca sobre lo que se está leyendo
  if (P) for (const sh of sheets()) { const r = sh.getBoundingClientRect(); if (r.width && r.left < innerWidth / 2 && r.right > innerWidth / 2 && r.top - 8 < y) y = Math.max(C.top + 40, r.top - 8); }
  n.classList.toggle('low', !!P); if (P) n.style.setProperty('--y', Math.round(y) + 'px');
}
function sheets() { return [$('rep'), $('txv'), $('tools')]; }
{ // una hoja que se abre o se cierra con la nota puesta: la nota se recoloca (ahora y cuando la hoja acaba de subir)
  const mo = new MutationObserver(() => { if (!$('note').hidden) { notePlace(); setTimeout(notePlace, 340); } });
  for (const sh of sheets()) mo.observe(sh, { attributes: true, attributeFilter: ['hidden'] });
}
function note(msg, ms = 4200, action) {
  const n = $('note');
  if (action) {
    const b = el('button', '', msg);
    b.type = 'button'; b.onclick = () => { n.hidden = true; action(); };
    n.replaceChildren(b);
  } else n.textContent = msg;
  n.hidden = false;
  notePlace();
  n.classList.remove('go'); void n.offsetWidth; n.classList.add('go');
  clearTimeout(noteTimer); noteTimer = setTimeout(() => { n.hidden = true; }, ms);
}

// ---------- atajos ----------
let lastKey = '';
// ---------- Herramientas (botón de la cabecera) y paleta Ctrl+K: las mismas acciones ----------
// Enlace a lo que se ve ahora (tx, bloque), siempre limpio y sin servidor privado: ?api= solo
// viaja si es el público (mempool.space); un nodo propio o local nunca sale en un enlace.
function viewUrl(tx = txv.txid) {
  const q = new URLSearchParams();
  if (demo) q.set('demo', '1'); else if (base === PUBLIC_API) q.set('api', base);
  if (viewing && chain[0] && viewing.id !== chain[0].id) q.set('block', viewing.height);
  if (tx && !demo) q.set('tx', tx);
  if (colorMode === 'auto') q.set('color', 'auto');
  if (!live) q.set('view','explorer');
  const qs = q.toString();
  return location.origin + location.pathname + (qs ? '?' + qs : '');
}
// Diagnóstico para pedir ayuda: versión, tipo de servidor, estado y latencias, navegador y pantalla.
// Sin datos personales: la dirección de un servidor propio no se incluye (solo que es «propio»),
// ni txs seguidas, ni búsquedas, ni idioma o zona horaria.
function diagText() {
  const h = src.health?.() || {}, ua = String(navigator.userAgent || '').replace(/[\u0000-\u001f]/g, '').slice(0, 200);
  const server = demo ? T`demo (sin servidor)` : base === DEFAULT_API ? T`por defecto (${hostOf(base)})` : base === PUBLIC_API ? T`público (${hostOf(base)})` : T`propio (su dirección no se incluye)`;
  const ms = v => (v == null ? '—' : Math.round(v) + ' ms');
  return [
    `live-blocks ${VER}`,
    T`Servidor: ${server}${h.onBackup ? T` · ahora en el respaldo` : ''}`,
    T`Estado: ${demo ? 'demo' : ({ ok: T`conectado`, degraded: T`con problemas`, error: T`sin conexión`, connecting: T`conectando` })[connState] || connState}${demo ? '' : T` · WebSocket ${h.ws ? T`sí` : 'no'}${h.wsMs != null ? ` (${ms(h.wsMs)})` : ''} · REST ${ms(h.restMs)}${h.slow ? ' (lento)' : ''} · respaldo ${h.auto ? T`activado` : T`apagado`}`}`,
    T`Altura: ${chain[0] ? nf.format(chain[0].height) : '—'} · mempool en pantalla: ${nf.format(scene.pool.size)} txs`,
    T`Pantalla: ${innerWidth}×${innerHeight} @${+(devicePixelRatio || 1).toFixed(2)}x · ${Math.round(1000 / Math.max(1, scene.lag))} fps · tema ${theme === 'light' ? 'claro' : T`oscuro`} · paleta ${pal === 'cb' ? T`daltonismo` : 'normal'} · color ${colorMode === 'auto' ? T`adaptativo` : T`absoluto`}`,
    T`Preferencias del sistema: movimiento reducido ${reduce.matches ? T`sí` : 'no'} · más contraste ${matchMedia('(prefers-contrast:more)').matches ? T`sí` : 'no'} · táctil ${matchMedia('(pointer:coarse)').matches ? T`sí` : 'no'}`,
    T`Opciones: hitos ${hitos ? T`sí` : 'no'} · cometas ${comets ? T`sí` : 'no'} · sonido ${sound.on ? T`sí` : 'no'}${kiosk ? T` · modo pantalla` : ''}`,
    ((i, n) => T`Sonido: ${i.status} (audio ${i.state}${i.rate ? ` · ${i.rate} Hz` : ''}${i.session ? ` · sesión ${i.session}` : ''}${(i.style && i.style !== 'classic' ? ` · ${i.style}` : '') + (i.vol && i.vol !== 'normal' ? ` · vol ${i.vol}` : '')}${i.missed ? T` · ${i.missed} sin sonar` : ''}${i.err ? ` · ${i.err}` : ''}) · notificaciones: permiso ${notifyPerm()}${n ? T` · avisar ${n.want ? T`sí` : 'no'}` : ''} · service worker ${navigator.serviceWorker?.controller ? T`activo` : navigator.serviceWorker ? T`sin activar` : 'no'} · pantalla encendida ${awake?.held ? T`sí` : 'no'} · con la app cerrada ${!push?.can ? 'no' : !push.supported ? T`sin servidor` : push.active ? T`${push.count} txs` : T`apagado`}${push?.own ? T` (servidor propio)` : ''}`)(sound.info(), watch?.notify),
    T`Navegador: ${ua}`,
    ...diagTouch(),
  ].join('\n');
}
// El dedo y la escena, para saber sin cable por qué un gesto no hace nada o si la escena está viva. Es para quien
// lo lee al otro lado (como un registro: claves cortas y cifras, igual en todos los idiomas); sin identificadores:
// ni txids ni direcciones, solo cuentas, estados y el tipo de elemento tocado.
function diagTouch() {
  const i = touchInfo(), b = v => (v ? 1 : 0), s = ms => (ms == null ? '-' : ms < 1000 ? Math.round(ms) + 'ms' : Math.round(ms / 1000) + 's');
  const cnt = o => Object.entries(o).map(([k, v]) => k + v).join(',') || '-';
  return [
    `Touch: mod=${i.mod}${i.err ? ` err="${i.err}"` : ''} pts=${i.pts} iter=${i.iter == null ? '-' : b(i.iter)} standalone=${b(i.standalone)} vv=${i.vv} inner=${i.inner}@${i.dpr} ta=${i.ta} own=${b(i.own)} proven=${b(i.proven)} ok=${i.ok}`,
    `Touch ev: start=${i.start} move=${i.move} end=${i.end} cancel=${i.cancel} pcancel=${i.pcancel} prevented=${i.prevented} sync=${i.sync == null ? '-' : b(i.sync)} errs=${i.errs} last=${i.last || '-'}${i.last === 'dead' ? `(${i.lastWhy})` : ''} zoom=${i.zoom || '-'} can=${b(i.canPool)}${b(i.canBlock)} first=${i.at || '-'} cover=${i.cover}${i.cover ? `(${i.coverAt})` : ''}`,
    `Page: start=${PG.start} last=${PG.at || '-'}>${PG.dec || '-'} ta=${getComputedStyle(document.documentElement).touchAction} pz=${b(pageZoomed())}/${PG.pz} gs=${PG.gs} mods=${Object.entries(PG.mods).map(([k, v]) => k + ':' + v).join(',') || '-'} sheet=${cnt(PG.sheet)} pull=${cnt(PG.pull)}`,
    diagView(),
    `Scene: frame=${s(performance.now() - scene.last)} fps=${Math.round(1000 / Math.max(1, scene.lag))} vis=${document.visibilityState} paused=${b(paused)} pool=${scene.pool.size} lastTx=${lastTxAt ? s(Date.now() - lastTxAt) : '-'} conn=${connState} data=${b(gotData)}${stale ? ' stale=1' : ''}`,
    diagWs(),
  ];
}
// La pantalla tal y como la ve la página (para la app instalada en un iPhone con isla, sin inspector): los márgenes
// seguros (env(safe-area-inset-*), leídos de una sonda invisible que se quita al momento), la ventana, la pantalla,
// el visualViewport, si es la app instalada y lo que mide la cabecera (su relleno de arriba y su alto), el lienzo y el pie.
// El WebSocket sin nombres ni direcciones: intentos, aperturas, cierres y pérdidas, con el código del último cierre y hace
// cuánto pasó cada cosa (para saber si es la red, iOS que suspende la app o el servidor).
function diagWs() {
  const d = src.health().wsd || {}, a = t => (t ? Math.round((d.now - t) / 1000) : '-');
  return `WS: tries=${d.tries | 0} open=${d.opens | 0}/${a(d.openAt)}s close=${d.closes | 0}/${a(d.closeAt)}s code=${d.code ?? '-'} lost=${d.lost | 0}/${a(d.lostAt)}s msg=${a(d.alive)}s hid=${+document.hidden}`;
}
function diagView() {
  const n = v => Math.round(+v || 0), r = v => +(+v || 0).toFixed(2), vv = window.visualViewport;
  const p = document.createElement('div'); p.className = 'sa-probe'; document.body.append(p);
  const cs = getComputedStyle(p), sa = ['Top', 'Right', 'Bottom', 'Left'].map(k => n(parseFloat(cs['padding' + k]))).join(',');
  p.remove();
  const hd = document.querySelector('body>header'), ft = document.querySelector('body>footer .chain'), h = e => (e ? n(e.getBoundingClientRect().height) : '-');
  const nav = 'standalone' in navigator ? (navigator.standalone ? 1 : 0) : '-';
  return `Viewport: sa=${sa} inner=${innerWidth}×${innerHeight} screen=${screen.width}×${screen.height} vv=${vv ? `${r(vv.width)}×${r(vv.height)}+${r(vv.offsetTop)}@${r(vv.scale)}` : '-'} dpr=${r(devicePixelRatio || 1)}`
    + ` dm=${matchMedia('(display-mode: standalone)').matches ? 'standalone' : 'browser'} nav=${nav} hdr=${hd ? n(parseFloat(getComputedStyle(hd).paddingTop)) : '-'}/${h(hd)} legend=${h(document.querySelector('.legend'))}`
    + ` scene=${n(cv.clientWidth)}×${n(cv.clientHeight)} chain=${h(ft)}/${ft ? n(parseFloat(getComputedStyle(ft).paddingBottom)) : '-'} doc=${n(document.documentElement.getBoundingClientRect().height)}`;
}
async function copyDiag() {
  try { await navigator.clipboard.writeText(diagText()); note(T`Diagnóstico copiado ✓`); } catch { note(T`No se pudo copiar el diagnóstico.`); }
}
async function copyLink() {
  try { await navigator.clipboard.writeText(viewUrl()); note(T`Enlace copiado ✓`); } catch { note(T`No se pudo copiar el enlace.`); }
}
// El botón y la paleta también funcionan antes de descargar el menú.
function openMenu(palette = false) {
  if (!ui && navigator.onLine === false) { basicTools(); return; }
  if (ui) tools.open({palette});
  else loadUi().then(() => tools.open({palette}), basicTools);
}
$('tools-btn').onclick = () => openMenu();
function basicTools() {
  const panel = el('dialog','basic'), title = el('h2','',T`Herramientas`);
  const act = (label,fn) => { const b=el('button','',label); b.onclick=()=>{panel.close();fn();}; return b; };
  panel.append(title,el('p','',T`Sin conexión. La escena conserva los últimos datos.`),
    act(T`Cómo leerlo`,()=>showGuide(true)),act(paused ? T`Volver a lo vivo` : T`Pausar la escena`,()=>setPause(!paused)),
    act(T`Reintentar`,()=> $('tools-btn').click()),act(T`Cerrar`,()=>{}));
  panel.onclose=()=>panel.remove(); document.body.append(panel); panel.showModal();
}
function mountTools() {
  tools = M.tools.createTools({
    btn: $('tools-btn'),
    gate: whenUi,                                        // el menú enseña cosas de «lo demás»: se abre cuando está
    miss: raw => {
      if (discrete) return null;
      const q = raw.trim().toLowerCase().replace(/^#/, '').replace(/(\d)[.,\s](?=\d{3}\b)/g, '$1');
      if (/^[0-9a-f]{64}$/.test(q)) return { label: T`Buscar la tx o el bloque ${q.slice(0, 8)}…${q.slice(-6)}`, kbd: '↵', run: () => find(q) };
      if (/^\d{1,8}$/.test(q)) return { label: T`Ir al bloque #${nf.format(+q)}`, kbd: '↵', run: () => find(q) };
      return null;
    },
    onOpen: () => { requestedTx++; if (guideOpen()) showGuide(false); report?.close(); },
    tab: { get: () => store.get('lb.tab'), set: v => { if (v === 'acc') store.del('lb.tab'); else store.set('lb.tab', v); } },
    settings: () => openCfg(),
    // quick: la ficha de arriba; d = su puesto en escritorio, m = en el teléfono (las seis primeras de cada uno).
    // kw: otras palabras con las que el filtro la encuentra. tab 'aj': solo en el filtro (viven en Ajustes).
    context: () => {
      const id = txv.txid || pinned?.id;
      if (id && !discrete) return [
        { label:T`Localizar`, run:()=>{ txv.close(); scene.find(id); } },
        { label:T`Copiar ID`, run:async()=>{ try { await navigator.clipboard.writeText(id); note(T`Copiado`); } catch { note(T`No se pudo copiar.`); } } },
        !demo && txv.txid === id && !$('txv-watch').hidden && !watch.has(id) &&
          { label:T`Seguir`, run:() => { if (txv.txid === id && !watch.has(id)) $('txv-watch').click(); } }
      ].filter(Boolean);
      return viewing ? [
        {label:T`Informe`,run:()=>toggleReport(true)},
        {label:T`Repetir`,run:startReplay},
        {label:T`Comparar`,run:()=>startCompare()},
      ] : [];
    },
    groups: () => [
      { title: T`Pantalla`, tab: 'ver', items: [
        { label: kiosk ? T`Salir del modo pantalla` : T`Modo pantalla`, note: kiosk ? '' : T`inmersivo`, kbd: 'k', run: () => setKiosk(!kiosk), quick: { icon: 'screen', label: kiosk ? T`Salir de pantalla` : T`Modo pantalla`, on: kiosk, d: 1 } },
        canFull && { label: document.fullscreenElement ? T`Salir de pantalla completa` : T`Pantalla completa`, kbd: 'f', run: toggleFull },
        pip.supported && !kLock && { label: pip.open ? T`Cerrar la ventana flotante` : T`Ventana flotante`, note: pip.open ? '' : T`siempre encima`, run: () => pip.toggle() },
        kiosk && { label: T`Bloquear la pantalla`, note: T`solo mirar · Esc sale`, run: () => setKiosk(true, true) },
        { label: T`Resaltar…`, note: pickK ? kindOf(pickK).label : band ? T`tramo de fee` : T`RBF · CPFP · espera`, keep: true, run: () => tools.show(T`Resaltar`, pickView()) },
      ].filter(Boolean) },
      { title: T`Aprender`, tab: 'ver', items: [
        { label: T`Modo aprender`, options: [
          { label: T`No`, on: !learn.on, run: () => learn.set(false) },
          { label: T`Sí`, on: learn.on, run: () => learn.set(true), title: T`Un «?» junto a cada rótulo clave: al tocarlo, una frase que lo explica` }] },
        { label:T`Reto de tres preguntas`, keep:true, run:()=>tools.show(T`Aprender`,learn.quiz()) },
        { label: T`Glosario`, note: T`${learn.count} términos`, keep: true, kw: T`ayuda palabras significado`, run: () => tools.show(T`Glosario`, learn.glossary()) },
        { label: T`Cómo leerlo`, kbd: '?', kw: T`ayuda guía`, run: () => showGuide(true) },
        hasKeys.matches && { label: T`Atajos de teclado`, keep: true, run: () => tools.show(T`Atajos de teclado`, keysView()) }].filter(Boolean) },
      { title: T`Transacciones`, tab: 'acc', items: [
        { label:T`Explorar transacciones`, note:T`Lista · filtros · A/B`, keep:true, run:()=>openExplore() },
        { label:T`Entender las tarifas`, keep:true, run:openFees },
        !discrete && !demo && { label: T`Siguiendo`, note: watch.list.length ? T`★ ${watch.list.length} de ${watch.max}` : T`ninguna todavía`, keep: true, kw: T`seguir estrella confirmación`, run: () => follow.open(), quick: { icon: 'star', m: 1 } },
        { label: T`Buscar`, note: T`txid, bloque o dirección`, kbd: '/', run: () => $('q').focus() },
        !discrete && addrs && !kLock && { label: T`Direcciones`, note: addrs.note, keep: true, kw: T`cartera wallet saldo pagos xpub`, run: () => addrs.open() },
        !discrete && recap && !kLock && { label: T`Tu actividad`, note: recap.note, keep: true, kw: T`resumen registro historial`, run: () => recap.open() },
        !discrete && { label: T`Revisar mi tx antes de enviarla`, note: T`PSBT o hex`, keep: true, kw: T`privacidad`, run: openReview }].filter(Boolean) },
      !kLock && { title: T`En vivo`, tab: 'acc', items: [
        { label: paused ? T`Volver a lo vivo` : T`Pausar la escena`, note: paused ? T`en pausa` : '', kbd: 'p', run: () => setPause(!paused) }] },
      { title: T`Bloque`, tab: 'acc', items: [
        { label: T`Informe`, note: viewing ? '#' + nf.format(viewing.height) : '', kbd: 'i', off: !viewing, run: () => toggleReport(true), quick: { icon: 'report', d: 2, m: 4 } },
        { label: T`Comparar con otro bloque`, off: !viewing, run: () => startCompare(), quick: { icon: 'compare', label: T`Comparar`, d: 3, m: 7 } }] },
      { title: T`Mempool y fee`, tab: 'acc', items: [
        { label: T`Mempool en el tiempo`, note: '2 h · 24 h', keep: true, kw: T`gráfico historial`, run: () => trend.open(), quick: { icon: 'trend', label: T`Mempool 24 h`, d: 4, m: 5 } },
        { label: T`¿Cuánto pago?`, note: lastFees?.fastestFee > 0 ? T`ya: ${fmtRate(lastFees.fastestFee)} sat/vB` : '', keep: true, kw: T`comisión fee tarifa`, run: openAdvisor, quick: { icon: 'fee', d: 5, m: 2 } },
        { label: T`Pulso de la red`, note: T`ritmo · halving`, keep: true, run: openPulse, quick: { icon: 'pulse', label: T`Pulso`, m: 6 } },
        { label: T`¿Cuándo me conviene enviar?`, note: T`por día y hora`, keep: true, run: openBestHour },
        alerts && { label: T`Aviso de comisión`, note: [alerts.on && alerts.summary, spikeOn && T`pico`].filter(Boolean).join(' · ') || T`fee · pico de entrada`, keep: true, kw: T`alerta fee notificación`, run: () => alerts.open() }].filter(Boolean) },
      { title: T`Compartir`, tab: 'acc', items: [
        !kLock && !video?.isOn && (video?.armed ? {label:T`Cancelar grabación`, run:()=>video.stop()} :
          {label:T`Grabar el próximo bloque`, options:['portrait','landscape'].map((format,i)=>({
            label:i ? '16:9':'9:16',act:true,run:()=>{ tools.close(false); setPause(false); needVideo().then(v=>v.arm(format),loadFail); }
          }))}),
        !discrete && { label: T`Imagen…`, note: T`PNG para redes`, kw: T`captura foto compartir`, run: () => openShot(txv.isOpen ? 'tx' : 'pool'), quick: { icon: 'image', label: T`Imagen`, d: 6, m: 3 } },
        !kLock && !video?.armed && (video?.isOn ? { label: T`Parar la grabación`, run: () => video.stop() }
          : { label: T`La escena`, options: [
            { label: T`Captura PNG`, act: true, run: () => { needVideo().then(v => v.photo(), loadFail); }, title: T`Una imagen de la escena entera, con sus rótulos y el dominio. Se guarda en tu equipo` },
            typeof MediaRecorder !== 'undefined' && { label: T`Vídeo 10 s`, act: true, run: () => { setPause(false); tools.close(false); needVideo().then(v => v.supported ? v.start() : v.photo(), loadFail); }, title: T`10 segundos de la escena en ${video?.ext?.toUpperCase() || 'MP4 / WebM'}. Se graba en tu equipo` }].filter(Boolean) }),
        !discrete && { label: T`Copiar enlace de esta vista`, run: copyLink }].filter(Boolean) },
      { title: T`Ajustes`, tab: 'aj', items: [
        !demo && { label: T`Avisos`, note: avisos.levelName, keep: true, kw: T`notificaciones push campana privacidad`, run: () => openCfg('av') },
        sound.supported && { label: T`Sonido`, note: avisos.soundNote, keep: true, kw: T`audio volumen estilo`, run: () => openCfg('snd') },
        { label: T`Servidor`, note: hostTxt(), kw: T`nodo mempool respaldo privacidad`, run: () => openServers() },
        ...prefItems(), ...lookItems(), ...sceneItems(),
        // «Carteras (xpub)», en pruebas y apagado por defecto (lb.xpubon; addrs.js y wallets.js)
        addrs && !kLock && { label: T`Carteras (xpub)`, note: addrs.flagNote, keep: true, kw: T`cartera wallet descriptor`, run: () => openCfg('xp') },
        !demo && !kLock && { label: T`Copia de seguridad`, options: [
          { label: T`Guardar`, act: true, run: backupSave, title: T`Un archivo local con tus ajustes y las txs que sigues (sin la dirección de tu servidor ni tus búsquedas recientes)` },
          { label: T`Restaurar…`, act: true, run: backupLoad, title: T`Elige un archivo de copia de live-blocks` }] },
        !kLock && { label: T`Borrar mis datos locales`, keep: true, kw: T`privacidad`, run: () => openCfg('dat') },
        { label: T`Recargar la app`, note: VER, kw: T`actualizar versión`, run: () => location.reload() },      // la PWA de iPhone no tiene gesto de recarga
        { label: T`Copiar diagnóstico`, note: T`sin datos personales`, run: copyDiag },
        ...(way => (way ? [{ label: T`Instalar app`, note: way === 'ios' ? '' : T`en tu equipo`, kw: T`añadir a inicio · añadir a pantalla de inicio · escritorio · pwa`, keep: way === 'ios', run: way === 'ios' ? () => openCfg('app') : installApp }] : []))(installNow()),
      ].filter(Boolean) },
    ].filter(Boolean),
  });
}
function mountWatch() {
  // Txs seguidas: lista local, banda «faltan ~N bloques» y fiesta al confirmarse
  watch = M.watch.createWatch({
    src, scene, store, demo, proj: () => proj, flight: () => !!scene.flight,
    tip: () => chain[0]?.height ?? 0, blockMs: () => (daInfo?.timeAvg > 0 ? daInfo.timeAvg : null),
    openTx: id => txv.open(id), openMenu: () => whenUi(() => follow.open()),
    celebrate: (id, h, took) => {
      if (discrete) return;
      personalUntil = Date.now() + 12500; clearTimeout(blockChime); clearTimeout(hitoT);
      $('toast').hidden = true;
      note(T`★ Tu tx: confirmada${h ? T` en #${nf.format(h)}` : ''}${took ? ` · ${took}` : ''}`);
      const ring = () => { if (discrete) return; if (scene.flight) return setTimeout(ring, 800); if (scene.blockIds.has(id) && scene.find(id, true)) scene.burst(60); };
      setTimeout(ring, 600);                            // si su bloque está en pantalla: un anillo sobre ella y chispas
    },
    hop: id => {                                        // acaba de entrar en el próximo bloque: se dice y se la señala
      if (discrete) return;
      note(T`★ Tu tx entra en el próximo bloque`);
      if (!reduce.matches && !document.hidden) scene.find(id, true);
    },
    // tras confirmarse: sin notificación, al menos el sonido (en el ordenador suena también con la pestaña
    // detrás); a la vista, vibra (Android); sin mirar, el título de la pestaña y el número del icono lo dicen
    ping: (id, { away, shown, height }) => {
      if (firstChime(height) && !shown) sound?.play('conf', { hidden: true });
      if (!away && (watch.notify.want || sound?.on) && navigator.userActivation?.hasBeenActive) { try { navigator.vibrate?.([200, 100, 200]); } catch { /* sin vibración */ } }
      if (document.hidden) { confUnseen++; updateTitle(); try { navigator.setAppBadge?.(confUnseen)?.catch?.(() => {}); } catch { /* sin insignia */ } }
    },
    onChange: () => { tools.refresh(); txv.onWatch(); push?.sync(watch.list); follow?.update(); awake?.sync(); avisos?.update(); bootUi(); },
    log: e => whenUi(() => recap?.log(e)),             // (si «lo demás» aún no está, se apunta en cuanto llegue)
    hold: () => !demo && srv().hold, masked: () => discrete,
  });
  watch.onBlocks?.(chain);
}
// tocar una notificación de tx (sw.js) con la página abierta: se enseña esa tx
navigator.serviceWorker?.addEventListener('message', ev => { const id = ev.data?.tx; if (typeof id === 'string' && /^[0-9a-f]{64}$/.test(id) && !kLock) txv.open(id); });
// si ya tiene el service worker, su copia del idioma (swlang.js) queda como lb.lang (p. ej. tras restaurar una copia)
if (!kLock) syncSwLang(store.get('lb.lang')).catch(() => {});
// «Revisar mi tx antes de enviarla» (review.js, que solo se descarga al abrirlo): se lee y se analiza
// aquí; completar las entradas pide las txs anteriores al principal, solo si se confirma
let reviewMod = null;
function openReview() {
  const go = m => { reviewMod = m; tools.show(T`Revisar mi tx`, m.reviewView({ server: () => (demo ? null : srv()), fetchPrev: id => src.fetchPrevTx(id) })); };
  if (reviewMod) go(reviewMod);
  else import('./review.js').then(go).catch(() => note(T`No se ha podido cargar «Revisar mi tx».`, 6000));
}
// Un archivo que se queda en tu equipo (el CSV de «Siguiendo», la copia de seguridad)
function saveFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
// Copia de seguridad: un archivo JSON local con los ajustes y las txs seguidas. No lleva la
// dirección de tu servidor (lb.api) ni nada de la caché: una copia se puede acabar compartiendo.
const BACKUP_KEYS = ['lb.detail','lb.comfy','lb.text','lb.lang', 'lb.cine', 'lb.eco', 'lb.utc', 'lb.contrast', 'lb.spike', 'lb.learn', 'lb.theme', 'lb.color', 'lb.palette', 'lb.hitos', 'lb.comets', 'lb.sound', 'lb.snd', 'lb.vol', 'lb.ring', 'lb.wake', 'lb.tab', 'lb.guide', 'lb.alert', 'lb.watch'];
function backupSave() {
  const data = {};
  for (const k of BACKUP_KEYS) { const v = store.get(k); if (typeof v === 'string') data[k] = v; }
  saveFile(`live-blocks-copia-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'live-blocks', version: VERSION, date: new Date().toISOString(), data }, null, 2), 'application/json');
  note(T`Copia guardada en tu equipo ✓ (sin la dirección de tu servidor)`);
}
function backupLoad() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    const f = inp.files?.[0];
    if (!f) return;
    try {
      if (f.size > 200000) throw new Error('grande');
      const got = M.backup.pickBackup(JSON.parse(await f.text()), BACKUP_KEYS, 8000, { 'lb.watch': 24000 }), n = got ? Object.keys(got).length : 0;
      if (!n) throw new Error(T`vacía`);
      for (const k of Object.keys(got)) store.set(k, got[k]);    // lo que la copia no trae se queda como está
      note(T`Copia restaurada ✓ (${n} ${n === 1 ? T`ajuste` : T`ajustes`}). Recargando…`);
      setTimeout(() => location.reload(), 1200);       // lo guardado se valida al leerlo, como siempre
    } catch { note(T`Ese archivo no es una copia de live-blocks.`); }
  };
  inp.click();
}
// La serie empieza con la conexión. El gráfico solo se descarga en el explorador o al abrir Herramientas.
const own = [];
function sampleHistory(m, rate) {
  if (!(m.vsize >= 0)) return;
  const t = Date.now()/1000;
  if (own.length && t - own.at(-1).t < 30) return;
  own.push({ t, vsize:m.vsize, count:m.count, rate:rate > 0 ? rate : null });
  if (own.length > 2880) own.shift();       // 24 h
  trend?.refresh();
}
function mountTrend(mod) {
  trend ??= mod.createTrend({ tools:{ show:(...args) => tools.show(...args) }, src, demo, own });
}
if (!live) UI.trend().then(mountTrend, loadFail);
// ---------- paneles que llegan al abrirlos ----------
// Imagen para compartir (mempool, bloque o tx): se dibuja aquí, con el dominio público como único sello
const needShot = once(async () => { const m = await import('./card.js'); shot = m.createCard({ scene, get: () => ({ mem, fees: lastFees, proj, tip: chain[0], chain, viewing, usd }), tx: () => txv.card() }); debugHook('__card', shot); return shot; });
const openShot = k => { if (discrete) return note(T`Vista discreta`); needShot().then(s => s.open(k), loadFail); };
$('blk-img').onclick = () => openShot('block');
// Informe del bloque y comparador (report.js, compare.js)
// La grabación usa el resumen de la llegada aunque la persona esté viendo otro bloque.
async function recordArrival(meta) {
  const request = video.reserveArrival(meta.height);
  if (request == null) return;
  try {
    const txs = await summary(meta);
    if (!video.armed || request !== video.armId) return;
    if (!txs?.length) throw new Error();
    const { ordered, pos, rows } = scene.layout(blockTransactions(meta, txs, scene.pool));
    const ents = ordered.map((t,i)=>({gx:pos[3*i], gy:pos[3*i+1], cells:pos[3*i+2], col:i ? feeCss(t.rate) : '#fff'}));
    video.nextBlock({ meta, rows, ents, estimated: !!txs[0].unknown });
  } catch {
    if (video.armed && request === video.armId) { video.stop(); note(T`No se pudo descargar el bloque`); }
  }
}
const needVideo = once(async () => {
  const m = await import('./video.js');
  // Vídeo local de la escena (video.js): solo si el navegador sabe grabar; con la pantalla bloqueada, no.
  video = m.createVideo({ scene, box: $('rec'), locked: () => kLock, say: note, tell: t => { $('sr').textContent = t; }, rest: () => $('tools-btn').focus({ preventScroll: true }), info: () => ({ replay: !!rp, height: viewing?.height ?? chain[0]?.height ?? null, txs: mem?.count || scene.pool.size || 0, demo }) });
  return video;
});
const needReport = once(async () => {
  const [r, c] = await Promise.all([import('./report.js'), import('./compare.js')]);
  if (report) return;
  compare = c.createCompare({
    find: h => (h == null ? null : chain.find(b => b.height === h) || vsMem.get(h) || null),
    canFetch: !demo,
    fetch: async h => { const m = await src.fetchBlockAt(h); if (m) { vsMem.delete(h); vsMem.set(h, m); cap(vsMem, 4); } return m; },
    mosaic: meta => loadThumb(meta),
    draw: drawThumb, tip: () => chain[0]?.height ?? null,
    // el enlace lleva solo las dos alturas: ni el servidor ni nada más
    link: (a, b) => (demo ? null : `${location.origin}${location.pathname}?block=${a.height}&vs=${b.height}`),
    copy: async url => { try { await navigator.clipboard.writeText(url); note(T`Enlace copiado ✓`); } catch { note(T`No se pudo copiar el enlace.`); } },
    show: (b, a) => { vsMem.set(a.height, a); cap(vsMem, 4); compare.set(a.height); showBlock(chain.find(m => m.id === b.id) || b); },
    onChange: () => { if (viewing && !askedBlock) blockUrl(viewing); },
  });
  report = r.createReport({ box: $('rep'), pools: poolCount, onPool: setPool, onTx: reportTx, compare, follow: demo ? null : reportTx, source: () => host, sourceLabel: hostTxt, candidate: () => candidate.fresh ? candidate.ids : null,
    inQueue: id => candidate.fresh && !paused && !holding && scene.pool.has(id) && !scene.pool.get(id).gone, highlight: (id, label) => {
      scene.labelsOn = id ? [[id,label]] : null; scene.dirty = true;
    }, hitos: hitosOf, verify: verifyMeta, replay: startReplay,
    onClose: had => {
      dockReport(false); scene.labelsOn = null; scene.dirty = true;
      $('blk-rep').setAttribute('aria-expanded', 'false');
      // el foco vuelve a donde estaba al abrir (o al botón Informe) si seguía dentro del panel
      if (had) { const to = repFrom?.isConnected && repFrom.getClientRects().length ? repFrom : $('blk-rep'); to.focus({ preventScroll: true }); }
      repFrom = null;
    } });
});
// Los que viven dentro de Herramientas: si al llegar ya se cerró el menú, no se abre nada
const inTools = (need, open) => () => need().then(x => { if (tools.isOpen) (open || (y => y.open()))(x); }, loadFail);
const needAdvisor = once(async () => { const m = await import('./advisor.js'); return (advisor ||= m.createAdvisor({
    tools, scene, fees: () => lastFees, usd: () => usd, proj: () => proj,
    offline: () => connState === 'error', retry: () => src.refresh(),
    onRate: r => { if (r !== advRate) { advRate = r; if (!pinned) legendMark(null); } },
})); });
const openAdvisor = inTools(needAdvisor);
function quick(on) {
  $('thumb-menu').setAttribute('aria-expanded',String(on)); $('thumb-bar').hidden = !on;
  $('thumb-follow').textContent = demo || discrete ? T`Explorar` : T`Siguiendo`;
}
$('thumb-menu').onclick = () => quick($('thumb-bar').hidden);
$('thumb-search').onclick = () => { quick(false); $('q').focus(); };
$('thumb-follow').onclick = () => { quick(false); if (demo || discrete) openExplore(); else whenUi(()=>follow.open()); };
$('thumb-tools').onclick = () => { quick(false); $('tools-btn').click(); };
function locateInBlock(id) {
  if (!scene.blockIds.has(id)) { note(T`La transacción ya no está en la muestra.`); return; }
  closeTx?.();
  if (live) setLive(false);
  scene.stopReplay();
  const e = scene.find(id, false)?.e;
  if (!e) return;
  if (scene.zoom?.which !== 'block') scene.setZoom(null);
  if (scene.canZoom('block')) scene.setZoom('block', Math.max(2, scene.zoom?.z || 1), e.x, e.y);
  scene.find(id);
  cv.focus({preventScroll:true});
}
$('txv-lens').onclick = () => {
  if (!live || !txv.txid) return;
  const id = txv.txid;
  txv.close();
  if (!assembly.follow(id)) note(T`La transacción ya no está en la muestra.`);
};
$('txv-locate').onclick = () => locateInBlock(txv.txid);
$('txv-route').onclick = () => {
  const id = txv.txid, pos = viewing?.routes?.get(id);
  if (!id || !scene.blockIds.has(id)) return;
  if (live) setLive(false);
  txv.close(); scene.stopReplay(); scene.setZoom(null);
  if (pos && !reduce.matches) scene.journey = {...pos,id,at:performance.now()};
  else scene.find(id);
  note(pos ? T`Última posición observada → bloque ${nf.format(viewing.height)}` : T`Solo se conoce el destino en el bloque.`);
};
const needExplore = once(() => import('./explore.js'));
function subview(fn) {
  if (kLock) return;
  whenUi(() => {
    if (!tools.isOpen) tools.open();
    needExplore().then(m => { if (tools.isOpen && !kLock) fn(m); },loadFail);
  });
}
function openExplore(star,second) {
  subview(m => m.explore({scene,tools,star,second,masked:discrete,pick:pickK,say:note,time:Date.now()/1000,
    openTx: id => txv.open(id), apply(k,b) {
      setPick(k);
      if (!b) setBand(null);
      else setBand(feePos(b.lo), isFinite(b.hi) ? feePos(b.hi) : 1, true, b);
    },
  }));
}
function openFees() {
  subview(m => {
    const body = m.feesView({fees:lastFees,block:viewing,proj,mem,scene,feesAt,feesSource: discrete ? hostTxt() : feesSource,memAt,source:discrete ? hostTxt() : memSource||host,
      lastCheck:watch?.list.length && !discrete ? watch.lastChecked : null,backup:src.onBackup,demo,openAdvisor,
      reference:referenceRate,pin:r=>{ referenceRate=r; legendMark(null); },
      isAuto:colorMode==='auto',fixed:()=>{ setColorMode('abs'); openFees(); }});
    tools.show(T`Entender las tarifas`,body);
  });
}
const feesControl = $('s-fast').closest('.st');
feesControl.setAttribute('role','button'); feesControl.tabIndex = 0;
feesControl.onclick = e => { if (!e.target.closest('button')) openFees(); };
feesControl.onkeydown = e => { if (e.target === feesControl && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openFees(); } };
$('explore').onclick = () => openExplore();
$('deep').firstElementChild.onclick = openFees;
$('deep').firstElementChild.tabIndex = 0;
$('deep').firstElementChild.setAttribute('role','button');
$('deep').firstElementChild.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFees(); } };
const needPulse = once(async () => { const m = await import('./pulse.js'); return (pulse ||= m.createPulse({ tools, src, demo, chain: () => chain, da: () => daInfo, meminfo: () => memInfo, fees: () => lastFees })); });
const openPulse = inTools(needPulse);
// «¿Cuándo me conviene enviar?» (besthour-view.js): patrón de fees por día y hora; una consulta al abrirla
const needBestHour = once(async () => { const m = await import('./besthour-view.js'); return m.createBestHour({ tools, src, demo, fees: () => lastFees, openAdvisor }); });
const openBestHour = inTools(needBestHour);
// ---------- «lo demás»: se crea de una vez cuando llegan sus módulos (ver arriba, UI) ----------
function buildUi(mods) {
  if (ui) return;
  M = mods;
  pip = M.pip.createPip(pipOptions);
  mountTrend(M.trend);
  mountTools(); mountWatch();
  ({ parseAddress, keyKind, secretIn } = M.addr); addrWhy = M.addrwatch.whyText;
  // Sonido (sound.js): apagado por defecto
  sound = M.sound.createSound({ store, locked: () => kLock });   // apagado por defecto (sound.js)
  // Encendido pero el navegador aún no deja sonar (hace falta un toque): se dice, y tocar aquí lo arranca y lo prueba.
  // (se va medio segundo después: en el móvil el toque la arranca antes del clic, y el clic tiene que llegarle)
  let sndT = 0;
  sound.subscribe(st => {
    clearTimeout(sndT);
    if (st === 'blocked' && !kLock) $('snd').hidden = false; else sndT = setTimeout(() => { $('snd').hidden = true; }, 600);
    tools?.refresh(); avisos?.update();
  });
  $('snd').onclick = async () => { const r = await sound.test(); note(r.ok ? T`Sonido listo ✓` : T`El navegador sigue sin dejar sonar: Ajustes → Sonido.`, r.ok ? 3000 : 7000); };
  // Modo aprender (learn.js): apagado no deja nada en el DOM; lb.learn solo existe si está encendido
  learn = M.learn.createLearn({
    store, before: document.querySelector('main'), hidden: () => kiosk,
    anchors: {
      altura: () => stDt('s-height'), mempool: () => stDt('s-count'), vb: () => stDt('s-inflow'), proximo: () => [stDt('s-fast'), [...$('s-fast').children].reverse().find(n => n.getClientRects().length)], halving: () => stDt('s-halving'),
      cola: () => $('pool-sub'), bloque: () => $('blk-sub'), satvb: () => $('lg-t'), corte: () => $('lg-cut'),
      estimados: () => seen(document.querySelector('.chain .future h3')), confirmados: () => seen(document.querySelector('.chain .past h3')),
    },
    onChange: on => { $('guide-learn').hidden = on; tools?.refresh(); txv?.onLearn?.(); },
  });
  // El aviso con la app cerrada (push.js): opcional; nada sale hasta que lo activas
  push = M.push.createPush({ store, demo, locked: lock0, onChange: () => { follow?.update(); avisos?.update(); tools?.refresh(); txv.onPush(); } });
  // «Tu actividad» (recap.js): lo que ya saben «Siguiendo» y «Direcciones», apuntado solo aquí (lb.log, fuera de la copia de seguridad); sin red
  recap = demo ? null : M.recap.createRecap({ tools, store, usd: () => usd, notify: () => watch?.notify, say: note, openTx: id => { tools.close(false); txv.open(id); }, name: a => addrs?.name(a) || '',
    has: () => ({ txs: watch?.list.length || 0, addrs: addrs?.count || 0 }), openFollow: () => follow?.open(), openAddrs: () => addrs?.open(), onChange: () => tools.refresh(), quiet: () => kiosk || discrete });
  push.sync(watch.list);
  push.refresh();
  // El control «Avisos» y Ajustes → Sonido (avisos.js), y «Pantalla encendida» mientras esperas
  awake = M.avisos.createAwake({ store, pending: () => watch.pending, onChange: () => avisos?.update() });
  avisos = M.avisos.createAvisos({ sound, watch, awake, demo, push });
  awake.sync();
  if (store.get('lb.learn') === '1') learn.set(true, false);     // el modo aprender, si lo dejaste encendido
  // «Siguiendo»: el panel con una tarjeta por tx seguida (follow.js); el CSV se queda en tu equipo
  follow = M.follow.createFollow({ tools, watch, push, openTx: id => txv.open(id), say: note, save: saveFile, search: () => { tools.close(false); $('q').focus(); }, control: () => avisos.control(),
    next: () => (lastFees?.fastestFee > 0 ? lastFees.fastestFee : proj[0]?.feeRange?.[0] ?? null) });
  // «Direcciones» (addrs.js): solo al servidor principal que elegiste, nunca al respaldo ni al de avisos;
  // no va en la copia de seguridad ni en ningún enlace. En la demo no existe; con la pantalla bloqueada, en pausa.
  // En modo pantalla (que puede estar a la vista de otros) no se anuncia nada: ni nombres ni importes.
  addrs = demo ? null : M.addrs.createAddrs({ tools, store, notify: watch.notify, avisos: { name: () => avisos.levelName, open: () => openCfg('av') }, openFlag: () => openCfg('xp'), save: saveFile, say: note, quiet: () => kiosk || discrete, onChange: () => tools.refresh(),
    server: () => (kLock ? null : srv()),
    get: (path, o) => src.json(path, o.ms, 'json', o.max, src.primary, o.signal, 'main', o.tag),
    log: (a, evs, past) => recap?.logAddr(a, evs, past),
    tip: () => chain[0]?.height ?? 0, openTx: id => { tools.close(false); txv.open(id); } });
  // Aviso de comisión: local, con las fees que ya llegan (la misma cifra que «Próximo bloque» arriba)
  if (!demo) {                                             // en kiosco se callan: la pantalla es de todos
    alerts = M.alerts.createAlerts({ tools, store, note, extra: spikeRow, rate: () => (lastFees?.fastestFee > 0 ? lastFees.fastestFee : null), onChange: () => tools.refresh(), chime: away => sound.play('hito', { hidden: away }) });
    debugHook('__alerts', alerts);
    if (!kLock) alerts.feed();
  }
  ui = true;
}

// ---------- modo pantalla ----------
// Inmersivo: el pie se superpone al lienzo y se aparta solo, como los mandos de un reproductor; la
// cabecera conserva las cifras y esconde los botones. El lienzo no cambia de tamaño al aparecer o
// desaparecer nada. Todo sigue funcionando (tooltip, txs, bloques, informe, búsqueda, menú). Tras
// 30 s sin tocar nada empieza el paseo: señala cosas reales que ya están cargadas, sin pedir nada.
// Bloqueado (&lock=1) es solo para mirar: ni clics ni teclas, salvo salir. Entrar y salir es un
// cambio de estado, no una recarga. Los oyentes se ponen una sola vez y miran `kiosk`.
const kOut = $('kexit'), kFull = $('kfull'), kClock = $('kclock'), canFull = !!document.documentElement.requestFullscreen;
const K_IDLE = 4000, K_ATTRACT = 30000, K_STEP = 20000, K_SHOW = 8000;
let kIdleT = 0, kFootT = 0, kHoldT = 0, kTickT = 0, kNoteT = 0, kSwapT = 0, kHx = 0, kHy = 0, kShownByTap = -1e9, kAlias = params.get('kiosk') === '1';
let kFootAt = -1e9;                                          // el toque que hace salir el pie no pulsa lo que aparece debajo del dedo
document.querySelector('body>footer').addEventListener('click', ev => { if (kiosk && performance.now() - kFootAt < 500) { ev.preventDefault(); ev.stopPropagation(); } }, true);
let kAttT = 0, kAttEndT = 0, kAttN = 0, kAttOn = null;       // paseo: temporizadores, turno y lo que está enseñando
function kTick() { setText(kClock, fmtHM(new Date(), true)); }
const canHover = matchMedia('(hover: hover)');
const kBusy = () => !kLock && (txv.isOpen || tools.isOpen || cfg.open || shot?.isOpen || report?.isOpen && kAttOn !== 'rep' || guideOpen()
  || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || canHover.matches && !!document.querySelector('body>header:hover,body>footer:hover'));   // en táctil «:hover» se queda pegado al último toque
// El pie (leyenda y cadena) sale al acercarse al borde de abajo, con el teclado, al entrar y cuando cae un bloque
function kFoot(ms = K_IDLE) {
  if (!kiosk) return;
  if (!document.body.classList.contains('kfoot')) kFootAt = performance.now();
  document.documentElement.style.setProperty('--kfoot', document.querySelector('body>footer').offsetHeight + 'px');   // el panel de la tx y el informe le dejan sitio
  document.body.classList.add('kfoot'); clearTimeout(kFootT);
  kFootT = setTimeout(function hide() { if (kiosk && kBusy()) { kFootT = setTimeout(hide, 1000); return; } document.body.classList.remove('kfoot'); }, ms);
}
function kWake() {
  document.body.classList.remove('idle'); clearTimeout(kIdleT);
  kIdleT = setTimeout(function idle() { if (kBusy()) { kIdleT = setTimeout(idle, 1000); return; } document.body.classList.add('idle'); }, K_IDLE);
  kAttStop(); clearTimeout(kAttT); kAttT = setTimeout(kAttract, K_ATTRACT);
}
// --- el paseo ---
function kAttStop() {
  clearTimeout(kAttEndT);
  if (!kAttOn) return;
  if (kAttOn === 'rep') report?.close(); else if (pinned === kAttOn) unpin();
  kAttOn = null;
}
function kAttract() {
  clearTimeout(kAttT);
  if (!kiosk) return;
  kAttT = setTimeout(kAttract, K_STEP);
  if (document.hidden || scene.flight || kBusy() || pinned || report?.isOpen) return;
  const R = cv.getBoundingClientRect(), z = pageZoom, inView = e => !e.dead && !e.gone && !e.ghost && e.s >= 4 && e.x > 4 && e.y > 4 && e.x < R.width / z - 4 && e.y < R.height / z - 4;
  const big = () => { if (scene.block.ents.some(e => e.unknown)) return null; let m = null; for (const e of scene.block.ents) if (!e.coinbase && inView(e) && (!m || e.vsize > m.vsize)) m = e; return m && [m, T`La transacción más grande de este bloque`]; };
  const top = () => { let m = null; for (const e of scene.pool.values()) if (e.placed && inView(e) && e.rate > 0 && (!m || e.rate > m.rate)) m = e; return m && [m, T`La que más paga de las que esperan`]; };
  const wide = !scene.vertical && innerWidth / z >= 900;        // el informe tapa medio móvil: ahí no se enseña solo
  const turns = [big, top, wide && viewing && !kLock ? 'rep' : null].filter(Boolean);
  for (let k = 0; k < turns.length; k++) {
    const t = turns[kAttN++ % turns.length];
    if (t === 'rep') { if (!report) { needReport().catch(() => {}); continue; } toggleReport(true); if (!report.isOpen) continue; kAttOn = 'rep'; }      // (la primera vez solo se pide: sale en la vuelta siguiente)
    else { const hit = t(); if (!hit) continue; pin(hit[0]); kAttOn = hit[0]; note(hit[1]); }
    kAttEndT = setTimeout(kAttStop, K_SHOW);
    return;
  }
}
function toggleFull() {
  if (!canFull) { note(T`Este navegador no tiene pantalla completa para páginas.`); return; }
  const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  p?.catch?.(() => note(T`No se pudo pasar a pantalla completa.`));
}
document.addEventListener('fullscreenchange', () => { kFull.setAttribute('aria-pressed', String(!!document.fullscreenElement)); tools?.refresh(); });
function applyKiosk() {
  const B = document.body;
  for (const t of [kIdleT, kFootT, kHoldT, kNoteT, kAttT, kAttEndT]) clearTimeout(t);
  clearInterval(kTickT); kHoldT = kTickT = 0; kAttStop();
  B.classList.toggle('kiosk', kiosk); B.classList.toggle('klock', kLock); B.classList.remove('idle', 'kfoot');
  kOut.hidden = kClock.hidden = !kiosk || overlay; kFull.hidden = !kiosk || !canFull || overlay;
  if (overlay) { dispatchEvent(new Event('resize')); serverLabel(); poolLabel(); return; }     // ni reloj, ni pie, ni nota, ni toca la URL
  if (kiosk) {
    if (kLock) {
      // nada abierto y nada señalado: bloqueada solo se mira, y siempre el presente
      closeTx?.(); tools?.close(false); report?.close(); if (cfg.open) cfg.close('cancel'); if (guideOpen()) showGuide(false);
      unpin(); if (viewing && chain[0] && viewing.id !== chain[0].id) showBlock(chain[0]);
      if (document.activeElement && document.activeElement !== B) document.activeElement.blur();
    } else tools?.close(false);
    kTick(); kTickT = setInterval(kTick, 1000); kWake(); kFoot(6000);
    kNoteT = setTimeout(() => note(kLock ? T`Pantalla bloqueada · Esc o «✕ Salir» para salir` : matchMedia('(pointer:coarse)').matches ? T`Modo pantalla · toca abajo para ver el pie · «✕» para salir` : T`Modo pantalla · el pie sale al acercarte al borde de abajo · k o Esc para salir`), 1200);
  } else {
    $('note').hidden = true;
  }
  if (!kLock) { saveLast(); alerts?.rearm(); alerts?.feed(); bootUi(); }     // bloqueada no se guardaba ni se avisaba: se retoma desde la cifra de ahora
  scene.setLow(kiosk ? 0 : LOW_H);
  dispatchEvent(new Event('resize'));                    // zoom, escena, cabecera y leyenda se ajustan como ante un cambio de tamaño
  serverLabel(); if (offAt) { offTick(); if (!$('banner').hidden) details(true); }
  poolLabel();
  const q = new URLSearchParams(location.search);
  for (const k of ['kiosk', 'screen', 'lock']) q.delete(k);
  if (live && kiosk) q.set('view','live'); else if (q.get('view') === 'live') q.delete('view');
  if (kiosk) { q.set(kAlias ? 'kiosk' : 'screen', '1'); if (kLock) q.set('lock', '1'); }
  history.replaceState(history.state, '', pageUrl(q));
}
// Un fundido corto tapa el cambio de tamaño (≈ 70 ms de ida y 100 de vuelta); el fondo no cambia.
function setKiosk(on, lock = false) {
  if (on) scene.setZoom(null);                      // en modo pantalla no hay lupa
  if (overlay) return;                              // del fondo transparente no se sale: es la URL la que manda
  on = !!on; lock = on && !!lock;
  if (on === kiosk && lock === kLock) return;
  if (lock && shot?.isOpen) return;
  const B = document.body, same = on === kiosk;            // solo cambia el bloqueo: no hay nada que redimensionar
  if (!on) kAlias = false;
  kiosk = on; kLock = lock; if (kLock) setPause(false); if (kiosk && scene.expanded) { scene.expanded = false; document.body.classList.remove('block-focus'); $('blk-expand').setAttribute('aria-pressed','false'); } syncComets(); if (kLock) { video?.stop(); video?.discard(); }
  clearTimeout(kSwapT);
  if (same || reduce.matches) { B.classList.remove('kswap'); applyKiosk(); return; }
  B.classList.add('kswap');
  kSwapT = setTimeout(() => { applyKiosk(); requestAnimationFrame(() => requestAnimationFrame(() => B.classList.remove('kswap'))); }, 70);
}
debugHook('__kiosk', setKiosk);
kOut.onclick = () => { if (performance.now() - kShownByTap > 500) setKiosk(false); };   // (bloqueada) el toque que lo enseña no lo pulsa
kFull.onclick = toggleFull;
// quien está usando el panel de la tx o el informe no llama al pie: saldría encima de lo que está leyendo o pulsando
const kOnTx = t => t instanceof Element && !!t.closest('#txv,#rep');
addEventListener('pointermove', ev => {
  if (!kiosk || overlay) return;
  if (ev.pointerType === 'mouse' || kLock) kWake();
  if (ev.clientY > innerHeight - 30 * pageZoom && !kOnTx(ev.target)) kFoot();
  if (kHoldT && Math.hypot(ev.clientX - kHx, ev.clientY - kHy) > 12) { clearTimeout(kHoldT); kHoldT = 0; }
}, { passive: true });
addEventListener('pointerdown', ev => {
  if (!kiosk || overlay) return;
  if (kLock && document.body.classList.contains('idle')) kShownByTap = performance.now();
  kWake();
  if ((ev.clientY > innerHeight - 56 * pageZoom && !kOnTx(ev.target)) || kLock) kFoot();
  if (kLock) { kHx = ev.clientX; kHy = ev.clientY; clearTimeout(kHoldT); kHoldT = setTimeout(() => setKiosk(false), 1200); }   // pulsación larga: salir
}, { passive: true });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { clearTimeout(kHoldT); kHoldT = 0; }, { passive: true });
addEventListener('wheel', () => { if (kiosk && !overlay) kWake(); }, { passive: true });
addEventListener('contextmenu', ev => { if (kLock) ev.preventDefault(); });   // la pulsación larga en táctil no abre el menú
addEventListener('keydown', ev => {
  if (!kiosk) return;
  if (overlay) {                                    // fondo transparente: ninguna tecla hace nada (las del navegador siguen siendo suyas)
    if (ev.ctrlKey || ev.metaKey || ev.altKey || /^F\d+$/.test(ev.key)) return;
    ev.preventDefault(); ev.stopImmediatePropagation(); return;
  }
  kWake(); if (!/^(Shift|Control|Alt|Meta)$/.test(ev.key) && (kLock || !kOnTx(document.activeElement))) kFoot();
  if (!kLock) return;
  // bloqueada, el teclado no abre nada: solo salir, pantalla completa y los atajos del navegador
  if (ev.key === 'Escape' || ev.key === 'k') { ev.preventDefault(); ev.stopImmediatePropagation(); setKiosk(false); return; }
  if (ev.ctrlKey || ev.metaKey || ev.altKey || /^F\d+$/.test(ev.key)) return;
  if ((ev.key === 'Enter' || ev.key === ' ') && (ev.target === kOut || ev.target === kFull)) return;      // estos dos botones sí se pulsan
  ev.preventDefault(); ev.stopImmediatePropagation();
  if (ev.key === 'f') toggleFull();
  if (ev.key === 'Tab') (document.activeElement === kOut && !kFull.hidden ? kFull : kOut).focus();          // el foco solo puede ir ahí
}, true);
if (kiosk) applyKiosk();

document.addEventListener('keydown', ev => {
  if (cfg.open || shot?.isOpen) return;              // los diálogos gestionan sus teclas
  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.key.toLowerCase() === 'k') {   // paleta
    ev.preventDefault();
    if (tools.isOpen) tools.close(); else openMenu(true);
    return;
  }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || ev.target.isContentEditable;
  if (ev.key === 'Escape') {
    if (txv.isOpen) { txv.close(); return; }
    if (report?.isOpen) { report.close(); return; }
    if (compareA) { compareA = null; scene.labelsOn = null; scene.dirty = true; return; }
    if (scene.expanded && !scene.zoom) { $('blk-expand').click(); return; }
    if (live && assembly.release()) return;
    if (rp) { scene.stopReplay(); return; }
    const some = pinned || guideOpen() || typing || band || pickK || hlPool || tools.isOpen || scene.zoom;
    if (scene.zoom) scene.setZoom(null); if (pinned) unpin(); if (guideOpen()) showGuide(false); if (typing) ev.target.blur(); if (band) setBand(null); if (pickK) setPick(null); if (hlPool) setPool(null);
    if (!some && kiosk && !document.fullscreenElement) setKiosk(false);       // nada que cerrar: Esc sale del modo pantalla
    return;
  }
  if (typing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.key === '/') { ev.preventDefault(); $('q').focus(); }
  else if (ev.key === '?') showGuide(!guideOpen());
  else if (ev.key === 'i' && !txv.isOpen) toggleReport();
  else if (ev.key === 'k' && !tools.isOpen) setKiosk(!kiosk);
  else if (ev.key === 'p' && !tools.isOpen && !txv.isOpen) setPause(!paused);
  else if (ev.key === 'f' && !tools.isOpen) toggleFull();
  else if ((ev.key === '+' || ev.key === '=' || ev.key === '-') && !tools.isOpen && !txv.isOpen) {      // lupa: sobre la tx señalada, o en el centro del panel
    const p = pinned ? scene.screenOf(pinned) : null;
    zoomBy(ev.key === '-' ? 1 / 1.5 : 1.5, pinned ? (pinned.where === 'block' ? 'block' : 'pool') : null, p?.x, p?.y);
  }
  else if (ev.key === '0' && scene.zoom) scene.setZoom(null);
  else if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !ev.shiftKey && !ev.defaultPrevented && !pinned && !txv.isOpen && !tools.isOpen && ev.target !== lbar && !ev.target.closest?.('dialog,[role="menu"],[role="listbox"],.adv')) {
    ev.preventDefault(); stepBlock(ev.key === 'ArrowRight' ? -1 : 1);
  }
  else if (lastKey === '2' && ev.key === '1') {           // 21
    scene.burst(210); scene.pulse = 1;
    note(T`21 000 000. Ni uno más. 🔒`);
  }
  lastKey = ev.key;
});

if (badApi) note(T`?api= no válida: usando ${hostTxt()}.`);
// El servidor llegó solo por un enlace (?api=: ni el tuyo de ⚙ ni el por defecto; mempool.space también cuenta).
// El mempool se dibuja con él, como siempre; pero tus txs seguidas, direcciones y carteras esperan hasta
// que lo confirmes, una vez por visita. «Ignorar» recarga sin ?api= (con tu servidor). Nada se guarda.
function linkStrip() {
  const box = $('lnk');
  if (!srv().hold || demo || kLock) { box.hidden = true; return; }
  const h = srv().name, why = T`Hasta que lo confirmes no se le pregunta por tus txs seguidas, direcciones ni carteras. No se guarda.`;
  const use = el('button', 'lnk-y', T`Usar este servidor`), skip = el('button', 'lnk-n', T`Ignorar`);
  use.type = skip.type = 'button';
  const t = el('span', 'lnk-t', T`Este enlace usa ${h}`), n = el('span', 'lnk-m', T`txs seguidas y direcciones, en pausa`);
  t.title = n.title = why;
  box.setAttribute('role', 'region'); box.setAttribute('aria-label', T`Servidor del enlace`);
  box.replaceChildren(el('i', '', null), t, n, el('span', 'lnk-a', null, use, skip));
  use.onclick = () => {
    linkOk = true; box.hidden = true; box.replaceChildren();
    watch?.resume(); addrs?.resume(); tools?.refresh();
    note(T`Usando ${h} en esta visita`);
  };
  skip.onclick = () => { const q = new URLSearchParams(location.search); q.delete('api'); location.assign(pageUrl(q)); };
  box.hidden = false;
}
linkStrip();

// Cambiar de vista no reinicia la fuente, la plantilla ni el historial.
const assembly = createAssembly(scene, {
  state: () => ({ ids:candidate.ids, count:mem?.count, height:viewing?.height, paused, holding, delta:latestChange, estimate:proj[0],
    offline:!!offAt || connState === 'error', replaySecs:rp?.plan.secs || 0 }),
  reduce, box:cssBox, open:id => { if (!kLock) txv.open(id); },
  tip:(e,x,y) => showTip(e,x/pageZoom,y/pageZoom), hide:hideTip,
});
function setLive(on) {
  if (live === on || kLock || overlay) return;
  closeTx?.();
  scene.stopReplay();
  if (on) {
    scene.setZoom(null);
    if (scene.expanded) $('blk-expand').click();
    if (guideOpen()) showGuide(false);
    report?.close(); unpin();
    if (chain[0] && viewing?.id !== chain[0].id) showBlock(chain[0], { first:true });
  }
  live = on;
  if (!live && !trend) UI.trend().then(mountTrend, loadFail);
  assembly.reset(); scene.assembly = on ? assembly : null;
  document.body.classList.toggle('live',on);
  $('view-live').setAttribute('aria-pressed',String(on));
  const q = new URLSearchParams(location.search);
  if (on && !kiosk) q.delete('view'); else q.set('view',on ? 'live' : 'explorer');
  history.replaceState(history.state,'',pageUrl(q));
  scene.dirty = true;
  dispatchEvent(new Event('resize'));
  fitHeader(); scene.resize();
}
scene.assembly = live ? assembly : null;
$('view-live').setAttribute('aria-pressed',String(live));
$('view-live').onclick = () => { scene.stopReplay(); setLive(true); };
$('view-explorer').onclick = () => setLive(false);
$('view-immersive').onclick = () => { scene.stopReplay(); setKiosk(true); };
$('a-pause').onclick = () => setPause(!paused);
$('a-report').onclick = () => toggleReport();
$('a-replay').onclick = startReplay;
loadLast();
src.start();
// enlace directo a una transacción: ?tx=<txid>
if (kLock) { /* pantalla bloqueada: no se abre nada, ni la tx de la URL */ } else if (params.get('tx') && !txv.open(params.get('tx'), { push: false })) {
  params.delete('tx');                              // txid no válido (o ya no está en la demo): fuera de la URL
  window.history.replaceState(null, '', pageUrl(params));
} else if (badColor || badPal || location.href.split('#')[0].endsWith('?')) {
  window.history.replaceState(null, '', pageUrl(params));      // un «?» suelto heredado: se limpia
}
bootUi();                                                // lo que guardaste lo necesita (sonido, avisos, direcciones, una tx seguida…): que llegue ya
{ // …y si no, con el primer gesto: quien toca algo va a querer el menú, una tx o el buscador
  const EVS = ['pointerdown', 'keydown'];
  const warm = () => { if (kLock || !navigator.onLine) return; for (const t of EVS) removeEventListener(t, warm, true); loadUi().catch(() => {}); };
  for (const t of EVS) addEventListener(t, warm, { capture: true, passive: true });
}

// ---------- tirar hacia abajo para recargar (pull.js) ----------
// La app instalada en un iPhone no tiene gesto ni botón de recarga. En una pantalla táctil, tirar hacia abajo
// desde la franja de arriba (cabecera, franjas de aviso y, en móvil, la leyenda; nunca el lienzo, que tiene sus
// gestos) saca una pastilla que sigue al dedo; soltarla pasado el umbral recarga (cómo, en pull.js). No en modo
// pantalla, ni con algo abierto (una tx, Herramientas, un diálogo, el informe, la repetición), ni escribiendo,
// ni grabando, ni con un aviso a medio activar, ni con la página ampliada con dos dedos. pull.js llega con el
// primer toque.
{
  const zones = [document.querySelector('body>header'), $('off'), $('lnk'), $('watch'), document.querySelector('.legend')], mainEl = document.querySelector('main');
  const typing = () => { const a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable); };
  const pullBusy = () => kiosk || !!rp || !!video?.isOn || pip.open || typing() || (window.visualViewport?.scale || 1) > 1.01 || !!watch?.list.some(w => push?.busy(w.id))      // (un aviso activándose o quitándose)
    || !!document.querySelector('dialog[open],[role="dialog"]:not([hidden]),#rep:not([hidden]),#guide:not([hidden])');
  let was = false;                                       // ¿había algo abierto al poner el dedo? Ese mismo toque cierra el menú: no es un tirón
  addEventListener('pointerdown', ev => { if (ev.pointerType === 'touch') was = pullBusy(); }, { capture: true, passive: true });
  const can = t => { if (was || pullBusy()) return false; const z = zones.find(z => z.contains(t)); return !!z && (z.getBoundingClientRect().top < mainEl.getBoundingClientRect().top || (z === zones[0] && !!scene.rail)); };      // (móvil apaisado: la cabecera va en la columna, a la altura de la escena; tirar de ella también vale)
  const opt = { capture: true, passive: true };
  const arm = ev => {
    if (kLock) return;
    removeEventListener('touchstart', arm, opt);
    import('./pull.js').then(m => { m.createPull({ zones, can, busy: pullBusy, live: () => gotData && lastStatus?.state === 'ok', retry: () => src.retryNow(), say: note, still: () => reduce.matches, first: ev, log: pgLog('pull') }); PG.mods.pull = 'ok'; },
      () => { PG.mods.pull = 'error'; addEventListener('touchstart', arm, opt); });
  };
  addEventListener('touchstart', arm, opt);
}

// ---------- hojas: bajarlas con el dedo las cierra (sheet.js) ----------
// En el teléfono la tx y Herramientas (con Ajustes y todos sus paneles) son hojas que suben desde abajo; el Informe
// y los diálogos, tarjetas. Bajarlas con el dedo desde arriba del todo (o desde su cabecera) las cierra, como en iOS;
// leer (desplazar su lista) nunca: las reglas, en sheet.js. Llega con el primer toque; con ratón o en una pantalla
// ancha no hace nada. La × y tocar fuera siguen igual. En una pantalla táctil también llega solo, poco después de
// abrir (una tx de un enlace ya está abierta: el primer gesto puede ser bajarla).
{
  const on = () => (narrow.matches || (LAND.matches && coarse.matches)) && !kLock && !kiosk, opt = { capture: true, passive: true };      // (móvil apaisado, 844–932 de ancho: también)
  let asked = false;
  const arm = () => {
    if (asked || kLock) return;                           // (con la pantalla bloqueada sigue esperando un toque)
    asked = true;
    removeEventListener('touchstart', arm, opt);
    import('./sheet.js').then(m => {
      m.createSheets({ still: () => reduce.matches, log: pgLog('sheet'), sheets: [
        { el: $('txv'), name: 'tx', on, close: () => closeTx?.() },
        { el: $('tools'), name: 'tools', on, close: () => tools?.close(false) },
        { el: $('rep'), name: 'rep', on, close: () => report?.close(), fade: true },
        { el: cfg, name: 'cfg', on, close: () => cfg.close('cancel'), fade: true },
        { el: $('card'), name: 'card', on, close: () => $('card').close(), fade: true }] });
      PG.mods.sheet = 'ok';
    }, () => { PG.mods.sheet = 'error'; asked = false; addEventListener('touchstart', arm, opt); });
  };
  addEventListener('touchstart', arm, opt);
  if (navigator.maxTouchPoints > 0 && coarse.matches) setTimeout(arm, 1500);
}

// Cambio de idioma sin recargar: i18n.js ya ha repintado lo que coincide tal cual con una frase;
// aquí se rehace lo que se compone a trozos (cifras, rótulos, tarjetas) y lo que está abierto.
debugHook('__lang', setLanguage);
onLang(() => {
  const run = f => { try { f(); } catch (e) { console.error(e); } };
  projSig = null;                                         // lo que se pinta solo si cambia: ahora cambia
  [applyColors, updateTitle, serverLabel, () => updateHeight(false), renderBand, renderTpl,
    () => { if (mem) { $('s-count').textContent = nf.format(mem.count); $('s-vsize').textContent = fmtVsize(mem.vsize); } if (isFinite(inflow)) $('s-inflow').textContent = nf.format(Math.round(inflow)); poolLabel(); },
    () => { $('sr').textContent = ''; if (lastCut != null) legendCut(lastCut); },
    () => $('feed-list').replaceChildren(),               // la lista de llegadas se vuelve a llenar sola en segundos
    () => tools.refresh(), () => watch?.update(), () => follow?.update(), () => pulse?.update(), () => advisor?.update(),
    () => { if (viewing?.thumb && !scene.flight) blockLabel(viewing, { sealed: true, keep: true }); else if (report?.isOpen && viewing) report.render(viewing, hlPool); },
    () => document.querySelectorAll('.ago[data-ts]').forEach(n => { n.textContent = ago(+n.dataset.ts); if (n.title) n.title = fmtDate(+n.dataset.ts); }),
    () => dispatchEvent(new Event('resize'))].forEach(run);
});
