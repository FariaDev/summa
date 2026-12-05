// @ts-check
'use strict';

/* Atalho global do Conferir (pedido do Lucas em 2026-12-04, depois da rodada
   carbon-r3): ⌘⇧C / Ctrl+Shift+C funcionando com o Xournal++ em foco, para
   mandar a página ao tutor sem trocar de janela antes. Desligado por padrão:
   um atalho global toma a combinação de todos os outros programas (copiar no
   terminal do Linux e do Windows, inspetor do Chrome), então só vale quando a
   pessoa liga nos Ajustes. A escolha fica no estado de interface
   (`desk.json`, `conferirGlobal`), como o programa do Conferir, e vale na hora.
   Em teste, main.cjs passa um registro de mentira: o CI não toma atalhos
   da máquina.

   Canais:
   - `conferir-global-get` → {enabled, registered, accelerator}
   - `conferir-global-set` → mesmo formato; `registered:false` com
                             `enabled:true` quer dizer que outro programa já
                             tem o atalho. */

const ACCELERATOR = 'CommandOrControl+Shift+C';

/**
 * Liga e desliga o atalho global do Conferir.
 * @param {{
 *   globalShortcut: {register:(accelerator:string, callback:()=>void)=>boolean, unregister:(accelerator:string)=>void},
 *   onTrigger: () => void,
 *   accelerator?: string,
 * }} deps
 * @returns {{apply:(enabled:boolean)=>{enabled:boolean, registered:boolean, accelerator:string}, dispose:()=>void}}
 * @example
 *   const shortcut = createConferirGlobalShortcut({globalShortcut, onTrigger: () => win.webContents.send('menu-check')});
 *   shortcut.apply(true); // {enabled: true, registered: true, accelerator: 'CommandOrControl+Shift+C'}
 */
function createConferirGlobalShortcut({globalShortcut, onTrigger, accelerator = ACCELERATOR}) {
  let registered = false;
  const release = () => {
    if (!registered) return;
    globalShortcut.unregister(accelerator);
    registered = false;
  };
  function apply(enabled) {
    if (!enabled) {
      release();
      return {enabled: false, registered: false, accelerator};
    }
    if (!registered) {
      /* `register` devolve false (ou lança, em algumas versões) quando outro
         programa já tem a combinação: a chave fica ligada e a janela avisa. */
      try { registered = globalShortcut.register(accelerator, () => onTrigger()) === true; }
      catch { registered = false; }
    }
    return {enabled: true, registered, accelerator};
  }
  return {apply, dispose: release};
}

/**
 * Canais `conferir-global-get` e `conferir-global-set` sobre o estado salvo.
 * @param {{
 *   ipcMain: {handle:(channel:string, listener:(event:unknown, value?:unknown)=>unknown)=>void},
 *   shortcut: {apply:(enabled:boolean)=>{enabled:boolean, registered:boolean, accelerator:string}},
 *   saved: () => boolean,
 *   save: (enabled:boolean) => void,
 * }} deps
 * @returns {{start:()=>{enabled:boolean, registered:boolean, accelerator:string}}}
 */
function registerConferirGlobalHost({ipcMain, shortcut, saved, save}) {
  let current = {enabled: false, registered: false, accelerator: ACCELERATOR};
  ipcMain.handle('conferir-global-get', () => current);
  ipcMain.handle('conferir-global-set', (_event, value) => {
    if (typeof value !== 'boolean') throw new Error(`conferir-global-set: esperava true ou false, recebi ${JSON.stringify(value)}`);
    save(value);
    current = shortcut.apply(value);
    return current;
  });
  return {start: () => (current = shortcut.apply(saved() === true))};
}

module.exports = {ACCELERATOR, createConferirGlobalShortcut, registerConferirGlobalHost};
