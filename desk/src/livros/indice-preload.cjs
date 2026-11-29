// @ts-check
'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('livrosIndice',{
 ler:()=>ipcRenderer.invoke('livros-indice-ler'),
 progresso:(pagina,total)=>ipcRenderer.send('livros-indice-progresso',pagina,total),
});
