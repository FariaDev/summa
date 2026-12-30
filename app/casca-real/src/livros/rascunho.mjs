// @ts-check
/* O que o aluno escreveu num livro e ainda não mandou: sair da aba desmonta o
   leitor, e o texto volta daqui. */
const chaveDe = (/** @type {string} */ livro) => `mesa.livros.rascunho.${livro}`;

/** @param {string} livro @returns {Record<string, string>} */
function ler(livro) {
  try {
    const lido = JSON.parse(localStorage.getItem(chaveDe(livro)) || '{}');
    return lido && typeof lido === 'object' && !Array.isArray(lido) ? lido : {};
  } catch { return {}; }
}

/**
 * @param {string} livro @param {string} campo `tutor` ou `exercicio:<id>` @returns {string}
 * @example lerRascunho(livro, 'tutor') // '' sem rascunho
 */
export function lerRascunho(livro, campo) {
  const texto = ler(livro)[campo];
  return typeof texto === 'string' ? texto : '';
}

/**
 * @param {string} livro @param {string} campo @param {string} texto vazio apaga o rascunho
 * @returns {void}
 * @example guardarRascunho(livro, 'tutor', 'Por que o termo do meio some?')
 */
export function guardarRascunho(livro, campo, texto) {
  const tudo = ler(livro);
  if ((tudo[campo] || '') === texto) return;
  if (texto) tudo[campo] = texto;
  else delete tudo[campo];
  try {
    if (Object.keys(tudo).length) localStorage.setItem(chaveDe(livro), JSON.stringify(tudo));
    else localStorage.removeItem(chaveDe(livro));
  } catch { /* sem espaço: o texto continua na tela */ }
}
