// @ts-check
import {$,S,toast,markCourseTab,updateContextSummary,supportsCapability} from './state.mjs';
import {build,renderChildren} from './view-host.mjs';
import {renderReview} from './review-dialog.mjs';
import {renderErrorKindChips,selectErrorKind} from './review-kind-chips.mjs';
import {openRef} from './nav-loader.mjs';
import {showUndoNotice,cancelUndoNotice} from './undo-deletion.mjs';
import reviewCore from './generated/review.core.js';
import {t,text as uiText,formatDate} from './ui-text.mjs';
import {message} from './i18n.mjs';
import {flashMark,savedMark} from './icon-motion.mjs';
import {reviewPrompt} from './review-prompts.mjs';
import {showProposal,silenceProposal,finishProposal} from './review-proposal.mjs';
import {toNat, wholeNat} from './bend-nat.mjs';

/* ---------------------------------------------------------------------------
   Caderno de revisão (pedido 6): a aba que guarda o que o aluno quer revisar.

   A aba é a irmã da aba GeoGebra: `#references.review` esconde o `#pdf-grid` e
   mostra o `#review-view` (o `#ggb-bar` continua sendo do GeoGebra). Quem cuida
   da exclusividade entre as duas é o `main.mjs` — aqui só o estado da aba e o
   desenho.

   A FORMA dos itens, a contagem, a barra e os dois prompts vêm do núcleo
   (`core/review.bend`); o arquivo e o IPC ficam no `desk/review.cjs`. Este
   módulo só monta o DOM, liga os cliques e leva os prompts ao `#prompt`.

   Guardar abre um rascunho editável e pede ao Pi uma sugestão em sessão
   separada, sem ferramentas. Campos que o usuário editou nunca são substituídos;
   cancelar o diálogo cancela a sugestão. A referência vem da página aberta.
   --------------------------------------------------------------------------- */

const MAX_PROMPT_CHARS = 4000;

const dialogOf=()=>$('#review-dialog');

function baseName(path){return String(path||'').split(/[/\\]/).pop()||'';}

function libraryName(path){
 const entry=(S.library||[]).find(p=>String(p.path||'')===String(path||''));
 return String(entry?.name||baseName(path)||'').replace(/\.pdf$/i,'');
}

/* A referência do leitor aberto (a mesma que a citação usa). */
function openRefOf(){
 const panel=(S.panels||[]).find(p=>p.path);
 if(!panel)return {name:'',page:1,path:''};
 return {name:libraryName(panel.path),page:Math.max(1,Number(panel.page)||1),path:String(panel.path||'')};
}

/* O núcleo espera o registro posicional `ReviewRef` (a página é Nat). */
function coreRef(ref){
 const source=ref||{};
 return {name:String(source.name||''),page:wholeNat(source.page,1),path:String(source.path||'')};
}

function coreItem(item){
 const source=item||{};
 return {
  question:String(source.question||''),
  attempt:String(source.attempt||''),
  difficulty:String(source.difficulty||''),
  ref:coreRef(source.ref)
 };
}

/* O registro como o caderno o guarda, sem os campos da agenda. */
function coreItemPlain(item){
 return {
  question:String(item.question||''),
  attempt:String(item.attempt||''),
  difficulty:String(item.difficulty||''),
  errorKind:String(item.errorKind||''),
  ref:{name:String(item.ref?.name||''),page:Number(item.ref?.page)||1,path:String(item.ref?.path||'')}
 };
}

/* ---------- desenho ---------- */

/* A tela é UM quadro (núcleo `reviewBoard`): à esquerda o item do dia — o
   progresso, o cartão e o "Como foi?" —, à direita "Todos os itens". Os itens
   vêm da agenda (`studyReviewToday` → `all`), que já traz o id estável, quando
   volta e o intervalo atual; sem agenda (host de teste) cai para a lista
   guardada, com tudo vencendo hoje.

   `done` conta o que o aluno já marcou nesta abertura: o "1 de 3" não volta a
   "1 de 2" a cada item que sai da fila. */

