// @ts-check
import {$,S,toast,connect,invalidateConnect,applyAccent,save} from '../state.mjs';
import {wireAccentPicker} from '../accent-picker.mjs';
import {applyIcons} from '../view-host.mjs';
import {icon} from '../../icons.mjs';
import firstRun from '../generated/firstrun.core.js';
import {t,setUiLanguage,LANGUAGE_EVENT} from '../ui-text.mjs';
import {initialSetup,nextSetup,backSetup,goToStep,stepId,clearFolder,advanceTour,tourRuns,goToTourFrame,tourKeyFrame,toggleSetupTool} from './setup-flow.mjs';
import {paintSetup,focusTarget,placeSceneColumn} from './setup-view.mjs';
import {visibleEngines} from '../visible-engines-ui.mjs';
import {initSetupOptions,paintSetupOptions} from './setup-options.mjs';
import {initOpenCodeProviders,refreshOpenCodeProviders,cancelOpenCodeProviderLogin} from '../opencode-providers-loader.mjs';

/* Primeira abertura (tickets #21, #24 e #64).
   Sem configuração (`needsSetup`) — ou com a pasta de dados válida e nenhuma
   matéria — a Mesa abre uma tela cheia de passos (#64): boas-vindas, como a
   Mesa funciona, nome, PDFs, tutor (opcional) e pronto. A matéria só nasce no
   botão **Criar a matéria** do último passo (decisão do usuário na #64; antes
   nascia sozinha com nome e pasta). O núcleo `core/firstrun.bend` decide qual
   primeira abertura vale, se pode criar e o id; os passos são de
   `setup-flow.mjs` e a pintura de `setup-view.mjs`. Aqui ficam o ciclo
   (entrar, sincronizar, sair), o arrasto e a ponte.

   O estado por baixo é o do Livre (sem matéria o host abre `mesa-free`): a
   tela cobre a Mesa, que fica `inert` atrás, e "Estudar sem matéria" sai daqui
   para a aba Livre. Nada do Livre é desligado. */

let active=false;
/* Qual primeira abertura está valendo (`entry` do núcleo): "setup" ou "empty". */
let kind='setup';
/* Havia matéria na última leitura do host? Fora da tela (a pessoa foi para a
   aba Livre), só volta quando passa de ter matéria a não ter nenhuma. */
let seenCourses=null;
let state=initialSetup('setup');
/* Cópia do config em quarentena (#664): o aviso fica no slot persistente da
   abertura inteira, não no toast — fechá-la no meio não o gasta, o próximo
   boot o deriva do disco de novo. `corruptRecovered` (#684) troca o texto
   quando a parte legível da cópia foi restaurada. */
let corruptBackup='';
let corruptRecovered=false;
/** @type {Record<string, any>} */
let facts={kind:'setup',opencodeFound:false,opencodeBinary:'',opencodeOldVersion:'',installSupported:false,platform:'',dataFolder:'',obsidianVault:'',pdfNames:[],elsewhere:0};
let creating=false;
let wired=false;
/* O painel de provedores avisa quando algum provedor conecta: com o tutor
   ligado e essa leitura quente, o painel sai de cena; sem conexão, fica. */
let providersConnected=false;
/** @type {{createCourse: (course: Record<string, any>) => Promise<unknown>}} */
let hooks={createCourse:async()=>{}};
/** @type {HTMLElement[]} */
let benched=[];
/** Estado vivo da instalação do OpenCode na tela (#release OpenCode). */
/** @type {import('./setup-view.mjs').SetupInstall} */
let install={state:'idle',phase:'',percent:-1,errorCode:'',error:'',version:''};
/* O passeio do "Como funciona" anda sozinho, um quadro a cada 2,6 s, e para de
   vez no primeiro clique em Próximo/Voltar ou num indicador de quadro, ou na
   primeira tecla; no último quadro não dá a volta (#90, que substitui a
   decisão de laço registrada em docs/design/DECISOES.md). */
const TOUR_STEP_MS=2600;
let tourTimer=0;

const announce=()=>{try{window.dispatchEvent(new Event('desk-tutor-link'));}catch{}};

export const isFirstRun=()=>active;

