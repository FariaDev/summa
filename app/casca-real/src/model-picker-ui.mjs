// @ts-check
import {createModelPicker} from './model-picker-view.mjs';
import {applyModelListChange, modelListChange} from './model-picker.mjs';

/* O seletor do composer (#59): a instância única do chat sobre o `#model-pop`
   do `index.html`. A view é `model-picker-view.mjs`; o estado, o desenho e o
   teclado moram lá, e o tutor do livro monta outra instância com ids prefixados
   (#548). Este arquivo só prende a instância do chat aos nomes que o
   `state.mjs`, o `main.mjs` e o cabeçalho do tutor já chamam. */

export {createModelPicker, modelListChange};

/** @type {import('./model-picker-view.mjs').ModelPickerApi | null} */
let chat = null;

/** @returns {import('./model-picker-view.mjs').ModelPickerApi} */
function chatPicker() {
  const root = /** @type {HTMLElement | null} */ (document.querySelector('#model-pop'));
  if (!chat && root) chat = createModelPicker({root});
  return chat ?? createModelPicker({root: null});
}

/**
 * Liga a busca, a lista e o teclado do composer; `pick` recebe a linha escolhida.
 * @param {import('./model-picker-view.mjs').ModelPickerWiring} wiring
 */
export function initModelPicker(wiring) {
  chatPicker().init(wiring);
}

/**
 * Atualiza o catálogo, o motor e/ou o modelo em uso do chat; sem argumentos,
 * só repinta (troca de idioma).
 * @param {import('./model-picker-view.mjs').ModelPickerChange} [change]
 */
export function renderModelPicker(change) {
  chatPicker().render(change);
}

/** @param {boolean} disabled */
export function setModelPickerDisabled(disabled) {
  chatPicker().setDisabled(disabled);
}

/** @param {unknown} raw */
export function loadModelRecents(raw) { chatPicker().loadRecents(raw); }
export function modelRecentsSnapshot() { return chatPicker().recentsSnapshot(); }
/** @param {unknown} raw */
export function loadModelFavorites(raw) { chatPicker().loadFavorites(raw); }
export function modelFavoritesSnapshot() { return chatPicker().favoritesSnapshot(); }
/** @param {unknown} raw */
export function loadModelDefault(raw) { chatPicker().loadDefault(raw); }
export function modelDefaultSnapshot() { return chatPicker().defaultSnapshot(); }
/** @param {unknown} raw */
export function loadModelLast(raw) { chatPicker().loadLast(raw); }
export function modelLastSnapshot() { return chatPicker().lastSnapshot(); }

/** Um favorito ou recente mudado em outro seletor (a conversa à parte). @param {import('./model-picker.mjs').ModelListChange} change */
export function changeModelList(change) {
  if (change.list === 'recents') loadModelRecents(applyModelListChange(modelRecentsSnapshot(), change));
  else loadModelFavorites(applyModelListChange(modelFavoritesSnapshot(), change));
}

/** @param {{provider?: unknown, id?: unknown, effort?: unknown}} choice */
export function noteModelUsed(choice) { return chatPicker().noteModelUsed(choice); }

/** @param {string} provider @param {string} id */
export function noteModelPicked(provider, id) { return chatPicker().noteModelPicked(provider, id); }

/** Ao abrir o popover do chat: busca limpa e a linha em uso à vista. */
export function resetModelSearch() {
  chatPicker().resetSearch();
}