/** @typedef {{id: string, at: number, kind: string}} MissedReview */
const board={data:null,selected:'',done:0,sequence:0,visit:0,grading:false,missed:/** @type {MissedReview|null} */ (null)};

function savedLabel(at){
 const time=Number(at);
 if(!Number.isFinite(time)||time<=0)return '';
 const date=new Date(time);
 return formatDate(date,{day:'numeric',month:'short'});
}

function warnOf(state){
 if(state==='missing')return message('review.warn.missing');
 if(state==='outside')return message('review.warn.outside');
 return '';
}

function entryOf(item){
 return {
  id:String(item.id||''),
  question:String(item.question||''),
  attempt:String(item.attempt||''),
  difficulty:String(item.difficulty||''),
  ref:coreRef(item.ref),
  due:item.active!==false&&item.dueNow!==false,
  when:String(item.nextLabel||message('review.when.today')),
  saved:savedLabel(item.createdAt),
  interval:wholeNat(item.interval),
  warn:warnOf(item.refState)
 };
}

function scheduleItems(){
 if(board.data)return board.data.items;
 return items().map((item,index)=>({...item,id:`item-${index}`,dueNow:true,active:true,nextLabel:message('review.when.today')}));
}

function courseName(){
 const courses=Array.isArray(S.appConfig?.courses)?S.appConfig.courses:[];
 const one=courses.find(course=>String(course.id)===String(S.currentCourseId));
 return String(one?.name||'');
}

function toList(array){
 return array.reduceRight((tail,head)=>({$:'Con',head,tail}),{$:'Nil'});
}

function focusKey(){
 const node=document.activeElement;
 const view=$('#review-view');
 if(!node||!view||!view.contains(node))return null;
 const id=/** @type {HTMLElement} */ (node).dataset?.id;
 const cls=['review-row','review-redo','review-similar','review-grade'].find(name=>node.classList.contains(name));
 return cls&&id?{cls,id,result:/** @type {HTMLElement} */ (node).dataset.result||''}:null;
}

function restoreFocus(key){
 if(!key)return;
 const selector=`.${key.cls}[data-id="${CSS.escape(key.id)}"]${key.result?`[data-result="${CSS.escape(key.result)}"]`:''}`;
 const node=$('#review-view')?.querySelector(selector);
 if(node)node.focus({preventScroll:true});
}

function paint(){
 const entries=scheduleItems().filter(item=>item.active!==false).map(entryOf);
 const known=Boolean(board.data);
 const due=entries.filter(entry=>entry.due).length;
 const key=focusKey();
 const bar=$('#review-bar');
 if(bar)renderChildren(bar,[reviewCore.reviewBar(courseName(),toNat(due),toNat(entries.length),known)]);
 const view=$('#review-view');
 if(!view)return;
 renderChildren(view,reviewCore.reviewBoard(toList(entries),String(board.selected||''),toNat(board.done),true));
 paintMissed(view.querySelector('.review-grades'));
 for(const kid of view.querySelectorAll('.review-card .review-question'))kid.tabIndex=-1;
 restoreFocus(key);
}

async function refresh(){
 const api=window.desk;
 if(typeof api?.studyReviewToday!=='function')return;
 const sequence=++board.sequence;
 try{
  const data=await api.studyReviewToday();
  if(sequence!==board.sequence)return;
  const all=Array.isArray(data?.all)?data.all:(Array.isArray(data?.items)?data.items:[]);
  board.data={items:all,summary:data?.summary||null};
  paint();
 }catch(error){
  if(sequence===board.sequence)toast(t('review.loadFailed',{reason:uiText(error.message)}));
 }
}

export function drawReview(){
 paint();
 refresh();
}

function selectReview(id){
 board.missed=null;
 board.selected=String(id||'');
 paint();
}

