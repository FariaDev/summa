// @ts-check
/* O comando /compact e a falha da compactação (#599). A frase do catálogo já
   diz a saída; a linha do histórico é o mesmo cartão de erro do diário, e o
   toast só aparece quando o cartão não está à vista. Saiu de `chat.mjs` para
   caber o teto de linhas. */
import {$,S,toast,toastFailure,activity,refreshMeter,connect,supportsCapability,revealInChat,messageScroller} from '../state.mjs';
import {message as uiMessage} from '../i18n.mjs';
import * as worklog from '../worklog/worklog.mjs';
import {createWorkLogView} from '../worklog/worklog-view.mjs';

/* O cartão só conta como aviso se estiver à vista: o tutor pode estar
   recolhido ou a conversa rolada para cima. */
function cardOnScreen(el){
 if(document.body.classList.contains('chat-collapsed'))return false;
 const scroller=messageScroller();
 if(!scroller||!el?.getBoundingClientRect)return false;
 const box=scroller.getBoundingClientRect(),row=el.getBoundingClientRect();
 return row.bottom>box.top&&row.top<box.bottom;
}

/* #599: a compactação que falha deixa uma linha só, no histórico. O toast
   cobria a linha e repetia a mesma frase; a linha da faixa não cabe inteira
   (a saída ficava cortada), então o aviso vira o mesmo cartão de erro do
   diário, que quebra o texto e fica. Vale para o automático e o `/compact`.
   Quando o cartão não está à vista, o toast curto diz onde está a saída. */
export function showCompactionFailure(){
 activity('');
 const log=worklog.createLog(0);
 const step=worklog.addCompactionError(log,uiMessage('opencode.compact.failed'),Date.now());
 worklog.finishLog(log,{now:0,reason:'compaction'});
 const view=createWorkLogView();
 view.render({steps:[step],startedAt:log.startedAt,endedAt:log.endedAt,reason:'compaction',text:''},{live:false,hasAnswer:false});
 $('#messages').append(view.el);
 revealInChat(view.el);
 if(!cardOnScreen(view.el))toast(uiMessage('opencode.compact.failedShort'));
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
  if(compactFailed){showCompactionFailure();return;}
  toast(e.message);
 }
}
