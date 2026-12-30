// @ts-check
import {$,S,toast,toastFailure,activity,applyChatScroll,revealInChat,distanceFromEnd,messageScroller,refs,save,layoutSnapshot,setBusy,connect,cancelConnect,supportsCapability,syncChatScrollMode,paintComposerSend} from '../state.mjs';
import {platformKeyText} from '../platform-key-text.mjs';
import {t as uiT,text as uiText,tutorText} from '../ui-text.mjs';
import {message as uiMessage} from '../i18n.mjs';
import {createWorkLogView} from '../worklog/worklog-view.mjs';
import {installAssetListeners} from './chat-assets.mjs';
import {clearAttachments,installAttachmentListeners} from './chat-attachments.mjs';
import {mentionIds,clearMentions} from '../composer/mentions.mjs';
import {pieceAskPayload,clearPieceAsk} from '../composer/piece-ask.mjs';
import {tutorNotebooksSnapshot,releaseTutorNotebooks,tutorNotebookFind} from '../tutor/tutor-notebooks.mjs';
import {notebookPageImages} from '../notebook-send.mjs';
import {installQuoteListeners} from './chat-quote.mjs';
import {conferir} from './chat-conferir.mjs';
import {roundLocked} from '../study/no-hints-round.mjs';
import {markPassivityRedo,promptWithPassivity,startPassivity,settlePassivity} from './passivity-notice.mjs';
export {conferir,roundLocked};
export {doCompact};
import {installDialogListeners} from './chat-dialogs.mjs';
import {createCardBoard} from './chat-cards.mjs';
import {revealMessageBubble} from './reveal-message.mjs';
import * as worklog from '../worklog/worklog.mjs';
import * as timeline from '../timeline.mjs';
import {markup,markupInline} from '../markdown.mjs';
import {activitySlotElement,openSegment,renderSegment,resetAssistantBuffers,settleTurn} from './chat-turn.mjs';
import {activitySlots,resetRetiredLedgers,turnState} from './chat-turn-state.mjs';
import {doCompact} from './chat-compact.mjs';
import {createChatEvents} from './chat-events.mjs';
import {markLatestAnswer,message} from './chat-message-view.mjs';
import {decorateFailedTurn} from './chat-retry.mjs';
import {freeLimitMessageKey,showFreeLimitNote} from '../study/free-limit-notice.mjs';
/* O renderer Markdown+LaTeX vive em `markdown.mjs` (compartilhado com o chat
   lateral); o realce de código e o pipeline do antigo `chat.mjs` são os mesmos.
   `markup` é reexportado pela compatibilidade dos imports antigos. */
export {markup,markupInline};
/* Os importadores antigos (main, pdf, queue, state, ggb, testes) seguem pelo chat. */
export {MAX_ATTACH,MAX_ATTACH_BYTES,persistTray,addAttachments,resetAttachments,restoreAttachments,holdTray} from './chat-attachments.mjs';
export {tutorNotebooksSnapshot,queuedNotebooks} from '../tutor/tutor-notebooks.mjs';
export {hideQuoteButton,insertMainDraft} from './chat-quote.mjs';
import {createShownHistory} from '../history/history-shown.mjs';
import {cachedHistoryTurns} from '../history/history-render-cache.mjs';
import {beginLazyHistory,finishLazyHistory} from '../history/history-format-lazy.mjs';
import {previewAnchorElement,recoverActivitySlots} from '../history/history-activity-slots.mjs';
import {openChatSearch,closeChatSearch,setChatSearchSource,addChatSearchEntry} from './chat-search-view.mjs';
import {composerText,setComposerText} from '../composer/composer-field.mjs';
export {openChatSearch,closeChatSearch,pieceAskPayload,clearPieceAsk};

/* Identidade do histórico que está no DOM (#115). Quem a calcula é o main (o
   mesmo hash nos dois payloads); aqui só guardamos a última montagem para o
   connect não remontar o mesmo conteúdo que o cache do descritor já pintou. */
