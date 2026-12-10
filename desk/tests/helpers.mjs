import {_electron as electron} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {deflateSync} from 'node:zlib';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {testEnv} from './electron-env.mjs';
import {fakeEngineLauncher} from './fake-executable.mjs';
import {primeHiddenFrames} from './frame-prime.mjs';
import {closeApp,processStartTime,runAppClose} from './proc-tree.mjs';
import {appendTimingRow} from './suite-tempos.mjs';
import {removeDirBounded,trackTempDir} from './temp-dir.mjs';

export {fakeEngineLauncher};

// Boot compartilhado dos smokes de UI (ui-smoke/subjects-ui) + artefatos de falha.
const here=path.dirname(fileURLToPath(import.meta.url));
export const DESK=path.resolve(here,'..');
/** Motor dos testes de janela: o OpenCode falso faz o papel do `serve` (#57).
 *  O fake do Pi saiu com o motor; `pi-*.jsonl` antigos continuam legíveis. */
export const FAKE_OPENCODE=path.join(DESK,'tests','fake-opencode.mjs');
/* O fake do Pi fica só para o trap do chat lateral (`sidechat-claude-ipc-smoke`),
   que prova "nenhum processo Pi nasce numa conversa Claude" delegando a ele;
   o motor Pi saiu e nenhum outro teste aponta para este arquivo. */
export const FAKE_PI=path.join(DESK,'tests','fake-pi.mjs');
/** Texto de um fake para um teste que grava uma variante dele noutra pasta.
 *  Os imports relativos viram URL absoluta: a cópia não leva os vizinhos e
 *  morria com código 1 ao subir.
 *  @param {string} [file] caminho do fake; o padrão é o fake do OpenCode
 *  @returns {string} ex.: `fs.writeFileSync(demo,fakeSource().replace(marker,branch))` */
export function fakeSource(file=FAKE_OPENCODE){
 return fs.readFileSync(file,'utf8').replace(/from '\.\/([\w.-]+\.mjs)'/g,(_,dep)=>`from ${JSON.stringify(pathToFileURL(path.join(path.dirname(file),dep)).href)}`);
}
export const PLOT_PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const CRC_TABLE=(()=>{const table=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;table[n]=c;}return table;})();
/** CRC-32 (IEEE) dos bytes, como o PNG pede no fim de cada pedaço. @param {Buffer} bytes */
function crc32(bytes){
  let crc=0xffffffff;
  for(const byte of bytes)crc=CRC_TABLE[(crc^byte)&0xff]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}

/** Um pedaço do PNG: tamanho + tipo + dados + CRC. @param {string} type @param {Buffer} data */
function pngChunk(type, data){
  const head=Buffer.alloc(8);
  head.writeUInt32BE(data.length,0);
  head.write(type,4,'latin1');
  const crc=Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type,'latin1'),data])),0);
  return Buffer.concat([head,data,crc]);
}

/**
 * Figura sintética visível (auditoria de UI/UX, rodada 2, D10): o fixture
 * antigo era um PNG 1×1 transparente e a resposta com figura saía vazia na
 * captura. Gera 640×360 com papel, grade, eixos e uma seno, sem material
 * de curso — só para a captura de auditoria ver a imagem.
 * @param {number} [width]
 * @param {number} [height]
 * @returns {string} o PNG em base64
 * @example const url='data:image/png;base64,'+syntheticFigurePng();
 */
export function syntheticFigurePng(width=640, height=360){
  const stride=width*3+1;
  const raw=Buffer.alloc(stride*height);
  const ink=(x,y,r,g,b)=>{
    if(x<0||y<0||x>=width||y>=height)return;
    const at=y*stride+1+x*3;
    raw[at]=r;raw[at+1]=g;raw[at+2]=b;
  };
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)ink(x,y,255,255,255);
  for(let gx=0;gx<width;gx+=40)for(let y=0;y<height;y++)ink(gx,y,229,229,229);
  for(let gy=0;gy<height;gy+=40)for(let x=0;x<width;x++)ink(x,gy,229,229,229);
  const axisY=Math.round(height/2),axisX=40;
  for(let x=0;x<width;x++){ink(x,axisY,51,51,51);ink(x,axisY+1,51,51,51);}
  for(let y=0;y<height;y++){ink(axisX,y,51,51,51);ink(axisX+1,y,51,51,51);}
  for(let x=0;x<width;x++){
    const y=Math.round(axisY-Math.sin((x-axisX)/width*Math.PI*4)*(height/2-30));
    for(let d=-1;d<=1;d++)for(let e=-1;e<=1;e++)ink(x+d,y+e,36,86,200);
  }
  ink(width-60,axisY-70,200,30,30);ink(width-59,axisY-70,200,30,30);
  ink(width-60,axisY-69,200,30,30);ink(width-59,axisY-69,200,30,30);
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(width,0);
  ihdr.writeUInt32BE(height,4);
  ihdr[8]=8;ihdr[9]=2;
  const png=Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    pngChunk('IHDR',ihdr),
    pngChunk('IDAT',deflateSync(raw)),
    pngChunk('IEND',Buffer.alloc(0)),
  ]);
  return png.toString('base64');
}
const ARTIFACTS=path.join(DESK,'tests','artifacts');

/* Pastas de evidência (`artifactDir`, `screenshotDirectory` em `tests/artifacts`)
   somem quando o processo termina com 0 e ficam numa falha, para investigação
   (e `MESA_KEEP_RUNTIME=1` as mantém mesmo no sucesso). O runtime de dados do
   teste (`newRuntime`) NÃO entra aqui: vai para o sweep garantido do
   `temp-dir.mjs` (exit + SIGINT/SIGTERM), que era o que enchia os worktrees de
   `.test-runtime-*` — o caminho feliz limpava, mas falha e morte por sinal não
   (2026-11-05). */
const createdRuntimes=new Set();
process.once('exit',code=>{
 if(code!==0||process.env.MESA_KEEP_RUNTIME==='1')return;
 for(const dir of createdRuntimes){try{removeDirBounded(dir,{deadlineMs:2000});}catch{/* teto do #821: faxina não segura o exit */}}
});

/* Pasta de evidência com nome fixo: some quando o processo termina com 0
   (sucesso), fica quando falha ou com MESA_KEEP_RUNTIME=1. */
export function artifactDir(name){
 const dir=path.join(ARTIFACTS,name);
 fs.mkdirSync(dir,{recursive:true});
 createdRuntimes.add(dir);
 return dir;
}

/**
 * Espera o iframe de uma atividade e a página pintarem o layout atual (dois
 * quadros de animação em cada um), antes de clicar dentro do iframe.
 * #295: no macOS sob carga, logo depois de abrir em tela cheia o compositor
 * ainda testava o clique contra o iframe de antes; o clique em Rodar caía no
 * <iframe> da página e o quadro não andava.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Frame} frame
 * @returns {Promise<void>}
 * @example await settleActivityFrame(page, frame);
 */
export async function settleActivityFrame(page,frame){
 const twoFrames=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
 await frame.evaluate(twoFrames);
 await page.evaluate(twoFrames);
}

/* Captura só quando alguém pediu (MESA_REVIEW_SHOTS): é material de revisão
   visual, nunca asserção, e custa tempo em cada tela. */
