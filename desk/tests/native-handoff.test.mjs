/* Passagem para a Summa 2: o que a pessoa estudou e o app que ela tem não podem
   sumir se a troca ou a primeira abertura falhar. No Linux o helper é o `sh` de
   verdade, com executáveis falsos no lugar dos AppImages. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {tempDir} from './fake-native-next.mjs';
import {fakeDmgCommands} from './fake-macos-dmg-update.mjs';
import {fakeInstallerSwitch} from './fake-installer-switch.mjs';
import {fakeIpcMain,fakeShell,fakeDialogConfirming} from './fake-electron-shell.mjs';
const require=createRequire(import.meta.url);
const {openAppImageAfterExit,keepPrevious,isKeptPrevious,nativeDataDir,reopenCommand,openAfterExit}=require('../src/native-next.mts');
const {applyMacosDmg}=require('../macos-dmg-worker.cjs');
const {switchToInstaller}=require('../installer-switch.cjs');
const {registerUpdateHost}=require('../update-host.cjs');
const redirect=require('../installed-app-redirect.cjs');
const updater=require('../updater.cjs');

const LINUX=process.platform==='linux'?false:'só no Linux';
const read=file=>{try{return fs.readFileSync(file,'utf8');}catch{return null;}};
async function until(check,what){
 for(let i=0;i<200;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,50));}
 assert.fail(`não aconteceu em 10 s: ${what}`);
}

/** Pasta com a 1.5.4 "aberta" (um sleep) e a Summa 2 pronta para entrar. */
function linuxScene({next,shell='/bin/sh'}){
 const dir=tempDir(),log=path.join(dir,'log'),image=path.join(dir,"Summa d'Ana.AppImage"),file=path.join(dir,'.nova.part'),data=path.join(dir,'Summa Nativo');
 const script=(target,body)=>fs.writeFileSync(target,`#!/bin/sh\n${body}\n`,{mode:0o755});
 script(image,`echo antiga >>"${log}"`);
 script(file,`echo nova >>"${log}"\n${next}`);
 const old=spawn('sleep',['60'],{stdio:'ignore'});
 let helper;
 const spawnFn=(cmd,args,options)=>helper=spawn(cmd==='/bin/sh'?shell:cmd,args,options);
 return {dir,log,image,file,data,old,spawnFn,env:{PATH:process.env.PATH,LOG:log,DATA:data},
  done:()=>until(()=>helper.exitCode!==null,'o helper terminar')};
}
const READY='[ -n "$SUMMA_APPIMAGE_READY_FILE" ] && echo ready >"$SUMMA_APPIMAGE_READY_FILE"';

for(const shell of ['/bin/sh','/bin/bash'])test(`Linux (${shell}): a Summa 2 entra e abre só depois de a antiga sair, e o anterior fica guardado`,{skip:LINUX||(!fs.existsSync(shell)&&'sem shell')},async()=>{
 const s=linuxScene({next:READY,shell});
 const kept=keepPrevious({appImage:s.image,version:'1.5.4'});
 await openAppImageAfterExit({image:s.image,next:s.file,kept,reopen:{cmd:s.image,args:[]},pid:s.old.pid,env:s.env,data:s.data,spawnFn:s.spawnFn});
 await new Promise(resolve=>setTimeout(resolve,1300));
 assert.equal(read(s.log),null,'nada abre com a antiga ainda gravando');
 assert.match(read(s.image),/antiga/,'nem o arquivo muda antes de ela sair');
 s.old.kill();await s.done();
 assert.equal(read(s.log),'nova\n');
 assert.match(read(s.image),/nova/);
 assert.match(read(kept),/echo antiga/);
 assert.deepEqual(fs.readdirSync(s.dir).sort(),['Summa 1.5.4 (anterior).AppImage',"Summa d'Ana.AppImage",'log']);
});

