import {reviewShot,screenshotDirectory,resizeWindow} from './helpers.mjs';
import {closeApp} from './proc-tree.mjs';
import {removeDirBounded} from './temp-dir.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openSessionLibrary,launchDesk,seedCourse,seedNativeSession,writeConfigJson,writeDeskJson,tinyPdf,statusOnline} from './helpers.mjs';
const out=screenshotDirectory('chat-library-ui');

const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'mesa-chat-library-ui-'));
const course=seedCourse(runtime,'calc');const pdf=path.join(course,'Limites.pdf');fs.writeFileSync(pdf,tinyPdf('Limites e derivadas'));
const old=Date.now()-365*86400000,recent=Date.now()-86400000;
const sessionA=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'Quero estudar limites fundamentais'}]}],{courseId:'calc',started:old,preview:'Quero estudar limites fundamentais'});
const sessionB=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'Uma dúvida sobre derivadas'}]}],{courseId:'calc',started:recent,preview:'Uma dúvida sobre derivadas'});
writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
writeDeskJson(runtime,{courseId:'calc',session:sessionA,courseStates:{calc:{session:sessionA,sessions:[{path:sessionA,started:old},{path:sessionB,started:recent}],draft:'rascunho inicial',pdfs:[{path:pdf,page:1}],study:{title:'Limites',xopp:''}}}});
let app;
try{
 app=await launchDesk({runtime});const page=await app.firstWindow();const errors=[];page.on('pageerror',error=>errors.push(error.message));
 /* O `#session-title` já está no HTML: esperar só por ele deixava o clique
    cair logo antes de o boot ligar o tutor, que trava o título durante a
    conexão — o clique era engolido e a lista não abria. Espera o tutor ligado. */
 await statusOnline(page);
 await openSessionLibrary(page);
 await page.waitForSelector('#chat-library-dialog[open]');
 assert.equal(await page.locator('.chat-library-row').count(),2);
 const first=page.locator('.chat-library-row').filter({hasText:'limites fundamentais'});
 await first.getByRole('button',{name:'Título e assunto'}).click();
 await page.locator('#chat-library-edit-title').fill('Limites: propriedades e exemplos');
 await page.locator('#chat-library-edit-topic').fill('Limites');
 await page.locator('#chat-library-editor').getByRole('button',{name:'Salvar',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#chat-library-editor').hidden);
 await page.locator('#chat-library-query').fill('propriedades');assert.equal(await page.locator('.chat-library-row').count(),1);
 await page.locator('.chat-library-row').getByRole('button',{name:'☆ Favoritar',exact:true}).click();
 await page.waitForSelector('.chat-library-row button:has-text("★ Favorita")');
 /* Favoritar redesenha a lista: o foco fica no botão novo da mesma conversa, não no BODY. */
 const focusedAction=()=>page.evaluate(()=>{const el=document.activeElement;return el?.closest('.chat-library-row')?`${el.closest('.chat-library-row').querySelector('strong').textContent}|${el.textContent}`:el?.id||el?.tagName;});
 assert.equal(await focusedAction(),'Limites: propriedades e exemplos|★ Favorita');
 await page.keyboard.press('Space');await page.waitForSelector('.chat-library-row button:has-text("☆ Favoritar")');
 assert.equal(await focusedAction(),'Limites: propriedades e exemplos|☆ Favoritar');
 await page.keyboard.press('Enter');await page.waitForSelector('.chat-library-row button:has-text("★ Favorita")');
 assert.equal(await focusedAction(),'Limites: propriedades e exemplos|★ Favorita');
 await page.locator('#chat-library-query').fill('');
 await reviewShot(page,out,'01-conversas.png');
 await reviewShot(page.locator('#chat-library-dialog'),out,'01-conversas-detalhe.png');
 /* A data sai sem o ano no ano corrente e com o ano fora dele (B3). */
 {
  const recentDetail=await page.locator('.chat-library-row').filter({hasText:'Uma dúvida sobre derivadas'}).locator('small.study-muted').textContent();
  const oldDetail=await page.locator('.chat-library-row').filter({hasText:'Quero estudar limites fundamentais'}).locator('small.study-muted').textContent();
  const thisYear=String(new Date().getFullYear());
  if(String(new Date(recent).getFullYear())===thisYear)assert.doesNotMatch(recentDetail||'',/\d{4}/,'a conversa recente sai sem o ano');
  else assert.match(recentDetail||'',new RegExp(String(new Date(recent).getFullYear())),'a conversa recente traz o ano dela');
  assert.match(oldDetail||'',new RegExp(String(new Date(old).getFullYear())),'a conversa antiga traz o ano dela');
 }
 await page.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.evaluate(async()=>{const data=await window.desk.init();await window.desk.save({...data.state,draft:'rascunho A que precisa continuar'});});
 await page.locator('#prompt').fill('rascunho A que precisa continuar');
 await openSessionLibrary(page);
 await page.waitForSelector('#chat-library-dialog[open]');
 await page.waitForFunction(()=>document.querySelectorAll('.chat-library-row').length===2);
 await page.locator('.chat-library-row').filter({hasText:'Uma dúvida sobre derivadas'}).locator('.chat-library-resume').click();
 await page.waitForFunction(()=>!document.querySelector('#chat-library-dialog').open);
 assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'');
 await page.locator('#prompt').fill('rascunho B separado');
 await page.evaluate(async()=>{const data=await window.desk.init();await window.desk.save({...data.state,draft:'rascunho B separado'});});
 await openSessionLibrary(page);
 await page.locator('#chat-library-topic').selectOption('Limites');
 assert.equal(await page.locator('.chat-library-row').count(),1);
 await page.locator('.chat-library-resume').click();
 await page.waitForFunction(()=>!document.querySelector('#chat-library-dialog').open);
 assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'rascunho A que precisa continuar');
 const labels=JSON.parse(fs.readFileSync(path.join(runtime,'chat-library.json'),'utf8'));assert.ok(Object.values(labels.items).some(x=>x.topic==='Limites'&&x.favorite));
 await closeApp(app,{ledgerDir:runtime});app=null;
 app=await launchDesk({runtime});const reopened=await app.firstWindow();
 await statusOnline(reopened);await openSessionLibrary(reopened);
 await reopened.locator('#chat-library-favorites').check();assert.equal(await reopened.locator('.chat-library-row').count(),1);
 assert.ok((await reopened.locator('.chat-library-row').textContent()).includes('Limites: propriedades e exemplos'));
 assert.equal(await reopened.locator('#composer-field').evaluate(el=>el.value),'rascunho A que precisa continuar');
 /* A janela muda depois de o pedido voltar: mede só com a página em 900×650. */
 await resizeWindow(app,reopened,900,650,{content:true});
 const bounds=await reopened.locator('#chat-library-dialog').boundingBox();assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=900&&bounds.y+bounds.height<=650);
 /* Com "Só favoritas", desfavoritar some com a fileira: o foco volta para a busca. */
 await reopened.locator('.chat-library-row').getByRole('button',{name:'★ Favorita',exact:true}).click();
 await reopened.waitForFunction(()=>!document.querySelector('.chat-library-row'));
 assert.equal(await reopened.evaluate(()=>document.activeElement?.id),'chat-library-query');
 assert.deepEqual(errors,[]);
  console.log('CHAT LIBRARY UI PASSED: conversa de um ano, título/assunto/favoritos, filtros, retomada, rascunhos por conversa, reabertura e 900x650. Provider fake-OpenCode; dados sintéticos.');
}finally{if(app)await closeApp(app,{ledgerDir:runtime}).catch(()=>{});removeDirBounded(runtime);}
