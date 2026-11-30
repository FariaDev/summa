// @ts-check
'use strict';

/* "Perguntar aqui" do Quadro (#227), no host: valida o chip que o renderer
   mandou junto com a mensagem e monta o bloco que segue ao tutor com o id da
   peça e as linhas que o aluno viu em "Vai com a mensagem". */

const MAX_LINES = 12;
const oneLine = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max && !/[\r\n]/.test(value);

/**
 * Chip válido ou `null` sem chip; formato fora do esperado é erro.
 * @param {unknown} raw
 * @returns {{pecaId: string, passo: number, linhas: [string, string][]}|null}
 * @example validPieceAsk({pecaId: 'act-1', rotulo: 'Roteiro', linhas: [['Linha', '2: x']], passo: 3, ramo: false})
 */
function validPieceAsk(raw) {
  if (raw === undefined || raw === null) return null;
  const ask = /** @type {any} */ (raw);
  const shape = typeof ask === 'object' && oneLine(ask.pecaId, 68) && Number.isSafeInteger(ask.passo) && ask.passo > 0
    && Array.isArray(ask.linhas) && ask.linhas.length > 0 && ask.linhas.length <= MAX_LINES
    && ask.linhas.every((row) => Array.isArray(row) && row.length === 2 && oneLine(row[0], 40) && oneLine(row[1], 600));
  if (!shape) throw new Error(`Pergunta da peça inválida: ${JSON.stringify(raw).slice(0, 200)}; esperado {pecaId, passo, linhas: [[nome, valor]]}.`);
  return {pecaId: ask.pecaId, passo: ask.passo, linhas: ask.linhas.map(([name, value]) => [name, value])};
}

/**
 * Bloco apenso à mensagem: cabeçalho com a peça e o passo, uma linha por fato.
 * @param {{pecaId: string, passo: number, linhas: [string, string][]}|null} ask
 * @returns {string} vazio sem chip
 * @example pieceAskBlock({pecaId: 'act-1', passo: 3, linhas: [['Linha', '2: x']]}) // '\n\n[Peça na Mesa: act-1 · passo 3]\nLinha: 2: x'
 */
function pieceAskBlock(ask) {
  if (!ask) return '';
  return `\n\n[Peça na Mesa: ${ask.pecaId} · passo ${ask.passo}]\n${ask.linhas.map(([name, value]) => `${name}: ${value}`).join('\n')}`;
}

module.exports = {validPieceAsk, pieceAskBlock};
