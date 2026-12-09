// @ts-check
const fs=require('node:fs');const path=require('node:path');
const {message: uiMsg}=require('./src/i18n.mjs');
const {courseLibrary,pdfFolderOf}=require('./courses.cjs');

/* Primeira abertura dentro do app (ticket #21). O que a pessoa soltou no
   quadro da folha "Lista 0 — Montar a mesa" vira UMA pasta de PDFs, a da
   matéria que nasce. Nada é copiado, movido ou alterado: a Mesa só aponta para
   onde os arquivos já estão.

   - uma pasta solta: é a pasta da matéria (a primeira, se vierem várias);
   - PDFs soltos: a pasta onde o primeiro está. PDFs de outras pastas não
     entram (a matéria tem uma pasta só) e são contados em `elsewhere` para a
     Mesa avisar;
   - `pdfNames` traz os primeiros nomes (em ordem) para a tela mostrar;
   - qualquer outra coisa solta (imagem, texto…) é ignorada;
   - sem pasta nem PDF não há o que criar: erro com a frase que o toast mostra. */

const MAX_PATHS=200;
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;

/* Os PDFs da pasta, em ordem de nome (a tela da #64 mostra os primeiros). São
   os que a biblioteca da matéria vai listar (`courseLibrary`, com subpastas):
   antes só a raiz contava e uma pasta com tudo em subpastas dava zero (#70).
   #88: dois PDFs de mesmo nome em pastas diferentes saíam iguais no resumo;
   o repetido ganha a subpasta relativa à raiz varrida (`pdfFolderOf`, #74). */
function listPdfs(folder){
 const pdfs=courseLibrary(folder);
 const count=new Map();
 for(const pdf of pdfs)count.set(pdf.name,(count.get(pdf.name)||0)+1);
 return pdfs.map(pdf=>{
  if(count.get(pdf.name)<2)return pdf.name;
  const sub=pdfFolderOf(folder,pdf.path);
  return sub?`${sub}/${pdf.name}`:pdf.name;
 }).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
}
const PDF_NAMES=4;

