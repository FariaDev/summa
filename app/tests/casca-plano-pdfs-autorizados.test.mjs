// @ts-check
/* Plano de estudo no save: o `sanitizeStudyPlan(value.studyPlan, {allowed})`
   da fiel (`desk-state-host.cjs:42`) só deixa a tarefa ligada a um PDF
   autorizado pelo leitor (`allowed` do `boot-host.mts:132-133` + `pdfGrants`:
   biblioteca da matéria e PDFs abertos/concedidos). No porte, o save chamava
   o saneador sem `{allowed}` e mantinha link para PDF nunca autorizado.
   A leitura do disco (`desk-state-sanitize.cjs:86`) e o `eligible` sem dicas
   (`no-hints-host.cjs:34`) seguem saneando SEM `allowed`, como na fiel. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';

const AUTORIZADO = '/iso/prova.pdf';
const DIALOGO = '/fora/Escolhido.pdf';
const NAO_AUTORIZADO = '/cofre/NuncaAberto.pdf';
const PLANO_DO_DISCO = {
  tasks: [{id: 'disco', text: 'Do disco', done: false, pdf: NAO_AUTORIZADO, page: 5}],
  notes: '',
  exams: [],
  examDismissedOn: '',
};

/** @type {Array<[string, any]>} */
const comandos = [];
/** @type {any} */
let estadoPersistido = null;

globalThis.__summaB7 = {nucleos, ajudantes};
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-plano-pdfs', medir: false, pdf: AUTORIZADO, livre: false,
        tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
        estadoJson: JSON.stringify({
          pdfs: [{path: AUTORIZADO, page: 1, zoom: 1}],
          courseId: 'curso-b1', session: 'sessao-plano-pdfs',
          studyPlan: PLANO_DO_DISCO,
        }),
      };
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_estudo_ler') return null;
    if (comando === 'casca_estudo_gravar') return null;
    if (comando === 'casca_estudo_quarentenar') return null;
    if (comando === 'casca_curso_notas_listar') return [];
    if (comando === 'casca_curso_pdfs_listar') return [];
    if (comando === 'casca_caminho_real') return args.caminho;
    if (comando === 'casca_abrir_pdf') return {name: 'Escolhido.pdf', path: DIALOGO};
    if (comando === 'casca_chat_pdf_concedidos') return [];
    if (comando === 'casca_gravar_estado') {
      estadoPersistido = JSON.parse(args.estadoJson);
      return null;
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs?plano-pdfs-autorizados');
const desk = globalThis.window.desk;

test('leitura do disco mantém o PDF do plano (sem allowed); save sem studyPlan também mantém o atual', async () => {
  const dados = await desk.init();
  assert.deepEqual(dados.state.studyPlan, PLANO_DO_DISCO, 'init sanea sem allowed, como desk-state-sanitize.cjs:86');
  await desk.save({theme: 'light'});
  assert.deepEqual(estadoPersistido.studyPlan, PLANO_DO_DISCO, 'studyPlan ausente no save mantém o atual, como na fiel');
});

test('save do estado: task com PDF autorizado fica e task com PDF não autorizado perde o link', async () => {
  const aberto = await desk.openPDF();
  assert.deepEqual(aberto, {name: 'Escolhido.pdf', path: DIALOGO});
  const plano = {
    tasks: [
      {id: 'biblioteca', text: 'Da biblioteca', done: false, pdf: AUTORIZADO, page: 3},
      {id: 'concedido', text: 'Do diálogo', done: false, pdf: DIALOGO, page: 2},
      {id: 'fora', text: 'Não autorizado', done: false, pdf: NAO_AUTORIZADO, page: 5},
      {id: 'sem', text: 'Sem PDF', done: true, pdf: '', page: 0},
    ],
    notes: 'Anotações do plano',
    exams: [],
    examDismissedOn: '',
  };
  await desk.save({pdfs: [{path: AUTORIZADO, page: 1, zoom: 1}], studyPlan: plano});
  assert.deepEqual(estadoPersistido.studyPlan, {
    tasks: [
      {id: 'biblioteca', text: 'Da biblioteca', done: false, pdf: AUTORIZADO, page: 3},
      {id: 'concedido', text: 'Do diálogo', done: false, pdf: DIALOGO, page: 2},
      {id: 'fora', text: 'Não autorizado', done: false, pdf: '', page: 0},
      {id: 'sem', text: 'Sem PDF', done: true, pdf: '', page: 0},
    ],
    notes: 'Anotações do plano',
    exams: [],
    examDismissedOn: '',
  });
});

test('save: PDF que chega só no value.pdfs não vira autorizado para o plano', async () => {
  await desk.save({
    pdfs: [{path: NAO_AUTORIZADO, page: 1, zoom: 1}],
    studyPlan: {
      tasks: [{id: 'novo', text: 'Painel novo', done: false, pdf: NAO_AUTORIZADO, page: 1}],
      notes: '', exams: [], examDismissedOn: '',
    },
  });
  assert.deepEqual(estadoPersistido.studyPlan.tasks, [
    {id: 'novo', text: 'Painel novo', done: false, pdf: '', page: 0},
  ]);
});

test('sem dicas: eligible sanea o plano sem allowed (exam inválido não abre rodada)', async () => {
  const deps = {
    invoke: async () => null,
    nucleos, ajudantes,
    agora: () => Date.parse('2026-03-01T12:00:00'),
    cursoAtual: () => ({id: 'curso-b1', name: 'Cálculo'}),
    sessaoAtual: () => ({sessionId: 'sessao-plano-pdfs', conversationId: 'sessao-plano-pdfs'}),
    planoAtual: () => ({
      tasks: [{id: 't', text: 'Ler', done: false, pdf: NAO_AUTORIZADO, page: 2}],
      notes: '', exams: [{id: 'p', name: 'Prova', date: '2026-02-30'}], examDismissedOn: '',
    }),
    pdfPartida: () => AUTORIZADO,
    capturarTela: async () => 'data:image/png;base64,AAAA',
    coletarTutor: async () => '{}',
    dadosIniciais: () => null,
  };
  const estudo = criarMetodosEstudo(deps);
  await assert.rejects(() => estudo.abrirRodada('p'), /Esta rodada não está disponível/);
  const valido = criarMetodosEstudo({
    ...deps,
    planoAtual: () => ({tasks: [], notes: '', exams: [{id: 'p', name: 'Prova', date: '2026-03-03'}], examDismissedOn: ''}),
  });
  const aberta = await valido.abrirRodada('p');
  assert.equal(aberta.phase, 'Tentando');
  assert.equal(aberta.exam.id, 'p');
});
