// «Sonido» y «Avisos» de Ajustes (main.js): el sonido con sus pruebas, y UN control para todos los avisos.
// «Avisos» tiene tres niveles y una sola manera de decirlo en toda la app:
//   Apagados · Con la app abierta · También cerrada
// No guarda nada nuevo; es otra forma de leer lo que ya había:
//   Apagados            → sin lb.notify ni lb.pauto, y ninguna tx en el servidor de avisos
//   Con la app abierta  → lb.notify (la notificación local de watch.js), sin lb.pauto
//   También cerrada     → lb.notify + lb.pauto: cada tx que sigues se activa en el servidor de avisos (push.js)
// La 🔔 de cada tx sigue siendo la excepción tx a tx. La primera vez, «También cerrada» enseña qué sale y
// espera tu «Activar»; después, un toque basta.
// Más «Pantalla encendida» (lb.wake): mientras sigues una tx que espera y miras la página, la pantalla
// no se apaga sola (Screen Wake Lock); así el móvil no congela la página. Apagado por defecto: gasta batería.
import { T } from './i18n.js';
import { show, permHelp, installHelp, needsInstall, perm, here, noNotify, osHint, ios } from './notify.js';
import { fmtShort } from './format.js';
import { whyText, showFp, relayUrl } from './push.js';
import { pingRunner, consentBits, privacyShort, busyText } from './pushcard.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const btn = (cls, text, title) => { const b = el('button', cls, text); b.type = 'button'; if (title) b.title = title; return b; };
const say = (n, text, kind) => { if (n.textContent !== text) n.textContent = text; n.dataset.k = kind || ''; n.hidden = !text; };
const VOLS = ['low', 'normal', 'high'];                       // el volumen de sound.js (lb.vol)
const LEVELS = ['off', 'open', 'closed'];
// los estilos de sound.js (lb.snd): [id, botón, qué es]
const STYLES = () => [
  ['classic', T`Clásico`, T`El de siempre: campana para el bloque, cristal para tu tx y madera para los hitos`],
  ['marimba', T`Marimba`, T`Notas de madera, cálidas: suben y se quedan en un acorde`],
  ['calm', T`Calma`, T`Acordes suaves que se abren despacio y se apagan solos, sin golpe`],
  ['min', T`Mínimo`, T`Toques cortos y secos, para enterarte sin música`],
  ['ambient', T`Ambient`, T`Cristal estéreo. Las piezas grandes suenan más graves y cada una se oye donde encaja.`],
];

// Wake Lock: solo con la página a la vista (el navegador la suelta al ocultarla) y solo si hay una tx esperando.
export function createAwake({ store, pending, onChange }) {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  let on = supported && store.get('lb.wake') === '1', lock = null, busy = false, err = '';
  async function sync() {
    const need = on && pending() > 0 && !document.hidden;
    if (need && !lock && !busy) {
      busy = true;
      try { lock = await navigator.wakeLock.request('screen'); err = ''; lock.addEventListener('release', () => { lock = null; onChange?.(); }); }
      catch (e) { err = String(e?.message || e || '').slice(0, 120); }
      busy = false; onChange?.();
      if (lock && !(on && pending() > 0 && !document.hidden)) sync();      // cambió mientras se pedía
    } else if (!need && lock) { const l = lock; lock = null; try { await l.release(); } catch { /* ya suelta */ } onChange?.(); }
  }
  document.addEventListener('visibilitychange', sync);
  return {
    supported, sync,
    get on() { return on; }, get held() { return !!lock; }, get err() { return err; },
    set(v) { on = !!v && supported; if (on) store.set('lb.wake', '1'); else store.del('lb.wake'); err = ''; sync(); onChange?.(); },
  };
}

