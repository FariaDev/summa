// node tests/consistencia-619-ui.mjs — ajustes de consistência da #619:
// 1) título da sessão livre sem caixa até hover/foco, como o título do chat;
// 2) Observações do Plano no fundo de campo comum (--surface), não no cinza
//    de bloco de código (--code);
// 3) Cancelar do "Chamando o tutor" com a borda do botão secundário comum
//    (--border), não a forte (--border-strong);
// 4) Começar da primeira abertura nasce com foco, mas sem o anel: o anel é do
//    teclado e volta quando quem usa o teclado chega ao botão.
// As cores vêm de sondas com os tokens do próprio tema (claro e escuro).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,tinyPdf,
 statusOnline,setTheme,resizeWindow,FAKE_OPENCODE,fakeEngineLauncher,
} from './helpers.mjs';
import {nextFrames,pollUntil} from './waits.mjs';

/** Cores resolvidas dos tokens no tema corrente, por sonda fora da tela. */
const probeColors=(page)=>page.evaluate(()=>{
 const paint=(cssText)=>{const el=document.createElement('div');el.style.cssText=`position:absolute;${cssText}`;document.body.append(el);const back=getComputedStyle(el).backgroundColor;const edge=getComputedStyle(el).borderTopColor;el.remove();return {back,edge};};
 return {
  surface:paint('background:var(--surface)').back,
  code:paint('background:var(--code)').back,
  raised:paint('background:var(--raised)').back,
  hover:paint('background:var(--hover)').back,
  border:paint('border:1px solid var(--border)').edge,
  borderStrong:paint('border:1px solid var(--border-strong)').edge,
  accentFill:paint('border:1px solid var(--accent-fill)').edge,
 };
});

const styleOf=(page,selector)=>page.evaluate((sel)=>{
 const el=document.querySelector(sel);const c=getComputedStyle(el);
 return {borderColor:c.borderTopColor,background:c.backgroundColor,fontWeight:c.fontWeight,outlineStyle:c.outlineStyle};
},selector);

/* Item 4 (#619): o Começar nasce focado e sem anel; o anel volta com o teclado. */
await withArtifacts('consistencia-619-first-run',async ctx=>{
 ctx.runtime=newRuntime('619firstrun');
 ctx.app=await launchDesk({runtime:ctx.runtime,env:{LEARNING_VAULT:path.join(ctx.runtime,'vault')}});
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 await page.waitForFunction(()=>document.activeElement?.id==='setup-next',undefined,{timeout:15000});
 await nextFrames(page);
 const born=await page.evaluate(()=>{
  const el=document.querySelector('#setup-next');
  return {focusVisible:el.matches(':focus-visible'),outline:getComputedStyle(el).outlineStyle};
 });
 assert.equal(born.focusVisible,false,'sem teclado, o Começar nasce sem :focus-visible (sem moldura dupla)');
 assert.equal(born.outline,'none','sem teclado, nenhum anel desenhado no Começar');
 /* Quem usa o teclado sai e volta ao botão: aí o anel é o do app inteiro. */
 let back=false;
 for(let i=0;i<40&&!back;i++){
  await page.keyboard.press('Shift+Tab');
  back=await page.evaluate(()=>document.activeElement?.id==='setup-next');
 }
 assert.ok(back,'Shift+Tab circula e volta ao Começar');
 assert.equal(await page.evaluate(()=>document.querySelector('#setup-next').matches(':focus-visible')),true,'com teclado, o Começar recebe o anel do :focus-visible');
 assert.deepEqual(errors,[],'nenhum erro de página');
});
console.log('item 4 (Começar sem moldura dupla ao nascer): PASS');

