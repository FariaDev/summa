// @ts-check
/* A linha editável da referência do cartão (#582): rótulo "Referência", o
   gatilho do popover de material mostrando o nome, a página e o ×. Sem a frase
   repetida; sem referência, o gatilho diz "Escolher material". A edição de um
   cartão de livro não mostra esta linha: a referência do exercício é fixa. */

import {icon} from '../icons.mjs';
import {S} from './state.mjs';
import {createMaterialPicker} from './material-picker-ui.mjs';
import {livrosDaEstante} from './livros-estante.mjs';
import {livroAberto} from './livros/aberto.mjs';
import {t,text as uiText} from './ui-text.mjs';
import {coreRef} from './review-entry.mjs';
import {bookHint, materialEntries} from './review-ref-picker.mjs';
import reviewCore from './generated/review.core.js';

function baseName(path) {
  return String(path || '').split(/[/\\]/).pop() || '';
}

/**
 * Põe a referência editável no diálogo. `locked` é a edição de um cartão de
 * livro: o seletor não aparece e a referência fica só no texto do núcleo.
 * @param {HTMLDialogElement & {_ref?: Record<string, any>, _dirty?: Set<string>}} dialog
 * @param {{onChange?: () => void, locked?: boolean}} [options]
 * @returns {void}
 * @example paintReviewRef(dialogOf(), {onChange: () => {}});
 */
export function paintReviewRef(dialog, {onChange = () => {}, locked = false} = {}) {
  const form = dialog.querySelector('#review-form');
  const found = form?.querySelector('#review-ref');
  if (!form || !found) return;
  const hint = /** @type {HTMLElement} */ (found);
  if (locked) {
    hint.hidden = false;
    hint.classList.add('is-fixed');
    return;
  }
  hint.hidden = true;
  hint.classList.remove('is-fixed');
  const line = document.createElement('div');
  line.className = 'review-ref-line';
  const label = document.createElement('span');
  label.className = 'review-ref-label';
  label.textContent = t('review.ref.label');
  const select = document.createElement('select');
  select.id = 'review-ref-select';
  select.hidden = true;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'review-ref-trigger';
  trigger.className = 'review-ref-trigger';
  const pageLabel = document.createElement('label');
  pageLabel.className = 'review-ref-page';
  pageLabel.textContent = 'p. ';
  const page = document.createElement('input');
  page.type = 'number';
  page.min = '1';
  page.id = 'review-ref-page';
  page.setAttribute('aria-label', t('review.ref.pageAria'));
  pageLabel.append(page);
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.id = 'review-ref-clear';
  clear.className = 'icon-btn review-ref-clear';
  clear.innerHTML = icon('close');
  clear.setAttribute('aria-label', t('review.ref.clear'));
  line.append(label, select, trigger, pageLabel, clear);
  hint.after(line);

  function entries() {
    return materialEntries(S.library || [], livrosDaEstante(), dialog._ref || null);
  }

  function fillSelect() {
    const current = String(dialog._ref?.path || '');
    select.replaceChildren(...entries().map((entry) => new Option(entry.name, entry.path)));
    /* Repor as opções escolhe a primeira sozinho; sem referência, nenhuma
       pode ficar marcada no popover (#582). */
    select.value = current;
    if (!current) select.selectedIndex = -1;
  }

  function paint() {
    const ref = dialog._ref || {};
    const name = String(ref.name || baseName(ref.path));
    trigger.textContent = ref.path ? name : t('review.ref.chooseMaterial');
    page.value = String(Number(ref.page) || 1);
    page.disabled = !ref.path;
    pageLabel.hidden = !ref.path;
    clear.hidden = !ref.path;
    if (ref.path) select.value = String(ref.path);
    else select.selectedIndex = -1;
    hint.textContent = uiText(reviewCore.refHint(coreRef(ref)));
  }

  const picker = createMaterialPicker({
    select,
    trigger,
    container: line,
    library: () => {
      fillSelect();
      return entries();
    },
    texts: () => ({aria: t('review.ref.pickerAria')}),
    onPick: (path) => {
      const entry = entries().find((one) => one.path === path);
      const hintFacts = bookHint(path, livroAberto(), livrosDaEstante());
      dialog._ref = {
        name: entry?.name || '',
        page: hintFacts?.page || 1,
        path,
        ...(hintFacts?.exercise ? {exercise: hintFacts.exercise} : {}),
      };
      dialog._dirty?.add('ref');
      onChange();
      paint();
      picker?.refresh();
    },
  });
  page.addEventListener('input', () => {
    const value = Math.max(1, Math.trunc(Number(page.value) || 1));
    dialog._ref = {...(dialog._ref || {}), page: value};
    dialog._dirty?.add('ref');
    onChange();
    hint.textContent = uiText(reviewCore.refHint(coreRef(dialog._ref)));
  });
  clear.addEventListener('click', () => {
    dialog._ref = {name: '', page: 1, path: ''};
    dialog._dirty?.add('ref');
    onChange();
    paint();
    trigger.focus();
  });
  fillSelect();
  paint();
}
