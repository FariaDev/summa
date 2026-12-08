// @ts-check
import {applyStaticText} from './ui-text.mjs';

/* As peças do popover do seletor de modelo para uma superfície que não tem a
   marcação do composer (#548). O chat mantém o HTML no `index.html`; o tutor do
   livro monta aqui, com os mesmos nomes de classe que o CSS e a view já usam.
   Os ids ganham o prefixo da instância, para os dois seletores conviverem na
   mesma janela sem `aria-controls` ou `aria-activedescendant` apontando para o
   lugar errado. */

/**
 * Monta o popover inteiro dentro de `host` e devolve os nós que a view usa.
 * `variant` põe `data-variant` no popover (o CSS do rodapé do livro); `effort`
 * inclui a faixa de esforço, que o tutor do livro usa e a view não pinta.
 * `mountModelPickerParts(host, {idPrefix: 'livros-', variant: 'footer'})`
 * @param {HTMLElement} host
 * @param {{idPrefix?: string, variant?: string, effort?: boolean}} [options]
 * @returns {{pop: HTMLElement, search: HTMLInputElement, list: HTMLElement, empty: HTMLElement, picker: HTMLElement, effortField: HTMLElement | null, effortStrip: HTMLElement | null}}
 */
export function mountModelPickerParts(host, {idPrefix = '', variant = '', effort = true} = {}) {
  const pop = document.createElement('div');
  pop.id = `${idPrefix}model-pop`;
  pop.className = 'chat-pop model-pop';
  if (variant) pop.dataset.variant = variant;
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('data-i18n-attr', 'aria-label=composer.modelPopAria');
  pop.hidden = true;

  const settings = document.createElement('div');
  settings.className = 'pi-settings';
  const modelField = document.createElement('div');
  modelField.className = 'model-field';
  const picker = document.createElement('div');
  picker.className = 'model-picker';
  picker.dataset.disabled = '1';

  const search = document.createElement('input');
  search.id = `${idPrefix}model-search`;
  search.type = 'text';
  search.className = 'model-search';
  search.setAttribute('role', 'combobox');
  search.setAttribute('data-i18n-attr', 'aria-label=composer.model');
  search.setAttribute('aria-expanded', 'true');
  search.setAttribute('aria-autocomplete', 'list');
  search.autocomplete = 'off';
  search.spellcheck = false;
  search.readOnly = true;
  search.setAttribute('aria-disabled', 'true');

  const empty = document.createElement('p');
  empty.id = `${idPrefix}model-empty`;
  empty.className = 'model-empty';
  empty.setAttribute('role', 'status');
  empty.hidden = true;

  const list = document.createElement('div');
  list.id = `${idPrefix}model-list`;
  list.className = 'model-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('data-i18n-attr', 'aria-label=composer.model');
  search.setAttribute('aria-controls', list.id);

  picker.append(search, empty, list);
  modelField.append(picker);
  settings.append(modelField);

  /** @type {HTMLElement | null} */
  let effortField = null;
  /** @type {HTMLElement | null} */
  let effortStrip = null;
  if (effort) {
    effortField = document.createElement('div');
    effortField.className = 'effort-field';
    const label = document.createElement('span');
    label.id = `${idPrefix}effort-label`;
    label.className = 'effort-label';
    label.setAttribute('data-i18n', 'composer.effort');
    effortStrip = document.createElement('div');
    effortStrip.id = `${idPrefix}effort-strip`;
    effortStrip.className = 'effort-strip';
    effortStrip.setAttribute('role', 'radiogroup');
    effortStrip.setAttribute('aria-labelledby', label.id);
    effortStrip.setAttribute('aria-disabled', 'true');
    effortField.append(label, effortStrip);
    settings.append(effortField);
  }

  pop.append(settings);
  /* O `applyStaticText` também alcança o próprio popover quando ele está num
     fragmento: os `data-i18n`/`data-i18n-attr` valem já na montagem e de novo
     na troca de idioma, como no texto do `index.html` (#548). */
  const holder = document.createDocumentFragment();
  holder.append(pop);
  applyStaticText(holder);
  host.append(pop);
  return {pop, search, list, empty, picker, effortField, effortStrip};
}
