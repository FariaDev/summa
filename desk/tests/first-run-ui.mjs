import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK,comPrazo,deskEnv,newRuntime,seedCourse,tinyPdf,writeConfigJson,withArtifacts,screenshotDirectory,setTheme,freezeMotion,toastWait,launchDesk,statusOnline,resizeWindow,writeUserDataEntry} from './helpers.mjs';
import {settle} from './layout-measure.mjs';
import testedVersions from '../src/tested-versions.json' with {type: 'json'};

/* Primeira abertura em tela cheia (#64; antes #21 e #24). Sem configuração a
   pessoa cai numa tela de sete passos por cima da Mesa (que fica `inert`):
   boas-vindas, como a Mesa funciona (quatro quadros), nome, PDFs, tutor
   (opcional), abas e pronto. A matéria só nasce no botão "Criar a matéria" (ou
   Enter) do último passo; a pasta das notas aparece no Pronto e a confirmada é
   gravada no `config.json` LOCAL (#584). Quem já tem configuração nunca vê esta
   tela.

   Roda com userData e HOME isolados (o `config.json` do usuário nunca é lido
   nem escrito). Os PDFs usados são sintéticos e o teste confere que nenhum
   byte deles muda. As imagens saem em `desk/tests/artifacts/primeira-abertura-…`
   para olho humano; não são asserção. */

const SHOT_DIR=screenshotDirectory('primeira-abertura');
const WIDE=[1440,900],MINIMUM=[900,650];
const THEMES=[['light','claro'],['dark','escuro']];
const HINT_FOLDER='Falta a pasta dos PDFs.';
const HINT_NAME='Falta o nome da matéria.';
const STEPS=['welcome','tour','name','folder','tutor','tools','ready'];

const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/* Cada cenário tem runtime (userData) e HOME próprios, dentro da pasta de teste.
   O `entry.cjs` (helper) põe userData e appData no runtime e apaga o override
   de runtime: é o que faz a Mesa persistir `config.json` como no uso real. */
function scenario(tag){
 const runtime=newRuntime(tag);
 const home=path.join(runtime,'home');
 fs.mkdirSync(home,{recursive:true});
 const entry=writeUserDataEntry(runtime);
 const launch=()=>{
  const env=deskEnv(runtime,{HOME:home,USERPROFILE:home});delete env.LEARNING_DESK_RUNTIME;
  /* Subida com prazo (#821), como no launchDesk: launch cru mudo virava
     silêncio até os 300 s do corredor; a promessa atrasada é colhida. */
  const subindo=electron.launch({args:[entry],cwd:DESK,env});
  return comPrazo(subindo,{timeoutMs:60000,mensagem:`a subida do Electron não terminou em 60 s (runtime ${runtime}); esperado: o driver do Playwright entregar o app`})
   .catch(error=>{subindo.then(novo=>novo.close().catch(()=>{})).catch(()=>{});throw error;});
 };
 const configFile=path.join(runtime,'config.json');
 /* Sem matérias e sem vault: `needsSetup` segue verdadeiro. O `runtimePath`
    mantém sessões e estado de interface dentro da pasta de teste (sem ele a
    Mesa usaria o `desk/.runtime` do clone). */
 fs.writeFileSync(configFile,JSON.stringify({runtimePath:runtime,courses:[]}));
 const readConfig=()=>JSON.parse(fs.readFileSync(configFile,'utf8'));
 const obsidianVault=path.join(home,'Documents','Obsidian Vault');
 /* #584: cofre do Obsidian falso no HOME do teste; criado só pelo cenário que
    prova que ele vira opção, nunca default. */
 const fakeObsidian=()=>{
  fs.mkdirSync(path.join(obsidianVault,'Courses','Cálculo'),{recursive:true});
  return obsidianVault;
 };
 return {runtime,home,launch,configFile,readConfig,obsidianVault,fakeObsidian,dataDefault:path.join(home,'Documents','Summa')};
}

async function boot(ctx,s){
 ctx.runtime=s.runtime;
 ctx.app=await s.launch();
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 await freezeMotion(page);
 /* Toda captura "1440x900" sai mesmo nesse tamanho: a janela padrão do
    Electron (1240×984) dava a impressão de a cena mudar de lugar. */
 await setSize(ctx.app,page,WIDE);
 return {page,errors};
}

const stubPicker=(app,paths)=>app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},paths);
const setSize=async(app,page,[width,height])=>{
 await resizeWindow(app,page,width,height);
 await settle(page);
};
async function shot(page,name){
 await page.mouse.move(2,2);
 /* A captura não leva caminho real: pasta de dados e pasta escolhida mostram
    só o nome da última pasta durante o clique da foto. */
 /* O dd das notas tem botões; o caminho dele é mascarado por `#setup-data-path`,
    sem trocar o conteúdo do dd (senão os botões sumiam da tela). */
 const selector='#setup-data-path,#setup-chosen-folder,#setup-summary dd:not(.setup-data)';
 const masked=await page.evaluate(selector=>[...document.querySelectorAll(selector)].map(el=>{const real=el.textContent;el.textContent=real.replace(/\/[^ ·]*\/([^/ ·]+)/g,'…/$1');return real;}),selector);
 await page.screenshot({path:path.join(SHOT_DIR,name)});
 await page.evaluate(({selector,real})=>{[...document.querySelectorAll(selector)].forEach((el,i)=>{el.textContent=real[i];});},{selector,real:masked});
}

/* DataTransfer com arquivos reais do disco (o `File` nativo carrega o caminho
   que `webUtils.getPathForFile` resolve no preload). */
async function transferOf(page,files){
 await page.evaluate(()=>{
  document.querySelector('#drop-source')?.remove();
  const input=document.createElement('input');input.type='file';input.id='drop-source';input.multiple=true;document.body.append(input);
 });
 await page.locator('#drop-source').setInputFiles(files);
 return page.evaluateHandle(()=>{
  const dt=new DataTransfer();
  for(const file of document.querySelector('#drop-source').files)dt.items.add(file);
  return dt;
 });
}
/* Solta em qualquer ponto da tela (aqui, o título do passo): vale no passo dos PDFs. */
async function dropOnSetup(page,files){
 const dt=await transferOf(page,files);
 const target=page.locator('#setup-stage');
 await target.dispatchEvent('dragenter',{dataTransfer:dt});
 await target.dispatchEvent('dragover',{dataTransfer:dt});
 const overActive=await page.locator('#setup').evaluate(el=>el.hasAttribute('data-dragging'));
 await target.dispatchEvent('drop',{dataTransfer:dt});
 return overActive;
}

/* #584: o resumo do Pronto tem cinco linhas (Matéria, PDFs, Notas, Tutor e
   Idioma). Com a linha nova, o flex encolhia o <dl> e o `overflow:hidden`
   cortava a última; o teste vê o resumo e a última linha, no 900×650. */
async function assertSummaryRows(page,label){
 const fit=await page.evaluate(()=>{
  const box=el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom};};
  const card=document.querySelector('#setup-card');
  const summary=document.querySelector('#setup-summary');
  return {
   card:box(card),
   summary:box(summary),
   rows:[...document.querySelectorAll('#setup-summary dt, #setup-summary dd')].map(el=>({text:el.textContent.trim().replace(/\s+/g,' '),...box(el)})),
  };
 });
 assert.equal(fit.rows.length,10,`${label}: cinco linhas no resumo`);
 assert.deepEqual(fit.rows.filter((_,i)=>i%2===0).map(row=>row.text),['Matéria','PDFs','Notas','Tutor','Idioma'],`${label}: as cinco linhas, na ordem`);
 const last=fit.rows.at(-1);
 assert.ok(fit.summary.bottom>=last.bottom-1,`${label}: o resumo não corta a última linha (${fit.summary.bottom} < ${last.bottom})`);
 for(const row of fit.rows)assert.ok(row.top>=fit.card.top-1&&row.bottom<=fit.card.bottom+1,`${label}: "${row.text}" dentro do cartão (${row.top}–${row.bottom} × ${fit.card.top}–${fit.card.bottom})`);
}

/* Selo do passo: o número/check fica centrado no círculo e o respiro até o
   rótulo é o mesmo em todas as etapas. */