const shownHistory=createShownHistory(()=>$('#messages'));
export function historyIdentityShown(){return shownHistory.current();}
/* Cartões `quiz`/`perguntar` (#92): o host registra e emite; o cartão é da
   conversa, não do turno. "Concluir" arma o turno normal — o resultado chega
   pelo mesmo caminho de uma resposta do tutor e a fila/follow-up é a do motor. */
const cardBoard=createCardBoard({
 messages:()=>$('#messages'),
 api:{
  answer:(id,answer)=>window.desk.cardAnswer({id,answer}),
  draft:(id,draft)=>window.desk.cardDraft({id,draft}),
  dismiss:id=>window.desk.cardDismiss({id}),
  conclude:id=>window.desk.cardConclude({id}),
  /* Nota sugerida (#139): só este clique grava em Notas/; o main revalida. */
  noteSave:id=>window.desk.noteCardSave({id}),
  openNote:rel=>window.dispatchEvent(new CustomEvent('desk-open-notebook-note',{detail:rel})),
  canOpenNote:()=>(/** @type {{kind:string}|null} */ (S.workspace))?.kind==='course',
 },
 onSending(card,passivity){
  if(card.kind==='quiz'){
   const pending=startPassivity({quiz:Array.isArray(card.answer?.selected)&&card.answer.selected.length>0});
   pending.resolve(passivity?.[pending.fromReview?'reviewRedo':'exercise']??null);
  }
  turnState.promptArmed=true;setBusy(true);activity(uiMessage('tutor.thinking'));
 },
 onSettled(_card,streaming){turnState.promptArmed=false;setBusy(streaming);if(!streaming)activity('');},
 onFailed(_card,error){settlePassivity(false);turnState.promptArmed=false;setBusy(false);activity('');toast(error||uiMessage('quiz.sendFailed'));},
});
/* #143: o índice da busca global vai na bolha montada; sem ele o resultado
   abria no fim da conversa. */
function tagMessageIndex(el,index){
 if(el&&Number.isInteger(index)&&index>=0)el.setAttribute('data-message-index',String(index));
 return el;
}
/* Geração da montagem do histórico: a recuperação dos slots do store (H4) é
   assíncrona e não pode inserir num DOM que outra abertura já substituiu. */
