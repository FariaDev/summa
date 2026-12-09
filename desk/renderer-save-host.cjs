// @ts-check
'use strict';

/**
 * Espera o renderer confirmar a gravação antes de fechar, com teto para páginas travadas.
 * @param {{win: any, registrar: import('./types/host-deps').IpcRegistrar, quitting: () => boolean, quit: () => void, timeout?: number}} deps
 * @example registerRendererSaveHost({win,registrar,quitting:()=>quitting,quit:()=>app.quit()});
 */
function registerRendererSaveHost({win,registrar,quitting,quit,timeout=1500}){
 let waiting=false,ready=false,timer;
 /** @type {((event:any,...args:any[])=>unknown)|null} */
 let wrappedAcknowledge=null;
 const finish=(expired=false)=>{
  if(!waiting)return;
  waiting=false;ready=true;clearTimeout(timer);
  if(wrappedAcknowledge)registrar.removeListener('renderer-save-flushed',wrappedAcknowledge);
  if(win.isDestroyed())return;
  if(expired){win.destroy();if(quitting())quit();}
  else if(quitting())quit();
  else win.close();
 };
 const acknowledge=event=>{
  if(event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame)finish();
 };
 win.on('close',event=>{
  if(ready)return;
  event.preventDefault();
  if(waiting)return;
  waiting=true;
  wrappedAcknowledge=registrar.on('renderer-save-flushed',acknowledge,{allowSender:event=>event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame});
  timer=setTimeout(()=>finish(true),timeout);
  if(win.webContents.isDestroyed()||win.webContents.isCrashed())finish(true);
  else win.webContents.send('renderer-save-flush');
 });
 win.on('closed',()=>{
  clearTimeout(timer);waiting=false;
  if(wrappedAcknowledge)registrar.removeListener('renderer-save-flushed',wrappedAcknowledge);
 });
}

module.exports={registerRendererSaveHost};
