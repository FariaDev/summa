import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK,deskEnv,newRuntime,tinyPdf,withArtifacts,screenshotDirectory,freezeMotion,toastWait,statusOnline,resizeWindow,writeUserDataEntry,captureFixtureEnv,sendEnabled} from './helpers.mjs';
import {settle} from './layout-measure.mjs';
import {pdfRenderIdle} from './waits.mjs';

/* Primeira instalação de ponta a ponta, como um aluno novo: runtime e HOME
   vazios, sem `config.json` de verdade, motor pelo fake nomeado
   (`fake-opencode.mjs`, via `deskEnv`) e captura pelo fixture nomeado
   (`captureFixtureEnv`). O caminho feliz inteiro numa corrida só: boas-vindas
   → nome → carpeta de PDFs → tutor ligado no passo → abas → pronto (pasta das
   notas sugerida aceita, com o cofre do Obsidian só como opção) → matéria
   criada com o PDF desenhado → primeira pergunta ao tutor → Conferir com
   anexo. O `first-run-ui` cobre cada passo isolado (e injeta fatos do tutor
   por `evaluate`); aqui a detecção, a conexão, o envio e a captura são os de
   verdade, sem atalho de página. Nenhuma espera fixa: toda passagem de estado
   espera a condição na tela.
   As capturas são só material sintético, com os caminhos mascarados. */

const SHOT_DIR=screenshotDirectory('primeira-instalacao');
const WIDE=[1440,900];
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const stubPicker=(app,paths)=>app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},paths);
const clickNext=page=>page.locator('#setup-next').click();

/** Anda com "Próximo"/"Continuar" até o passo pedido (o passeio vai quadro a quadro). */
async function walkTo(page,step){
 for(let guard=0;guard<12;guard++){
  if(await page.locator('#setup-card').getAttribute('data-step')===step)return;
  await clickNext(page);
 }
 throw new Error(`não chegou ao passo "${step}"`);
}

/** Captura assentada, com os caminhos reais mascarados (só o nome da última pasta). */
async function shot(page,name){
 await settle(page);
 /* O `dd` das notas tem botões: mascarar só o caminho dele (#setup-data-path),
    senão o textContent do dd apagaria os botões da captura. */
 const selector='#setup-data-path,#setup-chosen-folder,#setup-summary dd:not(.setup-data)';
 const masked=await page.evaluate(sel=>[...document.querySelectorAll(sel)].map(el=>{const real=el.textContent;el.textContent=real.replace(/\/[^ ·]*\/([^/ ·]+)/g,'…/$1');return real;}),selector);
 await page.screenshot({path:path.join(SHOT_DIR,name)});
 await page.evaluate(({sel,real})=>{[...document.querySelectorAll(sel)].forEach((el,i)=>{el.textContent=real[i];});},{sel:selector,real:masked});
}

