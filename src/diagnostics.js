import { T } from './i18n.js';
import { VER, nf } from './format.js';
import { DEFAULT_API, PUBLIC_API, hostOf } from './servers.js';
import { perm as notifyPerm } from './platform.js';

// Diagnóstico para pedir ayuda: versión, tipo de servidor, estado y latencias, navegador y pantalla.
// Sin datos personales: la dirección de un servidor propio no se incluye (solo que es «propio»),
// ni txs seguidas, ni búsquedas, ni idioma o zona horaria.
export function diagText({ src, demo, base, connState, chain, scene, theme, pal, colorMode, reduce, hitos, comets, sound,
    kiosk, push, watch, awake, touchInfo, PG, pageZoomed, paused, lastTxAt, gotData, stale, cv }) {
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
}