test('Linux: a Summa 2 que falha ao abrir devolve a antiga e separa a cópia que ela criou',{skip:LINUX},async()=>{
 for(const [next,had] of [['mkdir "$DATA"; exit 1',false],['exit 127',false],['kill -9 $$',false],['exit 1',true]]){
  const s=linuxScene({next});
  if(had){fs.mkdirSync(s.data);fs.writeFileSync(path.join(s.data,'meu'),'estudo');}
  const kept=keepPrevious({appImage:s.image,version:'1.5.4'});
  await openAppImageAfterExit({image:s.image,next:s.file,kept,reopen:{cmd:s.image,args:[]},pid:s.old.pid,env:s.env,data:s.data,spawnFn:s.spawnFn});
  s.old.kill();await s.done();
  assert.equal(read(s.log),'nova\nantiga\n',next);
  assert.match(read(s.image),/echo antiga/);
  assert.equal(fs.existsSync(kept),false);
  assert.equal(fs.existsSync(s.data),had,'a cópia da tentativa não pode esconder o que for estudado depois');
  assert.equal(fs.readdirSync(s.dir).some(name=>name.startsWith('Summa Nativo (tentativa ')),next.startsWith('mkdir'));
 }
});

test('Linux: fechada sem erro ou no fim da sessão antes de avisar, a Summa 2 fica no lugar',{skip:LINUX},async()=>{
 for(const next of ['exit 0','kill -TERM $$']){
  const s=linuxScene({next});
  await openAppImageAfterExit({image:s.image,next:s.file,kept:keepPrevious({appImage:s.image,version:'1.5.4'}),reopen:{cmd:s.image,args:[]},pid:s.old.pid,env:s.env,data:s.data,spawnFn:s.spawnFn});
  s.old.kill();await s.done();
  assert.equal(read(s.log),'nova\n');
  assert.match(read(s.image),/echo nova/);
 }
});

test('Linux: se a antiga não sai no prazo, nada muda',{skip:LINUX},async()=>{
 const s=linuxScene({next:READY});
 const kept=keepPrevious({appImage:s.image,version:'1.5.4'});
 await openAppImageAfterExit({image:s.image,next:s.file,kept,reopen:{cmd:s.image,args:[]},pid:s.old.pid,env:{...s.env,SUMMA_WAIT_SECONDS:'1'},data:s.data,spawnFn:s.spawnFn});
 await s.done();
 s.old.kill();
 assert.equal(read(s.log),null);
 assert.deepEqual(fs.readdirSync(s.dir),["Summa d'Ana.AppImage"]);
 assert.match(read(s.image),/echo antiga/);
});

test('Linux: de zip ou clone, a falha apaga o AppImage novo e reabre a cópia de código',{skip:LINUX},async()=>{
 const s=linuxScene({next:'exit 1'});
 const source=path.join(s.dir,'electron');
 fs.writeFileSync(source,`#!/bin/sh\necho "codigo $1" >>"${s.log}"\n`,{mode:0o755});
 await openAppImageAfterExit({image:s.file,reopen:{cmd:source,args:['/a b/desk']},pid:s.old.pid,env:s.env,data:s.data,spawnFn:s.spawnFn});
 s.old.kill();await s.done();
 assert.equal(read(s.log),'nova\ncodigo /a b/desk\n');
 assert.equal(fs.existsSync(s.file),false);
});

test('o anterior nunca é guardado por cima de outro arquivo, com ou sem link no disco',()=>{
 for(const linkFn of [fs.linkSync,()=>{throw Error('ENOTSUP');}]){
  const dir=tempDir(),appImage=path.join(dir,'Summa.AppImage');
  fs.writeFileSync(appImage,'atual');
  fs.writeFileSync(path.join(dir,'Summa 1.5.4 (anterior).AppImage'),'outra');
  const kept=keepPrevious({appImage,version:'1.5.4',linkFn});
  assert.equal(path.basename(kept),'Summa 1.5.4 (anterior 2).AppImage');
  assert.equal(read(kept),'atual');
  assert.equal(read(path.join(dir,'Summa 1.5.4 (anterior).AppImage')),'outra');
  assert.ok(isKeptPrevious(kept));assert.ok(!isKeptPrevious(appImage));
 }
});

