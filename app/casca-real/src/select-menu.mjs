// @ts-check
/* A lista de todo `<select>` do app. A do sistema não aceita estilo no Linux e saía
   com outra letra, sem espaço e sem o tema. O `<select>` continua sendo o valor, o
   nome acessível e quem avisa a mudança; só a lista aberta é nossa. */
import {openRowMenu} from './study/row-menu.mjs';

const OPEN_KEYS = new Set([' ', 'Enter', 'ArrowDown', 'ArrowUp', 'F4']);

/** @param {EventTarget|null} target @returns {HTMLSelectElement|null} */
function selectOf(target) {
  const el = target instanceof Element ? /** @type {HTMLSelectElement|null} */ (target.closest('select')) : null;
  return el && !el.disabled && !el.multiple && el.size < 2 ? el : null;
}

/** @param {HTMLSelectElement} select @param {number} index @returns {void} */
function choose(select, index) {
  if (index === select.selectedIndex) return;
  select.selectedIndex = index;
  for (const type of ['input', 'change']) select.dispatchEvent(new Event(type, {bubbles: true}));
}

/**
 * Abre a lista de um seletor.
 * @param {HTMLSelectElement} select
 * @returns {void}
 * @example openSelectMenu(document.querySelector('#study-note-kind'));
 */
export function openSelectMenu(select) {
  if (select.getAttribute('aria-expanded') === 'true') return;
  /** @type {import('./study/row-menu.mjs').RowMenuItem[]} */
  const items = [];
  /** @type {Element|null} */
  let group = null;
  [...select.options].forEach((option, index) => {
    const parent = option.parentElement?.tagName === 'OPTGROUP' ? option.parentElement : null;
    if (parent && parent !== group) items.push({heading: /** @type {HTMLOptGroupElement} */ (parent).label});
    group = parent;
    if (option.hidden) return;
    items.push({label: option.label || option.text, checked: index === select.selectedIndex, disabled: option.disabled, run: () => choose(select, index)});
  });
  if (items.length) openRowMenu(select, items, {align: 'start', className: 'select-menu'});
}

/**
 * Vale para todo `<select>`, inclusive os que nascem depois. Quem tem lista própria
 * (o material do leitor) já cancelou o evento e passa.
 * @param {Document} [doc]
 * @returns {void}
 * @example initSelectMenus();
 */
export function initSelectMenus(doc = document) {
  doc.addEventListener('mousedown', (event) => {
    const select = event.button === 0 && !event.defaultPrevented ? selectOf(event.target) : null;
    if (!select) return;
    event.preventDefault();
    select.focus();
  });
  /* No clique, e não ao descer o botão: soltá-lo fora do menu recém-aberto o fecharia. */
  doc.addEventListener('click', (event) => {
    const select = event.button === 0 && !event.defaultPrevented ? selectOf(event.target) : null;
    if (select) openSelectMenu(select);
  });
  doc.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || !OPEN_KEYS.has(event.key)) return;
    const select = selectOf(event.target);
    if (!select) return;
    event.preventDefault();
    openSelectMenu(select);
  });
}