const actions={
 Connect:()=>{connect().catch(()=>{});},
 OpenTutorSettings:()=>window.dispatchEvent(new CustomEvent('desk-open-settings',{detail:{section:'pastas'}})),
 /* Começar sem plano pago (#44): evento, para não depender do diálogo. */
 UseFreeModels:()=>window.dispatchEvent(new Event('desk-open-free-models')),
 ChangeDataFolder:(folder)=>{changeDataFolder(folder);},
 InstallOpenCode:()=>{runInstall();},
 UpdateOpenCode:()=>{if(window.confirm(t('firstrun.tutor.opencodeOldConfirm',{version:facts.opencodeOldVersion})))runInstall();},
 ChooseOpenCode:()=>{chooseOpenCode();},
 OpenOpenCodeHelp:()=>{window.desk.openExternal?.('https://opencode.ai/v2/docs/').catch(()=>{});},
};

/* O aviso da quarentena (#664) no slot dele: mesmo padrão role=alert do
   erro de instalação, texto refeito a cada paint (a troca de idioma repinta). */
function paintCorruptNote(){
 const note=$('#setup-corrupt-note');
 if(!note)return;
 note.hidden=!corruptBackup;
 if(corruptBackup)note.textContent=t(corruptRecovered?'config.corruptRecovered':'config.corruptBackedUp',{file:corruptBackup});
}

function paint(){
 if(!active)return;
  /* A lista visível vem da janela (`visibleEngines()`, a mesma que oferece os
     motores): cópia paralela nos fatos anunciava motor invisível (#725). */
  paintSetup(state,{...facts,visibleEngines:visibleEngines(),providersConnected},actions,install);paintSetupOptions();paintCorruptNote();
 if(stepId(state)==='tutor'&&!state.connecting&&(!state.online||!providersConnected)&&(facts.opencodeFound||facts.opencodeOldVersion))refreshOpenCodeProviders('setup');
}

function stopTour(){
 if(!tourTimer)return;
 clearTimeout(tourTimer);
 tourTimer=0;
}

function scheduleTour(){
 stopTour();
 if(!active||!tourRuns(state))return;
 tourTimer=window.setTimeout(()=>{
  tourTimer=0;
  if(!active||!tourRuns(state))return;
  state=advanceTour(state);
  paint();
  scheduleTour();
 },TOUR_STEP_MS);
}

/* #619: o foco que nasce no passo não desenha o anel — o anel é do teclado:
   quem sai e volta com Tab recebe o :focus-visible como em todo botão. Sem
   isto, o Começar nascia com a moldura dupla (botão + anel da mesma cor). O
   campo do nome mantém o foco comum, como todo campo de texto. */
function focusStep(){
 const target=focusTarget(state);
 if(target)target.focus(target.id==='setup-next'?{focusVisible:false}:undefined);
}

/** Troca o estado e repinta; o foco vai para o campo do passo novo. */
function move(next){
 const changed=next.step!==state.step;
 state=next;
 paint();
 scheduleTour();
 if(changed)focusStep();
}

/* Matéria de verdade: a aba Livre (`kind: 'free'`) não conta. */
const hasCourses=data=>(data?.courses||[]).some(course=>course?.kind==='course');

/* O host diz `needsSetup` e a lista de matérias; o núcleo diz qual primeira
   abertura vale ("setup", "empty" ou ""). */
function entryOf(data){
 return String(firstRun.entry(!!data?.needsSetup,hasCourses(data)));
}

/* ---------- ações ---------- */

/* A pasta (escolhida ou solta) passa pelo host: ele diz qual é a pasta da
   matéria, quantos PDFs tem, os primeiros nomes e o que ficou de fora. A
   escolhida nasce do diálogo no main (`firstRunResolvePickedFolder`, #636);
   a solta, como `File` (`firstRunResolveDrop`). */
async function takeFolder(out){
 facts={...facts,pdfNames:out.pdfNames||[],elsewhere:out.elsewhere||0};
 state={...state,folder:out.folder,pdfCount:out.pdfCount||0,alert:false};
 paint();
 if(out.elsewhere>0)toast(t('firstrun.elsewhere',{count:out.elsewhere}));
}

async function pickFolder(){
 if(creating)return;
 try{
  const resolved=await window.desk.firstRunResolvePickedFolder();
  if(resolved)await takeFolder(resolved);
 }catch(error){toast(error?.message||t('firstrun.error.openFolder'));}
}

/* Pasta escolhida por engano (#70): sai, e com ela os nomes e o aviso. */
function removeFolder(){
 if(creating)return;
 facts={...facts,pdfNames:[],elsewhere:0};
 state=clearFolder(state);
 paint();
 $('#first-run-pick').focus();
}

/* #584: a linha de Notas do Pronto troca a pasta; a opção do cofre do Obsidian
   passa o caminho já conhecido e o "Trocar a pasta" abre o seletor. */
