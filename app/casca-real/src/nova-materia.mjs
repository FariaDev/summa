// @ts-check
/* "Nova matéria" da lateral: nome, pasta e figura num diálogo só. Quem grava é
   o `createCourse` que o main entrega (o mesmo `save-config` das Configurações
   e da primeira abertura); aqui só se lê o formulário e se diz o que falta. */
import {S} from './state.mjs';
import {applyStaticText, t, text} from './ui-text.mjs';
import {editCourseFacts, newCourseFacts} from './nova-materia-fatos.mjs';
import {FIGURE_IDS, subjectFigure, suggestFigure} from './subject.mjs';

const MARKUP = `<dialog id="new-course-dialog" aria-labelledby="new-course-title"><form method="dialog">
<h2 id="new-course-title"></h2>
<label><span data-i18n="settings.course.nameColumn"></span><input id="new-course-name" type="text" maxlength="160" autocomplete="off" data-i18n-attr="placeholder=newCourse.placeholder"></label>
<div class="field"><span id="new-course-folder-label" data-i18n="settings.course.folderColumn"></span><button type="button" id="new-course-folder" class="field-button" aria-describedby="new-course-folder-label"></button></div>
<div class="field"><span id="new-course-figure-label" data-i18n="newCourse.figure"></span><div id="new-course-figures" class="figure-choices" role="radiogroup" aria-labelledby="new-course-figure-label"></div></div>
<p id="new-course-error" class="free-error" role="alert" hidden></p>
<div class="dialog-actions"><button type="submit" value="ok" id="new-course-save" class="primary"></button><button type="button" id="new-course-cancel" data-i18n="common.cancel"></button><span id="new-course-more" class="dialog-more" hidden><button type="button" id="new-course-share" class="set-link" data-i18n="newCourse.share"></button><button type="button" id="new-course-remove" class="set-link" data-i18n="settings.course.remove"></button></span></div>
</form></dialog>`;

const FOLDER = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7A1.5 1.5 0 0 1 5 5.5H9.5L11.5 8H19A1.5 1.5 0 0 1 20.5 9.5V17A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17Z"/></svg>';

/** @type {(course: any) => Promise<unknown>} */
let create = async () => {};
let folder = '';
/** A figura escolhida à mão; vazia, vale a sugerida pelo nome. */
let chosen = '';
let saving = false;
/** @typedef {{id: string, name: string, path: string, figure?: string}} Course */
/** @typedef {{courses: Course[], open: boolean, share: () => void, save: (next: {name: string, path: string, figure: string}) => Promise<unknown>, remove: () => Promise<unknown>, waiting?: () => boolean, cancel?: () => void}} CourseActions */
/** A matéria em edição; sem ela, o diálogo cria. @type {(CourseActions & {course: Course})|null} */
let editing = null;

/** @template {HTMLElement} T @param {string} id @returns {T} */
const node = (id) => /** @type {T} */ (document.getElementById(id));

function paint() {
  const button = node('new-course-folder');
  button.innerHTML = FOLDER;
  const name = document.createElement('span');
  name.textContent = folder ? folder.split(/[/\\]/).filter(Boolean).at(-1) || folder : t('settings.course.choose');
  button.append(name);
  button.title = folder;
  const current = chosen || suggestFigure(/** @type {HTMLInputElement} */ (node('new-course-name')).value);
  const buttons = /** @type {HTMLButtonElement[]} */ ([...node('new-course-figures').children]);
  buttons.forEach((option, index) => {
    const on = option.dataset.figure === current;
    option.setAttribute('aria-checked', String(on));
    option.tabIndex = on || (!current && !index) ? 0 : -1;
  });
}

/** @param {string} message */
function fail(message) {
  const box = node('new-course-error');
  box.textContent = message;
  box.hidden = !message;
}

function buildFigures() {
  node('new-course-figures').replaceChildren(...FIGURE_IDS.map((figure) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.dataset.figure = figure;
    option.setAttribute('role', 'radio');
    option.setAttribute('aria-label', t(`newCourse.figure.${figure}`));
    option.title = t(`newCourse.figure.${figure}`);
    const drawing = subjectFigure({figure});
    if (drawing) option.append(drawing);
    return option;
  }));
}