const trailMarks=page=>page.evaluate(()=>[...document.querySelectorAll('#setup-trail li')].map(li=>{
 const mark=li.querySelector('.setup-trail-mark');
 const range=document.createRange();range.selectNodeContents(mark);
 const text=range.getBoundingClientRect(),box=mark.getBoundingClientRect();
 return {
  status:li.dataset.status,
  dx:Math.abs((text.left+text.right)/2-(box.left+box.right)/2),
  dy:Math.abs((text.top+text.bottom)/2-(box.top+box.bottom)/2),
  gap:parseFloat(getComputedStyle(li).gap),
  background:getComputedStyle(mark).backgroundColor,
 };
}));

/* #88: os dois rótulos do acento ficam inteiros e separados nos dois idiomas:
   cada opção cabe no próprio botão (scrollWidth ≤ clientWidth) e as caixas
   não se sobrepõem. */
async function accentLabels(page){
 const options=page.locator('#setup-accent .accent-option');
 const boxes=[await options.nth(0).boundingBox(),await options.nth(1).boundingBox()];
 const widths=await options.evaluateAll(els=>els.map(el=>({text:el.textContent.trim(),scrollWidth:el.scrollWidth,clientWidth:el.clientWidth})));
 return {boxes,widths};
}
async function assertAccentLabels(page,language){
 const {boxes,widths}=await accentLabels(page);
 assert.equal(widths.length,2,`${language}: dois rótulos de acento`);
 assert.ok(boxes[1].x>=boxes[0].x+boxes[0].width,`${language}: os rótulos do acento não se sobrepõem (${JSON.stringify(boxes)})`);
 for(const label of widths)assert.ok(label.scrollWidth<=label.clientWidth,`${language}: "${label.text}" cabe inteiro (${label.scrollWidth} > ${label.clientWidth})`);
 /* As cores eram bolinhas soltas fora da grade: agora são cartões nas mesmas
    colunas e com a mesma largura dos cartões de idioma logo acima. */
 const languages=page.locator('#setup-language button');
 const columns=[await languages.nth(0).boundingBox(),await languages.nth(1).boundingBox()];
 for(const i of [0,1]){
  assert.ok(Math.abs(boxes[i].x-columns[i].x)<=1,`${language}: a cor ${i+1} começa na coluna do idioma (${boxes[i].x} vs ${columns[i].x})`);
  assert.ok(Math.abs(boxes[i].width-columns[i].width)<=1,`${language}: a cor ${i+1} tem a largura do idioma (${boxes[i].width} vs ${columns[i].width})`);
 }
}

const setupFacts=page=>page.evaluate(()=>{
 const shown=el=>{if(!el)return false;const cs=getComputedStyle(el),r=el.getBoundingClientRect();return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none';};
 const text=sel=>{const el=document.querySelector(sel);return el&&shown(el)?el.textContent.replace(/\s+/g,' ').trim():null;};
 const setup=document.querySelector('#setup');
 const card=document.querySelector('#setup-card');
 const next=document.querySelector('#setup-next');
 const cardBox=card.getBoundingClientRect();
 return {
  firstRun:document.body.dataset.firstRun??null,
  setupShown:shown(setup),
  dialogOpen:!!document.querySelector('dialog[open]'),
  focusId:document.activeElement?.id||'',
  step:card.dataset.step,
  cardShown:shown(card),
  trail:[...document.querySelectorAll('#setup-trail li')].map(li=>li.dataset.status),
  speech:text('#setup-speech'),
  title:text(`#setup-card [data-step="${card.dataset.step}"] h1`),
  next:{text:next.textContent.trim(),disabled:next.disabled},
  backShown:shown(document.querySelector('#setup-back')),
  hint:text('#setup-hint'),
  nameValue:document.querySelector('#first-run-name').value,
  chosen:text('#setup-chosen-folder'),files:text('#setup-chosen-files'),elsewhere:text('#setup-elsewhere'),
  pi:document.querySelector('#setup-pi')?.dataset.pi??null,
  tutorStatus:text('#setup-pi'),codexGrok:text('#setup-codex-grok'),
  connect:text('#setup-tutor-actions #connect'),install:text('#setup-tutor-actions #install-opencode'),piSettings:text('#setup-tutor-actions #setup-settings'),
  summary:[...document.querySelectorAll('#setup-summary dd')].map(dd=>(dd.querySelector('#setup-data-path')?.textContent||dd.textContent).trim()),
  path:text('#setup-data-path'),dataLine:text('#setup-data'),
  changeShown:shown(document.querySelector('#first-run-data-change')),
  obsidianShown:shown(document.querySelector('#first-run-data-obsidian')),obsidianText:text('#first-run-data-obsidian'),
  helpShown:shown(document.querySelector('#first-run-help')),helpText:text('#first-run-help'),
  freeShown:shown(document.querySelector('#setup-free')),
  scene:document.querySelector('#setup-scene')?.dataset.scene??null,
  sceneRegion:document.querySelector('#setup-scene')?.dataset.focus??null,
  sceneTone:document.querySelector('#setup-scene')?.dataset.tone??null,
  sceneTab:document.querySelector('#setup-scene [data-scene-tab]')?.textContent??null,
  sceneTabMuted:document.querySelector('#setup-scene [data-scene-tab]')?.classList.contains('mini-muted')??null,
  scenePdfs:[...document.querySelectorAll('#setup-scene [data-pdf]')].map(el=>el.textContent).filter(Boolean),
  sceneBrand:document.querySelector('#setup-scene .layer.brand')?getComputedStyle(document.querySelector('#setup-scene .layer.brand')).opacity:null,
  sceneApp:document.querySelector('#setup-scene .layer.app')?getComputedStyle(document.querySelector('#setup-scene .layer.app')).opacity:null,
  /* Onde a cena, a fala e o título ficam: iguais em todo passo. A cena dentro
     do cartão (compacto) e o tamanho dela sobre o cartão medem a legibilidade
     (rodada 4, letra F), não um número solto de px. */
  place:(()=>{const top=sel=>{const el=document.querySelector(sel);return el&&shown(el)?Math.round(el.getBoundingClientRect().top):null;};
   const sceneR=document.querySelector('#setup-scene')?.getBoundingClientRect();
   return {scene:top('#setup-scene'),speech:top('#setup-speech'),title:top(`#setup-card [data-step="${card.dataset.step}"] h1`),sceneH:Math.round(sceneR?.height||0),sceneW:Math.round(sceneR?.width||0),cardW:Math.round(cardBox.width),cardH:Math.round(cardBox.height),sceneInCard:!!(sceneR&&sceneR.top>=cardBox.top&&sceneR.bottom<=cardBox.bottom&&sceneR.left>=cardBox.left&&sceneR.right<=cardBox.right+1)};})(),
  cardInside:cardBox.left>=0&&cardBox.right<=innerWidth+1&&cardBox.bottom<=innerHeight+1,
  hScroll:document.documentElement.scrollWidth>document.documentElement.clientWidth+1,
  deskInert:!!document.querySelector('body > main')?.inert||!!document.querySelector('body > header')?.inert,
  prompt:{disabled:document.querySelector('#composer-field').disabled},
  tabs:[...document.querySelectorAll('#course-tabs [data-id]')].map(el=>({id:el.dataset.id,selected:el.getAttribute('aria-selected')})),
 };
});

const clickNext=page=>page.locator('#setup-next').click();
/* Anda com "Próximo"/"Continuar" até o passo pedido (o passeio vai quadro a quadro). */
async function walkTo(page,step){
 for(let guard=0;guard<12;guard++){
  if(await page.locator('#setup-card').getAttribute('data-step')===step)return;
  await clickNext(page);
 }
 throw new Error(`não chegou ao passo "${step}"; esperado um de ${STEPS.join(', ')}`);
}

/* Nome + pasta (pelo seletor) + pular o tutor + Criar a matéria. */
async function createThrough(ctx,page,name,folder){
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill(name);
 await walkTo(page,'folder');
 await stubPicker(ctx.app,[folder]);
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await walkTo(page,'ready');
 await clickNext(page);
 await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout:30000});
}

