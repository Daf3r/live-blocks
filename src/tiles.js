// Máscaras neutras compartidas. El centro de la pieza mantiene el color de su tarifa.
// Se reutilizan las texturas sin crear sombras ni filtros por transacción.
let face, gleam;

// Cambiar solo tras una carga sostenida. Recuperar un nivel requiere más
// tiempo que perderlo para no alternar calidades dentro de una misma ráfaga.
export function adaptiveDetail() {
  let level = 2, slow = 0, fast = 0;
  return ms => {
    if (ms <= 0 || ms >= 200) return level;
    slow = ms > 24 ? slow+ms : Math.max(0,slow-ms);
    fast = ms < 20 ? fast+ms : Math.max(0,fast-ms*3);
    if (slow > 900 || fast > 4200) {
      level = Math.max(0,Math.min(2,level+(slow > 900 ? -1 : 1)));
      slow = fast = 0;
    }
    return level;
  };
}
function texture(w,h,stops) {
  const tile = document.createElement('canvas');
  tile.width = w; tile.height = h;
  const c = tile.getContext('2d'), g = c.createLinearGradient(0,0,w,h);
  for (const [at,color] of stops) g.addColorStop(at,color);
  c.fillStyle = g;
  c.fillRect(0,0,w,h);
  return tile;
}

function bevel() {
  const tile = texture(96,96,[[0,'#fff5'],[.49,'#fff0'],[.51,'#10072a00'],[1,'#10072a70']]);
  const c = tile.getContext('2d');
  c.fillStyle = '#ffffff52'; c.fillRect(0,0,96,3);
  c.fillStyle = '#ffffff29'; c.fillRect(0,3,3,90);
  c.fillStyle = '#11082e4a'; c.fillRect(93,3,3,90);
  c.fillStyle = '#11082e66'; c.fillRect(0,93,96,3);
  return tile;
}

export function facet(c,x,y,w,h) {
  c.drawImage(face ||= bevel(),x,y,w,h);
}

// Para las piezas medianas, preparar una cara por color en una única hoja.
// Así el relieve y el fondo salen juntos en una sola llamada por transacción.
const faces = new Map();
let sheet;
export function smallFace(c,x,y,w,h,col) {
  let src = faces.get(col);
  if (!src) {
    if (!sheet) {
      sheet = document.createElement('canvas');
      sheet.width = sheet.height = 192;
    }
    if (faces.size === 256) faces.clear();
    const g = sheet.getContext('2d');
    const u = faces.size % 16 * 12, v = (faces.size >> 4) * 12;
    g.fillStyle = col;
    g.fillRect(u,v,12,12);
    facet(g,u,v,12,12);
    faces.set(col,src = {u,v});
  }
  c.drawImage(sheet,src.u,src.v,12,12,x,y,w,h);
}

// Un reflejo oblicuo viaja por el plano sin alterar la geometría ni el color base.
export function shine(c,x,y,w,h,t) {
  if (t <= 0 || t >= 1) return;
  gleam ||= texture(384,128,[[.37,'#fff0'],[.49,'#ffffff1a'],[.51,'#ffffff30'],[.63,'#fff0']]);
  c.drawImage(gleam,256*(1-t),0,128,128,x,y,w,h);
}
