import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,tinyPdf,statusOnline,setTheme,freezeMotion,resizeWindow,screenshotDirectory,reviewShot} from './helpers.mjs';
import {settle} from './layout-measure.mjs';

/* #578: a 900px com o chat aberto, dois leitores ficavam com ~254px cada e o
   texto do PDF (corpo 10pt em página Letter: 4,2px renderizados) ilegível.
   Medido no app real (PDF de corpo 10pt, página 612pt): leitor de 354px →
   5,8px de texto (leitura esforçada nas capturas); 444px → 7,3px (legível);
   504px → 8,3px. O piso de leitura é 440px, onde o corpo de 10pt passa de
   7px. Abaixo de 2×440+1px de grade, a Mesa mostra um leitor só (o outro
   recolhido na faixa `#support-restore` que já existia); alargou, os dois
   voltam; a escolha de Configurações (um leitor só) manda. */

const MINIMO=440;
const SHOT_DIR=screenshotDirectory('leitor-estreito-578');

/* Leitores de leitura à vista: sem o escondido pelo apoio, sem a faixa de
   minimizado (34px não é leitura). */
async function leitoresVisiveis(page){
 return page.evaluate(()=>{
  return [...document.querySelectorAll('#pdf-grid .pdf-panel')]
   .filter(el=>!el.hidden&&!el.classList.contains('minimized')&&el.getClientRects().length)
   .map(el=>Math.round(el.getBoundingClientRect().width*10)/10);
 });
}

async function assertLeitores(page,label,count){
 await settle(page);
 const widths=await leitoresVisiveis(page);
 assert.equal(widths.length,count,`${label}: ${count} leitor(es) à vista (medido: ${widths.join(', ')})`);
 for(const width of widths)assert.ok(width>=MINIMO,`${label}: leitor visível com ${width}px >= ${MINIMO}px do piso de leitura`);
 return widths;
}

async function shotsNosDoisTemas(page,base){
 await setTheme(page,'light');
 await reviewShot(page,SHOT_DIR,`${base}-claro.png`);
 await setTheme(page,'dark');
 await reviewShot(page,SHOT_DIR,`${base}-escuro.png`);
 await setTheme(page,'light');
}

/* PDF comum de verdade (corpo 10pt, página Letter) para as capturas mostrarem
   a leitura, não só a largura. */
const CORPO=tinyPdf([
 'Attention is all you need for a transformer architecture that relies entirely on attention mechanisms',
 'The encoder and decoder share a common architecture and we stack identical layers with residual connections',
 'In this work we study the fundamental theorem of algebra and the way polynomials factor over the complex numbers',
 'Multi-head attention allows the model to jointly attend to information from different representation subspaces',
 'Position-wise feed-forward networks are applied identically to each position with two linear transformations',
 'We present a new architecture that dispenses with recurrence and convolutions in favor of self-attention alone',
 'Dropout is applied to the output of each sub-layer and to the embeddings with a probability of ten percent',
 'The learning rate schedule warms up linearly for the first steps and then decays proportional to the inverse square root',
],24,Array(24).fill(10));

