// @ts-check
/* O carregamento longo em miniatura: as barras da marca, que partem do mesmo
   toco e sobem uma de cada vez. O desenho grande é o da primeira abertura (`setup/setup-scene.mjs`). */

import {FLOOR, TOPS, loadingScales} from './setup/setup-art.mjs';

const HEIGHTS = TOPS[2].map((top) => (FLOOR - top) / (FLOOR - TOPS[2][TOPS[2].length - 1]));

/** O toco de onde cada barra parte. */
const STUB = 0.12;

/** @param {string} [label] com nome, o gráfico é a barra de progresso da tela; sem ele, só desenho
 * @returns {HTMLElement} @example box.append(loadingChart(t('livros.montando'))) */
export function loadingChart(label = '') {
  const chart = document.createElement('div');
  chart.className = 'loading-chart';
  if (label) {
    for (const [key, value] of Object.entries({role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100'})) chart.setAttribute(key, value);
  } else chart.setAttribute('aria-hidden', 'true');
  for (const height of HEIGHTS) {
    const bar = document.createElement('i');
    bar.style.height = `${(height * 100).toFixed(1)}%`;
    bar.append(document.createElement('b'));
    chart.append(bar);
  }
  return chart;
}

/** @param {Element|null|undefined} chart @param {number} percent @example paintChart(chart, 42) */
export function paintChart(chart, percent) {
  if (!chart) return;
  const scales = loadingScales(HEIGHTS, STUB, percent);
  [...chart.children].forEach((bar, i) => { /** @type {HTMLElement} */ (bar.firstElementChild).style.transform = `scaleY(${scales[i].toFixed(3)})`; });
  if (!chart.hasAttribute('role')) return;
  if (percent >= 0) chart.setAttribute('aria-valuenow', String(Math.round(percent)));
  else chart.removeAttribute('aria-valuenow');
}
