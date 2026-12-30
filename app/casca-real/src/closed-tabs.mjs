// @ts-check
/* As abas fechadas de cada matéria, só enquanto o app está aberto. A regra
   (quantas cabem, o que ainda volta, em que posição) é do
   `generated/closedtabs.core.js`; aqui fica o lugar de leitura de cada uma. */
import closedCore from './generated/closedtabs.core.js';

/** @typedef {import('./pdf/pdf-memory.mjs').PdfPlace} PdfPlace */
/** @typedef {{id: string, at: number, place?: PdfPlace}} ClosedTab */
/** @typedef {{stack: any, places: Map<string, PdfPlace|undefined>}} CourseClosed */

/** @type {Map<string, CourseClosed>} */
const courses = new Map();

/** @param {string[]} items @returns {any} a lista do Bend */
const bendList = (items) => items.reduceRight((tail, head) => ({$: 'Con', head, tail}), /** @type {any} */ ({$: 'Nil'}));

/** @param {string} course @returns {CourseClosed} */
function recordOf(course) {
  let record = courses.get(course);
  if (!record) courses.set(course, record = {stack: {$: 'Nil'}, places: new Map()});
  return record;
}

/** @param {string} course @param {ClosedTab} tab @returns {void}
 * @example rememberClosedTab('fis', {id: 'pdf:/m/Lista.pdf', at: 1, place: pdfMemory.get('/m/Lista.pdf')}) */
export function rememberClosedTab(course, {id, at, place}) {
  const record = recordOf(course);
  record.stack = closedCore.remember(record.stack, {$: 'Closed', id, at});
  record.places.set(id, place);
}

/** A próxima a reabrir; as que já voltaram à tira saem da pilha.
 * @param {string} course @param {string[]} open ids na tira @returns {ClosedTab|undefined}
 * @example nextClosedTab('fis', ['review'])?.id */
export function nextClosedTab(course, open) {
  const record = recordOf(course);
  record.stack = closedCore.reopenable(bendList(open), record.stack);
  if (record.stack.$ === 'Nil') return undefined;
  const {id, at} = record.stack.head;
  return {id, at, place: record.places.get(id)};
}

/** @param {string} course @param {string} id @returns {void}
 * @example forgetClosedTab('fis', 'review') */
export function forgetClosedTab(course, id) {
  const record = recordOf(course);
  record.stack = closedCore.forget(record.stack, id);
}

/** A posição na tira de hoje. @param {number} at @param {number} length @returns {number}
 * @example reopenSlot(7, 3) // 3 */
export function reopenSlot(at, length) {
  return closedCore.slot(at, length);
}
