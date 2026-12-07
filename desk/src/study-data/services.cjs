// @ts-check
'use strict';
const search=require('./search.cjs');
const materialSearch=require('./material-search.cjs');
const notes=require('./annotations.cjs');
const stats=require('./statistics.cjs');
const schedule=require('./review-schedule.cjs');
const {gradeCounts}=require('./review-grades.cjs');
const review=require('../../review.cjs');
const courseNotes=require('./course-notes.cjs');
const {createNoteTurnCap}=require('./note-turn-cap.cjs');
const free=require('../../free-workspaces.cjs');
const fs=require('node:fs');
const path=require('node:path');
const {message}=require('../i18n.mjs');
const reviewScheduleCore=require('../generated/reviewschedule.core.js').default;
const {wholeNat}=require('../bend-nat.mjs');

const MAX_LISTED_MATERIALS=200;
const MAX_PROGRESS_ITEMS=5;
const sameFree=entry=>entry?.courseId===search.FREE_COURSE_ID?String(entry.freeSessionId||''):'';
/* A concessão capturada no grant só vale enquanto a sessão for a mesma: um
   token antigo não lista nem grava na matéria que o aluno abriu depois. */
const sameScope=(provided,current)=>!!provided&&provided.courseId===current.courseId&&sameFree(provided)===sameFree(current);

/* O host fornece escopo e biblioteca atuais; nenhum payload amplia acesso. */
/**
 * @param {{runtime: () => string, courses: () => Array<{id: string, name: string, path?: string}>,
 *   scope: () => {courseId: string, conversation: string, freeSessionId: string},
 *   allowed: () => Set<string>, persist: () => void, log?: (scope: string, line: string) => void,
 *   noteTurns?: ReturnType<typeof createNoteTurnCap>}} options
 */
