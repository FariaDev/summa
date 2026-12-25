import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
import {fakeDmgCommands} from './fake-macos-dmg-update.mjs';
import {fakeInstallerSwitch} from './fake-installer-switch.mjs';
import {tempDir} from './fake-native-next.mjs';
import {fakeIpcMain,fakeShell,fakeDialogConfirming} from './fake-electron-shell.mjs';
const require=createRequire(import.meta.url);
const {isNativeVersion,installNativeWindows,openAfterExit}=require('../src/native-next.mts');
const {applyMacosDmg}=require('../macos-dmg-worker.cjs');
const {switchToInstaller}=require('../installer-switch.cjs');
const updater=require('../updater.cjs');
const signature=require('../updater-signature.cjs');
const {signNative}=require('../scripts/sign-native.mts');
const {checkForUpdates}=require('../updater-check.cjs');
const {registerUpdateHost}=require('../update-host.cjs');
const {readInstalledApp}=require('../installed-app-redirect.cjs');

test('só a partir da 2 é o app nativo',()=>{
 for(const [version,expected] of [['1.5.3',false],['1.5.4',false],['2.0.0',true],['v2.1.0',true],['10.0.0',true],['',false]])assert.equal(isNativeVersion(version),expected,version);
});

function setup(code){
 const calls=[];
 const spawnFn=(file,args,options)=>{
  const child=new EventEmitter();child.kill=()=>{};child.unref=()=>{};
  calls.push({file,args,options});
  queueMicrotask(()=>{child.emit('spawn');child.emit('exit',code);});
  return child;
 };
 return {calls,spawnFn};
}
const entry={DisplayVersion:'2.0.0',InstallLocation:'"C:\\Users\\João\\AppData\\Local\\Summa"',MainBinaryName:'summa.exe'};

test('Windows: instala sem /UPDATE e devolve o exe registrado, com acento',async()=>{
 const {calls,spawnFn}=setup(0);
 const exe=await installNativeWindows({file:'Summa-Setup-2.0.0.exe',version:'2.0.0',env:{ELECTRON_RUN_AS_NODE:'1'},spawnFn,readEntry:async()=>entry,exists:()=>true});
 assert.equal(exe,'C:\\Users\\João\\AppData\\Local\\Summa\\summa.exe');
 assert.deepEqual(calls[0].args,['/S']);
 assert.equal(calls[0].options.env.ELECTRON_RUN_AS_NODE,undefined);
});

test('Windows: Setup com erro, versão errada ou exe ausente recusa',async()=>{
 for(const [code,registered,exists] of [[2,entry,true],[0,{...entry,DisplayVersion:'1.5.3'},true],[0,entry,false],[0,{},true]]){
  await assert.rejects(installNativeWindows({file:'s.exe',version:'2.0.0',spawnFn:setup(code).spawnFn,readEntry:async()=>registered,exists:()=>exists}),/Setup/);
 }
});

