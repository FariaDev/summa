// @ts-check
const {app,BrowserWindow,ipcMain,dialog,shell,Menu,screen,systemPreferences,nativeImage,nativeTheme,WebContentsView,Notification,powerMonitor,protocol,safeStorage,clipboard,globalShortcut}=require('electron');const {createConferirGlobalShortcut,registerConferirGlobalHost}=require('./conferir-global-shortcut.cjs');
const crypto=require('node:crypto');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const {rendererEntry,loadRenderer}=require('./renderer-entry.cjs');
const {promisify}=require('node:util');const {execFile,spawn}=require('node:child_process');const {once}=require('node:events');
const execFileAsync=promisify(execFile);const {enableDeskCompileCache}=require('./compile-cache.cjs');
const {electronUserData}=require('./user-data.cjs');const {bootUserData,bootRuntime,refuseBoot}=require('./src/boot-cofre-host.mts');
/* Bytecode da partida na pasta de dados do usuário; sem API/permissão, abre sem cache (#desempenho). */
enableDeskCompileCache({dir:path.join(process.env.LEARNING_DESK_RUNTIME||defaultUserData(),'compile-cache')});
const {placeWindow}=require('./lib.cjs');
const {keepWindowOnDisplays}=require('./window-display-host.cjs');
const {mergeCourses,withHiddenCourses}=require('./courses.cjs');
const {readConfig,needsSetup,normalize,setDuplicateCourseLog,installRoot,hasSourceTree,HOME_VAULT,homeVaultExists}=require('./config.cjs');
const firstRun=require('./first-run.cjs');
const {createStudyServices}=require('./src/study-data/services.cjs');
const {createNoteTurnCap}=require('./src/study-data/note-turn-cap.cjs');
const courseMaterials=require('./src/study-data/course-materials.cjs');
const materialPdf=require('./material-pdf.cjs');
const materialModel=require('./material-model.cjs');
const {createMaterialPreviewHost}=require('./material-preview-host.cjs');
const {registerBackupHost}=require('./study-backup-host.cjs');
const {restoreConfiguration}=require('./src/study-data/restore-config.cjs');
const {adoptPackage}=require('./src/study-data/adopt-package.cjs');
const {deskLayout}=require('./state-adapter.cjs');
const {createDeskStateHost}=require('./desk-state-host.cjs');
const {createPassivityFacts}=require('./passivity-host.cjs');
const {isPlainObject,asString,sanitizeCourseState,sanitizeState,sanitizePdfPageOffsets}=require('./desk-state-sanitize.cjs');
const {createDeskLog,processGoneEntry}=require('./desk-log.cjs');
const {createGgbCache}=require('./ggb-cache.cjs');
const {loadBootConfig,applyEnvOverrides}=require('./src/desk-boot-config.mts');
const {createDeskVersionLabel}=require('./src/desk-version.mts');
const {createStudyHeartbeat,heartbeatActive}=require('./src/study-heartbeat.mts');
const {recoverFreePromotions}=require('./free-boot-recovery.cjs');
const {createTutorEngineHost}=require('./tutor-engine-host.cjs');
const {resolveTutorContract}=require('./tutor-contract.cjs');
const {createSessionHandoffHost}=require('./session-handoff-host.cjs');
const {registerTutorSessionIpc}=require('./tutor-session-ipc.cjs');
const {registerTutorPromptHost}=require('./tutor-prompt-host.cjs');
const {createCardHost}=require('./card-host.cjs');
const {registerChatExportHost}=require('./chat-export-host.cjs');
const {registerStudyRecordsHost}=require('./study-records-host.cjs');
const {createCourseStateHost}=require('./course-state-host.cjs');const {historyIdentity}=require('./src/history-identity.cjs');
const {createDeskMenu,mainWindowMenuBar}=require('./desk-menu.cjs');const {titleBarOptions,usesOverlayTitleBar,registerTitleBar}=require('./title-bar-host.cjs');
const {createDeskNotifier}=require('./desk-notify-host.cjs');
const {createFreePromotionHost}=require('./free-promotion-host.cjs');
const {writeConfigPreservingExtras}=require('./config-write.cjs');
const {createFreeSessionHost}=require('./free-session-host.cjs');
const {createSessionLibraryHost}=require('./session-library-host.cjs');
const {createDeskGuards}=require('./desk-guards-host.cjs');
const {createTutorBridgeHost}=require('./tutor-bridge-host.cjs');
const {createOpenCodeTutorHost}=require('./opencode-tutor-host.cjs');const {createOpenCodeInstallHost}=require('./opencode-install-host.cjs');
const {createPromptImages}=require('./prompt-images.cjs');
const {captureWindow:captureWindowWin,listWindows:listWindowsWin}=require('./capture-win.cjs');
const {listWindowsMac}=require('./capture-mac.cjs');
const {createConferirHost}=require('./conferir-host.cjs');
const {createPhoneHost}=require('./phone-host.cjs');
const {readPalette,phoneLookCss}=require('./phone-look.cjs');
const {phoneCastCss}=require('./phone-cast.cjs');
const {createLanguageHost}=require('./language-host.cjs');
const {ensureLinuxDesktopEntry}=require('./linux-desktop.cjs');
const {createAppIcon,startupWindowIcon,systemIconTheme}=require('./app-icon-host.cjs');const {WINDOWS_APP_ID,ensureStartMenuShortcut}=require('./windows-shortcut.cjs');
const {removeLegacyBundle}=require('./legacy-bundle.cjs');
const {createOpencodeHost}=require('./opencode-host.cjs');const {toolTestFixtures}=require('./tool-test-fixtures.cjs');
const {createOpenCodeProvidersHost}=require('./opencode-providers-host.cjs');const {createTutorRelink}=require('./tutor-relink.cjs');
const {registerTriageHost}=require('./triage-host.cjs');
const {createKeyStore,electronCipher}=require('./opencode-key-store.cjs');
const {message}=require('./src/i18n.mjs');const {createIpcRegistrar}=require('./src/ipc-registrar.mts');/* Registrador único (#633): os hosts recebem este objeto — nunca o ipcMain cru — e remetente estranho é recusado antes do ouvinte. */const registrar=createIpcRegistrar({ipcMain,allowSender:trustedMainSender,message});
const {createMesaSidechat,registerSidechatIpc}=require('./sidechat-host.cjs');
const {registerFreeHost}=require('./free-host.cjs');
const {registerStudyHost}=require('./study-host.cjs');
const {registerPdfHost}=require('./pdf-host.cjs');
const {registerUpdateHost}=require('./update-host.cjs');
const {registerExecutableHost}=require('./executable-host.cjs');
const {createGeogebraHost}=require('./geogebra-host.cjs');
const {createLinkConfirmHost}=require('./link-confirm-host.cjs');
const {guardPermissions}=require('./web-guards.cjs');
const {packDirFor}=require('./geogebra-pack.cjs');
const {GGB_SCHEME}=require('./ggb-pack-protocol.cjs');
const free=require('./free-workspaces.cjs');
const {createTutorMaterialBridge}=require('./tutor-materials.cjs');
const {createActivityStore}=require('./activity-store.cjs');
const {createActivityRuntime,ACTIVITY_SCHEME,fileGuardOptions}=require('./activity-runtime.cjs');
const {createActivityBridge}=require('./activity-bridge.cjs');
const {createPdfPageReader}=require('./pdf-page-text.cjs');
const {createPdfPageRenderer}=require('./pdf-page-render.cjs');
const {resolveTutorPdf}=require('./pdf-read-path.cjs');const {createPdfGrants}=require('./pdf-grants.cjs');
const {createChatPdfHost}=require('./chat-pdf-host.cjs');
const {createChatPdfGrants}=require('./chat-pdf-grants.cjs');
const {createActivityHost}=require('./activity-host.cjs');
const {createActivityPreview}=require('./activity-preview.cjs');
const {createFigurePreview}=require('./figure-preview.cjs');
const review=require('./review.cjs');
const {createReviewProposalHost}=require('./review-proposal-host.cjs');
protocol.registerSchemesAsPrivileged([{scheme:ACTIVITY_SCHEME,privileges:{standard:true,secure:true,stream:true,supportFetchAPI:false,corsEnabled:false}},{scheme:GGB_SCHEME,privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true,corsEnabled:true}}]);
const FREE_ID=free.freeCourseId();

app.setName('Summa');
if(process.platform==='win32')app.setAppUserModelId(WINDOWS_APP_ID);
const deskDir=__dirname;
const envRuntime=process.env.LEARNING_DESK_RUNTIME;
const persistConfig=!envRuntime;

/* #190: o Electron tirava a pasta de dados do nome do app; com o nome novo,
   fixar a antiga (`<appData>/Mesa de Estudos`) evita abrir vazio em quem já
   usa o app. Um `app.setPath('userData', …)` explícito (o harness dos testes
   isola cada cenário assim, #137) continua valendo. `npm run setup` usa
   `user-data.cjs`; o teste prova que as duas contas batem. */
