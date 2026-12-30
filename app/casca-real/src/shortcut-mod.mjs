// @ts-check
/**
 * ⌘ no Mac ou Ctrl fora dele, sem Alt. O AltGr do Windows pode chegar como
 * Ctrl+Alt: no teclado ABNT2, AltGr+Q escreve `/` e não é um atalho.
 * @param {{metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean}} event
 * @returns {boolean}
 * @example hasMod({ctrlKey: true, altKey: true}) // false
 */
export function hasMod(event) {
  return Boolean(event.metaKey || event.ctrlKey) && !event.altKey;
}
