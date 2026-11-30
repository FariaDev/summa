// Enter da busca no PDF não prende na primeira ocorrência quando elas ficam no
// pé de uma página alta seguida de uma curta (#320): centrar a ocorrência punha
// o centro do leitor mais perto da página curta, e o passo seguinte partia dela.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,seedCourse,sizedPdfPages,writeConfigJson} from './helpers.mjs';

await withArtifacts('pdf-find-tall-page',async ctx=>{
 const runtime=ctx.runtime=newRuntime('pdf-find-tall-page');
 const course=seedCourse(runtime,'Calculus');
 fs.writeFileSync(path.join(course,'Tall.pdf'),sizedPdfPages([
  {text:'integral, integral and integral -',height:2400,y:40},
  {text:'fim',height:160,y:80}
 ]));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Calculus',name:'Calculus',path:course}]});
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 const panel=page.locator('.pdf-panel').first();
 const input=panel.locator('.pdf-find input');
 const seen=[],want=[];
 const step=async(count,nth)=>{
  await input.press('Enter');
  const goal=JSON.stringify({count,nth});
  await page.waitForFunction(({goal})=>{
   const el=document.querySelector('.pdf-panel');
   const state={count:el.querySelector('.find-count').textContent,nth:el.querySelector('.pdf-hl.current')?.dataset.findNth??null};
   return JSON.stringify(state)===goal;
  },{goal},{timeout:5000}).catch(()=>{});
  seen.push(await panel.evaluate(el=>({count:el.querySelector('.find-count').textContent,nth:el.querySelector('.pdf-hl.current')?.dataset.findNth??null})));
  want.push({count,nth});
 };
 await panel.locator('.pdf-page').first().locator('.textLayer span').first().waitFor();
 await panel.locator('.find-toggle').click();
 await input.fill('integral');
 await step('1/3','0');
 await step('2/3','1');
 await step('3/3','2');
 await step('1/3','0');
 assert.deepEqual(seen,want,'Enter anda 1→2→3→1 mesmo com o centro do leitor sobre a página curta');
});
console.log('pdf-find-tall-page-ui: PASS — Enter steps through matches at the foot of a tall page');