test('pasta de dados da Summa 2 e o comando que reabre cada cópia',()=>{
 assert.equal(nativeDataDir({platform:'linux',home:'/home/ana',env:{}}),path.join('/home/ana/.config','Summa Nativo'));
 assert.equal(nativeDataDir({platform:'linux',home:'/home/ana',env:{XDG_CONFIG_HOME:'/x'}}),path.join('/x','Summa Nativo'));
 assert.equal(nativeDataDir({platform:'darwin',home:'/Users/ana',env:{}}),path.join('/Users/ana/Library/Application Support','Summa Nativo'));
 assert.deepEqual(reopenCommand({deskDir:'/s/desk',platform:'linux',execPath:'/e',defaultApp:true}),{cmd:'/e',args:['/s/desk']});
 assert.deepEqual(reopenCommand({deskDir:'/C/electron/resources/app',platform:'win32',execPath:'/e',defaultApp:false}),{cmd:'/e',args:[]});
 if(process.platform!=='win32')assert.deepEqual(reopenCommand({deskDir:'/s/Summa.app/Contents/Resources/app',platform:'darwin',execPath:'/e',defaultApp:false}),{cmd:'/usr/bin/open',args:['/s/Summa.app']});
});

/** Host com a Summa 2 anunciada e baixada; nada abre de verdade. */
function host({platform,runtime=tempDir(),deskDir=runtime,env={},nativeFakes={},configFile='',calls=[],...extra}){
 updater.writeCache(path.join(runtime,'update.json'),{...updater.readCache(path.join(runtime,'update.json')),release:{at:Date.now(),version:'2.0.0',notes:'',url:''}});
 const ipcMain=fakeIpcMain(),events={};
 const app={isPackaged:true,hasSingleInstanceLock:()=>true,getVersion:()=>'1.5.4',quit:()=>calls.push('quit'),on:(name,fn)=>{events[name]=fn;},
  releaseSingleInstanceLock:()=>calls.push('unlock'),requestSingleInstanceLock:()=>calls.push('lock')};
 registerUpdateHost({dialog:fakeDialogConfirming(),registrar:ipcMain,shell:fakeShell(),runtime,deskDir,configFile,logFile:path.join(runtime,'desk.log'),testMode:false,platform,env,
  app,config:()=>({vaultPath:'/notas',runtimePath:'',courses:[]}),win:()=>null,appendLog(){},
  native:{reopenCommand,keepPrevious,...nativeFakes},...extra});
 return {ipcMain,events,calls,runtime};
}
const settled=()=>new Promise(resolve=>setTimeout(resolve,450));

test('AppImage para a Summa 2: não abre a nova com esta aberta; falha do helper não deixa rastro',async()=>{
 const image=require('../linux-appimage-update.cjs');
 for(const fail of [false,true]){
  const dir=tempDir(),appImage=path.join(dir,'Summa.AppImage'),file=path.join(dir,'.nova.part'),calls=[];
  fs.writeFileSync(appImage,'antiga');fs.writeFileSync(file,'nova');
  const h=host({platform:'linux',calls,env:{APPIMAGE:appImage,APPDIR:'/tmp/mount'},deskDir:'/tmp/mount/resources/app',configFile:path.join(dir,'cfg','config.json'),
   appImageUpdate:{...image,prepareAppImageUpdate:async()=>({file,verify:async()=>{}}),relaunchAppImage(){assert.fail('abriria a nova com a antiga gravando');}},
   nativeFakes:{async openAppImageAfterExit(input){if(fail)throw Error('ENOENT');calls.push(input);}}});
  await h.ipcMain.invoke('update-apply');
  if(fail){
   await assert.rejects(h.ipcMain.invoke('update-restart'),/appImageStart/);
   assert.deepEqual(fs.readdirSync(dir).sort(),['Summa.AppImage','cfg']);
   assert.equal(updater.readCache(path.join(h.runtime,'update.json')).installerPending,undefined);
   await settled();assert.ok(!calls.includes('quit'));
  }else{
   await h.ipcMain.invoke('update-restart');await settled();
   assert.equal(calls[0].next,file);assert.equal(calls[0].env.APPIMAGE,undefined);
   assert.equal(read(calls[0].kept),'antiga');assert.equal(read(appImage),'antiga');
   assert.deepEqual(calls.slice(1),['quit'],'a trava de instância só sai com o processo');
   assert.equal(JSON.parse(read(path.join(dir,'cfg','config.json'))).runtimePath,h.runtime);
  }
  assert.equal(fs.existsSync(path.join(h.runtime,'update.lock')),false);
 }
});

