/**
 * Rasteriza a página com pdf.js, num canvas do Chromium (sem binários externos).
 * @param {object} page página do pdf.js
 * @param {number} escala
 * @param {boolean} primeira
 * @param {()=>HTMLCanvasElement} [criarCanvas]
 * @example const {imagem,capa}=await rasterizarPagina(page,0.75,true);
 */
export async function rasterizarPagina(page,escala,primeira,criarCanvas=()=>document.createElement('canvas')) {
 const viewport=page.getViewport({scale:escala}),canvas=criarCanvas();
 canvas.width=Math.ceil(viewport.width);
 canvas.height=Math.ceil(viewport.height);
 const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
 try{
  await page.render({canvasContext:ctx,viewport,background:'#ffffff'}).promise;
  const imagem=ctx.getImageData(0,0,canvas.width,canvas.height);
  const capa=primeira?canvas.toDataURL('image/png').split(',')[1]:null;
  return {imagem,capa};
 }finally{canvas.width=canvas.height=0;}
}
