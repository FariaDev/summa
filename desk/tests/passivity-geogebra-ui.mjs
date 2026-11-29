import assert from 'node:assert/strict';
import {launchDesk,newRuntime,PLOT_PNG,seedCourse,statusOnline,tutorMore,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

await withArtifacts('passivity-geogebra',async ctx=>{
 const runtime=ctx.runtime=newRuntime('passivity-geogebra');
 const course=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
 writeDeskJson(runtime,{courseId:'calc'});
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 await statusOnline(page);
 await app.evaluate(({ipcMain},dataUrl)=>{
  ipcMain.removeHandler('ggb-shot');
  ipcMain.handle('ggb-shot',()=>({dataUrl}));
 },'data:image/png;base64,'+PLOT_PNG);
 await tutorMore(page,'#more-context').click();
 await page.locator('#exercise-title').fill('Limites');
 let turns=0;
 await page.evaluate(()=>{window.passivityTestTurns=0;window.addEventListener('desk-idle',()=>window.passivityTestTurns++);});
 const settled=()=>page.waitForFunction(expected=>window.passivityTestTurns===expected,++turns);
 const ask=async()=>{
  await page.locator('#prompt').fill('e agora?');
  await page.locator('#prompt').press('Enter');
  await settled();
 };
 for(let n=0;n<3;n++)await ask();
 await page.keyboard.press('ControlOrMeta+Shift+g');
 await settled();
 assert.match(await page.locator('#messages').textContent(),/Conferir GeoGebra/);
 const notice=page.locator('#context-notice');
 for(let n=0;n<3;n++){
  await ask();
  assert.equal(await notice.isHidden(),true,'Conferir GeoGebra zera a sequência');
 }
 await ask();
 await notice.waitFor();
});