function defaultUserData(){
 try{return electronUserData(app);}catch{return path.join(os.homedir(),'.mesa-de-estudos');}
}

const configDir=bootUserData({envRuntime,defaultUserData,appData:()=>app.getPath('appData')});fs.mkdirSync(configDir,{recursive:true});
const configFile=path.join(configDir,'config.json');let bootCorruptBackup='',bootCorruptRecovered=false;/* #664/#684: cópia em quarentena e se o legível dela foi restaurado, servidos uma vez no init e no desk.log */
let config=loadBootConfig({configFile,env:process.env,persist:persistConfig,refusal:refuseBoot,corruptNotice:(file,recovered)=>{bootCorruptBackup=file;bootCorruptRecovered=!!recovered;}});

const runtime=bootRuntime({envRuntime,config,configDir,appData:()=>app.getPath('appData')});
fs.mkdirSync(runtime,{recursive:true});
// A restauração interrompida deve voltar ao estado anterior antes da leitura
// das sessões e dos leitores, inclusive quando o renderer ainda não existe.
const restoredBackups=require('./src/study-data/backup.cjs').recoverRestore({runtime,log:message=>console.error('[backup]',message)});
if(restoredBackups.some(result=>!result.ok))throw Error(message('err.restore.interrupted'));
if(restoredBackups.length){const recoveredConfig=readConfig(configFile);if(recoveredConfig)config=recoveredConfig;}
const learningRoot=path.join(runtime,'learning');

const ggbCache=createGgbCache({dir:path.join(runtime,'ggb'),log:(area,line)=>appendLog(area,line)});
const logFile=path.join(runtime,'desk.log');
const {cleanNotebookLeftovers,xournalPluginDirs}=require('./notebook-leftovers.cjs');
const appendLog=createDeskLog({logFile,logText:raw=>languageHost.logText(raw)});if(bootCorruptBackup)appendLog('config',message(bootCorruptRecovered?'config.corruptRecovered':'config.corruptBackedUp',{file:bootCorruptBackup}));setDuplicateCourseLog(line=>appendLog('config',line));
/* #196: a cópia de código que a troca para o instalador substituiu abre o app
   instalado e sai antes do lock de instância e da janela (`SUMMA_NO_REDIRECT=1` desliga). */
if(require('./installed-app-redirect.cjs').redirectToInstalledApp({runtime,deskDir,testMode:process.env.DESK_TEST==='1',log:line=>appendLog('update',line)}))process.exit(0);
/* #196: quem trocou para o DMG pela 1.4.1 ganha aqui o registro que a troca não gravava. */
if(process.env.DESK_TEST!=='1')require('./macos-switch-backfill.cjs').adoptEarlierMacosSwitch({runtime,deskDir,configDir,version:require('./package.json').version});
/* #196: no app do DMG, o alias de ~/Applications que levava à cópia substituída sai uma vez. */
if(process.env.DESK_TEST!=='1')require('./switch-alias-cleanup.cjs').removeReplacedAlias({runtime,deskDir,log:line=>appendLog('update',line)});
process.on('uncaughtException',e=>{try{appendLog('main',e&&(e.stack||e.message)||String(e));}catch{/* o log não pode falhar o tratador de erro */}});
process.on('unhandledRejection',e=>{try{const error=/** @type {{stack?: string, message?: string}} */(e);appendLog('main',error&&(error.stack||error.message)||String(e));}catch{/* o log não pode falhar o tratador de erro */}});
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
bootRuntime({envRuntime,config,configDir,appData:()=>app.getPath('appData')});

const stateFile=path.join(runtime,'desk.json');
/** @type {import('./types/desk-state').DeskState} */
let state={};try{state=JSON.parse(fs.readFileSync(stateFile,'utf8'));}catch{/* sem desk.json: começa com o estado vazio */}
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
let courseId=state.courseId===FREE_ID?FREE_ID:(courses.some(c=>c.id===state.courseId)?state.courseId:(courses.find(c=>c.id==='Calculus I')?.id||courses[0]?.id||FREE_ID));
let course=courses.find(c=>c.id===courseId)?.path||'';
const courseStates=state.courseStates||{};
state.ggbBase64=state.ggbBase64||ggbCache.read(courseId);
ggbCache.remember(courseId,typeof state.ggbBase64==='string'?state.ggbBase64:'');
const allowed=new Set(),allowedXopp=new Set();let win,bridge,lastPersist='',levelsMod,appIcon=null;const pdfDisk=new Map();
const pdfGrants=createPdfGrants({allowed});
const TEST_MODE=process.env.DESK_TEST==='1';
if(!TEST_MODE){if(!app.requestSingleInstanceLock())app.quit();app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.show();win.focus();}});}
let session=state.session||'';
const ggb=createGeogebraHost({WebContentsView,openExternal:openExternalLink,confirmExternal:confirmExternalLink,win:()=>win,deskState:()=>state,courseKey:()=>courseId===FREE_ID?`free-${freeSessionId}`:courseId,snapshotTarget:()=>captureGgbSnapshotTarget(),runtime,appendLog,tutorT:(key,args)=>languageHost.tutorT(key,args),ggbPage:TEST_MODE&&process.env.LEARNING_DESK_GGB_PAGE||undefined,
 /* Teste: só o pacote que o teste aponta (um `setup` de verdade na máquina de quem testa não pode mudar o resultado). */
 ggbPackDir:TEST_MODE?process.env.LEARNING_DESK_GGB_PACK||'':hasSourceTree()?packDirFor(installRoot()):path.join(runtime,'geogebra')});
let freeSessionId='';
/* Chave do último bloco de contexto enviado nesta sessão: contexto igual não é
   reenviado (o histórico já carrega a versão anterior). Zera quando a conversa
   troca, porque aí o histórico que "já tem" é outro. */
let lastContextKey='';
/* Exclusão da aba Livre, navegação e saída (as guardas que os hosts consultam). */
let freeMutation=false,navInFlight=false,deferredPersist=false;
let freeMutationIdle=Promise.resolve(),releaseFreeMutation=null;
let tutorMaterialGrant=null,quitting=false;
/** Modo mini (mini-mode-host.cjs): só existe depois que a janela abre. @type {{windowBounds: () => {x: number, y: number, width: number, height: number} | null, isOn: () => boolean} | null} */
let miniMode=null;
let activityGeneration=1,activityGrant=null,cardHost=null;
/* Estado vivo do main (#43 fase 2): as variáveis continuam aqui e os hosts as
   leem e trocam por estes acessores, no padrão dos `*-host.cjs`. */
