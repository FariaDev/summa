// @ts-check
import {$,S,toast,markCourseTab,updateContextSummary,supportsCapability} from './state.mjs';
import {build,renderChildren} from './view-host.mjs';
import {renderReview} from './review-dialog.mjs';
import {selectErrorKind} from './review-kind-chips.mjs';
import {gradeForKey} from './review-keys.mjs';
import {createReviewGrading} from './review-grading.mjs';
import {openRef} from './nav-loader.mjs';
import {showUndoNotice,cancelUndoNotice} from './undo-deletion.mjs';
import reviewCore from './generated/review.core.js';
import {t,text as uiText} from './ui-text.mjs';
import {message} from './i18n.mjs';
import {icon} from '../icons.mjs';
import {flashMark,savedMark} from './icon-motion.mjs';
import {reviewPrompt} from './review-prompts.mjs';
import {showProposal,silenceProposal,finishProposal} from './review-proposal.mjs';
import {resolveCardReference} from './review-reference.mjs';
import {paintReviewRef} from './review-ref-picker-dom.mjs';
import {turnSource,turnRefsOf,citedRefFrom,lastAssistant} from './review-turn.mjs';
import {livroAberto} from './livros/aberto.mjs';
import {toNat} from './bend-nat.mjs';
import {abrirLivroDoCaderno} from './livros-estante.mjs';
import {coreRef,coreItem,coreItemPlain,entryOf} from './review-entry.mjs';
import {paintMathText} from './math-text.mjs';
import {subjectFigure} from './subject.mjs';
import {cardPile} from './hand-drawn.mjs';
import {createNotebookNotes,draftNoteQuestion} from './notebook-notes.mjs';
import {createTreino} from './treino.mjs';
import {errosView} from './erros-resumo.mjs';
import {offerAnki} from './anki-export.mjs';
import {addComposerText,composerField} from './composer/composer-field.mjs';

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
   cancelar o diálogo cancela a sugestão. A referência vem da conversa (#582).
   --------------------------------------------------------------------------- */

const MAX_PROMPT_CHARS = 4000;

const dialogOf=()=>$('#review-dialog');
const notebook=createNotebookNotes({
 course:()=>S.workspace?.kind==='course'?S.currentCourseId:'',
 api:window.desk,error:toast,ask:draftNoteQuestion,
 review:note=>openReviewDialog({item:{question:note.title},
  ref:{name:note.displayPath,path:'note:'+note.rel,page:1}}),
 shown:()=>{board.revealed='';paint();},
});
/* Treinar para a prova (`treino.mjs`): a rodada não passa pelo `grading`. */
const treino=createTreino({
 course:()=>S.workspace?.kind==='course'?S.currentCourseId:'',
 items:activeItems,
 tomorrow:async id=>{
  try{await window.desk.studyReviewTomorrow({id});await refresh();}catch(error){toast(error.message);}
 },
 changed:()=>paint(),
});

/* ---------- desenho ---------- */

/* O núcleo (`reviewBoard`) desenha uma coisa por vez: o item do dia ou a lista
   inteira. A tentativa e o "Como foi?" só entram depois de o aluno pedir
   (`board.revealed` é o id desse item; outro item volta fechado). Os itens vêm
   da agenda (`studyReviewToday` → `all`), que já traz o id estável, quando volta
   e o intervalo atual; sem agenda (host de teste) cai para a lista guardada,
   com tudo vencendo hoje.

   `done` conta o que o aluno já marcou nesta abertura: o "1 de 3" não volta a
   "1 de 2" a cada item que sai da fila. */

const board={data:/** @type {{items: Record<string, any>[], summary: unknown, errorPattern: string}|null} */ (null),selected:'',revealed:'',done:0,sequence:0};
const grading=createReviewGrading({items:scheduleItems,select:selectReview,refresh,scored:(wasDue,selected)=>{
 if(wasDue)board.done+=1;
 board.selected=selected;
 if(!selected)board.revealed='';
}});
let boardCourse='';

window.addEventListener('desk-workspace',()=>{
 if(S.reviewActive&&boardCourse!==S.currentCourseId)loadReviewBoard();
});

function scheduleItems(){
 if(board.data)return board.data.items;
 return items().map((item,index)=>({...item,id:`item-${index}`,dueNow:true,active:true,nextLabel:message('review.when.today')}));
}

/** Os itens ativos da matéria, ou null enquanto a agenda carrega. */
function activeItems(){
 return board.data?board.data.items.filter(item=>item.active!==false):null;
}

function toList(array){
 return array.reduceRight((tail,head)=>({$:'Con',head,tail}),{$:'Nil'});
}

function focusKey(){
 const node=document.activeElement;
 const view=$('#review-view');
 if(!node||!view||!view.contains(node))return null;
 const id=/** @type {HTMLElement} */ (node).dataset?.id;
 const cls=['review-row','review-reveal','review-redo','review-similar','review-grade'].find(name=>node.classList.contains(name));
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
 const key=focusKey();
 const bar=$('#review-bar');
 if(bar){
  bar.querySelector('.review-pdf-notes')?.remove();
  /* As anotações nos PDFs eram item do menu Estudar; a porta agora é o Caderno. */
  const notes=document.createElement('button');
  notes.type='button';notes.className='review-pdf-notes';notes.dataset.menu='OpenPdfNotes';notes.innerHTML=icon('textQuote');notes.append(Object.assign(document.createElement('span'),{textContent:t('study.notes')}));notes.setAttribute('aria-label',t('study.notes'));notes.dataset.tip=t('study.notes');
  bar.append(notes);
  bar.querySelector('.review-training')?.remove();
  /* À vista, o próprio treino tem a saída; de lado, o botão volta a ele. */
  if(S.workspace?.kind==='course'&&entries.length&&!trainingShown()){
   const train=document.createElement('button');
   train.type='button';train.className='review-training';train.textContent=t(treino.active()?'review.training.back':'review.training.title');
   notes.before(train);
  }
  paintLimit(bar);
 }
 const view=$('#review-view');
 if(!view)return;
 if(trainingShown()){
  renderChildren(view,treino.view());
  view.classList.remove('is-list');
  dressBoard(view);
  restoreFocus(key);
  return;
 }
 if(notebook.shownView()==='errors'){
  renderChildren(view,errosView(activeItems(),!treino.active()));
  view.classList.add('is-list');
  dressBoard(view);
  return;
 }
 const list=toList(entries),selected=String(board.selected||'');
 const current=reviewCore.currentId(reviewCore.currentEntry(list,selected));
 const revealed=!!current&&current===board.revealed;
 renderChildren(view,reviewCore.reviewBoard(list,selected,toNat(board.done),revealed,notebook.all(),board.data?.errorPattern||''));
 view.classList.toggle('is-list',notebook.all());
 dressBoard(view);
 /* Livre não tem matéria: não há baralho a montar. */
 if(notebook.all()&&S.workspace?.kind==='course')offerAnki(view,{items:activeItems(),toast,save:file=>window.desk.reviewExport(file),
  course:S.appConfig?.courses?.find(entry=>entry.id===S.currentCourseId)?.name||S.currentCourseId});
 grading.paint(view.querySelector('.review-grades'),known);
 restoreFocus(key);
 if(known&&rowWait){
  /* Mudar a pergunta muda o id do cartão: vale o que tem a pergunta salva. */
  const id=scheduleItems().find(item=>item.question===rowQuestion)?.id||rowWait;rowWait='';
  if(notebook.all())(view.querySelector(`.review-row[data-id="${CSS.escape(id)}"]`)||view.querySelector('.review-row'))?.focus({preventScroll:true});
 }
}

/* O que o núcleo não desenha: os traços, a figura da matéria, a fórmula. */
function dressBoard(view){
 for(const track of view.querySelectorAll('.review-bar-track'))track.style.setProperty('--steps',String(track.max));
 const course=S.appConfig?.courses?.find(entry=>entry.id===S.currentCourseId);
 const finished=view.querySelector('.review-done');
 if(finished&&board.done&&!trainingShown()){
  /* Só quem acabou de revisar vê a pilha. */
  finished.prepend(cardPile());
  finished.querySelector('.review-empty-title').textContent=t('review.done.finished');
 }else{
  const figure=course&&subjectFigure(course);
  if(figure)finished?.prepend(figure);
 }
 /* O enunciado e a tentativa podem trazer fórmula, como a conversa que os gerou. */
 paintMathText(view.querySelectorAll('.review-question,.review-attempt,.review-trouble,.review-row-title,.erros-question'));
 /* Como nas abas, o material aparece sem a extensão; `data-name` guarda o nome inteiro. */
 for(const node of view.querySelectorAll('.review-ref,.review-row-src'))node.textContent=(node.textContent||'').replace(/\.pdf(?=,)/i,'');
 for(const kid of view.querySelectorAll('.review-card .review-question'))kid.tabIndex=-1;
}

async function refresh(){
 const api=window.desk;
 if(typeof api?.studyReviewToday!=='function')return;
 const sequence=++board.sequence;
 try{
  const data=await api.studyReviewToday();
  if(sequence!==board.sequence)return;
  const all=Array.isArray(data?.all)?data.all:(Array.isArray(data?.items)?data.items:[]);
  board.data={items:all,summary:data?.summary||null,errorPattern:String(data?.errorPattern?.text||'')};
  paint();
  if(trainingWaits){trainingWaits=false;if(trainingShown())focusTraining();}
  if(cardWait)focusCard();
  if(focusWaits){focusWaits=false;if(document.activeElement===document.body||$('#review-view')?.contains(document.activeElement))focusErrors();}
  if(errorsWait){errorsWait=false;if(notebook.shownView()==='errors')focusErrors();}
  window.dispatchEvent(new CustomEvent('desk-review-summary',{detail:{due:data?.summary?.due}}));
 }catch(error){
  if(sequence!==board.sequence)return;
  toast(t('review.loadFailed',{reason:uiText(error.message)}));
  /* Sem a agenda não há contagem: a escolha do treino ficaria em branco. */
  if(!board.data&&treino.stage()==='choice')treino.leave();
 }
}

/* Cada matéria guarda até `maxItems` itens (regra do núcleo); os de livro contam à parte. */
const ownItems=(items=S.reviewItems)=>(items||[]).filter(item=>!String(item?.ref?.path||'').startsWith('livro:'));
const sameItem=(one,other)=>one.question===other.question&&one.ref?.path===other.ref?.path&&one.ref?.page===other.ref?.page;

/** Avisa quando guardar um item tirou o mais antigo. */
function warnDropped(before,after){
 const old=ownItems(before),limit=Number(reviewCore.maxItems()),last=old.at(-1);
 if(old.length>=limit&&ownItems(after).length>=limit&&!ownItems(after).some(item=>sameItem(item,last)))toast(message('review.limit.dropped'));
}

function paintLimit(bar){
 bar.querySelector('.review-limit')?.remove();
 const count=ownItems().length;
 if(S.workspace?.kind!=='course'||count<Number(reviewCore.maxItems()))return;
 const note=document.createElement('p');
 note.className='review-limit';note.textContent=t('review.limit.full',{count});
 bar.append(note);
}

function drawReview(){
 paint();
 refresh();
}

/** Atualiza a lista e a contagem depois de uma alteração vinda do leitor.
 * @param {any[]} items @example applyReviewItems(items)
 */
export function applyReviewItems(items){
 warnDropped(S.reviewItems,items);
 S.reviewItems=items;board.data=null;drawReview();
}

function selectReview(id){
 grading.accept();
 board.selected=String(id||'');board.revealed='';
 paint();
}

/** Começa o treino, ou volta ao que ficou de lado; o convite de fora do Caderno
 * (`again`) não reabre um placar já visto. */
function openTraining(again=false){
 if(treino.active()&&!(again&&treino.stage()==='end'))treino.resume();else treino.open();
 if(notebook.shownView()!=='review')notebook.showReview();
 trainingWaits=!board.data;
 focusTraining();
}
const trainingShown=()=>treino.showing()&&!['all','errors'].includes(notebook.shownView());
/* A escolha e os erros só aparecem com a agenda lida: o foco espera por ela. */
let trainingWaits=false,errorsWait=false;
/** O cartão que a Busca achou, até a agenda chegar. @type {{question?: string, path?: string, page?: number}|null} */
let cardWait=null;
/* A lista muda duas vezes ao tirar ou devolver um cartão: já, e com a agenda relida. */
let focusWaits=false;
function focusSoon(){
 focusWaits=!board.data;
 focusErrors();
}

/** Mostra na revisão o cartão achado na Busca. @param {{question?: string, path?: string, page?: number}} card @example openReviewCard({question:'O que é um limite?'}); */
export function openReviewCard(card){
 cardWait=card;
 if(board.data)focusCard();
}

function focusCard(){
 const want=cardWait||{};cardWait=null;
 const same=scheduleItems().filter(item=>String(item.question||'').startsWith(String(want.question||'\0')));
 const item=same.find(one=>String(one.ref?.path||'')===String(want.path||'')&&(Number(one.ref?.page)||1)===(Number(want.page)||1))||same[0];
 if(!item)return;
 treino.setAside();selectReview(item.id);notebook.showReview();focusErrors();
}

function showErrors(){
 notebook.showErrors();
 errorsWait=!board.data;
 focusErrors();
}

function focusErrors(){
 const view=$('#review-view');
 /** @type {HTMLElement|null} */(view?.querySelector('.review-question,.review-empty-title')||null)?.focus({preventScroll:true});
 if(view)view.scrollTop=0;
}

/** Leva o foco ao que a etapa pede: a primeira escolha, a questão ou o placar. */
function focusTraining(){
 const view=$('#review-view');
 /** @type {HTMLElement|null} */(view?.querySelector('.treino-pick:not(:disabled)')||view?.querySelector('.review-question,.review-empty-title')||null)?.focus({preventScroll:true});
 if(view)view.scrollTop=0;
}

/* Só aqui a tentativa passa a existir na tela. */
function revealReview(id){
 if(trainingShown()){treino.reveal();$('#review-view .review-grade')?.focus({preventScroll:true});return;}
 board.selected=board.revealed=String(id||'');
 paint();
 $('#review-view .review-grade')?.focus({preventScroll:true});
}

function entryItem(id){
 return scheduleItems().find(item=>String(item.id)===String(id))||null;
}

/* ---------- a aba ---------- */

/** Abre o Notebook, opcionalmente direto na revisão ou em uma nota.
 * @param {string} [target] 'review', 'treino', 'erros' ou o caminho de uma nota @example activateReview('Notas/Indução.md');
 */
export function activateReview(target){
 if(target==='review')treino.setAside();
 if(S.reviewActive&&target){if(target==='review')notebook.showReview();else if(target==='treino')openTraining(true);else if(target==='erros')showErrors();else notebook.showNote(target);return;}
 S.reviewActive=true;
 $('#references')?.classList.add('review');
 const bar=$('#review-bar'),view=$('#review-view');
 if(bar)bar.hidden=false;
 const section=['review','treino','erros'].includes(target||'');
 if(view)notebook.open(section?'':target);
 if(section)notebook.showReview();
 markCourseTab('review');
 updateContextSummary();
 loadReviewBoard();
 if(target==='treino')openTraining(true);
 if(target==='erros')showErrors();
}

function loadReviewBoard(){
 treino.keepScope();
 boardCourse=S.currentCourseId;
 board.sequence++;
 board.done=0;board.selected='';board.revealed='';board.data=null;
 grading.reset();
 drawReview();
}

export function deactivateReview(){
 grading.reset();
 S.reviewActive=false;
 $('#references')?.classList.remove('review');
 const bar=$('#review-bar'),view=$('#review-view');
 if(bar)bar.hidden=true;
 if(view)notebook.close();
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
 const prompt=composerField();
 if(!prompt)return;
 window.dispatchEvent(new CustomEvent('desk-review-prompt',{detail:kind}));
 const full=addComposerText(text);
 prompt.dispatchEvent(new Event('input',{bubbles:true}));
 prompt.focus();
 prompt.setSelectionRange?.(full.length,full.length);
 updateContextSummary();
 toast(message(kind==='redo'?'review.promptReady.redo':'review.promptReady.similar'));
}

/* ---------- salvar e remover ---------- */

async function saveReview(payload){
 try{
  const ref=(payload.key||payload.item)?.ref?.path;
  const book=/^livro:[a-f0-9]{64}$/.test(ref||'')?ref:'';
  const saved=await window.desk.reviewSave({...payload,courseId:book||S.currentCourseId});
  /* O `reviewSave` do host continua devolvendo array; a remoção com Desfazer
     responde `{items, undoToken, undoExpiresAt}` — as duas formas valem. */
  const items=Array.isArray(saved)?saved:(Array.isArray(saved?.items)?saved.items:[]);
  if(payload.mode==='add')warnDropped(S.reviewItems,items);
  S.reviewItems=items;
  board.data=null;
  drawReview();
  if(typeof saved?.undoToken==='string'&&saved.undoToken){
   showUndoNotice({
    kind:'review',
    token:saved.undoToken,
    reviewCourseId:book,
    expiresAt:saved.undoExpiresAt,
    scopeKey:String(S.currentCourseId||''),
    scopeNow:()=>String(S.currentCourseId||''),
    onUndone:result=>{
     if(Array.isArray(result?.items)){S.reviewItems=result.items;board.data=null;drawReview();if(S.reviewActive)focusSoon();}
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
 /* Sem pergunta antes: o aviso já oferece Desfazer. */
 if(!await saveReview({mode:'remove',item:coreItemPlain(item)}))return;
 /* O botão saiu com o cartão: o foco vai ao próximo, ou ao fim da lista. */
 if(document.activeElement===document.body)focusSoon();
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
 const reference=ref||source.ref||{name:'',page:1,path:''};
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
  (String(reference.path||'').startsWith('note:')?String(reference.name):uiText(reviewCore.refHint(coreRef(reference))))+refStateSuffix(source.refState),
  String(source.errorKind||''),
  tag=>{
   dialog._dirty.add('errorKind');
   const row=dialog.querySelector('.review-kind-chips');
   if(row)selectErrorKind(row,tag);
  },
  mode==='edit'&&source.solution?String(source.solution):null
 );
 /* Editar um cartão de livro não troca a referência: o host grava a chave do
    exercício original. O seletor some para a edição não ser um no-op (#582). */
 paintReviewRef(dialog,{locked:mode==='edit'&&String(reference.path||'').startsWith('livro:')});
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
 /* O Esc não muda o `returnValue`: sem isto valeria o Guardar da vez anterior. */
 const heading=dialog._mode==='edit'&&$('#review-dialog-title');if(heading)heading.textContent=t('review.editTitle');
 if(!dialog.open){dialog.returnValue='';dialog.showModal();}
}

/* O tutor propôs um card: o mesmo diálogo, preenchido (`review-proposal.mjs`).
   A referência segue a mesma regra do cartão manual (#582). */
export function openReviewProposal(payload){
 const root=$('#messages');
 const source=turnSource(root,null);
 const ref=resolveCardReference({studentText:source.text,citedRef:citedRefFrom(lastAssistant(root)),book:livroAberto(),turnRefs:turnRefsOf(source,S.library)});
 showProposal(dialogOf(),{...payload,ref},{fill:fillReviewDialog,respond:window.desk?.reviewProposalRespond,t});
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
 const source=turnSource($('#messages'),node);
 const question=String($('#exercise-title')?.value||'').trim();
 const ref=resolveCardReference({studentText:source.text,citedRef:citedRefFrom(node),book:livroAberto(),turnRefs:turnRefsOf(source,S.library)});
 /* A tentativa começa vazia (#543): a pergunta do aluno não é tentativa. O
    rascunho do tutor recebe a fala inteira e extrai a tentativa, ou deixa
    vazio quando ela não existe. */
 openReviewDialog({mode:'add',item:{question,attempt:'',difficulty:selection.slice(0,240),ref}});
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
 window.desk.reviewDraft({id,question,attempt:source.text,answer,selection,ref}).then(item=>{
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
 const solution=dialog.querySelector('#review-solution')?.value;
 return {
  question:String(dialog.querySelector('#review-question')?.value||''),
  attempt:String(dialog.querySelector('#review-attempt')?.value||''),
  ...(solution!==undefined?{solution}:{}),
  difficulty:String(dialog.querySelector('#review-difficulty')?.value||''),
  errorKind:String(dialog.querySelector('.review-kind-chip[aria-pressed=true]')?.getAttribute('data-kind')||''),
  ref:dialog._ref||{name:'',page:1,path:''}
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
  finishProposal(dialog,item,{respond:window.desk.reviewProposalRespond,toast,message,onItems:applyReviewItems,
   /* Não gravou: volta como card comum, com o que foi escrito. */
   onFailed:lost=>{if(!dialog.open)openReviewDialog({mode:'add',item:lost,ref:lost.ref});}});
  return;
 }
 if(dialog.returnValue!=='ok')return;
 const mode=dialog._mode==='edit'?'edit':'add';
 const payload=mode==='edit'?{mode,key:dialog._key,item}:{mode:'add',item};
 saveReview(payload).then(saved=>{
  if(!saved){
   /* Não gravou: o diálogo volta com o que foi escrito, para tentar de novo. */
   if(dialog.open)return;
   openReviewDialog({mode,item});
   dialog._key=payload.key||null;dialog._fromMessage=fromMessage;
   return;
  }
  if(mode==='edit'&&cardFrom)backToAll(item.question);
  if(mode==='add')flashMark(fromMessage?.querySelector('.msg-review'),savedMark(),t('talk.saved'));
  toast(message(mode==='edit'?'review.updated':'review.saved'));
 });
});

/* ---------- os cliques da lista ---------- */

/** O cartão aberto a partir de "Todos": salvo, a pessoa volta à lista, na linha dele. */
let cardFrom='';
/** A linha que recebe o foco quando a agenda relida chegar. */
let rowWait='',rowQuestion='';
/** @param {string} question a pergunta salva */
function backToAll(question){
 rowQuestion=question;rowWait=cardFrom;cardFrom='';
 notebook.showAll();
}

const reviewHandlers={
 EditReview:event=>{
  const item=entryItem(event.currentTarget.dataset.id);
  if(item?.id!==cardFrom)cardFrom='';
  if(item)openReviewDialog({mode:'edit',item:coreItemPlain(item)});
 },
 SimilarReview:event=>usePrompt(event.currentTarget.dataset.id,'similar'),
 RedoReview:event=>usePrompt(event.currentTarget.dataset.id,'redo'),
 RemoveReview:event=>removeItem(event.currentTarget.dataset.id),
 GradeReview:event=>grading.grade(event.currentTarget.dataset.id,event.currentTarget.dataset.result),
 OpenTraining:()=>openTraining(),
 StartTraining:event=>{treino.start(event.currentTarget.dataset.pick==='all');focusTraining();},
 TrainErrors:()=>{treino.open();treino.start(false);notebook.showReview();focusTraining();},
 GradeTraining:event=>{treino.answer(event.currentTarget.dataset.result==='missed');focusTraining();},
 LeaveTraining:()=>{treino.leave();$('#review-bar .review-training')?.focus({preventScroll:true});},
 TrainingTomorrow:async event=>{
  const id=event.currentTarget.dataset.id;
  await treino.reviewTomorrow(id);
  $('#review-view')?.querySelector(`.review-row[data-id="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
 },
 SelectReview:event=>{cardFrom=notebook.all()?event.currentTarget.dataset.id:'';treino.setAside();selectReview(event.currentTarget.dataset.id);notebook.showReview();$('#review-view .review-question')?.focus({preventScroll:true});},
 RevealReview:event=>revealReview(event.currentTarget.dataset.id),
 ShowAllReviews:()=>notebook.showAll(),
 OpenReviewRef:event=>{
  const button=event.currentTarget;
  if(button.dataset.path?.startsWith('note:')){notebook.showNote(button.dataset.path.slice(5));return;}
  closeTab();
  const book=/^livro:([a-f0-9]{64})$/.exec(button.dataset.path||'');
  if(book){markCourseTab('/livros');abrirLivroDoCaderno(book[1],Number(button.dataset.page)||1);return;}
  openRef(button.dataset.name||'',Number(button.dataset.page)||1,button.dataset.path||'').catch(error=>toast(error.message));
 }
};

/* A lista (e a barra) são re-montadas pelo núcleo a cada mudança, então os
   cliques são delegados no contêiner — a classe do botão diz qual ação é. */
function handlerFrom(node){
 const fromAttr=reviewHandlers[node.dataset?.handler||''];
 if(fromAttr)return fromAttr;
 if(node.classList?.contains('review-training'))return reviewHandlers.OpenTraining;
 if(node.classList?.contains('treino-pick'))return reviewHandlers.StartTraining;
 if(node.classList?.contains('erros-train'))return reviewHandlers.TrainErrors;
 if(node.classList?.contains('treino-grade'))return reviewHandlers.GradeTraining;
 if(node.classList?.contains('treino-leave'))return reviewHandlers.LeaveTraining;
 if(node.classList?.contains('treino-tomorrow'))return reviewHandlers.TrainingTomorrow;
 if(node.classList?.contains('review-reveal'))return reviewHandlers.RevealReview;
 if(node.classList?.contains('review-show-all'))return reviewHandlers.ShowAllReviews;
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
  handler({currentTarget:button,detail:event.detail});
 });
}

delegate($('#review-view'));
delegate($('#review-bar'));
document.addEventListener('keydown',event=>{
 const grade=S.reviewActive?gradeForKey(event,$('#review-view')):null;
 if(!grade)return;
 event.preventDefault();
 grade.click();
});

/* Trocar de matéria/conversa desativa o aviso de Desfazer: o token vale no
   escopo de onde o item saiu. A troca também é barrada pelo host, e os dados de
   recuperação continuam lá até o prazo. */
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
 window.addEventListener('desk-conversation-changed',()=>cancelUndoNotice());
}
/** O host desistiu da proposta: o loader registra o canal cedo e chama aqui só com o caderno carregado (#desempenho). @param {{id?: string}} payload @example cancelReviewProposal({id: 'p1'}) */
export function cancelReviewProposal(payload){silenceProposal(dialogOf(),payload);}
