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
const {createToolUpdates}=require('./tool-updates.cjs');
const {visibleEngines}=require('./visible-engines.cjs');
const {isAppBundle}=require('./legacy-bundle.cjs');
const windowsInstallerUpdate=require('./windows-installer-update.cjs');
const linuxAppImageUpdate=require('./linux-appimage-update.cjs');
const macosDmgUpdate=require('./macos-dmg-update.cjs');
const {isMacosRelease}=require('./macos-release.cjs');
const installerSwitch=require('./installer-switch.cjs');
const {lockedUpdateError}=require('./update-lock-refusal.cjs');
const {takeSwitchNote}=require('./installed-app-redirect.cjs');
const dialogsCore=require('./src/generated/dialogsview.core.js').default;
const {installerAssetName,appImageAssetName,dmgAssetName}=require('./updater-signature.cjs');

/* Destinos que a própria Mesa abre pelo `open-external` (#635): as notas da
   Release do Summa e o link do Xournal++ no painel de componentes, a página de
   cadastro do OpenCode Go e a ajuda do OpenCode na primeira abertura. Qualquer
   outro `https:` pede confirmação nativa no main antes de abrir. */
const KNOWN_EXTERNAL_URLS=new Set([
 'https://github.com/xournalpp/xournalpp/releases/latest',
 'https://opencode.ai/console',
 'https://opencode.ai/v2/docs/',
]);

/** Destino conhecido da Mesa (sem confirmação); o resto confirma no main.
 * @param {unknown} url valor recebido pelo handler `open-external`
 * @returns {boolean}
 * @example isKnownExternalUrl('https://github.com/FariaDev/summa/releases/tag/v1') // true
 */
function isKnownExternalUrl(url){
 if(typeof url!=='string')return false;
 let parsed;
 try{parsed=new URL(url);}catch{return false;}
 if(parsed.protocol!=='https:')return false;
 /* Caminho codificado não ganha atalho: `%2f`/`%5c`/`%2e` escondem separador
    ou ponto que o prefixo cru não vê (ex.: `releases/..%2f..%2fevil`). */
 if(/%(2f|5c|2e)/i.test(parsed.pathname))return false;
 if(KNOWN_EXTERNAL_URLS.has(parsed.href))return true;
 return parsed.host==='github.com'&&parsed.pathname.startsWith('/FariaDev/summa/releases/');
}

/* Updater por clique, painel de componentes e acesso ao log. Recebe do main só o
   que usa: `config` e `win` são acessores porque o main os reatribui. */
