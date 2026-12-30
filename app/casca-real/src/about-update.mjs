// @ts-check
import {$,S,toast} from './state.mjs';
import {openGuide} from './guide-loader.mjs';
import {message as uiMessage} from './i18n.mjs';
import {t,text,formatDate} from './ui-text.mjs';
import {renderAboutLead,renderAboutOrigin,renderAboutUpdate,renderComponentChecking} from './dialogs.mjs';
import {showRows} from './tool-notices.mjs';
import {showStagePanel} from './header-tabs.mjs';
import {isOffline,onOfflineChange} from './offline-state.mjs';
import {refreshInstallerSwitch,setInstallerSwitchSuppressed} from './installer-switch.mjs';
import {appendAboutUpdateSteps,megabytes,mountUpdatePanel,paintUpdateBar,paintUpdatePanel,pillProgressLabel,updateProgressLabels} from './update-progress-ui.mjs';

/** @type {{status:string,version:string,received?:number,declared?:number,reason?:string}|null} */
let activeProgress=null;
let progressStarted=0;
/** @type {ReturnType<typeof updateStateOf>|null} */
let availableState=null;
let updateVersion='';
let updateNotes='',updateSize=0;
let updateNoticeStatus='available';
let applyInFlight=false;
const hasActiveUpdate=()=>!!activeProgress&&activeProgress.status!=='available';

/* Guia, Sobre e aviso de atualização: estado da verificação, componentes,
   abrir o Sobre e a linha da lateral.
   Saiu do main.mjs na #43 fase 2; quem liga os eventos continua lá. */

async function openHelp(section=''){
 const guide=/** @type {any} */ ($('#help-dialog')),id=typeof section==='string'?section:'';
 /* A aba já existe: só vem para a frente, onde estava, a não ser com seção pedida. */
 if(!guide.open||id){
  try{await openGuide(id);}
  catch(error){toast(error?.message||String(error));return;}
 }
 if(guide.open)showStagePanel('guide');
 else guide.showModal();
}
/* "Como funciona" (#90): link curto que abre a seção certa do guia. */
document.addEventListener('click',event=>{
 const link=/** @type {HTMLElement} */ (event.target)?.closest?.('[data-open-guide]');
 if(!link)return;
 event.preventDefault();
 openHelp(String(link.dataset.openGuide||''));
});
/* Sobre: a linha de atualização e o painel "Componentes" são do núcleo
   (`core/dialogsview.bend`); aqui só se liga o updater (IPC do main) e os
   cliques (verificar / Release notes / Atualizar e reiniciar). Node e
   Xournal++ são checados só sob demanda (Verificar agora); a checagem
   automática 1×/dia cobre a Mesa e mantém o aviso no cabeçalho. */
/* A frase "Verificado hoje às 9:40." / "ontem" / "em 12/10" da última checagem,
   já como mensagem (o núcleo a entrega como veio). Sem hora, "" (o núcleo cai
   na versão). A hora segue o idioma da interface. */
function checkedLabel(at){
 const time=Number(at);
 if(!time)return '';
 const when=new Date(time),now=new Date();
 const day=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime();
 const clock=formatDate(when,{hour:'numeric',minute:'2-digit'});
 const diff=Math.round((day(now)-day(when))/86400000);
 if(diff===0)return uiMessage('update.checked.today',{time:clock});
 if(diff===1)return uiMessage('update.checked.yesterday',{time:clock});
 return uiMessage('update.checked.date',{date:formatDate(when,{day:'2-digit',month:'2-digit'}),time:clock});
}
function updateStateOf(result){
 /* "Atualizada." esconde a troca para o instalador (oferece a mesma versão);
    qualquer outro resultado libera a oferta de novo. */
 setInstallerSwitchSuppressed(result?.status==='current');
 syncUpdateNotice(result);
 if(result?.status==='update'){
  offlinePainted=false;
  const version=String(result.version||''),url=String(result.url||'');
  if(result.size>0)return {$:'UpdateAvailable',version,url,size:megabytes(result.size)+' MB'};
  return {$:'UpdateReady',version,url,notes:String(result.notes||'').replace(/\s+/g,' ').trim().slice(0,400)};
 }
 /* #21: instalação do repositório antigo não recebe as tags do Summa — o
    Sobre manda reinstalar no lugar do botão que recusaria. */
 if(result?.status==='legacy-origin'){offlinePainted=false;return {$:'UpdateLegacyOrigin'};}
 if(result?.status==='current'){offlinePainted=false;return {$:'UpdateNone',current:String(result.current||''),checked:checkedLabel(result.checkedAt)};}
 if(result?.status==='error'){
  offlinePainted=isOffline();
  if(offlinePainted)return {$:'UpdateOffline'};
  const retryAt=Number(result.retryAt);
  if(result.rateLimited&&Number.isFinite(retryAt)&&retryAt>Date.now()){
   return {$:'UpdateRateLimited',time:formatDate(new Date(retryAt),{hour:'numeric',minute:'2-digit'})};
  }
  return {$:'UpdateFailed'};
 }
 /* #109: origem que não recebe atualização não pode dizer "Atualizada". */
 if(result?.status==='unverifiable'){offlinePainted=false;return {$:'UpdateUnverifiable'};}
 offlinePainted=false;
 return {$:'UpdateIdle'};
}
/* #142: sem rede, a linha do Sobre diz o que aconteceu em vez do erro genérico
   da checagem; o aviso volta sozinho para a checagem quando a rede volta. */