export async function reviewShot(target,dir,name){
 if(!process.env.MESA_REVIEW_SHOTS)return;
 await target.screenshot({animations:'disabled',path:path.join(dir,name)});
}

export function screenshotDirectory(tag){
 const requested=process.env.MESA_REVIEW_SHOTS;
 const root=requested&&requested!=='1'?path.resolve(requested):requested?path.join(DESK,'.runtime','review-shots',new Date().toISOString().slice(0,10)):ARTIFACTS;
 fs.mkdirSync(root,{recursive:true});
 const dir=fs.mkdtempSync(path.join(root,tag+'-'));
 if(root===ARTIFACTS)createdRuntimes.add(dir);
 return dir;
}

export function tinyPdf(text,repeat=1,fontSizes=[]){
 /* Parêntese e barra sem escape quebram a string do PDF (#70: a fórmula do pdf-quote-ui). */
 const lines=(Array.isArray(text)?text:[text]).map(line=>String(line).replace(/[\\()]/g,'\\$&'));
 const contents=Array.from({length:repeat},(_,i)=>`BT /F1 ${fontSizes[i]??16} Tf 72 ${720-i*30} Td (${lines[i%lines.length]}) Tj ET`).join('\n');
 const objects=['<</Type/Catalog/Pages 2 0 R>>','<</Type/Pages/Kids[3 0 R]/Count 1>>','<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>','<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',`<</Length ${contents.length}>>\nstream\n${contents}\nendstream`];
 let out='%PDF-1.4\n';const offsets=[];
 objects.forEach((obj,i)=>{offsets.push(out.length);out+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
 const startxref=out.length;
 out+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(off=>`${String(off).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<</Size ${objects.length+1}/Root 1 0 R>>\nstartxref\n${startxref}\n%%EOF\n`;
 return Buffer.from(out,'latin1');
}

/** PDF mínimo com `count` páginas de uma linha cada ("pagina 1", "pagina 2"…).
 *  Serve para o teste listar todas as páginas de um documento de verdade —
 *  `tinyPdf(text, repeat)` repete linhas na MESMA página.
 *  @example fs.writeFileSync(path.join(course,'Lista.pdf'),tinyPdfPages(3)); */
export function tinyPdfPages(count,label='pagina'){
 return sizedPdfPages(Array.from({length:count},(_,i)=>({text:`${label} ${i+1}`})));
}
// PDF com páginas de tamanhos e alturas de texto próprios: `{text, width=612,
// height=792, y=720}` por página (y conta do pé da página, como no PDF).
export function sizedPdfPages(pages){
 const count=pages.length;
 const objects=['<</Type/Catalog/Pages 2 0 R>>',`<</Type/Pages/Kids[${Array.from({length:count},(_,i)=>`${4+i} 0 R`).join(' ')}]/Count ${count}>>`,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
 for(let i=0;i<count;i++)objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pages[i].width??612} ${pages[i].height??792}]/Resources<</Font<</F1 3 0 R>>>>/Contents ${4+count+i} 0 R>>`);
 for(const {text,y=720} of pages){
  const contents=`BT /F1 16 Tf 72 ${y} Td (${text}) Tj ET`;
  objects.push(`<</Length ${contents.length}>>\nstream\n${contents}\nendstream`);
 }
 let out='%PDF-1.4\n';const offsets=[];
 objects.forEach((object,index)=>{offsets.push(out.length);out+=`${index+1} 0 obj\n${object}\nendobj\n`;});
 const startxref=out.length;
 out+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<</Size ${objects.length+1}/Root 1 0 R>>\nstartxref\n${startxref}\n%%EOF\n`;
 return Buffer.from(out,'latin1');
}

export function newRuntime(tag='run'){
  const runtime=trackTempDir(path.resolve(DESK,'.test-runtime-'+Date.now()+'-'+tag));
  fs.mkdirSync(path.join(runtime,'learning','Courses'),{recursive:true});
  return runtime;
}
export function seedCourse(runtime,id){
 const dir=path.join(runtime,'learning','Courses',id);
 fs.mkdirSync(dir,{recursive:true});
 return dir;
}
export function seedPlot(runtime,course){
 const file=path.join(runtime,'learning','Courses',course,'plot.png');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,Buffer.from(PLOT_PNG,'base64'));
 return file;
}
export function seedSession(runtime,records){
 const file=path.join(runtime,'pi-'+Date.now()+'.jsonl');
 fs.writeFileSync(file,records.map(record=>JSON.stringify(record)+'\n').join(''));
 return file;
}
/**
 * Cria uma conversa de motor nativo (OpenCode por padrão) com mensagens já
 * gravadas, no lugar do JSONL Pi que só abre para leitura. Devolve o caminho do
 * descritor para pôr em `desk.json`.
 * @param {string} runtime pasta de dados do teste
 * @param {Array<{role: string, content: Array<object>, timestamp?: number}>} [messages]
 * @param {{engine?: 'opencode'|'claude', courseId?: string, model?: string, effort?: string,
 *   started?: number, preview?: string, nativeEstablished?: boolean}} [options]
 * @returns {string} ex.: `/r/conversations/opencode-….json`
 * @example const session=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'oi'}]}],{courseId:'Calc'});
 */
export function seedNativeSession(runtime,messages=[],{engine='opencode',courseId='',model,effort,started,preview,nativeEstablished=false}={}){
 const conversations=createRequire(import.meta.url)('../src/agents/conversations.cjs');
 const file=conversations.createNativeConversation({runtime,courseId,engine,...(model?{model}:{}),...(effort?{effort}:{})});
 /* Aceita também o formato do JSONL Pi (`{type:'message',message}`), para a
    migração de um teste trocar só o nome do helper. */
 const list=messages.map(item=>item&&item.message?item.message:item).filter(Boolean);
 const patch={...(list.length?{messages:list}:{}),...(Number.isFinite(started)?{started}:{}),...(typeof preview==='string'?{preview}:{}),...(nativeEstablished?{nativeEstablished:true}:{})};
 if(Object.keys(patch).length)conversations.updateNativeConversation(file,patch,{runtime});
 return file;
}
export function writeDeskJson(runtime,data){fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify(data));}
export function writeConfigJson(runtime,data){fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify(data));}

/** PATH de teste com as pastas do sistema no Windows. Os testes escondem os
 *  motores do usuário trocando o PATH por um mínimo, mas o app ainda precisa de
 *  `taskkill` e `powershell` (System32) para encerrar o `serve` e provar a
 *  identidade no ledger; sem elas o `.cmd` do motor deixa o `node` neto vivo e
 *  o teste de janela não sai (#165).
 *  @param {string} pathValue PATH mínimo do teste
 *  @param {{platform?: NodeJS.Platform, systemRoot?: string}} [options]
 *  @returns {string} o mesmo PATH com System32 e WindowsPowerShell no Windows
 *  @example withWindowsTools('C:\\node;/usr/bin', {platform: 'win32', systemRoot: 'C:\\Windows'})
 */
export function withWindowsTools(pathValue,{platform=process.platform,systemRoot=process.env.SystemRoot}={}){
 if(platform!=='win32'||!systemRoot)return pathValue;
 const dirs=[path.win32.join(systemRoot,'System32'),path.win32.join(systemRoot,'System32','WindowsPowerShell','v1.0')];
 const parts=String(pathValue).split(path.win32.delimiter).filter(Boolean);
 for(const dir of dirs)if(!parts.some(part=>part.toLowerCase()===dir.toLowerCase()))parts.push(dir);
 return parts.join(path.win32.delimiter);
}

