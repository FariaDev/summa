// @ts-check
import {groupModels, modelKey} from './model-picker.mjs';

/* O `<select>` de modelo que o chat lateral e o tutor do livro compartilham
   (#144, #521): os mesmos grupos por provedor do seletor do tutor, sem as
   listas de Favoritos e Recentes (um `<select>` nativo não as comporta). A
   marca do grátis é opcional porque o chat lateral nasceu sem ela; o painel do
   livro a pede. O desenho é uma função só, para os dois não divergirem. */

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
 * O `provider/id` do descritor vira a chave `["provider","id"]` do `<option>`.
 * `chosenModelKey('opencode/gpt-5.5')` → `'["opencode","gpt-5.5"]'`
 * @param {unknown} model
 * @returns {string}
 */
export function chosenModelKey(model) {
  const raw = String(model || ''), at = raw.indexOf('/');
  return at > 0 ? modelKey(raw.slice(0, at), raw.slice(at + 1)) : '';
}

/**
 * Os níveis de esforço (variantes) do modelo escolhido, como o catálogo do
 * OpenCode os publica. Sem modelo ou sem variante, a faixa não aparece.
 * `effortLevelsFor([{provider: 'opencode', id: 'gpt-5.5', variants: ['low', 'high']}], 'opencode/gpt-5.5')` → `['low', 'high']`
 * @param {Array<import('./model-picker.mjs').CatalogModel>} catalog
 * @param {string} model
 * @returns {string[]}
 */
export function effortLevelsFor(catalog, model) {
  const at = String(model || '').indexOf('/');
  if (at <= 0) return [];
  const provider = model.slice(0, at), id = model.slice(at + 1);
  const found = (Array.isArray(catalog) ? catalog : []).find((item) => item.provider === provider && item.id === id);
  return Array.isArray(found?.variants) ? [...found.variants] : [];
}
