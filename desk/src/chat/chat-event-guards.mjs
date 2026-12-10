// @ts-check
import {S} from '../state.mjs';
import {openTurnLog} from './chat-turn.mjs';
import {retiredHostRuns,retiredTurnTools,turnState} from './chat-turn-state.mjs';

/* Guardas de evento do turno: o que pode pintar, o que é atraso de outra
   geração/mensagem e o recolhimento de identidades. Mora aqui (não no
   chat-turn.mjs) porque o arquivo do turno bateu no teto de linhas do
   file-size com as guardas da #820/#825/#829 somadas; o comportamento é
   o mesmo, só mudou de módulo. `openTurnLog` volta do chat-turn.mjs
   (ciclo só de declaração de função, como os demais do renderer). */

/* Evento atrasado de turno encerrado/trocado: nada pinta no DOM. O `runId`
   (quando existe) distingue gerações; `turnClosed` cobre hosts sem id. Sem
   `agent_start` (Pi que abre direto na mensagem), só evento de TRABALHO
   (pensamento/ferramenta) abre a rodada enquanto o app está ocupado — um turno
   só de texto continua sem diário, como sempre. Depois de recolher
   (Parar/erro/atraso) o `busy` já caiu e o evento é descartado. */
function opensTurn(e){
 if(e.type==='tool_execution_start')return true;
 if(e.type!=='message_update')return false;
 const kind=e.assistantMessageEvent?.type;
 return kind==='thinking_start'||kind==='thinking_delta'||kind==='toolcall_end';
}
function staleEvent(e){
 if(e?.stale===true)return true;
 if(retiredToolEvent(e))return true;
 /* Update depois do `message_end` da mensagem: a fala já assentou e um
    delta reentregue só mutaria a bolha fechada com o pedaço velho. Vale
    só para a MESMA mensagem encerrada (mesmo messageId, ou sem messageId
    e sem mensagem nova aberta): mensagem nova com identidade própria,
    chegando sem `message_start` (host que abre direto pelo delta ou pelo
    fim), é adotada — a marca cai, a identidade vira a dela e os updates
    seguintes voltam a valer. O `message_start` seguinte segue zerando a
    marca pelo caminho normal. */
 if(turnState.messageEnded){
  const citada=e?.assistantMessageEvent?.messageId??(e?.type==='message_end'?e?.message?.id:null);
  const encerrada=turnState.assistantId;
  if(citada!=null&&encerrada!=null&&String(citada)!==String(encerrada)&&(e?.type==='message_update'||e?.type==='message_end')){
   turnState.messageEnded=false;
   turnState.assistantId=citada;
  }else if(e?.type==='message_update')return true;
 }
 if(turnState.stoppedTurn)return true;
 /* Identidade de OUTRA mensagem: o update (ou o `message_end`) cita um
    `messageId` diferente da mensagem aberta agora. Sem runId/conversationId
    (caminho Pi) é o único sinal de que o evento é de outro turno — depois
    da troca de conversa, ele nasceria como bolha estranha na tela nova.
    Sem mensagem aberta (`assistantId` nulo) o evento segue: é o host que
    abre direto pelo delta ou pelo fim. */
 const foreignId=e?.assistantMessageEvent?.messageId??(e?.type==='message_end'?e?.message?.id:null);
 if(foreignId!=null&&turnState.assistantId!=null&&String(foreignId)!==String(turnState.assistantId))return true;
 const eventRun=e?.runId??e?.hostRun??null;
 if(eventRun!=null&&retiredHostRuns.has(String(eventRun)))return true;
 if(turnState.turnClosed===false)return eventRun!=null&&turnState.turnRunId!=null&&eventRun!==turnState.turnRunId;
 const tracked=e.type==='message_start'||e.type==='message_end'||e.type==='tool_execution_end'||e.type==='message_update'||e.type==='tool_execution_start';
 if(!tracked)return false;
 if(!turnState.promptArmed&&!S.busy)return true;
 if(opensTurn(e))openTurnLog();
 return false;
}
/* `agent_start` reentregue no meio do turno aberto: transporte que repete o
   começo (reconexão/replay) não pode reiniciar os buffers com a fala em
   voo — apagar a identidade da mensagem aberta cega o guarda de mensagem
   estrangeira e o `message_end` atrasado de outro turno pinta na conversa
   atual (corrida do hunt-chat-troca no CI). Sem corrida citada de um dos
   lados não há prova de turno novo: sem etiqueta (caminho Pi) a reentrega é
   indistinguível do começo, e começar de novo custaria a fala em voo.
   Corrida citada e diferente é turno novo de verdade (steer): reinicia. */
