// @ts-check
import {S,save,reapplyDeskFlags,toast} from './state.mjs';
import {getCalculatorCollapsed,setCalculatorCollapsed} from './calc.mjs';
import {t} from './ui-text.mjs';
import {platformKeyText} from './platform-key-text.mjs';

/* A calculadora pela paleta (pedido do Lucas, rodada 4): recolher e expandir
   sem mirar no chevron, e esconder de vez (ou trazer de volta) sem abrir as
   Configurações. Esconder grava a mesma flag `desk.calculator` do "Recursos
   da mesa", por um canal leve que não para o tutor. */

/**
 * Mostra ou esconde a calculadora e grava a escolha.
 * @param {boolean} visible
 * @returns {Promise<void>}
 * @example await setCalculatorVisible(false)
 */
export async function setCalculatorVisible(visible){
 await window.desk.setCalculatorVisible(visible);
 S.appConfig={...S.appConfig,desk:{...S.appConfig.desk,calculator:visible}};
 reapplyDeskFlags();
}

/**
 * Os comandos da calculadora para a paleta.
 * @param {(id: string, label: string, icon: string, extra?: Record<string, any>) => void} command
 * @returns {void}
 * @example calculatorCommands(command)
 */
export function calculatorCommands(command){
 const visible=S.appConfig.desk?.calculator!==false;
 const search=t('palette.calc.search');
 if(visible){
  const collapsed=getCalculatorCollapsed();
  command('calc-toggle',t(collapsed?'palette.calc.expand':'palette.calc.collapse'),'calculator',{search,run:()=>{
   setCalculatorCollapsed(!collapsed);
   save(true);
   if(collapsed)/** @type {HTMLInputElement|null} */ (document.getElementById('expression'))?.focus();
  }});
 }
 command('calc-visibility',t(visible?'palette.calc.hide':'palette.calc.show'),'calculator',{search,run:async()=>{
  try{
   await setCalculatorVisible(!visible);
   toast(visible?platformKeyText(t('calc.hidden')):t('calc.shown'));
  }catch(error){toast(/** @type {Error} */ (error).message);}
 }});
}