/** Windows instalado, com caminhos do disco do teste. */
function windowsScene(){
 const local=tempDir(),deskDir=path.join(local,'Programs','Summa','resources','app'),exe=path.join(local,'Summa','summa.exe'),runtime=path.join(local,'runtime');
 fs.mkdirSync(deskDir,{recursive:true});fs.mkdirSync(path.dirname(exe));fs.writeFileSync(exe,'nova');fs.mkdirSync(path.join(runtime,'update-installer'),{recursive:true});
 const env={LOCALAPPDATA:local,APPDATA:local};
 const installerUpdate={...require('../windows-installer-update.cjs'),prepareInstallerUpdate:async({dir})=>{const file=path.join(dir,'s.exe');fs.writeFileSync(file,'setup');return {file,verify:async()=>{}};}};
 return {deskDir,exe,runtime,env,installerUpdate};
}

test('Windows: fechar a janela durante o Setup espera ele terminar; nem lock preso, nem Summa 2 sem abrir',async()=>{
 for(const fail of [false,true]){
  const s=windowsScene(),calls=[];
  let finish;
  const h=host({...s,platform:'win32',calls,nativeFakes:{
   installNativeWindows:()=>new Promise((resolve,reject)=>{finish=()=>fail?reject(Error('Setup: exit 2')):resolve(s.exe);}),
   async openAfterExit(input){calls.push(input);}}});
  await h.ipcMain.invoke('update-apply');
  const restarting=h.ipcMain.invoke('update-restart');restarting.catch(()=>{});
  await until(()=>finish,'o Setup abrir');
  let prevented=0;const quitting={preventDefault:()=>{prevented++;}};
  h.events['will-quit'](quitting);
  assert.equal(prevented,1);
  finish();
  if(fail)await assert.rejects(restarting,/installerStart/);else await restarting;
  await settled();
  h.events['will-quit'](quitting);
  assert.equal(prevented,1,'depois do Setup o app sai');
  assert.equal(calls.at(-1),'quit');
  assert.equal(fs.existsSync(path.join(s.runtime,'update.lock')),false);
  if(!fail){assert.equal(calls[0].exe,s.exe);assert.equal(fs.existsSync(path.join(s.runtime,'update-installer')),false);}
  const record=redirect.redirectRecord({runtime:s.runtime,deskDir:s.deskDir,testMode:false,platform:'win32',env:s.env});
  assert.equal(record?.path,fail?undefined:s.exe,'a antiga passa a abrir a Summa 2');
  if(!fail){
   assert.equal(redirect.redirectRecord({runtime:s.runtime,deskDir:s.deskDir,testMode:false,platform:'win32',env:{...s.env,SUMMA_NO_REDIRECT:'1'}}),null);
   fs.rmSync(s.exe);
   assert.equal(redirect.redirectRecord({runtime:s.runtime,deskDir:s.deskDir,testMode:false,platform:'win32',env:s.env}),null,'desinstalada a 2, a antiga abre');
  }
 }
});

test('Windows: a passagem não apaga o registro do clone que esta instalação já tinha substituído',()=>{
 const s=windowsScene(),clone=path.join(path.dirname(s.exe),'clone','desk');
 fs.mkdirSync(clone,{recursive:true});
 redirect.recordInstalledApp({runtime:s.runtime,deskDir:clone,target:'exe',appPath:s.exe,version:'1.5.3'});
 redirect.recordInstalledApp({runtime:s.runtime,deskDir:s.deskDir,target:'exe',appPath:s.exe,version:'2.0.0',file:redirect.nativeAppFile(s.runtime)});
 for(const deskDir of [clone,s.deskDir])assert.ok(redirect.redirectRecord({runtime:s.runtime,deskDir,testMode:false,platform:'win32',env:s.env}));
});

