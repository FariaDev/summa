// @ts-check
import {S,toast} from '../state.mjs';
import {createFreeLimitNote} from '../study/free-limit-notice.mjs';
import {mountModelPickerParts} from '../model-picker-parts.mjs';
import {createModelPicker} from '../model-picker-view.mjs';
import {createModelChip,paintModelIndicator} from '../model-chip.mjs';
import {shortModelName} from '../model-picker.mjs';
import {modelPair} from '../model-select.mjs';
import {wirePopoverDismiss} from '../livros/tutor-escolha.mjs';
import {t as uiT,text as uiText} from '../ui-text.mjs';
import {message as uiMessage} from '../i18n.mjs';

/* O aviso do limite do grátis no chat lateral (#144). O aviso é o MESMO
   componente do tutor (`free-limit-notice.mjs`): mesma frase, mesma ação.
   Com a chave guardada, o tutor abre o popover do seu indicador; o lateral
   não tem indicador no composer, então monta o mesmo chip + popover do
   `model-picker` dentro do aviso — o mesmo caminho do tutor do livro
   (`livros/tutor-escolha.mjs`, #548) — e aplica a troca SÓ à sessão lateral
   (`sidechat-set-model`), sem tocar no modelo do tutor. Nada de `<select>`
   nativo (#615). O estado e o bridge continuam em `sidechat.mjs` e entram
   por parâmetro, como nos outros módulos do lateral. */

/**
 * Cria o aviso do limite do grátis do chat lateral, com a troca de modelo da
 * própria sessão lateral.
 * @param {{state: {id: string, model: string, engine: string}, api: () => any, root: () => HTMLElement|null}} deps
 * @returns {{hide: () => void, paint: () => Promise<void>, repaint: () => void}}
 * @example const freeLimit = createSidechatFreeLimit({state, api: () => window.desk, root: () => document.querySelector('#sidechat')});
 */
