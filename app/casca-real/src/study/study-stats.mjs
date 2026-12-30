// @ts-check
/* Estatísticas: a segunda parte do Plano. Uma frase diz o total do período, o
   gráfico empilha o tempo de cada matéria por dia, e a tabela soma por matéria.
   O host registra a evidência e expõe o resumo por IPC; nada sai do computador.

     studyStatsSummary({period, start, end, courseId}) -> resumo do período
     studyStatsControl({action, courseId})             -> cronômetro do bloco
     studyStatsReset({confirm: true})                  -> apagar, com confirmação

   A tela se refaz inteira a cada resumo; o foco volta pelo `data-key`. O
   `main.mjs` passa o estado em `initStudyStats`; as frases são de
   `study-stats-text.mjs` e a conta, de `core/studystats.bend`. */

import statsCore from '../generated/studystats.core.js';
import {t, text, formatNumber, formatDate, LANGUAGE_EVENT} from '../ui-text.mjs';
import {icon} from '../../icons.mjs';
import {paintSubject} from '../subject.mjs';
import {displayCourseName} from './free-names.mjs';
import * as statsText from './study-stats-text.mjs';
import {ensureRangeValues, rangeMissing, rangeNotice} from './study-stats-range.mjs';
import {statsChart} from './study-stats-chart.mjs';
import {reviewResults} from './study-stats-review.mjs';
import {openRowMenu} from './row-menu.mjs';

const deps = {t, text, formatNumber};
const DAY_MS = 86400000;

/** @type {{state: any, host: HTMLElement | null, period: string, start: string, end: string, course: string, summary: any, error: string, asked: number}} */
const view = {state: {}, host: null, period: '7', start: '', end: '', course: '', summary: null, error: '', asked: 0};
const desk = () => /** @type {any} */ (window).desk || {};

/** @param {{state?: any}} [options] @example initStudyStats({state: S}) */
export function initStudyStats({state} = {}) {
  view.state = state || {};
  window.addEventListener(LANGUAGE_EVENT, () => { if (view.host) paint(); });
}

/**
 * Mostra as Estatísticas em `host` e relê o resumo.
 * @param {HTMLElement} host
 * @example showStudyStats(document.querySelector('#plan-stats'))
 */
export function showStudyStats(host) {
  view.host = host;
  if (!host.firstChild) paint();
  return refresh();
}

/** @param {string} tag @param {Record<string, any>} [attrs] @param {Array<Node | string | null | undefined | false>} [kids] */
function el(tag, attrs = {}, kids = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'onclick') node.addEventListener('click', value);
    else if (key === 'value') /** @type {HTMLInputElement} */ (node).value = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(.../** @type {Array<Node | string>} */ (kids.filter((kid) => kid !== null && kid !== undefined && kid !== false)));
  return node;
}

/* ---------- matérias ---------- */

/** @returns {Array<{id: string, name: string, kind?: string, color?: string, figure?: string}>} */
function courses() {
  const list = Array.isArray(view.state.appConfig?.courses) ? view.state.appConfig.courses : [];
  return list.filter((/** @type {any} */ one) => one?.id);
}
/** @param {string} id */
const courseOf = (id) => courses().find((one) => one.id === id);
/** @param {string} id */
function courseName(id) {
  const course = courseOf(id);
  return id ? displayCourseName({id, name: course?.name || id}) : t('stats.noCourse');
}

/* ---------- resumo ---------- */

async function refresh() {
  if (typeof desk().studyStatsSummary !== 'function') { view.error = t('stats.warn.notConnected'); paint(); return; }
  if (rangeMissing(view.period, view.start, view.end)) { paint(); return; }
  const mine = ++view.asked;
  try {
    const request = {period: view.period, courseId: view.course, ...(view.period === 'custom' ? {start: view.start, end: view.end} : {})};
    const summary = await desk().studyStatsSummary(request);
    if (mine !== view.asked) return;
    view.summary = summary;
    view.error = '';
  } catch (error) {
    if (mine !== view.asked) return;
    view.error = t('stats.error.read', {reason: text(/** @type {Error} */ (error).message)});
  }
  paint();
}

/** @param {Partial<{period: string, course: string}>} choice */
function choose(choice) {
  Object.assign(view, choice);
  if (view.period === 'custom') {
    const range = {start: {value: view.start}, end: {value: view.end}};
    ensureRangeValues(range.start, range.end, view.summary?.today);
    view.start = range.start.value;
    view.end = range.end.value;
  }
  paint();
  void refresh();
}

