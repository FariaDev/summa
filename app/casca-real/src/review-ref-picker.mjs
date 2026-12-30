// @ts-check
/* Escolhas puras do seletor de referência do cartão (#582): que entradas o
   popover mostra e que página/exercício cada livro sugere. O DOM fica em
   `review-ref-picker-dom.mjs`; aqui não há janela. */

function baseName(path) {
  return String(path || '').split(/[/\\]/).pop() || '';
}

/**
 * A página e o exercício que o livro aberto sugere quando ele é escolhido.
 * @param {string} path @param {{id: string, pagina: number, exercicio: {id: string, pagina: number} | null} | null} open
 * @param {Array<{id: string, titulo: string}>} books
 * @returns {{page: number, exercise: string} | null}
 * @example bookHint('livro:abc', {id: 'abc', pagina: 4, exercicio: null}, [])
 */
export function bookHint(path, open, books) {
  if (open && path === `livro:${open.id}`) {
    return {page: open.exercicio?.pagina || open.pagina || 1, exercise: open.exercicio?.id || ''};
  }
  const book = (Array.isArray(books) ? books : []).find((one) => `livro:${one.id}` === path);
  return book ? {page: 1, exercise: ''} : null;
}

/**
 * As linhas do popover: a biblioteca da matéria e os livros do Livros, sem
 * repetir caminho. O `.pdf` sai do nome exibido, como no Caderno.
 * @param {Array<{name?: string, path?: string}>} library
 * @param {Array<{id: string, titulo: string}>} books
 * @param {{name?: string, path?: string} | null} current
 * @returns {Array<{name: string, path: string}>}
 * @example materialEntries([{name: 'Limites.pdf', path: '/p/Limites.pdf'}], [], null)
 */
export function materialEntries(library, books, current) {
  const byPath = new Map();
  for (const item of Array.isArray(library) ? library : []) {
    const path = String(item?.path || '');
    if (path) byPath.set(path, {name: String(item.name || baseName(path)).replace(/\.pdf$/i, ''), path});
  }
  for (const book of Array.isArray(books) ? books : []) {
    const path = `livro:${book.id}`;
    if (!byPath.has(path)) byPath.set(path, {name: String(book.titulo || ''), path});
  }
  const path = String(current?.path || '');
  if (path && !byPath.has(path)) byPath.set(path, {name: String(current?.name || baseName(path)).replace(/\.pdf$/i, ''), path});
  return [...byPath.values()];
}
