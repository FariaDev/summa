/* Regressão da #725: no passo Tutor da primeira abertura, a linha de estado
   ("Encontrado: …") anunciava o Claude Code como tutor disponível numa
   máquina com `claude` no PATH, embora só o OpenCode fosse oferecido
   (`visibleEngines=['opencode']` em produção, como o doctor). A linha tem de
   derivar da MESMA lista visível que decide o que é oferecido na janela —
   sem cópia paralela na primeira abertura: um payload injetado sem a lista
   (o caminho dos cenários do `first-run-ui`) não pode ressuscitar o motor
   invisível pelo fallback. O Claude é um fake com nome, no HOME falso do
   cenário (`LEARNING_DESK_CLAUDE_HOME`), e o OpenCode é o falso dos testes
   que o `launchDesk` aponta. */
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

/** HOME falso com um `claude` executável em `.local/bin`, como o de guarda dos testes. */
function fakeClaudeHome(runtime){
 const home=path.join(runtime,'claude-home');
 const bin=path.join(home,'.local','bin','claude');
 fs.mkdirSync(path.dirname(bin),{recursive:true});
 fs.writeFileSync(bin,'#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.0.77 (Claude Code)"; exit 0; fi\nexit 1\n',{mode:0o755});
 return home;
}

const tutorLine=page=>page.evaluate(()=>document.querySelector('#setup-pi')?.textContent.trim()??'');

await withArtifacts('primeira-abertura-encontrado',async ctx=>{
 const runtime=ctx.runtime=newRuntime('first-run-tutor-found');
 const vault=path.join(runtime,'vault');
 fs.mkdirSync(vault,{recursive:true});
 writeConfigJson(runtime,{runtimePath:runtime,courses:[]});
 const claudeHome=fakeClaudeHome(runtime);
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:vault,LEARNING_DESK_VISIBLE_ENGINES:'opencode',LEARNING_DESK_CLAUDE_HOME:claudeHome}});
 const page=await app.firstWindow();
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 await freezeMotion(page);
 await resizeWindow(app,page,1440,900);

 /* O fake está mesmo no PATH da detecção e a janela vê só o OpenCode: é a
    configuração de produção (`visibleEngines=['opencode']`). */
 const boot=await page.evaluate(async()=>{
  const {S}=await import('./src/state.mjs');
  return {detectedClaude:S.detected?.claude||'',visibleEngines:S.visibleEngines};
 });
 assert.match(boot.detectedClaude,/claude-home[/\\]\.local[/\\]bin[/\\]claude$/,'o Claude falso é o detectado no boot');
 assert.deepEqual(boot.visibleEngines,['opencode'],'produção: só o OpenCode é visível');

 /* Payload sem a lista visível e com os dois motores detectados — o caminho
    dos cenários do `first-run-ui`, que injetam os fatos por `evaluate`. */
 await page.evaluate(async()=>{
  const mod=await import('./src/setup/first-run.mjs');
  await mod.enterFirstRun({needsSetup:true,detectedClaude:'/fake/claude',detectedOpenCode:'/fake/opencode',config:{}},{});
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

 /* A derivação é da lista, não um corte fixo: visível dos dois, a linha cita os dois. */
 await page.evaluate(async()=>{
  const {S}=await import('./src/state.mjs');
  S.visibleEngines=['claude','opencode'];
  const {LANGUAGE_EVENT}=await import('./src/ui-text.mjs');
  window.dispatchEvent(new Event(LANGUAGE_EVENT));
 });
 await page.waitForFunction(()=>document.querySelector('#setup-pi')?.textContent.includes('Claude Code'));
 assert.equal(await tutorLine(page),'Encontrado: Claude Code, OpenCode','visível dos dois, a linha cita os dois');
});
console.log('first-run-tutor-found-ui: ok');
