import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {
 withArtifacts,newRuntime,seedCourse,seedNativeSession,writeConfigJson,writeDeskJson,launchDesk,statusOnline,
 reviewShot,screenshotDirectory,setTheme,freezeMotion,resizeWindow,openStudyContext
} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const require=createRequire(import.meta.url);
const {createNoteCard}=require('../card-store.cjs');
const out=screenshotDirectory('notebook-notes');
const noteLink='https://example.com/combinatorics';

async function installFakeExternalOpener(app){
 await app.evaluate(({shell})=>{
  const opened=[];
  globalThis.notebookOpenedLinks=opened;
  shell.openExternal=async function fakeOpenExternal(url){opened.push(url);};
 });
 return ()=>app.evaluate(()=>globalThis.notebookOpenedLinks);
}

await withArtifacts('notebook-notes',async ctx=>{
 const runtime=ctx.runtime=newRuntime('notebook-notes');
 const math=seedCourse(runtime,'Discrete Math');
 const empty=seedCourse(runtime,'Linear Algebra');
 writeConfigJson(runtime,{vaultPath:path.join(runtime,'learning'),courses:[
  {id:'math',name:'Discrete Math',path:math},{id:'empty',name:'Linear Algebra',path:empty},
 ]});
 const dir=path.join(math,'Notas');
 fs.mkdirSync(dir);
 fs.writeFileSync(path.join(dir,'Counting - common mistakes.md'),
  'Sources: *Combinatorics notes* and *Worksheet 4*.\n\n---\n\n## Before calculating\n\nAsk whether to add or multiply. If the choices depend on each other, draw a tree.\n\n## Example\n\nThree shirts and two trousers give $3\\times2 = 6$ outfits.\n\n<script>alert(1)</script>');
 fs.writeFileSync(path.join(dir,'Counting - common mistakes-2.md'),'An earlier draft.');
 fs.writeFileSync(path.join(dir,'Strong vs. weak induction.md'),'Try two base cases.');
 const earlier=new Date(Date.now()-14*86400000);
 fs.utimesSync(path.join(dir,'Counting - common mistakes-2.md'),earlier,earlier);
 fs.utimesSync(path.join(dir,'Strong vs. weak induction.md'),earlier,earlier);
 const session=seedNativeSession(runtime,[{role:'assistant',content:[{type:'text',text:'Let’s save a quick note.'}]}],{courseId:'math'});
 const destinationText='A distinctive linear algebra conversation.';
 const destinationSession=seedNativeSession(runtime,[{role:'assistant',content:[{type:'text',text:destinationText}]}],{courseId:'empty'});
 writeDeskJson(runtime,{session,courseId:'math',uiLanguage:'en',courseStates:{empty:{session:destinationSession,sessions:[{path:destinationSession}]}}});
 const card=createNoteCard(runtime,session,{title:'Relations',content:'A short note about reflexivity.'});
 const app=ctx.app=await launchDesk({runtime});
 const opened=await installFakeExternalOpener(app);
 /* #584: o rótulo do botão e o host precisam concordar; o teste fixa as duas
    respostas para não depender do Obsidian instalado na máquina. */
 const setObsidian=installed=>app.evaluate(({app},installed)=>{
  app.getApplicationNameForProtocol=url=>installed&&String(url).startsWith('obsidian://')?'Obsidian':'';
 },installed);
 await setObsidian(false);
 const page=await app.firstWindow();
 await statusOnline(page);
 await freezeMotion(page);
 const reviewTab=page.locator('#course-tabs button[data-id="review"]');
 const review=page.locator('.notebook-segment button').nth(0);
 const notes=page.locator('.notebook-segment button').nth(1);
 const noteRows=page.locator('.notebook-notes-row');
 const reader=page.locator('.notebook-note-title');
 await reviewTab.click();
 await notes.click({timeout:5000});
 await reader.waitFor();
 assert.equal(await reader.textContent(),'Counting - common mistakes');
 assert.equal(await noteRows.count(),3);
 /* #584: sem Obsidian, o botão diz "Open" e o vazio não cita o Obsidian. */
 const noteActions=page.locator('.notebook-note-actions');
 assert.equal(await noteActions.getByRole('button',{name:'Open',exact:true}).count(),1,'sem Obsidian, o rótulo é Abrir');
 await setObsidian(true);
 await noteRows.filter({hasText:'Strong vs. weak induction'}).click();
 await noteActions.getByRole('button',{name:'Open in Obsidian',exact:true}).waitFor({timeout:5000});
 assert.equal(await noteActions.getByRole('button',{name:'Open in Obsidian',exact:true}).count(),1,'com Obsidian, o rótulo cita o app');
 await setObsidian(false);
 await noteRows.filter({hasText:'Counting - common mistakes',hasNotText:'-2'}).click();
 await noteActions.getByRole('button',{name:'Open',exact:true}).waitFor({timeout:5000});
 assert.equal(await noteActions.getByRole('button',{name:'Open',exact:true}).count(),1,'desinstalar volta o rótulo a Abrir');
 assert.equal(await reviewTab.locator('#review-count').textContent(),'0');
 assert.equal(await page.locator('.notebook-note-markdown script').count(),0);
 await page.locator('.notebook-note-markdown .katex').waitFor();
 const search=page.locator('.notebook-notes-search');
 await search.fill('induction');
 assert.equal(await noteRows.count(),1);
 await noteRows.click();
 await page.waitForFunction(()=>document.querySelector('.notebook-note-title')?.textContent==='Strong vs. weak induction');
 await search.fill('');
 await review.click();
 await page.locator('#review-view').waitFor();
 fs.writeFileSync(path.join(dir,'Manual.md'),`Added without restarting the Mesa. [Guide](${noteLink}).`);
 fs.writeFileSync(path.join(dir,'Funções.md'),'A function assigns each input exactly one output.');
 await notes.click();
 await noteRows.filter({hasText:'Manual'}).waitFor();
 for(const query of ['funcoes','funções','funções'.normalize('NFD')]){
  await search.fill(query);
  assert.deepEqual(await noteRows.locator('.notebook-note-label').allTextContents(),['Funções'],JSON.stringify(query));
 }
 await search.fill('');
 await noteRows.filter({hasText:'Manual'}).click();
 const guide=page.locator(`.notebook-note-markdown a[href="${noteLink}"]`);
 await guide.waitFor();
 await guide.dispatchEvent('click');
 const linkDialog=page.locator('#link-dialog');
 await linkDialog.waitFor({state:'visible',timeout:5000});
 assert.equal(await linkDialog.locator('#link-host').textContent(),'example.com');
 assert.deepEqual(await opened(),[]);
 await linkDialog.locator('button[value="ok"]').click();
 await pollUntil(opened,urls=>urls.length>0,{what:'confirmed external note link'});
 assert.deepEqual(await opened(),[noteLink]);
 await noteRows.filter({hasText:'Counting - common mistakes',hasNotText:'-2'}).click();
 await page.locator('.notebook-note-path').waitFor();
 assert.match(await page.locator('.notebook-note-path').textContent(),/^Courses\/Discrete Math\/Notas\//);
 for(const [width,height] of [[1440,900],[900,650]]){
  await resizeWindow(app,page,width,height,{content:true});
  for(const theme of ['dark','light']){
   await setTheme(page,theme);
   const metrics=await page.locator('#notebook-notes').evaluate(view=>{
    const list=view.querySelector('.notebook-notes-list').getBoundingClientRect();
    const reader=view.querySelector('.notebook-notes-reader').getBoundingClientRect();
    const font=getComputedStyle(view.querySelector('.notebook-note-title')).fontFamily;
    return {list:list.width,reader:reader.width,adjacent:Math.abs(list.right-reader.left)<1,font,overflow:view.scrollWidth-view.clientWidth};
   });
   assert.ok(metrics.list>=179 && metrics.reader>=170 && metrics.adjacent);
   assert.match(metrics.font,/STIX Two Text/);
   assert.equal(metrics.overflow,0);
   await reviewShot(page,out,`notes-${theme}-${width}x${height}.png`);
  }
 }
 await resizeWindow(app,page,1440,900,{content:true});
 /* Editar no Caderno (2026-12-04): Ctrl+S regrava o arquivo e a leitura
    mostra o texto novo; uma mudança feita fora depois da leitura é recusada. */
 const countingFile=path.join(dir,'Counting - common mistakes.md');
 const original=fs.readFileSync(countingFile,'utf8');
 /* Rodada 4: clicar no texto edita ali mesmo, sem caixa, com o cursor no trecho clicado. */
 await page.locator('.notebook-note-markdown').getByText('Ask whether to add or multiply').click();
 const editor=page.locator('.notebook-note-editor');
 await editor.waitFor();
 assert.equal(await editor.evaluate(el=>el===document.activeElement),true,'clicking the text puts the focus in the editor');
 assert.equal(await editor.inputValue(),original);
 assert.equal(await editor.evaluate(el=>el.value.slice(el.selectionStart,el.selectionStart+12)),'Ask whether ','the caret lands on the clicked passage');
 const look=await editor.evaluate(el=>{const s=getComputedStyle(el);return {border:s.borderTopWidth,bg:s.backgroundColor,overflow:el.scrollHeight<=el.clientHeight+2};});
 assert.deepEqual(look,{border:'0px',bg:'rgba(0, 0, 0, 0)',overflow:true},'no box around the text, and it grows instead of scrolling');
 await reviewShot(page,out,'note-edit-1440x900.png');
 const dock=await openStudyContext(page);
 await editor.focus();
 const cdp=await page.context().newCDPSession(page);
 const composing='unfinished IME text';
 await cdp.send('Input.imeSetComposition',{text:composing,selectionStart:composing.length,selectionEnd:composing.length});
 assert.ok((await editor.inputValue()).includes(composing),'the unfinished text is in the editor');
 const field=await editor.evaluateHandle(el=>{
  el.addEventListener('keydown',event=>{
   el.dataset.lastKeydown=JSON.stringify([event.key,event.isTrusted,event.isComposing]);
  },{once:true});
  return el;
 });
 await page.keyboard.press('Escape');
 assert.equal(await field.evaluate(el=>el.dataset.lastKeydown),JSON.stringify(['Escape',true,true]));
 await page.evaluate(rel=>window.desk.courseNotesRead({courseId:'math',rel}),await field.evaluate(el=>el.dataset.rel));
 assert.equal(fs.readFileSync(countingFile,'utf8'),original,'composing Escape does not save the note');
 assert.equal(await editor.isVisible(),true,'composing Escape keeps the note in edit mode');
 assert.equal(await dock.isVisible(),true,'composing Escape keeps the Context panel open');
 assert.equal(await editor.evaluate(el=>el===document.activeElement),true,'composing Escape keeps focus in the note editor');
 await cdp.send('Input.imeSetComposition',{text:'',selectionStart:0,selectionEnd:0});
 await dock.locator('#context-dock-close').click();
 await editor.press('Escape');
 await page.locator('.notebook-note-markdown').waitFor();
 assert.equal(fs.readFileSync(countingFile,'utf8'),original,'Esc without changes keeps the file');
 await page.getByRole('button',{name:'Edit',exact:true}).click();
 await editor.waitFor();
 await editor.fill(original+'\n\nEdited inside Summa.');
 await editor.press('ControlOrMeta+s');
 await page.locator('.notebook-note-markdown').getByText('Edited inside Summa.').waitFor();
 assert.equal(fs.readFileSync(countingFile,'utf8'),original+'\n\nEdited inside Summa.');
 assert.equal(await page.evaluate(()=>document.activeElement?.classList.contains('notebook-note-edit')),true,'saving returns focus to Edit');
 await page.getByRole('button',{name:'Edit',exact:true}).click();
 const later=new Date(Date.now()+60000);
 fs.writeFileSync(countingFile,original);
 fs.utimesSync(countingFile,later,later);
 await editor.fill('This must not overwrite the outside change.');
 await page.getByRole('button',{name:'Done',exact:true}).click();
 await page.locator('#toast').getByText(/changed outside Summa/).waitFor({timeout:5000});
 assert.equal(fs.readFileSync(countingFile,'utf8'),original,'the outside change is kept');
 page.once('dialog',dialog=>dialog.accept());
 await editor.press('Escape');
 await page.locator('.notebook-note-edit').waitFor();
 await noteRows.filter({hasText:'Strong vs. weak induction'}).click();
 await noteRows.filter({hasText:'Counting - common mistakes',hasNotText:'-2'}).click();
 await page.locator('.notebook-note-markdown').getByText('Three shirts').waitFor();
 const reopenDraft=async discard=>{
  await page.locator('.review-close').click();
  await page.locator('#notebook-notes').waitFor({state:'hidden'});
  const answer=page.waitForEvent('dialog',{timeout:5000}).then(async dialog=>{
   const message=dialog.message();
   await (discard ? dialog.accept() : dialog.dismiss());
   assert.equal(message,'Discard the changes to this note?');
  });
  await Promise.all([reviewTab.click(),answer]);
 };
 const recovered=original+'\n\nKeep this draft after reopening the Notebook.';
 await page.getByRole('button',{name:'Edit',exact:true}).click();
 await editor.fill(recovered);
 await reopenDraft(false);
 await editor.waitFor({timeout:5000});
 assert.equal(await editor.inputValue(),recovered,'Cancel restores the draft to the editor');
 assert.equal(fs.readFileSync(countingFile,'utf8'),original,'reopening does not save the draft');
 await page.getByRole('button',{name:'Done',exact:true}).click();
 await page.locator('.notebook-note-markdown').getByText('Keep this draft after reopening the Notebook.').waitFor();
 assert.equal(fs.readFileSync(countingFile,'utf8'),recovered);
 await page.getByRole('button',{name:'Edit',exact:true}).click();
 await editor.fill('Discard this draft.');
 await reopenDraft(true);
 await page.locator('.notebook-note-markdown').getByText('Keep this draft after reopening the Notebook.').waitFor();
 assert.equal(fs.readFileSync(countingFile,'utf8'),recovered,'confirming discard keeps the saved file');
 const actions=page.locator('.notebook-note-actions button');
 const messages=await page.locator('#messages .message').count();
 await page.getByRole('button',{name:'Ask tutor',exact:true}).click();
 const draft=await page.locator('#composer-field').evaluate(field=>field.value);
 assert.match(draft,/Counting - common mistakes/);
 assert.match(draft,/Three shirts/);
 assert.equal(await page.locator('#messages .message').count(),messages);
 await actions.nth(3).click();
 assert.equal(await page.locator('#review-question').inputValue(),'Counting - common mistakes');
 assert.match(await page.locator('#review-ref').textContent(),/Notas\/Counting - common mistakes.md/);
 await page.locator('#review-save').click();
 await page.waitForFunction(()=>document.querySelector('#review-count')?.textContent==='1');
 await review.click();
 await page.locator('.review-question').waitFor();
 assert.equal(await page.locator('.review-reference-warning').count(),0);
 await notes.click();
 await page.locator('.review-close').click();
 await reviewTab.click();
 await page.locator('#notebook-notes').waitFor();
 await page.locator('#study-menu .nav-trigger').click();
 await page.locator('#study-search-open').click();
 await page.locator('#study-search-input').fill('Counting - common mistakes');
 await page.locator('#study-search-submit').click();
 await page.locator('.study-search-open-result[data-hit^="rv:"]').first().click();
 await page.waitForFunction(()=>!document.querySelector('#study-search-dialog').open);
 assert.equal(await page.locator('#review-view').isVisible(),true,'review search results open Review even with Notes selected');
 await notes.click();
 await page.locator('.review-close').click();
 const saved=page.locator(`[data-tool="${card.id}"]`);
 await saved.locator('.note-save').click();
 const link=saved.locator('.note-open-notebook');
 await link.waitFor();
 await reviewShot(saved,out,'note-card-link.png');
 await link.click();
 await page.waitForFunction(()=>document.querySelector('.notebook-note-title')?.textContent==='Relations');
 assert.match(await noteRows.and(page.locator('[aria-current=true]')).textContent(),/Relations/);
 await page.locator('#course-tabs button[data-id="empty"]').click();
 await statusOnline(page);
 await reviewTab.click();
 await page.locator('.notebook-notes-empty').waitFor();
 /* #584: o vazio fala da pasta das notas, não do Obsidian. */
 const emptyText=await page.locator('.notebook-notes-empty').textContent();
 assert.equal(emptyText,'Save a note from the tutor or add one to the notes folder.');
 assert.doesNotMatch(emptyText,/Obsidian/i);
 await reviewShot(page,out,'empty.png');
 const destinationReview='Compare linear transformations';
 await page.evaluate(question=>window.desk.reviewSave({mode:'add',item:{question,attempt:'Compare their kernels'}}),destinationReview);
 await page.locator('#course-tabs button[data-id="math"]').click();
 await statusOnline(page);
 await reviewTab.click();
 await reader.waitFor();
 await page.locator('#study-menu .nav-trigger').click();
 await page.locator('#study-search-open').click();
 await page.locator('#study-search-input').fill(destinationText);
 await page.locator('#study-search-submit').click();
 await page.locator('.study-search-result').filter({hasText:destinationText}).locator('.study-search-open-result').first().click();
 await page.waitForFunction(()=>!document.querySelector('#study-search-dialog').open);
 await page.locator('#messages').getByText(destinationText).waitFor();
 assert.equal(await page.locator('.notebook-note-actions').count(),0,'no note from the preceding course can create a review card');
 await page.locator('.notebook-notes-empty').waitFor({timeout:5000});
 await page.locator('#course-tabs button[data-id="math"]').click();
 await statusOnline(page);
 await reviewTab.click();
 await reader.waitFor();
 await page.locator('#study-menu .nav-trigger').click();
 await page.locator('#study-search-open').click();
 await page.locator('#study-search-input').fill(destinationReview);
 await page.locator('#study-search-submit').click();
 await page.locator('.study-search-open-result[data-hit^="rv:"]').first().click();
 await page.waitForFunction(()=>!document.querySelector('#study-search-dialog').open);
 const reviewView=page.locator('#review-view');
 assert.equal(await reviewView.isVisible(),true,'the other course’s result opens Review instead of Notes');
 assert.doesNotMatch(await reviewView.textContent(),/Counting - common mistakes/,'Review must not show the preceding course’s cards');
 assert.match(await reviewView.textContent(),/Compare linear transformations/);
});
