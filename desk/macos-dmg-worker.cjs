// @ts-check
'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync,spawn}=require('node:child_process');
const {message:uiMsg}=require('./src/i18n.mjs');

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function run(cmd,args){
 const {ELECTRON_RUN_AS_NODE:_node,...env}=process.env;
 return execFileSync(cmd,args,{timeout:10*60*1000,stdio:'pipe',env});
}
function pidAlive(pid){try{process.kill(pid,0);return true;}catch{return false;}}
function detachVolume(execute,mount){
 try{
  try{execute('/usr/bin/hdiutil',['detach',mount]);}
  catch{execute('/usr/bin/hdiutil',['detach','-force',mount]);}
 }finally{try{fs.rmdirSync(mount);}catch{}}
}

/** Overrides de ensaio continuam valendo ao reabrir. @param {string} app @param {NodeJS.ProcessEnv} [env] @returns {string[]} @example reopenArgs(app,{LEARNING_DESK_RUNTIME:'/runtime'}) */
function reopenArgs(app,env=process.env){
 const args=[];
 for(const key of ['LEARNING_DESK_RUNTIME','LEARNING_VAULT','LEARNING_DESK_LOCALE'])if(env[key])args.push('--env',`${key}=${env[key]}`);
 return [...args,app];
}

/* O major repete `isNativeVersion` (`updater-core.cjs`) porque este helper roda
   de uma cópia só com os arquivos de `WORKER_FILES`. */
const isNative=version=>Number(version.split('.')[0])>=2;

/* A Summa 2 (Tauri) não tem `Contents/Resources/app`: a versão dela mora no
   Info.plist. */
function assertDmgApp({next,version,execute}){
 if(isNative(version)){
  const found=String(execute('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw','-o','-',path.join(next,'Contents','Info.plist')])).trim();
  if(found!==version)throw Error(uiMsg('err.update.nativeVersion',{received:JSON.stringify(found),version:JSON.stringify(version)}));
  return;
 }
 const payload=path.join(next,'Contents','Resources','app');
 const marker=JSON.parse(fs.readFileSync(path.join(payload,'release-install.json'),'utf8'));
 const pkg=JSON.parse(fs.readFileSync(path.join(payload,'package.json'),'utf8'));
 if(marker.kind!=='macos-dmg'||marker.version!==version||pkg.version!==version)throw Error(uiMsg('err.update.dmgVersion',{kind:JSON.stringify(marker.kind),markerVersion:JSON.stringify(marker.version),packageVersion:JSON.stringify(pkg.version),version:JSON.stringify(version)}));
}

/* A Summa 2 é outro app: se ela não abrir, o anterior precisa continuar à mão.
   Fica ao lado, com nome próprio, e nunca por cima de outra coisa. */
function keepAside({next,app,from}){
 for(let n=1;;n++){
  const kept=path.join(path.dirname(app),`Summa ${from} (anterior${n>1?` ${n}`:''}).app`);
  if(fs.lstatSync(kept,{throwIfNoEntry:false}))continue;
  fs.renameSync(next,kept);
  return kept;
 }
}

/* Põe a Summa 2 no lugar e a abre. Qualquer falha devolve o que havia antes. */
function installNative({app,next,dir,from,fresh,swap,execute}){
 let kept='';
 if(fresh){
  if(fs.lstatSync(app,{throwIfNoEntry:false}))throw Error(uiMsg('err.update.switchExists',{path:path.basename(app)}));
  fs.renameSync(next,app);
 }else{
  execute(swap,[app,next]);
  try{kept=keepAside({next,app,from});}
  catch(error){execute(path.join(next,'Contents','MacOS','summa-swap'),[app,next]);throw error;}
 }
 try{
  /* Antes de abrir: a 2 copia os dados na primeira abertura e o DMG não é dado. */
  try{fs.rmSync(dir,{recursive:true,force:true});}catch{/* só ocupa espaço */}
  execute('/usr/bin/open',reopenArgs(app));
 }catch(error){
  fs.renameSync(app,next);
  if(kept)fs.renameSync(kept,app);
  throw error;
 }
}

