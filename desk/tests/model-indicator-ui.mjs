// node tests/model-indicator-ui.mjs — indicador de modelo e esforço (tickets #14
// e #42), testado na janela. O indicador mora na fileira da caixa de mensagem,
// à esquerda do Enviar, com o ponto de conexão; clicar abre, para cima, o
// popover onde se trocam modelo e esforço. Em caixa estreita a fileira cede em
// degraus: o esforço sai, o modelo vira ícone. Cobre
// cada critério de aceitação e grava capturas (claro/escuro, 1440×900 e 900×650).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import boxCore from '../src/generated/composerbox.core.js';
import headCore from '../src/generated/tutorheader.core.js';
import {
 withArtifacts,newRuntime,seedCourse,seedNativeSession,writeConfigJson,writeDeskJson,launchDesk,statusOnline,tinyPdf,
 reviewShot,screenshotDirectory,setTheme,freezeMotion,toastWait,sendEnabled,openTutorMore,openModelPop,closeModelPop,pickModel,pickEffort,modelRows,modelPickerLocked,indicatorText,
 openSessionList,closeSessionList,resizeWindow
} from './helpers.mjs';
import {layoutStable,pollUntil} from './waits.mjs';

const out=screenshotDirectory('model-indicator');
/* Tamanho de CONTEÚDO: no Windows a moldura come ~16px de largura e ~39px
   de altura, e as medidas abaixo são do viewport (#165, como o model-picker-catalog). */
const size=(app,page,width,height)=>resizeWindow(app,page,width,height,{content:true});
const rect=(page,selector)=>page.evaluate(sel=>{const el=document.querySelector(sel);if(!el)return null;const b=el.getBoundingClientRect();return {top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height};},selector);
const inside=(box,width,height,note)=>{
 assert.ok(box,`${note}: medido`);
 assert.ok(box.left>=-0.5&&box.top>=-0.5&&box.right<=width+0.5&&box.bottom<=height+0.5,`${note}: dentro da janela ${width}×${height} (${JSON.stringify(box)})`);
};
const listOf=l=>{const out=[];for(let c=l;c&&c.$==='Con';c=c.tail)out.push(String(c.head));return out;};
const LADDER=['','model','icon'];
const LONG_TITLE='Uma sessão com um título bem comprido sobre limites fundamentais, continuidade e a regra de L’Hôpital em detalhe';