let historySlotsGeneration=0;
export function showHistory(messages,cards=[],identity=null){
 const historyId=typeof identity==='string'&&identity?identity:null;
 if(historyId&&historyId===shownHistory.current()&&((Array.isArray(messages)&&messages.length)||(Array.isArray(cards)&&cards.length)))return;
 const slotsGeneration=++historySlotsGeneration;
 const sessionAtRender=S.currentSession;
 if(turnState.turnLog)settleTurn({reason:'switched'});
 turnState.lastSettledTurn=null;
 turnState.turnClosed=true;turnState.turnRunId=null;turnState.promptArmed=false;
 /* O histórico foi remontado: o ledger local do turno anterior não vale mais
    para o escopo novo (uma identidade nativa pode reaparecer legitimamente). */
 resetRetiredLedgers();
 resetAssistantBuffers(true);
 activitySlots.clear();
 turnState.turnActivityCalls=new Set();
 /* O corte das imagens roda no compute do cache (#120): a entrada guardada já
    sai cortada e uma reabertura não muta o resultado cacheado. */
 const turns=cachedHistoryTurns(messages||[],historyId,msgs=>trimHistoryImages(worklog.historyTurns(msgs)));
 /* "Estava no fim?" é medido uma vez, antes do lote; o histórico inteiro monta
    num DocumentFragment e entra no DOM de uma vez. O padrão antigo (medir/rolar
    por mensagem) forçava um layout síncrono por mensagem: com um token sem
    espaço a quebra de linha patológica do Blink (~850 ms por layout) multiplicava
    pelas 102 mensagens e congelava o renderer por minutos. O modo de rolagem
    (classe `chat-scroll`) é acertado ANTES da medida para o `atBottom()` olhar o
    scroller de verdade já no primeiro render. */
  syncChatScrollMode();
  const distance=distanceFromEnd();
  /* Lote preguiçoso (#118): em conversa longa as bolhas nascem em casca. */
  beginLazyHistory(Array.isArray(messages)?messages.length:0,messageScroller);
  $('#messages').replaceChildren();
 const frag=document.createDocumentFragment();
 const historySlots=[];
 /* Começo e último nó de cada turno: a recuperação do store (H4) usa os dois
    para pôr o quadro depois da fala do turno em que ele nasceu. */
 const turnRanges=[];
 cardBoard.reset();
 /* Fonte da busca (#122): o texto dos turnos, não o DOM já formatado. */
 const searchEntries=[];
 const sortedCards=[...cards].filter(card=>card&&typeof card.id==='string'&&Number.isFinite(Number(card.createdAt))).sort((a,b)=>Number(a.createdAt)-Number(b.createdAt));
 let nextCard=0;
 const flushCards=(limit=Infinity)=>{
  while(nextCard<sortedCards.length&&Number(sortedCards[nextCard].createdAt)<=limit)frag.append(cardBoard.make(sortedCards[nextCard++]));
 };
 turnState.historyStick=distance<=80;
 try{
  for(const turn of turns){
   flushCards(turn.userTime||turn.startedAt||turn.time||0);
   if(turn.userText||turn.userImages.length||turn.userPdfs?.length||turn.userNotebooks?.length)searchEntries.push({text:turn.userText,el:tagMessageIndex(message('user',turn.userText,turn.userImages,frag,turn.userPdfs||[],[],0,'','',turn.userNotebooks||[]),turn.userIndex)});
   /* E3: o diário reconstruído começa aberto quando traz motivo e o turno
      não tem resposta. O histórico de hoje não carrega motivo (`reason`
      vazio mantém o recolhido de sempre); a resposta do turno decide. */
   const turnAnswer=String(turn.text||'').trim()!=='';
   const turnReason=turn.reason||'';
   const parts=Array.isArray(turn.parts)?turn.parts:null;
   if(parts&&parts.length){
    for(const part of parts){
     if(part.type==='work'){
      if(!part.steps?.length)continue;
      const view=createWorkLogView(turn===turns.at(-1)?{decorate:decorateFailedTurn}:undefined);
      frag.append(view.el);
      view.render({steps:part.steps,startedAt:part.startedAt,endedAt:part.endedAt,reason:turnReason,text:''},{live:false,hasAnswer:turnAnswer});
     }else if(part.type==='artifact'){
      const id=String(part.toolCallId||'');
      if(!id)continue;
      /* O slot nasce no PONTO da ferramenta, antes da próxima fala, e o
         renderer de atividades o hidrata depois — `data-activity-call` é a
         identidade estável (o store casa por esse id). */
      const step=(turn.steps||[]).find(item=>String(item.id||'')===id);
      const status=step?.status==='done'?'done':step?.status==='error'?'error':'stopped';
      const el=activitySlotElement(id,status);
      historySlots.push({toolCallId:id,element:el});
      frag.append(el);
     }else if(part.type==='preview'){ /* #61: marca do ponto da prévia; a recuperação troca pelo slot */
      const mark=previewAnchorElement(document,part.previaId);if(mark)frag.append(mark);
     }else if(part.type==='text'){
      searchEntries.push({text:part.text,el:tagMessageIndex(message('assistant',part.text,part.images||[],frag,[],part.imageSources||[],part.time,part.model||'',part.modelName||''),part.messageIndex)});
     }
    }
   }else{
    if(turn.steps.length){
     const view=createWorkLogView(turn===turns.at(-1)?{decorate:decorateFailedTurn}:undefined);
     frag.append(view.el);
     view.render({steps:turn.steps,startedAt:turn.startedAt,endedAt:turn.endedAt,reason:turnReason,text:turn.text},{live:false,hasAnswer:turnAnswer});
    }
    if(turn.text)searchEntries.push({text:turn.text,el:tagMessageIndex(message('assistant',turn.text,[],frag,[],[],turn.time||turn.endedAt,turn.model||'',turn.modelName||''),turn.messageIndex)});
   }
   turnRanges.push({start:Number(turn.userTime||turn.startedAt||turn.time)||0,tail:frag.lastElementChild});
  }
 }finally{turnState.historyStick=null;}
  flushCards();
  $('#messages').append(frag);
  /* A cauda pinta na hora (é o fim, o que abre primeiro); o lote rearma para a
     cauda não medir/rolar bolha a bolha, como no laço de antes. */
  turnState.historyStick=distance<=80;
  try{finishLazyHistory($('#messages'));}finally{turnState.historyStick=null;}
  markLatestAnswer();
 applyChatScroll('history',null,distance);
 for(const slot of historySlots){
  activitySlots.set(slot.toolCallId,slot.element);
  window.dispatchEvent(new CustomEvent('desk-activity-slot',{detail:slot}));
 }
 /* Depois da carga, o renderer de atividades hidrata os slots pendentes sem
    disparar nada no modelo. */
 window.dispatchEvent(new CustomEvent('desk-history-rendered',{detail:{slots:historySlots.map(slot=>slot.toolCallId)}}));
 /* H4: o quadro publicado a partir da prévia (ou pelo fallback do OpenCode)
    não tem passo de ferramenta no transcript; o store tem o item e o
    histórico precisa do slot para hidratar. A lista chega depois da montagem,
    então a geração guarda contra uma abertura nova no meio. */
 void recoverActivitySlots({
  root:$('#messages'),
  ranges:turnRanges,
  list:()=>typeof window.desk?.activityList==='function'?window.desk.activityList():null,
  isCurrent:()=>slotsGeneration===historySlotsGeneration&&S.currentSession===sessionAtRender,
  conversationId:sessionAtRender||'',
  dispatch:detail=>window.dispatchEvent(new CustomEvent('desk-activity-slot',{detail})),
 });
 shownHistory.mark(historyId);
 setChatSearchSource(searchEntries);
}
/**
 * Espera a montagem do histórico e a rolagem do `showHistory` assentarem
 * antes de revelar um resultado de outra conversa (#143).
 * @returns {Promise<void>} ex.: await afterHistoryLayout()
 */