test('Windows: o app novo abre só depois de o antigo sair, com o caminho fora da linha de comando',async()=>{
 const {calls,spawnFn}=setup(0);
 await openAfterExit({exe:'C:\\x y\\summa.exe',reopen:{cmd:'C:\\velha\\electron.exe',args:[]},pid:42,env:{},data:'C:\\dados',spawnFn});
 const {options:{env,detached},args}=calls[0],script=env.SUMMA_HANDOFF;
 assert.match(args.at(-1),/^Start-Process .*Invoke-Expression \$env:SUMMA_HANDOFF'$/);
 assert.ok(!args.at(-1).includes('"'),'aspa dupla se perderia na linha de comando');
 assert.ok(!detached,'solto e sem console, o PowerShell sai sem rodar nada');
 assert.ok(script.indexOf('Wait-Process -Id $env:SUMMA_OLD_PID')<script.indexOf('Start-Process -FilePath $env:SUMMA_NATIVE_EXE'));
 assert.equal(env.SUMMA_OLD_PID,'42');
 assert.equal(env.SUMMA_NATIVE_EXE,'C:\\x y\\summa.exe');
 await assert.rejects(openAfterExit({exe:'x',reopen:{cmd:'y',args:[]},pid:42,env:{},data:'z',spawnFn:setup(1).spawnFn}),/PowerShell: exit 1/,'sem quem abra a nova, a antiga não pode sair');
});

test('Mac: DMG da 2.0.0 troca conferindo o Info.plist; versão errada preserva o antigo',async()=>{
 for(const plist of ['2.0.0','1.9.9']){
  const dir=tempDir(),app=path.join(dir,'Applications','Summa.app'),file=path.join(dir,'Summa-2.0.0.dmg');
  fs.mkdirSync(path.join(app,'Contents','MacOS'),{recursive:true});
  fs.writeFileSync(path.join(app,'Contents','MacOS','summa-swap'),'',{mode:0o755});
  fs.writeFileSync(path.join(app,'old'),'old');fs.writeFileSync(file,'dmg');
  const fake=fakeDmgCommands({dir,version:'2.0.0'});
  const run=(cmd,args)=>path.basename(cmd)==='plutil'?Buffer.from(plist+'\n'):fake.run(cmd,args);
  const applied=applyMacosDmg({file,app,dir,version:'2.0.0',pid:1},{...fake,run});
  if(plist==='2.0.0'){await applied;assert.equal(fs.existsSync(path.join(app,'old')),false);}
  else{await assert.rejects(applied);assert.equal(fs.readFileSync(path.join(app,'old'),'utf8'),'old');}
 }
});

test('zip para instalador no Windows: falha do Setup novo mantém o zip aberto',async()=>{
 for(const fail of [false,true]){
  const {input,calls}=fakeInstallerSwitch();
  updater.writeCache(path.join(input.runtime,'update.json'),{release:{version:'2.0.0'}});
  const native={async installNativeWindows(){if(fail)throw Error('Setup: exit 2');return 'C:\\summa.exe';},async openAfterExit(){calls.push('after');}};
  const run=switchToInstaller({...input,target:'exe',native});
  if(fail){await assert.rejects(run);assert.ok(!calls.includes('quit'));}
  else{await run;assert.equal(calls.at(-1),'quit');assert.ok(calls.includes('after'));}
  /* Depois do sucesso a marca fica: se a Summa 2 não abrir, a cópia que volta explica. */
  assert.equal(updater.readCache(path.join(input.runtime,'update.json')).installerPending?.version,fail?undefined:'2.0.0');
  assert.equal(readInstalledApp(input.runtime)?.path,fail?undefined:'C:\\summa.exe');
 }
});

test('zip e clone recusam a 2.0.0 antes do lock e do worker',async()=>{
 const runtime=tempDir();
 updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:'2.0.0',notes:'',url:''}});
 const ipcMain=fakeIpcMain();
 registerUpdateHost({dialog:fakeDialogConfirming(),registrar:ipcMain,shell:fakeShell(),runtime,deskDir:runtime,logFile:path.join(runtime,'desk.log'),testMode:false,platform:'linux',env:{},
  app:{isPackaged:true,hasSingleInstanceLock:()=>true,getVersion:()=>'1.5.4'},config:()=>({}),win:()=>null,appendLog(){},
  toolHost:{state:()=>({}),persist(){},isBusy:()=>false,hasBridge:()=>false,relink(){}}});
 await assert.rejects(ipcMain.invoke('update-apply'),/err\.update\.nativeNeedsInstaller/);
 assert.equal(fs.existsSync(path.join(runtime,'update.lock')),false);
});

test('a 2 é achada pelo feed fixo, mesmo com a latest parada na 1.5.4',async()=>{
 const latest=async()=>({status:302,headers:new Headers({location:'https://github.com/FariaDev/summa/releases/tag/v1.5.4'})});
 for(const [feed,expected] of [[{version:'2.0.0',notes:'n'},'2.0.0'],[{version:'1.9.0'},'1.5.4'],[null,'1.5.4']]){
  const fetchJson=async url=>{
   if(!url.endsWith('/atualizador/latest.json'))return {tag_name:'v1.5.4'};
   if(!feed)throw Error('HTTP 404');
   return feed;
  };
  const result=await checkForUpdates({current:'1.5.4',manual:true,fetchPage:latest,fetchJson});
  assert.equal(result.version,expected);
  assert.equal(result.status,expected==='1.5.4'?'current':'update');
 }
});

test('manifesto da 2.0.0: o updater aceita o que o script assina; chave errada não grava',()=>{
 const dir=tempDir(),version='2.0.0';
 for(const name of ['mesa-estudos-2.0.0.zip','Summa-Setup-2.0.0.exe','Summa-2.0.0-x86_64.AppImage','Summa-2.0.0.dmg'])fs.writeFileSync(path.join(dir,name),name);
 const keys=()=>crypto.generateKeyPairSync('ed25519',{publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
 const mine=keys(),commit='a'.repeat(40);
 assert.throws(()=>signNative({version,dir,commit,privateKey:keys().privateKey,publicKey:mine.publicKey}));
 assert.equal(fs.existsSync(path.join(dir,'mesa-manifest-v2.0.0.json')),false);
 const {manifestFile,signatureFile}=signNative({version,dir,commit,...mine});
 const manifest=signature.verifySignedManifest({manifestBytes:fs.readFileSync(manifestFile),signatureBytes:fs.readFileSync(signatureFile),publicKey:mine.publicKey,announcedVersion:version});
 assert.equal(manifest.dmgBytes,'Summa-2.0.0.dmg'.length);
});
