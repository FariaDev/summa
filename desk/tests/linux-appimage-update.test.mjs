import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {makeSignedRelease} from './fake-update-release.mjs';
import {fakeAppImageDownload,fakeAppImageProcess,fakeAppImageHost,fakeUnsupportedAppImageLink} from './fake-appimage.mjs';
import {fakeIpcMain, fakeShell, fakeDialogConfirming} from './fake-electron-shell.mjs';
import {tempDir} from './temp-dir.mjs';
import {fakeReleaseDownload} from './fake-release-download.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {parseMessage} from '../src/i18n.mjs';
import {ptT} from './pt-text.mjs';

const require=createRequire(import.meta.url);
const image=require('../linux-appimage-update.cjs');
const pending=require('../windows-installer-update.cjs');
const updater=require('../updater.cjs');
const {registerUpdateHost}=require('../update-host.cjs');
const {ensureLinuxDesktopEntry}=require('../linux-desktop.cjs');
const {seedRuntimePath}=require('../config.cjs');
const env={APPIMAGE:'/apps/Summa.AppImage',APPDIR:'/tmp/mount'};
const deskDir='/tmp/mount/resources/app';
const bytes=Buffer.from('AppImage assinado');

test('download em blocos é medido pelo manifesto; cancelar ou perder a rede limpa parcial e lock',async()=>{
 for(const cancel of [true,false]){
  const dir=tempDir('summa-image-download-'),runtime=tempDir('summa-image-runtime-');
  const appImage=path.join(dir,'Summa.AppImage');
  fs.writeFileSync(appImage,'original');
  const release=makeSignedRelease({version:'1.3.4',appImage:bytes}),stream=fakeReleaseDownload();
  const ipcMain=fakeIpcMain(),fake=fakeAppImageHost(image),events=[];
  const appImageUpdate={...fake.appImageUpdate,prepareAppImageUpdate:options=>image.prepareAppImageUpdate({
   ...options,publicKey:release.publicKey,fetchBuffer:release.fetchBuffer,fetchAppImage:stream.fetchFile,
  })};
  const win=()=>({isDestroyed:()=>false,webContents:{send:(channel,snapshot)=>events.push({channel,...snapshot})}});
  updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:release.version}});
  registerUpdateHost({dialog: fakeDialogConfirming(),...fake,appImageUpdate,win,registrar: ipcMain,shell:fakeShell(),runtime,deskDir,logFile:path.join(runtime,'desk.log'),testMode:false,platform:'linux',env:{...env,APPIMAGE:appImage}});
  const applying=ipcMain.invoke('update-apply');
  const outcome=applying.catch(error=>error);
  for(let attempt=0;attempt<50&&!events.some(e=>e.declared===bytes.length);attempt++)await delay(10);
  assert.equal(ipcMain.invoke('update-progress-state').declared,bytes.length);
  assert.deepEqual(await ipcMain.invoke('update-restart'),{ok:false});
  stream.chunk(bytes.subarray(0,4));
  await delay(260);
  stream.chunk(bytes.subarray(4,8));
  stream.chunk(bytes.subarray(8,9));
  for(let attempt=0;attempt<50&&!events.some(e=>e.received===8);attempt++)await delay(10);
  assert.equal(ipcMain.invoke('update-progress-state').received,8);
  assert.equal(events.some(e=>e.channel==='update-progress'&&e.received===9),false);
  if(cancel){
   assert.equal(await ipcMain.invoke('update-cancel'),true);
   assert.deepEqual(await outcome,{ok:false,cancelled:true});
   assert.equal(stream.cancelled,true);
   assert.equal(ipcMain.invoke('update-progress-state').status,'available');
  }else{
   stream.fail();
   assert.match((await outcome).message,/connection reset/);
   const failure=ipcMain.invoke('update-progress-state');
   assert.equal(failure.status,'failed');
   assert.equal(parseMessage(failure.reason).key,'update.failureConnection');
   assert.equal(failure.received,9);
   assert.ok(fake.calls.some(call=>call.category==='update'&&call.line.includes('connection reset')));
   assert.deepEqual(await ipcMain.invoke('update-restart'),{ok:false});
  }
  assert.deepEqual(fs.readdirSync(dir),['Summa.AppImage']);
  assert.equal(fs.readFileSync(appImage,'utf8'),'original');
  assert.equal(fs.existsSync(path.join(runtime,'update.lock')),false);
 }
});

