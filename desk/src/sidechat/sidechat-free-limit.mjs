// @ts-check
import {S,toast} from '../state.mjs';
import {createFreeLimitNote} from '../study/free-limit-notice.mjs';
import {mountModelPickerSurface} from '../model-picker-surface.mjs';
import {t as uiT} from '../ui-text.mjs';
import {message as uiMessage} from '../i18n.mjs';

/* O aviso do limite do grátis no chat lateral (#144). O aviso é o MESMO
   componente do tutor (`free-limit-notice.mjs`): mesma frase, mesma ação.
   Com a chave guardada, o tutor abre o popover do seu indicador; o lateral
   não tem indicador no composer, então monta a mesma superfície do
   seletor (`model-picker-surface.mjs`, #718; antes o caminho do tutor do
   livro, #548) dentro do aviso — e aplica a troca SÓ à sessão lateral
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
 /** @type {ReturnType<typeof mountModelPickerSurface> | null} */
 let seletor=null;
 const dismissCtl=new AbortController();
 /** @type {ResizeObserver|null} */
 let popSegue=null;

 function hide(){
  run++;
  note.hide();
  /* `esconder` devolve o popover ao contêiner (#623 item 1) pelo gancho de
     fechamento: senão ele fica órfão no corpo da página, escondido, com o
     mesmo id de uma próxima abertura. */
  seletor?.esconder();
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

 /* O estado que a superfície pinta: o modelo da sessão lateral, sempre sem
    nível (o lateral não tem faixa de esforço), então o chip mostra só o nome
    e a dica é a do par com o nível padrão, a mesma do chat (#623 item 3). */
 function estadoAtual(){
  return {catalog:catalogo(),model:state.model,effort:'',disabled:false,online:true,engine:state.engine||S.engine};
 }

 /* O popover mora no corpo da página enquanto aberto (#623 item 1): dentro
    do aviso, a variação `footer` o prendia à largura da coluna do lateral
    (~220px a 900px de janela) e o `#sidechat` com `overflow:hidden`
    cortaria qualquer extensão para a esquerda. Fixo na janela, ele abre
    para cima a partir do chip com os mesmos 360px do chat principal. */
 function portalizarPop(aberto){
  if(!seletor)return;
  const {pop,chip,el}=seletor;
  if(pop.classList.contains('sidechat-model-pop')===false)pop.classList.add('sidechat-model-pop');
  if(aberto){
   const rect=chip.getBoundingClientRect();
   pop.ownerDocument.body.append(pop);
   pop.style.top='auto';pop.style.bottom=`${Math.max(0,window.innerHeight-rect.top+6)}px`;
   pop.style.left='auto';pop.style.right=`${Math.max(0,window.innerWidth-rect.right)}px`;
  }else el.append(pop);
 }

 /* Enquanto aberto, o popover segue o chip (#623 revisão item 2): o layout
    pode movê-lo sem resize da janela (coluna, divisor, tutor) e o popover
    fixo ficaria para trás. O chip e o contêiner mudam de tamanho nesses
    movimentos; cada callback reposiciona pela medida nova do chip. */
 function seguirChip(){
  if(popSegue||!seletor||typeof ResizeObserver==='undefined')return;
  popSegue=new ResizeObserver(()=>portalizarPop(true));
  popSegue.observe(seletor.chip);
  popSegue.observe(seletor.el);
 }

 function pararSeguirChip(){
  popSegue?.disconnect();
  popSegue=null;
 }

 /* Monta a superfície dentro do aviso, uma vez; `pick` aplica a troca à
    sessão lateral. Os ganchos de abrir/fechar portalizam o popover e o
    fazem seguir o chip (#623 itens 1-2), como antes. */
 function montarSeletor(el){
  const superficie=mountModelPickerSurface({
   signal:dismissCtl.signal,
   ids:{chipId:'sidechat-model-indicator',idPrefix:'sidechat-',chipClassName:'sidechat-free-limit-modelo',containerClassName:'sidechat-free-limit-escolha'},
   variant:'footer',effort:false,
   onPick:({provider,id})=>void applyModel(provider,id),
   getState:estadoAtual,
   hooks:{onOpen:()=>{portalizarPop(true);seguirChip();},onClose:()=>{pararSeguirChip();portalizarPop(false);}},
  });
  el.append(superficie.el);
  seletor=superficie;
 }

 function openModelPicker(el){
  if(!seletor)montarSeletor(el);
  const atual=seletor;
  if(!atual||!catalogo().length){toast(uiT('sidechat.err.unknown'));return;}
  atual.mostrar(estadoAtual(),{forcar:true});
  atual.abrir(true,{foco:true});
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
    alvo.pintarChip(estadoAtual());
   }
  }finally{
   alvo.picker.setDisabled(false);
  }
 }

 return {hide,paint,repaint:()=>note.repaint()};
}