let offlinePainted=false;
function paintOfflineUpdate(){
 offlinePainted=true;
 renderAboutUpdate({$:'UpdateOffline'},aboutHandlers);
}
onOfflineChange(offline=>{
 if(!aboutShown()||hasActiveUpdate()||applyInFlight)return;
 if(offline){paintOfflineUpdate();return;}
 if(offlinePainted){offlinePainted=false;refreshMesaUpdate(false);}
});
/* C1: o resultado REAL da última atualização (gravado pelo worker no
   update.json) vira estado do núcleo — é o que o Sobre mostra na reabertura. */
function resultStateOf(result){
 if(!result)return {$:'UpdateIdle'};
 if(result.status==='applied'){
  const version=String(result.version||'');
  return {$:'UpdateInstalled',version,url:String(result.url||`https://github.com/FariaDev/summa/releases/tag/v${encodeURIComponent(version)}`)};
 }
 /* #160: clone sujo recusado antes de qualquer troca — o Sobre diz que nada
    foi atualizado, com a contagem de arquivos, no lugar de "voltou". */
 if(result.status==='refused'&&result.reason==='dirty-clone')return {$:'UpdateDirtyClone',files:String(result.files||'')};
 if(result.status==='recovered'||result.status==='failed')return {$:'UpdateRecovered',version:String(result.version||''),reason:text(String(result.reason||''))};
 if(result.status==='incomplete')return {$:'UpdateIncomplete',version:String(result.version||''),reason:String(result.reason||'')};
 return {$:'UpdateIdle'};
}
/* #109: a origem é lida do mesmo host do updater. Falha do IPC mantém o Sobre
   de hoje (linha escondida), nunca inventa uma origem indisponível. */
