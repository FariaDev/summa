/* Partida da Mesa (#719: saiu do main.cjs). Carrega config, estado e cursos,
   cria o log e o cache do GeoGebra e liga os hosts centrais sobre o `live` do
   main, na mesma ordem em que o main os criava. O estado vivo continua no
   main: quem recebe o `live` e os acessores lê o valor atual, nunca uma cópia
   da partida. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {bootRuntime,bootUserData,refuseBoot} from './boot-cofre-host.mts';
import {applyEnvOverrides,loadBootConfig} from './desk-boot-config.mts';
import {createDeskVersionLabel} from './desk-version.mts';
import {createGgbCache} from '../ggb-cache.cjs';
import {createDeskLog,processGoneEntry} from '../desk-log.cjs';
import {mergeCourses} from '../courses.cjs';
import {readConfig,setDuplicateCourseLog,installRoot,hasSourceTree} from '../config.cjs';
import {sanitizeState,sanitizePdfPageOffsets} from '../desk-state-sanitize.cjs';
import {deskLayout} from '../state-adapter.cjs';
import {recoverFreePromotions} from '../free-boot-recovery.cjs';
import {createPdfGrants} from '../pdf-grants.cjs';
import type {IpcRegistrar} from './ipc-registrar.mts';
import type {DeskState} from '../types/desk-state.d.ts';

type DeskLive = import('../main.cjs').DeskLive;

const requireLocal = createRequire(import.meta.url);

/** Estado vivo com as duas leituras do tutor que o main pendura depois da fiação. */
export type BootLive = DeskLive & {readTutorPdf: (raw: any) => unknown; readTutorNotebook: (raw: any) => unknown};

type BootApp = {getVersion: () => string; getPath: (name: string) => string; setPath: (name: string, value: string) => void; on: (channel: string, listener: (...args: any[]) => void) => void};

type LanguageHostLike = {
  t: (key: string, args?: any) => string;
  tutorT: (key: string, args?: any) => string;
  logText: (raw: string) => string;
  ui: () => string;
  tutorLanguage: () => string;
  tutorText: (raw: string) => string;
  payload: () => unknown;
};

export type LoadBootDeps = {
  app: BootApp;
  envRuntime?: string;
  persistConfig: boolean;
  deskDir: string;
  freeId: string;
  message: (key: string, args?: Record<string, unknown>) => string;
  logText: (raw: string) => string;
  defaultUserData: () => string;
};

/**
 * A carga da partida: pasta de dados, config (com quarentena de corrupção),
 * runtime, recuperação de restauração interrompida, desk.json saneado e
 * matérias. Devolve os valores iniciais que o main guarda nas suas `let` e
 * entrega aos hosts pelo `live`.
 * @example const boot = loadBootState({app, envRuntime, persistConfig:true, deskDir, freeId, message, logText: raw => languageHost.logText(raw), defaultUserData});
 */