// sound (sound.js) · watch (watch.js) · awake (arriba) · demo · push (push.js)
export function createAvisos({ sound, watch, awake, demo, push, blockId, masked = () => false }) {
  const p = here(), mobile = p === 'ios-app' || p === 'android' || p === 'mobile';
  const live = new Set();                                         // lo que hay pintado ahora: cada uno, con su paint()
  let busy = '', msg = null, asking = false;                      // nivel que se está aplicando · { text, kind } de lo último · consentimiento a la vista

  function seg(label, opts) {
    const row = el('div', 'tl-i tl-seg'), s = el('span', 'sgc');
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', label);
    const bs = opts.map(o => { const b = btn('', o.label); b.onclick = o.run; s.append(b); return b; });
    row.append(el('span', 'tl-l', label), s);
    return { row, bs };
  }
  const press = (s, k) => s.bs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)));
  // lo que ya no está en la página se olvida (tras haber estado: recién creado aún no se ha colgado)
  function update() {
    if (masked() || push?.switching) asking = false;
    for (const u of live) {
      if (u.root.isConnected || u.mounting) u.paint();
      else { u.stop?.(); live.delete(u); }
    }
  }
  const track = u => {
    live.add(u); u.mounting = true; u.paint();
    queueMicrotask(() => { u.mounting = false; });
    return u;
  };

  // ---------- el nivel ----------
  const can = !demo;
  const level = () => (!can || perm() === 'unsupported' ? 'off' : push?.auto ? 'closed' : watch.notify.want ? 'open' : 'off');
  function permission() {
    return watch.notify.perm === 'denied' ? T`Permiso bloqueado` : T`Falta permiso`;
  }
  const waiting = () => watch.list.filter(w => !w.c && w.st !== 'gone').map(w => w.id);
  // Quitar del servidor de avisos lo que hubiera: tx a tx (así se conserva que ya aceptaste qué sale); si
  // no responde, se anula la suscripción entera (push.wipe): ya no puede llegar nada.
  async function dropPush() {
    if (!push?.active) return;
    for (const id of watch.list.map(w => w.id).filter(id => push.has(id))) { const r = await push.off(id); if (!r.ok) break; }
    if (push.active && !(await push.wipe(4000)).ok) msg = { text:T`El relé no confirmó el borrado. La caducidad habitual es de 72 h.`, kind:'ko' };
  }
  // Cambiar de nivel, con tu toque. ok = ya viste qué sale y pulsaste «Activar».
  async function setLevel(lv, ok = false) {
    if (!can || busy || push?.switching || !LEVELS.includes(lv) || (lv !== 'off' && perm() === 'unsupported')) return;
    msg = null;
    if (lv === 'closed') {
      if (!push?.supported || masked()) return;
      if (!ok && !push.consented && !push.auto && !push.active) { asking = true; update(); return; }   // la primera vez: antes, qué sale
      asking = false; busy = lv; update();
      const dest = push.destination;
      const ids = waiting().filter(id => !push.has(id));
      if (ids.length) {
        watch.notify.set(true, false);                            // la intención; el permiso lo pide push.on, en este mismo gesto
        const r = await push.on(ids[0]);
        if (!r.ok && r.why !== 'conf') msg = { text: push.whyText(r), kind: 'ko' };
        if (dest === push.destination && !push.switching && perm() === 'granted' && !['unsupported', 'sw', 'subscribe', 'gesture'].includes(r.why)) {
          push.setAuto(true);
          // «unknown» es cosa de esa tx (el servidor de avisos no la ve): se dice y se sigue con las demás
          for (const id of ids.slice(1)) { const q = await push.on(id); if (!q.ok && q.why !== 'conf') { msg = { text: push.whyText(q), kind: 'ko' }; if (q.why !== 'unknown') break; } }
        }
      } else if (await watch.notify.set(true) && dest === push.destination) push.setAuto(true);  // sin txs esperando: el permiso, con este toque
    } else {
      asking = false; busy = lv; update();
      if (lv === 'open') await watch.notify.set(true); else watch.notify.set(false);
      push?.setAuto(false);
      await dropPush();
    }
    busy = ''; update();
  }

  // El control: «Avisos» y sus tres opciones; debajo, una línea (solo si hay algo que decir o que arreglar)
  // y «Probar». El mismo en Ajustes y en «Siguiendo».
  function control() {
    const root = el('div', 'nv'), s = el('span', 'sgc nv-s'), thumb = el('i', 'nv-th');
    root.setAttribute('role', 'group'); root.setAttribute('aria-label', T`Avisos`);
    thumb.setAttribute('aria-hidden', 'true'); s.append(thumb);
    const bs = [T`Apagados`, T`Con la app abierta`, T`También cerrada`].map((name, i) => { const b = btn('', name); b.onclick = () => setLevel(LEVELS[i]); s.append(b); return b; });
    const st = el('p', 'nv-st'); st.setAttribute('role', 'status'); st.setAttribute('aria-live', 'polite');
    const ask = el('div', 'nv-c'); ask.hidden = true;
    const test = btn('fw-a nv-t', T`Probar`), res = el('p', 'nv-st nv-r'); res.setAttribute('role', 'status'); res.hidden = true;
    const ping = push ? pingRunner(push, (t, k) => say(res, t, k)) : null;
    let testing = 0, lastRoute;
    const stop = () => { testing++; ping?.stop(); test.disabled = false; say(res, ''); };
    test.onclick = async () => {
      const ticket = ++testing;
      test.disabled = true;
      try {
        if (push?.count) { await ping.run(); return; }      // la de verdad: servidor de avisos → servicio push → aquí
        say(res, T`Probando…`);
        const r = await show(T`Prueba de Live·Blocks`, { body: T`Prueba local de notificaciones en este dispositivo.`, tag: 'lb-test', renotify: true });
        if (ticket === testing) say(res, r.ok ? (r.listed ? T`El navegador indicó que se mostró` : T`Solicitado al navegador`) + '.' + ' ' + osHint(p) : r.why === 'denied' || r.why === 'default' ? permHelp(r.why) : T`✗ El navegador no la ha mostrado.` + ' ' + osHint(p), r.ok ? 'ok' : 'ko');
      } finally { if (ticket === testing) test.disabled = false; }
    };
    const route = el('div', 'nv-route'), destination = el('b'), path = el('span');
    route.append(destination, path);
    root.append(el('span', 'nv-l', T`Avisos`), s, route, ask, st, el('div', 'nv-a', null, test), res);
    let shown = false;
    function paint() {
      root.hidden = !can; if (!can) return;
      const lv = level(), k = LEVELS.indexOf(busy || lv), pm = watch.notify.perm, n = push?.count || 0;
      s.style.setProperty('--i', String(k)); root.dataset.lv = LEVELS[k];
      bs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)));
      root.setAttribute('aria-busy', String(!!busy));
      // sin notificaciones aquí (iPhone en Safari: hace falta instalar la app), solo cabe «Apagados»
      const none = pm === 'unsupported';
      for (const [i, b] of bs.entries()) {
        b.disabled = !!push?.switching || (i > 0 && none) || (i === 2 && (!push?.supported || masked()));
        b.setAttribute('aria-disabled', String(!!busy || b.disabled));
      }
      bs[2].setAttribute('aria-expanded', String(asking));
      const routeId = [lv, pm, push?.destination, !!n].join('/');
      if (lastRoute !== routeId) { stop(); lastRoute = routeId; }
      const blocked = (lv !== 'off' || n) && pm !== 'granted';
      route.hidden = masked() || none || (!n && lv === 'off' && !asking);
      route.classList.toggle('warn', !!blocked);
      const remote = !masked() && (n || lv === 'closed' || asking);
      destination.textContent = remote ? relayName(push) : T`En este dispositivo`;
      path.textContent = blocked ? permission() : remote ? push.host : T`Permiso concedido`;
      test.textContent = n ? T`Probar el relé` : T`Probar en este dispositivo`;
      bs[2].title = !none && !push?.supported ? T`Este navegador no puede avisar con la app cerrada.` : '';
      // el consentimiento de la primera vez: qué sale, y «Activar»
      if (asking && !shown) {
        const go = btn('fw-a fw-go', T`Activar`), no = btn('fw-a', T`Cancelar`);
        const dest = push.destination;
        go.onclick = () => {
          if (dest === push.destination) setLevel('closed', true);
          else { asking = false; update(); bs[2].focus(); }
        };
        no.onclick = () => { asking = false; update(); bs[2].focus(); };
        ask.replaceChildren(...consentBits(push, true), el('div', 'fw-acts', null, go, no));
        ask.hidden = false; shown = true;
        if (root.isConnected) { go.focus({ preventScroll: true }); ask.scrollIntoView?.({ block: 'nearest' }); }
      } else if (!asking && shown) {
        if (ask.contains(document.activeElement)) bs[k].focus({ preventScroll: true });
        ask.hidden = true; ask.replaceChildren(); shown = false;
      }
      const failed = lv === 'closed' && !busy ? waiting().map(id => push.last(id)).find(Boolean) : null;
      const x = push?.soonest, until = x ? ' ' + T`Caduca el ${fmtShort(Math.floor(x / 1000))}.` : '';
      const [text, kind] = busy ? [busy === 'closed' ? busyText(push, waiting().find(id => push.busy(id)) || '') : T`Guardando…`, '']
        : msg ? [msg.text, msg.kind]
          : none ? [needsInstall() ? installHelp() : noNotify(), '']
            : lv !== 'off' && pm !== 'granted' ? [permHelp(pm), 'ko']
              : push?.blocked ? [push.whyText({ why: 'denied' }), 'ko']
                : failed ? [push.whyText(failed), 'ko']
                  : lv === 'closed' ? [n === 1 ? T`✓ 1 tx con aviso.` + until : n ? T`✓ ${n} txs con aviso.` + until : T`Se activa sola al seguir una tx.`, n ? 'ok' : '']
                    : n ? [n === 1 ? T`🔔 1 tx avisa también con la app cerrada.` : T`🔔 ${n} txs avisan también con la app cerrada.`, '']
                      : lv === 'open' && mobile && push?.supported ? [T`Con la pantalla bloqueada puede no llegar.`, ''] : ['', ''];
      if (masked()) say(st, T`Vista discreta. Avisos de pago sin detalles y sonidos personales en pausa.`);
      else say(st, text, kind);
      test.hidden = masked() || (lv === 'off' && !n) || pm !== 'granted' || !!busy || !!push?.switching || asking;
      if (test.hidden && (!res.hidden || test.disabled)) stop();
    }
    // «Siguiendo» conserva su panel al cerrarlo. Al volver, vuelve a recibir eventos.
    const u = { root, paint: () => { live.add(u); paint(); }, stop };
    return track(u);
  }

  // ---------- Ajustes → Sonido ----------
  function soundSection() {
    const u = { root: el('div', 'pf av') };
    u.snd = seg(T`Sonido`, [{ label: T`No`, run: () => { sound.set(false); say(u.sr, ''); update(); } },
      { label: T`Sí`, run: () => testSound(true) }]);
    u.sst = el('p', 'av-st'); u.sst.setAttribute('aria-live', 'polite');
    // volumen (lb.vol) para todos los sonidos; al cambiarlo suena la prueba con el nuevo
    u.vol = seg(T`Volumen`, [T`Bajo`, T`Normal`, T`Alto`].map((label, i) => ({ label, run: () => { sound.setVol(VOLS[i]); update(); listen('test'); } })));
    // estilo (lb.snd): qué instrumento y qué música llevan; al elegirlo suena su bloque
    u.styles = STYLES();
    u.sty = seg(T`Estilo`, u.styles.map(([id, label]) => ({ label, run: () => { sound.setStyle(id); update(); listen('block'); } })));
    u.sty.bs.forEach((b, i) => { b.title = u.styles[i][2]; });
    u.sty.row.classList.add('av-sty');
    u.tone = el('p','pf-n');
    u.tone.id = 'sound-style-help';
    u.sty.row.setAttribute('aria-describedby',u.tone.id);
    // Se puede preparar cualquier combinación con el sonido apagado.
    // Solo las muestras de «Escuchar» producen audio al ajustar estas opciones.
    const choices = [
      ['night', T`Modo noche`, T`Baja el volumen 12 dB y silencia la escena y los cometas.`],
      ['paymentsOnly', T`Solo pagos`, T`Solo suenan las confirmaciones de las transacciones que sigues. Las notificaciones no cambian.`],
      ['signature', T`Firma musical`, demo
        ? T`Cada bloque simulado tiene cinco notas. Puedes repetirlas en su informe.`
        : T`Al minar, cinco notas del hash sustituyen al sonido de bloque. Puedes repetirlas en su informe.`],
      ['ambience', T`Ambiente dinámico`, T`Un acorde suave cambia con la actividad del próximo bloque y se apaga si no hay cambios.`],
      ['movements', T`Movimientos`, T`Distingue entradas, desplazamientos a la cola y salidas de la muestra. Los avisos tienen prioridad.`],
    ].map(([key, label, help]) => {
      const field = seg(label, [T`No`, T`Sí`].map((name, i) => ({
        label: name, run: () => { sound.setOption(key, i === 1); update(); },
      })));
      const hint = el('p', 'pf-n', help);
      hint.id = 'sound-' + key;
      field.row.setAttribute('aria-describedby', hint.id);
      return { key, field, hint };
    });
    u.land = seg(T`Al encajar`, [
      { label:T`No`, run:()=>{ sound.setLandings(false); update(); } },
      { label:T`Sí`, run:()=>{ sound.setLandings(true); update(); listen('landing'); } },
    ]);
    const help = el('p','pf-n',T`Con el sonido activo, un toque suave al entrar un grupo de piezas. Como máximo uno cada 3 s.`);
    // «Escuchar»: cada sonido, a voluntad (también con el sonido apagado: es tu toque). [tipo, botón, nombre, qué es]
    u.ls = el('div', 'av-ls', null, el('span', 'av-lt', T`Escuchar`));
    u.ls.setAttribute('role', 'group'); u.ls.setAttribute('aria-label', T`Escuchar cada sonido`);
    for (const [kind, label, name, what] of [
      ['block', T`Bloque`, T`Escuchar: bloque minado`, T`El principal: se ha minado un bloque`],
      ['conf', T`Tu tx`, T`Escuchar: tu tx confirmada`, T`Se ha confirmado una tx que sigues`],
      ['hito', T`Hito`, T`Escuchar: hito`, T`Breve: un bloque con algo especial o un aviso de comisión`],
      ['comet', T`Cometa`, T`Escuchar: cometa`, T`Muy suave: entra una tx enorme o que paga muchísimo`],
    ]) {
      const b = btn('fw-a', label, what); b.setAttribute('aria-label', name); b.onclick = () => listen(kind); u.ls.append(b);
    }
    for (const [label, name, delta, sample] of [
      [T`Ambiente`, T`Escuchar el ambiente`, { in: 8, out: 3 }, { ambience: true }],
      [T`Entra`, T`Escuchar la entrada de una pieza`, { in: 1 }],
      [T`Vuelve a la cola`, T`Escuchar un desplazamiento a la cola`, { out: 1 }],
      [T`Sale`, T`Escuchar la salida de una pieza`, { gone: 1 }],
    ]) {
      const b = btn('fw-a', label, name);
      b.setAttribute('aria-label', name);
      b.onclick = () => listen('flow', { delta, sample: sample || { movements: true } });
      u.ls.append(b);
    }
    u.stest = btn('fw-a', T`Probar sonido`, T`Suena con el estilo y el volumen elegidos, y se mide si llega señal a la salida de audio`); u.stest.onclick = () => testSound(false);
    u.sr = el('p', 'av-r'); u.sr.setAttribute('role', 'status'); u.sr.hidden = true;
    // apagado, lo demás queda plegado a un toque (se puede escuchar sin encenderlo); encendido, a la vista
    u.smore = el('details', 'av-sm', null, el('summary', '', T`Estilo, volumen y prueba`), u.sty.row, u.tone, u.vol.row,
      ...choices.flatMap(c => [c.field.row, c.hint]), u.land.row, help, u.ls, el('div', 'fw-acts', null, u.stest), u.sr);
    u.root.append(u.snd.row, u.sst, u.smore);
    if (sound.canRing) {
      u.ring = seg(T`Con el iPhone en silencio`, [{ label: T`Calla`, run: () => { sound.setRing(false); update(); } }, { label: T`Suena`, run: () => { sound.setRing(true); testSound(false); } }]);
      u.smore.append(u.ring.row, el('p', 'pf-n', T`Con «Suena» se oye aunque el iPhone esté en silencio; puede pausar la música de otras apps.`));
    }
    async function testSound(turnOn) {
      say(u.sr, T`Probando…`);
      const r = turnOn ? await sound.set(true) : await sound.preview('test');
      update();
      if (!r) return;
      const where = ios ? T` ¿No lo oyes? Quita el silencio del iPhone y sube el volumen.` : T` ¿No lo oyes? Sube el volumen y mira que la pestaña no esté silenciada.`;
      if (r.ok) say(u.sr, (r.db != null ? T`✓ Ha sonado (${String(r.db).replace('-', '−')} dB).` : T`✓ Ha sonado.`) + where, 'ok');
      else failed(r);
    }
    function failed(r) {
      if (r.why === 'blocked') say(u.sr, T`✗ El navegador no ha dejado sonar (estado: ${r.state}). Toca la página y vuelve a probar; si sigue así, recarga.`, 'ko');
      else if (r.why === 'silent') say(u.sr, T`✗ El audio está en marcha pero no llega señal a la salida. Recarga la página y vuelve a probar.`, 'ko');
      else if (r.why === 'busy') say(u.sr, T`Está sonando un aviso. Prueba de nuevo en unos segundos.`, 'ko');
      else if (r.why === 'unsupported') say(u.sr, T`Este navegador no tiene audio web.`, 'ko');
      else say(u.sr, '');
    }
    // un sonido concreto («Escuchar» o al cambiar el volumen): solo dice algo si no ha podido sonar
    async function listen(kind, options) {
      const r = await sound.preview(kind, kind === 'block' ? { id: blockId?.(), demo } : options);
      if (r.ok) { if (u.sr.dataset.k === 'ko') say(u.sr, ''); } else failed(r);
      update();
    }
    u.paint = () => {
      const st = sound.status();
      press(u.snd, sound.on ? 1 : 0);
      press(u.land, sound.landings ? 1 : 0);
      for (const { key, field } of choices) press(field, sound.option(key) ? 1 : 0);
      // el interruptor ya dice si está encendido: aquí solo lo que pide hacer algo
      say(u.sst, { blocked: T`El navegador espera un toque: pulsa «Probar sonido».`, unsupported: T`Este navegador no tiene audio web.` }[st] || '', st === 'blocked' ? 'ko' : '');
      // apagado, estilo, volumen y pruebas se pliegan; al encenderlo se abren solos
      u.smore.hidden = st === 'unsupported';
      u.smore.classList.toggle('on', sound.on);
      if (u.wasOn !== sound.on) { u.smore.open = sound.on; u.wasOn = sound.on; }
      const selected = u.styles.findIndex(x => x[0] === sound.style);
      press(u.sty, selected);
      u.tone.textContent = u.styles[selected]?.[2] || '';
      press(u.vol, VOLS.indexOf(sound.vol));
      if (u.ring) press(u.ring, sound.ring ? 1 : 0);
    };
    return track(u).root;
  }

  // ---------- Ajustes → Avisos ----------
  // El control y, a un toque, lo del servidor de avisos: qué sale y quién lo ve, qué guarda de ti y borrarlo.
  // own: «Tu propio servidor de avisos» (relayPref), ya construido.
  function section(own, notices) {
    const u = { root: el('div', 'pf av') }, c = control();
    u.root.append(c.root);
    if (notices) u.root.append(notices.root);
    if (!demo && awake.supported) {
      u.wk = seg(T`Pantalla encendida`, [{ label: T`No`, run: () => { awake.set(false); update(); } }, { label: T`Sí`, run: () => { awake.set(true); update(); } }]);
      u.wk.row.title = T`Mientras esperas una tx, la pantalla no se apaga y el móvil no congela la app. Gasta batería.`;
      u.wst = el('p', 'av-st'); u.wst.setAttribute('aria-live', 'polite');
      u.root.append(u.wk.row, u.wst);
    }
    if (!demo && push?.supported) {
      const short = el('ul', 'pc-l'), full = el('ul', 'pc-l');
      let server;
      u.syncRelay = () => {
        const key = [push.destination, push.svc].join('/');
        if (key === server) return;
        if (server) { msg = null; asking = false; say(u.pr, ''); }
        server = key;
        short.replaceChildren(...privacyShort(push).map(l => el('li', '', l)));
        full.replaceChildren(...[push.consent(), ...push.privacy()].map(l => el('li', '', l)));
      };
      u.pme = btn('fw-a', T`Qué guarda de mí`, T`Pregunta al servidor de avisos (en un sobre sellado) qué tiene guardado de este navegador`);
      u.pwipe = btn('fw-a', T`Borrar del relé`, T`Borra tus txs del servidor de avisos y anula la suscripción de este navegador`);
      u.pr = el('p', 'av-r'); u.pr.setAttribute('role', 'status'); u.pr.setAttribute('aria-live', 'polite'); u.pr.hidden = true;
      u.pacts = el('div', 'fw-acts', null, u.pme, u.pwipe);
      u.pme.onclick = async () => {
        u.pme.disabled = u.pwipe.disabled = true; say(u.pr, T`Preguntando…`);
        const r = await push.me();
        u.pme.disabled = u.pwipe.disabled = false;
        if (!r.ok) { say(u.pr, push.whyText(r), 'ko'); update(); return; }
        if (r.none) { say(u.pr, T`El servidor de avisos no guarda nada de este navegador.`, 'ok'); update(); return; }
        const at = ms => fmtShort(Math.floor(ms / 1000));
        say(u.pr, [T`Guarda, y nada más:`,
          r.n === 1 ? T`1 tx, como huella con clave (no el txid), hasta el ${at(r.x1)};` : T`${r.n} txs, como huellas con clave (no los txids), hasta entre el ${at(r.x0)} y el ${at(r.x1)};`,
          r.q ? T`${r.q} confirmada(s) con el aviso esperando a salir (ya cifrado para ti);` : '',
          T`tu suscripción push de ${r.svc} (huella ${r.fp}${r.fp && r.fp === r.mine ? T`, la misma que la de este navegador` : ''});`,
          T`creada hacia el ${at(r.c)}.`].filter(Boolean).join(' '), 'ok');
      };
      const confirm = btn('fw-a', T`Borrar del relé`), cancel = btn('fw-a', T`Cancelar`);
      const prompt = el('div', 'nv-confirm', null, el('p', '', u.pwipe.title), el('div', 'fw-acts', null, confirm, cancel));
      prompt.hidden = true;
      u.pwipe.onclick = () => { prompt.hidden = false; cancel.focus(); };
      cancel.onclick = () => { prompt.hidden = true; u.pwipe.focus(); };
      confirm.onclick = async () => {
        prompt.hidden = true;
        u.pr.tabIndex = -1;
        u.pme.disabled = u.pwipe.disabled = true; say(u.pr, T`Borrando…`);
        u.pr.focus();
        const r = await push.wipe();
        u.pme.disabled = u.pwipe.disabled = false;
        say(u.pr, r.ok ? T`✓ Borrado: el servidor de avisos ya no guarda nada tuyo.`
          : T`El relé no confirmó el borrado. La caducidad habitual es de 72 h.`, r.ok ? 'ok' : 'ko');
        update();
      };
      u.root.append(el('details', 'av-pd', null, el('summary', '', T`Qué sale y quién lo ve`), short,
        el('details', 'pc-m pc-mm', null, el('summary', '', T`Más detalle`), full), u.pacts, prompt, u.pr));
      u.syncPrompt = () => { if (!push.active || push.switching || busy || asking) prompt.hidden = true; };
    }
    if (own) u.root.append(own);
    u.paint = () => {
      if (u.wk) {
        press(u.wk, awake.on ? 1 : 0);
        say(u.wst, !awake.on ? '' : awake.held ? T`✓ Activa ahora` : awake.err ? T`No se pudo: ${awake.err}` : T`Se activa sola mientras esperas una tx.`, awake.held ? 'ok' : awake.err ? 'ko' : '');
      }
      notices?.paint();
      u.syncRelay?.(); u.syncPrompt?.();
      if (u.pacts) u.pacts.hidden = !push.active || push.switching || !!busy;
      if (own) own.inert = !!busy || asking;
    };
    return track(u).root;
  }

  return {
    update, control, soundSection, section, setLevel,
    get level() { return level(); },
    // una palabra para los menús
    get levelName() { if (level() !== 'off' && watch.notify.perm !== 'granted') return permission(); return [T`Apagados`, T`Con la app abierta`, T`También cerrada`][LEVELS.indexOf(level())]; },
    get soundNote() { const st = sound.status(); return st === 'ready' ? T`encendido` : st === 'blocked' ? T`en espera` : T`apagado`; },
  };
}

