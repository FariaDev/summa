// @ts-check
'use strict';
const crypto=require('node:crypto');
const {message}=require('./src/i18n.mjs');
const {describeReceived,invalidValue}=require('./src/error-detail.mjs');
const {pickPieceViewPayload}=require('./activity-piece.cjs');
const {ActivityStoreError}=require('./activity-store.cjs');

// Only the trusted shell gets these APIs. scopeRef binds asynchronous UI work
// to the conversation and host generation from which its metadata was read.
/**
 * @typedef {{courseId: string, conversationId: string, freeSessionId: string, generation: number}} ActivityScope
 *   Conversa de onde a atividade veio; `generation` muda a cada troca no main.
 * @typedef {{toolCallId: string, callRef?: string}} ActivityCaller
 */
/**
 * Canais `activity-*` da janela principal e a publicação pedida pelo tutor.
 * @param {{
 *   store: ReturnType<typeof import('./activity-store.cjs').createActivityStore>,
 *   runtime: ReturnType<typeof import('./activity-runtime.cjs').createActivityRuntime>,
 *   captureScope: () => ActivityScope, scopeIsCurrent: (scope: ActivityScope) => boolean,
 *   mutate?: import('./types/host-deps').Mutate,
 *   emit?: (event: object) => void,
 *   allowSender?: import('./types/host-deps').AllowSender,
 *   measure?: ((spec: object) => Promise<{heights?: number[][], consoleMessages?: {level: string, text: string}[]}>) | null,
 *   checkPiece?: ((spec: object, entradas?: Record<string, string>) => Promise<number>) | null,
 *   inspectPiece?: ((spec: object, options?: object) => Promise<any>) | null,
 *   resolvePreview?: ((scope: ActivityScope, spec: object) => object | null) | null,
 *   draftFor?: ((scope: ActivityScope, previewId: string) => object | null) | null,
 * }} deps
 * @example
 * const host = createActivityHost({store, runtime, captureScope, scopeIsCurrent, allowSender: trustedMainSender});
 * host.register(registrar);
 */