await withArtifacts('primeira-abertura-nome-ime',async ctx=>{
 const {page}=await boot(ctx,scenario('first-run-name-ime'));
 await walkTo(page,'name');
 const cdp=await page.context().newCDPSession(page);
 const text='数学';
 await cdp.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
 await page.keyboard.press('Enter');
 let f=await setupFacts(page);
 assert.equal(f.step,'name','Enter durante a composição não avança para os PDFs');
 assert.equal(f.focusId,'first-run-name');
 await cdp.send('Input.insertText',{text});
 assert.equal(await page.locator('#first-run-name').inputValue(),text);
 await page.keyboard.press('Enter');
 f=await setupFacts(page);
 assert.equal(f.step,'folder','Enter fora da composição avança para os PDFs');
});

/* ------------------------------------------------------------------ */
/* A. abrir sem configuração: tela cheia, passos e tutor opcional       */
/* ------------------------------------------------------------------ */
await withArtifacts('primeira-abertura-estado',async ctx=>{
 const s=scenario('first-run-state');
 const {page,errors}=await boot(ctx,s);
 assert.equal(await ctx.app.evaluate(({app})=>app.getPath('userData')),path.join(s.runtime,'electron'),'estado isolado no runtime de teste');

 let f=await setupFacts(page);
 assert.equal(f.firstRun,'true');
 assert.equal(f.setupShown,true,'a tela de passos cobre a Mesa');
 assert.equal(f.deskInert,true,'a Mesa atrás fica inert');
 assert.equal(f.dialogOpen,false,'nenhum diálogo de boas-vindas');
 assert.equal(f.step,'welcome');
 assert.deepEqual(f.trail,['current','todo','todo','todo','todo','todo','todo']);
 const firstMarks=await trailMarks(page);
 assert.ok(firstMarks[0].dx<=1&&firstMarks[0].dy<=1,`o número da etapa ativa fica centrado no selo (${JSON.stringify(firstMarks[0])})`);
 assert.equal(new Set(firstMarks.map(mark=>mark.gap)).size,1,'o respiro entre selo e rótulo é o mesmo em todas as etapas');
 assert.equal(f.next.text,'Começar');
 assert.equal(f.backShown,false,'sem Voltar no primeiro passo');
 assert.equal(f.focusId,'setup-next');
 assert.equal(f.helpShown,true);assert.equal(f.helpText,'Como a Summa funciona');
 assert.equal(f.freeShown,true);
 assert.equal(f.scene,'welcome','a integral se desenha nas boas-vindas');
 assert.equal(f.sceneRegion,null);
 assert.equal(f.sceneTab,'Nova matéria','a aba vazia mostra o nome provisório');
 assert.equal(f.sceneTabMuted,true);
 assert.equal(f.sceneBrand,'1','a integral está por cima');
 assert.equal(f.sceneApp,'0','a miniatura ainda não entrou');
 assert.equal(f.speech,'Vamos preparar a Summa.');
 assert.equal(f.hScroll,false);

 /* #793: a 1440 o arranjo é o do cartão (como a 900), não o largo transparente:
    um seletor de idioma só (o do passo), Começar dentro do cartão com
    moldura visível e a cena à esquerda, sem ocupar a metade direita. */
 const welcomeWide=await page.evaluate(()=>{
  const visible=el=>{const r=el.getBoundingClientRect(),cs=getComputedStyle(el);return r.width>0&&r.height>0&&cs.display!=='none'&&cs.visibility!=='hidden';};
  const cardEl=document.querySelector('#setup-card');
  const card=cardEl.getBoundingClientRect();
  const next=document.querySelector('#setup-next').getBoundingClientRect();
  const scene=document.querySelector('.setup-scene-column').getBoundingClientRect();
  return {
   languages:['#first-run-language','#setup-language'].filter(sel=>visible(document.querySelector(sel))).length,
   nextInsideCard:next.top>=card.top&&next.bottom<=card.bottom&&next.left>=card.left&&next.right<=card.right,
   cardBorder:getComputedStyle(cardEl).borderTopColor,
   sceneLeftOfCard:scene.right<=card.left,
  };
 });
 assert.equal(welcomeWide.languages,1,'#793: um seletor de idioma só nas Boas-vindas a 1440');
 assert.ok(welcomeWide.nextInsideCard,'#793: o Começar fica dentro do cartão a 1440');
 assert.notEqual(welcomeWide.cardBorder,'rgba(0, 0, 0, 0)','o cartão tem moldura visível a 1440');
 assert.ok(welcomeWide.sceneLeftOfCard,'a cena fica à esquerda do cartão, sem ocupar a metade direita');

 /* #70: a cor de acento se escolhe no setup e vale na hora (a marca também). */
 /* #88: antes do clique, os rótulos dos dois acentos cabem e não se encostam. */
 await assertAccentLabels(page,'pt-BR');
 await page.locator('#setup-language [data-language="en"]').click();
 await page.waitForFunction(()=>document.querySelector('#setup-accent [data-accent="graphite"] [data-i18n]')?.textContent==='Graphite');
 await assertAccentLabels(page,'en');
 await page.locator('#setup-language [data-language="pt-BR"]').click();
 await page.waitForFunction(()=>document.querySelector('#setup-accent [data-accent="graphite"] [data-i18n]')?.textContent==='Grafite');
 await page.locator('#setup-accent [data-accent="violet"]').click();
 const accent=await page.evaluate(()=>({
  html:document.documentElement.dataset.accent||'graphite',
  brand:document.querySelector('#setup .brand-icon').getAttribute('src'),
  checked:document.querySelector('#setup-accent [aria-checked="true"]')?.dataset.accent,
  settings:document.querySelector('#accent-mode [aria-checked="true"]')?.dataset.accent,
  label:document.querySelector('#setup-accent [data-accent="violet"]').textContent.trim(),
 }));
 assert.deepEqual(accent,{html:'violet',brand:'assets/app-icon/integral-light-violet-128.png',checked:'violet',settings:'violet',label:'Violeta'});
 await shot(page,'acento-setup-1440x900.png');
 await page.keyboard.press('ArrowLeft');
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.accent||'graphite'),'graphite','as setas trocam como nas Configurações');

 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 /* #90: os cartões só com título saíram; o passo segue dizendo o que é a Mesa pelo título. */
 assert.equal(await page.locator('#setup .setup-cards').count(),0,'boas-vindas sem cartões vazios');
 assert.equal(await page.locator('#setup .setup-kicker').count(),0,'nenhum "Lista 0" na tela');

 /* A cena não pode cortar nem empurrar o cartão para fora da janela mínima. */
 await shot(page,'cena-boas-vindas-1440x900.png');
 await setSize(ctx.app,page,MINIMUM);
 f=await setupFacts(page);
 assert.equal(f.scene,'welcome');
 assert.equal(f.cardInside,true,'900×650: o cartão cabe com a cena');
 assert.equal(f.hScroll,false,'900×650: sem rolagem horizontal');
 /* Rodada 4, letra F: no compacto a cena mora dentro do cartão, em largura
    de conteúdo — legibilidade se mede pela fração do cartão, não por px. */
 assert.equal(f.place.sceneInCard,true,'900×650: a cena mora dentro do cartão, abaixo do texto do passo');
 assert.ok(f.place.sceneW>=0.55*f.place.cardW,`900×650: a cena ocupa ${Math.round(100*f.place.sceneW/f.place.cardW)}% da largura do cartão (${f.place.sceneW}/${f.place.cardW}px)`);
 await shot(page,'cena-boas-vindas-900x650.png');
 /* No passeio (texto curto) a cena cresce até o teto do breakpoint baixo e
    ocupa o vazio abaixo da frase em vez de um selo no topo. */
 await clickNext(page);
 await page.waitForFunction(()=>document.querySelector('#setup-card')?.dataset.step==='tour',undefined,{timeout:10000});
 f=await setupFacts(page);
 assert.equal(f.place.sceneInCard,true,'passeio 900×650: a cena mora dentro do cartão');
 assert.ok(f.place.sceneH>=0.4*f.place.cardH,`passeio 900×650: a cena ocupa ${Math.round(100*f.place.sceneH/f.place.cardH)}% da altura do cartão (${f.place.sceneH}/${f.place.cardH}px) — desenho legível, não selo`);
 await page.locator('#setup-back').click();
 await page.waitForFunction(()=>document.querySelector('#setup-card')?.dataset.step==='welcome',undefined,{timeout:10000});
 await setSize(ctx.app,page,WIDE);
 const welcomePlace=(await setupFacts(page)).place;
 const samePlace=(place,step)=>{
  assert.equal(place.scene,welcomePlace.scene,`${step}: a cena começa na mesma altura das Boas-vindas`);
  assert.equal(place.sceneH,welcomePlace.sceneH,`${step}: a cena tem o mesmo tamanho`);
  assert.ok(Math.abs(place.title-welcomePlace.title)<=2,`${step}: o título fica na mesma altura (${place.title} × ${welcomePlace.title})`);
 };
 assert.equal(fs.existsSync(s.dataDefault),false,'sugerir a pasta de dados não a cria');

 /* O passeio: quatro quadros, cada um acende uma região do desenho; ele
    passa sozinho, um quadro a cada 2,6 s, até o primeiro clique — aí só a
    pessoa anda o quadro (#90). */
 await clickNext(page);
 f=await setupFacts(page);
 assert.equal(f.step,'tour');
 assert.equal(await page.locator('#first-run-language').isVisible(),true,'#793: o seletor do topo volta depois das Boas-vindas');
 samePlace(f.place,'passeio');
 /* Regressão (#64): o cartão sumia a cada troca de passo (o `#setup-card` também tem `data-step`). */
 assert.equal(f.cardShown,true,'quadro 1: o cartão aparece');
 assert.equal(f.backShown,true,'Voltar em todo passo depois do primeiro');
 assert.equal(f.scene,'app','a miniatura entrou');
 assert.equal(f.sceneRegion,'readers');
 assert.equal(f.sceneTab,'Nova matéria');
 assert.equal(await page.locator('#setup .setup-demo').count(),0,'só a miniatura desenha a Mesa');
 assert.equal(f.speech,null,'o quadro fala pelo desenho, sem balão repetido');
 assert.equal(await page.locator('#setup-speech').isVisible(),false,'sem fala, o balão vazio some');
 await shot(page,'passeio-claro-1440x900.png');
 await page.waitForFunction(()=>document.querySelector('#setup-scene')?.dataset.focus==='writer',undefined,{timeout:6000});
 f=await setupFacts(page);
 assert.equal(f.sceneRegion,'writer','sem clique, o passeio vai ao quadro seguinte');
 await clickNext(page);
 f=await setupFacts(page);
 assert.equal(f.sceneRegion,'tutor');
 /* espera fixa: o passeio anda a cada 2,6 s; passado o prazo, o clique tem de ter parado o quadro no lugar (#90). */
 await page.waitForTimeout(3200);
 f=await setupFacts(page);
 assert.equal(f.sceneRegion,'tutor','depois do clique, o passeio automático para de vez');
 await clickNext(page);
 f=await setupFacts(page);
 assert.equal(f.sceneRegion,'top');
 await clickNext(page);
 f=await setupFacts(page);
 assert.equal(f.step,'name');
 assert.equal(f.cardShown,true,'o cartão aparece no passo novo');
 assert.equal(f.focusId,'first-run-name','o campo do nome recebe o foco');
 const doneMarks=await trailMarks(page);
 assert.ok(doneMarks.filter(mark=>mark.status==='done').every(mark=>mark.background==='rgba(0, 0, 0, 0)'),'etapa vencida sem caixa laranja');
 assert.ok(doneMarks.find(mark=>mark.status==='current').dx<=1,'o número da etapa ativa segue centrado');
 assert.equal(f.sceneRegion,'top','a cena destaca o topo no Nome');
 assert.equal(f.sceneTab,'Nova matéria|','vazio: o nome provisório com o cursor');
 assert.equal(f.sceneTabMuted,true);
 /* Voltar do nome cai no último quadro do passeio. */
 await page.locator('#setup-back').click();
 f=await setupFacts(page);
 assert.equal(f.step,'tour');
 assert.equal(f.sceneRegion,'top');
 await page.locator('#setup-skip-tour').click();
 f=await setupFacts(page);
 assert.equal(f.step,'name');
 assert.equal(f.next.disabled,true,'sem nome não avança');
 assert.equal(f.hint,HINT_NAME);
 await page.locator('#first-run-name').fill('Cálculo I');
 f=await setupFacts(page);
 assert.equal(f.next.disabled,false);assert.equal(f.hint,null);
 assert.equal(f.sceneTab,'Cálculo I|','a aba da miniatura espelha a digitação');
 assert.equal(f.sceneTabMuted,false);
 await clickNext(page);
 f=await setupFacts(page);
 assert.equal(f.step,'folder');
 assert.match(f.title,/Cálculo I/);
 assert.equal(f.next.disabled,true,'sem pasta não avança');
 assert.equal(f.sceneRegion,'readers','a cena destaca os leitores nos PDFs');
 assert.equal(f.sceneTone,'waiting','a pasta vazia espera com contorno estável');
 assert.equal(f.sceneTab,'Cálculo I','a aba já mostra o nome escolhido');
 assert.equal(f.hint,HINT_FOLDER);
 assert.equal(f.firstRun,'true','nada é criado no caminho');

 /* "Como a Mesa funciona" leva de volta ao passeio; ⌘/ abre o Guia. */
 await page.locator('#first-run-help').click();
 assert.equal((await setupFacts(page)).step,'tour');
 /* #90: o indicador de quadro leva àquele quadro; as setas andam o quadro. */
 await page.locator('#setup-dots i').nth(2).click();
 f=await setupFacts(page);
 assert.equal(f.sceneRegion,'tutor','o indicador de quadro escolhe o quadro');
 await page.keyboard.press('ArrowLeft');
 f=await setupFacts(page);
 assert.equal(f.sceneRegion,'writer','as setas andam o quadro');
 await page.keyboard.press('ControlOrMeta+/');
 await page.waitForSelector('#help-dialog[open]');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#help-dialog').open);
 assert.equal((await setupFacts(page)).firstRun,'true','fechar o Guia mantém a primeira abertura');

 /* O passo do tutor (opcional): Pi achado → Chamar o tutor é a ação principal. */
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Cálculo I');
 await walkTo(page,'folder');
 /* #70: a pasta escolhida por engano sai com "Tirar esta pasta". */
 const wrong=path.join(s.runtime,'pdfs','Engano');fs.mkdirSync(wrong,{recursive:true});
 fs.writeFileSync(path.join(wrong,'Outra.pdf'),tinyPdf('Outra',1));
 await stubPicker(ctx.app,[wrong]);
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await shot(page,'pasta-escolhida-1440x900.png');
 await page.locator('#setup-folder-remove').click();
 const removed=await page.evaluate(()=>({chosen:!document.querySelector('#setup-chosen').hidden,next:document.querySelector('#setup-next').disabled,focus:document.activeElement?.id}));
 assert.deepEqual(removed,{chosen:false,next:true,focus:'first-run-pick'},'sem pasta, o quadro volta e o Continuar trava');
 const pdfs=path.join(s.runtime,'pdfs','Calculo');fs.mkdirSync(path.join(pdfs,'Unidade 2'),{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Limites.pdf'),tinyPdf('Limites',2));
 /* #70: PDF em subpasta conta, como na biblioteca da matéria. */
 fs.writeFileSync(path.join(pdfs,'Unidade 2','Derivadas.pdf'),tinyPdf('Derivadas',1));
 await stubPicker(ctx.app,[pdfs]);
 await page.locator('#first-run-pick').click();
 /* Regressão da #64: a pasta do seletor é um caminho e passava pela ponte do
    arrasto (só `File`); o clique nunca valia e o "Continuar" não ligava. */
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 assert.equal((await setupFacts(page)).chosen,'Pasta escolhida: '+pdfs,'a pasta do seletor entra');
 assert.equal(await page.locator('#setup-chosen-files').textContent(),'2 PDFs encontrados · Derivadas.pdf · Limites.pdf','a subpasta conta e o total aparece (#88)');
 f=await setupFacts(page);
 assert.equal(f.sceneTone,'found','os PDFs achados aparecem na cena');
 assert.deepEqual(f.scenePdfs,['Derivadas.pdf','Limites.pdf'],'os primeiros nomes vão às páginas da miniatura');
 await clickNext(page);
 f=await setupFacts(page);
 assert.equal(f.step,'tutor');
 samePlace(f.place,'tutor');
 assert.equal(f.sceneRegion,'tutor','a cena destaca o tutor');
 assert.equal(f.sceneTone,'connecting','com motor, o contorno pulsa enquanto liga');
 assert.equal(f.pi,'found');
 assert.equal(f.connect,'Chamar o tutor');
 assert.equal(f.piSettings,'Configurações do tutor','os Ajustes do tutor continuam à mão');
 assert.equal(f.next.text,'Pular por agora','o tutor é opcional');
 /* #90: os cartões só com título saíram; a promessa de privacidade vira uma frase. */
 assert.equal(await page.locator('#setup .setup-cards').count(),0,'passo do tutor sem cartões vazios');
 assert.equal(await page.locator('#setup-codex-grok').isHidden(),true,'sem Pi, o aviso de Codex e Grok não aparece');
 assert.equal(await page.locator('.setup-step[data-step="tutor"] .setup-link').count(),0,'o "Como a Summa funciona" do topo é o único do passo (#583)');
 for(const [theme,tag] of THEMES){
  await setTheme(page,theme);
  for(const size of [WIDE,MINIMUM]){
   await setSize(ctx.app,page,size);
   const m=await setupFacts(page);
   assert.equal(m.cardInside,true,`${tag} ${size}: o cartão cabe na janela`);
   assert.equal(m.hScroll,false,`${tag} ${size}: sem rolagem horizontal`);
   /* Auditoria de UI/UX, rodada 2 (D8): "Pular por agora" e "Voltar" sempre
      à vista — o corpo rola dentro do cartão, o rodapé não sai da janela. */
   const foot=await page.evaluate(()=>{
    const box=(el)=>el.getBoundingClientRect();
    return {win:innerHeight,next:box(document.querySelector('#setup-next')),back:box(document.querySelector('#setup-back'))};
   });
   assert.ok(foot.next.bottom<=foot.win+1,`${tag} ${size}: "Pular por agora" dentro da janela (${foot.next.bottom} ≤ ${foot.win})`);
   assert.ok(foot.back.bottom<=foot.win+1,`${tag} ${size}: "Voltar" dentro da janela (${foot.back.bottom} ≤ ${foot.win})`);
   await shot(page,`tutor-${tag}-${size.join('x')}.png`);
  }
 }
 await setTheme(page,'light');
 await setSize(ctx.app,page,WIDE);

 /* Sem nenhum motor: a tela oferece a instalação do OpenCode, não oferece
    conexão morta e não fala do Pi. */
 await page.evaluate(async()=>{
  const mod=await import('./src/setup/first-run.mjs');
  await mod.enterFirstRun({needsSetup:true,detectedPi:'',config:{}},{});
 });
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Cálculo I');
 await walkTo(page,'folder');
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await clickNext(page);
 await page.waitForSelector('#setup-pi[data-pi="missing"]');
 f=await setupFacts(page);
 assert.equal(f.sceneTone,'no-engine','sem motor, contorno fraco e estável');
 assert.equal(f.tutorStatus,'Nenhum tutor instalado. Instale o OpenCode para começar.');
 assert.equal(f.codexGrok,null,'sem Pi, nem o aviso de Codex e Grok aparece');
 assert.equal(f.install,'Instalar o OpenCode');
 assert.equal(f.piSettings,'Configurações do tutor');
 assert.equal(f.connect,null,'sem motor, nada de botão que só falharia');
 assert.equal(await page.locator('#setup-tutor-actions #pick-opencode').textContent(),'Escolher manualmente…','sem motor, dá para apontar o OpenCode instalado fora dos caminhos fixos (#102)');
 await shot(page,'sem-motor-claro-1440x900.png');

 /* "Escolher manualmente…" (#102): o diálogo do main entrega o executável, o
    caminho fica no `config.json` e a detecção refeita já reconhece o motor. */
 const chosen=path.join(s.runtime,'bin','opencode-do-bun');
 fs.mkdirSync(path.dirname(chosen),{recursive:true});
 fs.writeFileSync(chosen,'#!/bin/sh\necho 2.2.7\n',{mode:0o755});
 await stubPicker(ctx.app,[chosen]);
 await page.locator('#setup-tutor-actions #pick-opencode').click();
 await page.waitForSelector('#setup-pi[data-pi="found"]');
 f=await setupFacts(page);
 assert.equal(f.tutorStatus,'Encontrado: OpenCode');
 assert.equal(f.connect,'Chamar o tutor');
 assert.equal(await page.locator('#setup-tutor-actions #pick-opencode').count(),0,'achado o motor, a escolha manual sai');
 assert.equal(s.readConfig().opencodePath,chosen,'o OpenCode escolhido fica no config.json');
 await stubPicker(ctx.app,[pdfs]);

 await page.locator('#setup-tutor-actions #setup-settings').click();
 await page.waitForSelector('#settings-dialog[open]');
 assert.equal(await page.evaluate(()=>document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec),'pastas');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 assert.equal((await setupFacts(page)).firstRun,'true','cancelar não cria matéria nem sai da primeira abertura');

 /* OpenCode 1.x: a tela mostra a versão incompatível, manda atualizar para a
    versão fixada e não conta o motor como pronto. */
 await page.evaluate(async()=>{
  const mod=await import('./src/setup/first-run.mjs');
  await mod.enterFirstRun({needsSetup:true,detectedOpenCode:'',detectedOpenCodeOldVersion:'1.19.5',config:{}},{});
 });
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Cálculo I');
 await walkTo(page,'folder');
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await clickNext(page);
 await page.waitForSelector('#setup-pi[data-pi="missing"]');
 f=await setupFacts(page);
 assert.equal(f.sceneTone,'no-engine','OpenCode 1.x não conta como motor');
 assert.match(f.tutorStatus,/Sua versão do OpenCode \(1\.19\.5\) é antiga para a Summa/);
 assert.equal(f.connect,null,'1.x não ganha botão de conectar');
 assert.equal(f.install,`Atualizar para a ${testedVersions.opencode}`);
 assert.equal(await page.locator('#setup-tutor-actions #free-models').count(),0);

 /* Com OpenCode: "Chamar o tutor" e os Ajustes; nada de convite aos
    modelos grátis (#93). O par [connect, settings] é o certo para quem tem
    motor, e o teste registra a decisão do dono. */
 await page.evaluate(async()=>{
  const mod=await import('./src/setup/first-run.mjs');
  await mod.enterFirstRun({needsSetup:true,detectedPi:'',detectedOpenCode:'/fake/opencode',config:{}},{});
 });
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Cálculo I');
 await walkTo(page,'folder');
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await clickNext(page);
 await page.waitForSelector('#setup-pi[data-pi="found"]');
 f=await setupFacts(page);
 assert.equal(f.tutorStatus,'Encontrado: OpenCode');
 assert.equal(f.connect,'Chamar o tutor');
 assert.equal(f.codexGrok,null,'sem Pi no DOM, o aviso de Codex e Grok não aparece');
 assert.equal(await page.locator('#setup-login-hint').count(),0,'o comando de login não se repete no fim do passo (#583)');
 assert.equal(await page.locator('#setup-tutor-actions #free-models').count(),0,'sem botão de modelos grátis (#93)');
 assert.equal(f.piSettings,'Configurações do tutor','com motor achado, os Ajustes ficam ao lado de Chamar o tutor');
 await shot(page,'open-code-claro-1440x900.png');

 /* Motor achado e "Chamar o tutor": o passo diz que está ligado e o botão vira Continuar. */
 await page.evaluate(async()=>{
  const mod=await import('./src/setup/first-run.mjs');
  await mod.enterFirstRun({needsSetup:true,detectedOpenCode:'/fake/opencode',config:{}},{});
 });
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Cálculo I');
 await walkTo(page,'folder');
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await clickNext(page);
 await page.locator('#setup-tutor-actions #connect').click();
 await page.waitForFunction(()=>document.querySelector('#setup-next').textContent.trim()==='Continuar',undefined,{timeout:30000});
 f=await setupFacts(page);
 assert.equal(f.sceneTone,'online','ligado: contorno estável');
 assert.match(f.title,/O tutor está ligado/);
 assert.equal(f.firstRun,'true','ligar o tutor não cria matéria');
 await clickNext(page);
 /* #326: o passo Abas vem antes do Pronto, com as quatro abas marcadas. */
 assert.equal(await page.locator('#setup-card').getAttribute('data-step'),'tools');
 assert.deepEqual(await page.locator('#setup-tools [data-tool]').evaluateAll(es=>es.map(e=>[e.dataset.tool,e.getAttribute('aria-checked')])),[['notebookTab','true'],['geogebraTab','true'],['booksTab','true'],['freeTab','true']]);
 assert.equal(await page.locator('#setup-next').textContent(),'Continuar','escolher abas não trava o avanço');
 await shot(page,'abas-claro-1440x900.png');
 await clickNext(page);
 /* A integral volta ao Pronto por transição de opacidade: no runner Windows a
    leitura caía no começo dela ('0'), run 43426988577 (#165). Espera o fim. */
 await page.waitForFunction(()=>{
  const brand=document.querySelector('#setup-scene .layer.brand');
  return brand&&getComputedStyle(brand).opacity==='1';
 },undefined,{timeout:10000});
 f=await setupFacts(page);
 assert.equal(f.step,'ready');
 samePlace(f.place,'pronto');
 assert.ok(f.place.speech>f.place.scene+f.place.sceneH-1,'Pronto: a fala fica abaixo da cena, como nas Boas-vindas');
 assert.equal(f.place.speech-f.place.scene,welcomePlace.speech-welcomePlace.scene,'a fala fica à mesma distância da cena');
 const readyLinks=await page.evaluate(()=>[...document.querySelectorAll('.setup-step[data-step="ready"] .setup-link')].filter(el=>!el.closest('#setup-data')).length);
 assert.equal(readyLinks,0,'fora a pasta das notas, o Pronto não repete links (#583)');
 assert.equal(f.next.text,'Criar a matéria');
 assert.equal(f.summary[0],'Cálculo I');
 /* #584: a pasta das notas aparece entre os PDFs e o tutor, com a sugestão. */
 assert.equal(f.summary[2],s.dataDefault);
 assert.equal(f.summary[3],'Ligado');
 assert.equal(f.path,s.dataDefault,'o Pronto mostra onde as notas vão ficar');
 assert.notEqual(f.dataLine,null);
 assert.equal(f.changeShown,true,'dá para trocar a pasta antes de criar');
 assert.equal(f.obsidianShown,false,'sem cofre no HOME, nenhuma opção do Obsidian');
 assert.equal(f.scene,'ready','no Pronto a integral volta por cima');
 assert.equal(f.sceneRegion,null);
 assert.equal(f.sceneBrand,'1','a integral está desenhada');
 assert.equal(f.sceneApp,'0.15','a miniatura esmaece a 15%');
 await setSize(ctx.app,page,MINIMUM);
 await assertSummaryRows(page,'Pronto 900×650');
 await setSize(ctx.app,page,WIDE);
 await shot(page,'pronto-claro-1440x900.png');

 /* "Estudar sem matéria" sai para a aba Livre sem criar nada. */
 await page.locator('#setup-free').click();
 await page.waitForFunction(()=>!document.body.dataset.firstRun);
 f=await setupFacts(page);
 assert.equal(f.setupShown,false);
 assert.equal(f.deskInert,false,'a Mesa volta a ser usável');
 assert.equal(f.prompt.disabled,false,'no Livre a caixa é a de sempre');
 assert.equal(fs.existsSync(s.configFile)?(s.readConfig().courses||[]).length:0,0,'nenhuma matéria gravada');
 await shot(page,'livre-claro-1440x900.png');
 assert.deepEqual(errors,[],'sem erro de página');
});