function paintMissed(grades){
 const missed=board.missed;
 if(!missed||grades?.querySelector('.review-grade')?.dataset.id!==missed.id)return;
 for(const button of grades.querySelectorAll('.review-grade'))button.disabled=true;
 const correction=document.createElement('div');
 correction.className='review-kind-correction';
 const row=renderErrorKindChips(missed.kind,tag=>amendMissed(missed,row,tag));
 const next=document.createElement('button');
 next.type='button';
 next.className='review-kind-next';
 next.textContent=t(scheduleItems().some(item=>item.dueNow)?'review.nextItem':'review.kind.done');
 next.addEventListener('click',()=>{
  selectReview('');
  $('#review-view .review-card .review-question')?.focus({preventScroll:true});
 });
 correction.append(row,next);
 grades.append(correction);
}

async function amendMissed(missed,row,kind){
 try{
  const changed=await window.desk.studyReviewKind({id:missed.id,at:missed.at,kind});
  if(!changed||board.missed!==missed)return;
  missed.kind=changed.kind;
  selectErrorKind(row,changed.kind);
 }catch(error){
  toast(error.message);
 }
}

async function gradeReview(id,result){
 const api=window.desk;
 if(!id||board.grading||board.missed||typeof api?.studyReviewGrade!=='function')return;
 board.grading=true;
 const visit=board.visit;
 const wasDue=scheduleItems().find(item=>String(item.id)===String(id))?.dueNow!==false;
 try{
  const graded=await api.studyReviewGrade({id,result});
  if(visit!==board.visit)return;
  const latest=graded?.item?.history?.[0];
  if(latest?.result==='errei'&&typeof api.studyReviewKind==='function'){
   board.missed={id,at:latest.at,kind:latest.kind};
  }
  if(wasDue)board.done+=1;
  board.selected=board.missed?id:'';
  toast(graded?.explain||message('review.graded'));
  await refresh();
  if(visit===board.visit)($('#review-view .review-kind-chip[aria-pressed=true]')||$('#review-view .review-card .review-question'))?.focus({preventScroll:true});
 }catch(error){
  toast(error.message);
 }finally{
  if(visit===board.visit)board.grading=false;
 }
}

function entryItem(id){
 return scheduleItems().find(item=>String(item.id)===String(id))||null;
}

/* ---------- a aba ---------- */

export function activateReview(){
 S.reviewActive=true;
 $('#references')?.classList.add('review');
 const bar=$('#review-bar'),view=$('#review-view');
 if(bar)bar.hidden=false;
 if(view)view.hidden=false;
 markCourseTab('review');
 board.done=0;board.selected='';board.data=null;
 board.missed=null;board.grading=false;board.visit+=1;
 updateContextSummary();
 drawReview();
}

export function deactivateReview(){
 board.missed=null;board.grading=false;board.visit+=1;
 S.reviewActive=false;
 $('#references')?.classList.remove('review');
 const bar=$('#review-bar'),view=$('#review-view');
 if(bar)bar.hidden=true;
 if(view)view.hidden=true;
}

function closeTab(){
 deactivateReview();
 markCourseTab(S.currentCourseId||'');
}

/* ---------- prompts (as duas ações de cada item) ---------- */

function items(){return Array.isArray(S.reviewItems)?S.reviewItems:[];}

function promptFor(item,kind){
 if(!item)return '';
 const prompt=reviewPrompt(coreItemPlain(item),kind);
 return prompt.length>MAX_PROMPT_CHARS?prompt.slice(0,MAX_PROMPT_CHARS):prompt;
}

function usePrompt(id,kind){
 const text=promptFor(entryItem(id),kind);
 if(!text)return;
 const prompt=$('#prompt');
 if(!prompt)return;
 prompt.value=text;
 prompt.focus();
 prompt.setSelectionRange?.(text.length,text.length);
 updateContextSummary();
 toast(message(kind==='redo'?'review.promptReady.redo':'review.promptReady.similar'));
}

/* ---------- salvar e remover ---------- */

