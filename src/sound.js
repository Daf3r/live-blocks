// Sonido opcional, apagado por defecto: avisos cortos sintetizados con Web Audio (bloque minado, hito,
// cometa, «tu tx se ha confirmado» y la prueba). Sin archivos ni red: la CSP no deja cargar audio y
// tampoco hace falta.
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
// Diseño (medido en Chromium renderizando cada aviso con OfflineAudioContext y offline() de aquí abajo:
// pico verdadero (×4), sonoridad BS.1770 momentánea, también con un altavoz de móvil de modelo (paso alto
// de 700 Hz y algo de presencia en 3 kHz), energía por bandas, pendiente de las envolventes y cola;
// tests/sound.test.mjs vigila lo esencial):
// - Una familia: instrumentos golpeados (campana, cristal, madera) hechos con senos, cada parcial con su
//   propia caída (los agudos se apagan antes, como en un instrumento de verdad), dobletes que baten
//   despacio (el «temblor» de una campana) y un golpe de mazo de ruido filtrado. Todo en re mayor
//   pentatónico (re mi fa# la si): dos avisos que coincidan no desafinan entre sí.
// - Hecha para el altavoz de un móvil, que apenas da nada por debajo de 600–800 Hz: casi toda la energía
//   entre 500 Hz y 4 kHz y, salvo en el hito (casi la mitad), más de la mitad entre 1 y 4 kHz (donde el
//   altavoz rinde y el oído es más sensible), nada por debajo de 440 Hz y nada por encima de 5 kHz (sin
//   aspereza). La campana del bloque se oye grave sin graves: sus parciales (la4, re5, la5, re6, la6, re7,
//   la7) son armónicos de un re3 que no suena, y el oído reconstruye esa nota (el «fundamental ausente»).
// - Fuerte sin subir el pico: ataque rápido y sostén (cada nota baja solo 2–3 dB en sus primeras
//   décimas de segundo y luego cae), dobletes que «florecen» poco después del golpe en vez de sumar sus
//   máximos en él, y fases de arranque elegidas para el menor pico. El pico queda 3,5–5 dB por encima de
//   la sonoridad (antes, 8–10 dB): en un móvil suena unos 4 dB más fuerte con el mismo margen.
// - Bloque: campanada solemne y larga. Tu tx: arpegio de cristal que sube y un brillo con trémolo, lo
//   más alegre y lo más largo. Hito: dos notas de madera, breves. Cometa: un destello discreto, que
//   cambia un poco cada vez para no cansar. Prueba: una campanada corta, tan fuerte como un bloque.
// - Salida: reverb corta (ConvolverNode con una sala generada aquí) → Alto (+5 dB) → compresor que hace
//   de limitador → ajuste y Bajo (−10 dB) → techo suave (WaveShaper) → altavoz. En Normal un aviso suelto
//   no llega al limitador (picos hacia −5 dBTP: suena tal cual); Alto suena 4–5 dB más y el limitador
//   solo doma los picos; nada pasa de −1 dBTP aunque suene todo a la vez. En reposo la salida se
//   desenchufa del altavoz (no gasta). Cada nota entra con rampa desde cero y se apaga hasta cero antes
//   de parar: sin «clics». Al acabar, sus nodos se desconectan.
// - Si coinciden varios: manda el más importante (tu tx > bloque > hito > cometa). Un cometa no suena
//   encima de un bloque, lo menos importante baja, tu tx espera a que la campana del bloque se oiga, y
//   nunca hay más de 3 a la vez.
//
// Estilos (lb.snd): lo de arriba describe el «Clásico», el de siempre, que no se toca. Hay tres más, con
// los mismos cinco avisos, la misma escala y la misma salida (más abajo, «los otros estilos»): «Marimba»
// (madera cálida: tres notas que suben y un acorde que se queda sonando), «Calma» (acordes que se abren
// despacio, sin golpe) y «Mínimo» (toques cortos y secos, más flojos a propósito). En los tres el bloque
// es el aviso principal y tu tx es más corta y más ligera. Medidos igual que el clásico (Chromium, cada
// estilo × aviso × volumen: nada pasa de −1 dBTP, todo empieza y acaba en cero, sin continua, y en Normal
// ninguno llega al limitador); tests/sound-styles.test.mjs sintetiza cada aviso y vigila lo esencial.

import { activityScore, signatureScore, hasSignature } from './soundscape.js';

// ---- afinación: re mayor pentatónico
const ST = n => 293.6648 * 2 ** (n / 12);                        // n semitonos sobre re4
const D5 = ST(12), E5 = ST(14), Fs5 = ST(16), A5 = ST(19), B5 = ST(21), D6 = ST(24), E6 = ST(26), Fs6 = ST(28), A6 = ST(31), B6 = ST(33), D7 = ST(36);

// ---- timbres: parciales [razón de frecuencia, nivel, duración (× la de la nota), batido en Hz (doblete),
// a los cuántos s coinciden las dos mitades del doblete si la nota lleva bloom (0,25)]
const TIMBRES = {
  // campana: la quinta de abajo (0,75), la nominal, quinta y octava encima (dobletes), duodécima, doble
  // octava y un destello corto a la triple quinta: armónicos del re3 que no suena, con el peso donde el
  // altavoz de un móvil rinde (1–3 kHz)
  bell: [[0.75, 0.12, 0.8, 0.45], [1, 0.6, 1, 0.9], [1.5, 0.75, 0.8, 1.2], [2, 0.85, 0.6, 1.6], [3, 0.55, 0.45], [4, 0.4, 0.3], [6, 0.12, 0.15]],
  // cristal (celesta): la nota, un poco de octava y la doble octava que se apaga enseguida
  glass: [[1, 1, 1], [2, 0.1, 0.45], [4, 0.14, 0.2]],
  // madera (marimba): la nota y su cuarto armónico, muy corto
  wood: [[1, 1, 1], [2, 0.04, 0.4], [4, 0.09, 0.2]],
  // un seno con coro (doblete que bate rápido): el brillo de tu tx y los cometas
  pure: [[1, 1, 1, 2.4]],
  // --- los de los otros estilos (lb.snd)
  // marimba: la lámina da casi solo su nota (el tubo de debajo la refuerza) y, en el golpe, el cuarto
  // armónico (su segundo parcial, afinado a dos octavas), que se apaga en nada
  mar: [[1, 1, 1], [4, 0.2, 0.13]],
  // vibráfono: lo mismo en metal, con la nota larga y la doble octava que dura algo más
  vib: [[1, 1, 1, 0.5], [4, 0.1, 0.3]],
  // colchón («pad»): cinco armónicos que caen suaves, cada uno más corto que el anterior (se va
  // oscureciendo, como un filtro que se cierra) y los tres primeros en dobletes que baten muy despacio:
  // el movimiento de un coro, sin vibrato
  pad: [[1, 1, 1, 0.5], [2, 0.5, 0.85, 0.8], [3, 0.25, 0.7, 1.1], [4, 0.12, 0.55], [5, 0.06, 0.4]],
  // una nota redonda (celesta apagada) para el destello del colchón
  soft: [[1, 1, 1, 0.8], [2, 0.12, 0.5], [3, 0.04, 0.3]],
  // un toque: seno limpio (el carácter se lo dan el «bend» de la nota y su clic de ruido)
  tick: [[1, 1, 1]],
};
// Con qué fase arranca cada parcial (fracción de su periodo), en los timbres que no usan la de siempre
// (0,34 × su número, ver schedule): los armónicos de un colchón, si coinciden en fase, hacen un pico por
// nota que no suena más fuerte; estas, buscadas probando, son las que dejan menos pico a los avisos de «Calma»
export const PHASES = { pad: [0, 0.33, 0.14, 0.42, 0.12] };
// ningún parcial por encima de 5 kHz (lo que pase de ahí no se programa): sin aspereza en los agudos
export const MAXF = 5000;
// un doblete: cuánto lleva cada mitad (la de abajo, SPLIT): el batido baja hasta 2·SPLIT − 1
const SPLIT = 0.7;

