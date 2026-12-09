/* node tests/settings-course-removal-ui.mjs — #516: remover uma matéria nas
   Configurações, Salvar, fechar e reabrir o app. A descoberta do cofre
   (`<vault>/Courses/<matéria>/_state.md`) não pode trazer a removida de
   volta; a pasta continua no disco. Remover a adicionada por pasta também vale.
   Re-adicionar a mesma pasta nas Configurações tira a oculta e a matéria
   volta. Roda com userData isolado (`writeUserDataEntry`): o config.json do
   usuário nunca é tocado e a persistência é a de verdade. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK,deskEnv,freezeMotion,newRuntime,reviewShot,screenshotDirectory,seedCourse,tinyPdf,withArtifacts,writeConfigJson,writeUserDataEntry} from './helpers.mjs';

const SHOT_DIR=screenshotDirectory('course-removal');

await withArtifacts('settings-course-removal',async ctx=>{
 const runtime=ctx.runtime=newRuntime('course-removal');
 const vault=path.join(runtime,'learning');
 const discovered=seedCourse(runtime,'Calculus I');
 fs.writeFileSync(path.join(discovered,'_state.md'),'---\ncourse: Calculus I\n---\n');
 const manual=path.join(runtime,'minha-materia');
 fs.mkdirSync(manual,{recursive:true});
 fs.writeFileSync(path.join(manual,'lista.pdf'),tinyPdf('Lista'));
 writeConfigJson(runtime,{
  runtimePath:runtime,
  vaultPath:vault,
  /* A descoberta NÃO está no config.courses: é o caso principal do review.
     O formulário mostra a lista mesclada (`visibleCourses`). */
  courses:[{id:'minha-materia',name:'Minha matéria',path:manual}]
 });
 const configFile=path.join(runtime,'config.json');
 const readConfig=()=>JSON.parse(fs.readFileSync(configFile,'utf8'));
 /* O entry isola appData/userData no runtime antes do main; sem o override de
    runtime do harness, o Salvar grava como no app instalado. */
 const entry=writeUserDataEntry(runtime);
 const env=deskEnv(runtime);
 delete env.LEARNING_DESK_RUNTIME;
 const launch=()=>electron.launch({args:[entry],cwd:DESK,env});
 const ready=page=>page.waitForSelector('.pdf-panel',{timeout:30000});
 const tabs=page=>page.evaluate(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]')].map(button=>button.dataset.id).filter(Boolean));
 const open=async page=>{
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
 };
 const rows=page=>page.evaluate(()=>[...document.querySelectorAll('#cfg-courses .cfg-course')]
  .map(row=>({id:row.dataset.id,name:row.querySelector('.cfg-name').value,path:row.querySelector('.cfg-path').value}))
  .filter(row=>row.path));
 const save=async page=>{
  await page.locator('#settings-save').click();
  await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open,undefined,{timeout:15000});
  await page.waitForSelector('.pdf-panel',{timeout:15000});
 };

 ctx.app=await launch();
 let page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await ready(page);
 await freezeMotion(page);
 await open(page);
 assert.deepEqual(await rows(page).then(list=>list.map(row=>row.id)),['Calculus I','minha-materia'],'as duas linhas aparecem antes de remover');
 assert.ok((await tabs(page)).includes('Calculus I'),'a descoberta está na barra antes de remover');
 await reviewShot(page,SHOT_DIR,'antes.png');

 /* Remove só a descoberta: a pasta continua no cofre. */
 await page.locator('#cfg-courses .cfg-course[data-id="Calculus I"] .cfg-remove').click();
 await save(page);
 let saved=readConfig();
 assert.deepEqual(saved.courses.map(course=>course.id),['minha-materia'],'só a manual ficou no config');
 assert.deepEqual(saved.hiddenCourses,[{id:'Calculus I',path:discovered}],'a removida ficou oculta, com a pasta intacta');
 assert.ok(!(await tabs(page)).includes('Calculus I'),'a barra perde a descoberta na hora');
 assert.ok(fs.existsSync(path.join(discovered,'_state.md')),'a pasta da matéria não é apagada');

 /* Reinicia: a descoberta não volta; a manual continua. */
 await ctx.app.close();
 ctx.app=await launch();
 page=await ctx.app.firstWindow();
 page.on('pageerror',error=>errors.push(error.message));
 await ready(page);
 await freezeMotion(page);
 assert.ok(!(await tabs(page)).includes('Calculus I'),'a descoberta não volta depois de reiniciar');
 assert.ok((await tabs(page)).includes('minha-materia'),'a manual continua');
 await open(page);
 assert.deepEqual(await rows(page).then(list=>list.map(row=>row.id)),['minha-materia'],'a lista reabre sem a removida');
 await reviewShot(page,SHOT_DIR,'depois.png');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 await ctx.app.close();

 /* Re-adicionar a mesma pasta tira a oculta e a matéria volta. Sem nome, o id
    volta a ser o nome da pasta (o mesmo da descoberta), como na linha original. */
 ctx.app=await launch();
 page=await ctx.app.firstWindow();
 page.on('pageerror',error=>errors.push(error.message));
 await ready(page);
 await freezeMotion(page);
 await open(page);
 await page.locator('#cfg-add-course').click();
 const added=page.locator('#cfg-courses .cfg-course').last();
 await added.locator('.cfg-path').fill(discovered);
 await save(page);
 saved=readConfig();
 assert.deepEqual(saved.courses.map(course=>course.id),['minha-materia','Calculus I'],'a pasta voltou ao config');
 assert.deepEqual(saved.hiddenCourses,[],'a oculta saiu da lista ao re-adicionar a pasta');
 await ctx.app.close();
 ctx.app=await launch();
 page=await ctx.app.firstWindow();
 page.on('pageerror',error=>errors.push(error.message));
 await ready(page);
 assert.equal((await tabs(page)).filter(id=>id==='Calculus I').length,1,'a matéria re-adicionada volta depois de reiniciar, uma vez só');
 await reviewShot(page,SHOT_DIR,'readicionada.png');

 assert.deepEqual(errors,[]);
 console.log('PASS: remover matéria nas Configurações esconde a descoberta do cofre depois de salvar e reiniciar; re-adicionar a pasta a traz de volta.');
});