/* ------------------------------------------------------------------ */
/* B. nome + "Escolher a pasta…" + Criar a matéria levam ao app normal  */
/* ------------------------------------------------------------------ */
await withArtifacts('primeira-abertura-criar',async ctx=>{
 const s=scenario('first-run-create');
 s.fakeObsidian();
 const pdfs=path.join(s.runtime,'pdfs','Calculo');
 fs.mkdirSync(pdfs,{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Limites.pdf'),tinyPdf('Limites',3));
 fs.writeFileSync(path.join(pdfs,'Formulario.pdf'),tinyPdf('Formulas',2));
 const before=fs.readdirSync(pdfs).sort().map(n=>[n,sha(path.join(pdfs,n))]);
 const dataFolder=path.join(s.runtime,'minhas-notas');

 let {page,errors}=await boot(ctx,s);
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Cálculo I');
 await walkTo(page,'folder');
 await stubPicker(ctx.app,[pdfs]);
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>/Pasta escolhida/.test(document.querySelector('#setup-chosen-folder')?.textContent||''));
 let f=await setupFacts(page);
 assert.equal(f.chosen,'Pasta escolhida: '+pdfs);
 assert.equal(f.files,'2 PDFs encontrados · Formulario.pdf · Limites.pdf','os nomes dos PDFs, em ordem, e o total (#88)');
 assert.equal(f.firstRun,'true','escolher a pasta não cria a matéria');
 assert.equal(fs.existsSync(s.configFile)?(s.readConfig().courses||[]).length:0,0,'nenhuma matéria gravada ainda');
 await shot(page,'pasta-claro-1440x900.png');

 /* #326: desmarcar o GeoGebra no passo Abas leva a escolha ao config.json. */
 await walkTo(page,'tools');
 await page.locator('#setup-tools [data-tool="geogebraTab"]').click();
 assert.equal(await page.locator('#setup-tools [data-tool="geogebraTab"]').getAttribute('aria-checked'),'false');
 /* No pronto, Enter fora de um campo cria. */
 await walkTo(page,'ready');
 f=await setupFacts(page);
 assert.equal(f.summary[1],`${pdfs} · 2 PDFs`);
 /* #584: a sugestão é ~/Documents/Summa; o cofre do Obsidian é uma opção
    clicável, nunca o default, e "Trocar a pasta" vale antes de criar. */
 assert.equal(f.path,s.dataDefault,'a sugestão das notas é ~/Documents/Summa');
 assert.equal(f.obsidianShown,true);
 assert.equal(f.obsidianText,'Usar o cofre do Obsidian');
 await page.locator('#first-run-data-obsidian').click();
 await page.waitForFunction(vault=>document.querySelector('#setup-data-path')?.textContent===vault,s.obsidianVault);
 f=await setupFacts(page);
 assert.equal(f.path,s.obsidianVault,'o cofre do Obsidian entra só no clique');
 await stubPicker(ctx.app,[dataFolder]);
 await page.locator('#first-run-data-change').click();
 await page.waitForFunction(folder=>document.querySelector('#setup-data-path')?.textContent===folder,dataFolder);
 f=await setupFacts(page);
 assert.equal(f.path,dataFolder,'"Trocar a pasta" troca a pasta das notas no Pronto');
 assert.equal(fs.existsSync(s.dataDefault),false,'a sugestão não é criada sem ser confirmada');
 await shot(page,'pronto-pasta-das-notas-1440x900.png');
 await page.locator('#setup-card').focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout:30000});
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});
 await freezeMotion(page);

 const cfg=s.readConfig();
 assert.deepEqual(cfg.courses.map(c=>({id:c.id,name:c.name,path:c.path})),[{id:'Cálculo I',name:'Cálculo I',path:pdfs}]);
 assert.equal(cfg.vaultPath,dataFolder,'a pasta de notas escolhida vai para o config.json local');
 assert.equal(cfg.desk?.geogebraTab,false,'a aba desmarcada no passo Abas fica escondida');
 assert.equal(cfg.desk?.booksTab,true);
 assert.equal(fs.statSync(dataFolder).isDirectory(),true,'a pasta de notas foi criada ao confirmar');
 assert.equal(fs.existsSync(s.dataDefault),false,'a pasta sugerida que não foi escolhida não nasce');
 assert.deepEqual(fs.readdirSync(pdfs).sort().map(n=>[n,sha(path.join(pdfs,n))]),before,'os PDFs não foram tocados nem ganharam companhia');

 f=await setupFacts(page);
 assert.equal(f.firstRun,null);
 assert.equal(f.setupShown,false);
 assert.equal(f.deskInert,false);
 assert.equal(f.prompt.disabled,false,'a caixa volta a ser a de sempre');
 assert.ok(f.tabs.find(t=>t.id==='Cálculo I'),'a aba da matéria nova existe');
 assert.equal(await page.locator('#course-tabs [data-id="geogebra"]').count(),0,'sem a aba GeoGebra escolhida no passo Abas');
 assert.equal(await page.evaluate(()=>document.querySelector('#course-tabs [data-id="Cálculo I"]')?.getAttribute('aria-selected')),'true');
 await page.waitForSelector('#status-dot.online',{timeout:30000,state:'attached'});
 await shot(page,'depois-de-criar-claro-1440x900.png');
 assert.deepEqual(errors,[]);

 /* Reabrir: a configuração existe, a primeira abertura nunca mais aparece. */
 await ctx.app.close();
 ctx.app=await s.launch();
 page=await ctx.app.firstWindow();
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});
 f=await setupFacts(page);
 assert.equal(f.firstRun,null);
 assert.equal(f.setupShown,false);
 assert.equal(f.dialogOpen,false);
 assert.equal(f.prompt.disabled,false);
});

