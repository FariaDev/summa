// @ts-check
import {$,S,toast,connect,invalidateConnect,reconnectAfterBridgeStop,updateCheckButton} from '../state.mjs';
import {copyText} from '../copy.mjs';
import firstRun from '../generated/firstrun.core.js';
import {t,text,currentLanguage,setUiLanguage,LANGUAGE_EVENT} from '../ui-text.mjs';
import {FIGURE_IDS,paintSubject,suggestFigure} from '../subject.mjs';
import {initChoiceStrip,paintChoiceStrip} from '../settings/choice-strip.mjs';
import {openConferirWindows} from '../conferir.mjs';
import {ACCOUNTS,initialSetup,goTo,nextSetup,backSetup,progressOf,restoreProgress,setupBlocked} from './setup-flow.mjs';
import {describeScreen} from './setup-screens.mjs';
import {createAccountFlow} from './setup-account.mjs';
import {mountSetupMarkup,paintScreen,focusTarget} from './setup-view.mjs';

/* Primeira abertura. Sem configuração (`needsSetup`), ou com a pasta de dados
   válida e nenhuma matéria, a Mesa abre uma tela cheia com uma pergunta por
   vez: matéria, PDFs, tutor, onde a pessoa escreve e o resumo. A matéria só
   nasce em **Criar a matéria**. O núcleo `core/firstrun.bend` decide qual
   abertura vale, se pode criar e o id; as telas são de `setup-flow.mjs` e
   `setup-screens.mjs`, a conta de `setup-account.mjs`. Aqui ficam o ciclo
   (entrar, sincronizar, sair), o arrasto, o andamento guardado e a ponte.

   O estado por baixo é o da Livre (sem matéria o host abre `mesa-free`): a tela
   cobre a Mesa, que fica `inert` atrás, e "Estudar sem matéria" sai daqui para
   a aba Livre. */

const XOURNAL_SITE='https://xournalpp.github.io/';
const OPENCODE_DOCS='https://opencode.ai/v2/docs/';

let active=false;
/* Qual primeira abertura está valendo (`entry` do núcleo): "setup" ou "empty". */
let kind=/** @type {'setup'|'empty'} */ ('setup');
/* Havia matéria na última leitura do host? Fora da tela (a pessoa foi para a
   aba Livre), só volta quando passa de ter matéria a não ter nenhuma. */
let seenCourses=null;
let state=initialSetup('setup');
/* Para onde "Continuar" vai depois do aviso de configuração recuperada. */
let afterRecovered='';
let recoveredFile='';
let recovered=false;
let xournalFound=false;
let obsidian='';
let creating=false;
let wired=false;
/** @type {{createCourse: (course: Record<string, any>) => Promise<unknown>}} */
let hooks={createCourse:async()=>{}};
/** @type {HTMLElement[]} */
let benched=[];
let saving=0;

const announce=()=>{try{window.dispatchEvent(new Event('desk-tutor-link'));}catch{}};

export const isFirstRun=()=>active;

const account=createAccountFlow({
 desk:window.desk,t,text:value=>text(String(value||'')),
 show:screen=>move(goTo(state,screen)),
 screen:()=>active?state.screen:'',
 paint,
 choose:(chosen,ready)=>{state={...state,account:chosen,accountReady:ready};},
 link:()=>String(S.link?.state||''),
 relink:async result=>{
  if(result?.busy)return;
  if(result?.relinked)await reconnectAfterBridgeStop();
  else if(String(S.link?.state)!=='online')await connect();
 },
});

const figureNow=()=>state.figure||suggestFigure(state.name);

function paint(){
 if(!active)return;
 const screen=describeScreen(state,{
  recoveredFile,recovered,install:account.install,login:account.login,oldVersion:account.program().old,
  services:account.services(),xournalFound,canCapture:!!S.windowCaptureOk,obsidian,
 },t);
 paintScreen(screen,{name:state.name,figure:figureNow()},currentLanguage());
 paintSubject($('#setup'),{name:state.name,figure:screen.step?figureNow():'calc'});
 paintChoiceStrip($('#first-run-language'),currentLanguage());
}

