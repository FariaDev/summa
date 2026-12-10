// @ts-check
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {linuxXournalPath}=require('./src/xournal-path.mts');
const {recoverCorruptConfigText}=require('./src/config-salvage.mts');
const {atomicWrite,renameWithWindowsRetry}=require('./json-file.cjs');

// Núcleos provados: core/library.bend (escolha dos PDFs) e core/config.bend
// (normalização da configuração). A ponte manda fatos (Maybe/Bool) e o núcleo
// decide — inclusive os defaults e cada herança de slot de painel. I/O e o
// casamento sem acento (nameMatches) continuam aqui. Regerar com
// `npm run build:bend` depois de mexer no core.
const libraryCore=require('./src/generated/library.core.js');
const core=libraryCore.default||libraryCore;
const configCore=require('./src/generated/config.core.js').default;

function toCoreList(items,convert){
 let out={$:'Nil'};
 for(let i=items.length-1;i>=0;i--)out={$:'Con',head:convert(items[i]),tail:out};
 return out;
}

function coreListToArray(node){
 const out=[];
 for(let current=node;current&&current.$==='Con';current=current.tail)out.push(current.head);
 return out;
}

const HOME_VAULT=path.join(os.homedir(),'Documents','Obsidian Vault');

/* Raiz do clone de origem: `install-source.json` (gravado pelo install-app no
   bundle) ou, rodando de fonte, o pai de desk/. Não presume que o repo está
   dentro do vault. */
function installRoot(dir=__dirname){
 try{const s=JSON.parse(fs.readFileSync(path.join(dir,'install-source.json'),'utf8'));if(s&&typeof s.path==='string'&&s.path)return s.path;}catch{}
 return path.resolve(dir,'..');
}

/**
 * O código roda de um clone (ou da pasta do zip)? No app instalado pelo `.exe`
 * não há `desk/` acima do payload (#119).
 * @param {string} [dir] pasta do payload
 * @returns {boolean}
 * @example hasSourceTree('C:\\Users\\ana\\summa\\desk') // true
 */
function hasSourceTree(dir=__dirname){
 return fs.existsSync(path.join(installRoot(dir),'desk','package.json'));
}

/**
 * Runtime da instalação por clone que o `.exe` substituiu (#119). O instalador
 * guarda a origem antiga em `previous-install-source.json`; sem isso, quem nunca
 * salvou a config abriria sem as sessões que continuam na pasta do clone.
 * @param {string} [dir] pasta do payload
 * @returns {string} caminho do runtime antigo, ou vazio
 * @example legacyCloneRuntime('C:\\Users\\ana\\AppData\\Local\\Programs\\Summa\\resources\\app')
 */
function legacyCloneRuntime(dir=__dirname){
 try{
  const source=JSON.parse(fs.readFileSync(path.join(dir,'previous-install-source.json'),'utf8'));
  const runtime=path.join(String(source.path),'desk','.runtime');
  return source.path&&fs.existsSync(runtime)?runtime:'';
 }catch{return '';}
}

/**
 * Runtime inicial de uma config nova. Vazio faz o app usar a pasta de dados do
 * usuário: dentro da pasta instalada, as sessões sumiriam na atualização (#119).
 * @param {string} [dir] pasta do payload
 * @returns {string}
 * @example seedRuntimePath('/home/ana/summa/desk') // '/home/ana/summa/desk/.runtime'
 */
function seedRuntimePath(dir=__dirname){
 return hasSourceTree(dir)?path.join(installRoot(dir),'desk','.runtime'):legacyCloneRuntime(dir);
}

// Fatos para o núcleo: `None` = ausente/inválido (o núcleo usa o default);
// `Some(String(v))` = valor de verdade (o núcleo apara e decide).
const none={$:'None'},some=value=>({$:'Some',value});
const stringFact=value=>value?some(String(value)):none;
const boolFact=value=>typeof value==='boolean'?some(value):none;

/* Abas que a pessoa pode esconder (#326), na ordem da barra. */
const DESK_TAB_FLAGS=['notebookTab','geogebraTab','booksTab','freeTab','planTab'];

