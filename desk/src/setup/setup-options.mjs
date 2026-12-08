// @ts-check
/* Escolhas das Configurações trazidas para a primeira abertura (Mesa afinada,
   pedido do Lucas em 2026-12-04): o tema em Boas-vindas, ao lado do acento; e,
   no passo Pronto, o programa do Conferir à vista e um bloco recolhido "Mais
   opções" com o atalho global do Conferir, os avisos de conclusão e o tamanho
   do texto do chat. Tudo vale na hora, como nas Configurações, e é estado de
   interface (nada no `config.json`). Densidade, pastas, chave do Zen e idioma
   do tutor ficam só nas Configurações. A marcação nasce aqui para o
   setup-markup não crescer. */

import {$,S,toast,save,applyTheme,updateCheckButton,conferirAppName} from '../state.mjs';
import {t,LANGUAGE_EVENT} from '../ui-text.mjs';
import {build} from '../view-host.mjs';
import conferirCore from '../generated/conferir.core.js';
import {applyDisplayState,READING_SIZES} from '../settings/display-preferences.mjs';
import {notifyPrefs,setNotifyPrefs} from '../notify.mjs';
import {platformKeyText} from '../platform-key-text.mjs';

const THEMES=/** @type {const} */ (['auto','light','dark']);
const toList=items=>items.reduceRight((tail,head)=>({$:'Con',head,tail}),{$:'Nil'});

/** @param {string} tag @param {Record<string,string>} [attrs] @param {...(Node|string)} kids */
function el(tag,attrs={},...kids){
 const node=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
 node.append(...kids);
 return node;
}

/* ---------- tema, em Boas-vindas ---------- */

function mountTheme(){
 const accent=$('#setup-accent');
 if(!accent||$('#setup-theme'))return;
 const group=el('div',{class:'setup-theme',id:'setup-theme',role:'radiogroup','aria-labelledby':'setup-theme-label'});
 const label=el('span',{class:'setup-label',id:'setup-theme-label'});
 const row=el('div',{class:'setup-segmented'});
 for(const id of THEMES)row.append(el('button',{type:'button',role:'radio','data-theme-choice':id,'aria-checked':'false'}));
 group.append(label,row);
 accent.before(group);
 row.addEventListener('click',event=>{
  const button=/** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest('[data-theme-choice]'));
  if(!button)return;
  applyTheme(button.dataset.themeChoice||'auto');
  save(true);
  paintTheme();
 });
 /* Setas movem a escolha, como num radiogroup nativo. */
 row.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
  event.preventDefault();
  const step=event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:1;
  const i=THEMES.indexOf(/** @type {any} */ (S.currentTheme));
  const next=THEMES[(Math.max(0,i)+step+THEMES.length)%THEMES.length];
  applyTheme(next);save(true);paintTheme();
  /** @type {HTMLElement|null} */ (row.querySelector(`[data-theme-choice="${next}"]`))?.focus();
 });
}

function paintTheme(){
 const label=$('#setup-theme-label');
 if(label)label.textContent=t('settings.theme');
 for(const button of document.querySelectorAll('#setup-theme [data-theme-choice]')){
  const id=/** @type {HTMLElement} */ (button).dataset.themeChoice||'auto';
  const on=(S.currentTheme||'auto')===id;
  button.textContent=t(`settings.theme.${id}`);
  button.setAttribute('aria-checked',String(on));
  button.setAttribute('tabindex',on?'0':'-1');
 }
}

/* ---------- Conferir e Mais opções, no Pronto ---------- */

function mountReady(){
 const ready=document.querySelector('.setup-step[data-step="ready"]');
 const summary=$('#setup-summary');
 if(!ready||!summary||$('#setup-conferir'))return;
 const conferir=el('div',{class:'setup-conferir',id:'setup-conferir'},
  el('span',{class:'setup-label',id:'setup-conferir-label'}),
  el('p',{class:'setup-note',id:'setup-conferir-app'}),
  el('button',{type:'button',id:'setup-conferir-choose',class:'setup-quiet','aria-expanded':'false','aria-controls':'setup-conferir-list'}),
  el('div',{id:'setup-conferir-list',class:'setup-conferir-list',hidden:''}));
 const more=el('details',{class:'setup-more',id:'setup-more'},
  el('summary',{id:'setup-more-summary'}),
  el('div',{class:'setup-more-body'},
   el('label',{class:'set-check'},el('input',{type:'checkbox',id:'setup-conferir-global','aria-describedby':'setup-conferir-global-note'}),el('span',{id:'setup-conferir-global-label'})),
   el('p',{class:'setup-note',id:'setup-conferir-global-note',hidden:''}),
   el('label',{class:'set-check'},el('input',{type:'checkbox',id:'setup-notify-sound'}),el('span',{id:'setup-notify-sound-label'})),
   el('label',{class:'set-check'},el('input',{type:'checkbox',id:'setup-notify-desktop'}),el('span',{id:'setup-notify-desktop-label'})),
   el('label',{class:'setup-select'},el('span',{id:'setup-reading-size-label'}),el('select',{id:'setup-reading-size'})),
   el('p',{class:'setup-note',id:'setup-more-later'})));
 /* #590: a frase do login do tutor fica acima do "Mais opções", e não depois
    dele. Ela é o único aviso de login de quem pulou o Tutor (#589), então não
    pode parecer conteúdo do bloco recolhido nem sumir com ele fechado. */
 const login=$('#setup-ready-login');
 (login||summary).after(conferir,more);
 wireReady();
}