async function changeDataFolder(folder){
 try{
  const chosen=folder||await window.desk.firstRunPickDataFolder();
  if(!chosen)return;
  facts={...facts,dataFolder:chosen};
  paint();
 }catch(error){toast(error?.message||t('firstrun.error.openFolder'));}
}

async function takeDropped(files){
 if(creating||!files.length)return;
 try{await takeFolder(await window.desk.firstRunResolveDrop(files));}
 catch(error){toast(error?.message||t('firstrun.error.drop'));}
}

/* Só o botão do último passo cria; o núcleo confirma nome e pasta antes. */
async function create(){
 if(creating||!active)return;
 const typed=state.name;
 if(!firstRun.canCreate(typed,state.folder))return;
 creating=true;
 try{
  /* "empty": a pasta de dados já valia e não é pedida nem regravada. */
  await hooks.createCourse({id:firstRun.courseId(typed,state.folder),name:typed.trim(),folder:state.folder,dataFolder:String(firstRun.dataToConfirm(kind,facts.dataFolder)),tools:state.tools});
  leave();
 }catch(error){toast(error?.message||t('firstrun.error.create'));}
 finally{creating=false;}
}

function advance(){
 if(stepId(state)==='ready'){create();return;}
 move(nextSetup(state));
}

async function chooseLanguage(event){
 const language=event.target.closest?.('[data-language]')?.dataset.language;
 if(!language)return;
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
 active=false;
 corruptBackup='';corruptRecovered=false;paintCorruptNote();
 stopTour();
 kind='setup';
 delete document.body.dataset.firstRun;
 cancelOpenCodeProviderLogin('setup');
 bench(false);
 announce();
}

/* Instalação do OpenCode: a casca do main responde com a versão conferida e
   a detecção refeita. O erro volta ao botão; nada de sair da tela. */
async function runInstall(){
 if(install.state==='installing')return;
 install={state:'installing',phase:'prepare',percent:-1,errorCode:'',error:'',version:''};
 paint();
 try{
  if(typeof window.desk.openCodeInstall!=='function')throw Error(t('firstrun.install.failed'));
  const result=await window.desk.openCodeInstall();
  if(!result?.ok){
   const failure=/** @type {Error & {code?: string, [field: string]: any}} */ (Error(String(result?.message||t('firstrun.install.failed'))));
   failure.code=String(result?.code||'failed');
   throw failure;
  }
  let detected=result.detected||{};
  try{
   const data=await window.desk.getConfig();
   detected={...detected,detectedOpenCode:data?.detectedOpenCode||detected.detectedOpenCode,detectedOpenCodeOldVersion:data?.detectedOpenCodeOldVersion||''};
   S.detected={...(S.detected||{}),opencode:data?.detectedOpenCode||''};
  }catch{/* a detecção do retorno já basta para a tela */}
  const binary=String(detected.detectedOpenCode||result.binary||'');
  facts={...facts,opencodeFound:binary,opencodeBinary:binary,opencodeOldVersion:String(detected.detectedOpenCodeOldVersion||'')};
  install={state:'done',phase:'done',percent:100,errorCode:'',error:'',version:String(result.version||'')};
  window.dispatchEvent(new Event('desk-engine-facts'));
  refreshOpenCodeProviders('setup',{force:true});
 }catch(error){
  /* A tela usa o código; a mensagem técnica (HTTP, hash, fs) fica no log do
     host e nunca aparece crua aqui. */
  install={state:'error',phase:'',percent:-1,errorCode:String(error?.code||'failed'),error:String(error?.message||''),version:''};
 }
 paint();
}

/* Escolher manualmente o OpenCode (#102): o diálogo é o do main
   (`pick-executable`, o mesmo de Pi/Claude/Xournal++) e o caminho fica no
   `config.json`; a detecção refeita diz se ele responde e em que versão. */
async function chooseOpenCode(){
 try{
  if(typeof window.desk.pickExecutable!=='function')throw Error(t('firstrun.error.openCode'));
  const chosen=await window.desk.pickExecutable('opencode');
  if(!chosen)return;
  const info=await window.desk.getConfig();
  const data=await window.desk.saveConfig({...info.config,opencodePath:chosen});
  /* O save-config para a ponte (main.cjs): o voo corrente não vale mais —
     mesmo tratamento do `adoptSavedConfig` (revisão connect-parar, achado 4). */
  S.connected=false;invalidateConnect();
  const binary=String(data?.detectedOpenCode||'');
  facts={...facts,opencodeFound:binary,opencodeBinary:binary,opencodeOldVersion:String(data?.detectedOpenCodeOldVersion||'')};
  S.detected={...(S.detected||{}),opencode:binary};
  paint();
  window.dispatchEvent(new Event('desk-engine-facts'));
  refreshOpenCodeProviders('setup',{force:true});
 }catch(error){toast(error?.message||t('firstrun.error.openCode'));}
}