test('zip que nunca salvou a config: cada abertura anota os estudos para a Summa 2, sem prender a antiga a eles',()=>{
 const dir=tempDir(),configFile=path.join(dir,'config.json'),note=path.join(dir,'runtime-em-uso.json');
 const first=host({platform:'linux',configFile});
 assert.equal(JSON.parse(read(note)).runtimePath,first.runtime);
 assert.equal(fs.existsSync(configFile),false,'com o caminho no config.json, outra cópia abriria estes estudos');
 const second=host({platform:'linux',configFile});
 assert.equal(JSON.parse(read(note)).runtimePath,second.runtime);
 host({platform:'linux',configFile,env:{LEARNING_DESK_RUNTIME:'/tmp/outro'}});
 assert.equal(JSON.parse(read(note)).runtimePath,second.runtime,'pasta de uma execução só não conta');
});

test('zip que só atualiza pelo terminal também anota onde estão os estudos',()=>{
 const home=tempDir(),root=tempDir(),desk=path.join(root,'desk');
 const source=path.resolve(import.meta.dirname,'..');
 fs.mkdirSync(path.join(desk,'.runtime'),{recursive:true});
 for(const name of fs.readdirSync(source))if(!['.runtime','node_modules','tests'].includes(name))fs.cpSync(path.join(source,name),path.join(desk,name),{recursive:true});
 const env={...process.env,HOME:home,USERPROFILE:home,APPDATA:home,XDG_CONFIG_HOME:path.join(home,'cfg')};
 delete env.LEARNING_DESK_RUNTIME;
 const run=spawnSync(process.execPath,[path.join(desk,'scripts','update-cli.mjs'),'--versao','2.0.0','--sem-reabrir'],{env,encoding:'utf8'});
 assert.match(run.stderr,/Nada foi alterado/);
 const configDir=path.dirname(nativeDataDir({home,env}));
 assert.equal(JSON.parse(read(path.join(configDir,'Mesa de Estudos','runtime-em-uso.json'))).runtimePath,fs.realpathSync(path.join(desk,'.runtime')));
});

test('Linux sem FUSE: a passagem e o atalho mantêm o modo extraído; a cópia guardada não toma o atalho',()=>{
 const {appImageEnv}=require('../linux-appimage-update.cjs'),{ensureLinuxDesktopEntry}=require('../linux-desktop.cjs');
 const mount='/tmp/appimage_extracted_d0105f',home=tempDir(),assetsDir=path.resolve(import.meta.dirname,'../assets');
 const env={APPIMAGE:'/apps/Summa.AppImage',APPDIR:mount},input={platform:'linux',assetsDir,home,argv:[],deskDir:`${mount}/resources/app`};
 assert.deepEqual(appImageEnv({env,argv:[]}),{APPIMAGE_EXTRACT_AND_RUN:'1'});
 assert.deepEqual(appImageEnv({env:{...env,APPDIR:'/tmp/.mount_Summa1'},argv:[]}),{});
 const entry=path.join(home,'.local/share/applications/summa.desktop');
 assert.equal(ensureLinuxDesktopEntry({...input,env:{...env,APPIMAGE:'/apps/Summa 1.5.4 (anterior).AppImage'}}),false);
 assert.equal(fs.existsSync(entry),false);
 ensureLinuxDesktopEntry({...input,env});
 assert.match(read(entry),/Exec=env APPIMAGE_EXTRACT_AND_RUN=1 "\/apps\/Summa\.AppImage"/);
});