export function afterHistoryLayout(){
 return new Promise(resolve=>{
  if(typeof requestAnimationFrame!=='function'){resolve();return;}
  requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()));
 });
}
/**
 * Rola o histórico até a mensagem que a busca de estudos encontrou (#143).
 * O índice é o mesmo do índice da busca; a casca é formatada antes de rolar
 * para a conversa longa cair no lugar certo (#118). Uma mensagem pode virar
 * mais de uma bolha (fala antes/depois de ferramenta compartilham o índice):
 * o trecho do resultado desempata qual delas contém o achado. Sem bolha exata
 * — índice de fala que o histórico não desenhou — cai na bolha anterior mais
 * próxima em vez de deixar o aluno no fim.
 * @param {unknown} index índice da mensagem de fala (0 é a primeira)
 * @param {unknown} [snippet] trecho do resultado, com `…` nas pontas
 * @returns {boolean} ex.: revealHistoryMessage(239) // true quando a bolha existe
 */
export function revealHistoryMessage(index,snippet){
 return revealMessageBubble($('#messages'),index,snippet,revealInChat);
}
/* As últimas 6 imagens ficam; as mais antigas saem (mesma regra de antes),
   agora também nas imagens de fala do assistente guardadas em `parts`. Roda
   dentro do compute do cache (#120), uma vez por conteúdo. */
