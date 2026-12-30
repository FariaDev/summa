// @ts-check
/* As frases da tela de Estatísticas ("3 h 20 min de estudo em 6 sessões",
   "139 mil tokens lidos"). Antes moravam em `core/studystats.bend`, mas são
   apresentação, não invariante de domínio: o Bend ficou com a conta (período,
   atividade, tokens) e com a duração/dia da semana, e a frase sai daqui, do
   catálogo (ADR 0001, #41 fase 3). */
import statsCore from '../generated/studystats.core.js';
import {wholeNat} from '../bend-nat.mjs';

/** @typedef {(key: string, args?: Record<string, string | number>) => string} Translate */
/** @typedef {{t: Translate, text: (value: string) => string, formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string}} StatsTextDeps */
/** @typedef {{available?: boolean, count?: number}} TokenReading */

const FIRST_MILLION_ROUNDED = 999500;
const NUMBER_JOINER = ' · ';

/** Contagem para ler, não para auditar: 139 mil, 1,4 milhão.
 * @param {number} value @param {StatsTextDeps} deps
 * @example humanCount(139400, deps) // "139 mil" (pt-BR), "139K" (en) */
export function humanCount(value, deps) {
  const n = Math.max(0, Math.trunc(Number(value) || 0));
  if (n < 1000) return deps.formatNumber(n);
  if (n < FIRST_MILLION_ROUNDED) return deps.t('stats.count.thousand', {amount: deps.formatNumber(Math.floor((n + 500) / 1000))});
  const tenths = Math.floor((n + 50000) / 100000);
  const whole = Math.floor(tenths / 10);
  const fraction = tenths % 10 === 0 ? 0 : 1;
  const amount = deps.formatNumber(tenths / 10, {minimumFractionDigits: fraction, maximumFractionDigits: fraction});
  return deps.t('stats.count.million', {amount, count: whole});
}

/** @param {TokenReading | undefined} reading @param {string} key @param {StatsTextDeps} deps */
function usagePart(reading, key, deps) {
  if (!reading?.available) return '';
  return deps.t(key, {amount: humanCount(Number(reading.count), deps)});
}

/** Cache que o motor não informa some do texto (não vira zero).
 * @param {{input?: TokenReading, output?: TokenReading, cache?: TokenReading}} usage @param {StatsTextDeps} deps */
export function usageLine(usage, deps) {
  const parts = [
    usagePart(usage.input, 'stats.usage.read', deps),
    usagePart(usage.output, 'stats.usage.written', deps),
    usagePart(usage.cache, 'stats.usage.cache', deps),
  ].filter(Boolean);
  return parts.length ? parts.join(NUMBER_JOINER) : deps.t('stats.usage.none');
}

/** @param {number} seconds @param {StatsTextDeps} deps @example duration(5400, deps) // '1 h 30 min' */
export function duration(seconds, deps) {
  return deps.text(statsCore.durationLabel(wholeNat(seconds)));
}

/** O título: o tempo do período. Sem tempo e com o cronômetro pausado pelo
 * aluno, diz que a pausa é o motivo (#70).
 * @param {number} seconds @param {StatsTextDeps} deps @param {boolean} [held]
 * @example headline(0, deps, true) // 'Nada contado: o cronômetro está pausado'
 */
export function headline(seconds, deps, held = false) {
  if (!(seconds > 0)) return deps.t(held ? 'stats.headline.held' : 'stats.headline.none');
  return deps.t('stats.headline.time', {duration: duration(seconds, deps)});
}

/** As partes que existem, em uma linha só. @param {string[]} parts @example scopeLine(['Física I', '']) // 'Física I' */
export function scopeLine(parts) {
  return parts.filter(Boolean).join(NUMBER_JOINER);
}

/** Blocos de estudo e perguntas ao tutor do período.
 * @param {{sessions?: number, prompts?: number}} totals @param {StatsTextDeps} deps */
export function blocksLine({sessions = 0, prompts = 0}, deps) {
  return scopeLine([deps.t('stats.blocks', {count: sessions}), prompts > 0 ? deps.t('stats.prompts', {count: prompts}) : deps.t('stats.prompts.none')]);
}

/** @param {boolean} running @param {number} seconds @param {StatsTextDeps} deps */
export function timerLine(running, seconds, deps) {
  return running ? deps.t('stats.timer.running', {duration: duration(seconds, deps)}) : deps.t('stats.timer.paused');
}

/** Nome do dia por extenso; `index` 0 = domingo.
 * @param {number} index @param {StatsTextDeps} deps */
export function weekdayName(index, deps) {
  if (!Number.isInteger(index) || index < 0 || index > 6) {
    throw new Error(`study-stats-text: dia da semana ${JSON.stringify(index)} fora de 0–6`);
  }
  return deps.t(`stats.weekday.long.${index}`);
}
