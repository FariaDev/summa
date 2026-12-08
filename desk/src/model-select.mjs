// @ts-check
import {groupModels, modelKey} from './model-picker.mjs';

/* Os ajudantes do seletor de modelo que o chat lateral e o tutor do livro
   compartilham (#144, #521, #548): as opções por provedor do `<select>` que
   restou no lado do chat, a chave e o par do descritor `provedor/id` e os
   níveis de esforço do modelo. O `<select>` do livro saiu na #548; as funções
   puras ficaram aqui para a view do componente não repetir a regra. */

/**
 * As opções do seletor, uma por modelo, dentro de um `optgroup` por provedor.
 * `modelOptionGroups(document, [{provider: 'opencode', id: 'big-pickle', name: 'Big Pickle'}], {label: text})`
 * @param {Document} doc
 * @param {Array<import('./model-picker.mjs').CatalogModel>} catalog
 * @param {{engine?: string, label: (raw: string) => string, freeLabel?: string}} options
 * @returns {HTMLOptGroupElement[]}
 */
export function modelOptionGroups(doc, catalog, {engine = 'opencode', label, freeLabel = ''} = /** @type {any} */ ({})) {
  const groups = groupModels(Array.isArray(catalog) ? catalog : [], {engine, label});
  const boxes = [];
  for (const group of groups) {
    if (group.kind !== 'provider' || !group.items.length) continue;
    const box = doc.createElement('optgroup');
    box.label = group.title;
    for (const item of group.items) {
      const option = doc.createElement('option');
      option.value = modelKey(item.provider, item.id);
      option.textContent = item.free && freeLabel ? `${item.name} · ${freeLabel}` : item.name;
      box.append(option);
    }
    boxes.push(box);
  }
  return boxes;
}

/**
 * O par `[provedor, id]` de um descritor `provedor/id`; sem barra, `null`.
 * `modelPair('opencode/gpt-5.5')` → `['opencode', 'gpt-5.5']`
 * @param {unknown} model
 * @returns {[string, string] | null}
 */
export function modelPair(model) {
  const raw = String(model || ''), at = raw.indexOf('/');
  return at > 0 ? [raw.slice(0, at), raw.slice(at + 1)] : null;
}

/**
 * A chave de um descritor `provedor/id`, no formato do `<option>` do seletor.
 * `modelKeyOf('opencode/gpt-5.5')` → `'["opencode","gpt-5.5"]'`
 * @param {unknown} model
 * @returns {string}
 */
export function modelKeyOf(model) {
  const pair = modelPair(model);
  return pair ? modelKey(pair[0], pair[1]) : '';
}

/**
 * O `provider/id` do descritor vira a chave `["provider","id"]` do `<option>`.
 * `chosenModelKey('opencode/gpt-5.5')` → `'["opencode","gpt-5.5"]'`
 * @param {unknown} model
 * @returns {string}
 */
export function chosenModelKey(model) {
  return modelKeyOf(model);
}

/**
 * Os níveis de esforço (variantes) do modelo escolhido, como o catálogo do
 * OpenCode os publica. Sem modelo ou sem variante, a faixa não aparece.
 * `effortLevelsFor([{provider: 'opencode', id: 'gpt-5.5', variants: ['low', 'high']}], 'opencode/gpt-5.5')` → `['low', 'high']`
 * @param {Array<import('./model-picker.mjs').CatalogModel>} catalog
 * @param {unknown} model
 * @returns {string[]}
 */
export function effortLevelsFor(catalog, model) {
  const pair = modelPair(model);
  if (!pair) return [];
  const found = (Array.isArray(catalog) ? catalog : []).find((item) => item.provider === pair[0] && item.id === pair[1]);
  return Array.isArray(found?.variants) ? [...found.variants] : [];
}