function trimHistoryImages(turns){
 let keepUser=6,keepAssistant=6;
 for(let i=turns.length-1;i>=0;i--){
  const images=turns[i].userImages||[];
  if(images.length){
   const kept=[];
   for(let j=images.length-1;j>=0;j--){
    if(keepUser>0){keepUser--;kept.unshift(images[j]);}
   }
   turns[i].userImages=kept;
  }
  const parts=Array.isArray(turns[i].parts)?turns[i].parts:[];
  let assistantImages=[];
  for(let p=parts.length-1;p>=0;p--){
   const part=parts[p];
   if(part.type!=='text'||!Array.isArray(part.images)||!part.images.length)continue;
   const kept=[],keptSources=[];
   for(let j=part.images.length-1;j>=0;j--){
    if(keepAssistant>0){
     keepAssistant--;kept.unshift(part.images[j]);
     if(Array.isArray(part.imageSources))keptSources.unshift(part.imageSources[j]||'');
    }
   }
   part.images=kept;
   if(Array.isArray(part.imageSources))part.imageSources=keptSources;
   assistantImages=kept.concat(assistantImages);
  }
  if(parts.length)turns[i].assistantImages=assistantImages;
 }
 return turns;
}
/* Comandos digitados no composer: não são mensagem — o envio os trata à parte
   (e a fila de "tutor desligado" nunca os guarda como fala). */
const COMPACT_CMD=/^\/compact\b/i,CONFERIR_CMD=/^\/conferir\b/i;
export function isComposerCommand(text){const t=String(text??'').trim();return COMPACT_CMD.test(t)||CONFERIR_CMD.test(t);}
/* `steer` envia com o Pi ocupado (o main manda `streamingBehavior:'steer'`: o Pi
   interrompe o turno e trata a mensagem agora) — só o #prompt (⌘/Ctrl+Enter) e a
   própria fila usam isso; sem steer, ocupado é recusado e quem enfileira é o
   `queue.mjs`. Devolve true quando a bolha saiu — a fila usa isso para decidir se
   o item foi embora. `refs` (fila): manda as referências do snapshot do enqueue
   em vez das páginas abertas agora. `images` explícito pula os atalhos de texto
   (`/compact`, `/conferir`) e não mexe na bandeja. */
/* Envio em preparação (entre o Enviar e o prompt sair): o Parar marca ESTE
   envio e o `send` desiste depois do connect, em vez de deixar o `pi-abort`
   chegar ao serviço sem envio (`_sending===false`) e o prompt sair mesmo
   assim. O id do envio vai no prompt: se o Parar chegar ao serviço antes dele,
   o serviço cancela exatamente esse envio, não o próximo. */
