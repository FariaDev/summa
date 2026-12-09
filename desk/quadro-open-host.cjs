// @ts-check
'use strict';

const free=require('./free-workspaces.cjs');
const {message}=require('./src/i18n.mjs');

/* Abrir no quadro (#228): a peça tocável no chat da matéria abre na Livre, numa
   cópia própria da sessão (o store é por conversa) e com a conversa da matéria
   ligada. A conversa da matéria só é lida: nada muda nela. */
const OPEN_CALL_PREFIX='quadro-open:';
const PIECE_ID=/^act-[\w-]{1,64}$/;

/**
 * Identidade da cópia na Livre: a mesma peça da matéria reabre a mesma aba.
 * @param {string} pieceId
 * @returns {string}
 * @example openCallId('act-1a2b3c') // 'quadro-open:act-1a2b3c'
 */
function openCallId(pieceId){return `${OPEN_CALL_PREFIX}${pieceId}`;}

/**
 * Versão mais nova de uma atividade numa lista do store.
 * @param {Array<{id: string, version: number}>} items
 * @param {(item: any) => boolean} match
 * @returns {any}
 * @example latestItem(store.list({conversationId}), item => item.id === 'act-1')
 */
function latestItem(items,match){
 return items.filter(match).sort((a,b)=>b.version-a.version)[0]||null;
}

/**
 * Lê o pedido do renderer: só o id da peça; o resto vem do escopo do host.
 * @param {unknown} payload
 * @returns {string}
 * @example pieceIdOf({id:'act-1a2b3c'}) // 'act-1a2b3c'
 */
/**
 * Estado que o card da matéria ainda não tinha gravado quando o aluno abriu no
 * quadro: o preload já cortou forma e tamanho; aqui só objeto simples passa.
 * @param {unknown} payload
 * @returns {object | null}
 * @example pendingStateOf({id:'act-1a2b3c', state:{values:{passo:9}}}) // {values:{passo:9}}
 */
function pendingStateOf(payload){
 const state=payload&&typeof payload==='object'?/** @type {{state?: unknown}} */ (payload).state:undefined;
 return state&&typeof state==='object'&&!Array.isArray(state)?state:null;
}

function pieceIdOf(payload){
 const id=payload&&typeof payload==='object'?/** @type {{id?: unknown}} */ (payload).id:undefined;
 if(typeof id!=='string'||!PIECE_ID.test(id))throw Error(message('err.quadro.openInvalid',{received:JSON.stringify(id)??'undefined'}));
 return id;
}

/**
 * Junta a conversa da matéria às ligadas da sessão Livre, sem repetir.
 * @param {unknown} linked
 * @param {{courseId: string, session: string}} source
 * @returns {Array<{courseId: string, session: string}>}
 * @example linkConversation([], {courseId:'Calc', session:'/r/c.json'})
 */
function linkConversation(linked,source){
 const list=sanitizeLinked(linked);
 if(list.some(entry=>entry.courseId===source.courseId&&entry.session===source.session))return list;
 return [...list,{courseId:source.courseId,session:source.session}];
}

/**
 * Conversas ligadas válidas gravadas no `desk.json` (teto de 20).
 * @param {unknown} value
 * @returns {Array<{courseId: string, session: string}>}
 * @example sanitizeLinked([{courseId:'Calc', session:'/r/c.json'}, 'lixo'])
 */
function sanitizeLinked(value){
 if(!Array.isArray(value))return [];
 const valid=entry=>entry&&typeof entry.courseId==='string'&&entry.courseId&&entry.courseId.length<=400
  &&typeof entry.session==='string'&&entry.session&&entry.session.length<=4096;
 return value.filter(valid).slice(0,20).map(entry=>({courseId:entry.courseId,session:entry.session}));
}

/**
 * Aviso ao tutor da Livre sobre as conversas de matéria ligadas, sem caminho.
 * @param {unknown} linked
 * @param {(courseId: string) => string} courseName
 * @returns {string} bloco vazio quando nada está ligado
 * @example linkedConversationBlock([{courseId:'Calc', session:'/r/c.json'}], id => id)
 */
function linkedConversationBlock(linked,courseName){
 const names=[...new Set(sanitizeLinked(linked).map(entry=>courseName(entry.courseId)))];
 if(!names.length)return '';
 return `\n\n[Conversa ligada: ${names.join(' · ')}. As peças abertas de lá estão no Quadro desta sessão; nada muda na conversa da matéria.]`;
}

/**
 * @param {{registrar: any, live: any, runtime: string, FREE_ID: string, store: any,
 *   checkPiece: (spec: any, entradas: Record<string, string>) => Promise<number>,
 *   withHostNav: <T>(fn: () => Promise<T>) => Promise<T>, assertIdle: (text: string) => Promise<void>,
 *   persist: () => void, stopBridge: (reason?: string, options?: {keepStarting?: boolean}) => void, createFreeSession: (engine?: string) => any,
 *   hydrateFreeRecord: (record: any) => void, initialData: () => any}} deps
 * @example createQuadroOpenHost(deps).register()
 */
