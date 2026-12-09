import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,tinyPdf,statusOnline,setTheme,freezeMotion,resizeWindow,screenshotDirectory,reviewShot} from './helpers.mjs';
import {settle} from './layout-measure.mjs';

/* #578: a 900px com o chat aberto, dois leitores ficavam com ~254px cada e o
   texto do PDF (corpo 10pt em página Letter: 4,2px renderizados) ilegível.
   Medido no app real (PDF de corpo 10pt, página 612pt): leitor de 354px →
   5,8px de texto (leitura esforçada nas capturas); 444px → 7,3px (legível);
   504px → 8,3px. O piso de leitura é 440px, onde o corpo de 10pt passa de
   7px. Abaixo de 2×440+1px de grade, a Mesa mostra um leitor só (o outro
   recolhido na faixa `#support-restore` que já existia); alargou, os dois
   voltam; a escolha de Configurações (um leitor só) manda. */

const MINIMO=440;
const SHOT_DIR=screenshotDirectory('leitor-estreito-578');

/* Leitores de leitura à vista: sem o escondido pelo apoio, sem a faixa de
   minimizado (34px não é leitura). */
async function leitoresVisiveis(page){
 return page.evaluate(()=>{
  return [...document.querySelectorAll('#pdf-grid .pdf-panel')]
   .filter(el=>!el.hidden&&!el.classList.contains('minimized')&&el.getClientRects().length)
   .map(el=>Math.round(el.getBoundingClientRect().width*10)/10);
 });
}

async function assertLeitores(page,label,count){
 await settle(page);
 const widths=await leitoresVisiveis(page);
 assert.equal(widths.length,count,`${label}: ${count} leitor(es) à vista (medido: ${widths.join(', ')})`);
 for(const width of widths)assert.ok(width>=MINIMO,`${label}: leitor visível com ${width}px >= ${MINIMO}px do piso de leitura`);
 return widths;
}

async function shotsNosDoisTemas(page,base){
 await setTheme(page,'light');
 await reviewShot(page,SHOT_DIR,`${base}-claro.png`);
 await setTheme(page,'dark');
 await reviewShot(page,SHOT_DIR,`${base}-escuro.png`);
 await setTheme(page,'light');
}

/* PDF comum de verdade (corpo 10pt, página Letter) para as capturas mostrarem
   a leitura, não só a largura. */
const CORPO=tinyPdf([
 'Attention is all you need for a transformer architecture that relies entirely on attention mechanisms',
 'The encoder and decoder share a common architecture and we stack identical layers with residual connections',
 'In this work we study the fundamental theorem of algebra and the way polynomials factor over the complex numbers',
 'Multi-head attention allows the model to jointly attend to information from different representation subspaces',
 'Position-wise feed-forward networks are applied identically to each position with two linear transformations',
 'We present a new architecture that dispenses with recurrence and convolutions in favor of self-attention alone',
 'Dropout is applied to the output of each sub-layer and to the embeddings with a probability of ten percent',
 'The learning rate schedule warms up linearly for the first steps and then decays proportional to the inverse square root',
],24,Array(24).fill(10));

