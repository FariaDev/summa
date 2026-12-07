// node --test tests/bundle-self-contained.test.mjs — o payload do app instalado não pode
// depender de arquivo do repositório fora dele. Já aconteceu: o app instalado carregou um
// shim `Courses/…/.pi/extensions/geogebra.ts` que importava `geogebra/index.ts` da raiz do
// repositório (apagado na #53) e o tutor não subia.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {stageBundlePayload}=require('../bundle-runtime.cjs');

const DESK=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const REPO_ROOT=path.dirname(DESK);
const CODE_EXTENSIONS=/\.(?:cjs|mjs|js|mts|ts|json)$/;
const BLOCK_COMMENT=/\/\*[\s\S]*?\*\//g;
const LINE_COMMENT=/(^|[^:'"`\\])\/\/.*$/gm;
const RELATIVE_SPECIFIER=/(['"`])(\.{1,2}\/[^'"`\s]*)\1/g;

/** Arquivos de código do payload, sem `node_modules` (pacote de terceiro tem a própria árvore). @param {string} dir @returns {string[]} */
function payloadCodeFiles(dir){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
  const full=path.join(dir,entry.name);
  if(entry.isDirectory())return entry.name==='node_modules'?[]:payloadCodeFiles(full);
  return CODE_EXTENSIONS.test(entry.name)?[full]:[];
 });
}

/**
 * Referências de um arquivo do payload que saem dele: caminho relativo que passa da raiz
 * do payload ou caminho absoluto do repositório/da pasta desk.
 * @param {string} file @param {string} payload @param {string[]} absoluteRoots
 * @returns {string[]} descrições `arquivo: valor`
 */
function escapes(file,payload,absoluteRoots){
 /* Comentário que cita `../x` não é import: sai antes de procurar. */
 const text=fs.readFileSync(file,'utf8').replace(BLOCK_COMMENT,'').replace(LINE_COMMENT,'$1'),shown=path.relative(payload,file),found=[];
 for(const match of text.matchAll(RELATIVE_SPECIFIER)){
  const target=path.resolve(path.dirname(file),match[2]);
  if(path.relative(payload,target).startsWith('..'))found.push(`${shown}: ${match[2]}`);
 }
 for(const root of absoluteRoots)if(text.includes(root))found.push(`${shown}: caminho absoluto ${root}`);
 return found;
}

/** Monta o payload de `desk/` numa pasta temporária e roda `check(payload)`. @param {(payload:string)=>void|Promise<void>} check */
async function withStagedPayload(check){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mesa-bundle-self-'));
 try{
  const payload=path.join(root,'payload');
  stageBundlePayload(DESK,payload);
  await check(payload);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}

test('o payload do bundle não referencia caminho fora dele nem o repositório',()=>
 withStagedPayload(payload=>{
  const files=payloadCodeFiles(payload);
  assert.ok(files.length>20,`payload com código (achou ${files.length} arquivos)`);
  const roots=[...new Set([REPO_ROOT,fs.realpathSync(REPO_ROOT)])];
  const bad=files.flatMap(file=>escapes(file,payload,roots));
  assert.deepEqual(bad,[],`o app instalado não acharia estes caminhos (esperava só caminhos dentro do payload):\n${bad.join('\n')}`);
 }));

test('o detector pega o caso real: shim que importa o repositório fora do payload',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mesa-bundle-detect-'));
 try{
  const payload=path.join(root,'payload');fs.mkdirSync(path.join(payload,'src'),{recursive:true});
  const shim=path.join(payload,'src','geogebra.ts');
  fs.writeFileSync(shim,"import tool from '../../geogebra/index.ts';\nimport ok from './local.ts';\n");
  assert.deepEqual(escapes(shim,payload,[]),[`${path.join('src','geogebra.ts')}: ../../geogebra/index.ts`]);
  const absolute=path.join(payload,'a.cjs');fs.writeFileSync(absolute,`require('${REPO_ROOT}/geogebra/index.ts')`);
  assert.equal(escapes(absolute,payload,[REPO_ROOT]).length,1);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('o payload carrega a versão a partir do TypeScript sem compilador',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {createDeskVersionLabel}=load('./src/desk-version.mts');
  const {label}=createDeskVersionLabel({app:{getVersion:()=>''},deskDir:payload});
  assert.equal(label(),load('./package.json').version);
 }));

test('o chat lateral do payload resolve o fundo da janela solta sem compilador',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {sidechatChildWindowOptions}=load('./sidechat-window-host.cjs');
  assert.equal(sidechatChildWindowOptions('dark').backgroundColor,'#191919');
  assert.equal(sidechatChildWindowOptions('light').backgroundColor,'#f7f7f7');
 }));

test('o payload carrega a config de boot a partir do TypeScript sem compilador',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {loadBootConfig}=load('./src/desk-boot-config.mts');
  const configFile=path.join(payload,'config.json'),savedVault=path.join(payload,'cofre-salvo'),vault=path.join(payload,'cofre-do-ambiente');
  load('./config.cjs').writeConfig(configFile,{vaultPath:savedVault});
  assert.equal(loadBootConfig({configFile,env:{LEARNING_VAULT:vault},persist:false}).vaultPath,vault);
  assert.equal(load('./config.cjs').readConfig(configFile).vaultPath,savedVault);
 }));

