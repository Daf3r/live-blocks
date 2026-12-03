// Empaquetado "skyline": coloca cuadrados de lado entero (en celdas) en una rejilla
// de ancho fijo, siempre en la posición más alta/izquierda disponible.
export function pack(sizes, cols) {
  const sky = new Int32Array(cols);
  const pos = new Array(sizes.length);
  let rows = 0;
  for (let i = 0; i < sizes.length; i++) {
    const s = Math.min(sizes[i], cols);
    let bx = 0, by = Infinity;
    for (let x = 0; x <= cols - s; x++) {
      let m = 0;
      for (let k = x; k < x + s; k++) {
        if (sky[k] > m) m = sky[k];
        if (m >= by) break;
      }
      if (m < by) { by = m; bx = x; if (m === 0 && x === 0) break; }
    }
    for (let k = bx; k < bx + s; k++) sky[k] = by + s;
    pos[i] = [bx, by, s];
    if (by + s > rows) rows = by + s;
  }
  return { pos, rows };
}

// Una celda equivale a ~CELL_VB vbytes; un bloque lleno (1 000 000 vB) ≈ 100×100 celdas.
export const BLOCK_COLS = 100;
export const CELL_VB = 1_000_000 / (BLOCK_COLS * BLOCK_COLS);
export const cellsFor = vsize => Math.min(24, Math.max(1, Math.round(Math.sqrt(vsize / CELL_VB))));