let sendAttempt=null;
export async function send(text,images,options={}){
 if(roundLocked()){
  if(CONFERIR_CMD.test(text.trim()))await conferir();
  else toast(uiMessage('exam.round.noHints'));
  return false;
 }
 /* Menções `@` (#53): a fila leva as do momento do enqueue; o composer, as dos chips agora. */
 const mentionList=Array.isArray(options.mentions)?options.mentions:(images===undefined?mentionIds():[]);
 /* Chip do Quadro (#227): a fila leva o do enqueue; o composer, o de agora. */
 const pieceAsk=options.pieceAsk!==undefined?options.pieceAsk:(images===undefined?pieceAskPayload():null);
 /* Steer só existe onde o motor oferece (capabilities.steer). Sem ele, ocupado
    é recusado: quem enfileira é o `queue.mjs`/o `#prompt` do main — a Mesa
    nunca finge interromper e reenviar. */
 const steer=options.steer===true&&supportsCapability('steer');
 if(options.steer===true&&!steer&&S.busy){toast(platformKeyText(uiT('send.noSteer')));return false;}
 if(S.busy&&!steer)return false;
 const fromComposer=images===undefined;
 const pending=fromComposer?S.attachments.slice():images;
 const pdfs=Array.isArray(options.pdfs)?options.pdfs:(fromComposer?S.pdfAttachments.slice():[]);
 const notebooks=Array.isArray(options.notebooks)?options.notebooks:(fromComposer?tutorNotebooksSnapshot():[]);/* cartões de caderno do modo mini; o caminho segue escondido ao motor */
 /* Só a página do Ambitus, sem texto, também é envio: ela vai como imagem (#109). */
 if(!text.trim()&&!pending.length&&!pdfs.length&&!notebooks.length)return false;
 if(images===undefined&&COMPACT_CMD.test(text.trim())){if(!supportsCapability('compact')){toast(uiMessage('compact.notAvailable'));
   return false;}if(S.busy){toast(uiMessage('compact.stopFirst'));
   return false;}setComposerText('');save();
  await doCompact(text.trim());
  return false;}
 /* `/conferir` digitado na mão não vai mais para o Pi (evita a captura dupla da
    extensão visual): redireciona para o anexo e devolve a observação como rascunho. */
 if(images===undefined&&CONFERIR_CMD.test(text.trim())){const note=text.trim().replace(/^\/conferir\b/i,'').trim();setComposerText('');save();await conferir();if(note){setComposerText(note);save();}return false;}
 let stage='save',userMessage=null,knownNotSent=false,neverLeft=false;
 const attemptId=globalThis.crypto?.randomUUID?.()||`send-${Date.now()}-${Math.random().toString(36).slice(2)}`;
 const attempt={id:attemptId,stage:'save',cancelled:false,wake:null};
 const cancelled=new Promise(resolve=>{attempt.wake=resolve;});
 sendAttempt=attempt;S.sendAttemptId=attemptId;
 try{
  setBusy(true);
  turnState.promptArmed=true;
  clearTimeout(S.saveTimer);await window.desk.save(layoutSnapshot());
  if(attempt.cancelled){turnState.promptArmed=false;setBusy(false);return false;}
  stage='connect';attempt.stage='connect';
  /* O Parar não espera o connect inteiro (30 s): a corrida devolve o turno à
     interface na hora; a conexão que sobrar termina sozinha. */
  if(await Promise.race([connect().then(()=>true),cancelled.then(()=>false)])===false||attempt.cancelled){turnState.promptArmed=false;setBusy(false);return false;}
  stage='prompt';attempt.stage='prompt';
  /* Armar DEPOIS do connect: com a ponte desligada (`S.connected=false`: queda
     fatal, troca de matéria) o connect recarrega o histórico (`showHistory`) e
     isso desarma o turno; sem rearmar, uma resposta que chega junto do
     `streaming:false` (busy já caído) seria descartada como atraso. */
  turnState.promptArmed=true;
  const pageImages=await notebookPageImages(notebooks,{find:tutorNotebookFind});
  const attachedImages=[...pageImages.map(item=>({dataUrl:item.dataUrl})),...pending.map(item=>typeof item==='string'?item:{dataUrl:item.dataUrl,capturedAt:item.capturedAt,exercise:item.exercise,app:item.app})];
  if((pending.length||pageImages.length)&&!S.supportsImages){turnState.promptArmed=false;setBusy(false);toast(uiMessage('send.needsImages'));return false;}
  /* A referência do turno é a que vai junto, congelada agora: o "Guardar para
     revisar" de uma resposta sobre um exercício do Livros não pode pegar o PDF
     que estiver aberto quando o aluno clicar (#582). */
  const turnRefs=options.refs||refs();
  userMessage=message('user',text,attachedImages.map(item=>typeof item==='string'?item:item.dataUrl),null,pdfs,[],0,'','',notebooks);
  options.onBubble?.(userMessage);
  if(userMessage)/** @type {any} */ (userMessage)._refs=turnRefs.map(ref=>({path:ref.path,page:ref.page}));
  /* A fala do aluno termina aqui: entra na fonte da busca (#122). */
  addChatSearchEntry({text,el:userMessage});
  if(fromComposer&&composerText()===text){setComposerText('');save();}
  const result=await promptWithPassivity({text,refs:turnRefs,images:attachedImages,pdfs:pdfs.map(item=>({name:item.name,path:item.path,pages:item.pages})),notebooks,steer,mentions:mentionList,...(pieceAsk?{pieceAsk}:{}),attemptId},{text,image:attachedImages.length>0});
  if(result?.sent===false){knownNotSent=result.retryable===true;neverLeft=result.notSent===true;throw Error(result.error||uiMessage('send.refused'));}
  if(fromComposer){clearAttachments(pending,pdfs);releaseTutorNotebooks(notebooks);clearMentions(mentionList);if(pieceAsk)clearPieceAsk(pieceAsk);}
  /* `streaming` só libera o composer quando o Pi DISSE que não está no turno.
     Estado desconhecido (a leitura falhou depois do aceite) NÃO é envio falho:
     o item sai da fila e o aviso aparece — quem fecha o turno, nesse caso, são
     os eventos do Pi (ou o erro de conexão). */
  if(result?.streaming===false)setBusy(false);
  if(result?.warning)toast(result.warning);
  return true;
 }catch(e){
  const safe=stage==='save'||stage==='connect'||knownNotSent;
  if(safe)turnState.promptArmed=false;
  if(knownNotSent||neverLeft)userMessage?.remove();
  if(fromComposer&&!composerText()){setComposerText(text);save();}
  options.onFailure?.(safe);
  setBusy(false);
  /* O Parar do usuário já tem a resposta na tela (o turno fecha e, com fila,
     o aviso da faixa); repetir a causa como erro só apaga esse aviso (#1). */
  if(!attempt.stopped)toastFailure(e);
  return false;
 }finally{
  if(sendAttempt===attempt)sendAttempt=null;
  if(S.sendAttemptId===attemptId)S.sendAttemptId='';
 }
}
export async function conferirGeogebra(){
 if(S.busy||S.connecting||S.switching)return;
 /* O applet manual continua na aba GeoGebra; o que depende do agente (a
    ferramenta geogebra) só existe onde o motor oferece. */
 if(!supportsCapability('geogebra')){toast(uiMessage('ggb.notAvailable'));return;}
 if(!S.connected){toast(uiMessage('ggb.callTutor'));return;}
 if(!S.supportsImages){toast(uiMessage('ggb.noImages'));return;}
 let bubble=null,typed='',refused=false;
 try{
  setBusy(true);
  const shot=await window.desk.ggbShot();
  typed=composerText();
  const note=typed.trim();
  const title=uiT('menu.checkGeogebra');
  const label=note?`${title}\n${note}`:title;
  bubble=message('user',label,[shot.dataUrl]);
  addChatSearchEntry({text:label,el:bubble});
  setComposerText('');save();
  const text=note||await tutorText('ggb.checkPrompt');
  const result=await promptWithPassivity({text,refs:refs(),images:[{dataUrl:shot.dataUrl}]},{text:note,image:true});
  if(result?.sent===false){refused=result.retryable===true;throw Error(result.error||uiMessage('send.refused'));}
  if(result?.streaming===false)setBusy(false);
  if(result?.warning)toast(result.warning);
 }catch(e){
  if(refused)bubble?.remove();
  if(typed&&!composerText()){setComposerText(typed);save();}
  setBusy(false);toastFailure(e);
 }
}
installAttachmentListeners();
installQuoteListeners(send);
window.addEventListener('desk-review-prompt',event=>markPassivityRedo(/** @type {CustomEvent} */ (event).detail==='redo'));
/* Fatos que a fila consulta (via `mayAdvanceQueue` em state.mjs): o
   cancelamento é do turno (some no turno novo / no comando do usuário) e a
   incerteza é da conversa (o host a mantém até outra conversa). */
