// QR para la URL pública del ejercicio. Versión 5-L, un solo bloque
// Reed-Solomon, modo byte y máscara 0. Sin imágenes ni peticiones externas.
function product(a,b) {
  let r=0;
  while(b) {
    if (b&1) r^=a;
    a=(a<<1)^(a&128?0x11d:0);
    b>>=1;
  }
  return r;
}
function encode(bytes) {
  const bits=[];
  const add=(v,n)=>{while(n) bits.push((v>>--n)&1);};
  add(4,4);add(bytes.length,8);
  for (const b of bytes) add(b,8);
  add(0,4);
  for (let n=0;bits.length<108*8;n++) add(n%2?17:236,8);
  let poly=[1],pow=1;
  for (let i=0;i<26;i++) {
    const next=poly.concat(0);
    for (let j=0;j<poly.length;j++) next[j+1]^=product(poly[j],pow);
    poly=next;pow=product(pow,2);
  }
  const ecc=new Uint8Array(26);
  for(let i=0;i<864;i+=8) {
    const b=bits.slice(i,i+8).reduce((v,bit)=>v*2+bit,0)^ecc[0];
    ecc.copyWithin(0,1);ecc[25]=0;
    for (let k=0;k<26;k++) ecc[k]^=product(poly[k+1],b);
  }
  for (const v of ecc) add(v,8);
  return bits;
}
export function classQR(url) {
  const bytes=new TextEncoder().encode(url);
  if(bytes.length>106)return null;
  const bits=encode(bytes), n=37, grid=Array.from({length:n},()=>Array(n).fill(null));
  const set=(x,y,dark)=>{if(x>=0&&x<n&&y>=0&&y<n)grid[y][x]=!!dark;};
  for(let i=0;i<n;i++){set(6,i,!(i%2));set(i,6,!(i%2));}
  for (const [x,y,r] of [[3,3,4],[33,3,4],[3,33,4],[30,30,2]]) {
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
