// @ts-check
import settingsCore from './generated/settingsview.core.js';
/* O que o formulário de "Nova matéria" vale, sem DOM. */

/**
 * O id e o nome da matéria, ou o que falta para criá-la.
 * @param {{name: string, folder: string, courses: Array<{id?: unknown, name?: unknown}>}} facts
 * @returns {{id: string, name: string} | {error: 'newCourse.needName' | 'newCourse.needFolder' | 'settings.error.duplicate'}}
 * @example newCourseFacts({name: ' Química ', folder: '/q', courses: []}) // {id: 'Química', name: 'Química'}
 */
export function newCourseFacts({name, folder, courses}) {
  const clean = name.trim();
  if (!clean) return {error: 'newCourse.needName'};
  if (!folder) return {error: 'newCourse.needFolder'};
  const same = (/** @type {unknown} */ value) => String(value ?? '').trim().toLocaleLowerCase() === clean.toLocaleLowerCase();
  if (courses.some((course) => same(course.id) || same(course.name))) return {error: 'settings.error.duplicate'};
  return {id: clean, name: clean};
}

/**
 * O nome que a matéria editada passa a ter, ou o que falta. Quem decide é a
 * validação do núcleo (`settingsIssues`), com a lista inteira: o id guardado
 * vence o nome, então renomear não duplica.
 * @param {{id: string, name: string, folder: string, courses: Array<{id: string, name: string, path: string}>}} facts
 * @returns {{name: string} | {error: 'newCourse.needName' | 'newCourse.needFolder' | 'settings.error.duplicate'}}
 * @example editCourseFacts({id: 'a', name: 'B', folder: '/b', courses: [{id: 'a', name: 'A', path: '/a'}]}) // {name: 'B'}
 */
export function editCourseFacts({id, name, folder, courses}) {
  const clean = name.trim();
  if (!clean) return {error: 'newCourse.needName'};
  const rows = courses.map((course) => ({$: 'SettingsRow', id: String(course.id), name: course.id === id ? clean : course.name, path: course.id === id ? folder : course.path}));
  const issue = settingsCore.settingsIssues(rows.reduceRight((/** @type {any} */ tail, head) => ({$: 'Con', head, tail}), {$: 'Nil'}));
  if (issue.$ !== 'Nil') return {error: issue.head.field === 'path' ? 'newCourse.needFolder' : 'settings.error.duplicate'};
  const same = (/** @type {string} */ value) => value.trim().toLocaleLowerCase() === clean.toLocaleLowerCase();
  if (courses.some((course) => course.id !== id && same(course.name))) return {error: 'settings.error.duplicate'};
  return {name: clean};
}