// ---- avisos: notas { f, t inicio, d caída hasta −60 dB, lvl, a ataque, tim, pan, trem: [Hz, profundidad],
// sus: [s, nivel] (sostén: tras el ataque baja solo hasta `nivel` en `s` s y luego cae), bloom (los
// dobletes florecen a destiempo, × su tiempo), top (Hz máx. de sus parciales) }, golpes de ruido
// { t, f centro, q, lvl, a, d }, gain (para igualar sonoridad) y send (cuánta sala).
// Con gain se igualan en un móvil (en Normal): bloque, tu tx y prueba ≈ −10 LUFS momentáneos, hito
// ≈ −13, cometa ≈ −21.
// las 3 variantes del cometa: [nota, nota, nivel] (las más graves, un poco más altas: en un móvil suenan igual)
const COMETS = [[A6, D7, 1], [Fs6, B6, 1.13], [E6, A6, 1.23]];
const VOICES = {
  block: () => ({ gain: 0.193, send: 0.34,
    notes: [{ f: D5, t: 0, d: 2.9, lvl: 1, a: 0.004, tim: 'bell', sus: [0.4, 0.75], bloom: 1 }],
    noise: [{ t: 0, f: 1000, q: 0.8, lvl: 0.15, a: 0.002, d: 0.09 }] }),           // el sello: un golpe sordo
  conf: () => ({ gain: 0.454, send: 0.28,
    notes: [
      { f: D6, t: 0, d: 0.9, lvl: 0.55, a: 0.003, tim: 'glass', pan: -0.3, sus: [0.15, 0.75] },
      { f: Fs6, t: 0.1, d: 0.9, lvl: 0.55, a: 0.003, tim: 'glass', pan: -0.1, sus: [0.15, 0.75] },
      { f: A6, t: 0.2, d: 1.0, lvl: 0.5, a: 0.003, tim: 'glass', pan: 0.1, sus: [0.15, 0.75] },
      { f: D7, t: 0.3, d: 1.7, lvl: 0.45, a: 0.003, tim: 'glass', pan: 0.3, sus: [0.15, 0.75] },
      { f: D6, t: 0.42, d: 2.5, lvl: 0.2, a: 0.05, tim: 'pure', trem: [5.5, 0.5], bloom: 1 },
      { f: Fs6, t: 0.42, d: 2.5, lvl: 0.22, a: 0.05, tim: 'pure', pan: -0.25, trem: [5.5, 0.5], bloom: 1 },
      { f: A6, t: 0.42, d: 2.5, lvl: 0.18, a: 0.05, tim: 'pure', pan: 0.25, trem: [5.5, 0.5], bloom: 1 },
    ],
    noise: [0, 0.1, 0.2, 0.3].map(t => ({ t, f: 2500, q: 1.5, lvl: 0.06, a: 0.002, d: 0.025 })) }),
  hito: () => ({ gain: 0.428, send: 0.2,
    notes: [{ f: B5, t: 0, d: 0.5, lvl: 0.6, a: 0.004, tim: 'wood', pan: -0.15, sus: [0.2, 0.75] }, { f: E6, t: 0.13, d: 0.65, lvl: 0.6, a: 0.004, tim: 'wood', pan: 0.15, sus: [0.2, 0.75] }],
    noise: [0, 0.13].map(t => ({ t, f: 1800, q: 1.2, lvl: 0.1, a: 0.002, d: 0.025 })) }),
  comet: (v = 0) => { const [f1, f2, k] = COMETS[v % COMETS.length]; return { gain: 0.296, send: 0.45,
    notes: [f1, f2].map((f, i) => ({ f, t: i * 0.06, d: 0.35 + i * 0.15, lvl: 0.5 * k, a: 0.01, tim: 'pure', pan: i ? 0.4 : -0.4 })) }; },
  test: () => ({ gain: 0.16, send: 0.22,
    notes: [{ f: A5, t: 0, d: 1.0, lvl: 1, a: 0.004, tim: 'bell', sus: [0.2, 0.7], bloom: 0.7, top: 4000 }, { f: D6, t: 0.2, d: 1.2, lvl: 0.85, a: 0.004, tim: 'bell', sus: [0.2, 0.7], bloom: 0.7, top: 4000 }],
    noise: [{ t: 0, f: 1400, q: 0.8, lvl: 0.25, a: 0.002, d: 0.05 }] }),
};
export const KINDS = Object.keys(VOICES);

