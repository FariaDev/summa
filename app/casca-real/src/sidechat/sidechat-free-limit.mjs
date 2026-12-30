// @ts-check
import {createFreeLimitNote} from '../study/free-limit-notice.mjs';
import {toast} from '../state.mjs';
import {t as uiT} from '../ui-text.mjs';

/* O aviso do limite do grátis na conversa à parte (#144): o MESMO componente do
   tutor (`free-limit-notice.mjs`), com a mesma frase e a mesma ação. Com a chave
   guardada, a ação abre o seletor de modelo desta conversa (`sidechat-model.mjs`). */

/**
 * @param {{state: {id: string}, root: () => HTMLElement|null, openModel: () => boolean}} deps
 * @returns {{hide: () => void, paint: () => Promise<void>, repaint: () => void}}
 * @example const freeLimit = createSidechatFreeLimit({state, root: () => document.querySelector('#sidechat'), openModel: () => model.open()});
 */
export function createSidechatFreeLimit({state,root,openModel}){
 let run=0;
 const note=createFreeLimitNote({
  id:'sidechat-free-limit-note',
  doc:()=>root()?.ownerDocument||document,
  mount:el=>{
   const host=root();
   const activity=host?.querySelector('#sidechat-activity');
   if(activity?.parentNode)activity.after(el);
   else host?.querySelector('#sidechat-composer')?.before(el);
   if(!el.parentNode)host?.append(el);
  },
  pickModel:()=>{if(!openModel())toast(uiT('sidechat.err.unknown'));},
  hideOnPick:false
 });

 function hide(){
  run++;
  note.hide();
 }

 async function paint(){
  const current=++run;
  const session=state.id;
  let saved=false;
  try{saved=!!(await window.desk.opencodeStatus())?.saved;}catch{/* sem conta legível: vale como sem chave */}
  if(current!==run||state.id!==session)return;
  note.show({saved});
 }

 return {hide,paint,repaint:()=>note.repaint()};
}