window.addEventListener('desk-stop',()=>{
 settlePassivity(false);
 turnState.stoppedTurn=true;S.turnCancelled=true;if(turnState.turnLog)settleTurn({reason:'stopped'});
 /* Parar é decisão da pessoa: o envio em voo não vira aviso de erro depois.
    Sem a marca, o catch do `send` mostrava "Chamada ao tutor cancelada" e
    trocava o aviso "a fila ficou segurada" da faixa (#1). */
 if(sendAttempt)sendAttempt.stopped=true;
 /* Envio ainda no connect do renderer: aborta o connect e não deixa o prompt
    sair depois. O serviço recebe o mesmo id e desiste se o prompt já foi. */
 if(sendAttempt&&sendAttempt.stage!=='prompt'){
  sendAttempt.cancelled=true;sendAttempt.wake?.();
  const attempt=sendAttempt;
  setBusy(false);turnState.promptArmed=false;
  if(attempt.stage==='connect')cancelConnect().catch(()=>{});
 }
});
/* Troca REAL de conversa fecha o turno vivo; a adoção do caminho de sessão que
   o host cria no primeiro envio (`S.currentSession` sai de vazio) não pode
   matar o turno em curso. `showHistory` também recolhe antes de recarregar. */
window.addEventListener('desk-conversation-changed',()=>{
 /* O ledger local é do turno/conversa anterior: troca real ou recarga do
    histórico zera o escopo cruzado. A proteção de Parar da MESMA conversa
    segue de pé (nada aqui é limpo por turno novo). */
 resetRetiredLedgers();
 if(!turnState.turnLog)return;
 if(!turnState.turnConversation){turnState.turnConversation=S.currentSession||null;return;}
 if(S.currentSession&&S.currentSession!==turnState.turnConversation)settleTurn({reason:'switched'});
});