/** Entry de teste que isola userData e appData no runtime antes do main.
 *  No Windows, `app.getPath('appData')` falha antes do `ready` quando o app
 *  não vem de um `package.json` (o entry é um arquivo): sem o appData
 *  explícito, `electronUserData` cai no fallback e o `config.json` do teste
 *  nunca é lido (#165). `setPath` funciona antes do `ready`.
 *  @param {string} runtime pasta de dados do teste (já criada)
 *  @returns {string} caminho do `entry.cjs` para passar ao `electron.launch`
 *  @example const entry=writeUserDataEntry(runtime);
 */
export function writeUserDataEntry(runtime){
 const entry=path.join(runtime,'entry.cjs');
 fs.writeFileSync(entry,`const {app}=require('electron');app.setPath('appData',__dirname);app.setPath('userData',__dirname);require(${JSON.stringify(path.join(DESK,'main.cjs'))});`);
 return entry;
}

/* `HOME`/`USERPROFILE` apontam para o runtime: sem config, o app não enxerga
   o vault de verdade da pessoa (e qualquer leitura de `~` cai na pasta de
   teste). O `main.cjs` já põe o `userData` em `<runtime>/electron`.
   `opencode` é o motor padrão dos testes: o fake entra por
   `LEARNING_DESK_OPENCODE`; um teste que precisa de outro motor passa o
   próprio `LEARNING_DESK_OPENCODE` (ou `opencode:false`).
   Os XDG (config, dados, estado e cache) e os AppData do Windows também ficam
   no runtime: o `opencode serve` real leria `auth.json`, sessões e cache da
   máquina (issue #538 da fumaça, #531). As variáveis de config do OpenCode são
   apagadas depois do `extra`: um teste que precise delas as passa depois do
   `testEnv`, não pelo ambiente compartilhado. */
const ISOLATED_OPENCODE_ENV=Object.freeze(['OPENCODE_CONFIG','OPENCODE_CONFIG_CONTENT','OPENCODE_CONFIG_DIR','OPENCODE_PERMISSION','OPENCODE_CLI_CONFIG_CONTENT']);
export function deskEnv(runtime,extra={},opencode=true){
 /* `XDG_CONFIG_HOME` absoluto vale nos três sistemas e mantém o que o app
    grava em ~/.config dentro do runtime do teste. No Windows, sem ele, a pasta
    do plugin do Xournal++ cai no LOCALAPPDATA real (fora do temporário) e a
    asserção do caminho não fecha (#165). */
 const base={LEARNING_DESK_RUNTIME:runtime,HOME:runtime,USERPROFILE:runtime,
  XDG_CONFIG_HOME:path.join(runtime,'.config'),XDG_DATA_HOME:path.join(runtime,'.local','share'),
  XDG_STATE_HOME:path.join(runtime,'.local','state'),XDG_CACHE_HOME:path.join(runtime,'.cache'),
  APPDATA:path.join(runtime,'AppData','Roaming'),LOCALAPPDATA:path.join(runtime,'AppData','Local')};
 const env={...base,...extra};
 for(const name of ISOLATED_OPENCODE_ENV)delete env[name];
 if(Object.hasOwn(extra,'PATH'))env.PATH=withWindowsTools(extra.PATH);
 if(opencode&&!Object.hasOwn(extra,'LEARNING_DESK_OPENCODE'))env.LEARNING_DESK_OPENCODE=fakeEngineLauncher(FAKE_OPENCODE);
 return testEnv(env);
}
/* O botão Conferir só habilita quando a captura de janela existe: o helper
   compilado do macOS (visual-check/windows, ignorado pelo git) ou, em modo de
   teste, um fixture. Os testes que apenas EXERCITAM o botão (com `capture-ready`
   trocado por um stub) usam este fixture e não dependem do helper: devolve o env
   para o `launchDesk`. */
export function captureFixtureEnv(runtime,env={}){
 const dataUrl='data:image/png;base64,'+PLOT_PNG;
 const file=path.join(runtime,'capture-fixture.json');
 fs.writeFileSync(file,JSON.stringify({windows:[{id:'1',app:'Xournal++',title:'Lista.xopp',bounds:{X:0,Y:0,Width:1200,Height:800},dataUrl}],dataUrl}));
 return {...env,LEARNING_DESK_CAPTURE_FIXTURE:file};
}
/* O corredor (`run-suite.mjs`) liga `MESA_LAUNCH_TIMES`: cada janela aberta
   deixa uma linha com o tempo do launch e o da janela pintada (primeiro frame
   depois do `load`), que decide se reaproveitar a janela compensa (#48). */
function recordLaunchTime(app,startedAt,launchedAt){
 const file=process.env.MESA_LAUNCH_TIMES;
 if(!file)return;
 const row={file:path.basename(process.argv[1]||''),launchMs:launchedAt-startedAt};
 app.firstWindow({timeout:30000})
  .then(page=>page.waitForFunction(()=>document.readyState==='complete'&&new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))),undefined,{timeout:30000}))
  .then(()=>appendTimingRow(file,{...row,paintMs:Date.now()-startedAt,ts:new Date().toISOString()}))
  .catch(()=>{/* app fechado antes de pintar: sem linha */});
}
/* Interruptores do Chromium para o Electron de teste: o app de verdade fica
   com o comportamento padrão (#49). No Linux, o compositor da GPU para de
   entregar BeginFrames à janela escondida quando o monitor entra em DPMS off:
   o rAF cai para 1 Hz e a rolagem chega 1–3 s depois da tecla (#151). Os
   testes não precisam da GPU; o renderizador de software mantém os 60 fps
   com o monitor desligado. */
/** Espera uma promessa com prazo: estourou, rejeita com `mensagem` (valor
 *  recebido e formato esperado na própria mensagem). Quem embrulha uma subida
 *  de Electron precisa colher a promessa atrasada por fora — ela continua e o
 *  app pode aparecer depois do estouro.
 *  @param {Promise<unknown>} promise
 *  @param {{timeoutMs?: number, mensagem?: string}} [options]
 *  @returns {Promise<unknown>}
 *  @example await comPrazo(electron.launch({args:[entry]}),{timeoutMs:60000,mensagem:'a subida do Electron não terminou em 60 s'}); */
export async function comPrazo(promise,options){
 const {timeoutMs=60000,mensagem='sem resposta no prazo'}=options||{};
 let timer=null;
 const prazo=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(mensagem)),timeoutMs);});
 try{return await Promise.race([promise,prazo]);}finally{clearTimeout(timer);}
}

/** Grava o stdout/stderr do Electron (processo principal) num arquivo de cauda
 *  para o diagnóstico do corredor mostrar a última atividade do main quando o
 *  teste trava mudo (#821). Para no teto de bytes; arquivo ruim é silêncio,
 *  nunca falha do teste.
 *  @param {import('@playwright/test').ElectronApplication} app
 *  @param {string} file
 *  @param {{maxBytes?: number}} [options]
 *  @example teeElectronStdio(app, process.env.SUMMA_HARNESS_DIAG||''); */
