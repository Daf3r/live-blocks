// Datos públicos de la actividad. Nunca se transmiten texto libre, trazos, txid ni direcciones.
// 0: decisiones de la simulación, 1: pregunta y variante, 2: altura, tamaños y tarifas en centésimas.
export const joinCode=/^[0-9a-f]{32}$/;
export function optionCount(a){
  if(!Array.isArray(a)||!a.every(n=>Number.isSafeInteger(n)&&n>=0))return 0;
  const [kind,...v]=a;
  if(kind===0&&v.length<=8&&v.every((x,i)=>x<(i<6?3:2)))return v.length<6?3:v.length===6?2:0;
  if(kind===1&&v.length===2&&v[0]<8&&v[1]<65536)return 3;
  if(kind===2&&v.length===5&&v[0]>0&&v[0]<1e8&&v.slice(1).every((x,i)=>x<=(i%2?1e12:1e6)))return 4;
  return 0;
}
export function validActivity(a){
  return !!optionCount(a)||(Array.isArray(a)&&a.length===9&&a[0]===0&&optionCount(a.slice(0,7))===2&&
    [0,1].includes(a[7])&&[0,1].includes(a[8]));
}
