// @ts-check
/* Foco dado por código: o contorno só acompanha quem veio pelo teclado. */

/** O clique do mouse traz `detail` de 1 para cima; Enter e espaço, 0.
 * @param {{detail?: number}} event @returns {boolean} */
export function fromKeyboard(event) { return !event.detail; }

/** @param {HTMLElement|null} el @param {boolean} ring @param {FocusOptions} [options] */
export function focusWithRing(el, ring, options = {}) {
  if (!el) return;
  if (!ring) el.blur(); // já com foco, `focus` não troca o contorno
  el.focus(/** @type {FocusOptions} */ ({...options, focusVisible: ring}));
}
