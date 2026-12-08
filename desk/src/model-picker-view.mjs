// @ts-check
import {icon} from '../icons.mjs';
import {t, text} from './ui-text.mjs';
import {toggleModelDefault, normalizeModelDefault} from './model-default.mjs';
import {normalizeModelLast} from './model-last.mjs';
import {groupModels, flattenGroups, railEntries, stepActive, initialActive, modelKey, pushRecent, normalizeRecents, normalizeFavorites, toggleFavorite, alignedScrollTop, isFavoriteShortcut, activeAfterFlip} from './model-picker.mjs';
import {railButton, groupNode, itemRow, defaultRow, waitingRow, chartTokens} from './model-picker-rows.mjs';
import {format as formatCombo} from './keys.mjs';

/* O seletor de modelo e esforço (#59) como instância: a lista, a busca, o
   trilho e o rodapé de esforço de uma superfície. O chat monta uma instância
   sobre o `#model-pop` do `index.html`; o tutor do livro monta outra dentro do
   próprio rodapé, com ids prefixados (#548). O que é do chat fica no
   `model-picker-ui.mjs`; o desenho das linhas, no `model-picker-rows.mjs`; as
   peças de uma superfície nova, no `model-picker-parts.mjs`.

   `variant` só muda o desenho (`data-variant` no popover); `defaultField` é a
   caixa "Começar as sessões novas com este modelo", que só o chat tem;
   `providerHint` é a dica de entrar em outro provedor, que abre as
   Configurações do chat. */

/** @typedef {import('./model-picker.mjs').PickerItem} PickerItem */
/** @typedef {{provider: string, id: string, zenPaid: boolean, free: boolean}} ModelPick */
/** @typedef {{pick: (pick: ModelPick) => void, favoritesChanged?: () => void, defaultChanged?: () => void}} ModelPickerWiring */
/** @typedef {{catalog?: Array<{name?: string, id: string, provider: string, free?: {is?: boolean, tail?: string[]}}>, engine?: string, selected?: [string, string] | null, effort?: string}} ModelPickerChange */
/** @typedef {{root: HTMLElement | null, idPrefix?: string, defaultField?: boolean, providerHint?: boolean}} ModelPickerOptions */
/** @typedef {import('./model-picker.mjs').ModelRecents} ModelRecents */
/** @typedef {import('./model-picker.mjs').ModelFavorites} ModelFavorites */
/** @typedef {{init: (wiring?: ModelPickerWiring) => void, render: (change?: ModelPickerChange) => void, setDisabled: (disabled: boolean) => void, loadRecents: (raw: unknown) => void, recentsSnapshot: () => ModelRecents, loadFavorites: (raw: unknown) => void, favoritesSnapshot: () => ModelFavorites, loadDefault: (raw: unknown) => void, defaultSnapshot: () => {provider: string, id: string, effort: string} | null, loadLast: (raw: unknown) => void, lastSnapshot: () => {provider: string, id: string, effort: string} | null, noteModelUsed: (choice: {provider?: unknown, id?: unknown, effort?: unknown}) => boolean, noteModelPicked: (provider: string, id: string) => boolean, resetSearch: () => void}} ModelPickerApi */

/**
 * Monta uma instância do seletor dentro de `root` (o popover com `.model-picker`
 * e, quando houver, `.effort-field`). `init` liga os eventos; `render` pinta;
 * `wiring.pick` recebe a linha escolhida.
 * `const picker = createModelPicker({root, idPrefix: 'livros-'}); picker.init({pick}); picker.render({catalog, engine: 'opencode', selected: ['opencode', 'gpt-5.5']})`
 * @param {ModelPickerOptions} options
 * @returns {ModelPickerApi}
 */
