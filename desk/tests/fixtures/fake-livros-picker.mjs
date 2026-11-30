/** Substitui só a seleção nativa: cópia, hash, pdf.js e IPC continuam reais. */
export function escolherLivros(app,arquivos) {
 return app.evaluate(({dialog},arquivos)=>{
  dialog.showOpenDialog=async()=>{
   const arquivo=arquivos.shift();
   return {canceled:!arquivo,filePaths:arquivo?[arquivo]:[]};
  };
 },arquivos);
}