function spawnDetached({cmd,args}){
 const {ELECTRON_RUN_AS_NODE:_node,...env}=process.env;
 const child=spawn(cmd,args,{detached:true,stdio:'ignore',env});
 child.on('error',()=>{});
 child.unref();
}

/**
 * Pré-extrai a imagem, espera o app sair e troca as pastas atomicamente.
 * Com `fresh`, `app` ainda não existe (quem roda do zip ou do clone) e `reopen`
 * diz como voltar à cópia de código se a instalação falhar.
 * @param {{file:string,app:string,dir:string,pid:number,version:string,lockFile?:string,from?:string,fresh?:boolean,reopen?:{cmd:string,args:string[]}|null}} input
 * @param {{run?:Function,pidAlive?:Function,sleep?:Function,waitMs?:number,reopenSource?:Function}} [deps]
 * @returns {Promise<void>}
 * @example await applyMacosDmg({file,app,dir,pid,version})
 */
async function applyMacosDmg(input,deps={}){
 const {file,app,dir,pid,version,lockFile='',from='',fresh=false,reopen=null}=input;
 const execute=deps.run||run,alive=deps.pidAlive||pidAlive,pause=deps.sleep||sleep;
 const swap=path.join(app,'Contents','MacOS','summa-swap');
 let mount='',stage='',ready=false,opened=false;
 const cancelled=()=>fs.existsSync(path.join(dir,'cancel'));
 try{
  if(!fresh)fs.accessSync(swap,fs.constants.X_OK);
  // Uma montagem órfã não deve impedir a limpeza da pasta de download.
  mount=fs.mkdtempSync(path.join(os.tmpdir(),'summa-dmg-volume-'));
  execute('/usr/bin/hdiutil',['attach','-nobrowse','-readonly','-mountpoint',mount,file]);
  const source=path.join(mount,'Summa.app');
  if(!fs.lstatSync(source).isDirectory())throw Error(uiMsg('err.update.dmgNoApp'));
  // A troca exige o mesmo volume. Um processo morto não reserva o caminho do próximo.
  stage=fs.mkdtempSync(path.join(path.dirname(app),'.'+path.basename(app)+'.update-'));
  const next=path.join(stage,'Summa.app');
  fs.mkdirSync(next);
  execute('/usr/bin/ditto',[source,next]);
  detachVolume(execute,mount);mount='';
  execute('/usr/bin/xattr',['-dr','com.apple.quarantine',next]);
  execute('/usr/bin/codesign',['--verify','--deep',next]);
  assertDmgApp({next,version,execute});
  if(cancelled())throw Error(uiMsg('err.update.dmgCancelled'));
  fs.writeFileSync(path.join(dir,'ready'),'ready\n');ready=true;
  const deadline=Date.now()+(deps.waitMs??120000);
  while(alive(pid)){
   if(cancelled()||Date.now()>=deadline)throw Error(uiMsg('err.update.dmgStillOpen'));
   await pause(250);
  }
  if(cancelled())throw Error(uiMsg('err.update.dmgCancelled'));
  if(isNative(version)){installNative({app,next,dir,from,fresh,swap,execute});opened=true;}
  else execute(swap,[app,next]);
 }catch(error){
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'error'),String(error?.message||error));
  throw error;
 }finally{
  if(stage){try{fs.rmSync(stage,{recursive:true,force:true});}catch{}}
  if(mount){try{detachVolume(execute,mount);}catch{}}
  if(lockFile){try{fs.rmSync(lockFile,{force:true});}catch{}}
  if(opened){/* a Summa 2 já abriu */}
  else if(fresh){if(reopen&&!alive(pid))(deps.reopenSource||spawnDetached)(reopen);}
  else if((ready||!alive(pid))&&fs.existsSync(app))execute('/usr/bin/open',reopenArgs(app));
 }
}

if(require.main===module){
 const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
 applyMacosDmg(input).catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={applyMacosDmg,reopenArgs};
