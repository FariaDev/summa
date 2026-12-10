import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK,comPrazo,deskEnv,tinyPdf,withArtifacts,freezeMotion,resizeWindow} from './helpers.mjs';
import {settle} from './layout-measure.mjs';

/* Primeira abertura: nenhum controle dos sete passos pode ficar cortado
   nem coberto pela cena, em 1440×900 e em 900×650 (rodada 5, achado 1 —
   regressão da cena dentro do cartão da #890: nas Boas-vindas a 900px o
   Tema aparecia pela metade e a Cor de acento sumia sob o ∫).
   Medida por passo, no estado em que o passo abre: todo controle
   interativo renderizado do painel precisa estar inteiro dentro da área
   visível do passo e ser o alvo do elemento no seu centro.
   Controles dentro de <details> fechado não contam: não estão renderizados
   até abrir; o <summary> deles conta. */

const WIDE=[1440,900],MINIMUM=[900,650];
const MIN_CONTROLS={welcome:7,tour:0,name:5,folder:2,tutor:4,tools:4,ready:3};

/* Runtime em caminho curto de propósito: o resumo do Pronto imprime os
   caminhos da pasta e das notas, e caminho longo quebra linha e empurra os
   controles do fim para fora do painel — a medida passaria a depender do
   checkout, não do layout. No Windows o tmpdir do runner é longo demais
   para isso, então o runtime mora na pasta de teste do desk (curta e
   ignorada pelo git); no POSIX, /tmp/h-fr. O entry fica nessa mesma pasta
   (só dentro da árvore do desk o `require('electron')` resolve) e aponta
   appData/userData para o runtime. */
function scenario(tag){
 const runtime=process.platform==='win32'
  ?path.join(DESK,'.test-runtime-fr',tag)
  :path.join('/tmp/h-fr',tag);
 fs.rmSync(runtime,{recursive:true,force:true});
 const home=path.join(runtime,'home');
 fs.mkdirSync(home,{recursive:true});
 fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({runtimePath:runtime,courses:[]}));
 const pdfs=path.join(runtime,'pdfs','Calculo');
 fs.mkdirSync(pdfs,{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Limites.pdf'),tinyPdf('Limites',2));
 const entryDir=path.join(DESK,'.test-runtime-fr');
 fs.mkdirSync(entryDir,{recursive:true});
 const entry=path.join(entryDir,`${tag}-entry.cjs`);
 fs.writeFileSync(entry,`const {app}=require('electron');app.setPath('appData',${JSON.stringify(runtime)});app.setPath('userData',${JSON.stringify(runtime)});require(${JSON.stringify(path.join(DESK,'main.cjs'))});`);
 return {runtime,home,entry,pdfs};
}

async function boot(ctx,s,size){
 ctx.runtime=s.runtime;
 const env=deskEnv(s.runtime,{HOME:s.home,USERPROFILE:s.home});delete env.LEARNING_DESK_RUNTIME;
 const subindo=electron.launch({args:[s.entry],cwd:DESK,env});
 ctx.app=await comPrazo(subindo,{timeoutMs:60000,mensagem:`a subida do Electron não terminou em 60 s (runtime ${s.runtime}); esperado: o driver do Playwright entregar o app`})
  .catch(error=>{subindo.then(novo=>novo.close().catch(()=>{})).catch(()=>{});throw error;});
 const page=await ctx.app.firstWindow();
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 await freezeMotion(page);
 await resizeWindow(ctx.app,page,...size);
 await settle(page);
 return page;
}

const stepOf=page=>page.locator('#setup-card').getAttribute('data-step');
async function walkTo(page,step){
 for(let guard=0;guard<14;guard++){
  if(await stepOf(page)===step)return;
  await page.locator('#setup-next').click();
 }
 throw new Error(`não chegou ao passo "${step}"; esperado um de welcome, tour, name, folder, tutor, tools, ready`);
}
const stubPicker=(app,paths)=>app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},paths);

/* Os controles renderizados do passo visível, um por um: retângulo inteiro
   dentro da janela e dentro do painel do passo, e o centro sem nada por
   cima (a cena é o suspeito — elemento no centro tem de ser ele ou filho). */
