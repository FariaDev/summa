// @ts-check
import {joinMenu} from '../menu-join.mjs';
import {S,toast,labelBtn} from '../state.mjs';
import {icon} from '../../icons.mjs';
import {growField} from '../field-grow.mjs';
import sidechatCore from '../generated/sidechat.core.js';
import {t as uiT,text as uiText,LANGUAGE_EVENT} from '../ui-text.mjs';
import {message as uiMessage} from '../i18n.mjs';
import {deskErrorIsFatal} from '../error-detail.mjs';
import {freeLimitKey} from '../study/free-limit-notice.mjs';
import {createSidechatFreeLimit} from './sidechat-free-limit.mjs';
import {createSidechatModel} from './sidechat-model.mjs';
import {h,sidechatMessageCard,sidechatLiveCard,paintSidechatBody,copySidechatMessage,sendSidechatMessageToMain,normalizeSidechatMessage,indexedSidechatMessages} from './sidechat-message-view.mjs';
import {createSidechatRequests} from './sidechat-requests.mjs';
import {createSidechatContext} from './sidechat-context.mjs';
import {sideCardApi, renderSideCards, handleSideCardEvent} from './sidechat-cards.mjs';
import {createSidechatScroll} from './sidechat-scroll.mjs';
import {createSidechatDraft} from './sidechat-draft.mjs';
import {installMessageLinks} from '../chat/message-links.mjs';
import {revealMessageBubble} from '../chat/reveal-message.mjs';
import {sidechatAttachParts,bindSidechatAttach} from './sidechat-attach.mjs';
import {setAlwaysOnTop,toggleAlwaysOnTop} from './sidechat-detach.mjs';
import {createSidechatTurnMark} from './sidechat-turn-mark.mjs';
import {watchWidthSteps} from '../width-steps.mjs';
/* ---------------------------------------------------------------------------
   Chat lateral: uma conversa INDEPENDENTE da principal, no espaço da área de
   apoio (segundo leitor). Estado e DOM isolados: nada aqui usa `#messages`,
   `#prompt`, `#pi-dialog` nem a fila do composer principal.
   Quem conversa com o motor é o backend (`window.desk.sidechat*`); a UI:
   - abre/reabre a sessão lateral escopada à sessão principal;
   - recebe eventos normalizados por `onSidechatEvent` e ignora id obsoleto;
   - renderiza Markdown+LaTeX com o MESMO renderer do chat (`markdown.mjs`);
   - salva o rascunho no backend (com espelho em `localStorage` por matéria e
     sessão) e o restaura na abertura;
   - responde perguntas/permissões do lateral no seu próprio canal;
   - "Levar à sessão principal" insere rascunho SEM enviar.

   Sem API no host (build antigo), o painel mostra indisponível e não quebra.
   --------------------------------------------------------------------------- */

export function sidechatAvailable(){
 return typeof api()?.sidechatOpen==='function';
}

/* Seam de teste: a suíte controlada (`tests/sidechat-ui-races.mjs`) injeta um
   bridge falso para cronometrar ACK/eventos; o app real usa `window.desk`. */
let bridgeOverride=null;
export function setSidechatBridge(bridge){bridgeOverride=bridge||null;initSidechat();}
function api(){return bridgeOverride||window.desk;}

/* O escopo (matéria+sessão) é CONGELADO na abertura do chat: a troca de
   conversa dispara o reset DEPOIS de `S.currentSession`/`S.currentCourseId` já
   terem mudado — usar o escopo vivo guardaria o rascunho antigo na chave nova.
   Estado/DOM isolados: nada aqui usa `#messages`, `#prompt`, `#pi-dialog` nem a
   fila do composer principal. */
const state={id:'',engine:'',model:'',runId:'',scope:null,messages:[],cards:[],draft:'',busy:false,sending:false,sendGen:0,uncertain:false,stopping:false,context:null,requests:new Map(),visible:false,gen:0,opening:null,unavailable:false};
let root=null,promptEl=null,msgsEl=null,activityEl=null,sendEl=null,stopEl=null,ctxPop=null,morePop=null;
/* O cartão montado de cada fala: a lista só monta o que é novo ou mudou. */
let messageCards=new WeakMap(),introEl=null;
/** O aviso de sem internet no cartão da resposta em curso. @type {HTMLElement|null} */
let retryNote=null;
let paintTimer=0,liveText='',liveEl=null,sideScroll=null,attach=null;
/* O aviso do limite do grátis no LATERAL (#144), com a troca de modelo da
   própria sessão lateral: o componente é o mesmo do tutor. */
/** @type {ReturnType<typeof createSidechatModel>|null} */ let model=null;
const freeLimit=createSidechatFreeLimit({state,root:()=>root,openModel:()=>!!model?.open()});

/* Uma notícia de falha por turno: `message_end` com errorMessage e `finishTurn`
   com isError descrevem a MESMA falha (achado 1 da rodada 2). */
let failureNoted=false;
/* Eventos do motor vistos durante o `await` do aceite: o aceite pode voltar
   antes (tardio) ou depois do terminal; o estado do turno sai do que o motor
   emitiu, nunca de um timer hipotético de 2,5s. */
let ackWatch=null;
/* Perguntas/permissões do lateral no seu próprio canal (#43 fase 2: saíram
   para sidechat-requests.mjs); o cartão vive em `state.requests`. */
const {showRequest,answerRequest,submitFreeAnswer}=createSidechatRequests({state,api:()=>api(),messagesEl:()=>msgsEl,scrollBottom:()=>sideScroll?.scrollBottom()});
/* Popover de contexto: saiu para sidechat-context.mjs; as funções continuam
   com os mesmos nomes para quem chama (mount, repaint, refresh). */