const live={
 get config(){return config;},set config(value){config=value;},
 get courses(){return courses;},set courses(value){courses=value;},
 get courseId(){return courseId;},set courseId(value){courseId=value;},
 get course(){return course;},set course(value){course=value;},
 get session(){return session;},set session(value){session=value;},
 get state(){return state;},set state(value){state=value;},
 get win(){return win;},set win(value){win=value;},
 get bridge(){return bridge;},set bridge(value){bridge=value;},
 get freeSessionId(){return freeSessionId;},set freeSessionId(value){freeSessionId=value;},
 get lastContextKey(){return lastContextKey;},set lastContextKey(value){lastContextKey=value;},
 get freeMutation(){return freeMutation;},set freeMutation(value){freeMutation=value;},
 get navInFlight(){return navInFlight;},set navInFlight(value){navInFlight=value;},
 get deferredPersist(){return deferredPersist;},set deferredPersist(value){deferredPersist=value;},
 get quitting(){return quitting;},set quitting(value){quitting=value;},
 get activityGeneration(){return activityGeneration;},set activityGeneration(value){activityGeneration=value;},
 get activityGrant(){return activityGrant;},set activityGrant(value){activityGrant=value;},
 get cardHost(){return cardHost;},set cardHost(value){cardHost=value;},
 get tutorMaterialGrant(){return tutorMaterialGrant;},set tutorMaterialGrant(value){tutorMaterialGrant=value;},
 get lastPersist(){return lastPersist;},set lastPersist(value){lastPersist=value;},
 get levelsMod(){return levelsMod;},set levelsMod(value){levelsMod=value;},
 get freeMutationIdle(){return freeMutationIdle;},set freeMutationIdle(value){freeMutationIdle=value;},
 get releaseFreeMutation(){return releaseFreeMutation;},set releaseFreeMutation(value){releaseFreeMutation=value;},
 /* Serviços criados mais abaixo: só leitura, e só depois da partida. */
 get languageHost(){return languageHost;},
 get activityBridge(){return activityBridge;},
 get activityHost(){return activityHost;},
 get activityPreview(){return activityPreview;},
 get figurePreview(){return figurePreview;},
 get reviewProposalHost(){return reviewProposalHost;},
 get materialPreviewHost(){return materialPreviewHost;},
 get opencodeHost(){return opencodeHost;},
 get sidechatManager(){return sidechatManager;},
 get studyServices(){return studyServices;},
 get tutorMaterialBridge(){return tutorMaterialBridge;},
 get miniMode(){return miniMode;},
};
/** O estado vivo que os hosts recebem (#43 fase 3: o tipo deles sai daqui). @typedef {typeof live} DeskLive */
const {engine,isNative,openCodeBinary,claudeBinary,claudeDetector,openCodeDefault,defaultEngine,newSessionPath,resumeSession,visibleEngines,descriptorCache,conversationData,sessionInfo,prepareClaude,prepareOpenCode,prepareClaudeSide,prepareOpenCodeSide,testClaudeSdkLoader,previewFile,engineFacts,engineFactsPrime,legacyHistory}=createTutorEngineHost({live,runtime,deskDir,TEST_MODE,FREE_ID});
const sessionHandoff=createSessionHandoffHost({runtime,live,engine,engineFacts,visibleEngines,legacyHistory,sourceInCourse:file=>{try{return courseSessions().some(s=>s.path===file);}catch{return false;}},FREE_ID,tutorT:(key,args)=>languageHost.tutorT(key,args)});
session=resumeSession(session,courseId);
const {readableImage,promptImages,trimMessageImages}=createPromptImages({runtime,deskDir,learningRoot,nativeImage});
const openCodeTutor=createOpenCodeTutorHost({live,runtime,ggbBridge:()=>ggb.bridgeFile,appendLog,captureActivityScope,prepareOpenCode,prepareOpenCodeSide,openCodeBinary});createOpenCodeInstallHost({registrar,win:()=>win,runtime,env:process.env,testMode:TEST_MODE,log:appendLog,detect:()=>({detectedOpenCode:openCodeBinary()})});
const {connect,assertIdle,stopBridge,parkBridge,stopParkedBridges}=createTutorBridgeHost({live,runtime,ggb,pendingDialogs,appendLog,captureActivityScope,prepareTutorMaterial,engine,prepareClaude,testClaudeSdkLoader,claudeBinary,claudeDetector,isNative,openCodeTutor});
const activityStore=createActivityStore({runtime});
const {isPromotedRecord,freeRecordForToken,ensureFreeNativePath,ensureFreeRecord,createFreeSession,freeEntryOf,hydrateFreeRecord,persistFreeSession,freeSessionList,freeWorkspacePayload,focusFreeMaterial,applyFreeCourse}=createFreeSessionHost({live,runtime,FREE_ID,ggb,engine,defaultEngine,visibleEngines,previewFile,listActivities:conversationId=>activityStore.list({conversationId})});
const {courseSessions,rememberSession,persist,captureGgbSnapshotTarget,applyCourse,reviewPayload,bookmarksPayload,lastPdfModel,rememberPdfModel,materialContext,initialData}=createCourseStateHost({live,runtime,FREE_ID,stateFile,courseStates,allowed,pdfGrants,allowedXopp,ggb,ggbCache,appendLog,previewFile,sessionInfo,conversationData,historyIdentity,trimMessageImages,resumeSession,freeSessionList,persistFreeSession,applyFreeCourse,freeWorkspacePayload,captureAvailable,deskVersionLabel});
const {isFree,assertNoFreeMutation,assertNoNav,freeMutate,activityMutate,withHostNav}=createDeskGuards({live,FREE_ID,persist,appendLog});
const {runFreePromotion}=createFreePromotionHost({live,runtime,configFile,stateFile,persistConfig,courseStates,allowedXopp,ggbCache,appendLog,freeEntryOf,previewFile,engine,stopBridge,applyCourse,persist});
const bootFree=courseId===FREE_ID?ensureFreeRecord():null;
if(bootFree)hydrateFreeRecord(bootFree);/* depois dos hosts: a hidratação pergunta o `engine` ao host do tutor */
function captureHelper(){return [path.join(__dirname,'..','visual-check','windows'),path.join(installRoot(),'visual-check','windows')].filter(Boolean).find(p=>fs.existsSync(p));}
/* A captura existe no macOS (helper visual-check + screencapture -l) e no
   Windows (PowerShell/.NET do sistema — capture-win.cjs); fora disso, some. */
function windowCaptureAvailable(){return (TEST_MODE&&!!process.env.LEARNING_DESK_CAPTURE_FIXTURE)||process.platform==='win32'||(process.platform==='darwin'&&!!captureHelper());}
/* Com um Ambitus pendurado na ponte o Conferir pede a página a ele, em qualquer plataforma (conferir-host.cjs); a ponte troca isto ao subir. */
let ambitusLinked=()=>false;
function captureAvailable(){return windowCaptureAvailable()||ambitusLinked();}
function captureAvailabilityPayload(){return {captureAvailable:captureAvailable(),windowCaptureAvailable:windowCaptureAvailable(),ambitusLinked:ambitusLinked()};}

function validPdf(p){if(typeof p!=='string'||!allowed.has(p))throw Error(message('err.pdf.pick'));return p;}
/* chat lateral: o gerenciador mora em sidechat-host.cjs; o main entrega o que
   lê do principal por acessores (as variáveis são reatribuídas aqui). */
const sidechatManager=createMesaSidechat({runtime,roundRefusal:()=>rounds.locked()?languageHost.t('exam.round.noHints'):'',activityBridge:()=>activityBridge,freeId:FREE_ID,session:()=>session,courseId:()=>courseId,courses:()=>courses,config:()=>config,state:()=>state,bridge:()=>bridge,engine,validPdf,allowedXopp,promptImages,descriptorCache,prepareClaudeSide,connectOpenCodeSide:side=>openCodeTutor.connectSide(side),testClaudeSdkLoader,claudeBinary,claudeDetector,win:()=>win,appendLog,languageHost:{tutorT:(...args)=>languageHost.tutorT(...args),tutorLanguage:()=>languageHost.tutorLanguage()},readPdf:raw=>live.readTutorPdf(raw),readNotebook:raw=>live.readTutorNotebook(raw),searchMaterial:raw=>live.studyServices.materialSearch(null,raw),listMaterials:()=>live.studyServices.materialList(null)});
/* ---------- aba Livre (workspace virtual `mesa-free`) ----------
   Cada conversa Livre tem workspace próprio no store (`free-workspaces.cjs`):
   título/rascunho/materiais/nativePath ficam lá; layout, estudo e rotações
   ficam por sessão em `desk.json` (`state.free.sessions`). A sessão ativa é
   sempre um `sessionId` do store; `session` é o caminho nativo (JSONL do Pi
   ou descritor Claude), e é ele que a fila/`pending` usa como chave. */
const freeJobs=new Set();
const tutorMaterialBridge=createTutorMaterialBridge({createMaterial:prepareTutorMaterial,suggestNote:(scope,payload)=>live.cardHost.suggestNoteFromGrant(scope,payload),tutorText:raw=>languageHost.tutorText(raw)});
const activityRuntime=createActivityRuntime({language:()=>languageHost.ui()});
function captureActivityScope(){return {courseId,conversationId:session,freeSessionId,generation:activityGeneration};}
function activityScopeIsCurrent(scope){return !quitting&&!navInFlight&&scope.courseId===courseId&&scope.conversationId===session&&(courseId===FREE_ID?scope.freeSessionId===freeSessionId:true)&&scope.generation===activityGeneration;}/* Fora da Livre freeSessionId é resto da última visita livre (applyCourse não limpa) e não entra na identidade: sem a condição, a concessão estacionada restaurada (#641) nunca casa ao voltar da Livre. */
function trustedMainSender(event){return !!win&&!win.isDestroyed()&&event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame;}
/* Link externo de view web (applet do GeoGebra): a pergunta vai ao renderer, que
   mostra o `#link-dialog` do #81; só o "Abrir" volta como `true`. */