async function saveReview(payload){
 try{
  const saved=await window.desk.reviewSave({...payload,courseId:S.currentCourseId});
  /* O `reviewSave` do host continua devolvendo array; a remoção com Desfazer
     responde `{items, undoToken, undoExpiresAt}` — as duas formas valem. */
  S.reviewItems=Array.isArray(saved)?saved:(Array.isArray(saved?.items)?saved.items:[]);
  board.data=null;
  drawReview();
  if(typeof saved?.undoToken==='string'&&saved.undoToken){
   showUndoNotice({
    kind:'review',
    token:saved.undoToken,
    expiresAt:saved.undoExpiresAt,
    scopeKey:String(S.currentCourseId||''),
    scopeNow:()=>String(S.currentCourseId||''),
    onUndone:result=>{
     if(Array.isArray(result?.items)){S.reviewItems=result.items;board.data=null;drawReview();}
    }
   }).catch(error=>console.error('Desfazer do caderno:',error?.message||error));
  }
  return true;
 }catch(err){
  toast(err.message);
  return false;
 }
}

/* Remover e editar vão pelo REGISTRO clicado (a identidade: mesma questão no
   mesmo material), como o host e o núcleo fazem — a posição da linha na tela não
   serve porque a lista é filtrada. */
async function removeItem(id){
 const item=entryItem(id);
 if(!item)return;
 if(!confirm(t('review.confirmRemove',{question:item.question.slice(0,60)})))return;
 if(await saveReview({mode:'remove',item:coreItemPlain(item)}))toast(message('review.removed'));
}

/* ---------- o diálogo ---------- */

/* A dica do diálogo diz também quando o PDF da referência não está à mão. */
function refStateSuffix(state){
 if(state==='missing')return ` · ${t('review.ref.stateMissing')}`;
 if(state==='outside')return ` · ${t('review.ref.stateOutside')}`;
 return '';
}

/** @param {{mode?: string, item?: any, ref?: any}} [options] */
function fillReviewDialog({mode='add',item,ref}={}){
 const dialog=dialogOf();
 if(!dialog)return null;
 window.desk.reviewDraftCancel?.(dialog._draftId).catch(()=>{});
 dialog._draftId='';dialog._dirty=new Set();
 const source=item||{};
 const reference=ref||source.ref||openRefOf();
 dialog._mode=mode;
 /* A origem da edição: o registro como estava quando o diálogo abriu. É por ele
    que o host acha o item no arquivo (mesmo que a lista tenha mudado entre o
    clique e o Salvar). */
 dialog._key=mode==='edit'?coreItem(source):null;
 dialog._ref=coreRef(reference);
 renderReview(
  String(source.question||''),
  String(source.attempt||''),
  String(source.difficulty||''),
  uiText(reviewCore.refHint(coreRef(reference)))+refStateSuffix(source.refState),
  String(source.errorKind||''),
  tag=>{
   dialog._dirty.add('errorKind');
   const row=dialog.querySelector('.review-kind-chips');
   if(row)selectErrorKind(row,tag);
  }
 );
 return dialog;
}

export function openReviewDialog(options={}){
 const dialog=dialogOf();
 if(!dialog)return;
 /* Uma proposta aberta não é substituída: o tutor recebe `busy`. */
 if(dialog.open&&dialog._proposalId)return;
 dialog._proposalId='';
 dialog._proposalSilent=false;
 fillReviewDialog(options);
 if(!dialog.open)dialog.showModal();
}

/* O tutor propôs um card: o mesmo diálogo, preenchido (`review-proposal.mjs`). */
export function openReviewProposal(payload){
 showProposal(dialogOf(),payload,{fill:fillReviewDialog,openRef:openRefOf,respond:window.desk?.reviewProposalRespond,t});
}

/* A tentativa vem da mensagem DO USUÁRIO que aquela resposta do Pi estava
   respondendo (a última `.message.user` antes da resposta clicada). Antes vinha
   sempre a PRIMEIRA do histórico, que não tem nada a ver com o que está sendo
   guardado. Numa ação geral (sem resposta na mão), a última do histórico é a
   pertinente. */
