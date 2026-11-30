/* Fluxo UI + preload/IPC/host e impressão Electron REAIS, com OpenCode simulado
   e seletor nativo respondido pelo teste. Sem API Livre simulada, login ou dados
   reais. Runtime/userData sintéticos; roda separado do gate unitário. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {launchDesk,tinyPdf,withArtifacts,moreClick,newSession,openSessionById,sessionLocked,enterFree,freeMenuClick,resizeWindow,reviewShot,screenshotDirectory} from './helpers.mjs';
import {layoutStable} from './waits.mjs';
import {ptText} from './pt-text.mjs';

const out=screenshotDirectory('quadro');
const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'mesa-free-integrated-ui-'));
fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({runtimePath:runtime,vaultPath:runtime,courses:[],desk:{customPreference:{keep:true},panels:[{label:'Material',customTag:'preservar'}]},customUserValue:'preservar'},null,2));
const original=path.join(runtime,'original.pdf'),originalBytes=tinyPdf('Material original da sessao',3);
fs.writeFileSync(original,originalBytes);
const parent=path.join(runtime,'materias');fs.mkdirSync(parent);
const collision=path.join(parent,'Materia revisada');fs.mkdirSync(collision);fs.writeFileSync(path.join(collision,'nao-substituir.txt'),'preservar');
const stubPicker=(app,paths)=>app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:paths===null,filePaths:paths||[]});},paths);
async function facts(page){return page.evaluate(async()=>{const {S}=await import('./src/state.mjs');return {courseId:S.currentCourseId,session:S.currentSession,workspace:S.workspace,library:S.library,connected:S.connected,busy:S.busy,rotation:S.panels[0]?.rotation,path:S.panels[0]?.path};});}
async function ready(page){await page.waitForFunction(()=>{const S=window.__mesaState;return !S.busy&&!S.connecting&&!S.switching;},undefined,{timeout:30000});}
async function waitSession(page,session){await page.waitForFunction(s=>{const S=window.__mesaState;return S.currentSession===s&&S.connected&&!S.connecting&&!S.switching;},session,{timeout:30000});}
async function connectIfNeeded(page){await page.evaluate(async()=>{const {connect}=await import('./src/state.mjs');await connect();});await ready(page);}
async function boot(ctx){ctx.app=await launchDesk({runtime});const page=await ctx.app.firstWindow();/* Abaixo de 1100px o header compacto esconde as abas de matéria (#165). */await resizeWindow(ctx.app,page,1440,900);page.on('dialog',d=>d.accept());await page.waitForSelector('.pdf-panel',{state:'attached'});await page.waitForFunction(()=>typeof window.desk.freePromote==='function');await page.evaluate(async()=>{window.__mesaState=(await import('./src/state.mjs')).S;});await layoutStable(page,'.pdf-panel');await enterFree(page);return page;}

