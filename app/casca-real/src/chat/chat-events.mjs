// @ts-check
import {contentParts} from '../../text.mjs';
import {$,S,toast,activity,activityLive,connectionState,setBusy,refreshMeter,paintComposerSend,applyModelFallback} from '../state.mjs';
import tutorStateCore from '../generated/tutorstate.core.js';
import {t as uiT,text as uiText} from '../ui-text.mjs';
import {message as uiMessage} from '../i18n.mjs';
import {cardToolKind} from '../cards/toolnames.mjs';
import {deskErrorIsFatal} from '../error-detail.mjs';
import * as worklog from '../worklog/worklog.mjs';
import * as timeline from '../timeline.mjs';
import {activityDetailsOf,appendAssistantDelta,assistantAnchorAfter,closeSegment,declareTool,ensureActivitySlot,ensureAssistantId,markRefusedTurn,nextAssistantId,openSegment,openTurnLog,paintLive,paintMarkedPageImages,rememberToolAnchors,renderSegment,renderTurn,resetAssistantBlock,resetAssistantBuffers,scheduleTurn,settleAssistantBlock,settleTurn,staleEvent,staleStart,staleSettled,toolResultFor} from './chat-turn.mjs';
import {assistantAnchors,turnState} from './chat-turn-state.mjs';
import {clearLatestAnswer,markLatestAnswer,message,setMessageModel,setMessageTime,updateMessage} from './chat-message-view.mjs';
import {freeLimitKey} from '../study/free-limit-notice.mjs';
import {showUnpublishedPreview} from './chat-preview-fallback.mjs';
import {recordActivityEnd,recordPreviewEnd} from './chat-preview-publish.mjs';
import {ensureActivityHost} from '../activity-loader.mjs';
import {showDialog,cancelDialogRequest} from './chat-dialogs.mjs';
import {showCompactionFailure} from './chat-compact.mjs';
import {addChatSearchEntry} from './chat-search-view.mjs';
import {connectionNotice} from '../connection-notice.mjs';
import {toolsNotice} from '../context-dock.mjs';
import {settlePassivity} from './passivity-notice.mjs';
import {setComposerText} from '../composer/composer-field.mjs';

/**
 * O despachante dos eventos do turno do tutor (#723): saiu de `chat.mjs`
 * para este módulo, registrado por lá como o `sidechat-requests.mjs` o é
 * pelo lateral. Os buffers do turno seguem em `chat-turn-state.mjs`/
 * `chat-turn.mjs`; a pintura do limite do grátis continua em `chat.mjs` e
 * entra por parâmetro — é a única peça do despacho que mora lá.
 * @param {{paintFreeLimitTurn:(reason?: string)=>Promise<void>}} deps
 * @returns {{handleChatEvent:(event:any)=>void}}
 * @example const {handleChatEvent}=createChatEvents({paintFreeLimitTurn}); window.desk.onEvent(handleChatEvent);
 */
