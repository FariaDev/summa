// O app empacotado abre, conecta no OpenCode falso e responde (#760). Os
// outros testes rodam a Mesa a partir de desk/, onde node_modules inteiro
// existe; aqui o `Summa.app` é montado numa pasta temporária com a mesma
// rotina do `npm run install-app` (`installBundle`), sem assinatura, sem
// atalho em ~/Applications e sem tocar no app do repositório, e sobe pelo
// executável do bundle. Se um arquivo essencial ficar fora do payload, o
// app do bundle não abre nem conecta — é o defeito que este teste existe
// para pegar, e que a suíte de desk/ não vê.
//
// Os cenários do Claude saíram (#760): a #403 tirou o SDK do Claude do app
// instalado, então o bundle não tem mais como abrir a Query dele, e em
// produção só o OpenCode é visível (`visibleEngines = ['opencode']` em
// desk/visible-engines.cjs). Fica a asserção que continua verdadeira: o SDK
// proprietário NÃO vai no bundle.
//
// Uso: npm run test:packaged (só macOS: o bundle .app é de macOS).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {withArtifacts,newRuntime,seedCourse,writeDeskJson,writeConfigJson,launchDesk,statusOnline,DESK} from './helpers.mjs';
const require=createRequire(import.meta.url);
const bundle=require('../bundle-runtime.cjs');
/* Sem um destes no payload o app do bundle não abre a janela nem conecta. */
const ESSENTIAL_PAYLOAD=['index.html','main.cjs','preload.cjs','renderer.mjs','package.json'];

if(process.platform!=='darwin'){
 console.log('packaged-app-ui: o Summa.app é um bundle de macOS; nada a testar neste sistema.');
 process.exit(0);
}

/* APFS clona o Electron.app (~300 MB) sem copiar bytes; fora dele, cópia comum. */
function cloneApp(source,target){
 try{execFileSync('cp',['-cR',source,target],{stdio:'pipe'});}
 catch{fs.rmSync(target,{recursive:true,force:true});execFileSync('cp',['-R',source,target],{stdio:'pipe'});}
}

function buildBundle(root){
 const app=path.join(root,'Summa.app');
 cloneApp(path.join(DESK,'node_modules','electron','dist','Electron.app'),app);
 const version=JSON.parse(fs.readFileSync(path.join(DESK,'package.json'),'utf8')).version||'';
 const {dest}=bundle.installBundle({desk:DESK,root:path.resolve(DESK,'..'),app,version});
 assert.equal(fs.existsSync(path.join(dest,'node_modules','@anthropic-ai')),false,'o SDK do Claude (proprietário) não vai no bundle (#403/#760)');
 for(const name of ESSENTIAL_PAYLOAD)assert.ok(fs.existsSync(path.join(dest,name)),`arquivo essencial ausente no bundle: ${name} (esperado no payload do installBundle)`);
 return {app,dest,version,exe:path.join(app,'Contents','MacOS','Electron')};
}

async function switchCourse(page,id){
 /* Janela estreita (<=1100px, como a do runner do CI): o cabeçalho vira
    compacto, as abas de matéria somem do CSS e quem troca é o seletor
    único (`#course-menu`); na larga, a aba. Os dois são o caminho da pessoa. */
 const tab=page.locator(`#course-tabs button[data-id="${id}"]`);
 const tabVisible=await tab.evaluate(el=>getComputedStyle(el).display!=='none'&&el.getClientRects().length>0).catch(()=>false);
 if(tabVisible)await tab.click();
 else{
  await page.locator('#course-menu .nav-trigger').click();
  await page.locator(`#course-pop button[data-id="${id}"]`).click();
 }
 await page.waitForFunction(async courseId=>(await import('./src/state.mjs')).S.courseId===courseId,id,{timeout:20000});
 await statusOnline(page,{timeout:60000});
}

async function openAndCloseSettings(page){
 await page.keyboard.press('ControlOrMeta+,');
 await page.waitForSelector('#settings-dialog[open]',{timeout:10000});
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog')?.open,undefined,{timeout:10000});
}

const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'mesa-packaged-')));
try{
 const built=buildBundle(root);
 await withArtifacts('packaged-app-opencode',async ctx=>{
  const runtime=ctx.runtime=newRuntime('packaged-app-opencode');
  const calc=seedCourse(runtime,'calc'),fis=seedCourse(runtime,'fis');
  writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:calc},{id:'fis',name:'Física',path:fis}]});
  writeDeskJson(runtime,{courseId:'calc'});
  /* `launchDesk` aponta o motor falso de repo (`LEARNING_DESK_OPENCODE`) e
     isola HOME/runtime; `SUMMA_AGENT=1` é o contrato de automação e
     `LEARNING_DESK_VISIBLE_ENGINES=opencode` é a vista de produção. */
  ctx.app=await launchDesk({runtime,execPath:built.exe,env:{SUMMA_AGENT:'1',LEARNING_DESK_VISIBLE_ENGINES:'opencode'}});
  const page=await ctx.app.firstWindow(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const appPath=await ctx.app.evaluate(({app})=>app.getAppPath());
  assert.equal(fs.realpathSync(appPath),fs.realpathSync(built.dest),'o app que subiu é o do bundle temporário');
  const version=await ctx.app.evaluate(({app})=>app.getVersion());
  assert.equal(version,built.version,`a versão do app do bundle é a do package.json (${built.version})`);
  await statusOnline(page,{timeout:60000});
  await switchCourse(page,'fis');
  await switchCourse(page,'calc');
  await page.locator('#prompt').fill('Pergunta do app empacotado');
  await page.locator('#send').click();
  await page.getByText('Resposta do OpenCode falso',{exact:false}).first().waitFor({timeout:60000});
  await openAndCloseSettings(page);
  assert.deepEqual(errors,[],'nenhum erro de página no app do bundle');
 });
}catch(error){
 console.error(error);
 process.exitCode=1;
}finally{
 fs.rmSync(root,{recursive:true,force:true});
}
if(!process.exitCode)console.log('packaged-app-ui: PASS — bundle montado pela rotina do install-app numa pasta temporária abre pelo executável do bundle (appPath e versão conferidos), conecta no OpenCode falso, troca de matéria, responde e abre e fecha as Configurações; SDK proprietário do Claude fora do bundle.');