function mount() {
  document.body.insertAdjacentHTML('beforeend', MARKUP);
  const dialog = /** @type {HTMLDialogElement} */ (node('new-course-dialog'));
  const input = /** @type {HTMLInputElement} */ (node('new-course-name'));
  input.addEventListener('input', () => { fail(''); paint(); });
  node('new-course-folder').addEventListener('click', async () => {
    const picked = await /** @type {any} */ (window).desk.pickFolder();
    if (!picked) return;
    folder = picked;
    if (!input.value.trim()) input.value = picked.split(/[/\\]/).filter(Boolean).at(-1) || '';
    fail('');
    paint();
  });
  const figures = node('new-course-figures');
  figures.addEventListener('click', (event) => {
    const option = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest('[data-figure]'));
    if (!option) return;
    chosen = option.dataset.figure || '';
    paint();
  });
  figures.addEventListener('keydown', (event) => {
    const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[event.key];
    if (!step) return;
    event.preventDefault();
    const at = FIGURE_IDS.indexOf(/** @type {HTMLElement} */ (event.target).dataset.figure || '');
    chosen = FIGURE_IDS[(at + step + FIGURE_IDS.length) % FIGURE_IDS.length];
    paint();
    /** @type {HTMLElement|null} */ (figures.querySelector('[aria-checked=true]'))?.focus();
  });
  /* Fechar sem guardar desiste também da mudança que esperava o tutor. */
  dialog.addEventListener('close', () => { if (dialog.returnValue !== 'ok') editing?.cancel?.(); });
  node('new-course-cancel').addEventListener('click', () => dialog.close('cancel'));
  node('new-course-share').addEventListener('click', () => { dialog.close('cancel'); editing?.share(); });
  node('new-course-remove').addEventListener('click', () => askRemove(dialog));
  dialog.querySelector('form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving) return;
    const facts = editing
      ? editCourseFacts({id: editing.course.id, name: input.value, folder, courses: editing.courses})
      : newCourseFacts({name: input.value, folder, courses: S.appConfig?.courses || []});
    if ('error' in facts) {
      fail(t(facts.error));
      (facts.error === 'newCourse.needFolder' ? node('new-course-folder') : input).focus();
      return;
    }
    saving = true;
    try {
      if (editing) {
        if (editing.waiting?.()) fail(t('editCourse.waitTutor'));
        if (await editing.save({name: facts.name, path: folder, figure: chosen}) === 'cancelled') return;
      }
      else await create({...facts, folder, figure: chosen});
      dialog.close('ok');
    } catch (error) {
      fail(String(/** @type {Error} */ (error)?.message || error));
    } finally { saving = false; }
  });
}

/* Remover pergunta antes, com o nome, e só tira a matéria da Summa. */
/** @param {HTMLDialogElement} dialog */
function askRemove(dialog) {
  const target = editing;
  if (!target) return;
  const ask = document.createElement('dialog');
  ask.setAttribute('aria-labelledby', 'remove-course-title');
  ask.innerHTML = `<form method="dialog"><h2 id="remove-course-title"></h2><p>${t('removeCourse.body')}</p><p class="free-error" role="alert" hidden></p><div class="dialog-actions"><button type="submit" value="ok" class="primary">${t('settings.course.remove')}</button><button type="submit" value="cancel">${t('common.cancel')}</button></div></form>`;
  /** @type {HTMLElement} */ (ask.querySelector('h2')).textContent = t('removeCourse.title', {name: target.course.name});
  ask.addEventListener('close', () => { ask.remove(); if (ask.returnValue !== 'ok') target.cancel?.(); });
  ask.addEventListener('submit', async (event) => {
    if (/** @type {SubmitEvent} */ (event).submitter?.getAttribute('value') !== 'ok') return;
    event.preventDefault();
    const box = /** @type {HTMLElement} */ (ask.querySelector('[role=alert]'));
    if (target.waiting?.()) { box.textContent = t('editCourse.waitTutor'); box.hidden = false; }
    try {
      if (await target.remove() === 'cancelled') return;
      ask.close('ok');
      dialog.close('ok');
    } catch (error) {
      box.textContent = text(String(/** @type {Error} */ (error)?.message || error));
      box.hidden = false;
    }
  });
  document.body.append(ask);
  ask.showModal();
  /** @type {HTMLElement|null} */ (ask.querySelector('[value=cancel]'))?.focus();
}

function show() {
  if (!document.getElementById('new-course-dialog')) mount();
  const dialog = /** @type {HTMLDialogElement} */ (node('new-course-dialog'));
  applyStaticText(dialog);
  node('new-course-title').textContent = t(editing ? 'editCourse.title' : 'nav.newCourse');
  node('new-course-save').textContent = t(editing ? 'editCourse.save' : 'free.promote');
  node('new-course-more').hidden = !editing;
  const share = /** @type {HTMLButtonElement} */ (node('new-course-share'));
  share.disabled = !editing?.open;
  share.title = editing?.open ? '' : t('newCourse.shareClosed');
  folder = editing?.course.path || '';
  chosen = editing?.course.figure || '';
  /** @type {HTMLInputElement} */ (node('new-course-name')).value = editing?.course.name || '';
  buildFigures();
  fail('');
  paint();
  dialog.returnValue = '';
  dialog.showModal();
}

/** O que "Estudar sem matéria" deixou digitado na primeira abertura; vale até haver uma matéria. */
async function leftFromSetup() {
  if ((S.appConfig?.courses || []).length) return null;
  const left = await /** @type {any} */ (window).desk?.firstRunProgress?.().catch(() => null);
  return left && typeof left === 'object' ? left : null;
}

/**
 * Abre o diálogo vazio, ou com o nome, a pasta e a figura da primeira abertura.
 * @param {(course: {id: string, name: string, folder: string, figure: string}) => Promise<unknown>} createCourse
 * @returns {void}
 * @example openNewCourse(createFirstCourse);
 */
export function openNewCourse(createCourse) {
  editing = null;
  create = async (course) => {
    await createCourse(course);
    /** @type {any} */ (window).desk?.firstRunSaveProgress?.(null)?.catch(() => {});
  };
  show();
  void leftFromSetup().then((left) => {
    const input = /** @type {HTMLInputElement} */ (node('new-course-name'));
    if (!left || editing || input.value || folder) return;
    input.value = String(left.nome || '');
    folder = String(left.pasta || '');
    chosen ||= String(left.figura || '');
    paint();
  });
}

/**
 * Abre a matéria para editar, compartilhar ou remover.
 * @param {Course} course @param {CourseActions} actions
 * @returns {void}
 * @example openEditCourse(course, {courses, open: true, share, save, remove});
 */
export function openEditCourse(course, actions) {
  editing = {...actions, course};
  show();
}
