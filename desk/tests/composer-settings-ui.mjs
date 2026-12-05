// node tests/composer-settings-ui.mjs — Recursos da mesa → Caixa de mensagem
// (pedido do Lucas, 2026-12-04): desligar o "Vai junto" esconde a linha embaixo
// da caixa e o painel Contexto continua em Mais opções; as ações à vista são as
// mesmas do clique direito no clipe, até duas, e as duas escolhas vão para o
// desk.json (nunca para o config.json) ao Salvar.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {captureFixtureEnv,launchDesk,tinyPdf,newRuntime,resizeWindow,screenshotDirectory,seedCourse,statusOnline,tutorMore,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const rowIds=page=>page.evaluate(()=>[...document.querySelectorAll('#composer-box .composer-actions [data-pinned="true"]')].map(el=>el.id));

const shots=screenshotDirectory('composer-settings');

await withArtifacts('composer-settings',async ctx=>{
 const runtime=ctx.runtime=newRuntime('composer-settings');
 const course=seedCourse(runtime,'calc');
 const pdf=path.join(course,'Limites.pdf');fs.writeFileSync(pdf,tinyPdf('Limites'));
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',courseStates:{calc:{pdfs:[{path:pdf,page:2}],study:{title:'Limites · questão 2',xopp:''}}}});
 ctx.app=await launchDesk({runtime,env:captureFixtureEnv(runtime)});
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await resizeWindow(ctx.app,page,1440,900,{content:true});
 await statusOnline(page);
 const line=page.locator('#context-line');
 await line.waitFor();
 assert.deepEqual(await rowIds(page),['check'],'padrão: o Conferir à vista');

 /* ---------- 1. o grupo mora em Recursos da mesa e mostra o que vale ---------- */
 const open=async()=>{
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
  await page.locator('#settings-tab-mesa').click();
 };
 await open();
 const along=page.locator('#cfg-composer-along');
 await along.waitFor();
 assert.equal(await along.isChecked(),true,'o Vai junto vem ligado');
 assert.equal(await page.locator('#cfg-composer-pin-check').isChecked(),true);
 assert.equal(await page.locator('#cfg-composer-pin-attach-file').isChecked(),false);
 assert.match(await page.locator('#composer-group').textContent(),/“Vai junto” embaixo da caixa de mensagem/);
 assert.match(await page.locator('#cfg-composer-pins').textContent(),/Conferir .* à vista na caixa de mensagem.*Até 2 à vista/s);
 assert.equal(await page.locator('#cfg-composer-pins').getAttribute('aria-label'),'Ações à vista na fileira');
 assert.equal(await page.locator('#settings-sec-mesa .set-group-label').count(),0,'Recursos da mesa segue sem rótulo de grupo');
 await page.locator('#composer-group').scrollIntoViewIfNeeded();
 await page.screenshot({path:path.join(shots,'caixa-de-mensagem.png')});

 /* ---------- 2. no teto, a terceira fica desabilitada em vez de recusada ---------- */
 await page.locator('#cfg-composer-pin-attach-file').check();
 assert.equal(await page.locator('#cfg-composer-pin-phone-photo').isDisabled(),true,'com duas marcadas, a terceira desabilita');
 await page.locator('#cfg-composer-pin-check').uncheck();
 assert.equal(await page.locator('#cfg-composer-pin-phone-photo').isDisabled(),false,'com uma, volta a valer');
 await along.uncheck();
 assert.equal(await page.locator('#settings-save').isDisabled(),false,'mudar a caixa conta como mudança');

 /* ---------- 3. Salvar aplica e grava no desk.json ---------- */
 await page.locator('#settings-save').click();
 await page.locator('#settings-dialog').waitFor({state:'hidden'});
 await line.waitFor({state:'hidden'});
 await page.screenshot({path:path.join(shots,'sem-vai-junto.png')});
 await page.waitForFunction(()=>document.querySelector('#attach-file')?.dataset.pinned==='true');
 assert.deepEqual(await rowIds(page),['attach-file'],'só a ação escolhida fica à vista');
 const deskFile=path.join(runtime,'desk.json');
 const saved=await pollUntil(()=>{
  try{const desk=JSON.parse(fs.readFileSync(deskFile,'utf8'));return {pins:desk.composerPins,along:desk.composerAlong};}catch{return null;}
 },value=>value?.along===false&&value.pins?.join()==='attach-file',{what:'a escolha chegar ao desk.json'});
 assert.deepEqual(saved,{pins:['attach-file'],along:false});
 const config=JSON.parse(fs.readFileSync(path.join(runtime,'config.json'),'utf8'));
 assert.equal(config.composerAlong,undefined,'o config.json não ganha o campo');
 assert.equal(config.desk?.composerAlong,undefined);

 /* ---------- 4. o painel Contexto continua em Mais opções ---------- */
 await tutorMore(page,'#more-context').click();
 await page.locator('#context-dock').waitFor();
 await page.keyboard.press('Escape');

 /* ---------- 5. sobrevive ao reload; religar devolve a linha ---------- */
 await page.reload({waitUntil:'load'});
 await statusOnline(page);
 await page.waitForFunction(()=>document.body.classList.contains('no-goes-line'));
 assert.equal(await line.isHidden(),true,'desligado continua desligado depois do reload');
 await open();
 assert.equal(await along.isChecked(),false);
 await along.check();
 await page.locator('#settings-save').click();
 await page.locator('#settings-dialog').waitFor({state:'hidden'});
 await line.waitFor();
 assert.deepEqual(errors,[],'sem erro de página');
 console.log('composer-settings-ui: PASS — Vai junto some e volta pelas Configurações; ações à vista até duas; tudo no desk.json e de volta no reload.');
});
