// @ts-check
/* Prova sem semente (Duet 16/12): a fiel 1.5.3 não semeia revisões nem
   cartões de estudo num perfil virgem. O porte nasce igual: nem o shim do
   estudo (`semearRevisao`) injeta Caderno que o aluno não criou; o `enriquecerB7` do boot só lê o
   Caderno persistido, como o `reviewPayload` fiel. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';

/** Loja isolada em memória com os comandos que o estudo usa. */
function criarMundoEstudo() {
  const estudo = new Map();
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_estudo_quarentenar') return null;
    if (comando === 'casca_livros_listar') return [];
    throw new Error(`invoke fake sem dono: ${comando} ${JSON.stringify(args)}`);
  };
  return {estudo, invoke};
}

test('revisão: costura de prova em perfil virgem não semeia Caderno nem grava lojas', async () => {
  const mundo = criarMundoEstudo();
  const estudo = criarMetodosEstudo({
    invoke: mundo.invoke, nucleos, ajudantes,
    sementeDeProva: () => true,
    agora: () => Date.parse('2026-12-16T12:00:00-03:00'),
    cursoAtual: () => ({id: 'curso-b1', name: 'Estudo (B.1)', pastaCurso: ''}),
    sessaoAtual: () => ({sessionId: 'sessao-virgem', conversationId: 'sessao-virgem'}),
    planoAtual: () => ({tasks: [], notes: '', exams: [], examDismissedOn: ''}),
    pdfPartida: () => '',
    livrosIds: async () => [],
    caminhosAutorizados: () => [],
  });
  const hoje = await estudo.metodos.studyReviewToday();
  assert.deepEqual(hoje.items, []);
  assert.deepEqual(hoje.all, []);
  assert.equal(hoje.summary.total, 0);
  assert.equal(hoje.summary.due, 0);
  const gravouCaderno = [...mundo.estudo.keys()].some((nome) => nome === 'review.json' || nome === 'review-schedule.json');
  assert.equal(gravouCaderno, false, 'perfil virgem não grava review.json nem review-schedule.json');
});

test('boot: perfil virgem com tutor fake nasce sem revisões e sem cartões de estudo', async () => {
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  /** @type {Map<string, string>} */
  const lojaEstudo = new Map();
  globalThis.window = globalThis;
  globalThis.__summaB7 = {ajudantes, nucleos};
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_config') {
        return {
          dir: '/tmp/casca-sem-semente-revisao', estadoJson: null, pdf: null, medir: false,
          tutorFake: true, tutorReal: false, tutorBinario: '/fake/opencode',
        };
      }
      if (comando === 'casca_estudo_ler') return lojaEstudo.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { lojaEstudo.set(args.nome, args.texto); return null; }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_livros_listar') return ['livro-virgem-de-teste'];
      if (comando === 'casca_tutor_http') return {status: 200, payload: {data: {}}};
      return undefined;
    },
  };
  await import('../casca-real/shim-boot.mjs?sem-semente-revisao');
  const desk = globalThis.window.desk;
  const dados = await desk.init();
  assert.deepEqual(dados.review, [], 'init não traz revisões semeadas');
  assert.deepEqual(dados.cards, [], 'init não traz cartões semeados');
  const hoje = await desk.studyReviewToday();
  assert.deepEqual(hoje.items, []);
  assert.deepEqual(hoje.all, []);
  assert.equal(hoje.summary.total, 0);
  const gravacoesEstudo = chamadas
    .filter(([comando]) => comando === 'casca_estudo_gravar')
    .map(([, args]) => String(args?.nome || ''));
  assert.deepEqual(
    gravacoesEstudo.filter((nome) => nome === 'review.json' || nome === 'review-schedule.json' || nome === 'cards.json'),
    [],
    'boot virgem não grava lojas de Caderno nem de cartões',
  );
  const listados = await desk.cardList();
  assert.deepEqual(listados, []);
  /* Regressão (revisão da orquestradora 16/12): o `enriquecerB7` do init lê
     o Caderno PERSISTIDO, como o `review: reviewPayload()` fiel
     (`course-state-host.cjs:263`); não é semente. Item salvo pelo aluno
     tem que voltar no init seguinte. */
  await desk.reviewSave({
    courseId: dados.courseId, mode: 'add',
    item: {
      question: 'Item salvo pelo aluno', attempt: '', solution: '', difficulty: '',
      ref: {name: 'livro.pdf', page: 2, path: ''},
    },
  });
  const depois = await desk.init();
  assert.equal(depois.review.length, 1, 'init devolve o Caderno persistido');
  assert.equal(depois.review[0].question, 'Item salvo pelo aluno');
});
