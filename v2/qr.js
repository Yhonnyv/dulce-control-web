// Generador QR ISO/IEC 18004 (Modo Byte, Corrección M, Versiones 1 a 9, sin dependencias).
const VERSIONS=[
 null,
 {size:21,dc:16,ec:10,blocks:[[1,16]],align:[]},
 {size:25,dc:28,ec:16,blocks:[[1,28]],align:[6,18]},
 {size:29,dc:44,ec:26,blocks:[[1,44]],align:[6,22]},
 {size:33,dc:64,ec:18,blocks:[[2,32]],align:[6,26]},
 {size:37,dc:86,ec:24,blocks:[[2,43]],align:[6,30]},
 {size:41,dc:108,ec:16,blocks:[[4,27]],align:[6,34]},
 {size:45,dc:124,ec:18,blocks:[[4,31]],align:[6,22,38],vbits:0x07C94},
 {size:49,dc:154,ec:22,blocks:[[2,38],[2,39]],align:[6,24,42],vbits:0x085BC},
 {size:53,dc:182,ec:22,blocks:[[3,36],[2,37]],align:[6,26,46],vbits:0x09A99}
];

const EXP=new Uint8Array(512),LOG=new Uint8Array(256);
for(let x=1,i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&256)x^=0x11d}
for(let i=255;i<512;i++)EXP[i]=EXP[i-255];
const gfMul=(a,b)=>a&&b?EXP[LOG[a]+LOG[b]]:0;

function rsGen(deg){
 let poly=[1];
 for(let i=0;i<deg;i++){
  const next=new Array(poly.length+1).fill(0);
  const f=EXP[i];
  for(let j=0;j<poly.length;j++){next[j]^=poly[j];next[j+1]^=gfMul(poly[j],f)}
  poly=next;
 }
 return poly;
}

function rsRemainder(data,ecLen){
 const gen=rsGen(ecLen),res=new Array(ecLen).fill(0);
 for(const b of data){
  const factor=b^res.shift();
  res.push(0);
  if(factor)for(let i=0;i<ecLen;i++)res[i]^=gfMul(gen[i+1],factor);
 }
 return res;
}

export function formatBitsM(mask){
 let d=mask&7;
 let rem=d<<10;
 for(let i=4;i>=0;i--)if(rem&(1<<(i+10)))rem^=0x537<<i;
 return ((d<<10)|rem)^0x5412;
}

const MASKS=[
 (r,c)=>(r+c)%2===0,
 (r)=>r%2===0,
 (_,c)=>c%3===0,
 (r,c)=>(r+c)%3===0,
 (r,c)=>(Math.floor(r/2)+Math.floor(c/3))%2===0,
 (r,c)=>((r*c)%2+(r*c)%3)===0,
 (r,c)=>(((r*c)%2+(r*c)%3)%2)===0,
 (r,c)=>(((r+c)%2+(r*c)%3)%2)===0
];

function buildCodewords(bytes,ver){
 const bits=[];
 const push=(val,len)=>{for(let i=len-1;i>=0;i--)bits.push((val>>i)&1)};
 push(0b0100,4);
 push(bytes.length,8);
 for(const b of bytes)push(b,8);
 const maxBits=ver.dc*8;
 push(0,Math.min(4,maxBits-bits.length));
 while(bits.length%8)bits.push(0);
 const out=[];
 for(let i=0;i<bits.length;i+=8){
  let v=0;for(let j=0;j<8;j++)v=(v<<1)|bits[i+j];
  out.push(v);
 }
 const pad=[0xec,0x11];
 for(let p=0;out.length<ver.dc;p^=1)out.push(pad[p]);

 const dBlocks=[],eBlocks=[];
 let offset=0;
 for(const [count,len] of ver.blocks){
  for(let i=0;i<count;i++){
   const slice=out.slice(offset,offset+len);
   offset+=len;
   dBlocks.push(slice);
   eBlocks.push(rsRemainder(slice,ver.ec));
  }
 }
 const final=[];
 const maxD=Math.max(...dBlocks.map(b=>b.length));
 for(let i=0;i<maxD;i++)for(const b of dBlocks)if(i<b.length)final.push(b[i]);
 for(let i=0;i<ver.ec;i++)for(const b of eBlocks)final.push(b[i]);
 return final;
}

