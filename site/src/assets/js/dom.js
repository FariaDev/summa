// @ts-check
// Atalhos do DOM e os textos do idioma, que o build grava em #textos (chaves js.* dos strings).

/** @param {string} sel @param {ParentNode} [em] @returns {any} */
export const $ = (sel, em = document) => em.querySelector(sel);
/** @param {string} sel @param {ParentNode} [em] @returns {any[]} */
export const $$ = (sel, em = document) => [...em.querySelectorAll(sel)];

const textos = JSON.parse($('#textos')?.textContent || '{}');
const lingua = document.documentElement.lang;

/**
 * Um texto do idioma da página, com as lacunas preenchidas.
 * @param {string} chave sem o prefixo `js.` @param {Record<string, string|number>} [vars]
 * @example texto('inDays', {n: 6}) // → 'em 6 dias'
 */
export const texto = (chave, vars = {}) => String(textos[chave] ?? chave).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

/**
 * Um número como se escreve no idioma, com o sinal de menos de verdade.
 * @param {number} x @param {number} [casas]
 * @example numero(-1.25, 1) // → '−1,3' em português, '−1.3' em inglês
 */
export const numero = (x, casas = 1) => x.toLocaleString(lingua, {minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: false}).replace(/^-(?=[0.,]*$)/, '').replace('-', '−');

/** Dia e mês, por extenso. @param {number} dias a partir de hoje */
export const diaDaqui = (dias) => new Date(Date.now() + dias * 864e5).toLocaleDateString(lingua, {day: 'numeric', month: 'long'});

/** Se a pessoa pediu menos movimento no sistema. */
export const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Leva um valor de 0 a 1 e chama `quadro` a cada passo. Devolve a função que interrompe.
 * @param {number} ms @param {(k: number) => void} quadro
 * @example const para = anima(300, (k) => { el.style.opacity = String(k); });
 */
export function anima(ms, quadro) {
  if (calmo()) { quadro(1); return () => {}; }
  let id = 0, inicio = 0;
  const passo = (/** @type {number} */ agora) => {
    inicio ||= agora;
    const p = Math.min(1, (agora - inicio) / ms);
    if (p < 1) id = requestAnimationFrame(passo);
    quadro(1 - (1 - p) ** 3);
  };
  id = requestAnimationFrame(passo);
  return () => cancelAnimationFrame(id);
}

/**
 * Quem usa o teclado não perde o lugar quando o botão apertado some.
 * @param {Event} e o clique (detail 0 = teclado) @param {HTMLElement} destino
 */
export function levaFoco(e, destino) {
  if (/** @type {UIEvent} */ (e).detail === 0) destino.focus({preventScroll: true});
}
