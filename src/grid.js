// Rejilla de huecos del mempool: carriles (a lo largo del borde que da al bloque) × profundidad
// (0 = lo más cerca del bloque). Cada tx ocupa un cuadrado de lado entero `e.gs` y guarda su
// sitio en `e.gl` (carril), `e.gd` (profundidad) y `e.g` (su rejilla). Crece sola hacia el fondo.
export class Grid {
  constructor(L, D = 64) {
    this.L = L; this.D = D; this.cells = 0; this.tick = 0;
    this.own = new Array(L * D).fill(null);
    this.rowFree = new Int32Array(D).fill(L);
    this.run = new Int32Array(D).fill(-1);       // hueco seguido más largo de cada fila (-1: por calcular)
  }

  grow(need) {
    if (need <= this.D) return;
    const D = Math.max(need, Math.ceil(this.D * 1.5)), own = new Array(this.L * D).fill(null);
    for (let i = 0; i < this.own.length; i++) own[i] = this.own[i];
    const rf = new Int32Array(D).fill(this.L); rf.set(this.rowFree);
    const rn = new Int32Array(D).fill(-1); rn.set(this.run);
    this.own = own; this.rowFree = rf; this.run = rn; this.D = D;
  }

  put(e, l, d) {
    const s = e.gs, L = this.L;
    this.grow(d + s);
    for (let j = d; j < d + s; j++) { const o = j * L; for (let k = l; k < l + s; k++) this.own[o + k] = e; this.rowFree[j] -= s; this.run[j] = -1; }
    e.gl = l; e.gd = d; e.g = this; e.placed = true; e.moved = true; this.cells += s * s;
  }

  take(e) {
    if (!e.placed || e.g !== this) return;
    const s = e.gs, L = this.L;
    for (let j = e.gd; j < e.gd + s; j++) { const o = j * L; for (let k = e.gl; k < e.gl + s; k++) this.own[o + k] = null; this.rowFree[j] += s; this.run[j] = -1; }
    e.placed = false; this.cells -= s * s;
  }

  fits(l, d, s) {
    if (l < 0 || l + s > this.L || d < 0) return false;
    this.grow(d + s);
    const L = this.L;
    for (let j = d; j < d + s; j++) {
      if (this.rowFree[j] < s) return false;
      const o = j * L;
      for (let k = l; k < l + s; k++) if (this.own[o + k]) return false;
    }
    return true;
  }

  // ¿cabe e en (l, d)? (sus propias celdas cuentan como libres)
  canAt(e, l, d) {
    const s = e.gs, L = this.L, own = this.own;
    if (l < 0 || l + s > L || d < 0) return false;
    this.grow(d + s);
    for (let j = d; j < d + s; j++) { const o = j * L; for (let k = l; k < l + s; k++) { const x = own[o + k]; if (x && x !== e) return false; } }
    return true;
  }

  // el hueco seguido más largo de la fila d (se calcula una vez y se guarda hasta que la fila cambia)
  maxRun(d) {
    let m = this.run[d];
    if (m >= 0) return m;
    m = 0;
    if (this.rowFree[d]) { const own = this.own, o = d * this.L; for (let k = 0, c = 0; k < this.L; k++) { if (own[o + k]) c = 0; else if (++c > m) m = c; } }
    return (this.run[d] = m);
  }

  // primera fila sin nada de ahí en adelante
  end() {
    let d = this.D;
    while (d > 0 && this.rowFree[d - 1] === this.L) d--;
    return d;
  }

  // Hueco libre para un cuadrado de lado s lo más cerca posible de la profundidad d0 (y del
  // carril l0 si se da; si no, de uno al azar), con lo ≤ d y d + s ≤ hi, a no más de R filas.
  // lat: lo que cuenta alejarse un carril frente a alejarse una fila.
  near(s, d0, l0 = -1, lo = 0, hi = Infinity, R = Infinity, lat = l0 >= 0 ? 0.35 : 0.004) {
    const L = this.L, span = L - s + 1;
    if (span <= 0 || hi - s < lo) return null;
    d0 = Math.max(lo, Math.min(d0, hi - s));
    const top = Math.min(hi - s, Math.max(d0, this.end()));       // más allá del final todo está libre
    const base = l0 >= 0 ? Math.max(0, Math.min(span - 1, l0)) : (Math.random() * span) | 0;
    let best = null, bc = Infinity;
    for (let r = 0; r <= R && r < bc; r++) {
      if (d0 - r < lo && d0 + r > top) break;
      for (let sg = 0; sg < (r ? 2 : 1); sg++) {
        const d = sg ? d0 + r : d0 - r;
        if (d < lo || d > top) continue;
        this.grow(d + s);
        let room = true;
        for (let j = d; j < d + s; j++) if (this.maxRun(j) < s) { room = false; break; }
        if (!room) continue;
        const o = d * L;
        for (let i = 0; i < 2 * span; i++) {
          const k = (i + 1) >> 1, l = i & 1 ? base + k : base - k;
          if (r + k * lat >= bc) break;
          if (l < 0 || l >= span) continue;
          if (this.own[o + l] || this.own[o + l + s - 1]) continue;
          if (this.fits(l, d, s)) { bc = r + k * lat; best = [l, d]; break; }
        }
      }
    }
    return best;
  }

  // Sitio cerca de (l0, d0) desalojando lo mínimo: cost(x) dice cuánto cuesta mover a cada
  // ocupante (Infinity = intocable). Devuelve [carril, profundidad, desalojadas] o null.
  // (para cuadrados grandes se prueba un sitio de cada 2 o 4: son miles de celdas por sitio)
  shove(s, d0, l0, lo, hi, R, cost) {
    const L = this.L, own = this.own, span = L - s + 1, st = s >= 16 ? 4 : s >= 8 ? 2 : 1;
    if (span <= 0 || hi - s < lo) return null;
    d0 = Math.max(lo, Math.min(d0, hi - s));
    const near = l0 >= 0, base = near ? Math.max(0, Math.min(span - 1, l0)) : (Math.random() * span) | 0;
    const win = near ? span : Math.min(span, 96);                 // sin carril preferido basta un tramo al azar
    let best = null, bc = Infinity;
    for (let r = 0; r <= R && r * 0.5 < bc; r += st) for (let sg = 0; sg < (r ? 2 : 1); sg++) {
      const d = sg ? d0 + r : d0 - r;
      if (d < lo || d + s > hi) continue;
      this.grow(d + s);
      for (let i = 0; i < win; i += st) for (let sd = 0; sd < (near && i ? 2 : 1); sd++) {
        const l = near ? (sd ? base + i : base - i) : (base + i) % span;
        let c = r * 0.5 + (near ? i * 0.02 : 0);
        if (c >= bc) break;
        if (l < 0 || l >= span) continue;
        const tk = ++this.tick;                                   // cada ocupante cuenta una vez
        for (let j = d; j < d + s && c < bc; j++) {
          const o = j * L;
          for (let k = l; k < l + s; k++) { const x = own[o + k]; if (x && x.tk !== tk) { x.tk = tk; c += cost(x); if (c >= bc) break; } }
        }
        if (c < bc) { bc = c; best = [l, d]; }
      }
    }
    if (!best) return null;
    const [l, d] = best, out = new Set();
    for (let j = d; j < d + s; j++) for (let k = l; k < l + s; k++) { const x = own[j * L + k]; if (x) out.add(x); }
    return [l, d, out];
  }
}
