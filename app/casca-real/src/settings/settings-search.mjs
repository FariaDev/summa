// @ts-check
/* Busca das Configurações: filtra as seções da lateral e as linhas da seção
   aberta. A comparação é sem acento e sem caixa, como a do Guia. A seção que
   casa pelo nome entra inteira; um título de grupo que casa mostra o grupo;
   senão ficam só as linhas que casam, com o título do grupo delas. */
import {text} from '../ui-text.mjs';

/** Caixas que só agrupam linhas: a busca olha dentro delas. */
const WRAPPERS = '#cfg-layout, .set-more, #cfg-backup, #notify-mode, #keys-panel, #keys-fixed, .keys-groups, .keys-group, .set-courses';

const fold = (/** @type {unknown} */ value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const isTitle = (/** @type {Element} */ el) => /^(H[34]|SUMMARY)$/.test(el.tagName);

/** As linhas de uma caixa, na ordem da tela, sem as escondidas.
 * @param {Element} box @returns {HTMLElement[]} */
function unitsOf(box) {
  return /** @type {HTMLElement[]} */ ([...box.children]).filter((el) => !el.hidden).flatMap((el) => (el.matches(WRAPPERS) ? unitsOf(el) : [el]));
}

/** O que a linha diz: o texto e a dica do campo vazio. @param {HTMLElement} unit */
const wordsOf = (unit) => fold([unit.textContent, ...[...unit.querySelectorAll('[placeholder]')].map((field) => field.getAttribute('placeholder'))].join(' '));

/** As linhas que ficam à vista com a busca. @param {HTMLElement} section @param {string} query @returns {{units: HTMLElement[], shown: Set<HTMLElement>}} */
function matchOf(section, query) {
  const folded = fold(query);
  const [title, ...units] = unitsOf(section);
  const nav = document.querySelector(`#settings-tabs [data-sec="${section.dataset.sec}"]`);
  if (!folded || fold([title?.textContent, nav?.textContent].map(text).join(' ')).includes(folded)) return {units, shown: new Set(units)};
  const shown = new Set(/** @type {HTMLElement[]} */ ([]));
  let heading = /** @type {HTMLElement|null} */ (null);
  let whole = false;
  for (const unit of units) {
    if (isTitle(unit)) {
      heading = unit;
      whole = wordsOf(unit).includes(folded);
      if (whole) shown.add(unit);
    } else if (whole || wordsOf(unit).includes(folded)) {
      if (heading) shown.add(heading);
      shown.add(unit);
    }
  }
  return {units, shown};
}

/**
 * Aplica o filtro numa seção.
 * @param {HTMLElement} section @param {string} query @returns {void}
 * @example filterSettingsSection(section, 'calculadora')
 */
export function filterSettingsSection(section, query) {
  clearSettingsFilter(section);
  const {units, shown} = matchOf(section, query);
  for (const unit of units) unit.classList.toggle('settings-filtered', !shown.has(unit));
  /* O achado dentro de "Mais opções" aparece aberto. */
  if (!fold(query)) return;
  for (const more of /** @type {NodeListOf<HTMLDetailsElement>} */ (section.querySelectorAll('.set-more:not([open])'))) {
    if (![...shown].some((unit) => unit.tagName !== 'SUMMARY' && more.contains(unit))) continue;
    more.open = true;
    more.dataset.found = '';
  }
}

/**
 * Tira o filtro de uma seção.
 * @param {HTMLElement} section @returns {void}
 * @example clearSettingsFilter(section)
 */
export function clearSettingsFilter(section) {
  for (const el of section.querySelectorAll('.settings-filtered')) el.classList.remove('settings-filtered');
  for (const more of /** @type {NodeListOf<HTMLDetailsElement>} */ (section.querySelectorAll('.set-more[data-found]'))) {
    more.open = false;
    delete more.dataset.found;
  }
}

/**
 * As seções que casam com a busca, na ordem da lateral.
 * @param {HTMLElement} body @param {string} query @returns {string[]} ids das seções
 * @example matchingSettingsSections(body, 'pasta') // ['materias', 'dados']
 */
export function matchingSettingsSections(body, query) {
  return /** @type {HTMLElement[]} */ ([...body.querySelectorAll(':scope > [data-sec]')])
    .filter((section) => matchOf(section, query).shown.size > 0).map((section) => section.dataset.sec || '');
}
