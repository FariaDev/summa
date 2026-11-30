// @ts-check
import {t as interfaceT} from '../ui-text.mjs';

/** @typedef {'plan' | 'mock'} ExamPromptKind */
/** @typedef {{days: number, dueCount: number, errorPattern?: {kind: string} | null}} ExamPromptFacts */
/** @typedef {(key: string, args?: Record<string, string | number>) => string} Translate */

/**
 * Escreve o pedido no idioma da interface, uma linha por parte disponível.
 * @param {{name: string, date: string}} exam @param {ExamPromptFacts} facts
 * @param {ExamPromptKind} kind @param {Translate} [t]
 * @example examPrompt({name: 'P1', date: '2027-05-10'}, {days: 4, dueCount: 0}, 'plan')
 */
export function examPrompt(exam, facts, kind, t = interfaceT) {
  if (kind !== 'plan' && kind !== 'mock') throw new Error(`exam-prompts: tipo ${JSON.stringify(kind)} desconhecido; esperado "plan" ou "mock"`);
  const lines = [t(`exam.prompt.${kind}`), t('exam.prompt.date', {name: exam.name, date: exam.date, days: facts.days})];
  if (kind === 'plan' && facts.dueCount > 0) lines.push(t(facts.dueCount === 1 ? 'exam.prompt.oneDue' : 'exam.prompt.due', {count: facts.dueCount}));
  if (facts.errorPattern) lines.push(t('exam.prompt.pattern', {kind: t(`review.kind.${facts.errorPattern.kind}`)}));
  return lines.join('\n');
}
