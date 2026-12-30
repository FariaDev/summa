// @ts-check
/* O Plano na folha (#110, redesenho): duas partes, Plano e Estatísticas. No
   Plano, a próxima prova em cima, as tarefas da matéria, as Observações e as
   outras provas. As regras estão em `study-plan.mjs`; aqui só o DOM e os eventos.
   A linha da lateral é o `#study-plan-menu` do index; as Estatísticas chegam pelo
   evento `desk-plan-stats`, que o `main.mjs` atende sob demanda. */
import {$, S, save, visiblePageRef, toast} from '../state.mjs';
import {openRef} from '../nav-loader.mjs';
import {FREE_COURSE_ID} from './free-study-base.mjs';
import {planShown} from '../tab-choice.mjs';
import {icon} from '../../icons.mjs';
import {t, formatDate} from '../ui-text.mjs';
import {draftExamPrompt} from './exam-composer.mjs';
import {openRowMenu} from './row-menu.mjs';
import {growField} from '../field-grow.mjs';
import {startExamRound} from './no-hints-round.mjs';
import {isoOfDay, localDayOf} from './study-stats-range.mjs';
import * as plan from './study-plan.mjs';
import {showUndoNotice} from '../undo-deletion.mjs';

/** @typedef {{id: string, action: string}} FocusTarget controle a focar depois de repintar (`data-id` + `data-action`) */
/** @typedef {{courseId: string, id: string, name: string, date: string}} ExamDraft prova aberta no formulário, ainda não salva */

/** @type {HTMLElement | null} */
let menu = null;
/** @type {HTMLElement | null} */
let pop = null;
/** @type {'plan' | 'stats'} a parte à vista */
let part = 'plan';
/** @type {ExamDraft | null} o formulário de prova sai daqui, não do plano salvo: fechar o Plano (Tab depois de Cancelar, clique fora) e reabrir não apaga o digitado (como o Backup na #449) */
let examDraft = null;

/**
 * O Plano vale só numa matéria: no Livre o gatilho fica desligado.
 * @param {{kind: string} | null} workspace
 * @example planAvailable({kind: 'free'}) // false no Livre
 */
function planAvailable(workspace) {
  if (!planShown(S.appConfig?.desk)) return false;
  return Boolean(S.currentCourseId) && S.currentCourseId !== FREE_COURSE_ID && workspace?.kind !== 'free';
}

/**
 * Cria um elemento. Texto entra como nó de texto; `value`/`checked` são propriedades (o valor do usuário nunca vira HTML).
 * @param {string} tag
 * @param {Record<string, string | boolean | number>} [props]
 * @param {Array<Node | string | null | undefined | false>} [children]
 * @returns {HTMLElement}
 * @example make('button', {type: 'button', 'data-action': 'add'}, 'Nova tarefa')
 */
function make(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'value' || key === 'checked') Object.assign(node, {[key]: value});
    else node.setAttribute(key, String(value));
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

/**
 * Ícone do host dentro de um nó (o SVG é constante do `icons.mjs`).
 * @param {string} name
 * @returns {HTMLElement}
 * @example iconNode('close')
 */
function iconNode(name) {
  const span = make('span', {class: 'study-plan-icon', 'aria-hidden': 'true'});
  span.innerHTML = icon(name);
  return span;
}

/** @param {string} path @returns {string} só o nome do arquivo */
function baseName(path) {
  return path.split(/[\\/]/).pop() || path;
}

/**
 * Pinta o gatilho: o rótulo e o "agora" (a primeira tarefa não marcada).
 * @returns {void}
 * @example paintTrigger()
 */
function paintTrigger() {
  if (!menu) return;
  /* Na Livre a linha fica, desligada: sumir faria as matérias pularem embaixo do cursor. */
  menu.hidden = !S.currentCourseId || !planShown(S.appConfig?.desk);
  const row = /** @type {HTMLButtonElement|null} */ (menu.querySelector('.study-plan-trigger'));
  if (row) row.disabled = !planAvailable(S.workspace);
  const cur = plan.studyPlanSnapshot();
  const now = cur.tasks.find((task) => task.id === plan.currentTaskId(cur));
  const trigger = menu.querySelector('.study-plan-trigger');
  const label = trigger?.querySelector('.study-plan-now');
  const nowText = now ? t('plan.now', {text: now.text}) : '';
  if (label) label.textContent = nowText ? ` ${nowText}` : '';
  /* O `title` do HTML venceria a dica pintada aqui e ficaria no idioma antigo. */
  trigger?.removeAttribute('title');
  trigger?.setAttribute('data-tip', row?.disabled ? t('plan.freeTip') : nowText || t('plan.title'));
}

