// node tests/conferir-global-ui.mjs — a chave do atalho global do Conferir, na janela.
// Desligada por padrão; ligar vale na hora (grava `conferirGlobal` no desk.json
// e o host responde registrado) e Cancelar nas Configurações não desfaz; o
// rótulo traz o atalho do sistema; desligar grava de volta. O registro de
// verdade fica de fora: em teste o host usa um `globalShortcut` de mentira
// (o CI não pode tomar atalhos da máquina). A lógica do registro tem teste
// próprio em conferir-global-shortcut.test.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,statusOnline,freezeMotion,resizeWindow,captureFixtureEnv} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('conferir-global',async ctx=>{
 const runtime=ctx.runtime=newRuntime('conferir-global');
 const course=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc'});
 const desk=()=>{try{return JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8'));}catch{return {};}};
 const app=ctx.app=await launchDesk({runtime,env:captureFixtureEnv(runtime)});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await resizeWindow(app,page,1440,900);
 await statusOnline(page);
 await freezeMotion(page);

 const open=async()=>{
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
  await page.locator('#settings-tab-pastas').click();
  await page.locator('#cfg-conferir-global').waitFor({state:'visible'});
 };
 const cancel=async()=>{
  await page.locator('#settings-dialog button[value="cancel"]').last().click();
  await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 };

 await open();
 assert.equal(await page.locator('#cfg-conferir-global').isChecked(),false,'desligado por padrão');
 const shortcut=process.platform==='darwin'?'⌘⇧C':'Ctrl+Shift+C';
 assert.match(await page.locator('#cfg-conferir-global-label').textContent(),new RegExp(shortcut.replace(/[+]/g,'\\+')),'o rótulo traz o atalho do sistema');
 assert.equal((await page.evaluate(()=>window.desk.conferirGlobalGet())).enabled,false,'o host começa desligado');

 await page.locator('#cfg-conferir-global').check();
 await pollUntil(()=>desk().conferirGlobal,value=>value===true,{timeout:5000,what:'conferirGlobal ligado no desk.json'});
 assert.deepEqual(await page.evaluate(()=>window.desk.conferirGlobalGet()),{enabled:true,registered:true,captureAvailable:true,accelerator:'CommandOrControl+Shift+C'},'o host registra o atalho');
 await cancel();
 assert.equal(desk().conferirGlobal,true,'Cancelar não desfaz: a chave vale na hora');

 await open();
 assert.equal(await page.locator('#cfg-conferir-global').isChecked(),true,'reaberto, continua ligado');
 await page.locator('#cfg-conferir-global').uncheck();
 await pollUntil(()=>desk().conferirGlobal,value=>value===false,{timeout:5000,what:'conferirGlobal desligado no desk.json'});
 await cancel();
 assert.deepEqual(errors,[],'sem erros na página');
 console.log('conferir-global-ui: ok');
});
