import { T } from './i18n.js';
import { colors, keys, layerName } from './block-layers.js';
import { nf } from './format.js';

export function pickLayer({el,mode,modes,counts,choose,swatch}) {
  const modal=el('dialog','layer-picker');
  modal.id='a-picker';
  modal.setAttribute('aria-labelledby','a-picker-title');
  const title=el('h2','',T`Color de los cuadrados`);
  title.id='a-picker-title';
  const close=el('button','layer-close','×');
  close.setAttribute('aria-label',T`Cerrar`);
  close.onclick=()=>modal.close();
  const summaries={
    fee:T`Tarifa efectiva en sat/vB según la escala de la aplicación.`,
    age:T`Tiempo desde que el servidor vio la transacción por primera vez.`,
    recent:T`Entradas observadas en el último minuto. El primer lote queda en el fondo.`,
    stability:T`Veces que una pieza salió y volvió al próximo bloque desde que lo observas.`,
    type:T`Si hay varias marcas, se usa la primera de la leyenda.`,
  };
  modal.append(el('div','layer-head',null,title,close),el('p','',T`La cola y el bloque minado conservan los colores de tarifa.`));
  for (const key of modes) {
    const chip=el('span','a-chip',null,...colors(key).map(swatch));
    const b=el('button','layer-option',null,chip,el('span','',null,el('b','',layerName(key)),el('small','',summaries[key])));
    b.type='button'; b.dataset.layer=key;
    b.setAttribute('aria-pressed',String(key===mode));
    b.onclick=()=>{choose(key);modal.close();};
    modal.append(b);
    if (key===mode && mode!=='fee') {
      const labels=[...keys(key),T`Sin datos`];
      const ink=[...colors(key),'#777e92'];
      const list=el('div','layer-totals');
      labels.forEach((v,i)=>{
        if (i!==4 || counts[i]) list.append(el('span','',null,swatch(ink[i]),v+' · '+nf.format(counts[i])));
      });
      modal.append(list);
    }
  }
  modal.append(el('p','',T`El porcentaje renovado mide el espacio de las piezas que entraron en el intervalo indicado y siguen en el bloque.`));
  modal.onclose=()=>modal.remove();
  modal.onclick=ev=>{
    const r=modal.getBoundingClientRect();
    if (ev.target===modal && (ev.clientX<r.left || ev.clientX>r.right || ev.clientY<r.top || ev.clientY>r.bottom)) modal.close();
  };
  document.body.append(modal); modal.showModal();
  modal.querySelector('[aria-pressed=true]').focus({preventScroll:true});
}