await withArtifacts('leitor-estreito',async ctx=>{
 const runtime=ctx.runtime=newRuntime('leitor-estreito'),course=seedCourse(runtime,'Test');
 fs.writeFileSync(path.join(course,'Limites.pdf'),CORPO);
 fs.writeFileSync(path.join(course,'Formulario.pdf'),CORPO);
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Teste',path:course}],desk:{pinnedExtensions:false}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page);

 /* Capturas de evidência nos dois estados, antes das asserções. */
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await settle(page);
 await shotsNosDoisTemas(page,'900');
 await resizeWindow(ctx.app,page,1400,650,{content:true});
 await settle(page);
 await shotsNosDoisTemas(page,'1400');

 /* Estreito: um leitor só, o chat aberto, e o outro na faixa que já existia. */
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await assertLeitores(page,'900px dois leitores configurados',1);
 const sidebar=await page.locator('#sidebar').evaluate(el=>Math.round(el.getBoundingClientRect().width));
 assert.ok(sidebar>=310,`900px: o chat continua aberto (coluna de ${sidebar}px)`);
 assert.equal(await page.locator('#support-restore').isVisible(),true,'900px: a faixa de reabrir o segundo leitor está à vista');

 /* A faixa reabre os dois pelo controle que já existia, mesmo estreito. */
 await page.locator('#support-restore').click();
 await page.waitForFunction(()=>[...document.querySelectorAll('#pdf-grid .pdf-panel')].filter(el=>!el.hidden&&el.getClientRects().length).length===2,{timeout:10000});
 await settle(page);

 /* Alargou: os dois voltam (e a insistência manual é esquecida ao alargar). */
 await resizeWindow(ctx.app,page,1400,650,{content:true});
 await assertLeitores(page,'1400px depois da faixa',2);
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await assertLeitores(page,'900px de novo',1);
 await resizeWindow(ctx.app,page,1400,650,{content:true});
 await assertLeitores(page,'1400px final',2);

 /* Contexto (#578): recolhido só pela largura, o segundo PDF continua
    contado no "Vai junto" — o que tira é o recolher de propósito. */
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await assertLeitores(page,'900px contexto',1);
 assert.match(await page.locator('#context-summary').textContent(),/\+1/,'900px: o segundo PDF continua contado no "+1"');

 /* Reinício a 900px: o recolhimento transitório não virou escolha gravada —
    a 900px recolhe de novo e a 1400px os dois estão de volta. */
 await ctx.app.close();ctx.app=null;
 ctx.app=await launchDesk({runtime});
 const page2=await ctx.app.firstWindow();page2.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page2);
 await page2.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page2);
 await resizeWindow(ctx.app,page2,900,650,{content:true});
 await assertLeitores(page2,'900px depois do reinício',1);
 await resizeWindow(ctx.app,page2,1400,650,{content:true});
 await assertLeitores(page2,'1400px depois do reinício',2);

 /* Recolher manual a 1400px, estreitar e UM clique na faixa reabre os dois:
    o clique insiste mesmo partindo de `open=false` (revisão da #597). */
 await page2.locator('#study-menu .nav-trigger').click();
 await page2.locator('#reference-toggle').click();
 await page2.keyboard.press('Escape');
 await assertLeitores(page2,'1400px recolhido manual',1);
 await resizeWindow(ctx.app,page2,900,650,{content:true});
 await assertLeitores(page2,'900px recolhido manual',1);
 await page2.locator('#support-restore').click();
 await page2.waitForFunction(()=>[...document.querySelectorAll('#pdf-grid .pdf-panel')].filter(el=>!el.hidden&&el.getClientRects().length).length===2,{timeout:10000});
 await settle(page2);
 assert.deepEqual(errors,[]);
 console.log('PASS: 900px mostra um leitor legível e 1400px devolve os dois');
});

await withArtifacts('leitor-estreito-um',async ctx=>{
 /* A escolha explícita de Configurações → um leitor só continua mandando. */
 const runtime=ctx.runtime=newRuntime('leitor-estreito-um'),course=seedCourse(runtime,'Test');
 fs.writeFileSync(path.join(course,'Lista.pdf'),tinyPdf('Only one reader'));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Teste',path:course}],desk:{panels:[{label:'Lista',prefer:['Lista']}],pinnedExtensions:false}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page);
 for(const width of [900,1400]){
  await resizeWindow(ctx.app,page,width,650,{content:true});
  await assertLeitores(page,`${width}px um leitor configurado`,1);
  assert.equal(await page.locator('#support-restore').isVisible(),false,`${width}px: sem faixa de segundo leitor para reabrir`);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: um leitor nas Configurações fica um só a 900px e a 1400px');
});

console.log('shots em',SHOT_DIR);
