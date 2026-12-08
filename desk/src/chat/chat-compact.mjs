// @ts-check
/* O comando /compact e a falha da compactação (#599). A frase do catálogo já
   diz a saída; a linha do histórico é o mesmo cartão de erro do diário, e o
   toast não repete. Saiu de `chat.mjs` para caber o teto de linhas. */
import {$,S,toast,toastFailure,activity,refreshMeter,connect,supportsCapability,revealInChat} from '../state.mjs';
import {t as uiT} from '../ui-text.mjs';
import {message as uiMessage} from '../i18n.mjs';
import * as worklog from '../worklog/worklog.mjs';
import * as timeline from '../timeline.mjs';
import {createWorkLogView} from '../worklog/worklog-view.mjs';
import {openSegment,renderSegment} from './chat-turn.mjs';
import {turnState} from './chat-turn-state.mjs';

/* #599: a compactação que falha deixa uma linha só, no histórico. O toast
   cobria a linha e repetia a mesma frase; a linha da faixa não cabe inteira
   (a saída ficava cortada), então o aviso vira o mesmo cartão de erro do
   diário, que quebra o texto e fica. Vale para o automático e o `/compact`. */
export function showCompactionFailure(){
 activity('');
 const line=uiT('tutor.error.diary',{reason:uiMessage('opencode.compact.failed')});
 if(turnState.turnLog){
  const error=worklog.addError(turnState.turnLog,line);
  if(error){
   const seg=openSegment();
   timeline.addStep(seg,error.id);
   renderSegment(seg,{live:!seg.closed});
  }
  return;
 }
 const log=worklog.createLog(0);
 const step=worklog.addError(log,line,Date.now());
 worklog.finishLog(log,{now:0,reason:'compaction'});
 const view=createWorkLogView();
 view.render({steps:[step],startedAt:log.startedAt,endedAt:log.endedAt,reason:'compaction',text:''},{live:false,hasAnswer:false});
 $('#messages').append(view.el);
 revealInChat(view.el);
}

export async function doCompact(text){
 if(!supportsCapability('compact')){toast(uiMessage('compact.notAvailable'));return;}
 if(S.busy){toast(uiMessage('compact.stopFirst'));return;}
 const instructions=text.replace(/^\/compact\b/i,'').trim();
 /* Tutor desligado: chama pelo mesmo caminho do envio, para a coluna escrever
    o estado — o `/compact` não repete a falha num aviso (#27). */
 if(!S.connected){try{await connect();}catch(e){toastFailure(e);return;}}
 try{activity(uiMessage('compact.working'));const result=await window.desk.compact(instructions);
  const before=Number(result?.tokensBefore)||0;
  toast(before?uiMessage('compact.doneTokens',{tokens:before}):uiMessage('compact.done'));
  activity('');refreshMeter();
 }catch(e){
  activity('');
  /* O IPC devolve o `Error` sem as propriedades; a frase do catálogo é a
     identidade estável da falha de compactação do OpenCode (#599). */
  const compactFailed=S.engine==='opencode'&&String(e?.message||'')===uiMessage('opencode.compact.failed');
  if(e?.code==='OPENCODE_COMPACT_FAILED'||compactFailed){showCompactionFailure();return;}
  toast(e.message);
 }
}