function attemptFrom(node){
 const root=$('#messages');
 if(!root)return '';
 /* O `innerText` é vazio fora da vista (`content-visibility`): a fonte é o
    `_raw` da mensagem (a mesma de `openReviewFromMessage`), com o mesmo
    tratamento; cai para `innerText` só sem `_raw` (#118). */
 const users=[...root.querySelectorAll('.message.user')];
 if(!users.length)return '';
 const before=node?users.filter(message=>message.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING):users;
 const target=(before.length?before:users).at(-1);
 const raw=target?._raw;
 if(typeof raw==='string'&&raw.trim())return raw;
 return String(target?.querySelector('.body')?.innerText||'');
}

/* Guardar a partir de uma mensagem do Pi: o que já existe na tela vira o
   rascunho do item. */
function draftStatus(text){
 const dialog=dialogOf(),form=dialog?.querySelector('#review-form');
 if(!form)return;
 const current=form.querySelector('#review-draft-status');
 if(current)current.textContent=uiText(text);
 else form.insertBefore(build(reviewCore.draftStatus(text)),form.lastElementChild);
}

export function openReviewFromMessage(node=null){
 const selection=String(window.getSelection?.()?.toString()||'').trim();
 const attempt=attemptFrom(node).trim(),ref=openRefOf();
 const question=String($('#exercise-title')?.value||'').trim();
 openReviewDialog({mode:'add',item:{question,attempt:attempt.slice(0,400),difficulty:selection.slice(0,240),ref}});
 const dialog=dialogOf();
 /* Guardado a partir da resposta: o chip dela toca o marcador enchendo (#61). */
 if(dialog)dialog._fromMessage=node;
 const answer=String(node?._raw||node?.querySelector('.body')?.innerText||'');
 if(!dialog||!answer.trim())return;
 /* Motor sem geração auxiliar (desconhecido): o caderno manual continua, mas a
    sugestão automática não é pedida — nada de fallback silencioso no Pi. */
 if(!supportsCapability('reviewDraft')){
  if(window.desk.reviewDraft)draftStatus(message('review.draft.unavailable'));
  return;
 }
 if(!window.desk.reviewDraft)return;
 const id=`review-${Date.now()}-${++draftSequence}`;dialog._draftId=id;
 draftStatus(message('review.draft.preparing'));
 window.desk.reviewDraft({id,question,attempt,answer,selection,ref}).then(item=>{
  for(const key of ['question','attempt','difficulty']){
   const field=dialog.querySelector(`#review-${key}`);
   if(field&&reviewCore.canFillDraft(dialog.open,dialog._draftId===id,!dialog._dirty.has(key)))field.value=String(item[key]||'');
  }
  const row=dialog.querySelector('.review-kind-chips');
  if(row&&reviewCore.canFillDraft(dialog.open,dialog._draftId===id,!dialog._dirty.has('errorKind')))selectErrorKind(row,item.errorKind);
  if(dialog.open&&dialog._draftId===id)draftStatus(message('review.draft.ready'));
 }).catch(error=>{
  if(dialog.open&&dialog._draftId===id)draftStatus(message('review.draft.failed',{reason:error.message}));
 });
}
let draftSequence=0;
$('#review-dialog')?.addEventListener('input',event=>{
 const key=event.target?.id?.replace(/^review-/,'');
 if(['question','attempt','difficulty'].includes(key))dialogOf()._dirty?.add(key);
});

function formItem(dialog){
 return {
  question:String(dialog.querySelector('#review-question')?.value||''),
  attempt:String(dialog.querySelector('#review-attempt')?.value||''),
  difficulty:String(dialog.querySelector('#review-difficulty')?.value||''),
  errorKind:String(dialog.querySelector('.review-kind-chip[aria-pressed=true]')?.getAttribute('data-kind')||''),
  ref:dialog._ref||openRefOf()
 };
}