/* ------------------------------------------------------------------ */
/* C. soltar PDFs (e o que não é PDF) e a pasta de dados com "Mudar"    */
/* ------------------------------------------------------------------ */
await withArtifacts('primeira-abertura-soltar',async ctx=>{
 const s=scenario('first-run-drop');
 const pdfs=path.join(s.runtime,'pdfs','Fisica');
 const other=path.join(s.runtime,'pdfs','Outra');
 fs.mkdirSync(pdfs,{recursive:true});fs.mkdirSync(other,{recursive:true});
 const a=path.join(pdfs,'Lista 1.pdf'),b=path.join(pdfs,'Lista 2.pdf'),c=path.join(other,'Prova.pdf'),txt=path.join(pdfs,'anotacoes.txt');
 fs.writeFileSync(a,tinyPdf('Lista 1',2));fs.writeFileSync(b,tinyPdf('Lista 2',2));fs.writeFileSync(c,tinyPdf('Prova',2));fs.writeFileSync(txt,'não é PDF');
 const hashes=new Map([a,b,c,txt].map(file=>[file,sha(file)]));

 const {page,errors}=await boot(ctx,s);
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Física');
 await walkTo(page,'folder');

 /* Não-PDF: avisa e continua no passo. */
 await dropOnSetup(page,[txt]);
 await toastWait(page,'Solte PDFs ou uma pasta de PDFs.');
 let f=await setupFacts(page);
 assert.equal(f.step,'folder');
 assert.equal(f.chosen,null);

 /* PDFs de duas pastas: vale a pasta do primeiro e o resto é avisado. */
 const over=await dropOnSetup(page,[a,b,c]);
 assert.equal(over,true,'durante o arraste a tela sinaliza o alvo');
 await toastWait(page,'1 item está em outra pasta e não entra na matéria.');
 f=await setupFacts(page);
 assert.equal(f.firstRun,'true','soltar não cria a matéria');
 assert.equal(f.chosen,'Pasta escolhida: '+pdfs);
 assert.equal(f.elsewhere,'1 item está em outra pasta e não entra na matéria.');
 assert.equal(f.next.disabled,false);
 await shot(page,'soltou-pdfs-claro-1440x900.png');

 /* #584: o Pronto mostra a pasta das notas com a sugestão e deixa trocar. */
 await walkTo(page,'ready');
 assert.equal(await page.locator('#setup-data-path').textContent(),s.dataDefault);
 assert.equal(await page.locator('#first-run-data-change').count(),1,'"Trocar a pasta" no Pronto');
 await clickNext(page);
 await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout:30000});
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});

 const cfg=s.readConfig();
 assert.deepEqual(cfg.courses.map(x=>({id:x.id,name:x.name,path:x.path})),[{id:'Física',name:'Física',path:pdfs}]);
 assert.equal(cfg.vaultPath,s.dataDefault,'a pasta de dados sugerida continua valendo');
 assert.equal(fs.existsSync(s.dataDefault),true,'a pasta sugerida é criada');
 for(const [file,hash] of hashes)assert.equal(sha(file),hash,`${path.basename(file)} intacto`);
 assert.deepEqual(fs.readdirSync(pdfs).sort(),['Lista 1.pdf','Lista 2.pdf','anotacoes.txt'],'a pasta dos PDFs não ganhou arquivo nenhum');
 assert.equal((await setupFacts(page)).prompt.disabled,false);
 assert.deepEqual(errors,[]);

 /* Pasta solta: o host usa a pasta como a da matéria (o arrasto de pasta do
    sistema chega ao main como `{paths}` do preload; aqui o seam é o IPC do
    host, com o evento do remetente confiável que o `trustedMainSender` confere). */
 const resolved=await ctx.app.evaluate(async({ipcMain,BrowserWindow},folder)=>{
  const wins=BrowserWindow.getAllWindows().filter(w=>!w.isDestroyed());
  const win=wins.find(w=>/index\.html/.test(w.webContents.getURL()||''))||wins[0];
  const event={sender:win.webContents,senderFrame:win.webContents.mainFrame};
  return ipcMain._invokeHandlers.get('first-run-resolve-drop')(event,{paths:[folder]});
 },other);
 assert.deepEqual({folder:resolved.folder,kind:resolved.kind,pdfCount:resolved.pdfCount,elsewhere:resolved.elsewhere,pdfNames:resolved.pdfNames},{folder:other,kind:'folder',pdfCount:1,elsewhere:0,pdfNames:['Prova.pdf']});
});

