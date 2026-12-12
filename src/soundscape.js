// Partituras opcionales de la escena. Mismo re mayor pentatónico que los avisos,
// sin reloj, red ni almacenamiento. Los tiempos son segundos desde el primer ataque.
const scale = [0, 2, 4, 7, 9, 12, 14].map(n => 587.3296 * 2 ** (n / 12));
const [D, , Fs, A, , D6] = scale;
const instruments = { marimba: ['mar', .006], min: ['tick', .007], calm: ['soft', .046],
  ambient: ['glass', .018], classic: ['vib', .009] };

export function hasSignature(id, demo = false) {
  return typeof id === 'string' && (demo ? /^demo\d{1,10}-[a-z0-9]{1,6}$/.test(id) : /^[0-9a-f]{64}$/i.test(id));
}

// Mezclar los 64 dígitos (incluido el final: los primeros suelen ser ceros).
// El hash fija las cinco notas y su ritmo. El estilo solo elige el instrumento.
// En la demo la semilla es el identificador simulado, nunca se inventa un hash.
export function signatureScore(id, style, demo = false) {
  if (!hasSignature(id, demo)) return null;
  let seed = 2166136261;
  for (const digit of id.toLowerCase()) seed = Math.imul(seed ^ digit.charCodeAt(0), 16777619);
  const pick = n => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) % n;
  };
  const [tim, a] = Object.hasOwn(instruments, style) ? instruments[style] : instruments.classic;
  const notes = [];
  let t = 0, last = -1;
  for (let i = 0; i < 5; i++) {
    // Sin repeticiones contiguas. Resolver en la tónica.
    let k = i === 4 ? (last >= 3 ? 5 : 0) : pick(scale.length);
    if (k === last) k = i === 4 ? (k === 5 ? 0 : 5) : (k + 2) % scale.length;
    notes.push({ f: scale[k], t, d: i === 4 ? .75 : .42, lvl: i === 4 ? .9 : .76, tim, a, pan: (i - 2) * .08 });
    t += [.145, .165, .205][pick(3)];
    last = k;
  }
  return { gain: style === 'min' ? .22 : .37, send: .28, notes };
}

// Un lote de cambios de la plantilla da como mucho una frase breve. Sin datos
// no hay ambiente. El acorde se abre con el número de cambios observados.
// «out» es un desplazamiento hacia la cola y «gone» una salida de la muestra.
// Ninguno de los dos indica por sí solo que se haya confirmado un pago.
export function activityScore(delta, { ambience, movements } = {}) {
  const count = n => Number.isSafeInteger(n) && n > 0 ? n : 0;
  const enter = count(delta?.in), shift = count(delta?.out), exit = count(delta?.gone);
  const total = enter + shift + exit;
  if (!total || !(ambience || movements)) return null;
  const notes = [], busy = Math.min(1, Math.log2(total + 1) / 6);
  if (ambience) {
    const chord = busy < .45 ? [D, A] : busy < .8 ? [D, A, D6] : [D, Fs, A, D6];
    chord.forEach((f, i) => notes.push({ f, t: i * .09, d: 1.85 + busy * .52, lvl: (.32 + .14 * busy) / (1 + i * .35),
      tim: 'soft', a: .31 - busy * .1, pan: i % 2 ? .23 : -.23, sus: [.53, .68] }));
  }
  if (movements) {
    let t = 0;
    if (enter) {
      notes.push({ f: D6, t, d: .35, lvl: .83, tim: 'glass', a: .022, pan: -.15, bend: [A / D6, .095] });
      t += .19;
    }
    if (shift) {
      for (const pan of [-.38, .38]) {
        notes.push({ f: A, t, d: .19, lvl: .78, tim: 'wood', a: .01, pan });
        t += .095;
      }
    }
    if (exit) notes.push({ f: D, t, d: .51, lvl: .9, tim: 'soft', a: .028, pan: .16, bend: [Fs / D, .15] });
  }
  return { gain: .105, send: .18, notes };
}
