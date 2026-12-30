// @ts-check
/* Recorte do `desk/src/error-detail.mjs` da 1.5.3 usado no envio do cartão
   (`tutor-prompt-host.cjs:144`): `causeText` esconde caminho pessoal e
   `causeArg` achatam texto comum para caber como argumento de outra mensagem
   marcada; causa já marcada (começa em U+E000) volta intacta. */

/* Um caminho absoluto (POSIX, `~`, Windows ou UNC) até o último separador;
   caminho relativo (`desk/package.json`) não começa assim e fica como está. */
const CAMINHO_ABSOLUTO_ERRO = /(?<![\w.~-])(?:[A-Za-z]:\\|\\\\|~?\/)(?:[^\s'"`:\\/]+[\\/])+/g;

/** @param {unknown} erro @returns {string} */
export function causaTexto(erro) {
  const bruto = erro instanceof Error ? erro.message : String(erro ?? '');
  return bruto.replace(CAMINHO_ABSOLUTO_ERRO, '…/');
}

/** @param {unknown} erro @returns {string} */
export function causaArg(erro) {
  const texto = causaTexto(erro);
  if (texto.startsWith('\uE000')) return texto;
  return texto.replace(/[\uE000\uE002]/g, '').replace(/\uE001/g, ' ');
}