export function teeElectronStdio(app,file,options){
 if(!app||!file||process.env.SUMMA_HARNESS_TEE==='off')return;
 const {maxBytes=1024*1024}=options||{};
 let proc;try{proc=app.process();}catch{return;}
 /* Cabeçalho com o pid do main (#821): é por ele que o corredor acha os órfãos
    do Chromium depois que o main morreu e sumiu da caminhada pela raiz. */
 if(Number.isInteger(proc?.pid))try{fs.appendFileSync(file,`electron-main pid=${proc.pid} start=${processStartTime(proc.pid)}\n`);}catch{/* diagnóstico é bônus */}
 let written=0;
 const grava=chunk=>{
  const room=maxBytes-written;
  if(room<=0)return;
  const text=Buffer.isBuffer(chunk)?chunk.toString('utf8'):String(chunk);
  const piece=text.slice(0,room);
  written+=piece.length;
  try{fs.appendFileSync(file,piece);}catch{/* diagnóstico é bônus */}
 };
 for(const stream of [proc?.stdout,proc?.stderr]){try{stream?.on?.('data',grava);}catch{/* stream sem leitor embutido */}}
 /* Código de saída do main no mesmo tee (#821 rodada 3): o caso do
    settings-controls (job 149019963049) saiu ≠0 depois do PASS sem stack em
    nenhum dos dois processos; sem esta linha o relatório não diz se o main
    saiu 1 (rejeição no encerramento) ou se o ≠0 nasceu no processo do teste. */
 try{proc?.once?.('exit',(code,signal)=>grava(`\nelectron-main exit code=${code} signal=${signal||''}\n`));}catch{/* diagnóstico é bônus */}
}

/* Retrato dos recursos vivos do processo do teste (#821, segunda rodada): na
   fatia 2/6 o `first-run-ui` travou calado com o processo sozinho (cpu parada,
   211 handles, nenhuma porta, nenhum órfão) — um handle do próprio teste
   segurando o loop depois do último PASS. De fora não dá para ver qual; de
   dentro, `getActiveResourcesInfo()` + `_getActiveHandles()` nomeiam.
   `resourceSnapshot` é a leitura; o watchdog abaixo despeja quando o teste
   cala por muito tempo (despeja aos 60 s de silêncio e a cada 60 s; aos
   `exitMs` de silêncio despeja de novo e sai com o código 86 nomeado, para o
   corredor registrar falha rápida em vez de esperar os 300 s). Os limiares
   ficam acima das esperas legítimas mais longas dos testes de janela
   (120 s) e abaixo do prazo do corredor; `SUMMA_HARNESS_WATCHDOG_EXIT_MS`
   troca o segundo sem tocar o código. */
export function resourceSnapshot(){
 const lines=[];
 try{
  const counts={};
  for(const kind of process.getActiveResourcesInfo())counts[kind]=(counts[kind]||0)+1;
  lines.push(`recursos por tipo: ${JSON.stringify(counts)}`);
 }catch(error){lines.push(`getActiveResourcesInfo falhou: ${error?.message||error}`);}
 try{
  const handles=process._getActiveHandles();
  const byKind={};
  for(const handle of handles){const kind=handle?.constructor?.name||'?';byKind[kind]=(byKind[kind]||0)+1;}
  lines.push(`handles por tipo: ${JSON.stringify(byKind)}`);
  let shown=0;
  for(const handle of handles){
   if(shown>=60)break;
   const kind=handle?.constructor?.name||'';
   if(kind==='Timeout')lines.push(`  Timeout idle=${handle._idleTimeout}ms refed=${typeof handle.hasRef==='function'?handle.hasRef():'?'}`);
   /* Local e destruído juntos (#821, PR #890): o retrato antigo dizia só o
      remoto — sem a porta local não dava para separar o socket CDP de cada
      subida, e sem `destroyed` um socket já morto parecia o culpado vivo. */
   else if(kind==='Socket')lines.push(`  Socket ${handle.localAddress||''}:${handle.localPort||''} -> ${handle.remoteAddress||''}:${handle.remotePort||''} destroyed=${handle.destroyed}`);
   else if(kind==='ChildProcess')lines.push(`  ChildProcess pid=${handle.pid} exit=${handle.exitCode} signal=${handle.signalCode} killed=${handle.killed} ${handle.spawnfile||''} ${(handle.spawnargs||[]).join(' ').slice(0,160)}`);
   else if(kind==='Server')lines.push(`  Server ${handle._connectionKey||''}`);
   else continue;
   shown++;
  }
 }catch(error){lines.push(`_getActiveHandles falhou: ${error?.message||error}`);}
 try{
  const requests=process._getActiveRequests();
  if(requests.length)lines.push(`requests pendentes: ${[...new Set(requests.map(r=>r?.constructor?.name||'?'))].join(', ')}`);
 }catch{/* _getActiveRequests é interno; sem ele o retrato segue */}
 return lines;
}

let watchdogInstalled=false;
/** Vigia de silêncio do processo do teste (#821): embrulha o console para
 *  medir o silêncio, despeja `resourceSnapshot()` aos limiares e sai com
 *  código 86 nomeado no teto. O intervalo é `unref`: ele não segura o loop —
 *  só fala enquanto outra coisa segura. Devolve `stop()` para testes.
 *  @param {{dumpMs?: number, exitMs?: number, intervalMs?: number, exit?: (code: number) => never, log?: (...args: unknown[]) => void}} [options]
 *  @example const stop=installHarnessWatchdog(); // ... stop() devolve o console
 */
export function installHarnessWatchdog(options){
 if(watchdogInstalled)return ()=>{};
 watchdogInstalled=true;
 const o=options||{};
 const dumpMs=o.dumpMs??60000,exitMs=o.exitMs??150000,intervalMs=o.intervalMs??5000;
 const sair=o.exit||((code)=>process.exit(code));
 const orig={log:console.log,info:console.info,warn:console.warn,error:console.error};
 let lastLogAt=Date.now(),lastDumpAt=0;
 const escreve=(...args)=>{(o.log||orig.log)(...args);};
 const despeja=(silence,final)=>{
  const seconds=Math.round(silence/1000);
  escreve(`[arnês] processo vivo sem saída há ${seconds}s${final?' — saindo com código 86 (ARNÊS_VIVO_SEM_SAÍDA)':''}; recursos ativos:`);
  for(const line of resourceSnapshot())escreve(`[arnês] ${line}`);
  lastDumpAt=Date.now();
 };
 for(const name of ['log','info','warn','error']){
  console[name]=(...args)=>{lastLogAt=Date.now();return orig[name](...args);};
 }
 const timer=setInterval(()=>{
  const silence=Date.now()-lastLogAt;
  if(silence>=exitMs){despeja(silence,true);sair(86);return;}
  if(silence>=dumpMs&&Date.now()-lastDumpAt>=60000)despeja(silence,false);
 },intervalMs);
 timer.unref?.();
 return ()=>{
  clearInterval(timer);
  for(const name of ['log','info','warn','error'])console[name]=orig[name];
  watchdogInstalled=false;
 };
}
/* Só sob o corredor (ele põe o env em cada arquivo): teste solto e suíte de
   unidade não ganham vigia nem console embrulhado. */
if(process.env.SUMMA_HARNESS_DIAG&&process.env.SUMMA_HARNESS_WATCHDOG!=='off')installHarnessWatchdog({exitMs:Number(process.env.SUMMA_HARNESS_WATCHDOG_EXIT_MS)||undefined});