export function createModelPicker({root, idPrefix = '', defaultField = true, providerHint = true}) {
  const search = /** @type {HTMLInputElement | null} */ (root?.querySelector('.model-search') ?? null);
  const list = root?.querySelector('.model-list') ?? null;
  const empty = root?.querySelector('.model-empty') ?? null;
  const box = root?.querySelector('.model-picker') ?? null;
  const effortField = root?.querySelector('.effort-field') ?? null;
  /** @type {HTMLElement | null} */
  let rail = null;
  /** @type {HTMLElement | null} */
  let status = null;

  const picker = {
    /** @type {Array<{name?: string, id: string, provider: string, free?: {is?: boolean, tail?: string[]}}>} */
    catalog: [],
    engine: 'pi',
    selectedKey: '',
    query: '',
    disabled: true,
    /** @type {PickerItem[]} */
    rows: [],
    active: -1,
    /** @type {import('./model-picker.mjs').ModelRecents} */
    recents: {},
    /** @type {import('./model-picker.mjs').ModelFavorites} */
    favorites: {},
    /** @type {{provider: string, id: string, effort: string} | null} */
    default: null,
    /** @type {{provider: string, id: string, effort: string} | null} */
    last: null,
    /** Esforço em uso, para o padrão guardar modelo e esforço juntos. */
    effort: '',
    /** @type {null | ((pick: ModelPick) => void)} */
    onPick: null,
    /** @type {null | (() => void)} */
    onFavorites: null,
    /** @type {null | (() => void)} */
    onDefault: null,
  };

  /** @type {null | {update: (catalog: Array<{provider: string}>, query?: string) => void}} */
  let hint = null;

  /** @param {ModelPickerWiring} [wiring] */
  function init({pick, favoritesChanged, defaultChanged} = /** @type {any} */ ({})) {
    picker.onPick = pick || null;
    picker.onFavorites = favoritesChanged || null;
    picker.onDefault = defaultChanged || null;
    if (!search || !list) return;
    mountChrome();
    search.addEventListener('input', () => { picker.query = search.value; paint({resetActive: true}); });
    search.addEventListener('keydown', onKeydown);
    list.addEventListener('mousedown', (event) => event.preventDefault());
    list.addEventListener('click', onListClick);
    rail?.addEventListener('click', onRailClick);
    list.addEventListener('mousemove', (event) => { const at = rowIndexOf(event.target); if (at >= 0 && at !== picker.active) setActive(at, {scroll: false}); });
    paint({resetActive: true});
  }

  /** @param {ModelPickerChange} [change] */
  function render(change = {}) {
    if (change.catalog) picker.catalog = change.catalog;
    if (change.engine) picker.engine = change.engine;
    if (change.selected !== undefined) picker.selectedKey = change.selected ? modelKey(change.selected[0], change.selected[1]) : '';
    if (change.effort !== undefined) picker.effort = change.effort || '';
    paint({resetActive: true});
  }

  /** @param {boolean} disabled */
  function setDisabled(disabled) {
    picker.disabled = !!disabled;
    if (search) { search.readOnly = picker.disabled; search.setAttribute('aria-disabled', String(picker.disabled)); }
    if (box) box.dataset.disabled = picker.disabled ? '1' : '';
    list?.setAttribute('aria-disabled', String(picker.disabled));
    paintDefaultField();
  }

  /** Recentes lidos do estado de interface. @param {unknown} raw */
  function loadRecents(raw) { picker.recents = normalizeRecents(raw); paint({resetActive: true}); }
  /** @returns {import('./model-picker.mjs').ModelRecents} */
  function recentsSnapshot() { return picker.recents; }
  /** Favoritos lidos do estado de interface. @param {unknown} raw */
  function loadFavorites(raw) { picker.favorites = normalizeFavorites(raw); paint({resetActive: false}); }
  /** @returns {import('./model-picker.mjs').ModelFavorites} */
  function favoritesSnapshot() { return picker.favorites; }
  /** O modelo padrão da sessão nova. @param {unknown} raw */
  function loadDefault(raw) { picker.default = normalizeModelDefault(raw); paint({resetActive: false}); }
  /** @returns {{provider: string, id: string, effort: string} | null} */
  function defaultSnapshot() { return picker.default; }
  /** O último modelo e esforço usados. @param {unknown} raw */
  function loadLast(raw) { picker.last = normalizeModelLast(raw); }
  /** @returns {{provider: string, id: string, effort: string} | null} */
  function lastSnapshot() { return picker.last; }

  /**
   * Guarda o último modelo e esforço que o host confirmou numa sessão OpenCode.
   * `noteModelUsed({provider: 'opencode', id: 'big-pickle', effort: 'high'})` → `true`
   * @param {{provider?: unknown, id?: unknown, effort?: unknown}} choice
   * @returns {boolean}
   */
  function noteModelUsed(choice) {
    if (picker.engine !== 'opencode') return false;
    const next = normalizeModelLast(choice);
    if (!next || (picker.last && picker.last.provider === next.provider && picker.last.id === next.id && picker.last.effort === next.effort)) return false;
    picker.last = next;
    return true;
  }

  /**
   * Anota o modelo escolhido nos recentes, se o host confirmou a troca.
   * @param {string} provider @param {string} id @returns {boolean}
   */
  function noteModelPicked(provider, id) {
    if (picker.selectedKey !== modelKey(provider, id)) return false;
    picker.recents = pushRecent(picker.recents, picker.engine, provider, id);
    paint({resetActive: true});
    return true;
  }

  /** Ao abrir o popover: busca limpa e a linha em uso à vista. */
  function resetSearch() {
    picker.query = '';
    if (search) search.value = '';
    if (providerHint && !hint && empty) import('./model-provider-hint.mjs').then((module) => {
      hint = module.mountProviderHint(/** @type {HTMLElement} */ (empty)); paint({resetActive: false});
    }).catch(() => {});
    paint({resetActive: true});
  }

  /* O trilho de provedores e a lupa nascem aqui; os dois são só visuais: o foco
     fica na busca e os grupos já têm título. */
  function mountChrome() {
    if (!box || rail) return;
    rail = document.createElement('div');
    rail.id = `${idPrefix}model-rail`;
    rail.className = 'model-rail';
    rail.setAttribute('aria-hidden', 'true');
    rail.hidden = true;
    rail.addEventListener('mousedown', (event) => event.preventDefault());
    const lens = document.createElement('span');
    lens.className = 'model-search-icon';
    lens.setAttribute('aria-hidden', 'true');
    lens.innerHTML = icon('search');
    status = document.createElement('span');
    status.id = `${idPrefix}model-picker-status`;
    status.className = 'model-picker-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    box.prepend(rail);
    search?.after(lens);
    box.append(status);
    if (defaultField) mountDefaultField();
  }

  /* A caixa do padrão só existe no chat, embaixo do esforço. */
  function mountDefaultField() {
    if (!effortField || root?.querySelector('.model-default-field')) return;
    const field = document.createElement('label');
    field.className = 'model-default-field';
    field.id = `${idPrefix}model-default-field`;
    field.hidden = true;
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = `${idPrefix}model-default-use`;
    input.className = 'model-default-use';
    const words = document.createElement('span');
    field.append(input, words);
    effortField.after(field);
    input.addEventListener('change', () => {
      const [provider, id] = picker.selectedKey ? JSON.parse(picker.selectedKey) : ['', ''];
      if (!provider || !id) return;
      const on = picker.default?.provider === provider && picker.default?.id === id;
      if (input.checked === on) return;
      picker.default = toggleModelDefault(picker.default, provider, id, picker.effort);
      paint({resetActive: false});
      const name = picker.rows.find((row) => row.key === picker.selectedKey)?.name || id;
      if (status) status.textContent = t(input.checked ? 'modelPicker.default.added' : 'modelPicker.default.removed', {model: name});
      picker.onDefault?.();
    });
  }

  /* A caixa do rodapé segue o modelo em uso e o padrão gravado. */
  function paintDefaultField() {
    const field = root?.querySelector('.model-default-field') ?? null;
    if (!field) return;
    const input = /** @type {HTMLInputElement | null} */ (root?.querySelector('.model-default-use') ?? null);
    if (!input) return;
    field.hidden = picker.engine !== 'opencode' || !picker.selectedKey;
    const [provider, id] = picker.selectedKey ? JSON.parse(picker.selectedKey) : ['', ''];
    input.checked = !!picker.default && picker.default.provider === provider && picker.default.id === id;
    input.disabled = picker.disabled;
    const words = field.querySelector('span');
    if (words) words.textContent = t('modelPicker.default.use');
    field.title = t(input.checked ? 'modelPicker.default.remove' : 'modelPicker.default.add', {shortcut: formatCombo('Mod+Shift+D')});
  }

  /** @param {MouseEvent} event */
  function onRailClick(event) {
    const entry = event.target instanceof Element ? event.target.closest('[data-group]') : null;
    const group = entry && list ? list.querySelector(`.model-group[data-group="${/** @type {HTMLElement} */ (entry).dataset.group}"]`) : null;
    if (!group || !list) return;
    list.scrollTop += group.getBoundingClientRect().top - list.getBoundingClientRect().top - 4;
    const first = group.querySelector('[data-row]');
    if (first) setActive(Number(/** @type {HTMLElement} */ (first).dataset.row), {scroll: false});
  }

  /* A estrela não escolhe a linha: só liga ou desliga o favorito. */
  /** @param {MouseEvent} event */
  function onListClick(event) {
    const at = rowIndexOf(event.target);
    if (at < 0) return;
    const star = event.target instanceof Element && event.target.closest('.model-row-star');
    if (star) { flipFavorite(at); return; }
    choose(at);
  }

  /* Depois de repintar, a linha ativa segue o mesmo modelo e o novo estado é anunciado. */
  /** @param {number} at */
  function flipFavorite(at) {
    const item = picker.rows[at];
    if (!item || !list?.querySelector(`[data-row="${at}"] .model-row-star`)) return;
    picker.favorites = toggleFavorite(picker.favorites, picker.engine, item.provider, item.id);
    const keep = list.scrollTop;
    paint({resetActive: false});
    list.scrollTop = keep;
    setActive(activeAfterFlip(picker.rows, item.key, at), {scroll: false});
    const on = picker.rows.some((row) => row.key === item.key && row.favorite);
    if (status) status.textContent = t(on ? 'modelPicker.star.added' : 'modelPicker.star.removed', {model: item.name});
    picker.onFavorites?.();
  }

  /** @param {number} at */
  function flipDefault(at) {
    const item = picker.rows[at];
    if (!defaultField || !item || picker.engine !== 'opencode' || picker.disabled) return;
    if (!list?.querySelector(`[data-row="${at}"] .model-row-star`)) return;
    picker.default = toggleModelDefault(picker.default, item.provider, item.id, picker.effort);
    const keep = list ? list.scrollTop : 0;
    paint({resetActive: false});
    if (list) list.scrollTop = keep;
    setActive(activeAfterFlip(picker.rows, item.key, at), {scroll: false});
    const on = picker.default?.provider === item.provider && picker.default?.id === item.id;
    if (status) status.textContent = t(on ? 'modelPicker.default.added' : 'modelPicker.default.removed', {model: item.name});
    picker.onDefault?.();
  }

  /** @param {KeyboardEvent} event */
  function onKeydown(event) {
    const {key} = event;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      setActive(stepActive(picker.rows.length, picker.active, key === 'ArrowDown' ? 1 : -1), {scroll: true});
      return;
    }
    if (key === 'Enter') {
      event.preventDefault();
      choose(picker.active);
      return;
    }
    const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');
    const mod = isMac ? event.metaKey : event.ctrlKey;
    if (mod && event.shiftKey && (key === 'd' || key === 'D')) {
      event.preventDefault();
      event.stopPropagation();
      flipDefault(picker.active);
      return;
    }
    if (!isFavoriteShortcut(event, isMac)) return;
    event.preventDefault();
    event.stopPropagation();
    flipFavorite(picker.active);
  }

  /** @param {number} at */
  function choose(at) {
    const item = picker.rows[at];
    if (!item || picker.disabled || item.key === picker.selectedKey) return;
    picker.onPick?.({provider: item.provider, id: item.id, zenPaid: item.zenPaid, free: item.free});
  }

  /** @param {EventTarget | null} target @returns {number} */
  function rowIndexOf(target) {
    const row = target instanceof Element ? target.closest('[role="option"][data-row]') : null;
    return row ? Number(/** @type {HTMLElement} */ (row).dataset.row) : -1;
  }

  /** @param {number} at @param {{scroll: boolean, center?: boolean}} how */
  function setActive(at, {scroll, center = false}) {
    picker.active = at;
    if (!list) return;
    for (const row of list.querySelectorAll('[role="option"][data-row]')) row.classList.toggle('active', Number(/** @type {HTMLElement} */ (row).dataset.row) === at);
    const active = list.querySelector(`[data-row="${at}"]`);
    if (active) search?.setAttribute('aria-activedescendant', active.id);
    else search?.removeAttribute('aria-activedescendant');
    if (active && scroll) reveal(list, /** @type {HTMLElement} */ (active), center);
    markRail(active?.closest('.model-group')?.getAttribute('data-group') ?? null);
  }

  /** O provedor da linha ativa fica marcado no trilho. @param {string | null} group */
  function markRail(group) {
    for (const entry of rail?.querySelectorAll('[data-group]') ?? []) {
      const on = /** @type {HTMLElement} */ (entry).dataset.group === group;
      entry.classList.toggle('active', on);
    }
  }

  /* A primeira linha de um grupo rola até o topo da lista; ao abrir, a linha em
     uso vai para o meio e a rolagem para no começo de um item. */
  /** @param {HTMLElement} listBox @param {HTMLElement} row @param {boolean} center */
  function reveal(listBox, row, center) {
    if (picker.active === 0) { listBox.scrollTop = 0; return; }
    row.scrollIntoView({block: center ? 'center' : 'nearest'});
    if (!center) return;
    listBox.scrollTop = alignedScrollTop(listBox.scrollTop, itemEdges(listBox), parseFloat(getComputedStyle(listBox).paddingTop) || 0);
  }

  /** @param {HTMLElement} listBox */
  function itemEdges(listBox) {
    const base = listBox.getBoundingClientRect().top - listBox.scrollTop;
    return [...listBox.querySelectorAll('.model-group-title, .model-section-title, .model-row')].map((node) => {
      const rect = node.getBoundingClientRect();
      return {top: rect.top - base, bottom: rect.bottom - base};
    });
  }

  /** @param {{resetActive: boolean}} how */
  function paint({resetActive}) {
    if (!list) return;
    const groups = groupModels(picker.catalog, {engine: picker.engine, query: picker.query, recents: picker.recents[picker.engine] || [], favorites: picker.favorites[picker.engine] || [], label: text});
    picker.rows = flattenGroups(groups);
    const waiting = picker.catalog.length === 0;
    const fallback = picker.engine === 'opencode' && !picker.query.trim() && !waiting;
    let row = 0;
    const defaultKey = picker.default ? modelKey(picker.default.provider, picker.default.id) : '';
    /** @type {(item: PickerItem, context: import('./model-picker-rows.mjs').RowContext) => Node} */
    const rowOf = (item, context) => itemRow(item, {...context, engine: picker.engine, defaultKey, idPrefix}, row++);
    const fragment = document.createDocumentFragment();
    if (waiting) fragment.append(waitingRow(idPrefix));
    if (fallback) fragment.append(defaultRow(picker.selectedKey === '', idPrefix));
    groups.forEach((group, groupAt) => {
      if (group.kind !== 'flat') { fragment.append(groupNode(group, groupAt, rowOf, picker.selectedKey, {engine: picker.engine, defaultKey, idPrefix})); return; }
      for (const item of group.items) fragment.append(rowOf(item, {selectedKey: picker.selectedKey, short: false, kind: 'flat'}));
    });
    list.replaceChildren(fragment);
    paintPalette();
    paintChrome(groups.length === 0 && !waiting);
    paintRail(groups);
    paintDefaultField();
    const keep = resetActive ? (picker.query.trim() ? 0 : initialActive(picker.rows, picker.selectedKey)) : Math.min(picker.active, picker.rows.length - 1);
    setActive(keep, {scroll: resetActive && !picker.query.trim(), center: true});
  }

  function paintPalette() {
    if (!box) return;
    for (const [name, value] of chartTokens(document)) box.style.setProperty(name, value);
  }

  /** @param {boolean} noMatch */
  function paintChrome(noMatch) {
    if (search) search.placeholder = t('modelPicker.search');
    if (!empty) return;
    empty.hidden = !noMatch && !hint;
    if (noMatch) empty.textContent = t('modelPicker.noMatch', {query: picker.query.trim()});
    else if (hint) hint.update(picker.catalog, picker.query);
  }

  /** @param {import('./model-picker.mjs').PickerGroup[]} groups */
  function paintRail(groups) {
    if (!rail) return;
    const entries = railEntries(groups);
    rail.hidden = entries.length === 0;
    rail.replaceChildren(...entries.map((entry) => railButton(entry)));
  }

  const api = {
    init, render, setDisabled,
    loadRecents, recentsSnapshot, loadFavorites, favoritesSnapshot, loadDefault, defaultSnapshot, loadLast, lastSnapshot,
    noteModelUsed, noteModelPicked, resetSearch,
  };
  return api;
}