// ---- los otros estilos (lb.snd). Los mismos cinco avisos, en la misma escala (re mayor pentatónico:
// un aviso de un estilo no desafina con la cola de otro) y pasando por la misma salida, pero otro
// instrumento y otra música. Más graves y redondos que el clásico (notas de 590 Hz a 1,8 kHz y casi
// nada por encima de 4 kHz) y aun así con el peso por encima de 500 Hz, donde un móvil suena.
// Notas: además de lo de arriba, bend: [razón, s] (la nota empieza en f × razón y resbala hasta f).
const mallet = (t, lvl = 0.16, f = 1300) => ({ t, f, q: 0.9, lvl, a: 0.002, d: 0.028 });   // el golpe de la baqueta
const MARIMBA = {
  // Bloque: tres notas que suben (re, la, re) y un acorde de re mayor que se abre y se queda sonando
  block: () => ({ gain: 0.48, send: 0.3,
    notes: [
      { f: D5, t: 0, d: 0.95, lvl: 0.75, a: 0.004, tim: 'mar', pan: -0.25 },
      { f: A5, t: 0.11, d: 0.9, lvl: 0.7, a: 0.004, tim: 'mar', pan: -0.08 },
      { f: D6, t: 0.22, d: 0.9, lvl: 0.7, a: 0.004, tim: 'mar', pan: 0.1 },
      { f: A5, t: 0.42, d: 1.8, lvl: 0.5, a: 0.004, tim: 'vib', pan: -0.2, bloom: 1 },
      { f: D6, t: 0.45, d: 1.9, lvl: 0.5, a: 0.004, tim: 'vib', pan: 0, bloom: 1 },
      { f: Fs6, t: 0.48, d: 2.0, lvl: 0.6, a: 0.004, tim: 'vib', pan: 0.2, bloom: 1 },
    ],
    noise: [0, 0.11, 0.22, 0.42].map((t, i) => mallet(t, i < 3 ? 0.16 : 0.2)) }),
  // Tu tx: el mismo acorde, arpegiado deprisa y con un eco arriba: más corto y más ligero que el bloque
  conf: () => ({ gain: 0.48, send: 0.32,
    notes: [
      { f: A5, t: 0, d: 0.6, lvl: 0.6, a: 0.004, tim: 'mar', pan: -0.2 },
      { f: D6, t: 0.085, d: 0.65, lvl: 0.6, a: 0.004, tim: 'mar', pan: 0 },
      { f: Fs6, t: 0.17, d: 1.0, lvl: 0.65, a: 0.004, tim: 'mar', pan: 0.2 },
      { f: Fs6, t: 0.43, d: 0.7, lvl: 0.2, a: 0.004, tim: 'mar', pan: -0.3 },
      { f: A6, t: 0.515, d: 0.8, lvl: 0.16, a: 0.004, tim: 'mar', pan: 0.3 },
    ],
    noise: [0, 0.085, 0.17].map(t => mallet(t, 0.12, 1700)) }),
  // Hito: dos notas, una cuarta hacia arriba
  hito: () => ({ gain: 0.64, send: 0.22,
    notes: [{ f: B5, t: 0, d: 0.5, lvl: 0.6, a: 0.004, tim: 'mar', pan: -0.15 }, { f: E6, t: 0.12, d: 0.7, lvl: 0.6, a: 0.004, tim: 'mar', pan: 0.15 }],
    noise: [0, 0.12].map(t => mallet(t, 0.12)) }),
  comet: (v = 0) => { const [f1, f2, k] = [[D6, A6, 1], [B5, Fs6, 1.16], [A5, E6, 1.26]][v % 3]; return { gain: 0.39, send: 0.4,
    notes: [f1, f2].map((f, i) => ({ f, t: i * 0.07, d: 0.3 + i * 0.15, lvl: 0.5 * k, a: 0.004, tim: 'mar', pan: i ? 0.35 : -0.35 })) }; },
  test: () => ({ gain: 0.52, send: 0.25,
    notes: [{ f: A5, t: 0, d: 0.7, lvl: 0.8, a: 0.004, tim: 'mar', pan: -0.15 }, { f: D6, t: 0.14, d: 1.0, lvl: 0.8, a: 0.004, tim: 'mar', pan: 0.15 }],
    noise: [0, 0.14].map(t => mallet(t, 0.18)) }),
};
// Calma: acordes que se abren despacio (sin golpe) y se apagan solos. La tercera del acorde de re va
// en afinación justa (5/4): no bate contra los armónicos de las otras notas y el acorde queda quieto.
const Fs5j = D5 * 5 / 4;
// (bloom: los dobletes de cada nota coinciden justo cuando acaba de abrirse, a los `a` s)
const swell = (f, t, d, lvl, a, pan, sus = [0.5, 0.85]) => ({ f, t, d, lvl, a, tim: 'pad', pan, sus, bloom: a / 0.25 });
const CALM = {
  // Bloque: un acorde en suspenso (mi, la, si) que resuelve en re mayor (re, fa#, la) mientras el la
  // sigue sonando de un acorde a otro, y un destello arriba cuando llega
  block: () => ({ gain: 0.5, send: 0.4,
    notes: [
      swell(E5, 0, 1.7, 0.32, 0.26, -0.3), swell(A5, 0.03, 3.3, 0.28, 0.26, 0, [1.2, 0.8]), swell(B5, 0.06, 1.6, 0.2, 0.26, 0.3),
      swell(D5 / 2, 0.75, 2.6, 0.2, 0.34, 0), swell(D5, 0.75, 2.6, 0.34, 0.34, 0.25), swell(Fs5j, 0.78, 2.6, 0.3, 0.34, -0.25),
      { f: D6, t: 1.14, d: 1.6, lvl: 0.14, a: 0.02, tim: 'soft', pan: 0.15, bloom: 1 },
    ] }),
  // Tu tx: dos notas que suben una cuarta, cada una con su quinta: más corto y más claro
  conf: () => ({ gain: 0.38, send: 0.4,
    notes: [
      swell(A5, 0, 1.1, 0.4, 0.12, -0.2), swell(E6, 0.02, 1.0, 0.16, 0.12, 0.1),
      swell(D6, 0.3, 1.5, 0.4, 0.14, 0.2), swell(A6, 0.32, 1.3, 0.14, 0.14, -0.1),
    ] }),
  hito: () => ({ gain: 0.32, send: 0.35,
    notes: [swell(B5, 0, 0.9, 0.5, 0.09, -0.1), swell(Fs6, 0.02, 0.8, 0.2, 0.09, 0.1)] }),
  comet: (v = 0) => { const [f, k] = [[A6, 1], [Fs6, 1.16], [E6, 0.9]][v % 3]; return { gain: 0.36, send: 0.5,
    notes: [{ f, t: 0, d: 0.55, lvl: 0.5 * k, a: 0.06, tim: 'soft', pan: [-0.2, 0.2, 0][v % 3], bloom: 1 }] }; },
  test: () => ({ gain: 0.5, send: 0.35,
    notes: [swell(D5, 0, 1.3, 0.36, 0.12, 0.2), swell(Fs5j, 0.02, 1.3, 0.3, 0.12, -0.2), swell(A5, 0.04, 1.2, 0.24, 0.12, 0)] }),
};
// Mínimo: toques cortos y secos, para quien quiere enterarse sin música. Cada toque es un seno que
// resbala desde un poco más arriba (el «toc» de un bloque de madera) y un clic de ruido brevísimo.
const tap = (f, t, d, lvl, pan = 0) => ({ f, t, d, lvl, a: 0.002, tim: 'tick', pan, bend: [1.22, 0.014] });
const click = (t, lvl = 0.1, f = 2600) => ({ t, f, q: 1.6, lvl, a: 0.002, d: 0.012 });
const MIN = {
  // Bloque: toc, toc y una nota corta que se queda un momento (re, la, re)
  block: () => ({ gain: 0.71, send: 0.22,
    notes: [tap(D5, 0, 0.13, 0.8, -0.15), tap(A5, 0.11, 0.15, 0.75, 0.05), tap(D6, 0.25, 0.42, 0.6, 0.15)],
    noise: [0, 0.11, 0.25].map(t => click(t)) }),
  // Tu tx: dos toques agudos que suben
  conf: () => ({ gain: 0.6, send: 0.22,
    notes: [tap(E6, 0, 0.1, 0.6, -0.15), tap(A6, 0.09, 0.28, 0.55, 0.15)],
    noise: [0, 0.09].map(t => click(t, 0.07, 3000)) }),
  hito: () => ({ gain: 0.5, send: 0.18, notes: [tap(B5, 0, 0.16, 0.7)], noise: [click(0)] }),
  comet: (v = 0) => { const [f, k] = [[A6, 1], [Fs6, 1.16], [E6, 0.9]][v % 3]; return { gain: 0.42, send: 0.3,
    notes: [tap(f, 0, 0.07, 0.5 * k, [-0.2, 0.2, 0][v % 3])] }; },
  test: () => ({ gain: 0.71, send: 0.22,
    notes: [tap(D5, 0, 0.13, 0.8, -0.15), tap(A5, 0.11, 0.3, 0.75, 0.15)],
    noise: [0, 0.11].map(t => click(t)) }),
};
// Ambient: un acorde abierto de re que se arma de izquierda a derecha.
const crystal = (f,t,d,lvl,pan=0,tim='glass',a=.014) => ({f,t,d,lvl,pan,tim,a});
const AMBIENT = {
  block: () => ({gain:.482,send:.48,notes:[
    crystal(D5,0,2.55,.7,-.16,'soft'), crystal(A5,.065,2.1,.59,.17),
    crystal(D6,.15,1.7,.46), crystal(E6,.37,1.2,.29,.16,'soft',.07)]}),
  conf: () => ({gain:.43,send:.39,notes:[
    crystal(A5,0,1.34,.64,-.09,'soft'), crystal(B5,.09,1.18,.51,.09), crystal(Fs6,.215,1.37,.41)]}),
  hito: () => ({gain:.456,send:.32,notes:[
    crystal(Fs5,0,.85,.69,0,'soft'), crystal(D6,.09,.64,.46)]}),
  comet: v => ({gain:.414,send:.44,notes:[crystal([A5,B5,D6][v%3],0,.66,[.62,.57,.5][v%3],.1,'soft',.027)]}),
  test: () => ({gain:.568,send:.38,notes:[
    crystal(D5,0,1.38,.65,-.18,'soft'), crystal(A5,.084,1.2,.55,.18), crystal(D6,.19,1,.4)]})
};
// lb.snd: qué estilo suena. Se guarda solo si no es el de siempre.
const SCORES = { classic: VOICES, marimba: MARIMBA, calm: CALM, min: MIN, ambient: AMBIENT };
export const STYLES = Object.keys(SCORES);
export const DEF_STYLE = 'classic';
export const readStyle = v => (STYLES.includes(v) ? v : DEF_STYLE);

