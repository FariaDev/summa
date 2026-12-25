// @ts-check
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {performance}=require('node:perf_hooks');
const {setTimeout:delay}=require('node:timers/promises');
const {message: uiMsg,parseMessage}=require('./src/i18n.mjs');
const {causeArg,causeText}=require('./src/error-detail.mjs');
const {writeReadableLog}=require('./desk-log.cjs');
const updater=require('./updater.cjs');
const components=require('./components.cjs');
const {readInstallSource,updateOrigin,isOldRepositoryInstall}=require('./update-origin.cjs');
const {reopenInstalled}=require('./install-location.cjs');
const {isAppBundle}=require('./legacy-bundle.cjs');
const windowsInstallerUpdate=require('./windows-installer-update.cjs');
const linuxAppImageUpdate=require('./linux-appimage-update.cjs');
const macosDmgUpdate=require('./macos-dmg-update.cjs');
const {isMacosRelease}=require('./macos-release.cjs');
const installerSwitch=require('./installer-switch.cjs');
const nativeNext=require('./src/native-next.mts');
const {lockedUpdateError}=require('./update-lock-refusal.cjs');
const {takeSwitchNote,nativeAppFile,replacedByNative,replacedCopyRecord,recordInstalledApp}=require('./installed-app-redirect.cjs');
const {installRoot}=require('./config.cjs');
const dialogsCore=require('./src/generated/dialogsview.core.js').default;
const {installerAssetName,appImageAssetName,dmgAssetName}=require('./updater-signature.cjs');
const {createOpenExternalHost,isKnownExternalUrl}=require('./src/open-external-host.mts');
const {confirmDestructive}=require('./src/confirm-native.mts');

/* Updater por clique, painel de componentes e acesso ao log. Recebe do main só o
   que usa: `config` e `win` são acessores porque o main os reatribui. */
