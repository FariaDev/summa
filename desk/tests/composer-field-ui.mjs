// node tests/composer-field-ui.mjs — o Composer sobre o CodeMirror (#56) age como o <textarea> que ele trocou.
// Cobre: trocar o valor por código (rascunho de outra conversa) zera o desfazer, então ⌘/Ctrl+Z não traz o
// texto da conversa anterior; CRLF vira LF com o cursor no fim, sem erro; recortar ou copiar só com o
// cursor não leva a linha; soltar um arquivo no campo não cola o conteúdo dele no rascunho.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,statusOnline,tinyPdf,freezeMotion} from './helpers.mjs';

const field=page=>page.locator('#composer-field');
const value=page=>field(page).evaluate(el=>el.value);
const setValue=(page,text)=>field(page).evaluate((el,next)=>{el.value=next;},text);

await withArtifacts('composer-field',async ctx=>{
 const runtime=ctx.runtime=newRuntime('composer-field');
 const course=seedCourse(runtime,'calc');
 const pdf=path.join(course,'Limites.pdf');fs.writeFileSync(pdf,tinyPdf('Limites'));
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',courseStates:{calc:{pdfs:[{path:pdf,page:1}],study:{title:'',xopp:''}}}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow(),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await statusOnline(page);
 await freezeMotion(page);
 const prompt=page.locator('#prompt'),undo=process.platform==='darwin'?'Meta+z':'Control+z';

 await prompt.click();
 await page.keyboard.type('rascunho da conversa A');
 await setValue(page,'rascunho da conversa B');
 await page.keyboard.press(undo);
 assert.equal(await value(page),'rascunho da conversa B','o desfazer não traz o texto que estava antes da troca por código');

 await setValue(page,'linha 1\r\nlinha 2\rlinha 3');
 assert.equal(await value(page),'linha 1\nlinha 2\nlinha 3','CRLF e CR viram LF, como no <textarea>');
 assert.deepEqual(await field(page).evaluate(el=>[el.selectionStart,el.selectionEnd]),[23,23],'o cursor fica no fim do texto');

 await setValue(page,'uma linha só');
 await field(page).evaluate(el=>{el.focus();el.setSelectionRange(4,4);});
 for(const type of ['cut','copy']){
  const copied=await prompt.evaluate((node,kind)=>{
   const clipboardData=new DataTransfer();
   node.dispatchEvent(new ClipboardEvent(kind,{clipboardData,bubbles:true,cancelable:true}));
   return clipboardData.getData('text/plain');
  },type);
  assert.equal(copied,'',`${type} só com o cursor não leva a linha`);
 }
 assert.equal(await value(page),'uma linha só','recortar só com o cursor não apaga a linha');

 await prompt.evaluate(node=>{
  const dataTransfer=new DataTransfer();
  dataTransfer.items.add(new File(['%PDF-1.4 conteúdo cru do arquivo'],'texto.pdf',{type:'application/pdf'}));
  node.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true,clientX:5,clientY:5}));
 });
 // espera fixa: o CodeMirror lê o arquivo com FileReader e colaria no tique seguinte
 await page.waitForTimeout(400);
 assert.equal(await value(page),'uma linha só','soltar um arquivo não cola o conteúdo dele no rascunho');
 assert.deepEqual(errors,[],'sem erro de página');
 console.log('composer-field-ui: PASS — o campo novo zera o desfazer na troca por código, normaliza CRLF, não recorta a linha sem seleção e não cola arquivo solto.');
});