/**
 * Uma tool de linha (subir, descer, apagar): ícone com nome acessível.
 * @param {string} action
 * @param {string} key chave do catálogo do rótulo
 * @param {string} iconName
 * @param {string} id
 * @param {boolean} [disabled]
 * @returns {HTMLElement}
 */
function toolButton(action, key, iconName, id, disabled = false) {
  const label = t(key);
  const button = make('button', {type: 'button', class: `study-plan-tool ${action}`, 'data-action': action, 'data-id': id, title: label, 'aria-label': label});
  if (disabled) button.setAttribute('disabled', '');
  button.append(iconNode(iconName));
  return button;
}

/**
 * Uma linha de tarefa: a caixa, o texto editável no lugar, o PDF ligado e, com o
 * mouse ou o foco na linha, subir, descer, apagar e o menu do PDF.
 * @param {plan.PlanTask} task
 * @param {string} nowId
 * @param {number} index
 * @param {number} total
 * @returns {HTMLElement}
 */
function taskRow(task, nowId, index, total) {
  const classes = ['study-plan-row', task.done ? 'done' : '', task.id === nowId ? 'now' : ''].filter(Boolean).join(' ');
  const text = /** @type {HTMLTextAreaElement} */ (make('textarea', {class: 'study-plan-text', rows: '1', value: task.text, maxlength: String(plan.PLAN_LIMITS.text), 'data-action': 'text', 'data-id': task.id, 'aria-label': t('plan.task')}));
  growField(text);
  const reference = task.pdf ? t('plan.linked', {name: baseName(task.pdf).replace(/\.pdf$/i, ''), page: task.page}) : '';
  return make('div', {class: classes}, [
    make('input', {type: 'checkbox', checked: task.done, 'data-action': 'done', 'data-id': task.id, 'aria-label': task.text || t('plan.done')}),
    text,
    make('div', {class: 'study-plan-tools'}, [
      toolButton('up', 'plan.up', 'chevronUp', task.id, index === 0),
      toolButton('down', 'plan.down', 'chevronDown', task.id, index === total - 1),
      toolButton('remove', 'plan.remove', 'close', task.id),
      toolButton('pdf', 'plan.pdfMenu', 'more', task.id),
    ]),
    reference ? make('button', {type: 'button', class: 'study-plan-ref', 'data-action': 'open', 'data-id': task.id, title: baseName(task.pdf), 'aria-label': `${t('plan.open')}: ${reference}`}, [reference]) : null,
  ]);
}

/* O PDF ligado à tarefa: ligar, trocar e desligar. */
/** @param {HTMLElement} anchor @param {string} id */
function openPdfMenu(anchor, id) {
  const task = taskOf(id);
  if (!task) return;
  const ref = visiblePageRef();
  /** @type {import('./row-menu.mjs').RowMenuItem[]} */
  const items = [];
  if (ref) items.push({label: t(task.pdf ? 'plan.relink' : 'plan.link'), run: () => linkToOpenPdf(id)});
  if (task.pdf) items.push({label: t('plan.unlink'), run: () => unlinkFromPdf(id)});
  if (items.length) openRowMenu(anchor, items);
  else toast(t('plan.pdfNone'));
}

/** Os dois rótulos de cima; sem matéria aberta só há Estatísticas, e eles saem. @returns {HTMLElement} */
function partTabs() {
  const box = make('div', {class: 'notebook-segment', role: 'tablist', 'aria-label': t('plan.trigger')}, ['plan', 'stats'].map((id) => make('button', {
    type: 'button', role: 'tab', id: `plan-tab-${id}`, 'data-part': id, 'data-label': t(id === 'plan' ? 'plan.trigger' : 'plan.stats'), 'aria-controls': `plan-${id}`, 'aria-selected': String(part === id), tabindex: part === id ? '0' : '-1',
  }, [t(id === 'plan' ? 'plan.trigger' : 'plan.stats')])));
  box.hidden = !planAvailable(S.workspace);
  return box;
}

