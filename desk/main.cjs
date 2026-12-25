// @ts-check
const {app,BrowserWindow,ipcMain,dialog,shell,Menu,screen,systemPreferences,nativeImage,nativeTheme,WebContentsView,Notification,powerMonitor,protocol,safeStorage,clipboard,globalShortcut}=require('electron');const {createConferirGlobalShortcut,registerConferirGlobalHost}=require('./conferir-global-shortcut.cjs');
const crypto=require('node:crypto');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const {performance:mainTempoClock}=require('node:perf_hooks');
/* Medição de tempo (#teto-tempo): com `SUMMA_TEMPO_LOG=<arquivo>`, cada marca do main vira uma linha JSON nesse arquivo; sem a variável fica só a marca na timeline. */
const tempoLogPath=process.env.SUMMA_TEMPO_LOG||'';
function tempoMarkMain(name){
 try{mainTempoClock.mark(name);}catch{}
 if(!tempoLogPath)return;
 try{fs.appendFileSync(tempoLogPath,JSON.stringify({proc:'main',name,epochMs:Date.now(),relMs:Math.round(mainTempoClock.now()*100)/100})+'\n');}catch{}
}
tempoMarkMain('summa:main-boot');
const {rendererEntry,loadRenderer}=require('./renderer-entry.cjs');
const {promisify}=require('node:util');const {execFile}=require('node:child_process');
const execFileAsync=promisify(execFile);const {enableDeskCompileCache}=require('./compile-cache.cjs');
const {electronUserData}=require('./user-data.cjs');
/* Bytecode da partida na pasta de dados do usuário; sem API/permissão, abre sem cache (#desempenho). */
enableDeskCompileCache({dir:path.join(process.env.LEARNING_DESK_RUNTIME||defaultUserData(),'compile-cache')});
const {placeWindow}=require('./lib.cjs');
const {keepWindowOnDisplays}=require('./window-display-host.cjs');
const {mergeCourses}=require('./courses.cjs');
const {normalize,HOME_VAULT,homeVaultExists}=require('./config.cjs');
const firstRun=require('./first-run.cjs');
const {createStudyServices}=require('./src/study-data/services.cjs');
const {createNoteTurnCap}=require('./src/study-data/note-turn-cap.cjs');
const {registerBackupHost}=require('./study-backup-host.cjs');
const {restoreConfiguration}=require('./src/study-data/restore-config.cjs');
const {adoptPackage}=require('./src/study-data/adopt-package.cjs');
const {createDeskStateHost}=require('./desk-state-host.cjs');
const {createPassivityFacts}=require('./passivity-host.cjs');
const {isPlainObject,asString,sanitizeCourseState,sanitizeState}=require('./desk-state-sanitize.cjs');
const {loadBootState,wireBootHosts}=require('./src/boot-host.mts');const {createBootIpcHost}=require('./src/boot-ipc-host.mts');
const {createStudyHeartbeat,heartbeatActive}=require('./src/study-heartbeat.mts');
const {registerTutorSessionIpc}=require('./tutor-session-ipc.cjs');
const {registerTutorPromptHost}=require('./tutor-prompt-host.cjs');
const {createCardHost}=require('./card-host.cjs');
const {registerChatExportHost}=require('./chat-export-host.cjs');
const {registerStudyRecordsHost}=require('./study-records-host.cjs');
const {createDeskMenu,mainWindowMenuBar}=require('./desk-menu.cjs');const {titleBarOptions,usesOverlayTitleBar,registerTitleBar}=require('./title-bar-host.cjs');
const {writeConfigPreservingExtras}=require('./config-write.cjs');
const {createSessionLibraryHost}=require('./session-library-host.cjs');
const {captureWindow:captureWindowWin,listWindows:listWindowsWin}=require('./capture-win.cjs');
const {listWindowsMac}=require('./capture-mac.cjs');
const {createConferirHost}=require('./conferir-host.cjs');
const {createPhoneHost}=require('./phone-host.cjs');
const {readPalette,phoneLookCss}=require('./phone-look.cjs');
const {phoneCastCss}=require('./phone-cast.cjs');
const {createLanguageHost}=require('./language-host.cjs');
const {ensureLinuxDesktopEntry}=require('./linux-desktop.cjs');
const {createAppIcon,startupWindowIcon,systemIconTheme}=require('./app-icon-host.cjs');const {WINDOWS_APP_ID,ensureStartMenuShortcut}=require('./windows-shortcut.cjs');const {nativeOwnsShortcut}=require('./installed-app-redirect.cjs');
const {removeLegacyBundle}=require('./legacy-bundle.cjs');
const {createOpencodeHost}=require('./opencode-host.cjs');
const {createOpenCodeProvidersHost}=require('./opencode-providers-host.cjs');const {createTutorRelink}=require('./tutor-relink.cjs');
const {registerTriageHost}=require('./triage-host.cjs');
const {createKeyStore,electronCipher}=require('./opencode-key-store.cjs');
const {message}=require('./src/i18n.mjs');const {createIpcRegistrar}=require('./src/ipc-registrar.mts');/* Registrador único (#633): os hosts recebem este objeto — nunca o ipcMain cru — e remetente estranho é recusado antes do ouvinte. */const registrar=createIpcRegistrar({ipcMain,allowSender:trustedMainSender,message});
const {registerSidechatIpc}=require('./sidechat-host.cjs');
const {registerFreeHost}=require('./free-host.cjs');
const {registerStudyHost}=require('./study-host.cjs');
const {registerPdfHost}=require('./pdf-host.cjs');
const {registerUpdateHost}=require('./update-host.cjs');
const {readOpenCodeVersionSync}=require('./src/agents/opencode-version.cjs');
const {registerExecutableHost}=require('./executable-host.cjs');
const {guardPermissions}=require('./web-guards.cjs');
const {GGB_SCHEME}=require('./ggb-pack-protocol.cjs');
const free=require('./free-workspaces.cjs');
const {ACTIVITY_SCHEME,fileGuardOptions}=require('./activity-runtime.cjs');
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
const bootStart=loadBootState({app,envRuntime,persistConfig,deskDir,freeId:FREE_ID,message,logText:raw=>languageHost.logText(raw),defaultUserData});
const {configFile,runtime,ggbCache,logFile,appendLog,stateFile,courseStates,pendingDialogs,allowed,allowedXopp,pdfDisk,pdfGrants,deskVersionLabel,primeDeskVersion}=bootStart;
let config=bootStart.config,courses=bootStart.courses,courseId=bootStart.courseId,course=bootStart.course,state=bootStart.state,session=bootStart.session;
const {cleanNotebookLeftovers,xournalPluginDirs}=require('./notebook-leftovers.cjs');
const TEST_MODE=process.env.DESK_TEST==='1';
if(!TEST_MODE){if(!app.requestSingleInstanceLock())app.quit();app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.show();win.focus();}});}
let win,bridge,lastPersist='',levelsMod,appIcon=null;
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
function trustedMainSender(event){return !!win&&!win.isDestroyed()&&event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame;}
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
const bootWiring=wireBootHosts({boot:bootStart,live,registrar,deskDir,freeId:FREE_ID,testMode:TEST_MODE,trustedMainSender,languageHost:()=>languageHost,message,openExternalLink,confirmExternalLink,BrowserWindow,WebContentsView,dialog,nativeImage,sessionFromPartition:partition=>require('electron').session.fromPartition(partition),roundsLocked:()=>rounds.locked(),primeDeskVersion,registerTutorLivro:inner=>require('./src/livros/tutor-host.cjs').registrarTutorLivro({runtime,registrar,allowSender:trustedMainSender,...inner})});
const {engine,isNative,openCodeBinary,defaultEngine,newSessionPath,visibleEngines,conversationData,sessionInfo,previewFile,engineFacts,historyIdentity,sessionHandoff,readableImage,promptImages,trimMessageImages,openCodeTutor,connect,assertIdle,stopBridge,parkBridge,stopParkedBridges,activityStore,isPromotedRecord,freeRecordForToken,ensureFreeNativePath,createFreeSession,hydrateFreeRecord,freeSessionList,focusFreeMaterial,applyFreeCourse,courseSessions,rememberSession,persist,applyCourse,reviewPayload,bookmarksPayload,rememberPdfModel,materialContext,initialData,isFree,assertNoFreeMutation,assertNoNav,freeMutate,withHostNav,runFreePromotion,ggb,sidechatManager,tutorMaterialBridge,activityRuntime,linkConfirmHost,reviewProposalHost,activityPreview,figurePreview,pdfPageReader,quizSecaoLivro,provaCapituloLivro,exerciciosLivro,tutorLivro,freeJobs,chatPdfHost,activityHost,activityBridge,materialPreviewHost,validPdf,captureHelper,depsAtividadeLivro,readTutorNotebook,captureAvailable,windowCaptureAvailable,captureAvailabilityPayload,ambitusLinked,setAmbitusLinked,startBootReady,closePdfRenderer}=bootWiring;





