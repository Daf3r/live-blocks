// «Sonido y avisos» (Herramientas → Ajustes): todo lo que hace que te enteres de algo, en un panel, con
// botones que lo prueban de verdad y dicen qué ha pasado (¿sonó? ¿salió la notificación? ¿llegó con la
// pantalla bloqueada?). Y lo que no se puede hacer sin un servidor de avisos, dicho claro.
// Más «Pantalla encendida» (lb.wake): mientras sigues una tx que espera y miras la página, la pantalla
// no se apaga sola (Screen Wake Lock); así el móvil no congela la página. Apagado por defecto: gasta batería.
import { T } from './i18n.js';
import { askPermission, show, permHelp, installHelp, needsInstall, perm, here, reach, osHint, ios } from './notify.js';
import { fmtHM } from './format.js';

const el = (tag, cls, text, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; n.append(...kids.filter(Boolean)); return n; };
const btn = (cls, text, title) => { const b = el('button', cls, text); b.type = 'button'; if (title) b.title = title; return b; };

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

// tools: el panel · sound (sound.js) · watch (watch.js) · awake (arriba) · store · demo · locked()
export function createAvisos({ tools, sound, watch, awake, store, demo }) {
  let ui = null, open = false, laterT = 0;
  const p = here();

  function seg(label, opts) {
    const row = el('div', 'tl-i tl-seg'), s = el('span', 'sgc');
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', label);
    const bs = opts.map(o => { const b = btn('', o.label); b.onclick = o.run; s.append(b); return b; });
    row.append(el('span', 'tl-l', label), s);
    return { row, bs };
  }
  const say = (n, text, kind) => { n.textContent = text; n.dataset.k = kind || ''; n.hidden = !text; };

  function build() {
    const u = { root: el('div', 'pf av') };
    // --- sonido
    u.snd = seg(T`Sonido`, [{ label: T`No`, run: () => { sound.set(false); say(u.sr, ''); update(); } },
      { label: T`Sí`, run: () => testSound(true) }]);
    u.sst = el('p', 'av-st'); u.sst.setAttribute('aria-live', 'polite');
    u.stest = btn('fw-a', T`Probar sonido`, T`Suena la campana del bloque y se mide si llega señal a la salida de audio`); u.stest.onclick = () => testSound(false);
    u.sr = el('p', 'av-r'); u.sr.setAttribute('role', 'status'); u.sr.hidden = true;
    const sec1 = el('section', 'tl-g', null, el('h3', '', T`Sonido`), u.snd.row, u.sst, el('div', 'fw-acts', null, u.stest), u.sr);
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
        el('p', 'pf-n', reach(p))));
    }
    // --- mantener la pantalla encendida
    if (!demo && awake.supported) {
      u.wk = seg(T`Pantalla encendida`, [{ label: T`No`, run: () => { awake.set(false); update(); } }, { label: T`Sí`, run: () => { awake.set(true); update(); } }]);
      u.wst = el('p', 'av-st'); u.wst.setAttribute('aria-live', 'polite');
      u.root.append(el('section', 'tl-g', null, el('h3', '', T`Mientras esperas`), u.wk.row, u.wst,
        el('p', 'pf-n', T`Con una tx en espera y la página a la vista, la pantalla no se apaga sola: así el móvil no congela la página y el aviso llega. Gasta batería como tenerla encendida (en un móvil, del orden de un 10 % por hora con brillo medio). Si la bloqueas tú, deja de valer.`)));
    }
    u.root.append(el('p', 'pf-n av-push', T`Para que llegue con el móvil bloqueado y la app cerrada haría falta un servidor de avisos (push) que vigilara tu tx por ti. Live·Blocks no lo tiene: tus txs no salen de tu navegador.`));
    return u;
  }

  async function testSound(turnOn) {
    if (!ui) return;
    say(ui.sr, T`Probando…`);
    const r = turnOn || !sound.on ? await sound.set(true) : await sound.test();
    update();
    if (!r) return;
    const where = ios ? T` Si no lo has oído: quita el silencio del iPhone y sube el volumen.` : T` Si no lo has oído: sube el volumen del equipo y mira que la pestaña no esté silenciada.`;
    if (r.ok) say(ui.sr, (r.db != null ? T`✓ Ha sonado: la señal llega a la salida de audio (${String(r.db).replace('-', '−')} dB).` : T`✓ Ha sonado.`) + where, 'ok');
    else if (r.why === 'blocked') say(ui.sr, T`✗ El navegador no ha dejado sonar (estado: ${r.state}). Toca la página y vuelve a probar; si sigue así, recarga.`, 'ko');
    else if (r.why === 'silent') say(ui.sr, T`✗ El audio está en marcha pero no llega señal a la salida. Recarga la página y vuelve a probar.`, 'ko');
    else if (r.why === 'unsupported') say(ui.sr, T`Este navegador no tiene audio web.`, 'ko');
    else say(ui.sr, '');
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
    ui.stest.hidden = st === 'unsupported';
    if (ui.ring) press(ui.ring, sound.ring ? 1 : 0);
    if (ui.nf) {
      const n = watch.notify, pm = n.perm;
      press(ui.nf, n.want ? 1 : 0);
      say(ui.nst, pm === 'unsupported' ? (needsInstall() ? installHelp() : reach('none'))
        : !n.want ? (pm === 'granted' ? T`El navegador las permite; el aviso está apagado.` : T`Apagado. Al pulsar «Sí», el navegador pedirá permiso.`)
          : pm === 'granted' ? T`✓ Permitidas: cuando se confirme una tx que sigues y no estés mirando la página, saldrá una notificación.`
            : permHelp(pm), n.on ? 'ok' : n.want ? 'ko' : '');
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
        !demo && n.want ? (n.on ? T`avisos sí` : T`avisos sin permiso`) : ''].filter(Boolean).join(' · ');
    },
  };
}