export function generarMatrizQR(texto){
 const bytes=new TextEncoder().encode(String(texto||''));
 const verIndex=VERSIONS.findIndex((v,i)=>i>0&&bytes.length+2<=v.dc);
 if(verIndex<1)throw Error('Enlace demasiado largo para el código QR.');
 const ver=VERSIONS[verIndex],n=ver.size;
 const codewords=buildCodewords(bytes,ver);
 const base=Array.from({length:n},()=>new Int8Array(n).fill(-1));
 const fixed=Array.from({length:n},()=>new Uint8Array(n));
 const set=(r,c,v,isFixed=true)=>{if(r>=0&&c>=0&&r<n&&c<n){base[r][c]=v?1:0;if(isFixed)fixed[r][c]=1}};

 function finder(tr,tc){
  for(let r=-1;r<=7;r++)for(let c=-1;c<=7;c++){
   const dark=r>=0&&r<=6&&c>=0&&c<=6&&(r===0||r===6||c===0||c===6||(r>=2&&r<=4&&c>=2&&c<=4));
   set(tr+r,tc+c,dark);
  }
 }
 finder(0,0);finder(0,n-7);finder(n-7,0);
 for(let i=8;i<n-8;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
 set(n-8,8,1);

 for(const r of ver.align)for(const c of ver.align){
  if(fixed[r][c])continue;
  for(let dr=-2;dr<=2;dr++)for(let dc=-2;dc<=2;dc++){
   set(r+dr,c+dc,Math.max(Math.abs(dr),Math.abs(dc))!==1);
  }
 }
 for(let i=0;i<=8;i++){if(i!==6){set(8,i,0);set(i,8,0)}}
 for(let i=0;i<8;i++)set(8,n-1-i,0);
 for(let i=0;i<7;i++)set(n-1-i,8,0);
 set(n-8,8,1);
 if(ver.vbits){
  for(let i=0;i<18;i++){
   const bit=(ver.vbits>>i)&1,a=Math.floor(i/3),b=n-11+(i%3);
   set(a,b,bit);set(b,a,bit);
  }
 }

 let bitIdx=0,up=true;
 const totalBits=codewords.length*8;
 for(let col=n-1;col>0;col-=2){
  if(col===6)col--;
  for(let i=0;i<n;i++){
   const r=up?n-1-i:i;
   for(let dx=0;dx<2;dx++){
    const c=col-dx;
    if(fixed[r][c])continue;
    const v=bitIdx<totalBits?(codewords[bitIdx>>3]>>(7-(bitIdx&7)))&1:0;
    base[r][c]=v;bitIdx++;
   }
  }
  up=!up;
 }

 let best=null,bestScore=Infinity;
 for(let m=0;m<8;m++){
  const g=base.map((row,r)=>row.map((v,c)=>fixed[r][c]?v:v^(MASKS[m](r,c)?1:0)));
  const fmt=formatBitsM(m);
  for(let i=0;i<6;i++)g[8][i]=(fmt>>(14-i))&1;
  g[8][7]=(fmt>>8)&1;g[8][8]=(fmt>>7)&1;g[7][8]=(fmt>>6)&1;
  for(let i=0;i<6;i++)g[5-i][8]=(fmt>>(5-i))&1;
  for(let i=0;i<7;i++)g[n-1-i][8]=(fmt>>(14-i))&1;
  for(let i=0;i<8;i++)g[8][n-8+i]=(fmt>>(7-i))&1;

  let score=0;
  for(let r=0;r<n;r++){
   let runR=1,runC=1;
   for(let c=1;c<n;c++){
    if(g[r][c]===g[r][c-1])runR++;else{if(runR>=5)score+=runR-2;runR=1}
    if(g[c][r]===g[c-1][r])runC++;else{if(runC>=5)score+=runC-2;runC=1}
   }
   if(runR>=5)score+=runR-2;if(runC>=5)score+=runC-2;
  }
  for(let r=0;r<n-1;r++)for(let c=0;c<n-1;c++){
   const s=g[r][c]+g[r][c+1]+g[r+1][c]+g[r+1][c+1];
   if(s===0||s===4)score+=3;
  }
  if(score<bestScore){bestScore=score;best=g}
 }
 return best;
}

export function qrComoSvg(texto,{fg='#2c1e1a',bg='#faf8f5',quiet=4}={}){
 const m=generarMatrizQR(texto),n=m.length,total=n+quiet*2;
 let d='';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++){
  if(m[r][c])d+='M'+(c+quiet)+','+(r+quiet)+'h1v1h-1z';
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+total+' '+total+'" shape-rendering="crispEdges" role="img" aria-label="Código QR del catálogo"><rect width="'+total+'" height="'+total+'" fill="'+bg+'"/><path fill="'+fg+'" d="'+d+'"/></svg>';
}

export function dibujarQrCanvas(canvas,texto,{size=320,fg='#2c1e1a',bg='#faf8f5',quiet=4}={}){
 const m=generarMatrizQR(texto),n=m.length,total=n+quiet*2;
 const scale=Math.max(2,Math.floor(size/total)),dim=total*scale;
 canvas.width=dim;canvas.height=dim;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle=bg;ctx.fillRect(0,0,dim,dim);
 ctx.fillStyle=fg;
 for(let r=0;r<n;r++)for(let c=0;c<n;c++){
  if(m[r][c])ctx.fillRect((c+quiet)*scale,(r+quiet)*scale,scale,scale);
 }
 return dim;
}