export function createChatEvents({paintFreeLimitTurn}){
/** @param {any} e */
function handleChatEvent(e){
 if(!e||typeof e!=='object')return;
 /* Identidade da conversa: evento explícito de OUTRA conversa (troca de
    matéria/conversa em andamento) é descartado por identidade — nunca pinta
    no DOM da conversa errada. Eventos sem `conversationId` (Pi atual) seguem. */
 /* Antes do descarte: ao trocar de conversa, a falha chega antes de a janela
    mudar para ela, e o aviso já é guardado por conversa. */
 if(e.type==='desk_warn'&&e.code==='OPENCODE_MCP_FAILED'){console.warn('Tutor:',e.message);toolsNotice.failed(e.conversationId||S.currentSession);return;}
 if(e.type==='desk_tools_ready'){toolsNotice.ready(e.conversationId||S.currentSession);return;}
 if(typeof e.conversationId==='string'&&e.conversationId&&S.currentSession&&e.conversationId!==S.currentSession)return;
 if(['agent_start','message_start','message_update','message_end','tool_execution_start','tool_execution_end'].includes(e.type))S.busyStall=0;
 if(e.type==='agent_start'){
  /* Começo repetido do MESMO turno ainda aberto (transporte que reentrega):
     os buffers já têm fala em voo — reabrir apagaria o mapa de blocos e os
     deltas anteriores nasceriam órfãos numa segunda bolha. Turno novo
     (outro run, ou o mesmo depois de recolhido) segue o caminho normal. */
  if(staleStart(e))return;
  turnState.stoppedTurn=false;S.turnCancelled=false;
  turnState.turnRunId=e.runId??e.hostRun??null;
  turnState.turnConversation=S.currentSession||null;
  turnState.promptArmed=true;
  /* `agent_start` aceito é fronteira de turno e limpa sempre — exceto
     quando a mensagem aberta foi preservada através de um recolhimento
     atrasado alheio (`openPreserved`): nesse caso o start é a reentrega do
     turno corrente logo após o fecho alheio, e limpar apagaria a fala em
     voo (corrida do hunt-chat-troca). */
  resetAssistantBuffers(!turnState.openPreserved);
  openTurnLog();
  setBusy(true);paintLive();
 }
 if(e.type==='message_start'&&e.message?.role==='assistant'){
  if(staleEvent(e))return;
  /* O mesmo bloco pode chegar em dois message_start (stream + mensagem final):
     o `id` é a identidade — os blocos de fala ficam por (id, contentIndex) e
     um id novo limpa o mapa. Sem id (o Pi REAL não manda `message.id`), a
     identidade nasce da sequência de `message_start`: uma mensagem que ainda
     não terminou conserva a identidade (re-stream não duplica fala) e o
     `message_end` marca o fim para a próxima abrir a identidade seguinte. */
  const id=e.message.id??null;
  if(id!=null){
   if(turnState.assistantId!==id){turnState.assistantBlocks.clear();assistantAnchors.clear();}
   turnState.assistantId=id;
  }else if(turnState.assistantId==null||turnState.messageEnded){
   nextAssistantId();
  }
  turnState.messageEnded=false;
  turnState.assistant=null;turnState.assistantText='';turnState.assistantKey=null;turnState.assistantEnded=false;
  clearLatestAnswer();
 }
 /* O pedido continua tentando; só o aviso muda. */
 if(e.type==='desk_retry'){connectionNotice.failed(e.message);return;}
 if(e.type==='message_update'&&staleEvent(e))return;
 if(e.type==='message_update'&&e.assistantMessageEvent){
  connectionNotice.restored();
  const ame=e.assistantMessageEvent;
  const blockMessageId=ame.messageId??turnState.assistantId??(ame.contentIndex!=null?ensureAssistantId():null);
  const key=ame.contentIndex!=null?(blockMessageId!=null?`${blockMessageId}#${ame.contentIndex}`:''):'';
  if(ame.type==='thinking_start'){
   if(turnState.turnLog){
    const running=worklog.runningStep(turnState.turnLog);
    if(running?.kind===worklog.STEP.THINKING){
     /* Retry da MESMA rajada reescreve; rajada nova fecha a anterior para não
        fundir dois blocos de pensamento num passo só. */
     if(turnState.thinkingOpenKey!==null&&turnState.thinkingOpenKey===key)worklog.replaceThinking(turnState.turnLog,'',running);
     else worklog.closeThinking(turnState.turnLog);
    }
   }
   turnState.thinkingOpenKey=key;
   openSegment();
   scheduleTurn();
  }else if(ame.type==='thinking_delta'){
   if(turnState.thinkingOpenKey===null)turnState.thinkingOpenKey=key;
   const seg=openSegment();
   const step=worklog.thinkingDelta(turnState.turnLog,ame.delta||'');
   if(step)timeline.addStep(seg,step.id);
   scheduleTurn();
  }else if(ame.type==='thinking_end'){
   if(turnState.turnLog&&typeof ame.content==='string')worklog.replaceThinking(turnState.turnLog,ame.content);
   turnState.thinkingOpenKey=null;
   scheduleTurn();
  }else if(ame.type==='text_start'){
   if(turnState.turnLog)worklog.closeThinking(turnState.turnLog);
   turnState.thinkingOpenKey=null;
   closeSegment();
   resetAssistantBlock(key);
   turnState.assistantEnded=false;
   scheduleTurn();
  }else if(ame.type==='text_delta'){
   if(turnState.turnLog)worklog.closeThinking(turnState.turnLog);
   turnState.thinkingOpenKey=null;
   closeSegment();
   appendAssistantDelta(ame.delta||'',key);
   turnState.assistantEnded=false;
   scheduleTurn();
  }else if(ame.type==='text_end'){
   if(turnState.turnLog)worklog.closeThinking(turnState.turnLog);
   turnState.thinkingOpenKey=null;
   closeSegment();
   if(typeof ame.content==='string'&&ame.content){
    const block=settleAssistantBlock(key,ame.content);
    if(block){
     setMessageTime(block.el,Date.now());
     /* O bloco de fala termina aqui: o texto final entra na busca (#122). */
     addChatSearchEntry({text:ame.content,el:block.el});
    }
   }
   turnState.assistantEnded=true;
   scheduleTurn();
  }else if(ame.type==='toolcall_end'){
   const call=ame.toolCall||{};
   /* O cartão chega pelo `desk-card`; declarar aqui deixaria um passo preso
      (a execução e o fim da ferramenta de cartão também são ignorados) com a
      resposta certa nos argumentos. */
   if(!cardToolKind(call.name)&&call.id!=null&&call.id!=='')declareTool({id:call.id,name:call.name,args:call.arguments,pending:true,contentIndex:ame.contentIndex});
  }
 }
 if(e.type==='message_end'&&e.message?.role==='assistant'){
  if(staleEvent(e))return;
  const {text,images}=contentParts(e.message);
  /* N3: dois `message_end` sem `message_start` não podem reusar a identidade
     já encerrada; id explícito (Claude) continua estável/deduplicado. */
  if(e.message.id==null&&(turnState.assistantId==null||turnState.messageEnded))nextAssistantId();
  const id=e.message.id??turnState.assistantId??nextAssistantId();
  const time=Number(e.message.timestamp)>0?Number(e.message.timestamp):Date.now();
  const model=typeof e.message.model==='string'?e.message.model:'';
  const modelName=typeof e.message.modelName==='string'?e.message.modelName:'';
  const blocks=Array.isArray(e.message.content)?e.message.content:null;
  let painted=false,lastBlock=null;
  if(blocks){
   rememberToolAnchors(blocks,e.message.contentIndexes);
   for(let i=0;i<blocks.length;i++){
    const part=blocks[i];
    if(!part||part.type!=='text')continue;
    const value=part.text;
    if(typeof value!=='string'||!value.trim())continue;
    const contentIndex=e.message.contentIndexes?.[i]??i;
    lastBlock=settleAssistantBlock(id!=null?`${id}#${contentIndex}`:'',value,[],assistantAnchorAfter(contentIndex));
    if(lastBlock){
     setMessageTime(lastBlock.el,time);
     setMessageModel(lastBlock.el,model,modelName);
     addChatSearchEntry({text:value,el:lastBlock.el});
    }
    painted=true;
   }
   if(lastBlock&&images.length)updateMessage(lastBlock.el,lastBlock.text,images);
  }
  if(!painted&&(text||images.length)){
   if(String(text||'').trim())turnState.turnHadAnswer=true;
   if(turnState.assistant&&turnState.assistantKey===null&&turnState.assistant.isConnected&&turnState.assistantEnded){
    const el=turnState.assistant;
    updateMessage(el,text,images);
    setMessageTime(el,time);
    setMessageModel(el,model,modelName);
    addChatSearchEntry({text,el});
   }else{
    const el=message('assistant',text,images,null,[],[],time,model,modelName);
    addChatSearchEntry({text,el});
   }
  }
  turnState.assistant=null;turnState.assistantText='';turnState.assistantKey=null;turnState.assistantEnded=true;turnState.messageEnded=true;turnState.assistantLoose=[];
  markLatestAnswer();
  if(turnState.turnLog){worklog.closeThinking(turnState.turnLog);turnState.thinkingOpenKey=null;scheduleTurn();}
  if(e.message.errorMessage)toast(e.message.errorMessage);
 }
 if(e.type==='tool_execution_start'){
  if(staleEvent(e))return;
  /* #62: o host do quadro tem de estar ligado ANTES do evento `published`, senão o slot nasce parado. */
  if(timeline.isPreviewTool(e.toolName))void ensureActivityHost().catch(()=>{});
  if(cardToolKind(e.toolName)){
   /* O cartão já chegou pelo `desk-card` (o host registra antes de a ferramenta
      voltar); a chamada não vira passo do diário. */
   return;
  }
  const step=declareTool({id:e.toolCallId,name:e.toolName,args:e.args,pending:e.pending===true});
  if(step)renderTurn();
 }
 if(e.type==='tool_execution_end'){
  if(staleEvent(e))return;
  if(cardToolKind(e.toolName))return;
  if(turnState.turnLog){
   const normalized=toolResultFor(e);
   const step=worklog.finishTool(turnState.turnLog,{id:e.toolCallId,result:normalized,isError:e.isError,now:Date.now()});
   const activity=activityDetailsOf(normalized);
   /* #62: prévia limpa publica na hora (slot no ponto da chamada); prévia com
      erro fica para o H4. Revisão de prévia atualiza o MESMO slot. */
   if(timeline.isPreviewTool(e.toolName)&&e.isError!==true)recordPreviewEnd({result:normalized,anchor:timeline.segmentOfStep(turnState.turnTrack,step?.id)?.view?.el||null});
   if(step){
    const seg=timeline.segmentOfStep(turnState.turnTrack,step.id);
    if(seg)renderSegment(seg,{live:!seg.closed});
    if(timeline.isActivityTool(step.toolName)&&!recordActivityEnd({toolCallId:step.id,result:normalized,anchor:seg?.view?.el||null})){
     if(e.isError!==true)turnState.turnPublished=true;
     ensureActivitySlot(step.id,{status:e.isError?'error':'done',...activity});
    }
   }else if(timeline.isActivityTool(e.toolName)&&!recordActivityEnd({toolCallId:e.toolCallId,result:normalized})){
    if(e.isError!==true)turnState.turnPublished=true;
    ensureActivitySlot(e.toolCallId,{status:e.isError?'error':'done',...activity});
   }
   renderTurn();
  }
  if(Array.isArray(e.images)&&e.images.length)paintMarkedPageImages(e.images);
 }
 if(e.type==='auto_retry_start'){
  S.busyStall=0;setBusy(true);
  activityLive(uiMessage('turn.retry',{attempt:e.attempt,max:e.maxAttempts,seconds:Math.ceil((e.delayMs||0)/1000)}));
 }
 if(e.type==='auto_retry_end'&&e.success===false){
  turnState.stoppedTurn=true;
  window.dispatchEvent(new Event('desk-failed'));
  toast(uiMessage('turn.retriesEnded'));
 }
 if(e.type==='agent_settled'&&!staleSettled(e)){
  /* Fecho de outro turno (atrasado): não recolhe o turno aberto nem mexe na
     fila dele (`staleSettled`, chat-turn.mjs). */
  /* `cancelled`/`isError`/`uncertain` (tradução dos motores novos) NÃO são
     sucesso: sem `desk-idle`, a fila não drena; falha/incerteza também seguram
     a fila e a entrega incerta nunca é repetida sozinha. */
  const aborted=turnState.stoppedTurn;turnState.stoppedTurn=false;
  const cancelled=e.cancelled===true||aborted;
  /* Cancelamento não é falha: o `desk-stop` já segurou a fila e avisou; tratar
     `isError` do interrupt como erro geraria um segundo aviso e uma segunda
     guarda. */
  const failed=e.isError===true&&!cancelled;
  const uncertain=e.uncertain===true;
  /* Fatos para a guarda da fila: cancelamento veta o avanço até o turno novo
     (ou o comando explícito do usuário); incerteza veta até outra conversa. */
  if(cancelled)S.turnCancelled=true;
  if(uncertain)S.uncertain=true;
  /* H4: a prévia sem publicação vira quadro só no fim normal do turno;
     Parar/erro limpam o pendente no `settleTurn`. */
  const unpublishedPreview=!turnState.turnPublished?turnState.turnPreview:null;
  const turnConversation=turnState.turnConversation||S.currentSession;
  settlePassivity(turnState.turnHadAnswer&&!cancelled&&!failed&&!uncertain);
  settleTurn({reason:cancelled?'stopped':(failed||uncertain?'error':'')});
  setBusy(false);refreshMeter();
  if(!cancelled&&!failed&&!uncertain)window.dispatchEvent(new Event('desk-idle'));
  else if(failed||uncertain)window.dispatchEvent(new Event('desk-failed'));
  if(unpublishedPreview&&!cancelled&&!failed&&!uncertain){
   void showUnpublishedPreview({previaId:unpublishedPreview.previaId,conversationId:turnConversation,anchor:unpublishedPreview.anchor||null});
  }
  if(cancelled&&!aborted)window.dispatchEvent(new CustomEvent('desk-held',{detail:{message:uiMessage('queue.heldCancelled')}}));
  if(uncertain)toast(uiMessage('turn.uncertain'));
 }
 /* Linha ilegível do Pi (`desk_warn`): a ponte segue viva e o turno também, então
    nada de estado de conexão — o log fica no desk.log (main.cjs) e o console
    guarda o rastro. É só visibilidade — nada aqui mexe em busy, conexão, fila
    nem reenvia; o console genérico continua igual para o que não for
    reconhecido. As ferramentas da Summa fora da conversa (#55) viram aviso
    acima da caixa de mensagem.
    A recusa do
    modelo no turno (#528) é a outra exceção, mas agora PERSISTENTE (#551): a
    frase curta entra no diário do turno recusado, no mesmo bloco "Turno
    interrompido" das outras falhas, e sobrevive a reabrir. O adaptador já
    trocou para o padrão, se houver; o chip muda junto e não há reenvio
    automático. */
 if(e.type==='turn_mark')markRefusedTurn({runId:e.runId,text:uiText(String(e.message||''))});
 if(e.type==='desk_warn'){
  console.warn('Tutor:',e.message);
  if(e.code==='OPENCODE_MODEL_UNAVAILABLE'){
   /* #551: a recusa no turno vira marca no diário, não toast. O chip do
      modelo já muda para a seleção que o aviso carrega — o padrão aplicado
      ou, sem padrão aplicado, o recusado que continua na sessão (#652) —
      então a troca continua visível; a marca diz por que a pergunta ficou
      sem resposta.
      Aviso de catálogo ao abrir (sem `turnId`) não tem turno para marcar e
      segue no toast. */
   applyModelFallback(e.model,e.thinkingLevel||'');
   /* Aviso atrasado (#654): com turnId, a marca vai ao turno (descritor já
      certo no main) e nunca ao toast efêmero — mesmo quando o aluno já
      enviou a pergunta seguinte e a marca não tem onde pintar. */
   if(e.turnId)markRefusedTurn({runId:e.runId,text:uiText(String(e.message||''))});
   else toast(e.message);
  }
  else if(e.code==='OPENCODE_COMPACTED'){toast(e.message);refreshMeter();} // #77: aviso discreto + medidor relido, como o "Resumir agora"
 }
 /* `fatal:false` nativo = a consulta continua utilizável (retry/result à
    frente): o erro fica visível no diário/faixa/toast, mas conexão, busy e
    fila NÃO mudam e o `desk-failed` não sai — o `agent_settled` (isError) é
    quem encerra o turno e segura a fila. Ausente/true preserva o tratamento
    fatal de sempre (Pi e falha de transporte). */
 if(e.type==='desk_error'){
  /* #599: compactação que falha tem um lugar só, o cartão do histórico; o
     toast curto só aparece quando ele não está à vista. */
  if(e.code==='OPENCODE_COMPACT_FAILED'){showCompactionFailure();return;}
  const fatal=deskErrorIsFatal(e);
  if(fatal)turnState.promptArmed=false;
  /* Limite do grátis (429 FreeUsageLimitError): a frase e a saída dependem de
     ter conta — quem já entrou escolhe outro modelo, em vez de ouvir "entre".
     O resto do caminho não muda: diário, faixa e aviso, sem tocar na conexão. */
  if(!fatal&&freeLimitKey(e.message)){void paintFreeLimitTurn();return;}
  let diaryShows=false;
  if(turnState.turnLog){
   /* O código de saída fica no log da Mesa; o diário conta em português. */
   const said=String(e.message||'').includes('tutor.error.stopped')?tutorStateCore.reasonLine(String(e.message)):e.message;
   const error=worklog.addError(turnState.turnLog,uiText(String(said)));
   if(error){
    /* Só conta se o diário vai abrir sozinho (E3: sem resposta parcial);
       recolhido, o motivo ficaria escondido sem o aviso. */
    diaryShows=!turnState.turnHadAnswer&&!String(turnState.turnLog.text||'').trim();
    const seg=openSegment();
    timeline.addStep(seg,error.id);
    renderSegment(seg,{live:!seg.closed});
   }
  }
  /* Queda de verdade: a coluna do tutor escreve o motivo logo abaixo, com as
     saídas — o aviso só repetiria o texto (#27). Erro que não derruba segue
     como aviso, a não ser que o cartão do diário já o mostre (G7 da
     auditoria de UI: sem conexão saía no cartão e no aviso) ou a linha de sem internet já o diga. */
  const noticeShows=!fatal&&connectionNotice.failed(e.message);
  if(!fatal&&!diaryShows&&!noticeShows)toast(e.message);
  if(fatal){
   settlePassivity(false);
   if(turnState.turnLog)settleTurn({reason:'error'});
   S.connected=false;connectionState('error','',e.message);setBusy(false);$('#auto-compact').hidden=true;
   /* O turno morreu sem `agent_end`: a fila tenta o que sobrou agora. */
   window.dispatchEvent(new Event('desk-failed'));
  }else{
   activity(uiT('tutor.error.diary',{reason:uiText(String(e.message))}));
  }
 }
 if(e.type==='extension_ui_request'){
  if(e.method==='notify'){toast(e.message);if(e.notifyType==='error')setBusy(false);}
  else if(['select','confirm','input','editor'].includes(e.method))showDialog(e);
  else if(e.method==='set_editor_text'&&e.text){setComposerText(e.text);paintComposerSend();}
 }
 /* Pedido interativo vencido: o diálogo daquele id sai SEM resposta. */
 if(e.type==='agent_request_cancelled')cancelDialogRequest(String(e.id||''));
}
return {handleChatEvent};
}
