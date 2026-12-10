/* Primeira abertura de um usuário novo num computador limpo, provada no CI
   nos três sistemas (workflow `primeira-abertura.yml`, matriz macOS/Windows/
   Linux × dois casos). Fica no BY_NAME do `suite-files.mjs` (como a fumaça):
   a suíte cheia não a roda; só entra com o filtro pelo nome, porque o caso
   "com OpenCode" baixa o binário real fixado (~100 MB).

   O estado inicial é o de uma máquina sem nada da Summa: runtime temporário
   sem vault, sem sessões e sem matéria; HOME temporário sem cofre do
   Obsidian; nenhum OpenCode da Mesa no runtime. O harness semeia um
   `config.json` mínimo só com `runtimePath` temporário e `courses: []`
   (o mesmo encanamento do `first-run-ui`): é o papel do
   `LEARNING_DESK_RUNTIME` noutros testes, sem nenhum caminho ou escolha da
   pessoa — sob automação, o boot sem arquivo nenhum é recusado pela trava
   do cofre real (#571) quando não há `LEARNING_VAULT`, e com ele a pasta
   das notas sugerida deixaria de ser a natural de uma máquina limpa.
   O que muda por caso é só o motor:
   - `sem-opencode`: nenhum binário (`LEARNING_DESK_OPENCODE=''`, nenhum
     caminho no config semeado); o passo do tutor tem de oferecer instalar,
     e o clique instala a cópia verificada da Mesa no runtime temporário.
   - `com-opencode`: o binário REAL fixado (`PRIMEIRA_ABERTURA_OPENCODE_BIN`,
     baixado por `scripts/opencode-fumaca-binario.mts` no CI) com HOME/XDG
     vazios — instalado, mas sem conta nem chave em lugar nenhum.

   Para cada caso o teste mede o tempo até a primeira tela usável, anda o
   assistente inteiro (Boas-vindas → Pular → Nome → PDFs → Tutor → Abas →
   Pronto → Voltar), tira capturas em 1440×900 (claro/escuro) para a pasta
   de `PRIMEIRA_ABERTURA_SHOTS` e grava um resumo JSON ao lado: tempos,
   textos visíveis de cada passo, botões e erros. Beco sem saída é asserção:
   botão que não avança, erro cru no `desk.log`, texto em inglês na tela PT
   ou caminho de outro sistema no comando de login reprovam o job.

   `LEARNING_DESK_RUNTIME` aponta para o temporário (nunca o `.runtime` do
   clone nem a pasta real): com ele, o `config.json` do cenário mora no
   temporário e a cópia do OpenCode instalada pelo clique vai para lá. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK,deskEnv,newRuntime,tinyPdf,withArtifacts,setTheme,freezeMotion,resizeWindow,writeUserDataEntry,UNTHROTTLED_SWITCHES} from './helpers.mjs';

const OS_TAG={darwin:'macos',win32:'windows',linux:'linux'}[process.platform]||process.platform;
const CASO=process.env.PRIMEIRA_ABERTURA_CASO||'sem-opencode';
assert.ok(['sem-opencode','com-opencode'].includes(CASO),`caso recebido "${CASO}"; esperado sem-opencode ou com-opencode`);
const BINARIO_REAL=process.env.PRIMEIRA_ABERTURA_OPENCODE_BIN||'';
if(CASO==='com-opencode'){
 assert.ok(BINARIO_REAL&&fs.existsSync(BINARIO_REAL),`binário real recebido "${BINARIO_REAL||'(vazio)'}"; esperado o caminho do @opencode/cli fixado baixado no CI`);
}
const SHOTS_DIR=process.env.PRIMEIRA_ABERTURA_SHOTS||path.join(DESK,'tests','artifacts',`primeira-abertura-limpa-${OS_TAG}-${CASO}`);
fs.mkdirSync(SHOTS_DIR,{recursive:true});
/* Linhas `level:"error"` toleradas no desk.log, com o motivo (padrão da
   fumaça): vazio até o CI mostrar uma linha benigna conhecida. */
const ERROS_ESPERADOS_NO_LOG=[];

