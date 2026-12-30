// @ts-check
/* Clicar fora fecha qualquer diálogo, como o Esc: passa pelo mesmo `cancel`, então
   quem se recusa a fechar no Esc também se recusa aqui. Com texto digitado, o clique
   fora não fecha: seria perder o que a pessoa escreveu. O pedido do tutor também
   fica: fechá-lo já é uma resposta. */

/** Os campos em que se digitou desde que o diálogo abriu. @type {WeakMap<Element, Set<Element>>} */
const typed = new WeakMap();

/** Um campo que já saiu da tela (edição cancelada) não prende o diálogo. @param {Element} dialog */
const hasText = (dialog) => [...typed.get(dialog) ?? []].some((field) => field.getClientRects().length > 0);

/** @param {Element} target @returns {boolean} busca não conta como texto a perder */
const holdsText = (target) => target.matches('textarea,[contenteditable=true],.cm-content,input:not([type=search],[type=checkbox],[type=radio],[type=range],[type=file])');

/** @param {HTMLDialogElement} dialog @param {{clientX: number, clientY: number}} point */
function outside(dialog, {clientX, clientY}) {
  const box = dialog.getBoundingClientRect();
  return clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom;
}

/** @param {Event} event @returns {HTMLDialogElement|null} o diálogo cujo véu recebeu o clique */
function veilOf(event) {
  const dialog = /** @type {HTMLDialogElement} */ (event.target);
  return dialog instanceof HTMLElement && dialog.tagName === 'DIALOG' && dialog.open && dialog.id !== 'pi-dialog' && outside(dialog, /** @type {MouseEvent} */ (event)) ? dialog : null;
}

/**
 * Liga o clique fora para todos os diálogos, inclusive os que nascem depois.
 * @param {Document} [doc]
 * @returns {void}
 * @example initDialogOutside();
 */
export function initDialogOutside(doc = document) {
  /** Onde o botão desceu: arrastar uma seleção para fora não é clicar fora. @type {HTMLDialogElement|null} */
  let pressed = null;
  doc.addEventListener('input', (event) => {
    const target = event.target instanceof Element ? event.target : null, dialog = target?.closest('dialog');
    if (!dialog || !target || !holdsText(target)) return;
    if (!typed.has(dialog)) typed.set(dialog, new Set());
    typed.get(dialog)?.add(target);
  }, true);
  doc.addEventListener('close', (event) => { if (event.target instanceof Element) typed.delete(event.target); }, true);
  /* Com um menu aberto dentro do diálogo, o clique fora fecha só o menu. */
  doc.addEventListener('pointerdown', (event) => {
    const dialog = event.button === 0 ? veilOf(event) : null;
    pressed = dialog?.querySelector('.row-menu') ? null : dialog;
  }, true);
  doc.addEventListener('click', (event) => {
    const dialog = veilOf(event), same = dialog === pressed;
    pressed = null;
    if (!dialog || !same || hasText(dialog)) return;
    if (dialog.dispatchEvent(new Event('cancel', {cancelable: true}))) dialog.close();
  });
}