/* O foco que nasce na tela não desenha o anel: o anel é do teclado, e quem sai
   e volta com Tab o recebe (#619). O campo mantém o foco comum. */
function focusStep(){
 const target=focusTarget();
 target?.focus(target.tagName==='INPUT'?undefined:/** @type {any} */ ({focusVisible:false}));
}

/** Troca a tela, repinta, guarda o andamento e leva o foco. */
function move(next){
 const changed=next.screen!==state.screen;
 state=next;
 paint();
 if(!active)return;
 keep();
 if(changed)focusStep();
}

/* O macOS só libera a captura depois de reabrir o app, e quem fecha no meio
   volta ao mesmo ponto. Guardar é decorativo para o fluxo: se falhar, segue. */
function keep(){
 clearTimeout(saving);
 saving=window.setTimeout(()=>{keepNow().catch(()=>{});},300);
}
async function keepNow(){
 clearTimeout(saving);
 if(active&&state.screen!=='start'&&state.screen!=='recovered')await window.desk.firstRunSaveProgress?.(progressOf(state));
}

/* Matéria de verdade: a aba Livre (`kind: 'free'`) não conta. */
const hasCourses=data=>(data?.courses||[]).some(course=>course?.kind==='course');

/* O host diz `needsSetup` e a lista de matérias; o núcleo diz qual primeira
   abertura vale ("setup", "empty" ou ""). */
function entryOf(data){
 return String(firstRun.entry(!!data?.needsSetup,hasCourses(data)));
}

/* ---------- PDFs e notas ---------- */

/* A pasta (escolhida ou solta) passa pelo host: ele diz qual é a pasta da
   matéria, quantos PDFs tem, os primeiros nomes e o que ficou de fora. */
function takeFolder(out){
 state={...state,folder:out.folder,pdfCount:out.pdfCount||0,pdfNames:out.pdfNames||[],elsewhere:out.elsewhere||0,folderFailed:false,dragging:false};
 paint();keep();focusStep();
}
function folderFailed(){state={...state,folderFailed:true,dragging:false};paint();}

async function pickFolder(){
 if(creating)return;
 try{
  const resolved=await window.desk.firstRunResolvePickedFolder();
  if(resolved)takeFolder(resolved);
 }catch{folderFailed();}
}

async function takeDropped(files){
 if(creating||!files.length)return;
 try{takeFolder(await window.desk.firstRunResolveDrop(files));}
 catch{folderFailed();}
}

/* #584: a linha Notas troca a pasta; o cofre do Obsidian passa o caminho já
   conhecido e "Trocar" abre o seletor. */
async function changeNotes(folder){
 try{
  const chosen=folder||await window.desk.firstRunPickDataFolder();
  if(!chosen)return;
  state={...state,notes:chosen};paint();keep();
 }catch(error){toast(error?.message||t('firstrun.error.openFolder'));}
}

/* ---------- tutor ---------- */

/* Escolher o programa à mão (#102): o diálogo é o do host e o caminho fica no
   `config.json`; a detecção refeita diz se ele responde e em que versão. */
async function chooseProgram(){
 try{
  const chosen=await window.desk.pickExecutable('opencode');
  if(!chosen)return;
  const info=await window.desk.getConfig();
  const data=await window.desk.saveConfig({...info.config,opencodePath:chosen});
  /* O save-config para a ponte: o voo corrente não vale mais. */
  S.connected=false;invalidateConnect();
  const found=String(data?.detectedOpenCode||''),old=String(data?.detectedOpenCodeOldVersion||'');
  S.detected={...(S.detected||{}),opencode:found};
  window.dispatchEvent(new Event('desk-engine-facts'));
  if(!found&&!old)throw Error(t('firstrun.error.openCode'));
  await account.adopt(found,old);
 }catch(error){toast(error?.message||t('firstrun.error.openCode'));}
}

/* ---------- escrita ---------- */

/** A escolha segue para a permissão, que só o macOS pede, ou direto. */
async function chooseInk(ink){
 state={...state,ink};
 if(ink==='paper'||!S.windowCaptureOk||await window.desk.captureAllowed()){await inkReady();return;}
 move(goTo(state,'permission'));
}

