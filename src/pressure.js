import { T } from './i18n.js';

// Comparten criterio el Explorador, la escena inmersiva y el icono de la pestaña.
// El tamaño es espacio en espera. No estima minutos ni fechas de confirmación.
export const depths=[0,4,12,40], cuts=[0,8,20,50];
const valid=x=>Number.isFinite(x) && x>=0;
function rank(value,steps) {
  return value>=steps[3]?3:value>=steps[2]?2:value>=steps[1]?1:0;
}
export function congestion(vsize,minimum,fastest) {
  if (!valid(vsize)) return null;
  const q=vsize/1e6;
  const cut=valid(minimum)?minimum:valid(fastest) && fastest>0?fastest:null;
  const depth=rank(q,depths), price=rank(cut,cuts);
  // El respaldo sirve para el ritmo. Solo el corte proyectado mide la competencia.
  const competition=valid(minimum)?price:null;
  return {q,cut,depth,price,competition,lvl:Math.max(depth,price),fallback:competition==null && cut!=null};
}
export function cutoffLabel({competition}) {
  return competition==null?T`Precio sin datos`:[T`Entrar es barato`,T`Entrar cuesta algo`,T`Entrar es caro`,T`Entrar es muy caro`][competition];
}

// Dos segundos de tolerancia al tic de la interfaz y al redondeo del reloj.
// Las horas, los cambios de fuente y los huecos delimitan tramos comparables.
export function changes() {
  let points=[];
  return (reading,now)=>{
    const prev=points.at(-1);
    if (!reading || prev && (now-prev.at>5000 || now<prev.at || prev.fallback!==reading.fallback)) points=[];
    if (!reading) return null;
    if (!points.length || now-points.at(-1).at>=800) points.push({...reading,at:now});
    while (points.length && now-points[0].at>62000) points.shift();
    const start=points[0];
    if (!start || now-start.at<60000) return null;
    return {q:reading.q-start.q,cut:start.cut==null || reading.cut==null?null:reading.cut-start.cut};
  };
}