$('#review-dialog')?.addEventListener('close',event=>{
 const dialog=event.currentTarget;
 const fromMessage=dialog._fromMessage;dialog._fromMessage=null;
 window.desk.reviewDraftCancel?.(dialog._draftId).catch(()=>{});dialog._draftId='';
 const item=formItem(dialog);
 /* A proposta não cai no `reviewSave` do botão: o host é quem grava, e só
    se o aluno aprovou. */
 if(dialog._proposalId){
  finishProposal(dialog,item,{respond:window.desk.reviewProposalRespond,toast,message,onItems:items=>{S.reviewItems=items;board.data=null;drawReview();}});
  return;
 }
 if(dialog.returnValue!=='ok')return;
 const mode=dialog._mode==='edit'?'edit':'add';
 const payload=mode==='edit'?{mode,key:dialog._key,item}:{mode:'add',item};
 saveReview(payload).then(saved=>{
  if(!saved)return;
  if(mode==='add')flashMark(fromMessage?.querySelector('.msg-review'),savedMark(),t('talk.saved'));
  toast(message(mode==='edit'?'review.updated':'review.saved'));
 });
});

/* ---------- os cliques da lista ---------- */

const reviewHandlers={
 CloseReview:()=>closeTab(),
 EditReview:event=>{
  const item=entryItem(event.currentTarget.dataset.id);
  if(item)openReviewDialog({mode:'edit',item:coreItemPlain(item)});
 },
 SimilarReview:event=>usePrompt(event.currentTarget.dataset.id,'similar'),
 RedoReview:event=>usePrompt(event.currentTarget.dataset.id,'redo'),
 RemoveReview:event=>removeItem(event.currentTarget.dataset.id),
 GradeReview:event=>gradeReview(event.currentTarget.dataset.id,event.currentTarget.dataset.result),
 SelectReview:event=>selectReview(event.currentTarget.dataset.id),
 OpenReviewRef:event=>{
  const button=event.currentTarget;
  closeTab();
  openRef(button.dataset.name||'',Number(button.dataset.page)||1,button.dataset.path||'').catch(error=>toast(error.message));
 }
};

/* A lista (e a barra) são re-montadas pelo núcleo a cada mudança, então os
   cliques são delegados no contêiner — a classe do botão diz qual ação é. */
function handlerFrom(node){
 const fromAttr=reviewHandlers[node.dataset?.handler||''];
 if(fromAttr)return fromAttr;
 if(node.classList?.contains('review-close'))return reviewHandlers.CloseReview;
 if(node.classList?.contains('review-edit'))return reviewHandlers.EditReview;
 if(node.classList?.contains('review-grade'))return reviewHandlers.GradeReview;
 if(node.classList?.contains('review-row'))return reviewHandlers.SelectReview;
 if(node.classList?.contains('review-similar'))return reviewHandlers.SimilarReview;
 if(node.classList?.contains('review-redo'))return reviewHandlers.RedoReview;
 if(node.classList?.contains('review-remove'))return reviewHandlers.RemoveReview;
 if(node.classList?.contains('review-ref'))return reviewHandlers.OpenReviewRef;
 return null;
}

function delegate(container){
 container?.addEventListener('click',event=>{
  const button=event.target?.closest?.('button');
  if(!button)return;
  const handler=handlerFrom(button);
  if(!handler)return;
  event.preventDefault();
  handler({currentTarget:button});
 });
}

delegate($('#review-view'));
delegate($('#review-bar'));

/* Trocar de matéria/conversa desativa o aviso de Desfazer: o token vale no
   escopo de onde o item saiu. A troca também é barrada pelo host, e os dados de
   recuperação continuam lá até o prazo. */
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
 window.addEventListener('desk-conversation-changed',()=>cancelUndoNotice());
}
/** O host desistiu da proposta: o loader registra o canal cedo e chama aqui só com o caderno carregado (#desempenho). @param {{id?: string}} payload @example cancelReviewProposal({id: 'p1'}) */
export function cancelReviewProposal(payload){silenceProposal(dialogOf(),payload);}
