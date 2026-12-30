// @ts-check
/* Matérias das Configurações: uma linha por matéria, que abre "Editar matéria"
   (`nova-materia.mjs`). Guardar e remover valem na hora. */
import {paintPath} from './display-path.mjs';
import {$, S} from '../state.mjs';
import {icon} from '../../icons.mjs';
import {t} from '../ui-text.mjs';
import {courseMark} from '../side-nav.mjs';
import {openEditCourse, openNewCourse} from '../nova-materia.mjs';
import {cancelConfig, saveConfig} from './settings-save.mjs';

/** @typedef {{id: string, name: string, path: string, figure?: string, color?: string}} Course */
/** @type {Course[]} */
let courses = [];
/** @type {{createCourse: (course: any) => Promise<unknown>, share: () => void}} */
let host;

/** @param {Course} course */
function edit(course) {
  openEditCourse(course, {
    courses,
    open: course.id === S.currentCourseId,
    share: host.share,
    waiting: () => S.busy === true,
    cancel: () => cancelConfig(`course:${course.id}`),
    save: (next) => saveConfig(`course:${course.id}`, (config) => ({
      ...config,
      courses: config.courses.map((/** @type {Course} */ item) => (item.id === course.id ? {...item, ...next} : item)),
    })),
    remove: () => saveConfig(`course:${course.id}`, (config) => ({
      ...config,
      courses: config.courses.filter((/** @type {Course} */ item) => item.id !== course.id),
    })),
  });
}

/** @param {Course[]} list @returns {void} */
export function paintCourseSettings(list) {
  courses = list;
  const rows = list.map((course) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'set-course';
    row.dataset.id = course.id;
    row.title = t('settings.courses.edit', {name: course.name});
    const text = document.createElement('span');
    text.className = 'set-text';
    const name = document.createElement('strong');
    name.textContent = course.name;
    const path = document.createElement('small');
    path.className = 'set-desc';
    paintPath(path, course.path);
    text.append(name, path);
    row.append(courseMark(course), text);
    row.insertAdjacentHTML('beforeend', icon('chevronRight'));
    row.addEventListener('click', () => edit(course));
    return row;
  });
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.className = 'set-lead';
    empty.textContent = t('settings.courses.none');
    $('#cfg-courses').replaceChildren(empty);
    return;
  }
  $('#cfg-courses').replaceChildren(...rows);
}

/** @param {typeof host} actions @returns {void} */
export function initCourseSettings(actions) {
  host = actions;
  $('#cfg-add-course').addEventListener('click', () => openNewCourse(host.createCourse));
  $('#cfg-import-course').addEventListener('click', host.share);
  /* Criar, editar ou importar relê a matéria: a lista acompanha. */
  window.addEventListener('desk-chrome', () => {
    if (!$('#settings-dialog').hidden) void window.desk.getConfig().then((/** @type {any} */ info) => paintCourseSettings(info.visibleCourses || info.config?.courses || []));
  });
}
