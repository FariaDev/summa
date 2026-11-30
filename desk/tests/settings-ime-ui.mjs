import assert from 'node:assert/strict';
import {launchDesk,newRuntime,seedCourse,writeConfigJson} from './helpers.mjs';

const runtime=newRuntime('settings-ime');
const original='Calculus';
const composition='確認';
writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'calc',name:original,path:seedCourse(runtime,'calc')}]});
const app=await launchDesk({runtime});
try{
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

 await name.press('Enter');
 await settings.waitFor({state:'hidden'});
 assert.equal(await savedName(),`${original} ${composition}`,'ordinary Enter saves the rename');
 console.log('settings-ime-ui: PASS — composing Enter only confirms text; ordinary Enter saves and closes Settings.');
}finally{
 await app.close();
}
