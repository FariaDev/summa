// @ts-check
'use strict';

const crypto=require('node:crypto');
const fs=require('node:fs');
const conversations=require('./src/agents/conversations.cjs');
const free=require('./free-workspaces.cjs');
const {formatSessionLabel}=require('./lib.cjs');
const {cleanStudy}=require('./study.cjs');
const {deskLayout}=require('./state-adapter.cjs');
const {sanitizeCourseState}=require('./desk-state-sanitize.cjs');
const {restoreQuadro}=require('./src/study/quadro/quadro-state.mjs');

/** @typedef {{id: string, name: string, path: string, kind: string}} FreePdfMaterial */

/**
 * Lista em ordem de entrada os materiais ainda disponíveis no Quadro.
 * @param {FreePdfMaterial[]} materials
 * @returns {FreePdfMaterial[]}
 * @example availableFreeMaterials(record.materials)
 */
function availableFreeMaterials(materials){
 return materials.filter(material=>fs.existsSync(material.path));
}

/* Sessões da aba Livre (workspace virtual `mesa-free`, #43 fase 2: saiu do
   main.cjs). Cada conversa Livre tem workspace próprio no store
   (`free-workspaces.cjs`): título/rascunho/materiais/nativePath ficam lá;
   layout, estudo e rotações ficam por sessão em `desk.json`
   (`state.free.sessions`). A sessão ativa é sempre um `sessionId` do store;
   `session` é o caminho nativo (descritor Claude/OpenCode; JSONL Pi antigo só
   para leitura). */

/**
 * Cria o host das sessões Livre sobre o estado vivo do main.
 * Devolve registros, hidratação, persistência e listagem das sessões Livre.
 * @param {{live: import('./main.cjs').DeskLive, runtime: string, FREE_ID: string,
 *   ggb: import('./types/main-hosts').GeogebraHost,
 *   engine: import('./types/main-hosts').TutorEngineHost['engine'],
 *   defaultEngine: import('./types/main-hosts').TutorEngineHost['defaultEngine'],
 *   visibleEngines: () => string[],
 *   previewFile: import('./types/main-hosts').TutorEngineHost['previewFile'],
 *   listActivities?: (conversationId: string) => {id: string, pieceCallId?: string}[]}} options
 * @example const {ensureFreeRecord,hydrateFreeRecord}=createFreeSessionHost({live,runtime,FREE_ID,ggb,engine,defaultEngine,visibleEngines,previewFile});
 */