export function loadBootState(deps: LoadBootDeps) {
 const {app,envRuntime,persistConfig,deskDir,freeId,message,logText,defaultUserData} = deps;
 const configDir=bootUserData({envRuntime,defaultUserData,appData:()=>app.getPath('appData')});fs.mkdirSync(configDir,{recursive:true});
 const configFile=path.join(configDir,'config.json');let bootCorruptBackup='',bootCorruptRecovered=false;/* #664/#684: cópia em quarentena e se o legível dela foi restaurado, servidos uma vez no init e no desk.log */
 let config=loadBootConfig({configFile,env:process.env,persist:persistConfig,refusal:refuseBoot,corruptNotice:(file,recovered)=>{bootCorruptBackup=file;bootCorruptRecovered=!!recovered;}});

 const runtime=bootRuntime({envRuntime:envRuntime,config,configDir,appData:()=>app.getPath('appData')});
 fs.mkdirSync(runtime,{recursive:true});
 // A restauração interrompida deve voltar ao estado anterior antes da leitura
 // das sessões e dos leitores, inclusive quando o renderer ainda não existe.
 const restoredBackups=requireLocal('./study-data/backup.cjs').recoverRestore({runtime,log:message=>console.error('[backup]',message)});
 if(restoredBackups.some(result=>!result.ok))throw Error(message('err.restore.interrupted'));
 if(restoredBackups.length){const recoveredConfig=readConfig(configFile);if(recoveredConfig)config=recoveredConfig;}
 const learningRoot=path.join(runtime,'learning');

 const ggbCache=createGgbCache({dir:path.join(runtime,'ggb'),log:(area,line)=>appendLog(area,line)});
 const logFile=path.join(runtime,'desk.log');
 const appendLog=createDeskLog({logFile,logText});if(bootCorruptBackup)appendLog('config',message(bootCorruptRecovered?'config.corruptRecovered':'config.corruptBackedUp',{file:bootCorruptBackup}));setDuplicateCourseLog(line=>appendLog('config',line));
 /* #196: a cópia de código que a troca para o instalador substituiu abre o app
    instalado e sai antes do lock de instância e da janela (`SUMMA_NO_REDIRECT=1` desliga). */
 if(requireLocal('../installed-app-redirect.cjs').redirectToInstalledApp({runtime,deskDir,testMode:process.env.DESK_TEST==='1',log:line=>appendLog('update',line)}))process.exit(0);
 /* #196: quem trocou para o DMG pela 1.4.1 ganha aqui o registro que a troca não gravava. */
 if(process.env.DESK_TEST!=='1')requireLocal('../macos-switch-backfill.cjs').adoptEarlierMacosSwitch({runtime,deskDir,configDir,version:requireLocal('../package.json').version});
 /* #196: no app do DMG, o alias de ~/Applications que levava à cópia substituída sai uma vez. */
 if(process.env.DESK_TEST!=='1')requireLocal('../switch-alias-cleanup.cjs').removeReplacedAlias({runtime,deskDir,log:line=>appendLog('update',line)});
 process.on('uncaughtException',e=>{try{appendLog('main',e&&(e.stack||e.message)||String(e));}catch{/* o log não pode falhar o tratador de erro */}});
 process.on('unhandledRejection',(e: any)=>{try{appendLog('main',(e&&(e.stack||e.message))||String(e));}catch{/* o log não pode falhar o tratador de erro */}});
 /* O Electron entrega (event, details) e (event, webContents, details): até a
    #43 fase 3 o tratador lia `details` do primeiro argumento (o evento) e a
    linha saía sem tipo, motivo nem código (achado pelo tsc). */
 app.on('child-process-gone',(_event,details)=>{try{const gone=processGoneEntry(details);appendLog('child-process-gone',gone.msg,gone.extra);}catch{/* o log não pode falhar o tratador de erro */}});
 app.on('render-process-gone',(_event,_contents,details)=>{try{const gone=processGoneEntry(details);appendLog('render-process-gone',gone.msg,gone.extra);}catch{/* o log não pode falhar o tratador de erro */}});

 const {label:deskVersionLabel,prime:primeDeskVersion}=createDeskVersionLabel({app,deskDir});

 app.setPath('userData',path.join(runtime,'electron'));

 /* Diário externo da promoção Livre → matéria + promoções de store sem diário.
    Roda ANTES de ler desk.json/config.json: um crash no meio da promoção deixa
    arquivos restaurados ou concluídos aqui, e o app nasce consistente. Sessões
    com diário ainda aberto não são tocadas por esta varredura (o diário decide). */
 recoverFreePromotions({runtime,config,log:line=>appendLog('free',line)});
 /* O diário pode ter restaurado/ajustado a config no disco: relê preservando
    os overrides de ambiente (que valem para esta execução). */
 if(fs.existsSync(configFile)){
  const disk=readConfig(configFile);
  if(disk)config=applyEnvOverrides(disk,process.env);
 }
 bootRuntime({envRuntime:envRuntime,config,configDir,appData:()=>app.getPath('appData')});

 const stateFile=path.join(runtime,'desk.json');
 let state: DeskState = {};try{state=JSON.parse(fs.readFileSync(stateFile,'utf8'));}catch{/* sem desk.json: começa com o estado vazio */}
 state=sanitizeState(state);
 state.pdfPageOffsets=sanitizePdfPageOffsets(state.pdfPageOffsets);
 {
  const saved=deskLayout(state);
  state.draft=saved.draft;state.theme=saved.theme;state.accent=saved.accent;state.referenceVisible=saved.referenceVisible;
  state.readingSize=saved.readingSize;state.readingWidth=saved.readingWidth;state.codeSize=saved.codeSize;state.pdfDark=saved.pdfDark;
  /* #101: o desk.json antigo podia ter `mascot`/`appIcon`; os campos saem sem migração. */
  delete state.mascot;delete state.appIcon;
  state.chatWidth=saved.chatWidth;state.calcHeight=saved.calcHeight;state.pdfSplit=saved.pdfSplit;
 }
 const pendingDialogs=new Set();
 let courses=mergeCourses(config,appendLog);
 /* `needsSetup` continua sendo o das matérias de verdade: a aba Livre é virtual
    (id reservado), nunca entra no config/defaults e não desliga a primeira abertura. */
 let courseId: string = state.courseId===freeId?freeId:(courses.some(c=>c.id===state.courseId)?state.courseId!:(courses.find(c=>c.id==='Calculus I')?.id||courses[0]?.id||freeId));
 let course=courses.find(c=>c.id===courseId)?.path||'';
 const courseStates=state.courseStates||{};
 state.ggbBase64=state.ggbBase64||ggbCache.read(courseId);
 ggbCache.remember(courseId,typeof state.ggbBase64==='string'?state.ggbBase64:'');
 const allowed=new Set<string>(),allowedXopp=new Set<string>();const pdfDisk=new Map();
 const pdfGrants=createPdfGrants({allowed});
 let session=state.session||'';
 const takeCorruptNotice = () => {
  if (!bootCorruptBackup) return null;
  const notice = {file: bootCorruptBackup, recovered: bootCorruptRecovered};
  bootCorruptBackup = '';
  bootCorruptRecovered = false;
  return notice;
 };
 return {configFile, persistConfig, config, runtime, learningRoot, ggbCache, logFile, appendLog, stateFile, state, courseStates, courses, courseId, course, session, pendingDialogs, allowed, allowedXopp, pdfDisk, pdfGrants, deskVersionLabel, primeDeskVersion, takeCorruptNotice};
}

