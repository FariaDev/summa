// @ts-check
/* Normalização de fixture por caminho: troca raiz/base pela marca e converte
   para `/` os separadores do resto do caminho (cru `\` ou JSON `\\`), só
   dentro dos caminhos; texto fora deles fica intacto. `pathImpl` existe para
   o teste simular Windows (`path.win32`) em qualquer sistema. */
import path from 'node:path';

/**
 * @typedef {readonly [string, string]} Substituicao
 * @typedef {{resolve: (p: string) => string, sep: string}} ImplementacaoPath
 * @typedef {{pathImpl?: ImplementacaoPath, valorDeCaminho?: boolean}} Opcoes
 */

/** @param {string} valor @param {ImplementacaoPath} pathImpl @returns {string[]} */
function variantesDaRaiz(valor, pathImpl) {
  if (!valor) return [];
  const absoluto = pathImpl.resolve(valor);
  const comBarras = absoluto.split(pathImpl.sep).join('/');
  const variantes = [
    JSON.stringify(absoluto).slice(1, -1),
    JSON.stringify(comBarras).slice(1, -1),
    absoluto,
    comBarras,
  ];
  return [...new Set(variantes)].filter(Boolean).sort((a, b) => b.length - a.length);
}

/** @param {string} caractere @returns {boolean} */
function encerraComponente(caractere) {
  return caractere === '\\' || caractere === '/' || caractere === '"' || caractere < ' ' || '<>|?*:'.includes(caractere);
}

/** @param {string} texto @param {number} inicio @returns {{fim: number, sufixo: string}} */
function consumirSufixoDeCaminho(texto, inicio) {
  let i = inicio;
  let sufixo = '';
  while (i < texto.length) {
    let tamanhoSeparador = 0;
    if (texto[i] === '\\') tamanhoSeparador = texto[i + 1] === '\\' ? 2 : 1;
    else if (texto[i] === '/') tamanhoSeparador = 1;
    if (!tamanhoSeparador) break;
    i += tamanhoSeparador;
    let componente = '';
    while (i < texto.length && !encerraComponente(texto[i])) componente += texto[i++];
    sufixo += componente ? `/${componente}` : '/';
  }
  return {fim: i, sufixo};
}

/** @param {readonly Substituicao[]} substituicoes @param {ImplementacaoPath} pathImpl @returns {{variante: string, marca: string}[]} */
function listarVariantes(substituicoes, pathImpl) {
  const lista = [];
  for (const [valor, marca] of substituicoes) {
    for (const variante of variantesDaRaiz(valor, pathImpl)) lista.push({variante, marca});
  }
  return lista.sort((a, b) => b.variante.length - a.variante.length);
}

/** @param {string} texto @param {readonly Substituicao[]} substituicoes @param {ImplementacaoPath} pathImpl @returns {string} */
function trocarRaizes(texto, substituicoes, pathImpl) {
  const variantes = listarVariantes(substituicoes, pathImpl);
  let saida = '';
  let cursor = 0;
  while (cursor < texto.length) {
    let escolhida = null;
    let posicao = -1;
    for (const entrada of variantes) {
      const achada = texto.indexOf(entrada.variante, cursor);
      if (achada === -1) continue;
      if (posicao === -1 || achada < posicao) {
        escolhida = entrada;
        posicao = achada;
      }
    }
    if (!escolhida) return saida + texto.slice(cursor);
    saida += texto.slice(cursor, posicao) + escolhida.marca;
    const {fim, sufixo} = consumirSufixoDeCaminho(texto, posicao + escolhida.variante.length);
    saida += sufixo;
    cursor = fim;
  }
  return saida;
}

/** @param {string} texto @returns {string} */
function comoCaminhoPosix(texto) {
  const comBarras = texto.replaceAll('\\', '/');
  return /^[A-Za-z]:\//.test(comBarras) ? comBarras.slice(2) : comBarras;
}

/**
 * @param {string} texto
 * @param {readonly Substituicao[]} [substituicoes]
 * @param {Opcoes} [opcoes]
 * @returns {string}
 */
export function normalizarCaminhoDeFixture(texto, substituicoes = [], {pathImpl = path, valorDeCaminho = false} = {}) {
  if (typeof texto !== 'string') throw new TypeError(`normalizarCaminhoDeFixture recebeu ${typeof texto}; esperado string`);
  const comMarcas = trocarRaizes(texto, substituicoes, pathImpl);
  return valorDeCaminho ? comoCaminhoPosix(comMarcas) : comMarcas;
}