const deskMenu=createDeskMenu({live,Menu,captureAvailable,writingApp:()=>ambitusLinked()?'Ambitus':'Xournal++'});
deskMenu.register(registrar);
registerTitleBar({registrar,getWin:()=>win,Menu,enabled:usesOverlayTitleBar(process.platform,process.env)});
const {buildMenu}=deskMenu;

app.whenReady().then(async()=>{
 tempoMarkMain('summa:app-ready');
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
 if(process.platform==='win32'&&!nativeOwnsShortcut(runtime)&&(!TEST_MODE||process.env.LEARNING_DESK_APPDATA)&&typeof app.getAppPath==='function'&&typeof shell.writeShortcutLink==='function')ensureStartMenuShortcut({shell,platform:process.platform,env:{...process.env,APPDATA:process.env.LEARNING_DESK_APPDATA||process.env.APPDATA},execPath:process.execPath,appPath:app.getAppPath(),assetsDir:path.join(__dirname,'assets'),defaultApp:!!process.defaultApp,fs,log:appendLog});
 if(TEST_MODE&&process.platform==='darwin'){try{app.setActivationPolicy('accessory');}catch{/* só existe no macOS */}try{app.dock?.hide();}catch{/* só existe no macOS */}}
 /* #61/#100: com o app aberto, o Dock e a janela seguem o ícone e o acento. */
 appIcon=createAppIcon({app,platform:process.platform,assetsDir:path.join(__dirname,'assets'),dockEnabled:!TEST_MODE,systemDark:()=>!!nativeTheme?.shouldUseDarkColors,iconTheme:systemIconTheme});
 appIcon.apply(null,state.accent,state.theme);
 nativeTheme?.on?.('updated',()=>appIcon?.apply(win,state.accent,state.theme));
 app.setAboutPanelOptions({applicationName:'Summa',applicationVersion:app.getVersion(),copyright:languageHost.t('about.copyright'),iconPath:path.join(__dirname,'assets','mesa-1024.png')});
 const displays=screen.getAllDisplays();
 const placed=placeWindow(displays,screen.getPrimaryDisplay().id,state.bounds);
 win=new BrowserWindow({width:placed.width,height:placed.height,...(placed.x!=null?{x:placed.x,y:placed.y}:{}),minWidth:900,minHeight:650,title:'Summa',...mainWindowMenuBar(process.platform),...titleBarOptions(process.platform,process.env),icon:startupWindowIcon(path.join(__dirname,'assets'),process.platform),backgroundColor:state.theme==='dark'?'#191919':'#f7f7f7',show:!TEST_MODE,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,spellcheck:false,additionalArguments:[`--mesa-language=${languageHost.ui()}`,`--mesa-titlebar=${usesOverlayTitleBar(process.platform,process.env)?'overlay':'system'}`,...(process.env.SUMMA_TEMPO==='1'?['--summa-tempo=1']:[])]}});tempoMarkMain('summa:window-created');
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
 win.webContents.on('did-finish-load',()=>tempoMarkMain('summa:renderer-loaded'));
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
  tempoMarkMain('summa:ready-to-show');
  if(process.platform==='linux')require('./linux-appimage-update.cjs').signalAppImageReady({app});
 });
 require('./renderer-save-host.cjs').registerRendererSaveHost({win,registrar,quitting:()=>quitting,quit:()=>app.quit()});
 win.on('close',()=>persist());loadRenderer(win,rendererEntry({env:process.env,deskDir:__dirname}),languageHost.ui());
 scheduleUpdateCheck();
});