test('o saneamento de estado do payload usa o predicado TypeScript sem compilador',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {sanitizeState}=load('./desk-state-sanitize.cjs');
  assert.deepEqual(sanitizeState({study:[]}).study,{});
  assert.deepEqual(sanitizeState({study:{title:'Cálculo'}}).study,{title:'Cálculo'});
 }));

test('as estatísticas do payload calculam o intervalo TypeScript sem compilador',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {summary}=load('./src/study-data/statistics.cjs');
  const range=summary(path.join(payload,'runtime'),{
   now:Date.UTC(2026,1,3,12),tzOffset:0,period:'custom',start:'2026-01-31',end:'2026-02-01',
  });
  assert.equal(range.range.error,'');
  assert.deepEqual(range.series.map(day=>day.day),[20484,20485]);
 }));

test('a leitura do tutor no payload detecta fórmulas sem compilador',()=>
 withStagedPayload(async payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {criarLeituraTutor}=load('./src/livros/tutor-leitura.cjs');
  const runtime=path.join(payload,'runtime'),id='c'.repeat(64),dir=path.join(runtime,'livros',id);
  fs.mkdirSync(dir,{recursive:true});
  const indice={paginas:2,secoes:[],paginasRespostas:[],blocos:[
   {pagina:1,passo:1,texto:'Introdução em prosa.'},{pagina:2,passo:1,texto:'lim ∑ a_n ≤ ∞'},
  ]};
  fs.writeFileSync(path.join(dir,'indice.json'),JSON.stringify(indice));
  fs.writeFileSync(path.join(dir,'leitura.json'),JSON.stringify({leuAte:{pagina:2,passo:1}}));
  const ler=criarLeituraTutor({runtime});
  assert.equal((await ler(id,{pagina:1})).formulas,undefined);
  assert.equal((await ler(id,{pagina:2})).formulas,true);
 }));

test('o payload carrega o batimento de estudo TypeScript sem compilador',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {heartbeatActive,createStudyHeartbeat}=load('./src/study-heartbeat.mts');
  let minimized=false,beats=0;
  const heartbeat=createStudyHeartbeat({
   active:()=>heartbeatActive({visible:true,minimized}),
   beat:()=>{beats++;},
  });
  try{
   heartbeat.tick();
   minimized=true;
   heartbeat.tick();
   assert.equal(beats,1);
  }finally{heartbeat.stop();}
 }));

