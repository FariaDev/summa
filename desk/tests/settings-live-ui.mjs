// node tests/settings-live-ui.mjs — Aparência e avisos vale na hora (#624):
// sem mudança pendente, a seção ao vivo não mostra Salvar/Cancelar nem a frase
// "valem na hora, sem Salvar"; o tema aplica na hora. Com mudança pendente
// noutra seção, o par volta a aparecer na seção ao vivo (é ele que salva).
// Captura nos dois temas, 1440×900 e 900×650, para olho humano.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,tinyPdf,
 screenshotDirectory,setTheme,freezeMotion,resizeWindow
} from './helpers.mjs';
import {nextFrames} from './waits.mjs';

const out=process.env.SETTINGS_LIVE_SHOTS||screenshotDirectory('configuracoes-624');
fs.mkdirSync(out,{recursive:true});
const size=(app,page,width,height)=>resizeWindow(app,page,width,height);

await withArtifacts('settings-live',async ctx=>{
 const runtime=ctx.runtime=newRuntime('settings-live');
 const course=seedCourse(runtime,'calc');
 fs.writeFileSync(path.join(course,'Limites.pdf'),tinyPdf('Limites'));
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc'});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await size(ctx.app,page,1440,900);
 await page.waitForSelector('.pdf-panel',{timeout:30000});
 await freezeMotion(page);

 const openSettings=async()=>{
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
  await page.locator('#settings-tab-avisos').click();
 };
 const footer=()=>page.evaluate(()=>{
  const save=document.querySelector('#settings-save');
  const cancel=document.querySelector('#settings-dialog .settings-actions button[value="cancel"]');
  return {hint:document.querySelector('#settings-hint').textContent.trim(),saveVisible:!!save?.offsetParent,cancelVisible:!!cancel?.offsetParent};
 });
 const shot=async name=>{await page.mouse.move(2,2);await page.screenshot({path:path.join(out,name)});};

 /* Quatro combos medidos antes da conferência: a captura do estado errado
    (antes do conserto) sai inteira para a evidência da PR. */
 const seen=[];
 for(const [width,height] of [[1440,900],[900,650]]){
  await size(ctx.app,page,width,height);
  for(const theme of ['light','dark']){
   await setTheme(page,theme);
   const tag=`${theme}-${width}x${height}`;
   await openSettings();
   await shot(`avisos-${tag}.png`);
   seen.push({tag,...await footer()});
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
  }
 }
 for(const combo of seen){
  assert.equal(combo.hint,'',`${combo.tag}: a seção ao vivo não diz "valem na hora, sem Salvar"`);
  assert.equal(combo.saveVisible,false,`${combo.tag}: sem mudança pendente, Salvar some`);
  assert.equal(combo.cancelVisible,false,`${combo.tag}: sem mudança pendente, Cancelar some`);
 }

 /* Comportamento ao vivo e mudança pendente noutra seção. */
 await size(ctx.app,page,1440,900);
 await setTheme(page,'light');
 await openSettings();
 const current=await page.evaluate(()=>document.documentElement.dataset.theme||'auto');
 await page.locator(`#theme-mode [data-level="${current==='dark'?'light':'dark'}"]`).click();
 await page.waitForFunction(value=>document.documentElement.dataset.theme===value,current==='dark'?'light':'dark',{timeout:5000});
 let f=await footer();
 assert.equal(f.saveVisible,false,'o tema aplica na hora e o Salvar continua escondido');
 await page.locator('#settings-tab-materias').click();
 await shot('materias-claro-1440x900.png');
 assert.equal((await footer()).saveVisible,true,'nas seções de formulário o Salvar continua');
 const nameField=page.locator('#cfg-courses .cfg-course').first().locator('.cfg-name');
 const original=await nameField.inputValue();
 await nameField.fill(`${original} editado`);
 await nextFrames(page);
 await page.locator('#settings-tab-avisos').click();
 f=await footer();
 assert.equal(f.saveVisible,true,'com mudança pendente noutra seção, o Salvar volta mesmo na seção ao vivo');
 assert.equal(f.cancelVisible,true,'com mudança pendente, o Cancelar volta junto');
 assert.equal(f.hint,'','com mudança pendente, o rodapé não contradiz o Salvar visível');
 await page.locator('#settings-tab-materias').click();
 await page.locator('#cfg-courses .cfg-course').first().locator('.cfg-name').fill(original);
 await nextFrames(page);
 await page.locator('#settings-tab-avisos').click();
 f=await footer();
 assert.equal(f.saveVisible,false,'sem mudança pendente, o Salvar some de novo');
 /* Revisão da #624: valor posto por programa, sem evento de campo (como o
    `#cfg-vault-browse` e o `BrowseCourse`, que gravam sem sincronizar o
    rodapé), e troca de seção pela seta do teclado, sem clique — o rodapé
    tem de recalcular a pendência, não confiar no cache. */
 const vault=page.locator('#cfg-vault');
 const vaultOriginal=await vault.inputValue();
 await vault.evaluate((el,value)=>{el.value=value;},`${vaultOriginal}-outra`);
 /* Só teclado daqui em diante: foco programático e setas, nenhum clique que
    sincronize o rodapé por tabela. */
 await page.locator('#settings-tab-avisos').focus();
 for(let i=0;i<4;i++)await page.keyboard.press('ArrowLeft');
 await page.waitForFunction(()=>document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec==='materias');
 for(let i=0;i<4;i++)await page.keyboard.press('ArrowRight');
 await page.waitForFunction(()=>document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec==='avisos');
 f=await footer();
 assert.equal(f.saveVisible,true,'mudança por programa + seta: o Salvar aparece na seção ao vivo');
 assert.equal(f.cancelVisible,true,'mudança por programa + seta: o Cancelar aparece junto');
 await vault.evaluate((el,value)=>{el.value=value;},vaultOriginal);
 for(let i=0;i<4;i++)await page.keyboard.press('ArrowLeft');
 for(let i=0;i<4;i++)await page.keyboard.press('ArrowRight');
 await page.waitForFunction(()=>document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec==='avisos');
 assert.equal((await footer()).saveVisible,false,'restaurado, o par some de novo');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 assert.deepEqual(errors,[],'nenhum erro de página');
});

console.log('settings-live-ui: PASS — seção ao vivo sem Salvar/Cancelar nem frase, tema na hora, par de volta com mudança pendente.');
console.log('capturas em',out);
