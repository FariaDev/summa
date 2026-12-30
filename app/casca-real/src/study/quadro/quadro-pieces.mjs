// @ts-check
import {S,layoutSnapshot,toast} from '../../state.mjs';
import {FREE_COURSE_ID} from '../free-study-base.mjs';

/** @typedef {{id: string, version: number, title: string, pieceCallId?: string}} PieceItem */
/** @type {Map<string, PieceItem>} */
const pieces=new Map();
/* Abas de peça fechadas: a peça continua guardada, e a aba volta pelo cartão da
   conversa ou ao entrar de novo na sessão. */
/** @type {Set<string>} */
const closed=new Set();
let session='', open='', pdf='';
const inFree=()=>S.currentCourseId===FREE_COURSE_ID;

function persistSelection(id){
 if(!inFree()||!session||session!==S.currentSession)return;
 void window.desk.save({...layoutSnapshot(),quadroPiece:{session,id}}).catch(error=>toast(error.message));
}

/** Subscribe to confirmed publications for the current Livre conversation.
 * Na matéria só ganha aba a peça que o aluno abriu, na sessão em que ela foi feita.
 * @param {() => void} paint @param {(id: string) => void} [show] traz a aba da peça à frente, na matéria
 * @example connectQuadroPieces(schedulePaint, showCoursePiece)
 */
export function connectQuadroPieces(paint,show=()=>{}){
 const receiveInCourse=(item,asked)=>{
  if(!S.currentCourseId||item?.conversationId!==S.currentSession||!item.pieceCallId)return;
  loadQuadroPieces(S.currentSession,paint,'',{list:false});
  const known=pieces.get(item.id);
  if(!known&&!asked)return;
  if(!known||known.version<item.version)pieces.set(item.id,item);
  if(!asked){paint();return;}
  closed.delete(item.id);
  open=item.id;
  show(item.id);
  /* O cartão clicado pode ser de uma versão antiga: a aba mostra a última. */
  void window.desk.activityList?.().then(result=>{
   for(const other of result?.items||[]){
    if(other.id===item.id&&other.conversationId===session&&(pieces.get(item.id)?.version??Infinity)<other.version)pieces.set(item.id,other);
   }
   paint();
  }).catch(()=>{});
 };
 const receive=item=>{
  if(!inFree()||item?.conversationId!==S.currentSession||!item.pieceCallId)return;
  loadQuadroPieces(S.currentSession,paint);
  pieces.set(item.id,item);
  closed.delete(item.id);
  open=item.id;
  persistSelection(open);
  paint();
 };
 window.desk.onActivity?.(event=>{
  if(event?.status!=='published')return;
  if(inFree())receive(event.activity);
  else receiveInCourse(event.activity,false);
 });
 window.addEventListener('quadro-open-piece',event=>{
  const item=/** @type {CustomEvent} */ (event).detail;
  if(inFree())receive(item);
  else receiveInCourse(item,true);
 });
 window.addEventListener('quadro-focus-piece',event=>{
  const item=/** @type {CustomEvent} */ (event).detail;
  if(inFree()||session!==S.currentSession||!pieces.has(item?.id)||closed.has(item.id))return;
  event.preventDefault();
  receiveInCourse(item,true);
 });
}

/** Load stored piece tabs once per conversation; discard stale replies.
 * @param {string} conversation @param {() => void} paint @param {string} [remembered]
 * @param {{list?: boolean}} [options] `list: false` começa sem abas (a matéria)
 * @example loadQuadroPieces(sessionId, schedulePaint)
 */
export function loadQuadroPieces(conversation,paint,remembered='',{list=true}={}){
 if(session===conversation)return;
 session=conversation;
 open=remembered.startsWith('act-')?remembered:'';
 pdf='';
 pieces.clear();
 closed.clear();
 if(!conversation||!list)return;
 void window.desk.activityList?.().then(result=>{
  if(session!==conversation)return;
  for(const item of [...(result?.items||[])].reverse()){
   if(!item.pieceCallId||item.conversationId!==conversation)continue;
   if((pieces.get(item.id)?.version||0)<item.version)pieces.set(item.id,item);
  }
  paint();
 }).catch(()=>{});
}

/** Reconcile the selected piece and its dedicated activity slot.
 * @param {HTMLElement} panel @param {string} pdfTab
 * @param {{auto?: boolean}} [options] `auto: false` não escolhe peça sozinha quando não há PDF
 * @example paintQuadroPieces(panel, 'm1')
 */
export function paintQuadroPieces(panel,pdfTab,{auto=true}={}){
 if(pdfTab!==pdf){
  if(pdfTab&&pdf)open='';
  pdf=pdfTab;
 }
 const shown=[...pieces.values()].filter(({id})=>!closed.has(id));
 if(auto&&!open&&!pdf)open=shown.at(-1)?.id||'';
 const selected=pieces.get(open);
 const key=selected?`${selected.id}@${selected.version}`:'';
 panel.hidden=!selected;
 if(panel.dataset.pieceKey!==key){
  panel.dataset.pieceKey=key;
  panel.replaceChildren();
  if(selected){
   const slot=document.createElement('div');
   slot.className='activity-slot';
   slot.dataset.activityCall=`quadro:${selected.id}`;
   slot.dataset.quadroPiece=selected.id;
   slot.dataset.status='done';
   panel.append(slot);
  }
 }
 return {open:selected?.id||pdfTab,tabs:shown.map(({id,title})=>({id,name:title}))};
}

/** Select a piece tab or return to the PDF reader.
 * @param {string} id
 * @example selectQuadroPiece('act-abc')
 */
export function selectQuadroPiece(id){
 open=pieces.has(id)?id:'';
 persistSelection(open);
}

/** Tira a aba da peça; a peça fica na conversa.
 * @param {string} id
 * @example closeQuadroPiece('act-abc')
 */
export function closeQuadroPiece(id){
 if(!pieces.has(id))return;
 closed.add(id);
 if(open===id){open='';persistSelection('');}
}
