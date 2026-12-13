// Firma local para los lienzos que se comparten. La marca de agua siempre es
// pública, aun en una copia local o con un servidor propio.
export const SITE = 'live-blocks.polarzero.dev';
const images = new Map();
function image(light) {
  if (typeof Image === 'undefined') return null;
  if (!images.has(light)) {
    const img = new Image();
    img.src = new URL('../brand/firma-' + (light ? 'claro' : 'oscuro') + '.svg', import.meta.url).href;
    images.set(light, img);
  }
  return images.get(light);
}

export async function prepareSignature(light = false) {
  try { await image(light)?.decode(); } catch { /* El símbolo se dibuja incluso sin el SVG. */ }
}

export function drawSignature(c, x, y, height, light = false, compact = false) {
  const img = image(light), width = height * 528 / 68;
  if (!compact && width >= 156 && img?.complete && img.naturalWidth) {
    c.drawImage(img, x, y, width, height);
    return width;
  }
  const u = height / 68;
  for (const [dx, dy, color] of [[0,4,'#f7931a'],[38,0,'#ffd27a'],[0,38,'#a93fbd'],[34,38,'#ffb347']]) {
    c.fillStyle = color;
    if (c.roundRect) {
      c.beginPath(); c.roundRect(x + dx*u, y + dy*u, 30*u, 30*u, 4*u); c.fill();
    } else c.fillRect(x + dx*u, y + dy*u, 30*u, 30*u);
  }
  return height;
}
