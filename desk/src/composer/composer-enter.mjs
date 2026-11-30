// @ts-check

/** @typedef {'type'|'none'|'send'|'steer'|'queue'} ComposerEnterAction */

/**
 * O que o ⏎ do Composer faz. `type` deixa a tecla com o editor (⇧⏎ quebra a
 * linha; o ⏎ que fecha a composição do IME não envia, #56); as outras ações
 * seguram a tecla.
 * @param {{key:string, isComposing?:boolean, shiftKey?:boolean, metaKey?:boolean, ctrlKey?:boolean}} key
 * @param {{busy:boolean, steers:boolean, filled:boolean}} turn tutor respondendo, motor com steer, caixa com texto ou anexo
 * @returns {ComposerEnterAction}
 * @example composerEnterAction({key:'Enter'},{busy:false,steers:true,filled:true}) // 'send'
 */
export function composerEnterAction(key,turn){
 if(key.key!=='Enter'||key.isComposing)return 'type';
 const steer=Boolean(key.metaKey||key.ctrlKey);
 if(key.shiftKey&&!steer)return 'type';
 if(!steer)return turn.busy?'none':'send';
 /* Motor sem steer: ⌘/Ctrl+⏎ com o turno aberto enfileira — a Mesa não promete
    interromper e reenviar onde o transporte não oferece. */
 if(turn.busy&&!turn.steers)return 'queue';
 return turn.filled?'steer':'none';
}
