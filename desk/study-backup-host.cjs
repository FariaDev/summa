// @ts-check
'use strict';
const path=require('node:path');
const backup=require('./src/study-data/backup.cjs');
const {createBackupServices}=require('./src/study-data/backup-services.cjs');
const {message: uiMsg}=require('./src/i18n.mjs');
const {confirmDestructive}=require('./src/confirm-native.mts');

function registerBackupHost({registrar,dialog,shell,t,win,runtime,deskDir,courses,courseId,persist,idle,mutate,stop,afterRestore,adopt,withRestore=run=>run(),external=()=>[],log,testMode=false}){
 const picked=new Set(),packages=new Set();
 const settings=()=>backup.readConfig(runtime());
 const services=createBackupServices({runtime,deskDir,repoRoot:path.dirname(deskDir),settingsFile:path.join(runtime(),'mesa-backup.json'),backupRoot:()=>settings().destination||'',gitRoot:()=>settings().gitRoot||'',courses,external,log});
 const folder=value=>{if(typeof value!=='string'||(!picked.has(value)&&value!==settings().destination&&value!==settings().gitRoot))throw Error(uiMsg('err.backup.pickFolder'));return value;};
 const guarded=(fn,{persistState=true}={})=>mutate('backup',async()=>{await idle(uiMsg('err.idle.operation'));if(persistState)persist();return fn();});
 const pickFolder=async()=>{const result=await dialog.showOpenDialog(win(),{title:t('backup.pickFolder'),properties:['openDirectory','createDirectory']});if(result.canceled)return null;const value=result.filePaths[0];picked.add(value);return value;};
 registrar.handle('backup-pick-folder',pickFolder);
 registrar.handle('backup-status',()=>services.status());
 registrar.handle('backup-list',()=>services.listVersions());
 registrar.handle('backup-config',(_e,patch)=>{
  if(!patch||typeof patch!=='object'||Array.isArray(patch))throw Error(uiMsg('err.backup.badConfig'));
  const clean={};for(const k of ['auto','intervalHours','idleMinutes','keep','binaries','git','gitRemote'])if(Object.hasOwn(patch,k))clean[k]=patch[k];
  if(patch.destination)clean.destination=services.guardDestination(folder(patch.destination));
  if(patch.gitRoot)clean.gitRoot=services.guardGitRoot(folder(patch.gitRoot));
  return services.configure(clean);
 });
 registrar.handle('backup-run',(_e,payload)=>guarded(()=>services.run({reason:'manual',label:String(payload?.label||'').slice(0,160)})));
 registrar.handle('backup-verify',(_e,payload)=>services.verify(payload?.snapshotId));
 registrar.handle('backup-restore-preview',(_e,payload)=>guarded(async()=>{const plan=await services.previewRestore(payload?.snapshotId);return {...plan,configAvailable:services.externalPlan(plan).some(item=>item.ref==='mesa-config.json'&&item.authorized)};}));
 registrar.handle('backup-restore-cancel',(_e,payload)=>services.cancelRestore(payload?.planId));
 /* #634: a confirmação mora no main (diálogo nativo com o resumo do plano);
    sem o "sim", nada é aplicado e a recusa volta como resultado. */
 /* Revisão da #735: um diálogo de restauração por vez — a segunda chamada
    enquanto um está aberto volta como recusa, sem abrir outro. */
 let restoreConfirming=false;
 registrar.handle('backup-restore-apply',async(_e,payload)=>{
  if(restoreConfirming)return {cancelled:true,applied:false};
  restoreConfirming=true;
  try{
   const plan=backup.readPlan(runtime(),payload?.planId);
   const confirmed=await confirmDestructive({dialog,win,testMode},{kind:'warning',title:t('backup.restoreNative.title'),detail:t('backup.restoreNative.detail',{date:String(plan.snapshotCreated||'').slice(0,10),snapshot:plan.snapshotId,replaced:Array.isArray(plan.replaced)?plan.replaced.length:0,created:Array.isArray(plan.created)?plan.created.length:0})+'\n'+t('backup.restoreNative.preRestore'),confirm:t('backup.restoreNative.confirm'),cancel:t('common.cancel')});
   if(!confirmed)return {cancelled:true,applied:false};
   return guarded(()=>withRestore(async()=>{
    stop();
    const materials=['keep','remap','auto'].includes(payload?.materials)?payload.materials:(payload?.remapMaterials===true?'remap':'auto');
    const result={...await services.applyRestore(payload?.planId,{materials}),restoreConfig:payload?.restoreConfig===true};
    const data=await afterRestore(result);
    return {...result,data};
   }));
  }finally{restoreConfirming=false;}
 });
 registrar.handle('backup-active-course',()=>services.courseFor(courseId())||{id:courseId(),name:t('free.tab'),path:''});
 registrar.handle('backup-git-push',()=>guarded(()=>services.gitPush()));
 registrar.handle('share-pick-file',async()=>{const result=await dialog.showOpenDialog(win(),{filters:[{name:t('backup.fileFilter'),extensions:['mesa-materia']}],properties:['openFile']});if(result.canceled)return null;packages.add(result.filePaths[0]);return result.filePaths[0];});
 registrar.handle('share-export-course',(_e,payload)=>guarded(()=>{
  if(!services.courseFor(courseId()))throw Error(uiMsg('err.backup.openToShare'));
  return services.exportCourse({directory:folder(payload?.directory),courseId:courseId(),conversations:payload?.conversations===true});
 }));
 const importArgs=payload=>{if(!packages.has(payload?.file))throw Error(uiMsg('err.backup.pickPackage'));return {file:payload.file,directory:folder(payload?.directory),name:String(payload?.name||'').slice(0,160)};};
 registrar.handle('share-import-preview',(_e,payload)=>services.previewImport(importArgs(payload)));
 registrar.handle('share-import-course',(_e,payload)=>guarded(async()=>{const result=services.importCourse(importArgs(payload));return {...result,data:await adopt(result)};}));
 registrar.handle('backup-open-folder',(_e,value)=>shell.openPath(folder(value)));
 return {services,auto:()=>{
  const due=services.autoDue();
  return due.due?guarded(()=>services.auto(),{persistState:false}):Promise.resolve({ran:false,why:due.why});
 }};
}
module.exports={registerBackupHost};
