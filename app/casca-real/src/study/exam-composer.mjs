// @ts-check
import {$, S} from '../state.mjs';
import {examPrompt} from './exam-prompts.mjs';
import {addComposerText, composerField} from '../composer/composer-field.mjs';

let request = 0;

/**
 * Consulta o Caderno antes de pôr o pedido no campo, sem enviar.
 * @param {import('./study-plan.mjs').PlanExam} exam @param {number} days
 * @param {import('./exam-prompts.mjs').ExamPromptKind} kind
 * @example void draftExamPrompt({id: 'p1', name: 'P1', date: '2027-05-10'}, 4, 'plan');
 */
export async function draftExamPrompt(exam, days, kind) {
  const version = ++request;
  const course = S.currentCourseId;
  const session = S.currentSession;
  const field = composerField();
  if (!field) return;
  const draft = field.value;
  const result = await window.desk?.studyReviewToday?.().catch(() => null);
  if (version !== request || S.switching || course !== S.currentCourseId || session !== S.currentSession || field.value !== draft) return;
  const text = examPrompt(exam, {days, dueCount: Number(result?.summary?.due) || 0, errorPattern: result?.errorPattern}, kind);
  if (document.body.classList.contains('chat-collapsed')) $('#chat-restore')?.click();
  const full = addComposerText(text);
  field.dispatchEvent(new Event('input'));
  field.focus();
  field.setSelectionRange(full.length, full.length);
}