export function createSidechatFreeLimit({state,api,root}){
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
  pickModel:el=>openModelPicker(el),
  hideOnPick:false
 });

 /* O chip e o popover montados na primeira abertura, como o tutor do livro. */
 /** @type {{container: HTMLElement, chip: HTMLButtonElement, pop: HTMLElement, search: HTMLInputElement, picker: ReturnType<typeof createModelPicker>} | null} */
 let seletor=null;
 const dismissCtl=new AbortController();
 /** @type {ResizeObserver|null} */
 let popSegue=null;

 function hide(){
  run++;
  note.hide();
  /* Devolver o popover ao contêiner (#623 item 1): senão ele fica órfão no
     corpo da página, escondido, com o mesmo id de uma próxima abertura. */
  pararSeguirChip();
  portalizarPop(false);
  if(seletor){seletor.pop.hidden=true;seletor.chip.setAttribute('aria-expanded','false');seletor.container.hidden=true;}
 }

 async function paint(){
  const current=++run;
  const session=state.id;
  let saved=false;
  try{saved=!!(await window.desk.opencodeStatus())?.saved;}catch{/* sem conta legível: vale como sem chave */}
  if(current!==run||state.id!==session)return;
  note.show({saved});
 }

 /** @returns {Array<import('../model-picker.mjs').CatalogModel>} */
 function catalogo(){
  return Array.isArray(S.modelCatalog)?S.modelCatalog:[];
 }

 /* Pinta o chip com o modelo da sessão lateral, do mesmo jeito que o tutor
    do livro: nome curto do catálogo, ou o automático do núcleo sem escolha. */
 function pintarChip(){
  if(!seletor)return;
  const pair=modelPair(state.model);
  const catalog=catalogo();
  const escolhido=pair?catalog.find((item)=>item.provider===pair[0]&&item.id===pair[1]):null;
  const nome=escolhido?shortModelName(uiText(escolhido.name||escolhido.id)):(pair?pair[1]:'');
  /* Sem faixa de esforço aqui (`effort:false`): o nível é o padrão, como no
     tutor do livro — com modelo escolhido a dica é a do par (`hint.pair` do
     núcleo), a mesma do chat (#623 item 3). */
  paintModelIndicator(seletor.chip,{online:true,status:'',model:nome,level:'default',provider:pair?.[0]||'',id:pair?.[1]||''});
 }

 /* O popover mora no corpo da página enquanto aberto (#623 item 1): dentro
    do aviso, a variação `footer` o prendia à largura da coluna do lateral
    (~220px a 900px de janela) e o `#sidechat` com `overflow:hidden`
    cortaria qualquer extensão para a esquerda. Fixo na janela, ele abre
    para cima a partir do chip com os mesmos 360px do chat principal. */
 function portalizarPop(aberto){
  if(!seletor)return;
  const {pop,chip,container}=seletor;
  if(pop.classList.contains('sidechat-model-pop')===false)pop.classList.add('sidechat-model-pop');
  if(aberto){
   const rect=chip.getBoundingClientRect();
   pop.ownerDocument.body.append(pop);
   pop.style.top='auto';pop.style.bottom=`${Math.max(0,window.innerHeight-rect.top+6)}px`;
   pop.style.left='auto';pop.style.right=`${Math.max(0,window.innerWidth-rect.right)}px`;
  }else container.append(pop);
 }

 /* Enquanto aberto, o popover segue o chip (#623 revisão item 2): o layout
    pode movê-lo sem resize da janela (coluna, divisor, tutor) e o popover
    fixo ficaria para trás. O chip e o contêiner mudam de tamanho nesses
    movimentos; cada callback reposiciona pela medida nova do chip. */
 function seguirChip(){
  if(popSegue||!seletor||typeof ResizeObserver==='undefined')return;
  popSegue=new ResizeObserver(()=>portalizarPop(true));
  popSegue.observe(seletor.chip);
  popSegue.observe(seletor.container);
 }

 function pararSeguirChip(){
  popSegue?.disconnect();
  popSegue=null;
 }

 /** @param {boolean} aberto @param {{foco?: boolean}} [options] */
 function abrir(aberto,{foco=false}={}){
  if(!seletor)return;
  portalizarPop(aberto);
  seletor.pop.hidden=!aberto;
  seletor.chip.setAttribute('aria-expanded',String(aberto));
  if(!aberto){pararSeguirChip();return;}
  seguirChip();
  /* Abrir limpa a busca anterior, como no tutor do livro e no chat: reabrir
     depois de digitar não volta filtrado. */
  seletor.picker.resetSearch();
  if(foco)seletor.search.focus();
 }

 /* Monta o chip e o popover dentro do aviso, uma vez; `pick` aplica a troca
    à sessão lateral. */
 function montarSeletor(el){
  const doc=el.ownerDocument||document;
  const container=doc.createElement('div');
  container.className='sidechat-free-limit-escolha';
  container.hidden=true;
  const chip=createModelChip({id:'sidechat-model-indicator',controls:'sidechat-model-pop',className:'sidechat-free-limit-modelo'});
  const parts=mountModelPickerParts(container,{idPrefix:'sidechat-',variant:'footer',effort:false});
  const picker=createModelPicker({root:parts.pop,idPrefix:'sidechat-',defaultField:false,providerHint:false});
  picker.init({pick:({provider,id})=>void applyModel(provider,id)});
  chip.addEventListener('click',(event)=>abrir(Boolean(parts.pop.hidden),{foco:event.detail===0}),{signal:dismissCtl.signal});
  chip.addEventListener('keydown',(event)=>{
   if(event.key!=='ArrowDown')return;
   event.preventDefault();
   abrir(true,{foco:true});
  },{signal:dismissCtl.signal});
  wirePopoverDismiss({chip,pop:parts.pop,signal:dismissCtl.signal,close:()=>abrir(false),focusChip:()=>chip.focus()});
  container.prepend(chip);
  el.append(container);
  seletor={container,chip,pop:parts.pop,search:parts.search,picker};
 }

 function openModelPicker(el){
  if(!seletor)montarSeletor(el);
  const atual=seletor;
  if(!atual||!catalogo().length){toast(uiT('sidechat.err.unknown'));return;}
  const pair=modelPair(state.model);
  atual.picker.render({catalog:catalogo(),engine:state.engine||S.engine,selected:pair,effort:''});
  atual.picker.setDisabled(false);
  pintarChip();
  atual.container.hidden=false;
  abrir(true,{foco:true});
 }

 /** @param {string} provider @param {string} id */
 async function applyModel(provider,id){
  if(!state.id||!provider||!id||!seletor)return;
  if(typeof api()?.sidechatSetModel!=='function'){toast(uiMessage('sidechat.err.bridge'));return;}
  /* Capturar antes do `await` (#623 item 4): trocar de sessão durante a
     chamada não pode gravar o modelo na sessão nova nem fechar o aviso
     dela — a resposta vale só para a sessão que pediu. */
  const sessao=state.id;
  const alvo=seletor;
  alvo.picker.setDisabled(true);
  try{
   const payload=await api().sidechatSetModel({id:sessao,model:{provider,id}});
   if(state.id===sessao){
    state.model=String(payload?.model||`${provider}/${id}`);
    hide();
   }
  }catch(error){
   if(state.id===sessao){
    toast(error.message);
    pintarChip();
   }
  }finally{
   alvo.picker.setDisabled(false);
  }
 }

 return {hide,paint,repaint:()=>note.repaint()};
}
