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
 * Primeira e última página (0-based) que tocam a faixa `top`–`bottom`, por busca
 * binária: a rolagem pergunta isso a cada quadro.
 * @param {Array<{offsetTop: number, offsetHeight: number}>} pages @param {number} top @param {number} bottom
 * @returns {[number, number]} `[0, -1]` sem nenhuma
 * @example pagesInBand([{offsetTop: 0, offsetHeight: 100}, {offsetTop: 108, offsetHeight: 100}], 120, 300) // [1, 1]
 */
export function pagesInBand(pages, top, bottom) {
  let low = 0;
  let high = pages.length;
  while (low < high) {
    const half = (low + high) >> 1;
    if (pages[half].offsetTop + pages[half].offsetHeight < top) low = half + 1;
    else high = half;
  }
  let last = low - 1;
  while (last + 1 < pages.length && pages[last + 1].offsetTop <= bottom) last++;
  return last < low ? [0, -1] : [low, last];
}

/**
 * `offsetTop` de cada página a partir das alturas aplicadas e do vão entre
 * elas: a âncora de rolagem do preenchimento progressivo (#835) sai daqui,
 * sem reler o layout a cada lote medido.
 * @param {number[]} heights altura aplicada de cada página, em ordem
 * @param {number} gap vão entre páginas em px
 * @param {number} [head] espaço antes da primeira página (`pageLanding`)
 * @returns {number[]} offsetTop de cada página
 * @example pageOffsets([100, 50], 8) // [0, 108]
 */
export function pageOffsets(heights, gap, head = 0) {
  /** @type {number[]} */
  const offsets = [];
  let top = head;
  for (const height of heights) {
    offsets.push(top);
    top += height + gap;
  }
  return offsets;
}

/**
 * Onde parar para mostrar uma página: a pílula de controles cobre a faixa
 * `head` do alto da folha, então a página começa logo abaixo dela.
 * @param {number} offsetTop topo da página na folha
 * @param {number} head espaço reservado antes da primeira página
 * @returns {number} `scrollTop`
 * @example pageLanding(146, 46) // 100
 */
export function pageLanding(offsetTop, head) {
  return Math.max(0, offsetTop - head);
}

/**
 * A página que se está lendo. Quem acabou de parar numa página continua nela;
 * fora disso, vale a mais próxima do meio da tela. Só o meio não basta: com
 * páginas mais baixas que a janela ele cai na seguinte, e "próxima" e reabrir
 * o app pulavam uma.
 * @param {Array<{offsetTop: number, offsetHeight: number}>} pages
 * @param {number} page página corrente, 1-based
 * @param {{scrollTop: number, clientHeight: number}} box @param {number} head
 * @returns {number} 1-based
 * @example currentPageAt([{offsetTop: 46, offsetHeight: 100}], 1, {scrollTop: 0, clientHeight: 600}, 46) // 1
 */
export function currentPageAt(pages, page, box, head) {
  const at = pages[page - 1];
  if (at && Math.abs(pageLanding(at.offsetTop, head) - box.scrollTop) < 2) return page;
  return nearestPageIndex(pages, box.scrollTop + box.clientHeight / 2) + 1;
}

/**
 * A posição a guardar. Antes de o PDF aparecer a folha está vazia e parada no
 * zero: guardar isso apagaria a posição salva.
 * @param {{scrollLeft: number, scrollTop: number, querySelector: (selector: string) => unknown}|null} box
 * @returns {{scrollX: number, scrollY: number}|null} null = nada a guardar
 * @example scrollToRemember(null) // null
 */
export function scrollToRemember(box) {
  return box?.querySelector('.pdf-document') ? {scrollX: box.scrollLeft, scrollY: box.scrollTop} : null;
}

/**
 * `scrollTop` ao remontar as páginas: a posição guardada vale se ela é da
 * página corrente; senão (página pedida sem posição) vai ao começo da página.
 * @param {Array<{offsetTop: number, offsetHeight: number}>} pages
 * @param {number} page página corrente, 1-based
 * @param {{scrollTop: number, clientHeight: number}} box @param {number} head
 * @returns {number}
 * @example restoredScrollTop([{offsetTop: 46, offsetHeight: 100}], 1, {scrollTop: 0, clientHeight: 600}, 46) // 0
 */
export function restoredScrollTop(pages, page, box, head) {
  const at = pages[page - 1];
  if (!at) return box.scrollTop;
  const top = pageLanding(at.offsetTop, head);
  const inside = box.scrollTop >= top - 1 && box.scrollTop <= at.offsetTop + at.offsetHeight;
  if (inside || (box.scrollTop > 0 && currentPageAt(pages, page, box, head) === page)) return box.scrollTop;
  return top;
}

/**
 * Para onde a tecla rola a folha em foco; null quando a tecla não rola. As setas
 * para os lados trocam de página e não passam por aqui.
 * @param {string} key @param {boolean} shift
 * @param {{scrollTop: number, clientHeight: number, scrollHeight: number}} box
 * @returns {number|null}
 * @example pdfKeyScroll('End', false, {scrollTop: 0, clientHeight: 600, scrollHeight: 2000}) // 1400
 */
export function pdfKeyScroll(key, shift, box) {
  const screen = box.clientHeight * 0.9;
  const end = Math.max(0, box.scrollHeight - box.clientHeight);
  const step = /** @type {Record<string, number>} */ ({ArrowDown: 40, ArrowUp: -40, PageDown: screen, PageUp: -screen, ' ': shift ? -screen : screen, Home: -Infinity, End: Infinity})[key];
  return step === undefined ? null : Math.max(0, Math.min(end, box.scrollTop + step));
}

/**
 * `scrollTop` depois de mudar o zoom: só as páginas crescem, o espaço do alto não.
 * @param {number} scrollTop @param {number} ratio zoom novo sobre o antigo
 * @param {number} head espaço reservado antes da primeira página
 * @returns {number}
 * @example zoomedScrollTop(146, 2, 46) // 246
 */
export function zoomedScrollTop(scrollTop, ratio, head) {
  return scrollTop <= head ? scrollTop : (scrollTop - head) * ratio + head;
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
