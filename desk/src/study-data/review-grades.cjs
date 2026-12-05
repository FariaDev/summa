// @ts-check
'use strict';

/* As respostas do Caderno contadas por período, para a tela de Estatísticas
   (rodada 3 de revisão, 2026-12-04): a tela deixa de contar só tempo e mostra
   como as revisões foram. Lê a mesma agenda (`review-schedule.json`) com a
   leitura tolerante dela; o dia de cada marcação é o dia civil do host, a mesma
   régua das estatísticas. */

const {readStore} = require('./review-schedule.cjs');

const RESULTS = /** @type {const} */ (['errei', 'dificil', 'bom', 'facil']);

/**
 * Quantas vezes cada resposta foi marcada entre dois dias civis (inclusive).
 * `courseId` vazio soma todas as matérias; item que saiu do caderno conta,
 * porque a revisão aconteceu. `all` ignora a janela.
 * @param {string} runtime
 * @param {{courseId?: string, from?: number, to?: number, all?: boolean}} [options]
 * @returns {{errei: number, dificil: number, bom: number, facil: number, total: number}}
 * @example gradeCounts(runtime, {courseId: '', from: 20400, to: 20406}) // {errei: 1, dificil: 0, bom: 2, facil: 0, total: 3}
 */
function gradeCounts(runtime, {courseId = '', from = 0, to = 0, all = false} = {}) {
  const store = readStore(runtime);
  const filter = String(courseId || '');
  const counts = {errei: 0, dificil: 0, bom: 0, facil: 0, total: 0};
  for (const [course, bucket] of Object.entries(store.courses || {})) {
    if (filter && course !== filter) continue;
    for (const item of bucket?.items || []) {
      for (const log of item.history || []) {
        if (!all && (log.day < from || log.day > to)) continue;
        const result = RESULTS.find((one) => one === log.result);
        if (!result) continue;
        counts[result] += 1;
        counts.total += 1;
      }
    }
  }
  return counts;
}

module.exports = {gradeCounts};
