// Atalho global do Conferir: liga só quando pedido, solta ao desligar e avisa
// quando outro programa já tem a combinação.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {ACCELERATOR,createConferirGlobalShortcut,registerConferirGlobalHost}=require('../conferir-global-shortcut.cjs');

/* Fake com nome do `globalShortcut` do Electron: guarda os registros e deixa
   simular a combinação tomada por outro programa. */
function fakeGlobalShortcut({taken=false,throws=false}={}){
 const live=new Map();
 return {
  live,
  register(accelerator,callback){if(throws)throw new Error('ocupado');if(taken)return false;live.set(accelerator,callback);return true;},
  unregister(accelerator){live.delete(accelerator);},
 };
}
function fakeIpcMain(){
 const handlers=new Map();
 return {handlers,handle(channel,listener){handlers.set(channel,listener);}};
}
const nativeCapture=()=>true;

test('desligado por padrão: nada é registrado',()=>{
 const globalShortcut=fakeGlobalShortcut();
 const shortcut=createConferirGlobalShortcut({globalShortcut,captureAvailable:nativeCapture,onTrigger:()=>{}});
 assert.deepEqual(shortcut.apply(false),{enabled:false,registered:false,captureAvailable:true,accelerator:ACCELERATOR});
 assert.equal(globalShortcut.live.size,0);
});

test('ligado: registra ⌘⇧C / Ctrl+Shift+C e o atalho chama o Conferir',()=>{
 const globalShortcut=fakeGlobalShortcut();
 let calls=0;
 const shortcut=createConferirGlobalShortcut({globalShortcut,captureAvailable:nativeCapture,onTrigger:()=>{calls+=1;}});
 assert.deepEqual(shortcut.apply(true),{enabled:true,registered:true,captureAvailable:true,accelerator:'CommandOrControl+Shift+C'});
 globalShortcut.live.get(ACCELERATOR)();
 assert.equal(calls,1);
});

test('ligar duas vezes não registra de novo; desligar solta o atalho',()=>{
 const globalShortcut=fakeGlobalShortcut();
 let registers=0;
 const counted={...globalShortcut,register:(a,c)=>{registers+=1;return globalShortcut.register(a,c);}};
 const shortcut=createConferirGlobalShortcut({globalShortcut:counted,captureAvailable:nativeCapture,onTrigger:()=>{}});
 shortcut.apply(true);shortcut.apply(true);
 assert.equal(registers,1);
 shortcut.apply(false);
 assert.equal(globalShortcut.live.size,0);
});

test('combinação tomada por outro programa: fica ligado e avisa que não registrou',()=>{
 for(const fake of [fakeGlobalShortcut({taken:true}),fakeGlobalShortcut({throws:true})]){
  const shortcut=createConferirGlobalShortcut({globalShortcut:fake,captureAvailable:nativeCapture,onTrigger:()=>{}});
  assert.deepEqual(shortcut.apply(true),{enabled:true,registered:false,captureAvailable:true,accelerator:ACCELERATOR});
 }
});

test('dispose solta o atalho ao sair do app',()=>{
 const globalShortcut=fakeGlobalShortcut();
 const shortcut=createConferirGlobalShortcut({globalShortcut,captureAvailable:nativeCapture,onTrigger:()=>{}});
 shortcut.apply(true);
 shortcut.dispose();
 assert.equal(globalShortcut.live.size,0);
});

test('host: começa pelo valor salvo, grava a escolha e recusa o que não é booleano',async()=>{
 const ipcMain=fakeIpcMain(),globalShortcut=fakeGlobalShortcut();
 let stored=false;
 const shortcut=createConferirGlobalShortcut({globalShortcut,captureAvailable:nativeCapture,onTrigger:()=>{}});
 const host=registerConferirGlobalHost({registrar: ipcMain,shortcut,saved:()=>stored,save:value=>{stored=value;}});
 assert.equal(host.start().enabled,false);
 assert.equal((await ipcMain.handlers.get('conferir-global-get')()).enabled,false);
 const on=await ipcMain.handlers.get('conferir-global-set')(null,true);
 assert.equal(stored,true);
 assert.deepEqual(on,{enabled:true,registered:true,captureAvailable:true,accelerator:ACCELERATOR});
 assert.deepEqual(await ipcMain.handlers.get('conferir-global-get')(),on);
 assert.throws(()=>ipcMain.handlers.get('conferir-global-set')(null,'sim'),/esperava true ou false, recebi "sim"/);
});

test('sem captura, nem a preferência salva nem o IPC tomam o atalho; o Ambitus o reativa',()=>{
 const ipcMain=fakeIpcMain(),globalShortcut=fakeGlobalShortcut();
 let stored=true,ambitusLinked=false,calls=0;
 const shortcut=createConferirGlobalShortcut({globalShortcut,captureAvailable:()=>ambitusLinked,onTrigger:()=>{calls+=1;}});
 const host=registerConferirGlobalHost({registrar: ipcMain,shortcut,saved:()=>stored,save:value=>{stored=value;}});
 assert.equal(host.start().registered,false);
 assert.equal(globalShortcut.live.size,0);
 assert.equal(ipcMain.handlers.get('conferir-global-set')(null,true).registered,false);
 assert.equal(stored,true);

 ambitusLinked=true;
 assert.equal(host.start().registered,true);
 const trigger=globalShortcut.live.get(ACCELERATOR);
 trigger();
 assert.equal(calls,1);

 ambitusLinked=false;
 assert.equal(host.start().registered,false);
 assert.equal(globalShortcut.live.size,0);
 trigger();
 assert.equal(calls,1);
 assert.equal(stored,true);
});