/* Canais inline de boot (#719): o host registra em etapas, nas mesmas posições entre os hosts vizinhos. */
const bootIpc=createBootIpcHost({registrar,live,testMode:TEST_MODE,freeId:FREE_ID,deskDir,message,app,Notification,nativeImage,startBootReady,initialData,takeCorruptNotice:()=>bootStart.takeCorruptNotice(),appendLog,withHostNav,assertIdle,persist,parkBridge,stopBridge,applyCourse,applyFreeCourse,conversationData,captureAvailable,windowCaptureAvailable,ambitusLinked,deskVersionLabel,usesSystemNode:()=>usesSystemNode,dialog,win:()=>win,allowedXopp,chatPdfHost,assertNoNav,buildMenu,executables:()=>executables,runtime,configFile,persistConfig,shell,languageHost:()=>languageHost});
bootIpc.registerEarly();
/* PDFs e imagens da mesa (open-pdf … open-image): pdf-host.cjs, mesma posição de registro. */
registerPdfHost({registrar,dialog,shell,win:()=>win,runtime,freeId:FREE_ID,pdfGrants,pdfDisk,course:()=>course,courseId:()=>courseId,config:()=>config,state:()=>state,freeSessionId:()=>freeSessionId,isPlainObject,isFree,validPdf,readableImage,assertNoFreeMutation,assertNoNav,assertIdle,freeMutate,focusFreeMaterial,persist,initialData});const ambitusBridge=require('./ambitus-bridge-wiring.cjs').registerAmbitusBridge({registrar,runtime,state:()=>state,patchState:patch=>{state={...state,...patch};},persist,session:()=>session,engine,openCodeTutor,language:()=>languageHost.tutorLanguage()==='en'?'en':'pt-BR',allowSender:trustedMainSender,allowedXopp,win:()=>win,readNotebook:raw=>readTutorNotebook(raw),log:line=>appendLog('ambitus',line),onLinkChange:()=>{if(app.isReady())conferirGlobalHost.start();if(win&&!win.isDestroyed()){buildMenu();win.webContents.send('capture-availability',captureAvailabilityPayload());}}});setAmbitusLinked(ambitusBridge.linked);
bootIpc.registerChatAttach();
createDeskStateHost({registrar,live,allowed,allowedXopp,courseStates,freeId:FREE_ID,assertNoFreeMutation,assertNoNav,persist,win:()=>win,appIcon:()=>appIcon}).register();
const {cancelReviewDraft}=registerStudyRecordsHost({registrar,live,runtime,allowed,allowedXopp,engine,openCodeDraft:options=>openCodeTutor.draft(options),bookmarksPayload,reviewPayload,assertNoFreeMutation,assertNoNav});
registerChatExportHost({registrar,live,runtime,envRuntime,dialog,shell,appendLog,engine});
bootIpc.registerConfigReaders();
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
bootIpc.registerPickXopp();
/* #83/#102: Claude Code, Xournal++ e OpenCode mudam só pelo diálogo do main; o `save-config` aceita só isso. */
const executables=registerExecutableHost({registrar,dialog,win:()=>win,message,t:key=>languageHost.t(key),log:(area,line)=>appendLog(area,line)});
bootIpc.registerSaveConfig();
require('./calculator-host.cjs').registerCalculatorHost({registrar,current:()=>config,save:next=>{if(persistConfig)writeConfigPreservingExtras(configFile,next);config=next;}});
registerTutorSessionIpc({registrar,live,runtime,pendingDialogs,appendLog,engine,connect,stopBridge,assertIdle,persist,courseSessions,conversationData,captureAvailable,historyIdentity,trimMessageImages,isNative});
const passivityFacts=createPassivityFacts({live,courseStates,freeId:FREE_ID,allowedXopp});
const rounds=require('./no-hints-host.cjs').createNoHintsHost({registrar,runtime,
 current:()=>({course:courses.find(entry=>entry.id===courseId),session,plan:state.studyPlan}),capture:()=>conferirHost.ready(),
 promptImages,captureAvailable,worker:depsAtividadeLivro.worker,allowSender:trustedMainSender,
 grant:file=>pdfGrants.addLibrary([file]),openPdf:async file=>{const error=await shell.openPath(validPdf(file));if(error)throw Error(languageHost.t('exam.round.unavailable'));},
 t:(key,args)=>languageHost.t(key,args),language:()=>languageHost.tutorLanguage()});