await withArtifacts('leitor-estreito',async ctx=>{
 const runtime=ctx.runtime=newRuntime('leitor-estreito'),course=seedCourse(runtime,'Test');
 fs.writeFileSync(path.join(course,'Limites.pdf'),CORPO);
 fs.writeFileSync(path.join(course,'Formulario.pdf'),CORPO);
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Teste',path:course}],desk:{pinnedExtensions:false}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page);

 /* Capturas de evidência nos dois estados, antes das asserções. */
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await settle(page);
 await shotsNosDoisTemas(page,'900');
 await resizeWindow(ctx.app,page,1400,650,{content:true});
 await settle(page);
 await shotsNosDoisTemas(page,'1400');

 /* Estreito: um leitor só, o chat aberto, e o outro na faixa que já existia. */
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await assertLeitores(page,'900px dois leitores configurados',1);
 const sidebar=await page.locator('#sidebar').evaluate(el=>Math.round(el.getBoundingClientRect().width));
 assert.ok(sidebar>=310,`900px: o chat continua aberto (coluna de ${sidebar}px)`);
 assert.equal(await page.locator('#support-restore').isVisible(),true,'900px: a faixa de reabrir o segundo leitor está à vista');

 /* A faixa reabre os dois pelo controle que já existia, mesmo estreito. */
 await page.locator('#support-restore').click();
 await page.waitForFunction(()=>[...document.querySelectorAll('#pdf-grid .pdf-panel')].filter(el=>!el.hidden&&el.getClientRects().length).length===2,{timeout:10000});
 await settle(page);

 /* Alargou: os dois voltam (e a insistência manual é esquecida ao alargar). */
 await resizeWindow(ctx.app,page,1400,650,{content:true});
 await assertLeitores(page,'1400px depois da faixa',2);
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await assertLeitores(page,'900px de novo',1);
 await resizeWindow(ctx.app,page,1400,650,{content:true});
 await assertLeitores(page,'1400px final',2);

 /* Contexto (#578/#789): recolhido só pela largura, o segundo PDF continua
    nomeado no "Vai junto" — o que tira é o recolher de propósito. */
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await assertLeitores(page,'900px contexto',1);
 assert.match(await page.locator('#context-summary').textContent(),/Formulario\.pdf/,'900px: o segundo PDF continua nomeado no "Vai junto"');

 /* Reinício a 900px: o recolhimento transitório não virou escolha gravada —
    a 900px recolhe de novo e a 1400px os dois estão de volta. */
 await ctx.app.close();ctx.app=null;
 ctx.app=await launchDesk({runtime});
 const page2=await ctx.app.firstWindow();page2.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page2);
 await page2.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page2);
 await resizeWindow(ctx.app,page2,900,650,{content:true});
 await assertLeitores(page2,'900px depois do reinício',1);
 await resizeWindow(ctx.app,page2,1400,650,{content:true});
 await assertLeitores(page2,'1400px depois do reinício',2);

 /* Recolher manual a 1400px, estreitar e UM clique na faixa reabre os dois:
    o clique insiste mesmo partindo de `open=false` (revisão da #597). */
 await page2.locator('#study-menu .nav-trigger').click();
 await page2.locator('#reference-toggle').click();
 await page2.keyboard.press('Escape');
 await assertLeitores(page2,'1400px recolhido manual',1);
 await resizeWindow(ctx.app,page2,900,650,{content:true});
 await assertLeitores(page2,'900px recolhido manual',1);
 await page2.locator('#support-restore').click();
 await page2.waitForFunction(()=>[...document.querySelectorAll('#pdf-grid .pdf-panel')].filter(el=>!el.hidden&&el.getClientRects().length).length===2,{timeout:10000});
 await settle(page2);

 /* #623 comentário (a): recolher o Formulário à mão desliga a insistência —
    senão ela fica ligada em silêncio e um `selectTab('form')` simples (o
    mostrar sem insistir do preset/boot) reabre dois leitores na grade
    estreita sem gesto de insistência. A faixa clicada ao fim restaura o
    estado insistido que o cenário #613 seguinte pressupõe. */
 await page2.evaluate(async()=>{const mod=await import('./src/support.mjs');mod.toggleReferencePanel();});
 await assertLeitores(page2,'900px recolhido à mão depois de insistir',1);
 await page2.evaluate(async()=>{const mod=await import('./src/support.mjs');mod.selectTab('form');});
 await assertLeitores(page2,'900px mostrar simples depois do recolher à mão',1);
 assert.equal(await page2.locator('#support-restore').isVisible(),true,'sem insistência: a faixa volta');
 await page2.locator('#support-restore').click();
 await page2.waitForFunction(()=>[...document.querySelectorAll('#pdf-grid .pdf-panel')].filter(el=>!el.hidden&&el.getClientRects().length).length===2,{timeout:10000});
 await settle(page2);

 /* #613: com a insistência ligada (faixa clicada acima, dois leitores a
    900px), abrir e FECHAR o chat lateral devolve os dois leitores — o estado
    escolhido não pode virar faixa ao fechar o lateral. Sem insistência, o
    fechamento continua devolvendo a faixa (sidechat-layout-ui). A ida e
    volta da largura com o lateral aberto reaplica o apoio pelo
    ResizeObserver; esse entremeio não pode apagar a insistência de quem
    abriu o chat. */
 await page2.locator('#sidechat-toggle').click();
 await page2.waitForSelector('.sidechat-head #sidechat-close',{state:'visible',timeout:15000});
 await settle(page2);
 await resizeWindow(ctx.app,page2,1400,650,{content:true});
 await resizeWindow(ctx.app,page2,900,650,{content:true});
 await settle(page2);
 await page2.locator('.sidechat-head #sidechat-close').click();
 await page2.waitForFunction(()=>document.querySelector('#sidechat-toggle')?.getAttribute('aria-pressed')==='false',{timeout:10000});
 await settle(page2);
 const depoisLateral=await leitoresVisiveis(page2);
 assert.equal(depoisLateral.length,2,`fechar o lateral depois de insistir: os dois leitores à vista (medido: ${depoisLateral.join(', ')})`);
 assert.equal(await page2.locator('#support-restore').isHidden(),true,'fechar o lateral depois de insistir: sem faixa');

 /* #613 cobertura: estreita → alargada SEM clique — os dois voltam sozinhos
    ao alargar (e recolhem ao estreitar), sem passar pela faixa. */
 await resizeWindow(ctx.app,page2,1400,650,{content:true});
 await assertLeitores(page2,'1400px sem clique',2);
 await resizeWindow(ctx.app,page2,900,650,{content:true});
 await assertLeitores(page2,'900px sem clique',1);
 await resizeWindow(ctx.app,page2,1400,650,{content:true});
 await assertLeitores(page2,'1400px alargada sem clique',2);

 /* #613 cobertura: recolhido manual a 1400px (`open=false` gravado)
    sobrevive ao reinício — a 1400px segue um leitor só, com a faixa. */
 await page2.locator('#study-menu .nav-trigger').click();
 await page2.locator('#reference-toggle').click();
 await page2.keyboard.press('Escape');
 await assertLeitores(page2,'1400px recolhido manual antes do reinício',1);
 await ctx.app.close();ctx.app=null;
 ctx.app=await launchDesk({runtime});
 const page3=await ctx.app.firstWindow();page3.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page3);
 await page3.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page3);
 await resizeWindow(ctx.app,page3,1400,650,{content:true});
 await assertLeitores(page3,'1400px recolhido manual depois do reinício',1);
 assert.equal(await page3.locator('#support-restore').isVisible(),true,'recolhido manual depois do reinício: a faixa está à vista');
 await resizeWindow(ctx.app,page3,900,650,{content:true});
 await assertLeitores(page3,'900px recolhido manual depois do reinício',1);

 /* #613: aplicar o preset Comparar a 900px abre os dois leitores — é o que
    o preset pede; a faixa recolhida é o estado de quem não insistiu. */
 await page3.keyboard.press('ControlOrMeta+,');
 await page3.waitForSelector('#settings-dialog[open]',{timeout:10000});
 await page3.locator('#settings-tab-leitores').click();
 await page3.locator('#layout-presets-open').click();
 await page3.waitForSelector('#layout-presets-dialog[open]');
 await page3.selectOption('#layout-preset-select','mesa-comparar');
 await page3.locator('#layout-preset-apply').click();
 await page3.locator('#layout-presets-close').click();
 await page3.waitForFunction(()=>!document.querySelector('#layout-presets-dialog').open);
 await page3.locator('#settings-dialog button[value="cancel"]').last().click();
 await page3.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 await settle(page3);
 await shotsNosDoisTemas(page3,'comparar-900');
 const depoisComparar=await leitoresVisiveis(page3);
 assert.equal(depoisComparar.length,2,`Comparar a 900px: os dois leitores à vista (medido: ${depoisComparar.join(', ')})`);
 assert.equal(await page3.locator('#support-restore').isHidden(),true,'Comparar a 900px: sem faixa, os dois leitores abertos');

 /* #613: preset com o tutor ABERTO a 900px (Exercícios: grade estreita) —
    pedir a referência no preset vale a insistência da faixa, senão o
    preset mostra a faixa recolhida em vez dos dois leitores. */
 await page3.keyboard.press('ControlOrMeta+,');
 await page3.waitForSelector('#settings-dialog[open]',{timeout:10000});
 await page3.locator('#settings-tab-leitores').click();
 await page3.locator('#layout-presets-open').click();
 await page3.waitForSelector('#layout-presets-dialog[open]');
 await page3.selectOption('#layout-preset-select','mesa-exercicios');
 await page3.locator('#layout-preset-apply').click();
 await page3.locator('#layout-presets-close').click();
 await page3.waitForFunction(()=>!document.querySelector('#layout-presets-dialog').open);
 await page3.locator('#settings-dialog button[value="cancel"]').last().click();
 await page3.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 await settle(page3);
 await shotsNosDoisTemas(page3,'exercicios-900');
 const depoisExercicios=await leitoresVisiveis(page3);
 assert.equal(depoisExercicios.length,2,`preset com tutor aberto a 900px: os dois leitores à vista (medido: ${depoisExercicios.join(', ')})`);
 assert.equal(await page3.locator('#support-restore').isHidden(),true,'preset com tutor aberto a 900px: sem faixa, os dois leitores abertos');
 assert.deepEqual(errors,[]);
 console.log('PASS: 900px mostra um leitor legível e 1400px devolve os dois');
 console.log('PASS: Comparar a 900px e fechar o lateral mantêm os dois leitores (#613)');
});

