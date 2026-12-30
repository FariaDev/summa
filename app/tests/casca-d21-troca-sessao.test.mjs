// @ts-check
/* Regressão D21 do #24: com o tutor desligado, `newSession`/`openSession`
   fazem a criação/troca local como a 1.5.3 (`session-library-host.cjs`);
   `err.opencode.notFound` aparece só no voo do `connect` que o renderer
   chama em seguida. Fakes nomeados em memória, sem servidor e sem Tauri. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';
import {criarConversaNativa} from '../casca-real/loja-conversa.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';

const DIR_D21 = '/tmp/casca-teste-d21';
const CURSO_D21 = 'curso-b1';
const UUID_D21_A = '11111111-1111-4111-8111-111111111111';
const UUID_D21_B = '22222222-2222-4222-8222-222222222222';
const ERRO_OPENCODE_AUSENTE = {key: 'err.opencode.notFound', args: {}};

/** @param {string} id @param {number} started @param {string} preview @param {any[]} [messages] */
function descritorD21(id, started, preview, messages = []) {
  const nome = `opencode-${id}.json`;
  const caminho = `${DIR_D21}/conversations/${nome}`;
  const descritor = {
    ...criarConversaNativa({id, engine: 'opencode', courseId: CURSO_D21, started, preview}),
    nativeSessionId: `ses_${id.slice(0, 4)}`,
    nativeEstablished: true,
  };
  if (messages.length) descritor.messages = messages;
  return {nome, caminho, texto: JSON.stringify(descritor)};
}

/** @param {any[]} mensagens @returns {string[]} */
function textosDasMensagens(mensagens) {
  return mensagens.flatMap((mensagem) => Array.isArray(mensagem?.content) ? mensagem.content : [])
    .filter((parte) => parte?.type === 'text')
    .map((parte) => String(parte.text || ''));
}