export const UNTHROTTLED_SWITCHES=[
 '--disable-renderer-backgrounding',
 '--disable-background-timer-throttling',
 '--disable-backgrounding-occluded-windows',
 ...(process.platform==='linux'?['--disable-gpu']:[]),
];
export async function launchDesk({runtime,env={},opencode=true,execPath=''}={}){
 if(opencode)fs.chmodSync(FAKE_OPENCODE,0o755);
 const fullEnv=deskEnv(runtime,env,opencode);
 /* #571: sob automação o seed não pode cair no cofre do HOME. Quando o teste
    não escreveu um config válido nem escolheu vault, o harness aponta um vault
    vazio temporário; os testes que já escrevem `config.json` seguem mandando nela. */
 const configFile=path.join(runtime,'config.json');
 let hasConfig=false;try{JSON.parse(fs.readFileSync(configFile,'utf8'));hasConfig=true;}catch{/* sem config válido */}
 if(!fullEnv.LEARNING_VAULT&&!hasConfig)fullEnv.LEARNING_VAULT=path.join(runtime,'vault-vazio');
 const bin=execPath||process.env.DESK_ELECTRON_BIN||'';
 const startedAt=Date.now();
 /* Subida com prazo (#821): o `electron.launch` cru espera o driver fechar o
    handshake sem teto — Electron morto/mudo na subida virava silêncio até os
    300 s do corredor. Estourou, a promessa atrasada é colhida: o que ela
    trouxer depois é fechado na hora, nunca fica órfão. */
 const subindo=bin
  ?electron.launch({executablePath:bin,args:[...UNTHROTTLED_SWITCHES],cwd:DESK,env:fullEnv})
  :electron.launch({args:[...UNTHROTTLED_SWITCHES,path.join(DESK,'main.cjs')],cwd:DESK,env:fullEnv});
 const app=await comPrazo(subindo,{timeoutMs:60000,mensagem:`a subida do Electron não terminou em 60 s (runtime ${runtime}); esperado: o driver do Playwright entregar o app`})
  .catch(error=>{subindo.then(novo=>novo.close().catch(()=>{})).catch(()=>{});throw error;});
 /* closeApp acha o ledger do serve sem cada teste repetir o runtime (#105). */
 Object.defineProperty(app,'mesaRuntime',{value:runtime,enumerable:false,configurable:true});
 /* Cauda do main para o diagnóstico do corredor (#821). */
 teeElectronStdio(app,process.env.SUMMA_HARNESS_DIAG||'');
 /* O `app.close()` cru não tem prazo e é o `finally` de dezenas de testes: sem
    ele, um fechamento preso segura o arquivo até o prazo do corredor (#612).
    Envolvido aqui, o estouro cai no `closeApp`, que força e diz onde parou. */
 const closeOriginal=app.close.bind(app);
 /* O cru fica guardado para o `closeApp` derrubar os transportes quando ele
    mesmo quitou o app (fechamento direto do teste, sem `app.close()`). */
 Object.defineProperty(app,'summaRawClose',{value:closeOriginal,enumerable:false,configurable:true});
 app.close=()=>runAppClose(app,{ledgerDir:runtime,close:closeOriginal});
 /* Sem prazo, janela que nunca abre segura o arquivo mudo até o teto (#612). */
 const firstPage=await app.firstWindow({timeout:30000}).catch(error=>{throw Error(`a janela da Mesa não abriu em 30 s (runtime ${runtime}; esperado: a primeira janela do app): ${error.message}`);});
 /* Sem esperar o `load`: o teste precisa ver o boot (conectando) como a
    pessoa vê; o aquecimento dos quadros entra quando a página termina. */
 /* Com prazo (#821 rodada 2): sem ele, uma página que nunca carrega (app morto
    no meio do boot, `close` perdido) deixava este floater pendurado segurando
    callback de protocolo depois do PASS do teste. */
 firstPage.waitForLoadState('load',{timeout:30000}).then(()=>primeHiddenFrames(firstPage)).catch(()=>{});
 recordLaunchTime(app,startedAt,Date.now());
 return app;
}

/* A janela da Mesa é a da página, nunca `BrowserWindow.getAllWindows()[0]`: a
   prévia do PDF e a medição das atividades abrem janelas escondidas que podem
   vir antes na lista e levar o redimensionamento, a medida ou o evento. */
export const pageWindow=(app,page)=>app.browserWindow(page);

/** Área útil (sem barra do sistema/Dock) da tela que contém a janela testada.
 * @param {import('@playwright/test').ElectronApplication} app
 * @param {import('@playwright/test').Page} page
 * @example const work=await windowWorkArea(app,page);
 */
export async function windowWorkArea(app,page){
 const win=await pageWindow(app,page);
 const bounds=await win.evaluate(bw=>bw.getBounds());
 return app.evaluate(({screen},rect)=>screen.getDisplayMatching(rect).workArea,bounds);
}

/* Redimensiona a janela da página (`setSize`; `content:true` usa
   `setContentSize`) e só volta quando o renderer enxerga o tamanho novo em
   innerWidth/innerHeight. Um pedido que a janela não aceita (abaixo do mínimo
   de 900×650, por exemplo) é erro: medir no tamanho errado passaria calado. */
export async function resizeWindow(app,page,width,height,options={}){
 /* No Linux, o Electron 45 devolve a janela escondida ao tamanho de abertura
    logo depois do setSize: o renderer chega a ver o tamanho novo e volta. Pede
    de novo até o tamanho ficar parado por 400ms (antes, o tutor-states media o
    estado de erro a 1326×674 com o rótulo 1440×900). Sob a rodada cheia com
    duas janelas, o tutor-header ainda voltou a 1326×701 nas cinco primeiras
    tentativas (#95); dez dão folga para a reaplicação atrasada do tamanho de
    abertura sem esconder um pedido que a janela não aceita. */
 for(let attempt=1;;attempt++){
  const result=await resizeWindowOnce(app,page,width,height,options);
  const win=await pageWindow(app,page);
  await page.waitForTimeout(400);
  const [ow,oh]=await win.evaluate((bw,content)=>content?bw.getContentSize():bw.getSize(),!!options.content);
  if(ow===width&&oh===height)return result;
  if(attempt>=10)throw Error(`a janela não ficou em ${width}×${height}${options.content?' (conteúdo)':''}: voltou para ${ow}×${oh}`);
 }
}

