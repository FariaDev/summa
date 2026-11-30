import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,reviewShot,screenshotDirectory,seedCourse,tinyPdfPages,writeConfigJson} from './helpers.mjs';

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
});
console.log('pdf-find-clear-ui: PASS — nonempty edit, empty field and repeat-submit cycling');
