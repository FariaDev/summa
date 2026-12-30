// @ts-check
/* B.11 fatia 2 (B8#10): sessão nova com `roundExamId` abre a rodada da
   prova (o `eligible + start` de `no-hints-host.cjs`) em vez de sessão
   comum; `generate` pergunta ao tutor isolado, `capture` registra a
   página capturada e `submit`/`grade` fecham — contra o fake. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';

const AGORA = Date.parse('2026-12-11T12:00:00-03:00');
const DATA_URL = 'data:image/png;base64,iVBORw0KGgo=';
const isoMaisDias = (/** @type {number} */ dias) => {
  const data = new Date(AGORA + dias * 86400000);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
};

function criarMundoIntegracao() {
  const loja = new Map();
  const invoke = async (/** @type {string} */ comando, /** @type {Record<string, any>} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return loja.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { loja.set(args.nome, args.texto); return null; }
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-prova/runtime/opencode-workspaces/${args.id}`;
    return null;
  };
  /** @type {string[]} */
  const estagios = [];
  let sessaoCorrente = 'ses-antiga';
  const plano = {exams: [
    {id: 'prova-1', name: 'Prova 1 — Cálculo', date: isoMaisDias(3)},
    {id: 'prova-longe', name: 'Final — Cálculo', date: isoMaisDias(20)},
  ], tasks: [], notes: '', examDismissedOn: ''};
  const coletarTutor = async (/** @type {unknown} */ _contexto, {instrucoes: pedido = ''} = {}) => {
    if (pedido.includes('Generate 3 distinct exam questions')) {
      estagios.push('questions');
      return '{"questions":["Calcule a derivada de x^2.","Enuncie o teorema do valor intermediário."]}';
    }
    if (pedido.includes('Solve the frozen questions')) { estagios.push('key'); return '{"key":["2x","enunciado"]}'; }
    if (pedido.includes('Compare the image of the student submission')) {
      estagios.push('grade');
      return '{"grade":[{"correct":true,"feedback":"certo","errorKind":"none"},{"correct":false,"feedback":"rever o teorema","errorKind":"concept"}]}';
    }
    throw new Error(`pedido inesperado ao tutor da prova: ${pedido.slice(0, 60)}`);
  };
  const estudo = criarMetodosEstudo({
    invoke, nucleos, ajudantes,
    agora: () => AGORA,
    cursoAtual: () => ({id: 'curso-b1', name: 'Cálculo'}),
    sessaoAtual: () => ({sessionId: sessaoCorrente, conversationId: sessaoCorrente}),
    planoAtual: () => plano,
    salvarSimulado: async () => ({path: '/iso/simulado.pdf', name: 'simulado.pdf'}),
    coletarTutor,
    capturarTela: async () => DATA_URL,
    dadosIniciais: () => null,
    caminhosAutorizados: () => [],
    livrosIds: async () => [],
  });
  const posts = [];
  const tutor = criarMetodosTutor({
    tutorLigado: () => true,
    registrarReal: () => {}, registrarChamada: () => {},
    stubNomeado: () => async () => { throw new Error('stub'); },
    garantirTutor: async () => {},
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ caminho, /** @type {any} */ corpo) => {
      posts.push(`${metodo} ${caminho}`);
      if (metodo === 'POST' && caminho === '/api/session') return {status: 200, payload: {data: {id: corpo?.id || 'ses_prova_fake'}}};
      return {status: 200, payload: {}};
    },
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => ({}),
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: () => ({}),
    tradutorTutor: {},
    emitirParaRenderer: () => {},
    invoke,
    sessaoAtualTutor: async () => ({id: sessaoCorrente}),
    trocarSessaoAtual: (/** @type {any} */ descritor) => { sessaoCorrente = descritor.id; },
    abrirRodadaProva: async (/** @type {string} */ examId) => { await estudo.abrirRodada(examId); },
    capasDeSessao: () => [],
    dirCasca: () => '/iso',
    tutorBinario: () => '',
  });
  return {estudo, tutor, estagios, posts, sessao: () => sessaoCorrente};
}

test('B8#10: sessão com roundExamId abre a rodada, gera itens do tutor, captura e corrige', async () => {
  const mundo = criarMundoIntegracao();
  const dados = await mundo.tutor.newSession({roundExamId: 'prova-1'});
  assert.match(dados.session, /\/conversations\/opencode-[0-9a-f-]{36}\.json$/, 'sessão = caminho absoluto do descritor, como a fiel');
  assert.notEqual(mundo.sessao(), 'ses-antiga');
  assert.ok(mundo.posts.includes('POST /api/session'));

  const aberta = await mundo.estudo.metodos.examRound('view');
  assert.equal(aberta.phase, 'Tentando');
  assert.equal(aberta.exam.id, 'prova-1');
  assert.equal(aberta.pdf, undefined);
  assert.equal(aberta.grade, undefined);

  const gerada = await mundo.estudo.metodos.examRound('generate');
  assert.deepEqual(gerada.questions, ['Calcule a derivada de x^2.', 'Enuncie o teorema do valor intermediário.']);
  assert.equal(gerada.pdf.path, '/iso/simulado.pdf');
  assert.deepEqual(mundo.estagios, ['questions']);

  const capturada = await mundo.estudo.metodos.examRound('capture');
  assert.deepEqual(capturada.captures, [DATA_URL]);

  const entregue = await mundo.estudo.metodos.examRound('submit');
  assert.equal(entregue.phase, 'Entregue');
  assert.equal(entregue.grade, undefined);

  const corrigida = await mundo.estudo.metodos.examRound('grade');
  assert.equal(corrigida.grade.length, 2);
  assert.equal(corrigida.grade[0].correct, true);
  assert.equal(corrigida.grade[1].errorKind, 'concept');
  assert.deepEqual(mundo.estagios, ['questions', 'key', 'grade']);
});

test('B8#10: rodada fica escopada à sessão nova e a captura tem teto de 4 páginas', async () => {
  const mundo = criarMundoIntegracao();
  await mundo.tutor.newSession({roundExamId: 'prova-1'});
  await mundo.estudo.metodos.examRound('generate');
  let visao = null;
  for (let pagina = 0; pagina < 4; pagina++) visao = await mundo.estudo.metodos.examRound('capture');
  assert.equal(visao.captures.length, 4);
  await assert.rejects(() => mundo.estudo.metodos.examRound('capture'), /4 páginas capturadas/);

  const outra = criarMetodosEstudo({
    invoke: async (/** @type {string} */ comando, /** @type {Record<string, any>} */ args = {}) => {
      void comando; void args; return null;
    },
    nucleos, ajudantes, agora: () => AGORA,
    cursoAtual: () => ({id: 'curso-b1', name: 'Cálculo'}),
    sessaoAtual: () => ({sessionId: 'ses-outra', conversationId: 'ses-outra'}),
    planoAtual: () => ({exams: [{id: 'prova-1', name: 'Prova 1', date: isoMaisDias(3)}], tasks: [], notes: '', examDismissedOn: ''}),
    salvarSimulado: async () => ({path: '/iso/simulado.pdf', name: 'simulado.pdf'}),
    capturarTela: async () => DATA_URL,
    dadosIniciais: () => null,
  });
  assert.equal(await outra.metodos.examRound('view'), null);
});

test('B8#10: prova fora da janela de oferta não abre rodada (erro nomeado)', async () => {
  const mundo = criarMundoIntegracao();
  await assert.rejects(
    () => mundo.tutor.newSession({roundExamId: 'prova-longe'}),
    /rodada não está disponível/,
  );
});
