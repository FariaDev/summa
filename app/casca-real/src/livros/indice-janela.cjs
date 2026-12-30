// @ts-check
'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');

/**
 * Executa pdf.js e rasterização em uma janela oculta e isolada.
 * @param {{BrowserWindow:typeof import('electron').BrowserWindow,registrar:import('../../types/host-deps').IpcRegistrar}} deps
 * @example const indexar=criarIndexador({BrowserWindow,registrar});
 */
function criarIndexador({BrowserWindow,registrar}) {
 /** @type {{janela:import('electron').BrowserWindow,arquivo:string,progresso:Function}|null} */
 let ativo=null;
 const fromIndexWindow=event=>!!ativo&&ativo.janela.webContents===event.sender&&event.senderFrame===ativo.janela.webContents.mainFrame;
 registrar.handle('livros-indice-ler',event=>{
  const atual=ativo;
  if(!atual||atual.janela.webContents!==event.sender||event.senderFrame!==atual.janela.webContents.mainFrame)throw Error('livros: janela não autorizada');
  return fs.readFile(atual.arquivo);
 },{allowSender:fromIndexWindow});
 registrar.on('livros-indice-progresso',(event,pagina,total)=>{
  const atual=ativo;
  if(atual&&atual.janela.webContents===event.sender&&event.senderFrame===atual.janela.webContents.mainFrame&&Number.isInteger(pagina)&&Number.isInteger(total))atual.progresso(pagina,total);
 },{allowSender:fromIndexWindow});
 return async (arquivo,progresso)=>{
  if(ativo)throw Error('livros: indexação já em andamento');
  const janela=new BrowserWindow({show:false,skipTaskbar:true,focusable:false,
   webPreferences:{preload:path.join(__dirname,'indice-preload.cjs'),contextIsolation:true,nodeIntegration:false,
    sandbox:true,backgroundThrottling:false}});
  janela.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  janela.webContents.on('will-navigate',event=>event.preventDefault());
  ativo={janela,arquivo,progresso};
  try{
   await janela.loadFile(path.join(__dirname,'indice-render.html'));
   const resultado=await janela.webContents.executeJavaScript(`
    Promise.resolve().then(()=>window.montarIndiceLivro())
     .catch(error=>({erro:String(error?.message||error)}))
   `);
   if(resultado.erro)throw Error(resultado.erro);
   return resultado;
  }finally{
   ativo=null;
   if(!janela.isDestroyed())janela.destroy();
  }
 };
}
module.exports={criarIndexador};
