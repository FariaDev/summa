// @ts-check
import {$,toast} from './state.mjs';
import {message} from './i18n.mjs';
import {t} from './ui-text.mjs';
import {renderErrorKindChips,selectErrorKind} from './review-kind-chips.mjs';

/** @typedef {{id: string, at: number, kind: string}} MissedReview */

/**
 * Liga a nota do aluno à agenda, mantendo o último Errei aberto para correção.
 * @param {{items: () => Record<string, any>[], select: (id: string) => void,
 *   scored: (wasDue: boolean, selected: string) => void, refresh: () => Promise<void>}} board
 * @example const grading = createReviewGrading({items, select, scored, refresh});
 */
export function createReviewGrading({items,select,scored,refresh}){
 /** @type {MissedReview|null} */
 let missed=null;
 let visit=0,grading=false;

 const focusQuestion=()=>$('#review-view .review-card .review-question')?.focus({preventScroll:true});
 const accept=()=>{missed=null;};
 const reset=()=>{accept();visit+=1;grading=false;};

 async function amend(log,row,kind){
  try{
   const changed=await window.desk.studyReviewKind({id:log.id,at:log.at,kind});
   if(!changed||missed!==log)return;
   log.kind=changed.kind;
   selectErrorKind(row,changed.kind);
   const focused=row.contains(document.activeElement);
   await refresh();
   if(focused&&missed===log&&document.activeElement===document.body){
    $('#review-view .review-kind-chip[aria-pressed=true]')?.focus({preventScroll:true});
   }
  }catch(error){
   toast(error.message);
  }
 }

 /**
  * @param {HTMLElement|null} grades
  * @param {boolean} known
  */
 function paint(grades,known){
  if(!known)return;
  const log=missed;
  const grade=grades?.querySelector('button.review-grade');
  if(!log)return;
  if(!grades||grade?.getAttribute('data-id')!==log.id){accept();return;}
  for(const button of grades.querySelectorAll('button.review-grade')){
   button.setAttribute('disabled','');
  }
  const correction=document.createElement('div');
  correction.className='review-kind-correction';
  const row=renderErrorKindChips(log.kind,tag=>amend(log,row,tag));
  const next=document.createElement('button');
  next.type='button';
  next.className='review-kind-next';
  next.textContent=t(items().some(item=>item.dueNow)?'review.nextItem':'review.kind.done');
  next.addEventListener('click',()=>{select('');focusQuestion();});
  correction.append(row,next);
  grades.append(correction);
 }

 async function grade(id,result){
  const api=window.desk;
  if(!id||grading||missed||typeof api?.studyReviewGrade!=='function')return;
  grading=true;
  const opened=visit;
  const wasDue=items().find(item=>String(item.id)===String(id))?.dueNow!==false;
  try{
   const graded=await api.studyReviewGrade({id,result});
   if(opened!==visit)return;
   const latest=graded?.item?.history?.[0];
   if(latest?.result==='errei'&&typeof api.studyReviewKind==='function')missed={id,at:latest.at,kind:latest.kind};
   scored(wasDue,missed?id:'');
   toast(graded?.explain||message('review.graded'));
   await refresh();
   if(opened===visit){
    const chip=$('#review-view .review-kind-chip[aria-pressed=true]');
    if(chip){
     chip.focus({preventScroll:true});
     chip.scrollIntoView({block:'nearest'});
    }else focusQuestion();
   }
  }catch(error){
   toast(error.message);
  }finally{
   if(opened===visit)grading=false;
  }
 }

 return {accept,reset,paint,grade};
}
