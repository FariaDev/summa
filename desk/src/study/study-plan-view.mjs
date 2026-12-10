// @ts-check
/* Plano de estudo na barra de cima (#110): o gatilho "Plano · agora: …" ao lado
   de Caderno e GeoGebra, e a lista suspensa da matéria aberta (tarefas editáveis
   no lugar e o bloco de Anotações). As regras estão em `study-plan.mjs`; aqui
   só o DOM e os eventos. O gatilho e a lista são o `#study-plan-menu` do
   index.html: o clique fora e o fechamento com os outros menus são do
   `nav-menus.mjs`. */
import {$, S, save, visiblePageRef, toast} from '../state.mjs';
import {setMenuOpen} from '../nav-menus.mjs';
import {openRef} from '../nav-loader.mjs';
import {FREE_COURSE_ID} from './free-study-base.mjs';
import {planShown} from '../tab-choice.mjs';
import {icon} from '../../icons.mjs';
import {t, formatDate} from '../ui-text.mjs';
import {draftExamPrompt} from './exam-composer.mjs';
import {startExamRound} from './no-hints-round.mjs';
import {isoOfDay, localDayOf} from './study-stats-range.mjs';
import * as plan from './study-plan.mjs';

/** @typedef {{id: string, action: string}} FocusTarget controle a focar depois de repintar (`data-id` + `data-action`) */
/** @typedef {{courseId: string, id: string, name: string, date: string}} ExamDraft prova aberta no formulário, ainda não salva */

/** @type {HTMLElement | null} */
let menu = null;
/** @type {HTMLElement | null} */
let pop = null;
/** @type {ExamDraft | null} o formulário de prova sai daqui, não do plano salvo: fechar o Plano (Tab depois de Cancelar, clique fora) e reabrir não apaga o digitado (como o Backup na #449) */
let examDraft = null;

/**
 * O Plano vale só numa matéria: no Livre e sem matéria o gatilho some.
 * @param {{kind: string} | null} workspace
 * @example planAvailable({kind: 'free'}) // false no Livre
 */
function planAvailable(workspace) {
  if (!planShown(S.appConfig?.desk)) return false;
  return Boolean(S.currentCourseId) && S.currentCourseId !== FREE_COURSE_ID && workspace?.kind !== 'free';
}

/**
 * Cria um elemento. Texto entra como nó de texto; `value` e `checked` são
 * propriedades (o valor do usuário nunca vira HTML).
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
  menu.hidden = !planAvailable(S.workspace);
  const cur = plan.studyPlanSnapshot();
  const now = cur.tasks.find((task) => task.id === plan.currentTaskId(cur));
  const trigger = menu.querySelector('.study-plan-trigger');
  const label = trigger?.querySelector('.study-plan-now');
  const nowText = now ? t('plan.now', {text: now.text}) : '';
  if (label) label.textContent = nowText ? ` ${nowText}` : '';
  trigger?.setAttribute('data-tip', nowText || t('plan.title'));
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
 * Uma linha de tarefa: caixa, texto editável no lugar, PDF e página quando ligados, e as tools.
 * @param {plan.PlanTask} task
 * @param {string} nowId
 * @param {number} index
 * @param {number} total
 * @param {boolean} canLink
 * @returns {HTMLElement}
 */
function taskRow(task, nowId, index, total, canLink) {
  const classes = ['study-plan-row', task.done ? 'done' : '', task.id === nowId ? 'now' : ''].filter(Boolean).join(' ');
  const meta = [];
  const actions = [];
  if (task.pdf) {
    const reference = t('plan.linked', {name: baseName(task.pdf), page: task.page});
    meta.push(make('button', {type: 'button', class: 'study-plan-ref', 'data-action': 'open', 'data-id': task.id, title: reference, 'aria-label': `${t('plan.open')}: ${reference}`}, [iconNode('file'), make('span', {}, [reference]), iconNode('external')]));
  }
  if (canLink) actions.push(make('button', {type: 'button', 'data-action': 'link', 'data-id': task.id}, [iconNode('paperclip'), t(task.pdf ? 'plan.relink' : 'plan.link')]));
  if (task.pdf) actions.push(make('button', {type: 'button', 'data-action': 'unlink', 'data-id': task.id}, [t('plan.unlink')]));
  return make('div', {class: classes}, [
    make('input', {type: 'checkbox', checked: task.done, 'data-action': 'done', 'data-id': task.id, 'aria-label': t('plan.done')}),
    make('div', {class: 'study-plan-main'}, [
      make('textarea', {class: 'study-plan-text', rows: '1', value: task.text, maxlength: String(plan.PLAN_LIMITS.text), 'data-action': 'text', 'data-id': task.id, 'aria-label': t('plan.task')}),
      make('div', {class: 'study-plan-meta'}, meta),
      make('div', {class: 'study-plan-actions'}, [
        ...actions,
        make('div', {class: 'study-plan-tools'}, [
          toolButton('up', 'plan.up', 'arrowUp', task.id, index === 0),
          toolButton('down', 'plan.down', 'arrowUp', task.id, index === total - 1),
          toolButton('remove', 'plan.remove', 'close', task.id),
        ]),
      ]),
    ]),
  ]);
}