const promptHost=registerTutorPromptHost({registrar,live,runtime,FREE_ID,allowedXopp,ggb,appendLog,engine,connect,promptImages,validPdf,authorizePdfs:raw=>chatPdfHost.authorize(raw),assertNoFreeMutation,assertNoNav,warmPdf:request=>pdfPageReader.warm(request),passivityFacts,roundLocked:rounds.locked});
/* Teto de SUGESTÕES de nota (#139): cartões contam, `newStudentTurn` abre o turno; a MESMA época nos dois. */
const noteTurns=createNoteTurnCap();
cardHost=createCardHost({registrar,runtime,live,appendLog,noteTurns,scope:()=>({courseId,conversation:session,freeSessionId}),freeId:FREE_ID,sendText:(text,target)=>promptHost.sendText(text,{conversationId:target}),writeNote:payload=>live.studyServices.noteSave(null,payload),passivityFacts,emit:payload=>{if(win&&!win.isDestroyed())win.webContents.send('desk-card',payload);}});
/* ---------- chat lateral: IPC e listagem de conversas ----------
   O manager valida escopo (conversa principal + matéria) e limites; o preload
   já corta o que é obviamente inválido. A listagem é SÓ leitura do que o main
   já tem em memória (`courseSessions`), sem iniciar agente nem escrever nada. */
