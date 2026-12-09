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
   - `conferir-global-get` e `conferir-global-set` → ConferirGlobalStatus */

const ACCELERATOR = 'CommandOrControl+Shift+C';

/** @typedef {{enabled:boolean, registered:boolean, captureAvailable:boolean, accelerator:string}} ConferirGlobalStatus */

/**
 * Liga e desliga o atalho global do Conferir.
 * @param {{
 *   globalShortcut: {register:(accelerator:string, callback:()=>void)=>boolean, unregister:(accelerator:string)=>void},
 *   captureAvailable: () => boolean,
 *   onTrigger: () => void,
 *   accelerator?: string,
 * }} deps
 * @returns {{apply:(enabled:boolean)=>ConferirGlobalStatus, dispose:()=>void}}
 * @example
 *   const shortcut = createConferirGlobalShortcut({globalShortcut, captureAvailable, onTrigger: () => win.webContents.send('menu-check')});
 *   shortcut.apply(true);
 */
function createConferirGlobalShortcut({globalShortcut, captureAvailable, onTrigger, accelerator = ACCELERATOR}) {
  let registered = false;
  const release = () => {
    if (!registered) return;
    globalShortcut.unregister(accelerator);
    registered = false;
  };
  function apply(enabled) {
    const available = captureAvailable();
    if (!enabled || !available) {
      release();
    } else if (!registered) {
      /* `register` devolve false (ou lança, em algumas versões) quando outro
         programa já tem a combinação: a chave fica ligada e a janela avisa. */
      try { registered = globalShortcut.register(accelerator, () => { if (registered && captureAvailable()) onTrigger(); }) === true; }
      catch { registered = false; }
    }
    return {enabled, registered, captureAvailable: available, accelerator};
  }
  return {apply, dispose: release};
}

/**
 * Canais `conferir-global-get` e `conferir-global-set` sobre o estado salvo.
 * @param {{
 *   registrar: {handle:(channel:string, listener:(event:unknown, value?:unknown)=>unknown)=>void},
 *   shortcut: {apply:(enabled:boolean)=>ConferirGlobalStatus},
 *   saved: () => boolean,
 *   save: (enabled:boolean) => void,
 * }} deps
 * @returns {{start:()=>ConferirGlobalStatus}}
 */
function registerConferirGlobalHost({registrar, shortcut, saved, save}) {
  let current = {enabled: false, registered: false, captureAvailable: false, accelerator: ACCELERATOR};
  registrar.handle('conferir-global-get', () => current);
  registrar.handle('conferir-global-set', (_event, value) => {
    if (typeof value !== 'boolean') throw new Error(`conferir-global-set: esperava true ou false, recebi ${JSON.stringify(value)}`);
    save(value);
    current = shortcut.apply(value);
    return current;
  });
  return {start: () => (current = shortcut.apply(saved() === true))};
}

module.exports = {ACCELERATOR, createConferirGlobalShortcut, registerConferirGlobalHost};
