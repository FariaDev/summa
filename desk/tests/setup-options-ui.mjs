import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK,deskEnv,newRuntime,tinyPdf,withArtifacts,screenshotDirectory,setTheme,freezeMotion,resizeWindow,writeUserDataEntry,captureFixtureEnv} from './helpers.mjs';
import {settle} from './layout-measure.mjs';

/* Escolhas das Configurações na primeira abertura (setup-options.mjs): o tema
   em Boas-vindas, ao lado do acento; no Pronto, o programa do Conferir à vista
   e o bloco recolhido "Mais opções" (atalho global, som, notificação, tamanho
   do texto do chat). Cada escolha vale na hora e chega ao estado de interface
   (`desk.json`) quando a matéria nasce; nada vai para o `config.json`.
   PDFs sintéticos; userData e HOME isolados. */

const SHOT_DIR=screenshotDirectory('setup-opcoes');

function scenario(tag){
 const runtime=newRuntime(tag);
 const home=path.join(runtime,'home');
 fs.mkdirSync(home,{recursive:true});
 const entry=writeUserDataEntry(runtime);
 const configFile=path.join(runtime,'config.json');
 fs.writeFileSync(configFile,JSON.stringify({runtimePath:runtime,courses:[]}));
 const pdfs=path.join(runtime,'pdfs');
 fs.mkdirSync(pdfs,{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Limites.pdf'),tinyPdf('Limites',1));
 /* #590: o binário fica no caminho que a produção usa (`~/.opencode/bin`),
    então a frase do login mostra a forma curta e colável, sem reticências. */
 const fakeOpencode=path.join(home,'.opencode','bin','opencode');
 if(process.platform!=='win32'){
  fs.mkdirSync(path.dirname(fakeOpencode),{recursive:true});
  fs.symlinkSync(path.resolve(import.meta.dirname,'fake-opencode.mjs'),fakeOpencode);
 }
 const launch=()=>{
  const env=deskEnv(runtime,captureFixtureEnv(runtime,{HOME:home,USERPROFILE:home,...(process.platform==='win32'?{}:{LEARNING_DESK_OPENCODE:fakeOpencode})}));delete env.LEARNING_DESK_RUNTIME;
  return electron.launch({args:[entry],cwd:DESK,env});
 };
 return {runtime,launch,configFile,pdfs};
}

const walkTo=async(page,step)=>{
 for(let guard=0;guard<12;guard++){
  if(await page.locator('#setup-card').getAttribute('data-step')===step)return;
  await page.locator('#setup-next').click();
 }
 throw new Error(`não chegou ao passo "${step}"`);
};

const themeFacts=page=>page.evaluate(()=>({
 html:document.documentElement.dataset.theme||'auto',
 checked:[...document.querySelectorAll('#setup-theme [aria-checked="true"]')].map(b=>b.dataset.themeChoice),
 labels:[...document.querySelectorAll('#setup-theme [data-theme-choice]')].map(b=>b.textContent.trim()),
 label:document.querySelector('#setup-theme-label')?.textContent.trim(),
 beforeAccent:!!(document.querySelector('#setup-theme')?.compareDocumentPosition(document.querySelector('#setup-accent'))&Node.DOCUMENT_POSITION_FOLLOWING),
 tabStops:[...document.querySelectorAll('#setup-theme [data-theme-choice]')].filter(b=>b.tabIndex===0).length,
}));

/* Nada sai da área do cartão nem do próprio controle. */
const readyFit=page=>page.evaluate(()=>{
 const card=document.querySelector('#setup-card').getBoundingClientRect();
 const parts=['#setup-conferir','#setup-more','#setup-more-summary','#setup-reading-size'].map(sel=>{
  const el=document.querySelector(sel);const r=el.getBoundingClientRect();
  return {sel,inside:r.left>=card.left-0.5&&r.right<=card.right+0.5,clipped:el.scrollWidth>el.clientWidth+1};
 });
 return {hScroll:document.documentElement.scrollWidth>document.documentElement.clientWidth+1,parts};
});

await withArtifacts('setup-opcoes',async ctx=>{
 const s=scenario('setup-options');
 ctx.runtime=s.runtime;
 ctx.app=await s.launch();
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 await freezeMotion(page);
 await resizeWindow(ctx.app,page,1440,900);await settle(page);

 /* Tema em Boas-vindas: três opções, Sistema marcado, uma parada de Tab. */
 let theme=await themeFacts(page);
 assert.deepEqual(theme,{html:'auto',checked:['auto'],labels:['Sistema','Claro','Escuro'],label:'Tema',beforeAccent:true,tabStops:1});
 await page.locator('#setup-theme [data-theme-choice="dark"]').click();
 theme=await themeFacts(page);
 assert.equal(theme.html,'dark','o tema vale na hora');
 assert.deepEqual(theme.checked,['dark']);
 assert.equal(await page.evaluate(()=>document.querySelector('#theme-mode [aria-checked="true"]')?.dataset.level),'dark','as Configurações mostram o mesmo tema');
 await page.screenshot({path:path.join(SHOT_DIR,'tema-escuro-1440x900.png')});
 /* Setas: de Escuro, → volta a Sistema e o foco acompanha. */
 await page.locator('#setup-theme [data-theme-choice="dark"]').focus();
 await page.keyboard.press('ArrowRight');
 theme=await themeFacts(page);
 assert.deepEqual([theme.html,theme.checked[0]],['auto','auto']);
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset.themeChoice),'auto');
 await page.keyboard.press('ArrowRight');
 assert.equal((await themeFacts(page)).html,'light');

 /* Inglês troca os rótulos. */
 await page.locator('#first-run-language [data-language="en"]').click();
 await page.waitForFunction(()=>document.querySelector('#setup-theme-label')?.textContent==='Theme');
 assert.deepEqual((await themeFacts(page)).labels,['System','Light','Dark']);
 await page.locator('#first-run-language [data-language="pt-BR"]').click();
 await page.waitForFunction(()=>document.querySelector('#setup-theme-label')?.textContent==='Tema');

 /* Até o Pronto. */
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Cálculo');
 await walkTo(page,'folder');
 await ctx.app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},[s.pdfs]);
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await walkTo(page,'ready');

 const ready=await page.evaluate(()=>({
  conferir:document.querySelector('#setup-conferir')?.hidden===false,
  app:document.querySelector('#setup-conferir-app')?.textContent.trim(),
  label:document.querySelector('#setup-conferir-label')?.textContent.trim(),
  moreOpen:document.querySelector('#setup-more')?.open,
  summary:document.querySelector('#setup-more-summary')?.textContent.trim(),
  afterSummary:!!(document.querySelector('#setup-summary').compareDocumentPosition(document.querySelector('#setup-conferir'))&Node.DOCUMENT_POSITION_FOLLOWING),
 }));
 assert.equal(ready.conferir,true,'o programa do Conferir aparece no Pronto');
 assert.match(ready.app,/^O Conferir vai usar .+\.$/);
 assert.equal(ready.label,'Conferir');
 assert.equal(ready.moreOpen,false,'Mais opções começa recolhido');
 assert.equal(ready.summary,'Mais opções');
 assert.equal(ready.afterSummary,true);

 await page.locator('#setup-more-summary').click();
 const more=await page.evaluate(()=>({
  open:document.querySelector('#setup-more').open,
  labels:[...document.querySelectorAll('#setup-more label')].map(l=>l.textContent.replace(/\s+/g,' ').trim()),
  sizes:[...document.querySelectorAll('#setup-reading-size option')].map(o=>o.value),
  size:document.querySelector('#setup-reading-size').value,
  global:document.querySelector('#setup-conferir-global').checked,
 }));
 assert.equal(more.open,true);
 assert.equal(more.labels.length,4);
 assert.match(more.labels[0],/^Conferir com .+ de qualquer programa$/);
 assert.deepEqual(more.labels.slice(1,3),['Som','Notificação']);
 assert.deepEqual(more.sizes,['small','normal','large','larger']);
 assert.equal(more.size,'normal');
 assert.equal(more.global,false,'o atalho global segue desligado por padrão');

 /* A captura e a queixa da #590 são do estado de chegada: recolhido. */
 await page.locator('#setup-more-summary').click();
 for(const [label,[width,height]] of [['1440x900',[1440,900]],['900x650',[900,650]]]){
  await resizeWindow(ctx.app,page,width,height);await settle(page);
  const fit=await readyFit(page);
  assert.equal(fit.hScroll,false,`${label}: sem rolagem horizontal`);
  for(const part of fit.parts)assert.deepEqual(part,{sel:part.sel,inside:true,clipped:false},`${label}: ${part.sel} cabe`);
  for(const [mode,tag] of [['light','claro'],['dark','escuro']]){
   await setTheme(page,mode);await settle(page);
   await page.screenshot({path:path.join(SHOT_DIR,`pronto-${tag}-${label}.png`)});
  }
 }
 await setTheme(page,'light');
 await resizeWindow(ctx.app,page,1440,900);await settle(page);

 /* #590: a frase do login é do tutor, não uma opção recolhida. Fica acima do
    "Mais opções" e fora dele, para quem pulou o Tutor ainda a ver. O comando
    é o texto copiável: nada de reticências no meio do caminho. */
 const login=await page.evaluate(()=>{
  const note=document.querySelector('#setup-ready-login');
  const more=document.querySelector('#setup-more');
  return {
   hidden:note.hidden,
   insideMore:!!note.closest('#setup-more'),
   beforeMore:!!(note.compareDocumentPosition(more)&Node.DOCUMENT_POSITION_FOLLOWING),
   command:note.querySelector('code')?.textContent||'',
  };
 });
 assert.equal(login.hidden,false,'o tutor está desligado: a frase do login aparece');
 assert.equal(login.insideMore,false,'a frase do login não é conteúdo de "Mais opções"');
 assert.equal(login.beforeMore,true,'a frase do login fica acima de "Mais opções"');
 assert.doesNotMatch(login.command,/…/,'o comando copiável não sai abreviado');
 assert.match(login.command,/\S+ auth login$/,'o comando termina em "auth login" e começa no binário');
 if(process.platform!=='win32')assert.equal(login.command,'~/.opencode/bin/opencode auth login','o caminho curto é o do shell, não uma reticência');

 /* Reabre para as escolhas que vivem dentro do "Mais opções". */
 await page.locator('#setup-more-summary').click();
 await page.waitForFunction(()=>document.querySelector('#setup-more')?.open===true);

 /* Cada escolha vale na hora. */
 await page.locator('#setup-conferir-global').check();
 await page.waitForFunction(async()=>(await window.desk.conferirGlobalGet()).enabled===true);
 await page.locator('#setup-notify-sound').uncheck();
 await page.locator('#setup-notify-sound').check();
 const before=await page.evaluate(()=>document.querySelector('#setup-notify-desktop').checked);
 await page.locator('#setup-notify-desktop').setChecked(!before);
 await page.locator('#setup-reading-size').selectOption('large');
 const live=await page.evaluate(()=>({
  size:document.documentElement.dataset.readingSize,
  settingsSize:document.querySelector('#reading-size [aria-checked="true"]')?.dataset.level,
  prefs:Object.keys(localStorage).map(k=>localStorage.getItem(k)).find(v=>/"sound"/.test(v||''))||'',
 }));
 assert.equal(live.size,'large','o tamanho do texto vale na hora');
 assert.equal(live.settingsSize,'large','as Configurações mostram o mesmo tamanho');
 assert.equal(JSON.parse(live.prefs).sound,true);
 assert.equal(JSON.parse(live.prefs).notify,!before);

 /* Cria a matéria: o estado de interface leva tema e tamanho do texto. */
 await page.locator('#setup-next').click();
 await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout:30000});
 const deskFile=path.join(s.runtime,'desk.json');
 let state={};
 for(let i=0;i<40;i++){
  try{state=JSON.parse(fs.readFileSync(deskFile,'utf8'));if(state.readingSize==='large')break;}catch{}
  await page.waitForTimeout(100); // espera fixa: o desk.json é gravado pelo processo principal, sem evento para esperar
 }
 assert.equal(state.theme,'light');
 assert.equal(state.readingSize,'large');
 const config=JSON.parse(fs.readFileSync(s.configFile,'utf8'));
 assert.equal('theme' in config,false,'o tema não vai para o config.json');
 assert.deepEqual(errors,[]);
});