test('assinatura recusada publica motivo curto e conserva o diagnóstico no log',async()=>{
 const runtime=tempDir('summa-signature-runtime-'),ipcMain=fakeIpcMain();
 const release=makeSignedRelease({version:'1.3.4',appImage:bytes,signatureBytes:Buffer.from('YWJjZA==')});
 const fake=fakeAppImageHost(image);
 fake.appImageUpdate.prepareAppImageUpdate=options=>image.prepareAppImageUpdate({
  ...options,publicKey:release.publicKey,fetchBuffer:release.fetchBuffer,
 });
 updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:release.version}});
 registerUpdateHost({dialog: fakeDialogConfirming(),...fake,registrar: ipcMain,shell:fakeShell(),runtime,deskDir,testMode:false,platform:'linux',env});
 await assert.rejects(ipcMain.invoke('update-apply'),/assinatura.*chave pública/);
 assert.equal(parseMessage(ipcMain.invoke('update-progress-state').reason).key,'update.failureSignature');
 assert.ok(fake.calls.some(call=>call.category==='update'&&call.line.includes('chave pública')));
 assert.deepEqual(await ipcMain.invoke('update-restart'),{ok:false});
});

test('reiniciar recusa AppImage trocado depois de pronto, mesmo com o mesmo tamanho',async()=>{
 const dir=tempDir('summa-image-tamper-'),runtime=tempDir('summa-image-runtime-');
 const appImage=path.join(dir,'Summa.AppImage'),ipcMain=fakeIpcMain();
 fs.writeFileSync(appImage,'original');
 const release=makeSignedRelease({version:'1.3.4',appImage:bytes});
 const fake=fakeAppImageHost(image);
 fake.appImageUpdate.prepareAppImageUpdate=options=>image.prepareAppImageUpdate({
  ...options,publicKey:release.publicKey,fetchBuffer:release.fetchBuffer,fetchAppImage:fakeAppImageDownload(bytes),
 });
 updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:release.version}});
 registerUpdateHost({dialog: fakeDialogConfirming(),...fake,registrar: ipcMain,shell:fakeShell(),runtime,deskDir,testMode:false,platform:'linux',env:{...env,APPIMAGE:appImage}});
 assert.equal((await ipcMain.invoke('update-apply')).ready,true);
 fs.writeFileSync(path.join(dir,`.${path.basename(release.urls.appImage)}.part`),Buffer.alloc(bytes.length,88));
 await assert.rejects(ipcMain.invoke('update-restart'),/SHA-256/);
 assert.equal(ipcMain.invoke('update-progress-state').status,'failed');
 assert.deepEqual(fs.readdirSync(dir),['Summa.AppImage']);
 assert.equal(fs.readFileSync(appImage,'utf8'),'original');
 assert.equal(fs.existsSync(path.join(runtime,'update.lock')),false);
 assert.equal(fake.calls.some(call=>['swap','relaunch','quit'].includes(call)),false);
});

test('sair durante a reconferência do AppImage descarta o pacote e libera o lock sem aplicar',async()=>{
 const dir=tempDir('summa-image-quit-'),runtime=tempDir('summa-image-runtime-');
 const appImage=path.join(dir,'Summa.AppImage'),file=path.join(dir,'.new.part');
 fs.writeFileSync(appImage,'original');fs.writeFileSync(file,bytes);
 const fake=fakeAppImageHost(image),ipcMain=fakeIpcMain();
 const verification=Promise.withResolvers();
 let willQuit;
 fake.app.on=(name,listener)=>{if(name==='will-quit')willQuit=listener;};
 fake.appImageUpdate.prepareAppImageUpdate=async()=>({file,verify:()=>verification.promise});
 updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:'1.3.4'}});
 registerUpdateHost({dialog: fakeDialogConfirming(),...fake,registrar: ipcMain,shell:fakeShell(),runtime,deskDir,testMode:false,platform:'linux',env:{...env,APPIMAGE:appImage}});
 await ipcMain.invoke('update-apply');
 const restarting=ipcMain.invoke('update-restart');
 const lockFile=path.join(runtime,'update.lock');
 /* A confirmação nativa (#634) vem antes do lock: espera o diálogo fake responder. */
 for(let attempt=0;attempt<50&&!fs.existsSync(lockFile);attempt++)await delay(10);
 assert.equal(fs.existsSync(lockFile),true);
 let prevented=false;
 willQuit({preventDefault:()=>{prevented=true;}});
 assert.equal(prevented,true,'sair antes da limpeza deixaria o lock no disco');
 assert.equal(fake.calls.includes('quit'),false);
 verification.resolve();
 assert.deepEqual(await restarting,{ok:false});
 assert.equal(fs.existsSync(lockFile),false);
 assert.deepEqual(fs.readdirSync(dir),['Summa.AppImage']);
 assert.equal(fs.readFileSync(appImage,'utf8'),'original');
 assert.equal(fake.calls.some(call=>['swap','relaunch'].includes(call)),false);
 assert.equal(fake.calls.includes('quit'),true);
});