/** @param {'plan' | 'stats'} id @param {{focus?: boolean}} [options] */
function showPart(id, {focus = false} = {}) {
  part = planAvailable(S.workspace) ? id : 'stats';
  renderPop();
  if (focus) /** @type {HTMLElement | null} */ (pop?.querySelector(`#plan-tab-${part}`) ?? null)?.focus();
}

/**
 * A próxima abertura do Plano mostra as Estatísticas.
 * @example preparePlanStats(); showStagePanel('plan');
 */
export function preparePlanStats() {
  showPart('stats');
}

/**
 * Repinta a parte à vista. A das Estatísticas mantém o próprio desenho.
 * @returns {void}
 * @example renderPop()
 */
function renderPop() {
  if (!pop) return;
  if (!planAvailable(S.workspace)) part = 'stats';
  let page = /** @type {HTMLElement | null} */ (pop.querySelector('.plan-page'));
  if (!page) {
    page = make('div', {class: 'plan-page'}, [
      make('div', {class: 'plan-tabs'}),
      make('div', {id: 'plan-plan', role: 'tabpanel', 'aria-labelledby': 'plan-tab-plan'}),
      make('div', {id: 'plan-stats', role: 'tabpanel', 'aria-labelledby': 'plan-tab-stats'}),
    ]);
    pop.replaceChildren(page);
  }
  const [tabs, body, stats] = /** @type {HTMLElement[]} */ ([...page.children]);
  tabs.replaceChildren(partTabs());
  body.hidden = part !== 'plan';
  stats.hidden = part !== 'stats';
  if (part === 'plan') renderPlan(body);
  else if (S.stagePanel === 'plan') window.dispatchEvent(new CustomEvent('desk-plan-stats', {detail: {host: stats}}));
}

/** @param {HTMLElement} body */
function renderPlan(body) {
  const cur = plan.studyPlanSnapshot(), atTaskLimit = cur.tasks.length >= plan.PLAN_LIMITS.tasks;
  const exams = cur.exams ?? [];
  const today = isoOfDay(localDayOf(new Date()));
  const next = plan.nextExam(cur, today);
  const done = cur.tasks.filter((task) => task.done).length;
  const nowId = plan.currentTaskId(cur);
  const draft = currentDraft(exams);
  const others = exams.filter((exam) => exam.id !== next?.id);
  const addExam = make('button', {type: 'button', class: 'study-plan-add', 'data-action': 'exam-add'}, [iconNode('plus'), t('plan.exam.add')]);
  if (exams.length >= plan.PLAN_LIMITS.exams) addExam.setAttribute('disabled', '');
  body.replaceChildren(...[
    next && (draft?.id === next.id ? examForm(draft) : examHead(next, today)),
    make('div', {class: 'plan-title'}, [
      make('h3', {}, [t('plan.tasks')]),
      cur.tasks.length ? make('span', {class: 'study-plan-count'}, [t('plan.count', {done, total: cur.tasks.length})]) : null,
    ]),
    cur.tasks.length ? null : make('p', {class: 'study-plan-empty'}, [t('plan.empty')]),
    make('div', {class: 'study-plan-list'}, cur.tasks.map((task, index) => taskRow(task, nowId, index, cur.tasks.length))),
    make('button', {type: 'button', class: 'study-plan-add', 'data-action': 'add', ...(atTaskLimit ? {disabled: '', 'aria-describedby': 'study-plan-task-limit'} : {})}, [iconNode('plus'), t('plan.add')]),
    atTaskLimit ? make('p', {id: 'study-plan-task-limit'}, [t('plan.taskLimit', {max: plan.PLAN_LIMITS.tasks})]) : null,
    make('h3', {}, [make('label', {for: 'study-plan-notes'}, [t('plan.notes')])]),
    make('textarea', {id: 'study-plan-notes', 'data-action': 'notes', rows: '3', maxlength: String(plan.PLAN_LIMITS.notes), value: cur.notes}),
    others.length ? make('h3', {id: 'study-plan-exams-title'}, [t(next ? 'plan.exam.others' : 'plan.exam.title')]) : null,
    others.length ? make('ul', {class: 'study-plan-exam-list', 'aria-labelledby': 'study-plan-exams-title'}, others.map((exam) => make('li', {}, [draft?.id === exam.id ? examForm(draft) : examRow(exam)]))) : null,
    draft && !draft.id ? examForm(draft) : addExam,
  ].filter((node) => node instanceof HTMLElement));
}

