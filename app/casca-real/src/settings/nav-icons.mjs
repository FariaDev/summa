// @ts-check
/* Ícone de cada seção na lateral das Configurações e do Guia: sem ele, os itens
   pareciam texto solto até o mouse passar por cima. */
import {icon} from '../../icons.mjs';

/** @type {Record<string, string>} */
const ICONS = {
  aparencia: 'sun', materias: 'book', tutor: 'messageSquare', pdfs: 'file', escrita: 'pencil', leitura: 'eye', atalhos: 'keyboard', dados: 'archive', sobre: 'help',
  comecar: 'listChecks', leitores: 'file', revisao: 'book', calc: 'calculator',
};

/**
 * @param {ParentNode|null} nav
 * @param {'sec'|'section'} key o `data-` que diz a seção
 * @returns {void}
 * @example paintNavIcons(document.querySelector('#settings-tabs'), 'sec');
 */
export function paintNavIcons(nav, key) {
  for (const button of /** @type {NodeListOf<HTMLElement>} */ (nav?.querySelectorAll(`button[data-${key}]`) ?? [])) {
    const name = ICONS[button.dataset[key] ?? ''];
    if (name && !button.querySelector('.icon')) button.insertAdjacentHTML('afterbegin', icon(name));
  }
}