/* Com a captura liberada, "Outro programa" escolhe a janela no diálogo de
   sempre; "Agora não" segue, e a escolha fica para o primeiro Conferir. */
async function inkReady(){
 if(state.ink==='xournal'&&S.conferirApp){
  await window.desk.captureDefault().catch(()=>{});
  S.conferirApp=null;updateCheckButton();
 }
 move(goTo(state,'ready'));
 if(state.ink==='other')await openConferirWindows();
}

async function askCapture(){
 if(await window.desk.captureAsk())await inkReady();
 else move(goTo(state,'reopen'));
}

async function detectXournal(){
 const found=await window.desk.xournalFound?.().catch(()=>false);
 if(!!found===xournalFound)return;
 xournalFound=!!found;paint();
}

/* ---------- criar ---------- */

/* Só o botão da última tela cria; o núcleo confirma nome e pasta antes. */
async function create(){
 if(creating||!active||setupBlocked(state))return;
 const typed=state.name;
 creating=true;
 try{
  /* "empty": a pasta de dados já valia e não é pedida nem regravada. */
  await hooks.createCourse({id:firstRun.courseId(typed,state.folder),name:typed.trim(),folder:state.folder,figure:state.figure,dataFolder:String(firstRun.dataToConfirm(kind,state.notes))});
  leave();
  forget();
 }catch{state={...state,createFailed:true};paint();}
 finally{creating=false;}
}

function forget(){window.desk.firstRunSaveProgress?.(null).catch(()=>{});}

function advance(){
 if(state.screen==='recovered'){move(goTo(state,afterRecovered));return;}
 move(nextSetup(state));
}

async function chooseLanguage(language){
 try{await setUiLanguage((await window.desk.languageSet({ui:language})).ui);}
 catch(error){toast(error?.message||String(error));}
}

/* ---------- a Mesa atrás ---------- */

/* Tudo que não é a tela, um diálogo ou o aviso fica `inert`: Tab não cai na
   Mesa escondida e o leitor de tela lê só os passos. */
function bench(on){
 if(!on){for(const el of benched)el.inert=false;benched=[];return;}
 for(const child of document.body.children){
  const el=/** @type {HTMLElement} */ (child);
  if(el.id==='setup'||el.id==='toast'||el.tagName==='DIALOG'||el.tagName==='SCRIPT'||el.inert)continue;
  el.inert=true;benched.push(el);
 }
}

function leave(){
 if(!active)return;
 clearTimeout(saving);
 active=false;
 kind='setup';
 delete document.body.dataset.firstRun;
 account.leave().catch(()=>{});
 bench(false);
 announce();
}

/* ---------- ligação ---------- */

/** O que cada botão das telas faz, pelo nome da ação. @type {Record<string, (arg: string, button: HTMLElement) => unknown>} */
const ACTIONS={
 next:advance,
 /* As três cenas do que o app faz; ao terminar ou pular, a primeira pergunta. */
 tour:async()=>{
  const {abrirExperiencia}=await import('../novidades/experiencia.mjs');
  await abrirExperiencia({caminho:'boasVindas',aoFechar:()=>{if(active&&state.screen==='start')advance();}});
 },
 back:async()=>{if(state.screen!=='install')await account.leave();move(backSetup(state));},
 cancel:async()=>{await account.leave();move(goTo(state,'tutor'));},
 tutor:()=>move(goTo(state,'tutor')),
 services:()=>move(goTo(state,'services')),
 free:async()=>{await keepNow().catch(()=>{});leave();},
 create,
 edit:arg=>move({...goTo(state,arg),review:true}),
 figure:arg=>{state={...state,figure:arg};paint();keep();},
 pickFolder,
 notes:changeNotes,
 account:(arg,button)=>account.pick(Object.hasOwn(ACCOUNTS,arg)?ACCOUNTS[/** @type {keyof typeof ACCOUNTS} */ (arg)]:{id:arg,name:button.dataset.name||arg,how:'any'}),
 catalog:()=>account.openCatalog(),
 noTutor:async()=>{await account.leave();state={...state,account:null,accountReady:false};move(nextSetup(goTo(state,'tutor')));},
 meanwhile:()=>move(nextSetup(state)),
 install:()=>account.runInstall(),
 retry:()=>account.retry(),
 chooseProgram,
 installHelp:()=>window.desk.openExternal(OPENCODE_DOCS),
 submit:()=>account.submit(/** @type {HTMLInputElement} */ ($('#setup-secret')).value),
 openAgain:()=>account.openAgain(),
 openSite:()=>window.desk.opencodeOpenConsole(),
 ink:arg=>chooseInk(arg),
 inkLater:()=>{state={...state,ink:''};move(goTo(state,'ready'));},
 getXournal:()=>window.desk.openExternal(XOURNAL_SITE),
 askCapture,
 skipCapture:()=>move(goTo(state,'ready')),
 reopen:async()=>{await keepNow();await window.desk.firstRunReopen();},
 copy:async(arg,button)=>{
  await copyText(arg);
  button.textContent=t('setup.copied');
  window.setTimeout(()=>{button.textContent=t('setup.copy');},1400);
 },
};

