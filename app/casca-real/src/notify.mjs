// @ts-check
import {t} from './ui-text.mjs';

// Avisos quando o turno do Pi termina na Mesa: som (WebAudio, sem assets), notificação nativa e selo no Dock.
// Som e notificação são independentes; "Avisar mesmo com a janela em foco" derruba o silêncio de quem está olhando.
// Portado da Conversa (chat/src/features/notify.mjs, aposentada na #50). Sem import de state.mjs: os controles são achados por id.
//
// As chaves moram em Configurações, Tutor ("Quando ele terminar"). WebAudio,
// Notification, badge e localStorage continuam aqui.
const KEY='mesa.notify';
const APP='Summa';
const DEFAULTS={sound:true,notify:true,focused:false};
// Modos antigos (um select com 4 opções) migrados sem perder a escolha.
const LEGACY={off:{sound:false,notify:false},notify:{sound:false,notify:true},sound:{sound:true,notify:false},both:{sound:true,notify:true}};

// Bipes de seno, attack ~10 ms, release ~200 ms, cada nota cortada em `note` segundos.
// Resposta pronta sobe (Dó, Fá); resposta que não veio desce, mais grave (Lá, Mi). Escolhas do Lucas.
const ATTACK=0.01,RELEASE=0.2;
const SOUNDS={ready:{notes:[523,698],step:0.11,note:0.14,peak:0.14},failed:{notes:[440,330],step:0.13,note:0.16,peak:0.16}};

// Id do checkbox → chave da preferência (o id `notify-desktop` vale `notify`).
const FIELDS={sound:'sound',desktop:'notify',focused:'focused'};

let started=false,audio=null,voices=[],errored=false;
// Matéria e conversa do turno em curso, guardadas no começo dele.
let turn=null,failed=false;
const sideFailed=new Set();
/* Quem abre a conversa do aviso é a página (`main.mjs`); este módulo não importa o estado. */
let host={context:()=>({course:'',name:'',session:''}),open:async()=>{}};
const wired=new WeakSet();

function $(selector){return document.querySelector(selector);}

function readSettings(){
 try{
  const raw=localStorage.getItem(KEY);
  if(raw&&Object.prototype.hasOwnProperty.call(LEGACY,raw))return {...LEGACY[raw],focused:false};
  const parsed=raw?JSON.parse(raw):null;
  if(parsed&&typeof parsed==='object'){
   return {sound:!!parsed.sound,notify:!!parsed.notify,focused:!!parsed.focused};
  }
 }catch{}
 return {...DEFAULTS};
}

function writeSettings(next){
 const safe={sound:!!next.sound,notify:!!next.notify,focused:!!next.focused};
 try{localStorage.setItem(KEY,JSON.stringify(safe));}catch{}
 return safe;
}

/** @param {Event} event */
function onNotify(event){
 const input=/** @type {HTMLInputElement} */ (event.currentTarget);
 writeSettings({...readSettings(),[FIELDS[input.id.replace('notify-','')]]:input.checked});
}

/* As três chaves moram no HTML das Configurações (Tutor, "Quando ele terminar"). */
function syncControls(){
 const prefs=readSettings();
 for(const [id,field] of Object.entries(FIELDS)){
  const input=/** @type {HTMLInputElement|null} */ ($(`#notify-${id}`));
  if(input)input.checked=prefs[field];
 }
}

function audioContext(){
 if(audio)return audio;
 const Ctor=window.AudioContext||window.webkitAudioContext;
 if(!Ctor)return null;
 try{audio=new Ctor();}catch{audio=null;}
 return audio;
}

function unlockAudio(){
 try{
  const ctx=audioContext();
  if(ctx&&ctx.state==='suspended')ctx.resume().catch(()=>{});
 }catch{}
}

function stopSound(){
 const now=audio?audio.currentTime:0;
 for(const voice of voices){
  try{
   voice.gain.gain.cancelScheduledValues(now);
   voice.gain.gain.setValueAtTime(0.0001,now);
   voice.osc.stop(now);
  }catch{}
 }
 voices=[];
}

function tone(ctx,frequency,delay,{note,peak}){
 const at=ctx.currentTime+delay;
 const osc=ctx.createOscillator();
 const gain=ctx.createGain();
 osc.type='sine';
 osc.frequency.setValueAtTime(frequency,at);
 gain.gain.setValueAtTime(0,at);
 gain.gain.linearRampToValueAtTime(peak,at+ATTACK);
 gain.gain.exponentialRampToValueAtTime(0.0001,at+ATTACK+RELEASE);
 osc.connect(gain);
 gain.connect(ctx.destination);
 osc.start(at);
 osc.stop(at+note);
 voices.push({osc,gain});
 osc.addEventListener('ended',()=>{voices=voices.filter(voice=>voice.osc!==osc);});
}

function beep(broke){
 try{
  const ctx=audioContext();
  if(!ctx)return;
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  stopSound();
  const sound=broke?SOUNDS.failed:SOUNDS.ready;
  sound.notes.forEach((frequency,i)=>tone(ctx,frequency,i*sound.step,sound));
 }catch{}
}

/* O aviso não repete a resposta: o começo cru dela pode ter fórmula embaralhada. */
function shortName(name){
 const clean=String(name||'').replace(/\s+/g,' ').trim();
 return clean.length>48?`${clean.slice(0,47).trimEnd()}…`:clean;
}