const {paintContextPop,toggleContextPop,hideContextPop,refreshContext}=createSidechatContext({state,api:()=>api(),currentRefs,normalizeMessage:normalizeSidechatMessage,root:()=>root,pop:()=>ctxPop});

/* ---------- DOM ---------- */

export function mountSidechat(container){
 if(root){if(root.parentElement!==container)container.append(root);return root;}
 /* Na aba, a conversa ocupa a folha: a frase de abertura, as falas e a caixa.
    A barra só aparece na janela solta (`body.sidechat-window`), menos o ⋯, que
    vale nos dois lugares. */
 const item=(id,glyph,attrs={})=>{
  const button=h('button',{type:'button',id,role:'menuitem',...attrs});
  button.innerHTML=`${icon(glyph)} <span></span>`;
  return button;
 };
 const attachParts=sidechatAttachParts();
 root=h('section',{id:'sidechat',hidden:''},
  h('div',{class:'sidechat-head'},
   h('h3',{class:'sidechat-head-title'},h('span',{id:'sidechat-title'})),
   h('div',{class:'sidechat-head-actions'},
    h('button',{type:'button',id:'sidechat-always-on-top',class:'icon-btn','aria-pressed':'false'}),
    h('button',{type:'button',id:'sidechat-more',class:'icon-btn','aria-haspopup':'menu','aria-expanded':'false','aria-controls':'sidechat-more-pop'}),
    h('button',{type:'button',id:'sidechat-return',class:'icon-btn'}))),
  h('div',{id:'sidechat-more-pop',class:'chat-pop',role:'menu',hidden:''},
   item('sidechat-new','squarePen'),
   item('sidechat-refresh','rotateCw'),
   item('sidechat-context','textQuote',{'aria-haspopup':'dialog','aria-expanded':'false'}),
   item('sidechat-detach','external')),
  h('div',{id:'sidechat-context-pop',role:'dialog',hidden:''}),
  h('div',{id:'sidechat-messages','aria-live':'polite'}),
  h('div',{id:'sidechat-activity',class:'sr-only',role:'status'}),
  h('div',{id:'sidechat-composer'},
   h('div',{id:'sidechat-box',class:'composer-box'},
    attachParts.tray,
    attachParts.clip,
    h('textarea',{id:'sidechat-prompt',class:'composer-field',rows:'1'}),
    h('button',{type:'button',id:'sidechat-stop',hidden:''}),
    h('button',{type:'button',id:'sidechat-send',class:'primary'})),
   attachParts.pop,attachParts.input));
 model=createSidechatModel({state,api:()=>api(),changed:()=>freeLimit.hide()});
 root.querySelector('#sidechat-composer').append(model.el);
 container.append(root);watchWidthSteps(root.querySelector('#sidechat-box'),[419]);
 window.addEventListener('desk-tutor-link',syncLegacyLateral);
 syncLegacyLateral();
 labelBtn(root.querySelector('#sidechat-more'),'more');
 labelBtn(root.querySelector('#sidechat-always-on-top'),'pin');
 labelBtn(root.querySelector('#sidechat-return'),'maximize2');
 labelBtn(root.querySelector('#sidechat-stop'),'square');
 promptEl=root.querySelector('#sidechat-prompt');growField(promptEl);attach=bindSidechatAttach(attachParts,{prompt:promptEl,root,onChange:()=>paintSend()});
 msgsEl=root.querySelector('#sidechat-messages');
 activityEl=root.querySelector('#sidechat-activity');
 sendEl=root.querySelector('#sidechat-send');
 stopEl=root.querySelector('#sidechat-stop');
 ctxPop=root.querySelector('#sidechat-context-pop');
 morePop=root.querySelector('#sidechat-more-pop');
 relabelSidechat();
 window.addEventListener(LANGUAGE_EVENT,repaintForLanguage);

 promptEl.addEventListener('input',onDraftInput);
 promptEl.addEventListener('focus',()=>{
  if(!state.id||state.uncertain)return;
  api()?.sidechatWarm?.({id:state.id})?.catch(()=>{});
 });
 promptEl.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing)return;
  if(event.shiftKey)return;
  event.preventDefault();
  if(!event.repeat)sendMessage();
 });
 sendEl.addEventListener('click',()=>sendMessage());
 stopEl.addEventListener('click',()=>stopMessage());
 root.querySelector('#sidechat-new').addEventListener('click',()=>{hideMorePop();newSidechat();});
 root.querySelector('#sidechat-always-on-top').addEventListener('click',()=>toggleAlwaysOnTop());
 root.querySelector('#sidechat-more').addEventListener('click',()=>toggleMorePop());
 root.querySelector('#sidechat-more').addEventListener('keydown',event=>{
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  event.preventDefault();
  if(morePop.hidden)toggleMorePop();
  focusMoreItem(event.key==='ArrowUp'||event.key==='End'?-1:0);
 });
 morePop.addEventListener('keydown',onMorePopKeydown);
 root.querySelector('#sidechat-context').addEventListener('click',()=>{hideMorePop();toggleContextPop();});
 root.querySelector('#sidechat-refresh').addEventListener('click',()=>{hideMorePop();refreshContext();});
 msgsEl.addEventListener('click',onMessagesClick);
 /* Links no corpo da resposta abrem pelo diálogo da Mesa (F), como na coluna. */
 installMessageLinks(msgsEl);
 msgsEl.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target?.classList?.contains('sidechat-request-input')){event.preventDefault();submitFreeAnswer(event.target.closest('.sidechat-request'));}});
 sideScroll=createSidechatScroll(msgsEl);
 bindSidechatDocument();
 renderAll();
 return root;
}

