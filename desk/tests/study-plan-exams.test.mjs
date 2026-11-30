import assert from 'node:assert/strict';
import test from 'node:test';
import * as plan from '../src/study/study-plan.mjs';

const today = '2026-11-29';
const exam = (id, date, name = id) => ({id, date, name});
const withExams = (...exams) => ({...plan.emptyStudyPlan(), exams});

test('14 dias incluem a prova, 15 não; no dia da prova ainda avisa', () => {
  const p1 = exam('P1', '2026-12-13');
  assert.deepEqual(plan.examNotice(withExams(p1), today, 5), {exam: p1, days: 14, dueCount: 5});
  assert.equal(plan.examNotice(withExams(exam('P2', '2026-12-14')), today, 0), null);
  const onDay = exam('P3', today);
  assert.deepEqual(plan.examNotice(withExams(onDay), today, 0), {exam: onDay, days: 0, dueCount: 0});
});

test('ignora a prova de ontem e escolhe a próxima mesmo fora de ordem', () => {
  const past = exam('P0', '2026-11-28'), soon = exam('P1', '2026-12-01'), later = exam('P2', '2026-12-06');
  assert.equal(plan.examNotice(withExams(past), today, 2), null);
  assert.equal(plan.nextExam(withExams(later, soon, past), today), soon);
});

test('recusa uma data civil inválida incluindo o valor e o formato; disco antigo carrega vazio', () => {
  const old = plan.sanitizeStudyPlan({tasks: [], notes: 'Plano antigo'});
  assert.deepEqual(old.exams, []);
  for (const date of ['2026-02-29', '2026-02-30', '29/11/2026', '2026-1-03']) {
    assert.throws(() => plan.putExam(old, exam('p1', date)), error => error.message.includes(date) && error.message.includes('YYYY-MM-DD'));
  }
  assert.deepEqual(plan.sanitizeStudyPlan(withExams(exam('p1', '2026-02-30'))).exams, []);
  assert.equal(plan.putExam(old, exam('p1', '2028-02-29')).exams[0].date, '2028-02-29');
});

test('editar e apagar provas preserva o resto do plano; dispensar só vale no dia', () => {
  const old = {...withExams(exam('p1', '2026-12-07')), notes: 'Anotação'};
  const updated = plan.putExam(old, exam('p1', '2026-12-08', 'Final'));
  assert.deepEqual(updated.exams, [exam('p1', '2026-12-08', 'Final')]);
  assert.equal(old.exams[0].date, '2026-12-07');
  const dismissed = plan.sanitizeStudyPlan(plan.dismissExamNotice(updated, today));
  assert.equal(plan.examNotice(dismissed, today, 2), null);
  assert.equal(plan.examNotice(dismissed, '2026-11-30', 2)?.days, 8);
  assert.deepEqual(plan.removeExam(dismissed, 'p1').exams, []);
  assert.equal(dismissed.notes, old.notes);
});
