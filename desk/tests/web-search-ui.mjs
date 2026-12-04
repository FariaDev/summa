import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DESK,launchDesk,newRuntime,seedCourse,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

/* Busca na web do tutor: desligada por padrão, ligada em Configurações → Recursos
   da mesa, gravada fora do config.json e lembrada ao reabrir. */
await withArtifacts('web-search',async ctx=>{
 const runtime=ctx.runtime=newRuntime('web-search');
 const course=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
 writeDeskJson(runtime,{courseId:'calc'});
 ctx.app=await launchDesk({runtime,opencode:false,env:{LEARNING_VAULT:runtime,
  LEARNING_DESK_CLAUDE_SDK_FACTORY:path.join(DESK,'tests/fixtures/claude-sdk-fake.mjs')}});
 const page=await ctx.app.firstWindow();
 await statusOnline(page);
 const disk=()=>JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8'));
 const openFeatures=async()=>{
  await page.keyboard.press('ControlOrMeta+,');
  await page.locator('#settings-tab-mesa').click();
  return page.locator('#cfg-web-search');
 };
 let toggle=await openFeatures();
 assert.equal(await toggle.isChecked(),false,'desligada por padrão');
 assert.equal(await page.locator('#settings-save').isDisabled(),false);
 await toggle.check();
 await page.locator('#settings-save').click();
 await page.locator('#settings-dialog').waitFor({state:'hidden'});
 assert.equal(disk().webSearch,true);
 assert.equal(JSON.parse(fs.readFileSync(path.join(runtime,'config.json'),'utf8')).desk?.webSearch,undefined,'fora do config.json');
 toggle=await openFeatures();
 assert.equal(await toggle.isChecked(),true,'lembra ao reabrir');
 await toggle.uncheck();
 await page.locator('#settings-save').click();
 await page.locator('#settings-dialog').waitFor({state:'hidden'});
 assert.equal(disk().webSearch,false);
 console.log('web-search: padrão desligado, liga e desliga em Configurações e fica fora do config.json');
});
