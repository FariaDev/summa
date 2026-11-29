import {loadPdfjs,pdfjsDataUrls} from '../src/pdf/pdfjs-loader.mjs';
import {rasterizarPagina} from './indice-canvas.mjs';
import {montarIndice} from './indice-livro.mjs';

window.montarIndiceLivro=async()=>{
 const pdfjs=await loadPdfjs();
 const data=new Uint8Array(await window.livrosIndice.ler());
 const loading=pdfjs.getDocument({data,...pdfjsDataUrls(new URL('../',location.href).href),cMapPacked:true,
  isEvalSupported:false,disableFontFace:true,verbosity:0});
 try{
  const doc=await loading.promise;
  return await montarIndice(doc,{rasterizar:rasterizarPagina,progresso:window.livrosIndice.progresso});
 }finally{await loading.destroy();}
};