test('AppImage que sai antes de pronto rejeita e restaura bytes originais sem fechar a Mesa',async()=>{
 const dir=tempDir('summa-rollback-'),runtime=tempDir('summa-rollback-runtime-');
 const appImage=path.join(dir,'Summa.AppImage'),file=path.join(dir,'.new.part');
 fs.writeFileSync(appImage,'original');fs.writeFileSync(file,'nova quebrada');
 const fake=fakeAppImageHost(image),ipcMain=fakeIpcMain();
 const process=fakeAppImageProcess({exitImmediately:true});
 fake.appImageUpdate={...image,prepareAppImageUpdate:async()=>({file,verify:async()=>{}}),
  relaunchAppImage:opts=>image.relaunchAppImage({...opts,spawnFn:process.spawnFn})};
 updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:'1.3.4'}});
 registerUpdateHost({dialog: fakeDialogConfirming(),...fake,registrar: ipcMain,shell:fakeShell(),runtime,deskDir,logFile:path.join(runtime,'desk.log'),testMode:false,platform:'linux',env:{...env,APPIMAGE:appImage}});
 await ipcMain.invoke('update-apply');
 await assert.rejects(ipcMain.invoke('update-restart'),/appImageStart/);
 assert.equal(fs.readFileSync(appImage,'utf8'),'original');
 assert.equal(fake.calls.includes('lock'),true);
 assert.equal(fake.calls.includes('quit'),false);
 assert.equal(updater.readCache(path.join(runtime,'update.json')).installerPending,undefined);
 assert.equal(fs.existsSync(path.join(runtime,'update.lock')),false);
});

test('detecção exige Linux, arquivo absoluto e payload dentro da montagem',()=>{
 assert.equal(image.isLinuxAppImage({platform:'linux',env,deskDir}),true);
 for(const facts of [{platform:'win32',env,deskDir},{platform:'linux',env:{},deskDir},{platform:'linux',env,deskDir:'/tmp/mount-other/app'},{platform:'linux',env,deskDir:'/src/desk'}])assert.equal(image.isLinuxAppImage(facts),false);
 assert.equal(seedRuntimePath(deskDir),'','runtime usa a pasta de dados, não a montagem');
});

test('sem sinal de pronto mata processo no prazo e remove arquivo de handshake',async()=>{
 for(const groupKillFails of [false,true]){
  const dir=tempDir('summa-ready-timeout-'),fake=fakeAppImageProcess({ready:false,groupKillFails});
  await assert.rejects(image.relaunchAppImage({appImage:path.join(dir,'Summa.AppImage'),spawnFn:fake.spawnFn,killFn:fake.killFn,timeoutMs:20,pollMs:5}),/appImageStart/);
  assert.deepEqual(fake.calls[1],{pid:-12345,signal:'SIGKILL'});
  assert.equal(fake.calls.includes('kill'),groupKillFails);
  assert.deepEqual(fs.readdirSync(dir),[]);
 }
});

test('falha ao restaurar backup registra erro sem pular lock e limpeza nem mascarar erro original',async()=>{
 const runtime=tempDir('summa-restore-failure-'),fake=fakeAppImageHost(image,{restoreFail:true}),ipcMain=fakeIpcMain();
 updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:'1.3.4'}});
 registerUpdateHost({dialog: fakeDialogConfirming(),...fake,registrar: ipcMain,shell:fakeShell(),runtime,deskDir,logFile:path.join(runtime,'desk.log'),testMode:false,platform:'linux',env});
 await ipcMain.invoke('update-apply');
 await assert.rejects(ipcMain.invoke('update-restart'),{message:'original startup error'});
 assert.ok(fake.calls.some(call=>call.category==='update'&&call.line.includes('rollback AppImage:')));
 assert.equal(fake.calls.includes('lock'),true);
 assert.equal(fake.calls.includes('quit'),false);
 assert.equal(updater.readCache(path.join(runtime,'update.json')).installerPending,undefined);
 assert.equal(fs.existsSync(path.join(runtime,'update.lock')),false);
});