/* Limite do grátis no turno: diário, faixa e aviso com a frase da conta de
   agora, e a saída logo abaixo da faixa. `saved` é o `opencodeStatus().saved`
   (chave do Zen guardada); sem ele, a conta pode não existir e o diálogo de
   login e chave é a saída. A sessão continua usável: nada aqui mexe em busy,
   conexão ou fila — o `agent_settled` (isError) já encerra o turno. */
function freeLimitDiaryStep(reason){
 if(!turnState.turnLog)return null;
 const error=worklog.addError(turnState.turnLog,uiText(String(reason)));
 if(!error)return null;
 const seg=openSegment();
 timeline.addStep(seg,error.id);
 renderSegment(seg,{live:!seg.closed,isFreeLimit:true});
 return {error,seg};
}
export async function paintFreeLimitTurn(reason){
 turnState.turnFreeLimit=true;
 /* O passo de erro entra no diário ANTES da consulta da conta (#145): o
    `agent_settled` do mesmo 429 pode recolher o turno durante o `await`, e o
    segmento ainda vazio era descartado — sobrava só o aviso, sem registro. */
 const diary=freeLimitDiaryStep(reason||uiMessage('opencode.event.freeLimit'));
 /* O `await` abre uma janela: se o aluno trocar de modelo ou um turno novo
    começar nela, o aviso velho aparecia depois do `hide` (#118 item 7). Sem
    segundo aviso — o velho só não volta. */
 const runId=turnState.turnRunId,session=S.currentSession,model=S.choice?.model;
 let saved=false;
 try{saved=!!(await window.desk.opencodeStatus())?.saved;}catch{/* sem conta legível: vale como sem chave */}
 if(S.currentSession!==session||turnState.turnRunId!==runId||S.choice?.model!==model)return;
 const text=uiMessage(freeLimitMessageKey({saved}));
 /* Turno ainda vivo: o detalhe acompanha a variante da conta (entrar × outro
    modelo). Já recolhido, fica a frase do evento, que é a que o 429 trouxe. */
 if(diary&&!diary.seg.closed){
  diary.error.error=uiText(String(text));
  renderSegment(diary.seg,{live:true,isFreeLimit:true});
 }
 /* O aviso fica até o próximo turno e já diz tudo: toast e faixa repetiriam a
    mesma frase, cortada na faixa (rodada 2 da auditoria, D1). */
 showFreeLimitNote({saved});
}
const chatEvents=createChatEvents({paintFreeLimitTurn});
window.desk.onEvent(event=>chatEvents.handleChatEvent(event));
installDialogListeners();
installAssetListeners();
/* Um desfecho atrasado da conversa antiga não monta/atualiza cartão na nova. */
window.desk.onCard(payload=>{if(payload?.conversationId&&payload.conversationId!==S.currentSession)return;cardBoard.handle(payload);});