function createFreeSessionHost({live,runtime,FREE_ID,ggb,engine,defaultEngine,visibleEngines,previewFile,listActivities=()=>[]}){
 function isPromotedRecord(record){return !!(record&&record.promotion&&record.promotion.status==='promoted');}
 function freeRecordForToken(file){
  if(typeof file!=='string'||!file)return null;
  for(const record of free.listWorkspaces(runtime))if(record.nativePath&&record.nativePath===file)return record;
  const prefix='free-session:';
  if(file.startsWith(prefix))return free.findWorkspace(runtime,file.slice(prefix.length));
  return null;
 }
 /* Motor da conversa Livre nova: só o motor visível neste release (#721);
    fora da vista (o Claude em produção) cai no motor padrão do release. */
 const freeEngine=chosen=>visibleEngines().includes(chosen)?chosen:defaultEngine();
 function newFreeNativePath(engine,extra={}){return conversations.createNativeConversation({runtime,courseId:FREE_ID,engine:freeEngine(engine),...extra});}
 function ensureFreeNativePath(record){
  if(record.nativePath)return record;
  const native=newFreeNativePath(defaultEngine());
  free.setNativePath(runtime,record.id,native);
  return free.findWorkspace(runtime,record.id)||record;
 }
 /* Sessão Pi antiga não vira a ativa ao abrir o Livre, e o registro dela não é
    tocado: é ele que a mantém na lista, aberta só para leitura. O mesmo vale
    para o Claude, que está no código mas fora da vista (3ª revisão do release). */
 function usableNativePath(file){
  if(!file)return false;
  try{return visibleEngines().includes(engine(file));}catch{return true;}
 }
 /* Cria workspace + caminho nativo + entrada de layout. Não hidrata: quem chama
    decide quando a sessão vira a ativa. */
 function createFreeRecord(engine=defaultEngine(),extra={}){
  const id=crypto.randomUUID();
  free.ensureWorkspace(runtime,{sessionId:id,title:free.defaultTitle()});
  const nativePath=newFreeNativePath(engine,extra);
  free.setNativePath(runtime,id,nativePath);
  const sessions={...(live.state.free?.sessions||{}),[id]:{nativePath,engine:freeEngine(engine),draft:'',study:{title:'',xopp:''}}};
  live.state.free={activeId:id,sessions};
  return free.findWorkspace(runtime,id);
 }
 /* Sessão ativa ao abrir o Livre: a última usada; senão a que casa com o
    `session` salvo; senão a mais recente; senão uma nova. Promovidas ficam de
    fora — não podem continuar nos dois escopos. */
 function ensureFreeRecord(){
  const list=free.listWorkspaces(runtime).filter(record=>!isPromotedRecord(record));
  let record=list.find(entry=>entry.id===live.state.free?.activeId)||list.find(entry=>entry.nativePath&&entry.nativePath===live.state.session)||list[0]||null;
  if(record&&!record.nativePath)record=ensureFreeNativePath(record);
  if(record&&usableNativePath(record.nativePath))return record;
  return list.find(entry=>usableNativePath(entry.nativePath))||createFreeRecord();
 }
 function createFreeSession(engine,extra={}){const record=createFreeRecord(engine,extra);hydrateFreeRecord(record);return record;}
 function freeEntryOf(id){return (live.state.free&&live.state.free.sessions&&live.state.free.sessions[id])||{};}
 function restoreFreeQuadro(record,materials,readerPath){
  const remembered=live.state.quadro?.[`free:${record.id}`]?.open||'';
  let pieces=[];
  try{
   if(record.nativePath)pieces=[...new Set(listActivities(record.nativePath).reverse()
    .filter(item=>item.pieceCallId).map(item=>item.id))].map(id=>({id}));
  }catch{/* Um índice de atividades ilegível não impede abrir os PDFs. */}
  return restoreQuadro([...materials,...pieces],remembered,remembered.startsWith('act-')?undefined:readerPath);
 }
 function hydrateFreeRecord(record){
  const entry=freeEntryOf(record.id);
  const saved=sanitizeCourseState(entry);
  const layout=deskLayout({...saved,theme:live.state.theme});
  const pdfs=(saved.pdfs||[]).slice(),key=`free:${record.id}`;
  const materials=availableFreeMaterials(record.materials);
  const remembered=live.state.quadro?.[key];
  const quadro=restoreFreeQuadro(record,materials,remembered?undefined:pdfs[0]?.path);
  const selected=materials.find(material=>material.id===quadro.open);
  if(selected&&selected.path!==pdfs[0]?.path)pdfs[0]={path:selected.path,page:1,zoom:1};
  else if(!selected&&pdfs[0]?.path&&!fs.existsSync(pdfs[0].path))pdfs[0]={path:'',page:1,zoom:1};
  live.state={...live.state,
   pdfs,quadro:{...live.state.quadro,[key]:quadro},
   pdfRotations:saved.pdfRotations||{},
   referenceVisible:layout.referenceVisible,
   chatWidth:layout.chatWidth,
   calcHeight:layout.calcHeight,
   pdfSplit:layout.pdfSplit,
   draft:typeof entry.draft==='string'?entry.draft:(record.draft||''),
   theme:layout.theme,
   study:cleanStudy(saved.study||{}),
   ggbBase64:typeof saved.ggbBase64==='string'?saved.ggbBase64:''};
  let kind='pi';
  try{kind=record.nativePath?engine(record.nativePath):'pi';}catch{/* descritor ilegível: segue como Pi */}
  live.state.free={...(live.state.free||{}),activeId:record.id,sessions:{...(live.state.free?.sessions||{}),[record.id]:{...entry,nativePath:record.nativePath||entry.nativePath||'',engine:entry.engine||kind}} };
  live.freeSessionId=record.id;
  live.session=record.nativePath||live.session;
  ggb.resetRestored();
 }
 /* Grava o rascunho/nativePath no store e o layout por sessão no desk.json. O
    título só muda no `free-rename`. */
 function persistFreeSession(){
  if(!live.freeSessionId)return;
  const current=free.findWorkspace(runtime,live.freeSessionId);
  if(!current)return;
  let record=current;
  const draft=free.cutDraft(typeof live.state.draft==='string'?live.state.draft:'');
  const native=live.session||record.nativePath;
  if(record.draft!==draft||(native&&record.nativePath!==native)){
   try{record=free.updateWorkspace(runtime,live.freeSessionId,{draft,nativePath:native},{expectRev:record.rev});}
   catch(error){
    if(error&&error.code==='STALE')record=free.findWorkspace(runtime,live.freeSessionId)||record;
    else throw error;
   }
  }
  let kind='pi';
  try{kind=engine(record.nativePath||live.session);}catch{/* descritor ilegível: segue como Pi */}
  const key=`free:${record.id}`;
  const quadro=restoreFreeQuadro(record,availableFreeMaterials(record.materials),live.state.pdfs?.[0]?.path);
  live.state.quadro={...live.state.quadro,[key]:quadro};
  const entry={...freeEntryOf(live.freeSessionId),nativePath:record.nativePath||native||'',engine:kind,draft,pdfs:live.state.pdfs||[],pdfRotations:live.state.pdfRotations||{},study:cleanStudy(live.state.study),referenceVisible:live.state.referenceVisible,chatWidth:live.state.chatWidth,calcHeight:live.state.calcHeight,pdfSplit:live.state.pdfSplit,ggbBase64:typeof live.state.ggbBase64==='string'?live.state.ggbBase64:''};
  live.state.free={...(live.state.free||{}),activeId:live.freeSessionId,sessions:{...(live.state.free?.sessions||{}),[live.freeSessionId]:entry}};
 }
 function freeSessionList(){
  return free.listWorkspaces(runtime).map(record=>{
   const path=record.nativePath;
   if(!path)return null;
   let kind;
   try{kind=conversations.conversationEngine(path,{runtime});}catch{kind='pi';}
   const started=Date.parse(record.createdAt)||Date.parse(record.updatedAt)||Date.now();
   let preview='';
   try{preview=fs.existsSync(path)?previewFile(path):'';}catch{/* sem prévia: o rótulo cai para a data */}
   const promoted=isPromotedRecord(record);
   const shownTitle=record.title===free.defaultTitle()?live.languageHost.t('free.title.placeholder'):record.title;
   const label=shownTitle||formatSessionLabel({path,started,preview});
   let lineage={};
   if(conversations.NATIVE_ENGINES.includes(kind))try{const meta=conversations.conversationMetadata(path,{runtime});lineage={...(meta.origin?{origin:meta.origin}:{}),...(meta.handoff?{handoff:meta.handoff}:{})};}catch{/* descritor ilegível segue sem linhagem */}
   return {path,started,preview,engine:kind,label,promoted,promotedCourseId:promoted?record.promotion.courseId:'',...lineage};
  }).filter(Boolean).sort((a,b)=>(b.started||0)-(a.started||0));
 }
 function freeWorkspacePayload(record){
  if(record){
   const workspace=free.workspacePayload(record);
   return {...workspace,materials:availableFreeMaterials(workspace.materials),quadroOpen:live.state.quadro?.[`free:${record.id}`]?.open||''};
  }
  return {kind:'free',id:FREE_ID,sessionId:'',title:free.defaultTitle(),materials:[],promotedCourseId:''};
 }
 /* Material recém-importado/gerado aparece no PRIMEIRO leitor antes do
    initialData (o `loadCourse` do renderer abre o que está em `state.pdfs`); o
    segundo leitor e o resto do layout ficam intocados. */
 function focusFreeMaterial(material,index=0){
  if(!material||typeof material.path!=='string'||!material.path)return;
  const current=Array.isArray(live.state.pdfs)?live.state.pdfs:[null,null];
  const first={path:material.path,page:1,zoom:1,rotation:0,scrollX:0,scrollY:0,invert:false,minimized:false};
  const next=current.slice(0,2);next[index]=first;
  live.state={...live.state,pdfs:next};
  const entry=live.state.quadro?.[`free:${live.freeSessionId}`];
  if(index===0&&entry)entry.open='';
 }
 function applyFreeCourse(){
  live.courseId=FREE_ID;live.course='';
  const record=ensureFreeRecord();
  hydrateFreeRecord(record);
 }
 return {isPromotedRecord,freeRecordForToken,ensureFreeNativePath,ensureFreeRecord,createFreeSession,freeEntryOf,hydrateFreeRecord,persistFreeSession,freeSessionList,freeWorkspacePayload,focusFreeMaterial,applyFreeCourse};
}

module.exports={createFreeSessionHost};
