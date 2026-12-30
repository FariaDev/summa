// @ts-check
/* A página que se abre: um espaço entre duas linhas do PDF, para a resposta do
   tutor caber ali (`tutor/inline-answer.mjs`). O desenho da página é um canvas
   só, então a parte de baixo vira uma cópia que desce, e o texto selecionável
   dela desce junto. As medidas da página não mudam para mais ninguém: o corte é
   guardado como fração da altura e sobrevive a zoom e a redesenho. */

/**
 * @typedef {{page: number, at: number, rotation: number, gap: number, node: HTMLElement, markEls: HTMLElement[], focus: Element|null, watch: ResizeObserver}} Fold
 *   `at` em fração da página; `gap` em px.
 */

/* Quanto procurar, abaixo do trecho, uma faixa sem tinta para cortar. */
const SEARCH_PX = 36;

/**
 * A linha em branco mais perto de `from`: cortar ali não parte letra, fração nem
 * figura da coluna ao lado. Sem nenhuma, fica em `from`.
 * @param {Uint8ClampedArray} rgba faixa de pixels a partir de `from` @param {number} width
 * @returns {number} linhas abaixo do começo da faixa
 * @example blankRow(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 1) // 1
 */
export function blankRow(rgba, width) {
  const height = Math.floor(rgba.length / 4 / width);
  const blank = (/** @type {number} */ row) => {
    const start = row * width * 4;
    for (let i = start + 4; i < start + width * 4; i += 4) {
      if (Math.abs(rgba[i] - rgba[start]) + Math.abs(rgba[i + 1] - rgba[start + 1]) + Math.abs(rgba[i + 2] - rgba[start + 2]) > 48) return false;
    }
    return rgba[start] + rgba[start + 1] + rgba[start + 2] > 600;
  };
  for (let row = 0; row < height; row++) {
    if (!blank(row)) continue;
    let end = row;
    while (end + 1 < height && blank(end + 1)) end++;
    return Math.min(row + 6, Math.floor((row + end) / 2));
  }
  return 0;
}

/**
 * O deslocamento "para baixo na tela" nas coordenadas da camada de texto, que o
 * PDF.js gira inteira.
 * @param {number} rotation @param {string} gap @returns {string}
 * @example foldShift(90, '40px') // '40px 0'
 */
export function foldShift(rotation, gap) {
  if (rotation === 90) return `${gap} 0`;
  if (rotation === 180) return `0 calc(-1 * ${gap})`;
  if (rotation === 270) return `calc(-1 * ${gap}) 0`;
  return `0 ${gap}`;
}

/**
 * As linhas do trecho: um retângulo por linha, juntando os pedaços do PDF.js.
 * @param {{left: number, top: number, right: number, bottom: number}[]} rects
 * @returns {{left: number, top: number, right: number, bottom: number}[]}
 * @example lineRects([{left: 0, top: 0, right: 5, bottom: 10}, {left: 6, top: 1, right: 9, bottom: 9}]).length // 1
 */
export function lineRects(rects) {
  /** @type {{left: number, top: number, right: number, bottom: number}[]} */
  const lines = [];
  for (const rect of rects) {
    if (rect.right - rect.left < 1 || rect.bottom - rect.top < 1) continue;
    const middle = (rect.top + rect.bottom) / 2;
    const line = lines.find((item) => middle > item.top && middle < item.bottom && rect.left - item.right < 60 && item.left - rect.right < 60);
    if (!line) {
      lines.push({left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom});
      continue;
    }
    line.left = Math.min(line.left, rect.left);
    line.top = Math.min(line.top, rect.top);
    line.right = Math.max(line.right, rect.right);
    line.bottom = Math.max(line.bottom, rect.bottom);
  }
  return lines;
}

/** Desfaz a cópia de baixo; a página volta a um desenho só. @param {any} el @returns {void} */
function joinPage(el) {
  const tail = el.querySelector(':scope > .page-tail');
  if (tail) {
    tail.width = 0;
    tail.height = 0;
    tail.remove();
  }
  const canvas = el.querySelector(':scope > canvas');
  if (canvas) canvas.style.clipPath = '';
  for (const span of el.querySelectorAll('.textLayer .below')) span.classList.remove('below');
}

