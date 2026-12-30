// @ts-check
/* Fiação do shim-boot para a guarda (`activity-host.cjs:114`), o id sintético
   da prévia (`activity-host.cjs:147,161`) e a revisão de peça pelo tutor
   (`activity-host.cjs:121-129`; `activity-store.cjs:474-529`): a prévia limpa
   publica em `previa:<id>`; o pedido MCP sem toolCallId reivindica o id do
   `session.tool.called` do SSE (`opencode-activity-calls.cjs:39-68`); o
   `piece-publish` com `pecaId` revisa o mesmo item e leva o estado filtrado.
   Shim real em Node, invoke e medidor falsos. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {daTela} from './apoio-conversa-na-tela.mjs';

const PECA_BASE = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); v.marcar(0, "atual"); k.linha(2, "compara"); }',
  alternativeMarkdown: 'Busca linear passo a passo',
};
const SPEC_COMUM = {title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some', html: '<p>1</p>', css: '', js: ''};

function estadoCurso() {
  return {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: 'tutor/ses_local_1',
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
    courseStates: {}, free: {activeId: '', sessions: {}, workspaces: {}}, quadro: {},
  };
}

const medidorFalso = {
  consoleMessages: [],
  altura: 400,
  async medir() {
    return {
      previaId: 'prv-fakeshim12', height: this.altura,
      errors: this.consoleMessages.filter((m) => m.level === 'error').map((m) => m.text),
      consoleMessages: this.consoleMessages,
    };
  },
  async medirAlturas() { return {heights: [[360, 400]], consoleMessages: this.consoleMessages}; },
  montarDocumento: () => '<html></html>',
  montarDocumentoEstatico: () => '<html></html>',
  specDaPrevia: () => null,
};

test('shim-boot: prévia em previa:…, identidade MCP pelo SSE e revisão de peça com estado', async () => {
  let estadoJson = JSON.stringify(estadoCurso());
  let configAtual = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake({runtime: '/sintetico'});
  const documentos = new Map();
  const respostas = new Map();
  /** @type {Map<string, (evento: any) => void>} */
  const ouvintesTauri = new Map();
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__summaMedidorPrevia = medidorFalso;
  globalThis.__summaImpressora = {
    /** @param {string} _html @param {any} _alvo */
    async imprimir(_html, _alvo) {
      return {data: 'QUJD', mimeType: 'image/png', width: 360, height: 400};
    },
  };
  // @ts-ignore seam do teste: eventos Tauri
  globalThis.__TAURI__ = {
    event: {
      listen: (/** @type {string} */ canal, /** @type {(evento: any) => void} */ cb) => {
        ouvintesTauri.set(canal, cb);
        return Promise.resolve(() => {});
      },
    },
  };
  // @ts-ignore seam do teste: invoke dos comandos Rust
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: true, tutorReal: false, tutorBinario: 'fake-de-teste', capturarDisponivel: false, systemLocale: 'pt-BR'};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: JSON.parse(JSON.stringify(configAtual)), vault_existe: false};
      if (comando === 'casca_config_gravar') { configAtual = JSON.parse(args.configJson); return {ok: true}; }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
      if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
      if (comando === 'casca_atividade_doc_gravar') { documentos.set(`${args.id}-v${args.versao}`, args.html); return null; }
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_mesa_responder') { respostas.set(args.id, args.resultado); return null; }
      if (comando === 'casca_tutor_http') return {status: 200, payload: []};
      if (comando === 'casca_lado_prova') return '';
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar' || comando === 'casca_curso_notas_listar' || comando === 'casca_livros_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      return undefined;
    },
  };
  await import('../casca-real/shim-boot.mjs?peca-guarda-revisao-fiel-shim');
  const desk = globalThis.window.desk;
  const init = await desk.init().catch(() => null);
  const config = init?.config || {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  await desk.settings({}).catch(() => {});
  const ouvinte = ouvintesTauri.get('casca-mesa-pedido');
  assert.ok(ouvinte, 'o executor escutou casca-mesa-pedido no boot');

  async function despachar(/** @type {any} */ pedido) {
    respostas.delete(pedido.id);
    ouvinte({payload: await daTela(desk, pedido)});
    const inicio = Date.now();
    while (!respostas.has(pedido.id) && Date.now() - inicio < 4000) {
      await new Promise((resolver) => setTimeout(resolver, 10));
    }
    assert.ok(respostas.has(pedido.id), `o executor respondeu ao pedido ${pedido.id}`);
    return respostas.get(pedido.id);
  }
  async function sse(/** @type {any} */ quadro) {
    const escutar = ouvintesTauri.get('casca-tutor-sse');
    assert.ok(escutar, 'o shim escutou casca-tutor-sse no boot');
    escutar({payload: quadro});
    await new Promise((resolver) => setTimeout(resolver, 5));
  }
  const itensLoja = () => lojaAtividades.todosItens();
  const estadosLoja = (item) => lojaAtividades.estadoItens(item.conversationId);

  medidorFalso.consoleMessages = [];
  const previa = await despachar({id: 'pedido-previa-guarda', kind: 'activity-preview', spec: {...SPEC_COMUM}});
  assert.ok(previa.activity && previa.activity.id, 'prévia limpa publica na chamada');
  const itemPrevia = itensLoja().find((/** @type {any} */ n) => n.id === previa.activity.id);
  assert.equal(itemPrevia.toolCallId, 'previa:prv-fakeshim12', 'o id sintético da prévia vale como toolCallId');

  await sse({type: 'session.tool.input.started', data: {id: 'call-sse-1', name: 'mesa_criar_peca'}});
  await sse({type: 'session.tool.called', data: {id: 'call-sse-1', input: PECA_BASE}});
  const peca1 = await despachar({id: 'pedido-peca-sse', kind: 'piece-publish', ...PECA_BASE, toolCallId: '', callRef: 'opencode-test'});
  assert.equal(peca1.published, true, `peça publicou: ${JSON.stringify(peca1)}`);
  const item1 = itensLoja().find((/** @type {any} */ n) => n.id === peca1.id);
  assert.equal(item1.toolCallId, 'call-sse-1', 'o id do session.tool.called é reivindicado pelo hash dos argumentos');
  assert.equal(item1.pieceCallId, 'call-sse-1');

  const escopo = await desk.activityScope();
  await desk.activityStateSave({
    id: item1.id, version: item1.version, hash: item1.hash, scopeRef: escopo.scopeRef,
    state: {values: {passo: 4, entradas: {alvo: '9', removida: 'x'}}, attempt: null},
  });
  const revisada = await despachar({
    id: 'pedido-peca-revisao', kind: 'piece-publish', ...PECA_BASE,
    titulo: 'Busca revisada', entradas: {alvo: PECA_BASE.entradas.alvo},
    pecaId: item1.id, toolCallId: 'call-sse-2', callRef: 'opencode-test-2',
  });
  assert.equal(revisada.published, true, `revisão publicou: ${JSON.stringify(revisada)}`);
  assert.equal(revisada.id, item1.id, 'pecaId revisa o mesmo item');
  assert.equal(revisada.version, 2);
  const itens = itensLoja().filter((/** @type {any} */ n) => n.id === item1.id);
  assert.equal(itens.length, 2, 'a versão anterior fica preservada');
  const item2 = itens.find((/** @type {any} */ n) => n.version === 2);
  assert.equal(item2.pieceCallId, 'call-sse-1', 'pieceCallId é carregado da versão anterior');
  assert.equal(lojaAtividades.specDeItem(item2).peca.titulo, 'Busca revisada',
    'spec revisado em docs/<id>-v2.json (activity-store.cjs:8,499)');
  const estadosRevisao = estadosLoja(item2);
  assert.deepEqual(estadosRevisao[`${item2.id}@2@${item2.hash}`],
    {state: {values: {passo: 1, entradas: {alvo: '9'}}}, updatedAt: estadosRevisao[`${item1.id}@1@${item1.hash}`].updatedAt},
    'estado revisado em state.json: {state,updatedAt} (activity-store.cjs:495-496,541-542,556)');
  assert.ok(documentos.has(`${item2.id}-v2`), 'documento da revisão foi gravado');

  const inexistente = await despachar({
    id: 'pedido-peca-revisao-ausente', kind: 'piece-publish', ...PECA_BASE,
    pecaId: 'act-naoexiste1', toolCallId: 'call-sse-3',
  });
  assert.equal(inexistente.error, 'atividade de revisão não encontrada nesta sessão.');

  const comum1 = await despachar({
    id: 'pedido-comum-1', kind: 'activity-publish', ...SPEC_COMUM, toolCallId: 'call-a1',
  });
  assert.equal(comum1.published, true);
  const comum2 = await despachar({
    id: 'pedido-comum-2', kind: 'activity-publish', ...SPEC_COMUM, title: 'Contador v2',
    activityId: comum1.id, toolCallId: 'call-a2',
  });
  assert.equal(comum2.published, true, `revisão comum publicou: ${JSON.stringify(comum2)}`);
  assert.equal(comum2.id, comum1.id);
  assert.equal(comum2.version, 2);
});
