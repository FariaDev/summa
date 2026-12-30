// @ts-check
import {$,toast} from './state.mjs';
import {t,LANGUAGE_EVENT} from './ui-text.mjs';

let busy=false;
/* Com a faixa em "Atualizada." a troca para o instalador não diz nada: a
   versão empacotada oferecida é a mesma que já está no ar. Quem decide é o
   resultado da checagem (`about-update.mjs`), não este painel. */
let suppressed=false;

/**
 * Esconde (ou libera de novo) a oferta de troca enquanto a Mesa está atualizada.
 * @param {boolean} value
 * @example setInstallerSwitchSuppressed(true);
 */
export function setInstallerSwitchSuppressed(value){
 suppressed=!!value;
 const row=$('#about-installer-switch');
 if(suppressed&&row)row.hidden=true;
}

/**
 * Oferece a troca só quando o host reconhece um formato nativo compatível (#187).
 * @returns {Promise<void>}
 * @example await refreshInstallerSwitch();
 */
export async function refreshInstallerSwitch(){
 const row=$('#about-installer-switch');
 if(!row||busy)return;
 row.hidden=true;
 if(suppressed)return;
 try{
  const target=await window.desk.updateSwitchTarget();
  if(!['exe','dmg','appimage'].includes(target||''))return;
  const button=document.createElement('button');
  button.type='button';
  button.id='installer-switch';
  button.textContent=t(`update.switch.${target}`);
  button.addEventListener('click',async()=>{
   if(busy)return;
   busy=true;
   button.disabled=true;
   button.textContent=t('update.switch.busy');
   try{await window.desk.updateSwitch();}
   catch(error){toast(error.message);}
   finally{busy=false;button.disabled=false;button.textContent=t(`update.switch.${target}`);}
  });
  row.replaceChildren(button);
  row.hidden=false;
 }catch{/* Sem IPC disponível não se oferece uma instalação que não pode começar. */}
}
/**
 * Na primeira abertura do app instalado depois da troca, avisa uma vez que o
 * atalho antigo pode sair e que ele agora traz para cá (#196).
 * Durante a primeira abertura (setup) não pergunta ao host: o aviso cobria o
 * botão principal e não diz nada a quem nem configurou a Summa. Sem perguntar,
 * o aviso não é gasto e aparece na abertura seguinte.
 * @param {{firstRun?: boolean}} [options]
 * @returns {Promise<void>}
 * @example await showSwitchNote({firstRun: isFirstRun()});
 */
export async function showSwitchNote({firstRun = false} = {}){
 if(firstRun)return;
 try{if((await window.desk.updateResult())?.switchNote)toast(t('update.switch.note'));}
 catch{/* Sem IPC não há aviso; a partida segue. */}
}
window.addEventListener(LANGUAGE_EVENT,()=>{if($('#settings-sec-sobre')?.hidden===false)refreshInstallerSwitch();});