/**
 * Repinta a lista suspensa inteira (tarefas, contagem, Anotações).
 * @returns {void}
 * @example renderPop()
 */
function renderPop() {
  if (!pop) return;
  const cur = plan.studyPlanSnapshot(), atTaskLimit = cur.tasks.length >= plan.PLAN_LIMITS.tasks;
  const done = cur.tasks.filter((task) => task.done).length;
  const nowId = plan.currentTaskId(cur);
  const canLink = !!visiblePageRef();
  const notes = make('textarea', {id: 'study-plan-notes', 'data-action': 'notes', rows: '2', maxlength: String(plan.PLAN_LIMITS.notes), 'aria-label': t('plan.notes'), value: cur.notes});
  /* Sem tarefas, uma frase de convite no padrão do vazio do Caderno/Livre
     diz o que escrever em "Nova tarefa" (rodada 3, achado 5). */
  const emptyInvite = cur.tasks.length ? null : make('p', {class: 'study-plan-empty review-empty'}, [t('plan.empty')]);
  pop.replaceChildren(
    make('div', {class: 'study-plan-head'}, [
      make('span', {}, [t('plan.title')]),
      cur.tasks.length ? make('span', {class: 'study-plan-count'}, [t('plan.count', {done, total: cur.tasks.length})]) : null,
      atTaskLimit ? make('p', {id: 'study-plan-task-limit'}, [t('plan.taskLimit', {max: plan.PLAN_LIMITS.tasks})]) : null,
    ]),
    make('div', {class: 'study-plan-list'}, cur.tasks.map((task, index) => taskRow(task, nowId, index, cur.tasks.length, canLink))),
    ...(emptyInvite ? [emptyInvite] : []),
    make('button', {type: 'button', class: 'study-plan-add cfg-layout-prefer-add', 'data-action': 'add', ...(atTaskLimit ? {disabled: '', 'aria-describedby': 'study-plan-task-limit'} : {})}, [t('plan.add')]),
    make('div', {class: 'study-plan-notes'}, [make('label', {class: 'study-plan-label', for: 'study-plan-notes'}, [t('plan.notes')]), notes]),
    examSection(cur.exams ?? []),
  );
}

/** @param {plan.PlanExam[]} exams */
function examSection(exams) {
  const today = isoOfDay(localDayOf(new Date()));
  const rows = exams.map(exam => examRow(exam, today));
  const add = make('button', {type: 'button', class: 'study-plan-add cfg-layout-prefer-add', 'data-action': 'exam-add'}, [t('plan.exam.add')]);
  if (exams.length >= plan.PLAN_LIMITS.exams) add.setAttribute('disabled', '');
  return make('section', {class: 'study-plan-exams', 'aria-labelledby': 'study-plan-exams-title'}, [
    make('h3', {id: 'study-plan-exams-title', class: 'study-plan-label'}, [t('plan.exam.title')]),
    rows.length ? make('ul', {class: 'study-plan-exam-list'}, rows) : null,
    add,
    examDraftForm(exams),
  ]);
}

/** @param {plan.PlanExam[]} exams @returns {HTMLElement | null} o formulário do rascunho, se ainda é desta matéria e da prova que existe */
function examDraftForm(exams) {
  const draft = examDraft;
  if (draft && (draft.courseId !== S.currentCourseId || (draft.id && !exams.some(exam => exam.id === draft.id)))) examDraft = null;
  return examDraft && examForm(examDraft);
}

