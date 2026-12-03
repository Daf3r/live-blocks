// Empaquetado "skyline": coloca cuadrados de lado entero (en celdas) en una rejilla
// de ancho fijo, siempre en la posición más baja/izquierda disponible.
// `mark` (opcional): tras colocar los primeros `mark` elementos guarda una copia del
// perfil (útil para dibujar dónde acaba el "próximo bloque" dentro del mempool).
// `flat`: las posiciones salen en un Uint16Array [x, y, lado, x, y, lado…] en vez de en un
// array de tríos (miles de arrays menos por bloque, y se guarda tal cual como maqueta).
export function pack(sizes, cols, mark = -1, flat = false) {
  const sky = new Int32Array(cols);
  const pos = flat ? new Uint16Array(sizes.length * 3) : new Array(sizes.length);
  let rows = 0, markSky = mark === 0 ? sky.slice() : null;
  for (let i = 0; i < sizes.length; i++) {
    const s = Math.min(sizes[i], cols);
    let bx = 0, by = Infinity;
    for (let x = 0; x <= cols - s; x++) {
      let m = 0;
      for (let k = x; k < x + s; k++) {
        if (sky[k] > m) m = sky[k];
        if (m >= by) break;
      }
      if (m < by) { by = m; bx = x; if (m === 0) break; }
    }
    for (let k = bx; k < bx + s; k++) sky[k] = by + s;
    if (flat) { pos[3 * i] = bx; pos[3 * i + 1] = by; pos[3 * i + 2] = s; } else pos[i] = [bx, by, s];
    if (by + s > rows) rows = by + s;
    if (i === mark - 1) markSky = sky.slice();
  }
  return { pos, rows, markSky };
}

// Una celda equivale a 25 vB; un bloque lleno (1 000 000 vB) ≈ 200×200 celdas. La rejilla
// fina hace que el área de cada cuadrado sea proporcional a sus vbytes (con 100 vB por
// celda, una tx de 230 vB ocupaba lo mismo que una de 400).
export const BLOCK_COLS = 200;
export const CELL_VB = 1_000_000 / (BLOCK_COLS * BLOCK_COLS);
export const cellsFor = vsize => Math.min(48, Math.max(1, Math.round(Math.sqrt(vsize / CELL_VB))));