await withArtifacts('free-study-integration-ui',async ctx=>{
 ctx.runtime=runtime;
 let page=await boot(ctx);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 assert.equal(await page.locator('#free-bar').isVisible(),true,'Livre funciona sem configurar matéria');
 assert.equal(await page.locator('#free-empty').isVisible(),true,'sessão avulsa começa sem PDF');
 assert.equal(await page.locator('#course-tabs button[data-id="mesa-free"]').count(),1,'aba fixa não é duplicada');
 assert.equal(await page.evaluate(()=>!!window.deskFreeBridge),false,'APIs livres reais do preload, sem ponte simulada');
 await connectIfNeeded(page);
 const a=await facts(page),sessionA=a.session;
 assert.equal(a.workspace.kind,'free');
 assert.equal(a.workspace.kind,'free','a sessão Livre tem workspace próprio');
 await page.locator('#prompt').fill('pensar profundo sobre a sessao A');await page.locator('#send').click();
 await page.waitForFunction(()=>document.querySelector('#messages')?.textContent.includes('É o OD.'),undefined,{timeout:20000});await ready(page);
 assert.match(fs.readFileSync(sessionA,'utf8'),/É o OD\./,'histórico realmente persistido na sessão nativa');
 await page.locator('#free-title').fill('Sessao A');await page.locator('#free-title').press('Enter');
 await page.waitForFunction(()=>{const S=window.__mesaState;return S.workspace?.title==='Sessao A'&&!document.querySelector('#free-title').disabled;});
 await stubPicker(ctx.app,null);await page.locator('#free-empty-open').click();
 await page.waitForFunction(()=>!document.querySelector('#free-open-pdf').disabled);
 assert.equal((await facts(page)).workspace.materials.length,0,'cancelar seleção não importa PDF');
 await stubPicker(ctx.app,[original]);await page.locator('#free-empty-open').click();
 await page.waitForFunction(()=>{const S=window.__mesaState;return S.workspace?.materials?.length===1&&S.panels[0]?.doc&&!!document.querySelector('.pdf-page[data-rendered] canvas');},undefined,{timeout:30000});
 const imported=await facts(page),copy=imported.workspace.materials[0].path;
 assert.notEqual(copy,original,'seleção explícita gera cópia gerenciada');assert.equal(imported.path,copy,'importar abre o PDF automaticamente');assert.deepEqual(fs.readFileSync(copy),originalBytes);assert.deepEqual(fs.readFileSync(original),originalBytes);
 await moreClick(page.locator('.pdf-panel').first(),'.rotate');await page.waitForFunction(()=>{const S=window.__mesaState;return S.panels[0].rotation===90;});
 await page.locator('#prompt').fill('rascunho A ainda nao enviado');
 await ready(page);await newSession(page);
 await page.waitForFunction(old=>{const S=window.__mesaState;return S.currentSession!==old&&S.connected&&!S.connecting;},sessionA,{timeout:30000});
 const b=await facts(page),sessionB=b.session;
 assert.equal(b.workspace.kind,'free');assert.equal(b.workspace.materials.length,0,'sessão B sem materiais de A');assert.deepEqual(b.library,[]);assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'');assert.equal(await page.locator('#free-empty').isVisible(),true);assert.doesNotMatch(await page.locator('#messages').textContent(),/É o OD\./,'histórico de A não aparece em B');
 assert.match(await page.evaluate(p=>window.desk.readPDF(p).then(()=>'autorizado',e=>e.message),copy).then(ptText),/biblioteca|seletor/i,'PDF de A não é autorizado em B');
 await page.locator('#prompt').fill('rascunho B');
 await openSessionById(page,sessionA);await waitSession(page,sessionA);
 assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'rascunho A ainda nao enviado');assert.equal((await facts(page)).rotation,90,'orientação isolada volta em A');assert.match(await page.locator('#messages').textContent(),/É o OD\./);
 // Restart por UI: o app volta à mesma sessão com biblioteca/layout/histórico.
 await page.evaluate(async()=>{const {S,layoutSnapshot}=await import('./src/state.mjs');clearTimeout(S.saveTimer);await window.desk.save(layoutSnapshot());});
 await ctx.app.close();ctx.app=null;page=await boot(ctx);page.on('pageerror',e=>errors.push(e.message));await connectIfNeeded(page);await enterFree(page);/* a primeira abertura é decidida depois do connect; sem isso a barra Livre pode sumir sob o clique */
 assert.equal((await facts(page)).session,sessionA);assert.equal((await facts(page)).workspace.title,'Sessao A');assert.equal((await facts(page)).rotation,90);assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'rascunho A ainda nao enviado');assert.match(await page.locator('#messages').textContent(),/É o OD\./);
 // Geração REAL pela prévia editável e confirmação de teclado.
 await freeMenuClick(page,'#free-generate-pdf');await page.waitForSelector('#free-pdf-dialog[open]');
 assert.equal(await page.locator('#free-pdf-content').inputValue(),'É o OD.','origem vem do texto cru do histórico');
 await page.locator('#free-pdf-title').fill('Resumo revisado');await page.locator('#free-pdf-content').fill('# Resumo revisado\n\nMaterial verificado pelo usuario.\n\n$$a^2+b^2=c^2$$');
 await page.waitForSelector('#free-pdf-preview .katex');await page.locator('#free-pdf-title').press('Enter');
 await page.waitForFunction(()=>{const S=window.__mesaState;return !document.querySelector('#free-pdf-dialog').open&&S.workspace?.materials?.length===2&&S.panels[0]?.doc&&S.panels[0].path!==S.workspace.materials[0].path;},undefined,{timeout:60000});
 const generated=await facts(page),generatedPath=generated.path;assert.equal(fs.readFileSync(generatedPath).subarray(0,5).toString(),'%PDF-');
 const generatedText=await page.evaluate(async()=>{const {S}=await import('./src/state.mjs');return (await (await S.panels[0].doc.getPage(1)).getTextContent()).items.map(x=>x.str).join(' ');});
 assert.match(generatedText,/Resumo revisado/);assert.match(generatedText,/Material verificado pelo usuario/,'PDF final contém o conteúdo revisado');
 assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'rascunho A ainda nao enviado','gerar não perde rascunho do chat');
 const quadro=page.locator('#quadro-tabs'),tabs=quadro.getByRole('tab');
 assert.deepEqual(await tabs.allTextContents(),generated.workspace.materials.map(material=>material.name));
 await quadro.locator('[aria-selected="true"]').filter({hasText:'Resumo revisado'}).waitFor();
 await reviewShot(page,out,'quadro-selected-tab.png');
 const underline=await tabs.last().evaluate(tab=>{
  const selected=getComputedStyle(tab);
  const course=getComputedStyle(document.querySelector('#course-tabs button.active'));
  return {selected:[selected.borderBottomWidth,selected.borderBottomColor,selected.backgroundColor],
   course:[course.borderBottomWidth,course.borderBottomColor,course.backgroundColor]};
 });
 assert.deepEqual(underline.selected,underline.course,'a aba selecionada do Quadro usa o mesmo sublinhado de 2 px e fundo da aba de matéria');
 await tabs.last().press('ArrowLeft');
 await page.waitForFunction(copy=>window.__mesaState.panels[0].path===copy&&document.querySelector('#quadro-tab-0')?.getAttribute('aria-selected')==='true',copy);
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'quadro-tab-0');
 await page.waitForFunction(()=>!window.__mesaState.panels[0].loading);
 const quadroKey=`free:${generated.workspace.sessionId}`;
 await page.evaluate(async()=>{const {layoutSnapshot}=await import('./src/state.mjs');await window.desk.save(layoutSnapshot());});
 const stored=JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8'));
 assert.deepEqual(stored.quadro[quadroKey],{tabs:generated.workspace.materials.map(material=>material.id),open:generated.workspace.materials[0].id});
 await openSessionById(page,sessionB);await waitSession(page,sessionB);
 assert.equal(await quadro.isHidden(),true);
 await openSessionById(page,sessionA);await waitSession(page,sessionA);
 await quadro.locator('#quadro-tab-0[aria-selected="true"]').waitFor();
 assert.equal((await facts(page)).path,copy,'reabrir a sessão restaura a aba escolhida, não a última criada');
 await tabs.last().click();
 await page.waitForFunction(generatedPath=>window.__mesaState.panels[0].path===generatedPath&&!window.__mesaState.panels[0].loading,generatedPath);
 // Cancelar promoção preserva dados; colisão preserva destino existente.
 await freeMenuClick(page,'#free-promote');await page.locator('#free-promote-name').fill('Materia revisada');await stubPicker(ctx.app,null);await page.locator('#free-promote-save').click();
 await page.waitForFunction(()=>/cancelada/.test(document.querySelector('#free-promote-error').textContent));assert.equal((await facts(page)).courseId,'mesa-free');assert.equal(fs.readdirSync(parent).length,1);
 await stubPicker(ctx.app,[parent]);await page.locator('#free-promote-save').click();
 await page.waitForFunction(()=>{const S=window.__mesaState;return S.workspace?.kind==='course'&&S.connected&&!S.connecting&&!document.querySelector('#free-promote-save').disabled;},undefined,{timeout:30000});
 const promoted=await facts(page),courseId=promoted.courseId;
 assert.equal(promoted.session,sessionA,'promoção transfere a conversa nativa');assert.match(await page.locator('#messages').textContent(),/É o OD\./,'promoção conserva histórico');assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'rascunho A ainda nao enviado');assert.equal(promoted.library.length,2);assert.equal(await page.locator(`#course-tabs button[data-id="${courseId}"]`).getAttribute('aria-selected'),'true','nova matéria já aparece ativa');
 const cfg=JSON.parse(fs.readFileSync(path.join(runtime,'config.json'),'utf8'));assert.equal(cfg.customUserValue,'preservar');assert.deepEqual(cfg.desk.customPreference,{keep:true});assert.equal(cfg.desk.panels[0].customTag,'preservar');assert.equal(cfg.courses.some(x=>x.id==='mesa-free'),false);
 const newCourse=cfg.courses.find(x=>x.id===courseId);assert.notEqual(newCourse.path,collision);assert.equal(fs.readFileSync(path.join(collision,'nao-substituir.txt'),'utf8'),'preservar');assert.ok(promoted.path.startsWith(newCourse.path+path.sep));
 await page.locator('#course-tabs button[data-id="mesa-free"]').click();await waitSession(page,sessionB);assert.equal(await sessionLocked(page),false,'a lista de sessões destrava depois de trocar matéria');assert.equal((await facts(page)).workspace.kind,'free');assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'rascunho B');assert.equal((await facts(page)).library.length,0);
 await openSessionById(page,sessionA);await waitSession(page,sessionA);assert.equal((await facts(page)).courseId,courseId,'recibo Livre redireciona para matéria promovida');assert.match(await page.locator('#messages').textContent(),/É o OD\./);assert.deepEqual(fs.readFileSync(original),originalBytes,'original continua intacto após todos os fluxos');
 assert.deepEqual(errors,[],'nenhum erro de renderer no fluxo integrado');
});
console.log('free-study-integration-ui: PASS — UI/IPC reais, impressão PDF, isolamento A/B/restart, rotação, cancelamentos e promoção/reconexão; motor OpenCode simulado.');