async function controlsOf(page){
 return page.evaluate(()=>{
  const card=document.querySelector('#setup-card');
  const stepEl=document.querySelector(`#setup-card .setup-step[data-step="${card.dataset.step}"]`);
  const stepR=stepEl.getBoundingClientRect();
  const visible=el=>{
   const r=el.getBoundingClientRect();if(r.width<=0||r.height<=0)return false;
   const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden')return false;
   if(el.closest('details:not([open])')&&el.tagName!=='SUMMARY')return false;
   return !el.closest('[hidden]');
  };
  const label=el=>(el.id||el.textContent||el.tagName).replace(/\s+/g,' ').trim().slice(0,40);
  const controls=[...stepEl.querySelectorAll('button,input,select,textarea,a[href],summary,[tabindex]')].filter(visible).map(el=>{
   const r=el.getBoundingClientRect();
   const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   const problems=[];
   if(r.top<-1||r.left<-1||r.bottom>innerHeight+1||r.right>innerWidth+1)problems.push('fora da janela');
   if(r.top<stepR.top-1||r.bottom>stepR.bottom+1||r.left<stepR.left-1||r.right>stepR.right+1)problems.push('cortado pelo painel do passo');
   if(!hit||!(hit===el||el.contains(hit)))problems.push(`coberto por ${(hit&&(hit.id||hit.className||hit.tagName))||'nada'}`);
   return {label:label(el),problems};
  });
  const sceneR=document.querySelector('#setup-scene').getBoundingClientRect();
  const cardR=card.getBoundingClientRect();
  return {
   step:card.dataset.step,
   controls,
   scrolls:stepEl.scrollHeight>stepEl.clientHeight+1,
   scene:{width:Math.round(sceneR.width),height:Math.round(sceneR.height),
    inCard:sceneR.width>0&&sceneR.top>=cardR.top&&sceneR.bottom<=cardR.bottom&&sceneR.left>=cardR.left&&sceneR.right<=cardR.right+1,
    cardHeight:Math.round(cardR.height)},
  };
 });
}

async function assertStepWhole(page,sizeLabel){
 const {step,controls,scrolls,scene}=await controlsOf(page);
 assert.ok(controls.length>=MIN_CONTROLS[step],`${sizeLabel} ${step}: ${controls.length} controles medidos; esperado ao menos ${MIN_CONTROLS[step]} (a medida não pode passar vazia)`);
 const bad=controls.filter(c=>c.problems.length).map(c=>`"${c.label}": ${c.problems.join(', ')}`);
 assert.deepEqual(bad,[],`${sizeLabel} ${step}: controles inteiros e sem nada por cima`);
 assert.equal(scrolls,false,`${sizeLabel} ${step}: o painel rola por dentro (scrollHeight maior que a área visível)`);
 return {step,scene};
}

for(const [label,tag,size] of [['1440×900','fr-controls-1440',WIDE],['900×650','fr-controls-900',MINIMUM]]){
 await withArtifacts(`primeira-abertura-controles-${label}`,async ctx=>{
  const s=scenario(tag);
  try{
  const page=await boot(ctx,s,size);
  await assertStepWhole(page,label);
  await walkTo(page,'tour');
  const tour=await assertStepWhole(page,label);
  if(size===MINIMUM){
   /* O ganho da #890 fica: no passeio (texto curto) a cena mora no cartão
      em tamanho legível, ocupando o vazio abaixo da frase. */
   assert.equal(tour.scene.inCard,true,'900×650 passeio: a cena mora dentro do cartão');
   assert.ok(tour.scene.height>=0.4*tour.scene.cardHeight,`900×650 passeio: a cena ocupa ${Math.round(100*tour.scene.height/tour.scene.cardHeight)}% da altura do cartão — desenho legível, não selo`);
  }
  await walkTo(page,'name');
  await page.locator('#first-run-name').fill('Cálculo I');
  await assertStepWhole(page,label);
  await walkTo(page,'folder');
  await stubPicker(ctx.app,[s.pdfs]);
  await page.locator('#first-run-pick').click();
  await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
  await assertStepWhole(page,label);
  await walkTo(page,'tutor');
  /* As contas dos provedores pintam quando a leitura do motor volta;
     sem elas o painel mede só Chamar/Ajustes e passa pela metade. */
  await page.waitForFunction(()=>document.querySelectorAll('#setup-card .setup-step[data-step="tutor"] button').length>=4,undefined,{timeout:15000});
  await assertStepWhole(page,label);
  await walkTo(page,'tools');
  await assertStepWhole(page,label);
  await walkTo(page,'ready');
  await assertStepWhole(page,label);
  }finally{fs.rmSync(s.entry,{force:true});}
 });
}
