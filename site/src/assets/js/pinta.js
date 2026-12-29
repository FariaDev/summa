// @ts-check
// O HTML já traz todos os textos da demonstração; o script só escolhe quais aparecem.
import {$$} from './dom.js';
import {vale} from './estados.js';

/**
 * Mostra e esconde cada trecho com `data-se` conforme o estado.
 * @param {ParentNode} raiz @param {Record<string, boolean>} estado
 */
export function pinta(raiz, estado) {
  for (const el of $$('[data-se]', raiz)) {
    const some = !vale(el.dataset.se, estado);
    // Pelo atributo, que o SVG também entende (o visto da folha); `.hidden` só existe no HTML.
    if (el.hasAttribute('hidden') !== some) el.toggleAttribute('hidden', some);
  }
}
