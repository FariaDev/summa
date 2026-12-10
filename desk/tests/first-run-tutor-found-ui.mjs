/* Regressão da #725: no passo Tutor da primeira abertura, a linha de estado
   ("Encontrado: …") anunciava um motor invisível como tutor disponível. A
   linha deriva da MESMA lista visível que decide o que é oferecido na janela:
   sem a lista no payload, nenhum motor é anunciado pelo fallback. O OpenCode
   é o falso dos testes que o `launchDesk` aponta. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,writeConfigJson,launchDesk,tinyPdf,freezeMotion,resizeWindow,screenshotDirectory} from './helpers.mjs';
import {settle} from './layout-measure.mjs';

const SHOT_DIR=screenshotDirectory('encontrado-725');
const clickNext=page=>page.locator('#setup-next').click();

async function walkTo(page,step){
 for(let guard=0;guard<12;guard++){
  if(await page.locator('#setup-card').getAttribute('data-step')===step)return;
  await clickNext(page);
 }
 throw new Error(`não chegou ao passo "${step}"`);
}

const tutorLine=page=>page.evaluate(()=>document.querySelector('#setup-pi')?.textContent.trim()??'');

await withArtifacts('primeira-abertura-encontrado',async ctx=>{
 const runtime=ctx.runtime=newRuntime('first-run-tutor-found');
 const vault=path.join(runtime,'vault');
 fs.mkdirSync(vault,{recursive:true});
 writeConfigJson(runtime,{runtimePath:runtime,courses:[]});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:vault}});
 const page=await app.firstWindow();
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 await freezeMotion(page);
 await resizeWindow(app,page,1440,900);

 const boot=await page.evaluate(async()=>{
  const {S}=await import('./src/state.mjs');
  return {visibleEngines:S.visibleEngines};
 });
 assert.deepEqual(boot.visibleEngines,['opencode'],'produção: só o OpenCode é visível');

 /* Payload sem a lista visível e com o motor detectado — o caminho
    dos cenários do `first-run-ui`, que injetam os fatos por `evaluate`. */
 await page.evaluate(async()=>{
  const mod=await import('./src/setup/first-run.mjs');
  await mod.enterFirstRun({needsSetup:true,detectedOpenCode:'/fake/opencode',config:{}},{});
 });
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Cálculo I');
 await walkTo(page,'folder');
 const pdfs=path.join(runtime,'pdfs','Calculo');
 fs.mkdirSync(pdfs,{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Limites.pdf'),tinyPdf('Limites',2));
 await app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},[pdfs]);
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await clickNext(page);
 await page.waitForSelector('#setup-card[data-step="tutor"]');
 await page.waitForSelector('#setup-pi[data-pi="found"]');
 await settle(page);
 await page.screenshot({path:path.join(SHOT_DIR,'tutor-encontrado.png')});

 assert.equal(await tutorLine(page),'Encontrado: OpenCode','a linha cita só o motor visível (#725)');
 assert.equal(await page.locator('#setup-tutor-actions #connect').textContent(),'Chamar o tutor','o oferecido continua sendo o OpenCode');

});
console.log('first-run-tutor-found-ui: ok');
