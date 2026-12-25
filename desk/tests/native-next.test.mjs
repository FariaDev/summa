import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
const {registerUpdateHost}=require('../update-host.cjs');

test('só a partir da 2 é o app nativo',()=>{
 for(const [version,expected] of [['1.5.3',false],['1.6.0',false],['2.0.0',true],['v2.1.0',true],['10.0.0',true],['',false]])assert.equal(isNativeVersion(version),expected,version);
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
 await openAfterExit({exe:'C:\\x y\\summa.exe',pid:42,env:{},spawnFn});
 assert.match(calls[0].args.at(-1),/^Wait-Process -Id 42 .*Start-Process -FilePath \$env:SUMMA_NATIVE_EXE$/);
 assert.equal(calls[0].options.env.SUMMA_NATIVE_EXE,'C:\\x y\\summa.exe');
 assert.equal(calls[0].options.detached,true);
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
  assert.equal(updater.readCache(path.join(input.runtime,'update.json')).installerPending,undefined);
 }
});

test('zip e clone recusam a 2.0.0 antes do lock e do worker',async()=>{
 const runtime=tempDir();
 updater.writeCache(path.join(runtime,'update.json'),{release:{at:Date.now(),version:'2.0.0',notes:'',url:''}});
 const ipcMain=fakeIpcMain();
 registerUpdateHost({dialog:fakeDialogConfirming(),registrar:ipcMain,shell:fakeShell(),runtime,deskDir:runtime,logFile:path.join(runtime,'desk.log'),testMode:false,platform:'linux',env:{},
  app:{isPackaged:true,hasSingleInstanceLock:()=>true,getVersion:()=>'1.6.0'},config:()=>({}),win:()=>null,appendLog(){},
  toolHost:{state:()=>({}),persist(){},isBusy:()=>false,hasBridge:()=>false,relink(){}}});
 await assert.rejects(ipcMain.invoke('update-apply'),/err\.update\.nativeNeedsInstaller/);
 assert.equal(fs.existsSync(path.join(runtime,'update.lock')),false);
});