function createQuadroOpenHost(deps){
 const {registrar,live,runtime,FREE_ID,store,checkPiece,withHostNav,assertIdle,persist,stopBridge,createFreeSession,hydrateFreeRecord,initialData}=deps;

 /* Peça e estado na conversa da matéria ativa, lidos antes de sair dela. */
 function readCoursePiece(id){
  if(live.courseId===FREE_ID||!live.session)throw Error(message('err.quadro.openNotCourse'));
  const conversationId=live.session;
  const item=latestItem(store.list({conversationId}),entry=>entry.id===id&&!!entry.pieceCallId);
  if(!item)throw Error(message('err.quadro.openMissing',{id}));
  const {spec}=store.read({conversationId,id,version:item.version});
  const {state,updatedAt}=store.stateGet({conversationId,id,version:item.version,hash:item.hash});
  return {courseId:live.courseId,session:conversationId,item,spec,state,updatedAt};
 }

 /* Sessão Livre ligada a esta conversa que já tem a cópia da peça. */
 function findCopySession(source){
  const callId=openCallId(source.item.id);
  for(const [id,entry] of Object.entries(live.state.free?.sessions||{})){
   const linked=sanitizeLinked(entry?.linked).some(link=>link.courseId===source.courseId&&link.session===source.session);
   const record=linked?free.findWorkspace(runtime,id):null;
   if(!record?.nativePath||record.promotion?.status==='promoted')continue;
   const items=store.list({conversationId:record.nativePath});
   const synced=latestItem(items,item=>item.toolCallId===callId||item.toolCallId.startsWith(`${callId}@`));
   if(synced)return {record,synced,copy:latestItem(items,item=>item.id===synced.id)};
  }
  return null;
 }

 /* A cópia só é revisada quando a peça da matéria mudou desde a última vez; uma
    revisão do tutor na Livre fica. O `@v<n>` impede que o retry idempotente do store
    devolva uma versão velha quando a matéria volta a um conteúdo anterior. */
 async function publishCopy(source,found){
  if(found&&found.synced.hash===source.item.hash)return found.copy;
  const callId=openCallId(source.item.id);
  return store.publish({conversationId:live.session,generation:live.activityGeneration,toolCallId:found?`${callId}@v${found.copy.version+1}`:callId,
   spec:source.spec,activityId:found?found.copy.id:'',heights:source.item.heights,recordPiece:entradas=>checkPiece(source.spec,entradas).catch(()=>1)});
 }

 /* O passo onde a peça parou por último: o da matéria, se foi mexida depois. */
 async function carryState(source,copy){
  /* Só na cópia com o conteúdo da matéria: numa revisão do tutor as entradas podem não valer. */
  if(!source.state||copy.hash!==source.item.hash)return;
  const conversationId=live.session;
  const current=store.stateGet({conversationId,id:copy.id,version:copy.version,hash:copy.hash});
  if(current.state&&current.updatedAt>=source.updatedAt)return;
  await store.stateSave({conversationId,id:copy.id,version:copy.version,hash:copy.hash,state:source.state,updatedAt:source.updatedAt||Date.now()});
 }

 function selectCopy(source,copy){
  const id=live.freeSessionId,key=`free:${id}`;
  const entry=live.state.free.sessions[id]||{};
  live.state.free.sessions[id]={...entry,linked:linkConversation(entry.linked,source)};
  const tabs=live.state.quadro?.[key]?.tabs||[];
  live.state.quadro={...live.state.quadro,[key]:{tabs:[...new Set([...tabs,copy.id])],open:copy.id}};
 }

 async function openFromCourse(payload){
  const id=pieceIdOf(payload);
  const pending=pendingStateOf(payload);
  return withHostNav(async()=>{
   /* O card não conseguiu gravar a tempo: o estado dele é o mais novo da
      matéria (o aluno mexeu ali agora), então vale sobre o do disco. */
   const read=readCoursePiece(id);
   const source=pending?{...read,state:pending,updatedAt:Date.now()}:read;
   await assertIdle(message('err.idle.switchSession'));
   const found=findCopySession(source);
   persist();stopBridge('abrir quadro da matéria na aba Livre');
   live.courseId=FREE_ID;live.course='';live.lastContextKey='';
   if(found)hydrateFreeRecord(found.record);else createFreeSession();
   const copy=await publishCopy(source,found);
   await carryState(source,copy);
   selectCopy(source,copy);
   persist();
   return initialData();
  });
 }

 function register(){registrar.handle('quadro-open-from-course',(_e,payload)=>openFromCourse(payload));}
 return {register,openFromCourse};
}

module.exports={createQuadroOpenHost,pendingStateOf,openCallId,latestItem,pieceIdOf,linkConversation,sanitizeLinked,linkedConversationBlock};
