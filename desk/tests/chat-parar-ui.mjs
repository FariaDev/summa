// Chat depois do Parar (auditoria UI/UX rodada 4, achado 3): a resposta
// parada no meio da palavra ganhava a cabeça "Você parou…" do diário sob a
// fala parcial — a mesma marca article.work do turno parado, sem texto novo.
// Antes do conserto o stream sem passos destruía o segmento e a resposta
// cortada parecia falha do tutor. Só o motor falso, em runtime sintético.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,statusOnline,resizeWindow,tinyPdf} from './helpers.mjs';

await withArtifacts('chat-parar',async ctx=>{
 const runtime=ctx.runtime=newRuntime('chat-parar');
 const course=seedCourse(runtime,'calc');
 const pdf=path.join(course,'Limites.pdf');
 fs.writeFileSync(pdf,tinyPdf('Limites e derivadas'));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',courseStates:{calc:{pdfs:[{path:pdf,page:1}],study:{title:'',xopp:''}}}});
 ctx.app=await launchDesk({runtime,env:{FAKE_OPENCODE_STREAM:'long',FAKE_OPENCODE_STREAM_DELTAS:'2000',FAKE_OPENCODE_STREAM_DELTA_MS:'50'}});
 const page=await ctx.app.firstWindow();
 await resizeWindow(ctx.app,page,1400,900);
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});
 await page.locator('#prompt').fill('stream longo sobre limites');
 await page.locator('#send').click();
 await page.waitForFunction(()=>!document.querySelector('#stop')?.hidden,undefined,{timeout:30000});
 await page.waitForFunction(()=>(document.querySelector('.message.assistant .body')?.textContent||'').length>200,undefined,{timeout:30000});
 await page.locator('#stop').click({timeout:60000});
 /* A marca chega no fecho do turno (desk-stop líquido) e fica sob a fala. */
 await page.waitForFunction(()=>{
  const work=[...document.querySelectorAll('article.work .work-title')].at(-1);
  return /Você parou/.test(work?.textContent||'');
 },undefined,{timeout:30000});
 const mark=await page.evaluate(()=>{
  const bubble=document.querySelector('.message.assistant');
  const work=[...document.querySelectorAll('article.work')].at(-1);
  return {
   title:work?.querySelector('.work-title')?.textContent.trim()||'',
   afterBubble:!!(bubble&&work&&(bubble.compareDocumentPosition(work)&Node.DOCUMENT_POSITION_FOLLOWING)),
   partial:(bubble?.querySelector('.body')?.textContent||'').length,
  };
 });
 assert.match(mark.title,/^Você parou( após .+)?$/,`a cabeça do turno parado nomeia o Parar (${mark.title})`);
 assert.equal(mark.afterBubble,true,'a marca fica sob a resposta parcial');
 assert.ok(mark.partial>200,`a fala parcial continua na tela (${mark.partial} caracteres)`);
 console.log('CHAT PARAR PASS: resposta parada mostra "Você parou…" sob a fala parcial');
});