function registerUpdateHost({registrar,app,shell,runtime,deskDir,configFile='',logFile,testMode,config,win,appendLog,opencodeFacts=/** @type {((() => {found:boolean,version:string})|null)} */ (null),dialog=/** @type {{showMessageBox?: (...args:any[])=>Promise<{response:number}>}|null} */ (null),allowSender=/** @type {((event:any)=>boolean)|null} */ (null),t=/** @type {((key:string,args?:any)=>string)|null} */ (null),openCourseNote=/** @type {((event:any, request:any)=>Promise<void>)|null} */ (null),platform=process.platform,arch=process.arch,env=process.env,installerUpdate=windowsInstallerUpdate,appImageUpdate=linuxAppImageUpdate,dmgUpdate=macosDmgUpdate,nativeSwitch=installerSwitch,native=nativeNext}){
 const TEST_MODE=testMode;
 const nativeText=(key,args)=>typeof t==='function'?t(key,args):uiMsg(key,args);
 /* Revisão da #735: um diálogo nativo por vez nos três fluxos — a segunda
    chamada enquanto um está aberto volta como recusa, sem abrir outro. */
 let confirmNativoAberto=false;
 const confirmUpdate=async(titleKey,detailKey,args,confirmKey)=>{
  if(confirmNativoAberto)return false;
  confirmNativoAberto=true;
  try{return await confirmDestructive({dialog,win,testMode:TEST_MODE},{title:nativeText(titleKey),detail:nativeText(detailKey,args),confirm:nativeText(confirmKey),cancel:nativeText('common.cancel')});}
  finally{confirmNativoAberto=false;}
 };
 /* ---------- updater por clique + painel de componentes ----------
    Somente GETs públicos (releases do GitHub + registry npm); zero telemetria.
    O updater nunca toca `config.json`, Application Support/%APPDATA%, `.runtime/`
    (só o cache `update.json` e o append no `desk.log`), sessões, PDFs nem
    templates do usuário — a lista do que ele substitui é explícita em
    `updater.cjs` (lista de código + caminhos protegidos). Modo de teste não fala
    com a rede (os testes sobrescrevem os handlers com dados falsos). */
 const updateCacheFile=path.join(runtime,'update.json');
 /* #23: origem registrada que ainda serve de fonte: a pasta existe e tem
    `desk/`. O zip da Release é aplicado nela, nunca no payload. */
 function bundleSourceReady(sourceInfo){
  const sourcePath=String(sourceInfo&&sourceInfo.path||'');
  return !!sourcePath&&fs.existsSync(sourcePath)&&fs.existsSync(path.join(sourcePath,'desk'));
 }
 /* #23: pasta extraída do zip registrada pelo install-app não é clone, mas é a
    origem normal de atualização (zip). O `updateOrigin` só conhece clone e a
    marcaria como indisponível; o Sobre usa a classificação do updater. */
 function registeredZipSource(){
  const source=readInstallSource(deskDir);
  if(!source||!source.path)return null;
  const sourcePath=path.resolve(String(source.path));
  if(fs.existsSync(path.join(sourcePath,'.git')))return null;
  return bundleSourceReady(source)?sourcePath:null;
 }
 /* #109: o Sobre mostra a MESMA origem que o updater vai usar. O fato vem do
    `install-source.json` (ou da raiz com `.git`); a classificação não adivinha
    pasta pessoal nem log — o caminho só existe aqui e no Sobre. */
 const linuxAppImage=appImageUpdate.isLinuxAppImage({platform,deskDir,env});
 /* #148: .exe, AppImage e DMG se atualizam pelo próprio app; só quem roda do
    código (ou do bundle ligado a ele) usa o Node do sistema no worker. */
 const usesSystemNode=!(linuxAppImage||installerUpdate.isWindowsInstalledApp({platform,deskDir,env})||isMacosRelease({deskDir,platform}));
 function originFacts(){
  if(linuxAppImage)return {kind:'normal',path:'',worktree:false};
  if(isMacosRelease({deskDir,platform}))return {kind:'normal',path:'',worktree:false};
  const facts=updateOrigin({packaged:!!app.isPackaged,deskDir,home:os.homedir()});
  if(facts.kind==='unavailable'&&registeredZipSource())return {kind:'normal',path:'',worktree:false};
  return facts;
 }
 /* #21: clone/bundle com `origin` no repositório antigo não recebe as tags do
    Summa (histórico novo): o Sobre manda reinstalar e o clique recusa sem
    abrir o worker. */
 function oldRepository(){return isOldRepositoryInstall({deskDir});}
 function switchTarget(){
  if(!usesSystemNode||originFacts().kind==='unavailable'||oldRepository())return null;
  return nativeSwitch.switchTarget({platform,arch});
 }
 /* Zip ou clone que nunca salvou a config guarda os estudos em `desk/.runtime`, e
    a Summa 2 só os acha pelo `runtimePath` do config.json. */
 function keepPaths(){
  if(configFile)installerSwitch.keepStudyPaths({configFile,config:config(),runtime,env});
 }
 function tryKeepPaths(){
  try{keepPaths();}catch(error){appendLog('update',`caminhos dos estudos não gravados: ${causeText(error)}`);}
 }
 /* Com o Setup da Summa 2 em curso, fechar a janela esperaria ele terminar: sair
    no meio deixaria o lock preso por 30 min e a 2 instalada sem abrir. */
 let settingUp=false,quitAsked=false;
 const holdQuit=step=>async input=>{
  settingUp=true;
  try{return await step(input);}
  catch(error){if(quitAsked)setTimeout(()=>app.quit(),0);throw error;}
  finally{settingUp=false;}
 };
 const guardedNative={...native,installNativeWindows:holdQuit(input=>native.installNativeWindows(input)),openAfterExit:holdQuit(input=>native.openAfterExit(input))};
 registrar.handle('update-switch-target',()=>switchTarget());
 registrar.handle('update-switch',async()=>{
  if(TEST_MODE)throw Error(uiMsg('err.update.testMode'));
  const target=switchTarget();
  if(!target||!configFile)throw Error(uiMsg('err.update.switchUnavailable'));
  /* #634: troca de instalação só com o "sim" no diálogo nativo do main. */
  if(!await confirmUpdate('update.switchNative.title','update.switch.confirm',{},'update.switchNative.confirm'))return {ok:false,cancelled:true};
  return nativeSwitch.switchToInstaller({target,installed:app.getVersion(),runtime,deskDir,configFile,config:config(),app,env,appendLog,native:guardedNative,
   windowsUpdate:installerUpdate,linuxUpdate:appImageUpdate,macosUpdate:dmgUpdate});
 });
 function updateContext(){
  const root=path.join(deskDir,'..');
  const bundle=path.resolve(deskDir,'..','..','..');
  const source=readInstallSource(deskDir);
  /* #23: bundle sem `install-source.json` (instalação antiga) não cai no zip
     com a raiz do payload: o modo `unavailable` recusa antes de qualquer
     download/mutação em vez de atualizar no lugar errado. */
  const mode=source&&source.path?'bundle':fs.existsSync(path.join(root,'.git'))?'git':isAppBundle(fs,bundle)?'unavailable':'zip';
  /* #181: a raiz do app instalado muda com a plataforma (.app vs pasta do
     Windows); reabrir pelo caminho errado deixava a versão antiga na tela. */
  const reopen=reopenInstalled({mode,deskDir});
  /* #80: a chave pública viaja por parâmetro (o worker é uma cópia no tmpdir);
     marcador/ausente faz o updater recusar antes de qualquer download. */
  const publicKey=updater.readUpdatePublicKey(path.join(deskDir,'update-signing-key.pub'));
  return {mode,rootDir:root,deskDir,runtime,sourceInfo:source,reopen,publicKey};
 }
 /* #119: no Windows instalado, o próprio app baixa e confere o instalador; o
    worker com Node do sistema, o clone e o `npm ci` ficam só para quem roda do
    código. Falha antes de abrir o instalador deixa a Summa aberta nesta versão. */
 const installerDir=path.join(runtime,'update-installer');
 const dmgDir=path.join(runtime,'update-dmg');
 const appImage=String(env.APPIMAGE||'');
 const nativeKind=linuxAppImage?'appimage':installerUpdate.isWindowsInstalledApp({platform,deskDir,env})?'installer':isMacosRelease({deskDir,platform})?'dmg':'';
 /** @type {{status:string,version:string,received?:number,declared?:number,reason?:string}|null} */
 let updateProgress=null;
 /** @type {{controller:AbortController,run:Promise<object>}|null} */
 let download=null;
 /** @type {{file:string,verify:()=>Promise<void>,state:{$:'UpdateStaged',version:string},target:string,installed:string}|null} */
 let staged=null;
 /** @type {{quitting:boolean}|null} */
 let verification=null;
 function publishProgress(status,version,details={}){
  updateProgress={status,version,...details};
  const target=win();
  if(target&&!target.isDestroyed())target.webContents.send('update-progress',updateProgress);
 }
 function publishFailure(target,error,bytes={},fallback='update.failurePrepare'){
  const detail=error?.cause??error;
  const refusal=error?.updateReason??detail?.updateReason;
  const key=refusal==='err.update.signatureInvalid'?'update.failureSignature':
   detail?.code==='UPDATE_CONNECTION'?'update.failureConnection':fallback;
  appendLog('update',causeText(error));
  publishProgress('failed',target,{...bytes,reason:uiMsg(key)});
 }
 function progressCallbacks(target){
  let last=-Infinity;
  let bytes={received:0,declared:0};
  return {
   onProgress(next){
    bytes=next;
    const now=performance.now();
    if(now-last<250)return;
    last=now;
    publishProgress('downloading',target,bytes);
   },
   async onVerify(){
    publishProgress('verifying',target,bytes);
    // #244: o hash já foi acumulado durante o download; a conferência precisa aparecer antes de "Pronta".
    await delay(450);
   },
   failure(error){publishFailure(target,error,bytes);},
  };
 }
 function cancelDmg(){
  fs.mkdirSync(dmgDir,{recursive:true});
  fs.writeFileSync(path.join(dmgDir,'cancel'),'cancel\n');
 }
 async function prepareNativeFile(options){
  if(nativeKind==='appimage')return appImageUpdate.prepareAppImageUpdate({...options,dir:path.dirname(appImage)});
  if(nativeKind==='installer')return installerUpdate.prepareInstallerUpdate({...options,dir:installerDir});
  dmgUpdate.assertWritableBundle(path.resolve(deskDir,'..','..','..'));
  return dmgUpdate.prepareDmgUpdate({...options,dir:dmgDir});
 }
 async function prepareNative(target,installed){
  const controller=new AbortController();
  const callbacks=progressCallbacks(target);
  const lock=updater.acquireLock(runtime);
  if(!lock.ok){
   const error=lockedUpdateError({lock,appendLog});
   callbacks.failure(error);
   throw error;
  }
  publishProgress('downloading',target,{received:0,declared:0});
  const run=(async()=>{
   try{
    const publicKey=updater.readUpdatePublicKey(path.join(deskDir,'update-signing-key.pub'));
    const {file,verify}=await prepareNativeFile({version:target,publicKey,signal:controller.signal,...callbacks});
    if(controller.signal.aborted){fs.rmSync(file,{force:true});controller.signal.throwIfAborted();}
    staged={file,verify,state:{$:'UpdateStaged',version:target},target,installed};
    publishProgress('ready',target);
    return {ok:true,version:target,ready:true};
   }catch(error){
    if(!controller.signal.aborted){callbacks.failure(error);throw error;}
    if(nativeKind==='dmg')cancelDmg();
    publishProgress('available',target);
    return {ok:false,cancelled:true};
   }finally{updater.releaseLock(lock.file);}
  })();
  download={controller,run};
  try{return await run;}finally{download=null;}
 }
 async function applyWithDmg({target,installed,file,lock}){
  const bundle=path.resolve(deskDir,'..','..','..');
  let child;
  try{
   if(nativeNext.isNativeVersion(target))keepPaths();
   await dmgUpdate.markInstallerPending({cacheFile:updateCacheFile,version:target,from:installed});
   child=await dmgUpdate.launchDmgUpdate({file,app:bundle,dir:dmgDir,version:target,lockFile:lock.file,from:installed,env});
   await dmgUpdate.waitForDmgReady({child,dir:dmgDir});
  }catch(error){
   if(fs.existsSync(dmgDir))cancelDmg();
   await dmgUpdate.clearInstallerPending({cacheFile:updateCacheFile});
   if(!child||child.exitCode!==null&&child.exitCode!==undefined)updater.releaseLock(lock.file);
   throw error;
  }
  setTimeout(()=>app.quit(),400);
  return {ok:true,version:target};
 }
 async function applyWithInstaller({target,installed,file,lock}){
  if(nativeNext.isNativeVersion(target))return applyNativeSetup({target,installed,file,lock});
  try{
   await installerUpdate.markInstallerPending({cacheFile:updateCacheFile,version:target,from:installed});
   const readyFile=installerUpdate.installerReadyFile({env});
   try{
    const child=await installerUpdate.launchInstaller({file,readyFile,env});
    await installerUpdate.waitForInstallerReady({child,readyFile});
   }catch(error){
    await installerUpdate.clearInstallerPending({cacheFile:updateCacheFile});
    if(parseMessage(error?.message))throw error;
    throw Error(uiMsg('err.update.installerStart',{error:causeArg(error)}));
   }
  }finally{updater.releaseLock(lock.file);}
  appendLog('update',`instalador da v${target} conferido e aberto`);
  setTimeout(()=>app.quit(),400);
  return {ok:true,version:target};
 }
 /* Summa 2: o Setup termina com este app aberto, noutra pasta; só então ele sai. */
 async function applyNativeSetup({target,installed,file,lock}){
  const record=nativeAppFile(runtime);
  try{
   keepPaths();
   await installerUpdate.markInstallerPending({cacheFile:updateCacheFile,version:target,from:installed});
   const exe=await guardedNative.installNativeWindows({file,version:target,env});
   fs.rmSync(installerDir,{recursive:true,force:true});
   /* Esta instalação continua no disco; daqui em diante, abri-la leva à Summa 2. */
   recordInstalledApp({runtime,deskDir,target:'exe',appPath:exe,version:target,file:record});
   await guardedNative.openAfterExit({exe,reopen:nativeNext.reopenCommand({deskDir}),record,env});
  }catch(error){
   fs.rmSync(record,{force:true});
   await installerUpdate.clearInstallerPending({cacheFile:updateCacheFile});
   throw Error(uiMsg('err.update.installerStart',{error:causeArg(error)}),{cause:error});
  }finally{updater.releaseLock(lock.file);}
  appendLog('update',`Summa v${target} instalada; abre quando esta fechar`);
  setTimeout(()=>app.quit(),400);
  return {ok:true,version:target};
 }
 /* Summa 2: um processo à parte espera este app sair, troca o arquivo e abre a
    nova, sem prazo para a cópia dos estudos. O anterior fica ao lado. */
 async function applyNativeAppImage({target,installed,file,lock}){
  let kept='';
  try{
   keepPaths();
   await installerUpdate.markInstallerPending({cacheFile:updateCacheFile,version:target,from:installed});
   kept=native.keepPrevious({appImage,version:installed});
   await native.openAppImageAfterExit({image:appImage,next:file,kept,reopen:{cmd:appImage,args:[]},env:linuxAppImageUpdate.appImageEnv({env})});
  }catch(error){
   for(const extra of [kept,file])if(extra)fs.rmSync(extra,{force:true});
   await installerUpdate.clearInstallerPending({cacheFile:updateCacheFile});
   throw Error(uiMsg('err.update.appImageStart',{error:causeArg(error)}),{cause:error});
  }finally{updater.releaseLock(lock.file);}
  appendLog('update',`AppImage da v${target} conferido; entra no lugar quando esta fechar (anterior guardado em ${path.basename(kept)})`);
  setTimeout(()=>app.quit(),400);
  return {ok:true,version:target};
 }
 async function applyWithAppImage({target,installed,file,lock}){
  if(nativeNext.isNativeVersion(target))return applyNativeAppImage({target,installed,file,lock});
  let partial=file;
  let backup='';
  try{
   await installerUpdate.markInstallerPending({cacheFile:updateCacheFile,version:target,from:installed});
   backup=appImageUpdate.swapAppImage({file,appImage});
   partial='';
   app.releaseSingleInstanceLock();
   await appImageUpdate.relaunchAppImage({appImage,env});
  }catch(error){
   if(backup){try{fs.renameSync(backup,appImage);}catch(restoreError){appendLog('update',`rollback AppImage: ${causeArg(restoreError)}`);}}
   app.requestSingleInstanceLock();
   if(partial)fs.rmSync(partial,{force:true});
   await installerUpdate.clearInstallerPending({cacheFile:updateCacheFile});
   if(backup)await updater.cacheWrite(updateCacheFile,cache=>({...cache,lastResult:{status:'failed',mode:'appimage',version:target,reason:uiMsg('err.update.appImageFailed'),at:Date.now()}}));
   throw error;
  }finally{updater.releaseLock(lock.file);}
  if(backup){try{fs.rmSync(backup,{force:true});}catch(error){appendLog('update',`backup AppImage: ${causeArg(error)}`);}}
  appendLog('update',`AppImage da v${target} conferido e reaberto`);
  setTimeout(()=>app.quit(),400);
  return {ok:true,version:target};
 }
 registrar.handle('update-progress-state',()=>updateProgress);
 registrar.handle('update-cancel',async()=>{
  if(updateProgress?.status!=='downloading'||!download)return false;
  download.controller.abort();
  await download.run;
  return true;
 });
 async function verifyBeforeApply(ready){
  const checking={quitting:false};
  verification=checking;
  let verified=false;
  try{
   await ready.verify();
   verified=!checking.quitting;
   return verified;
  }finally{
   verification=null;
   if(!verified){
    try{fs.rmSync(ready.file,{force:true});}
    catch(cleanupError){appendLog('update',causeText(cleanupError));}
    finally{updater.releaseLock(ready.lock.file);}
   }
   if(checking.quitting)app.quit();
  }
 }
 registrar.handle('update-restart',async()=>{
  if(!staged||!dialogsCore.updateMayRestart(staged.state,true))return {ok:false};
  /* #634: reiniciar aplicando só depois da confirmação nativa. */
  if(!await confirmUpdate('update.restartNative.title','update.restartNative.detail',{target:staged.target},'update.restartNative.confirm'))return {ok:false,cancelled:true};
  const lock=updater.acquireLock(runtime);
  if(!lock.ok)throw lockedUpdateError({lock,appendLog});
  const ready={...staged,lock};
  staged=null;
  publishProgress('applying',ready.target);
  try{
   if(!await verifyBeforeApply(ready))return {ok:false};
   if(nativeKind==='appimage')return await applyWithAppImage(ready);
   if(nativeKind==='installer')return await applyWithInstaller(ready);
   return await applyWithDmg(ready);
  }catch(error){
   publishFailure(ready.target,error,{},'update.failureRestart');
   throw error;
  }
 });
 app.on?.('will-quit',event=>{
  if(settingUp){
   event.preventDefault();
   quitAsked=true;
   return;
  }
  if(verification){
   event.preventDefault();
   verification.quitting=true;
   return;
  }
  if(staged){
   try{fs.rmSync(staged.file,{force:true});}
   catch(error){appendLog('update',`pacote descartado: ${causeArg(error)}`);}
   staged=null;
  }
  if(download){
   event.preventDefault();
   download.controller.abort();
   void download.run.catch(()=>{}).finally(()=>app.quit());
  }
 });
 /* Uma segunda abertura continua após app.quit(); não pode encerrar nem apagar
    a atualização que a instância com o lock ainda está aplicando. */
 /* Aberta de propósito depois da passagem (a cópia guardada ao lado, ou com
    `SUMMA_NO_REDIRECT=1`), a antiga não pode dizer que a Summa 2 não foi instalada. */
 const keptPrevious=nativeNext.isKeptPrevious(linuxAppImage?appImage:nativeKind==='dmg'?path.resolve(deskDir,'..','..','..'):'');
 const passed=keptPrevious||!!replacedByNative({runtime,deskDir,platform})||(usesSystemNode&&!!replacedCopyRecord({runtime,root:installRoot(deskDir),platform}));
 const pendingNative=nativeNext.isNativeVersion(updater.readCache(updateCacheFile)?.installerPending?.version||'');
 if(!TEST_MODE&&app.hasSingleInstanceLock()&&pendingNative&&passed){
  installerUpdate.clearInstallerPending({cacheFile:updateCacheFile}).catch(error=>appendLog('update',causeText(error)));
 }else if(!TEST_MODE&&app.hasSingleInstanceLock()){
  /* Zip ou clone que voltou porque a Summa 2 não abriu. */
  if(usesSystemNode&&pendingNative&&platform!=='win32'){
   installerUpdate.settleInstallerUpdate({cacheFile:updateCacheFile,current:app.getVersion(),failureReason:uiMsg('err.update.installerFailed')})
    .catch(error=>appendLog('update',`resultado da troca não registrado: ${causeArg(error)}`));
  }
  if(linuxAppImage){
   appImageUpdate.cleanupAppImagePartials(path.dirname(String(env.APPIMAGE||'')),{backups:!env.SUMMA_APPIMAGE_READY_FILE,appImage:String(env.APPIMAGE||'')});
   installerUpdate.settleInstallerUpdate({cacheFile:updateCacheFile,current:app.getVersion(),mode:'appimage',failureReason:uiMsg('err.update.appImageFailed')})
    .catch(error=>appendLog('update',`resultado do AppImage não registrado: ${causeArg(error)}`));
  }
  /* O instalador não escreve no `update.json`: a abertura seguinte compara a
     versão pedida com a que subiu e o Sobre mostra o resultado real. */
  if(platform==='win32'){
   installerUpdate.settleInstallerUpdate({cacheFile:updateCacheFile,current:app.getVersion(),dir:installerDir,failureReason:uiMsg('err.update.installerFailed')})
    .catch(error=>appendLog('update',`resultado do instalador não registrado: ${causeArg(error)}`));
  }
  if(isMacosRelease({deskDir,platform})){
   dmgUpdate.settleInstallerUpdate({cacheFile:updateCacheFile,current:app.getVersion(),dir:dmgDir,failureReason:uiMsg('err.update.installerFailed')})
    .catch(error=>appendLog('update',`resultado do DMG não registrado: ${causeArg(error)}`));
  }
 }
 registrar.handle('update-origin',()=>originFacts());
 function classifyUpdate(result){
  /* #21: com versão nova anunciada, a instalação do repositório antigo vira o
     aviso de reinstalar — nunca o "Atualizar e reiniciar" que recusaria. */
  if(result.status==='update'&&oldRepository())return {...result,status:'legacy-origin'};
  /* A cópia guardada serve para voltar; a Summa 2 instalada se atualiza sozinha. */
  if(result.status==='update'&&keptPrevious&&nativeNext.isNativeVersion(result.version))return {...result,status:'current',version:result.current};
  if(result.status==='update'&&nativeKind){
   const assetName={appimage:appImageAssetName,installer:installerAssetName,dmg:dmgAssetName}[nativeKind](result.version);
   return {...result,size:result.assetSizes?.[assetName]};
  }
  return result;
 }
 const nativeAnnounced=result=>['update','legacy-origin'].includes(result.status)&&nativeNext.isNativeVersion(result.version);
 registrar.handle('update-check',async(_e,opts)=>{
  /* Origem que não recebe atualização não vira "Atualizada": o Sobre diz que
     não dá para verificar (#109). */
  if(originFacts().kind==='unavailable')return {status:'unverifiable',version:'',notes:'',url:'',current:app.getVersion()};
  if(TEST_MODE)return {status:'unknown',version:'',notes:'',url:'',current:app.getVersion()};
  const result=classifyUpdate(await updater.checkForUpdates({current:app.getVersion(),manual:!!opts?.manual,cacheFile:updateCacheFile}));
  if(nativeAnnounced(result))tryKeepPaths();
  return result;
 });
 registrar.handle('update-apply',async()=>{
  if(TEST_MODE)throw Error(uiMsg('err.update.testMode'));
  const target=updater.readCache(updateCacheFile)?.release?.version;
  if(!target)throw Error(uiMsg('err.update.noneKnown'));
  /* Anti-rollback (auditoria de segurança): metadado público marcando versão
     assinada antiga como `latest` não abre o worker — a anunciada tem de ser
     mais nova que a instalada. */
  const installed=app.getVersion();
  if(!updater.isNewer(target,installed))throw Error(uiMsg('err.update.notNewer',{announced:target,installed}));
  /* #634: baixar e aplicar só com o "sim" no diálogo nativo do main — depois
     das recusas que não mutam nada (versão, origem), antes de lock/download. */
  const confirmApply=()=>confirmUpdate('update.applyNative.title','update.applyNative.detail',{current:installed,target},'update.applyNative.confirm');
  if(nativeKind){
   if(download||staged||updateProgress?.status==='applying')return {ok:false};
   if(!await confirmApply())return {ok:false,cancelled:true};
   return prepareNative(target,installed);
  }
  /* #21: clone/bundle do repositório antigo não recebe a tag do Summa —
     recusa antes do lock, do worker e de qualquer git/rede; reinstalar é o
     caminho, e a pasta de dados não muda. */
  if(oldRepository())throw Error(uiMsg('update.legacyOrigin'));
  /* Zip e clone atualizam código no lugar; a Summa 2 só chega como app instalado. */
  if(nativeNext.isNativeVersion(target)){tryKeepPaths();throw Error(uiMsg('err.update.nativeNeedsInstaller',{version:target}));}
  /* #23: recusa antes de abrir o worker — o app segue aberto e a pessoa lê o
     motivo. Sem origem registrada (bundle antigo) ou com a origem sumida, o
     modo `zip` aplicaria a Release dentro de Contents/Resources. */
  const context=updateContext();
  if(context.mode==='unavailable')throw Error(uiMsg('err.update.sourceMissing'));
  if(context.mode==='bundle'&&!bundleSourceReady(context.sourceInfo))throw Error(uiMsg('err.update.sourceGone'));
  if(!await confirmApply())return {ok:false,cancelled:true};
  /* A4: lock compartilhado entre Atualizar Mesa e o CLI — dois cliques (ou
     clique + terminal) não abrem dois workers concorrentes. */
  const lock=updater.acquireLock(runtime);
  if(!lock.ok)throw lockedUpdateError({lock,appendLog});
  const worker=updater.spawnWorker({...context,announcedVersion:target,waitPid:process.pid,cacheFile:updateCacheFile,lockFile:lock.file});
  if(!worker.ok){
   updater.releaseLock(lock.file);
   throw Error(worker.error||uiMsg('err.update.startFail'));
  }
  /* A4: handshake — o app SÓ fecha depois de o worker confirmar que subiu
     (Node ausente/spawn falho/handshake perdido deixam a Mesa de pé). */
  const ok=await updater.waitForHandshake(worker.status,15000);
  if(!ok){
   appendLog('update','worker não confirmou o arranque — app segue aberto; atualização abortada');
   updater.releaseLock(lock.file);
   throw Error(uiMsg('err.update.scriptNoStart'));
  }
  appendLog('update',`aplicando v${target} (worker confirmado: ${worker.script})`);
  setTimeout(()=>app.quit(),400);
  return {ok:true,version:target};
 });
 /* OpenCode do painel: o fato vem da detecção do motor que o main já tem
    (prime do boot + cache por mtime) — abrir o Sobre não roda comando novo. */
 registrar.handle('components',(_e,opts)=>{
  const oc=typeof opencodeFacts==='function'?opencodeFacts():null;
  return components.collect({deskDir,config:config(),cacheFile:updateCacheFile,version:app.getVersion(),manual:!!opts?.manual,testMode:TEST_MODE,
   systemNode:usesSystemNode,opencodeVersion:String(oc?.version||''),opencodeFound:oc?!!oc.found:undefined});
 });
 /* Resultado REAL da última atualização (C1): gravado pelo worker em
    update.json; o Sobre mostra na reabertura (atualizada/recuperada/incompleta). */
 /* #196: na primeira abertura do app instalado depois da troca, `switchNote`
    avisa uma vez que o atalho antigo agora traz para cá. Lido uma vez por
    processo: o Sobre pede o resultado de novo sem gastar o aviso. */
 /** @type {boolean|null} */
 let switchNote=null;
 registrar.handle('update-result',()=>{
  if(TEST_MODE)return null;
  if(switchNote===null)switchNote=takeSwitchNote({runtime,deskDir,platform,env});
  const cache=updater.readCache(updateCacheFile);
  const r=cache?.lastResult;
  const url=r?.status==='applied'&&cache.release?.version===r.version?cache.release.url:'';
  const result=r&&typeof r==='object'?{...r,fresh:Number(r.at)>=performance.timeOrigin,...(url?{url}:{})}:null;
  return switchNote?{...result,switchNote:true}:result;
 });
 /* Acesso ao desk.log (C1): o resultado de rollback se explica no log. O
    desk.log é JSON por linha, para máquina; o Sobre abre a versão em texto (#43 fase 3). */
 registrar.handle('open-log',()=>{
  if(TEST_MODE)return {ok:false};
  let readable;
  try{readable=writeReadableLog({logFile,readableFile:path.join(runtime,'desk-legivel.log')});}
  catch(error){throw Error(uiMsg('err.log.readableFailed',{detail:causeArg(error)}));}
  return shell.openPath(readable);
 });
 /* #635: o gate do link externo mora em `open-external-host.mts` (lista de
    destinos, remetente fail-closed e diálogo nativo); aqui ele só recebe as
    dependências que o main já entrega a este host. */
 createOpenExternalHost({registrar,shell,dialog,win,allowSender,t,message:uiMsg,testMode:TEST_MODE,openCourseNote}).register();
 /* Checagem automática 1×/dia (Mesa): silenciosa, não bloqueante, cache no
    runtime. O aviso fica no cabeçalho em toda abertura enquanto houver atualização. */
 function scheduleUpdateCheck(){
  if(TEST_MODE)return;
  setTimeout(async()=>{
   try{
    const target=win();
    /* #109: sem origem válida não há "vX disponível" no cabeçalho — a
       atualização não poderia ser aplicada. */
    if(originFacts().kind!=='unavailable'){
     const r=classifyUpdate(await updater.checkForUpdates({current:app.getVersion(),manual:false,cacheFile:updateCacheFile}));
     /* Quem baixar a Summa 2 pelo site, sem clicar em nada aqui, também acha os estudos. */
     if(nativeAnnounced(r))tryKeepPaths();
     if((r.status==='update'||r.status==='legacy-origin')&&r.version&&target&&!target.isDestroyed()){
      target.webContents.send('update-available',{version:r.version,status:r.status});
     }
    }
   }catch{/* checagem em segundo plano é best-effort (offline é normal); o Sobre refaz sob demanda */}
  },5000);
 }
 return {scheduleUpdateCheck,usesSystemNode};
}
module.exports={registerUpdateHost,isKnownExternalUrl};