await withArtifacts('leitor-estreito-um',async ctx=>{
 /* A escolha explícita de Configurações → um leitor só continua mandando. */
 const runtime=ctx.runtime=newRuntime('leitor-estreito-um'),course=seedCourse(runtime,'Test');
 fs.writeFileSync(path.join(course,'Lista.pdf'),tinyPdf('Only one reader'));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Teste',path:course}],desk:{panels:[{label:'Lista',prefer:['Lista']}],pinnedExtensions:false}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page);
 for(const width of [900,1400]){
  await resizeWindow(ctx.app,page,width,650,{content:true});
  await assertLeitores(page,`${width}px um leitor configurado`,1);
  assert.equal(await page.locator('#support-restore').isVisible(),false,`${width}px: sem faixa de segundo leitor para reabrir`);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: um leitor nas Configurações fica um só a 900px e a 1400px');
});

await withArtifacts('leitor-estreito-duas-materias',async ctx=>{
 /* #613 (revisão): `beginCourse` limpa o `chatBefore` — fechar o lateral na
    matéria B não pode restaurar a insistência/aberto guardados na matéria A
    ao abrir o lateral lá. B fica gravado com o lateral aberto; ao voltar
    para B ele reabre do estado gravado, sem passar pelo toggle. */
 const runtime=ctx.runtime=newRuntime('leitor-estreito-duas');
 const courseA=seedCourse(runtime,'Test'),courseB=seedCourse(runtime,'Outra');
 for(const course of [courseA,courseB]){
  fs.writeFileSync(path.join(course,'Limites.pdf'),CORPO);
  fs.writeFileSync(path.join(course,'Formulario.pdf'),CORPO);
 }
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Matéria Alfa',path:courseA},{id:'Outra',name:'Matéria Beta',path:courseB}],desk:{pinnedExtensions:false}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page);
 const trocar=async(id,termo)=>{
  await page.keyboard.press('ControlOrMeta+k');
  await page.waitForFunction(()=>document.querySelector('#command-palette')?.hidden===false);
  await page.locator('.palette-input').fill(termo);
  await page.waitForFunction((esperado)=>[...document.querySelectorAll('#command-palette .palette-item .label')].some((el)=>el.textContent.includes(esperado)),termo==='alfa'?'Alfa':'Beta');
  await page.keyboard.press('Enter');
  await page.waitForFunction((esperado)=>document.querySelector('#course-tabs button.active')?.dataset.id===esperado,id,{timeout:20000});
  await resizeWindow(ctx.app,page,900,650,{content:true});
  await settle(page);
 };
 /* B abre o lateral e sai gravado assim (tab=chat, aberto). */
 await trocar('Outra','beta');
 await page.locator('#sidechat-toggle').click();
 await page.waitForSelector('.sidechat-head #sidechat-close',{state:'visible',timeout:15000});
 await settle(page);
 /* A insiste pela faixa a 900px e abre o lateral (chatBefore=A, insistido). */
 await trocar('Test','alfa');
 await assertLeitores(page,'A 900px antes de insistir',1);
 await page.locator('#support-restore').click();
 await page.waitForFunction(()=>[...document.querySelectorAll('#pdf-grid .pdf-panel')].filter(el=>!el.hidden&&el.getClientRects().length).length===2,{timeout:10000});
 await settle(page);
 await page.locator('#sidechat-toggle').click();
 await page.waitForSelector('.sidechat-head #sidechat-close',{state:'visible',timeout:15000});
 await settle(page);
 /* B reabre o lateral do gravado; fechar não herda a insistência de A. */
 await trocar('Outra','beta');
 assert.equal(await page.locator('.sidechat-head #sidechat-close').isVisible(),true,'B: o lateral reabre do estado gravado');
 await page.locator('.sidechat-head #sidechat-close').click();
 await page.waitForFunction(()=>document.querySelector('#sidechat-toggle')?.getAttribute('aria-pressed')==='false',{timeout:10000});
 await settle(page);
 await assertLeitores(page,'B fechar o lateral herdado',1);
 assert.equal(await page.locator('#support-restore').isVisible(),true,'B: a faixa volta, sem insistência herdada de A');
 assert.deepEqual(errors,[]);
 console.log('PASS: fechar o lateral noutra matéria não herda a insistência (#613)');
});

await withArtifacts('leitor-estreito-preset-medida',async ctx=>{
 /* #623 comentário (b): a medição da grade no gesto não pode virar
    insistência se estreitar depois (revisão #714). Aqui a medida é
    adulterada só durante o `applyLayout` (grade "larga" falsa): gesto
    largo, e a real, estreita, volta logo depois recolhendo. */
 const runtime=ctx.runtime=newRuntime('leitor-estreito-preset');
 const course=seedCourse(runtime,'Test');
 fs.writeFileSync(path.join(course,'Limites.pdf'),CORPO);
 fs.writeFileSync(path.join(course,'Formulario.pdf'),CORPO);
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Teste',path:course}],desk:{pinnedExtensions:false}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:25000});
 await freezeMotion(page);
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await assertLeitores(page,'900px antes do preset',1);
 await page.evaluate(async()=>{
  const grid=document.querySelector('#pdf-grid');
  const original=grid.getBoundingClientRect.bind(grid);
  grid.getBoundingClientRect=()=>({...original(),width:1400});
  try{
   const presets=await import('./src/layout-presets.mjs');
   presets.applyLayout({chatWidth:390,calcHeight:220,pdfSplit:0.5,chatCollapsed:false,calculatorCollapsed:false,referenceVisible:true,minimized:[false,false]});
  }finally{grid.getBoundingClientRect=original;}
 });
 /* A grade real volta a estreita: o reapply decide com a medida certa.
    Revisão #714: gesto julgado pela medida do instante — larga (a falsa
    de cima) não pede dois leitores na estreita, então recolhe. */
 await page.evaluate(async()=>{const mod=await import('./src/support.mjs');mod.apply();});
 await settle(page);
 assert.equal((await leitoresVisiveis(page)).length,1,'medida do instante larga: ao assentar estreita, um leitor fica');
 /* Revisão #714 item 1: gesto com a grade larga (1400) e estreitar logo
    depois não vira insistência — um leitor legível, não dois espremidos. */
 await resizeWindow(ctx.app,page,1400,650,{content:true});
 await assertLeitores(page,'1400px gesto largo',2);
 await page.evaluate(async()=>{const mod=await import('./src/support.mjs');mod.mostrarFormulario();});
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await settle(page);
 await assertLeitores(page,'900px estreitou depois do gesto largo',1);
 assert.deepEqual(errors,[]);
 console.log('PASS: gesto largo não vira insistência na estreita (#623 revisão)');
});

console.log('shots em',SHOT_DIR);