const linkConfirmHost=createLinkConfirmHost({
 send:(channel,payload)=>{
  if(!win||win.isDestroyed())return false;
  try{win.webContents.send(channel,payload);return true;}catch{return false;}
 },
 allowSender:trustedMainSender,
});
linkConfirmHost.register(registrar);
const reviewProposalHost=createReviewProposalHost({
 window:()=>win,
 scopeIsCurrent:activityScopeIsCurrent,
 canReview:scope=>scope.courseId!==FREE_ID,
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
 const ses=require('electron').session.fromPartition('mesa-activity-preview');
  activityRuntime.installProtocol(ses);
  activityRuntime.installSessionGuards(ses, fileGuardOptions({appRoot:deskDir,runtimeRoot:runtime,live}));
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
let pdfRenderer=null;
function renderPdfPage(request,options){
 if(!pdfRenderer)pdfRenderer=createPdfPageRenderer({
  createWindow(){
   const hidden=new BrowserWindow({show:false,width:900,height:1200,skipTaskbar:true,focusable:false,paintWhenInitiallyHidden:true,
    webPreferences:{preload:path.join(__dirname,'pdf-render-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
   hidden.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   hidden.webContents.on('will-navigate',event=>event.preventDefault());
   return hidden;
  },
  html:path.join(__dirname,'pdf-render.html'),registrar});
 return pdfRenderer.render(request,options);
}
const pdfPageReader=createPdfPageReader({renderPage:renderPdfPage});
require('./livros-host.cjs').registerLivrosHost({registrar,dialog,win:()=>win,runtime,allowSender:trustedMainSender,
 indexar:require('./src/livros/indice-janela.cjs').criarIndexador({BrowserWindow,registrar})});
const {registrarExercicios,tentativasExercicio}=require('./src/livros/exercicio-host.cjs');
const lerLivroTutor=require('./src/livros/tutor-leitura.cjs').criarLeituraTutor({
 runtime,tentativas:(id,exercicioId)=>tentativasExercicio(runtime,id,exercicioId),
});
const depsAtividadeLivro={
 registrar,runtime,allowSender:trustedMainSender,language:()=>languageHost.ui(),reviewPayload,log:appendLog,
 worker:({cwd,systemPrompt})=>defaultEngine()==='claude'
  ?require('./src/agents/claude-review-draft.cjs').createClaudeDraftBridge({cwd,systemPrompt,claudePath:claudeBinary(),
   detectClaude:claudeDetector(),sdkLoader:testClaudeSdkLoader()})
  :openCodeTutor.draft({cwd,systemPrompt}),
};
const quizSecaoLivro=require('./src/livros/secao-quiz.cjs').registrarQuizSecao(depsAtividadeLivro);
const provaCapituloLivro=require('./src/livros/prova-capitulo.cjs').registrarProvaCapitulo(depsAtividadeLivro);
const exerciciosLivro=registrarExercicios(depsAtividadeLivro);
const tutorLivro=require('./src/livros/tutor-host.cjs').registrarTutorLivro({
 runtime,ipcMain,allowSender:trustedMainSender,engine:defaultEngine,promptImages,ler:lerLivroTutor,t:(key,args)=>languageHost.tutorT(key,args),openCodeDefault,
 emit:(id,state)=>{if(win&&!win.isDestroyed())win.webContents.send('livros-tutor-evento',{id,state});},
 connect:({id,descriptor,engine,onEvent})=>{
  const {createClaudeSideEngine,createOpenCodeSideEngine}=require('./sidechat-engine.cjs');
  const options={id,descriptor,runtime,onEvent,log:appendLog};
  if(engine==='opencode')return createOpenCodeSideEngine({...options,connect:side=>openCodeTutor.connectSide({...side,bookId:id})});
  return createClaudeSideEngine({...options,prepare:record=>prepareClaudeSide(record,id),sdkLoader:testClaudeSdkLoader(),claudePath:claudeBinary(),
   detectClaude:claudeDetector(),readBook:args=>lerLivroTutor(id,args),viewFigure:raw=>figurePreview.preview(raw),tutorLanguage:()=>languageHost.tutorLanguage()});
 },
});
/* Leitura do tutor: a pasta irmã vale só para a biblioteca; avulso (aberto,
   solto, restaurado fora da biblioteca) vale só por inteiro (`exact`). */
const chatPdfGrants=createChatPdfGrants({runtime,session:()=>session});
const resolveTutorPdfArg=raw=>{const grants=pdfGrants.resolveArgs(chatPdfGrants.list());return resolveTutorPdf(raw,grants.library,{exact:grants.exact});};
function readTutorPdf(raw){
 return pdfPageReader.read({file:resolveTutorPdfArg(raw&&raw.path),first:raw&&raw.first,last:raw&&raw.last,imagem:raw&&raw.imagem,girar:raw&&raw.girar,recorte:raw&&raw.recorte,ampliar:raw&&raw.ampliar,marcas:raw&&raw.marcas});
}
/* #213/#224: o fundo PDF do `ler_caderno` e do índice da tinta passa pela MESMA autorização do tutor. */
const authorizeNotebookPdf=file=>{try{return resolveTutorPdfArg(file);}catch{return '';}};
live.readTutorPdf=readTutorPdf;
live.readTutorNotebook=raw=>require('./src/extensions/summa-mcp/notebook-tool.mjs').readNotebookPage({caminho:raw&&raw.caminho,pagina:raw&&raw.pagina},{allowedXopp:[...allowedXopp],xournalPath:config.xournalPath||'',pdfAuthorize:authorizeNotebookPdf});
/* O envio pula o PDF que sumiu e segue (`onSkip`): o motivo fica no log, sem o caminho. */
const chatPdfHost=createChatPdfHost({pageCount:file=>pdfPageReader.count(file),grant:file=>chatPdfGrants.grant(file),sources:()=>chatPdfGrants.list(),onSkip:text=>appendLog('chat-pdf',text)});
const activityHost=createActivityHost({store:activityStore,runtime:activityRuntime,captureScope:captureActivityScope,scopeIsCurrent:activityScopeIsCurrent,mutate:activityMutate,allowSender:trustedMainSender,
 measure:spec=>activityPreview.measure(spec),checkPiece:(spec,entradas)=>activityPreview.checkPiece(spec,entradas),inspectPiece:(spec,options)=>activityPreview.inspectPiece(spec,options),resolvePreview:(scope,spec)=>activityPreview.resolveDraft(scope,spec),draftFor:(scope,previaId)=>activityPreview.draftSpec(scope,previaId),
 emit:event=>{if(win&&!win.isDestroyed())win.webContents.send('desk-activity',event);},
});
activityHost.register(registrar);
/* OpenCode (#57): o MCP não sabe o id da chamada; `identifyCaller` o casa pelo SSE. */
const activityBridge=createActivityBridge({publish:async(scope,spec,caller)=>activityHost.publish(scope,spec,await openCodeTutor.identifyCaller(caller)),preview:(raw,options)=>activityPreview.preview(raw,options),publishPreview:(scope,result)=>activityHost.publishPreviewResult(scope,result),viewPiece:(scope,raw)=>activityHost.viewPiece(scope,raw),figure:raw=>figurePreview.preview(raw),
 /* `ler_pdf`: biblioteca (NFC/NFD) ou PDF na mesma pasta. `validPdf` segue para o IPC da janela. */
 pdfPage:raw=>readTutorPdf(raw),notebookPage:raw=>live.readTutorNotebook(raw),bookPage:lerLivroTutor,
 searchMaterial:(scope,raw)=>live.studyServices.materialSearch(scope,raw),materialList:async scope=>live.studyServices.materialList(scope),progressSummary:async scope=>live.studyServices.progressSummary(scope),
 reviewProposal:(scope,raw,options)=>reviewProposalHost.propose(scope,raw,options),
 card:(scope,raw)=>{const id=String(/** @type {{conversationId?: string}} */ (scope)?.conversationId||'');if(id.startsWith('sc-'))return sidechatManager.showCard(id,raw);if(!cardHost)throw Error('Os cartões ainda não estão prontos nesta janela.');return cardHost.show(scope,raw);},
 tutorText:raw=>languageHost.tutorText(raw)});
const materialPreviewHost=createMaterialPreviewHost({
 renderPdf:options=>materialPdf.renderPdf(options),
 captureScope:()=>({courseId,session,freeSessionId}),
 scopeIsCurrent:scope=>!quitting&&!navInFlight&&scope.courseId===courseId&&scope.session===session&&scope.freeSessionId===freeSessionId,
 allowSender:trustedMainSender,
 contextName:materialContext,
});
materialPreviewHost.register(registrar);
function materialEvent(scope,payload){if(win&&!win.isDestroyed())win.webContents.send('tutor-material',{courseId:scope.courseId,conversationId:scope.session,...payload});}
/** @param {import('./types/host-deps').MaterialScope} scope @param {{title?: string, markdown?: string, modelo?: string, opcoes?: Record<string, any>, signal?: AbortSignal}} [request] */
async function prepareTutorMaterial(scope,{title,markdown,modelo,opcoes,signal}={}){
 return freeMutate('tutor-pdf',async()=>{
  if(scope.courseId!==courseId||scope.session!==session||(isFree()&&scope.freeSessionId!==freeSessionId))throw Error(message('err.pdf.sessionChanged'));
  if(signal?.aborted)throw Error(message('err.pdf.prepCancelled'));
  const checked=await materialPdf.checkMaterial({title,markdown});
  if(signal?.aborted)throw Error(message('err.pdf.prepCancelled'));
  if(scope.courseId!==courseId||scope.session!==session||(isFree()&&scope.freeSessionId!==freeSessionId))throw Error(message('err.pdf.sessionChanged'));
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





const deskMenu=createDeskMenu({live,Menu,captureAvailable,writingApp:()=>ambitusLinked()?'Ambitus':'Xournal++'});
deskMenu.register(registrar);
registerTitleBar({registrar,getWin:()=>win,Menu,enabled:usesOverlayTitleBar(process.platform,process.env)});
const {buildMenu}=deskMenu;

app.whenReady().then(async()=>{
 openCodeTutor.sweepAtBoot();
 await tutorMaterialBridge.start().catch(error=>appendLog('tutor-pdf',error.message));
 await activityBridge.start().catch(error=>appendLog('activity',error.message));
 if(quitting)return;
 /* Cadernos saíram para o Xournal++: some uma vez o que a biblioteca, a tinta e o plugin deixaram (notebook-leftovers.cjs). Em teste, a pasta do Xournal++ da máquina não entra. */
 setImmediate(()=>cleanNotebookLeftovers({fs,runtimeDir:runtime,pluginDirs:TEST_MODE?[]:xournalPluginDirs(),log:line=>appendLog('limpeza',line)}));
 /* #190/#27: o link `Mesa de Estudos.app` que o install-app deixou não fica para trás.
    A limpeza reconhece o bundle pelo Info.plist, não por `app.isPackaged`: o install-app mantém o executável `Electron`. */
 if(process.platform==='darwin'&&typeof app.getAppPath==='function')removeLegacyBundle({fs,bundle:path.resolve(app.getAppPath(),'..','..','..'),platform:process.platform,log:appendLog});
 /* AppImage: integra o arquivo atual ao menu do usuário. */
 if(!TEST_MODE){try{ensureLinuxDesktopEntry({deskDir:__dirname,assetsDir:path.join(__dirname,'assets')});}catch(error){appendLog('install',String(error));}}
 /* #178: atalho do menu Iniciar leva o ícone e o AppUserModelId da Mesa; no teste, só com um APPDATA de teste. */
 if(process.platform==='win32'&&(!TEST_MODE||process.env.LEARNING_DESK_APPDATA)&&typeof app.getAppPath==='function'&&typeof shell.writeShortcutLink==='function')ensureStartMenuShortcut({shell,platform:process.platform,env:{...process.env,APPDATA:process.env.LEARNING_DESK_APPDATA||process.env.APPDATA},execPath:process.execPath,appPath:app.getAppPath(),assetsDir:path.join(__dirname,'assets'),defaultApp:!!process.defaultApp,fs,log:appendLog});
 if(TEST_MODE&&process.platform==='darwin'){try{app.setActivationPolicy('accessory');}catch{/* só existe no macOS */}try{app.dock?.hide();}catch{/* só existe no macOS */}}
 /* #61/#100: com o app aberto, o Dock e a janela seguem o ícone e o acento. */
 appIcon=createAppIcon({app,platform:process.platform,assetsDir:path.join(__dirname,'assets'),dockEnabled:!TEST_MODE,systemDark:()=>!!nativeTheme?.shouldUseDarkColors,iconTheme:systemIconTheme});
 appIcon.apply(null,state.accent,state.theme);
 nativeTheme?.on?.('updated',()=>appIcon?.apply(win,state.accent,state.theme));
 app.setAboutPanelOptions({applicationName:'Summa',applicationVersion:app.getVersion(),copyright:languageHost.t('about.copyright'),iconPath:path.join(__dirname,'assets','mesa-1024.png')});
 const displays=screen.getAllDisplays();
 const placed=placeWindow(displays,screen.getPrimaryDisplay().id,state.bounds);
 win=new BrowserWindow({width:placed.width,height:placed.height,...(placed.x!=null?{x:placed.x,y:placed.y}:{}),minWidth:900,minHeight:650,title:'Summa',...mainWindowMenuBar(process.platform),...titleBarOptions(process.platform,process.env),icon:startupWindowIcon(path.join(__dirname,'assets'),process.platform),backgroundColor:state.theme==='dark'?'#191919':'#f7f7f7',show:!TEST_MODE,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,spellcheck:false,additionalArguments:[`--mesa-language=${languageHost.ui()}`,`--mesa-titlebar=${usesOverlayTitleBar(process.platform,process.env)?'overlay':'system'}`]}});
 keepWindowOnDisplays({screenLike:screen,window:win,log:line=>appendLog('janela',line),skip:()=>miniMode?.isOn()===true});
 startBootReady();
 for(const event of ['hide','minimize'])win.on(event,()=>studyServices.lifecycle('hide'));
 /* Recarregar a página fecha o popover da Foto do celular (#36) e derruba o
    pedido de link que ficou sem diálogo. */
 const rendererGone=()=>{
  phoneHost.stop();
  linkConfirmHost.cancelAll();
 };
 win.webContents.on('did-start-loading',rendererGone);
 win.webContents.on('destroyed',()=>linkConfirmHost.cancelAll());
 win.on('closed',()=>phoneHost.stop());
 for(const event of ['show','restore'])win.on(event,()=>studyServices.lifecycle('show'));
 if(process.platform==='win32'){
  // O botão da barra de tarefas também precisa da identidade/ícone próprios.
  // Em npm start, relançar o Electron exige o caminho absoluto da Mesa;
  // num executável empacotado, basta relançar o próprio executável.
  const args=process.defaultApp?[process.execPath,app.getAppPath()]:[process.execPath];
  win.setAppDetails({appId:WINDOWS_APP_ID,appIconPath:path.join(__dirname,'assets','mesa.ico'),appIconIndex:0,relaunchCommand:args.map(arg=>'"'+arg+'"').join(' '),relaunchDisplayName:'Summa'});
 }
 appIcon.apply(win,state.accent,state.theme);
  activityRuntime.installProtocol(win.webContents.session);
 /* Sessão padrão (a janela principal): nenhuma permissão de página além da cópia (revisão de segurança). */
  guardPermissions(win.webContents.session);
  activityRuntime.installSessionGuards(win.webContents.session, fileGuardOptions({appRoot:deskDir,runtimeRoot:runtime,live}));
 activityRuntime.attachWindow(win);
 require('./sidechat-window-host.cjs').registerSidechatWindowGuard(win,undefined,{screen,loadState:()=>({sidechatBounds:state.sidechatBounds,sidechatAlwaysOnTop:state.sidechatAlwaysOnTop}),saveState:patch=>{state={...state,...patch};persist();},registrar});win.webContents.on('will-navigate',(e,url)=>{if(url!==win.webContents.getURL())e.preventDefault();});
 /* Modo mini: a mesma janela encolhe para o chat; fica ANTES do `win.on('close',persist)` para o fechar voltar à Mesa antes de gravar os limites. */
 miniMode=require('./mini-mode-host.cjs').registerMiniModeHost({win,screen,registrar,trusted:trustedMainSender,loadState:()=>({miniBounds:state.miniBounds,miniAlwaysOnTop:state.miniAlwaysOnTop}),saveState:patch=>{state={...state,...patch};persist();},log:(line,extra)=>appendLog('janela',line,extra)});
 buildMenu();
 ggb.start();
 win.on('resize',()=>{ggb.captureConstruction();ggb.placeView();});win.on('move',ggb.placeView);
 /* O reload do renderer (⌘R) derruba a página que ligava a View nativa: sem
    isso a view fica presa por cima de uma Mesa que nem sabe que ela existe. */
 win.webContents.on('did-start-navigation',(_e,_url,_isInPlace,isMainFrame)=>{if(isMainFrame)ggb.hideView();});
 win.on('ready-to-show',()=>{
  if(process.platform==='linux')require('./linux-appimage-update.cjs').signalAppImageReady({app});
 });
 require('./renderer-save-host.cjs').registerRendererSaveHost({win,registrar,quitting:()=>quitting,quit:()=>app.quit()});
 win.on('close',()=>persist());loadRenderer(win,rendererEntry({env:process.env,deskDir:__dirname}));
 scheduleUpdateCheck();
});

/* Motor e versão em paralelo; o `init` espera esta promessa em voo (#desempenho). */
let bootReady=null;const startBootReady=()=>bootReady??=Promise.all([engineFactsPrime(),primeDeskVersion()]).then(()=>{}).catch(()=>{});
const deskNotifier=createDeskNotifier({app,Notification,live,TEST_MODE,nativeImage,t:(key,args)=>languageHost.t(key,args)});
registrar.handle('init',async()=>{await startBootReady();const data=initialData();if(bootCorruptBackup){const file=bootCorruptBackup,recovered=bootCorruptRecovered;bootCorruptBackup='';bootCorruptRecovered=false;Object.assign(data,{corruptConfigBackup:file,...(recovered?{corruptConfigRecovered:true}:{})});}return data;});
registrar.handle('test-mode',()=>TEST_MODE);
/* Contrato do tutor (#180): a MESMA resolução do prompt, sem caminho absoluto
   na resposta — o painel Contexto mostra só nome, origem e texto. */
registrar.handle('tutor-contract',()=>resolveTutorContract({courseId:live.courseId,course:live.course,vaultPath:live.config.vaultPath,deskDir,freeId:FREE_ID}));
deskNotifier.register(registrar);
registrar.handle('desk-log',(_e,line)=>{appendLog('renderer',typeof line==='string'?line:(line&&(line.stack||line.message))||String(line),{level:'error'});});
registrar.handle('switch-course',async(_e,id)=>withHostNav(async()=>{
 if(typeof id!=='string'||(id!==FREE_ID&&!courses.some(c=>c.id===id)))throw Error(message('err.course.notFound'));
 await assertIdle(message('err.idle.switchCourse'));
 persist();if(!parkBridge(`troca de matéria para ${id}`))stopBridge(`troca de matéria para ${id}`);applyCourse(id);persist();return initialData();/* #641: ponte OpenCode ociosa estaciona pela conversa e volta quente; o resto para como hoje; teto de linhas do arquivo: comentário no fim da linha. */
}));
/* PDFs e imagens da mesa (open-pdf … open-image): pdf-host.cjs, mesma posição de registro. */
registerPdfHost({registrar,dialog,shell,win:()=>win,runtime,freeId:FREE_ID,pdfGrants,pdfDisk,course:()=>course,courseId:()=>courseId,config:()=>config,state:()=>state,freeSessionId:()=>freeSessionId,isPlainObject,isFree,validPdf,readableImage,assertNoFreeMutation,assertNoNav,assertIdle,freeMutate,focusFreeMaterial,persist,initialData});const ambitusBridge=require('./ambitus-bridge-wiring.cjs').registerAmbitusBridge({ipcMain,runtime,state:()=>state,patchState:patch=>{state={...state,...patch};},persist,session:()=>session,engine,openCodeTutor,language:()=>languageHost.tutorLanguage()==='en'?'en':'pt-BR',allowSender:trustedMainSender,allowedXopp,win:()=>win,readNotebook:raw=>live.readTutorNotebook(raw),log:line=>appendLog('ambitus',line),onLinkChange:()=>{if(app.isReady())conferirGlobalHost.start();if(win&&!win.isDestroyed()){buildMenu();win.webContents.send('capture-availability',captureAvailabilityPayload());}}});ambitusLinked=ambitusBridge.linked;
registrar.handle('chat-attach-pdf',async(_e,rawPath)=>{
 assertNoNav();
 return chatPdfHost.attach(rawPath);
});
createDeskStateHost({registrar,live,allowed,allowedXopp,courseStates,freeId:FREE_ID,assertNoFreeMutation,assertNoNav,persist,win:()=>win,appIcon:()=>appIcon}).register();
const {cancelReviewDraft}=registerStudyRecordsHost({ipcMain,live,runtime,allowed,allowedXopp,engine,claudeBinary,claudeDetector,testClaudeSdkLoader,openCodeDraft:options=>openCodeTutor.draft(options),bookmarksPayload,reviewPayload,assertNoFreeMutation,assertNoNav});
registerChatExportHost({ipcMain,live,runtime,envRuntime,dialog,shell,appendLog,engine,testClaudeSdkLoader});
registrar.handle('get-config',async()=>{await startBootReady();return {config:normalize(config),visibleCourses:courses,...conversationData({messages:false}),captureAvailable:captureAvailable(),windowCaptureAvailable:windowCaptureAvailable(),ambitusLinked:ambitusLinked(),platform:process.platform,needsSetup:needsSetup(config,courses),deskVersion:deskVersionLabel(),usesSystemNode};});
registrar.handle('pick-folder',async()=>{const r=await dialog.showOpenDialog(win,{properties:['openDirectory']});return r.canceled?null:r.filePaths[0];});
/* Primeira abertura dentro do app (ticket #21). O que a pessoa soltou na folha
   vira a pasta da matéria (`first-run.cjs`); a pasta de dados sugerida só é
   criada na confirmação; gravar matéria e pasta é o `save-config` de sempre.
   O cofre do Obsidian existente vira opção (#584), nunca default.
   #636: os handlers moram no host da primeira abertura, que só aceita o que o
   main entregou nesta sessão (sugestão, diálogo nativo, arrasto via preload). */
firstRun.createFirstRunHost({registrar,dialog,win:()=>win,message,allowSender:trustedMainSender,defaults:()=>{
 let documents,home;
 try{documents=app.getPath('documents');home=app.getPath('home');}catch{/* Electron can lack a Documents folder in an isolated profile. */}
 return {dataFolder:firstRun.suggestedDataFolder(config,os.homedir(),documents,home),obsidianVault:homeVaultExists()?HOME_VAULT:''};
}}).register();
registrar.handle('pick-xopp',async()=>{const r=await dialog.showOpenDialog(win,{filters:[{name:'Xournal++',extensions:['xopp']}],properties:['openFile']});
 if(r.canceled)return null;
 const file=r.filePaths[0];
 require('./xopp-authorization.cjs').authorizeXopp(allowedXopp,file);
 return file;});
/* #83/#102: Claude Code, Xournal++ e OpenCode mudam só pelo diálogo do main; o `save-config` aceita só isso. */
const executables=registerExecutableHost({registrar,dialog,win:()=>win,message,t:key=>languageHost.t(key),log:(area,line)=>appendLog(area,line)});
registrar.handle('save-config',async(_e,next,options)=>withHostNav(async()=>{
 await assertIdle(message('err.idle.settings'));
 const saved=normalize(withHiddenCourses(courses,config.hiddenCourses,executables.keepSaved(normalize(next||{}),config),appendLog,config.courses));
 if(saved.runtimePath&&path.resolve(saved.runtimePath)!==path.resolve(runtime)){
  throw Error(message('err.runtime.cannotChange'));
 }
 if(persistConfig){writeConfigPreservingExtras(configFile,saved);appendLog('config','configurações salvas');}
 config=saved;
 courses=mergeCourses(config,appendLog);
 persist();stopBridge('configuração salva',{keepStarting:options?.keepStarting===true});/* #576: a criação da primeira matéria preserva a subida do serve em voo */
 if(courseId===FREE_ID)applyFreeCourse();
 else if(!courses.some(c=>c.id===courseId))applyCourse(courses[0]?.id||FREE_ID);
 persist();buildMenu();
 return initialData();
}));
require('./calculator-host.cjs').registerCalculatorHost({registrar,current:()=>config,save:next=>{if(persistConfig)writeConfigPreservingExtras(configFile,next);config=next;}});
registerTutorSessionIpc({ipcMain,live,runtime,pendingDialogs,appendLog,engine,connect,stopBridge,assertIdle,persist,courseSessions,conversationData,captureAvailable,historyIdentity,trimMessageImages,isNative});
const passivityFacts=createPassivityFacts({live,courseStates,freeId:FREE_ID,allowedXopp});
const rounds=require('./no-hints-host.cjs').createNoHintsHost({registrar,runtime,
 current:()=>({course:courses.find(entry=>entry.id===courseId),session,plan:state.studyPlan}),capture:()=>conferirHost.ready(),
 promptImages,captureAvailable,worker:depsAtividadeLivro.worker,allowSender:trustedMainSender,
 grant:file=>pdfGrants.addLibrary([file]),openPdf:async file=>{const error=await shell.openPath(validPdf(file));if(error)throw Error(languageHost.t('exam.round.unavailable'));},
 t:(key,args)=>languageHost.t(key,args),language:()=>languageHost.tutorLanguage()});
const promptHost=registerTutorPromptHost({ipcMain,live,runtime,FREE_ID,allowedXopp,ggb,appendLog,engine,connect,promptImages,validPdf,authorizePdfs:raw=>chatPdfHost.authorize(raw),assertNoFreeMutation,assertNoNav,warmPdf:request=>pdfPageReader.warm(request),passivityFacts,roundLocked:rounds.locked});
/* Teto de SUGESTÕES de nota (#139): cartões contam, `newStudentTurn` abre o turno; a MESMA época nos dois. */
const noteTurns=createNoteTurnCap();
cardHost=createCardHost({registrar,runtime,live,appendLog,noteTurns,scope:()=>({courseId,conversation:session,freeSessionId}),freeId:FREE_ID,sendText:(text,target)=>promptHost.sendText(text,{conversationId:target}),writeNote:payload=>live.studyServices.noteSave(null,payload),passivityFacts,emit:payload=>{if(win&&!win.isDestroyed())win.webContents.send('desk-card',payload);}});
/* ---------- chat lateral: IPC e listagem de conversas ----------
   O manager valida escopo (conversa principal + matéria) e limites; o preload
   já corta o que é obviamente inválido. A listagem é SÓ leitura do que o main
   já tem em memória (`courseSessions`), sem iniciar agente nem escrever nada. */
registerSidechatIpc({ipcMain,sidechatManager,courseSessions});
const studyServices=createStudyServices({runtime:()=>runtime,courses:()=>[{id:FREE_ID,name:'Livre'},...courses],scope:()=>({courseId,conversation:session,freeSessionId:courseId===FREE_ID?freeSessionId:''}),allowed:()=>allowed,persist,log:appendLog,noteTurns});
const backupHost=registerBackupHost({registrar,dialog,shell,t:(key,args)=>languageHost.t(key,args),win:()=>win,testMode:TEST_MODE,runtime:()=>runtime,deskDir,courses:()=>courses,courseId:()=>courseId,persist:()=>persist(true),idle:async reason=>{if(sidechatManager.isBusy())throw Error(message('err.sidechat.busy'));
  await assertIdle(reason);},mutate:freeMutate,stop:()=>stopBridge('restauração de backup',{keepStarting:false}),withRestore:ggb.withoutSnapshots,log:appendLog,
 external:()=>[...(!path.resolve(configFile).startsWith(path.resolve(runtime)+path.sep)?[{path:configFile,ref:'mesa-config.json',resume:'preferences'}]:[]),...libraryAuthorizedChats().filter(row=>!path.resolve(row.session).startsWith(path.resolve(runtime)+path.sep)).map(row=>({path:row.session,ref:'session-'+crypto.createHash('sha256').update(row.session).digest('hex').slice(0,24)+path.extname(row.session),resume:'transcript-only'}))],
 afterRestore(result){
  state=sanitizeState(JSON.parse(fs.readFileSync(stateFile,'utf8')));
  const disk=restoreConfiguration({configFile,runtime,result,services:backupHost.services});if(disk)config=disk;
  courses=mergeCourses(config,appendLog);for(const key of Object.keys(courseStates))delete courseStates[key];Object.assign(courseStates,state.courseStates);
  const target=state.courseId===FREE_ID?FREE_ID:(courses.find(c=>c.id===state.courseId)?.id||courses[0]?.id||FREE_ID);
  pdfDisk.clear();ggbCache.clear();lastPersist='';applyCourse(target);return initialData();
 },
 adopt(result){
  if(courses.some(c=>c.id===result.courseId))throw Error(message('err.course.importExists'));
  const next=normalize({...config,courses:[...(config.courses||[]),result.course]});
  const adopted=adoptPackage({runtime,result,writeConfiguration:()=>writeConfigPreservingExtras(configFile,next)});
  config=next;courses=mergeCourses(config,appendLog);courseStates[result.courseId]=sanitizeCourseState({sessions:adopted.sessions,session:adopted.sessions[0]?.path||''});persist(true);return initialData();
 }
});
const backupTimer=setInterval(()=>{if(freeMutation||navInFlight||quitting)return;
 backupHost.auto().catch(error=>{if(!/Pare a resposta|Aguarde/.test(error.message))appendLog('backup',error.message);});},60000);
backupTimer.unref();
let systemAwake=true;
app.whenReady().then(()=>{
 powerMonitor?.on('suspend',()=>{systemAwake=false;studyServices.lifecycle('suspend');});
 powerMonitor?.on('resume',()=>{systemAwake=true;studyServices.lifecycle('resume');});
});
/* O batimento para enquanto a janela está escondida: o núcleo contaria zero e
   o host não precisa ler nem gravar as estatísticas a cada 15 s. Ao voltar, o
   lifecycle de show restaura o relógio (o mesmo de antes). No teste a janela
   nasce escondida (`show:!TEST_MODE`) e o harness nunca a mostra: ali o tique
   roda, mas `beat` recebe a mesma visibilidade de antes (falso), para o teste
   não passar a contar tempo nem ligar o cronômetro sozinho. */
createStudyHeartbeat({guard:()=>freeMutation||quitting,active:()=>!!win&&!win.isDestroyed()&&(TEST_MODE||heartbeatActive({visible:systemAwake&&win.isVisible(),minimized:win.isMinimized()})),beat:()=>studyServices.beat(systemAwake&&win.isVisible()&&!win.isMinimized()&&(powerMonitor?.getSystemIdleTime?.()??Infinity)<120)});
const sessionLibraryHost=createSessionLibraryHost({registrar,live,runtime,FREE_ID,courseStates,courseSessions,freeSessionList,freeRecordForToken,isPromotedRecord,ensureFreeNativePath,hydrateFreeRecord,createFreeSession,sessionInfo,previewFile,visibleEngines,defaultEngine,newSessionPath,sessionHandoff,withHostNav,assertIdle,persist,stopBridge,applyCourse,initialData,rememberSession,allowedXopp,t:(key,args)=>languageHost.t(key,args)});
const {libraryAuthorizedChats,openSessionWithinNav}=sessionLibraryHost;
sessionLibraryHost.register(rounds);
require('./quadro-open-host.cjs').createQuadroOpenHost({registrar,live,runtime,FREE_ID,store:activityStore,checkPiece:(spec,entradas)=>activityPreview.checkPiece(spec,entradas),withHostNav,assertIdle,persist,stopBridge,createFreeSession,hydrateFreeRecord,initialData}).register();
registerStudyHost({registrar,studyServices,sidechatManager,runtime,freeId:FREE_ID,courseStates,courses:()=>courses,courseId:()=>courseId,session:()=>session,state:()=>state,isPlainObject,asString,withHostNav,assertIdle,assertNoFreeMutation,assertNoNav,freeRecordForToken,libraryAuthorizedChats,courseSessions,openSessionWithinNav,persist,stopBridge,applyCourse,initialData});
/* APIs da aba Livre e `course-save-material`: free-host.cjs (mesma posição de registro). */
registerFreeHost({registrar,dialog,win:()=>win,runtime,courses:()=>courses,courseId:()=>courseId,session:()=>session,freeSessionId:()=>freeSessionId,state:()=>state,setState:next=>{state=next;},pdfGrants,freeJobs,isFree,isPromotedRecord,freeMutate,assertIdle,focusFreeMaterial,runFreePromotion,persist,initialData,appendLog,contextName:materialContext,rememberPdfModel,t:(key,args)=>languageHost.t(key,args)});
/* Conferir (capture-ready/windows/choose/default): conferir-host.cjs. A decisão
   de qual janela capturar é do núcleo (core/conferir.bend); aqui ficam o
   helper do macOS, o `screencapture`, a permissão de tela e o PowerShell do
   Windows, entregues ao host como funções. */
function conferirFixture(){
 /* Teste: lista e captura vêm de um JSON (nunca a tela de verdade). Só em
    TEST_MODE e só de dentro dos fixtures do repo ou do runtime do teste. */
 const file=process.env.LEARNING_DESK_CAPTURE_FIXTURE;
 if(!TEST_MODE||!file)return null;
 const real=fs.realpathSync(file);
 const roots=[path.join(deskDir,'tests','fixtures'),fs.realpathSync(runtime)];
 if(!roots.some(root=>real.startsWith(root+path.sep)))throw Error(`Captura simulada fora dos fixtures: ${path.basename(real)} não está em tests/fixtures nem no runtime do teste.`);
 const read=()=>JSON.parse(fs.readFileSync(real,'utf8'));
 return {read,capture:fact=>{const data=read();const hit=(data.windows||[]).find(w=>String(w.id)===fact.id);return {title:hit?.title||fact.title,dataUrl:hit?.dataUrl||data.dataUrl};}};
}
/* LEARNING_DESK_LOCALE fixa o "idioma do sistema" nos testes de janela. */
const languageHost=createLanguageHost({
 registrar,
 state:()=>state,
 patchState:patch=>{state={...state,...patch};persist(true);},
 systemLocale:()=>process.env.LEARNING_DESK_LOCALE||app.getLocale?.()||Intl.DateTimeFormat().resolvedOptions().locale,
 onChange:()=>{if(win&&!win.isDestroyed())buildMenu();},
 /* O prompt do tutor é montado ao ligar; derrubar a ponte parada faz o renderer ligar de novo já no idioma novo. */
 relinkTutor:async()=>{
  if(!bridge)return {relinked:false};
  if(await toolHost.isBusy())return {relinked:false,busy:true};
  persist();stopBridge('idioma do tutor trocado');
  return {relinked:true};
 }
});
/* Link para o navegador do sistema; em teste, só gravado em `opened-links.jsonl` (#44, #62). */
function openExternalLink(url){
 if(!TEST_MODE)return shell.openExternal(url);
 fs.appendFileSync(path.join(runtime,'opened-links.jsonl'),JSON.stringify({url})+'\n');
 return true;
}
/* Link pedido por uma view web (applet): o diálogo do renderer mostra o destino antes; um "não" ou uma janela que sumiu mantêm o navegador fechado (#81). */
function confirmExternalLink(url){return linkConfirmHost.confirm(url);}
/* Modelos grátis do OpenCode Zen (#44). Os fakes dos testes (área de transferência, cifra, console, pasta do OpenCode e navegador) só valem em modo de teste. */
const opencodeCipher=TEST_MODE&&process.env.LEARNING_DESK_SECRET_CIPHER?require(process.env.LEARNING_DESK_SECRET_CIPHER):electronCipher(safeStorage);
const relinkTutorNow=createTutorRelink({bridge:()=>bridge, toolHost:()=>toolHost, persist, stopBridge});
const opencodeHost=createOpencodeHost({
 registrar,dialog,win:()=>win,t:(key,args)=>languageHost.t(key,args),testMode:TEST_MODE,
 keyStore:createKeyStore({dir:runtime,cipher:opencodeCipher}),
 state:()=>state,
 patchState:patch=>{state={...state,...patch};persist(true);},
 fetchImpl:fetch,
 /* Em teste, sem console falso apontado, nada sai para a rede: a porta 9 recusa. */
 baseUrl:TEST_MODE?(process.env.LEARNING_DESK_OPENCODE_BASE||'http://127.0.0.1:9'):undefined,
 homeDir:TEST_MODE&&process.env.LEARNING_DESK_OPENCODE_HOME?process.env.LEARNING_DESK_OPENCODE_HOME:os.homedir(),
 xdgDataHome:TEST_MODE?'':(process.env.XDG_DATA_HOME||''),
 readClipboard:()=>TEST_MODE&&process.env.LEARNING_DESK_FAKE_CLIPBOARD?fs.readFileSync(process.env.LEARNING_DESK_FAKE_CLIPBOARD,'utf8'):clipboard.readText(),
 openExternal:openExternalLink,
 /* O OpenCode lê a chave do ambiente ao nascer: derrubar a ponte parada faz o renderer ligar de novo já com ela. */
 relinkTutor:relinkTutorNow,
 appendLog
});
/* Login por provedor: usa o `opencode serve` da Mesa; `acquireAuth` não lê o
   cofre, então abrir Configurações não pede o Chaves do macOS (#104). */
createOpenCodeProvidersHost({registrar, acquire:()=>openCodeTutor.acquireAuth(), binary:openCodeBinary,
 oldVersion:()=>String(engineFacts().opencodeOld||''), openExternal:openExternalLink,
 relinkTutor:relinkTutorNow, appendLog, fetchImpl:fetch});
opencodeHost.refreshLive();
/* Relatar um problema (#62): relatório limpo e as três saídas, montados fora do processo principal. */
registerTriageHost({registrar,openExternal:openExternalLink,electronVersion:process.versions.electron||''});
const conferirHost=createConferirHost({
 registrar,
 state:()=>state?.conferirApp,
 setChoice:value=>{state.conferirApp=value;persist();if(win&&!win.isDestroyed())buildMenu();},
 selfNames:()=>[app.getName(),'Summa',...(app.isPackaged?[]:['Electron'])],
 fixture:conferirFixture(),
 ambitus:{linked:()=>ambitusLinked(),request:()=>ambitusBridge.requestPage()},
 listWindows:async()=>{
  /* Windows: processos com janela via PowerShell/.NET do sistema (capture-win.cjs). */
  if(process.platform==='win32')return listWindowsWin();
  return listWindowsMac({
   helper:captureHelper(),
   screenStatus:()=>systemPreferences.getMediaAccessStatus('screen'),
   execFile:execFileAsync,
  });
 },
 captureWindow:async(window,label)=>{
  if(process.platform==='win32')return captureWindowWin({processName:window.app,label,processId:window.id});
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mesa-visual-'));
  try{
   const file=path.join(dir,'attempt.png');
   await execFileAsync('/usr/sbin/screencapture',['-x','-o',`-l${window.id}`,file],{timeout:15000});
   const bytes=fs.readFileSync(file);
   if(bytes.length<100||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error(message('err.capture.notPng'));
   return {title:window.title||label,dataUrl:'data:image/png;base64,'+bytes.toString('base64')};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 },
});
conferirHost.register();
const conferirGlobalShortcut=createConferirGlobalShortcut({globalShortcut:TEST_MODE?{register:()=>true,unregister:()=>{}}:globalShortcut,captureAvailable,onTrigger:()=>{if(!win||win.isDestroyed())return;win.webContents.send('menu-check');if(win.isMinimized())win.restore();win.show();win.focus();}});
const conferirGlobalHost=registerConferirGlobalHost({registrar,shortcut:conferirGlobalShortcut,saved:()=>state.conferirGlobal===true,save:value=>{state.conferirGlobal=value;persist();}});
app.whenReady().then(()=>conferirGlobalHost.start());app.on('will-quit',()=>conferirGlobalShortcut.dispose());
rounds.register();
/* Foto do celular (#36): o servidor da rede local só sobe pelo popover (`phone-start`) e desliga ao fechá-lo, com 10 min sem uso ou ao fechar a Mesa.
   Em teste, LEARNING_DESK_PHONE_HOST força o endereço (127.0.0.1): o cliente HTTP do teste faz o papel do celular. */
let phonePaletteCache=null;
const phonePalette=()=>phonePaletteCache??=readPalette(fs.readFileSync(path.join(__dirname,'style.css'),'utf8'));
/* O trio da página do celular (#66): tokens de movimento, trio.css e o layout, lidos uma vez. */
let phoneCastCache=null;
const readDeskText=(name)=>fs.readFileSync(path.join(__dirname,name),'utf8');
const phoneCast=()=>phoneCastCache??=phoneCastCss({styleCss:readDeskText('style.css'),motionCss:readDeskText('src/motion.css'),trioCss:readDeskText('src/mascote/trio.css'),pageCss:readDeskText('src/phone/phone-page.css')});
const phoneHost=createPhoneHost({
 registrar,
 t:(key,args)=>languageHost.t(key,args),
 language:()=>languageHost.ui(),
 /* A página do celular segue o tema e o acento da Mesa; as cores vêm do style.css. */
 lookCss:()=>phoneLookCss({theme:state.theme,accent:state.accent,palette:phonePalette()}),
 castCss:phoneCast,
 interfaces:()=>os.networkInterfaces(),
 forcedAddress:TEST_MODE?(process.env.LEARNING_DESK_PHONE_HOST||''):'',
 send:(channel,payload)=>{if(win&&!win.isDestroyed())win.webContents.send(channel,payload);},
 appendLog,
});
phoneHost.register();
registrar.handle('open-xournal',async()=>{
 const target=require('./components.cjs').xournalTarget(config,process.platform);
 if(!target)throw Error(message('err.capture.pathMissing'));
 if(process.platform!=='linux')return shell.openPath(target);
 try{
  const child=spawn(target,[],{detached:true,stdio:'ignore'});
  await once(child,'spawn');
  child.unref();
  return '';
 }catch(error){
  const {describeReceived}=require('./src/error-detail.mjs');
  throw Error(message('err.xournal.launchFailed',{received:describeReceived(target),cause:error.code||error.name}));
 }
});

const toolHost={
 state:()=>state,persist:()=>persist(),
 isBusy:async()=>{try{await assertIdle('ocupado');return false;}catch{return true;}},
 hasBridge:()=>!!bridge,
 relink:()=>{persist();stopBridge('relink das ferramentas do tutor');},
 fixtures:toolTestFixtures(TEST_MODE),
};
const courseNotes=require('./course-notes-host.cjs').registerCourseNotesHost({registrar,shell,app,allowSender:trustedMainSender,t:key=>languageHost.t(key),current:()=>({courseId,root:courseId===FREE_ID?'':courses.find(entry=>entry.id===courseId)?.path||'',vault:config.vaultPath})});
const {scheduleUpdateCheck,usesSystemNode}=registerUpdateHost({registrar,app,shell,runtime,deskDir,configFile,logFile,testMode:TEST_MODE,config:()=>config,win:()=>win,appendLog,toolHost,dialog,allowSender:trustedMainSender,t:(key,args)=>languageHost.t(key,args),openCourseNote:courseNotes.open});
ggb.register(registrar);

app.on('window-all-closed',()=>app.quit());
/* O `before-quit` espera o serve sair de verdade, com teto: no caso normal o
   SIGTERM o encerra em milissegundos; no teimoso, o stop escala para SIGKILL
   e o ledger "encerrando" fica para a próxima abertura se o app sair antes (#105). */
let serveStopStarted=false;
app.on('before-quit',(event)=>{quitting=true;
 if(serveStopStarted)return;
 phoneHost.stop();materialPreviewHost.cancel();
 reviewProposalHost.cancelAll('quit');
 linkConfirmHost.cancelAll();
 activityHost.invalidate();activityBridge.close().catch(()=>{/* encerrando: ponte já fechada */});
 studyServices.lifecycle('freeze');
 tutorMaterialBridge.close().catch(()=>{/* encerrando: ponte já fechada */});
 try{sidechatManager?.suspend('encerrando o aplicativo');}catch{/* encerrando: o chat lateral já parou */}
 quizSecaoLivro.close();provaCapituloLivro.close();exerciciosLivro.close();tutorLivro.close();
 try{pdfRenderer?.close();}catch{/* encerrando: a janela de render já fechou */}
 /* O rascunho apaga a sessão temporária no `finally`; esperar evita que `openCodeTutor.stop()` derrube o servidor antes (#93). */
 const draft=cancelReviewDraft();
 if(draft){event.preventDefault();draft.finally(()=>app.quit());return;}
 for(const controller of freeJobs)try{controller.abort();}catch{/* encerrando: a geração já terminou */}bridge?.removeAllListeners();
 bridge?.stop();stopParkedBridges('encerrando o aplicativo');serveStopStarted=true;
 const stopping=Promise.all([Promise.resolve(openCodeTutor.stop()).catch(()=>{/* encerrando: o serve já saiu */}),ambitusBridge.close().catch(()=>{/* encerrando: a ponte já fechou */})]);
 ggb.close();
 persist();
 event.preventDefault();
 const ceiling=setTimeout(()=>app.quit(),3000);
 stopping.then(()=>{clearTimeout(ceiling);app.quit();});});