function toggleMorePop(){
 if(!morePop)return;
 if(!morePop.hidden){hideMorePop({restoreFocus:true});return;}
 morePop.hidden=false;
 root.querySelector('#sidechat-more')?.setAttribute('aria-expanded','true');
 joinMenu(root.querySelector('#sidechat-more'),morePop);
}
/** @param {{restoreFocus?: boolean}} [options] */ function hideMorePop({restoreFocus=false}={}){
 if(!morePop||morePop.hidden)return;
 const hadFocus=morePop.contains((morePop.ownerDocument||document).activeElement);
 morePop.hidden=true;
 const trigger=root.querySelector('#sidechat-more');
 trigger?.setAttribute('aria-expanded','false');
 if(restoreFocus&&hadFocus)trigger?.focus();
}
/* Padrão de menu WAI-ARIA (achado 1): ↑/↓ percorrem, Home/End vão às pontas,
   Esc fecha e devolve o foco ao gatilho. Tab fecha e SEGUE: o foco vai para o
   gatilho sem `preventDefault`, e o Tab nativo continua do gatilho ao vizinho. */
function moreMenuItems(){
 if(!morePop)return [];
 return [...morePop.querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"]')]
  .filter(item=>!item.hidden&&!item.disabled&&item.getAttribute('aria-disabled')!=='true');
}
function focusMoreItem(index){
 const items=moreMenuItems();
 if(!items.length)return;
 const at=((index%items.length)+items.length)%items.length;
 items[at].focus();
}
function onMorePopKeydown(event){
 const items=moreMenuItems();
 const current=items.indexOf((morePop.ownerDocument||document).activeElement);
 if(event.key==='Escape'){event.preventDefault();hideMorePop({restoreFocus:true});return;}
 if(event.key==='Tab'){
  const trigger=root.querySelector('#sidechat-more');
  hideMorePop();
  trigger?.focus();
  return;
 }
 if(event.key==='ArrowDown'){event.preventDefault();focusMoreItem(current<0?0:current+1);return;}
 if(event.key==='ArrowUp'){event.preventDefault();focusMoreItem(current<0?items.length-1:current-1);return;}
 if(event.key==='Home'){event.preventDefault();focusMoreItem(0);return;}
 if(event.key==='End'){event.preventDefault();focusMoreItem(items.length-1);}
}

function onSidechatDocumentClick(event){
 if(morePop&&!morePop.hidden&&!event.target?.closest?.('#sidechat-more, #sidechat-more-pop'))hideMorePop();
 if(!ctxPop||ctxPop.hidden)return;
 if(event.target?.closest?.('#sidechat-context, #sidechat-context-pop'))return;
 hideContextPop();
}
function onSidechatDocumentKeydown(event){
 if(event.key!=='Escape')return;
 if(morePop&&!morePop.hidden){hideMorePop({restoreFocus:true});return;}
 if(ctxPop&&!ctxPop.hidden)hideContextPop();
}
let sidechatDoc=null;
/** Religa o fechamento por clique-fora/Esc ao documento dono do nó (#157).
 * @returns {void}
 * @example rebindSidechatDocument() */
export function rebindSidechatDocument(){
 if(!root)return;
 const doc=root.ownerDocument||document;
 if(sidechatDoc===doc)return;
 if(sidechatDoc){sidechatDoc.removeEventListener('click',onSidechatDocumentClick);sidechatDoc.removeEventListener('keydown',onSidechatDocumentKeydown);}
 doc.addEventListener('click',onSidechatDocumentClick);
 doc.addEventListener('keydown',onSidechatDocumentKeydown);
 sidechatDoc=doc;
}
function bindSidechatDocument(){rebindSidechatDocument();}

export function sidechatElement(){return root;}

function onMessagesClick(event){
 const target=event.target;
 const option=target?.closest?.('.sidechat-option');
 if(option){answerRequest(option.closest('.sidechat-request'),{value:option.dataset.value||option.textContent||''});return;}
 const requestAction=target?.closest?.('.sidechat-request-action');
 if(requestAction){answerRequest(requestAction.closest('.sidechat-request'),requestAction.dataset.answer==='cancel'?{cancelled:true}:{confirmed:true});return;}
 const submit=target?.closest?.('.sidechat-request-submit');
 if(submit){submitFreeAnswer(submit.closest('.sidechat-request'));return;}
 const copy=target?.closest?.('.sidechat-msg .msg-copy');
 if(copy){copySidechatMessage(copy);return;}
 const retry=target?.closest?.('.sidechat-retry');
 if(retry){retrySidechat();return;}
 const toMain=target?.closest?.('.sidechat-to-main');
 if(toMain)sendSidechatMessageToMain(toMain);
}

/* ---------- rascunho ---------- */

function scopeOf(){return {courseId:String(S.currentCourseId||''),session:String(S.currentSession||'')};}
/* Rascunho (espelho local, save debounced e restauração) saiu para
   sidechat-draft.mjs (#43 fase 2); o estado e o bridge entram por parâmetro,
   como nos pedidos e no contexto. */
const {onDraftInput,saveDraftNow,clearLocalDraft,restoreDraft,mirrorDraft,restoreRefusedDraft,restoreOriginDraft}=createSidechatDraft({state,api:()=>api(),available:sidechatAvailable,scopeOf,promptEl:()=>promptEl,paintSend});

/* ---------- ciclo de vida ---------- */

function currentRefs(){
 /* Leitor que invalidou o PDF fica fora do escopo, como no "Vai junto" do
    tutor (refs() em state.mjs; rodada 4, achado 7). */
 return (S.panels||[]).filter(panel=>panel.path&&!panel.failReason).map(panel=>({path:panel.path,page:panel.page||1}));
}

export function setSidechatVisible(visible){
 state.visible=!!visible;
 if(root)root.hidden=!visible;
 if(visible)openSidechat();
 else{model?.close();freeLimit.hide();saveDraftNow();}
}

/** @param {{fresh?: boolean}} [options] */ export function openSidechat({fresh=false}={}){
 if(!sidechatAvailable()){
  state.unavailable=true;
  renderUnavailable();
  return;
 }
 state.unavailable=false;
 if(state.opening)return state.opening;
 if(state.id&&!fresh)return;
 const scope=scopeOf();
 const generation=++state.gen;
 const request=fresh?{refs:currentRefs(),fresh:true}:{refs:currentRefs()};
 state.opening=(async()=>{
  try{
   const payload=await api().sidechatOpen(request);
   if(generation!==state.gen)return;
   adopt(payload,{scope,useLocal:!fresh});
  }catch(error){
   if(generation!==state.gen)return;
   renderError(uiMessage('sidechat.err.open',{reason:uiText(String(error.message))}));
  }finally{
   if(generation===state.gen)state.opening=null;
  }
 })();
 return state.opening;
}

/* "Novo" (contrato ADITIVO `fresh:true`): começa outro chat lateral para a
   conversa principal; o atual fica guardado. É o caminho explícito quando a
   entrega está incerta — nada é reenviado sozinho. O espelho local do escopo é
   limpo: o chat novo começa vazio (o antigo já foi salvo no backend). */
async function newSidechat(){
 if(!sidechatAvailable()){renderUnavailable();return;}
 if(state.busy||state.sending){toast(uiMessage('sidechat.stopFirst'));return;}
 const question=state.uncertain
  ?uiT('sidechat.confirmNewUncertain')
  :uiT('sidechat.confirmNew');
 if(!confirm(question))return;
 saveDraftNow();
 clearLocalDraft(state.scope||scopeOf());
 state.gen++;
 state.sendGen++;
 state.opening=null;
 freeLimit.hide();state.id='';state.model='';state.messages=[];state.cards=[];state.requests.clear();state.busy=false;state.sending=false;state.stopping=false;state.uncertain=false;state.context=null;liveText='';liveEl=null;failureNoted=false;state.draft='';
 if(promptEl)promptEl.value='';attach?.clear();
 adopt(pendingPlaceholder(),{scope:scopeOf(),useLocal:false});
 await openSidechat({fresh:true});
}
/* Conversa antiga de motor fora da vista: nenhum motor responderia ao lateral,
   então ele fica só com o histórico, como a coluna principal (2ª revisão do
   release). O evento repinta na ida e volta entre conversa antiga e atual. */
function syncLegacyLateral(){
 root.querySelector('#sidechat-composer').hidden=!!S.legacySession;
 root.querySelector('#sidechat-new').hidden=!!S.legacySession;
 model?.paint();
}
function pendingPlaceholder(){
 return {id:'',engine:state.engine||S.engine||'pi',model:state.model||'',messages:[],draft:'',busy:false,uncertain:false,context:null};
}

/** @param {any} payload @param {{scope?: any, useLocal?: boolean}} [options] */ function adopt(payload,{scope=null,useLocal=true}={}){
 payload=payload&&typeof payload==='object'?payload:{};
 state.scope=scope||state.scope||scopeOf();
 sideScroll?.setFollowing(true);
 state.id=String(payload.id||'');
 state.engine=String(payload.engine||S.engine||'pi');
 state.model=String(payload.model||'');
 state.runId='';
 state.messages=indexedSidechatMessages(payload.messages);
 state.cards=(Array.isArray(payload.cards)?payload.cards:[]).filter(card=>card&&typeof card.id==='string');
 state.busy=!!payload.busy;
 state.stopping=false;
 state.uncertain=!!payload.uncertain;
 state.context=payload.context&&typeof payload.context==='object'?payload.context:null;
 state.requests.clear();
 /* A resposta em curso que veio da outra janela segue do ponto em que estava. */
 liveText=String(payload.live||'');liveEl=null;failureNoted=false;
 freeLimit.hide();
 /* O rascunho local é a rede de segurança do input (grava a cada tecla); o do
    host é a fonte quando existe (outro computador/reabertura limpa). */
 restoreDraft(payload.draft,useLocal);
 renderAll();
 if(liveText){ensureLive();schedulePaint();}
}

export function resetSidechat(){
 saveDraftNow(); /* salva sob o escopo ANTIGO (id antigo), antes de re-apontar */
 state.gen++;
 state.sendGen++;
 state.opening=null;
 freeLimit.hide();
 state.id='';state.model='';state.messages=[];state.cards=[];state.requests.clear();state.busy=false;state.sending=false;state.stopping=false;state.uncertain=false;state.context=null;liveText='';liveEl=null;failureNoted=false;
 state.draft='';
 state.scope=scopeOf();
 if(promptEl)promptEl.value='';attach?.clear();
 renderAll();
 /* Se o painel está visível, a sessão nova abre quando o host terminar de
    trocar (o evento chega antes dos painéis novos; o timeout deixa a troca
    terminar e o `open` escopa à sessão certa). */
 if(state.visible)setTimeout(()=>{if(state.visible&&!state.id)openSidechat();},0);
}
export function openSavedSidechat(payload){
 initSidechat();state.gen++;state.opening=null;adopt(payload,{scope:scopeOf(),useLocal:true});
}
/**
 * Rola o lateral até a mensagem que a busca global encontrou (#183). Usa o
 * mesmo índice da bolha e o mesmo desempate pelo trecho do chat principal.
 * @param {unknown} index índice da mensagem de fala (0 é a primeira)
 * @param {unknown} [snippet] trecho do resultado, com `…` nas pontas
 * @returns {boolean} ex.: revealSidechatMessage(41, 'trecho') // true quando a bolha existe
 */
export function revealSidechatMessage(index,snippet){
 if(!msgsEl)return false;
 return revealMessageBubble(msgsEl,index,snippet,el=>sideScroll?.reveal(el));
}

window.addEventListener('desk-conversation-changed',()=>resetSidechat());

/* ---------- envio/parada ---------- */

function removeLocalMessage(message){
 const index=state.messages.indexOf(message);
 if(index>=0)state.messages.splice(index,1);
}
/** A bandeja de cada fala enviada nesta janela, para o "Tentar de novo". @type {WeakMap<object, {images?: Array<{dataUrl: string}>, notebooks?: any[]}>} */
const sentTray=new WeakMap();
/* "Tentar de novo" do aviso de falha (rodada 3, achado 6): devolve a última
   pergunta ao campo e foca, sem reenviar sozinho — quem decide é a pessoa. */
function retrySidechat(){
 if(!promptEl)return;
 const last=[...state.messages].reverse().find(message=>message.role==='user');
 if(!last)return;
 promptEl.value=String(last.text||'');
 /* O que foi junto volta à bandeja, sem repetir o que já está nela. */
 const sent=sentTray.get(last),tray=attach?.snapshot?.()||{},there=new Set((tray.images||[]).map(({dataUrl})=>dataUrl));
 for(const card of sent?.notebooks||[])attach?.addNotebook(card);
 const missing=(sent?.images||[]).filter(({dataUrl})=>!there.has(dataUrl));
 if(missing.length)attach?.addImages(missing);
 state.draft=promptEl.value;
 paintSend();
 mirrorDraft(state.draft,{scope:state.scope});
 saveDraftNow();
 promptEl.focus();
}
async function sendMessage(){
 /* No incerto nada sai: a entrega anterior pode ter chegado e o canal recusa
    de novo (§5) — cada clique pintava outra bolha. Só "Novo" reabre (canPrompt
    do núcleo barra voo/turno; o incerto é fato do renderer). Enter/atalho ainda
    chegam aqui com o Enviar desligado: respondem com o mesmo aviso, sem criar
    uma bolha silenciosa (achado 14). */
 if(!state.id||state.unavailable||!sidechatCore.canPrompt(state.busy,state.sending))return;
 if(state.uncertain){toast(uiMessage('sidechat.warn'));return;}
 const raw=String(promptEl?.value||'');
 const text=raw.trim();
 const tray=attach?.snapshot?.()||{};if(!text&&!tray.images?.length&&!tray.notebooks?.length)return; /* a página do Ambitus sozinha também vai (#109) */
 const id=state.id;
 const originScope=state.scope?{...state.scope}:scopeOf();
 const token=++state.sendGen;
 state.sending=true;
 /* #686: a pergunta nunca some — com o escopo trocado, volta ao rascunho da origem. */
 const restoreToOrigin=()=>restoreOriginDraft(raw,{id,scope:originScope});
 const sendStale=()=>state.id!==id||state.sendGen!==token;
 /* A fala local aparece ANTES de qualquer evento do motor: com aceite tardio,
   a ordem "user antes de assistant" continua certa. O eco `role:'user'` do
   motor é suprimido pelo backend; a bolha local é a fonte. */
 const attached=await attach?.forSend()||{},watch={terminal:false};
 /* Troca durante o forSend: sem bolha nem prompt ao id antigo; o texto volta à origem (#686). */
 if(sendStale()){restoreToOrigin();if(state.sendGen===token)state.sending=false;paintHeader();return;}
 const shown=text?(attached.pages||[]):(attached.images||[]); /* #109: sem texto, a bolha mostra a imagem anexada; com texto segue só com as páginas */
 const localUser={role:'user',text,id:'',...(Array.isArray(attached.notebooks)&&attached.notebooks.length?{notebooks:attached.notebooks.slice(0,4)}:{}),...(shown.length?{images:shown.map(({dataUrl})=>dataUrl)}:{})};
 sentTray.set(localUser,tray);
 state.messages.push(localUser);
 sideScroll?.setFollowing(true);
 renderMessages();
 /* O campo esvazia no clique (comparação com o texto BRUTO: só espaços em
   volta também limpam); se o usuário digitar B durante o aceite, B fica. */
 if(promptEl&&promptEl.value===raw)promptEl.value='';
 state.draft=promptEl?.value||'';
 paintSend();
 mirrorDraft(state.draft,{scope:state.scope});
 saveDraftNow(); /* A aceito não pode ressuscitar no hide/show/restart */
 failureNoted=false;
 ackWatch=watch;
 try{
  const result=await api().sidechatPrompt({id,text,...attached});
  /* #686: aceite já foi à origem; recusa ou não-anexado volta como rascunho dela, incerto anexado fica na bolha dela — nada vai ao campo novo. */
  if(sendStale()){removeLocalMessage(localUser);if(result?.sent===false&&(result.appended===false||!result.uncertain)){restoreToOrigin();toast(result.error||uiMessage('sidechat.err.refused'));}else if(result?.sent===false)toast(result.error||uiMessage('sidechat.err.uncertainDelivery'));return;}
  if(result?.sent===false){
   if(result.uncertain&&result.appended!==false){
    /* Pode ter chegado: a bolha fica (não reenviamos), com o aviso do cabeçalho. */
    state.uncertain=true;
    attach?.release(attached);
    toast(result.error||uiMessage('sidechat.err.uncertainDelivery'));
   }else{
    removeLocalMessage(localUser);
    restoreRefusedDraft(raw);
    toast(result.error||uiMessage('sidechat.err.refused'));
   }
   renderAll();
   return;
  }
  /* Aceito = turno a caminho: o `busy` só cai com o evento terminal (o motor
     Pi pode ainda não ter emitido `agent_start`; `streaming` medido no canal
     não é prova de que não há turno). Terminal visto durante o aceite mantém o
     desfecho e libera já — nada de timer hipotético. */
  attach?.release(attached);
  state.busy=!watch.terminal;
  if(state.busy)ensureLive();
  paintHeader();
 }catch(error){
  if(!sendStale()){
   removeLocalMessage(localUser);
   restoreRefusedDraft(raw);
   toast(error.message);
   renderAll();
  }else{restoreToOrigin();toast(error.message);} /* #686: rejeição tardia volta à origem com o aviso existente */
 }finally{
  if(ackWatch===watch)ackWatch=null;
  if(state.sendGen===token)state.sending=false;
  paintHeader();
 }
}

async function stopMessage(){
 if(!state.id||(!state.busy&&!state.stopping))return;
 state.stopping=true;
 paintHeader();
 try{await api()?.sidechatAbort?.({id:state.id});}
 catch(error){toast(error.message);}
 finally{state.stopping=false;paintHeader();}
}

/* ---------- eventos do motor ---------- */

/** @param {any} text @param {{error?: boolean, turnMark?: boolean}} [options] */ function noteText(text,{error=false,turnMark=false}={}){
 if(error)failureNoted=true;
 const entry=/** @type {Record<string, any>} */ ({role:'assistant',text:String(text||''),id:'',error:!!error});
 if(turnMark)entry.turnMark=true;
 state.messages.push(/** @type {any} */ (entry));
 renderMessages();
}
/* #653: a marca de turno recusado ao vivo (módulo próprio, teto de linhas). */
const turnMark=createSidechatTurnMark({state,noteText,renderMessages,clearLive:()=>{liveText='';liveEl=null;},failureNoted:()=>failureNoted});

function handleEvent(event){
 if(!event||typeof event!=='object')return;
 const type=String(event.type||'');
 if(ackWatch){
  if(type==='agent_end'||type==='agent_settled'||((type==='desk_error'||type==='error')&&deskErrorIsFatal(event)))ackWatch.terminal=true;
 }
 if(type==='agent_start'||type==='turn_start'){
  state.busy=true;state.stopping=false;liveText='';failureNoted=false;
  if(event.runId)state.runId=String(event.runId);
  freeLimit.hide();
  paintBusy();
  return;
 }
 /* Sem internet o pedido continua tentando; só o aviso aparece, junto do "Pensando". */
 if(type==='desk_retry'){
  ensureLive();
  retryNote??=h('p',{class:'muted',role:'status'});
  retryNote.textContent=uiText(String(event.message||''));
  liveEl.append(retryNote);
  sideScroll?.scrollBottom(sideScroll?.isFollowing()??true);
  return;
 }
 if(type==='message_update'){
  const delta=event.assistantMessageEvent?.delta??event.delta??event.text??'';
  const kind=event.assistantMessageEvent?.type||event.deltaType||'text_delta';
  if(kind!=='text_delta'||!delta)return;
  liveText+=String(delta);
  retryNote?.remove();retryNote=null;
  ensureLive();
  schedulePaint();
  return;
 }
 if(type==='card'){
  handleSideCardEvent(event,state,renderMessages);
  return;
 }
 if(type==='message_end'){
  const message=normalizeSidechatMessage(event.message);
  /* O backend suprime o eco `role:'user'` do motor (a bolha local já está na
     tela); se um eco escapar, ignorar evita duplicar e mentir a ordem. */
  if(message&&message.role!=='user'&&message.text){
   if(liveEl){liveEl.remove();liveEl=null;}
   liveText='';
   state.messages.push(message);
   renderMessages();
  }
  /* Turno que falhou no provedor (modelo, chave, limite) chega só com
     `errorMessage`; antes o lateral ficava mudo (v1.0.2). O principal faz o mesmo em chat.mjs. */
  const failure=event.message?.role==='assistant'?event.message.errorMessage:'';
  if(failure&&!failureNoted){
   if(liveEl){liveEl.remove();liveEl=null;}
   liveText='';
   if(freeLimitKey(failure)){failureNoted=true;void freeLimit.paint();return;}
   noteText(uiMessage('sidechat.err.generic',{reason:uiText(String(failure))}),{error:true});
  }
  return;
 }
 if(type==='agent_end'||type==='agent_settled'){
  finishTurn(event);
  return;
 }
 if(type==='desk_error'||type==='error'){
  /* O limite do grátis (#144) não vira o cartão genérico de erro: o aviso
     compartilhado com o tutor traz a frase e a saída do LATERAL. O resto do
     turno segue igual (o `agent_settled` é quem libera o composer). */
  if(!deskErrorIsFatal(event)&&freeLimitKey(event.message)){
   failureNoted=true;
   void freeLimit.paint();
   if(state.busy){ensureLive();schedulePaint();}
   return;
  }
  // Native recoverable errors leave ownership with the current turn. The
  // result/agent_settled, not an error notice, releases the composer.
  if(!deskErrorIsFatal(event)){
   if(!failureNoted)noteText(uiMessage('sidechat.err.generic',{reason:uiText(String(event.message||uiMessage('sidechat.err.unknown')))}),{error:true});
   if(state.busy){ensureLive();schedulePaint();}
   if(event.message)toast(String(event.message));
   return;
  }
  if(liveEl){liveEl.remove();liveEl=null;}
  liveText='';
  state.busy=false;state.stopping=false;paintBusy();
  if(!failureNoted)noteText(uiMessage('sidechat.err.generic',{reason:uiText(String(event.message||uiMessage('sidechat.err.unknown')))}),{error:true});
  if(event.message)toast(String(event.message));
  return;
 }
 if(type==='turn_mark'){turnMark.noteTurnEvent(event);return;}
 if(type==='desk_warn'){
  console.warn('Chat lateral:',event.message);
  if(event.code==='OPENCODE_MCP_FAILED')toast(String(event.message||''));
  if(event.code==='OPENCODE_MODEL_UNAVAILABLE')turnMark.noteModelRecovery(event);
  return;
 }
 if(type==='extension_ui_request'||type==='request'){
  if(['select','confirm','input','editor','permission'].includes(String(event.method||'')))showRequest(event);
  else if(event.method==='notify'&&event.message)toast(String(event.message));
  return;
 }
 if(type==='agent_request_cancelled'||type==='request_cancelled'){
  const id=String(event.id||'');
  const card=state.requests.get(id);
  if(card){card.remove();state.requests.delete(id);}
 }
}

function finishTurn(event){
 retryNote=null;
 const cancelled=event.cancelled===true;
 const failed=event.isError===true&&!cancelled;
 const uncertain=event.uncertain===true;
 if(liveEl){
  if(liveText)state.messages.push({role:'assistant',text:liveText,id:''});
  liveEl.remove();liveEl=null;
 }
 liveText='';
 state.busy=false;state.stopping=false;
 if(uncertain)state.uncertain=true;
 if(cancelled)noteText(uiMessage('sidechat.note.cancelled'));
 else if(uncertain)noteText(uiMessage('sidechat.note.uncertain'));
 else if(failed&&!failureNoted)noteText(event.message?uiMessage('sidechat.note.failedReason',{reason:uiText(String(event.message))}):uiMessage('sidechat.note.failed'),{error:true});
 renderAll();
}

function ensureLive(){
 if(!msgsEl)return;
 if(!liveEl||!liveEl.isConnected){
  /* O cartão vivo nasce mudo: repintar a cada pedaço no `polite` anunciaria
     tudo de novo; o cartão final é um nó novo e é anunciado uma vez (#819). */
  const card=sidechatLiveCard(engineLabel());
  card.setAttribute('aria-live','off');
  liveEl=card;
  msgsEl.append(liveEl);
 }
}
function schedulePaint(){
 if(paintTimer)return;
 paintTimer=/** @type {any} */ (setTimeout(()=>{
  paintTimer=0;
  if(!liveEl||!liveEl.isConnected)return;
  const follow=sideScroll?.isFollowing()??true;
  if(liveText)liveEl.setAttribute('aria-busy','false');
  paintSidechatBody(liveEl.querySelector('.sidechat-body'),liveText,true);
  sideScroll?.scrollBottom(follow);
 },80));
}

/* ---------- desenho ---------- */

function engineLabel(){
 const engine=state.engine||S.engine||'pi';
 return engine==='opencode'?'OpenCode':(engine==='pi'?'Tutor':'');
}
function renderUnavailable(){
 freeLimit.hide();
 if(root)root.dataset.state='unavailable';
 if(msgsEl)msgsEl.replaceChildren(h('article',{class:'sidechat-msg system'},h('div',{class:'sidechat-body',text:uiT('sidechat.unavailable')})));
 if(sendEl)sendEl.disabled=true;
 if(promptEl)promptEl.disabled=true;
 if(activityEl)activityEl.textContent='';
}
function renderError(text){noteText(text);}
function renderAll(){
 paintHeader();
 renderMessages();
 if(state.unavailable)renderUnavailable();
}
/* Os rótulos fixos do painel saem do catálogo (#41): montados uma vez e refeitos
   quando a interface troca de idioma. */
const SIDECHAT_LABELS=[
 ['#sidechat','aria-label','sidechat.toggle.aria'],['#sidechat-title','text','sidechat.toggle.aria'],
 ['#sidechat-new','title','sidechat.newTitle'],['#sidechat-new span','text','sidechat.newAria'],
 ['#sidechat-detach span','text','sidechat.detach'],
 ['#sidechat-more','title','sidechat.moreTitle'],['#sidechat-more','aria-label','sidechat.moreAria'],
 ['#sidechat-return','title','sidechat.attachToDesk'],['#sidechat-return','aria-label','sidechat.attachToDesk'],
 ['#sidechat-always-on-top','title','sidechat.alwaysOnTop'],['#sidechat-always-on-top','aria-label','sidechat.alwaysOnTop'],
 ['#sidechat-more-pop','aria-label','sidechat.moreAria'],['#sidechat-context-pop','aria-label','sidechat.contextAria'],
 ['#sidechat-context','title','sidechat.contextItemTitle'],['#sidechat-context span','text','sidechat.contextItem'],
 ['#sidechat-refresh','title','sidechat.refreshTitle'],['#sidechat-refresh span','text','sidechat.contextRefresh'],
 ['#sidechat-prompt','placeholder','sidechat.promptPlaceholder'],['#sidechat-prompt','aria-label','sidechat.promptAria'],
 ['#sidechat-stop','title','sidechat.stop'],['#sidechat-stop','aria-label','sidechat.stop'],['#sidechat-send','aria-label','sidechat.sendAria']
];
function relabelSidechat(){
 if(!root)return;
 for(const [selector,attribute,key] of SIDECHAT_LABELS){
  /* `querySelector` só vê descendentes: a própria seção (`#sidechat`) ficava sem nome. */
  const el=root.matches(selector)?root:root.querySelector(selector);
  if(!el)continue;
  if(attribute==='text')el.textContent=uiT(key);else el.setAttribute(attribute,uiT(key));
 }
 labelBtn(root.querySelector('#sidechat-send'),'arrowUp',uiT('sidechat.send'));
}
function repaintForLanguage(){
 relabelSidechat();
 messageCards=new WeakMap();
 renderAll();
 freeLimit.repaint();
 if(ctxPop&&!ctxPop.hidden)paintContextPop();
}
function paintSend(){
 const tray=attach?.snapshot?.()||{};const hasText=Boolean(String(state.draft||'').trim())||Boolean(tray.images?.length)||Boolean(tray.notebooks?.length); /* #109: só imagem ou página do Ambitus na bandeja liga o Enviar */
 if(sendEl){
  sendEl.classList.toggle('primary',hasText);
  /* Rascunho vazio (ou só espaços) desliga o Enviar (#157, rodada 2, achado 2):
     clicar/Enter num campo vazio não fazia nada e o botão parecia ativo. O
     desligado mantém o estilo da casa (`#sidechat-send:disabled`). */
  sendEl.disabled=state.unavailable||state.busy||state.uncertain||!hasText;
 }
}
function paintHeader(){
 const busy=state.busy||state.stopping;
 if(stopEl)stopEl.hidden=!busy;
 paintSend();
 model?.paint();
 /* O incerto já tem UM aviso na lista (`.sidechat-warn`), logo acima do
    composer; a linha de atividade não repete a mesma frase (achado 8). */
 if(activityEl)activityEl.textContent=state.busy?uiT(state.stopping?'sidechat.stopping':'sidechat.answering'):'';
}
function paintBusy(){
 paintHeader();
 if(state.busy)ensureLive();
}
/* #183: a bolha montada leva o índice da busca global para o resultado do
   lateral cair na mensagem encontrada. */
function tagMessageIndex(el,index){
 if(el&&Number.isInteger(index)&&index>=0)el.setAttribute('data-message-index',String(index));
 return el;
}
/* De onde a conversa partiu, e que ela não volta para lá. */
function introText(){
 const session=(document.querySelector('#session-title .session-title-text')?.textContent||'').trim();
 /* Sem assunto, o nome é "Sessão de 14/12": a frase não o repete. */
 return session&&!/^(Sessão|Session)\b/.test(session)?uiT('sidechat.intro',{session}):uiT('sidechat.introPlain');
}
function introNode(){
 const text=introText();
 introEl??=h('p',{class:'sidechat-intro'});
 if(introEl.textContent!==text)introEl.textContent=text;
 return introEl;
}
function messageCard(message){
 const label=engineLabel(),known=messageCards.get(message);
 if(known&&known.label===label&&known.text===message.text&&known.card.parentNode===msgsEl)return known.card;
 const card=tagMessageIndex(sidechatMessageCard(message,label),message.messageIndex);
 messageCards.set(message,{card,label,text:message.text});
 return card;
}
/* Deixa em `parent` só `nodes`, nesta ordem, sem tirar do lugar quem já está certo. */
function placeNodes(parent,nodes){
 const wanted=new Set(nodes);
 for(const child of [...parent.childNodes])if(!wanted.has(child))child.remove();
 let at=parent.firstChild;
 for(const node of nodes){
  if(node===at)at=at.nextSibling;
  else parent.insertBefore(node,at);
 }
}
function renderMessages(){
 if(!msgsEl)return;const follow=sideScroll?.isFollowing()??true,frag=(msgsEl.ownerDocument||document).createDocumentFragment();
 const cards=renderSideCards(state,sideCardApi(state,api));
 if(state.uncertain)frag.append(h('p',{class:'sidechat-warn',text:uiT('sidechat.warn')}));
 placeNodes(msgsEl,[introNode(),...state.messages.map(messageCard),...cards,...frag.childNodes,...state.requests.values()]);
 sideScroll?.scrollBottom(follow);
}

/* O contrato de eventos entra UMA vez por bridge; ids obsoletos são ignorados.
   O seam de teste pode trocar o bridge e o listener é registrado no novo. */
export function initSidechat(){
 const source=api();
 if(/** @type {any} */ (initSidechat).source===source)return;
 /** @type {any} */ (initSidechat).source=source;
 source?.onSidechatEvent?.(payload=>{
  const id=payload&&payload.id!==undefined?String(payload.id):'';
  if(!id||!state.id||id!==state.id)return;
  handleEvent(payload.event||payload);
 });
}

/* Estado exposto só para testes de unidade/inspeção (não usar no DOM). */
export function sidechatState(){return state;}

/* A página do Ambitus vira cartão na bandeja (o campo fica vazio, com foco); a miniatura chega depois, quando o caderno renderiza. */
export async function attachSidechatNotebook(card){if(state.opening)await state.opening;return !!attach&&!state.unavailable&&attach.addNotebook(card);}
export function setSidechatNotebookThumb(data){return !!attach&&attach.setThumb(data);}