function deskFacts(raw){
 if(!raw||typeof raw!=='object')return none;
 return some({
  $:'DeskFacts',
  title:stringFact(raw.title),
  calculator:boolFact(raw.calculator),
  xournal:boolFact(raw.xournal),
  conferir:boolFact(raw.conferir),
  refsToggle:boolFact(raw.refsToggle),
  endDay:boolFact(raw.endDay),
  studyContext:boolFact(raw.studyContext),
  ...Object.fromEntries(DESK_TAB_FLAGS.map(key=>[key,boolFact(raw[key])])),
  panels:toCoreList(Array.isArray(raw.panels)?raw.panels:[],panel=>{
   const p=panel&&typeof panel==='object'?panel:{};
   return {
    $:'PanelFacts',
    label:stringFact(p.label),
    prefer:toCoreList(Array.isArray(p.prefer)?p.prefer:[],value=>String(value||'')),
    toggle:stringFact(p.toggle)
   };
  })
 });
}

const fromDesk=desk=>({
 title:desk.title,calculator:desk.calculator,xournal:desk.xournal,conferir:desk.conferir,
 refsToggle:desk.refsToggle,endDay:desk.endDay,studyContext:desk.studyContext,
 ...Object.fromEntries(DESK_TAB_FLAGS.map(key=>[key,desk[key]])),
 panels:coreListToArray(desk.panels).map(p=>({label:p.label,prefer:coreListToArray(p.prefer),toggle:p.toggle}))
});

const fromConfig=(config,colors=new Map())=>({
 vaultPath:config.vaultPath,runtimePath:config.runtimePath,piPath:config.piPath,claudePath:config.claudePath,xournalPath:config.xournalPath,opencodePath:config.opencodePath,
 courses:coreListToArray(config.courses).map(c=>({id:c.id,name:c.name,path:c.path,...(colors.get(c.id)?{color:colors.get(c.id)}:{})})),
 hiddenCourses:coreListToArray(config.hiddenCourses).map(h=>({id:h.id,path:h.path})),
 desk:fromDesk(config.desk)
});

/* Cor opcional por matéria (#166): `#rrggbb` no config.json vira a cor do
   ícone na biblioteca de cadernos. O campo não tem default — sem ele, a
   matéria continua no cinza de hoje (regra inviolável do AGENTS.md). Valor
   inválido é ignorado com aviso, e a matéria fica como estava. */
const COURSE_COLOR=/^#[0-9a-f]{6}$/i;

function courseColorValue(value){
 if(typeof value!=='string')return '';
 const color=value.trim().toLowerCase();
 return COURSE_COLOR.test(color)?color:'';
}

/* O mesmo id que o núcleo deriva: `id` cru com trim ou, sem ele, o basename
   do path. Assim a cor casa com a matéria depois do filtro do núcleo. */
function rawCourseId(entry){
 const rawId=entry&&typeof entry==='object'?entry.id:undefined;
 if(rawId)return String(rawId).trim();
 const coursePath=entry&&typeof entry==='object'&&typeof entry.path==='string'?entry.path:'';
 return coursePath?path.basename(coursePath).trim():'';
}

function warnInvalidCourseColor(courseId,value){
 const received=(typeof value==='string'?value:String(value)).replace(/\s+/g,' ').slice(0,40);
 console.warn(`config.json: cor da matéria ${courseId||'(sem id)'} ignorada: recebido "${received}"; esperado #rrggbb`);
}

/* Matéria duplicada descartada pelo normalize (#706-3): o núcleo decide (a
   primeira ocorrência vence), a fronteira registra em JSON o que caiu e quem
   venceu. O main liga o setter ao `appendLog`; sem host (CLI/teste), o default
   avisa no stderr como `warnInvalidCourseColor`. */
let duplicateCourseLog=line=>console.warn(line);
function setDuplicateCourseLog(logLine){
 duplicateCourseLog=typeof logLine==='function'?logLine:line=>console.warn(line);
}