/** @param {string} action */
async function control(action) {
  if (typeof desk().studyStatsControl !== 'function') return;
  try {
    await desk().studyStatsControl({action, courseId: view.state.currentCourseId || ''});
    await refresh();
  } catch (error) {
    view.error = t('stats.error.session', {reason: text(/** @type {Error} */ (error).message)});
    paint();
  }
}

async function erase() {
  if (typeof desk().studyStatsReset !== 'function' || !window.confirm(t('stats.eraseConfirm'))) return;
  try {
    await desk().studyStatsReset({confirm: true});
    await refresh();
  } catch (error) {
    view.error = t('stats.error.erase', {reason: text(/** @type {Error} */ (error).message)});
    paint();
  }
}

/* ---------- desenho ---------- */

function paint() {
  const {host} = view;
  if (!host) return;
  const key = host.contains(document.activeElement) ? /** @type {HTMLElement} */ (document.activeElement).dataset.key : '';
  const missing = rangeMissing(view.period, view.start, view.end);
  const summary = missing ? null : view.summary;
  const warning = missing ? t('stats.range.error.missing') : view.error || (view.period === 'custom' && summary ? rangeNotice(summary, t) : '');
  /* O bloco aberto fica aberto quando a tela se refaz. */
  const open = !!host.querySelector('.stats-more[open]');
  host.replaceChildren(
    head(summary),
    .../** @type {Node[]} */ ([view.period === 'custom' ? rangeFields() : null, warning ? el('p', {class: 'stats-warn', role: 'status'}, [warning]) : null].filter(Boolean)),
    ...(summary ? sections(summary, open) : []),
    timerRow(view.summary?.timer || {}),
  );
  if (key) /** @type {HTMLElement | null} */ (host.querySelector(`[data-key="${CSS.escape(key)}"]`))?.focus();
}

/** @param {any} summary */
function head(summary) {
  const seconds = Number(summary?.totals?.seconds) || 0;
  return el('div', {class: 'plan-head'}, [
    el('div', {}, [
      el('h2', {}, [statsText.headline(seconds, deps, !!summary?.timer?.held)]),
      el('p', {}, [statsText.scopeLine([
        view.period === 'all' ? t('stats.periodTitle.all') : '',
        view.course ? courseName(view.course) : '',
        summary ? bestDay(summary.series || []) : '',
      ])]),
    ]),
    el('div', {class: 'stats-controls'}, [periodSegment(), moreButton()]),
  ]);
}

/** @param {Array<{day: number, seconds: number}>} series @returns {string} "Melhor dia: segunda, 1 h 30 min." */
function bestDay(series) {
  const best = series.reduce((top, day) => (Number(day.seconds) > (top?.seconds || 0) ? day : top), /** @type {{day: number, seconds: number} | null} */ (null));
  if (!best || series.length < 2) return '';
  const date = new Date(best.day * DAY_MS);
  const day = view.period === '7' ? statsText.weekdayName(date.getUTCDay(), deps) : formatDate(date, {day: 'numeric', month: 'long', timeZone: 'UTC'});
  return t('stats.best', {day, duration: statsText.duration(best.seconds, deps)});
}

const SEGMENT = [['7', 'stats.period.week'], ['30', 'stats.period.month']];

function periodSegment() {
  const box = el('div', {class: 'plan-segment', role: 'radiogroup', 'aria-label': t('stats.period.aria')}, SEGMENT.map(([value, label], index) => el('button', {
    type: 'button', role: 'radio', 'data-key': `period-${value}`, 'aria-checked': String(view.period === value),
    tabindex: view.period === value || (index === 0 && !SEGMENT.some(([one]) => one === view.period)) ? '0' : '-1',
    onclick: () => choose({period: value}),
  }, [t(label)])));
  box.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const at = SEGMENT.findIndex(([value]) => `period-${value}` === /** @type {HTMLElement} */ (event.target).dataset.key);
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? SEGMENT.length - 1 : (at + 1) % SEGMENT.length;
    /** @type {HTMLElement} */ (box.children[to]).focus();
    choose({period: SEGMENT[to][0]});
  });
  return box;
}

