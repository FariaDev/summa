import assert from 'node:assert/strict';
import {launchDesk,newRuntime,seedCourse,writeConfigJson,withArtifacts} from './helpers.mjs';

/* Teardown pelo withArtifacts (como o pdf-find-ime): closeApp pede o quit ao
   app e mede o exit do processo. O app.close() cru do Playwright estourou
   15 s no Windows sob carga (run 48254782667, tentativa 1) com o teste já
   PASS: os filhos do Chromium seguram os pipes herdados depois do exit. */
await withArtifacts('settings-ime',async ctx=>{
 const runtime=ctx.runtime=newRuntime('settings-ime');
 const original='Calculus';
 const composition='確認';
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'calc',name:original,path:seedCourse(runtime,'calc')}]});
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 await page.locator('#course-tabs button[data-id="calc"]').waitFor({state:'attached'});
 await page.keyboard.press('ControlOrMeta+,');
 const settings=page.locator('#settings-dialog');
 const name=settings.locator('.cfg-name');
 await name.fill(original+' ');
 await name.press('End');
 await name.evaluate(input=>{
  input.addEventListener('keydown',event=>{
   if(event.key==='Enter')input.dataset.enterComposing=String(event.isTrusted&&event.isComposing);
  },{once:true});
 });

 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Input.imeSetComposition',{text:composition,selectionStart:composition.length,selectionEnd:composition.length});
 await page.keyboard.press('Enter');
 assert.equal(await name.getAttribute('data-enter-composing'),'true','Chromium delivered a composing Enter');
 assert.equal(await settings.evaluate(dialog=>dialog.open),true,'composing Enter keeps Settings open');
 await cdp.send('Input.insertText',{text:composition});
 const savedName=()=>page.evaluate(async()=>(await window.desk.getConfig()).config.courses[0].name);
 assert.equal(await savedName(),original,'composing Enter does not save the rename');
 assert.equal(await name.inputValue(),`${original} ${composition}`,'the confirmed text remains in the field');

 await name.evaluate(input=>{
  input.addEventListener('keydown',event=>{
   if(event.key==='Escape')input.dataset.escapeComposing=String(event.isTrusted&&event.isComposing);
  },{once:true});
 });
 await cdp.send('Input.imeSetComposition',{text:composition,selectionStart:composition.length,selectionEnd:composition.length});
 await page.keyboard.press('Escape');
 assert.equal(await name.getAttribute('data-escape-composing'),'true','Chromium delivered a composing Escape');
 assert.equal(await settings.evaluate(dialog=>dialog.open),true,'composing Escape keeps Settings open');
 await cdp.send('Input.insertText',{text:composition});
 const renamed=`${original} ${composition}${composition}`;
 assert.equal(await name.inputValue(),renamed,'the unsaved rename survives the composing Escape');

 await name.press('Enter');
 await settings.waitFor({state:'hidden'});
 assert.equal(await savedName(),renamed,'ordinary Enter saves the rename');

 await page.keyboard.press('ControlOrMeta+,');
 await name.fill('Discarded');
 /* #667: Esc com mudança pendente pergunta antes de descartar, no
    `#pi-dialog` do app. Recusar a pergunta mantém as Configurações abertas
    com a edição; aceitar descarta — e só então o valor salvo volta a valer. */
 const ask=page.locator('#pi-dialog');
 await page.keyboard.press('Escape');
 await ask.waitFor({state:'visible'});
 assert.match(await ask.locator('#dialog-title').textContent(),/Descartar as mudanças não salvas\?/,'Escape with a pending edit asks before discarding');
 assert.match(await ask.locator('#dialog-message').textContent(),/ainda não salvas serão perdidas/,'the ask says what is lost');
 await ask.locator('button[value="cancel"]').click();
 await ask.waitFor({state:'hidden'});
 assert.equal(await settings.evaluate(dialog=>dialog.open),true,'refused discard keeps Settings open');
 assert.equal(await name.inputValue(),'Discarded','the pending edit survives the refused discard');
 await page.keyboard.press('Escape');
 await ask.waitFor({state:'visible'});
 await ask.locator('#dialog-ok').click();
 await settings.waitFor({state:'hidden'});
 assert.equal(await savedName(),renamed,'accepted discard keeps the last saved name');
 console.log('settings-ime-ui: PASS — composing Enter and Escape only touch the composition; ordinary Enter saves; Escape with a pending edit asks first and only discards on accept.');
});
