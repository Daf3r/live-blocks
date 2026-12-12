// Iconos propios (trazo fino, 24×24), creados con el DOM: nada de innerHTML ni de archivos aparte.
const NS = 'http://www.w3.org/2000/svg';
const ICONS = {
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
