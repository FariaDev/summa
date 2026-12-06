import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,reviewShot,screenshotDirectory,seedCourse,tinyPdf,tinyPdfPages,writeConfigJson} from './helpers.mjs';

const shots=process.env.MESA_REVIEW_SHOTS?screenshotDirectory('pdf-find-clear'):'';

await withArtifacts('pdf-find-clear',async ctx=>{
 const runtime=ctx.runtime=newRuntime('pdf-find-clear');
 const course=seedCourse(runtime,'Calculus');
 fs.writeFileSync(path.join(course,'Exercises.pdf'),tinyPdfPages(2,'Find the integral - exercise'));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Calculus',name:'Calculus',path:course}]});
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 const panel=page.locator('.pdf-panel').first();
 const input=panel.locator('.pdf-find input');
 const count=panel.locator('.find-count');
 const highlights=panel.locator('.pdf-hl');
 const firstLine=panel.locator('.pdf-page').first().locator('.textLayer span').first();
 const expectCleared=async message=>{
  assert.equal(await count.textContent(),'',message);
  assert.equal(await count.isHidden(),true);
  assert.equal(await highlights.count(),0,message);
  assert.equal(await firstLine.textContent(),'Find the integral - exercise 1');
  assert.equal(await panel.locator('.pdf-find').isVisible(),true);
 };
 await firstLine.waitFor();
 await panel.locator('.find-toggle').click();
 await input.fill('integr');
 await input.press('Enter');
 await firstLine.locator('.pdf-hl').waitFor();
 assert.equal(await count.textContent(),'1/2');

 await input.press('Enter');
 await count.filter({hasText:/^2\/2$/}).waitFor();
 await input.press('Enter');
 await count.filter({hasText:/^1\/2$/}).waitFor();

 await input.press('End');
 await input.press('x');
 assert.equal(await input.inputValue(),'integrx');
 try{
  await expectCleared('editing Find removes the old results without submitting');
 }finally{
  if(shots)await reviewShot(panel,shots,'edited-query.png');
 }

 await input.fill('integr');
 await expectCleared('returning to the previous query still requires submitting');
 await input.press('Enter');
 await firstLine.locator('.pdf-hl').waitFor();
 assert.equal(await count.textContent(),'1/2');

 await input.fill('');
 await expectCleared('emptying Find removes the old results without submitting');

 const form=panel.locator('.pdf-find');
 const toggle=panel.locator('.find-toggle');
 const closeWithEscape=()=>input.press('Escape');
 const closeWithToggle=()=>toggle.click();
 for(const close of [closeWithEscape,closeWithToggle]){
  await input.fill('integr');
  await input.press('Enter');
  await panel.locator('.pdf-hl.current').waitFor();
  await close();
  await form.waitFor({state:'hidden'});
  assert.equal(await highlights.count(),0,`${close.name} removes the Find highlights`);
  assert.equal(await count.isHidden(),true);
  if(close===closeWithEscape)await toggle.click();
 }
});
console.log('pdf-find-clear-ui: PASS — nonempty edit, empty field and repeat-submit cycling');

await withArtifacts('pdf-find-across-items',async ctx=>{
 const runtime=ctx.runtime=newRuntime('pdf-find-across-items');
 const course=seedCourse(runtime,'Algorithms');
 fs.writeFileSync(path.join(course,'Find demo.pdf'),tinyPdf(['Topic: Algorithms','in practice today'],2,[16,20]));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Algorithms',name:'Algorithms',path:course}]});
 const app=ctx.app=await launchDesk({runtime});
 const panel=(await app.firstWindow()).locator('.pdf-panel').first();
 const spans=panel.locator('.textLayer span');
 const lines=['Topic: Algorithms','in practice today'];
 await spans.nth(1).waitFor();
 assert.deepEqual(await spans.allTextContents(),lines);
 await panel.locator('.find-toggle').click();
 const input=panel.locator('.pdf-find input');
 const results=[];
 for(const query of ['Algorithms in practice','Algorithms  in practice']){
  await input.fill(query);
  await input.press('Enter');
  await panel.locator('.pdf-find button:enabled').waitFor();
  const count=await panel.locator('.find-count').textContent();
  if(count)await panel.locator('.pdf-page[data-rendered]').first().waitFor();
  const highlights=await spans.evaluateAll(nodes=>nodes.map(span=>[...span.querySelectorAll('.pdf-hl')].map(mark=>mark.textContent)));
  results.push({query,count,highlights});
  assert.deepEqual(await spans.allTextContents(),lines);
 }
 assert.deepEqual(results,['Algorithms in practice','Algorithms  in practice'].map(query=>({query,count:'1/1',highlights:[['Algorithms'],['in practice']]})));
 await input.fill('Algorithms');
 assert.equal(await panel.locator('.pdf-hl').count(),0);
 assert.deepEqual(await spans.allTextContents(),lines);
});
console.log('pdf-find-across-items: PASS — single and double spaces count one hit and highlight both extracted lines');

await withArtifacts('pdf-find-page-cap',async ctx=>{
 const runtime=ctx.runtime=newRuntime('pdf-find-page-cap');
 const course=seedCourse(runtime,'Calculus');
 fs.writeFileSync(path.join(course,'Long.pdf'),tinyPdfPages(401,'Example page'));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Calculus',name:'Calculus',path:course}]});
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 const panel=page.locator('.pdf-panel').first();
 await panel.locator('.pdf-page canvas').first().waitFor();
 await panel.locator('.find-toggle').click();
 const input=panel.locator('.pdf-find input');
 const search=async number=>{
  await input.fill('Example page '+number);
  await input.press('Enter');
  await panel.locator('.pdf-find button:enabled').waitFor();
  return page.locator('#toast .toast-item').textContent();
 };
 assert.equal(await search(400),'Encontrado na página 400.');
 assert.equal(await panel.locator('.find-count').textContent(),'1/1');
 assert.equal(await search(401),'Nenhuma ocorrência nas primeiras 400 páginas. As demais não foram pesquisadas.');
 assert.equal(await panel.locator('.find-count').isHidden(),true);
});
console.log('pdf-find-page-cap: PASS — page 400 is searched and a miss reports that later pages were not searched');