function registerUpdateHost({ipcMain,app,shell,runtime,deskDir,configFile='',logFile,testMode,config,win,appendLog,toolHost,dialog=/** @type {{showMessageBox?: Function}|null} */ (null),allowSender=/** @type {((event:any)=>boolean)|null} */ (null),t=/** @type {((key:string,args?:any)=>string)|null} */ (null),openCourseNote=/** @type {((event:any, request:any)=>Promise<void>)|null} */ (null),platform=process.platform,arch=process.arch,env=process.env,installerUpdate=windowsInstallerUpdate,appImageUpdate=linuxAppImageUpdate,dmgUpdate=macosDmgUpdate,nativeSwitch=installerSwitch}){
 const TEST_MODE=testMode;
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
 ipcMain.handle('update-switch-target',()=>switchTarget());
 ipcMain.handle('update-switch',async()=>{
  if(TEST_MODE)throw Error(uiMsg('err.update.testMode'));
  const target=switchTarget();
  if(!target||!configFile)throw Error(uiMsg('err.update.switchUnavailable'));
  return nativeSwitch.switchToInstaller({target,installed:app.getVersion(),runtime,deskDir,configFile,config:config(),app,env,appendLog,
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
   await dmgUpdate.markInstallerPending({cacheFile:updateCacheFile,version:target,from:installed});
   child=await dmgUpdate.launchDmgUpdate({file,app:bundle,dir:dmgDir,version:target,lockFile:lock.file,env});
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
 async function applyWithAppImage({target,installed,file,lock}){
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
 ipcMain.handle('update-progress-state',()=>updateProgress);
 ipcMain.handle('update-cancel',async()=>{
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
 ipcMain.handle('update-restart',async()=>{
  if(!staged||!dialogsCore.updateMayRestart(staged.state,true))return {ok:false};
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
 if(!TEST_MODE&&app.hasSingleInstanceLock()){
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
 ipcMain.handle('update-origin',()=>originFacts());
 function classifyUpdate(result){
  /* #21: com versão nova anunciada, a instalação do repositório antigo vira o
     aviso de reinstalar — nunca o "Atualizar e reiniciar" que recusaria. */
  if(result.status==='update'&&oldRepository())return {...result,status:'legacy-origin'};
  if(result.status==='update'&&nativeKind){
   const assetName={appimage:appImageAssetName,installer:installerAssetName,dmg:dmgAssetName}[nativeKind](result.version);
   return {...result,size:result.assetSizes?.[assetName]};
  }
  return result;
 }
 ipcMain.handle('update-check',async(_e,opts)=>{
  /* Origem que não recebe atualização não vira "Atualizada": o Sobre diz que
     não dá para verificar (#109). */
  if(originFacts().kind==='unavailable')return {status:'unverifiable',version:'',notes:'',url:'',current:app.getVersion()};
  if(TEST_MODE)return {status:'unknown',version:'',notes:'',url:'',current:app.getVersion()};
  return classifyUpdate(await updater.checkForUpdates({current:app.getVersion(),manual:!!opts?.manual,cacheFile:updateCacheFile}));
 });
 ipcMain.handle('update-apply',async()=>{
  if(TEST_MODE)throw Error(uiMsg('err.update.testMode'));
  const target=updater.readCache(updateCacheFile)?.release?.version;
  if(!target)throw Error(uiMsg('err.update.noneKnown'));
  /* Anti-rollback (auditoria de segurança): metadado público marcando versão
     assinada antiga como `latest` não abre o worker — a anunciada tem de ser
     mais nova que a instalada. */
  const installed=app.getVersion();
  if(!updater.isNewer(target,installed))throw Error(uiMsg('err.update.notNewer',{announced:target,installed}));
  if(nativeKind){
   if(download||staged||updateProgress?.status==='applying')return {ok:false};
   return prepareNative(target,installed);
  }
  /* #21: clone/bundle do repositório antigo não recebe a tag do Summa —
     recusa antes do lock, do worker e de qualquer git/rede; reinstalar é o
     caminho, e a pasta de dados não muda. */
  if(oldRepository())throw Error(uiMsg('update.legacyOrigin'));
  /* #23: recusa antes de abrir o worker — o app segue aberto e a pessoa lê o
     motivo. Sem origem registrada (bundle antigo) ou com a origem sumida, o
     modo `zip` aplicaria a Release dentro de Contents/Resources. */
  const context=updateContext();
  if(context.mode==='unavailable')throw Error(uiMsg('err.update.sourceMissing'));
  if(context.mode==='bundle'&&!bundleSourceReady(context.sourceInfo))throw Error(uiMsg('err.update.sourceGone'));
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
 /* Claude Code (#45): avisos, memória do "visto"/"ignorar"/"lembrar depois"
    e o "Atualizar" com confirmação. Os fixtures de teste entram por
    `toolHost.fixtures` (só no modo de teste). */
 const fixtures=testMode?(toolHost.fixtures||{}):{};
 const tools=createToolUpdates({
  runtime,deskDir,config,testMode,appendLog,
  state:toolHost.state,persist:toolHost.persist,isBusy:toolHost.isBusy,hasBridge:toolHost.hasBridge,relink:toolHost.relink,
  send:(channel,payload)=>{const target=win();if(target&&!target.isDestroyed())target.webContents.send(channel,payload);},
  visibleEngines:()=>visibleEngines({testMode:TEST_MODE,env:process.env}),
  ...fixtures,
 });
 const toolFixtures=fixtures;
 ipcMain.handle('components',(_e,opts)=>components.collect({deskDir,config:config(),cacheFile:updateCacheFile,version:app.getVersion(),manual:!!opts?.manual,testMode:TEST_MODE,
  latestOverride:toolFixtures.latestOverride,claudeLauncher:toolFixtures.claudeLauncher,systemNode:usesSystemNode}));
 ipcMain.handle('tool-notices',()=>tools.notices());
 ipcMain.handle('tool-notices-opened',()=>tools.opened());
 ipcMain.handle('tool-notice-postpone',(_e,id)=>tools.postpone(id));
 ipcMain.handle('tool-notice-ignore',(_e,id)=>tools.ignore(id));
 ipcMain.handle('tool-update-run',(_e,id)=>tools.run(id));
 /* Resultado REAL da última atualização (C1): gravado pelo worker em
    update.json; o Sobre mostra na reabertura (atualizada/recuperada/incompleta). */
 /* #196: na primeira abertura do app instalado depois da troca, `switchNote`
    avisa uma vez que o atalho antigo agora traz para cá. Lido uma vez por
    processo: o Sobre pede o resultado de novo sem gastar o aviso. */
 /** @type {boolean|null} */
 let switchNote=null;
 ipcMain.handle('update-result',()=>{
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
 ipcMain.handle('open-log',()=>{
  if(TEST_MODE)return {ok:false};
  let readable;
  try{readable=writeReadableLog({logFile,readableFile:path.join(runtime,'desk-legivel.log')});}
  catch(error){throw Error(uiMsg('err.log.readableFailed',{detail:causeArg(error)}));}
  return shell.openPath(readable);
 });
 /* #635: a confirmação mora no main. Destino conhecido abre direto; qualquer
    outro `https:` pergunta no diálogo nativo, com o domínio visível — um
    renderer comprometido não forja o "Abrir". Sem diálogo entregue, não abre.
    O `label` (texto do link) é só contexto no detalhe: o domínio mostrado vem
    da URL conferida aqui, nunca do rótulo. */
 async function confirmExternalNative(url,label=''){
  if(!dialog||typeof dialog.showMessageBox!=='function')return false;
  /* O diálogo nativo não passa pelo renderer: o texto precisa vir resolvido
     (`t` do languageHost); o `uiMsg` cru é a chave marcada para o renderer. */
  const nativeText=(key,args)=>typeof t==='function'?t(key,args):uiMsg(key,args);
  const parsed=new URL(url);
  const shownPath=`${parsed.pathname}${parsed.search}`.slice(0,200);
  const lines=[parsed.host,shownPath];
  if(label)lines.push(label);
  const target=typeof win==='function'?win():null;
  const options={type:'question',message:nativeText('link.confirm.title'),detail:lines.join('\n'),buttons:[nativeText('common.cancel'),nativeText('link.confirm.open')],defaultId:0,cancelId:0};
  const result=target?await dialog.showMessageBox(target,options):await dialog.showMessageBox(options);
  return result?.response===1;
 }
 ipcMain.handle('open-external',async(event,url)=>{
  if(openCourseNote&&url?.kind==='course-note')return openCourseNote(event,url);
  /* Fail-closed: sem `allowSender` entregue pelo main, recusa — o default
     nunca libera. */
  if(typeof allowSender!=='function'||!allowSender(event))throw Error(uiMsg('err.ipc.senderDenied',{channel:'open-external'}));
  /* Link do tutor/atividade: `{kind:'external-link', url, label}` montado no
     renderer; string crua (chamadores conhecidos) segue valendo. O rótulo
     perde controles C0/C1 e direção bidi antes do diálogo nativo: nenhum
     caractere invisível pode fingir outro destino no `detail`. */
  let target=url,label='';
  if(url&&typeof url==='object'&&url.kind==='external-link'){
   target=url.url;
   /* eslint-disable-next-line no-control-regex -- remover os controles é o objetivo */
   label=typeof url.label==='string'?url.label.replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim().slice(0,200):'';
  }
  if(typeof target!=='string'||!/^https:\/\//.test(target))throw Error(uiMsg('err.update.badLink'));
  /* TEST_MODE vem de `DESK_TEST=1` no ambiente do processo main ao lançar
     (main.cjs); o renderer não tem IPC que o ligue — `test-mode` no preload é
     só leitura. Fora de teste, o diálogo nativo sempre pergunta. */
  if(TEST_MODE||isKnownExternalUrl(target))return shell.openExternal(target);
  if(!await confirmExternalNative(target,label))return false;
  return shell.openExternal(target);
 });
 /* Checagem automática 1×/dia (Mesa + Claude Code): silenciosa, não bloqueante, cache no
    runtime. O aviso fica no cabeçalho em toda abertura enquanto houver atualização. */
 function scheduleUpdateCheck(){
  if(TEST_MODE)return;
  setTimeout(async()=>{
   try{
    const target=win();
    /* #109: sem origem válida não há "vX disponível" no cabeçalho — a
       atualização não poderia ser aplicada. Pi/Claude seguem normais. */
    if(originFacts().kind!=='unavailable'){
     const r=classifyUpdate(await updater.checkForUpdates({current:app.getVersion(),manual:false,cacheFile:updateCacheFile}));
     if((r.status==='update'||r.status==='legacy-origin')&&r.version&&target&&!target.isDestroyed()){
      target.webContents.send('update-available',{version:r.version,status:r.status});
     }
    }
    await updater.claudeLatest({cacheFile:updateCacheFile});
    const summary=await tools.notices();
    if(target&&!target.isDestroyed())target.webContents.send('tool-notices',summary);
   }catch{/* checagem em segundo plano é best-effort (offline é normal); o Sobre refaz sob demanda */}
  },5000);
 }
 return {scheduleUpdateCheck,usesSystemNode};
}
module.exports={registerUpdateHost,isKnownExternalUrl};