/** Fatos visíveis do assistente num instante: passo, textos, botões e resumo. */
const setupFacts=page=>page.evaluate(()=>{
 const shown=el=>{if(!el)return false;const cs=getComputedStyle(el),r=el.getBoundingClientRect();return r.width>0&&r.height>0&&cs.display!=='none'&&cs.visibility!=='hidden'&&!el.hidden;};
 const text=sel=>{const el=document.querySelector(sel);return el&&shown(el)?el.textContent.replace(/\s+/g,' ').trim():null;};
 const btn=sel=>{const el=document.querySelector(sel);return el?{exists:true,shown:shown(el),disabled:!!el.disabled,text:el.textContent.replace(/\s+/g,' ').trim()}:{exists:false,shown:false,disabled:null,text:null};};
 const card=document.querySelector('#setup-card');
 const setup=document.querySelector('#setup');
 return {
  step:card?.dataset.step??null,
  title:text(`#setup-card [data-step="${card?.dataset.step}"] h1`),
  speech:text('#setup-speech'),
  next:btn('#setup-next'),back:btn('#setup-back'),
  pi:document.querySelector('#setup-pi')?.dataset.pi??null,
  piText:text('#setup-pi'),
  tutorTitle:text('#setup-tutor-title'),tutorText:text('#setup-tutor-text'),
  connect:btn('#setup-tutor-actions #connect'),
  install:btn('#setup-tutor-actions #install-opencode'),
  installDone:text('#setup-install-done'),
  providers:[...document.querySelectorAll('#setup-providers button')].map(b=>({text:b.textContent.replace(/\s+/g,' ').trim(),disabled:!!b.disabled,shown:shown(b)})).slice(0,12),
  providersText:text('#setup-providers'),
  loginHint:text('#setup-ready-login'),
  summaryDt:[...document.querySelectorAll('#setup-summary dt')].map(el=>el.textContent.trim()),
  summaryDd:[...document.querySelectorAll('#setup-summary dd')].map(el=>(el.querySelector('#setup-data-path')?.textContent||el.textContent).replace(/\s+/g,' ').trim()),
  dataPath:text('#setup-data-path'),
  free:btn('#setup-free'),help:btn('#first-run-help'),
  visibleText:setup&&shown(setup)?setup.innerText.replace(/\s+/g,' ').trim():'',
 };
});

/* Captura sem caminho real: pasta de dados e pasta escolhida mostram só o
   nome da última pasta durante a foto (o mesmo mascaramento do first-run). */
async function shot(page,name){
 const selector='#setup-data-path,#setup-chosen-folder,#setup-ready-login,#setup-providers code,#setup-summary dd:not(.setup-data)';
 const masked=await page.evaluate(sel=>[...document.querySelectorAll(sel)].map(el=>{const real=el.textContent;el.textContent=real.replace(/\/[^ ·]*\/([^/ ·]+)/g,'…/$1').replace(/\\[^\\ ·]*\\([^\\ ·]+)/g,'…\\$1');return real;}),selector);
 await page.screenshot({path:path.join(SHOTS_DIR,name),animations:'disabled'});
 await page.evaluate(({sel,real})=>{[...document.querySelectorAll(sel)].forEach((el,i)=>{el.textContent=real[i];});},{sel:selector,real:masked});
}

const stepOf=page=>page.locator('#setup-card').getAttribute('data-step');
const clickNext=page=>page.locator('#setup-next').click();
async function walkTo(page,step){
 for(let guard=0;guard<12;guard++){
  if(await stepOf(page)===step)return;
  await clickNext(page);
 }
 throw new Error(`não chegou ao passo "${step}"; recebido "${await stepOf(page)||'(nenhum)'}"`);
}

/** Linhas `level:"error"` do desk.log do cenário (arquivo ausente = nenhuma). */
function errosDoLog(runtime){
 const file=path.join(runtime,'desk.log');
 if(!fs.existsSync(file))return [];
 return fs.readFileSync(file,'utf8').split('\n').filter(Boolean)
  .map(line=>{try{return JSON.parse(line);}catch{return null;}})
  .filter(entry=>entry&&entry.level==='error')
  .map(entry=>`${entry.area||'?'}: ${String(entry.msg||'')}`.slice(0,300));
}