function run(button){
 const act=ACTIONS[button.dataset.action||''];
 if(!act)return;
 Promise.resolve().then(()=>act(button.dataset.arg||'',button)).catch(error=>toast(error?.message||String(error)));
}

const hasFiles=transfer=>[...(transfer?.types||[])].includes('Files');

/* Vale soltar em qualquer ponto da janela no passo dos PDFs; nos outros, soltar
   não abre o arquivo na janela. */
function wireDrop(setup){
 const over=event=>{
  if(!active||!hasFiles(event.dataTransfer))return;
  event.preventDefault();
  const here=state.screen==='folder';
  if(event.dataTransfer)event.dataTransfer.dropEffect=here?'copy':'none';
  if(here&&!state.dragging){state={...state,dragging:true};paint();}
 };
 setup.addEventListener('dragenter',over);
 setup.addEventListener('dragover',over);
 setup.addEventListener('dragleave',event=>{
  if(setup.contains(event.relatedTarget)||!state.dragging)return;
  state={...state,dragging:false};paint();
 });
 setup.addEventListener('drop',event=>{
  if(!active||!hasFiles(event.dataTransfer))return;
  event.preventDefault();
  state={...state,dragging:false};
  if(state.screen!=='folder'){paint();return;}
  takeDropped(Array.from(event.dataTransfer.files||[]));
 });
}

/** Setas na escolha da figura, como num radiogroup nativo. */
function figureKeys(event){
 const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[event.key];
 if(!step||!event.target.closest?.('#setup-figures'))return;
 event.preventDefault();
 const at=FIGURE_IDS.indexOf(event.target.dataset.arg);
 const next=FIGURE_IDS[(at+step+FIGURE_IDS.length)%FIGURE_IDS.length];
 ACTIONS.figure(next,event.target);
 /** @type {HTMLElement|null} */ (document.querySelector(`#setup-figures [data-arg="${next}"]`))?.focus();
}

function wire(){
 if(wired)return;
 wired=true;
 const setup=$('#setup');
 initChoiceStrip($('#first-run-language'),{values:['pt-BR','en'],value:currentLanguage(),labelOf:value=>value==='en'?'English':'Português',pick:chooseLanguage});
 setup.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-action]');
  if(button&&!button.disabled)run(button);
 });
 setup.addEventListener('input',event=>{
  if(event.target.id!=='first-run-name')return;
  state={...state,name:event.target.value};
  paint();keep();
 });
 setup.addEventListener('keydown',event=>{
  figureKeys(event);
  if(event.key!=='Enter'||event.isComposing||event.keyCode===229||event.target.closest?.('button'))return;
  /* Enter vale o botão principal: no campo, no título e no resumo. */
  const next=/** @type {HTMLButtonElement|null} */ ($('#setup-next'));
  if(next&&!next.disabled){event.preventDefault();run(next);}
 });
 wireDrop(setup);
 window.addEventListener(LANGUAGE_EVENT,paint);
 window.desk.onOpenCodeInstallProgress?.(payload=>{if(active)account.progress(payload);});
 /* Quem volta do site encontra o que instalou lá. */
 window.addEventListener('focus',()=>{
  if(!active)return;
  if(state.screen==='ink')detectXournal();
  if(state.screen==='installError'&&account.install.code==='unsupported')account.detect().then(found=>{if(found&&state.screen==='installError')return account.adopt(found,'');}).catch(()=>{});
 });
}

