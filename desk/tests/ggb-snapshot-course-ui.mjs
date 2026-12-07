import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DESK,launchDesk,newRuntime,pageWindow,screenshotDirectory,seedCourse,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('ggb-snapshot-course',async ctx=>{
 const runtime=ctx.runtime=newRuntime('ggb-snapshot-course');
 const calc=seedCourse(runtime,'calc'),geo=seedCourse(runtime,'geo');
 const geoSnapshot=Buffer.from(JSON.stringify([['Geo','2']])).toString('base64');
 const cache=path.join(runtime,'ggb');
 fs.mkdirSync(cache,{recursive:true});
 fs.writeFileSync(path.join(cache,'geo.b64'),geoSnapshot);
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[
  {id:'calc',name:'Cálculo',path:calc},{id:'geo',name:'Geometria',path:geo},
 ]});
 writeDeskJson(runtime,{courseId:'calc'});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_DESK_GGB_PAGE:path.join(DESK,'tests/fixtures/fake-ggb.html')}});
 const page=await app.firstWindow(),win=await pageWindow(app,page);
 const inApplet=code=>win.evaluate((bw,source)=>{
  const view=bw.contentView.children.find(child=>child.webContents&&child.webContents!==bw.webContents);
  return view?.webContents.executeJavaScript(source);
 },code);
 const ready=id=>page.waitForFunction(async course=>{
  const {S}=await import('./src/state.mjs');
  return S.currentCourseId===course&&S.connected&&!S.connecting&&!S.switching;
 },id,{timeout:30000});
 await ready('calc');
 await page.locator('.ggb-tab').click();
 await pollUntil(()=>inApplet('window.__ggbReady===true'),Boolean,{timeout:15000,what:'applet pronto'});
 assert.equal(await inApplet('window.ggbApplet.evalCommand("Calc=1")'),true);
 await win.evaluate(bw=>{
  const {webContents}=bw.contentView.children.find(child=>child.webContents&&child.webContents!==bw.webContents);
  const execute=webContents.executeJavaScript;
  webContents.executeJavaScript=async function pauseNextSnapshot(code,...args){
   if(!code.includes('typeof window.ggbApplet.getBase64'))return execute.call(this,code,...args);
   webContents.executeJavaScript=execute;
   const snapshot=await execute.call(this,code,...args);
   return new Promise(resolve=>{bw.releaseGgbSnapshot=()=>resolve(snapshot);});
  };
 });
 await page.evaluate(()=>{window.pendingGgbSnapshot=window.desk.ggbSnapshot();});
 await pollUntil(()=>win.evaluate(bw=>typeof bw.releaseGgbSnapshot==='function'),Boolean,{timeout:15000,what:'captura de Cálculo retida'});
 await page.evaluate(()=>window.desk.ggbShow({visible:false}));
 await page.locator('#course-tabs button[data-id="geo"]').click();
 await ready('geo');
 const savedGeo=()=>fs.readFileSync(path.join(cache,'geo.b64'),'utf8');
 assert.equal(savedGeo(),geoSnapshot,'a navegação sozinha preserva Geometria');
 await win.evaluate(bw=>bw.releaseGgbSnapshot());
 const late=await page.evaluate(()=>window.pendingGgbSnapshot);
 const snapshotOnDisk=savedGeo();
 await inApplet('window.ggbApplet.deleteObject("Calc")');
 await page.locator('.ggb-tab').click();
 const names=await pollUntil(()=>inApplet('window.ggbApplet.getAllObjectNames()'),Boolean,{timeout:15000,what:'quadro restaurado'});
 if(process.env.MESA_REVIEW_SHOTS){
  const dataUrl=await page.evaluate(async()=>(await window.desk.ggbShot()).dataUrl);
  const file=path.join(screenshotDirectory('ggb-snapshot-course'),'geometria.png');
  fs.writeFileSync(file,Buffer.from(dataUrl.split(',')[1],'base64'));
  console.log('captura:',file);
 }
 assert.equal(snapshotOnDisk,geoSnapshot,'a captura atrasada não grava Cálculo em Geometria');
 assert.equal(late.saved,true,'a captura atrasada ainda é salva na matéria de origem');
 assert.equal(names,'Geo');
 await page.locator('#course-tabs button[data-id="calc"]').click();
 await ready('calc');
 await inApplet('window.ggbApplet.deleteObject("Geo")');
 await page.locator('.ggb-tab').click();
 const calcNames=await pollUntil(()=>inApplet('window.ggbApplet.getAllObjectNames()'),Boolean,{timeout:15000,what:'quadro de Cálculo restaurado'});
 assert.equal(calcNames,'Calc');
 assert.equal(fs.readFileSync(path.join(cache,'calc.b64'),'utf8'),Buffer.from(JSON.stringify([['Calc','1']])).toString('base64'));
 if(process.env.MESA_REVIEW_SHOTS){
  const dataUrl=await page.evaluate(async()=>(await window.desk.ggbShot()).dataUrl);
  const file=path.join(screenshotDirectory('ggb-snapshot-course'),'calculo.png');
  fs.writeFileSync(file,Buffer.from(dataUrl.split(',')[1],'base64'));
  console.log('captura:',file);
 }
});
