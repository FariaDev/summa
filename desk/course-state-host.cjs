// @ts-check
'use strict';

const fs=require('node:fs');
const path=require('node:path');
const pending=require('./pending.cjs');
const resume=require('./resume.cjs');
const bookmarks=require('./bookmarks.cjs');
const review=require('./review.cjs');
const courseMaterials=require('./src/study-data/course-materials.cjs');
const materialModel=require('./material-model.cjs');
const free=require('./free-workspaces.cjs');
const chatState=require('./src/study-data/chat-state.cjs');
const {sessionStartedFromPath,formatSessionLabel}=require('./lib.cjs');
const {courseLibrary,withPdfFolders}=require('./courses.cjs');
const {needsSetup,normalize,pickPdfs}=require('./config.cjs');
const {releaseNotesVersion}=require('./src/desk-version.mts');
const {cleanStudy,authorizeRestoredStudy}=require('./study.cjs');
const {authorizeXopp}=require('./xopp-authorization.cjs');
const {deskLayout}=require('./state-adapter.cjs');
const {sanitizeCourseState}=require('./desk-state-sanitize.cjs');
const {historyMediaHostFor}=require('./history-media-host.cjs');
const {atomicWrite}=require('./json-file.cjs');
const {causeText}=require('./src/error-detail.mjs');

/* Falhas seguidas ao gravar o desk.json antes de avisar (#falhas item 1):
   três separa o bloqueio passageiro (antivírus/indexador segurando o arquivo
   recém-escrito, comum no Windows) da falha persistente (disco cheio,
   permissão), que é quando a pessoa precisa agir. */
const DESK_SAVE_FAILURES_BEFORE_NOTICE=3;

/* Matéria ativa e estado da mesa (#43 fase 2: saiu do main.cjs): troca de
   matéria, persistência do desk.json, sessões da matéria, registros de
   retomada/favoritos/caderno e o payload inicial do renderer. O estado vivo
   (matéria, sessão, estado) continua no main e chega pelo `live`. */

/**
 * Cria as operações de matéria e estado sobre o `live` do main.
 * Recebe o `live`, caminhos e conjuntos de autorização do main e as funções dos
 * hosts do tutor e da aba Livre que o estado consulta; devolve persist,
 * applyCourse, initialData e os demais payloads da matéria.
 * @param {{live: import('./main.cjs').DeskLive, runtime: string, FREE_ID: string, stateFile: string,
 *   courseStates: Record<string, import('./types/desk-state').CourseState>,
 *   allowed: Set<string>, pdfGrants: import('./pdf-grants.cjs').PdfGrants, allowedXopp: Set<string>,
 *   ggb: import('./types/main-hosts').GeogebraHost, ggbCache: import('./types/main-hosts').GgbCache,
 *   appendLog: import('./types/host-deps').AppendLog,
 *   onDeskSaveStuck?: (stuck: boolean) => void,
 *   previewFile: import('./types/main-hosts').TutorEngineHost['previewFile'],
 *   sessionInfo: import('./types/main-hosts').TutorEngineHost['sessionInfo'],
 *   conversationData: import('./types/main-hosts').TutorEngineHost['conversationData'],
 *   historyIdentity?: (history: {session?: string, messages?: unknown[], cards?: unknown[]}) => string,
 *   trimMessageImages?: (messages: any[], keep?: number) => any[],
 *   resumeSession: (file: string, courseId: string) => string,
 *   freeSessionList: import('./types/main-hosts').FreeSessionHost['freeSessionList'],
 *   persistFreeSession: import('./types/main-hosts').FreeSessionHost['persistFreeSession'],
 *   applyFreeCourse: import('./types/main-hosts').FreeSessionHost['applyFreeCourse'],
 *   freeWorkspacePayload: import('./types/main-hosts').FreeSessionHost['freeWorkspacePayload'],
 *   captureAvailable: () => boolean, deskVersionLabel: () => string}} options
 * @example const {persist,applyCourse,initialData}=createCourseStateHost({live,runtime,FREE_ID,stateFile,courseStates,...});
 */
