// @ts-check
/* Referência editável do diálogo do Caderno (#582). O texto `#review-ref`
   mostra o que vai ser gravado; este módulo põe ao lado o botão que abre o
   popover de material (o mesmo do leitor, #74/#559), a página e o remover. Sem
   referência confiável, o campo fica vazio e "Escolher" abre a lista. */

import {icon} from '../icons.mjs';
import {S} from './state.mjs';
import {createMaterialPicker} from './material-picker-ui.mjs';
import {livrosDaEstante} from './livros-estante.mjs';
import {livroAberto} from './livros/aberto.mjs';
import {t,text as uiText} from './ui-text.mjs';
import reviewCore from './generated/review.core.js';

function baseName(path) {
  return String(path || '').split(/[/\\]/).pop() || '';
}

/** @param {string} path @returns {{page: number, exercise: string} | null} */
function bookHint(path) {
  const open = livroAberto();
  if (open && path === `livro:${open.id}`) {
    return {page: open.exercicio?.pagina || open.pagina || 1, exercise: open.exercicio?.id || ''};
  }
  const book = livrosDaEstante().find((one) => `livro:${one.id}` === path);
  return book ? {page: 1, exercise: ''} : null;
}

/**
 * @param {HTMLDialogElement & {_ref?: Record<string, any>, _dirty?: Set<string>}} dialog
 * @param {{onChange?: () => void}} [options]
 * @returns {void}
 * @example paintReviewRef(document.querySelector('#review-dialog'), {onChange: () => {}});
 */
export function paintReviewRef(dialog, {onChange = () => {}} = {}) {
  const form = dialog.querySelector('#review-form');
  const found = form?.querySelector('#review-ref');
  if (!form || !found) return;
  const hint = /** @type {HTMLElement} */ (found);
  const row = document.createElement('div');
  row.className = 'review-ref-edit';
  const select = document.createElement('select');
  select.id = 'review-ref-select';
  select.hidden = true;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'review-ref-change';
  trigger.className = 'review-ref-change';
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
  row.append(select, trigger, pageLabel, clear);
  hint.after(row);

  /** @returns {Array<{name: string, path: string}>} */
  function entries() {
    const byPath = new Map();
    /** @type {Array<{name?: string, path?: string}>} */
    const library = Array.isArray(S.library) ? S.library : [];
    for (const item of library) {
      const path = String(item.path || '');
      if (path) byPath.set(path, {name: String(item.name || baseName(path)).replace(/\.pdf$/i, ''), path});
    }
    for (const book of livrosDaEstante()) {
      const path = `livro:${book.id}`;
      if (!byPath.has(path)) byPath.set(path, {name: String(book.titulo || ''), path});
    }
    const current = dialog._ref || {};
    if (current.path && !byPath.has(String(current.path))) {
      byPath.set(String(current.path), {name: String(current.name || baseName(current.path)).replace(/\.pdf$/i, ''), path: String(current.path)});
    }
    return [...byPath.values()];
  }

  function fillSelect() {
    const list = entries();
    select.replaceChildren(...list.map((entry) => new Option(entry.name, entry.path)));
  }

  function paintHint() {
    hint.textContent = uiText(reviewCore.refHint(dialog._ref || {}));
  }

  function paint() {
    const ref = dialog._ref || {};
    trigger.textContent = ref.path ? t('review.ref.change') : t('review.ref.choose');
    page.value = String(Number(ref.page) || 1);
    page.disabled = !ref.path;
    pageLabel.hidden = !ref.path;
    clear.hidden = !ref.path;
    select.value = String(ref.path || '');
    paintHint();
  }

  const picker = createMaterialPicker({
    select,
    trigger,
    container: row,
    library: () => {
      fillSelect();
      return entries();
    },
    texts: () => ({aria: t('review.ref.pickerAria')}),
    onPick: (path) => {
      const entry = entries().find((one) => one.path === path);
      const hintFacts = bookHint(path);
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
  trigger.addEventListener('click', () => {
    fillSelect();
    picker?.open();
  });
  page.addEventListener('input', () => {
    const value = Math.max(1, Math.trunc(Number(page.value) || 1));
    dialog._ref = {...(dialog._ref || {}), page: value};
    dialog._dirty?.add('ref');
    onChange();
    paintHint();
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
