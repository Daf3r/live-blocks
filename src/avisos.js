// «Sonido y avisos» (Herramientas → Ajustes): todo lo que hace que te enteres de algo, en un panel, con
// botones que lo prueban de verdad y dicen qué ha pasado (¿sonó? ¿salió la notificación? ¿llegó con la
// pantalla bloqueada?). Y el aviso con la app cerrada (push.js): opcional, tx a tx, con lo que sale
// dicho claro y un botón que lo borra todo, también del servidor de avisos.
// Más «Pantalla encendida» (lb.wake): mientras sigues una tx que espera y miras la página, la pantalla
// no se apaga sola (Screen Wake Lock); así el móvil no congela la página. Apagado por defecto: gasta batería.
import { T } from './i18n.js';
import { askPermission, show, permHelp, installHelp, needsInstall, perm, here, reach, osHint, ios } from './notify.js';
import { fmtHM, fmtShort } from './format.js';
import { whyText, showFp } from './push.js';
import { pingRunner } from './pushcard.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const btn = (cls, text, title) => { const b = el('button', cls, text); b.type = 'button'; if (title) b.title = title; return b; };
const say = (n, text, kind) => { n.textContent = text; n.dataset.k = kind || ''; n.hidden = !text; };
const VOLS = ['low', 'normal', 'high'];                       // el volumen de sound.js (lb.vol)
// los estilos de sound.js (lb.snd): [id, botón, qué es]
const STYLES = () => [
  ['classic', T`Clásico`, T`El de siempre: campana para el bloque, cristal para tu tx y madera para los hitos`],
  ['marimba', T`Marimba`, T`Notas de madera, cálidas: suben y se quedan en un acorde`],
  ['calm', T`Calma`, T`Acordes suaves que se abren despacio y se apagan solos, sin golpe`],
  ['min', T`Mínimo`, T`Toques cortos y secos, para enterarte sin música`],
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

// tools: el panel · sound (sound.js) · watch (watch.js) · awake (arriba) · store · demo · push (push.js)
export function createAvisos({ tools, sound, watch, awake, store, demo, push, openFollow }) {
  let ui = null, open = false, laterT = 0;
  const p = here();

  function seg(label, opts) {
    const row = el('div', 'tl-i tl-seg'), s = el('span', 'sgc');
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', label);
    const bs = opts.map(o => { const b = btn('', o.label); b.onclick = o.run; s.append(b); return b; });
    row.append(el('span', 'tl-l', label), s);
    return { row, bs };
  }

  function build() {
    const u = { root: el('div', 'pf av') };
    // --- sonido
    u.snd = seg(T`Sonido`, [{ label: T`No`, run: () => { sound.set(false); say(u.sr, ''); update(); } },
      { label: T`Sí`, run: () => testSound(true) }]);
    u.sst = el('p', 'av-st'); u.sst.setAttribute('aria-live', 'polite');
    // volumen (lb.vol) para todos los avisos; al cambiarlo suena la prueba con el nuevo
    u.vol = seg(T`Volumen`, [T`Bajo`, T`Normal`, T`Alto`].map((label, i) => ({ label, run: () => { sound.setVol(VOLS[i]); update(); listen('test'); } })));
    // estilo (lb.snd): qué instrumento y qué música llevan los avisos; al elegirlo suena su bloque
    u.styles = STYLES();
    u.sty = seg(T`Estilo`, u.styles.map(([id, label]) => ({ label, run: () => { sound.setStyle(id); update(); listen('block'); } })));
    u.sty.bs.forEach((b, i) => { b.title = u.styles[i][2]; });
    u.sty.row.classList.add('av-sty');
    // «Escuchar»: cada aviso, a voluntad (también con el sonido apagado: es tu toque). [tipo, botón, nombre, qué es]
    u.ls = el('div', 'av-ls', null, el('span', 'av-lt', T`Escuchar`));
    u.ls.setAttribute('role', 'group'); u.ls.setAttribute('aria-label', T`Escuchar cada aviso`);
    for (const [kind, label, name, what] of [
      ['block', T`Bloque`, T`Escuchar: bloque minado`, T`El aviso principal: se ha minado un bloque`],
      ['conf', T`Tu tx`, T`Escuchar: tu tx confirmada`, T`Se ha confirmado una tx que sigues`],
      ['hito', T`Hito`, T`Escuchar: hito`, T`Breve: un bloque con algo especial o una alerta de fee`],
      ['comet', T`Cometa`, T`Escuchar: cometa`, T`Muy suave: entra una tx enorme o que paga muchísimo`],
    ]) {
      const b = btn('fw-a', label, what); b.setAttribute('aria-label', name); b.onclick = () => listen(kind); u.ls.append(b);
    }
    u.stest = btn('fw-a', T`Probar sonido`, T`Suena un aviso corto, con el estilo y el volumen elegidos, y se mide si llega señal a la salida de audio`); u.stest.onclick = () => testSound(false);
    u.sr = el('p', 'av-r'); u.sr.setAttribute('role', 'status'); u.sr.hidden = true;
    const sec1 = el('section', 'tl-g', null, el('h3', '', T`Sonido`), u.snd.row, u.sst, u.sty.row, u.vol.row, u.ls, el('div', 'fw-acts', null, u.stest), u.sr);
    if (sound.canRing) {
      u.ring = seg(T`Con el iPhone en silencio`, [{ label: T`Calla`, run: () => { sound.setRing(false); update(); } }, { label: T`Suena`, run: () => { sound.setRing(true); testSound(false); } }]);
      sec1.append(u.ring.row, el('p', 'pf-n', T`El interruptor de silencio (o el botón de Acción) calla el sonido de las webs. Con «Suena», Live·Blocks suena igual, como un vídeo, y puede pausar la música de otras apps mientras está abierta.`));
    } else if (ios) sec1.append(el('p', 'pf-n', T`En iPhone y iPad el interruptor de silencio (o el botón de Acción) calla el sonido de las webs: si no lo oyes, quita el silencio.`));
    u.root.append(sec1);
    // --- notificaciones de las txs que sigues
    if (!demo && watch.notify.supported) {
      u.nf = seg(T`Avisar al confirmarse`, [{ label: T`No`, run: async () => { await watch.notify.set(false); say(u.nr, ''); update(); } },
        { label: T`Sí`, run: async () => { await watch.notify.set(true); update(); } }]);
      u.nst = el('p', 'av-st'); u.nst.setAttribute('aria-live', 'polite');
      u.ntest = btn('fw-a', T`Probar notificación`, T`Una notificación de prueba, ahora`); u.ntest.onclick = () => testNotify();
      u.nlater = btn('fw-a', T`Probar en 10 s`, T`Pulsa y bloquea la pantalla o cambia de app: así se ve si llega cuando no miras`); u.nlater.onclick = () => testLater();
      u.nr = el('p', 'av-r'); u.nr.setAttribute('role', 'status'); u.nr.hidden = true;
      u.root.append(el('section', 'tl-g', null, el('h3', '', T`Notificaciones`), u.nf.row, u.nst, el('div', 'fw-acts', null, u.ntest, u.nlater), u.nr,
        el('p', 'pf-n', reach(p, !!push?.supported))));
    }
    // --- mantener la pantalla encendida
    if (!demo && awake.supported) {
      u.wk = seg(T`Pantalla encendida`, [{ label: T`No`, run: () => { awake.set(false); update(); } }, { label: T`Sí`, run: () => { awake.set(true); update(); } }]);
      u.wst = el('p', 'av-st'); u.wst.setAttribute('aria-live', 'polite');
      u.root.append(el('section', 'tl-g', null, el('h3', '', T`Mientras esperas`), u.wk.row, u.wst,
        el('p', 'pf-n', T`Con una tx en espera y la página a la vista, la pantalla no se apaga sola: así el móvil no congela la página y el aviso llega. Gasta batería como tenerla encendida (en un móvil, del orden de un 10 % por hora con brillo medio). Si la bloqueas tú, deja de valer.`)));
    }
    // --- con la app cerrada (Web Push): opcional y tx a tx
    if (!demo && push) {
      u.pst = el('p', 'av-st'); u.pst.setAttribute('aria-live', 'polite');
      u.pme = btn('fw-a', T`Ver lo que guarda de mí`, T`Pregunta al servidor de avisos (en un sobre sellado) qué tiene guardado de este navegador`);
      u.pme.onclick = () => showMe();
      u.pwipe = btn('fw-a', T`Borrar todo del servidor de avisos`, T`Borra tus txs del servidor de avisos y anula la suscripción de este navegador`);
      u.pwipe.onclick = () => wipePush();
      u.pauto = seg(T`Al seguir una tx`, [{ label: T`Solo si lo activo`, run: () => { push.setAuto(false); update(); } }, { label: T`Avisar siempre`, run: () => { push.setAuto(true); update(); } }]);
      u.pgo = btn('fw-a fw-go', T`Elegir la tx a avisar`, T`Abre «Siguiendo»: allí, en cada tx, está el interruptor «Avisarme aunque cierre la app»`);
      u.pgo.onclick = () => openFollow?.();
      u.pr = el('p', 'av-r'); u.pr.setAttribute('role', 'status'); u.pr.setAttribute('aria-live', 'polite'); u.pr.hidden = true;
      // la prueba de verdad: un aviso por el mismo camino que el de tus txs (servidor de avisos → servicio push → aquí)
      u.ptest = btn('fw-a fw-go', T`Enviarme un aviso de prueba`, T`El servidor de avisos te envía ahora un aviso «Prueba de aviso», sin ningún txid, por el mismo camino que el de tus txs`);
      u.ping = pingRunner(push, (t, k) => { if (ui?.pr) say(ui.pr, t, k); });
      u.ptest.onclick = () => u.ping.run();
      const list = el('ul', 'av-pl');
      for (const line of push.privacy()) list.append(el('li', '', line));
      u.pdet = el('details', 'av-pd', null, el('summary', '', T`Qué sale y quién lo ve`), list);
      u.pdet.hidden = !push.supported;
      u.root.append(el('section', 'tl-g av-push', null, el('h3', '', T`Con la app cerrada`), u.pst, u.pauto.row, el('div', 'fw-acts', null, u.ptest, u.pgo, u.pme, u.pwipe), u.pr, u.pdet,
        el('p', 'pf-n', T`Sin activarlo, tus txs no salen de tu navegador: el aviso solo llega mientras la app esté abierta.`)));
    }
    return u;
  }
  // «Lo que el relé guarda de mí»: su respuesta, tal cual, en una frase (y la huella de tu endpoint
  // calculada aquí, para que veas que es la misma).
  async function showMe() {
    if (!ui?.pr) return;
    ui.pme.disabled = true;
    say(ui.pr, T`Preguntando…`);
    const r = await push.me();
    if (!ui?.pr) return;
    ui.pme.disabled = false;
    if (!r.ok) { say(ui.pr, push.whyText(r), 'ko'); update(); return; }
    if (r.none) { say(ui.pr, T`El servidor de avisos no guarda nada de este navegador.`, 'ok'); update(); return; }
    const at = ms => fmtShort(Math.floor(ms / 1000));
    say(ui.pr, [T`Guarda, y nada más:`,
      r.n === 1 ? T`1 tx, como huella con clave (no el txid), hasta el ${at(r.x1)};` : T`${r.n} txs, como huellas con clave (no los txids), hasta entre el ${at(r.x0)} y el ${at(r.x1)};`,
      r.q ? T`${r.q} confirmada(s) con el aviso esperando a salir (ya cifrado para ti);` : '',
      T`tu suscripción push de ${r.svc} (huella ${r.fp}${r.fp && r.fp === r.mine ? T`, la misma que la de este navegador` : ''});`,
      T`creada hacia el ${at(r.c)}.`].filter(Boolean).join(' '), 'ok');
  }
  async function wipePush() {
    if (!ui?.pr) return;
    ui.pwipe.disabled = true;
    say(ui.pr, T`Borrando…`);
    const r = await push.wipe();
    if (!ui?.pr) return;
    ui.pwipe.disabled = false;
    say(ui.pr, r.ok ? T`✓ Borrado: el servidor de avisos ya no guarda nada tuyo y este navegador ha anulado su suscripción.`
      : T`El servidor de avisos no responde: este navegador ya ha anulado su suscripción (no te llegará nada) y lo que guardaba se borra solo en 72 h como mucho.`, r.ok ? 'ok' : 'ko');
    update();
  }

  async function testSound(turnOn) {
    if (!ui) return;
    say(ui.sr, T`Probando…`);
    const r = turnOn || !sound.on ? await sound.set(true) : await sound.test();
    update();
    if (!r) return;
    const where = ios ? T` Si no lo has oído: quita el silencio del iPhone y sube el volumen.` : T` Si no lo has oído: sube el volumen del equipo y mira que la pestaña no esté silenciada.`;
    if (r.ok) say(ui.sr, (r.db != null ? T`✓ Ha sonado: la señal llega a la salida de audio (${String(r.db).replace('-', '−')} dB).` : T`✓ Ha sonado.`) + where, 'ok');
    else failed(r);
  }
  function failed(r) {
    if (r.why === 'blocked') say(ui.sr, T`✗ El navegador no ha dejado sonar (estado: ${r.state}). Toca la página y vuelve a probar; si sigue así, recarga.`, 'ko');
    else if (r.why === 'silent') say(ui.sr, T`✗ El audio está en marcha pero no llega señal a la salida. Recarga la página y vuelve a probar.`, 'ko');
    else if (r.why === 'unsupported') say(ui.sr, T`Este navegador no tiene audio web.`, 'ko');
    else say(ui.sr, '');
  }
  // un aviso concreto («Escuchar» o al cambiar el volumen): solo dice algo si no ha podido sonar
  async function listen(kind) {
    if (!ui) return;
    const r = await sound.preview(kind);
    if (!ui) return;
    if (r.ok) { if (ui.sr.dataset.k === 'ko') say(ui.sr, ''); } else failed(r);
    update();
  }

  // resultado de show() → una frase
  const told = r => (r.ok ? (r.via === 'sw' ? T`✓ El navegador la ha mostrado (por el service worker de la app).` : T`✓ El navegador la ha mostrado.`) + ' ' + osHint(p)
    : r.why === 'unsupported' ? (needsInstall() ? installHelp() : reach('none'))
      : r.why === 'denied' || r.why === 'default' ? permHelp(r.why)
        : T`✗ El navegador no ha dejado mostrarla.` + ' ' + osHint(p));
  async function testNotify() {
    if (!ui?.nr) return;
    let pm = perm();
    if (pm === 'default') pm = await askPermission(store);            // con este clic
    update();
    if (pm !== 'granted') { say(ui.nr, pm === 'unsupported' ? (needsInstall() ? installHelp() : reach('none')) : permHelp(pm), 'ko'); return; }
    const r = await show(T`Prueba de Live·Blocks`, { body: T`Así llegará el aviso cuando se confirme tu transacción.`, tag: 'lb-test', renotify: true });
    say(ui.nr, told(r), r.ok ? 'ok' : 'ko');
  }
  // La prueba de verdad en el móvil: en 10 s, con la pantalla bloqueada o en otra app. Si el sistema
  // congela la página, el temporizador se retrasa: se mide y se dice.
  async function testLater() {
    if (!ui?.nr) return;
    let pm = perm();
    if (pm === 'default') pm = await askPermission(store);
    if (pm !== 'granted') { say(ui.nr, pm === 'unsupported' ? (needsInstall() ? installHelp() : reach('none')) : permHelp(pm), 'ko'); return; }
    clearTimeout(laterT);
    const due = Date.now() + 10000;
    say(ui.nr, T`En 10 s: bloquea la pantalla o cambia de app y espera.`);
    laterT = setTimeout(async () => {
      const late = Math.round((Date.now() - due) / 1000);
      const r = await show(T`Prueba de Live·Blocks`, { body: late > 3 ? T`Llega con ${late} s de retraso: el sistema congeló la página.` : T`Ha llegado a su hora: con la página viva, el aviso llega.`, tag: 'lb-test', renotify: true });
      if (!r.ok) sound.play('conf', { hidden: true });
      const msg = !r.ok ? told(r)
        : late > 3 ? T`Ha llegado con ${late} s de retraso (a las ${fmtHM(new Date())}): mientras no mirabas, el sistema congeló la página. Con tu tx pasaría lo mismo: lo verías al volver.`
          : T`✓ Ha salido a su hora (${fmtHM(new Date())}). Si la has visto con la pantalla bloqueada, los avisos te llegarán mientras el sistema no congele la página.`;
      if (ui?.nr) say(ui.nr, msg, r.ok && late <= 3 ? 'ok' : 'ko');
    }, 10000);
  }

  function update() {
    if (!open || !ui) return;
    const press = (s, k) => s.bs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)));
    const st = sound.status();
    press(ui.snd, sound.on ? 1 : 0);
    say(ui.sst, { ready: T`✓ Listo: suena con la página a la vista (y el aviso de tu tx, también detrás de otras pestañas en el ordenador).`,
      blocked: T`En espera: el navegador no deja sonar hasta que tocas la página. Toca «Probar sonido».`,
      off: T`Apagado: ni bloques ni avisos suenan.`, unsupported: T`Este navegador no tiene audio web.` }[st] || '', st === 'ready' ? 'ok' : st === 'blocked' ? 'ko' : '');
    ui.stest.hidden = ui.vol.row.hidden = ui.sty.row.hidden = ui.ls.hidden = st === 'unsupported';
    press(ui.sty, ui.styles.findIndex(s => s[0] === sound.style));
    press(ui.vol, VOLS.indexOf(sound.vol));
    if (ui.ring) press(ui.ring, sound.ring ? 1 : 0);
    if (ui.nf) {
      const n = watch.notify, pm = n.perm;
      press(ui.nf, n.want ? 1 : 0);
      say(ui.nst, pm === 'unsupported' ? (needsInstall() ? installHelp() : reach('none'))
        : !n.want ? (pm === 'granted' ? T`El navegador las permite; el aviso está apagado.` : T`Apagado. Al pulsar «Sí», el navegador pedirá permiso.`)
          : pm === 'granted' ? T`✓ Permitidas: cuando se confirme una tx que sigues y no estés mirando la página, saldrá una notificación.`
            : permHelp(pm), n.on ? 'ok' : n.want ? 'ko' : '');
    }
    if (ui.pst) {
      const n = push.count;
      const x = push.soonest, until = x ? T` Caduca el ${fmtShort(Math.floor(x / 1000))} si antes no se confirma.` : '';
      say(ui.pst, push.installFirst ? T`En iPhone y iPad hace falta la app en la pantalla de inicio (iOS 16.4 o posterior): Compartir → Añadir a pantalla de inicio, ábrela desde ahí y actívalo en cada tx que sigues.`
        : push.iosOld ? T`Este iPhone o iPad tiene un iOS anterior a 16.4, que no deja a las webs enviar avisos. Actualízalo (Ajustes → General → Actualización de software) y vuelve a abrir la app.`
          : !push.supported ? T`Este navegador no puede recibir avisos con la app cerrada.`
            : push.blocked ? push.whyText({ why: 'denied' })
              : n === 1 ? T`✓ Activado en ${push.device} para 1 tx, a través de ${push.host}.` + until
                : n ? T`✓ Activado en ${push.device} para ${n} txs, a través de ${push.host}.` + until
                  : push.active ? T`Activado en ${push.device}, sin txs pendientes.`
                    : T`Aún no hay ninguna tx con aviso. Sigue una tx (☆ Seguir) y activa su 🔔 «Avisarme aunque cierre la app», o elígela con el botón de abajo. Hasta entonces no sale nada.`, push.blocked ? 'ko' : n ? 'ok' : '');
      ui.ptest.hidden = !push.supported || !n;
      ui.pgo.hidden = !push.supported || !openFollow;
      ui.pauto.row.hidden = !push.supported || !(push.auto || push.active);   // solo tras haberlo aceptado una vez
      press(ui.pauto, push.auto ? 1 : 0);
      ui.pwipe.hidden = ui.pme.hidden = !push.supported || !push.active;
    }
    if (ui.wk) {
      press(ui.wk, awake.on ? 1 : 0);
      say(ui.wst, !awake.on ? '' : awake.held ? T`✓ Activa: la pantalla no se apagará sola mientras esperas.` : awake.err ? T`No se pudo: ${awake.err}` : T`Se activará mientras sigas una tx que espera, con la página a la vista.`, awake.held ? 'ok' : awake.err ? 'ko' : '');
    }
  }

  return {
    update,
    open() {
      ui = build(); open = true; update();
      if (!tools.isOpen) tools.open();
      tools.show(T`Sonido y avisos`, ui.root, () => { open = false; });
    },
    // una línea para el menú
    get summary() {
      const st = sound.status(), n = watch.notify;
      return [st === 'ready' ? T`sonido listo` : st === 'blocked' ? T`sonido en espera` : T`sin sonido`,
        !demo && n.want ? (n.on ? T`avisos sí` : T`avisos sin permiso`) : '', !demo && push?.count ? T`con la app cerrada: ${push.count}` : ''].filter(Boolean).join(' · ');
    },
  };
}