async function resizeWindowOnce(app,page,width,height,{content=false,timeout=10000}={}){
 /* Redimensionar durante o boot é atropelado pelo tamanho que o app aplica ao
    terminar de carregar; espera a página terminar antes de pedir o tamanho.
    Com prazo: o `waitForLoadState` sem timeout espera o evento `load` para
    sempre (default 0 do Playwright) e um renderer preso virava silêncio. */
 await page.waitForLoadState('load',{timeout:30000}).catch(error=>{
  if(error.name==='TimeoutError')throw Error(`a página da Mesa não terminou de carregar em 30 s (evento \`load\`): ${error.message}`);
 });
 const win=await pageWindow(app,page);
 const got=await win.evaluate((bw,[w,h,content])=>{
  if(content)bw.setContentSize(w,h);else bw.setSize(w,h);
  const [ow,oh]=content?bw.getContentSize():bw.getSize();
  const [cw,ch]=bw.getContentSize();
  const zoom=bw.webContents.getZoomFactor();
  return {ow,oh,inner:[Math.round(cw/zoom),Math.round(ch/zoom)]};
 },[width,height,content]);
 if(got.ow!==width||got.oh!==height)throw Error(`a janela não aceitou ${width}×${height}${content?' (conteúdo)':''}: ficou ${got.ow}×${got.oh}`);
 /* O resize chega ao renderer no próximo quadro; acorda o compositor antes de
    esperar o `innerWidth` novo (a janela escondida não promete esse quadro). */
 await primeHiddenFrames(page);
 try{
  await page.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,got.inner,{timeout,polling:50});
 }catch(error){
  const actual=await page.evaluate(()=>[innerWidth,innerHeight]).catch(()=>null);
  /* A janela pode ter voltado ao tamanho de abertura por um quadro e já ter
     assentado no pedido; a leitura confirma antes de reprovar (rodada
     43152141386). */
  if(actual?.[0]===got.inner[0]&&actual?.[1]===got.inner[1])return {width:got.inner[0],height:got.inner[1]};
  throw Error(`redimensionar para ${width}×${height}${content?' (conteúdo)':''}: o renderer ficou em ${JSON.stringify(actual)}; esperado ${JSON.stringify(got.inner)} (${error.message})`);
 }
 /* Redimensionar uma janela escondida devolve o compositor ao ritmo de 1 fps:
   o aquecimento vale de novo a cada tamanho. */
 await primeHiddenFrames(page);
 return {width:got.inner[0],height:got.inner[1]};
}

/* Sem configuração a Mesa abre na primeira abertura (a tela cheia de passos da
   #64, com a Mesa `inert` atrás). Os testes que querem o estudo avulso saem por
   "Estudar sem matéria", como a pessoa. */
export async function enterFree(page,{timeout=30000}={}){
 await page.waitForFunction(()=>!!document.body.dataset.firstRun||!!document.querySelector('#free-bar:not([hidden])'),undefined,{timeout});
 if(await page.evaluate(()=>!!document.body.dataset.firstRun)){
  await page.locator('#setup-free').click();
  await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout});
 }
 await page.waitForSelector('#free-bar:not([hidden])',{timeout});
}

export function toastWait(page,text,{timeout=8000}={}){
 return page.waitForFunction(t=>{
  const box=document.querySelector('#toast');
  return !!box&&[...box.querySelectorAll('.toast-item')].some(el=>!el.classList.contains('out')&&el.textContent.includes(t));
 },text,{timeout});
}
/* Fechado é o atributo [hidden], não o que o Playwright vê: na saída animada
   (#63, src/motion.css) o popover já tem [hidden] mas segue na tela por
   --t-fast, e `isVisible()` diria aberto até ele sumir. */
export function insideHidden(locator){
 return locator.evaluate(el=>!!el.closest('[hidden]'));
}
/* A barra da aba Livre guarda Montar PDF, Adicionar à matéria e Criar matéria no
   menu "Mais opções" (#free-more): abre o menu se preciso e clica no item. */
export async function freeMenuClick(page,selector){
 const item=page.locator(selector);
 if(await insideHidden(item)){
  await page.locator('#free-more').click();
  await item.waitFor({state:'visible'});
 }
 await item.click();
}
export function sendEnabled(page,{timeout=15000}={}){
 return page.waitForFunction(()=>!document.querySelector('#send').disabled,undefined,{timeout});
}
/* `attached`: ligado, o logo do modelo fica no lugar do ponto (2026-10-21). */
export function statusOnline(page,{timeout=30000}={}){
 return page.waitForSelector('#status-dot.online',{timeout,state:'attached'});
}
/* Tema pela mesma porta do app (`auto`, `light` ou `dark`). */
export async function setTheme(page,theme){
 await page.evaluate(async value=>{const state=await import('./src/state.mjs');state.applyTheme(value);},theme);
 await page.waitForTimeout(150);
}
/* A barra não tem mais o botão de tema: troca pela busca de comandos, como o usuário. */
export async function pickTheme(page,theme){
 const label={light:'Tema claro',dark:'Tema escuro',auto:'Tema automático'}[theme];
 await page.keyboard.press('ControlOrMeta+k');
 const input=page.locator('#command-palette .palette-input');
 await input.waitFor({timeout:5000});
 await input.fill(label);
 await page.waitForTimeout(250);
 await page.keyboard.press('Enter');
 await page.waitForFunction(t=>(document.documentElement.dataset.theme||'auto')===t,theme,{timeout:5000});
 await page.waitForFunction(()=>document.querySelector('#command-palette')?.hidden!==false,undefined,{timeout:5000});
}
/* Medidas e capturas estáveis: sem animação, transição nem cursor piscando. */
export async function freezeMotion(page){
 await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'});
 await page.waitForTimeout(120);
}

const ARTIFACT_FILE=/(\.jsonl$)|(\.log(\.\d+)?$)|(^desk\.json$)|(^config\.json$)|(ggb-bridge\.json$)/;
export async function saveArtifacts(ctx){
 const stamp=new Date().toISOString().replace(/[:.]/g,'-').replace(/Z$/,'');
 const dir=path.join(ARTIFACTS,`${stamp}-${ctx.block||'falha'}`);
 fs.mkdirSync(dir,{recursive:true});
 const runtime=ctx.runtime;
 if(runtime&&fs.existsSync(runtime)){
  for(const name of fs.readdirSync(runtime)){
   const full=path.join(runtime,name);
   try{
    if(fs.statSync(full).isFile()&&ARTIFACT_FILE.test(name))fs.copyFileSync(full,path.join(dir,name));
   }catch{}
  }
  const ggbDir=path.join(runtime,'ggb');
  if(fs.existsSync(ggbDir))fs.cpSync(ggbDir,path.join(dir,'ggb'),{recursive:true});
 }
 const pages=ctx.app?.windows?.()||[];
 let index=0;
 for(const page of pages){try{await page.screenshot({path:path.join(dir,`page-${++index}.png`),timeout:10000});}catch{}}
 console.error(`[artefatos] falha registrada em: ${dir}`);
 return dir;
}