// La partitura de un aviso, sin Web Audio (para los tests).
export const score = (kind, variant = 0, style = DEF_STYLE) => (KINDS.includes(kind) ? SCORES[readStyle(style)][kind](variant) : null);
export { TIMBRES };

// un temporizador que no retiene a Node al acabar los tests (en el navegador, un setTimeout normal)
const later = (f, ms) => { const t = setTimeout(f, ms); t?.unref?.(); return t; };

// envolvente: desde cero, ataque lineal, [sostén: baja hasta level·sus[1] en sus[0] s (como mucho la mitad
// de la nota)], caída exponencial hasta −60 dB y a cero exacto antes de parar
function env(p, t, a, level, d, sus) {
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(level, t + a);
  if (sus) p.exponentialRampToValueAtTime(level * sus[1], t + a + Math.min(sus[0], (d - a) / 2));
  p.exponentialRampToValueAtTime(level * 0.001, t + d);
  p.linearRampToValueAtTime(0, t + d + 0.02);
}

// ruido blanco (para los golpes de mazo), uno por contexto; determinista
const noiseBufs = new WeakMap();
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296 * 2 - 1; }; }
function noiseBuf(ctx) {
  let b = noiseBufs.get(ctx);
  if (!b) { b = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.5), ctx.sampleRate); const d = b.getChannelData(0), r = rng(0x5eed); for (let i = 0; i < d.length; i++) d[i] = r(); noiseBufs.set(ctx, b); }
  return b;
}

// La sala: respuesta al impulso estéreo de 1,2 s generada aquí (sin archivos). Unos ecos tempranos,
// cola de ruido que cae 60 dB en 1 s, agudos que se apagan antes (como en una sala de verdad) y sin
// graves (no embarra ni se pierde en un altavoz pequeño). Energía 1 por canal: el «send» de cada aviso
// dice cuánta sala lleva.
export function roomIR(ctx, secs = 1.2, rt60 = 1.0) {
  const rate = ctx.sampleRate, n = Math.round(secs * rate), buf = ctx.createBuffer(2, n, rate);
  const pre = Math.round(0.012 * rate), k = Math.log(1000) / (rt60 * rate), hpR = Math.exp(-2 * Math.PI * 250 / rate), fade = Math.round(0.05 * rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), r = rng(c ? 0xbeef : 0xcafe);
    let lp = 0, x1 = 0, y = 0, e = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / (n - pre), x = r() * Math.exp(-k * (i - pre));
      lp += (0.75 - 0.55 * t) * (x - lp);                          // paso bajo que se va cerrando
      y = hpR * (y + lp - x1); x1 = lp;                              // paso alto a ~250 Hz
      d[i] = y * Math.min(1, (i - pre) / (0.004 * rate)) * Math.min(1, (n - i) / fade);
    }
    for (const [ms, g] of [[7, 0.5], [11, -0.38], [17, 0.3], [23, -0.22], [31, 0.16]]) {   // ecos tempranos, distintos por canal
      const i = Math.round((ms + (c ? 2.5 : 0)) / 1000 * rate); d[i] += g * 0.6 * (c ? -1 : 1);
    }
    for (let i = 0; i < n; i++) e += d[i] * d[i];
    const s = 1 / Math.sqrt(e || 1); for (let i = 0; i < n; i++) d[i] *= s;
  }
  return buf;
}

// ---- volumen del usuario (lb.vol): dB sobre lo normal. Se guarda solo si no es «normal».
// Bajo baja después del limitador (todo igual, 10 dB menos); Alto sube antes: en Normal un aviso suelto
// queda por debajo del limitador, así que Alto suena de verdad 4–5 dB más y el limitador solo doma los picos.
export const VOLS = { low: -10, normal: 0, high: 5 };
export const readVol = v => (v === 'low' || v === 'high' ? v : 'normal');
const dbGain = d => 10 ** (d / 20);
const TRIM = 0.944;                                              // tras el compresor (que sube lo flojo 2,1 dB): lineal hasta −2,4 dBFS y limita hacia −1,8
// El compresor de Chrome arranca con la ganancia baja y tarda ~0,1 s en asentarse tras crear el contexto:
// el primer aviso de un contexto nuevo espera a que su reloj pase de WARM (si no, sale 5 dB más flojo).
export const WARM = 0.25;