function createStudyServices({runtime,courses,scope,allowed,persist,log=()=>{},noteTurns=createNoteTurnCap()}){
 const options=()=>({courses:courses()});
 const safe=fn=>{try{return fn();}catch(error){log('study',error.message);return null;}};
 const reviewOptions=()=>{
  const {courseId}=scope();
  const root=courses().find(course=>course.id===courseId)?.path||'';
  return {courseId,today:schedule.localDay(Date.now()),
   exists:file=>file.startsWith('note:')?courseNotes.noteReferenceExists(root,file):fs.existsSync(file),
   allowed:file=>file.startsWith('note:')||allowed().has(file)};
 };
  /* Teto de SUGESTÕES de `salvar_nota` por turno do aluno (auditoria de
     segurança): a época é compartilhada com o host dos cartões, que conta na
     criação da sugestão e não no clique "Guardar". O host avisa o turno novo
     em `newStudentTurn`. */
 /* O cronômetro acompanha o estudo (#70): antes ele só ligava pelo botão das
    Estatísticas, ficava em "Pausado" para sempre e o tempo nunca contava. Com
    a janela à vista numa matéria, a sessão liga ou continua; trocar de matéria
    fecha a sessão da anterior. A pausa do aluno (`held`) segura tudo. */
 const followCourse=visible=>{
  const courseId=scope().courseId;
  let timer=stats.timerOf(stats.readStore(runtime()));
  if(timer.running&&timer.courseId!==courseId)timer=stats.control(runtime(),{action:'stop',courseId:timer.courseId});
  if(timer.running||timer.held||!visible||!courses().some(course=>course.id===courseId))return timer;
  return stats.control(runtime(),{action:timer.startedAt&&timer.courseId===courseId?'resume':'start',courseId});
 };
 const syncReview=()=>{const opts=reviewOptions();schedule.sync(runtime(),{...opts,items:review.readItems(runtime(),opts.courseId)});return opts;};
 const syncBookReviews=()=>review.bookGroups(runtime()).map(({courseId,items})=>{
  const opts={...reviewOptions(),courseId,exists:ref=>review.bookReferenceExists(runtime(),ref),allowed:ref=>ref===courseId};
  schedule.sync(runtime(),{...opts,items});
  return opts;
 });
 function reviewScopeFor(id){
  const course=syncReview();
  return syncBookReviews().find(opts=>schedule.listItems(runtime(),opts).some(item=>item.active&&item.id===id))||course;
 }
 const services={
   /* Turno novo do aluno: libera o teto de SUGESTÕES de `salvar_nota` para a
      próxima rodada. O host chama a cada mensagem aceita do aluno; resultado
      de cartão não é turno e não chama. */
   newStudentTurn(){noteTurns.newTurn();},
  search:payload=>{persist();return search.search(runtime(),{...payload,...options()});},
  /* O tutor busca só na matéria da sessão (e, na Livre, só na sessão atual).
     O grant da atividade carrega a sessão Livre mesmo numa matéria; ela só
     conta quando o curso É a Livre. */
  materialSearch:async(provided,payload)=>{
   const current=scope();
   const freeOf=entry=>entry?.courseId===search.FREE_COURSE_ID?String(entry.freeSessionId||''):'';
   if(provided&&(provided.courseId!==current.courseId||freeOf(provided)!==freeOf(current)))throw Error(message('err.searchTool.sessionChanged'));
   persist();
   return materialSearch.tutorSearch(runtime(),{courses:courses(),courseId:current.courseId,freeSessionId:current.freeSessionId,raw:payload});
  },
  /* Lista de PDFs da biblioteca da sessão (matéria ou Livre). O caminho sai
     canônico e a lista é a MESMA que `ler_pdf` já autoriza; o modelo não manda
     pasta nem amplia escopo. */
  materialList:provided=>{
   const current=scope();
   if(provided&&!sameScope(provided,current))throw Error(message('err.materials.sessionChanged'));
   const byPath=new Map();
   for(const file of allowed()){
    if(typeof file!=='string'||!/\.pdf$/i.test(file))continue;
    try{
     const real=fs.realpathSync(file);
     if(path.extname(real).toLowerCase()!=='.pdf'||!fs.statSync(real).isFile())continue;
     if(!byPath.has(real))byPath.set(real,{name:path.basename(real),path:real});
    }catch{/* PDF que sumiu da biblioteca não entra na lista */}
   }
   const materials=[...byPath.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.path.localeCompare(b.path));
   return {materials:materials.slice(0,MAX_LISTED_MATERIALS),truncated:materials.length>MAX_LISTED_MATERIALS};
  },
  /* Nota do tutor (#91/#139): a raiz é a matéria ou o workspace da Livre; a
      gravação (realpath, `O_EXCL`, sem sobrescrever) mora em `course-notes.cjs`.
      Este é o funil do clique "Guardar" do aluno: sem teto, porque a conta é
      feita na sugestão; aqui só se revalida caminho e conteúdo. */
  noteSave:(provided,payload)=>{
   const current=scope();
   if(provided&&!sameScope(provided,current))throw Error(message('err.note.sessionChanged'));
   const root=current.freeSessionId
    ?free.workspaceDir(runtime(),current.freeSessionId)
    :(courses().find(course=>course.id===current.courseId)?.path||'');
   if(!root)throw Error(message('err.note.badRoot'));
    return courseNotes.saveNote({root,title:payload?.titulo,content:payload?.conteudo});
  },
  catalog:()=>search.catalog(runtime(),options()),
  resolve:id=>search.resolve(runtime(),id,options()),
  notesRead:()=>({scope:notes.scopeOf(scope()),items:notes.readNotes(runtime(),scope())}),
  notesSave:payload=>({scope:notes.scopeOf(scope()),items:notes.saveNote(runtime(),scope(),{...payload,authorizedPaths:[...allowed()]})}),
  notesRemoveWithUndo:payload=>notes.notesRemoveWithUndo(runtime(),scope(),{mode:'remove',key:payload?.key,id:payload?.id,item:payload?.item,authorizedPaths:[...allowed()]}),
  notesUndo:payload=>notes.notesUndo(runtime(),scope(),{token:payload?.token,authorizedPaths:[...allowed()]}),
  reviewToday:()=>{
   const opts=syncReview();
   const courseName=courses().find(course=>course.id===opts.courseId)?.name;
   const scopes=[opts,...syncBookReviews()];
   const all=scopes.flatMap(one=>schedule.listItems(runtime(),one)).filter(item=>item.active)
    .sort((a,b)=>a.due-b.due||a.question.localeCompare(b.question));
   const items=all.filter(item=>item.dueNow);
   const summary=scopes.reduce((total,one)=>{
    const bucket=schedule.summary(runtime(),one);
    for(const key of ['due','total','active','inactive','history'])total[key]+=bucket[key];
    return total;
   },{due:0,total:0,active:0,inactive:0,history:0});
   return {items,all,summary:{...summary,dueLabel:reviewScheduleCore.dueCount(wholeNat(summary.due))},
    errorPattern:schedule.errorPattern(runtime(),{...opts,courseName})};
  },
  /* `ver_progresso`: só o que o app conta do Caderno (matéria e livros); o
     modelo recebe números e as perguntas vencidas mais antigas, nunca um nível. */
  progressSummary:provided=>{
   const current=scope();
   if(provided&&!sameScope(provided,current))throw Error(message('err.progress.sessionChanged'));
   const board=services.reviewToday();
   return {due:board.summary.due,active:board.summary.active,inactive:board.summary.inactive,
    items:board.items.slice(0,MAX_PROGRESS_ITEMS).map(item=>({question:String(item.question).slice(0,160),name:item.ref?.name||'',page:item.ref?.page||0}))};
  },
  reviewGrade:payload=>schedule.grade(runtime(),{id:payload?.id,result:payload?.result,...reviewScopeFor(payload?.id)}),
  reviewKind:payload=>schedule.amendKind(runtime(),{id:payload?.id,at:payload?.at,kind:payload?.kind,courseId:reviewScopeFor(payload?.id).courseId}),
  statsSummary:payload=>{
   const courseId=payload?.courseId&&courses().some(c=>c.id===payload.courseId)?payload.courseId:'';
   const summary=stats.summary(runtime(),{period:payload?.period,start:payload?.start,end:payload?.end,courseId});
   /* As respostas do Caderno no mesmo período (rodada 3 de revisão): a tela
      deixa de contar só tempo. Falha de leitura do caderno não derruba o resumo. */
   const review=safe(()=>gradeCounts(runtime(),{courseId,from:summary.windowStart,to:summary.windowEnd,all:summary.period==='all'}));
   return {...summary,review:review||null};
  },
  statsControl:payload=>stats.control(runtime(),{action:payload?.action,courseId:scope().courseId,by:'user'}),
  statsReset:payload=>stats.reset(runtime(),{confirm:payload?.confirm===true}),
  beat:visible=>safe(()=>{const timer=followCourse(visible);if(!timer?.running)return;return stats.recordActivity(runtime(),{id:require('node:crypto').randomUUID(),courseId:timer.courseId,running:true,visible});}),
  lifecycle:kind=>safe(()=>stats.recordLifecycle(runtime(),{id:require('node:crypto').randomUUID(),kind})),
  /** @param {{id: string, engine: string, model?: string, attempt?: number, exercise?: string}} prompt */
  accepted:({id,engine,model,attempt,exercise})=>safe(()=>stats.recordPrompt(runtime(),{id,engine,model,attempt,exercise,courseId:scope().courseId,accepted:true})),
  usage:payload=>safe(()=>stats.recordUsage(runtime(),{...payload,courseId:scope().courseId})),
 };
 return services;
}
module.exports={createStudyServices};
