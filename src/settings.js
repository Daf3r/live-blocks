import { T, N, tr, getLang } from './i18n.js';
import { icon } from './icons.js';
import { relayPref } from './avisos.js';
import { noticeView } from './notice-view.js';
import { VER, isUtc } from './format.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const IOS_ADD = N`Compartir → Añadir a pantalla de inicio`;

// ---------- Ajustes: una sola pantalla ----------
// ⚙ y «Ajustes» en Herramientas abren lo mismo: servidor y apariencia, sonido, avisos, escena, datos, carteras
// y la app. Cada ajuste vive solo aquí (el filtro del menú lo encuentra por su nombre y lo cambia allí mismo).
export function serverState(node,src,demo,hostTxt) {
  if (!node) return;
  const h = src.health?.();
  const status = demo ? '' : ({ok:h?.slow ? T`va lento` : T`conectado`, degraded:T`con problemas`,
    error:T`sin conexión`, connecting:T`conectando`})[h?.state] || '';
  const label = demo ? 'demo' : src.onBackup ? T`respaldo · ${hostTxt()}` : hostTxt();
  node.textContent = status ? status+' · '+label : label;
  node.parentElement.classList.toggle('bk', !demo && (src.onBackup || h?.state === 'error' || h?.slow));
}

export function cfgView(context) {
  const { tools, openServers, prefItems, lookItems, sceneItems, demo, src, hostTxt, backupSave, backupLoad, wipeLocal, installNow, installApp, push, sound, avisos, store, addrs, showGuide, copyDiag, SAVE_KO } = context;
  const box = el('div', 'cf'), secs = {};
  const sec = (id, title, ...kids) => { const s = el('section', 'cf-s', null, el('h3', '', title), ...kids); s.dataset.s = id; s.tabIndex = -1; secs[id] = s; return s; };
  const act = (text, run, title) => { const b = el('button', 'fw-a', text); b.type = 'button'; if (title) b.title = title; b.onclick = run; return b; };
  const gen = el('div'), esc = el('div'), srvN = el('small'), srvB = el('button', 'tl-i sub', null, el('span', 'tl-l', T`Servidor`), srvN);
  srvN.id = 'cfg-status';
  srvB.type = 'button'; srvB.onclick = () => { tools.close(false); openServers(); };
  const rows = (host, items, tag) => host.replaceChildren(...items.filter(Boolean).map((it, n) => {
    const row = el('div', 'tl-i tl-seg'), seg = el('span', 'sgc');
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', it.label);
    it.options.forEach((o, k) => { const b = el('button', '', o.label); b.type = 'button'; b.setAttribute('aria-pressed', String(!!o.on)); b.dataset.k = `${tag}${n}-${k}`; if (o.lang) b.lang = o.lang; if (o.title) b.title = o.title;
      b.onclick = async () => {
        await o.run();
        if (!box.isConnected) return;
        let panel = box;
        if (o.lang && !o.on) {
          // Los títulos, ayudas y controles de avisos también cambian de idioma.
          panel = cfgView(context).box;
          for (const f of box.querySelectorAll('.pf-own input')) panel.querySelector(`.pf-own input[type="${f.type}"]`).value = f.value;
          if (own) panel.querySelector('.pf-own').open = own.open;
          tools.show(T`Ajustes`, panel);
        } else draw();
        panel.querySelector(`[data-k="${b.dataset.k}"]`)?.focus();
      };
      seg.append(b); });
    row.append(el('span', 'tl-l', it.label), seg);
    if (it.hint) {
      if (it.options.length > 2) row.classList.add('quality');
      const hint = el('small', 'pf-n', it.hint);
      hint.id = 'cfg-help-' + tag + n;
      row.setAttribute('aria-describedby',hint.id);
      row.append(hint);
    }
    return row;
  }));
  const draw = () => {
    const [lang, ecoIt, hora, hcIt, cam] = prefItems();
    rows(gen, [lang, ...lookItems(), hcIt, hora], 'g');
    rows(esc, [...sceneItems(), cam, ecoIt], 'e');
    serverState(srvN,src,demo,hostTxt);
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
    : way === 'ios' ? el('p', 'cf-inst', null, el('b', '', T`Instalar app`), icon('share', 18), el('span', '', tr(IOS_ADD))) : null;
  const own = push?.can && !demo ? relayPref(push) : null;          // «Tu propio servidor de avisos» (se construye una vez: lo escrito no se pierde)
  const notices = !demo && noticeView({ src, srv:context.srv, push, openServers:srvB.onclick, go:id => go(id) });
  box.append(...[
    sec('gen', T`General`, srvB, gen),
    sound.supported && sec('snd', T`Sonido`, avisos.soundSection()),
    !demo && sec('av', T`Avisos`, avisos.section(own, notices)),
    sec('esc', T`Escena`, esc),
    sec('dat', T`Datos`, !demo && bk, el('div', 'fw-acts', null, wipeB), wipeR, store.unsaved > 0 && saveKo()),
    addrs && sec('xp', T`Carteras`, addrs.flagView()),
    sec('app', T`App`, el('div', 'fw-acts', null, act(T`Cómo leerlo`, () => showGuide(true)), act(T`Recargar la app`, () => location.reload()),
      act(T`Copiar diagnóstico`, copyDiag, T`Versión, servidor, pantalla y opciones, sin datos personales: para pedir ayuda`), way === 'prompt' && inst), way === 'ios' && inst, el('p', 'pf-n', VER)),
  ].filter(Boolean));
  // Índice de Ajustes. Se conserva el DOM de las secciones, incluida la edición del relé.
  const nav = el('nav', 'cf-index');
  nav.setAttribute('aria-label', T`Secciones`);
  for (const [id, section] of Object.entries(secs)) {
    const link = act(section.firstChild.textContent, () => go(id));
    section.id = 'sec-' + id;
    section.setAttribute('aria-labelledby', section.firstChild.id = section.id + '-title');
    link.setAttribute('aria-controls', section.id);
    nav.append(link);
  }
  box.prepend(nav);
  // En las secciones largas el encabezado es el primer destino de lectura.
  const go = id => requestAnimationFrame(() => {
    const target = id === 'connections' ? notices?.connections : id === 'relay' && own ? own : secs[id === 'relay' ? 'av' : id];
    if (!target?.isConnected) return;
    if (target.matches('details')) target.open = true;
    target.scrollIntoView({ block: 'start' });
    (target.matches('details') ? target.querySelector('summary') : target).focus({ preventScroll: true });
  });
  return { box, go };
}

export const preferences = ({ setLanguage, eco, ecoAuto, balanced, maxDetail, quality, setZone, hc, setHc, cine, setCine }) => [
  { label: T`Idioma`, options: [
    { label: 'Español', lang: 'es', on: getLang() === 'es', run: () => setLanguage('es') },
    { label: 'English', lang: 'en', on: getLang() === 'en', run: () => setLanguage('en') },
    { label: 'Português', lang: 'pt', on: getLang() === 'pt', run: () => setLanguage('pt') },
    { label: 'Français', lang: 'fr', on: getLang() === 'fr', run: () => setLanguage('fr') }] },
  { label: T`Calidad gráfica`, kw:T`Ahorro de energía`+' '+T`Detalle`,
    hint: eco ? T`30 fotogramas por segundo, sin la luz del corte ni cometas` + (ecoAuto ? T`. Encendido porque tu navegador pide ahorrar datos` : '')
      : balanced ? T`Mantiene el relieve y reduce los reflejos y las estelas.`
      : maxDetail ? T`Más detalle en las piezas y en el minado. Consume más energía.`
      : T`Los efectos se ajustan a la fluidez de tu pantalla.`,
    options: [
      { label:T`Auto`, on:!eco && !maxDetail && !balanced, run:()=>quality('auto') },
      { label:T`Económica`, on:eco, run:()=>quality('eco') },
      { label:T`Equilibrada`, on:!eco && balanced, run:()=>quality('balanced') },
      { label:T`Cinemática`, on:!eco && maxDetail, run:()=>quality('detail') }] },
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
export const appearance = ({ discrete, shield, comfy, setComfy, textSize, setTextSize, theme, setTheme, colorMode, setColorMode, pal, setPal }) => [
  { label: T`Vista discreta`, kw:T`Modo presentación`, options: [false,true].map(on => ({ label:on ? T`Sí` : T`No`, title:on ? T`Modo presentación` : undefined, on:discrete===on, run:()=>shield(on) })) },
  { label: T`Densidad`, options: [false,true].map(on => ({label:on ? T`Cómoda` : T`Compacta`, on:comfy===on, run:()=>setComfy(on) })) },
  { label: T`Texto`, options: [100,125,150,200].map(n=>({label:n+'%', on:textSize===n, run:()=>setTextSize(n) })) },
  { label: T`Tema`, kw: T`modo noche apariencia`, options: [
    { label: T`Oscuro`, on: theme === 'dark', run: () => setTheme('dark') },
    { label: T`Claro`, on: theme === 'light', run: () => setTheme('light'), title: T`Interfaz clara; la escena sigue oscura, que es donde se leen los colores de fee` }] },
  { label: T`Color`, options: [
    { label: T`Absoluto`, on: colorMode === 'abs', run: () => setColorMode('abs'), title: T`Escala fija, 0,1–100 sat/vB: un color significa siempre lo mismo` },
    { label: T`Adaptativo`, on: colorMode === 'auto', run: () => setColorMode('auto'), title: T`La escala se ajusta al mempool y amplía las tarifas muy próximas del bloque candidato` }] },
  { label: T`Paleta`, options: [
    { label: T`Normal`, on: pal === 'std', run: () => setPal('std'), title: T`Índigo → magenta → naranja → amarillo` },
    { label: T`Daltonismo`, on: pal === 'cb', run: () => setPal('cb'), title: T`Azul → verde → amarillo: se distingue por claridad, sin depender del rojo y el verde` }] },
];
export const effects = ({ ambient, setAmbient, haptic, setHaptic, hitos, setHitos, demo, comets, setComets }) => [
  { label:T`Modo ambiental nocturno`,
    hint:T`Oscurece la pantalla, suaviza el movimiento y baja el sonido si está activo. Al salir, recuperas tu tema y volumen.`,
    options:[false,true].map(on => ({ label:on ? T`Sí` : T`No`, on:ambient === on, run:() => setAmbient(on) })) },
  typeof navigator.vibrate === 'function' && { label:T`Vibrar al minar`,
    options:[false,true].map(on=>({ label:on ? T`Sí` : T`No`, on:haptic === on, run:()=>setHaptic(on) })) },
  { label: T`Hitos`, options: [
    { label: T`No`, on: !hitos, run: () => setHitos(false) },
    { label: T`Sí`, on: hitos, run: () => setHitos(true), title: T`Una marca en la tira y una nota cuando un bloque tiene algo especial: altura redonda, ajuste de dificultad, halving o récord entre los recientes` }] },
  !demo && { label: T`Cometas`, options: [
    { label: T`No`, on: !comets, run: () => setComets(false) },
    { label: T`Sí`, on: comets, run: () => setComets(true), title: T`Una estela breve cuando entra una tx que paga 20 veces la mediana del próximo bloque o pesa 100 kvB o más. Como mucho una por minuto` }] },
];