test('rollback substitui sucesso prematuro da nova instância por resultado de falha',async()=>{
 const runtime=tempDir('summa-premature-applied-'),cacheFile=path.join(runtime,'update.json');
 const fake=fakeAppImageHost(image,{restoreFail:true,settledCacheFile:cacheFile}),ipcMain=fakeIpcMain();
 updater.writeCache(cacheFile,{release:{at:Date.now(),version:'1.3.4'}});
 registerUpdateHost({dialog: fakeDialogConfirming(),...fake,registrar: ipcMain,shell:fakeShell(),runtime,deskDir,logFile:path.join(runtime,'desk.log'),testMode:false,platform:'linux',env});
 await ipcMain.invoke('update-apply');
 await assert.rejects(ipcMain.invoke('update-restart'),/original startup error/);
 const cache=updater.readCache(cacheFile);
 assert.equal(cache.installerPending,undefined);
 assert.equal(cache.lastResult.status,'failed');
 assert.equal(cache.lastResult.mode,'appimage');
 assert.equal(cache.lastResult.version,'1.3.4');
 assert.match(cache.lastResult.reason,/appImageFailed/);
 assert.ok(cache.lastResult.at>0);
});

test('sinal de pronto exige lock; limpeza de backup fica suspensa durante atualização',()=>{
 const dir=tempDir('summa-ready-signal-'),file=path.join(dir,'handshake');
 const readyEnv={SUMMA_APPIMAGE_READY_FILE:file};
 image.signalAppImageReady({app:{hasSingleInstanceLock:()=>false},env:readyEnv});
 assert.equal(fs.existsSync(file),false);
 image.signalAppImageReady({app:{hasSingleInstanceLock:()=>true},env:readyEnv});
 assert.equal(fs.readFileSync(file,'utf8'),'ready');
 assert.equal(readyEnv.SUMMA_APPIMAGE_READY_FILE,undefined);
 assert.doesNotThrow(()=>image.signalAppImageReady({app:{hasSingleInstanceLock:()=>true},env:{}}));
 const backup=path.join(dir,'.Summa.AppImage.old');
 fs.writeFileSync(backup,'original');
 image.cleanupAppImagePartials(dir);
 assert.equal(fs.readFileSync(backup,'utf8'),'original');
 image.cleanupAppImagePartials(dir,{backups:true,appImage:path.join(dir,'Summa.AppImage')});
 assert.equal(fs.existsSync(backup),false);
 assert.equal(fs.readFileSync(file,'utf8'),'ready');
});

test('download conferido ganha modo executável e troca mantém nome do atalho',async()=>{
 const dir=tempDir('summa-image-'),release=makeSignedRelease({appImage:bytes});
 const {file}=await image.prepareAppImageUpdate({version:release.version,publicKey:release.publicKey,dir,fetchBuffer:release.fetchBuffer,fetchAppImage:fakeAppImageDownload(bytes)});
 if(process.platform!=='win32')assert.equal(fs.statSync(file).mode&0o777,0o755);
 const appImage=path.join(dir,'Summa.AppImage');
 fs.writeFileSync(appImage,'antiga');
 const backup=image.swapAppImage({file,appImage});
 assert.deepEqual(fs.readFileSync(appImage),bytes);
 assert.equal(fs.readFileSync(backup,'utf8'),'antiga');
 fs.rmSync(backup);
 assert.deepEqual(fs.readdirSync(dir),['Summa.AppImage']);
});