let currentOrigin={kind:'source'};
async function readOrigin(){
 try{currentOrigin=await window.desk.updateOrigin()||{kind:'source'};}
 catch{currentOrigin={kind:'source'};}
 renderAboutOrigin(currentOrigin);
 return currentOrigin;
}
const aboutHandlers={
 OpenLink:e=>{const url=e.currentTarget?.dataset?.url;if(url)window.desk.openExternal(url).catch(err=>toast(err.message));},
 /* C1: abre o desk.log do runtime (o motivo de um rollback fica lá). */
 OpenLog:async()=>{try{await window.desk.openLog();}catch(err){toast(err.message);}},
 /* Um ↻ só no Sobre (rodada 3 de revisão, 2026-12-04): havia dois iguais, um
    na faixa e outro em "O que a Summa usa". O da faixa confere as duas coisas. */
 CheckUpdate:async()=>{if(isOffline()){paintOfflineUpdate();return;}renderAboutUpdate({$:'UpdateChecking'},aboutHandlers);refreshInstallerSwitch();refreshComponents(true);await refreshMesaUpdate(true);},
 RefreshComponents:()=>refreshAbout(true),
 /* C1: aplicar desliga a ação; na falha o Sobre volta ao resultado real. */
 ApplyUpdate:async()=>{
  if(applyInFlight||['ready','applying','downloading','verifying'].includes(activeProgress?.status||''))return;
  applyInFlight=true;
  renderAboutUpdate({$:'UpdateApplying'},aboutHandlers);
  try{
   const r=await window.desk.updateApply();
   if(r?.ok&&!r.ready)toast(t('update.restarting',{version:r?.version||''}));
   else if(!r?.ok){try{renderAboutUpdate(resultStateOf(await window.desk.updateResult()),aboutHandlers);}catch{renderAboutUpdate({$:'UpdateIdle'},aboutHandlers);}}
  }catch(e){
   if(hasActiveUpdate()){paintUpdateNotice();return;}
   toast(e.message);
   try{renderAboutUpdate(resultStateOf(await window.desk.updateResult()),aboutHandlers);}
   catch{renderAboutUpdate({$:'UpdateIdle'},aboutHandlers);}
  }finally{applyInFlight=false;}
 },
 CancelUpdate:async()=>{try{await window.desk.updateCancel();}catch(e){toast(e.message);}},
 PostponeUpdate:()=>renderAboutUpdate({$:'UpdateIdle'},aboutHandlers),
 RestartUpdate:async()=>{try{await window.desk.updateRestart();}catch(e){if(activeProgress?.status!=='failed')toast(e.message);}},
};
/* B4: os componentes não esperam a checagem da Mesa — versões/estados locais
   primeiro (com a checagem de rede deles, que tem prazo), linha do update
   depois. */
async function refreshComponents(manual){
 try{showRows((await window.desk.components({manual:!!manual}))?.rows||[],aboutHandlers);}
 catch(e){if(manual)toast(e.message);}
}
async function refreshMesaUpdate(manual){
 if(hasActiveUpdate()||applyInFlight)return;
 try{
  if(!manual){
   const result=await window.desk.updateResult();
   if(hasActiveUpdate()||applyInFlight)return;
   if(['applied','recovered','failed'].includes(result?.status)&&result.fresh){renderAboutUpdate(resultStateOf(result),aboutHandlers);return;}
  }
  if(isOffline()){paintOfflineUpdate();return;}
  await readOrigin();
  const result=await window.desk.updateCheck({manual:!!manual});
  const state=updateStateOf(result);
  if(result?.status==='update')availableState=state;
  if(!hasActiveUpdate()&&!applyInFlight)renderAboutUpdate(state,aboutHandlers);
  /* A checagem pode ter liberado a troca (não está mais atualizada): repintar
     a oferta sem esperar reabrir o diálogo. */
  if(result?.status!=='current')refreshInstallerSwitch();
 }catch(e){if(manual&&!hasActiveUpdate()){renderAboutUpdate(updateStateOf({status:'error'}),aboutHandlers);toast(e.message);}}
}
/* O painel de componentes pinta por conta própria, sem esperar a checagem da
   Mesa; a promessa devolvida é a das linhas (quem precisa delas espera só ela). */
function refreshAbout(manual){
 refreshInstallerSwitch();
 const rows=refreshComponents(manual);
 refreshMesaUpdate(manual);
 return rows;
}
/* O Sobre é a última seção das Configurações (redesenho nº 23): pinta e confere
   quando ela aparece. */
