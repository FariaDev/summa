// @ts-check
import {loadPdfjs,pdfjsDataUrls} from '../pdf/pdfjs-loader.mjs';
import {rasterizarPagina} from './indice-canvas.mjs';
import {montarIndice} from './indice-livro.mjs';

const janela=/** @type {Window & {montarIndiceLivro?:Function,livrosIndice?:{ler:()=>Promise<Uint8Array>,progresso:(pagina:number,total:number)=>void}}} */ (window);
janela.montarIndiceLivro=async()=>{
 const ponte=janela.livrosIndice;
 if(!ponte)throw Error('livros: indexador sem ponte');
 const pdfjs=await loadPdfjs();
 const data=new Uint8Array(await ponte.ler());
 const loading=pdfjs.getDocument({data,...pdfjsDataUrls(new URL('../../',location.href).href),cMapPacked:true,
  isEvalSupported:false,disableFontFace:true,verbosity:0});
 try{
  const doc=await loading.promise;
  return await montarIndice(doc,{rasterizar:rasterizarPagina,progresso:ponte.progresso});
 }finally{await loading.destroy();}
};