test('swap copia backup quando o disco não suporta hard links',()=>{
 for(const brokenSwap of [false,true]){
  const dir=tempDir('summa-copy-backup-'),appImage=path.join(dir,'Summa.AppImage'),file=path.join(dir,'.new.part');
  fs.writeFileSync(appImage,'original',{mode:0o755});
  if(!brokenSwap)fs.writeFileSync(file,'nova');
  if(brokenSwap){
   assert.throws(()=>image.swapAppImage({file,appImage,linkFn:fakeUnsupportedAppImageLink}),/appImageNotWritable/);
   assert.equal(fs.readFileSync(appImage,'utf8'),'original');
   assert.deepEqual(fs.readdirSync(dir),['Summa.AppImage']);
   continue;
  }
  const backup=image.swapAppImage({file,appImage,linkFn:fakeUnsupportedAppImageLink});
  assert.equal(fs.readFileSync(appImage,'utf8'),'nova');
  assert.equal(fs.readFileSync(backup,'utf8'),'original');
  if(process.platform!=='win32')assert.equal(fs.statSync(backup).mode&0o777,0o755);
 }
});

test('backup de AppImage renomeado é limpo exatamente só na abertura e preservado em nova tentativa',()=>{
 const dir=tempDir('summa-renamed-backup-'),appImage=path.join(dir,'MySumma.AppImage');
 const backup=path.join(dir,'.MySumma.AppImage.old'),other=path.join(dir,'.Other.AppImage.old'),file=path.join(dir,'.new.part');
 fs.writeFileSync(appImage,'original');fs.writeFileSync(backup,'obsoleto');fs.writeFileSync(other,'preservado');
 image.cleanupAppImagePartials(dir,{backups:true,appImage});
 assert.equal(fs.existsSync(backup),false);
 assert.equal(fs.readFileSync(other,'utf8'),'preservado');
 for(const linkFn of [undefined,fakeUnsupportedAppImageLink]){
  fs.writeFileSync(backup,'obsoleto');fs.writeFileSync(file,'nova');
  const previous=fs.readFileSync(appImage,'utf8');
  assert.throws(()=>image.swapAppImage({file,appImage,linkFn}),/appImageNotWritable/);
  assert.equal(fs.readFileSync(backup,'utf8'),'obsoleto');
  assert.equal(fs.readFileSync(appImage,'utf8'),previous);
  assert.equal(fs.existsSync(file),false);
  image.cleanupAppImagePartials(dir,{backups:true,appImage});
  fs.writeFileSync(file,'nova');
  assert.equal(image.swapAppImage({file,appImage,linkFn}),backup);
  assert.equal(fs.readFileSync(backup,'utf8'),previous);
  assert.equal(fs.readFileSync(appImage,'utf8'),'nova');
 }
 assert.equal(fs.readFileSync(other,'utf8'),'preservado');
});

test('download substitui parcial antigo ou symlink sem alterar seu destino',async()=>{
 const release=makeSignedRelease({appImage:bytes});
 for(const symlink of [false,true]){
  const dir=tempDir('summa-stale-'),file=path.join(dir,`.Summa-${release.version}-x86_64.AppImage.part`),target=path.join(dir,'preservado');
  fs.writeFileSync(target,'antiga');
  if(symlink)fs.symlinkSync(target,file);
  else fs.writeFileSync(file,'download interrompido');
  const prepared=await image.prepareAppImageUpdate({version:release.version,publicKey:release.publicKey,dir,fetchBuffer:release.fetchBuffer,fetchAppImage:fakeAppImageDownload(bytes)});
  assert.equal(prepared.file,file);
  assert.deepEqual(fs.readFileSync(file),bytes);
  assert.equal(fs.lstatSync(file).isSymbolicLink(),false);
  assert.equal(fs.readFileSync(target,'utf8'),'antiga');
 }
});

test('hash, tamanho, HTTP e corpo vazio recusados não alteram a antiga nem deixam .part',async()=>{
 const release=makeSignedRelease({appImage:bytes});
 for(const [download,status] of [[Buffer.alloc(bytes.length),200],[Buffer.concat([bytes,bytes]),200],[Buffer.alloc(0),200],[bytes,503]]){
  const dir=tempDir('summa-image-error-');
  fs.writeFileSync(path.join(dir,'Summa.AppImage'),'antiga');
  await assert.rejects(image.prepareAppImageUpdate({version:release.version,publicKey:release.publicKey,dir,fetchBuffer:release.fetchBuffer,fetchAppImage:fakeAppImageDownload(download,status)}));
  assert.deepEqual(fs.readdirSync(dir),['Summa.AppImage']);
  assert.equal(fs.readFileSync(path.join(dir,'Summa.AppImage'),'utf8'),'antiga');
 }
});

