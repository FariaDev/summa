import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {launchDesk,newRuntime,seedCourse,sizedPdfPages,withArtifacts,writeConfigJson} from './helpers.mjs';

await withArtifacts('pdf-find-ime',async ctx=>{
 const runtime=ctx.runtime=newRuntime('pdf-find-ime');
 const course=seedCourse(runtime,'Calculus');
 fs.writeFileSync(path.join(course,'Sample.pdf'),sizedPdfPages([{text:'Sample PDF - page 1'},{text:'The integral is on page 2'}]));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Calculus',name:'Calculus',path:course}]});
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 const panel=page.locator('.pdf-panel').first();
 const form=panel.locator('.pdf-find');
 const input=form.locator('input');
 const term='integral';
 await panel.locator('.pdf-page').first().locator('.textLayer span').waitFor();
 await panel.locator('.find-toggle').click();
 await input.evaluate(el=>{
  el.addEventListener('keydown',event=>{
   if(event.key==='Enter')el.dataset.enterComposing=String(event.isTrusted&&event.isComposing);
  });
  el.closest('form').addEventListener('submit',()=>{el.dataset.submitted='true';});
 });

 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Input.imeSetComposition',{text:term,selectionStart:term.length,selectionEnd:term.length});
 await page.keyboard.press('Enter');
 assert.equal(await input.getAttribute('data-enter-composing'),'true','Chromium delivered a trusted composing Enter');
 assert.equal(await input.getAttribute('data-submitted'),null,'composing Enter does not submit PDF Find');

 await cdp.send('Input.insertText',{text:term});
 assert.equal(await input.inputValue(),term,'committing keeps the query in the field');
 assert.equal(await input.getAttribute('data-submitted'),null,'committing text does not submit PDF Find');
 await input.press('Enter');
 await panel.locator('.pdf-page').nth(1).locator('.pdf-hl.current').waitFor();
 assert.equal(await form.locator('.find-count').textContent(),'1/1','ordinary Enter finds the match on page 2');
});
console.log('pdf-find-ime-ui: PASS — composing Enter does not submit; ordinary Enter finds the committed text');
