// @ts-check
const GRADE=8;
export const ESCALA_TINTA=54/72;

function mascaraTexto(width,height,caixas) {
 const fora=new Uint8Array(width*height);
 for(const [x,y,w,h] of caixas){
  const x1=Math.max(0,Math.floor(x*ESCALA_TINTA)-2),x2=Math.min(width,Math.ceil((x+w)*ESCALA_TINTA)+2);
  const y1=Math.max(0,Math.floor(y*ESCALA_TINTA)-2),y2=Math.min(height,Math.ceil((y+h)*ESCALA_TINTA)+2);
  if(x2<=x1)continue;
  for(let row=y1;row<y2;row++) fora.fill(1,row*width+x1,row*width+x2);
 }
 return fora;
}

function medirTinta({width,height,data},colunas,linhas,caixas) {
 const celulas=new Uint8Array(colunas*linhas);
 const fora=mascaraTexto(width,height,caixas);
 for(let y=0;y<height;y++){
  const row=Math.floor(y/GRADE)*colunas;
  for(let x=0;x<width;x++){
   const p=y*width+x,i=p*4;
   if(!fora[p]&&data[i+3]>128&&.299*data[i]+.587*data[i+1]+.114*data[i+2]<220)celulas[row+Math.floor(x/GRADE)]++;
  }
 }
 return celulas;
}

function componente(celulas,colunas,linhas,i) {
 let x1=colunas,y1=linhas,x2=0,y2=0,total=0;
 const fila=[i];
 while(fila.length){
  const j=fila.pop(),x=j%colunas,y=Math.floor(j/colunas);
  if(!celulas[j])continue;
  total+=celulas[j];
  celulas[j]=0;
  x1=Math.min(x1,x); y1=Math.min(y1,y); x2=Math.max(x2,x); y2=Math.max(y2,y);
  for(let dy=-1;dy<=1;dy++){
   for(let dx=-1;dx<=1;dx++){
    if(x+dx>=0&&x+dx<colunas&&y+dy>=0&&y+dy<linhas)fila.push(j+dx+dy*colunas);
   }
  }
 }
 return {x1,y1,x2,y2,total};
}

/**
 * Detecta componentes da tinta em uma grade de 8 px do raster a 54 dpi.
 * @param {{width:number,height:number,data:Uint8ClampedArray}} imagem
 * @param {number[][]} caixasTexto
 * @example const figuras=detectarFiguras(context.getImageData(0,0,w,h),mascaras);
 */
export function detectarFiguras(imagem,caixasTexto) {
 const {width,height}=imagem,colunas=Math.ceil(width/GRADE),linhas=Math.ceil(height/GRADE);
 const celulas=medirTinta(imagem,colunas,linhas,caixasTexto),figuras=[];
 for(let i=0;i<celulas.length;i++){
  if(!celulas[i])continue;
  const {x1,y1,x2,y2,total}=componente(celulas,colunas,linhas,i);
  if(total<12)continue;
  const x=x1*GRADE,y=y1*GRADE;
  const caixa=[x,y,Math.min(width,(x2+1)*GRADE)-x,Math.min(height,(y2+1)*GRADE)-y].map(n=>n/ESCALA_TINTA);
  figuras.push({tipo:'figura',caixa,texto:'',exercicio:null});
 }
 return figuras;
}
