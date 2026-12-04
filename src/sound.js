// Sonido opcional, apagado por defecto: tres avisos cortos y suaves (bloque minado, hito, cometa)
// sintetizados con Web Audio. Sin archivos ni red. El AudioContext solo se crea cuando lo enciendes
// (o, si ya lo tenías encendido, con tu primer gesto en la página: los navegadores lo exigen).
// Cada nota entra con una rampa desde cero y se apaga exponencialmente hasta el silencio antes de
// parar el oscilador: ni al empezar ni al terminar hay salto en la onda (no hay «clic»).

const GAP = 3000;                                    // ms mínimos entre dos sonidos
const VOL = 0.3;                                     // volumen del aviso: suave, pero que se oiga en unos altavoces de portátil (los graves, 98 Hz, ahí casi no suenan: la campana es lo que se oye)
// kind → notas: [frecuencia inicial, frecuencia final, inicio (s), ataque (s), duración (s), nivel]
const VOICES = {
  block: [[98, 62, 0, 0.012, 0.34, 0.9], [523.25, 523.25, 0.03, 0.015, 0.9, 0.3], [783.99, 783.99, 0.05, 0.015, 0.7, 0.14]],   // «toc» grave + campana (do–sol)
  hito: [[659.25, 659.25, 0, 0.012, 0.45, 0.3], [987.77, 987.77, 0.13, 0.012, 0.6, 0.26]],                                    // dos notas que suben (mi–si)
  comet: [[620, 1240, 0, 0.02, 0.3, 0.22]],                                                                                  // un silbido corto hacia arriba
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
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);       // −80 dB: inaudible
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);          // y a cero exacto antes de parar
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.03);
    end = Math.max(end, start + dur + 0.03);
  }
  return end;
}

// store: { get, set, del } sobre localStorage. locked(): pantalla bloqueada (no suena).
export function createSound({ store, locked }) {
  const AC = window.AudioContext || window.webkitAudioContext;
  let on = !!AC && store.get('lb.sound') === '1', ctx = null, last = -Infinity;
  const wake = () => { if (!on || !AC) return; try { ctx ||= new AC(); if (ctx.state === 'suspended') ctx.resume(); } catch { ctx = null; } };
  // encendido de una visita anterior: el contexto arranca con el primer gesto
  if (on) for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, wake, { once: true, passive: true });
  return {
    supported: !!AC,
    get on() { return on; },
    // encender es un gesto: se crea el contexto y suena la muestra del bloque, para oír cómo es
    set(v) {
      on = !!v && !!AC;
      if (on) {
        store.set('lb.sound', '1'); wake(); last = -Infinity;
        // algunos navegadores arrancan el contexto «suspended» y lo pasan a «running» un momento después: la muestra espera a eso
        if (ctx && ctx.state !== 'running') ctx.resume().then(() => this.play('block'), () => {}); else this.play('block');
      }
      else { store.del('lb.sound'); try { ctx?.close(); } catch { /* ya cerrado */ } ctx = null; }
    },
    play(kind) {
      if (on && ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch { /* sin permiso aún */ } }   // la próxima vez sonará
      if (!on || !ctx || ctx.state !== 'running' || document.hidden || locked?.()) return false;
      const now = performance.now();
      if (now - last < GAP) return false;
      last = now;
      try { schedule(ctx, ctx.destination, kind, ctx.currentTime + 0.02, VOL); return true; } catch { return false; }
    },
  };
}