test('preparação limpa parciais de outras versões e preserva nomes não exatos',async()=>{
 const dir=tempDir('summa-stale-versions-'),release=makeSignedRelease({appImage:bytes});
 const preserved=['Summa.AppImage','Summa-1.3.3-x86_64.AppImage','.Summa-notes.txt','.Other-1.4.1-x86_64.AppImage.part','Summa-1.4.1-x86_64.AppImage.part','.Summa-1.4.1-x86_64.AppImage.part.bak','.Summa-1.4.1-arm64.AppImage.part','.Summa-1.4-x86_64.AppImage.part','.Summa-1.4.1-beta-x86_64.AppImage.part'];
 for(const name of preserved)fs.writeFileSync(path.join(dir,name),'preservado');
 for(const version of ['0.0.1','12.34.56'])fs.writeFileSync(path.join(dir,`.Summa-${version}-x86_64.AppImage.part`),'interrompido');
 const {file}=await image.prepareAppImageUpdate({version:release.version,publicKey:release.publicKey,dir,fetchBuffer:release.fetchBuffer,fetchAppImage:fakeAppImageDownload(bytes)});
 assert.deepEqual(fs.readdirSync(dir).sort(),[...preserved,path.basename(file)].sort());
 for(const name of preserved)assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'preservado');
});

test('abertura AppImage limpa parcial só com lock, sem pedido pendente; outras instalações preservam',()=>{
 for(const [platform,hasLock,readyFile] of [['linux',true,''],['linux',false,''],['darwin',true,''],['linux',true,'/handshake']]){
  const dir=tempDir('summa-startup-partial-'),runtime=tempDir('summa-startup-runtime-'),stale=path.join(dir,'.Summa-1.4.1-x86_64.AppImage.part');
  const backup=path.join(dir,'.MySumma.AppImage.old');
  fs.writeFileSync(backup,'backup');
  const preserved=['MySumma.AppImage','.Summa-notes.txt','.Other.AppImage.part','.Other.AppImage.old'];
  fs.writeFileSync(stale,'interrompido');
  for(const name of preserved)fs.writeFileSync(path.join(dir,name),'preservado');
  const fake=fakeAppImageHost(image,{hasLock});
  registerUpdateHost({dialog: fakeDialogConfirming(),...fake,appImageUpdate:image,registrar:fakeIpcMain(),shell:fakeShell(),runtime,deskDir,logFile:path.join(runtime,'desk.log'),testMode:false,platform,env:{...env,APPIMAGE:path.join(dir,'MySumma.AppImage'),SUMMA_APPIMAGE_READY_FILE:readyFile}});
  assert.equal(fs.existsSync(stale),platform!=='linux'||!hasLock);
  assert.equal(fs.existsSync(backup),platform!=='linux'||!hasLock||!!readyFile);
  for(const name of preserved)assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'preservado');
 }
});

test('limpeza tolera pasta ausente e entrada não removível, sem seguir symlink',()=>{
 const dir=tempDir('summa-sweep-errors-'),target=path.join(dir,'preservado'),blocked=path.join(dir,'.Summa-1.2.3-x86_64.AppImage.part');
 fs.writeFileSync(target,'preservado');
 fs.mkdirSync(blocked);
 fs.symlinkSync(target,path.join(dir,'.Summa-1.2.4-x86_64.AppImage.part'));
 assert.doesNotThrow(()=>image.cleanupAppImagePartials(path.join(dir,'ausente')));
 assert.doesNotThrow(()=>image.cleanupAppImagePartials(dir));
 assert.equal(fs.readFileSync(target,'utf8'),'preservado');
 assert.deepEqual(fs.readdirSync(dir).sort(),[path.basename(blocked),'preservado'].sort());
});

test('pasta não gravável tem erro próprio e swap recusado apaga parcial',async()=>{
 const release=makeSignedRelease({appImage:bytes});
 await assert.rejects(image.prepareAppImageUpdate({version:release.version,publicKey:release.publicKey,dir:'/proc',fetchBuffer:release.fetchBuffer,fetchAppImage:fakeAppImageDownload(bytes)}),/appImageNotWritable/);
 const dir=tempDir('summa-swap-'),file=path.join(dir,'.new.part'),appImage=path.join(dir,'pasta');
 fs.writeFileSync(file,bytes);fs.mkdirSync(appImage);
 assert.throws(()=>image.swapAppImage({file,appImage}),/appImageNotWritable/);
 assert.equal(fs.existsSync(file),false);
 assert.ok(fs.statSync(appImage).isDirectory());
});

