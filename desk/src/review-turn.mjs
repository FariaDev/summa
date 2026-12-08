// @ts-check
/* Fatos do turno que o cartão de revisão usa (#582): a fala e as referências
   que foram junto na mensagem do aluno, a citação da resposta e o PDF citado.
   O diálogo e o host de revisão não leem o leitor no clique: leem o turno. */

import {S,refs} from './state.mjs';

function baseName(path) {
  return String(path || '').split(/[/\\]/).pop() || '';
}

/** O nome que o Caderno mostra: o da biblioteca quando o caminho está nela. */
export function nameOfPath(path) {
  const library = /** @type {Array<{name?: string, path?: string}>} */ (S.library || []);
  const entry = library.find((item) => String(item.path || '') === String(path || ''));
  return String(entry?.name || baseName(path) || '').replace(/\.pdf$/i, '');
}

/** @param {any[]} list @returns {Array<{name: string, page: number, path: string}>} */
function namedRefs(list) {
  return (Array.isArray(list) ? list : [])
    .filter((ref) => ref && typeof ref.path === 'string' && ref.path)
    .map((ref) => ({...ref, name: nameOfPath(ref.path)}));
}

/**
 * A fala e as referências da mensagem do aluno que a resposta estava
 * respondendo (a última `.message.user` antes da resposta clicada). Sem
 * resposta na mão, a última do histórico é a pertinente.
 * @param {Element | null} node a resposta do tutor
 * @returns {{text: string, refs: Array<{path: string, page: number}> | null}}
 * @example const {text, refs} = turnSource(answerNode);
 */
export function turnSource(node) {
  const root = document.querySelector('#messages');
  if (!root) return {text: '', refs: []};
  const users = [...root.querySelectorAll('.message.user')];
  if (!users.length) return {text: '', refs: []};
  const before = node ? users.filter((message) => message.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) : users;
  /* O `innerText` é vazio fora da vista (`content-visibility`): a fonte é o
     `_raw` da mensagem (a mesma de `openReviewFromMessage`), com o mesmo
     tratamento; cai para `innerText` só sem `_raw` (#118). */
  const target = /** @type {any} */ ((before.length ? before : users).at(-1));
  const raw = target?._raw;
  const text = typeof raw === 'string' && raw.trim() ? raw : String(target?.querySelector('.body')?.innerText || '');
  /* `_refs` existe em toda mensagem enviada nesta abertura (mesmo vazio). Sem
     ele, a mensagem veio do histórico: aí o leitor aberto é o único contexto que
     sobrou e vale como último recurso; nunca por cima do turno ao vivo (#582). */
  const stored = Array.isArray(target?._refs)
    ? target._refs
    : (Array.isArray(target?._files) && target._files.length
      ? target._files.filter((file) => file?.path).map((file) => ({path: file.path, page: 1}))
      : null);
  return {text, refs: stored};
}

/**
 * As referências do turno com nome de biblioteca; no histórico, sem `_refs`,
 * usa o leitor aberto como último recurso.
 * @param {{refs: Array<{path: string, page: number}> | null}} source
 * @returns {Array<{name: string, page: number, path: string}>}
 * @example turnRefsOf(turnSource(node))
 */
export function turnRefsOf(source) {
  return namedRefs(source.refs === null ? refs() : source.refs);
}

/**
 * O PDF que a própria resposta citou ("Limites.pdf, p. 7" já virou botão).
 * @param {Element | null} node
 * @returns {{name: string, page: number, path: string} | null}
 * @example citedRefFrom(answerNode)
 */
export function citedRefFrom(node) {
  const button = node?.querySelector?.('button.pdf-ref');
  const path = button?.dataset?.path;
  if (!path) return null;
  return {name: button.dataset.name || baseName(path), page: Math.max(1, Number(button.dataset.page) || 1), path};
}

/** A última resposta pintada na coluna (a proposta do tutor chega durante ela).
 * @returns {Element | null}
 * @example lastAssistant()?.querySelector('button.pdf-ref')
 */
export function lastAssistant() {
  return [...(document.querySelector('#messages')?.querySelectorAll('.message.assistant') || [])].at(-1) || null;
}
