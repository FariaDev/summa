import assert from 'node:assert/strict';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,freezeMotion,reviewShot,screenshotDirectory,resizeWindow} from './helpers.mjs';
import {installFakeSwitchIpc} from './fake-installer-switch.mjs';

const out=screenshotDirectory('about-installer-switch');
await withArtifacts('about-installer-switch',async ctx=>{
 const runtime=ctx.runtime=newRuntime('about-installer-switch');
 const course=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc'});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();
 await page.waitForSelector('#settings-menu .nav-trigger');
 await freezeMotion(page);
 await resizeWindow(ctx.app,page,900,650,{content:true});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 for(const [target,label] of [['exe','Windows (.exe)'],['dmg','macOS (DMG)'],['appimage','Linux (AppImage)']]){
  /* #634: quem confirma é o diálogo nativo do main; em DESK_TEST ele é pulado,
     então a recusa é dirigida pela resposta do fake IPC ({cancelled:true}). */
  await ctx.app.evaluate(installFakeSwitchIpc,{target,cancelled:true});
  await page.locator('#settings-menu .nav-trigger').click();await page.locator('#about').click();
  const button=page.locator('#installer-switch');
  await button.waitFor();assert.match(await button.textContent(),new RegExp(label.replace(/[().]/g,'\\$&')));
  await button.click();
  await page.waitForFunction(()=>document.querySelector('#installer-switch')?.disabled===false);
  assert.equal(await ctx.app.evaluate(({ipcMain})=>ipcMain._invokeHandlers.get('test-switch-count')()),1,'a recusa do main volta como resultado e o botão reabilita');
  assert.equal(await page.locator('#about-dialog').isVisible(),true);
  /* Confirmado (o diálogo é pulado em teste): o fake falha e o erro é tratado sem fechar. */
  await ctx.app.evaluate(installFakeSwitchIpc,{target,fail:true});
  await button.click();
  await page.waitForFunction(()=>document.querySelector('#installer-switch')?.disabled===false);
  assert.equal(await ctx.app.evaluate(({ipcMain})=>ipcMain._invokeHandlers.get('test-switch-count')()),1);
  assert.equal(await page.locator('#about-dialog').isVisible(),true);
  const fit=await button.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().right<=innerWidth);
  assert.equal(fit,true);
  await reviewShot(page,out,`${target}-pt-BR.png`);
  await page.locator('#about-dialog .dialog-close').click();
 }
 await ctx.app.evaluate(installFakeSwitchIpc,{target:'appimage'});
 await page.evaluate(async()=>{const text=await import('./src/ui-text.mjs');await text.setUiLanguage('en');});
 await page.locator('#settings-menu .nav-trigger').click();await page.locator('#about').click();
 await page.waitForFunction(()=>document.querySelector('#installer-switch')?.textContent==='Install the Linux version (AppImage)');
 await page.locator('#installer-switch').click();
 await page.waitForFunction(()=>document.querySelector('#installer-switch')?.disabled===false);
 await reviewShot(page,out,'appimage-en.png');
 await page.locator('#about-dialog .dialog-close').click();
 /* "Atualizada." esconde a troca para o instalador (a versão empacotada é a mesma);
    um resultado diferente libera a oferta de novo, sem reabrir o diálogo. */
 await page.evaluate(async()=>{const text=await import('./src/ui-text.mjs');await text.setUiLanguage('pt-BR');});
 await ctx.app.evaluate(installFakeSwitchIpc,{target:'dmg'});
 await ctx.app.evaluate(({ipcMain})=>{ipcMain.removeHandler('update-check');ipcMain.handle('update-check',async()=>({status:'current',version:'1.5.2',notes:'',url:'',current:'1.5.2',checkedAt:Date.now()}));});
 await page.locator('#settings-menu .nav-trigger').click();await page.locator('#about').click();
 await page.waitForFunction(()=>document.querySelector('#about-update .update-text')?.textContent.includes('Atualizada.'));
 await page.waitForFunction(()=>document.querySelector('#about-installer-switch')?.hidden===true);
 assert.equal(await page.locator('#installer-switch').isHidden(),true,'atualizada: sem oferta de troca visível');
 await ctx.app.evaluate(({ipcMain})=>{ipcMain.removeHandler('update-check');ipcMain.handle('update-check',async()=>({status:'error'}));});
 await page.locator('#update-check').click();
 await page.waitForFunction(()=>document.querySelector('#about-update .update-text')?.textContent.includes('Não foi possível verificar agora.'));
 await page.locator('#installer-switch').waitFor();
 assert.match(await page.locator('#installer-switch').textContent(),/macOS \(DMG\)/,'outro resultado libera a troca de novo');
 await reviewShot(page,out,'dmg-verificar-erro.png');
 await page.locator('#about-dialog .dialog-close').click();
 await ctx.app.evaluate(installFakeSwitchIpc,{target:null});
 await page.locator('#settings-menu .nav-trigger').click();await page.locator('#about').click();
 await page.waitForFunction(()=>document.querySelector('#about-installer-switch')?.hidden);
 assert.deepEqual(errors,[]);
});
console.log(`about-installer-switch-ui: PASS — oferta por OS, recusa do main, erro e inglês; capturas em ${out}`);