/* ---------- ligação ---------- */

function typing(){
 state={...state,name:$('#first-run-name').value};
 paint();
}

const hasFiles=transfer=>[...(transfer?.types||[])].includes('Files');

/* Vale soltar em qualquer ponto da tela no passo dos PDFs; nos outros, soltar
   não abre o arquivo na janela (o Electron navegaria até ele). */
function wireDrop(setup){
 const over=event=>{
  if(!active||!hasFiles(event.dataTransfer))return;
  event.preventDefault();
  const here=stepId(state)==='folder';
  if(event.dataTransfer)event.dataTransfer.dropEffect=here?'copy':'none';
  if(here&&!state.alert){state={...state,alert:true};paint();}
 };
 setup.addEventListener('dragenter',over);
 setup.addEventListener('dragover',over);
 setup.addEventListener('dragleave',event=>{
  if(setup.contains(event.relatedTarget)||!state.alert)return;
  state={...state,alert:false};paint();
 });
 setup.addEventListener('drop',event=>{
  if(!active||!hasFiles(event.dataTransfer))return;
  event.preventDefault();
  state={...state,alert:false};
  if(stepId(state)!=='folder'){paint();return;}
  takeDropped(Array.from(event.dataTransfer.files||[]));
 });
}

function wire(){
 if(wired)return;
 wired=true;
 /* A cena mora no palco (largo) ou dentro do cartão (compacto); quem escolhe
    é a largura da janela, e a troca não repinta o passo. */
 const cenaCompacta=window.matchMedia('(max-width: 1100px)');
 const pelaCena=()=>placeSceneColumn(cenaCompacta.matches);
 cenaCompacta.addEventListener?.('change',pelaCena);
 pelaCena();
 const setup=$('#setup');
 const input=$('#first-run-name');
 input.addEventListener('input',typing);
 input.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
  event.preventDefault();advance();
 });
 $('#setup-examples').addEventListener('click',event=>{
  const example=event.target.closest?.('button');
  if(!example)return;
  input.value=example.textContent.trim();
  move({...state,name:input.value});
  input.focus();
 });
 $('#first-run-pick').addEventListener('click',pickFolder);
 $('#setup-folder-remove').addEventListener('click',removeFolder);
 /* O acento vale na hora no setup (#70), como nas Configurações. */
 wireAccentPicker($('#setup-accent'),{current:()=>S.currentAccent,choose:id=>{applyAccent(id);save(true);}});initSetupOptions();
 $('#first-run-pick').addEventListener('mouseenter',()=>{if(!state.folder){state={...state,alert:true};paint();}});
 $('#first-run-pick').addEventListener('mouseleave',()=>{if(state.alert){state={...state,alert:false};paint();}});
 $('#setup-next').addEventListener('click',advance);
 $('#setup-back').addEventListener('click',()=>move(backSetup(state)));
 $('#setup-skip-tour').addEventListener('click',()=>move(goToStep(state,'name')));
 /* #90: o indicador de quadro escolhe o quadro e para o passeio automático. */
 $('#setup-dots').addEventListener('click',event=>{
  if(!active||stepId(state)!=='tour')return;
  const dot=event.target.closest?.('i');
  if(!dot)return;
  move(goToTourFrame(state,[...$('#setup-dots').children].indexOf(dot)));
 });
 /* "Como a Mesa funciona" leva ao passeio; ⌘/ continua abrindo o Guia. */
 $('#first-run-help').addEventListener('click',()=>move(goToStep(state,'tour')));
 $('#setup-free').addEventListener('click',leave);
 $('#first-run-language').addEventListener('click',chooseLanguage);
 $('#setup-language').addEventListener('click',chooseLanguage);
 $('#setup-tools').addEventListener('click',event=>{
  const tool=/** @type {HTMLElement|null} */(event.target)?.closest?.('[data-tool]');
  if(tool)move(toggleSetupTool(state,/** @type {HTMLElement} */(tool).dataset.tool||''));
 });
 /* Enter no último passo cria, fora de um campo ou botão (que já agem sozinhos). */
 setup.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||stepId(state)!=='ready'||event.target.closest?.('button,input'))return;
  event.preventDefault();create();
 });
 /* #90: a primeira tecla para o passeio automático; as de navegação andam o
    quadro. Na janela porque, depois de um clique no texto, o foco pode cair
    fora do `#setup`. */
 window.addEventListener('keydown',event=>{
  if(!active||stepId(state)!=='tour')return;
  if(['Shift','Control','Alt','Meta'].includes(event.key))return;
  if(['ArrowRight','ArrowDown','ArrowLeft','ArrowUp','PageDown','PageUp','Home','End'].includes(event.key))event.preventDefault();
  move(tourKeyFrame(state,event.key));
 });
 wireDrop(setup);
 window.addEventListener(LANGUAGE_EVENT,paint);
 window.desk.onOpenCodeInstallProgress?.(payload=>{
  if(!active||install.state!=='installing')return;
  const phase=String(payload?.phase||install.phase||'');
  const percent=Number(payload?.percent);
  /* Percentual só existe no download e nunca volta: fases sem número têm
     barra indeterminada, sem herdar o 99% anterior. */
  const next=Number.isFinite(percent)?Math.max(0,Math.min(100,percent)):-1;
  const shown=next<0?-1:Math.max(install.percent,next);
  install={...install,phase,percent:shown};
  paint();
 });
 /* O tutor ligou (ou caiu) pelo "Chamar o tutor": o passo do tutor acompanha
    o estado real do link — chamando, ligado ou sem resposta (#576). */
 window.addEventListener('desk-tutor-link',()=>{
  const link=String(S.link?.state||'');
  const next={online:link==='online',connecting:link==='connecting',linkError:link==='error'};
  if(!active||(next.online===state.online&&next.connecting===state.connecting&&next.linkError===state.linkError))return;
  state={...state,...next};paint();
 });
 /* O painel de contas avisa quando um provedor conecta (ou deixa de
    estar): com o tutor ligado, é isso que decide se o painel fica visível. */
 window.addEventListener('desk-providers-result',event=>{
  const connected=!!(/** @type {CustomEvent<{anyConnected?: boolean}>} */ (event)).detail?.anyConnected;
  if(!active||connected===providersConnected)return;
  providersConnected=connected;paint();
 });
 applyIcons(setup,icon);
}