/**
 * Título e frase do aviso.
 * @param {string} name matéria ou livro @param {boolean} broke a resposta não veio @param {string} [where] 'side' ou 'book'
 * @returns {{title: string, body: string}}
 * @example noticeText('Cálculo', false) // {title: 'Cálculo: resposta pronta', …}
 */
export function noticeText(name,broke,where=''){
 const subject=shortName(name)||APP;
 const title=t(broke?'notify.titleFailed':'notify.titleReady',{name:subject});
 if(broke)return {title,body:t('notify.tutorError')};
 return {title,body:t(where==='side'?'notify.bodySide':where==='book'?'notify.bodyBook':'notify.replyReady')};
}

function focused(){
 return document.hasFocus()&&document.visibilityState==='visible';
}

function nativeNotify(notice){
 try{window.desk.notify(notice).catch(()=>{});}catch{}
}

function setBadge(value){
 try{window.desk.badge(value).catch(()=>{});}catch{}
}

// Um aviso só: som e notificação leem as mesmas opções.
// Com a janela em foco e sem "Avisar mesmo com a janela em foco", não faz nada.
function announce(notice,broke){
 const current=readSettings();
 if(!current.sound&&!current.notify)return;
 const away=!focused();
 if(!away&&!current.focused)return;
 if(current.sound)beep(broke);
 if(!current.notify)return;
 nativeNotify(notice);
 if(away)setBadge(1);
}

function onFocus(){
 stopSound();
 setBadge(0);
}

function announceMain(broke){
 const where=turn||host.context();
 announce({...noticeText(where.name,broke),destination:{kind:'tutor',course:where.course,session:where.session}},broke);
}

function onEvent(e){
 if(!e||typeof e!=='object')return;
 if(e.type==='agent_start'){errored=false;failed=false;turn=host.context();return;} // turno novo: o erro antigo não engole mais um aviso
 if(e.type==='agent_settled'){
  const already=errored,broke=failed||e.isError===true||e.uncertain===true;
  errored=false;failed=false;
  // desk_error já avisou; e quem apertou Parar não precisa de aviso.
  if(!already&&e.cancelled!==true)announceMain(broke);
  turn=null;
  return;
 }
 if(e.type==='desk_error'){
  // Erro que não encerra o turno: o fecho dele é que avisa.
  if(e.fatal===false){return;}
  errored=true;
  announceMain(true);
 }
}

function announceSide(broke){
 const where=host.context();
 announce({...noticeText(where.name,broke,'side'),destination:{kind:'side',course:where.course,session:where.session}},broke);
}

function onSideEvent(payload){
 const e=payload?.event,id=String(payload?.id||'');
 if(!e||!id)return;
 if(e.type==='agent_start'){sideFailed.delete(id);return;}
 if((e.type==='desk_error'||e.type==='error')&&e.fatal!==false){
  if(!sideFailed.has(id)){sideFailed.add(id);announceSide(true);}
  return;
 }
 if(e.type!=='agent_settled')return;
 // O erro fatal já avisou.
 if(sideFailed.delete(id)||e.cancelled===true)return;
 announceSide(e.isError===true||e.uncertain===true);
}

function onBookEnd(event){
 const {id,title,broke}=/** @type {CustomEvent} */ (event).detail||{};
 if(!id)return;
 announce({...noticeText(title,!!broke,'book'),destination:{kind:'book',book:String(id)}},!!broke);
}

function onOpen(event){
 const destination=/** @type {CustomEvent} */ (event).detail;
 if(destination&&typeof destination==='object')void Promise.resolve(host.open(destination)).catch(()=>{});
}

/** Liga a página: de onde vem o turno e como abrir a conversa do aviso. */
export function setNotifyHost(next){
 host={...host,...next};
}

function buildSettings(){
 syncControls();
 for(const id of Object.keys(FIELDS))$(`#notify-${id}`)?.addEventListener('change',onNotify);
 const dialog=$('#settings-dialog');
 if(dialog&&!wired.has(dialog)){
  wired.add(dialog);
  dialog.addEventListener('close',syncControls);
  dialog.addEventListener('toggle',()=>{if(dialog.open)syncControls();});
 }
}

export async function init(){
 buildSettings(); // controles sincronizam mesmo em modo de teste (o diálogo abre normalmente)
 // Sem a API de teste, assume modo de teste (não registra listeners nem toca som).
 const test=typeof window.desk.testMode==='function'?await window.desk.testMode().catch(()=>true):true;
 if(test||started)return;
 started=true;
 window.desk.onEvent(onEvent);
 window.desk.onSidechatEvent?.(onSideEvent);
 window.addEventListener('desk-book-turn-end',onBookEnd);
 window.addEventListener('desk-notification-open',onOpen);
 window.addEventListener('focus',onFocus);
 document.addEventListener('pointerdown',unlockAudio,{once:true});
 document.addEventListener('keydown',unlockAudio,{once:true});
}

// Auto-inicializa: o script entra no fim do body, mas espera o DOMContentLoaded se ainda estiver carregando.
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{init().catch(()=>{});},{once:true});
else init().catch(()=>{});