/* Itens 2 e 1 (#619): Observações do Plano e título da sessão livre. */
await withArtifacts('consistencia-619-curso',async ctx=>{
 ctx.runtime=newRuntime('619curso');
 const course=seedCourse(ctx.runtime,'calc');
 fs.writeFileSync(path.join(course,'Limites.pdf'),tinyPdf('Limites e derivadas'));
 writeConfigJson(ctx.runtime,{runtimePath:ctx.runtime,vaultPath:ctx.runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(ctx.runtime,{courseId:'calc',theme:'light'});
 ctx.app=await launchDesk({runtime:ctx.runtime});
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await resizeWindow(ctx.app,page,900,650,{content:true}).catch(()=>{});
 await statusOnline(page);

 /* Plano: o campo Observações usa o fundo de campo comum nos dois temas. */
 await page.locator('.study-plan-trigger').click();
 await page.waitForSelector('#study-plan-notes',{state:'visible',timeout:15000});
 await page.evaluate(()=>document.activeElement?.blur());
 for(const theme of ['light','dark']){
  await setTheme(page,theme);
  const colors=await probeColors(page);
  const notes=await styleOf(page,'#study-plan-notes');
  assert.equal(notes.background,colors.surface,`${theme}: Observações no fundo --surface`);
  assert.notEqual(notes.background,colors.code,`${theme}: Observações fora do cinza --code`);
  /* Rodada 4 (letra K): a borda é a forte dos campos das Configurações — no
     escuro a --border é a cor do fundo do popover e o campo lia sem borda. */
  assert.equal(notes.borderColor,colors.borderStrong,`${theme}: Observações com a borda de campo --border-strong`);
 }
 await page.keyboard.press('Escape');

 /* Livre: o título sem caixa até o hover, e com o fio do acento no foco. */
 const config=await page.evaluate(()=>window.desk.getConfig());
 await page.evaluate(async(cfg)=>{
  const state=await import('./src/state.mjs');
  await state.loadCourse({
   state:{},config:cfg.config,library:[],course:'Livre',courseId:'mesa-free',
   courses:[{id:'calc',name:'Cálculo I'},{id:'mesa-free',name:'Livre'}],
   preferred:[],pending:{items:[]},resume:null,bookmarks:[],review:[],messages:[],
   workspace:{kind:'free',id:'mesa-free',title:'Sessão livre',materials:[]},
   session:'pi-livre-619.jsonl',sessions:[{label:'Livre 1',path:'pi-livre-619.jsonl'}],
   captureAvailable:false,detectedPi:'',platform:'darwin',deskVersion:'0.0.0-test',engine:'pi',
  });
 },config);
 await page.waitForFunction(()=>!document.querySelector('#free-bar').hidden,undefined,{timeout:20000});
 await page.waitForFunction(()=>document.querySelector('#free-title')?.value==='Sessão livre',undefined,{timeout:20000});
 await setTheme(page,'light');
 await page.evaluate(()=>document.activeElement?.blur());
 const rest=await styleOf(page,'#free-title');
 assert.equal(rest.borderColor,'rgba(0, 0, 0, 0)','sem foco, o título não tem borda visível');
 assert.equal(rest.background,'rgba(0, 0, 0, 0)','sem foco, o título é transparente como o do chat');
 assert.equal(rest.fontWeight,'600','o título pesa como o título do chat');
 const colors=await probeColors(page);
 await page.locator('#free-title').hover();
 assert.equal((await styleOf(page,'#free-title')).background,colors.hover,'no hover, o título acende como os botões quietos da barra');
 await page.locator('#free-title').focus();
 const focused=await styleOf(page,'#free-title');
 assert.equal(focused.borderColor,colors.accentFill,'no foco, o fio é o do acento');
 assert.equal(focused.background,colors.raised,'no foco, o fundo é o de campo levantado');
 assert.deepEqual(errors,[],'nenhum erro de página');
});
console.log('itens 2 e 1 (Plano e título livre): PASS');

/* Item 3 (#619): o Cancelar do "Chamando o tutor" com a borda secundária comum.
   Mesmo portão de tutor-calling-ui: o motor espera o arquivo e a janela
   "ligando" fica aberta enquanto o teste olha. */
function writeGatePi(runtime){
 const wrapper=path.join(runtime,'opencode-gate.mjs');
 fs.writeFileSync(wrapper,`#!/usr/bin/env node
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const gate=path.join(here,'opencode-gate.open');
const timer=setInterval(()=>{ if(!fs.existsSync(gate))return; clearInterval(timer);
 const child=spawn(process.execPath,[${JSON.stringify(FAKE_OPENCODE)},...process.argv.slice(2)],{stdio:'inherit'});
 child.on('exit',code=>process.exit(code??0)); },50);
`);
 fs.chmodSync(wrapper,0o755);
 return {launcher:fakeEngineLauncher(wrapper),gate:path.join(runtime,'opencode-gate.open')};
}

await withArtifacts('consistencia-619-chamando',async ctx=>{
 ctx.runtime=newRuntime('619chamando');
 const course=seedCourse(ctx.runtime,'calc');
 fs.writeFileSync(path.join(course,'Limites.pdf'),tinyPdf('Limites e derivadas'));
 writeConfigJson(ctx.runtime,{runtimePath:ctx.runtime,vaultPath:ctx.runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(ctx.runtime,{courseId:'calc',theme:'light'});
 const gate=writeGatePi(ctx.runtime);
 ctx.app=await launchDesk({runtime:ctx.runtime,env:{LEARNING_DESK_OPENCODE:gate.launcher}});
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.waitForSelector('#tutor-state[data-state="connecting"]',{timeout:20000});
 for(const theme of ['light','dark']){
  await setTheme(page,theme);
  const colors=await probeColors(page);
  /* A borda do botão tem transição de cor; no Windows da CI a leitura logo após
     a troca de tema pegou a cor do tema anterior (run 48294414367 na main e PR
     #743). Espera a borda assentar e mantém a asserção sobre o último valor. */
  const cancel=await pollUntil(()=>styleOf(page,'#connect-cancel'),(style)=>style.borderColor===colors.border,{timeout:3000,what:`a borda do Cancelar assentar no tema ${theme}`,onTimeout:'return'});
  assert.equal(cancel.borderColor,colors.border,`${theme}: Cancelar com a borda --border do botão secundário comum`);
  assert.notEqual(cancel.borderColor,colors.borderStrong,`${theme}: Cancelar fora da borda forte`);
 }
 /* Abre o portão antes de fechar, como tutor-calling-ui. */
 fs.writeFileSync(gate.gate,'');
 await statusOnline(page);
 assert.deepEqual(errors,[],'nenhum erro de página');
});
console.log('item 3 (Cancelar do Chamando o tutor): PASS');
console.log('consistencia-619-ui: PASS');
