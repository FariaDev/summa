// @ts-check
/* Fatos do turno que o cartão de revisão usa (#582): a fala e as referências
   que foram junto na mensagem do aluno, a citação da resposta e a última
   resposta. Tudo entra por parâmetro (raiz do DOM e biblioteca) para o teste
   rodar sem o estado vivo da janela. Histórico sem `_refs` não tem referência:
   o leitor de agora nunca entra no lugar. */

function baseName(path) {
  return String(path || '').split(/[/\\]/).pop() || '';
}

/** O nome que o Caderno mostra: o da biblioteca quando o caminho está nela.
 * @param {unknown} path @param {Array<{name?: string, path?: string}>} library
 * @returns {string}
 * @example nameOfPath('/p/Limites.pdf', [{name: 'Limites.pdf', path: '/p/Limites.pdf'}]) // 'Limites'
 */
export function nameOfPath(path, library) {
  const entry = (Array.isArray(library) ? library : []).find((item) => String(item.path || '') === String(path || ''));
  return String(entry?.name || baseName(/** @type {string} */ (path)) || '').replace(/\.pdf$/i, '');
}

/** @param {any[] | null} list @param {Array<{name?: string, path?: string}>} library
 * @returns {Array<{name: string, page: number, path: string}>} */
function namedRefs(list, library) {
  return (Array.isArray(list) ? list : [])
    .filter((ref) => ref && typeof ref.path === 'string' && ref.path)
    .map((ref) => ({...ref, name: nameOfPath(ref.path, library)}));
}

/**
 * A fala e as referências da mensagem do aluno que a resposta estava
 * respondendo (a última `.message.user` antes da resposta clicada). Sem
 * resposta na mão, a última do histórico é a pertinente.
 * @param {{querySelectorAll: (selector: string) => ArrayLike<Element>} | null} root
 * @param {Node | null} node a resposta do tutor
 * @returns {{text: string, refs: Array<{path: string, page: number}> | null}}
 * @example const {text, refs} = turnSource(document.querySelector('#messages'), answerNode);
 */
export function turnSource(root, node) {
  if (!root) return {text: '', refs: null};
  const users = Array.from(root.querySelectorAll('.message.user'));
  if (!users.length) return {text: '', refs: null};
  const before = node ? users.filter((message) => message.compareDocumentPosition(node) & 4) : users;
  /* O `innerText` é vazio fora da vista (`content-visibility`): a fonte é o
     `_raw` da mensagem (a mesma de `openReviewFromMessage`), com o mesmo
     tratamento; cai para `innerText` só sem `_raw` (#118). */
  const target = /** @type {any} */ ((before.length ? before : users).at(-1));
  const raw = target?._raw;
  const text = typeof raw === 'string' && raw.trim() ? raw : String(target?.querySelector('.body')?.innerText || '');
  /* Só `_refs` (o snapshot do envio) vale. Sem ele, a mensagem veio do
     histórico e a referência fica vazia; nunca se pega o leitor de agora. */
  const refs = Array.isArray(target?._refs) ? target._refs : null;
  return {text, refs};
}

/** As referências do turno com nome de biblioteca. Sem `_refs`, lista vazia.
 * @param {{refs: any[] | null}} source
 * @param {Array<{name?: string, path?: string}>} library
 * @returns {Array<{name: string, page: number, path: string}>}
 * @example turnRefsOf(turnSource(root, node), library)
 */
export function turnRefsOf(source, library) {
  return namedRefs(source.refs, library);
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
 * @param {{querySelectorAll: (selector: string) => ArrayLike<Element>} | null} root
 * @returns {Element | null}
 * @example lastAssistant(document.querySelector('#messages'))
 */
export function lastAssistant(root) {
  const answers = root ? Array.from(root.querySelectorAll('.message.assistant')) : [];
  return answers.at(-1) || null;
}