function resolveDrop(paths){
 const list=(Array.isArray(paths)?paths:[]).slice(0,MAX_PATHS)
  .filter(item=>typeof item==='string'&&item&&!item.includes('\0')&&path.isAbsolute(item));
 const folders=[],pdfs=[];
 for(const item of list){
  let info;
  try{info=fs.statSync(item);}catch{continue;}
  if(info.isDirectory())folders.push(path.resolve(item));
  else if(info.isFile()&&/\.pdf$/i.test(item))pdfs.push(path.resolve(item));
 }
 if(folders.length){
  const folder=folders[0];
  const outside=pdfs.filter(file=>!samePath(path.dirname(file),folder)).length;
  const names=listPdfs(folder);
  return {folder,kind:'folder',pdfCount:names.length,pdfNames:names.slice(0,PDF_NAMES),elsewhere:folders.length-1+outside};
 }
 if(pdfs.length){
  const folder=path.dirname(pdfs[0]);
  const inside=pdfs.filter(file=>samePath(path.dirname(file),folder));
  const names=inside.map(file=>path.basename(file)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  return {folder,kind:'pdfs',pdfCount:inside.length,pdfNames:names.slice(0,PDF_NAMES),elsewhere:pdfs.length-inside.length};
 }
 throw Error(uiMsg('err.firstrun.dropPdfs'));
}

/* Documents vem do sistema para respeitar redirecionamento e tradução.
   Dentro do home do Electron, rebase para os.homedir(): o HOME isolado dos
   testes continua valendo como no config.cjs; pastas externas ficam intactas. */
/** Suggest the configured vault or the system Documents folder, respecting HOME overrides.
 * @param {{vaultPath?: string}|null} config
 * @param {string} home Effective home used by the configuration.
 * @param {string} [documents] Electron's Documents directory.
 * @param {string} [electronHome] Electron's home directory.
 * @param {typeof path} [paths] Native path operations (injectable for portable tests).
 * @returns {string} Suggested data directory; no directory is created.
 * @example suggestedDataFolder(null, '/home/ana', '/home/ana/Documentos', '/home/ana')
 */
function suggestedDataFolder(config,home,documents,electronHome,paths=path){
 const current=config&&typeof config.vaultPath==='string'?config.vaultPath.trim():'';
 if(current)return current;
 if(typeof documents!=='string'||!paths.isAbsolute(documents))return paths.join(home,'Documents','Summa');
 if(typeof electronHome==='string'&&paths.isAbsolute(electronHome)){
  const relative=paths.relative(electronHome,documents);
  if(!relative)return paths.join(home,'Documents','Summa');
  if(relative!=='..'&&!relative.startsWith(`..${paths.sep}`)&&!paths.isAbsolute(relative))documents=paths.join(home,relative);
 }
 if(!paths.relative(home,documents))return paths.join(home,'Documents','Summa');
 return paths.join(documents,'Summa');
}

/* Cria a pasta de dados (e só ela) quando a pessoa confirma. O conjunto
   `allowedFolders` (o que o main entregou nesta sessão, #636) é obrigatório:
   sem ele, recusa — nenhum chamador cria pasta por default permissivo. */
/**
 * @param {string} folder pasta de dados escolhida
 * @param {Iterable<string>} allowedFolders caminhos que o main entregou nesta sessão
 * @returns {string}
 * @example prepareDataFolder('/dados/Summa', new Set(['/dados/Summa']))
 */
function prepareDataFolder(folder,allowedFolders){
 if(typeof folder!=='string'||!folder.trim()||folder.includes('\0')||!path.isAbsolute(folder))throw Error(uiMsg('err.firstrun.badDataFolder'));
 if(!allowedFolders||typeof allowedFolders[Symbol.iterator]!=='function')throw Error(uiMsg('err.firstrun.badDataFolder'));
 const resolved=path.resolve(folder);
 const allowed=[...allowedFolders].some(item=>typeof item==='string'&&path.resolve(item)===resolved);
 if(!allowed)throw Error(uiMsg('err.firstrun.badDataFolder'));
 fs.mkdirSync(folder,{recursive:true});
 if(!fs.statSync(folder).isDirectory())throw Error(uiMsg('err.firstrun.notFolder'));
 return folder;
}

/* Fronteira IPC da primeira abertura (#636). O main só aceita o que ele mesmo
   entregou nesta sessão: a pasta de dados nasce da sugestão
   (`first-run-defaults`) ou do diálogo nativo (`first-run-pick-data-folder`);
   a pasta da matéria escolhida no seletor nasce do diálogo
   (`first-run-resolve-picked-folder`, sem caminho vindo do renderer); o
   arrasto chega como `{paths}` montado no preload a partir de `File`
   (`webUtils.getPathForFile`), nunca como string solta. Fora disso, recusa. */
/**
 * @param {{registrar:{handle:Function}, dialog:{showOpenDialog:Function}, win:()=>any,
 *   message:(key:string,args?:object)=>string, allowSender:(event:any)=>boolean,
 *   defaults:()=>{dataFolder:string,obsidianVault:string}}} deps
 * @returns {{register:()=>void, rememberDataFolder:(value:unknown)=>void}}
 * @example const firstRunHost=createFirstRunHost({registrar,dialog,win:()=>win,message,allowSender:trustedMainSender,defaults}); firstRunHost.register();
 */
function createFirstRunHost({registrar,dialog,win,message,allowSender,defaults}){
 const handedDataFolders=new Set();
 /* Fail-closed, no padrão dos outros hosts: sem `allowSender` do main
    (`trustedMainSender`), nenhum handler da primeira abertura responde. */
 const guardSender=event=>{
  if(typeof allowSender!=='function'||!allowSender(event))throw Error(message('err.ipc.senderDenied',{channel:'first-run'}));
 };
 const rememberDataFolder=value=>{
  if(typeof value==='string'&&value&&path.isAbsolute(value))handedDataFolders.add(path.resolve(value));
 };
 async function pickDirectory(){
  const result=await dialog.showOpenDialog(win(),{properties:['openDirectory']});
  return result.canceled?null:(result.filePaths?.[0]||null);
 }
 function register(){
  registrar.handle('first-run-defaults',event=>{
   guardSender(event);
   const facts=defaults();
   rememberDataFolder(facts?.dataFolder);rememberDataFolder(facts?.obsidianVault);
   return facts;
  });
  registrar.handle('first-run-pick-data-folder',async event=>{
   guardSender(event);
   const chosen=await pickDirectory();
   rememberDataFolder(chosen);
   return chosen;
  });
  registrar.handle('first-run-prepare',(event,folder)=>{guardSender(event);return {path:prepareDataFolder(folder,handedDataFolders)};});
  registrar.handle('first-run-resolve-drop',(event,payload)=>{
   guardSender(event);
   if(!payload||typeof payload!=='object'||Array.isArray(payload)||!Array.isArray(payload.paths))throw Error(message('err.firstrun.dropPdfs'));
   return resolveDrop(payload.paths);
  });
  registrar.handle('first-run-resolve-picked-folder',async event=>{
   guardSender(event);
   const chosen=await pickDirectory();
   return chosen?resolveDrop([chosen]):null;
  });
 }
 return {register,rememberDataFolder};
}

module.exports={resolveDrop,suggestedDataFolder,prepareDataFolder,createFirstRunHost,MAX_PATHS};
