// @ts-check
/* Desenho do gráfico de Estatísticas (#34/#124): uma barra por dia ou, em
   janela longa, por semana/mês (`study-stats-range.mjs` agrupa sem cortar dia).
   Só toca no DOM que recebe; os valores e o texto de acessibilidade saem do
   mesmo grupo, para o tooltip e o leitor de tela contarem a mesma história. */
import statsCore from '../generated/studystats.core.js';
import {t, text, formatDate} from '../ui-text.mjs';
import {bucketSeries, chartTotalSeconds} from './study-stats-range.mjs';
import {wholeNat} from '../bend-nat.mjs';

/**
 * @param {HTMLElement} bars
 * @param {Array<{day?: number, weekday?: string, seconds?: number, minutes?: number}>} series
 * @example renderChart(document.querySelector('#study-stats-chart'), summary.series)
 */
export function renderChart(bars, series) {
  const {mode, buckets} = bucketSeries(series);
  const max = buckets.reduce((peak, bucket) => Math.max(peak, bucket.seconds), 0);
  const total = chartTotalSeconds(buckets);
  bars.replaceChildren();
  /* Sem barras o gráfico vira uma linha quieta (G1): o vão de 150 px parecia
     área não carregada. */
  if (!(total > 0)) {
    bars.setAttribute('data-empty', 'true');
    bars.append(element('p', {class: 'study-stats-empty', text: t('stats.chart.empty')}));
  } else {
    bars.removeAttribute('data-empty');
  }
  const labelStep = buckets.length > 14 ? Math.ceil(buckets.length / 8) : 1;
  const showAllValues = buckets.length <= 14;
  /* Tinta forte só quando um dia se destaca: empate no máximo deixa todas no
     cinza (com sete barras iguais em preto, nada era pico). */
  const lonePeak = buckets.filter((bucket) => bucket.seconds === max).length === 1;
  for (let index = 0; index < buckets.length && total > 0; index += 1) {
    const bucket = buckets[index];
    const {seconds, minutes} = bucket;
    const top = seconds === max;
    const peak = top && lonePeak;
    const height = seconds > 0 ? Math.max(4, Math.round((seconds / max) * 100)) : 0;
    const duration = text(statsCore.durationLabel(wholeNat(seconds)));
    const bar = element('div', {
      class: `study-stats-bar${seconds > 0 ? '' : ' empty'}${peak ? ' peak' : ''}`,
      style: seconds > 0 ? `height:${height}%` : null,
      title: chartTitle(mode, bucket, duration),
    });
    const valueText = seconds > 0 && (showAllValues || top) ? (isSubMinute(seconds) ? '<1' : String(minutes)) : '';
    const value = element('span', {class: 'study-stats-value', text: valueText});
    const label = element('span', {class: 'study-stats-day', text: index % labelStep === 0 ? chartLabel(mode, bucket, labelStep > 1) : ''});
    bars.append(element('div', {class: 'study-stats-col'}, [value, bar, label]));
  }
  const chartArgs = {days: series.length, weeks: buckets.length, months: buckets.length, total: spokenMinutes(total), peak: spokenMinutes(max)};
  const key = mode === 'week' ? (max > 0 ? 'stats.chart.ariaWeekPeak' : 'stats.chart.ariaWeek')
    : mode === 'month' ? (max > 0 ? 'stats.chart.ariaMonthPeak' : 'stats.chart.ariaMonth')
      : (max > 0 ? 'stats.chart.ariaPeak' : 'stats.chart.aria');
  bars.setAttribute('aria-label', t(key, chartArgs));
}

const isSubMinute = (seconds) => seconds > 0 && seconds < 60;

function spokenMinutes(seconds) {
  return isSubMinute(seconds) ? t('stats.duration.under') : t('stats.chart.minutes', {minutes: Math.round(seconds / 60)});
}

/** @param {Node[]} [kids] */
function element(tag, attrs = {}, kids = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, String(value));
  }
  node.append(...kids);
  return node;
}

const utcDay = (day) => new Date((Number(day) || 0) * 86400000);

function chartTitle(mode, bucket, duration) {
  if (mode === 'week') {
    return t('stats.chart.weekTitle', {start: shortDate(bucket.first), end: shortDate(bucket.last), duration});
  }
  if (mode === 'month') return t('stats.chart.monthTitle', {month: longMonth(bucket.first), duration});
  return t('stats.chart.title', {weekday: `${text(String(bucket.weekday || ''))} (${shortDate(bucket.first)})`, duration});
}

function chartLabel(mode, bucket, showDate) {
  if (mode === 'month') return longMonth(bucket.first);
  if (mode === 'week' || showDate) return shortDate(bucket.first);
  return text(String(bucket.weekday || ''));
}

function shortDate(day) {
  return formatDate(utcDay(day), {day: '2-digit', month: '2-digit', timeZone: 'UTC'});
}

function longMonth(day) {
  return formatDate(utcDay(day), {month: 'short', year: 'numeric', timeZone: 'UTC'});
}
