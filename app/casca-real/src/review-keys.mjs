// @ts-check
/**
 * A nota que a tecla 1 a 4 escolhe: só com as notas à vista, fora de campo de
 * texto e de diálogo, e sem repetir com a tecla presa.
 * @param {KeyboardEvent} event @param {ParentNode|null} view
 * @returns {HTMLButtonElement|null}
 * @example gradeForKey(event, document.querySelector('#review-view'))?.click()
 */
export function gradeForKey(event,view){
 if(event.defaultPrevented||event.repeat||event.isComposing||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||!/^[1-4]$/.test(event.key))return null;
 const target=/** @type {Element|null} */ (event.target);
 if(target?.closest?.('input,textarea,select,[contenteditable],summa-composer,[role=menu]')||document.querySelector('dialog[open]'))return null;
 const button=/** @type {HTMLButtonElement|null} */ (view?.querySelector(`.review-grade[data-key~="${event.key}"]`)??null);
 return button?.getClientRects().length?button:null;
}