// Techo de seguridad tras el limitador: lineal hasta −2 dBFS y, por encima, se dobla suave hacia −1,2 dBFS
// sin pasarlo nunca (pico verdadero ≤ −1 dBTP). Solo actúa si se apilan varios ataques con el volumen alto
// (el compresor llega tarde a un golpe de 1 ms); con un aviso suelto no toca nada.
export function ceilingCurve(n = 1025, knee = 0.79, top = 0.87) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, a = Math.abs(x); c[i] = a <= knee ? x : Math.sign(x) * (knee + (top - knee) * Math.tanh((a - knee) / (top - knee))); }
  return c;
}

// La salida común: avisos → (seco + sala) → [Alto] → compresor-limitador → trim [Bajo] → techo → out.
export function createBus(ctx) {
  const dry = ctx.createGain(), wet = ctx.createGain(), pre = ctx.createGain(), comp = ctx.createDynamicsCompressor(), trim = ctx.createGain();
  const set = (p, v) => { try { p.value = v; } catch { /* parámetro fijo en algún navegador */ } };
  // limitador: umbral −4 dB con rodilla dura (1 dB) a 20:1, ataque 1 ms (Chrome y Safari miran 6 ms por
  // delante) y suelta 120 ms; deja más margen lineal que −6/3 dB con el mismo techo
  set(comp.threshold, -4); set(comp.knee, 1); set(comp.ratio, 20); set(comp.attack, 0.001); set(comp.release, 0.12);
  trim.gain.value = TRIM;
  dry.connect(pre);
  let rev = null, out = trim;
  try { rev = ctx.createConvolver(); rev.normalize = false; rev.buffer = roomIR(ctx); wet.connect(rev); rev.connect(pre); } catch { rev = null; }   // sin sala, suena igual
  try { out = ctx.createWaveShaper(); out.curve = ceilingCurve(); trim.connect(out); } catch { out = trim; }
  pre.connect(comp); comp.connect(trim);
  let bait = null;
  return {
    dry, wet: rev ? wet : null, out,
    // El cebo. Firefox no pasa el silencio por el compresor y lo construye de nuevo cada vez que cambia el
    // número de canales de lo que le llega (de nada a mono, de mono a estéreo cuando entra la sala): uno
    // recién hecho tarda 0,13 s en dar su ganancia, como al crear el contexto (WARM), así que el aviso
    // salía con el ataque comido (17 dB menos al empezar; un toque de «Mínimo», casi mudo). Con un seno que
    // no se oye (40 Hz a −120 dBFS, en estéreo) entrando mientras la salida está enchufada, al compresor
    // siempre le llega estéreo y no se rehace: Firefox suena como Chromium y WebKit, donde el cebo no
    // cambia nada (medido en los tres). Al desenchufar, se para.
    prime(on) {
      if (!on) { try { bait?.stop(ctx.currentTime); } catch { /* ya parado */ } bait = null; return; }
      if (bait) return;
      try {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 40; g.gain.value = 1e-6; g.channelCount = 2; g.channelCountMode = 'explicit'; o.connect(g); g.connect(pre);
        o.onended = () => { try { o.disconnect(); g.disconnect(); } catch { /* ya sueltos */ } };
        o.start(ctx.currentTime); bait = o;
      } catch { /* sin cebo: como antes */ }
    },
    setVol(v, now = false, night = false) {
      // El modo noche afecta también a la cola de la sala, sin cambiar el volumen guardado.
      const d = VOLS[readVol(v)], a = dbGain(Math.max(0, d)), b = TRIM * dbGain(Math.min(0, d) - (night ? 12 : 0));
      if (now) { pre.gain.value = a; trim.gain.value = b; } else { pre.gain.setTargetAtTime(a, ctx.currentTime, 0.03); trim.gain.setTargetAtTime(b, ctx.currentTime, 0.03); }
    },
    close() { this.prime(false); for (const n of [dry, wet, rev, pre, comp, trim, out]) try { n?.disconnect(); } catch { /* ya suelto */ } },
  };
}

// La entrada de un lote es un acento de la escena, independiente de los avisos.
function landing(style,variant,tile) {
  if (style === 'ambient') {
    const size = Math.max(100,Number(tile?.vsize) || 260);
    const pitch = [D6,B5,A5,Fs5,D5][Math.min(4,Math.floor(Math.log2(size/100)))];
    const pan = Number.isFinite(tile?.position) ? Math.max(-.42,Math.min(.42,(tile.position-.5)*.84)) : 0;
    const busy = Math.min(1,Math.max(0,(tile?.count || 1)/18));
    return {gain:.074+.036*busy,send:.26,notes:[crystal(pitch,0,.57,1,pan,'glass',.017)]};
  }
  const f = [D5,A5,Fs5,E5,B5,Fs5][variant % 6];
  const [tim,d,a] = {classic:['wood',.28,.003], marimba:['mar',.36,.003],
    calm:['soft',.54,.045], min:['tick',.14,.004]}[readStyle(style)];
  return {gain:.115,send:.12,notes:[{t:0,f,tim,d,a,lvl:1}]};
}

