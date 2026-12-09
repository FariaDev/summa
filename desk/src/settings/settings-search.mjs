// @ts-check
/* Busca das Configurações (Carbon r2): filtra as seções da lateral e as linhas
   da seção aberta. A comparação é sem acento e sem caixa, como a do Guia. A
   seção que casa pelo título/descrição entra inteira; senão só as linhas que
   casam ficam à vista, e o host troca para a primeira seção com resultado. */
import {text} from '../ui-text.mjs';

/* Linhas que a busca esconde/ mostra sozinhas. Blocos dinâmicos (matérias,
   leitores, provedores e modelos) são unidades: casar um item mostra o bloco. */
export const SETTINGS_ROW_SELECTOR = [
  '#settings-sec-materias .cfg-course',
  '#settings-sec-leitores #cfg-layout .cfg-layout-readers',
  '#settings-sec-leitores #cfg-layout .cfg-layout-panel',
  '#settings-sec-leitores #cfg-layout > .cfg-layout-preview',
  '#settings-sec-leitores #layout-presets-open',
  '#settings-sec-abas > .set-group > label',
  '#settings-sec-mesa > .set-group > label',
  '#settings-sec-avisos > .set-group > label',
  '#settings-sec-avisos > .set-group > div.set-row',
  '#settings-sec-avisos > label',
  '#settings-sec-avisos #accent-mode',
  '#settings-sec-avisos #notify-mode',
  '#settings-sec-pastas > .set-group > label',
  '#settings-sec-pastas .cfg-conferir',
  '#settings-sec-pastas #cfg-opencode-providers',
  '#settings-sec-pastas #cfg-free-models',
].join(',');

/* Títulos de grupo e botões-link ("Programas do tutor", "Adicionar matéria"):
   a pintura já os mostrava, mas a escolha da seção não os lia, e a busca por
   eles dava "Nenhum resultado". */
const SETTINGS_LABEL_SELECTOR = '.set-group-label, .set-link';

const fold = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/* Um controle escondido dentro da seção (ex.: Claude Code fora dos motores
   visíveis) não entra na busca. Parar na própria seção preserva as seções
   inativas, que ficam `hidden` enquanto outra está aberta. */
/** @param {Element} element @param {Element} section */
function hiddenInSection(element, section) {
  for (let current = /** @type {Element | null} */ (element); current && current !== section; current = current.parentElement) {
    if (/** @type {HTMLElement} */ (current).hidden) return true;
  }
  return false;
}

const sectionsOf = (body) => [...body.querySelectorAll(':scope > [data-sec]')];
const rowsOf = (container, section = container) => [...container.querySelectorAll(SETTINGS_ROW_SELECTOR)].filter((row) => !hiddenInSection(row, section));
const labelMatches = (section, folded, selector = SETTINGS_LABEL_SELECTOR) => [...section.querySelectorAll(selector)]
  .some((label) => !hiddenInSection(label, section) && fold(label.textContent).includes(folded));
const courseHeadMatches = (section, folded) => labelMatches(section, folded, '#cfg-courses > .cfg-course-head > span');

/**
 * O texto que identifica uma seção: o rótulo da lateral, o título e a descrição.
 * @param {HTMLElement} section
 * @returns {string}
 * @example sectionOwnText(document.querySelector('#settings-sec-mesa'))
 */
function sectionOwnText(section) {
  const id = section.dataset.sec;
  const nav = document.querySelector(`#settings-tabs [data-sec="${id}"]`);
  const title = section.querySelector('.set-head h3');
  return [nav?.textContent, title?.textContent].map(text).join(' ');
}

/**
 * A seção casa pelo próprio texto, por alguma linha, por um título de grupo
 * ou coluna ou por um botão-link à vista.
 * @param {HTMLElement} section
 * @param {string} query
 * @returns {boolean}
 * @example settingsSectionMatches(section, 'adicionar matéria') // true na seção Matérias
 */
export function settingsSectionMatches(section, query) {
  const folded = fold(query);
  if (!folded) return true;
  if (fold(sectionOwnText(section)).includes(folded)) return true;
  if (rowsOf(section).some((row) => fold(row.textContent).includes(folded))) return true;
  return labelMatches(section, folded) || courseHeadMatches(section, folded);
}

/**
 * Aplica o filtro numa seção e devolve se algo ficou à vista.
 * @param {HTMLElement} section
 * @param {string} query
 * @returns {boolean}
 * @example filterSettingsSection(section, 'calculadora')
 */
export function filterSettingsSection(section, query) {
  const folded = fold(query);
  const own = !folded || fold(sectionOwnText(section)).includes(folded);
  const courseHead = courseHeadMatches(section, folded);
  const rows = rowsOf(section);
  for (const row of rows) {
    row.classList.toggle('settings-filtered', !own && !fold(row.textContent).includes(folded));
  }
  for (const group of [...section.querySelectorAll('.set-group')].reverse()) {
    /* O grupo de acento é ele próprio uma linha; quem o esconde é o laço de
       linhas acima, não a conta de descendentes. */
    if (group.id === 'accent-mode' || hiddenInSection(group, section)) continue;
    const groupLabel = group.querySelector(':scope > .set-group-label');
    const groupOwn = own || (!!groupLabel && !hiddenInSection(groupLabel, section) && fold(groupLabel.textContent).includes(folded));
    const groupRows = rowsOf(group, section);
    if (groupOwn) for (const row of groupRows) row.classList.remove('settings-filtered');
    const visible = groupOwn || groupRows.some((row) => !row.classList.contains('settings-filtered'));
    group.classList.toggle('settings-filtered', !visible);
  }
  for (const note of section.querySelectorAll('.fine')) {
    const previous = note.previousElementSibling;
    const hiddenPrevious = previous && (previous.classList.contains('settings-filtered') || previous.closest('.settings-filtered'));
    note.classList.toggle('settings-filtered', !own && !!hiddenPrevious && !fold(note.textContent).includes(folded));
  }
  for (const box of section.querySelectorAll('#cfg-courses, #cfg-layout')) {
    const boxRows = rowsOf(box, section);
    const boxOwn = box.id === 'cfg-courses' && courseHead;
    if (boxOwn) {
      for (const row of boxRows) row.classList.remove('settings-filtered');
    }
    const visible = boxOwn || boxRows.some((row) => !row.classList.contains('settings-filtered'));
    box.classList.toggle('settings-filtered', !visible);
  }
  for (const link of section.querySelectorAll('.set-link')) {
    link.classList.toggle('settings-filtered', !own && !fold(link.textContent).includes(folded));
  }
  return own || courseHead || rows.some((row) => !row.classList.contains('settings-filtered')) || labelMatches(section, folded);
}

/**
 * Tira o filtro de uma seção.
 * @param {HTMLElement} section
 * @example clearSettingsFilter(section)
 */
export function clearSettingsFilter(section) {
  for (const el of section.querySelectorAll('.settings-filtered')) el.classList.remove('settings-filtered');
}

/**
 * Todas as seções que casam com a busca, na ordem da lateral.
 * @param {HTMLElement} body
 * @param {string} query
 * @returns {string[]} ids das seções
 * @example matchingSettingsSections(body, 'pasta') // ['pastas']
 */
export function matchingSettingsSections(body, query) {
  return sectionsOf(body).filter((section) => settingsSectionMatches(section, query)).map((section) => section.dataset.sec);
}
