// @ts-check
import * as queue from './queue/queue.mjs';
import {readableMath} from './readable-math.mjs';
import {refreshSessionName} from './session-labels.mjs';
import {$,S,toast,toastFailure,connectionState,layoutSnapshot,fillSessions,sessionNameParts,applyStudy,connect,invalidateConnect,loadCourse} from './state.mjs';
import {setLegacySession,visibleEngines} from './visible-engines-ui.mjs';
import {resetAttachments,restoreAttachments,holdTray,showHistory} from './chat/chat.mjs';
import {setResumeRecord} from './resume.mjs';
import {t,text as translate,formatDate} from './ui-text.mjs';
import {shortModelName} from './model-picker.mjs';
import {closeTutorPops} from './tutor/tutor-header.mjs';
import {foundSpeech} from './tutor/session-switcher.mjs';
import {sessionEngine} from './engine-facts.mjs';
import {createSessionSwitch,leftBehind} from './session-switch.mjs';
import {displayUserText} from '../text.mjs';
import {composerField,composerText,setComposerText} from './composer/composer-field.mjs';

/* Uma troca de sessão por vez (#87): dois cliques rápidos criam um destino
   só; o segundo avisa e não cria outro. */
const sessionSwitch = createSessionSwitch();

/* Conversas da matéria: sessão nova (Pi ou Claude), abrir uma conversa e a
   lista do popover.
   Saiu do main.mjs na #43 fase 2; quem liga os eventos continua lá. */

/* Sessão nova (cabeçalho do tutor): o menu do `#new-session` escolhe o motor
   SÓ da sessão que nasce — a atual continua no motor dela. A escolha do item é
   a confirmação; a sessão atual fica salva. O host devolve os metadados do
   motor criado e o `fillSessions` reajusta título/capacidades. */
/** A troca de sessão está bloqueada por turno, troca ou outra sessão nova em
 * curso? Não conta `S.connecting`: quem descarta o voo (botão Começar) pergunta
 * antes de descartar, para a recusa não apagar o estado da sessão viva.
 * @returns {boolean}
 * @example if (sessionSwitchBlocked()) return newSession(engine); // só o aviso
 */
function sessionSwitchBlocked(){return !!(S.busy||S.switching||sessionSwitch.inFlight);}

async function newSession(options){
 if(sessionSwitchBlocked()||S.connecting){toast(t('session.waitCalling'));return;}
 /* Sem motor pedido, o host escolhe o instalado (#93); um motor explícito
    continua sendo a escolha do item de menu. `carryFrom` leva o digest da
    sessão antiga (#87) e é sempre explícito no par motor + origem. */
 const request=options&&typeof options==='object'?options:{engine:options};
 let engine=request.engine??null;
 if(engine!=null)engine=sessionEngine(engine);
 /* D4=A: fila, rascunho e anexos ficam na conversa antiga; a nova começa
    vazia. Mede antes de trocar, que é quando eles ainda estão aqui. */
 const carried=request.carryFrom||null;
 const stayedBehind=carried?leftBehind({queued:queue.pendingCount(),draft:composerText()||'',attachments:S.attachments.length+S.pdfAttachments.length}):[];
 const outcome=await sessionSwitch.run(async()=>{
  try{
   clearTimeout(S.saveTimer);await window.desk.save(layoutSnapshot());
   holdTray(true);
   const data=await window.desk.newSession(request.roundExamId?{roundExamId:request.roundExamId}:carried?{engine,carryFrom:carried,mode:request.mode||'digest'}:engine);
   S.connected=false;invalidateConnect();setLegacySession(false);
   if(data.workspace){$('#messages').replaceChildren();await loadCourse(data);}
   else fillSessions(data);
   connectionState('');
   if(!data.workspace){
    applyStudy(data.state?.study);
    setComposerText(data.state?.draft||'');
    $('#messages').replaceChildren();
    /* Cache do descritor antes do connect: offline/sem login, a conversa Claude
       continua visível (nada de cair para o Pi). */
    if((Array.isArray(data.messages)&&data.messages.length)||data.cards?.length)showHistory(Array.isArray(data.messages)?data.messages:[],data.cards||[],data.historyIdentity);
    resetAttachments();
    queue.adopt(data.pending);
    restoreAttachments(data.pending);
    setResumeRecord(data.resume);
   }
   holdTray(false);
   await connect();
   return true;
  }catch(e){toastFailure(e);return false;}
  finally{if(S.trayMoving)holdTray(false);}
 });
 if(outcome.duplicate){toast(t('session.waitCalling'));return;}
 if(!outcome.value)return;
 if(stayedBehind.length)toast(`${t('session.started')} ${t('session.carryLeftBehind')}`);
 else toast(t('session.started'));
 /* Quem abriu pelo teclado não pode recomeçar do topo da ordem de Tab. */
 if(document.activeElement===document.body)composerField()?.focus();
 return true;
}
/* Continuar a conversa aberta em outro motor (#87): a sessão nova leva o
   digest da antiga e a antiga continua na lista, sem escrita. */