// withArtifacts('<bloco>', async ctx=>{...}): em QUALQUER falha, copia o runtime do teste
// (desk.json, sessões, desk.log, ggb-bridge.json, ggb/) e um screenshot por janela aberta
// para desk/tests/artifacts/<timestamp>-<bloco>/ antes de rejeitar. No sucesso fecha o app
// e apaga o runtime, como antes. O fechamento tem prazo (`closeApp`): app preso no
// fechamento morre com SIGKILL e, se o teste tinha passado, reprova por isso.
export async function withArtifacts(block,run){
 const ctx={block,runtime:'',app:null};
 let ok=false,out,closeError=null;
 try{
  out=await run(ctx);
  ok=true;
 }catch(e){
  try{await saveArtifacts(ctx);}catch{}
  throw e;
 }finally{
  /* Gracioso primeiro, força depois (#821 rodada 3): com o Electron vivo, o
     `app.close()` do Playwright recebe a resposta do evaluate de quit, fecha
     os transportes WS (inspetor/DevTools) e espera a saída do processo — é
     ele quem colhe a conexão na origem (#612). Na ordem contrária (closeApp
     derrubando antes), o evaluate de quit do handler ia para um main já
     saindo, nunca voltava, e os sockets CDP ficavam abertos segurando o loop
     do teste depois do PASS. O closeApp em seguida é faxina/backstop:
     processo já saído cai no caminho rápido dele (ledger, varredura),
     processo preso é morto com a guarda de pid. */
  if(ctx.app){
   try{await runAppClose(ctx.app,{ledgerDir:ctx.runtime});}catch{/* o closeApp abaixo força com o prazo dele */}
   try{await closeApp(ctx.app,{ledgerDir:ctx.runtime});}catch(error){closeError=error;}
  }
  if(closeError){try{await saveArtifacts(ctx);}catch{}}
  /* Apagação com teto (#821): arquivo ainda ocupado por neto do Chromium não
     pode prender o teste já verde no `rmSync` sem fim do Windows. */
  else if(ok&&ctx.runtime){try{removeDirBounded(ctx.runtime);}catch{}}
 }
 /* Fora do finally (lint, #43 fase 3): o teste passou, mas o app não fechou. */
 if(closeError)throw closeError;
 return out;
}

/* Menu do leitor (#90): capturar, zoom com ajustar à largura, inverter, girar,
   marcadores e recolher moram no menu "Mais opções" de cada leitor. `menuLocator` devolve o locator do item como se ele estivesse à
   vista: o clique abre o menu do leitor antes; `.collapse` num leitor já
   recolhido clica a faixa, que o reabre. O resto (contagem, atributos,
   visibilidade, foco) é o do Playwright. `panel` é o locator do `.pdf-panel`. */