/* ---------- tutor ligado: indicador, popover, troca e saídas ---------- */
await withArtifacts('model-indicator',async ctx=>{
 const runtime=ctx.runtime=newRuntime('modelind');
 const course=seedCourse(runtime,'calc');
 const pdf=path.join(course,'Limites.pdf');fs.writeFileSync(pdf,tinyPdf('Limites e derivadas'));
 /* O segundo material, de nome comprido, é semeado só na escada (#629): na
    biblioteca desde a carga ele abre o segundo leitor e alonga o resumo. */
 const pdfLongo=path.join(course,'Apostila de limites.pdf');
 const session=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:LONG_TITLE}]}],{courseId:'calc',model:'opencode/deepseek-v4.1-flash-free'});
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',session,courseStates:{calc:{session,sessions:[{path:session,started:Date.now()-86400000}],pdfs:[{path:pdf,page:1}],study:{title:'Limites',xopp:''}}}});
 const app=ctx.app=await launchDesk({runtime,env:{FAKE_OPENCODE_SECOND_MODEL:'1'}});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await size(app,page,1440,900);
 await statusOnline(page);
 await freezeMotion(page);

 /* ---- o indicador diz modelo, esforço e estado; um só ponto no cabeçalho ---- */
 const indicator=page.locator('#model-indicator');
 assert.equal(await indicator.count(),1);
 assert.equal(await indicator.evaluate(el=>!!el.closest('.chat-head')),false,'o indicador saiu do cabeçalho do tutor');
 assert.equal(await indicator.evaluate(el=>el.parentElement?.matches('#composer-foot')),true,'o indicador mora embaixo da caixa, na linha do Vai junto (Campo)');
 const row=await page.locator('#composer-box .composer-actions > *').evaluateAll(list=>list.map(el=>({id:el.id,follows:el.dataset.follows||'',pinned:el.dataset.pinned==='true'})));
 assert.deepEqual(row.filter(el=>!el.follows&&!el.pinned).map(el=>el.id),listOf(boxCore.actionIds()).filter(id=>id!=='model-indicator'),'a fileira segue a ordem do núcleo (fora os fixos do Anexar); o indicador saiu da caixa (Campo)');
 assert.deepEqual(row.filter(el=>el.pinned).map(el=>el.id),['check'],'o Conferir vem fixo (Mesa afinada)');
 /* Botão fora do núcleo (`data-follows`) fica logo depois do que segue: Foto do celular depois do Anexar (#36). */
 for(const [i,el] of row.entries())if(el.follows)assert.equal(row[i-1]?.id,el.follows,`#${el.id} logo depois de #${el.follows}`);
 /* O cabeçalho segue a ordem do núcleo; a linha de contexto (o Vai junto) desceu para baixo da caixa. */
 const headOrder=listOf(headCore.headIds());
 assert.deepEqual(await page.locator('.chat-head > *, .chat-head-actions > *').evaluateAll(list=>list.filter(el=>el.id).map(el=>el.id)),headOrder.filter(id=>id!=='context-line'),'o cabeçalho fica com título, chat lateral, sessão nova e Mais opções');
 assert.equal(await page.locator('#composer > #composer-box + #composer-foot > #context-line + #model-indicator').count(),1,'o Vai junto e o indicador vêm logo abaixo da caixa (Campo)');
 assert.equal(await indicatorText(page),'DeepSeek V4.1 Flash Free','mostra o modelo; o esforço automático não ocupa o botão');
 assert.equal(await indicator.getAttribute('data-state'),'on','o estado de conexão está no indicador');
 assert.equal(await page.locator('#status-dot').count(),1,'um só ponto de estado');
 assert.equal(await page.locator('#model-indicator #status-dot.online').count(),1,'o ponto mora dentro do indicador e diz ligado');
 assert.match(await indicator.getAttribute('aria-label'),/^Tutor ligado: DeepSeek V4.1 Flash Free · automático\./,'o nome acessível diz o estado e a escolha');
 /* Ligado, o logo do modelo fica no lugar do ponto, e o botão não tem borda
    (2026-10-21: a pílula com borda destoava dos outros botões da fileira). O
    provedor `opencode` mostra o monograma do Zen. */
 const look=await page.evaluate(()=>{const b=document.querySelector('#model-indicator'),logo=b.querySelector('.mi-logo'),t=b.querySelector('.mi-text'),cs=getComputedStyle(b);return {border:cs.borderTopWidth,borderColor:cs.borderTopColor,logo:!!b.hasAttribute('data-logo')&&logo.getBoundingClientRect().width>0,logoRight:logo.getBoundingClientRect().right,textLeft:t.getBoundingClientRect().left,dot:document.querySelector('#status-dot').getBoundingClientRect().width,mono:logo.textContent.trim()};});
 assert.ok(look.border==='0px'||look.borderColor==='rgba(0, 0, 0, 0)',`o indicador não tem borda (${look.border} ${look.borderColor})`);
 assert.equal(look.logo,true,'ligado, o logo do modelo aparece no indicador');
 assert.equal(look.mono,'Z','o provedor OpenCode mostra o monograma do Zen');
 assert.equal(look.dot,0,'ligado e com logo, o ponto verde sai');
 assert.ok(look.logoRight<=look.textLeft+0.5,'o logo vem antes do texto');
 /* Regressão (ajustes pós-41): com Foto do celular na fileira, 1440×900 na coluna padrão
    ainda mostra o nome do modelo; o Conferir cede antes, virando só ícone. */
 const padrao=await page.evaluate(()=>{const r=document.querySelector('#composer-foot'),t=document.querySelector('#model-indicator .mi-text'),c=document.querySelector('#check');return {fit:r.dataset.fit||'',textDisplay:getComputedStyle(t).display,text:t.textContent.trim(),checkAria:c.getAttribute('aria-label'),inMenu:c.closest('#attach-pop')?.id||''};});
 assert.notEqual(padrao.textDisplay,'none','em 1440×900 o nome do modelo (.mi-text) aparece');
 assert.match(padrao.text,/^DeepSeek V4.1 Flash Free/,'em 1440×900 o .mi-text diz o modelo');
 assert.match(padrao.checkAria,/Conferir/,'o Conferir mantém o nome acessível completo');
 assert.equal(padrao.inMenu,'','o Conferir vem fixo na fileira, com nome (Mesa afinada)');

 /* ---- a faixa fixa e o rodapé não existem mais ---- */
 for(const gone of ['#pi-settings-panel','#pi-settings-body','#settings-toggle','.side-foot','#foot-status','#compact-tools','#compact-now']){
  assert.equal(await page.locator(gone).count(),0,`${gone} saiu da coluna`);
 }
 assert.equal(await page.locator('#model-pop').isHidden(),true,'o popover nasce fechado');

 /* ---- o título da sessão continua clicável e a lista abre ---- */
 const title=await rect(page,'#session-title');
 assert.ok(title.width>=60,`o título da sessão ainda tem largura (${title.width})`);
 await openSessionList(page);
 assert.equal(await page.locator('#conversations-pop').isVisible(),true,'o título abre a lista de sessões');
 await closeSessionList(page);

 /* ---- popover: abre pelo indicador, mostra os campos, não empurra a coluna ---- */
 const messagesBefore=await rect(page,'#messages');
 await openModelPop(page);
 assert.equal(await indicator.getAttribute('aria-expanded'),'true');
 assert.equal(await page.locator('#model-pop #model-search').isVisible(),true,'o campo Modelo (busca) está no popover');
 assert.equal(await page.locator('#model-pop #model-list').isVisible(),true,'a lista de modelos está no popover');
 assert.equal(await page.locator('#model-pop #effort-strip').isVisible(),true,'a faixa de esforço está no rodapé do popover');
 assert.equal(await page.locator('#effort-strip').getAttribute('role'),'radiogroup');
 assert.equal(await page.locator('#model-pop select').count(),0,'nenhum <select> nativo no popover');
 assert.equal(await page.locator('#model-pop-note').isHidden(),true,'ligado e escolhável: sem aviso');
 assert.equal(await modelPickerLocked(page),false);
 assert.deepEqual((await modelRows(page)).map(row=>row.name),['Big Pickle','Big Pickle com visão','DeepSeek V4.1 Flash Free','GPT 5.5'],'a lista traz o catálogo, por nome');
 assert.deepEqual(await page.locator('#model-list .model-group-title').allTextContents(),['OpenCode Zen'],'o grupo do OpenCode Zen aparece com o nome do provedor');
 const messagesOpen=await rect(page,'#messages');
 assert.deepEqual(messagesOpen,messagesBefore,'o popover flutua: as mensagens não se mexem');
 inside(await rect(page,'#model-pop'),1440,900,'popover 1440×900');
 await reviewShot(page,out,'claro-1440x900-popover.png');

 /* ---- trocar esforço reflete no indicador ---- */
 await pickEffort(page,'high');
 await page.waitForFunction(()=>document.querySelector('#model-indicator .mi-text').textContent.trim()==='DeepSeek V4.1 Flash Free · alto',undefined,{timeout:15000});
 assert.equal(await page.locator('#model-pop').isVisible(),true,'trocar o esforço não fecha o popover');
 /* ---- trocar modelo reflete no indicador (no OpenCode o esforço reinicia) ---- */
 await pickModel(page,'opencode','big-pickle-vision');
 await page.waitForFunction(()=>document.querySelector('#model-indicator .mi-text').textContent.trim()==='Big Pickle com visão',undefined,{timeout:15000});
 assert.match(await indicator.getAttribute('aria-label'),/Big Pickle com visão · automático/);
 /* ---- o modelo das sessões novas mora no rodapé, não na linha (rodada 3) ---- */
 assert.equal(await page.locator('#model-list .model-row-default-action').count(),0,'a linha tem só a estrela');
 const useDefault=page.locator('#model-default-use');
 assert.equal(await page.locator('#model-default-field').isVisible(),true,'a caixa aparece com um modelo em uso');
 assert.match(await page.locator('#model-default-field').textContent(),/Começar as sessões novas com este modelo/);
 assert.equal(await useDefault.isChecked(),false);
 await useDefault.check();
 await page.waitForFunction(()=>document.querySelector('#model-list .model-row[aria-selected="true"] .model-row-default-badge')?.textContent==='Padrão');
 const deskFile=path.join(runtime,'desk.json');
 await pollUntil(()=>{try{return JSON.parse(fs.readFileSync(deskFile,'utf8')).modelDefault?.id;}catch{return null;}},id=>id==='big-pickle-vision',{what:'o padrão chegar ao desk.json'});
 await reviewShot(page,out,'claro-1440x900-padrao-sessoes-novas.png');
 await useDefault.uncheck();
 await page.waitForFunction(()=>!document.querySelector('#model-list .model-row-default-badge'));

 /* ---- Esc fecha só o popover e devolve o foco ao indicador ---- */
 await page.keyboard.press('Escape');
 await page.locator('#model-pop').waitFor({state:'hidden'});
 assert.equal(await indicator.getAttribute('aria-expanded'),'false');
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'model-indicator','o foco volta ao indicador');
 /* clique fora fecha; clicar no indicador alterna */
 await openModelPop(page);
 /* o popover abre para cima, sobre o campo (#42): clicar fora é clicar nas mensagens,
    acima do topo dele (as notas em duas linhas do achado 9 alongaram o popover) */
 const outside=await page.evaluate(()=>{
  const m=document.querySelector('#messages').getBoundingClientRect(),p=document.querySelector('#model-pop').getBoundingClientRect();
  return {x:m.left+20,y:Math.max(m.top+5,p.top-12)};
 });
 await page.mouse.click(outside.x,outside.y);
 await page.locator('#model-pop').waitFor({state:'hidden'});
 await openModelPop(page);
 await indicator.click();
 await page.locator('#model-pop').waitFor({state:'hidden'});
 /* um menu por vez: abrir Mais opções fecha o popover do modelo */
 await openModelPop(page);
 await page.locator('#chat-more').click();
 await page.locator('#chat-more-pop').waitFor({state:'visible'});
 assert.equal(await page.locator('#model-pop').isHidden(),true,'um popover por vez');
 await page.keyboard.press('Escape');

 /* ---- "Contexto da sessão" mora em Mais opções (sem espaço fixo) ---- */
 await openTutorMore(page);
 const ids=await page.locator('#chat-more-pop > *').evaluateAll(list=>list.map(el=>el.id||el.className));
 assert.deepEqual(ids,['more-context','menu-sep','chat-full','chat-mini-menu','end-day','export-chat','chat-collapse']);
 await page.locator('#more-context').click();
 await page.waitForSelector('#context-dock:not([hidden])');
 assert.equal(await page.locator('#chat-more-pop').isHidden(),true,'escolher Contexto fecha o menu');
 assert.equal(await page.locator('#context-summarize').isEnabled(),true,'Resumir agora disponível com o tutor ligado');
 await page.locator('#context-summarize').click();
 await toastWait(page,'Contexto compactado',{timeout:15000});
 assert.equal(await page.locator('#context-summarize').isVisible(),true,'Resumir agora chama a mesma compactação do item antigo');
 await page.keyboard.press('Escape');

 /* ---- capturas e medidas nos dois temas e tamanhos ---- */
 for(const text of ['primeira pergunta','segunda pergunta','terceira pergunta']){
  await page.locator('#prompt').fill(text);
  await sendEnabled(page);
  await page.locator('#send').click();
  await sendEnabled(page,{timeout:30000});
 }
 const bar=Number.parseFloat(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bar')));
 for(const [theme,width,height] of [['light',1440,900],['dark',1440,900],['light',900,650],['dark',900,650]]){
  await setTheme(page,theme);
  await size(app,page,width,height);
  await layoutStable(page,'#messages');
  const tag=`${theme==='light'?'claro':'escuro'}-${width}x${height}`;
  const viewport=await page.evaluate(()=>({w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth}));
  assert.ok(viewport.sw<=viewport.w+1,`${tag}: sem rolagem horizontal`);
  /* o cabeçalho é uma linha da altura das barras, com o título longo cortado
     e tudo dentro; a linha de contexto fica logo abaixo */
  const headBox=await rect(page,'.chat-head'),chatBox=await rect(page,'#chat');
  assert.ok(Math.abs(headBox.height-bar)<=1,`${tag}: o cabeçalho tem a altura das barras (${headBox.height})`);
  assert.ok(headBox.top>=chatBox.top-0.5&&headBox.top<=chatBox.top+1,`${tag}: cabeçalho no topo da coluna`);
  const headIds=listOf(headCore.headIds()).map(id=>`#${id}`);
  for(const id of headIds)inside(await rect(page,id),viewport.w,viewport.h,`${tag} ${id}`);
  const parts=await page.evaluate(ids=>ids.map(sel=>{const b=document.querySelector(sel).getBoundingClientRect();return {sel,left:b.left,right:b.right,top:b.top,bottom:b.bottom};}),headIds);
  const firstRow=parts.filter(part=>part.sel!=='#context-line');
  for(let i=1;i<firstRow.length;i++)assert.ok(firstRow[i].left>=firstRow[i-1].right-0.5,`${tag}: ${firstRow[i].sel} não invade ${firstRow[i-1].sel}`);
  const contextPart=parts.find(part=>part.sel==='#context-line');
  for(const part of firstRow)assert.ok(part.top>=headBox.top-0.5&&part.bottom<=headBox.bottom+0.5,`${tag}: ${part.sel} dentro do cabeçalho`);
  assert.ok(contextPart.top>=headBox.bottom-0.5,`${tag}: a linha de contexto fica embaixo da barra`);
  assert.equal(await page.evaluate(()=>{const el=document.querySelector('.chat-head');return el.scrollWidth-el.clientWidth<=1;}),true,`${tag}: nada vaza do cabeçalho`);
  const titleBox=await rect(page,'#session-title');
  assert.ok(titleBox.width>=96,`${tag}: sem o indicador, o título ganha a linha (${titleBox.width}px)`);
  /* Campo: o indicador mora embaixo da caixa, à direita do Vai junto e na
     mesma linha; nada vaza, o ponto à vista e o nome do modelo inteiro (ou só
     o ícone, no último degrau). */
  const row=await page.evaluate(()=>{
   const r=document.querySelector('#composer-foot'),b=document.querySelector('#model-indicator'),line=document.querySelector('#context-line'),box=document.querySelector('#composer-box').getBoundingClientRect();
   const model=b.querySelector('.mi-model'),dot=b.querySelector(b.hasAttribute('data-logo')?'.mi-logo':'#status-dot').getBoundingClientRect(),ib=b.getBoundingClientRect(),lb=line.getBoundingClientRect();
   const summary=document.querySelector('#context-summary');
   return {fit:r.dataset.fit||'',overflow:r.scrollWidth-r.clientWidth,cut:model.offsetWidth>0&&model.scrollWidth>model.clientWidth+0.5,shown:getComputedStyle(b.querySelector('.mi-text')).display==='none'?'':model.textContent.trim(),dot:dot.width>0&&dot.height>0,before:ib.top>=box.bottom-0.5&&ib.left>=lb.right-0.5&&ib.right<=box.right+0.5,sameLine:Math.abs((ib.top+ib.bottom)/2-(lb.top+lb.bottom)/2)<=1,height:ib.height,label:b.getAttribute('aria-label'),summaryCut:!!summary&&summary.getClientRects().length>0&&(summary.scrollWidth>summary.clientWidth+1||[...summary.querySelectorAll('.goes-pill-name')].some(n=>n.scrollWidth>n.clientWidth+1))};
  });
  assert.ok(LADDER.includes(row.fit),`${tag}: degrau conhecido (${row.fit})`);
  assert.ok(row.overflow<=1,`${tag}: nada vaza da fileira (${row.overflow}px, degrau "${row.fit}")`);
  assert.equal(row.before,true,`${tag}: o indicador fica embaixo da caixa, à direita do Vai junto`);
  assert.equal(row.sameLine,true,`${tag}: indicador e Vai junto na mesma linha`);
  assert.equal(row.dot,true,`${tag}: o logo (ou o ponto) continua à vista`);
  /* Contrato do `fitIndicator`: nos degraus "" e "compact" o nome cabe
     inteiro; em "model" ele pode ganhar reticências, mas nunca abaixo do piso
     `--mi-model-floor` (abaixo disso a fileira vira "icon" e só o ícone fica).
     Em 900×650 com a fonte larga do Linux é esse degrau que vale — o texto
     completo continua no `aria-label`. */
  const floor=await page.evaluate(()=>Number.parseFloat(getComputedStyle(document.querySelector('#model-indicator')).getPropertyValue('--mi-model-floor'))||72);
  const modelWidth=await page.evaluate(()=>document.querySelector('#model-indicator .mi-model').clientWidth);
  if(row.fit!=='model'&&row.fit!=='icon')assert.equal(row.cut,false,`${tag}: no degrau "${row.fit}" o nome do modelo cabe inteiro (${row.shown})`);
  if(row.fit==='model')assert.ok(row.shown&&modelWidth>=floor-1,`${tag}: no degrau "model" o nome respeita o piso ${floor}px (${modelWidth}px, ${row.shown})`);
  assert.match(row.label,/^Tutor ligado: (DeepSeek V4\.1 Flash Free|Big Pickle com visão)/,`${tag}: o nome acessível segue completo`);
  if(width===1440)assert.match(row.shown,/^(DeepSeek V4\.1 Flash Free|Big Pickle com visão)/,`${tag}: na coluna padrão o nome do modelo aparece`);
  /* Revisão da #789 sobre #629: ao encolher, o nome do modelo tem prioridade
     — a 900px ele segue visível e quem ganha reticências é o resumo. */
  if(width===900)assert.notEqual(row.fit,'icon',`${tag}: a 900px o modelo não vira só ícone (o resumo é quem cede)`);
  console.log(`indicador ${tag}: degrau "${row.fit}", texto "${row.shown}"`);
  /* as mensagens começam logo abaixo do cabeçalho (sem faixa no meio) */
  const first=await page.evaluate(()=>{
   const chat=document.querySelector('#chat'),m=document.querySelector('#messages');
   chat.scrollTop=0;m.scrollTop=0;
   const mr=m.getBoundingClientRect();
   return {headBottom:document.querySelector('.chat-top').getBoundingClientRect().bottom,messagesTop:mr.top};
  });
  assert.ok(first.messagesTop-first.headBottom<=1.5,`${tag}: as mensagens começam logo abaixo do cabeçalho (${first.messagesTop-first.headBottom}px)`);
  await reviewShot(page,out,`${tag}-ligado-mensagens.png`);
  await openModelPop(page);
  const popBox=await rect(page,'#model-pop'),indBox=await rect(page,'#model-indicator');
  inside(popBox,viewport.w,viewport.h,`${tag} popover`);
  assert.ok(popBox.bottom<=indBox.top+0.5,`${tag}: o popover abre para cima do indicador`);
  const typeBox=await rect(page,'#composer-box');
  /* Em janela baixa (900×650) ele não cabe acima da caixa e nasce acima da fileira dela: cobre o campo, nunca o Enviar. */
  assert.ok(popBox.bottom<=(await rect(page,'#send')).top+0.5,`${tag}: o popover não cobre o Enviar`);
  if(viewport.h>=900)assert.ok(popBox.bottom<=typeBox.top+0.5,`${tag}: o popover nasce acima da caixa, sem cobrir o campo nem o Enviar (${popBox.bottom} > ${typeBox.top})`);
  assert.ok(popBox.top>=headBox.bottom-0.5,`${tag}: o popover não sobe por cima do cabeçalho`);
  await reviewShot(page,out,`${tag}-popover.png`);
  await closeModelPop(page);
 }

 /* ---- #42: degraus da fileira, da caixa larga à mais estreita. A ordem é a
    do núcleo (`rowFit`): o esforço sai, depois o modelo vira ícone — nunca o
    contrário. ---- */
 await size(app,page,1440,900);
 /* A fonte do indicador chega depois do primeiro desenho no Windows; medir a
    escada antes dela lia o nome com a fonte de reserva e o `data-fit` ficava
    velho quando a fonte real alargava o texto (rodada 43140194010). */
 await page.evaluate(()=>document.fonts?.ready);
 await layoutStable(page,'#messages');
 /* Troca o material pelo de nome comprido — é o resumo dele que a escada
    mede: com o resumo longo, quem cede primeiro é ele, não o modelo (#789). */
 fs.writeFileSync(pdfLongo,tinyPdf('Limites e derivadas'));
 await page.evaluate(async longPath=>{const {S}=await import('./src/state.mjs');S.library.push({name:'Apostila de limites.pdf',path:longPath});for(const p of S.panels)p.populate?.();const sel=document.querySelector('.pdf-panel .pdf-select');sel.value=longPath;sel.dispatchEvent(new Event('change',{bubbles:true}));},pdfLongo);
 await layoutStable(page,'#context-summary');
 /* Com o esforço no automático o botão não tem o que ceder antes do ícone;
    o degrau "model" só existe com um nível escolhido — fixa "alto" para a
    escada exercitar os três degraus. */
 await pickEffort(page,'high');
 await page.waitForFunction(()=>document.querySelector('#model-indicator .mi-text').textContent.includes('· alto'),undefined,{timeout:15000});
 await closeModelPop(page);
 await layoutStable(page,'#model-indicator');
 const seen=[];
 /* A faixa do degrau "model" com o resumo longo é estreita e anda com a
    fonte da plataforma: a varredura a amostra de 1 em 1 entre 412 e 400px. */
 for(const w of [720,560,500,460,440,430,420,412,411,410,409,408,407,406,405,404,403,402,401,400,390,380,370,360,320,280,240,210,190,170,150,130]){
  await page.evaluate(px=>{for(const el of [document.querySelector('#composer-box'),document.querySelector('#composer-foot')]){el.style.width=`${px}px`;el.style.maxWidth='none';}},w);
  await layoutStable(page,'#model-indicator');
  const step=await page.evaluate(()=>{const r=document.querySelector('#composer-foot'),b=document.querySelector('#model-indicator'),m=b.querySelector('.mi-model'),s=document.querySelector('#context-summary');return {fit:r.dataset.fit||'',overflow:r.scrollWidth-r.clientWidth,dot:b.querySelector(b.hasAttribute('data-logo')?'.mi-logo':'#status-dot').getBoundingClientRect().width>0,textShown:getComputedStyle(b.querySelector('.mi-text')).display!=='none',cut:m.offsetWidth>0&&m.scrollWidth>m.clientWidth+0.5,room:m.clientWidth,floor:Number.parseFloat(getComputedStyle(b).getPropertyValue('--mi-model-floor'))||0,refsLabel:getComputedStyle(document.querySelector('#include-refs span')||document.body).display!=='none',summaryCut:!!s&&s.getClientRects().length>0&&(s.scrollWidth>s.clientWidth+1||[...s.querySelectorAll('.goes-pill-name')].some(n=>n.scrollWidth>n.clientWidth+1))};});
  seen.push({w,...step});
  assert.equal(step.dot,true,`caixa ${w}px: o logo (ou o ponto) continua à vista`);
  /* Reticências só no degrau "model" e acima do piso (`modelRoom`): sem a
     moldura do cartão, a caixa de 240px caiu nessa faixa (8627d40). */
  assert.ok(!step.cut||(step.fit==='model'&&step.room+1>=step.floor),`caixa ${w}px: nome inteiro, reticências acima do piso ou só o ícone (${JSON.stringify(step)})`);
  /* Prioridade invertida na revisão da #789: o resumo pode cortar com o nome
     do modelo visível; o degrau "icon" só entra onde o próprio nome não cabe. */
  assert.ok(!step.summaryCut||step.fit==='icon'||step.textShown,`caixa ${w}px: resumo cortado só com o rótulo do modelo à vista (#789) (${JSON.stringify(step)})`);
 }
 console.log('degraus da fileira:',seen.map(x=>`${x.w}px→"${x.fit}"`).join(', '));
 const order=seen.map(x=>LADDER.indexOf(x.fit));
 for(let i=1;i<order.length;i++)assert.ok(order[i]>=order[i-1],`a fileira só cede mais quando estreita (${JSON.stringify(seen)})`);
 assert.equal(seen[0].fit,'','caixa larga: tudo com rótulo, o par modelo · esforço inteiro');
 assert.equal(seen.at(-1).fit,'icon','caixa mínima: o modelo vira só o ícone');
 assert.ok(seen.some(x=>x.fit==='model'),'há um degrau só com o nome do modelo (o esforço cede antes)');
 for(const x of seen.filter(x=>x.fit!==''))assert.equal(x.refsLabel,false,`caixa ${x.w}px: Referências cedeu o rótulo antes do indicador`);
 await page.evaluate(()=>{for(const el of [document.querySelector('#composer-box'),document.querySelector('#composer-foot')])el.style.width='240px';});
 await layoutStable(page,'#model-indicator');
 await reviewShot(page,out,'caixa-240-estreita.png');
 await page.evaluate(()=>{for(const el of [document.querySelector('#composer-box'),document.querySelector('#composer-foot')]){el.style.width='';el.style.maxWidth='';}});
 await layoutStable(page,'#model-indicator');

 /* ---- 900×650 com a calculadora expandida ---- */
 await size(app,page,900,650);
 await layoutStable(page,'#messages');
 await page.locator('#calc-toggle').click();
 await page.waitForFunction(()=>document.querySelector('#calc-toggle').getAttribute('aria-expanded')==='true');
 await layoutStable(page,'#messages');
 const [head2,messages2,composer2]=await page.evaluate(()=>{
  const chat=document.querySelector('#chat'),messages=document.querySelector('#messages');
  chat.scrollTop=0;messages.scrollTop=0;
  return [document.querySelector('.chat-head'),messages,document.querySelector('#composer')]
   .map(el=>el.getBoundingClientRect().toJSON());
 });
 assert.ok(head2.bottom<=messages2.top+1.5,'com a calculadora aberta, as mensagens seguem sob o cabeçalho');
 inside(composer2,900,650,'composer com a calculadora aberta');
 assert.ok(messages2.height>=60,`as mensagens ainda têm altura com a calculadora aberta (${messages2.height}px)`);
 await openModelPop(page);
 inside(await rect(page,'#model-pop'),900,650,'popover com a calculadora aberta');
 await reviewShot(page,out,'900x650-calculadora-aberta-popover.png');
 await closeModelPop(page);
 await reviewShot(page,out,'900x650-calculadora-aberta.png');
 await page.locator('#calc-toggle').click();

 /* ---- recusa no turno: o esforço do padrão entra na faixa, não fica o antigo ---- */
 const fallback=await page.evaluate(async()=>{
  const state=await import('./src/state.mjs');
  state.applyModelFallback({provider:'opencode',id:'deepseek-v4.1-flash-free',name:'DeepSeek V4.1 Flash Free'},'high');
  return {level:state.S.effortLevel,model:state.S.choice.model,effort:state.S.choice.level};
 });
 assert.deepEqual(fallback,{level:'high',model:'DeepSeek V4.1 Flash Free',effort:'high'},'o fallback atualiza o esforço e a escolha');
 assert.equal(await page.locator('#effort-strip [data-level="high"]').getAttribute('aria-checked'),'true','a faixa repinta o esforço do padrão');

 assert.deepEqual(errors,[],'nenhum erro de página');
 console.log('PASS model-indicator-ui (ligado) — capturas em',out);
});