function continueSession(engine){
 return newSession({engine,carryFrom:S.currentSession});
}
/* Sessões da matéria: o título do cabeçalho abre a lista com título, data,
   trecho e a linhagem quando há. A escolha salva e
   restaura rascunho, fila e anexos como sempre, e nada é enviado sozinho.
   Leitura pura: a lista não renomeia nem apaga (a biblioteca, no rodapé, faz). */
async function openConversation(file){
 if(!file||file===S.currentSession)return false;
 if(S.busy||S.connecting||S.switching){toast(t('session.waitConnecting'));return false;}
 try{
  clearTimeout(S.saveTimer);await window.desk.save(layoutSnapshot());
   holdTray(true);
   const data=await window.desk.openSession(file);
   S.connected=false;invalidateConnect();setLegacySession(false);
  if(data.workspace){$('#messages').replaceChildren();await loadCourse(data);}
  else fillSessions(data);
  connectionState('');
  if(!data.workspace){
   applyStudy(data.state?.study);
   setComposerText(data.state?.draft||'');
   $('#messages').replaceChildren();
   if((Array.isArray(data.messages)&&data.messages.length)||data.cards?.length)showHistory(Array.isArray(data.messages)?data.messages:[],data.cards||[],data.historyIdentity);
   resetAttachments();queue.adopt(data.pending);restoreAttachments(data.pending);setResumeRecord(data.resume);
  }
  holdTray(false);
  /* Motor antigo: histórico legível, sem connect e sem composer (#release OpenCode). */
  if(!visibleEngines().includes(S.engine)){setLegacySession(true);return true;}
  await connect();
  return true;
 }catch(e){toastFailure(e);return false;}
 finally{if(S.trayMoving)holdTray(false);}
}
function conversationWhen(value){
 const stamp=Number(value)||0;if(!stamp)return '';
 const date=new Date(stamp),today=new Date();
 const sameDay=date.toDateString()===today.toDateString();
 return formatDate(date,sameDay?{hour:'2-digit',minute:'2-digit'}:{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
}
/* Rótulo do motor na lista (#57): o OpenCode e o Pi antigo, só para a
   linhagem ("continua de Pi"). Sessão de motor antigo sem rótulo: o título
   fica limpo. */
const ENGINE_LABEL_KEYS={opencode:'engine.opencode',pi:'engine.legacyPi'};
function conversationEngineLabel(engine){return Object.hasOwn(ENGINE_LABEL_KEYS,engine)?t(ENGINE_LABEL_KEYS[engine]):'';}
/* O modelo da sessão pelo nome curto do catálogo ("GPT-5 mini"); fora do
   catálogo, o id depois do provedor. "default" e vazio não dizem nada. */
function conversationModel(model){
 const raw=String(model||'');if(!raw||raw==='default')return '';
 const cut=raw.indexOf('/'),provider=cut>0?raw.slice(0,cut):'',id=cut>0?raw.slice(cut+1):raw;
 const catalog=/** @type {Array<{id:string,provider:string,name?:string}>} */ (S.modelCatalog||[]);
 const hit=catalog.find(m=>m.id===id&&(!provider||m.provider===provider));
 return hit?shortModelName(translate(String(hit.name||hit.id))):id;
}
function fallbackConversations(){
 return S.sessions.map((/** @type {any} */ session)=>({id:session.path,title:session.label,preview:session.preview,at:session.started,engine:session.engine,origin:session.origin,model:session.model}));
}
async function renderConversations(){
 const list=$('#conv-list');if(!list)return;
 /* Falha registrada, não engolida (#706-4): o motivo vai para o desk.log e o
    desfecho vira aviso; o fallback abaixo continua valendo. */
 const consultConversations=async()=>{
  try{
   if(typeof window.desk.conversations==='function')return{response:await window.desk.conversations(),failed:false};
  }catch(error){
   try{window.desk.logError?.(`conversations: ${error?.message||error}`)?.catch?.(()=>{});}catch{}
  }
  return{response:null,failed:true};
 };
 /** @type {unknown} */
 let response;
 /** @type {boolean} */
 let failed;
 for(;;){
  const courseId=S.currentCourseId,sessions=S.sessions;
  ({response,failed}=await consultConversations());
  if(courseId===S.currentCourseId&&sessions===S.sessions)break;
 }
 if(failed)toast(t('session.loadFailed'));
 /* Vazio legítimo ≠ falha (#690-1): o host respondeu sem conversa alguma e a
    lista mostra o estado vazio; o fallback em memória é só para a falha do IPC
    (response null), que não pode ressuscitar conversa já apagada. */
 const items=Array.isArray(response)?response:fallbackConversations();
 list.replaceChildren();
 if(!items.length){const empty=document.createElement('p');empty.className='conv-empty';empty.textContent=t('session.empty');list.append(empty);return;}
 for(const item of items){
  const name=sessionNameParts({label:String(item.title||item.label||''),path:item.path||item.id});
  /* O preview guardado é a mensagem enviada ao motor (com `[Contexto da
     Mesa]`); a lista mostra a fala do aluno (#165). */
  const entry={...item,id:String(item.id||item.path||''),title:name.name,named:name.subject||!name.when,preview:readableMath(displayUserText(String(item.preview||''))),engine:item.engine||S.engine,at:Number(item.at||item.started||0)};
  const button=document.createElement('button');
  button.type='button';button.className='conv-row'+(entry.id===S.currentSession?' current':'');
  button.dataset.id=entry.id;
  /* Título e "atual" na primeira linha, data à direita, prévia embaixo
     (painel de busca, session-switcher.mjs). `data-text` guarda o texto para o
     destaque da busca. */
  const line=document.createElement('span');line.className='conv-line';
  const head=document.createElement('span');head.className='conv-title';head.textContent=entry.title;head.dataset.text=entry.title;
  line.append(head);
  if(entry.id===S.currentSession){const tag=document.createElement('span');tag.className='conv-tag';tag.textContent=t('header.sessionsCurrent');line.append(tag);}
  /* Data e motor (o motor só quando não é o padrão): título renomeado na
     biblioteca não leva mais a data no rótulo. Sem assunto o nome já traz a
     data e a hora ("Sessão de 10/10, 13:27"): a meta não a repete. */
  const from=entry.origin?conversationEngineLabel(entry.origin.engine):'';
  const lineage=from?t('session.continuesFrom',{engine:from}):'';
  /* O motor só aparece quando não é o OpenCode, o de hoje (sessão de outro
     motor): "OpenCode" em toda linha era ruído. */
  const engine=entry.engine==='opencode'?'':conversationEngineLabel(entry.engine);
  const meta=document.createElement('span');meta.className='conv-meta';meta.textContent=[entry.named?conversationWhen(entry.at):'',conversationModel(item.model),engine,lineage].filter(Boolean).join(' · ');meta.hidden=!meta.textContent;
  button.append(line,meta);
  let previewText='';
  /* A prévia só entra quando acrescenta algo: o título que o host monta já é o
     começo dela (a mesma frase cortada em 40 e em 48 caracteres), e repeti-lo
     em outra linha é ruído (#23). */
  const lead=entry.title.replace(/…$/,'').trim();
  if(!entry.preview||!lead||!entry.preview.startsWith(lead)){
   previewText=entry.preview||t('session.noPreview');
   const preview=document.createElement('span');preview.className='conv-preview';preview.textContent=previewText;preview.dataset.text=previewText;
   button.append(preview);
  }
  button.dataset.search=[entry.title,String(item.title||''),previewText,meta.textContent].join(' ');
  button.addEventListener('click',async()=>{const speech=foundSpeech(button);closeTutorPops({restoreFocus:true});await (speech?speech():openConversation(entry.id));});
  list.append(button);
 }
}

/* A conversa vai ao disco um instante depois da resposta: a segunda olhada pega o
   nome que a primeira não achou, e não faz nada quando ele já veio. */
window.addEventListener('desk-idle',()=>void refreshSessionName().then(()=>setTimeout(()=>void refreshSessionName(),1200)));

export {newSession,sessionSwitchBlocked,continueSession,openConversation,renderConversations};