// Programa un aviso en un contexto de audio (el real o un OfflineAudioContext, para medirlo).
// dest: un bus de createBus() o un nodo cualquiera (sin sala). Devuelve { dur (s), duck(t), stop(t) } o null.
export function schedule(ctx, dest, kind, at = ctx.currentTime, { variant = 0, gain = 1, style = DEF_STYLE, tile, music } = {}) {
  const v = music || (kind === 'landing' ? landing(style,variant,tile) : score(kind, variant, style));
  if (!v) return null;
  const nodes = [], srcs = [], mk = n => { nodes.push(n); return n; };
  const base = v.gain * gain, bus = mk(ctx.createGain());
  bus.gain.value = base;
  bus.connect(dest.dry || dest);
  if (dest.wet && v.send) { const s = mk(ctx.createGain()); s.gain.value = v.send; bus.connect(s); s.connect(dest.wet); }
  const nyq = ctx.sampleRate / 2 * 0.9;
  let end = 0;
  for (const n of v.notes) {
    const t0 = at + n.t;
    let out = bus;
    if (n.pan && ctx.createStereoPanner) { const p = mk(ctx.createStereoPanner()); p.pan.value = n.pan; p.connect(out); out = p; }
    if (n.trem) {                                                  // trémolo detrás de la envolvente: al acabar, cero
      const [rate, depth] = n.trem, tg = mk(ctx.createGain()), lfo = mk(ctx.createOscillator()), lg = mk(ctx.createGain());
      tg.gain.value = 1 - depth / 2; lfo.frequency.value = rate; lg.gain.value = depth / 2;
      lfo.connect(lg); lg.connect(tg.gain); tg.connect(out); out = tg;
      lfo.start(t0); lfo.stop(t0 + n.d + 0.03); srcs.push(lfo);
    }
    TIMBRES[n.tim].forEach(([r, l, k, beat, peak = 0.25], j) => {
      const f = n.f * r, d = Math.max(n.d * k, n.a + 0.02), fs = beat ? [f - beat / 2, f + beat / 2] : [f];
      if (f > Math.min(nyq, n.top || MAXF)) return;
      // cada parcial arranca una fracción de su periodo más tarde (< 2,3 ms, inaudible): así no empiezan
      // todos en fase y el golpe no hace un pico 8 dB por encima de lo que suena (factor de cresta).
      // 0,34 es, de 0 a 1, la que deja menos pico a la campana (2,3 dB menos que 0,618; la prueba, 0,8 dB)
      const ts = t0 + (PHASES[n.tim]?.[j] ?? (j * 0.34) % 1) / f;
      fs.forEach((fr, i) => {
        // un doblete que bate: con `bloom`, el de arriba sale desfasado para que los dos coincidan (lo más
        // fuerte del batido) a los `peak` × bloom s y no en el golpe: la nota «florece» en vez de caer de
        // golpe, y cada parcial florece a su tiempo (no suman sus máximos a la vez: menos pico)
        const t1 = ts + (i && n.bloom ? ((beat * peak * n.bloom) % 1) / fr : 0);
        const o = mk(ctx.createOscillator()), g = mk(ctx.createGain());
        // la frecuencia como valor fijo, no como evento: con setValueAtTime a mitad de un bloque de 128
        // muestras, Chrome arranca el seno a 440 Hz hasta el bloque siguiente (medido): las fases de
        // arranque salían al azar y, con ellas, el pico. Así suena a su frecuencia desde la primera muestra
        o.type = 'sine'; o.frequency.value = fr;
        // bend: empieza más arriba (o más abajo) y resbala hasta su nota. El valor inicial va también
        // como valor fijo (lo de arriba) y la rampa sale del instante en que arranca el seno
        if (n.bend) { o.frequency.value = fr * n.bend[0]; o.frequency.setValueAtTime(fr * n.bend[0], t1); o.frequency.exponentialRampToValueAtTime(fr, t1 + n.bend[1]); }
        env(g.gain, t1, Math.min(f > 3000 ? Math.max(n.a, 0.008) : n.a, d / 4), n.lvl * l * (fs.length > 1 ? (i ? 1 - SPLIT : SPLIT) : 1), d, n.sus);
        o.connect(g); g.connect(out);
        o.start(t1); o.stop(t1 + d + 0.03); srcs.push(o);
        end = Math.max(end, t1 - at + d + 0.03);
      });
    });
  }
  for (const z of v.noise || []) {                                 // golpe de mazo: ruido por un paso banda y un paso bajo (sin siseo)
    const t0 = at + z.t, s = mk(ctx.createBufferSource()), f = mk(ctx.createBiquadFilter()), lp = mk(ctx.createBiquadFilter()), g = mk(ctx.createGain());
    s.buffer = noiseBuf(ctx); f.type = 'bandpass'; f.frequency.value = z.f; f.Q.value = z.q;
    lp.type = 'lowpass'; lp.frequency.value = Math.min(z.f * 2.2, nyq); lp.Q.value = 0.7;
    env(g.gain, t0, z.a, z.lvl, z.d);
    s.connect(f); f.connect(lp); lp.connect(g); g.connect(bus);
    s.start(t0, (z.t * 7.3) % 0.3); s.stop(t0 + z.d + 0.03); srcs.push(s);
    end = Math.max(end, z.t + z.d + 0.03);
  }
  // al acabar la última fuente, todo fuera del grafo (y por si un navegador no avisa, un reloj de reserva)
  let left = srcs.length, done = false;
  const free = () => { if (done) return; done = true; clearTimeout(timer); for (const x of nodes) { try { x.disconnect(); } catch { /* ya suelto */ } } };
  for (const s of srcs) s.onended = () => { if (--left <= 0) free(); };
  const timer = later(free, (Math.max(0, at - ctx.currentTime) + end + 1) * 1000);
  return {
    dur: end,
    get done() { return done; },
    // baja a `to` (lo tapa algo más importante)
    duck(t, to = 0.35) { if (!done) try { bus.gain.setTargetAtTime(base * to, Math.max(t, ctx.currentTime), 0.08); } catch { /* ya parado */ } },
    // se apaga en 60 ms (sin clic) y para
    stop(t = ctx.currentTime) {
      if (done) return;
      const g = bus.gain;
      try { if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); } g.linearRampToValueAtTime(0, t + 0.06); } catch { /* ya parado */ }
      for (const s of srcs) { try { s.stop(t + 0.08); } catch { /* ya parado */ } }
    },
  };
}

// Para medir: un aviso entero (con sala, volumen y compresor) en un OfflineAudioContext. Empieza en
// `at` y no en 0: el compresor de Chrome tarda ~0,1 s en asentarse tras crear el contexto (ver WARM).
export function offline(ctx, kind, { vol = 'normal', variant = 0, at = WARM * 2, style = DEF_STYLE } = {}) {
  const bus = createBus(ctx); bus.out.connect(ctx.destination); bus.setVol(vol, true); bus.prime(true);
  return schedule(ctx, bus, kind, at, { variant, style })?.dur || 0;
}

// ---- quién suena cuando coinciden varios
export const PRIO = { preview: -1, flow: -1, landing: -1, comet: 0, hito: 1, block: 2, test: 2, conf: 3 };
const GAP = { landing: 3, comet: 4, hito: 2, block: 1.5, conf: 1, test: 0 };
export const MAX_VOICES = 3;
const HOLD = 1.5;                                                // lo que dura la parte fuerte de un aviso
// admit(kind, now) → null (no suena) o { at, gain, duck: [...], kill: [...] }; add() apunta el que suena.
export function createMixer() {
  const live = [], last = {};
  let since;
  return {
    live,
    admit(kind, now, allow) {
      for (let i = live.length - 1; i >= 0; i--) if (live[i].end <= now || live[i].h?.done) live.splice(i, 1);
      const p = PRIO[kind] ?? 0;
      // Ambiente, movimientos y encajes comparten la misma pausa. Nunca se
      // encolan lotes mientras suena un aviso ni al volver de segundo plano.
      const group = kind === 'flow' ? 'landing' : kind;
      let gap = GAP[group] ?? 0;
      if (group === 'landing') {
        if (last.landing == null || now-last.landing > 75) since = now;
        if (now-since >= 180) gap = now-since >= 600 ? 8 : 5;
      }
      if (now - (last[group] ?? -Infinity) < gap) return null;
      const louder = live.filter(v => PRIO[v.kind] > p && now < v.t0 + HOLD);
      if ((louder.length && p === 0) || (group === 'landing' && live.length)) return null;
      let at = now;
      const blk = live.find(v => v.kind === 'block' && now - v.t0 < 0.6);
      if (kind === 'conf' && blk) at = blk.t0 + 0.6;               // tu tx, cuando ya se ha oído la campana del bloque
      if (allow && !allow(at)) return null;
      let kill = [];
      if (live.length >= MAX_VOICES) {
        const low = [...live].sort((a, b) => PRIO[a.kind] - PRIO[b.kind] || a.t0 - b.t0)[0];
        if (PRIO[low.kind] >= p) return null;
        kill = [low];
      }
      last[group] = now;
      return { at, gain: louder.length ? 0.5 : 1, duck: live.filter(v => PRIO[v.kind] < p && !kill.includes(v)), kill };
    },
    add(kind, t0, end, h) { live.push({ kind, t0, end, h }); },
    clear() { live.length = 0; for (const k of Object.keys(last)) delete last[k]; },
  };
}