test('reabertura remove variáveis da montagem antiga e propaga erro de spawn',async()=>{
 const fake=fakeAppImageProcess();
 await image.relaunchAppImage({appImage:path.join(tempDir('summa-relaunch-'),'Summa.AppImage'),env:{...env,ARGV0:'old',APPIMAGE_SILENT_INSTALL:'1',OWD:'/tmp',ELECTRON_RUN_AS_NODE:'1',LD_LIBRARY_PATH:'/old',HOME:'/home/test'},spawnFn:fake.spawnFn});
 const {SUMMA_APPIMAGE_READY_FILE,...cleanEnv}=fake.calls[0].options.env;
 assert.deepEqual(cleanEnv,{HOME:'/home/test'});
 assert.equal(fs.existsSync(SUMMA_APPIMAGE_READY_FILE),false);
 assert.equal(fake.calls[0].options.detached,true);
 assert.equal(fake.calls[1],'unref');
 await assert.rejects(image.relaunchAppImage({appImage:env.APPIMAGE,spawnFn:fakeAppImageProcess({error:'EACCES'}).spawnFn}),/appImageStart/);
});

test('settle aplicado ou recuperado preserva estudos e não apaga pasta da instalação',async()=>{
 for(const current of ['1.3.4','1.3.3']){
  const dir=tempDir('summa-settle-'),cacheFile=path.join(dir,'update.json');
  fs.writeFileSync(path.join(dir,'estudo.json'),'preservado');
  await pending.markInstallerPending({cacheFile,version:'1.3.4',from:'1.3.3'});
  const result=await pending.settleInstallerUpdate({cacheFile,current,mode:'appimage',failureReason:'não iniciou'});
  assert.equal(result.status,current==='1.3.4'?'applied':'recovered');
  assert.equal(result.mode,'appimage');
  assert.equal(updater.readCache(cacheFile).lastResult.mode,'appimage');
  assert.equal(fs.readFileSync(path.join(dir,'estudo.json'),'utf8'),'preservado');
  assert.equal(await pending.settleInstallerUpdate({cacheFile,current,failureReason:''}),null);
 }
});

test('integração desktop escapa Exec, respeita XDG e não regrava conteúdo igual',()=>{
 const home=tempDir('summa-desktop-'),xdg=path.join(home,'dados');
 const input={platform:'linux',deskDir,assetsDir:path.resolve(import.meta.dirname,'../assets'),home,env:{...env,APPIMAGE:'/apps/uma pasta/Summa%".AppImage',XDG_DATA_HOME:xdg}};
 assert.equal(ensureLinuxDesktopEntry(input),true);
 const entry=path.join(xdg,'applications/summa.desktop');
 assert.ok(fs.readFileSync(entry,'utf8').includes(String.raw`Exec="/apps/uma pasta/Summa%%\\".AppImage" %U`));
 assert.ok(fs.readFileSync(entry,'utf8').includes('\nTryExec=/apps/uma pasta/Summa%".AppImage\nStartupWMClass=summa\n'));
 const before=fs.statSync(entry).mtimeMs;
 assert.equal(ensureLinuxDesktopEntry(input),false);
 assert.equal(fs.statSync(entry).mtimeMs,before);
 assert.ok(fs.existsSync(path.join(xdg,'icons/hicolor/256x256/apps/summa.png')));
 assert.equal(ensureLinuxDesktopEntry({...input,platform:'darwin'}),false);
});

test('IPC Linux escolhe AppImage, origem oficial e mantém aberto se download falha',async()=>{
 for(const fail of [false,true]){
  const runtime=tempDir('summa-image-host-'),ipcMain=fakeIpcMain(),fake=fakeAppImageHost(image,{fail});
  updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:'1.3.4'}});
  registerUpdateHost({dialog: fakeDialogConfirming(),...fake,registrar: ipcMain,shell:fakeShell(),runtime,deskDir,logFile:path.join(runtime,'desk.log'),testMode:false,platform:'linux',env});
  assert.equal((await ipcMain.invoke('update-origin')).kind,'normal');
  if(fail)await assert.rejects(ipcMain.invoke('update-apply'),/hash recusado/);
  else{
   assert.deepEqual(await ipcMain.invoke('update-apply'),{ok:true,version:'1.3.4',ready:true});
   assert.deepEqual(fake.calls,['prepare']);
   assert.deepEqual(await ipcMain.invoke('update-restart'),{ok:true,version:'1.3.4'});
  }
  if(fail)assert.deepEqual(await ipcMain.invoke('update-restart'),{ok:false});
  await new Promise(resolve=>setTimeout(resolve,450));
  assert.equal(fake.calls.includes('quit'),!fail);
  assert.equal(fake.calls.includes('swap'),!fail);
  assert.equal(fs.existsSync(path.join(runtime,'update.lock')),false);
 }
});

