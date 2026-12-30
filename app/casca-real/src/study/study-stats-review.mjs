// @ts-check
/* As revisões do Caderno no período: o total, uma régua dividida pelas quatro
   respostas e a legenda com os números. As cores são as das notas do Caderno; o
   nome vai sempre junto, então a cor é reforço. */
import {t} from '../ui-text.mjs';

const RESULTS = [
  {tag: 'errei', key: 'review.result.missed'},
  {tag: 'dificil', key: 'review.result.hard'},
  {tag: 'bom', key: 'review.result.good'},
  {tag: 'facil', key: 'review.result.easy'},
];

/** @param {string} tag @param {string} [result] @param {string[]} [words] */
function node(tag, result = '', words = []) {
  const el = document.createElement(tag);
  if (result) el.dataset.result = result;
  el.append(...words);
  return el;
}

/**
 * Sem revisão no período, fica só a frase.
 * @param {Record<string, number> | null | undefined} review
 * @returns {HTMLElement}
 * @example reviewResults({errei: 1, dificil: 0, bom: 2, facil: 1, total: 4})
 */
export function reviewResults(review) {
  const count = (/** @type {string} */ tag) => Math.max(0, Math.trunc(Number(review?.[tag]) || 0));
  const total = count('total');
  const box = node('div');
  box.className = 'stats-review';
  box.append(node('p', '', [total ? t('stats.review.count', {count: total}) : t('stats.review.none')]));
  if (!total) return box;
  const bar = node('div'), legend = node('ul');
  bar.className = 'stats-review-bar';
  bar.setAttribute('aria-hidden', 'true');
  for (const {tag, key} of RESULTS) {
    if (count(tag)) {
      const part = node('span', tag);
      part.style.flex = String(count(tag));
      bar.append(part);
    }
    const item = node('li', tag, [t(key), ' ']);
    item.append(node('b', '', [String(count(tag))]));
    legend.append(item);
  }
  box.append(bar, legend);
  return box;
}