test('Windows: instalador preso pelo antivírus não aborta a passagem',t=>{
 const {dropUsedInstaller}=require('../src/native-next.mts');
 t.mock.method(fs,'rmSync',()=>{throw Object.assign(Error('EBUSY'),{code:'EBUSY'});});
 const seen=[];
 dropUsedInstaller('C:\\dados\\update-installer',error=>seen.push(error.code));
 dropUsedInstaller('C:\\dados\\update-installer');
 assert.deepEqual(seen,['EBUSY']);
});

test('Windows: o atalho fica com a Summa 2, e a cópia instalada segue levando a ela sem o clone de origem',()=>{
 const s=windowsScene(),clone=path.join(tempDir(),'clone');
 assert.equal(redirect.nativeOwnsShortcut(s.runtime),false);
 fs.mkdirSync(path.join(clone,'desk'),{recursive:true});
 fs.writeFileSync(path.join(s.deskDir,'install-source.json'),JSON.stringify({path:clone}));
 const record=version=>redirect.recordInstalledApp({runtime:s.runtime,deskDir:s.deskDir,target:'exe',appPath:s.exe,version});
 record('1.5.4');
 assert.equal(redirect.nativeOwnsShortcut(s.runtime),false);
 record('2.0.0');
 assert.equal(redirect.nativeOwnsShortcut(s.runtime),true);
 fs.rmSync(clone,{recursive:true});
 assert.equal(redirect.replacedCopyRecord({runtime:s.runtime,root:clone,platform:'win32'})?.path,s.exe);
 fs.rmSync(s.exe);
 assert.equal(redirect.nativeOwnsShortcut(s.runtime),false,'desinstalada a 2, a antiga retoma o atalho');
});

test('voltar à cópia guardada não diz que a Summa 2 falhou; voltar porque ela falhou diz',async()=>{
 const image=require('../linux-appimage-update.cjs');
 for(const [name,status] of [['Summa 1.5.4 (anterior).AppImage',undefined],['Summa.AppImage','recovered']]){
  const runtime=tempDir(),cacheFile=path.join(runtime,'update.json');
  updater.writeCache(cacheFile,{installerPending:{version:'2.0.0',from:'1.5.4',at:1}});
  const h=host({platform:'linux',runtime,env:{APPIMAGE:path.join(tempDir(),name),APPDIR:'/tmp/mount'},deskDir:'/tmp/mount/resources/app',appImageUpdate:image});
  await until(()=>!updater.readCache(cacheFile).installerPending,'a marca sair');
  assert.equal(updater.readCache(cacheFile).lastResult?.status,status);
  assert.equal((await h.ipcMain.invoke('update-check',{manual:false})).status,status?'update':'current');
 }
});

function macScene({fresh=false}={}){
 const dir=path.join(tempDir(),'update-dmg'),apps=tempDir(),app=path.join(apps,'Summa.app'),file=path.join(dir,'Summa-2.0.0.dmg');
 fs.mkdirSync(dir);fs.writeFileSync(file,'dmg');
 if(!fresh){
  fs.mkdirSync(path.join(app,'Contents','MacOS'),{recursive:true});
  fs.writeFileSync(path.join(app,'Contents','MacOS','summa-swap'),'',{mode:0o755});
  fs.writeFileSync(path.join(app,'old'),'old');
 }
 const fake=fakeDmgCommands({dir,version:'2.0.0'});
 const opens=[];
 const run=({openFails=false,plist='2.0.0'}={})=>(cmd,args)=>{
  const name=path.basename(cmd);
  if(name==='plutil')return Buffer.from(plist);
  if(name==='open'){opens.push(fs.existsSync(path.join(app,'old'))?'antiga':'nova');if(openFails&&opens.length===1)throw Error('não abriu');}
  return fake.run(cmd,args);
 };
 return {dir,apps,app,file,fake,opens,run};
}