await withArtifacts(`primeira-abertura-limpa-${CASO}`,async ctx=>{
 const runtime=ctx.runtime=newRuntime(`primeira-abertura-limpa-${CASO}`);
 const home=path.join(runtime,'home');
 fs.mkdirSync(home,{recursive:true});
 /* O ponto do caso: nenhuma escolha da pessoa existe ainda — o config do
    harness só diz onde o runtime mora (temporário); vault e matérias, não. */
 const configFile=path.join(runtime,'config.json');
 fs.writeFileSync(configFile,JSON.stringify({runtimePath:runtime,courses:[]}));
 const cenario=JSON.parse(fs.readFileSync(configFile,'utf8'));
 assert.equal(cenario.vaultPath||'',"",'o cenário não tem vaultPath');
 assert.deepEqual(cenario.courses,[],'o cenário não tem matérias');
 const somaSugeridaAntes=fs.existsSync(path.join(home,'Documents','Summa'))||fs.existsSync(path.join(home,'Documentos','Summa'));
 assert.equal(somaSugeridaAntes,false,'sem pasta Summa prévia no HOME temporário');
 assert.equal(fs.existsSync(path.join(home,'Documents','Obsidian Vault')),false,'sem cofre do Obsidian prévio no HOME temporário');
 const entry=writeUserDataEntry(runtime);
 const env=deskEnv(runtime,{
  HOME:home,USERPROFILE:home,SUMMA_AGENT:'1',
  LEARNING_DESK_VISIBLE_ENGINES:'opencode',
  LEARNING_DESK_OPENCODE:CASO==='com-opencode'?BINARIO_REAL:'',
 },false);
 const resumo={os:OS_TAG,platform:process.platform,caso:CASO,passos:{},errosPagina:[],errosConsole:[],errosLog:[]};
 const startedAt=Date.now();
 /* Os mesmos interruptores do `launchDesk`: sem eles, no Linux sob Xvfb a
    janela escondida não pinta quadros e a primeira captura morre com
    "Unable to capture screenshot" (no ubuntu-24.04, sempre). */
 ctx.app=await electron.launch({args:[...UNTHROTTLED_SWITCHES,entry],cwd:DESK,env});
 const page=await ctx.app.firstWindow({timeout:30000});
 page.on('pageerror',e=>resumo.errosPagina.push(e.message));
 page.on('console',msg=>{if(msg.type()==='error')resumo.errosConsole.push(msg.text().slice(0,300));});
 await page.waitForSelector('body[data-first-run="true"]',{timeout:60000});
 await page.waitForFunction(()=>{const b=document.querySelector('#setup-next');return b&&!b.disabled&&b.getBoundingClientRect().width>0;},undefined,{timeout:30000});
 resumo.msPrimeiraTelaUsavel=Date.now()-startedAt;
 await freezeMotion(page);
 await resizeWindow(ctx.app,page,1440,900);

 /* A primeira tela: boas-vindas em tela cheia, em português, com saída. */
 let f=await setupFacts(page);
 resumo.passos.welcome=f;
 assert.equal(f.step,'welcome',`primeira tela é a das Boas-vindas; recebido "${f.step}"`);
 assert.equal(f.title,'Boas-vindas à Summa.',`título recebido "${f.title}"`);
 assert.equal(f.speech,'Vamos preparar a Summa.',`fala recebida "${f.speech}"`);
 assert.equal(f.next.text,'Começar',`botão recebido "${f.next.text}"`);
 assert.equal(f.next.disabled,false,'Começar já vem liberado');
 assert.equal(f.free.shown,true,'"Estudar sem matéria" é a saída da primeira tela');
 assert.equal(f.free.text,'Estudar sem matéria');
 for(const en of ['Welcome','Get started','Skip the tour','Install OpenCode']){
  assert.ok(!f.visibleText.includes(en),`texto em inglês na primeira tela PT: "${en}"`);
 }
 await shot(page,`${OS_TAG}-${CASO}-welcome-claro.png`);
 await setTheme(page,'dark');
 await shot(page,`${OS_TAG}-${CASO}-welcome-escuro.png`);
 await setTheme(page,'light');

 /* O caminho inteiro anda: cada botão principal muda de passo. */
 await clickNext(page);
 assert.equal(await stepOf(page),'tour','Começar leva ao passeio');
 await page.locator('#setup-skip-tour').click();
 assert.equal(await stepOf(page),'name','"Pular a explicação" leva ao nome');
 await page.locator('#first-run-name').fill('Cálculo I');
 await clickNext(page);
 assert.equal(await stepOf(page),'folder','com nome, avança para os PDFs');
 const pdfs=path.join(runtime,'pdfs','Calculo');
 fs.mkdirSync(pdfs,{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Limites.pdf'),tinyPdf('Limites',2));
 await ctx.app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},[pdfs]);
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled,undefined,{timeout:15000});
 await clickNext(page);
 assert.equal(await stepOf(page),'tutor','com pasta, avança para o tutor');

 /* O passo do tutor é onde os dois casos se separam. */
 await page.waitForFunction(expected=>document.querySelector('#setup-pi')?.dataset.pi===expected,CASO==='com-opencode'?'found':'missing',{timeout:60000});
 resumo.msAtePassoTutor=Date.now()-startedAt;
 f=await setupFacts(page);
 resumo.passos.tutor=f;
 assert.equal(f.tutorTitle,'Oi. Eu sou o tutor.',`título do tutor recebido "${f.tutorTitle}"`);
 if(CASO==='sem-opencode'){
  assert.equal(f.piText,'Nenhum tutor instalado. Instale o OpenCode para começar.',`estado sem motor recebido "${f.piText}"`);
  assert.equal(f.install.exists&&f.install.shown,true,'sem OpenCode, o passo oferece instalar');
  assert.equal(f.install.text,'Instalar o OpenCode',`botão recebido "${f.install.text}"`);
  assert.equal(f.install.disabled,false,'Instalar vem liberado');
  assert.equal(f.connect.exists,false,'sem motor não há "Chamar o tutor" fantasma');
  assert.equal(f.next.text,'Pular por agora',`sem tutor, o pé recebe "${f.next.text}"`);
 }else{
  assert.match(f.piText||'',/^Encontrado: OpenCode/,`estado com motor recebido "${f.piText}"`);
  assert.equal(f.connect.exists&&f.connect.shown,true,'com OpenCode, o passo oferece chamar o tutor');
  assert.equal(f.connect.text,'Chamar o tutor',`botão recebido "${f.connect.text}"`);
  assert.equal(f.connect.disabled,false,'Chamar o tutor vem liberado');
  assert.equal(f.install.exists,false,'com o OpenCode do sistema, nada de instalar por cima');
 }
 await shot(page,`${OS_TAG}-${CASO}-tutor-claro.png`);

 if(CASO==='com-opencode'){
  /* Sem conta, ainda desligado: a lista de contas/provedores tem de sair do
     "Conferindo…" para ações reais (Entrar, chave de API, copiar comando) —
     é a saída que o passo documenta antes de chamar o tutor. */
  await page.waitForFunction(()=>document.querySelectorAll('#setup-providers [data-action]').length>0,undefined,{timeout:60000});
  f=await setupFacts(page);
  resumo.passos.tutorProvedores=f;
  assert.ok(f.providers.some(p=>p.shown&&!p.disabled),`sem conta, o passo lista ações de conta utilizáveis; recebido ${JSON.stringify(f.providers)}`);
  await shot(page,`${OS_TAG}-${CASO}-tutor-provedores-claro.png`);
 }

 /* Pronto antes de mexer no tutor: é onde o comando de login aparece (só
    com o OpenCode achado e ainda desligado) — caminho deste sistema, PT. */
 await walkTo(page,'ready');
 f=await setupFacts(page);
 resumo.passos.ready=f;
 assert.deepEqual(f.summaryDt,['Matéria','PDFs','Notas','Tutor','Idioma'],`resumo recebido ${JSON.stringify(f.summaryDt)}`);
 assert.match(f.summaryDd[0]||'',/Cálculo I/,`matéria do resumo recebida "${f.summaryDd[0]}"`);
 assert.ok(f.dataPath&&path.basename(f.dataPath)==='Summa',`pasta das notas sugerida recebida "${f.dataPath}"; esperado terminar em Summa`);
 assert.equal(fs.existsSync(f.dataPath),false,'sugerir a pasta das notas não a cria');
 assert.ok(!(f.summaryDd[2]||'').includes('Obsidian'),`sem cofre prévio, nada de Obsidian como opção; recebido "${f.summaryDd[2]}"`);
 if(CASO==='com-opencode'){
  assert.ok(f.loginHint&&f.loginHint.includes('auth login'),`comando de login recebido "${f.loginHint}"; esperado conter "auth login"`);
  if(process.platform==='win32'){
   assert.ok(f.loginHint.includes('opencode.exe'),`no Windows o comando recebe "opencode.exe"; recebido "${f.loginHint}"`);
   assert.ok(!f.loginHint.includes('~/.opencode'),`caminho de Unix vazou no Windows: "${f.loginHint}"`);
  }else{
   assert.ok(!f.loginHint.includes('opencode.exe'),`executável do Windows vazou no Unix: "${f.loginHint}"`);
   assert.ok(!f.loginHint.includes('\\'),`barra do Windows vazou no Unix: "${f.loginHint}"`);
  }
 }else{
  assert.equal(f.loginHint,null,`sem OpenCode não há comando de login; recebido "${f.loginHint}"`);
 }
 await shot(page,`${OS_TAG}-${CASO}-ready-claro.png`);

 /* Voltar do Pronto até o tutor: o caminho de volta também anda. */
 await page.locator('#setup-back').click();
 assert.equal(await stepOf(page),'tools','Voltar do Pronto cai nas Abas');
 await page.locator('#setup-back').click();
 assert.equal(await stepOf(page),'tutor','Voltar das Abas cai no tutor');

 if(CASO==='com-opencode'){
  /* Sem conta: chamar o tutor sobe o serve real; o estado vira "ligado" e
     a lista de provedores (contas) é o que a tela pode oferecer daí. */
  const connectingAt=Date.now();
  await page.locator('#setup-tutor-actions #connect').click();
  await page.waitForFunction(()=>document.querySelector('#setup-pi')?.dataset.pi==='connecting',undefined,{timeout:15000});
  await page.waitForFunction(()=>document.querySelector('#setup-pi')?.textContent.trim()==='Tutor ligado',undefined,{timeout:120000});
  resumo.msChamarTutorLigado=Date.now()-connectingAt;
  f=await setupFacts(page);
  resumo.passos.tutorLigado=f;
  assert.equal(f.pi,'found','ligado: o ponto do estado volta a encontrado');
  assert.ok(Array.isArray(f.providers),'provedores registrados no resumo (com ou sem conta)');
  await shot(page,`${OS_TAG}-${CASO}-tutor-ligado-claro.png`);
 }else{
  /* Sem OpenCode: o clique instala a cópia fixada da Mesa no runtime
     temporário (download + integridade), e o passo passa a oferecer o
     tutor — nenhum beco entre "instalar" e "chamar". */
  const installAt=Date.now();
  await page.locator('#setup-tutor-actions #install-opencode').click();
  await page.waitForSelector('#setup-install',{timeout:15000});
  await page.waitForFunction(()=>/instalado/.test(document.querySelector('#setup-install-done')?.textContent||''),undefined,{timeout:300000});
  resumo.msInstalarOpenCode=Date.now()-installAt;
  await page.waitForSelector('#setup-tutor-actions #connect',{timeout:30000});
  f=await setupFacts(page);
  resumo.passos.tutorInstalado=f;
  assert.equal(f.connect.shown,true,'depois de instalar, "Chamar o tutor" aparece');
  assert.equal(f.connect.disabled,false,'depois de instalar, "Chamar o tutor" vem liberado');
  await shot(page,`${OS_TAG}-${CASO}-tutor-instalado-claro.png`);
 }

 /* Erros crus: página limpa e desk.log sem level error fora da tolerância. */
 resumo.errosLog=errosDoLog(runtime).filter(line=>!ERROS_ESPERADOS_NO_LOG.some(re=>re.test(line)));
 assert.deepEqual(resumo.errosPagina,[],`erros de página recebidos: ${resumo.errosPagina.join(' | ')}`);
 assert.deepEqual(resumo.errosLog,[],`erros no desk.log recebidos: ${resumo.errosLog.join(' | ')}`);
 resumo.msTotal=Date.now()-startedAt;
 /* O resumo vai como artefato do ensaio (captura de PR mora no branch
    órfão evidencias, #901): nada de caminho da máquina nele.
    A troca é sobre os valores, não sobre o JSON já escapado — no Windows a
    barra escapada (`\\`) não casa com o caminho cru e o resumo vazava o
    caminho do runner. */
 const semCaminhos=value=>{
  if(typeof value==='string')return value.replaceAll(runtime,'<runtime-temporario>').replaceAll(BINARIO_REAL||'\0','<binario-opencode-fixado>');
  if(Array.isArray(value))return value.map(semCaminhos);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,semCaminhos(v)]));
  return value;
 };
 fs.writeFileSync(path.join(SHOTS_DIR,`${OS_TAG}-${CASO}.json`),`${JSON.stringify(semCaminhos(resumo),null,2)}\n`);
});
console.log('primeira-abertura-limpa-ui: ok');