/** @param {any} el @param {number} height @param {number} cut em px @param {number} rotation */
function splitPage(el, height, cut, rotation) {
  const canvas = el.querySelector(':scope > canvas');
  const layer = el.querySelector(':scope > .textLayer');
  if (canvas?.height) {
    const from = Math.round((cut / height) * canvas.height);
    const tail = document.createElement('canvas');
    tail.className = 'page-tail';
    tail.width = canvas.width;
    tail.height = Math.max(1, canvas.height - from);
    tail.getContext('2d')?.drawImage(canvas, 0, -from);
    tail.style.width = '100%';
    tail.style.height = `${height - cut}px`;
    canvas.style.clipPath = `inset(0 0 ${height - cut}px 0)`;
    canvas.after(tail);
  }
  if (!layer) return;
  layer.style.setProperty('--fold-shift', foldShift(rotation, 'var(--fold-gap)'));
  const top = el.getBoundingClientRect().top;
  /* Mede tudo antes de mexer: cada classe nova pediria um layout. */
  const below = [...layer.querySelectorAll('span:not(.markedContent)')].filter((span) => {
    const rect = span.getBoundingClientRect();
    return (rect.top + rect.bottom) / 2 - top > cut;
  });
  for (const span of below) span.classList.add('below');
}

/** @param {any} panel @returns {{el: any, height: number, cut: number}|null} */
function place(panel) {
  const fold = /** @type {Fold|null} */ (panel.fold);
  const el = fold && panel.pageEls?.[fold.page - 1];
  const height = el?._viewport?.height;
  if (!fold || !height) return null;
  const ratio = window.devicePixelRatio || 1;
  return {el, height, cut: Math.round(fold.at * height * ratio) / ratio};
}

/** O espaço acompanha a faixa, que cresce com a resposta. @param {any} panel @returns {void} */
function sizeFold(panel) {
  const at = place(panel);
  if (!at) return;
  const gap = panel.fold.gap;
  at.el.style.setProperty('--fold-gap', `${gap}px`);
  at.el.style.height = `${at.height + gap}px`;
  panel._pageH[panel.fold.page - 1] = at.height + gap;
}

/**
 * Põe de volta o que o leitor acabou de redesenhar. Barato sem página aberta.
 * @param {any} panel leitor @param {any} [only] a página que mudou
 * @returns {void}
 * @example refold(panel, el) // depois de o canvas entrar na página
 */
export function refold(panel, only) {
  if (!panel.fold) return;
  const at = place(panel);
  if (!at || (only && only !== at.el)) return;
  const {el, height, cut} = at, {fold} = panel;
  if (fold.rotation !== panel.rotation) {
    unfold(panel);
    return;
  }
  joinPage(el);
  el.classList.add('folded');
  el.style.setProperty('--fold-cut', `${cut}px`);
  splitPage(el, height, cut, Number(el.querySelector(':scope > .textLayer')?.dataset.mainRotation) || 0);
  if (fold.node.parentElement !== el) {
    const focused = fold.node.contains(document.activeElement) ? /** @type {HTMLElement} */ (document.activeElement) : fold.focus;
    el.append(...fold.markEls, fold.node);
    focused?.focus({preventScroll: true});
  }
  sizeFold(panel);
}

/**
 * Antes de o leitor soltar as páginas: a altura volta à do PDF, e o foco que
 * estava na faixa é lembrado (sair do DOM o derruba).
 * @param {any} panel @returns {void} @example beforeRelayout(panel)
 */
export function beforeRelayout(panel) {
  const at = panel.fold && place(panel);
  if (!at) return;
  panel.fold.focus = panel.fold.node.contains(document.activeElement) ? document.activeElement : null;
  joinPage(at.el);
  panel._pageH[panel.fold.page - 1] = at.height;
}

