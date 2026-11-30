// Enter e Shift+Enter da busca no PDF andam ocorrência a ocorrência, inclusive
// entre as várias de uma mesma página (TASK-179: três "integral" numa linha
// mostravam 1/3 e o Enter não saía da primeira).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,reviewShot,screenshotDirectory,seedCourse,tinyPdfPages,writeConfigJson} from './helpers.mjs';

const shots=process.env.MESA_REVIEW_SHOTS?screenshotDirectory('pdf-find-step'):'';

await withArtifacts('pdf-find-step',async ctx=>{
 const runtime=ctx.runtime=newRuntime('pdf-find-step');
 const course=seedCourse(runtime,'Calculus');
 fs.writeFileSync(path.join(course,'Integrals.pdf'),tinyPdfPages(2,'integral, integral and integral -'));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Calculus',name:'Calculus',path:course}]});
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 const panel=page.locator('.pdf-panel').first();
 const input=panel.locator('.pdf-find input');
 await panel.evaluate(el=>{el.findStepState=()=>({
  count:el.querySelector('.find-count').textContent,
  current:[...el.querySelectorAll('.pdf-hl.current')].map(mark=>`p${[...el.querySelectorAll('.pdf-page')].indexOf(mark.closest('.pdf-page'))+1}#${mark.dataset.findNth}`)
 });});
 const handle=await panel.elementHandle();
 // Junta o que cada tecla mostrou e compara a sequência inteira no fim: o
 // relato era o contador parado em 1/N com o Enter.
 const seen=[],want=[];
 const step=async(key,count,current,shot)=>{
  await input.press(key);
  const target={count,current:[current]};
  await page.waitForFunction(({el,goal})=>JSON.stringify(el.findStepState())===goal,{el:handle,goal:JSON.stringify(target)},{timeout:5000}).catch(()=>{});
  if(shot&&shots)await reviewShot(panel,shots,shot);
  seen.push({key,...await panel.evaluate(el=>el.findStepState())});want.push({key,...target});
 };
 await panel.locator('.pdf-page').first().locator('.textLayer span').first().waitFor();
 await panel.locator('.find-toggle').click();
 await input.fill('integral');
 await step('Enter','1/6','p1#0','1-first.png');
 await step('Enter','2/6','p1#1','2-second.png');
 await step('Enter','3/6','p1#2','3-third.png');
 await step('Enter','4/6','p2#0');
 await step('Shift+Enter','3/6','p1#2');
 await step('Shift+Enter','2/6','p1#1');
 await step('Shift+Enter','1/6','p1#0');
 await step('Shift+Enter','6/6','p2#2');
 await step('Enter','1/6','p1#0');
 assert.deepEqual(seen,want,'Enter/Shift+Enter visitam cada ocorrência, com uma só marcada como atual');
 assert.equal(await panel.locator('.pdf-hl').count(),6,'todas as ocorrências seguem destacadas');
});
console.log('pdf-find-step-ui: PASS — Enter/Shift+Enter visit each same-page match in order, one current mark');