/** O ponto guardado, com a pasta conferida de novo. */
async function resume(){
 const saved=await window.desk.firstRunProgress?.().catch(()=>null);
 if(!saved)return;
 state=restoreProgress(state,saved);
 if(state.folder){
  try{
   const found=await window.desk.firstRunResolveSaved(state.folder);
   state={...state,folder:found.folder,pdfCount:found.pdfCount||0,pdfNames:found.pdfNames||[]};
  }catch{state={...goTo(state,state.name.trim()?'folder':'course'),folder:'',pdfCount:0,pdfNames:[],elsewhere:0};}
 }
}

/* Entra na primeira abertura: o host já carregou o estado (Livre) e disse que
   falta configuração ou matéria. Sem `needsSetup` o núcleo lê "tem configuração
   e nenhuma matéria" e vale o "empty": começa na matéria e não mostra Notas. */
export async function enterFirstRun(data,nextHooks={}){
 hooks={...hooks,...nextHooks};
 kind=/** @type {'setup'|'empty'} */ (entryOf(data)||'setup');
 seenCourses=hasCourses(data);
 recoveredFile=String(data?.corruptConfigBackup||'');recovered=!!data?.corruptConfigRecovered;
 state=initialSetup(kind);
 try{
  const defaults=await window.desk.firstRunDefaults();
  state={...state,notes:String(defaults?.dataFolder||'')};
  obsidian=String(defaults?.obsidianVault||'');
 }catch{/* a linha Notas só aparece com uma pasta */}
 let installable=false;
 try{installable=!!(await window.desk.openCodeInstallSupported?.());}catch{/* a tela oferece o site */}
 account.setProgram({found:String(data?.detectedOpenCode||''),old:String(data?.detectedOpenCodeOldVersion||''),installable,platform:String(data?.platform||'')});
 await resume();
 if(recoveredFile){afterRecovered=state.screen==='start'?'course':state.screen;state={...state,screen:'recovered'};}
 active=true;
 mountSetupMarkup();
 wire();
 document.body.dataset.firstRun='true';
 bench(true);
 paint();
 detectXournal();
 announce();
 focusStep();
 requestAnimationFrame(()=>{if(active&&!document.querySelector('dialog[open]'))focusStep();});
 /* Voltou da reabertura com a captura já liberada: o passo está feito. */
 if(['permission','reopen'].includes(state.screen)&&await window.desk.captureAllowed?.().catch(()=>false))await inkReady();
}

/* Reconcilia a tela com o que o host diz depois de uma leitura (abertura,
   salvar das Configurações, restaurar backup, importar matéria): com matéria a
   tela sai; sem matéria entra a que vale. A entrada espontânea só acontece no
   boot ou na passagem de "tem matéria" para "nenhuma"; quem foi de propósito
   para a aba Livre não é puxado de volta a cada salvar. */
export async function syncFirstRun(data,nextHooks={}){
 /* Os ganchos valem mesmo quando o boot teve matéria e a tela só entra depois
    (apagar tudo nas Configurações): senão ela nasceria sem saber criar. */
 hooks={...hooks,...nextHooks};
 const wanted=entryOf(data);
 const had=seenCourses;
 /* Lembrar antes de sair: a leitura que a criação da primeira matéria provoca
    também conta como "tem matéria". */
 seenCourses=hasCourses(data);
 if(creating)return;
 if(!wanted){if(active){leave();forget();}return;}
 if(active){
  if(wanted!==kind)await enterFirstRun(data,nextHooks);
    return;
 }
 if(had===null||had===true)await enterFirstRun(data,nextHooks);
}