test('Mac: o app anterior fica ao lado; se a Summa 2 não abrir, ele volta ao lugar',async()=>{
 for(const openFails of [false,true]){
  const s=macScene();
  const applied=applyMacosDmg({file:s.file,app:s.app,dir:s.dir,version:'2.0.0',from:'1.5.4',pid:1},{...s.fake,run:s.run({openFails})});
  if(openFails)await assert.rejects(applied,/não abriu/);else await applied;
  assert.deepEqual(fs.readdirSync(s.apps).sort(),openFails?['Summa.app']:['Summa 1.5.4 (anterior).app','Summa.app']);
  assert.equal(fs.existsSync(path.join(s.app,'old')),openFails);
  assert.deepEqual(s.opens,openFails?['nova','antiga']:['nova']);
  if(openFails)assert.match(read(path.join(s.dir,'error')),/não abriu/);
  else{assert.equal(read(path.join(s.apps,'Summa 1.5.4 (anterior).app','old')),'old');assert.equal(fs.existsSync(s.dir),false,'o DMG não vai para a pasta nova');}
 }
});

test('Mac, de zip ou clone: confere assinatura e versão, espera sair e instala; falha reabre a cópia de código',async()=>{
 for(const [name,options,installed] of [['certo',{},true],['versão errada',{plist:'1.9.0'},false],['não abre',{openFails:true},false]]){
  const s=macScene({fresh:true}),reopened=[];let polls=0;
  const reopen={cmd:'/e/electron',args:['/clone/desk']};
  const pidAlive=()=>{polls++;if(polls===1)assert.equal(fs.existsSync(s.app),false,'nada em Aplicativos com a cópia aberta');return polls===1;};
  const applied=applyMacosDmg({file:s.file,app:s.app,dir:s.dir,version:'2.0.0',pid:1,fresh:true,reopen},{...s.fake,run:s.run(options),pidAlive,sleep:async()=>{},waitMs:5000,reopenSource:cmd=>reopened.push(cmd)});
  if(installed)await applied;else await assert.rejects(applied);
  assert.ok(s.fake.calls.some(call=>path.basename(call[0])==='codesign'),name);
  assert.equal(fs.existsSync(s.app),installed,name);
  assert.deepEqual(fs.readdirSync(s.apps),installed?['Summa.app']:[],name);
  /* Versão errada é vista antes de a cópia sair: ela continua aberta. */
  assert.deepEqual(reopened,name==='não abre'?[reopen]:[],name);
 }
});

test('zip ou clone para a Summa 2 no Mac e no Linux: só o helper abre a nova, depois da saída',async()=>{
 for(const target of ['dmg','appimage']){
  const {input,calls}=fakeInstallerSwitch(),handed=[];
  updater.writeCache(path.join(input.runtime,'update.json'),{release:{version:'2.0.0'}});
  const macosUpdate={...input.macosUpdate,async launchDmgUpdate(args){handed.push(args);return {};},async waitForDmgReady(){}};
  await switchToInstaller({...input,macosUpdate,target,native:{async openAppImageAfterExit(args){handed.push(args);}}});
  assert.equal(handed.length,1);
  assert.ok(handed[0].reopen.cmd);
  assert.ok(!calls.includes('launch')&&!calls.includes('open')&&!calls.includes('release'));
  assert.equal(calls.at(-1),'quit');
  if(target==='dmg')assert.equal(handed[0].fresh,true);
  assert.equal(JSON.parse(read(input.configFile)).runtimePath,input.runtime);
 }
});

test('zip, clone e `npm run update`: applyUpdate recusa a Summa 2 antes de tocar em qualquer coisa',async()=>{
 const root=tempDir(),desk=path.join(root,'desk'),runtime=path.join(desk,'.runtime');
 fs.mkdirSync(runtime,{recursive:true});fs.writeFileSync(path.join(desk,'package.json'),'{"version":"1.5.4"}');
 const lock=updater.acquireLock(runtime);
 for(const mode of ['zip','git','bundle'])for(const allowOlder of [false,true]){
  const result=await updater.applyUpdate({mode,rootDir:root,deskDir:desk,runtime,announcedVersion:'2.0.0',lockFile:lock.file,allowOlder,sourceInfo:{path:root},
   run:()=>assert.fail('git ou npm'),fetchBuffer:()=>assert.fail('rede'),reopen:()=>assert.fail('reabrir')});
  assert.equal(result.code,'NATIVE_ONLY');assert.equal(result.ok,false);assert.match(result.reason,/2\.0\.0 é a Summa nova/);
 }
 assert.equal(fs.existsSync(lock.file),false);
 assert.equal(read(path.join(desk,'package.json')),'{"version":"1.5.4"}');
});

