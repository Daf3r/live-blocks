// Los dibujos dependen de los datos del ejercicio, nunca del texto traducido.
export const figures=objects=>typeof objects==='string'?objects.split(' '):objects;
export const figure=(kind,value)=>({kind,value});
export const series=(kind,...values)=>values.map(value=>figure(kind,value));

export function quantity(value,lang){
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g,lang?',':'.');
}
export function amount(value,unit,lang){
  const suffix=unit==='sats'?(value===1?' sat':' sats'):
    unit==='payments'?(lang?(value===1?' payment':' payments'):(value===1?' pago':' pagos')):
    lang?(value===1?' token':' tokens'):(value===1?' ficha':' fichas');
  return quantity(value,lang)+suffix;
}