/** @param {plan.PlanExam[]} exams @returns {ExamDraft | null} o rascunho, se ainda é desta matéria e da prova que existe */
function currentDraft(exams) {
  const draft = examDraft;
  if (draft && (draft.courseId !== S.currentCourseId || (draft.id && !exams.some(exam => exam.id === draft.id)))) examDraft = null;
  return examDraft;
}

/** @param {plan.PlanExam} exam */
const examDate = (exam) => formatDate(new Date(exam.date), {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'});

/** A próxima prova, em título, com o que dá para fazer por ela. @param {plan.PlanExam} exam @param {string} today */
function examHead(exam, today) {
  const days = plan.examOfferDays(exam, today);
  const left = Math.round((Date.parse(exam.date) - Date.parse(today)) / 86400000);
  const title = left > 1 ? t('plan.exam.in', {name: exam.name, days: left}) : t(left === 1 ? 'plan.exam.tomorrow' : 'plan.exam.today', {name: exam.name});
  const offer = (/** @type {string} */ action, /** @type {string} */ key, /** @type {string} */ look) => make('button', {type: 'button', class: look, 'data-action': action, 'data-id': exam.id}, [t(key)]);
  return make('div', {class: 'plan-exam'}, [
    make('div', {class: 'plan-head'}, [
      make('div', {}, [make('h2', {}, [title]), make('p', {}, [make('time', {datetime: exam.date}, [examDate(exam)])])]),
      make('button', {type: 'button', class: 'plan-pill', 'data-action': 'exam-edit', 'data-id': exam.id, 'aria-label': t('plan.exam.edit')}, [t('plan.exam.editShort')]),
    ]),
    days === null ? null : make('div', {class: 'plan-offers'}, [
      offer('exam-plan', 'exam.offer.plan', 'plan-pill primary'),
      offer('exam-mock', 'exam.offer.mock', 'plan-pill'),
      days <= 7 ? offer('exam-round', 'exam.round.offer', 'plan-pill') : null,
    ]),
  ]);
}

/** @param {plan.PlanExam} exam */
function examRow(exam) {
  return make('div', {class: 'study-plan-exam'}, [
    make('span', {}, [exam.name]),
    make('time', {datetime: exam.date}, [examDate(exam)]),
    toolButton('exam-edit', 'plan.exam.edit', 'pencil', exam.id),
    toolButton('exam-delete', 'plan.exam.delete', 'close', exam.id),
  ]);
}

/** @param {string} id @param {import('./exam-prompts.mjs').ExamPromptKind} kind */
function useExamOffer(id, kind) {
  const exam = plan.studyPlanSnapshot().exams.find(entry => entry.id === id);
  if (!exam) return;
  const days = plan.examOfferDays(exam, isoOfDay(localDayOf(new Date())));
  if (days === null) return;
  void draftExamPrompt(exam, days, kind);
}

/** @param {string} id prova a editar; vazio cria uma nova */
function editExam(id) {
  const exam = plan.studyPlanSnapshot().exams.find(entry => entry.id === id);
  const draftId = exam?.id ?? '';
  if (examDraft?.id !== draftId || examDraft.courseId !== S.currentCourseId) examDraft = {courseId: S.currentCourseId, id: draftId, name: exam?.name ?? '', date: exam?.date ?? ''};
  renderPop();
  focusControl({id: '', action: 'exam-name'});
}

/** @param {ExamDraft} draft @returns {HTMLElement} */
function examForm(draft) {
  const name = /** @type {HTMLInputElement} */ (make('input', {id: 'plan-exam-name', type: 'text', value: draft.name, maxlength: plan.PLAN_LIMITS.examName, 'data-action': 'exam-name'}));
  const date = /** @type {HTMLInputElement} */ (make('input', {id: 'plan-exam-date', type: 'date', value: draft.date, 'aria-describedby': 'plan-exam-error'}));
  name.addEventListener('input', () => { draft.name = name.value; });
  date.addEventListener('input', () => { draft.date = date.value; });
  const error = make('p', {id: 'plan-exam-error', role: 'alert', hidden: ''});
  const actions = make('div', {class: 'study-plan-exam-buttons'}, [
    make('button', {type: 'submit', class: 'plan-pill primary'}, [t('plan.exam.save')]),
    make('button', {type: 'button', class: 'plan-pill', 'data-action': 'exam-cancel', 'data-id': draft.id}, [t('plan.exam.cancel')]),
    draft.id ? make('button', {type: 'button', class: 'plan-quiet', 'data-action': 'exam-delete', 'data-id': draft.id}, [t('plan.exam.delete')]) : null,
  ]);
  const form = make('form', {class: 'study-plan-exam-form'}, [
    make('label', {for: name.id}, [t('plan.exam.name'), name]),
    make('label', {for: date.id}, [t('plan.exam.date'), date]),
    error, actions,
  ]);
  form.addEventListener('submit', event => {
    event.preventDefault();
    saveExam(draft.id || plan.newTaskId(), name, date, error);
  });
  return form;
}

/** @param {string} id @param {HTMLInputElement} name @param {HTMLInputElement} date @param {HTMLElement} error */
function saveExam(id, name, date, error) {
  if (!name.value.trim()) {
    error.textContent = t('plan.exam.nameRequired');
    error.hidden = false;
    name.focus();
    return;
  }
  try {
    const next = plan.putExam(plan.studyPlanSnapshot(), {id, name: name.value, date: date.value});
    examDraft = null;
    commitExam(next, {id, action: 'exam-edit'});
  } catch (cause) {
    if (!(cause instanceof RangeError)) throw cause;
    error.textContent = t('plan.exam.invalidDate');
    error.hidden = false;
    date.setAttribute('aria-invalid', 'true');
    date.focus();
  }
}

/** @param {plan.StudyPlan} next @param {FocusTarget} focus */
function commitExam(next, focus) {
  plan.setStudyPlan(next);
  save();
  window.dispatchEvent(new Event('desk-study-plan-changed'));
  focusControl(focus);
}

/**
 * Leva o foco ao controle pedido, se ele existe depois da repintura.
 * @param {FocusTarget | null} target
 * @returns {void}
 * @example focusControl({id: 'a', action: 'text'})
 */
function focusControl(target) {
  if (!pop || !target) return;
  const idPart = target.id ? `[data-id="${CSS.escape(target.id)}"]` : '';
  /** @type {HTMLElement | null} */
  let node = pop.querySelector(`[data-action="${target.action}"]${idPart}`);
  if (node?.hasAttribute('disabled') && (target.action === 'up' || target.action === 'down')) {
    node = pop.querySelector(`[data-action="${target.action === 'up' ? 'down' : 'up'}"]${idPart}`);
  }
  node?.focus();
}

/** @param {HTMLElement} node @returns {FocusTarget} */
function focusOf(node) {
  return {id: node.dataset.id || '', action: node.dataset.action || ''};
}

/**
 * Grava o plano e repinta tudo; o foco volta ao controle `focus`.
 * @param {plan.StudyPlan} next
 * @param {FocusTarget | null} [focus]
 * @returns {void}
 * @example commitPlan(addTask(cur), {id: 'x', action: 'text'})
 */
function commitPlan(next, focus = null) {
  plan.setStudyPlan(next);
  save();
  paintTrigger();
  renderPop();
  focusControl(focus);
}

/**
 * Cria uma tarefa vazia depois de `afterId` (ou no fim) e leva o foco a ela.
 * @param {string} afterId
 * @returns {void}
 * @example addTaskAt('')
 */
function addTaskAt(afterId) {
  const id = plan.newTaskId();
  const cur = plan.studyPlanSnapshot(), next = plan.addTask(cur, {afterId, id});
  if (next !== cur) commitPlan(next, {id, action: 'text'});
}

/** @param {string} id @returns {plan.PlanTask | undefined} */
function taskOf(id) {
  return plan.studyPlanSnapshot().tasks.find((task) => task.id === id);
}

/**
 * Liga a tarefa ao PDF e à página abertos agora (sem seletor novo nesta versão).
 * @param {string} id
 * @returns {void}
 * @example linkToOpenPdf('a')
 */
function linkToOpenPdf(id) {
  const ref = visiblePageRef();
  if (!ref) return;
  commitPlan(plan.linkTask(plan.studyPlanSnapshot(), id, {pdf: ref.path, page: ref.page}), {id, action: 'pdf'});
}

/**
 * Desliga a tarefa do PDF; o foco volta ao menu dela.
 * @param {string} id
 * @returns {void}
 * @example unlinkFromPdf('a')
 */
function unlinkFromPdf(id) {
  commitPlan(plan.unlinkTask(plan.studyPlanSnapshot(), id), {id, action: 'pdf'});
}

/**
 * Abre o PDF da tarefa na página dela, na aba do arquivo.
 * @param {string} id
 * @returns {void}
 * @example openTaskPage('a')
 */
function openTaskPage(id) {
  const task = taskOf(id);
  if (!task?.pdf) return;
  openRef(baseName(task.pdf), task.page, task.pdf).catch((error) => toast(error.message));
}

/** O mesmo aviso do Caderno; aqui o Desfazer é da própria tela. @param {string} text @param {() => void} undo */
function offerUndo(text, undo) {
  const course = String(S.currentCourseId || '');
  showUndoNotice({text, undo, scopeKey: course, scopeNow: () => String(S.currentCourseId || '')}).catch(() => {});
}

/**
 * Subir, descer, apagar: reordena ou tira a tarefa e leva o foco ao vizinho.
 * @param {string} action
 * @param {string} id
 * @returns {void}
 * @example moveOrRemove('down', 'a')
 */
function moveOrRemove(action, id) {
  const cur = plan.studyPlanSnapshot();
  if (action === 'remove') {
    const {plan: next, focusId} = plan.removeTaskAt(cur, id);
    const index = cur.tasks.findIndex((task) => task.id === id), task = cur.tasks[index];
    commitPlan(next, focusId ? {id: focusId, action: 'text'} : {id: '', action: 'add'});
    if (task?.text.trim()) offerUndo(t('plan.taskRemoved'), () => {
      const now = plan.studyPlanSnapshot();
      if (now.tasks.some((one) => one.id === id)) return;
      commitPlan({...now, tasks: [...now.tasks.slice(0, index), task, ...now.tasks.slice(index)]}, {id, action: 'text'});
    });
    return;
  }
  commitPlan(plan.moveTask(cur, id, action === 'up' ? -1 : 1), {id, action});
}

/**
 * Cliques da lista: os botões de linha e o "Nova tarefa".
 * @param {Event} event
 * @returns {void}
 */
function onPopClick(event) {
  const tab = /** @type {HTMLElement} */ (event.target)?.closest?.('button[data-part]');
  if (tab instanceof HTMLElement) { showPart(tab.dataset.part === 'stats' ? 'stats' : 'plan', {focus: true}); return; }
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.('button[data-action]');
  if (!(button instanceof HTMLElement)) return;
  const action = button.dataset.action || '';
  const id = button.dataset.id || '';
  /* O segundo clique de um clique duplo cai na linha que subiu para o lugar da apagada. */
  if ((action === 'remove' || action === 'exam-delete') && /** @type {MouseEvent} */ (event).detail > 1) return;
  if (action === 'add') addTaskAt('');
  else if (action === 'exam-add' || action === 'exam-edit') editExam(id);
  else if (action === 'exam-cancel') {
    examDraft = null;
    renderPop();
    focusControl({id, action: id ? 'exam-edit' : 'exam-add'});
  }
  else if (action === 'exam-delete') {
    const exam = plan.studyPlanSnapshot().exams.find((one) => one.id === id);
    commitExam(plan.removeExam(plan.studyPlanSnapshot(), id), {id: '', action: 'exam-add'});
    if (exam) offerUndo(t('plan.examRemoved'), () => {
      const now = plan.studyPlanSnapshot();
      if (!now.exams.some((one) => one.id === id)) commitExam({...now, exams: [...now.exams, exam]}, {id, action: 'exam-edit'});
    });
  }
  else if (action === 'exam-plan' || action === 'exam-mock') useExamOffer(id, action === 'exam-plan' ? 'plan' : 'mock');
  else if (action === 'exam-round') {
    void startExamRound(id);
  }
  else if (action === 'open') openTaskPage(id);
  else if (action === 'pdf') openPdfMenu(button, id);
  else if (action === 'up' || action === 'down' || action === 'remove') moveOrRemove(action, id);
}

/**
 * Caixa de marcar: o "agora" anda. Anotações e texto não passam por aqui.
 * @param {Event} event
 * @returns {void}
 */
function onPopChange(event) {
  const box = /** @type {HTMLInputElement} */ (event.target);
  if (box?.dataset.action !== 'done') return;
  const cur = plan.studyPlanSnapshot();
  commitPlan(plan.setTaskDone(cur, box.dataset.id || '', box.checked), focusOf(box));
}

/**
 * Digitação: texto da tarefa e Anotações gravam sem repintar a lista (o cursor fica).
 * @param {Event} event
 * @returns {void}
 */
function onPopInput(event) {
  const field = /** @type {HTMLInputElement | HTMLTextAreaElement} */ (event.target);
  const cur = plan.studyPlanSnapshot();
  if (field?.dataset.action === 'text') {
    const id = field.dataset.id || '';
    const updated = plan.editTask(cur, id, field.value);
    plan.setStudyPlan(updated);
    const storedText = updated.tasks.find((task) => task.id === id)?.text;
    if (storedText !== undefined && field.value !== storedText) field.value = storedText;
  } else if (field?.dataset.action === 'notes') plan.setStudyPlan(plan.setNotes(cur, field.value));
  else return;
  save();
  paintTrigger();
}

/**
 * Enter cria a tarefa seguinte; Backspace em texto vazio a remove.
 * @param {KeyboardEvent} event
 * @returns {void}
 */
function onPopKey(event) {
  if (event.isComposing) return;
  const field = /** @type {HTMLElement} */ (event.target);
  if (field?.dataset.part && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault();
    showPart(part === 'plan' ? 'stats' : 'plan', {focus: true});
    return;
  }
  if (field?.dataset.action !== 'text') return;
  const id = field.dataset.id || '';
  if (event.key === 'Enter') {
    event.preventDefault();
    if (!event.repeat) addTaskAt(id);
  } else if (event.key === 'Backspace') {
    const result = plan.removeEmptyTask(plan.studyPlanSnapshot(), id);
    if (!result.removed) return;
    event.preventDefault();
    commitPlan(result.plan, result.focusId ? {id: result.focusId, action: 'text'} : {id: '', action: 'add'});
  }
}

/**
 * Liga a lista e os avisos de troca de matéria. Chamado uma vez no boot, pelo
 * `initHeaderTabs`.
 * @param {() => void} [openPlan] abre a aba do Plano
 * @returns {void}
 * @example initStudyPlanView(() => selectTab('plan'))
 */
export function initStudyPlanView(openPlan = () => {}) {
  menu = $('#study-plan-menu');
  pop = $('#study-plan-pop');
  if (!menu || !pop) return;
  /* O ícone do gatilho vem do `icons.mjs`, como o do GeoGebra; o HTML só reserva o lugar. */
  const triggerIcon = menu.querySelector('.study-plan-trigger .study-plan-icon');
  if (triggerIcon && !triggerIcon.firstChild) triggerIcon.innerHTML = icon('listChecks');
  pop.addEventListener('click', onPopClick);
  pop.addEventListener('change', onPopChange);
  pop.addEventListener('input', onPopInput);
  pop.addEventListener('keydown', onPopKey);
  /* A linha deixada em branco some ao sair dela. O repinte também tira o foco: por isso a espera. */
  pop.addEventListener('focusout', (event) => {
    const field = /** @type {HTMLElement} */ (event.target);
    if (field?.dataset?.action !== 'text') return;
    const id = field.dataset.id || '';
    setTimeout(() => {
      const now = /** @type {HTMLElement|null} */ (document.activeElement);
      if (!document.hasFocus() || (now?.dataset?.id === id && now.closest('#study-plan-pop'))) return;
      const result = plan.removeEmptyTask(plan.studyPlanSnapshot(), id);
      if (!result.removed) return;
      const keep = now?.closest('#study-plan-pop') && now.dataset.action ? {id: now.dataset.id || '', action: now.dataset.action} : null;
      commitPlan(result.plan, keep);
    });
  });
  menu.querySelector('.study-plan-trigger')?.addEventListener('click', () => { part = 'plan'; openPlan(); });
  window.addEventListener('desk-stage-panel', (event) => {
    if (/** @type {CustomEvent<{id: string}>} */ (event).detail?.id === 'plan') renderPop();
  });
  /* Trocar o idioma repinta o Plano: a lista já desenhada guardava o texto antigo (#110). */
  window.addEventListener('desk-language', () => {
    paintTrigger();
    renderPop();
  });
  /* Plano escondido ou religado nas Configurações (#326). */
  window.addEventListener('desk-tab-choice', paintTrigger);
  window.addEventListener('desk-study-plan-changed', () => {
    paintTrigger();
    renderPop();
  });
  paintTrigger();
  renderPop();
}
