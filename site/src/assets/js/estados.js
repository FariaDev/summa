// @ts-check
// O roteiro da demonstração, sem DOM: que trechos aparecem em cada momento.

/** @typedef {{mat: import('./curva.js').Materia, aba: string, fase: number, pensa: boolean, scan: boolean, leu: boolean, livres: number}} Momento */

/**
 * O que aparece na tela em cada momento da conversa. Fase -1: a conta está na folha, sem conferir;
 * 0: o tutor apontou o erro; 1: a pessoa respondeu; 2: ela corrigiu e conferiu de novo; 3: pediu a resposta.
 * @param {Momento} s
 * @returns {Record<string, boolean> & {corr: boolean}}
 * @example visivel({mat: 'calc', aba: 'lista', fase: 1, pensa: false, scan: false, leu: false, livres: 0}).corr // → true
 */
export function visivel({mat, aba, fase, pensa, scan, leu, livres}) {
  const falou = (/** @type {number} */ n) => fase === n && !pensa, pensando = (/** @type {number} */ n) => fase === n && pensa;
  return {
    [mat]: true, [aba]: true, folha: aba !== 'graf', scan,
    antes: fase < 0, certo: fase === 2 && !pensa,
    e1: fase < 0, e2: fase === 0, e3: fase === 1, e4: fase === 2, e5: fase === 3,
    p0: pensando(0), r0: fase >= 0 && !pensando(0), chips: falou(0) && !livres,
    f1: fase === 1 || fase === 2, p1: pensando(1), r1: fase === 2 || falou(1),
    f2: fase === 2, p2: pensando(2), r2: falou(2),
    f3: fase === 3, p3: pensando(3), r3: falou(3),
    corr: falou(1) || fase === 2, riscou: leu && !pensa, fim: !pensa && (fase > 1 || livres > 0),
  };
}

/**
 * Se todas as condições de um `data-se` valem. `!nome` nega.
 * @param {string} condicao @param {Record<string, boolean>} estado
 * @example vale('calc !scan', {calc: true, scan: false}) // → true
 */
export const vale = (condicao, estado) => condicao.split(' ').every((k) => (k[0] === '!' ? !estado[k.slice(1)] : Boolean(estado[k])));
