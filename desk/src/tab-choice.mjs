// @ts-check
/* Abas que a pessoa escolheu ver (#326): Caderno, GeoGebra, Livros, Livre e
   Plano saem do `desk.*Tab` do config.json dela. Esconder não apaga nada: o
   Caderno, a estante e as conversas da Livre continuam no disco e voltam ao
   religar. A regra que custaria algo ao aluno (a Livre não some de quem não
   tem matéria) é do núcleo, `freeTabShown` em `core/tabsview.bend`. */

import tabsCore from './generated/tabsview.core.js';
import {FREE_COURSE_ID} from './study/free-names.mjs';

/** Flag do `desk` de cada aba de ferramenta, pelo `data-id` dela. */
const TAB_FLAG = {review: 'notebookTab', geogebra: 'geogebraTab', '/livros': 'booksTab', [FREE_COURSE_ID]: 'freeTab'};

/**
 * Matérias que viram aba de matéria: todas menos a Livre, que é ferramenta.
 * @template {{id?: string}} T
 * @param {T[]} courses
 * @returns {T[]}
 * @example courseTabsOnly([{id: 'calc'}, {id: 'mesa-free'}]) // [{id: 'calc'}]
 */
export function courseTabsOnly(courses) {
  return (courses || []).filter((course) => course?.id !== FREE_COURSE_ID);
}

/**
 * A aba aparece? Matéria sempre aparece; ferramenta, conforme a flag.
 * @param {Record<string, unknown>|undefined} desk bloco `desk` normalizado
 * @param {string} id `data-id` da aba
 * @param {boolean} hasCourses há alguma matéria além da Livre
 * @returns {boolean}
 * @example tabShown({freeTab: false}, 'mesa-free', false) // true: sem matéria a Livre fica
 */
export function tabShown(desk, id, hasCourses) {
  const key = TAB_FLAG[id];
  if (!key) return true;
  const wanted = desk?.[key] !== false;
  return id === FREE_COURSE_ID ? tabsCore.freeTabShown(wanted, hasCourses) : wanted;
}

/**
 * Fatos `ToolTabs` do núcleo das abas.
 * @param {Record<string, unknown>|undefined} desk
 * @param {string} freeName rótulo da Livre no idioma da interface
 * @returns {{$: 'ToolTabs', notebook: boolean, geogebra: boolean, books: boolean, free: boolean, freeName: string}}
 * @example toolTabsFacts({geogebraTab: false}, 'Livre').geogebra // false
 */
export function toolTabsFacts(desk, freeName) {
  const wanted = (/** @type {string} */ key) => desk?.[key] !== false;
  return {$: 'ToolTabs', notebook: wanted('notebookTab'), geogebra: wanted('geogebraTab'), books: wanted('booksTab'), free: wanted('freeTab'), freeName};
}

/**
 * O Plano de estudo aparece na barra?
 * @param {Record<string, unknown>|undefined} desk
 * @returns {boolean}
 * @example planShown({planTab: false}) // false
 */
export function planShown(desk) {
  return desk?.planTab !== false;
}