/** @param {plan.PlanExam} exam @param {string} today */
function examRow(exam, today) {
  const days = plan.examOfferDays(exam, today);
  const date = formatDate(new Date(exam.date), {day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC'});
  return make('li', {class: 'study-plan-exam'}, [
    make('span', {class: 'study-plan-exam-name'}, [exam.name]),
    make('time', {datetime: exam.date}, [date]),
    toolButton('exam-edit', 'plan.exam.edit', 'pencil', exam.id),
    toolButton('exam-delete', 'plan.exam.delete', 'close', exam.id),
    days === null ? null : make('div', {class: 'study-plan-actions study-plan-exam-offers'}, [
      make('button', {type: 'button', 'data-action': 'exam-plan', 'data-id': exam.id}, [t('exam.offer.plan')]),
      make('button', {type: 'button', 'data-action': 'exam-mock', 'data-id': exam.id}, [t('exam.offer.mock')]),
      days <= 7 ? make('button', {type: 'button', 'data-action': 'exam-round', 'data-id': exam.id}, [t('exam.round.offer')]) : null,
    ]),
  ]);
}

/** @param {string} id @param {import('./exam-prompts.mjs').ExamPromptKind} kind */
function useExamOffer(id, kind) {
  const exam = plan.studyPlanSnapshot().exams.find(entry => entry.id === id);
  if (!exam) return;
  const days = plan.examOfferDays(exam, isoOfDay(localDayOf(new Date())));
  if (days === null) return;
  setMenuOpen(menu, false, {animate: false});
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
  const date = /** @type {HTMLInputElement} */ (make('input', {id: 'plan-exam-date', type: 'text', value: draft.date, placeholder: 'YYYY-MM-DD', 'aria-describedby': 'plan-exam-error'}));
  name.addEventListener('input', () => { draft.name = name.value; });
  date.addEventListener('input', () => { draft.date = date.value; });
  const error = make('p', {id: 'plan-exam-error', role: 'alert', hidden: ''});
  const actions = make('div', {class: 'study-plan-exam-buttons'}, [
    make('button', {type: 'submit', class: 'btn-layer'}, [t('plan.exam.save')]),
    make('button', {type: 'button', class: 'btn-layer', 'data-action': 'exam-cancel', 'data-id': draft.id}, [t('plan.exam.cancel')]),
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
    error.textContent = t('plan.exam.invalidDate', {date: JSON.stringify(date.value)});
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
  commitPlan(plan.linkTask(plan.studyPlanSnapshot(), id, {pdf: ref.path, page: ref.page}), {id, action: 'link'});
}

/**
 * Desliga a tarefa do PDF. O foco vai para "ligar ao PDF aberto" se há PDF
 * visível (o "desligar" some); senão, para o texto da tarefa.
 * @param {string} id
 * @returns {void}
 * @example unlinkFromPdf('a')
 */
function unlinkFromPdf(id) {
  const focus = visiblePageRef() ? {id, action: 'link'} : {id, action: 'text'};
  commitPlan(plan.unlinkTask(plan.studyPlanSnapshot(), id), focus);
}

/**
 * Abre o PDF da tarefa na página dela e fecha a lista.
 * @param {string} id
 * @returns {void}
 * @example openTaskPage('a')
 */
function openTaskPage(id) {
  const task = taskOf(id);
  if (!task?.pdf || !menu) return;
  setMenuOpen(menu, false);
  openRef(baseName(task.pdf), task.page, task.pdf).catch((error) => toast(error.message));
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
    commitPlan(next, focusId ? {id: focusId, action: 'text'} : {id: '', action: 'add'});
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
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.('button[data-action]');
  if (!(button instanceof HTMLElement)) return;
  const action = button.dataset.action || '';
  const id = button.dataset.id || '';
  if (action === 'add') addTaskAt('');
  else if (action === 'exam-add' || action === 'exam-edit') editExam(id);
  else if (action === 'exam-cancel') {
    examDraft = null;
    renderPop();
    focusControl({id, action: id ? 'exam-edit' : 'exam-add'});
  }
  else if (action === 'exam-delete') commitExam(plan.removeExam(plan.studyPlanSnapshot(), id), {id: '', action: 'exam-add'});
  else if (action === 'exam-plan' || action === 'exam-mock') useExamOffer(id, action === 'exam-plan' ? 'plan' : 'mock');
  else if (action === 'exam-round') {
    setMenuOpen(menu, false, {animate: false});
    void startExamRound(id);
  }
  else if (action === 'link') linkToOpenPdf(id);
  else if (action === 'open') openTaskPage(id);
  else if (action === 'unlink') unlinkFromPdf(id);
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
 * @returns {void}
 * @example initStudyPlanView()
 */
export function initStudyPlanView() {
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
  menu.addEventListener('desk-menu-open', renderPop);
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
