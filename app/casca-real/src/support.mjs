// @ts-check
import {$,S,save,updateContextSummary} from './state.mjs';

/* ---------------------------------------------------------------------------
   O segundo lugar da folha: o PDF aberto ao lado (`tabs.mjs`). "Lado a lado" na
   barra do PDF abre e fecha (`toggleReferencePanel`). A conversa à parte tem aba própria
   (`sidechat/sidechat-tab.mjs`).

   - O painel 2 NÃO é recriado: ele é movido uma vez para dentro do
     `#support-slot` (o `loadCourse` recria os painéis a cada matéria) e depois
     só recebe `hidden` — documento, página, zoom e rolagem sobrevivem.
   - Quem estava aberto vai no estado salvo, em `tabs.beside`.
   - Em janela com menos de 900 px só cabe uma folha: o segundo sai de vista
     sem gravar nada, e volta quando a janela alarga.
   --------------------------------------------------------------------------- */

const KEY='mesa.support';
export const supportState={open:true,ready:false};
let slot=null,body=null;

const janelaEstreita=typeof window!=='undefined'&&window.matchMedia?window.matchMedia('(max-width:899px)'):null;
const estreita=()=>!!janelaEstreita?.matches;
/** Cabem duas folhas? Em janela estreita, não. @returns {boolean} @example roomForTwo() */
export const roomForTwo=()=>!estreita();
janelaEstreita?.addEventListener?.('change',()=>apply());

/** O que a 1.5.3 deixou aberto à direita nesta matéria; `null` quando ela nunca
 * foi mexida. Só a migração das abas lê.
 * @param {string} courseId @returns {{tab: string, open: boolean}|null}
 * @example savedSupport('fis') // {tab: 'chat', open: true} */
export function savedSupport(courseId){
 let saved=null;
 try{saved=JSON.parse(localStorage.getItem(KEY)||'null')?.[courseId||''];}catch{}
 return saved&&typeof saved==='object'&&(saved.tab==='form'||saved.tab==='chat')?{tab:saved.tab,open:!!saved.open}:null;
}

/** A matéria entra com uma folha ou com duas. @param {boolean} beside */
export function beginCourse(beside){
 supportState.open=beside===true;
 supportState.ready=true;
 apply();
}

/* O `loadCourse` chamou `#pdf-grid.replaceChildren()` e recriou os painéis: o
   slot volta ao fim da grade e o painel 2 entra nele. */
export function attachPanels(panels){
 const grid=$('#pdf-grid');
 if(!grid)return;
 if(!slot){
  slot=document.createElement('div');slot.id='support-slot';slot.hidden=true;
  body=document.createElement('div');body.id='support-body';
  slot.append(body);
 }
 /* O leitor da matéria anterior mora aqui, fora da grade que o `loadCourse` limpa. */
 for(const old of [...body.children])if(old.classList.contains('pdf-panel'))old.remove();
 if(panels?.[1])body.append(panels[1].el);
 grid.append(slot);
 apply();
}

/* Painel 2 escondido sem perder rolagem: desconecta o ResizeObserver antes de
   esconder (um observer vendo largura 0 sobrescreveria a posição) e no retorno
   re-observa e re-renderiza — o `render()` do próprio painel repõe
   `scrollX/scrollY` salvos. */
function setPanelVisible(panel,visible){
 if(!panel?.el)return;
 if(visible===!panel.el.hidden)return;
 if(!visible){
  if(panel.rememberScroll)panel.rememberScroll();
  panel._supportScroll={path:panel.path,x:panel.scrollX||0,y:panel.scrollY||0};
  try{panel.resize?.disconnect();}catch{}
  panel.releaseRenderedPages?.();
  panel.el.hidden=true;
  return;
 }
 /* A aba pode ter trocado enquanto o leitor estava escondido. */
 const {path}=panel;
 const saved=panel._supportScroll?.path===path?panel._supportScroll:{x:panel.scrollX||0,y:panel.scrollY||0};
 panel.el.hidden=false;
 panel.scrollX=saved.x;panel.scrollY=saved.y;
 const restore=()=>{
  if(panel.el.hidden||panel.path!==path)return;
  panel.scrollX=saved.x;panel.scrollY=saved.y;
  const box=panel.q?.('.pdf-viewport');
  if(box){box.scrollLeft=saved.x;box.scrollTop=saved.y;}
 };
 try{panel.resize?.observe?.(panel.q('.pdf-viewport'));}catch{}
 requestAnimationFrame(restore);
 /* O ResizeObserver do painel mede a saída de `display:none` (0) e pode
    sobrescrever a posição depois; o render repõe, mas re-aplicamos a posição
    salva por alguns instantes até o layout estabilizar. */
 setTimeout(restore,250);
 setTimeout(()=>{restore();panel.updateCurrentPage?.();},700);
 /* O render agora mede largura 0 (o slot ainda está recolhido neste ponto do
    `apply`): quem redesenha na largura nova é o próximo frame. Sem isto, o
    ResizeObserver do painel — que gravou a largura nova ao esconder (#578) —
    acha que nada mudou ao reabrir e a página fica na largura antiga. */
 requestAnimationFrame(()=>{
  if(panel.el.hidden)return;
  if(panel.doc&&panel.render)panel.render();
  else restore();
 });
}

export function apply(){
 if(!supportState.ready)return;
 const grid=$('#pdf-grid');
 if(!grid)return;
 const show=supportState.open&&!estreita();
 const panel=S.panels?.[1];
 if(panel)setPanelVisible(panel,show);
 if(slot)slot.hidden=!show;
 if(S.pdfDivider)S.pdfDivider.hidden=!slot||slot.hidden;
 grid.classList.toggle('single',!slot||slot.hidden);
 /* A semântica antiga do `referenceVisible` continua: painel 2 do PDF visível.
    A tira de abas e o contexto enviado seguem esse fato. */
 S.refVisible=show;
 updateContextSummary();
 window.dispatchEvent(new Event('desk-support-changed'));
}

export function setOpen(open){
 const next=!!open;
 if(next===supportState.open)return;
 supportState.open=next;
 apply();
 save();
}

/* "Lado a lado" na barra do PDF: abre e fecha o segundo PDF. */
export function toggleReferencePanel(){setOpen(!supportState.open);}

/* O segundo PDF aberto no estado guardado, sem contar a janela estreita: é o
   que o snapshot grava, para o transitório não virar escolha.
 * @example formOpen() // true com dois PDFs lado a lado, mesmo em janela estreita */
export function formOpen(){return supportState.open;}
