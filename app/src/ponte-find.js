// @ts-check
/* Ponte da fatia com a regra do Bend `core/find.bend`: o contador do
   "Buscar neste PDF…" ("1 de 3") e o alvo do botão "próximo" saem do
   `find.core.js` gerado, importado pelo renderer, como em BEND.md.
   A extração do texto e o destaque continuam no pdf-find.mjs copiado
   (findFacts/findOccurrence/pageHitsList já embrulham o núcleo com os
   tipos do artefato); aqui só se traduz a decisão do núcleo para o texto
   do contador e para o índice 1-based da ocorrência seguinte. */

import findCore from './generated/find.core.js';
import {findOccurrence, pageHitsList} from './pdf/pdf-find.mjs';
import {toNat} from './bend-nat.mjs';

/** @typedef {{page: number, count: number}} PaginaComOcorrencias */

/**
 * Texto do contador da busca a partir do núcleo (`FindCount` do Bend):
 * sem ocorrências, some; com a página atual fora das que têm ocorrência,
 * mostra só o total; com a ativa nela, "índice de total".
 * @param {PaginaComOcorrencias[]} paginas páginas com ocorrências, em ordem
 * @param {number} paginaAtual página física corrente (1-based)
 * @param {number} ativa ocorrência ativa (1-based; 0 = nenhuma)
 * @returns {string} "" | "3" | "1 de 3"
 * @example textoContadorFind([{page: 13, count: 1}, {page: 360, count: 1}, {page: 710, count: 1}], 13, 1) // '1 de 3'
 */
export function textoContadorFind(paginas, paginaAtual, ativa) {
  const contagem = findCore.activeCount(pageHitsList(paginas), toNat(paginaAtual), toNat(ativa));
  if (contagem.$ === 'Hidden') return '';
  if (contagem.$ === 'All') return `${Number(contagem.total)}`;
  return `${Number(contagem.index)} de ${Number(contagem.total)}`;
}

/**
 * Ocorrência alvo (1-based) de um passo da busca, pelo `findTarget` do
 * núcleo: termo novo entra pela primeira; o mesmo termo anda uma no ciclo.
 * @param {{ciclar: boolean, paraFrente: boolean, paginas: PaginaComOcorrencias[], paginaAtual: number, ativa: number}} entrada
 * @returns {number} ocorrência 1-based (0 sem páginas)
 * @example proximoAlvoFind({ciclar: true, paraFrente: true, paginas: [{page: 13, count: 1}, {page: 710, count: 1}], paginaAtual: 13, ativa: 1}) // 2
 */
export function proximoAlvoFind({ciclar, paraFrente, paginas, paginaAtual, ativa}) {
  if (!paginas.length) return 0;
  const alvo = findCore.findTarget(
    !!ciclar,
    !!paraFrente,
    pageHitsList(paginas),
    toNat(paginaAtual),
    toNat(ativa),
  );
  return Number(alvo);
}

/**
 * Página e posição (0-based na página) da ocorrência `ativa`.
 * @param {PaginaComOcorrencias[]} paginas
 * @param {number} ativa ocorrência 1-based
 * @returns {{page: number, nth: number} | null}
 * @example ocorrenciaFind([{page: 13, count: 2}, {page: 710, count: 1}], 3) // {page: 710, nth: 0}
 */
export function ocorrenciaFind(paginas, ativa) {
  return findOccurrence(paginas, ativa);
}