/* Entra na primeira abertura: o host já carregou o estado (Livre) e disse que
   falta configuração ou matéria. `detectedOpenCode` e
   `detectedOpenCodeOldVersion` são o que o host achou do motor; a 1.x aparece
   com a versão e não conta como pronta.
   Sem `needsSetup` o núcleo lê "tem configuração e nenhuma matéria" e vale o
   "empty" (começa no Nome, sem **Mudar**); quem quer a abertura completa passa
   `needsSetup: true`, como o host e o first-run-ui. */
export async function enterFirstRun(data,nextHooks={}){
 hooks={...hooks,...nextHooks};
 kind=entryOf(data)||'setup';
 seenCourses=hasCourses(data);
 corruptBackup=String(data?.corruptConfigBackup||'');corruptRecovered=!!data?.corruptConfigRecovered;
 active=true;
 await initOpenCodeProviders();
 wire();
 let dataFolder='',obsidianVault='';
 try{
  const defaults=await window.desk.firstRunDefaults();
  dataFolder=String(defaults?.dataFolder||'');
  obsidianVault=String(defaults?.obsidianVault||'');
 }catch{/* a tela mostra a sugestão que o host der */}
 let installSupported=false;
 try{installSupported=!!(await window.desk.openCodeInstallSupported?.());}catch{/* a tela oferece o link oficial */}
 install={state:'idle',phase:'',percent:-1,errorCode:'',error:'',version:''};
 facts={kind,opencodeFound:!!data?.detectedOpenCode,opencodeBinary:String(data?.detectedOpenCode||''),opencodeOldVersion:String(data?.detectedOpenCodeOldVersion||''),installSupported,platform:String(data?.platform||''),dataFolder,obsidianVault,pdfNames:[],elsewhere:0};
 state={...initialSetup(kind),online:String(S.link?.state||'')==='online',connecting:String(S.link?.state||'')==='connecting',linkError:String(S.link?.state||'')==='error'};
 $('#first-run-name').value='';
 document.body.dataset.firstRun='true';
 bench(true);
 paint();
 scheduleTour();
 announce();
 focusStep();
 requestAnimationFrame(()=>{if(active&&!document.querySelector('dialog[open]'))focusStep();});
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
 if(!wanted){leave();return;}
 if(active){
  if(wanted!==kind)await enterFirstRun(data,nextHooks);
  else if(data&&'corruptConfigBackup' in data){corruptBackup=String(data.corruptConfigBackup||'');corruptRecovered=!!data.corruptConfigRecovered;paintCorruptNote();}
  return;
 }
 if(had===null||had===true)await enterFirstRun(data,nextHooks);
}
