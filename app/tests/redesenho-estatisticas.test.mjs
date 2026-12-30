// @ts-check
/* O resumo que as Estatísticas do redesenho pedem: datas escolhidas, todas as
   matérias, tempo por matéria em cada dia, revisões do período; e as horas da
   rodada de prova. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {axisStep} from '../casca-real/src/study/study-stats-chart.mjs';
import {bucketSeries} from '../casca-real/src/study/study-stats-range.mjs';

const AGORA = new Date(2027, 2, 10, 12).getTime();
const HOJE = Date.UTC(2027, 2, 10) / 86400000;

/** @param {Record<string, unknown>} arquivos @param {{agora?: () => number}} [opcoes] */
function estudo(arquivos, {agora = () => AGORA} = {}) {
  const loja = new Map(Object.entries(arquivos).map(([nome, valor]) => [nome, JSON.stringify(valor)]));
  return criarMetodosEstudo({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_estudo_ler') return loja.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { loja.set(args.nome, args.texto); return null; }
      throw new Error(`invoke fake sem dono: ${comando}`);
    },
    nucleos, ajudantes: {}, agora,
    sementeDeProva: () => false,
    cursoAtual: () => ({id: 'calc', name: 'Cálculo I'}),
    sessaoAtual: () => ({sessionId: 's', conversationId: 's'}),
    planoAtual: () => ({tasks: [], notes: '', exams: [{id: 'p', name: 'Prova', date: '2027-03-12'}], examDismissedOn: ''}),
    salvarSimulado: async () => ({path: '/x/simulado.pdf', name: 'simulado.pdf'}), capturarTela: async () => 'data:image/png;base64,AA==',
    caminhosAutorizados: () => [], livrosIds: async () => [],
  });
}

const DOIS_DIAS = {'study-stats.json': {
  activity: {
    [HOJE]: {calc: {seconds: 1800, sessions: 1}, fis: {seconds: 600, sessions: 1}},
    [HOJE - 20]: {fis: {seconds: 3600, sessions: 1}},
  },
}};

test('sem matéria no pedido o resumo é de todas, com o tempo de cada uma por dia', async () => {
  const {metodos} = estudo(DOIS_DIAS);
  const todas = await metodos.studyStatsSummary({period: '7', courseId: ''});
  assert.equal(todas.totals.seconds, 2400);
  assert.deepEqual(todas.series.at(-1).courses, [{courseId: 'calc', seconds: 1800}, {courseId: 'fis', seconds: 600}]);
  const uma = await metodos.studyStatsSummary({period: '7', courseId: 'fis'});
  assert.equal(uma.totals.seconds, 600);
});

test('datas escolhidas valem como janela; fora de ordem ou no futuro vêm com o motivo', async () => {
  const {metodos} = estudo(DOIS_DIAS);
  const pedir = (/** @type {string} */ start, /** @type {string} */ end) => metodos.studyStatsSummary({period: 'custom', courseId: '', start, end});
  const janela = await pedir('2027-02-15', '2027-02-20');
  assert.equal(janela.series.length, 6);
  assert.equal(janela.totals.seconds, 3600);
  assert.equal((await pedir('2027-03-05', '2027-03-01')).range.error, 'order');
  assert.equal((await pedir('2027-03-20', '2027-03-21')).range.error, 'future');
  assert.equal((await pedir('ontem', '2027-03-01')).range.error, 'invalid');
});

test('a rodada guarda quando começou e quando foi entregue', async () => {
  let at = AGORA;
  const rodada = estudo({}, {agora: () => at});
  await rodada.abrirRodada('p');
  assert.equal((await rodada.metodos.examRound('view')).startedAt, undefined);
  assert.equal((await rodada.metodos.examRound('generate')).startedAt, AGORA);
  at += 60000;
  await rodada.metodos.examRound('capture');
  const entregue = await rodada.metodos.examRound('submit');
  assert.equal(entregue.deliveredAt - entregue.startedAt, 60000);
});

test('a linha do meio do gráfico é a menor em que a maior coluna cabe', () => {
  assert.equal(axisStep(5400), 3600);
  assert.equal(axisStep(600), 300);
  for (const max of [1, 3600, 7201, 90000, 9e6]) assert.ok(axisStep(max) * 2 >= max, String(max));
});

test('juntar dias em semanas soma o tempo de cada matéria', () => {
  const dias = Array.from({length: 60}, (_, i) => ({day: HOJE - 59 + i, seconds: 60, courses: [{courseId: 'calc', seconds: 60}]}));
  const {buckets} = bucketSeries(dias);
  assert.ok(buckets.length < 60);
  assert.equal(buckets.reduce((soma, um) => soma + um.courses.reduce((s, c) => s + c.seconds, 0), 0), 3600);
  assert.ok(buckets.every((um) => um.courses.length === 1));
});