const MORE_ITEMS=new Set(['.in','.out','.fit','.invert','.rotate','.page-shot','.nav','.collapse']);
export async function openMore(panel){
 const pop=panel.locator('.pdf-more-pop');
 if(await insideHidden(pop))await panel.locator('.more').click();
 await pop.waitFor({state:'visible',timeout:5000});
 return pop;
}
function wrapMore(panel,locator,head){
 return new Proxy(locator,{get(target,prop){
  if(prop==='click'&&head)return async options=>{
   if(head==='.collapse'&&await panel.evaluate(el=>el.classList.contains('minimized')))return panel.locator('.pdf-restore').click(options);
   await openMore(panel);
   return target.click(options);
  };
  if(['first','last','nth','locator','filter'].includes(prop))return (...args)=>wrapMore(panel,target[prop](...args),head);
  const value=Reflect.get(target,prop,target);
  return typeof value==='function'?value.bind(target):value;
 }});
}
export function menuLocator(panel,selector){
 const head=String(selector).trim().split(/[\s>]/)[0].replace(/[\[:].*$/,'');
 return wrapMore(panel,panel.locator(selector),MORE_ITEMS.has(head)?head:'');
}
export function moreClick(panel,selector,options){return menuLocator(panel,selector).click(options);}

/* Quantos caracteres de um texto de uma linha (com reticências) aparecem de fato:
   conta os que cabem na caixa do elemento e desconta o espaço das reticências. */
export const visibleChars=(page,selector)=>page.evaluate(sel=>{
 const el=document.querySelector(sel);if(!el)return 0;
 const box=el.getBoundingClientRect();
 const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
 let count=0,node=walker.nextNode();
 while(node){
  for(let i=0;i<node.length;i++){
   const range=document.createRange();range.setStart(node,i);range.setEnd(node,i+1);
   const b=range.getBoundingClientRect();
   if(b.width&&b.left>=box.left-0.5&&b.right<=box.right+0.5)count++;
  }
  node=walker.nextNode();
 }
 return Math.max(0,count-(el.scrollWidth>el.clientWidth+0.5?1:0));
},selector);
/* Cabeçalho do tutor (ticket #13): o título da sessão abre a lista da matéria;
   sessão nova e Mais opções são menus. Os helpers abrem o menu como o usuário
   (um clique no gatilho) antes de tocar no item, e os itens que moravam no
   cabeçalho (`#export-chat`, `#end-day`, `#chat-collapse`) respondem por
   `tutorMore`. */
export const sessionTitle=async page=>(await page.locator('#session-title .session-title-text').textContent()).trim();
export const currentSession=page=>page.locator('#session-title').getAttribute('data-session');
export const currentEngine=page=>page.locator('#session-title').getAttribute('data-engine');
export async function openSessionList(page){
 const pop=page.locator('#conversations-pop');
 /* O clique no título pode cair antes de o cabeçalho estar ligado no boot e
    não abrir nada (cards-leak-ui, #12). Clicar de novo só é seguro enquanto o
    popover estiver fechado; a espera curta deixa o render do host terminar
    antes de decidir que o clique se perdeu. */
 const deadline=Date.now()+5000;
 for(;;){
  if(!(await insideHidden(pop)))break;
  await page.locator('#session-title').click();
  try{
   await pop.waitFor({state:'visible',timeout:1000});
   break;
  }catch(error){
   if(Date.now()>=deadline)throw error;
  }
 }
 return pop;
}
export async function closeSessionList(page){
 const pop=page.locator('#conversations-pop');
 if(!(await insideHidden(pop)))await page.locator('#conv-close').click();
 await pop.waitFor({state:'hidden',timeout:5000});
}
/* Linhas da lista (id = caminho do arquivo da sessão). */
export async function sessionRows(page){
 await openSessionList(page);
 return page.evaluate(()=>[...document.querySelectorAll('#conv-list .conv-row')].map(row=>({
  id:row.dataset.id,title:row.querySelector('.conv-title')?.textContent||'',meta:row.querySelector('.conv-meta')?.textContent||'',
  preview:row.querySelector('.conv-preview')?.textContent||'',current:row.classList.contains('current')
 })));
}
/* Abre a lista e escolhe a sessão pelo caminho do arquivo. */
export async function openSessionById(page,id){
 await openSessionList(page);
 await page.locator('#conv-list .conv-row').evaluateAll((rows,wanted)=>{
  const row=rows.find(item=>item.dataset.id===wanted);
  if(!row)throw Error('sessão não está na lista: '+wanted);
  row.click();
 },id);
}
/* A biblioteca de sessões (todas as matérias) mora no rodapé da lista. */
/* O contexto de estudo (questão ativa e rascunho .xopp) e o que vai com a
   mensagem moram no painel Contexto, encaixado abaixo do cabeçalho (r2). O
   item Contexto do Mais opções é a porta: o menu fecha e o painel abre. */
export async function openStudyContext(page){
 const dock=page.locator('#context-dock');
 if(await insideHidden(dock)){
  const more=page.locator('#chat-more-pop');
  if(await insideHidden(more))await page.locator('#chat-more').click();
  await more.waitFor({state:'visible'});
  await page.locator('#more-context').click();
 }
 await dock.waitFor({state:'visible'});
 return dock;
}
export async function closeStudyContext(page){
 const dock=page.locator('#context-dock');
 if(!(await insideHidden(dock)))await page.keyboard.press('Escape');
 await dock.waitFor({state:'hidden'});
}
export async function fillStudyTitle(page,text){
 await openStudyContext(page);
 await page.locator('#exercise-title').fill(text);
 await closeStudyContext(page);
}
export async function openSessionLibrary(page){
 await openSessionList(page);
 await page.locator('#conv-library').click();
}
export async function openNewSessionMenu(page){
 const pop=page.locator('#new-session-pop');
 /* O clique no "+" cria na hora; o menu com os motores abre pelo clique
    direito (ou pela seta para baixo, no teclado). */
 if(await insideHidden(pop))await page.locator('#new-session').click({button:'right'});
 await pop.waitFor({state:'visible',timeout:5000});
 return pop;
}
export async function newSession(page,{opencode=false}={}){
 /* Sem motor explícito o "+" cria na hora com o motor atual; o menu (clique
    direito) só serve para escolher outro motor. Com um motor só (produção,
    #721 etapa 2) pedir o OpenCode é o mesmo clique esquerdo. */
 if(!opencode){await page.locator('#new-session').click();return;}
 await page.locator('#new-session').click({button:'right'});
 const pop=page.locator('#new-session-pop');
 const opened=await pop.waitFor({state:'visible',timeout:1500}).then(()=>true).catch(()=>false);
 if(opened){
  await page.locator('#new-session-opencode').click();
  return;
 }
 await page.locator('#new-session').click();
}
export async function openTutorMore(page){
 const pop=page.locator('#chat-more-pop');
 if(await insideHidden(pop))await page.locator('#chat-more').click();
 await pop.waitFor({state:'visible',timeout:5000});
 return pop;
}
/* Item do Mais opções como se estivesse à vista: o clique abre o menu antes. */
export function tutorMore(page,selector){
 const target=page.locator(`#chat-more-pop ${selector}`);
 return new Proxy(target,{get(locator,prop){
  if(prop==='click')return async options=>{
   await openTutorMore(page);
   return locator.click(options);
  };
  const value=Reflect.get(locator,prop,locator);
  return typeof value==='function'?value.bind(locator):value;
 }});
}
/* Ids (caminhos) das sessões da matéria, sem abrir a lista. */
export const sessionIds=async page=>(await page.evaluate(()=>window.desk.conversations())).map(item=>item.id);
export const sessionLocked=page=>page.locator('#session-title').isDisabled();

/* Popover do indicador de modelo e esforço (ticket #14): abre pelo clique, como
   o usuário, e espera os campos. Troca de modelo e esforço passa por aqui. */
export async function openModelPop(page){
 const pop=page.locator('#model-pop');
 if(await insideHidden(pop))await page.locator('#model-indicator').click();
 await pop.waitFor({state:'visible',timeout:5000});
 return pop;
}
/* O seletor de modelo (#59) é uma lista com busca, não um <select>: as linhas são
   `[role=option][data-key]`, com a chave `["provedor","id"]` do host. */
export const modelRowSelector=(provider,id)=>`#model-list [role="option"][data-key='${JSON.stringify([provider,id])}']`;
/** Abre o popover (se preciso) e clica a linha do modelo. */
export async function pickModel(page,provider,id){
 await openModelPop(page);
 await page.locator(modelRowSelector(provider,id)).first().click();
}
/** A chave `["provedor","id"]` da linha marcada como em uso ('' se nenhuma). */
export const selectedModelKey=page=>page.evaluate(()=>document.querySelector('#model-list [role="option"][data-key][aria-selected="true"]')?.dataset.key||'');
/** Escolhe um nível na faixa de esforço do popover (acabamento da #59: botões, não um <select>). */
export async function pickEffort(page,level){
 await openModelPop(page);
 await page.locator(`#effort-strip [role="radio"][data-level="${level}"]`).click();
}
/** A faixa de esforço: níveis, o marcado, se está travada e o `title` (como ajustar). */
export const effortState=page=>page.evaluate(()=>{
 const strip=document.querySelector('#effort-strip');
 return {levels:[...strip.querySelectorAll('[role="radio"]')].map(button=>button.dataset.level),value:strip.querySelector('[aria-checked="true"]')?.dataset.level||'',locked:strip.getAttribute('aria-disabled')==='true',title:strip.title};
});
/** O seletor travado (turno, tutor desligado, estado incerto). */
export const modelPickerLocked=page=>page.evaluate(()=>document.querySelector('#model-list')?.getAttribute('aria-disabled')==='true');
/** Nome e detalhe de cada linha escolhível, na ordem da tela. */
export const modelRows=page=>page.evaluate(()=>[...document.querySelectorAll('#model-list [role="option"][data-key]')].map(row=>({
 key:row.dataset.key,name:row.querySelector('.model-row-name')?.textContent||'',note:row.querySelector('.model-row-note')?.textContent||'',
 free:row.dataset.free==='1',paid:row.dataset.zenPaid==='1',selected:row.getAttribute('aria-selected')==='true'})));
export async function closeModelPop(page){
 if(!(await insideHidden(page.locator('#model-pop')))){
  await page.keyboard.press('Escape');
  await page.locator('#model-pop').waitFor({state:'hidden',timeout:5000});
 }
}
/* Texto visível do indicador ("Sonnet · médio" ou o estado do tutor). */
export function indicatorText(page){
 /* O texto inteiro do indicador (modelo · esforço), qualquer que seja o degrau
    da fileira (#42: em caixa estreita o esforço sai da vista, não do texto). */
 return page.locator('#model-indicator .mi-text').textContent().then(text=>text.replace(/\s+/g,' ').trim());
}

/* Área de apoio sem barra de abas (ticket #19): o chat lateral abre pelo botão
   do cabeçalho do tutor e fecha pelo próprio cabeçalho; o Formulário volta pelo
   menu Estudar ou pela faixa de reabrir. Cada auxiliar leva a área ao estado
   pedido sem desfazer o que já está lá. */
export async function showSidechat(page){
 const toggle=page.locator('#sidechat-toggle');
 if(await toggle.getAttribute('aria-pressed')!=='true')await toggle.click();
 await page.waitForFunction(()=>{const el=document.querySelector('#sidechat');return el&&!el.hidden;},undefined,{timeout:15000});
}
export async function closeSidechat(page){
 if(await page.locator('#sidechat').isVisible()){
  await page.locator('#sidechat-close').click();
  await page.waitForFunction(()=>document.querySelector('#sidechat')?.hidden===true,undefined,{timeout:5000});
 }
}
/* Alterna o segundo leitor pelo item Formulário do menu Estudar (o mesmo gesto
   do usuário); `want` liga ou desliga, sem valor só alterna. */
export async function toggleForm(page,want){
 const toggle=page.locator('#reference-toggle');
 const pressed=(await toggle.getAttribute('aria-pressed'))==='true';
 if(want!==undefined&&want===pressed)return;
 await page.locator('#study-menu .nav-trigger').click();
 await toggle.click();
 if(await page.locator('#study-menu.open').count())await page.keyboard.press('Escape');
}
/* O Formulário (segundo leitor) à vista: fecha o chat lateral ou reabre a faixa. */
export async function showForm(page){
 if(await page.locator('#sidechat').isVisible()){await closeSidechat(page);return;}
 if(await page.locator('#support-restore').isVisible())await page.locator('#support-restore').click();
}
/* Nada na área de apoio além da faixa de reabrir (dois leitores) ou do leitor
   sozinho (um leitor). */
export async function collapseSupport(page){
 await closeSidechat(page);
 if((await page.locator('#reference-toggle').getAttribute('aria-pressed'))==='true')await toggleForm(page,false);
}