/* Índice por id e por path (#750): a busca linear anterior era O(n²) nesta
   varredura. O vencedor continua sendo o primeiro da lista: entre o dono
   do id e o dono do path, quem entrou antes vence. */
function logDroppedDuplicateCourses(rawCourses){
 const porId=new Map(),porPath=new Map();
 let ordem=0;
 for(const entry of rawCourses){
  if(!entry||typeof entry!=='object')continue;
  const id=rawCourseId(entry);
  const coursePath=typeof entry.path==='string'?entry.path.trim():'';
  if(!id||!coursePath)continue;
  const candidatos=[porId.get(id),porPath.get(coursePath)].filter(Boolean).sort((a,b)=>a.ordem-b.ordem);
  const winner=candidatos[0];
  if(winner){
   duplicateCourseLog(JSON.stringify({event:'config.courseDuplicateDropped',discarded:{id,path:path.basename(coursePath)},kept:{id:winner.id,path:path.basename(winner.path)}}));
   continue;
  }
  const kept={id,path:coursePath,ordem:ordem++};
  porId.set(id,kept);porPath.set(coursePath,kept);
 }
}

function courseColors(rawCourses){
 const colors=new Map();
 for(const entry of Array.isArray(rawCourses)?rawCourses:[]){
  const raw=entry&&typeof entry==='object'?entry.color:undefined;
  if(raw===undefined||raw===null||raw==='')continue;
  const id=rawCourseId(entry);
  const color=courseColorValue(raw);
  if(color){if(id)colors.set(id,color);}
  else warnInvalidCourseColor(id,raw);
 }
 return colors;
}

function defaultDesk(){return fromDesk(configCore.defaultDesk());}

function normalizeDesk(raw){return fromDesk(configCore.normalizeDesk(deskFacts(raw)));}


function normalize(raw={}){
 const rawCourses=Array.isArray(raw.courses)?raw.courses:[];
 logDroppedDuplicateCourses(rawCourses);
 return fromConfig(configCore.normalize({
  $:'ConfigFacts',
  vaultPath:stringFact(raw.vaultPath),
  runtimePath:stringFact(raw.runtimePath),
  piPath:stringFact(raw.piPath),
  claudePath:stringFact(raw.claudePath),
  xournalPath:stringFact(raw.xournalPath),
  opencodePath:stringFact(raw.opencodePath),
  courses:toCoreList(rawCourses,entry=>{
   const c=entry&&typeof entry==='object'?entry:{};
   const p=typeof c.path==='string'?c.path:'';
   return {$:'CourseFacts',id:stringFact(c.id),name:stringFact(c.name),path:stringFact(c.path),base:p?some(path.basename(p)):none};
  }),
  hiddenCourses:toCoreList(Array.isArray(raw.hiddenCourses)?raw.hiddenCourses:[],entry=>{
   const h=entry&&typeof entry==='object'?entry:{};
   return {$:'HiddenCourseFacts',id:stringFact(h.id),path:stringFact(h.path)};
  }),
  desk:deskFacts(raw.desk)
 }),courseColors(rawCourses));
}

/* JSON.parse rejeita o BOM que editores gravaram na primeira posição;
   config com BOM é válida, não corrompida (#664). */
function parseConfigJson(text){
 return JSON.parse(String(text).replace(/^\uFEFF/,''));
}

function readConfig(file){
 try{return normalize(parseConfigJson(fs.readFileSync(file,'utf8')));}catch{return null;}
}

/* #664: escrita pelo temporário ao lado + rename — quem lê o config.json
   durante a gravação vê o arquivo antigo inteiro ou o novo inteiro, nunca
   o truncado de uma queda de energia no meio. */
function writeConfig(file,config){
 atomicWrite(file,JSON.stringify(normalize(config),null,2)+'\n');
}

