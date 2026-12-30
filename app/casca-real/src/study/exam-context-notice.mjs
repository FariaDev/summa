// @ts-check
import {S, save} from '../state.mjs';
import {t} from '../ui-text.mjs';
import {draftExamPrompt} from './exam-composer.mjs';
import {startExamRound} from './no-hints-round.mjs';
import {FREE_COURSE_ID} from './free-study-base.mjs';
import {isoOfDay, localDayOf} from './study-stats-range.mjs';
import {dismissExamNotice, examNotice, setStudyPlan, studyPlanSnapshot} from './study-plan.mjs';

/**
 * Fornece o aviso de prova do Plano para a linha acima da caixa de mensagem e
 * consulta o mesmo resumo por matéria que o Caderno. As três ofertas ficam no
 * Plano; aqui entra uma: a rodada sem dicas na última semana, antes o simulado.
 * @param {{paint: () => void, openNotebook: () => void, openTraining: () => void, openErrors: () => void, close: () => void}} deps
 * @example const exams = createExamContextNotice({paint, openNotebook, openTraining, openErrors, close}); exams.refresh();
 */
export function createExamContextNotice({paint, openNotebook, openTraining, openErrors, close}) {
  let revision = 0, due = 0, saved = 0, missed = 0, scope = '', day = '';
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let tomorrow;

  function refresh() {
    const course = S.currentCourseId === FREE_COURSE_ID ? '' : S.currentCourseId;
    const now = new Date();
    const today = isoOfDay(localDayOf(now));
    if (scope !== course || day !== today) due = saved = missed = 0;
    scope = course;
    day = today;
    const version = ++revision;
    clearTimeout(tomorrow);
    paint();
    if (!course) return;
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    tomorrow = setTimeout(refresh, +midnight - +now);
    if (!examNotice(studyPlanSnapshot(), today, 0)) return;
    window.desk?.studyReviewToday?.().then(async result => {
      /* O núcleo do treino só vem quando há prova perto: não pesa na abertura. */
      const {treinoCounts} = await import('../treino.mjs');
      if (version !== revision || course !== S.currentCourseId) return;
      due = Number(result?.summary?.due) || 0;
      saved = Number(result?.all?.length) || 0;
      /* Só os ativos, como a vista Erros mostra. */
      missed = treinoCounts((result?.all || []).filter((/** @type {{active?: boolean}} */ item) => item.active !== false)).missed;
      paint();
    }).catch(() => {});
  }

  /** @returns {import('../context-notice.mjs').Notice[]} */
  function notices() {
    if (!scope || S.currentCourseId !== scope) return [];
    const hit = examNotice(studyPlanSnapshot(), day, due);
    if (!hit) return [];
    const {exam, days, dueCount} = hit;
    const named = exam.name.toLocaleLowerCase().includes(String(S.activeCourseName || '').toLocaleLowerCase());
    const key = days === 0 ? 'context.exam.today' : days === 1 ? 'context.exam.oneDay' : 'context.exam';
    /* "P2 de Cálculo" já diz a matéria. */
    const notice = t(named ? `${key}.named` : key, {exam: exam.name, course: S.activeCourseName, days});
    const text = dueCount > 0 ? t(dueCount === 1 ? 'context.exam.oneDue' : 'context.exam.due', {notice, count: dueCount}) : notice;
    return [{id: 'exam', text, actions: [
      ...(dueCount > 0 ? [{text: t('context.exam.open'), run: openNotebook}] : []),
      /* Com revisão vencida, o Caderno vem antes; os erros e o treino estão no
         topo dele. Sem erro nenhum para rever, a oferta é o treino. */
      ...(dueCount <= 0 && missed > 0 ? [{text: t('context.exam.errors'), run: openErrors}] : []),
      ...(dueCount <= 0 && !missed && saved > 0 ? [{text: t('context.exam.train'), run: openTraining}] : []),
      days <= 7 ? {text: t('exam.round.offer'), run: () => {close(); void startExamRound(exam.id);}}
        : {text: t('exam.offer.mock'), run: () => {close(); void draftExamPrompt(exam, days, 'mock');}},
      {text: t('context.exam.dismiss'), run: () => {
        setStudyPlan(dismissExamNotice(studyPlanSnapshot(), day));
        save();
        refresh();
      }},
    ]}];
  }

  return {refresh, notices};
}
