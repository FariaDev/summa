// @ts-check
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {spawn}=require('node:child_process');
const signature=require('./updater-signature.cjs');
const {defaultFetchBuffer}=require('./updater-check.cjs');
const {downloadReleaseFile,fetchReleaseFile,readStagedRelease}=require('./update-download.cjs');
const {message:uiMsg}=require('./src/i18n.mjs');
const {causeArg}=require('./src/error-detail.mjs');

/**
 * Reconhece o payload montado, não um clone aberto a partir do AppImage.
 * @param {{platform?:string,env?:NodeJS.ProcessEnv,deskDir:string}} input
 * @returns {boolean}
 * @example isLinuxAppImage({platform:'linux',env:{APPIMAGE:'/apps/Summa.AppImage',APPDIR:'/tmp/mount'},deskDir:'/tmp/mount/resources/app'})
 */
function isLinuxAppImage({platform=process.platform,env=process.env,deskDir}){
 if(platform!=='linux'||!env.APPIMAGE||!env.APPDIR||!path.isAbsolute(env.APPIMAGE)||!path.isAbsolute(env.APPDIR))return false;
 const relative=path.relative(env.APPDIR,deskDir);
 return !!relative&&!relative.startsWith('..')&&!path.isAbsolute(relative);
}

/**
 * Remove parciais de releases interrompidas sem seguir links nem impedir a abertura.
 * @param {string} dir pasta do AppImage instalado
 * @param {{backups?:boolean,appImage?:string}} [options] remove backup do arquivo instalado apenas fora de uma troca em voo
 * @returns {void}
 * @example cleanupAppImagePartials('/home/ana/Applications')
 */
function cleanupAppImagePartials(dir,{backups=false,appImage=''}={}){
 let names;
 try{names=fs.readdirSync(dir);}catch{return;}
 for(const name of names){
  const version=name.match(/\d+\.\d+\.\d+/)?.[0];
  try{
   if((version&&name===`.${signature.appImageAssetName(version)}.part`)||(backups&&appImage&&name===`.${path.basename(appImage)}.old`))fs.rmSync(path.join(dir,name),{force:true});
  }catch{}
 }
}

/**
 * Baixa e autentica no mesmo sistema de arquivos do AppImage instalado.
 * @param {{version:string,publicKey:string,dir:string,fetchBuffer?:Function,fetchAppImage?:(url:string,signal?:AbortSignal)=>Promise<Response>} & import('./update-download.cjs').ReleaseDownloadOptions} input
 * @returns {Promise<{file:string,manifest:object,verify:()=>Promise<void>}>}
 * @example await prepareAppImageUpdate({version:'1.4.1',publicKey,dir:'/home/ana/Applications'})
 */
async function prepareAppImageUpdate({version,publicKey,dir,fetchBuffer=defaultFetchBuffer,fetchAppImage=fetchReleaseFile,signal,onProgress,onVerify}){
 cleanupAppImagePartials(dir);
 const {manifest,urls}=await signature.loadSignedRelease({version,publicKey,fetchBuffer:(url,opts)=>fetchBuffer(url,{...opts,signal}),needZip:false});
 signal?.throwIfAborted();
 const declared=signature.assertAppImageDeclared(manifest);
 const file=path.join(dir,`.${signature.appImageAssetName(manifest.version)}.part`);
 try{
  fs.accessSync(dir,fs.constants.W_OK|fs.constants.X_OK);
  // Criação exclusiva não segue links deixados por outro processo na pasta compartilhada.
  fs.closeSync(fs.openSync(file,'wx',0o600));
 }catch(error){throw Error(uiMsg('err.update.appImageNotWritable',{error:causeArg(error)}));}
 try{
  onProgress?.({received:0,declared:declared.appImageBytes});
  const response=await fetchAppImage(urls.appImage,signal);
  if(!response.ok||!response.body)throw Error(`HTTP ${response.status}`);
  const received=await downloadReleaseFile({response,partial:file,maxBytes:declared.appImageBytes,signal,onProgress});
  await onVerify?.();
  signature.assertAppImageMatches(received,declared);
  fs.chmodSync(file,0o755);
  return {file,manifest,verify:async()=>{signature.assertAppImageMatches(await readStagedRelease(file,declared.appImageBytes),declared);}};
 }catch(error){
  fs.rmSync(file,{force:true});
  throw Error(uiMsg('err.update.appImageDownload',{version:manifest.version,error:causeArg(error)}),{cause:error});
 }
}

/**
 * Troca atômica preservando o caminho usado pelos atalhos.
 * @param {{file:string,appImage:string,linkFn?:typeof fs.linkSync}} input
 * @returns {string} caminho recuperável da imagem anterior
 * @example swapAppImage({file:'/apps/.Summa.part',appImage:'/apps/Summa.AppImage'})
 */