/* #663: matéria com pasta temporariamente ausente (disco externo desmontado)
   não aparece no formulário, mas salvar outra coisa nas Configurações não
   pode apagá-la do config.json: ela continua lá, intacta, e volta à tela
   quando a pasta retorna. É o caminho real do handler `save-config` do main
   (click em Salvar → IPC → config.json), não a composição das funções. */
await withArtifacts('settings-missing-course',async ctx=>{
 const runtime=ctx.runtime=newRuntime('course-missing');
 const vault=path.join(runtime,'learning');
 fs.mkdirSync(path.join(vault,'Courses'),{recursive:true});
 const manual=path.join(runtime,'minha-materia');
 fs.mkdirSync(manual,{recursive:true});
 fs.writeFileSync(path.join(manual,'lista.pdf'),tinyPdf('Lista'));
 const absent=path.join(runtime,'disco-externo','Física I');
 const absentEntry={id:'fisica',name:'Física',path:absent,color:'#2244aa'};
 writeConfigJson(runtime,{
  runtimePath:runtime,
  vaultPath:vault,
  courses:[{id:'minha-materia',name:'Minha matéria',path:manual},absentEntry]
 });
 const configFile=path.join(runtime,'config.json');
 const readConfig=()=>JSON.parse(fs.readFileSync(configFile,'utf8'));
 const entry=writeUserDataEntry(runtime);
 const env=deskEnv(runtime);
 delete env.LEARNING_DESK_RUNTIME;
 const launch=()=>electron.launch({args:[entry],cwd:DESK,env});
 const ready=page=>page.waitForSelector('.pdf-panel',{timeout:30000});
 const tabs=page=>page.evaluate(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]')].map(button=>button.dataset.id).filter(Boolean));
 const open=async page=>{
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
 };
 const rows=page=>page.evaluate(()=>[...document.querySelectorAll('#cfg-courses .cfg-course')]
  .map(row=>({id:row.dataset.id,name:row.querySelector('.cfg-name').value,path:row.querySelector('.cfg-path').value}))
  .filter(row=>row.path));
 const save=async page=>{
  await page.locator('#settings-save').click();
  await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open,undefined,{timeout:15000});
  await page.waitForSelector('.pdf-panel',{timeout:15000});
 };

 ctx.app=await launch();
 let page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await ready(page);
 await freezeMotion(page);
 assert.ok((await tabs(page)).includes('minha-materia'),'a matéria presente abre na barra');
 assert.ok(!(await tabs(page)).includes('fisica'),'a de pasta ausente não aparece na barra');
 await open(page);
 assert.deepEqual(await rows(page).then(list=>list.map(row=>row.id)),['minha-materia'],'a ausente não é linha do formulário');

 /* Salvar outra coisa (renomear a presente) pelo botão Salvar de verdade. */
 await page.locator('#cfg-courses .cfg-course[data-id="minha-materia"] .cfg-name').fill('Matéria renomeada');
 await save(page);
 const saved=readConfig();
 assert.deepEqual(saved.courses,[
  {id:'minha-materia',name:'Matéria renomeada',path:manual},
  absentEntry
 ],'depois do Salvar real, a matéria de pasta ausente continua no config.json, intacta');
 assert.deepEqual(saved.hiddenCourses,[],'ela não vira oculta: nunca foi removida');

 /* O disco volta: a matéria reaparece na barra e nas Configurações. */
 fs.mkdirSync(absent,{recursive:true});
 await ctx.app.close();
 ctx.app=await launch();
 page=await ctx.app.firstWindow();
 page.on('pageerror',error=>errors.push(error.message));
 await ready(page);
 await freezeMotion(page);
 assert.ok((await tabs(page)).includes('fisica'),'com a pasta de volta, a matéria reaparece na barra');
 await open(page);
 assert.deepEqual((await rows(page)).map(row=>row.id).sort(),['fisica','minha-materia'],'e volta a ser linha nas Configurações');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 await ctx.app.close();

 assert.deepEqual(errors,[]);
 console.log('PASS: salvar nas Configurações preserva matéria de pasta ausente no config.json, e ela volta quando a pasta retorna.');
});
