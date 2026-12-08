// Iconos propios (trazo fino, 24×24), creados con el DOM: nada de innerHTML ni de archivos aparte.
const NS = 'http://www.w3.org/2000/svg';
const ICONS = {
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
