/* Roda o indexador dos Livros (`montarIndice`) no Node, com o pdf.js de verdade e
   uma rasterização em branco: o que interessa aqui é o texto (linhas, títulos,
   seções), não a tinta das figuras. */
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {montarIndice} from '../../src/livros/indice-livro.mjs';

const require=createRequire(import.meta.url);

/**
 * @param {Uint8Array|Buffer} bytes PDF
 * @example const {indice}=await indexarNoNode(gerarArtigoDuasColunas());
 */
export async function indexarNoNode(bytes) {
 const pdfjs=await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
 const loading=pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,verbosity:0,useSystemFonts:false,
  standardFontDataUrl:pathToFileURL(require.resolve('pdfjs-dist/package.json').replace('package.json','standard_fonts/')).href});
 try{
  const doc=await loading.promise;
  const rasterizar=async(page)=>{
   const {width,height}=page.getViewport({scale:54/72});
   const w=Math.ceil(width),h=Math.ceil(height);
   return {imagem:{width:w,height:h,data:new Uint8ClampedArray(w*h*4).fill(255)},capa:null};
  };
  return await montarIndice(doc,{rasterizar});
 }finally{await loading.destroy();}
}