/**
 * Arquivo de config que existe mas não lê como config: renomeia para
 * `config.json.corrompido-<data>` (sufixo `-2`, `-3`… se o nome já existir)
 * e devolve o nome da cópia. Ausente ou válido devolve ''. Sem a cópia,
 * ressemear por cima destruiria vaultPath, matérias e ajustes (#664).
 * @param {string} file caminho do config.json
 * @param {{platform?: string, rename?: (from: string, to: string) => void, wait?: (ms: number) => void, now?: Date}} [deps]
 * @returns {string} nome da cópia na mesma pasta, ou ''
 * @example quarantineCorruptConfig('/dados/config.json') // 'config.json.corrompido-2026-12-08'
 */
function quarantineCorruptConfig(file,{platform,rename,wait,now=new Date()}={}){
 if(!fs.existsSync(file))return '';
 /* Só objeto puro vale como config: `[]`, `42` ou `"texto"` normalizariam
    para os defaults e seriam sobrescritos no primeiro Salvar (#664). */
 let parsed=null;
 try{parsed=parseConfigJson(fs.readFileSync(file,'utf8'));}catch{/* ilegível: parsed segue null */}
 if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
  try{normalize(parsed);return '';}catch{/* ilegível como config: quarentena abaixo */}
 }
 const stamp=now.toISOString().slice(0,10);
 let target=`${file}.corrompido-${stamp}`;
 for(let n=2;fs.existsSync(target);n++)target=`${file}.corrompido-${stamp}-${n}`;
 try{renameWithWindowsRetry(file,target,{platform,rename,wait});}
 catch(error){
  if(error&&typeof error==='object'&&error.code==='ENOENT')return '';/* outra abertura já moveu o ilegível: converge sem cópia nova */
  const code=error&&typeof error==='object'&&'code' in error?String(error.code):String(error);
  throw new Error(`config.json ilegível: recebido erro ${code} ao guardar a cópia; esperado renomear para ${path.basename(target)} antes de ressemear — nada foi sobrescrito`);
 }
 return path.basename(target);
}

/**
 * Cópia de quarentena mais nova ao lado do config, lida do disco: o aviso do
 * boot deriva dela (config ausente + cópia presente), então sobrevive a
 * fechar a primeira abertura no meio e a instâncias que saem pela trava —
 * e para sozinho quando a config nova é salva (#664).
 * @param {string} file caminho do config.json
 * @returns {string} nome da cópia mais nova na mesma pasta, ou ''
 * @example newestCorruptConfigBackup('/dados/config.json') // 'config.json.corrompido-2026-12-08'
 */
function newestCorruptConfigBackup(file){
 let names;
 try{names=fs.readdirSync(path.dirname(file));}catch{return '';}
 const prefix=`${path.basename(file)}.corrompido-`;
 const hits=names.filter(name=>name.startsWith(prefix));
 /* A mais nova é a de data maior e, no mesmo dia, a de sufixo numérico maior
    (#743-F2): como texto, `-10` perdia para `-9` — e é desta cópia que o
    boot recupera o dado, então a escolha errada recuperava o cofre velho. */
 /** @param {string} name @returns {[string, number]} */
 const order=name=>{
  const match=/^(\d{4}-\d{2}-\d{2})(?:-(\d+))?$/.exec(name.slice(prefix.length));
  return match?[match[1],Number(match[2]||1)]:['',0];
 };
 hits.sort((a,b)=>{
  const [dateA,numberA]=order(a),[dateB,numberB]=order(b);
  return dateA<dateB?-1:dateA>dateB?1:numberA-numberB;
 });
 return hits.length?hits[hits.length-1]:'';
}

/**
 * Cru recuperável da cópia em quarentena mais nova ao lado do config (#684):
 * o boot lê da cópia — nunca do arquivo no lugar — então o original fica
 * intacto até existir a cópia, e reler a mesma cópia dá o mesmo cru.
 * @param {string} file caminho do config.json
 * @returns {Record<string, unknown>|null} cru recuperado, ou null sem cópia legível
 * @example recoverCorruptConfigBackup('/dados/config.json') // {vaultPath:'/cofre'}
 */
