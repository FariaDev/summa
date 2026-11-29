// @ts-check
import {S,capabilities,connectionState,setBusy,toast} from '../state.mjs';
import {message,parseMessage} from '../i18n.mjs';
import {updateMeter,meterUsage} from '../context-meter.mjs';

/* O motivo que o motor devolveu pode já ser mensagem do catálogo ("O tutor parou
   (7)…"): então ela vale sozinha; texto cru entra em "Conexão perdida: …". */
function lostConnection(reason){
 const raw=String(reason??'');
 return parseMessage(raw)?raw:message('tutor.error.lost',{reason:raw});
}
let healthPending=false;
/** Liga a sondagem periódica no boot da janela principal.
 * @example startTutorHealthPolling();
 */
export function startTutorHealthPolling(){setInterval(pollTutorHealth,15000);}
async function pollTutorHealth(){
 if(healthPending||!S.connected||S.connecting||document.hidden)return;
 healthPending=true;
 try{
  if(!S.busy){
   S.busyStall=0;
   try{const data=await window.desk.health();S.healthFails=0;connectionState('online');if(capabilities().contextUsage===true)updateMeter(meterUsage(data));}
   catch(e){S.connected=false;connectionState('error','',lostConnection(e.message));}
   return;
  }
  let data=null;
  try{data=await window.desk.health();}catch{}
  if(!data){
   /* Ocupado: health mudo é a única evidência de ponte morta (o timeout não
      mata mais a conexão) — duas falhas seguidas (30s) destravam a UI. */
   S.healthFails=(S.healthFails||0)+1;
   if(S.healthFails>=2){
    S.healthFails=0;S.connected=false;
    connectionState('error','',message('tutor.error.lostSilent'));setBusy(false);
    toast(message('tutor.stalled'));
   }
   return;
  }
  S.healthFails=0;
  if(capabilities().contextUsage===true)updateMeter(meterUsage(data));
  if(data.isRunning||data.isStreaming||data.isCompacting||data.pendingMessageCount){S.busyStall=0;return;}
  if(!S.busySince||Date.now()-S.busySince<=60000)return;
  S.busyStall++;
  if(S.busyStall>=3){S.busyStall=0;setBusy(false);toast(message('tutor.inactive'));}
 }finally{healthPending=false;}
}