const aboutShown=()=>S.stagePanel==='settings'&&!$('#settings-sec-sobre').hidden;
function openAbout(){window.dispatchEvent(new CustomEvent('desk-open-settings',{detail:{section:'sobre'}}));}
async function paintAbout(){
 renderAboutLead(S.deskVersion);
 /* C3: as linhas nascem já com "Verificando…" (Mesa com a versão local); a
    checagem chega em seguida sem abrir vão. */
 renderComponentChecking({systemNode:S.usesSystemNode});
 await readOrigin();
 try{
  const result=await window.desk.updateResult();
  if(!hasActiveUpdate()&&!applyInFlight)renderAboutUpdate(resultStateOf(result),aboutHandlers);
 }catch{if(!hasActiveUpdate()&&!applyInFlight)renderAboutUpdate({$:'UpdateIdle'},aboutHandlers);}
 refreshAbout(false);
}
window.addEventListener('desk-settings-section',event=>{if(/** @type {CustomEvent} */ (event).detail.id==='sobre')void paintAbout();});
/** Botão que abre e fecha um bloco embaixo da linha. @param {string} button @param {string} box @param {() => void} [opened] */
function wireDisclosure(button,box,opened){
 $(button).addEventListener('click',()=>{
  const open=$(box).hidden;
  $(box).hidden=!open;
  $(button).setAttribute('aria-expanded',String(open));
  if(open)opened?.();
 });
}
function syncUpdateNotice(result){
 const button=$('#update-notice');
 if(result?.status==='current'&&!hasActiveUpdate()){updateVersion='';button.hidden=true;button.textContent='';return;}
 // Uma falha de rede não apaga uma atualização já confirmada.
 if(!['update','legacy-origin'].includes(result?.status)||!result.version)return;
 updateVersion=String(result.version);
 updateNotes=String(result.notes||'');updateSize=Number(result.size)||0;
 updateNoticeStatus=result.status==='legacy-origin'?'legacy-origin':'available';
 paintUpdateNotice();
}
function paintUpdateNotice(){
 const button=$('#update-notice');
 const phase=activeProgress&&hasActiveUpdate()?activeProgress:{status:updateNoticeStatus,version:updateVersion};
 if(!phase.version)return;
 const labels=updateProgressLabels(phase,(performance.now()-progressStarted)/1000);
 const label=pillProgressLabel(phase.status,phase.version,labels.download);
 button.textContent=label;
 button.hidden=false;
 paintUpdateBar(button,phase.status,labels.percent);
 paintUpdateBar(document.querySelector('body > header'),phase.status,labels.percent);
 paintUpdatePanel({status:phase.status,version:phase.version,notes:updateNotes,size:updateSize?megabytes(updateSize)+' MB':'',label:phase.status==='legacy-origin'?t('update.legacyOrigin'):label,...labels});
 if(hasActiveUpdate())paintAboutProgress(phase,labels);
}

function aboutProgressState({status,version,received=0,declared=0},labels){
 if(status==='downloading')return {$:'UpdateDownloading',version,received,declared,display:labels.detail};
 if(status==='verifying')return {$:'UpdateVerifying',version};
 if(status==='ready')return {$:'UpdateStaged',version};
 if(status==='failed')return {$:'UpdateTransferFailed',reason:labels.failure};
 return {$:'UpdateApplying'};
}
function paintAboutProgress(phase,labels){
 const band=$('#about-update');
 if(phase.status!=='downloading'||band.dataset.updatePhase!==phase.status||!band.querySelector('.update-icon[data-state="download"]')){
  renderAboutUpdate(aboutProgressState(phase,labels),aboutHandlers);
  if(phase.status==='downloading')appendAboutUpdateSteps(band);
 }else{
  band.querySelector('.update-main').textContent=labels.detail;
 }
 paintUpdateBar(band,phase.status,labels.percent);
}
function receiveUpdateProgress(snapshot){
 if(!snapshot)return;
 if(snapshot.status==='downloading'&&activeProgress?.status!=='downloading')progressStarted=performance.now();
 activeProgress=snapshot;
 if(snapshot.status==='available')renderAboutUpdate(availableState||updateStateOf({status:'update',version:snapshot.version}),aboutHandlers);
 paintUpdateNotice();
}
function initUpdateProgress(){
 const panel=mountUpdatePanel();
 $('#update-notice').addEventListener('click',()=>panel.showModal());
 $('#update-panel-about').onclick=()=>{panel.close();openAbout();};
 wireDisclosure('#about-programs-toggle','#component-rows',()=>refreshComponents(true));
 wireDisclosure('#about-credits-toggle','#about-credits');
 $('#update-panel-start').onclick=()=>aboutHandlers.ApplyUpdate();
 $('#update-panel-retry').onclick=()=>aboutHandlers.ApplyUpdate();
 $('#update-panel-restart').onclick=()=>aboutHandlers.RestartUpdate();
 window.desk.onUpdateProgress(receiveUpdateProgress);
 window.desk.updateProgressState().then(snapshot=>{if(!activeProgress)receiveUpdateProgress(snapshot);}).catch(()=>{});
}

export {openHelp,aboutHandlers,refreshAbout,refreshMesaUpdate,openAbout,syncUpdateNotice,paintUpdateNotice,resultStateOf,updateStateOf,initUpdateProgress};