// «Tu propio servidor de avisos» (Herramientas → Ajustes → Preferencias): la dirección https y la huella
// de la clave de un relé que controles tú. Solo aquí, a mano: nunca por la URL de la página.
export function relayPref(push) {
  const own = push.own;
  const field = (label, input) => el('label', 'pf-f', null, el('span', '', label), input);
  const url = el('input', 'fw-n'); url.type = 'url'; url.placeholder = 'https://avisos.example.org'; url.value = own?.url || ''; url.autocomplete = 'off'; url.spellcheck = false; url.maxLength = 200;
  const fp = el('input', 'fw-n'); fp.type = 'text'; fp.placeholder = '2d49 c6fd 8160 f6ef …'; fp.value = own ? showFp(own.fp) : ''; fp.autocomplete = 'off'; fp.spellcheck = false; fp.maxLength = 60;
  const use = btn('fw-a', T`Usar este`, T`Comprueba que en esa dirección hay un servidor de avisos con esa huella y lo usa desde ahora`);
  const back = btn('fw-a', T`Volver al oficial`);
  const res = el('p', 'av-r'); res.setAttribute('role', 'status'); res.hidden = true;
  back.hidden = !own;
  use.onclick = async () => {
    use.disabled = true; say(res, T`Comprobando…`);
    const r = await push.setOwn(url.value, fp.value);
    use.disabled = false;
    say(res, r.ok ? T`✓ Desde ahora, los avisos con la app cerrada pasan por ${push.host} (con su clave fijada). Lo que tuvieras en el anterior se ha borrado.` : whyText(r), r.ok ? 'ok' : 'ko');
    back.hidden = !push.own;
    res.scrollIntoView?.({ block: 'nearest' });
  };
  back.onclick = async () => {
    back.disabled = true;
    await push.setOwn('');
    back.disabled = false; back.hidden = true; url.value = ''; fp.value = '';
    say(res, T`✓ De vuelta al servidor oficial (${push.host}). Lo que tuvieras en el tuyo se ha borrado.`, 'ok');
    res.scrollIntoView?.({ block: 'nearest' });
  };
  const d = el('details', 'pf-own', null, el('summary', '', T`Tu propio servidor de avisos`),
    el('p', 'pf-n', T`Opcional, para quien monta su propio relé (relay/ de este proyecto). Verá lo mismo que el oficial: los txids que actives y la suscripción push de este navegador. La huella de su clave la imprime «node server.mjs keys» en tu servidor; sin ella no se usa. Cambiarlo borra lo que tuvieras en el anterior.`),
    field(T`Dirección (https)`, url), field(T`Huella de la clave`, fp), el('div', 'fw-acts', null, use, back), res);
  d.open = !!own;
  return d;
}
