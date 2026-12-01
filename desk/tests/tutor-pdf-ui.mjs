/* Conversa OpenCode simulada; ferramenta HTTP, impressão, registro, abertura e UI reais. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {launchDesk,withArtifacts,openMore,enterFree,screenshotDirectory,freeMenuClick,resizeWindow} from './helpers.mjs';
import {nextFrames} from './waits.mjs';
/* Capturas só para revisão visual (`MESA_REVIEW_SHOTS=1`); a asserção não depende delas. */
const out=process.env.MESA_REVIEW_SHOTS?screenshotDirectory('tutor-pdf-ui'):'';
const markdown='# Teorema de Pitágoras\n\nEm um triângulo retângulo:\n\n$$a^2+b^2=c^2$$\n\n## Exemplo resolvido\n\nPara catetos de 3 cm e 4 cm:\n\n$$c=\\sqrt{3^2+4^2}=\\sqrt{25}=5\\text{ cm}$$\n\n## Pratique\n\n1. Calcule a hipotenusa com catetos de 5 cm e 12 cm.\n2. Explique como identificar a hipotenusa.';
await withArtifacts('tutor-pdf-ui',async ctx=>{
 const runtime=ctx.runtime=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'mesa-tutor-pdf-ui-')));
 fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({runtimePath:runtime,vaultPath:runtime,courses:[],desk:{title:'Mesa de Estudos',panels:[{label:'Material',prefer:[],toggle:''},{label:'Formulário',prefer:[],toggle:'Formulário'}]}}));
 const createPdf={name:'criar_pdf',input:{title:'Teorema de Pitágoras',markdown}};
 ctx.app=await launchDesk({runtime,env:{FAKE_OPENCODE_MCP_CALL:JSON.stringify(createPdf)}});
 const page=await ctx.app.firstWindow(),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await enterFree(page);
 await resizeWindow(ctx.app,page,1500,960);
 await page.evaluate(async()=>{const {S,applyTheme,connect}=await import('./src/state.mjs');window.__mesaState=S;applyTheme('light');if(!S.connected)await connect();});
 await page.waitForFunction(()=>window.__mesaState.connected&&!window.__mesaState.busy);
 const shot=async name=>{if(!out)return;await nextFrames(page,10);await page.screenshot({path:path.join(out,name+'.png')});};
 await shot('01-livre');
 // Lateral disponível mesmo sem PDF; volta ao estado inicial antes de gerar.
 await page.locator('#sidechat-toggle').click();await page.waitForSelector('#sidechat:not([hidden])');
 assert.ok(await page.locator('#sidechat').isVisible());await page.locator('#sidechat-close').click();
 await page.locator('#prompt').fill('Rascunho preservado');
 await page.locator('#free-empty-tutor').click();await page.locator('#tutor-pdf-request').fill('Um resumo de Pitágoras com exemplo resolvido e exercícios.');
 await shot('02-pedido');
 const margins=async selector=>page.locator(selector).evaluate(async dialog=>{
  await Promise.all(dialog.getAnimations().map(animation=>animation.finished.catch(()=>{})));
  const r=dialog.getBoundingClientRect(),footer=dialog.querySelector('.dialog-actions'),buttons=[...footer.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
  return {right:r.right-Math.max(...buttons.map(b=>b.right)),bottom:r.bottom-Math.max(...buttons.map(b=>b.bottom))};
 });
 for(const size of [[900,650],[1500,960]]){
  await resizeWindow(ctx.app,page,...size);
  const m=await margins('#tutor-pdf-dialog');assert.ok(m.right>=16&&m.bottom>=10,JSON.stringify(m));
 }
 await page.locator('#tutor-pdf-send').click();
 await page.waitForFunction(()=>document.querySelector('#free-pdf-dialog').open&&!window.__mesaState.busy,undefined,{timeout:30000});
 assert.equal(await page.locator('#free-pdf-title').inputValue(),'Teorema de Pitágoras');
 assert.equal(await page.locator('#free-pdf-content').inputValue(),markdown);
 assert.equal(await page.evaluate(()=>window.__mesaState.workspace.materials.length),0,'nenhum PDF é salvo antes da revisão');
 await shot('03-previa-tutor');
 await page.keyboard.press('Escape');
 await page.reload();await enterFree(page);
 await page.evaluate(async()=>{const {S}=await import('./src/state.mjs');window.__mesaState=S;});
 await page.locator('#tutor-material-status button').click();
 assert.equal(await page.locator('#free-pdf-content').inputValue(),markdown,'conteúdo preparado persiste após reload');
 await page.locator('#free-pdf-content').fill(markdown+'\n\n**Nota da minha revisão:** identificar o ângulo reto primeiro.');
 await page.locator('#free-pdf-save').click();
 await page.waitForFunction(()=>!document.querySelector('#free-pdf-dialog').open&&!!document.querySelector('.pdf-page[data-rendered] canvas'),undefined,{timeout:60000});
 assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'Rascunho preservado');
 await page.locator('#tutor-material-status').waitFor({state:'hidden',timeout:15000});
 const saved={path:await page.evaluate(()=>window.__mesaState.panels[0].path)};assert.ok(fs.statSync(saved.path).size>1000);
 /* `-enc UTF-8`: sem isso o stdout do pdftotext no Windows sai na página de
    código do console e os acentos viram `�` (#165). */
 const text=execFileSync('pdftotext',['-enc','UTF-8',saved.path,'-'],{encoding:'utf8'});assert.match(text,/Teorema de Pitágoras/);assert.match(text,/Pratique/);assert.match(text,/identificar o ângulo reto primeiro/);
 await openMore(page.locator('.pdf-panel').first());
 assert.ok(await page.locator('.pdf-panel .rotate').first().getByText('Girar').isVisible());
 await shot('04-pdf-salvo');
 await freeMenuClick(page,'#free-promote');await page.locator('#free-promote-name').fill('Geometria');
 let m=await margins('#free-promote-dialog');assert.ok(m.right>=16&&m.bottom>=10,JSON.stringify(m));await shot('05-criar-materia');await page.keyboard.press('Escape');
 await resizeWindow(ctx.app,page,900,650);
 await freeMenuClick(page,'#free-generate-pdf');m=await margins('#free-pdf-dialog');assert.ok(m.right>=16&&m.bottom>=10,JSON.stringify(m));await shot('06-montar-pdf-menor');await page.keyboard.press('Escape');
 await freeMenuClick(page,'#free-promote');m=await margins('#free-promote-dialog');assert.ok(m.right>=16&&m.bottom>=10,JSON.stringify(m));await shot('07-criar-materia-menor');await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);if(out)fs.copyFileSync(saved.path,path.join(out,'Teorema de Pitágoras.pdf'));
});
console.log('PASS: pedido visível, conteúdo do tutor persistido, revisão antes de salvar, PDF real aberto, rascunho preservado, lateral sem PDF e margens em 1500x960/900x650.'+(out?' Capturas: '+out:''));
