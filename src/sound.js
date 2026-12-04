// Sonido opcional, apagado por defecto: avisos cortos sintetizados con Web Audio (bloque minado, hito,
// cometa y «tu tx se ha confirmado»). Sin archivos ni red.
//
// Los navegadores no dejan sonar a una página hasta que la tocas (toque, clic o tecla). Por eso el
// contexto de audio se crea o se reanuda con CADA gesto mientras no esté en marcha (no solo con el
// primero: en iPhone y Android el «pointerdown» de un dedo no cuenta como gesto, y tras bloquear la
// pantalla iOS deja el contexto «interrupted»). status() dice la verdad: 'ready' suena, 'blocked'
// espera un toque (la interfaz lo enseña), 'off' apagado, 'unsupported' sin Web Audio.
// iPhone/iPad: con el interruptor de silencio, Safari calla el audio de las webs. Solo suena igual si
// la sesión de audio es «playback» (navigator.audioSession, iOS 17); es una opción aparte (lb.ring)
// porque, como un vídeo, puede pausar la música de otras apps.
//
// Las notas están entre ~700 Hz y 2,6 kHz: es lo que dan los altavoces de un móvil o un portátil (por
// debajo de ~300 Hz casi no suenan). Cada nota entra con una rampa desde cero y se apaga
// exponencialmente hasta el silencio antes de parar el oscilador: no hay «clic» al empezar ni al acabar.

const GAP = 3000;                                    // ms mínimos entre dos avisos (el de tu tx va aparte)
export const VOL = 0.5;                              // pico entre −9 y −7 dBFS: tan fuerte como un «ding» de aviso corriente, sin saturar
// kind → notas: [frecuencia inicial, frecuencia final, inicio (s), ataque (s), duración (s), nivel]
const VOICES = {
  // «toc» corto + campana de dos notas (la–mi), con sus armónicos: se oye en el altavoz de un móvil
  block: [[1200, 700, 0, 0.003, 0.07, 0.5], [880, 880, 0.03, 0.006, 1.3, 0.6], [1760, 1760, 0.03, 0.005, 0.7, 0.18], [2420, 2420, 0.03, 0.004, 0.35, 0.07],
    [1318.5, 1318.5, 0.12, 0.006, 1.1, 0.42], [2637, 2637, 0.12, 0.005, 0.45, 0.08]],
  hito: [[987.77, 987.77, 0, 0.006, 0.55, 0.55], [1975.5, 1975.5, 0, 0.005, 0.3, 0.12], [1318.5, 1318.5, 0.14, 0.006, 0.8, 0.55], [2637, 2637, 0.14, 0.005, 0.35, 0.1]],   // dos notas que suben (si–mi)
  comet: [[1100, 2200, 0, 0.02, 0.32, 0.7]],                                                                                 // un silbido corto hacia arriba
  // tu tx se ha confirmado: tres notas que suben (do–mi–sol) y un brillo
  conf: [[1046.5, 1046.5, 0, 0.006, 0.5, 0.55], [1318.5, 1318.5, 0.11, 0.006, 0.5, 0.55], [1568, 1568, 0.22, 0.006, 1.0, 0.6], [3136, 3136, 0.22, 0.005, 0.4, 0.08]],
};
export const KINDS = Object.keys(VOICES);

// Programa un aviso en un contexto de audio (el real o uno OfflineAudioContext, para analizarlo).
// Devuelve cuánto dura (s).
export function schedule(ctx, dest, kind, at = ctx.currentTime, volume = 0.16) {
  const notes = VOICES[kind]; if (!notes) return 0;
  const out = ctx.createGain(); out.gain.value = volume; out.connect(dest);
  let end = 0;
  for (const [f0, f1, start, attack, dur, level] of notes) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = at + start;
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(level * 0.001, t + dur);   // −60 dB: una cola que se oye apagarse
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);          // y a cero exacto antes de parar
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.03);
    end = Math.max(end, start + dur + 0.03);
  }
  return end;
}

const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'];   // los que cuentan como gesto (pointerdown con el dedo, no)
const sleep = ms => new Promise(r => setTimeout(r, ms));

