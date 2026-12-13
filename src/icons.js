// Iconos propios (trazo fino, 24×24), creados con el DOM: nada de innerHTML ni de archivos aparte.
const NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  classCheck: ['M4 12l5 5L20 6'],
  classBolt: ['M14 2 4 14h7l-1 8 10-12h-7z'],
  classPrivacy: ['M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
  classMine: ['M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10'],
  classTraffic: ['M4 20v-4M9 20v-9m5 9V7m5 13V3'],
  classNodes: ['M12 7a2.5 2.5 0 1 1 .01 0M5 20a2.5 2.5 0 1 1 .01 0M19 20a2.5 2.5 0 1 1 .01 0M11 7l-5 8m7-8 5 8M8 18h8'],
  classPool: ['M3 4h6v6H3zM13 4h8v8h-8zM3 14h9v6H3zM16 16h5v4h-5z'],
  classSend: ['M3 7h17m-5-5 5 5-5 5M21 17H4m5-5-5 5 5 5'],
  classSafe: ['M12 3 4 6v5q0 6 8 10 8-4 8-10V6zM8 12l3 3 5-6'],
  classBitcoin: ['M20.8 12a8.8 8.8 0 1 1-17.6 0 8.8 8.8 0 1 1 17.6 0M9 8h4a2 2 0 0 1 0 4H9h5a2 2 0 1 1 0 4H9m1-8v8m1.1-9v1m2-1v1m-2 8v1m2-1v1'],
  classExit: ['M10 4H4v16h6M10 12h11m-5-5 5 5-5 5'],
  classMenu: ['M3 4h18v16H3zM10 4v16M6.5 8h.1m-.1 4h.1m-.1 4h.1'],
  board: ['M3 4h18v13H3zM12 17v4m-5 0 5-4 5 4M6 12l4-4 3 3 4-4'],
  hand: ['M6 12V6a1.6 1.6 0 0 1 3.2 0v5-7a1.6 1.6 0 0 1 3.2 0v7-6a1.6 1.6 0 0 1 3.2 0v6-3a1.6 1.6 0 0 1 3.2 0v7a7 7 0 0 1-7 7h-.5a7 7 0 0 1-5.7-3L2 13a1.65 1.65 0 0 1 2.7-1.9L6 13'],
  point: ['M4 3l6 18 2.8-7.7L21 10z'],
  pen: ['M3 21l1-5L17 3a2.9 2.9 0 0 1 4 4L8 20zM14 6l4 4'],
  laser: ['M5 4v4m-2-2h4M14 3l-2 4M3 15l4-2M9 9l1 4 8 8 3-3-8-8zM12 15l3-3'],
  high: ['M4 18l3-3-1-2L17 2l5 5-11 11-2-1-3 3zM2 22h9M8 11l5 5'],
  undo: ['M9 5l-6 6 6 6M3 11h11q7 0 7 8'],
  eraser: ['M3 14L14 3a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3L11 20H7l-4-4q-1-1 0-2M8 9l7 7M11 20h10'],
  expand: ['M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5'],
  qr: ['M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h2v2m4-2v3m-6 3h3m3 0h.01M12 6v1m0 5h.1'],
  ruler: ['M2 16L16 2l6 6-14 14zM6 12l3 3m-1-5 2 2m0-4 3 3m-1-5 2 2m0-4 3 3'],
  cross: ['M5 5l14 14M19 5 5 19'],
  go: ['M3 12h18m-7-7 7 7-7 7'],
  prev: ['M15 5l-7 7 7 7'],
  locate: ['M8 3H3v5m0 8v5h5m8 0h5v-5m0-8V3h-5M9 9h6v6H9z'],
  layers: ['M12 3L2 8l10 5 10-5zM2 12l10 5 10-5m-20 4 10 5 10-5'],
  motion: ['M3 6h6m-8 6h6m-4 6h6M12 5l10 7-10 7z'],
  pause: ['M6 5h4v14H6z M14 5h4v14h-4z'],
  clock: ['M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 7v5l3.5 2'],
  replay: ['M4 11a8 8 0 1 1 2 7M4 5v6h6','M11 9l5 3-5 3z'],
  spark: ['M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z'],
  book: ['M3 4h5q4 0 4 3 0-3 4-3h5v15h-5q-3 0-4 2-1-2-4-2H3zM12 7v14'],
  quiz: ['M8.6 9a3.4 3.4 0 1 1 5.1 3c-1 .6-1.7 1.1-1.7 2m0 3v.1M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0'],
  keyboard: ['M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8'],
  wallet: ['M20 8H5a2 2 0 0 1 0-4h12v4M3 6v12a2 2 0 0 0 2 2h15V8M20 12h-4a2 2 0 1 0 0 4h4'],
  history: ['M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2'],
  settings: ['M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0'],
  bell: ['M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z', 'M10 20a2.5 2.5 0 0 0 4 0'],
  shield: ['M12 2.5 20 6v5q0 7-8 11-8-4-8-11V6z', 'm8.5 11.5 2.5 2.4 4.5-5'],
  play: ['M7 4.5 19 12 7 19.5z'],
  music: ['M9 17V6l11-2v11M9 9l11-2', 'M9 17a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0M20 15a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0'],
  search: ['M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6'],
  grid: ['M3 3h8v8H3zM15 3h6v8h-6zM3 15h8v6H3zM15 15h6v6h-6z'],
  relay: ['M12 10a2 2 0 1 0 .01 0M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14'],
  // modo pantalla: un monitor con la escena dentro
  screen: ['M3.5 5h17v11.5h-17z', 'M9 20h6', 'M12 16.5V20', 'M7 9.5h3v3.5H7z', 'M13 8.5h4V13h-4z'],
  // informe: la ficha de un bloque
  report: ['M6 3.5h9l3 3v14H6z', 'M14.5 3.5V7H18', 'M9 11h6', 'M9 14h6', 'M9 17h3.5'],
  // comparar: dos bloques frente a frente
  compare: ['M3.5 6.5h7v11h-7z', 'M13.5 6.5h7v11h-7z', 'M6 14.5v-2', 'M8 14.5v-5', 'M16 14.5v-4', 'M18 14.5V12'],
  // mempool en el tiempo: una curva sobre sus ejes
  trend: ['M4 4v16h16', 'M7 15.5l3.5-4.5 3 2.5L19 7'],
  // ¿cuánto pago?: un indicador con aguja
  fee: ['M4.6 17a8.2 8.2 0 1 1 14.8 0', 'M12 14l3.6-5.2', 'M12 14h.01', 'M7.5 17h9'],
  // imagen: un marco con horizonte
  image: ['M3.5 5h17v14h-17z', 'M3.5 16l4.5-5 3.5 3.5 2.5-2.5 6.5 5', 'M15.5 9h.01'],
  // seguir: una estrella
  star: ['M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4.1-4 5.7-.8z'],
  // pulso de la red: un latido
  pulse: ['M3 12.5h4l2.2-6.5 4 12 2.3-5.5H21'],
  // compartir (el de iPhone y iPad): una caja con una flecha hacia arriba
  share: ['M8.5 10H6v10.5h12V10h-2.5', 'M12 14.5V3.5', 'M8.5 7 12 3.5 15.5 7'],
};
export function icon(name, size = 22) {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ico' })) svg.setAttribute(k, v);
  for (const d of ICONS[name] || []) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
}
