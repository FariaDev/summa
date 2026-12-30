// @ts-check
/* Duas regras pequenas da coluna do tutor, sem DOM. */

/* PDFs desligados em "Vai junto". Só nesta execução, como era o botão
   Referências: ao reabrir, o que está à vista volta a ir. */
/** @type {Set<string>} */
const goesOff = new Set();

/** @param {string} path @returns {boolean} @example refGoes('/a.pdf') // true */
export function refGoes(path) {return !goesOff.has(path);}
/** Liga ou desliga um PDF. @param {string} path @returns {void} @example flipRef('/a.pdf') */
export function flipRef(path) {if (!goesOff.delete(path)) goesOff.add(path);}
/** Todos voltam a ir. @returns {void} @example clearRefs() */
export function clearRefs() {goesOff.clear();}

/* 390 é o que a 1.5.3 gravava sozinha; 432, 384 e 360 são as larguras do redesenho
   (janela larga, estreita e lateral só de ícones). Nenhuma é escolha da pessoa. */
const DEFAULT_WIDTHS = [390, 432, 384, 360];
/**
 * A largura que a pessoa arrastou, ou `null` quando vale a do CSS.
 * @param {unknown} saved @returns {number | null}
 * @example chosenChatWidth(390) // null
 */
export function chosenChatWidth(saved) {
  const width = Number(saved);
  return width > 0 && !DEFAULT_WIDTHS.includes(width) ? width : null;
}

/**
 * Os PDFs à vista: o da segunda folha só conta com ela aberta. Em janela
 * estreita ela some, e o PDF dela não pode ir sem a pessoa ver.
 * @param {{path: string, page: number, failReason?: string}[]} panels @param {boolean} beside
 * @returns {{path: string, page: number}[]} @example visibleRefs(S.panels, false)
 */
export function visibleRefs(panels, beside) {
  return panels.filter((panel, i) => panel.path && !panel.failReason && (i === 0 || beside)).map(({path, page}) => ({path, page}));
}
