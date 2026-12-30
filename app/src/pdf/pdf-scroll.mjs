// @ts-check
/* Página sob o centro do leitor (#desempenho): as páginas são empilhadas em
   ordem, então a mais próxima do centro sai de uma busca binária. Antes, cada
   evento de rolagem varria TODAS as páginas (600 leituras de `offsetTop` num
   PDF de 600 páginas); agora são ~10. A escolha é a mesma da varredura antiga,
   inclusive no empate (fica a página de cima: só troca com distância menor). */

/**
 * Índice (0-based) da página cujo centro está mais perto de `center`.
 * @param {Array<{offsetTop: number, offsetHeight: number}>} pages
 * @param {number} center
 * @returns {number} `0` sem páginas
 * @example nearestPageIndex([{offsetTop: 0, offsetHeight: 100}], 40) // 0
 */
export function nearestPageIndex(pages, center) {
  if (!pages.length) return 0;
  const middle = (index) => pages[index].offsetTop + pages[index].offsetHeight / 2;
  let low = 0;
  let high = pages.length - 1;
  while (low < high) {
    const half = (low + high) >> 1;
    if (middle(half) < center) low = half + 1;
    else high = half;
  }
  if (low > 0) {
    const before = middle(low - 1);
    const current = middle(low);
    if (Math.abs(center - before) <= Math.abs(center - current)) return low - 1;
  }
  return low;
}

/**
 * `offsetTop` de cada página a partir das alturas aplicadas e do vão entre
 * elas: a âncora de rolagem do preenchimento progressivo (#835) sai daqui,
 * sem reler o layout a cada lote medido.
 * @param {number[]} heights altura aplicada de cada página, em ordem
 * @param {number} gap vão entre páginas em px
 * @returns {number[]} offsetTop de cada página
 * @example pageOffsets([100, 50], 8) // [0, 108]
 */
export function pageOffsets(heights, gap) {
  /** @type {number[]} */
  const offsets = [];
  let top = 0;
  for (const height of heights) {
    offsets.push(top);
    top += height + gap;
  }
  return offsets;
}

/**
 * Âncora de rolagem: a página sob o topo do palco e quanto do `scrollTop`
 * está dentro dela. Correção de altura acima da âncora desloca o topo junto;
 * abaixo, não muda nada — é o que mantém a leitura parada durante o
 * preenchimento (#835).
 * @param {number[]} offsets offsetTop por página (`pageOffsets`)
 * @param {number} scrollTop topo corrente do palco
 * @returns {{index: number, delta: number}} página 0-based e deslocamento nela
 * @example scrollAnchorAt([0, 108], 130) // {index: 1, delta: 22}
 */
export function scrollAnchorAt(offsets, scrollTop) {
  let low = 0;
  let high = offsets.length - 1;
  while (low < high) {
    const half = (low + high + 1) >> 1;
    if (offsets[half] <= scrollTop) low = half;
    else high = half - 1;
  }
  const index = offsets.length ? low : 0;
  return {index, delta: scrollTop - (offsets[index] ?? 0)};
}

/**
 * `scrollTop` que repõe a âncora depois que as alturas mudaram.
 * @param {number[]} offsets novos offsetTop por página (`pageOffsets`)
 * @param {{index: number, delta: number}} anchor âncora anterior (`scrollAnchorAt`)
 * @returns {number}
 * @example anchoredScrollTop([0, 208], {index: 1, delta: 22}) // 230
 */
export function anchoredScrollTop(offsets, anchor) {
  return (offsets[anchor.index] ?? 0) + anchor.delta;
}
