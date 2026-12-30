// @ts-check
/* O gráfico das Estatísticas: uma coluna por dia (semana ou mês, em período
   longo), com o tempo de cada matéria empilhado na cor dela, sobre três linhas
   de altura. O valor de cada coluna aparece ao passar o mouse; para o leitor de
   tela, a descrição traz o total e o pico, e a tabela embaixo traz as somas. */
import statsCore from '../generated/studystats.core.js';
import {t, text, formatDate} from '../ui-text.mjs';
import {bucketSeries, chartTotalSeconds} from './study-stats-range.mjs';
import {wholeNat} from '../bend-nat.mjs';

/** @typedef {import('./study-stats-range.mjs').ChartBucket} ChartBucket */
/** @typedef {{order: string[], name: (id: string) => string, paint: (node: HTMLElement, id: string) => void}} ChartCourses matérias na ordem da tabela, com nome e cor */

/* Alturas da linha do meio, em segundos; o topo é o dobro. */
const STEPS = [5, 10, 15, 30, 60, 120, 180, 240, 300, 600, 1200, 3000, 6000].map((minutes) => minutes * 60);

/**
 * A altura da linha do meio: a menor em que o maior valor cabe até o topo.
 * @param {number} max segundos da maior coluna
 * @returns {number}
 * @example axisStep(5400) // 3600: linhas em 1 h e 2 h
 */
export function axisStep(max) {
  return STEPS.find((step) => max <= step * 2) ?? Math.ceil(max / 7200) * 3600;
}

/**
 * @param {import('./study-stats-range.mjs').SeriesDay[]} series
 * @param {ChartCourses} courses
 * @returns {HTMLElement|null}
 * @example statsChart(summary.series, {order: ['calc'], name, paint})
 */
export function statsChart(series, courses) {
  const {mode, buckets} = bucketSeries(series);
  const total = chartTotalSeconds(buckets);
  /* O título já diz que não houve estudo: um gráfico vazio repetiria. */
  if (!(total > 0)) return null;
  const max = Math.max(...buckets.map((bucket) => bucket.seconds));
  const step = axisStep(max), top = step * 2;
  const args = {days: series.length, weeks: buckets.length, months: buckets.length, total: spoken(total), peak: spoken(max)};
  const chart = node('div', {class: 'stats-chart', role: 'img', 'aria-label': t(mode === 'week' ? 'stats.chart.ariaWeekPeak' : mode === 'month' ? 'stats.chart.ariaMonthPeak' : 'stats.chart.ariaPeak', args)});
  for (const value of [0, step, top]) {
    const line = node('span', {class: 'stats-line'}, [node('b', {}, [value ? label(value) : '0'])]);
    line.style.bottom = `${(value / top) * 100}%`;
    chart.append(line);
  }
  const tip = node('div', {class: 'stats-tip', hidden: ''});
  const cols = node('div', {class: 'stats-cols'});
  cols.dataset.dense = buckets.length > 10 ? '1' : '';
  const every = Math.ceil(buckets.length / 7);
  buckets.forEach((bucket, index) => {
    const parts = partsOf(bucket, courses.order);
    const col = node('div', {class: 'stats-col'}, [...parts].reverse().map((part) => {
      const bar = node('i');
      bar.style.height = `${(part.seconds / top) * 100}%`;
      courses.paint(bar, part.courseId);
      return bar;
    }));
    if (index % every === 0) col.append(node('span', {}, [axisLabel(mode, bucket, every > 1)]));
    col.addEventListener('pointerenter', () => showTip(tip, {title: `${bucketTitle(mode, bucket)}, ${label(bucket.seconds)}`, parts, courses, at: (index + 0.5) / buckets.length}));
    cols.append(col);
  });
  cols.addEventListener('pointerleave', () => { tip.hidden = true; });
  chart.append(cols, tip);
  return chart;
}

/** O tempo por matéria da coluna; o que o resumo não dividiu entra sem matéria. @param {ChartBucket} bucket @param {string[]} order */
function partsOf(bucket, order) {
  const parts = bucket.courses.length ? bucket.courses : [{courseId: '', seconds: bucket.seconds}];
  const rank = (/** @type {string} */ id) => { const at = order.indexOf(id); return at < 0 ? order.length : at; };
  return [...parts].sort((left, right) => rank(left.courseId) - rank(right.courseId));
}

/** @param {HTMLElement} tip @param {{title: string, parts: Array<{courseId: string, seconds: number}>, courses: ChartCourses, at: number}} what */
function showTip(tip, {title, parts, courses, at}) {
  tip.replaceChildren(node('strong', {}, [title]), ...(parts.length > 1 || parts[0]?.courseId ? parts : []).filter((part) => part.seconds > 0).map((part) => {
    const mark = node('i');
    courses.paint(mark, part.courseId);
    return node('span', {}, [mark, courses.name(part.courseId), node('em', {}, [label(part.seconds)])]);
  }));
  tip.hidden = false;
  /* Ao lado da coluna, do lado em que cabe, sem passar da borda do gráfico. */
  const width = /** @type {HTMLElement} */ (tip.parentElement).clientWidth, x = at * width, gap = 26;
  const left = at > 0.5 ? x - gap - tip.offsetWidth : x + gap;
  tip.style.left = `${Math.max(0, Math.min(left, width - tip.offsetWidth))}px`;
}

const label = (/** @type {number} */ seconds) => text(statsCore.durationLabel(wholeNat(seconds)));
const spoken = (/** @type {number} */ seconds) => (seconds > 0 && seconds < 60 ? t('stats.duration.under') : t('stats.chart.minutes', {minutes: Math.round(seconds / 60)}));

/** @param {string} tag @param {Record<string, string>} [attrs] @param {Array<Node | string>} [kids] */
function node(tag, attrs = {}, kids = []) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  el.append(...kids);
  return el;
}

const utcDay = (/** @type {number} */ day) => new Date((Number(day) || 0) * 86400000);
const shortDate = (/** @type {number} */ day) => formatDate(utcDay(day), {day: 'numeric', month: 'short', timeZone: 'UTC'});
const month = (/** @type {number} */ day) => formatDate(utcDay(day), {month: 'short', year: 'numeric', timeZone: 'UTC'});

/** @param {'day' | 'week' | 'month'} mode @param {ChartBucket} bucket */
function bucketTitle(mode, bucket) {
  if (mode === 'month') return month(bucket.first);
  return mode === 'week' ? t('stats.chart.weekRange', {start: shortDate(bucket.first), end: shortDate(bucket.last)}) : shortDate(bucket.first);
}

/** @param {'day' | 'week' | 'month'} mode @param {ChartBucket} bucket @param {boolean} dated */
function axisLabel(mode, bucket, dated) {
  if (mode === 'month') return month(bucket.first);
  return mode === 'week' || dated ? shortDate(bucket.first) : text(bucket.weekday);
}
