import test from 'node:test';
import assert from 'node:assert/strict';
import {createI18n} from '../src/i18n.mjs';
import en from '../src/locales/en.json' with {type: 'json'};
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import {examPrompt} from '../src/study/exam-prompts.mjs';
import {examOfferDays} from '../src/study/study-plan.mjs';

const translate = language => createI18n({catalogs: {'pt-BR': ptBR, en}, language}).t;
const exam = {id: 'p1', name: 'P1', date: '2027-05-15'};
const facts = {days: 14, dueCount: 5, errorPattern: {kind: 'execution'}};

test('o plano inclui os PDFs, o prazo, as revisões vencidas e o padrão de erro', () => {
  assert.deepEqual(examPrompt(exam, facts, 'plan', translate('pt-BR')).split('\n'), [
    'Monte um plano de estudo dia a dia para esta prova com base nos PDFs da matéria. Use ler_pdf para ler os PDFs.',
    'Prova: P1 · 2027-05-15 · Dias até a prova: 14',
    '5 revisões vencidas no Caderno',
    'Dê atenção ao meu padrão de erro no Caderno: Execução.',
  ]);
});

test('sem padrão ou revisões vencidas, omite cada linha correspondente', () => {
  const english = translate('en');
  assert.deepEqual(examPrompt(exam, {...facts, errorPattern: null}, 'plan', english).split('\n').slice(2), [
    '5 overdue reviews in the Notebook',
  ]);
  assert.deepEqual(examPrompt(exam, {...facts, dueCount: 0}, 'plan', english).split('\n').slice(2), [
    'Focus on my error pattern in the Notebook: Execution.',
  ]);
});

test('o simulado usa o modelo de PDF e só inclui o padrão quando existe', () => {
  const english = translate('en');
  const plain = examPrompt(exam, {...facts, errorPattern: null}, 'mock', english);
  assert.equal(plain, 'Create a practice exam for this exam using the Practice exam PDF template.\nExam: P1 · 2027-05-15 · Days until the exam: 14');
  assert.equal(examPrompt(exam, facts, 'mock', english), plain + '\nFocus on my error pattern in the Notebook: Execution.');
});

test('tipo desconhecido diz o valor recebido e os esperados', () => {
  assert.throws(() => examPrompt(exam, facts, 'outro'), /"outro".*"plan" ou "mock"/);
});

test('a oferta vale de hoje até 14 dias, inclusive', () => {
  assert.equal(examOfferDays(exam, '2027-05-01'), 14);
  assert.equal(examOfferDays(exam, '2027-05-15'), 0);
  assert.equal(examOfferDays(exam, '2027-04-30'), null);
  assert.equal(examOfferDays(exam, '2027-05-16'), null);
});