// Firefox (y lo que lleve su motor): ver prime() en createBus
const GECKO = typeof navigator !== 'undefined' && /\bGecko\/\d/.test(navigator.userAgent || '') && /\bFirefox\/\d/.test(navigator.userAgent || '');
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'];   // los que cuentan como gesto (pointerdown con el dedo, no)
const sleep = ms => new Promise(r => setTimeout(r, ms));

const OPTIONS = { signature: 'lb.signature', ambience: 'lb.ambience', movements: 'lb.movements',
  night: 'lb.night', paymentsOnly: 'lb.paymentsOnly' };
const detail = kind => kind === 'flow' || kind === 'landing' || kind === 'comet';

// store: { get, set, del } sobre localStorage. locked(): pantalla bloqueada (no suena).
// isQuiet(grupo, instante) solo filtra sonidos automáticos, nunca una prueba explícita.
export function createSound({ store, locked, ambient = false, isQuiet = () => false }) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const session = navigator.audioSession && 'type' in navigator.audioSession ? navigator.audioSession : null;
  let on = !!AC && store.get('lb.sound') === '1', ring = !!session && store.get('lb.ring') === '1', vol = readVol(store.get('lb.vol')), style = readStyle(store.get('lb.snd'));
  let ctx = null, bus = null, an = null, plugged = false, idleT = 0, stale = false, err = '', missed = 0, prev = '', comets = 0, closeT = 0;
  const mixer = createMixer();
  const opts = Object.fromEntries(Object.entries(OPTIONS).map(([k, key]) => [k, store.get(key) === '1']));
  // El modo ambiental de pantalla usa la misma atenuación sin duplicarla ni escribir lb.night.
  const night = () => ambient || opts.night;
  const muted = (kind, at = Date.now()) => (opts.paymentsOnly && kind !== 'conf') || (night() && detail(kind))
    || isQuiet(kind === 'conf' ? 'personal' : 'network', at);
  function hush(match) {
    for (const v of [...mixer.live]) if (match(v.kind)) {
      v.h?.stop();
      mixer.live.splice(mixer.live.indexOf(v), 1);
    }
  }
  let landings = store.get('lb.landings') === '1', beat = 0;
  const subs = new Set();
  const status = () => (!AC ? 'unsupported' : !on ? 'off' : ctx && ctx.state === 'running' ? 'ready' : 'blocked');
  const emit = () => { const s = status(); if (s === prev) return; prev = s; for (const f of subs) { try { f(s); } catch (e) { console.error(e); } } };
  const fail = (where, e) => { err = `${where}: ${e?.name || ''} ${e?.message || e || ''}`.replace(/\s+/g, ' ').trim().slice(0, 160); };

  function applySession() {
    if (!session) return;
    try { session.type = ring ? 'playback' : 'auto'; } catch (e) { fail('audioSession', e); }
  }
  // La salida común solo está enchufada al altavoz mientras suena algo (y la cola de la sala): en reposo
  // el navegador no la procesa, y el compresor no gasta batería las horas que la página siga abierta.
  function plug(v) {
    clearTimeout(idleT);
    if (!bus || v === plugged) return;
    try { if (v) bus.out.connect(ctx.destination); else bus.out.disconnect(ctx.destination); plugged = v; bus.prime(v); } catch (e) { fail('bus', e); }
  }
  function unplugLater() {
    clearTimeout(idleT);
    const c = ctx, rest = Math.max(0, ...mixer.live.map(v => v.end)) - c.currentTime;
    idleT = later(() => { if (ctx === c) plug(false); }, (rest + 1.6) * 1000);   // 1,6 s: la sala ya se ha apagado
  }
  function build() {
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch { try { ctx = new AC(); } catch (e) { fail('AudioContext', e); ctx = null; return false; } }
    plugged = false;
    try { bus = createBus(ctx); bus.setVol(vol, true, night()); } catch (e) { fail('bus', e); bus = null; }
    try { an = ctx.createAnalyser(); an.fftSize = 2048; } catch { an = null; }   // para «Probar»: ¿llega señal a la salida?
    ctx.onstatechange = emit;                                       // también 'interrupted' (iOS)
    mixer.clear();                                                  // el reloj del contexto nuevo empieza en 0
    plug(true); unplugLater();                                      // el compresor se asienta (WARM) y luego, a reposo
    stale = false;
    return true;
  }
  function drop() { clearTimeout(closeT); clearTimeout(idleT); try { ctx?.close(); } catch { /* ya cerrado */ } ctx = bus = an = null; plugged = false; mixer.clear(); }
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
  // force: también con el sonido apagado («Escuchar» un aviso concreto).
  function wake(force = false) {
    if (!AC || (!on && !force)) return;
    if (ctx && (ctx.state === 'closed' || stale)) drop();
    if (!ctx && !build()) { emit(); return; }
    applySession();
    if (ctx.state !== 'running') resume();
    try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start(0); } catch (e) { fail('unlock', e); }
    emit();
  }
  const onGesture = () => { if (on && (!ctx || ctx.state !== 'running' || stale)) wake(); };
  for (const ev of GESTURES) addEventListener(ev, onGesture, { capture: true, passive: true });
  // al volver a la página: iOS lo deja «interrupted»; Chrome lo reanuda sin gesto si ya hubo uno
  const back = () => {
    if (document.hidden) hush(k => detail(k) || k === 'preview');
    else if (on && ctx && ctx.state !== 'running') resume();
  };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);

  // que suene un aviso ya admitido (o forzado: la prueba y «Escuchar» cortan lo que suene)
  function start(kind, forced, { tile, id, demo, delta, sample } = {}) {
    // en Firefox, si la salida estaba en reposo, el aviso espera 0,13 s: lo que tarda su compresor la
    // primera vez que le llega el cebo (ver prime() en createBus)
    const now = Math.max(ctx.currentTime + (GECKO && bus && !plugged ? 0.13 : 0.03), WARM);
    let music;
    if (kind === 'flow') {
      music = activityScore(delta, forced ? sample : opts);
      if (!music) return null;
    } else if (kind === 'signature' || (kind === 'block' && opts.signature)) {
      music = signatureScore(id, style, demo);
    }
    let plan;
    if (forced) {
      hush(() => true);
      plan = { at: now, gain: 1, duck: [], kill: [] };
    } else {
      // También al programar: el compresor o una campana pueden retrasar el inicio.
      plan = mixer.admit(kind, now, at => !muted(kind, Date.now() + (at - ctx.currentTime) * 1000));
    }
    if (!plan) return null;
    for (const v of plan.kill) {
      v.h?.stop(now);
      mixer.live.splice(mixer.live.indexOf(v), 1);
    }
    for (const v of plan.duck) v.h?.duck(plan.at, PRIO[v.kind] < 0 ? .1 : kind === 'conf' ? .2 : .35);
    plug(true);
    const variant = kind === 'comet' ? comets++ : kind === 'landing' ? beat++ : 0;
    const gain = plan.gain * (!bus && night() ? dbGain(-12) : 1);
    const h = schedule(ctx, bus || ctx.destination, kind, plan.at, { variant, gain, style, tile, music });
    if (h) mixer.add(forced ? 'preview' : kind, plan.at, plan.at + h.dur, h);
    unplugLater();
    return h;
  }
  // Suena con tu gesto y se mide la señal que llega a la salida. No sabe si el volumen del equipo está
  // a cero, si hay auriculares o si el iPhone está en silencio: eso lo dice la interfaz.
  async function audition(kind, force, options) {
    if (locked?.() || document.hidden) return { ok: false, why: 'hidden' };
    wake(force);
    if (ctx && ctx.state !== 'running') await Promise.race([resume(), sleep(1500)]);
    if (!ctx || ctx.state !== 'running') { emit(); return { ok: false, why: 'blocked', state: ctx?.state || 'none', err }; }
    if (locked?.() || document.hidden) return { ok: false, why: 'hidden' };
    // Una prueba manual no puede interrumpir una confirmación real, incluso si suena con retraso.
    if (mixer.live.some(v => v.kind === 'conf' && !v.h.done && v.end > ctx.currentTime)) return { ok: false, why: 'busy' };
    let h; try { h = start(kind, true, options); } catch (e) { fail('play', e); }
    if (!h) return { ok: false, why: 'blocked', state: ctx.state, err };
    clearTimeout(closeT);
    if (!on) { const c = ctx; closeT = later(() => { if (!on && ctx === c) drop(); }, (h.dur + 2) * 1000); }   // «Escuchar» con el sonido apagado
    // el analizador solo escucha mientras se mide (enchufado, haría que la salida se procesara siempre)
    let peak = 0, measured = false;
    const a = an, out = bus?.out, state = ctx.state;
    if (a?.getFloatTimeDomainData && out) {
      try { out.connect(a); measured = true; } catch { /* sin medida */ }
      const buf = new Float32Array(a.fftSize), t0 = performance.now();
      while (measured && performance.now() - t0 < Math.min(900, h.dur * 1000 + 150)) { await sleep(25); a.getFloatTimeDomainData(buf); for (const v of buf) if (Math.abs(v) > peak) peak = Math.abs(v); }
      try { out.disconnect(a); } catch { /* ya suelto */ }
    }
    const silent = measured && peak <= .003 * (night() ? dbGain(-12) : 1);
    return { ok: !silent, why: silent ? 'silent' : '', peak, db: peak > 0 ? Math.round(20 * Math.log10(peak)) : null, state, ring, session: session?.type ?? null };
  }

  return {
    supported: !!AC,
    get on() { return on; },
    setAmbient(value) {
      ambient = !!value;
      bus?.setVol(vol, false, night());
      if (ambient) hush(detail);
    },
    option(name) { return opts[name] === true; },
    setOption(name, value) {
      if (!Object.hasOwn(OPTIONS, name)) return;
      opts[name] = !!value;
      if (opts[name]) store.set(OPTIONS[name], '1'); else store.del(OPTIONS[name]);
      if (name === 'night') bus?.setVol(vol, false, night());
      if (name === 'paymentsOnly' && value) hush(k => k !== 'conf');
      if (name === 'night' && value) hush(detail);
      if ((name === 'movements' || name === 'ambience') && !value) hush(k => k === 'flow');
    },
    get landings() { return landings; },
    setLandings(v) {
      landings = !!v;
      if (landings) store.set('lb.landings','1'); else { store.del('lb.landings'); hush(k => k === 'landing'); }
    },
    status,
    // fn(estado) ahora y cada vez que cambie
    subscribe(fn) { subs.add(fn); fn(status()); },
    // encender es un gesto: se crea el contexto y suena la prueba (devuelve lo que dio test())
    set(v) {
      on = !!v && !!AC;
      if (on) { store.set('lb.sound', '1'); return this.test(); }
      store.del('lb.sound'); drop(); emit();
      return Promise.resolve(null);
    },
    // Volumen: 'low' | 'normal' | 'high' (lb.vol, solo si no es 'normal'); vale para todos los avisos
    get vol() { return vol; },
    setVol(v) { vol = readVol(v); if (vol === 'normal') store.del('lb.vol'); else store.set('lb.vol', vol); bus?.setVol(vol, false, night()); },
    // Estilo: uno de STYLES (lb.snd, solo si no es el de siempre); vale para todos los avisos desde el siguiente
    get style() { return style; },
    setStyle(v) { style = readStyle(v); if (style === DEF_STYLE) store.del('lb.snd'); else store.set('lb.snd', style); },
    // Sonar también con el iPhone en silencio (solo donde existe navigator.audioSession)
    canRing: !!session,
    get ring() { return ring; },
    setRing(v) { ring = !!v && !!session; if (ring) store.set('lb.ring', '1'); else store.del('lb.ring'); applySession(); },
    hushScene() { hush(detail); },
    allows(kind) { return on && !locked?.() && !muted(kind); },
    // hidden: también con la pestaña oculta (el aviso de tu tx cuando no se pudo mostrar una notificación)
    play(kind, options = {}) {
      if (!KINDS.includes(kind) && kind !== 'flow' && kind !== 'landing') return false;
      if (kind === 'landing' && !landings) return false;
      if (kind === 'flow' && !(opts.movements || opts.ambience)) return false;
      if (!this.allows(kind) || (document.hidden && (!options.hidden || detail(kind)))) return false;
      if (!ctx || ctx.state !== 'running') { missed++; if (ctx && !stale) resume(); emit(); return false; }   // 'blocked': lo dice la interfaz
      try { return !!start(kind, false, options); } catch (e) { fail('play', e); return false; }
    },
    // «Probar sonido»: con tu gesto, la prueba (o el aviso que digas) suena y se mide
    async test(kind = 'test') {
      if (!AC) return { ok: false, why: 'unsupported' };
      if (!on) return { ok: false, why: 'off' };
      return audition(kind, false);
    },
    // «Escuchar»: un aviso concreto, con tu gesto, aunque el sonido esté apagado
    async preview(kind, options = {}) {
      if (!AC) return { ok: false, why: 'unsupported' };
      const signature = kind === 'signature' && hasSignature(options.id, options.demo);
      const flow = kind === 'flow' && options.sample && options.delta;
      if (!signature && !flow && kind !== 'landing' && !KINDS.includes(kind)) return { ok: false, why: 'kind' };
      return audition(kind, true, options);
    },
    // para «Copiar diagnóstico»
    info() { return { status: status(), state: ctx?.state || 'none', rate: ctx?.sampleRate || null, missed, err, session: session?.type ?? null, vol, style, live: mixer.live.length }; },
  };
}