/* O PowerShell existe no CI do Windows; noutro sistema, só com `pwsh` no PATH. */
const PS=process.platform==='win32'?'powershell.exe':'pwsh';
const NO_PS=spawnSync(PS,['-NoProfile','-Command','exit 0']).status===0?false:`sem ${PS}`;
test('Windows: o PowerShell da passagem abre a nova e, se ela falha, apaga o registro e reabre a antiga',{skip:NO_PS||(process.platform==='win32'&&'os executáveis falsos são scripts sh')},async()=>{
 for(const [next,reopened,aside] of [['mkdir "$SUMMA_NATIVE_DATA"',false,false],['exit 1',true,false],['mkdir "$SUMMA_NATIVE_DATA"; sleep 2; exit 3',true,true],
  ['mkdir "$SUMMA_NATIVE_DATA"; echo ready >"$SUMMA_READY_FILE"; sleep 2; exit 3',false,false]]){
  const dir=tempDir(),log=path.join(dir,'log'),exe=path.join(dir,"nova d'Ana ç"),old=path.join(dir,'antiga ç'),record=path.join(dir,'native-app.json'),data=path.join(dir,'Summa Nativo');
  fs.writeFileSync(exe,`#!/bin/sh\necho nova >>"${log}"\n${next}\n`,{mode:0o755});
  fs.writeFileSync(old,`#!/bin/sh\necho "antiga $1" >>"${log}"\n`,{mode:0o755});
  fs.writeFileSync(record,'{}');
  const running=spawn('sleep',['60'],{stdio:'ignore'});
  let helper;
  await openAfterExit({exe,reopen:{cmd:old,args:['/a b/desk']},record,data,pid:running.pid,env:process.env,
   /* O `Start-Process -WindowStyle` só existe no Windows; aqui o segundo PowerShell abre direto. */
   spawnFn:(_cmd,_args,options)=>{
    helper=spawn(PS,['-NoProfile','-NonInteractive','-Command','Invoke-Expression $env:SUMMA_HANDOFF'],options);
    const launcher=new EventEmitter();setImmediate(()=>launcher.emit('exit',0));return launcher;
   }});
  await new Promise(resolve=>setTimeout(resolve,1500));
  assert.equal(read(log),null);
  running.kill();
  await until(()=>helper.exitCode!==null,'o PowerShell terminar');
  if(reopened)await until(()=>read(log)?.includes('antiga'),'a antiga reabrir');
  assert.equal(read(log),reopened?'nova\nantiga /a b/desk\n':'nova\n');
  assert.equal(fs.existsSync(record),!reopened);
  assert.equal(fs.readdirSync(dir).some(name=>name.startsWith('Summa Nativo (tentativa ')),aside);
 }
});

test('desinstalar a antiga preserva o atalho e a chave quando já são da Summa 2',()=>{
 const nsi=fs.readFileSync(new URL('../scripts/summa.nsi',import.meta.url),'utf8');
 const section=nsi.slice(nsi.indexOf('Section "Uninstall"'));
 assert.match(section,/ReadRegStr \$R0 HKCU "\$\{UNINSTALL_KEY\}" "InstallLocation"[\s\S]*\$R0 == "\$INSTDIR"[\s\S]*Delete "\$SMPROGRAMS[\s\S]*DeleteRegKey[\s\S]*\$\{EndIf\}/);
 const script=require('../windows-install.cjs').uninstallScript({env:{LOCALAPPDATA:'C:\\L',APPDATA:'C:\\R'}});
 assert.match(script,/InstallLocation\nif \(-not \$owner -or \$owner\.Trim\('"'\) -eq \$full\) \{\n Remove-Item[^\n]*\n Remove-Item[^\n]*\n\}/);
});