function createActivityHost({store,runtime,captureScope,scopeIsCurrent,mutate=(_label,fn)=>fn(),emit=()=>{},allowSender,measure=null,checkPiece=null,inspectPiece=null,resolvePreview=null,draftFor=null}){
 let scopeRef='',scope=null;
 /* Largura do texto da resposta na coluna do tutor (#42): o renderer informa;
    é a largura padrão da prévia do tutor. */
 let columnWidth=360;
 function current(){
  const next=captureScope();
  if(!scope||!scopeIsCurrent(scope)){
   scope=next;scopeRef=crypto.randomUUID();
  }
  if(!scopeIsCurrent(scope))throw Error(message('err.session.changed'));
  return {...scope};
 }
 function scoped(item){return {...item,scopeRef};}
 function requireScope(payload){
  if(!payload||typeof payload.scopeRef!=='string'||payload.scopeRef!==scopeRef||!scope||!scopeIsCurrent(scope))throw Error(message('err.activity.sessionChangedReopen'));
  return {...scope};
 }
 function invalidate(){scope=null;scopeRef='';}
 /* O conteúdo da publicação: direto ou o rascunho que a prévia guardou (A3).
    Id vencido, inventado ou de outra conversa vira erro antes de medir e de
    gravar; o modelo recebe a instrução de reenviar o conteúdo ou pré-visualizar. */
 function contentFor(captured,spec){
  if(typeof resolvePreview!=='function')return spec;
  const resolved=resolvePreview(captured,spec);
  if(resolved)return resolved;
  const previewId=spec&&typeof spec.previaId==='string'?spec.previaId:'';
  throw Error(message('err.activity.previewMissing',{received:describeReceived(previewId)}));
 }
 /* #62: a prévia publicada guarda o quadro com o id sintético `previa:…`.
    A revisão (por `previaId` ou pelo `activityId` que o tutor recebeu) usa o
    MESMO id de chamada, então o renderer troca o quadro no lugar em vez de
    abrir um segundo slot. */
 const PREVIEW_CALL_PREFIX='previa:';
 function previewIdOfCall(toolCallId){const id=String(toolCallId||'');return id.startsWith(PREVIEW_CALL_PREFIX)?id.slice(PREVIEW_CALL_PREFIX.length):'';}
 function latestOf(items,predicate){
  let found=null;
  for(const item of items){if(!predicate(item))continue;if(!found||Number(item.version)>Number(found.version))found=item;}
  return found;
 }
 function revisionTarget(captured,{activityId,previaId}){
  const items=store.list(captured);
  if(activityId){
   const latest=latestOf(items,item=>item.id===activityId);
   const derived=latest?previewIdOfCall(latest.toolCallId):'';
   return derived?{activityId,previaId:derived,toolCallId:`${PREVIEW_CALL_PREFIX}${derived}`}:{activityId};
  }
  if(!previaId)return {};
  const published=latestOf(items,item=>item.toolCallId===`${PREVIEW_CALL_PREFIX}${previaId}`);
  return published?{activityId:published.id,previaId,toolCallId:`${PREVIEW_CALL_PREFIX}${previaId}`}:{};
 }
 /* A prévia mede o documento nas larguras do núcleo ANTES de publicar (#42):
    o quadro nasce com a altura certa. Medir é fora da trava — leva um
    instante. Erro de console RECUSA a publicação: o documento já provou que
    está quebrado, e o aluno não deve ver um quadro quebrado. Falha da medição
    em si (janela, prazo) só publica com aviso: pode ser infraestrutura, e um
    quadro válido não deve sumir por isso (M7). */
 async function inspect(spec){
  if(typeof measure!=='function')return {};
  try{
   const measured=await measure(spec);
   const result=measured&&typeof measured==='object'?measured:{};
   const errors=(Array.isArray(result.consoleMessages)?result.consoleMessages:[]).filter(entry=>entry&&entry.level==='error');
   if(errors.length)throw Error(message('err.activity.publishConsoleErrors',{count:errors.length,first:String(errors[0].text||'').slice(0,300)}));
   return {heights:Array.isArray(result.heights)?result.heights:undefined,failed:!Array.isArray(result.heights)};
  }catch(error){
   if(error&&String(error.message||'').includes('err.activity.publishConsoleErrors'))throw error;
   return {failed:true};
  }
 }
 async function publish(captured,spec,caller){
  const resolved=contentFor(captured,spec);
  if(resolved?.peca&&scopeIsCurrent(captured)){
   if(!checkPiece)throw Error(message('err.activity.pieceRecording',{received:describeReceived(checkPiece)}));
   await checkPiece(resolved);
  }
  const measured=scopeIsCurrent(captured)?await inspect(resolved):{};
  const guard=()=>{
   if(!scopeIsCurrent(captured))throw Error(message('err.activity.sessionChangedNotPublished'));
   if(typeof caller?.toolCallId!=='string'||!caller.toolCallId.trim())throw Error(message('err.activity.callerMissing',{received:describeReceived(caller?.toolCallId)}));
  };
  const publishResolved=async()=>{
   guard();
   // Establish the shell scope before the publication's event.
   current();
   // Revisão opcional: o store confere que o id existe NESTA conversa.
   const activityId=resolved&&typeof resolved.activityId==='string'?resolved.activityId:'';
   const previaId=resolved&&typeof resolved.previaId==='string'?resolved.previaId:'';
   const target=revisionTarget(captured,{activityId,previaId});
   const item=await store.publish({...captured,spec:resolved,activityId:target.activityId||'',heights:measured.heights,toolCallId:target.toolCallId||caller.toolCallId,callRef:caller.callRef||'',
    recordPiece:resolved?.peca&&checkPiece?async entradas=>{
     const total=await checkPiece(resolved,entradas).catch(()=>1);
     if(!scopeIsCurrent(captured))throw Error(message('err.activity.sessionChangedPublishing'));
     return total;
    }:undefined,commitPiece:write=>mutate('activity-publish',async()=>{guard();return write();})});
   if(!scopeIsCurrent(captured))throw Error(message('err.activity.sessionChangedPublishing'));
   if(!runtime.remember(item,resolved))throw Error(message('err.activity.documentInvalid',{id:item.id,version:item.version}));
   const activity={...scoped(item),...(target.previaId?{previaId:target.previaId}:{}),...(measured.failed?{measureFailed:true}:{})};
   emit({status:'published',courseId:captured.courseId,conversationId:captured.conversationId,scope:{...captured,scopeRef},activity});
   return activity;
  };
  return resolved?.peca?publishResolved():mutate('activity-publish',publishResolved);
 }
 /* H4: o tutor pré-visualizou e não publicou. O shell pede a publicação do
    rascunho no fim do turno; o id do log é sintético (`previa:…`), então o
    quadro nasce no fim da conversa em vez de preso a um passo do diário. */
 async function publishPreview(payload){
  const captured=requireScope(payload);
  const previaId=payload&&typeof payload.previaId==='string'?payload.previaId:'';
  if(typeof draftFor!=='function')throw Error(message('err.activity.previewMissing',{received:describeReceived(previaId)}));
  const spec=draftFor(captured,previaId);
  if(!spec)throw Error(message('err.activity.previewMissing',{received:describeReceived(previaId)}));
  return publish(captured,{...spec,previaId},{toolCallId:`previa:${previaId}`});
 }
 /* #62: prévia sem erro publica durante a própria chamada, no mesmo id
    sintético do H4. Erro de console mantém a prévia invisível; falha da
    publicação devolve o print com o motivo em vez de perder a prévia. */
 async function publishPreviewResult(captured,result){
  const previewed=result&&typeof result==='object'?result:null;
  const previaId=previewed&&typeof previewed.previaId==='string'?previewed.previaId:'';
  if(!previaId||typeof draftFor!=='function')return result;
  const errors=(Array.isArray(previewed.consoleMessages)?previewed.consoleMessages:[]).filter(entry=>entry&&entry.level==='error');
  if(errors.length)return result;
  const spec=draftFor(captured,previaId);
  if(!spec)return result;
  try{
   const activity=await publish(captured,{...spec,previaId},{toolCallId:`${PREVIEW_CALL_PREFIX}${previaId}`});
   return {...previewed,activity:{id:activity.id,version:activity.version,title:activity.title,...(activity.view?{view:activity.view}:{}),...(activity.revision?{revision:true}:{})}};
  }catch(error){
   return {...previewed,publishError:String(error&&error.message||error)};
  }
 }
 function list(){const captured=current();return {items:store.list(captured).map(scoped)};}
 function activeScope(){return {...current(),scopeRef};}
 function read(payload){
  const captured=requireScope(payload);
  const result=store.read({...captured,id:payload.id,version:payload.version});
  if(!runtime.remember(result.item,result.spec))throw Error(message('err.activity.documentInvalid',{id:result.item.id,version:result.item.version}));
  return {...result,item:scoped(result.item)};
 }
 function stateGet(payload){const captured=requireScope(payload);return store.stateGet({...captured,id:payload.id,version:payload.version,hash:payload.hash});}
 async function stateSave(payload){
  const captured=requireScope(payload);
  return mutate('activity-state',async()=>{
   if(!scopeIsCurrent(captured))throw Error(message('err.activity.sessionChangedNotSaved'));
   return store.stateSave({...captured,id:payload.id,version:payload.version,hash:payload.hash,state:payload.state});
  });
 }
 function setColumn(payload){
  const width=Math.round(Number(payload&&payload.width));
  if(Number.isFinite(width)&&width>=200&&width<=2000)columnWidth=width;
  return {width:columnWidth};
 }
 function register(registrar){
  /** @type {Array<[string,(payload: unknown) => unknown]>} */
  const channels=[['activity-column',setColumn],['activity-scope',activeScope],['activity-list',list],['activity-read',read],['activity-state-get',stateGet],['activity-state-save',stateSave],['activity-publish-preview',publishPreview]];
  for(const [channel,fn] of channels){
   registrar.handle(channel,(event,payload)=>{
    if(typeof allowSender!=='function'||!allowSender(event))throw Error(message('err.ipc.senderDenied',{channel}));
    return fn(payload);
   });
  }
 }
 async function viewPiece(captured,raw){
  if(!inspectPiece)throw Error(message('err.bridge.pieceViewFailed'));
  const {pecaId,spec:inlineSpec,entradas,theme,width}=pickPieceViewPayload(raw);
  let spec=inlineSpec;
  if(!spec){
   const latest=store.list(captured).find(item=>item.id===pecaId);
   if(!latest)throw new ActivityStoreError('MISSING',invalidValue('pecaId',pecaId,'peça do Quadro nesta conversa'));
   const found=store.read({...captured,id:pecaId,version:latest.version});
   if(!found?.spec?.peca)throw new ActivityStoreError('MISSING',invalidValue('pecaId',pecaId,'peça do Quadro nesta conversa'));
   spec=found.spec;
  }
  const declared=spec?.peca?.entradas&&typeof spec.peca.entradas==='object'?spec.peca.entradas:{};
  const unknown=Object.keys(entradas||{}).filter(key=>!Object.hasOwn(declared,key));
  if(unknown.length)throw new ActivityStoreError('BAD_INPUT',invalidValue('entradas',unknown[0],Object.keys(declared).join(' | ')||'sem entradas'));
  const result=await inspectPiece(spec,{entradas,theme,width,capture:true});
  return {...result,...(pecaId?{pecaId}:{})};
 }
 return {publish,publishPreview,publishPreviewResult,viewPiece,list,read,stateGet,stateSave,register,invalidate,activeScope,columnWidth:()=>columnWidth};
}
module.exports={createActivityHost};