const facts=page=>page.evaluate(()=>{
 const shown=el=>{if(!el)return false;const cs=getComputedStyle(el),r=el.getBoundingClientRect();return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none';};
 const text=sel=>{const el=document.querySelector(sel);return el&&shown(el)?el.textContent.replace(/\s+/g,' ').trim():null;};
 return {
  firstRun:document.body.dataset.firstRun??null,
  step:document.querySelector('#setup-card')?.dataset.step??null,
  nextText:document.querySelector('#setup-next')?.textContent.trim()??null,
  focusId:document.activeElement?.id||'',
  pi:document.querySelector('#setup-pi')?.dataset.pi??null,
  tutorStatus:text('#setup-pi'),
  connect:text('#setup-tutor-actions #connect'),
  tutorTitle:text('#setup-card [data-step="tutor"] h1'),
  chosen:text('#setup-chosen-folder'),
  files:text('#setup-chosen-files'),
  summary:[...document.querySelectorAll('#setup-summary dd')].map(dd=>(dd.querySelector('#setup-data-path')?.textContent||dd.textContent).trim()),
  dataPath:text('#setup-data-path'),
  obsidianShown:shown(document.querySelector('#first-run-data-obsidian')),
  obsidianText:text('#first-run-data-obsidian'),
  promptDisabled:document.querySelector('#composer-field')?.disabled??null,
 };
});

await withArtifacts('primeira-instalacao',async ctx=>{
 const runtime=ctx.runtime=newRuntime('primeira-instalacao');
 const home=path.join(runtime,'home');
 fs.mkdirSync(home,{recursive:true});
 /* Cofre do Obsidian falso no HOME vazio: tem de aparecer como opção no
    Pronto, nunca como padrão. */
 const obsidianVault=path.join(home,'Documents','Obsidian Vault');
 fs.mkdirSync(path.join(obsidianVault,'Courses','Cálculo'),{recursive:true});
 const dataDefault=path.join(home,'Documents','Summa');
 /* PDFs sintéticos da matéria nova (subpasta conta, como na biblioteca). */
 const pdfs=path.join(runtime,'pdfs','Calculo');
 fs.mkdirSync(path.join(pdfs,'Unidade 1'),{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Limites.pdf'),tinyPdf('Limites',3));
 fs.writeFileSync(path.join(pdfs,'Unidade 1','Derivadas.pdf'),tinyPdf('Derivadas',2));
 const hashes=new Map(['Limites.pdf',path.join('Unidade 1','Derivadas.pdf')].map(rel=>{
  const file=path.join(pdfs,rel);return [file,sha(file)];
 }));
 /* Instalação vazia: `config.json` só com o runtime e nenhuma matéria. O
    `entry.cjs` põe userData no runtime e apaga o override de runtime: é a
    persistência do uso real, sem tocar no config do usuário. */
 const entry=writeUserDataEntry(runtime);
 const configFile=path.join(runtime,'config.json');
 fs.writeFileSync(configFile,JSON.stringify({runtimePath:runtime,courses:[]}));
 const readConfig=()=>JSON.parse(fs.readFileSync(configFile,'utf8'));
 const env=deskEnv(runtime,{HOME:home,USERPROFILE:home,...captureFixtureEnv(runtime)});
 delete env.LEARNING_DESK_RUNTIME;
 ctx.app=await electron.launch({args:[entry],cwd:DESK,env});
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));

 /* 1. Primeira abertura: tela cheia de passos, Mesa inert atrás. */
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 await freezeMotion(page);
 await resizeWindow(ctx.app,page,...WIDE);
 let f=await facts(page);
 assert.equal(f.step,'welcome','a primeira abertura começa nas Boas-vindas');
 assert.equal(f.nextText,'Começar');
 assert.equal(fs.existsSync(dataDefault),false,'sugerir a pasta das notas não a cria');
 await shot(page,'01-boas-vindas.png');

 /* 2. Pular o passeio vai direto ao nome, com o foco no campo. */
 await clickNext(page);
 await page.waitForFunction(()=>document.querySelector('#setup-card')?.dataset.step==='tour');
 await page.locator('#setup-skip-tour').click();
 await page.waitForFunction(()=>document.querySelector('#setup-card')?.dataset.step==='name');
 f=await facts(page);
 assert.equal(f.focusId,'first-run-name','o campo do nome recebe o foco');
 await page.locator('#first-run-name').fill('Cálculo I');
 await shot(page,'02-nome.png');

 /* 3. Pasta de PDFs pelo seletor: subpasta conta e o Continuar libera. */
 await walkTo(page,'folder');
 await stubPicker(ctx.app,[pdfs]);
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 f=await facts(page);
 assert.equal(f.chosen,'Pasta escolhida: '+pdfs);
 assert.equal(f.files,'2 PDFs encontrados · Derivadas.pdf · Limites.pdf','os dois PDFs, com a subpasta, em ordem');
 assert.equal(f.firstRun,'true','escolher a pasta ainda não cria a matéria');
 assert.equal(readConfig().courses.length,0,'nenhuma matéria gravada no caminho');
 await shot(page,'03-pdfs.png');

 /* 4. Tutor: o fake é detectado de verdade e "Chamar o tutor" liga no passo. */
 await clickNext(page);
 await page.waitForSelector('#setup-pi[data-pi="found"]',{timeout:30000});
 f=await facts(page);
 assert.match(f.tutorStatus??'',/^Encontrado:.*OpenCode/,'a detecção real acha o motor falso (a máquina pode ter outro motor ao lado)');
 assert.equal(f.connect,'Chamar o tutor');
 await shot(page,'04-tutor.png');
 await page.locator('#setup-tutor-actions #connect').click();
 await page.waitForFunction(()=>document.querySelector('#setup-next')?.textContent.trim()==='Continuar',undefined,{timeout:30000});
 f=await facts(page);
 assert.match(f.tutorTitle??'',/O tutor está ligado/,'o passo diz que o tutor ligou');
 assert.equal(f.firstRun,'true','ligar o tutor não cria matéria');
 await shot(page,'05-tutor-ligado.png');

 /* 5. Abas marcadas por padrão; o Pronto sugere a pasta das notas e só
    oferece o cofre do Obsidian como opção, sem trocar o padrão. */
 await clickNext(page);
 await page.waitForFunction(()=>document.querySelector('#setup-card')?.dataset.step==='tools');
 assert.deepEqual(
  await page.locator('#setup-tools [data-tool]').evaluateAll(es=>es.map(e=>[e.dataset.tool,e.getAttribute('aria-checked')])),
  [['notebookTab','true'],['geogebraTab','true'],['booksTab','true'],['freeTab','true']],
  'as quatro abas vêm marcadas');
 await walkTo(page,'ready');
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#setup-scene .layer.brand')).opacity==='1',undefined,{timeout:10000}).catch(()=>{});
 f=await facts(page);
 assert.equal(f.step,'ready');
 assert.equal(f.nextText,'Criar a matéria');
 assert.equal(f.summary[0],'Cálculo I','o resumo traz a matéria');
 assert.equal(f.summary[1],`${pdfs} · 2 PDFs`,'o resumo traz a pasta e o total de PDFs');
 assert.equal(f.summary[2],dataDefault,'a pasta das notas sugerida é a padrão');
 assert.equal(f.summary[3],'Ligado','o resumo traz o tutor ligado');
 assert.equal(f.dataPath,dataDefault);
 assert.equal(f.obsidianShown,true,'com cofre no HOME, a opção do Obsidian aparece');
 assert.equal(f.obsidianText,'Usar o cofre do Obsidian');
 assert.equal(fs.existsSync(dataDefault),false,'a pasta sugerida segue sem existir antes de criar');
 await shot(page,'06-pronto.png');

 /* 6. Criar a matéria: config gravada, pasta das notas criada, PDFs intactos
    e o primeiro PDF desenhado no leitor. */
 await clickNext(page);
 await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout:30000});
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});
 await statusOnline(page,{timeout:30000});
 await pdfRenderIdle(page);
 const cfg=readConfig();
 assert.deepEqual(cfg.courses.map(c=>({id:c.id,name:c.name,path:c.path})),[{id:'Cálculo I',name:'Cálculo I',path:pdfs}]);
 assert.equal(cfg.vaultPath,dataDefault,'a pasta das notas aceita vai para o config.json');
 assert.equal(fs.statSync(dataDefault).isDirectory(),true,'a pasta das notas nasce ao criar a matéria');
 for(const [file,hash] of hashes)assert.equal(sha(file),hash,`${path.basename(file)} intacto`);
 f=await facts(page);
 assert.equal(f.promptDisabled,false,'a caixa de mensagem está liberada na matéria nova');
 await shot(page,'07-mesa-pdf.png');

 /* 7. Primeira pergunta ao tutor: o fake responde e o envio libera de novo. */
 await page.locator('#prompt').fill('O que é o limite de uma função?');
 await page.locator('#send').click();
 await page.waitForFunction(()=>[...document.querySelectorAll('.message.assistant .body')].some(el=>el.textContent.includes('Resposta do OpenCode falso')),undefined,{timeout:30000});
 await sendEnabled(page,{timeout:30000});
 await statusOnline(page,{timeout:15000});
 await shot(page,'08-primeira-resposta.png');

 /* 8. Conferir: a janela do programa de escrita (fixture) vira anexo. */
 const clickCheck=async()=>{
  if(await page.locator('#check').evaluate(el=>!el.closest('#attach-pop')))await page.locator('#check').click();
  else{await page.locator('#attach').click();await page.locator('#check').click();}
 };
 await clickCheck();
 await page.waitForSelector('#attachments .attachment');
 assert.deepEqual(
  await page.locator('#attachments .attachment').evaluateAll(els=>els.map(el=>el.querySelector('img')?.alt||el.textContent.trim())),
  ['Anexo: xournal.png'],'a captura vira o anexo de sempre');
 await toastWait(page,'Captura do Xournal++ anexada');
 await shot(page,'09-conferir-anexado.png');

 assert.deepEqual(errors,[],'sem erro de página no caminho feliz');
});
console.log('primeira-instalacao-ui OK');