function recoverCorruptConfigBackup(file){
 const backup=newestCorruptConfigBackup(file);
 if(!backup)return null;
 try{return recoverCorruptConfigText(fs.readFileSync(path.join(path.dirname(file),backup),'utf8'));}
 catch{return null;}
}

function homeVaultExists(){return fs.existsSync(path.join(HOME_VAULT,'Courses'));}

// Xournal++: .app no macOS; .exe nos caminhos comuns do Windows (semeia só se existir).
function detectXournalPath(){
 if(process.platform==='linux')return linuxXournalPath();
 if(process.platform==='darwin')return fs.existsSync('/Applications/Xournal++.app')?'/Applications/Xournal++.app':'';
 if(process.platform==='win32'){
  const candidates=[
   process.env.ProgramFiles?path.join(process.env.ProgramFiles,'Xournal++','bin','xournalpp.exe'):null,
   process.env.LOCALAPPDATA?path.join(process.env.LOCALAPPDATA,'Programs','Xournal++','bin','xournalpp.exe'):null
  ];
  return candidates.find(p=>p&&fs.existsSync(p))||'';
 }
 return '';
}

/* #584: o seed NÃO adota o cofre do Obsidian do HOME. Quem usa o Obsidian para
   outra coisa ganhava o próprio cofre como pasta da Summa sem escolher, e foi
   por esse caminho que agentes de teste leram o cofre real (#571). O cofre
   existente vira uma opção na primeira abertura (`first-run-defaults`), nunca
   um default. Quem já tem `config.json` com `vaultPath` não muda. */
/** @param {{runtimePath?: any}} [options] */
function seedConfig({runtimePath}={}){
 return normalize({
  vaultPath:'',
  runtimePath:runtimePath||seedRuntimePath(),
  piPath:'',
  xournalPath:detectXournalPath(),
  courses:[]
 });
}

function needsSetup(config,courses){
 const usable=!!(config?.vaultPath&&fs.existsSync(config.vaultPath));
 return configCore.needsSetup(usable,toCoreList(courses||[],c=>({$:'Course',id:c.id,name:c.name,path:c.path})));
}

function nameMatches(name,needles){
 if(!needles?.length)return false;
 const n=String(name||'').normalize('NFD').toLowerCase();
 return needles.some(k=>k&&n.includes(String(k).normalize('NFD').toLowerCase()));
}

function pickPdfs(library,panels){
 const list=library||[];
 const specs=panels?.length?panels:defaultDesk().panels;
 const prefers=specs.map(p=>p.prefer||[]);
 // Máscara por índice espelhando o `used` por path de antes: entrada nula
 // nunca é candidata e, escolhido um path, todas as ocorrências dele saem.
 let mask=list.map(entry=>!entry);
 const picked=[];
 for(const [index,panel] of specs.entries()){
  const others=prefers.filter((_,i)=>i!==index).flat();
  const facts=toCoreList(list,entry=>({
   $:'Match',
   self:!!nameMatches(entry&&entry.name,panel.prefer||[]),
   other:!!nameMatches(entry&&entry.name,others)
  }));
  const step=/** @type {any} */ (core).pickStep(facts,toCoreList(mask,value=>value));
  let hit=null;
  if(step.at&&step.at.$==='Some'){
   const entry=list[Number(step.at.value)];
   if(entry){
    hit=entry;
    const path=entry.path;
    mask=coreListToArray(step.used);
    for(let i=0;i<list.length;i++)if(list[i]&&list[i].path===path)mask[i]=true;
   }
  }
  picked.push(hit);
 }
 return picked;
}

module.exports={HOME_VAULT,installRoot,hasSourceTree,legacyCloneRuntime,seedRuntimePath,defaultDesk,normalizeDesk,normalize,setDuplicateCourseLog,parseConfigJson,readConfig,writeConfig,quarantineCorruptConfig,newestCorruptConfigBackup,recoverCorruptConfigText,recoverCorruptConfigBackup,homeVaultExists,seedConfig,needsSetup,nameMatches,pickPdfs};
