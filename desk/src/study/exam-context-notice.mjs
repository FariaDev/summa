// @ts-check
import {S, save} from '../state.mjs';
import {t} from '../ui-text.mjs';
import {draftExamPrompt} from './exam-composer.mjs';
import {startExamRound} from './no-hints-round.mjs';
import {FREE_COURSE_ID} from './free-study-base.mjs';
import {isoOfDay, localDayOf} from './study-stats-range.mjs';
import {dismissExamNotice, examNotice, setStudyPlan, studyPlanSnapshot} from './study-plan.mjs';

/**
 * Fornece o aviso do Plano enquanto o Contexto está aberto e consulta o mesmo
 * resumo por matéria que o Caderno.
 * @param {{paint: () => void, openNotebook: () => void, close: () => void}} deps
 * @example const exams = createExamContextNotice({paint, openNotebook, close}); exams.refresh();
 */
export function createExamContextNotice({paint, openNotebook, close}) {
  let revision = 0, due = 0, scope = '', day = '';
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let tomorrow;

  function stop() {
    revision++;
    clearTimeout(tomorrow);
    scope = '';
    day = '';
    due = 0;
  }

  function refresh() {
    const course = S.currentCourseId === FREE_COURSE_ID ? '' : S.currentCourseId;
    const now = new Date();
    const today = isoOfDay(localDayOf(now));
    if (scope !== course || day !== today) due = 0;
    scope = course;
    day = today;
    const version = ++revision;
    clearTimeout(tomorrow);
    paint();
    if (!course) return;
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    tomorrow = setTimeout(refresh, +midnight - +now);
    if (!examNotice(studyPlanSnapshot(), today, 0)) return;
    window.desk?.studyReviewToday?.().then(result => {
      if (version !== revision || course !== S.currentCourseId) return;
      due = Number(result?.summary?.due) || 0;
      paint();
    }).catch(() => {});
  }

  /** @returns {import('../context-notice.mjs').Notice[]} */
  function notices() {
    if (!scope || S.currentCourseId !== scope) return [];
    const hit = examNotice(studyPlanSnapshot(), day, due);
    if (!hit) return [];
    const {exam, days, dueCount} = hit;
    const notice = t(days === 0 ? 'context.exam.today' : days === 1 ? 'context.exam.oneDay' : 'context.exam',
      {exam: exam.name, course: S.activeCourseName, days});
    const text = dueCount > 0 ? t(dueCount === 1 ? 'context.exam.oneDue' : 'context.exam.due', {notice, count: dueCount}) : notice;
    /** @param {import('./exam-prompts.mjs').ExamPromptKind} kind */
    const offer = kind => {
      close();
      void draftExamPrompt(exam, days, kind);
    };
    return [{id: 'exam', text, actions: [
      {text: t('context.exam.open'), run: openNotebook},
      {text: t('exam.offer.plan'), run: () => offer('plan')},
      {text: t('exam.offer.mock'), run: () => offer('mock')},
      ...(days <= 7 ? [{text: t('exam.round.offer'), run: () => {close(); void startExamRound(exam.id);}}] : []),
      {text: t('context.exam.dismiss'), run: () => {
        setStudyPlan(dismissExamNotice(studyPlanSnapshot(), day));
        save();
        refresh();
      }},
    ]}];
  }

  return {refresh, stop, notices};
}
