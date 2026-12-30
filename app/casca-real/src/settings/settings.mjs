// @ts-check
import {paintNavIcons} from './nav-icons.mjs';
import settingsCore from '../generated/settingsview.core.js';
import {applyIcons, preserveFocus, renderChildren} from '../view-host.mjs';
import {icon} from '../../icons.mjs';
import {focusWithRing, fromKeyboard} from '../focus-ring.mjs';
import {brandMarkMarkup} from '../thinking-mark.mjs';
import {LANGUAGE_EVENT, text} from '../ui-text.mjs';
import {clearSettingsFilter, filterSettingsSection, matchingSettingsSections} from './settings-search.mjs';
import {initSettingsPanel, paintSettingsPanel} from './settings-panel.mjs';
import {initSettingsSave} from './settings-save.mjs';

/* A aba das Configurações: nove seções na lateral, uma por vez no corpo, a
   busca e o aviso de espera. O núcleo é `core/settingsview.bend`; os campos são
   do `settings-panel.mjs` e das seções que ele monta. */

const $ = (/** @type {string} */ selector) => /** @type {HTMLElement|null} */ (document.querySelector(selector));
let current = settingsCore.firstSection();

const HANDLERS = {
  SelectSection: (/** @type {any} */ event) => showSection(event.currentTarget?.dataset?.sec, {focus: true, ring: fromKeyboard(event)}),
};

function renderNav(/** @type {boolean} */ focus, ring = true) {
  const tabs = $('#settings-tabs');
  if (!tabs) return;
  preserveFocus(tabs, () => renderChildren(tabs, settingsCore.navChildren(current), HANDLERS));
  paintNavIcons(tabs, 'sec');
  const here = tabs.querySelector('[aria-current="page"]');
  if (focus) focusWithRing(here, ring);
  /* Em folha baixa as seções são uma linha que rola de lado. */
  if (here && tabs.scrollWidth > tabs.clientWidth) here.scrollIntoView({block: 'nearest', inline: 'center'});
}

const panes = () => /** @type {HTMLElement[]} */ ([.../** @type {HTMLElement} */ ($('#settings-body')).querySelectorAll(':scope > [data-sec]')]);

/**
 * Mostra uma seção e esconde as outras. Seção desconhecida cai em Aparência.
 * Quem depende de estar à vista ouve `desk-settings-section`.
 * @param {any} id @param {{focus?: boolean, ring?: boolean}} [options] @returns {string}
 */
export function showSection(id, {focus = false, ring = true} = {}) {
  current = settingsCore.activeSection(String(id ?? ''));
  for (const pane of panes()) pane.hidden = pane.dataset.sec !== current;
  /** @type {HTMLElement} */ ($('#settings-body')).scrollTop = 0;
  renderNav(focus, ring);
  paintSearch();
  window.dispatchEvent(new CustomEvent('desk-settings-section', {detail: {id: current}}));
  return current;
}

/* ---------- busca ---------- */

/* Filtra as linhas da seção aberta; se o termo só casa noutra, troca para a
   primeira com resultado. A lateral é refeita pelo núcleo a cada troca, e com
   ela os botões escondidos. */
function paintSearch() {
  const body = $('#settings-body');
  const input = /** @type {HTMLInputElement|null} */ ($('#settings-search'));
  const empty = $('#settings-search-empty');
  if (!body || !input || !empty) return;
  const query = input.value.trim();
  const buttons = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('#settings-tabs [data-sec]')]);
  if (!query) {
    for (const pane of panes()) {
      clearSettingsFilter(pane);
      pane.hidden = pane.dataset.sec !== current;
    }
    for (const button of buttons) button.hidden = false;
    empty.hidden = true;
    return;
  }
  const matches = new Set(matchingSettingsSections(body, query));
  for (const button of buttons) button.hidden = !matches.has(button.dataset.sec ?? '');
  empty.hidden = matches.size > 0;
  if (!matches.size) {
    for (const pane of panes()) pane.hidden = true;
    return;
  }
  if (!matches.has(current)) {
    showSection([...matches][0]);
    return;
  }
  for (const pane of panes()) {
    pane.hidden = pane.dataset.sec !== current;
    if (pane.dataset.sec === current) filterSettingsSection(pane, query);
    else clearSettingsFilter(pane);
  }
}

function resetSearch() {
  const input = /** @type {HTMLInputElement|null} */ ($('#settings-search'));
  if (input) input.value = '';
  paintSearch();
}

/**
 * Abre na seção pedida, ou onde estava, sem busca.
 * @param {{section?: string}} [options] @returns {Promise<void>}
 */
export async function prepareSettings({section = ''} = {}) {
  resetSearch();
  await paintSettingsPanel();
  showSection(section || current);
}

/** @param {Parameters<typeof initSettingsPanel>[0] & Pick<Parameters<typeof initSettingsSave>[0], 'busy' | 'adopt' | 'adoptDesk'>} host */
export function initSettings(host) {
  applyIcons(/** @type {HTMLElement} */ ($('#settings-dialog')), icon);
  /** @type {HTMLElement} */ ($('.set-brand')).insertAdjacentHTML('afterbegin', brandMarkMarkup());
  initSettingsSave({
    busy: host.busy,
    adopt: host.adopt,
    adoptDesk: host.adoptDesk,
    paintHint: (message) => {
      const hint = /** @type {HTMLElement} */ ($('#settings-hint'));
      hint.textContent = text(message);
      hint.hidden = !message;
    },
  });
  initSettingsPanel(host);
  $('#settings-search')?.addEventListener('input', paintSearch);
  const tabs = /** @type {HTMLElement} */ ($('#settings-tabs'));
  tabs.addEventListener('keydown', (event) => {
    const visible = /** @type {HTMLButtonElement[]} */ ([...tabs.querySelectorAll('button[data-sec]:not([hidden])')]);
    const index = visible.findIndex((button) => button === event.target);
    if (index < 0) return;
    const next = visible[(index + 1) % visible.length];
    const previous = visible[(index + visible.length - 1) % visible.length];
    const target = {ArrowDown: next, ArrowRight: next, ArrowUp: previous, ArrowLeft: previous, Home: visible[0], End: visible.at(-1)}[event.key];
    if (!target) return;
    event.preventDefault();
    showSection(target.dataset.sec, {focus: true});
  });
  /* A navegação é árvore do núcleo: trocar o idioma a refaz na hora (#41). */
  window.addEventListener(LANGUAGE_EVENT, () => {
    renderNav(false);
    void paintSettingsPanel();
    paintSearch();
  });
}