/* ---------- tutor desligado: o indicador diz isso, sem lista vazia quebrada ---------- */
await withArtifacts('model-indicator-off',async ctx=>{
 const runtime=ctx.runtime=newRuntime('modelind-off');
 const course=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
 writeDeskJson(runtime,{courseId:'calc'});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_DESK_OPENCODE:'/usr/bin/false'}});
 const page=await app.firstWindow();
 await size(app,page,1440,900);
 await page.waitForSelector('#status-dot.error,#status-dot:not(.online):not(.connecting)',{timeout:30000});
 await page.waitForFunction(()=>/Tutor (desligado|sem resposta)/.test(document.querySelector('#model-indicator .mi-text').textContent),undefined,{timeout:30000});
 assert.equal(await page.locator('#model-indicator').getAttribute('data-state'),'off');
 assert.match(await indicatorText(page),/^Tutor (desligado|sem resposta)$/,'o indicador diz o estado e não um modelo velho');
 assert.equal(await page.locator('#model-indicator #status-dot.online').count(),0,'o ponto não diz ligado');
 assert.equal(await page.locator('#model-indicator #status-dot').isVisible(),true,'desligado, o ponto volta no lugar do logo');
 assert.equal(await page.locator('#model-indicator[data-logo]').count(),0,'desligado, sem logo');
 await openModelPop(page);
 assert.equal(await page.locator('#model-pop-note').isVisible(),true,'o popover explica em vez de mostrar lista vazia');
 assert.match(await page.locator('#model-pop-note').innerText(),/Chame o tutor para escolher o modelo e o esforço/);
 assert.equal(await page.locator('#model-pop #model-search').isVisible(),false,'nenhuma lista vazia aparece');
 assert.equal(await page.locator('#model-pop #effort-strip').isVisible(),false);
 assert.equal(await page.locator('#model-pop-connect').isVisible(),true,'há um jeito de chamar o tutor');
 inside(await rect(page,'#model-pop'),1440,900,'popover desligado');
 await reviewShot(page,out,'claro-1440x900-desligado-popover.png');
 await closeModelPop(page);
 await reviewShot(page,out,'claro-1440x900-desligado.png');
 await setTheme(page,'dark');
 await reviewShot(page,out,'escuro-1440x900-desligado.png');
 await size(app,page,900,650);
 await layoutStable(page,'#messages');
 const head=await rect(page,'.chat-head');
 const bar=Number.parseFloat(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bar')));
 assert.ok(head.height<=bar+24,'900×650: duas linhas');
 for(const id of ['#session-title','#model-indicator','#chat-more'])inside(await rect(page,id),900,650,`900×650 ${id}`);
 await openModelPop(page);
 await reviewShot(page,out,'escuro-900x650-desligado-popover.png');
 await closeModelPop(page);
 await openTutorMore(page);
 await page.locator('#more-context').click();
 await page.waitForSelector('#context-dock:not([hidden])');
 assert.equal(await page.locator('#context-summarize').isDisabled(),true,'sem tutor ligado não há o que resumir');
 await page.keyboard.press('Escape');
 console.log('PASS model-indicator-ui (desligado) — capturas em',out);
});