/* ------------------------------------------------------------------ */
/* D. quem já tem configuração nunca vê a primeira abertura              */
/* ------------------------------------------------------------------ */
await withArtifacts('primeira-abertura-existente',async ctx=>{
 const runtime=ctx.runtime=newRuntime('first-run-existing');
 const course=seedCourse(runtime,'Test');
 fs.writeFileSync(path.join(course,'Limites.pdf'),tinyPdf('Limites',3));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Cálculo',path:course}]});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});
 const f=await setupFacts(page);
 assert.equal(f.firstRun,null);
 assert.equal(f.setupShown,false);
 assert.equal(f.dialogOpen,false);
 assert.equal(f.deskInert,false);
 assert.equal(f.prompt.disabled,false);
 assert.deepEqual(errors,[]);
});

/* ------------------------------------------------------------------ */
/* E. pasta de dados válida e nenhuma matéria: começa no nome, sem pedir */
/*    a pasta de dados de novo (ticket #24)                              */
/* ------------------------------------------------------------------ */
await withArtifacts('primeira-abertura-sem-materia',async ctx=>{
 const s=scenario('first-run-no-course');
 const vault=path.join(s.runtime,'meus-dados');
 const pdfs=path.join(s.runtime,'pdfs','Algebra');
 fs.mkdirSync(vault,{recursive:true});fs.mkdirSync(pdfs,{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Lista.pdf'),tinyPdf('Lista',2));
 const before=fs.readdirSync(pdfs).sort().map(n=>[n,sha(path.join(pdfs,n))]);
 fs.writeFileSync(s.configFile,JSON.stringify({runtimePath:s.runtime,vaultPath:vault,courses:[]}));

 const {page,errors}=await boot(ctx,s);
 let f=await setupFacts(page);
 assert.equal(f.firstRun,'true','pasta de dados válida e zero matérias cai na tela de passos');
 assert.equal(f.dialogOpen,false,'sem diálogo');
 assert.equal(f.step,'name','quem já conhece a Mesa começa no nome');
 assert.equal(f.focusId,'first-run-name');
 assert.equal(f.backShown,true);
 assert.equal(f.hScroll,false);

 for(const [theme,tag] of THEMES){
  await setTheme(page,theme);
  for(const size of [WIDE,MINIMUM]){
   await setSize(ctx.app,page,size);
   const m=await setupFacts(page);
   assert.equal(m.cardInside,true,`${tag} ${size}: o cartão cabe na janela`);
   assert.equal(m.hScroll,false,`${tag} ${size}: sem rolagem horizontal`);
   await shot(page,`sem-materia-${tag}-${size.join('x')}.png`);
  }
 }
 await setTheme(page,'light');
 await setSize(ctx.app,page,WIDE);

 await page.locator('#first-run-name').fill('Álgebra');
 await walkTo(page,'folder');
 await stubPicker(ctx.app,[pdfs]);
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await walkTo(page,'ready');
 f=await setupFacts(page);
 assert.equal(f.path,null,'em "empty" a pasta de dados já vale e não é pedida de novo (#584)');
 assert.equal(f.changeShown,false);
 await clickNext(page);
 await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout:30000});
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});
 await statusOnline(page);
 const cfg=s.readConfig();
 assert.deepEqual(cfg.courses.map(c=>({id:c.id,name:c.name,path:c.path})),[{id:'Álgebra',name:'Álgebra',path:pdfs}]);
 assert.equal(cfg.vaultPath,vault,'a pasta de dados segue a que já valia');
 assert.equal(fs.existsSync(s.dataDefault),false,'nenhuma pasta de dados nova nasce');
 assert.deepEqual(fs.readdirSync(pdfs).sort().map(n=>[n,sha(path.join(pdfs,n))]),before,'os PDFs não foram tocados');
 f=await setupFacts(page);
 assert.equal(f.setupShown,false);
 assert.equal(f.prompt.disabled,false);
 assert.equal(await page.evaluate(()=>document.querySelector('#course-tabs [data-id="Álgebra"]')?.getAttribute('aria-selected')),'true');

 /* Criar e depois apagar a matéria na mesma execução: a tela volta. */
 await page.keyboard.press('ControlOrMeta+,');
 await page.waitForSelector('#settings-dialog[open]');
 await page.locator('#cfg-courses .cfg-course').first().getByRole('button',{name:'Remover'}).click();
 await page.locator('#settings-save').click();
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 await page.waitForFunction(()=>document.body.dataset.firstRun==='true',undefined,{timeout:30000});
 f=await setupFacts(page);
 assert.equal(f.setupShown,true);
 assert.equal(f.step,'name');
 assert.deepEqual(s.readConfig().courses,[]);
 assert.deepEqual(errors,[]);
});