test('a restauração no payload remapeia caminhos POSIX, Windows e UNC sem compilador',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {remapRuntimePaths}=load('./src/study-data/backup.cjs');
  const target=path.join(payload,'restaurado');
  for(const [source,file,outside] of [
   ['/old/Study','/old/Study/docs/A.pdf','/old/Study2/A.pdf'],
   ['C:\\old\\Study','c:\\OLD\\Study\\docs\\A.pdf','D:\\old\\Study\\A.pdf'],
   ['\\\\server\\share\\Study','\\\\server\\share\\Study\\docs\\A.pdf','\\\\server\\other\\Study\\A.pdf'],
  ]){
   assert.deepEqual(remapRuntimePaths({[file]:[source,file,outside]},source,target),{
    [path.join(target,'docs','A.pdf')]:[target,path.join(target,'docs','A.pdf'),outside],
   });
  }
 }));

test('o descritor no payload mantém as mensagens recentes e remove só a imagem que excede o teto',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {MAX_MESSAGES_BYTES,boundMessages}=load('./src/agents/conversations.cjs');
  const recent={role:'assistant',content:[{type:'text',text:'Resposta recente'}]};
  const messages=Array.from({length:5000},()=>recent);
  const old={role:'user',content:[{type:'text',text:'Pergunta antiga'}]};
  assert.deepEqual(boundMessages([old,...messages]),messages);
  const image={type:'image',data:'x'.repeat(MAX_MESSAGES_BYTES)};
  const withImage={...old,content:[...old.content,image]};
  assert.deepEqual(boundMessages([withImage,recent]),[old,recent]);
  assert.equal(withImage.content.at(-1),image);
 }));

test('o payload carrega os IDs de sessão e mensagem do OpenCode sem compilador',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {validNativeId}=load('./src/agents/native-identity.cjs');
  const {wireMessageId}=load('./src/agents/opencode-ids.mts');
  assert.equal(validNativeId('opencode','ses_servidor'),true);
  assert.equal(validNativeId('opencode','msg_ja_enviada'),false);
  assert.equal(wireMessageId('msg_ja_enviada'),'msg_ja_enviada');
  assert.match(wireMessageId('00000000-0000-4000-8000-000000000001'),/^msg_[0-9a-f]{12}[0-9A-Za-z]{14}$/);
 }));

test('o payload detecta o Xournal++ no boot do Linux sem compilador',{skip:process.platform!=='linux'},()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {applyEnvOverrides}=load('./src/desk-boot-config.mts');
  const bin=path.join(payload,'bin'),xournal=path.join(bin,'xournalpp');
  fs.mkdirSync(bin);
  fs.copyFileSync(new URL('./fake-xournalpp.mjs',import.meta.url),xournal);
  fs.chmodSync(xournal,0o755);
  assert.equal(applyEnvOverrides({xournalPath:''},{PATH:bin}).xournalPath,xournal);
  assert.equal(applyEnvOverrides({xournalPath:'/custom/xournalpp'},{PATH:bin}).xournalPath,'/custom/xournalpp');
 }));

test('o adaptador OpenCode no payload prepara o anexo sem compilador',()=>
 withStagedPayload(payload=>{
  const load=createRequire(path.join(payload,'main.cjs'));
  const {OpenCodeAdapter}=load('./src/agents/opencode-adapter.cjs');
  const adapter=new OpenCodeAdapter({sessionId:'',directory:payload});
  adapter.tempDir=path.join(payload,'attachments');
  fs.mkdirSync(adapter.tempDir);
  const png=fs.readFileSync(path.join(payload,'assets','mesa-1024.png'));
  const files=adapter.files([{type:'image',mimeType:'image/png',data:png.toString('base64')}]);
  assert.equal(files.length,1);
  assert.match(files[0].uri,/^file:.*\.png$/);
  assert.deepEqual(fs.readFileSync(fileURLToPath(files[0].uri)),png);
 }));
