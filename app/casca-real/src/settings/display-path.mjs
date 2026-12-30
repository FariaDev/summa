// @ts-check
/* Um caminho como a pessoa lê: a pasta dela vira `~` e, sem espaço, o corte é no
   meio, para o último nome continuar à vista. Só a exibição; o caminho guardado
   e a dica ficam inteiros. No Windows o host não manda a pasta, e nada encurta. */

let home = '';

/** @param {unknown} folder a pasta do usuário, vinda do host */
export function setHomeFolder(folder) { home = typeof folder === 'string' ? folder.replace(/\/+$/, '') : ''; }

/** @param {string} path @param {string} [base] @returns {string} @example displayPath('/Users/ana/Cálculo', '/Users/ana') // '~/Cálculo' */
export function displayPath(path, base = home) {
  if (!base) return path;
  return path === base ? '~' : path.startsWith(`${base}/`) ? `~${path.slice(base.length)}` : path;
}

/** Divide antes do último nome: o começo encolhe, o fim fica.
 * @param {string} shown @returns {[string, string]} @example splitPath('~/Faculdade/Cálculo I') // ['~/Faculdade', '/Cálculo I'] */
export function splitPath(shown) {
  const at = Math.max(shown.lastIndexOf('/', shown.length - 2), shown.lastIndexOf('\\', shown.length - 2));
  return at > 0 ? [shown.slice(0, at), shown.slice(at)] : ['', shown];
}

/** @param {HTMLElement} note @param {string} path @param {string} [empty] o texto quando não há caminho */
export function paintPath(note, path, empty = '') {
  note.classList.toggle('set-path', !!path);
  note.title = path;
  if (!path) { note.textContent = empty; return; }
  note.replaceChildren(...splitPath(displayPath(path)).filter(Boolean).map((part) => {
    const span = document.createElement('span');
    span.textContent = part;
    return span;
  }));
}
