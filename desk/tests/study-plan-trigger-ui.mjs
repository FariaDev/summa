// node tests/study-plan-trigger-ui.mjs — o gatilho do Plano na barra de cima
// tem o mesmo tamanho de texto, altura e ícone das abas Caderno e GeoGebra ao
// lado (antes herdava os 12px e a pílula de 28px dos menus da direita).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,statusOnline,freezeMotion,tinyPdf,reviewShot,screenshotDirectory,resizeWindow} from './helpers.mjs';

const out=screenshotDirectory('study-plan-trigger');
const longTask='Review derivatives, integrals and the fundamental theorem before the next workshop';
await withArtifacts('study-plan-trigger',async ctx=>{
 const runtime=ctx.runtime=newRuntime('studyplantrigger');
 const course=seedCourse(runtime,'calc');
 fs.writeFileSync(path.join(course,'Apostila.pdf'),tinyPdf('Apostila'));
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Differential and Integral Calculus for Engineering',path:course}]});
 const studyPlan={exams:[{id:'midterm',name:'Calculus midterm',date:'2099-08-21'}]};
 writeDeskJson(runtime,{courseId:'calc',uiLanguage:'en',studyPlan,courseStates:{calc:{studyPlan}}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page);
 const measure=()=>page.evaluate(()=>{
  const box=el=>{const style=getComputedStyle(el);const icon=el.querySelector('svg');return {font:style.fontSize,height:Math.round(el.getBoundingClientRect().height),icon:icon?Math.round(icon.getBoundingClientRect().width):0};};
  const ggb=[...document.querySelectorAll('#course-tabs button')].find(button=>button.querySelector('svg'));
  return {ggb:box(ggb),plan:box(document.querySelector('#study-plan-menu .study-plan-trigger'))};
 });
 const {ggb,plan}=await measure();
 await reviewShot(page.locator('header'),out,'header.png');
 assert.deepEqual(plan,ggb,'Plano matches the GeoGebra tab next to it');

 await resizeWindow(ctx.app,page,900,650);
 const trigger=page.locator('#study-plan-menu .study-plan-trigger');
 await trigger.click();
 await page.locator('#study-plan-pop [data-action="add"]').click();
 await page.locator('#study-plan-pop .study-plan-text').fill(longTask);
 await trigger.click();
 assert.match(await trigger.textContent(),new RegExp(longTask),'the long task is current');
 await reviewShot(page,out,'long-task-900x650.png');

 const unavailable=await page.locator('#course-tabs').evaluate(tabs=>{
  const header=tabs.closest('header').getBoundingClientRect();
  const strip=tabs.getBoundingClientRect();
  const buttons=[...tabs.querySelectorAll('button')].filter(button=>button.getClientRects().length);
  return buttons.flatMap(button=>{
   const {left,right,top,bottom}=button.getBoundingClientRect();
   const hit=document.elementFromPoint((left+right)/2,(top+bottom)/2)?.closest('button');
   const inside=left>=Math.max(header.left,strip.left)&&right<=Math.min(header.right,strip.right)&&top>=header.top&&bottom<=header.bottom;
   return inside&&hit===button&&!button.disabled?[]:[`${button.textContent.trim()}: ${inside?'visible':'clipped'}, center hits ${hit?.classList.contains('study-plan-trigger')?'Plan':hit?.textContent.trim()||'no button'}`];
  });
 });
 for(const selector of ['#review-tab','.ggb-tab','#livros-tab']){
  assert.equal(await page.locator(selector).isVisible(),true,`${selector} remains on the compact header`);
 }

 await trigger.click();
 const pop=page.locator('#study-plan-pop');
 await pop.waitFor({state:'visible'});
 assert.equal(await pop.locator('[data-action="exam-edit"],[data-action="exam-delete"]').count(),2);
 const row=await pop.locator('.study-plan-row').boundingBox();
 await page.mouse.move(row.x+12,row.y+row.height/2);
 await reviewShot(page,out,'open-plan-900x650.png');
 const popover=await pop.evaluate(el=>{
  const {left,right,top,bottom}=el.getBoundingClientRect();
  const inside=left>=0&&right<=innerWidth&&top>=0&&bottom<=innerHeight;
  const missed=[...el.querySelectorAll('button:not(:disabled)')].filter(button=>{
   const {x,y,width,height}=button.getBoundingClientRect();
   return document.elementFromPoint(x+width/2,y+height/2)?.closest('button')!==button;
  }).map(button=>button.dataset.action);
  return {inside,missed,bounds:`${left},${top}–${right},${bottom} in ${innerWidth}×${innerHeight}`};
 });
 assert.ok(popover.inside&&!popover.missed.length,`Plan popover and its buttons fit: ${JSON.stringify(popover)}`);
 console.log(`Plan popover fits and its buttons receive clicks: ${popover.bounds}`);
 await trigger.click();

 assert.deepEqual(unavailable,[],'all header tabs fit and receive clicks at 900×650 with a long Plan task');
 await page.mouse.move(1,100);
 await trigger.hover();
 await page.locator('.tip:not([hidden])',{hasText:longTask}).waitFor({state:'visible',timeout:5000});
 /* Com o Plano aberto, o balão não cobre o cabeçalho do próprio popover. */
 await trigger.click();
 await page.waitForFunction(()=>document.querySelector('.study-plan-trigger')?.getAttribute('aria-expanded')==='true');
 await page.mouse.move(1,300);
 await trigger.hover();
 await page.waitForTimeout(900); // espera fixa: o balão nasce 150ms depois (DELAY do tooltip.mjs); aqui o certo é ele não nascer, e não há evento de "não apareceu"
 await page.waitForFunction(()=>![...document.querySelectorAll('.tip')].some(tip=>!tip.hidden&&tip.getClientRects().length&&getComputedStyle(tip).visibility!=='hidden'&&getComputedStyle(tip).opacity!=='0'),undefined,{timeout:5000});
 await trigger.click();
});
console.log('study-plan-trigger-ui: PASS — Plano com texto, altura e ícone iguais aos da aba GeoGebra; abas clicáveis com tarefa longa');