function swapAppImage({file,appImage,linkFn=fs.linkSync}){
 const backup=path.join(path.dirname(appImage),`.${path.basename(appImage)}.old`);
 let linked=false;
 try{
  try{linkFn(appImage,backup);}catch{fs.copyFileSync(appImage,backup,fs.constants.COPYFILE_EXCL);}
  linked=true;
  fs.renameSync(file,appImage);
  return backup;
 }catch(error){
  if(linked)fs.rmSync(backup,{force:true});
  fs.rmSync(file,{force:true});
  throw Error(uiMsg('err.update.appImageNotWritable',{error:causeArg(error)}));
 }
}

/**
 * O AppImage está em modo extraído (sistema sem FUSE)? O runtime do AppImage não
 * repassa `--appimage-extract-and-run`; quem passou pelo argumento só aparece no
 * nome da pasta extraída.
 * @param {{env?:NodeJS.ProcessEnv,argv?:string[]}} [input]
 * @returns {boolean}
 * @example extractsAndRuns({env:{APPDIR:'/tmp/appimage_extracted_1f'},argv:[]}) // true
 */
function extractsAndRuns({env=process.env,argv=process.argv}={}){
 return !!env.APPIMAGE_EXTRACT_AND_RUN||argv.includes('--appimage-extract-and-run')||path.basename(String(env.APPDIR||'')).startsWith('appimage_extracted_');
}

/**
 * Ambiente para abrir outro AppImage: sem a montagem atual nem o modo Node.
 * @param {{env?:NodeJS.ProcessEnv,argv?:string[]}} [input]
 * @returns {NodeJS.ProcessEnv}
 * @example appImageEnv({env:{APPIMAGE:'/apps/Summa.AppImage',HOME:'/home/ana'},argv:[]}) // {HOME:'/home/ana'}
 */
function appImageEnv({env=process.env,argv=process.argv}={}){
 const cleanEnv=Object.fromEntries(Object.entries(env).filter(([key])=>!key.startsWith('APPIMAGE')&&!key.startsWith('OWD')&&!['ELECTRON_RUN_AS_NODE','APPDIR','ARGV0','LD_LIBRARY_PATH','LD_PRELOAD','GIO_EXTRA_MODULES','GSETTINGS_SCHEMA_DIR','UNION_PRELOAD'].includes(key)));
 if(extractsAndRuns({env,argv}))cleanEnv.APPIMAGE_EXTRACT_AND_RUN='1';
 return cleanEnv;
}

/**
 * Reabre o arquivo novo sem variáveis da montagem antiga nem modo Node.
 * @param {{appImage:string,env?:NodeJS.ProcessEnv,argv?:string[],spawnFn?:typeof spawn,killFn?:typeof process.kill,timeoutMs?:number,pollMs?:number}} input
 * @returns {Promise<void>}
 * @example await relaunchAppImage({appImage:'/apps/Summa.AppImage'})
 */
function relaunchAppImage({appImage,env=process.env,argv=process.argv,spawnFn=spawn,killFn=process.kill,timeoutMs=60000,pollMs=100}){
 const cleanEnv=appImageEnv({env,argv});
 const readyFile=path.join(path.dirname(appImage),`.summa-${randomUUID()}.ready`);
 cleanEnv.SUMMA_APPIMAGE_READY_FILE=readyFile;
 return new Promise((resolve,reject)=>{
  const child=spawnFn(appImage,[],{detached:true,stdio:'ignore',env:cleanEnv,cwd:path.dirname(appImage)});
  const deadline=Date.now()+timeoutMs;
  let timer;
  const finish=(error)=>{
   clearTimeout(timer);
   child.off('error',onError);child.off('exit',onExit);
   fs.rmSync(readyFile,{force:true});
   if(error)reject(error);else{child.unref();resolve();}
  };
  const onError=error=>finish(Error(uiMsg('err.update.appImageStart',{error:causeArg(error)})));
  const onExit=code=>onError(Error(`exit ${code}`));
  const tick=()=>{
   if(child.exitCode!=null)return onExit(child.exitCode);
   if(fs.existsSync(readyFile))return finish();
   if(Date.now()>=deadline){
    try{if(!child.pid)throw Error('no pid');killFn(-child.pid,'SIGKILL');}catch{child.kill('SIGKILL');}
    return;
   }
   timer=setTimeout(tick,pollMs);
  };
  child.once('error',onError);child.once('exit',onExit);
  timer=setTimeout(tick,pollMs);
 });
}

/**
 * Confirma a janela carregada apenas para o processo dono da instância.
 * @param {{app:{hasSingleInstanceLock:()=>boolean},env?:NodeJS.ProcessEnv}} input
 * @returns {void}
 * @example signalAppImageReady({app})
 */
function signalAppImageReady({app,env=process.env}){
 const file=env.SUMMA_APPIMAGE_READY_FILE;
 if(!file||!app.hasSingleInstanceLock())return;
 fs.writeFileSync(file,'ready',{flag:'wx',mode:0o600});
 delete env.SUMMA_APPIMAGE_READY_FILE;
}

module.exports={isLinuxAppImage,extractsAndRuns,appImageEnv,cleanupAppImagePartials,prepareAppImageUpdate,swapAppImage,relaunchAppImage,signalAppImageReady};
