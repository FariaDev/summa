// @ts-check
import {S,layoutSnapshot,toast} from '../../state.mjs';
import {FREE_COURSE_ID} from '../free-study-base.mjs';

/** @typedef {{id: string, version: number, title: string, pieceCallId?: string}} PieceItem */
/** @type {Map<string, PieceItem>} */
const pieces=new Map();
let session='', open='', pdf='';

function persistSelection(id){
 if(!session||session!==S.currentSession)return;
 void window.desk.save({...layoutSnapshot(),quadroPiece:{session,id}}).catch(error=>toast(error.message));
}

/** Subscribe to confirmed publications for the current Livre conversation.
 * @param {() => void} paint
 * @example connectQuadroPieces(schedulePaint)
 */
export function connectQuadroPieces(paint){
 const receive=item=>{
  if(S.currentCourseId!==FREE_COURSE_ID||item?.conversationId!==S.currentSession||!item.pieceCallId)return;
  loadQuadroPieces(S.currentSession,paint);
  pieces.set(item.id,item);
  open=item.id;
  persistSelection(open);
  paint();
 };
 window.desk.onActivity?.(event=>{
  if(event?.status==='published')receive(event.activity);
 });
 window.addEventListener('quadro-open-piece',event=>receive(/** @type {CustomEvent} */ (event).detail));
}

/** Load stored piece tabs once per conversation; discard stale replies.
 * @param {string} conversation @param {() => void} paint @param {string} [remembered]
 * @example loadQuadroPieces(sessionId, schedulePaint)
 */
export function loadQuadroPieces(conversation,paint,remembered=''){
 if(session===conversation)return;
 session=conversation;
 open=remembered.startsWith('act-')?remembered:'';
 pdf='';
 pieces.clear();
 if(!conversation)return;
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
 * @example paintQuadroPieces(panel, 'm1')
 */
export function paintQuadroPieces(panel,pdfTab){
 if(pdfTab!==pdf){
  if(pdfTab&&pdf)open='';
  pdf=pdfTab;
 }
 if(!open&&!pdf)open=[...pieces.keys()].at(-1)||'';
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
 return {open:selected?.id||pdfTab,tabs:[...pieces.values()].map(({id,title})=>({id,name:title}))};
}

/** Select a piece tab or return to the PDF reader.
 * @param {string} id
 * @example selectQuadroPiece('act-abc')
 */
export function selectQuadroPiece(id){
 open=pieces.has(id)?id:'';
 persistSelection(open);
}