/* ------------------------------------------------------------------ */
/* F. apagar todas as matérias nas Configurações leva à mesma tela;      */
/*    quem tem matéria nunca vê esse estado (ticket #24)                 */
/* ------------------------------------------------------------------ */
await withArtifacts('primeira-abertura-apagou-tudo',async ctx=>{
 const s=scenario('first-run-deleted');
 const vault=path.join(s.runtime,'meus-dados');
 const pdfs=path.join(s.runtime,'pdfs','Calculo');
 fs.mkdirSync(vault,{recursive:true});fs.mkdirSync(pdfs,{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Limites.pdf'),tinyPdf('Limites',2));
 fs.writeFileSync(s.configFile,JSON.stringify({runtimePath:s.runtime,vaultPath:vault,courses:[{id:'Cálculo',name:'Cálculo',path:pdfs}]}));

 ctx.runtime=s.runtime;
 ctx.app=await s.launch();
 let page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});
 await statusOnline(page);
 let f=await setupFacts(page);
 assert.equal(f.firstRun,null,'com matéria a tela nunca aparece');
 assert.equal(f.setupShown,false);

 /* Apaga a única matéria e salva: a tela aparece na hora, sem reabrir. */
 const removeOnly=async()=>{
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
  await page.locator('#cfg-courses .cfg-course').first().getByRole('button',{name:'Remover'}).click();
  await page.locator('#settings-save').click();
  await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
  await page.waitForFunction(()=>document.body.dataset.firstRun==='true',undefined,{timeout:30000});
 };
 await removeOnly();
 f=await setupFacts(page);
 assert.equal(f.step,'name');
 assert.equal(f.focusId,'first-run-name');
 assert.deepEqual(s.readConfig().courses,[]);
 assert.equal(s.readConfig().vaultPath,vault);
 assert.deepEqual(errors,[]);

 /* A tela que voltou cria matéria de verdade e apagar de novo a traz outra vez. */
 await createThrough(ctx,page,'Cálculo',pdfs);
 assert.deepEqual(s.readConfig().courses.map(c=>c.id),['Cálculo'],'a matéria nasce pela tela que voltou');
 assert.equal(s.readConfig().vaultPath,vault,'a pasta de dados segue a mesma');
 await removeOnly();
 assert.deepEqual(s.readConfig().courses,[]);

 /* Reabrir: o estado persiste, sem diálogo. */
 await ctx.app.close();
 ctx.app=await s.launch();
 page=await ctx.app.firstWindow();
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 f=await setupFacts(page);
 assert.equal(f.dialogOpen,false);
 assert.equal(f.setupShown,true);

 /* Adicionar uma matéria pelas Configurações (⌘, abre o diálogo por cima) tira a pessoa da tela. */
 await page.keyboard.press('ControlOrMeta+,');
 await page.waitForSelector('#settings-dialog[open]');
 const row=page.locator('#cfg-courses .cfg-course').last();
 await row.locator('.cfg-name').fill('Cálculo');
 await row.locator('.cfg-path').fill(pdfs);
 await page.locator('#settings-save').click();
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout:30000});
 f=await setupFacts(page);
 assert.equal(f.setupShown,false);
 assert.equal(f.prompt.disabled,false);
});
/* ------------------------------------------------------------------ */
/* G. movimento reduzido: cada passo mostra o estado final da cena      */
/* ------------------------------------------------------------------ */
await withArtifacts('primeira-abertura-movimento-reduzido',async ctx=>{
 const s=scenario('first-run-reduced');
 ctx.runtime=s.runtime;
 ctx.app=await s.launch();
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 const welcome=await page.evaluate(()=>{
  const style=el=>getComputedStyle(el);
  const spine=document.querySelector('#setup-scene .brand-spine');
  return {
   scene:document.querySelector('#setup-scene').dataset.scene,
   spineAnimation:style(spine).animationName,
   dash:style(spine).strokeDashoffset,
   brandTransition:style(document.querySelector('#setup-scene .layer.brand')).transitionDuration,
   appTransition:style(document.querySelector('#setup-scene .layer.app')).transitionDuration,
  };
 });
 assert.equal(welcome.scene,'welcome');
 assert.equal(welcome.spineAnimation,'none','movimento reduzido: a integral já está desenhada');
 assert.ok(['0px','0'].includes(welcome.dash),`sem traço se desenhando (${welcome.dash})`);
 assert.equal(welcome.brandTransition,'0s');
 assert.equal(welcome.appTransition,'0s');
 await page.locator('#setup-next').click();
 await page.waitForFunction(()=>document.querySelector('#setup-scene')?.dataset.focus==='readers');
 const tour=await page.evaluate(()=>{
  const style=el=>getComputedStyle(el);
  return {
   region:document.querySelector('#setup-scene').dataset.focus,
   regionTransition:style(document.querySelector('.mini-region')).transitionDuration,
   ringTransition:style(document.querySelector('.scene-ring')).transitionDuration,
  };
 });
 assert.equal(tour.region,'readers');
 assert.equal(tour.regionTransition,'0s','a região troca sem transição');
 assert.equal(tour.ringTransition,'0s');
 await walkTo(page,'name');
 const caret=await page.evaluate(()=>getComputedStyle(document.querySelector('#setup-scene .caret')).animationName);
 assert.equal(caret,'none','o cursor não pisca');
 await page.emulateMedia({reducedMotion:'no-preference'});
 assert.deepEqual(errors,[]);
});
console.log('first-run-ui OK');
