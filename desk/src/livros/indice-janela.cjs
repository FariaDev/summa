// @ts-check
'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');

/**
 * Executa pdf.js e rasterização em uma janela oculta e isolada.
 * @param {{BrowserWindow:typeof import('electron').BrowserWindow,ipcMain:import('electron').IpcMain}} deps
 * @example const indexar=criarIndexador({BrowserWindow,ipcMain});
 */
function criarIndexador({BrowserWindow,ipcMain}) {
 /** @type {{janela:import('electron').BrowserWindow,arquivo:string,progresso:Function}|null} */
 let ativo=null;
 ipcMain.handle('livros-indice-ler',event=>{
  if(!ativo||ativo.janela.webContents!==event.sender)throw Error('livros: janela não autorizada');
  return fs.readFile(ativo.arquivo);
 });
 ipcMain.on('livros-indice-progresso',(event,pagina,total)=>{
  if(ativo&&ativo.janela.webContents===event.sender&&Number.isInteger(pagina)&&Number.isInteger(total))ativo.progresso(pagina,total);
 });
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