/** Mundo mínimo do tutor desligado: loja nativa e estado em memória. */
function mundoTutorDesligadoD21() {
  const primeira = descritorD21(UUID_D21_A, 1000, 'primeira');
  const segunda = descritorD21(UUID_D21_B, 2000, 'segunda', [
    {role: 'user', content: [{type: 'text', text: 'pergunta local'}], timestamp: 2001},
  ]);
  /** @type {Map<string, string>} */
  const conversas = new Map([[primeira.nome, primeira.texto], [segunda.nome, segunda.texto]]);
  /** @type {Record<string, any>} */
  const estado = {
    courseId: CURSO_D21, activeCourseId: CURSO_D21, session: primeira.caminho,
    courseStates: {[CURSO_D21]: {session: primeira.caminho, sessions: [
      {path: primeira.caminho, started: 1000, preview: 'primeira'},
      {path: segunda.caminho, started: 2000, preview: 'segunda'},
    ]}},
  };
  /** @type {Array<{metodo: string, rota: string}>} */
  const chamadasTutor = [];
  /** @type {string[]} */
  const garantiasTutor = [];
  /** @type {string[]} */
  const trocasSessao = [];
  /** @type {Record<string, any> | null} */
  let sessaoAtual = null;

  async function invokeConversasFake(/** @type {string} */ comando, /** @type {any} */ args = {}) {
    if (comando === 'casca_conversa_ler') return conversas.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      conversas.set(String(args.nome || ''), String(args.texto || ''));
      return `${DIR_D21}/conversations/${String(args.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_tutor_pasta_conversa') return `${DIR_D21}/runtime/opencode-workspaces/${String(args.id || '')}`;
    return undefined;
  }

  async function tutorHttpProibidoFake(/** @type {string} */ metodo, /** @type {string} */ rota) {
    chamadasTutor.push({metodo, rota});
    throw new Error(`tutorHttp chamado sem OpenCode: ${metodo} ${rota}`);
  }

  async function garantirTutorProibidoFake() {
    garantiasTutor.push('garantirTutor');
    throw new Error('garantirTutor chamado sem OpenCode');
  }

  function trocarSessaoAtualFake(/** @type {Record<string, any>} */ descritor) {
    sessaoAtual = descritor;
    trocasSessao.push(String(descritor?.path || ''));
  }

  const metodos = criarMetodosTutor({
    tutorLigado: () => false,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => undefined,
    garantirTutor: garantirTutorProibidoFake,
    tutorHttp: tutorHttpProibidoFake,
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => [],
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: () => ({}),
    tradutorTutor: {ocupado: () => false},
    emitirParaRenderer: () => {},
    invoke: invokeConversasFake,
    tutorBinario: () => '',
    dirCasca: () => DIR_D21,
    cursoDoPrompt: () => CURSO_D21,
    lerEstado: () => estado,
    aplicarEstado: (/** @type {Record<string, any>} */ patch) => { Object.assign(estado, patch); },
    gravarEstado: async () => {},
    sessaoAtualTutor: async () => sessaoAtual,
    trocarSessaoAtual: trocarSessaoAtualFake,
    capasDeSessao: () => [],
  });
  return {metodos, estado, conversas, chamadasTutor, garantiasTutor, trocasSessao,
    caminhoInicial: primeira.caminho, caminhoSegunda: segunda.caminho,
    sessaoAtual: () => sessaoAtual};
}

/** @param {string} caminho @returns {string} */
function nomeDoCaminhoD21(caminho) {
  return caminho.slice(caminho.lastIndexOf('/') + 1);
}

async function assertConnectRecusaOpenCode(/** @type {Record<string, any>} */ metodos) {
  await assert.rejects(() => metodos.connect(), (/** @type {Error} */ erro) => {
    assert.deepEqual(parseMessage(erro.message), ERRO_OPENCODE_AUSENTE);
    return true;
  });
}

test('D21: newSession desligado cria e troca a sessão local; a recusa nomeada vem no connect', async () => {
  const mundo = mundoTutorDesligadoD21();
  const quantidadeAntes = mundo.conversas.size;
  const carga = await mundo.metodos.newSession({});
  assert.match(carga.session, /\/conversations\/opencode-[0-9a-f-]{36}\.json$/);
  assert.notEqual(carga.session, mundo.caminhoInicial);
  assert.equal(mundo.estado.session, carga.session);
  assert.equal(mundo.estado.courseStates[CURSO_D21].session, carga.session);
  assert.equal(mundo.sessaoAtual()?.path, carga.session);
  assert.equal(mundo.conversas.size, quantidadeAntes + 1);
  assert.equal(mundo.conversas.has(nomeDoCaminhoD21(carga.session)), true);
  assert.deepEqual(carga.models, []);
  assert.equal(carga.contextUsage, null);
  assert.deepEqual(mundo.garantiasTutor, []);
  assert.deepEqual(mundo.chamadasTutor, []);
  await assertConnectRecusaOpenCode(mundo.metodos);
});

test('D21: openSession desligado troca a corrente e relê o histórico local; a recusa nomeada vem no connect', async () => {
  const mundo = mundoTutorDesligadoD21();
  const carga = await mundo.metodos.openSession(mundo.caminhoSegunda);
  assert.equal(carga.session, mundo.caminhoSegunda);
  assert.equal(mundo.estado.session, mundo.caminhoSegunda);
  assert.equal(mundo.estado.courseStates[CURSO_D21].session, mundo.caminhoSegunda);
  assert.equal(mundo.sessaoAtual()?.path, mundo.caminhoSegunda);
  assert.deepEqual(textosDasMensagens(carga.messages), ['pergunta local']);
  assert.deepEqual(carga.models, []);
  assert.equal(carga.contextUsage, null);
  assert.deepEqual(mundo.garantiasTutor, []);
  assert.deepEqual(mundo.chamadasTutor, []);
  await assertConnectRecusaOpenCode(mundo.metodos);
});

test('D21: engine inválido continua recusando antes de criar ou trocar a sessão', async () => {
  const mundo = mundoTutorDesligadoD21();
  const quantidadeAntes = mundo.conversas.size;
  await assert.rejects(
    () => mundo.metodos.newSession({engine: 'claude'}),
    /new-session: recebido engine "claude"; esperado "opencode" ou null\./,
  );
  assert.equal(mundo.estado.session, mundo.caminhoInicial);
  assert.equal(mundo.estado.courseStates[CURSO_D21].session, mundo.caminhoInicial);
  assert.equal(mundo.conversas.size, quantidadeAntes);
  assert.deepEqual(mundo.trocasSessao, []);
});

test('D21: alocarCaminho cria o descritor sem trocar a corrente', async () => {
  const mundo = mundoTutorDesligadoD21();
  const quantidadeAntes = mundo.conversas.size;
  const carga = await mundo.metodos.newSession({alocarCaminho: true});
  assert.match(carga.session, /\/conversations\/opencode-[0-9a-f-]{36}\.json$/);
  assert.notEqual(carga.session, mundo.caminhoInicial);
  assert.equal(mundo.estado.session, mundo.caminhoInicial);
  assert.equal(mundo.estado.courseStates[CURSO_D21].session, mundo.caminhoInicial);
  assert.equal(mundo.sessaoAtual(), null);
  assert.equal(mundo.conversas.size, quantidadeAntes + 1);
  assert.equal(mundo.conversas.has(nomeDoCaminhoD21(carga.session)), true);
});
