// @ts-check
/* Peças das linhas das Configurações: o erro embaixo da linha e a chave que
   volta ao valor antigo quando não deu para guardar. */
import {t, text} from '../ui-text.mjs';

/**
 * Mostra (ou tira) o erro logo abaixo de uma linha.
 * @param {Element|null|undefined} row @param {unknown} [error]
 * @returns {void}
 * @example rowError(document.querySelector('#cfg-xournal-wrap'), new Error('Sem permissão'));
 */
export function rowError(row, error) {
  if (!row) return;
  const next = row.nextElementSibling;
  const box = next?.matches('.set-error[data-row]') ? /** @type {HTMLElement} */ (next) : null;
  if (!error) { box?.remove(); return; }
  const message = t('settings.error.under', {error: text(String(/** @type {Error} */ (error)?.message || error))});
  if (box) { box.textContent = message; return; }
  const note = document.createElement('p');
  note.className = 'set-error';
  note.dataset.row = '';
  note.setAttribute('role', 'alert');
  note.textContent = message;
  row.after(note);
}

/**
 * Liga uma chave (`checkbox` ou botão `aria-pressed`) que vale na hora.
 * @param {HTMLElement|null} control
 * @param {(on: boolean) => Promise<unknown>} save
 * @returns {void}
 * @example wireSwitch(document.querySelector('#cfg-web-search'), (on) => window.desk.webSearchPreference(on));
 */
export function wireSwitch(control, save) {
  if (!control) return;
  const check = control instanceof HTMLInputElement;
  control.addEventListener(check ? 'change' : 'click', async () => {
    const on = check ? control.checked : control.getAttribute('aria-pressed') !== 'true';
    if (!check) paintSwitch(control, on);
    const row = check ? control.closest('.set-row') : control.parentElement;
    rowError(row);
    try { await save(on); } catch (error) {
      paintSwitch(control, !on);
      rowError(row, error);
    }
  });
}

/** @param {HTMLElement|null} control @param {boolean} on @returns {void} @example paintSwitch(node, true) */
export function paintSwitch(control, on) {
  if (control instanceof HTMLInputElement) control.checked = on;
  else control?.setAttribute('aria-pressed', String(on));
}