// store: { get, set, del } sobre localStorage. locked(): pantalla bloqueada (no suena).
export function createSound({ store, locked }) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const session = navigator.audioSession && 'type' in navigator.audioSession ? navigator.audioSession : null;
  let on = !!AC && store.get('lb.sound') === '1', ring = !!session && store.get('lb.ring') === '1';
  let ctx = null, out = null, an = null, stale = false, last = -Infinity, lastConf = -Infinity, err = '', missed = 0, prev = '';
  const subs = new Set();
  const status = () => (!AC ? 'unsupported' : !on ? 'off' : ctx && ctx.state === 'running' ? 'ready' : 'blocked');
  const emit = () => { const s = status(); if (s === prev) return; prev = s; for (const f of subs) { try { f(s); } catch (e) { console.error(e); } } };
  const fail = (where, e) => { err = `${where}: ${e?.name || ''} ${e?.message || e || ''}`.replace(/\s+/g, ' ').trim().slice(0, 160); };

  function applySession() {
    if (!session) return;
    try { session.type = ring ? 'playback' : 'auto'; } catch (e) { fail('audioSession', e); }
  }
  function build() {
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch { try { ctx = new AC(); } catch (e) { fail('AudioContext', e); ctx = null; return false; } }
    out = ctx.createGain(); out.connect(ctx.destination);
    try { an = ctx.createAnalyser(); an.fftSize = 2048; out.connect(an); } catch { an = null; }   // para «Probar»: ¿llega señal a la salida?
    ctx.onstatechange = emit;                                       // también 'interrupted' (iOS)
    stale = false;
    return true;
  }
  // Reanudar puede no acabar nunca (iOS tras una llamada o al desbloquear): si en 1,5 s no está en
  // marcha, el próximo gesto empieza con un contexto nuevo.
  function resume() {
    const c = ctx; if (!c) return Promise.resolve(false);
    let p; try { p = c.resume(); } catch (e) { fail('resume', e); stale = true; return Promise.resolve(false); }
    const t = setTimeout(() => { if (ctx === c && c.state !== 'running') stale = true; }, 1500);
    return Promise.resolve(p).then(() => { clearTimeout(t); emit(); return c.state === 'running'; },
      e => { clearTimeout(t); fail('resume', e); emit(); return false; });
  }
  // Con un gesto: crea o reanuda el contexto. Y arranca un búfer de una muestra, en silencio: algunas
  // versiones de iOS solo «abren» el audio si algo empieza a sonar dentro del propio gesto.
  function wake() {
    if (!on || !AC) return;
    if (ctx && (ctx.state === 'closed' || stale)) { try { ctx.close(); } catch { /* ya cerrado */ } ctx = null; }
    if (!ctx && !build()) { emit(); return; }
    applySession();
    if (ctx.state !== 'running') resume();
    try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start(0); } catch (e) { fail('unlock', e); }
    emit();
  }
  const onGesture = () => { if (on && (!ctx || ctx.state !== 'running' || stale)) wake(); };
  for (const ev of GESTURES) addEventListener(ev, onGesture, { capture: true, passive: true });
  // al volver a la página: iOS lo deja «interrupted»; Chrome lo reanuda sin gesto si ya hubo uno
  const back = () => { if (!document.hidden && on && ctx && ctx.state !== 'running') resume(); };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);

  return {
    supported: !!AC,
    get on() { return on; },
    status,
    // fn(estado) ahora y cada vez que cambie
    subscribe(fn) { subs.add(fn); fn(status()); },
    // encender es un gesto: se crea el contexto y suena la muestra del bloque (devuelve lo que dio test())
    set(v) {
      on = !!v && !!AC;
      if (on) { store.set('lb.sound', '1'); return this.test(); }
      store.del('lb.sound'); try { ctx?.close(); } catch { /* ya cerrado */ } ctx = out = an = null; emit();
      return Promise.resolve(null);
    },
    // Sonar también con el iPhone en silencio (solo donde existe navigator.audioSession)
    canRing: !!session,
    get ring() { return ring; },
    setRing(v) { ring = !!v && !!session; if (ring) store.set('lb.ring', '1'); else store.del('lb.ring'); applySession(); },
    // hidden: también con la pestaña oculta (el aviso de tu tx cuando no se pudo mostrar una notificación)
    play(kind, { hidden = false } = {}) {
      if (!on || locked?.() || (document.hidden && !hidden)) return false;
      if (!ctx || ctx.state !== 'running') { missed++; if (ctx && !stale) resume(); emit(); return false; }   // 'blocked': lo dice la interfaz
      const now = performance.now();
      if (kind === 'conf' ? now - lastConf < 1000 : now - last < GAP) return false;
      if (kind === 'conf') lastConf = now; else last = now;
      try { schedule(ctx, out, kind, ctx.currentTime + 0.02, VOL); return true; } catch (e) { fail('play', e); return false; }
    },
    // «Probar»: con tu gesto, suena la muestra y se mide la señal que llega a la salida. No sabe si el
    // volumen del equipo está a cero, si hay auriculares o si el iPhone está en silencio: eso lo dice la interfaz.
    async test(kind = 'block') {
      if (!AC) return { ok: false, why: 'unsupported' };
      if (!on) return { ok: false, why: 'off' };
      wake();
      if (ctx && ctx.state !== 'running') await Promise.race([resume(), sleep(1500)]);
      if (!ctx || ctx.state !== 'running') { emit(); return { ok: false, why: 'blocked', state: ctx?.state || 'none', err }; }
      if (document.hidden) return { ok: false, why: 'hidden' };
      last = performance.now();
      const dur = schedule(ctx, out, kind, ctx.currentTime + 0.03, VOL);
      let peak = 0;
      if (an && an.getFloatTimeDomainData) {
        const buf = new Float32Array(an.fftSize), t0 = performance.now();
        while (performance.now() - t0 < Math.min(900, dur * 1000 + 150)) { await sleep(25); an.getFloatTimeDomainData(buf); for (const v of buf) if (Math.abs(v) > peak) peak = Math.abs(v); }
      }
      const measured = !!an?.getFloatTimeDomainData;
      return { ok: !measured || peak > 0.003, why: measured && peak <= 0.003 ? 'silent' : '', peak, db: peak > 0 ? Math.round(20 * Math.log10(peak)) : null, state: ctx.state, ring, session: session?.type ?? null };
    },
    // para «Copiar diagnóstico»
    info() { return { status: status(), state: ctx?.state || 'none', rate: ctx?.sampleRate || null, missed, err, session: session?.type ?? null }; },
  };
}