export type BootStart = ReturnType<typeof loadBootState>;

export type WireBootDeps = {
  boot: BootStart;
  live: BootLive;
  registrar: IpcRegistrar;
  deskDir: string;
  freeId: string;
  testMode: boolean;
  trustedMainSender: (event: any) => boolean;
  languageHost: () => LanguageHostLike;
  message: (key: string, args?: Record<string, unknown>) => string;
  openExternalLink: (url: string) => unknown;
  confirmExternalLink: (url: string) => boolean;
  BrowserWindow: new (...args: any[]) => any;
  WebContentsView: new (...args: any[]) => any;
  dialog: any;
  nativeImage: any;
  sessionFromPartition: (partition: string) => any;
  roundsLocked: () => boolean;
  registerTutorLivro: (inner: any) => any;
};

/**
 * A fiação central da partida, na ordem do main de hoje: GeoGebra, motor dos
 * tutores, handoff de sessão, ponte, aba Livre, estado de matéria, guardas,
 * chat lateral, materiais do tutor, prévias, livros, PDF do chat e atividades.
 * Cada host recebe o `live` ou acessores para o que o main cria depois.
 * @example const wiring = wireBootHosts({boot, live, registrar, deskDir, freeId, testMode, trustedMainSender, languageHost: () => languageHost, message, openExternalLink, confirmExternalLink, BrowserWindow, WebContentsView, dialog, nativeImage, sessionFromPartition, roundsLocked: () => deps.roundsLocked(), registerTutorLivro});
 */
