// @ts-check
import {icon} from '../icons.mjs';
import {t,LANGUAGE_EVENT} from './ui-text.mjs';

/* A calculadora, no menu + da caixa de mensagem. Aberta, ela fica por
   cima da caixa até a pessoa fechar (botão, × ou Esc); fechada, some. Aberta ou
   fechada é o mesmo `calculatorCollapsed` da 1.5.3. */

const button=()=>/** @type {HTMLButtonElement|null} */ (document.getElementById('calc-open'));
let shown=false;

function paint(){
 const node=button();
 if(!node)return;
 const label=t(shown?'calc.floatHide':'calc.title');
 node.setAttribute('aria-label',label);
 node.innerHTML=`${icon('calculator')} <span>${label}</span>`;
 node.setAttribute('aria-expanded',String(shown));
}

/**
 * Espelha no botão se a calculadora existe (Configurações) e se está aberta.
 * @param {boolean} visible @param {boolean} open @returns {void}
 * @example syncCalcButton(true,false)
 */
export function syncCalcButton(visible,open){
 shown=visible&&open;
 const node=button();
 if(node)node.hidden=!visible;
 paint();
}

/**
 * Liga o botão e o Esc do painel.
 * @param {{toggle: () => void, isOpen: () => boolean}} deps @returns {void}
 * @example initCalcFloat({toggle,isOpen})
 */
export function initCalcFloat({toggle,isOpen}){
 const node=button();
 /* `state.mjs` remonta a calculadora quando a configuração muda: liga uma vez só. */
 if(!node||node.dataset.ready)return;
 node.dataset.ready='1';
 node.addEventListener('click',toggle);
 document.getElementById('calculator')?.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!isOpen())return;
  event.preventDefault();
  event.stopPropagation();
  toggle();
  document.getElementById('attach')?.focus();
 });
 window.addEventListener(LANGUAGE_EVENT,paint);
 paint();
}
