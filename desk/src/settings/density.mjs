// @ts-check
import {$} from '../state.mjs';
import {build,preserveFocus,renderChildren} from '../view-host.mjs';
import {effortKeyTarget} from '../effort-strip.mjs';
import aux from '../generated/auxview.core.js';
import {LANGUAGE_EVENT} from '../ui-text.mjs';

/* Densidade: aperta o espaçamento do chat e da lateral (CSS em body.dense).
   Não mexe no tamanho da fonte. O controle entra na seção "Aparência e
   avisos" das Configurações (fallback: antes do rodapé do diálogo).

   A árvore do controle vem do `core/auxview.bend` (`auxview.core.js`) e é
   aplicada pelo `view-host.mjs`: o núcleo decide o modo canonizado, a faixa
   `radiogroup` com o modo corrente marcado e a linha inteira. O clique vem
   da tabela de handlers (`on:click` → `SetDensity`); as setas são as do
   `effort-strip` (#625), delegadas na linha, que sobrevive às repinturas.
   Aqui ficam os fatos do host: localStorage, a classe do `body`, o observer. */

const KEY='mesa.density';
const MODES=['padrao','compacta'];

let built=false;
let observer=null;

const HANDLERS={SetDensity:onDensity};

function read(){
 try{return aux.densityValue(localStorage.getItem(KEY)||'');}catch{return 'padrao';}
}

function apply(mode){
 document.body.classList.toggle('dense',aux.densityDense(mode));
}

/* Grava a escolha e re-desenha (a marca do modo corrente volta do núcleo). */
function choose(mode){
 try{localStorage.setItem(KEY,mode);}catch{}
 apply(mode);
 sync();
}

/** @param {Event} event */
function onDensity(event){
 const button=/** @type {HTMLButtonElement | null} */ (/** @type {HTMLElement} */ (event.currentTarget).closest?.('[data-level]'));
 const mode=button?.dataset.level;
 if(mode)choose(mode);
}

/* Setas, Home e End como no `effort-strip`: andam com volta e já escolhem. */
/** @param {HTMLElement} row */
function wireKeys(row){
 if(row.dataset.wiredKeys)return;
 row.dataset.wiredKeys='true';
 row.addEventListener('keydown',event=>{
  const target=effortKeyTarget(event.key,MODES.length,MODES.indexOf(read()));
  if(target<0)return;
  event.preventDefault();
  choose(MODES[target]);
  /** @type {HTMLElement | null} */ (row.querySelector(`[data-level="${MODES[target]}"]`))?.focus();
 });
}

/* O conteúdo da linha do index.html (rótulo + faixa) é trocado inteiro pela
   árvore do Bend. */
function sync(){
 const strip=$('#density-mode');
 const row=/** @type {HTMLElement | null} */ (strip?.closest('.set-row')||$('#density-row'));
 if(!row)return;
 const mode=read();
 /* Os botões não têm id: o foco se devolve pelo nível, como o `selected`
    devolvia o do select. Quem andou de seta foca o destino logo depois. */
 const active=/** @type {HTMLElement | null} */ (document.activeElement);
 const activeLevel=active && row.contains(active) ? active.dataset?.level : null;
 preserveFocus(row,()=>renderChildren(row,aux.densityFields(mode),HANDLERS));
 if(activeLevel)/** @type {HTMLElement | null} */ (row.querySelector(`[data-level="${activeLevel}"]`))?.focus();
 wireKeys(row);
}

/* Caminho sem markup (como no build antigo): a linha inteira vem do núcleo
   e entra na seção de avisos; sem seção, antes das ações do diálogo. */
function buildControl(){
 const form=$('#settings-form');
 if(!form)return;
 const row=build(aux.densityControl(read()),HANDLERS);
 const box=form.querySelector('.set-sec[data-sec="avisos"]')||form.querySelector('.set-sec');
 if(box)box.append(row);
 else{
  const menu=form.querySelector('menu, .dialog-actions');
  if(menu)menu.before(row);
  else form.append(row);
 }
 sync();
 if(!$('#density-mode')&&!observer){
  observer=new MutationObserver(()=>{
   if($('#density-mode')&&observer){observer.disconnect();observer=null;}
  });
  observer.observe(form,{childList:true,subtree:true});
 }
}

export function init(){
 if(built)return;
 built=true;
 window.addEventListener(LANGUAGE_EVENT,sync);
 apply(read());
 if(!$('#density-mode'))buildControl();
 else sync();
 const dialog=$('#settings-dialog');
 if(dialog){
  dialog.addEventListener('close',sync);
  dialog.addEventListener('toggle',()=>{if(dialog.open)sync();});
 }
}

/* A ação "Modo compacto" da busca de comandos (e o ⌘⇧D) alterna o MESMO modo
   da faixa das Configurações: grava a escolha, aperta o `body` e o `sync`
   devolve a marca do diálogo. O host do menu só troca ícone/`aria-pressed`
   do item vivo depois (recriar os filhos no meio do clique desanexaria o alvo). */
export function compactMode(){
 return read()==='compacta';
}

export function toggleDensity(){
 choose(compactMode()?'padrao':'compacta');
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
else init();
