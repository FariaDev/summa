// @ts-check

/**
 * Recorta as caixas do passo separadamente, sem carregar o papel entre elas.
 * @param {HTMLCanvasElement} canvas @param {number[][]} caixas @param {number} escala
 * @example recorteDoPasso(canvas,[[10,10,50,20]],1.5);
 */
export function recorteDoPasso(canvas,caixas,escala){
 const partes=caixas.map(([x,y,w,h])=>{
  const esq=Math.max(0,Math.floor(x*escala)),topo=Math.max(0,Math.floor(y*escala));
  const largura=Math.min(canvas.width,Math.ceil((x+w)*escala))-esq,altura=Math.min(canvas.height,Math.ceil((y+h)*escala))-topo;
  return {esq,topo,largura,altura};
 }).filter(p=>p.largura>0&&p.altura>0);
 if(!partes.length)return '';
 const largura=Math.max(...partes.map(p=>p.largura)),altura=partes.reduce((total,p)=>total+p.altura+4,0);
 const fator=Math.min(1,1600/Math.max(altura,largura));
 const imagem=document.createElement('canvas');
 imagem.width=Math.ceil(largura*fator);imagem.height=Math.ceil(altura*fator);
 const ctx=imagem.getContext('2d');
 if(!ctx)return '';
 ctx.fillStyle='#fff';ctx.fillRect(0,0,imagem.width,imagem.height);
 let destino=0;
 for(const p of partes){
  ctx.drawImage(canvas,p.esq,p.topo,p.largura,p.altura,0,destino*fator,p.largura*fator,p.altura*fator);
  destino+=p.altura+4;
 }
 return imagem.toDataURL('image/png');
}