test('extração sem FUSE persiste na reabertura e no menu, por ambiente ou argumento',async()=>{
 for(const flags of [{env:{...env,APPIMAGE_EXTRACT_AND_RUN:'1'},argv:[]},{env,argv:['--appimage-extract-and-run']}]){
  const fake=fakeAppImageProcess(),home=tempDir('summa-extract-');
  await image.relaunchAppImage({appImage:path.join(home,'Summa.AppImage'),...flags,spawnFn:fake.spawnFn});
  assert.equal(fake.calls[0].options.env.APPIMAGE_EXTRACT_AND_RUN,'1');
  assert.equal(fake.calls[0].options.env.APPDIR,undefined);
  ensureLinuxDesktopEntry({platform:'linux',deskDir,assetsDir:path.resolve(import.meta.dirname,'../assets'),home,...flags});
  assert.match(fs.readFileSync(path.join(home,'.local/share/applications/summa.desktop'),'utf8'),/Exec=env APPIMAGE_EXTRACT_AND_RUN=1 "\/apps\/Summa.AppImage" %U/);
 }
});

test('Exec aplica escaping de argumento e depois de valor desktop',()=>{
 const home=tempDir('summa-desktop-escaping-');
 const appImage='/apps/uma pasta/Summa\\"`$%.AppImage';
 ensureLinuxDesktopEntry({platform:'linux',deskDir,assetsDir:path.resolve(import.meta.dirname,'../assets'),home,env:{...env,APPIMAGE:appImage}});
 const entry=fs.readFileSync(path.join(home,'.local/share/applications/summa.desktop'),'utf8');
 const expected='Exec="/apps/uma pasta/Summa'+'\\'.repeat(6)+'"'+'\\'.repeat(2)+'`'+'\\'.repeat(2)+'$%%.AppImage" %U';
 assert.ok(entry.includes(expected));
 assert.ok(entry.includes('TryExec=/apps/uma pasta/Summa'+'\\'.repeat(2)+'"`$%.AppImage'));
});

/* #634: reiniciar aplicando só depois do "sim" no diálogo nativo — a recusa
   volta como resultado, sem lock, sem aplicar e sem sair; confirmando, o
   restart segue (aqui, até o erro de arranque já conhecido do fake). */
test('#634: update-restart sem confirmar não aplica; confirmando, segue',async()=>{
 const runtime=tempDir('summa-restart-confirm-'),fake=fakeAppImageHost(image,{restoreFail:true}),ipcMain=fakeIpcMain();
 const dialog=fakeDialogConfirming();
 updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:'1.3.4'}});
 registerUpdateHost({dialog,t: ptT,...fake,registrar: ipcMain,shell:fakeShell(),runtime,deskDir,logFile:path.join(runtime,'desk.log'),testMode:false,platform:'linux',env});
 await ipcMain.invoke('update-apply');
 dialog.messageResponse=0;
 assert.deepEqual(await ipcMain.invoke('update-restart'),{ok:false,cancelled:true});
 assert.equal(fake.calls.includes('quit'),false,'nada foi aplicado');
 assert.equal(fake.calls.includes('swap'),false);
 assert.equal(fs.existsSync(path.join(runtime,'update.lock')),false,'a recusa não segura lock');
 assert.match(dialog.messageCalls.at(-1).message,/Reiniciar na versão nova/);
 assert.match(dialog.messageCalls.at(-1).detail,/1\.3\.4/);
 dialog.messageResponse=1;
 await assert.rejects(ipcMain.invoke('update-restart'),{message:'original startup error'});
 assert.equal(fake.calls.includes('lock'),true,'confirmado, o restart pegou o lock e aplicou');
});