let listing=false;
async function openList(){
 const list=$('#setup-conferir-list'),button=$('#setup-conferir-choose');
 if(!list||!button||listing)return;
 if(!list.hidden){list.hidden=true;button.setAttribute('aria-expanded','false');return;}
 listing=true;
 try{
  const data=await window.desk.captureWindows();
  S.conferirApp=data.choice||null;
  list.replaceChildren(build(conferirCore.listView(conferirCore.pickHint(),toList(Array.isArray(data.windows)?data.windows:[])),{
   Pick:async event=>{
    const id=/** @type {HTMLElement} */ (event.currentTarget)?.dataset?.key||'';
    if(!id)return;
    try{
     const shot=await window.desk.captureChoose({id});
     S.conferirApp=shot?.choice||null;
     updateCheckButton();
     list.hidden=true;button.setAttribute('aria-expanded','false');
     paintReady();
     button.focus();
    }catch(error){toast(error.message);}
   },
   Refresh:()=>{list.hidden=true;openList().catch(error=>toast(error.message));},
  }));
  list.hidden=false;button.setAttribute('aria-expanded','true');
  /** @type {HTMLElement|null} */ (list.querySelector('.check-row')||list.querySelector('button'))?.focus();
 }catch(error){toast(error.message);}
 finally{listing=false;}
}

let globalStatus={enabled:false,registered:false,captureAvailable:false};
function wireReady(){
 $('#setup-conferir-choose')?.addEventListener('click',()=>{openList().catch(error=>toast(error.message));});
 const global=/** @type {HTMLInputElement|null} */ ($('#setup-conferir-global'));
 global?.addEventListener('change',async()=>{
  try{globalStatus=await window.desk.conferirGlobalSet(global.checked);}
  catch(error){global.checked=globalStatus.enabled;toast(error.message);}
  paintReady();
 });
 for(const [id,key] of /** @type {const} */ ([['#setup-notify-sound','sound'],['#setup-notify-desktop','notify']])){
  const input=/** @type {HTMLInputElement|null} */ ($(id));
  input?.addEventListener('change',()=>setNotifyPrefs({[key]:input.checked}));
 }
 $('#setup-reading-size')?.addEventListener('change',event=>{
  applyDisplayState(S,{readingSize:/** @type {HTMLSelectElement} */ (event.currentTarget).value});
  save(true);
 });
 const refresh=()=>{window.desk?.conferirGlobalGet?.().then(status=>{globalStatus=status;paintReady();}).catch(()=>{});};
 refresh();
 window.addEventListener('desk-capture-availability',refresh);
}

function paintReady(){
 const set=(id,text)=>{const node=$(id);if(node)node.textContent=text;};
 const canCapture=!!S.windowCaptureOk;
 const conferir=$('#setup-conferir');
 if(conferir)conferir.hidden=S.appConfig?.desk?.conferir===false;
 set('#setup-conferir-label',t('setup.conferir.title'));
 set('#setup-conferir-app',t('conferir.willUse',{app:conferirAppName()}));
 const choose=$('#setup-conferir-choose');
 if(choose){choose.textContent=t('setup.conferir.choose');choose.hidden=!canCapture;}
 set('#setup-more-summary',t('setup.more'));
 const shortcut=platformKeyText('⌘⇧C');
 set('#setup-conferir-global-label',t('conferir.global.label',{shortcut}));
 const global=/** @type {HTMLInputElement|null} */ ($('#setup-conferir-global'));
 if(global){global.checked=globalStatus.enabled;global.disabled=!globalStatus.captureAvailable;}
 const globalNote=$('#setup-conferir-global-note');
 if(globalNote){globalNote.hidden=globalStatus.captureAvailable;globalNote.textContent=t('conferir.global.unavailable');}
 const prefs=notifyPrefs();
 set('#setup-notify-sound-label',t('settings.notify.sound'));
 set('#setup-notify-desktop-label',t('settings.notify.desktop'));
 const sound=/** @type {HTMLInputElement|null} */ ($('#setup-notify-sound'));
 if(sound)sound.checked=prefs.sound;
 const desktop=/** @type {HTMLInputElement|null} */ ($('#setup-notify-desktop'));
 if(desktop)desktop.checked=prefs.notify;
 set('#setup-reading-size-label',t('setup.readingSize'));
 const size=/** @type {HTMLSelectElement|null} */ ($('#setup-reading-size'));
 if(size){
  size.replaceChildren(...READING_SIZES.map(id=>el('option',{value:id},t(`settings.readingSize.${id}`))));
  size.value=S.readingSize||'normal';
 }
 set('#setup-more-later',t('setup.tools.later'));
}

/**
 * Monta o tema em Boas-vindas e o Conferir e o Mais opções no Pronto. Idempotente.
 * @returns {void}
 * @example initSetupOptions();
 */
export function initSetupOptions(){
 mountTheme();
 mountReady();
 paintTheme();
 paintReady();
 window.addEventListener(LANGUAGE_EVENT,()=>{paintTheme();paintReady();});
}

/** Repinta ao entrar num passo (o tema pode ter mudado pela busca de comandos). */
export function paintSetupOptions(){paintTheme();paintReady();}