registerSidechatIpc({registrar,sidechatManager,courseSessions});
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
bootIpc.registerOpenXournal();

const toolHost={
 state:()=>state,persist:()=>persist(),
 isBusy:async()=>{try{await assertIdle('ocupado');return false;}catch{return true;}},
 hasBridge:()=>!!bridge,
 relink:()=>{persist();stopBridge('relink das ferramentas do tutor');},
};
const courseNotes=require('./course-notes-host.cjs').registerCourseNotesHost({registrar,shell,app,allowSender:trustedMainSender,t:key=>languageHost.t(key),current:()=>({courseId,root:courseId===FREE_ID?'':courses.find(entry=>entry.id===courseId)?.path||'',vault:config.vaultPath})});
const {scheduleUpdateCheck,usesSystemNode}=registerUpdateHost({registrar,app,shell,runtime,deskDir,configFile,logFile,testMode:TEST_MODE,config:()=>config,win:()=>win,appendLog,dialog,allowSender:trustedMainSender,t:(key,args)=>languageHost.t(key,args),openCourseNote:courseNotes.open,opencodeFacts:()=>{const facts=engineFacts();const foundPath=facts.opencode||'';return {found:!!(foundPath||facts.opencodeOld),version:String(facts.opencodeOld||(foundPath?readOpenCodeVersionSync(foundPath):''))};}});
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
 try{closePdfRenderer();}catch{/* encerrando: a janela de render já fechou */}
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