// «Tu propio servidor de avisos» (Ajustes → Avisos): la dirección https y la huella de la clave de un
// relé que controles tú. Solo aquí, a mano: nunca por la URL de la página.
const relayName = push => push.own ? T`Relé propio` : T`Relé oficial`;
export function relayPref(push) {
  const own = push.own;
  const field = (label, input) => el('label', 'pf-f', null, el('span', '', label), input);
  const url = el('input', 'fw-n'); url.type = 'url'; url.placeholder = 'https://avisos.example.org'; url.value = own?.url || ''; url.autocomplete = 'off'; url.spellcheck = false; url.maxLength = 200;
  const fp = el('input', 'fw-n'); fp.type = 'text'; fp.placeholder = '2d49 c6fd 8160 f6ef …'; fp.value = own ? showFp(own.fp) : ''; fp.autocomplete = 'off'; fp.spellcheck = false; fp.maxLength = 60;
  const use = btn('fw-a fw-go', T`Usar este`, T`Comprueba que en esa dirección hay un servidor de avisos con esa huella y lo usa desde ahora`);
  const back = btn('fw-a', T`Volver al oficial`);
  const res = el('p', 'av-r'); res.setAttribute('role', 'status'); res.hidden = true;
  back.hidden = !own;
  const hint = el('p', 'av-r relay-host');
  hint.id = 'relay-hint';
  url.autocapitalize = fp.autocapitalize = 'off';
  for (const field of [url, fp]) {
    field.setAttribute('aria-describedby', 'relay-hint relay-result');
    field.oninput = () => { field.removeAttribute('aria-invalid'); say(res, ''); };
  }
  res.id = 'relay-result';
  const describe = () => { hint.textContent = relayName(push) + ' · ' + push.host; };
  describe();
  async function apply(reset) {
    // Vaciar el campo por error nunca equivale a pulsar «Volver al oficial».
    if (!reset && !relayUrl(url.value)) {
      url.setAttribute('aria-invalid', 'true'); say(res, whyText({ why: 'url' }), 'ko'); url.focus(); return;
    }
    const fields = [url, fp, use, back];
    fields.forEach(n => { n.disabled = true; n.removeAttribute('aria-invalid'); });
    say(res, T`Comprobando…`);
    let r;
    try { r = await push.setOwn(reset ? '' : url.value, fp.value); }
    catch { r = { ok: false, why: 'down' }; }
    finally { fields.forEach(n => { n.disabled = false; }); }
    if (!r.ok) {
      const field = r.why === 'fp' || r.why === 'key' ? fp : url;
      if (['fp','key','url'].includes(r.why)) field.setAttribute('aria-invalid', 'true');
      say(res, whyText(r, {host: relayUrl(url.value)}), 'ko'); field.focus({ preventScroll: true });
    } else {
      back.hidden = !push.own;
      url.value = push.own?.url || ''; fp.value = push.own ? showFp(push.own.fp) : '';
      describe();
      const result = r.same ? T`Clave verificada. Se mantienen tus avisos.`
        : T`Ahora usas ${push.host}. Para enviarle transacciones, activa de nuevo los avisos con la app cerrada.`;
      say(res, result + (r.unconfirmed ? ' ' + T`El relé no confirmó el borrado. La caducidad habitual es de 72 h.` : ''), r.unconfirmed ? 'ko' : 'ok');
      res.tabIndex = -1; res.focus({ preventScroll: true });
    }
    res.scrollIntoView?.({ block: 'nearest' });
  }
  use.onclick = () => apply(false);
  back.onclick = () => apply(true);
  for (const input of [url, fp]) input.onkeydown = ev => {
    if (ev.key !== 'Enter' || ev.isComposing) return;
    ev.preventDefault();
    if (input === url) fp.focus(); else use.click();
  };
  const d = el('details', 'pf-own', null, el('summary', '', T`Tu propio servidor de avisos`), hint,
    el('p', 'pf-n', T`Tu relé recibirá los txids que actives y la suscripción de este navegador. Al cambiar de relé, se cancelan los avisos anteriores y se solicita su borrado.`),
    el('p', 'pf-n', T`Obtén la huella en tu servidor con`, el('code','',' node server.mjs keys')),
    field(T`Dirección (https)`, url), field(T`Huella de la clave`, fp), el('div', 'fw-acts', null, use, back), res);
  d.open = !!own;
  return d;
}