/* O que se usa pouco: outros períodos, uma matéria só e apagar. */
function moreButton() {
  const button = el('button', {type: 'button', class: 'plan-more', 'data-key': 'more', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': t('stats.more'), title: t('stats.more')});
  button.innerHTML = icon('more');
  button.addEventListener('click', () => openRowMenu(button, [
    {label: t('stats.periodTitle.all'), checked: view.period === 'all', run: () => choose({period: 'all'})},
    {label: t('stats.period.pick'), checked: view.period === 'custom', run: () => choose({period: 'custom'})},
    null,
    {label: t('common.allCourses'), checked: !view.course, run: () => choose({course: ''})},
    ...courses().map((course) => ({label: courseName(course.id), checked: view.course === course.id, run: () => choose({course: course.id})})),
    null,
    {label: t('stats.erase'), danger: true, run: () => void erase()},
  ]));
  return button;
}

function rangeFields() {
  /** @param {'start' | 'end'} side */
  const field = (side) => {
    const input = /** @type {HTMLInputElement} */ (el('input', {type: 'date', min: '1970-01-01', 'data-key': side, value: view[side]}));
    input.addEventListener('change', () => { view[side] = input.value; void refresh(); });
    return el('label', {}, [t(`stats.range.${side}`), input]);
  };
  return el('div', {class: 'stats-range', role: 'group', 'aria-label': t('stats.range.aria')}, [field('start'), field('end')]);
}

/** @param {any} summary @param {boolean} open @returns {Node[]} */
function sections(summary, open) {
  const rows = /** @type {any[]} */ (summary.courses || []);
  const attempts = /** @type {any[]} */ (summary.attempts || []);
  const paint = (/** @type {HTMLElement} */ node, /** @type {string} */ id) => paintSubject(node, courseOf(id));
  return /** @type {Node[]} */ ([
    statsChart(summary.series || [], {order: rows.map((row) => row.courseId), name: courseName, paint}),
    rows.length ? courseTable(rows, paint) : null,
    attempts.length ? el('section', {class: 'stats-attempts', 'aria-labelledby': 'stats-attempts-title'}, [
      el('h3', {id: 'stats-attempts-title'}, [t('stats.attempts.title')]),
      el('ul', {}, attempts.map((one) => el('li', {}, [
        el('span', {}, [String(one.exercise || '')]), el('span', {}, [t('stats.attempts.count', {count: Number(one.attempts) || 0})]),
      ]))),
    ]) : null,
    el('details', {class: 'stats-more', open}, [
      el('summary', {'data-key': 'details'}, [t('stats.details')]),
      reviewResults(summary.review),
      el('p', {}, [statsText.blocksLine(summary.totals || {}, deps)]),
      el('p', {}, [statsText.usageLine(summary.usage || {}, deps)]),
    ]),
  ].filter(Boolean));
}

/** @param {any[]} rows @param {(node: HTMLElement, id: string) => void} paint */
function courseTable(rows, paint) {
  const columns = ['course', 'time', 'attempts', 'reviews'];
  return el('table', {class: 'stats-courses', 'aria-label': t('stats.coursesTable.aria')}, [
    el('thead', {}, [el('tr', {}, columns.map((key) => el('th', {scope: 'col', title: key === 'attempts' ? t('stats.table.attemptsTitle') : null}, [t(`stats.table.${key}`)])))]),
    el('tbody', {}, rows.map((row) => {
      const mark = el('i', {'aria-hidden': 'true'});
      paint(mark, row.courseId);
      return el('tr', {}, [
        el('td', {}, [mark, courseName(row.courseId)]),
        el('td', {}, [statsText.duration(Number(row.seconds) || 0, deps)]),
        el('td', {}, [formatNumber(Number(row.attempts) || 0)]),
        el('td', {}, [formatNumber(Number(row.reviews) || 0)]),
      ]);
    })),
  ]);
}

/** @param {any} timer */
function timerRow(timer) {
  const running = !!timer.running;
  const open = Number(timer.startedAt) > 0;
  return el('div', {class: 'stats-timer'}, [
    el('p', {role: 'status'}, [statsText.timerLine(running, Number(timer.seconds) || 0, deps), el('small', {}, [t('stats.timer.idle')])]),
    open ? el('button', {type: 'button', class: 'plan-quiet', 'data-key': 'end', onclick: () => void control('stop')}, [t('stats.endSession')]) : null,
    el('button', {type: 'button', class: 'plan-pill', 'data-key': 'timer', onclick: () => void control(statsCore.timerVerb(running, open))}, [t(running ? 'stats.timer.pause' : 'stats.timer.resume')]),
  ]);
}