/** Só a cópia sai: a página fora da vista perde o desenho e continua aberta. @param {any} el @returns {void} */
export function releaseFold(el) {
  if (el.classList.contains('folded')) joinPage(el);
}

/**
 * Tira do lugar o desenho antigo sem tocar na faixa aberta.
 * @param {HTMLElement} el @param {HTMLCanvasElement} canvas @returns {void}
 * @example installCanvas(el, canvas)
 */
export function installCanvas(el, canvas) {
  for (const child of [...el.children]) if (!child.matches('.page-fold,.fold-mark')) child.remove();
  el.prepend(canvas);
}

/**
 * Abre a página logo abaixo do trecho selecionado.
 * @param {any} panel leitor @param {number} page 1-based @param {Range} range @param {HTMLElement} node a faixa
 * @returns {boolean} false sem página desenhada
 * @example foldAt(panel, 2, selection.getRangeAt(0), node)
 */
export function foldAt(panel, page, range, node) {
  unfold(panel);
  const el = panel.pageEls?.[page - 1];
  const canvas = el?.querySelector(':scope > canvas');
  const height = el?._viewport?.height;
  if (!canvas || !height) return false;
  const box = el.getBoundingClientRect();
  const lines = lineRects([...range.getClientRects()]);
  const last = lines.length ? Math.max(...lines.map((line) => line.bottom)) : range.getBoundingClientRect().bottom;
  const scale = canvas.height / height;
  const from = Math.max(0, Math.min(canvas.height - 1, Math.round((last - box.top) * scale)));
  const rows = Math.min(Math.round(SEARCH_PX * scale), canvas.height - from);
  const strip = canvas.getContext('2d')?.getImageData(0, from, canvas.width, rows).data;
  const cut = from + (strip ? blankRow(strip, canvas.width) : 0);
  const markEls = lines.map((line) => {
    const item = document.createElement('i');
    item.className = 'fold-mark';
    item.style.cssText = `left:${((line.left - box.left) / box.width) * 100}%;width:${((line.right - line.left) / box.width) * 100}%`;
    item.style.setProperty('--y', String((line.top - box.top) / height));
    item.style.setProperty('--h', String((line.bottom - line.top) / height));
    return item;
  });
  node.classList.add('page-fold');
  panel.fold = {page, at: cut / canvas.height, rotation: panel.rotation, gap: 0, node, markEls, focus: null};
  panel.fold.watch = new ResizeObserver(() => {
    if (!panel.fold || !node.isConnected) return;
    const gap = node.offsetHeight;
    if (!gap || gap === panel.fold.gap) return;
    panel.fold.gap = gap;
    sizeFold(panel);
  });
  refold(panel);
  panel.fold.gap = node.offsetHeight;
  sizeFold(panel);
  panel.fold.watch.observe(node);
  return true;
}

/** Fecha a página. @param {any} panel @returns {void} @example unfold(panel) */
export function unfold(panel) {
  const fold = panel?.fold;
  if (!fold) return;
  const at = place(panel);
  panel.fold = null;
  fold.watch.disconnect();
  fold.node.remove();
  for (const mark of fold.markEls) mark.remove();
  fold.node.dispatchEvent(new CustomEvent('unfold'));
  if (!at) return;
  joinPage(at.el);
  at.el.classList.remove('folded');
  at.el.style.height = `${at.height}px`;
  panel._pageH[fold.page - 1] = at.height;
}

/**
 * Um retângulo da tela de volta à página fechada: quem está abaixo do corte sobe.
 * @param {any} panel @param {number} page @param {DOMRect} rect @returns {DOMRect}
 * @example unfoldedRect(panel, 2, range.getBoundingClientRect())
 */
export function unfoldedRect(panel, page, rect) {
  const at = panel.fold?.page === page && place(panel);
  if (!at) return rect;
  const below = rect.top - at.el.getBoundingClientRect().top >= at.cut + panel.fold.gap - 1;
  return below ? new DOMRect(rect.x, rect.y - panel.fold.gap, rect.width, rect.height) : rect;
}