export function wireBootHosts(deps: WireBootDeps) {
 const {live, registrar, deskDir: bootDeskDir} = deps;
 const lang = () => deps.languageHost();
 const {runtime, stateFile, courseStates, allowed, allowedXopp, pdfGrants, ggbCache, appendLog, learningRoot, deskVersionLabel, primeDeskVersion, pendingDialogs, configFile, persistConfig} = deps.boot;
 const freeId = deps.freeId;
 const testMode = deps.testMode;
 const trustedMainSender = deps.trustedMainSender;
 const message = deps.message;
 const dialog = deps.dialog;
 const BrowserWindow = deps.BrowserWindow;
 const {createGeogebraHost} = requireLocal('../geogebra-host.cjs');
 const {createTutorEngineHost} = requireLocal('../tutor-engine-host.cjs');
 const {createSessionHandoffHost} = requireLocal('../session-handoff-host.cjs');
 const {historyIdentity} = requireLocal('./history-identity.cjs');
 const {createPromptImages} = requireLocal('../prompt-images.cjs');
 const {createOpenCodeTutorHost} = requireLocal('../opencode-tutor-host.cjs');
 const {createOpenCodeInstallHost} = requireLocal('../opencode-install-host.cjs');
 const {createTutorBridgeHost} = requireLocal('../tutor-bridge-host.cjs');
 const {createActivityStore} = requireLocal('../activity-store.cjs');
 const {createFreeSessionHost} = requireLocal('../free-session-host.cjs');
 const {createCourseStateHost} = requireLocal('../course-state-host.cjs');
 const {createDeskGuards} = requireLocal('../desk-guards-host.cjs');
 const {createFreePromotionHost} = requireLocal('../free-promotion-host.cjs');
 const {createMesaSidechat} = requireLocal('../sidechat-host.cjs');
 const {createTutorMaterialBridge} = requireLocal('../tutor-materials.cjs');
 const {createActivityRuntime,fileGuardOptions} = requireLocal('../activity-runtime.cjs');
 const {createLinkConfirmHost} = requireLocal('../link-confirm-host.cjs');
 const {createReviewProposalHost} = requireLocal('../review-proposal-host.cjs');
 const review = requireLocal('../review.cjs');
 const {createActivityPreview} = requireLocal('../activity-preview.cjs');
 const {createFigurePreview} = requireLocal('../figure-preview.cjs');
 const {createPdfPageReader} = requireLocal('../pdf-page-text.cjs');
 const {createPdfPageRenderer} = requireLocal('../pdf-page-render.cjs');
 const {createChatPdfGrants} = requireLocal('../chat-pdf-grants.cjs');
 const {resolveTutorPdf} = requireLocal('../pdf-read-path.cjs');
 const {createChatPdfHost} = requireLocal('../chat-pdf-host.cjs');
 const {createActivityHost} = requireLocal('../activity-host.cjs');
 const {createActivityBridge} = requireLocal('../activity-bridge.cjs');
 const {createMaterialPreviewHost} = requireLocal('../material-preview-host.cjs');
 const materialPdf = requireLocal('../material-pdf.cjs');
 const materialModel = requireLocal('../material-model.cjs');
 const courseMaterials = requireLocal('./study-data/course-materials.cjs');
 const free = requireLocal('../free-workspaces.cjs');
 const {packDirFor} = requireLocal('../geogebra-pack.cjs');
 const nativeImage = deps.nativeImage;
 const ggb=createGeogebraHost({WebContentsView:deps.WebContentsView,openExternal:deps.openExternalLink,confirmExternal:deps.confirmExternalLink,win:()=>live.win,deskState:()=>live.state,courseKey:()=>live.courseId===freeId?`free-${live.freeSessionId}`:live.courseId,snapshotTarget:()=>captureGgbSnapshotTarget(),runtime,appendLog,tutorT:(key,args)=>lang().tutorT(key,args),ggbPage:testMode&&process.env.LEARNING_DESK_GGB_PAGE||undefined,
  /* Teste: só o pacote que o teste aponta (um `setup` de verdade na máquina de quem testa não pode mudar o resultado). */
  ggbPackDir:testMode?process.env.LEARNING_DESK_GGB_PACK||'':hasSourceTree()?packDirFor(installRoot()):path.join(runtime,'geogebra')});
 const {engine,isNative,openCodeBinary,claudeBinary,claudeDetector,openCodeDefault,defaultEngine,newSessionPath,resumeSession,visibleEngines,descriptorCache,conversationData,sessionInfo,prepareClaude,prepareOpenCode,prepareClaudeSide,prepareOpenCodeSide,testClaudeSdkLoader,previewFile,engineFacts,engineFactsPrime,legacyHistory}=createTutorEngineHost({live,runtime,deskDir:bootDeskDir,TEST_MODE:testMode,FREE_ID:freeId});
 const sessionHandoff=createSessionHandoffHost({runtime,live,engine,engineFacts,visibleEngines,legacyHistory,sourceInCourse:file=>{try{return courseSessions().some(s=>s.path===file);}catch{return false;}},freeId,tutorT:(key,args)=>lang().tutorT(key,args)});
 live.session=resumeSession(live.session,live.courseId);
 const {readableImage,promptImages,trimMessageImages}=createPromptImages({runtime,deskDir:bootDeskDir,learningRoot,nativeImage});
 const openCodeTutor=createOpenCodeTutorHost({live,runtime,ggbBridge:()=>ggb.bridgeFile,appendLog,captureActivityScope,prepareOpenCode,prepareOpenCodeSide,openCodeBinary});createOpenCodeInstallHost({registrar,win:()=>live.win,runtime,env:process.env,testMode:testMode,log:appendLog,detect:()=>({detectedOpenCode:openCodeBinary()})});
 const {connect,assertIdle,stopBridge,parkBridge,stopParkedBridges}=createTutorBridgeHost({live,runtime,ggb,pendingDialogs,appendLog,captureActivityScope,prepareTutorMaterial,engine,prepareClaude,testClaudeSdkLoader,claudeBinary,claudeDetector,isNative,openCodeTutor});
 const activityStore=createActivityStore({runtime});
 const {isPromotedRecord,freeRecordForToken,ensureFreeNativePath,ensureFreeRecord,createFreeSession,freeEntryOf,hydrateFreeRecord,persistFreeSession,freeSessionList,freeWorkspacePayload,focusFreeMaterial,applyFreeCourse}=createFreeSessionHost({live,runtime,FREE_ID:freeId,ggb,engine,defaultEngine,visibleEngines,previewFile,listActivities:conversationId=>activityStore.list({conversationId})});
 const {courseSessions,rememberSession,persist,captureGgbSnapshotTarget,applyCourse,reviewPayload,bookmarksPayload,lastPdfModel,rememberPdfModel,materialContext,initialData}=createCourseStateHost({live,runtime,FREE_ID:freeId,stateFile,courseStates,allowed,pdfGrants,allowedXopp,ggb,ggbCache,appendLog,onDeskSaveStuck:(stuck)=>{if(!live.win||live.win.isDestroyed())return;try{live.win.webContents.send('desk-save-stuck',stuck===true);}catch{/* janela fechando: sem aviso */}},previewFile,sessionInfo,conversationData,historyIdentity,trimMessageImages,resumeSession,freeSessionList,persistFreeSession,applyFreeCourse,freeWorkspacePayload,captureAvailable,deskVersionLabel});
 const {isFree,assertNoFreeMutation,assertNoNav,freeMutate,activityMutate,withHostNav}=createDeskGuards({live,FREE_ID:freeId,persist,appendLog});
 const {runFreePromotion}=createFreePromotionHost({live,runtime,configFile,stateFile,persistConfig,courseStates,allowedXopp,ggbCache,appendLog,freeEntryOf,previewFile,engine,stopBridge,applyCourse,persist});
 const bootFree=live.courseId===freeId?ensureFreeRecord():null;
 if(bootFree)hydrateFreeRecord(bootFree);/* depois dos hosts: a hidratação pergunta o `engine` ao host do tutor */
 function captureHelper(){return [path.join(bootDeskDir,'..','visual-check','windows'),path.join(installRoot(),'visual-check','windows')].filter(Boolean).find(p=>fs.existsSync(p));}
 /* A captura existe no macOS (helper visual-check + screencapture -l) e no
    Windows (PowerShell/.NET do sistema — capture-win.cjs); fora disso, some. */
 function windowCaptureAvailable(){return (testMode&&!!process.env.LEARNING_DESK_CAPTURE_FIXTURE)||process.platform==='win32'||(process.platform==='darwin'&&!!captureHelper());}
 /* Com um Ambitus pendurado na ponte o Conferir pede a página a ele, em qualquer plataforma (conferir-host.cjs); a ponte troca isto ao subir. */
 let ambitusLinkedSource: () => boolean = () => false;
 const ambitusLinked=()=>ambitusLinkedSource();
 const setAmbitusLinked=(fn: () => boolean)=>{ambitusLinkedSource=fn;};
 function captureAvailable(){return windowCaptureAvailable()||ambitusLinked();}
 function captureAvailabilityPayload(){return {captureAvailable:captureAvailable(),windowCaptureAvailable:windowCaptureAvailable(),ambitusLinked:ambitusLinked()};}

 function validPdf(p){if(typeof p!=='string'||!allowed.has(p))throw Error(message('err.pdf.pick'));return p;}
 /* chat lateral: o gerenciador mora em sidechat-host.cjs; o main entrega o que
    lê do principal por acessores (as variáveis são reatribuídas aqui). */
 const sidechatManager=createMesaSidechat({runtime,roundRefusal:()=>deps.roundsLocked()?lang().t('exam.round.noHints'):'',activityBridge:()=>activityBridge,freeId:freeId,session:()=>live.session,courseId:()=>live.courseId,courses:()=>live.courses,config:()=>live.config,state:()=>live.state,bridge:()=>live.bridge,engine,validPdf,allowedXopp,promptImages,descriptorCache,prepareClaudeSide,connectOpenCodeSide:side=>openCodeTutor.connectSide(side),testClaudeSdkLoader,claudeBinary,claudeDetector,win:()=>live.win,appendLog,languageHost:{tutorT:(key: string,args?: any)=>lang().tutorT(key,args),tutorLanguage:()=>lang().tutorLanguage()},readPdf:raw=>live.readTutorPdf(raw),readNotebook:raw=>live.readTutorNotebook(raw),searchMaterial:raw=>live.studyServices.materialSearch(null,raw),listMaterials:()=>live.studyServices.materialList(null)});
 /* ---------- aba Livre (workspace virtual `mesa-free`) ----------
    Cada conversa Livre tem workspace próprio no store (`free-workspaces.cjs`):
    título/rascunho/materiais/nativePath ficam lá; layout, estudo e rotações
    ficam por sessão em `desk.json` (`state.free.sessions`). A sessão ativa é
    sempre um `sessionId` do store; `session` é o caminho nativo (JSONL do Pi
    ou descritor Claude), e é ele que a fila/`pending` usa como chave. */
 const freeJobs=new Set();
 const tutorMaterialBridge=createTutorMaterialBridge({createMaterial:prepareTutorMaterial,suggestNote:(scope,payload)=>(live.cardHost as any).suggestNoteFromGrant(scope,payload),tutorText:raw=>lang().tutorText(raw)});
 const activityRuntime=createActivityRuntime({language:()=>lang().ui()});
 function captureActivityScope(){return {courseId:live.courseId,conversationId:live.session,freeSessionId:live.freeSessionId,generation:live.activityGeneration};}
 function activityScopeIsCurrent(scope){return !live.quitting&&!live.navInFlight&&scope.courseId===live.courseId&&scope.conversationId===live.session&&(live.courseId===freeId?scope.freeSessionId===live.freeSessionId:true)&&scope.generation===live.activityGeneration;}/* Fora da Livre freeSessionId é resto da última visita livre (applyCourse não limpa) e não entra na identidade: sem a condição, a concessão estacionada restaurada (#641) nunca casa ao voltar da Livre. */
 /* Link externo de view web (applet do GeoGebra): a pergunta vai ao renderer, que
    mostra o `#link-dialog` do #81; só o "Abrir" volta como `true`. */
 const linkConfirmHost=createLinkConfirmHost({
  send:(channel,payload)=>{
   if(!live.win||live.win.isDestroyed())return false;
   try{live.win.webContents.send(channel,payload);return true;}catch{return false;}
  },
  allowSender:trustedMainSender,
 });
 linkConfirmHost.register(registrar);
 const reviewProposalHost=createReviewProposalHost({
  window:()=>live.win,
  scopeIsCurrent:activityScopeIsCurrent,
  canReview:scope=>scope.courseId!==freeId,
  save:(scope,item)=>{
   if(!activityScopeIsCurrent(scope))throw Error(message('review.error.sessionChanged'));
   review.reviewSave(runtime,{courseId:scope.courseId,mode:'add',item});
   return reviewPayload();
  },
  allowSender:trustedMainSender,
  timeoutMs:Number(process.env.LEARNING_DESK_REVIEW_PROPOSAL_TIMEOUT_MS)||undefined,log:appendLog,
 });
 reviewProposalHost.register(registrar);
 /* Prévia do tutor (#42): janela escondida, offline, com o mesmo quadro isolado
    da conversa (sessão, protocolo e guardas do runtime). Mede antes de publicar
    e responde à ferramenta de prévia; nada é gravado. */
 let previewSessionReady=null;
 function previewSession(){
  if(previewSessionReady)return previewSessionReady;
  const ses=deps.sessionFromPartition('mesa-activity-preview');
   activityRuntime.installProtocol(ses);
   activityRuntime.installSessionGuards(ses, fileGuardOptions({appRoot:bootDeskDir,runtimeRoot:runtime,live}));
   ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
  previewSessionReady=ses;
  return ses;
 }
 const activityPreview=createActivityPreview({runtime:activityRuntime,columnWidth:()=>activityHost.columnWidth(),
  /** @param {{width?: any, height?: any}} options */
  createWindow:({width,height})=>{
   /* Partição própria e em memória (sem `persist:`): a prévia roda em outro
      processo — um laço no documento do tutor não trava os quadros da
      conversa — e nada vai para o disco. Protocolo e guardas do runtime valem
      nela também. */
   const ses=previewSession();
   const preview=new BrowserWindow({show:false,width,height,useContentSize:true,paintWhenInitiallyHidden:true,skipTaskbar:true,focusable:false,
    webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,spellcheck:false}});
   preview.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   preview.webContents.on('will-navigate',event=>event.preventDefault());
   activityRuntime.attachWindow(preview,{watchdog:false});
   return preview;
  }});
 const figurePreview=createFigurePreview();
 /* Janela escondida, o mesmo pdf.js da janela de PDF, em `sandbox`: o main lê o
    caminho autorizado e entrega os bytes pelo canal de render — sem poppler. */
 let pdfRenderer: any = null;
 function renderPdfPage(request,options){
  if(!pdfRenderer)pdfRenderer=createPdfPageRenderer({
   createWindow(){
    const hidden=new BrowserWindow({show:false,width:900,height:1200,skipTaskbar:true,focusable:false,paintWhenInitiallyHidden:true,
     webPreferences:{preload:path.join(bootDeskDir,'pdf-render-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
    hidden.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    hidden.webContents.on('will-navigate',event=>event.preventDefault());
    return hidden;
   },
   html:path.join(bootDeskDir,'pdf-render.html'),registrar});
  return pdfRenderer.render(request,options);
 }
 const pdfPageReader=createPdfPageReader({renderPage:renderPdfPage});
 requireLocal('../livros-host.cjs').registerLivrosHost({registrar,dialog,win:()=>live.win,runtime,allowSender:trustedMainSender,
  indexar:requireLocal('./livros/indice-janela.cjs').criarIndexador({BrowserWindow,registrar})});
 const {registrarExercicios,tentativasExercicio}=requireLocal('./livros/exercicio-host.cjs');
 const lerLivroTutor=requireLocal('./livros/tutor-leitura.cjs').criarLeituraTutor({
  runtime,tentativas:(id,exercicioId)=>tentativasExercicio(runtime,id,exercicioId),
 });
 const depsAtividadeLivro={
  registrar,runtime,allowSender:trustedMainSender,language:()=>lang().ui(),reviewPayload,log:appendLog,
  worker:({cwd,systemPrompt})=>defaultEngine()==='claude'
   ?requireLocal('./agents/claude-review-draft.cjs').createClaudeDraftBridge({cwd,systemPrompt,claudePath:claudeBinary(),
    detectClaude:claudeDetector(),sdkLoader:testClaudeSdkLoader()})
   :openCodeTutor.draft({cwd,systemPrompt}),
 };
 const quizSecaoLivro=requireLocal('./livros/secao-quiz.cjs').registrarQuizSecao(depsAtividadeLivro);
 const provaCapituloLivro=requireLocal('./livros/prova-capitulo.cjs').registrarProvaCapitulo(depsAtividadeLivro);
 const exerciciosLivro=registrarExercicios(depsAtividadeLivro);
 /* O tutor de livros é exceção nomeada do registrador (#633) e espera o ipcMain cru: quem o entrega é o callback do main, neste mesmo ponto da fiação. */
 const tutorLivro=deps.registerTutorLivro({
  engine:defaultEngine,promptImages,ler:lerLivroTutor,t:(key,args)=>lang().tutorT(key,args),openCodeDefault,
  emit:(id,state)=>{if(live.win&&!live.win.isDestroyed())live.win.webContents.send('livros-tutor-evento',{id,state});},
  connect:({id,descriptor,engine,onEvent})=>{
   const {createClaudeSideEngine,createOpenCodeSideEngine}=requireLocal('../sidechat-engine.cjs');
   const options={id,descriptor,runtime,onEvent,log:appendLog};
   if(engine==='opencode')return createOpenCodeSideEngine({...options,connect:side=>openCodeTutor.connectSide({...side,bookId:id})});
   return createClaudeSideEngine({...options,prepare:record=>prepareClaudeSide(record,id),sdkLoader:testClaudeSdkLoader(),claudePath:claudeBinary(),
    detectClaude:claudeDetector(),readBook:args=>lerLivroTutor(id,args),viewFigure:raw=>figurePreview.preview(raw),tutorLanguage:()=>lang().tutorLanguage()});
  },
 });
 /* Leitura do tutor: a pasta irmã vale só para a biblioteca; avulso (aberto,
    solto, restaurado fora da biblioteca) vale só por inteiro (`exact`). */
 const chatPdfGrants=createChatPdfGrants({runtime,session:()=>live.session});
 const resolveTutorPdfArg=raw=>{const grants=pdfGrants.resolveArgs(chatPdfGrants.list());return resolveTutorPdf(raw,grants.library,{exact:grants.exact});};
 function readTutorPdf(raw){
  return pdfPageReader.read({file:resolveTutorPdfArg(raw&&raw.path),first:raw&&raw.first,last:raw&&raw.last,imagem:raw&&raw.imagem,girar:raw&&raw.girar,recorte:raw&&raw.recorte,ampliar:raw&&raw.ampliar,marcas:raw&&raw.marcas});
 }
 /* #213/#224: o fundo PDF do `ler_caderno` e do índice da tinta passa pela MESMA autorização do tutor. */
 const authorizeNotebookPdf=file=>{try{return resolveTutorPdfArg(file);}catch{return '';}};
 live.readTutorPdf=readTutorPdf;
 const readTutorNotebook=raw=>requireLocal('./extensions/summa-mcp/notebook-tool.mjs').readNotebookPage({caminho:raw&&raw.caminho,pagina:raw&&raw.pagina},{allowedXopp:[...allowedXopp],xournalPath:live.config.xournalPath||'',pdfAuthorize:authorizeNotebookPdf});
 live.readTutorNotebook=readTutorNotebook;
 /* O envio pula o PDF que sumiu e segue (`onSkip`): o motivo fica no log, sem o caminho. */
 const chatPdfHost=createChatPdfHost({pageCount:file=>pdfPageReader.count(file),grant:file=>chatPdfGrants.grant(file),sources:()=>chatPdfGrants.list(),onSkip:text=>appendLog('chat-pdf',text)});
 const activityHost=createActivityHost({store:activityStore,runtime:activityRuntime,captureScope:captureActivityScope,scopeIsCurrent:activityScopeIsCurrent,mutate:activityMutate,allowSender:trustedMainSender,
  measure:spec=>activityPreview.measure(spec),checkPiece:(spec,entradas)=>activityPreview.checkPiece(spec,entradas),inspectPiece:(spec,options)=>activityPreview.inspectPiece(spec,options),resolvePreview:(scope,spec)=>activityPreview.resolveDraft(scope,spec),draftFor:(scope,previaId)=>activityPreview.draftSpec(scope,previaId),
  emit:event=>{if(live.win&&!live.win.isDestroyed())live.win.webContents.send('desk-activity',event);},
 });
 activityHost.register(registrar);
 /* OpenCode (#57): o MCP não sabe o id da chamada; `identifyCaller` o casa pelo SSE. */
 const activityBridge=createActivityBridge({publish:async(scope,spec,caller)=>activityHost.publish(scope,spec,await openCodeTutor.identifyCaller(caller)),preview:(raw,options)=>activityPreview.preview(raw,options),publishPreview:(scope,result)=>activityHost.publishPreviewResult(scope,result),viewPiece:(scope,raw)=>activityHost.viewPiece(scope,raw),figure:raw=>figurePreview.preview(raw),
  /* `ler_pdf`: biblioteca (NFC/NFD) ou PDF na mesma pasta. `validPdf` segue para o IPC da janela. */
  pdfPage:raw=>readTutorPdf(raw),notebookPage:raw=>live.readTutorNotebook(raw),bookPage:lerLivroTutor,
  searchMaterial:(scope,raw)=>live.studyServices.materialSearch(scope,raw),materialList:async scope=>live.studyServices.materialList(scope),progressSummary:async scope=>live.studyServices.progressSummary(scope),
  reviewProposal:(scope,raw,options)=>reviewProposalHost.propose(scope,raw,options),
  card:(scope,raw)=>{const id=String(/** @type {{conversationId?: string}} */ (scope)?.conversationId||'');if(id.startsWith('sc-'))return sidechatManager.showCard(id,raw);if(!live.cardHost)throw Error('Os cartões ainda não estão prontos nesta janela.');return (live.cardHost as any).show(scope,raw);},
  tutorText:raw=>lang().tutorText(raw)});
 const materialPreviewHost=createMaterialPreviewHost({
  renderPdf:options=>materialPdf.renderPdf(options),
  captureScope:()=>({courseId:live.courseId,session:live.session,freeSessionId:live.freeSessionId}),
  scopeIsCurrent:scope=>!live.quitting&&!live.navInFlight&&scope.courseId===live.courseId&&scope.session===live.session&&scope.freeSessionId===live.freeSessionId,
  allowSender:trustedMainSender,
  contextName:materialContext,
 });
 materialPreviewHost.register(registrar);
 function materialEvent(scope,payload){if(live.win&&!live.win.isDestroyed())live.win.webContents.send('tutor-material',{courseId:scope.courseId,conversationId:scope.session,...payload});}
 /** @param {import('../types/host-deps').MaterialScope} scope @param {{title?: string, markdown?: string, modelo?: string, opcoes?: Record<string, any>, signal?: AbortSignal}} [request] */
 async function prepareTutorMaterial(scope: any,{title,markdown,modelo,opcoes,signal}: any = {}){
  return freeMutate('tutor-pdf',async()=>{
   if(scope.courseId!==live.courseId||scope.session!==live.session||(isFree()&&scope.freeSessionId!==live.freeSessionId))throw Error(message('err.pdf.sessionChanged'));
   if(signal?.aborted)throw Error(message('err.pdf.prepCancelled'));
   const checked=await materialPdf.checkMaterial({title,markdown});
   if(signal?.aborted)throw Error(message('err.pdf.prepCancelled'));
   if(scope.courseId!==live.courseId||scope.session!==live.session||(isFree()&&scope.freeSessionId!==live.freeSessionId))throw Error(message('err.pdf.sessionChanged'));
   /* Pedido do tutor → último modelo da matéria/sessão → Livre; as opções do
      pedido valem sobre as do último modelo, que só voltam se for o mesmo. */
   const last=lastPdfModel();
   const picked=materialModel.resolveModel({requested:modelo,last:last?.model});
   const options=materialModel.normalizeOptions(picked.id,opcoes!==undefined?opcoes:(last&&last.model===picked.id?last.options:undefined));
   const draft={id:crypto.randomUUID(),title,markdown,model:picked.id,options,modelSource:picked.source};
   const validation={diagnostics:checked.diagnostics,templateHash:checked.templateHash};
   if(isFree()){
    const workspace=free.updateWorkspace(runtime,scope.freeSessionId,{pdfDraft:draft});
    materialEvent(scope,{status:'prepared',draft,workspace:freeWorkspacePayload(workspace),...validation});
   }else{
    const prepared=courseMaterials.prepareDraft(runtime,scope,{title,markdown,model:draft.model,options:draft.options,modelSource:draft.modelSource});
    materialEvent(scope,{status:'prepared',draft:prepared,...validation});
   }
   return {prepared:true,reviewRequired:true,title:draft.title,model:draft.model,options:draft.options,...validation,message:checked.blocking.length?checked.message:'Conteúdo pronto no diálogo de PDF. O usuário deve revisar e clicar em Salvar PDF e abrir. O arquivo PDF ainda não foi salvo.'};
  });
 }
 let bootReady: Promise<void> | null = null;
 const startBootReady = () => bootReady ??= Promise.all([engineFactsPrime(), primeDeskVersion()]).then(() => {}).catch(() => {});
 const closePdfRenderer = () => { pdfRenderer?.close(); };
 return {ggb,engine,isNative,openCodeBinary,claudeBinary,claudeDetector,openCodeDefault,defaultEngine,newSessionPath,resumeSession,visibleEngines,descriptorCache,conversationData,sessionInfo,prepareClaude,prepareOpenCode,prepareClaudeSide,prepareOpenCodeSide,testClaudeSdkLoader,previewFile,engineFacts,engineFactsPrime,legacyHistory,historyIdentity,sessionHandoff,readableImage,promptImages,trimMessageImages,openCodeTutor,connect,assertIdle,stopBridge,parkBridge,stopParkedBridges,activityStore,isPromotedRecord,freeRecordForToken,ensureFreeNativePath,ensureFreeRecord,createFreeSession,freeEntryOf,hydrateFreeRecord,persistFreeSession,freeSessionList,freeWorkspacePayload,focusFreeMaterial,applyFreeCourse,courseSessions,rememberSession,persist,captureGgbSnapshotTarget,applyCourse,reviewPayload,bookmarksPayload,lastPdfModel,rememberPdfModel,materialContext,initialData,isFree,assertNoFreeMutation,assertNoNav,freeMutate,activityMutate,withHostNav,runFreePromotion,sidechatManager,tutorMaterialBridge,activityRuntime,captureActivityScope,activityScopeIsCurrent,linkConfirmHost,reviewProposalHost,activityPreview,figurePreview,pdfPageReader,quizSecaoLivro,provaCapituloLivro,exerciciosLivro,tutorLivro,chatPdfHost,activityHost,activityBridge,materialPreviewHost,validPdf,freeJobs,captureHelper,depsAtividadeLivro,readTutorNotebook,captureAvailable,windowCaptureAvailable,captureAvailabilityPayload,ambitusLinked,setAmbitusLinked,startBootReady,closePdfRenderer};
}
