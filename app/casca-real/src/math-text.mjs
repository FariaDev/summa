// @ts-check
import {ensureMath, hydrateMathIn, markup} from './markdown.mjs';

/** Troca o texto cru dos nós por texto com as fórmulas desenhadas. Serve para enunciado,
 * tentativa e correção, que chegam do tutor com `$...$`. Nó sem fórmula fica como está.
 * @param {Iterable<Element>} nodes @example paintMathText(view.querySelectorAll('.review-question')) */
export function paintMathText(nodes) {
 for (const node of nodes) {
  const source = node.textContent || '';
  if (!/\$|\\[([]/.test(source)) continue;
  node.innerHTML = markup(source, false);
  const only = node.children.length === 1 && node.firstElementChild?.tagName === 'P' ? node.firstElementChild : null;
  if (only) node.replaceChildren(...only.childNodes);
  void ensureMath().then(() => hydrateMathIn(node));
 }
}
