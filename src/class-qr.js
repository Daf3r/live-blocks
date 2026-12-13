// Modo byte, nivel L, máscara 0. V5 usa un bloque de 108 datos y 26 de paridad.
// V6 permite compartir enlaces largos (p. ej., un dominio de ensayo) con dos
// bloques iguales de 68 + 18. No se acortan enlaces ni se envían a otro servidor.
function product(a,b) {
  let r=0;
  while(b) {
    if (b&1) r^=a;
    a=(a<<1)^(a&128?0x11d:0);
    b>>=1;
  }
  return r;
}
function parity(data,size) {
  let poly=[1],pow=1;
  for (let i=0;i<size;i++) {
    const next=poly.concat(0);
    for (let j=0;j<poly.length;j++) next[j+1]^=product(poly[j],pow);
    poly=next;pow=product(pow,2);
  }
  const ecc=new Uint8Array(size);
  for (const value of data) {
    const b=value^ecc[0];
    ecc.copyWithin(0,1);ecc[size-1]=0;
    for (let k=0;k<size;k++) ecc[k]^=product(poly[k+1],b);
  }
  return ecc;
}
function encode(bytes,long) {
  const data=new Uint8Array(long?136:108);
  // Indicador de modo (4 bits), longitud (8), mensaje, terminador (4) y relleno.
  data[0]=0x40|(bytes.length>>4);
  data[1]=bytes.length<<4;
  bytes.forEach((b,i)=>{data[i+1]|=b>>4;data[i+2]=b<<4;});
  for(let i=bytes.length+2;i<data.length;i++)data[i]=(i-bytes.length)%2?17:236;
  const blocks=long?[data.subarray(0,68),data.subarray(68)]:[data];
  const bits=[];
  // Primero los datos intercalados, después la paridad de cada bloque, también intercalada.
  for(const group of [blocks,blocks.map(b=>parity(b,long?18:26))]){
    for(let i=0;i<group[0].length;i++)for(const b of group){
      for(let j=7;j>=0;j--)bits.push((b[i]>>j)&1);
    }
  }
  return bits;
}
export function classQR(url) {
  const bytes=new TextEncoder().encode(url);
  if(bytes.length>134)return null;
  const long=bytes.length>106, bits=encode(bytes,long), n=long?41:37, grid=Array.from({length:n},()=>Array(n).fill(null));
  const set=(x,y,dark)=>{if(x>=0&&x<n&&y>=0&&y<n)grid[y][x]=!!dark;};
  for(let i=0;i<n;i++){set(6,i,!(i%2));set(i,6,!(i%2));}
  for (const [x,y,r] of [[3,3,4],[n-4,3,4],[3,n-4,4],[n-7,n-7,2]]) {
    for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++){
      const d=Math.max(Math.abs(a),Math.abs(b));
      set(x+a,y+b,r===4?d!==2&&d!==4:d!==1);
    }
  }
  const format=i=>(0x77c4>>i)&1;
  for(let i=0;i<15;i++){
    const d=format(i);
    if(i<8){set(n-i-1,8,d);set(8,i<6?i:i+1,d);}
    else{set(8,n-15+i,d);set(i===8?7:14-i,8,d);}
  }
  set(8,n-8,true);
  let k=0,up=true;
  for(let right=n-1;right>0;right-=2){
    if(right===6)right--;
    for (let r=0;r<n;r++) {
      const y=up?n-1-r:r;
      for(let x=right;x>=right-1;x--)if(grid[y][x]===null)set(x,y,(bits[k++]||0)^((x+y)%2===0));
    }
    up=!up;
  }
  return grid;
}