function staleStart(e){
 const startRun=e?.runId??e?.hostRun??null;
 if(turnState.turnClosed!==false)return false;
 /* Sem mensagem posta não há fala em voo para proteger: aceitar o start
    não apaga nada e um turno novo cujo `agent_end` anterior se perdeu abre
    na hora, em vez de ficar descartado até o primeiro `message_start`. */
 if(turnState.assistantId==null)return false;
 if(startRun!=null&&turnState.turnRunId!=null)return String(startRun)===String(turnState.turnRunId);
 return true;
}
/* `agent_settled` de OUTRO turno: o fecho atrasado do turno cancelado pode
   chegar depois do `agent_start` do seguinte (o Parar acorda o prompt antes
   de o evento atravessar o host) e não pode recolher o turno novo — busy,
   diário e fila são dele. O fecho do PRÓPRIO turno segue valendo mesmo com
   `stoppedTurn` e run aposentado: é ele que libera o composer no cancelamento. */
function staleSettled(e){
 const eventRun=e?.runId??e?.hostRun??null;
 /* Fecho duplicado do MESMO turno: o run já foi recolhido (`settleTurn`
    aposenta) e o turno fechou — o segundo `agent_settled` não emite
    `desk-idle`/`desk-held` de novo sobre a fila. O fecho próprio do
    cancelamento segue valendo: nesse caminho o Parar já recolheu com
    `stoppedTurn` de pé, e é o settled dele que libera o composer. */
 if(turnState.turnClosed&&!turnState.stoppedTurn&&eventRun!=null&&retiredHostRuns.has(String(eventRun)))return true;
 return turnState.turnClosed===false&&eventRun!=null&&turnState.turnRunId!=null&&eventRun!==turnState.turnRunId;
}
/* Id de ferramenta citado por um evento que já pertence a um turno recolhido:
   a pintura atrasada não pode reaproveitar a identidade (N1). */
function retiredToolEvent(e){
 const direct=String(e?.toolCallId??'');
 if(direct&&retiredTurnTools.has(direct))return true;
 const call=e?.assistantMessageEvent?.toolCall;
 if(call?.id!=null&&retiredTurnTools.has(String(call.id)))return true;
 const content=e?.message?.content;
 if(Array.isArray(content)){
  for(const part of content){
   if(part?.type==='toolCall'&&part.id!=null&&retiredTurnTools.has(String(part.id)))return true;
  }
 }
 return false;
}

/* Aposenta os ids de ferramenta do turno recolhido: um evento atrasado que os
   cite não volta a pintar aqui (N1). Teto para não crescer sem fim. */
function retireTurnTools(){
 const add=id=>{
  const value=String(id??'');
  if(!value)return;
  retiredTurnTools.add(value);
  while(retiredTurnTools.size>256)retiredTurnTools.delete(retiredTurnTools.values().next().value);
 };
 if(turnState.turnLog)for(const step of turnState.turnLog.steps||[])if(step?.id!=null)add(step.id);
 for(const id of turnState.turnActivityCalls)add(id);
}
/* A corrida recolhida também é conhecida pelo carimbo do host: um evento
   atrasado que a cite é descartado mesmo com o turno novo ainda sem
   `agent_start`. Só identidade, nunca texto. */
function retireHostRun(){
 if(turnState.turnRunId==null)return;
 const value=String(turnState.turnRunId);
 if(!value)return;
 retiredHostRuns.add(value);
 while(retiredHostRuns.size>64)retiredHostRuns.delete(retiredHostRuns.values().next().value);
}

export {staleEvent,staleStart,staleSettled,retireTurnTools,retireHostRun};
