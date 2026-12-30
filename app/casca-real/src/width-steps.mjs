// @ts-check
/* Degraus de largura sem `@container`. No WebKit, uma caixa com `container-type`
   que muda de tamanho refaz o estilo de tudo o que tem dentro, a cada pixel; o
   leitor, a folha, a caixa de mensagem e a barra do tutor mudam juntos quando o
   divisor anda. Aqui a caixa ganha `data-upto="380 520"` (os limites em que ela
   cabe), escrito só quando a largura cruza um deles. O observador roda antes da
   pintura, então nenhum quadro sai com o degrau errado. */

/**
 * Os limites em que a largura cabe, como em `max-width`.
 * @param {number} width @param {number[]} steps
 * @returns {string}
 * @example stepsFor(300, [520, 380, 240]) // '520 380'
 */
export function stepsFor(width, steps) {
  return steps.filter((step) => width <= step).join(' ');
}

/** @type {WeakMap<Element, number[]>} */
const watched = new WeakMap();
/** @type {ResizeObserver | null} */
let observer = null;

/**
 * Mantém `data-upto` da caixa em dia com a largura de conteúdo dela.
 * @param {Element | null | undefined} box @param {number[]} steps
 * @returns {() => void} solta a caixa, para quem sai da janela
 */
export function watchWidthSteps(box, steps) {
  if (!box || typeof ResizeObserver !== 'function') return () => {};
  observer ??= new ResizeObserver((entries) => {
    for (const {target, contentRect} of entries) {
      if (!(contentRect.width > 0)) continue; // escondida: vale o degrau de antes
      const upto = stepsFor(contentRect.width, watched.get(target) ?? []);
      if (/** @type {HTMLElement} */ (target).dataset.upto !== upto) /** @type {HTMLElement} */ (target).dataset.upto = upto;
    }
  });
  watched.set(box, steps);
  observer.observe(box);
  return () => observer?.unobserve(box);
}
