// @ts-check
/* O Caderno na tela de Estatísticas (rodada 3 de revisão, 2026-12-04: "a tela
   é meio genérica"). Além do tempo, o período mostra como as revisões foram:
   uma frase com o total, uma régua fina dividida pelas quatro respostas e a
   legenda com os números alinhados. As cores são as dos botões do Caderno
   (Errei, Difícil, Bom, Fácil); o número e o nome vão sempre junto, então a cor
   é reforço e não a única pista. Os dados vêm no mesmo resumo do host
   (`summary.review`, de `study-data/review-grades.cjs`).

   Na mesma rodada, o resto da tela perdeu cartão e ganhou tipografia (estilo
   em `study-stats.mjs`): o cronômetro virou uma linha sem caixa, as barras
   ficaram finas sobre uma linha de base, com o dia mais cheio em tinta forte,
   e os números (frase, barras, tabela) saem em STIX com algarismos alinhados. */
import {t} from '../ui-text.mjs';

const RESULTS = [
  {tag: 'errei', key: 'review.result.missed'},
  {tag: 'dificil', key: 'review.result.hard'},
  {tag: 'bom', key: 'review.result.good'},
  {tag: 'facil', key: 'review.result.easy'},
];

/* As partes de cada bloco, sem `querySelector` (o teste de unidade usa um DOM mínimo). */
/** @type {WeakMap<HTMLElement, {count: HTMLElement, bar: HTMLElement, legend: HTMLElement}>} */
const PARTS = new WeakMap();

const STYLE_ID = 'study-stats-review-style';
const CSS = `
.study-stats-review{display:flex;flex:none;flex-direction:column;gap:10px}
.study-stats-review-count{margin:0;font:500 var(--fs-xl)/1.25 var(--serif);font-variant-numeric:lining-nums tabular-nums}
.study-stats-review-count.empty{font:400 var(--fs-sm)/1.4 var(--font-sans);color:var(--muted)}
.study-stats-review-bar{display:flex;gap:2px;height:6px}
.study-stats-review-bar span{min-width:2px;border-radius:var(--r-sm);background:var(--grade)}
.study-stats-review [data-result="errei"]{--grade:var(--danger)}
.study-stats-review [data-result="dificil"]{--grade:var(--warn)}
.study-stats-review [data-result="bom"]{--grade:var(--success)}
.study-stats-review [data-result="facil"]{--grade:var(--info,var(--accent-text))}
.study-stats-review-legend{display:flex;flex-wrap:wrap;gap:4px 20px;margin:0;padding:0;list-style:none;font-size:var(--fs-sm);color:var(--muted)}
.study-stats-review-legend li{display:inline-flex;align-items:baseline;gap:6px}
.study-stats-review-legend li::before{content:"";align-self:center;width:8px;height:8px;border-radius:var(--r-sm);background:var(--grade)}
.study-stats-review-legend b{font:500 var(--fs-md)/1 var(--serif);font-variant-numeric:lining-nums tabular-nums;color:var(--fg)}
.study-stats-review-bar[hidden],.study-stats-review-legend[hidden]{display:none}
`;

/** @param {string} tag @param {Record<string, string>} [attrs] */
function node(tag, attrs = {}) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  return el;
}

/**
 * Cria o bloco vazio do Caderno; `paintReview` preenche a cada resumo.
 * @returns {HTMLElement}
 * @example scroll.append(mountReview());
 */
export function mountReview() {
  if (!document.getElementById(STYLE_ID)) {
    const style = node('style', {id: STYLE_ID});
    style.textContent = CSS;
    document.head.append(style);
  }
  const section = node('section', {class: 'study-stats-review', id: 'study-stats-review', 'aria-labelledby': 'study-stats-review-count'});
  const count = node('p', {class: 'study-stats-review-count', id: 'study-stats-review-count'});
  const bar = node('div', {class: 'study-stats-review-bar', 'aria-hidden': 'true'});
  const legend = node('ul', {class: 'study-stats-review-legend'});
  section.append(count, bar, legend);
  PARTS.set(section, {count, bar, legend});
  return section;
}

/**
 * Pinta o total, a régua e a legenda. Sem revisão no período, fica só a frase.
 * @param {HTMLElement} section
 * @param {{errei?: number, dificil?: number, bom?: number, facil?: number, total?: number} | null | undefined} review
 * @returns {void}
 * @example paintReview(panel.review, {errei: 1, dificil: 0, bom: 2, facil: 1, total: 4});
 */
export function paintReview(section, review) {
  const total = Math.max(0, Math.trunc(Number(review?.total) || 0));
  const parts = PARTS.get(section);
  if (!parts) return;
  const {count, bar, legend} = parts;
  count.textContent = total ? t('stats.review.count', {count: total}) : t('stats.review.none');
  count.className = `study-stats-review-count${total ? '' : ' empty'}`;
  bar.hidden = !total;
  legend.hidden = !total;
  if (!total) { bar.replaceChildren(); legend.replaceChildren(); return; }
  const value = (/** @type {string} */ tag) => Math.max(0, Math.trunc(Number(/** @type {Record<string, unknown>} */ (review || {})[tag]) || 0));
  bar.replaceChildren(...RESULTS.filter((one) => value(one.tag) > 0).map((one) => {
    const part = node('span', {'data-result': one.tag});
    part.style.flex = String(value(one.tag));
    return part;
  }));
  legend.replaceChildren(...RESULTS.map((one) => {
    const item = node('li', {'data-result': one.tag});
    const number = document.createElement('b');
    number.textContent = String(value(one.tag));
    item.append(number, t(one.key));
    return item;
  }));
}