function createCourseStateHost({live,runtime,FREE_ID,stateFile,courseStates,allowed,pdfGrants,allowedXopp,ggb,ggbCache,appendLog,onDeskSaveStuck=()=>{},previewFile,sessionInfo,conversationData,historyIdentity,trimMessageImages,resumeSession,freeSessionList,persistFreeSession,applyFreeCourse,freeWorkspacePayload,captureAvailable,deskVersionLabel}){
 function sessionStudy(file=live.session){return cleanStudy(courseStates[live.courseId]?.sessionStudies?.[file]||{});}
 function courseSessions(){
  if(live.courseId===FREE_ID)return freeSessionList();
  const map=new Map();
  for(const s of courseStates[live.courseId]?.sessions||[]){
   if(s?.path&&fs.existsSync(s.path))map.set(s.path,{path:s.path,started:s.started||sessionStartedFromPath(s.path),preview:s.preview||''});
  }
  if(live.session){
   const prev=map.get(live.session);
   const exists=fs.existsSync(live.session);
   map.set(live.session,{path:live.session,started:prev?.started||sessionStartedFromPath(live.session)||Date.now(),preview:prev?.preview||(exists?previewFile(live.session):'')});
  }
  return [...map.values()].map(s=>({...s,...sessionInfo(s.path)})).sort((a,b)=>(b.started||0)-(a.started||0)).map(s=>({...s,label:formatSessionLabel(s)}));
 }
 function rememberSession(){
  if(!live.session)return;
  const list=(courseStates[live.courseId]?.sessions||[]).filter(s=>s.path&&s.path!==live.session&&fs.existsSync(s.path));
  list.push({path:live.session,started:sessionStartedFromPath(live.session)||Date.now(),preview:fs.existsSync(live.session)?previewFile(live.session):''});
  courseStates[live.courseId]={...(courseStates[live.courseId]||{}),sessions:list};
 }
 function persist(force=false){
  if(live.freeMutation&&!force){live.deferredPersist=true;return;}
  if(live.courseId===FREE_ID){
   /* O store é um arquivo externo: um workspace.json ilegível não pode derrubar
      o save do app inteiro — o erro fica no log e o boot/`recover` cuida. */
   try{persistFreeSession();}catch(error){appendLog('free',`persist da sessão Livre falhou: ${error.message}`);}
  }else if(live.courseId){
   const previous=courseStates[live.courseId]||{};
   const sessionStudies={...(previous.sessionStudies||{}),[live.session]:cleanStudy(live.state.study)};
   const sessionLayouts={...(previous.sessionLayouts||{}),[live.session]:chatState.capture({...live.state,study:cleanStudy(live.state.study)})};
   courseStates[live.courseId]={pdfs:live.state.pdfs,materialFolders:live.state.materialFolders||{},referenceVisible:live.state.referenceVisible,chatWidth:live.state.chatWidth,calcHeight:live.state.calcHeight,pdfSplit:live.state.pdfSplit,draft:live.state.draft,study:cleanStudy(live.state.study),pdfRotations:live.state.pdfRotations||{},studyPlan:live.state.studyPlan,passivityDismissals:previous.passivityDismissals,sessionStudies,sessionLayouts,session:live.session,sessions:courseSessions()};
   ggbCache.persist(live.courseId,typeof live.state.ggbBase64==='string'?live.state.ggbBase64:'');
  }
  persistDeskPayload();
 }
 let deskSaveFailures=0;
 let deskSaveStuckWarned=false;
 function persistDeskPayload(){
  const payload=deskPayload();
  if(payload===live.lastPersist)return;
  /* Escrita atômica (#falhas, cenário 3/5): temporário + rename, como o
     config — disco cheio no meio nunca trunca o desk.json. O payload só é
     marcado como gravado depois do sucesso: se a escrita falha (disco cheio,
     runtime removido), o próximo persist tenta de novo em vez de perder
     aquela versão do estado em silêncio; a falha fica no log do host.
     Repetição seguida vira UM aviso persistente (item 1), limpo no sucesso. */
  try{atomicWrite(stateFile,payload);}
  catch(error){
   appendLog('desk',`desk.json não gravado: ${causeText(error)}`);
   deskSaveFailures+=1;
   if(deskSaveFailures>=DESK_SAVE_FAILURES_BEFORE_NOTICE&&!deskSaveStuckWarned){deskSaveStuckWarned=true;onDeskSaveStuck(true);}
   return;
  }
  live.lastPersist=payload;
  deskSaveFailures=0;
  if(deskSaveStuckWarned){deskSaveStuckWarned=false;onDeskSaveStuck(false);}
 }
 /**
  * Fixa o destino da captura antes de consultar o applet.
  * @example const target=captureGgbSnapshotTarget(); target.save(snapshot);
  */
 function captureGgbSnapshotTarget(){
  const {courseId,freeSessionId}=live;
  const inFree=courseId===FREE_ID;
  return {key:JSON.stringify([courseId,inFree?freeSessionId:'']),save(/** @type {string} */ data){
   if(!courseId||(inFree&&!freeSessionId))return false;
   if(live.courseId===courseId&&(!inFree||live.freeSessionId===freeSessionId)){
    live.state.ggbBase64=data;persist();return true;
   }
   if(!inFree){ggbCache.persist(courseId,data);return true;}
   const entry=live.state.free?.sessions[freeSessionId];
   if(!entry)return false;
   entry.ggbBase64=data;
   if(live.freeMutation)live.deferredPersist=true;
   else persistDeskPayload();
   return true;
  }};
 }
 function allCourses(){
  return [{id:FREE_ID,name:free.freeCourseName(),kind:'free'},...live.courses.map(course=>({id:course.id,name:course.name,kind:'course'}))];
 }
 /* Payload do desk.json com um courseStates explícito (a promoção grava o
    estado da matéria nova ANTES do commit e restaura byte a byte em falha). */
 function deskPayload(states){
  return JSON.stringify({...live.state,ggbBase64:undefined,session:live.session,courseId:live.courseId,courseStates:states||courseStates,bounds:live.miniMode?.windowBounds()||(live.win&&!live.win.isDestroyed()?live.win.getBounds():live.state.bounds)});
 }
 function applyCourse(id){
  if(id===FREE_ID){applyFreeCourse();return;}
  const selected=live.courses.find(c=>c.id===id);
  live.courseId=selected?id:'';
  live.course=selected?.path||'';
  const saved=sanitizeCourseState(courseStates[live.courseId]);
  /* Matéria sumida não inventa conversa: mantém a atual até haver destino. */
  /* A abertura e a troca de matéria passam pela MESMA normalização (#93): um
     marcador Pi vazio de abertura antiga não ressuscita a sessão sem Pi. */
  if(live.courseId)live.session=resumeSession(saved.session,live.courseId);
  const restoredStudy=cleanStudy(saved.sessionStudies?.[live.session]||saved.study);
  const ggbSaved=ggbCache.read(live.courseId)||saved.ggbBase64||'';
  ggbCache.remember(live.courseId,ggbSaved);
  const layout=deskLayout({...saved,theme:live.state.theme});
  live.state={...live.state,pdfs:saved.pdfs||[],materialFolders:saved.materialFolders||{},pdfRotations:saved.pdfRotations||{},referenceVisible:layout.referenceVisible,chatWidth:layout.chatWidth,calcHeight:layout.calcHeight,pdfSplit:layout.pdfSplit,draft:layout.draft,theme:layout.theme,ggbBase64:ggbSaved,study:restoredStudy,studyPlan:saved.studyPlan};
  ggb.resetRestored();
 }
 /* O resume importado não pode conceder acesso a um caderno local. Só volta ao
    cartão um `.xopp` já autorizado, escolhido no estado da matéria ou dentro da
    pasta ativa; sem o arquivo, Retomar não o traz de volta. Nunca escreve. */
 function resumeXoppGranted(xopp){
  if(allowedXopp.has(xopp))return true;
  const saved=/** @type {{study?: {xopp?: string}, sessionStudies?: Record<string, {xopp?: string}>}|undefined} */ (courseStates[live.courseId]);
  if(saved?.study?.xopp===xopp||Object.values(saved?.sessionStudies||{}).some(study=>study?.xopp===xopp))return true;
  if(!live.course)return false;
  try{
   const value=fs.realpathSync.native(xopp),base=fs.realpathSync.native(live.course);
   return value===base||value.startsWith(base+path.sep);
  }catch{return false;}
 }
 function resumePayload(){
  const saved=resume.readResume(runtime,live.courseId);
  if(!saved)return null;
  const candidate=saved.xopp?cleanStudy({title:'',xopp:saved.xopp}).xopp:'';
  const xopp=candidate&&resumeXoppGranted(candidate)?candidate:'';
  if(xopp){authorizeXopp(allowedXopp,xopp);}
  return {...saved,xopp,pages:saved.pages.filter(ref=>allowed.has(ref.path))};
 }
 /* Favoritos nomeados da matéria ativa — só os documentos que a biblioteca (ou
    o estado) autoriza, como o resume faz com as páginas. O popover do leitor sai
    daqui. Nunca escreve. */
 /* Uma referência ausente continua visível: a questão e a tentativa ainda
    pertencem ao caderno, mesmo quando o PDF mudou de lugar. */
 function reviewPayload(){
  const course=live.courseId===FREE_ID?[]:review.annotateVisibility(review.readItems(runtime,live.courseId),allowed);
  const books=review.bookGroups(runtime).flatMap(group=>group.items.map(item=>({...item,
   refState:review.bookReferenceExists(runtime,group.courseId)?'ok':'missing'})));
  return [...course,...books];
 }
 function bookmarksPayload(){
  return bookmarks.readBookmarks(runtime,live.courseId).filter(item=>allowed.has(item.path));
 }
 /* Último modelo de PDF escolhido, por matéria e por sessão Livre — estado de
    interface (desk.json), fora do config.json. Só é lembrado ao SALVAR o PDF:
    Cancelar descarta a troca. */
 function pdfModelKey(){return live.courseId===FREE_ID?`free:${live.freeSessionId||''}`:`course:${live.courseId}`;}
 function lastPdfModel(){return live.state.pdfModels?.[pdfModelKey()]||null;}
 /** @param {{model?: string, options?: Record<string, any>}} [choice] */
 function rememberPdfModel({model,options}={}){
  if(!materialModel.isKnownModel(model))return;
  const id=materialModel.modelId(model),key=pdfModelKey();
  const next={...(live.state.pdfModels||{})};delete next[key];
  next[key]={model:id,options:materialModel.normalizeOptions(id,options)};
  live.state={...live.state,pdfModels:materialModel.sanitizeMemory(next)};
  persist();
 }
 function materialContext(){return live.courseId===FREE_ID?'':(live.courses.find(c=>c.id===live.courseId)?.name||'');}
 function coursePdfDraft(){try{return courseMaterials.getDraft(runtime,{courseId:live.courseId,session:live.session});}catch(error){appendLog('tutor-pdf',error.message);return null;}}
 /* Caderno que volta da bandeja/fila guardada precisa voltar à lista viva
    (`allowedXopp`): sem isso o reload o mostraria no cartão, mas o envio o
    recusaria. O arquivo que sumiu já foi descartado pelo `pending.cjs`. */
 function authorizePendingNotebooks(entry){
  const notebooks=[...(entry?.notebooks||[])];
  for(const item of entry?.items||[])notebooks.push(...(item.notebooks||[]));
  for(const notebook of notebooks)authorizeXopp(allowedXopp,notebook.caminho);
 }
 function initialData(){
  const freeActive=live.courseId===FREE_ID;
  const record=freeActive?free.findWorkspace(runtime,live.freeSessionId):null;
  const freeWorkspace=freeActive?freeWorkspacePayload(record):null;
  /* Em Livre a biblioteca é SÓ o manifesto da sessão: nada de varrer pasta de
    matéria nem herdar fontes de outro curso. */
  const library=freeActive?((freeWorkspace?.materials||[]).map(material=>({name:material.name,path:material.path}))):(live.course?withPdfFolders(live.course,courseLibrary(live.course)):[]);
  /* Reabertura: biblioteca volta como biblioteca; leitor fora dela volta só por
     inteiro (avulso que volta ao reabrir não vira pasta). */
  pdfGrants.reset(library.map(p=>p.path),(live.state.pdfs||[]).filter(p=>p?.path&&fs.existsSync(p.path)).map(p=>p.path));
  allowedXopp.clear();live.state.study=authorizeRestoredStudy(live.state.study,allowedXopp);
  const cfg=normalize(live.config);
  const conversation=conversationData();
  const fullMessages=Array.isArray(conversation.messages)?conversation.messages:null;
  const identity=typeof historyIdentity==='function'
   ?historyIdentity({session:live.session,messages:fullMessages||[],cards:Array.isArray(conversation.cards)?conversation.cards:[]})
   :'';
  /* A identidade é do conteúdo completo (#115); o payload de abertura leva os
     marcadores de mídia (#121) e o corte das últimas 6 imagens. */
  const messages=fullMessages?historyMediaHostFor({live,trimMessageImages}).markerize(fullMessages):conversation.messages;
  /* Fila e bandeja guardadas desta conversa: o renderer hidrata a faixa e os
     anexos com isto (a troca de conversa devolve o que era da outra). */
  const pendingView=pending.readPending(runtime,live.session);
  authorizePendingNotebooks(pendingView);
  return {
   library,state:live.state,
   course:freeActive?free.freeCourseName():(live.courses.find(c=>c.id===live.courseId)?.name||''),
   courseId:live.courseId,courses:allCourses(),
   workspace:freeWorkspace||{kind:'course',id:live.courseId},
   pdfDraft:freeActive?null:coursePdfDraft(),
   pdfModel:lastPdfModel(),
   session:live.session,sessions:courseSessions(),...conversation,
   ...(messages!==undefined?{messages}:{}),
   ...(identity?{historyIdentity:identity}:{}),
   pending:pendingView,
   /* Registro do Encerrar da matéria: o "onde parei" da coluna sai daqui. Em Livre
      não há matéria, então o cartão e os favoritos ficam vazios. */
   resume:freeActive?null:resumePayload(),
   bookmarks:freeActive?[]:bookmarksPayload(),
   review:reviewPayload(),
   config:cfg,
   preferred:freeActive?[]:(pickPdfs(library,cfg.desk.panels)||[]).map(p=>p?.path||null),
   needsSetup:needsSetup(live.config,live.courses),
   captureAvailable:captureAvailable(),
   platform:process.platform,
   language:live.languageHost.payload(),
   deskVersion:deskVersionLabel(),
   releaseVersion:releaseNotesVersion(deskVersionLabel())
  };
 }
 return {sessionStudy,courseSessions,rememberSession,persist,captureGgbSnapshotTarget,allCourses,deskPayload,applyCourse,resumePayload,reviewPayload,bookmarksPayload,pdfModelKey,lastPdfModel,rememberPdfModel,materialContext,coursePdfDraft,initialData};
}

module.exports={createCourseStateHost};
