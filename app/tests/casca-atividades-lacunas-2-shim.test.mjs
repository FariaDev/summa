// @ts-check
/* Fiação no shim-boot:
   - escopo: saveConfig (stopBridge, `desk/src/boot-ipc-host.mts:153` →
     `desk/tutor-bridge-host.cjs:109-110`) invalida o escopo e o scopeRef antigo
     não volta a valer (`desk/activity-host.cjs:40-53,215`);
   - `piece-inspect`: MISSING/BAD_INPUT e entradas desconhecidas
     (`desk/activity-host.cjs:198-214`), usando `pickPieceViewPayload`/
     `normalizeSpec` (`desk/activity-piece.cjs:53-55`) e `store.list`/`read`. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {daTela} from './apoio-conversa-na-tela.mjs';

const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); v.marcar(0, "atual"); }',
  alternativeMarkdown: 'Busca linear passo a passo',
};

function estadoCurso() {
  return {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: 'tutor/ses_local_1',
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
    courseStates: {},
    free: {activeId: '', sessions: {}, workspaces: {}},
    quadro: {},
  };
}

const medidorFalso = {
  consoleMessages: [],
  altura: 400,
  /** @param {any} _spec @param {string} [_tema] @param {number} [_largura] */
  async medir(_spec, _tema, _largura) {
    return {
      previaId: 'prv-fake0123', height: this.altura,
      errors: this.consoleMessages.filter((m) => m.level === 'error').map((m) => m.text),
      consoleMessages: this.consoleMessages,
    };
  },
  async medirAlturas() { return {heights: [[360, 400]], consoleMessages: this.consoleMessages}; },
  montarDocumento: () => '<html></html>',
  montarDocumentoEstatico: () => '<html></html>',
  specDaPrevia: () => null,
};

test('shim-boot: saveConfig invalida o escopo e piece-inspect recusa MISSING/BAD_INPUT/entradas desconhecidas', async () => {
  let estadoJson = JSON.stringify(estadoCurso());
  let configAtual = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake({runtime: '/sintetico'});
  const documentos = [];
  /** @type {Promise<void> | null} segura o servidor do tutor para manter um connect em voo */
  let servidorPreso = null;
  const respostas = new Map();
  /** @type {Map<string, (evento: any) => void>} */
  const ouvintesTauri = new Map();
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__summaMedidorPrevia = medidorFalso;
  globalThis.__summaImpressora = {
    async medirFolha() { return 200; },
    /** @param {string} _documentoHtml @param {any} alvo */
    async imprimir(_documentoHtml, alvo) {
      return {data: 'QUJD', mimeType: 'image/png', width: alvo.largura, height: alvo.altura};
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
      if (comando === 'casca_atividade_doc_gravar') { documentos.push(`${args.id}-v${args.versao}`); return null; }
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_mesa_responder') { respostas.set(args.id, args.resultado); return null; }
      if (comando === 'casca_tutor_http') { if (servidorPreso) await servidorPreso; return {status: 200, payload: []}; }
      if (comando === 'casca_lado_prova') return '';
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar' || comando === 'casca_curso_notas_listar' || comando === 'casca_livros_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      return undefined;
    },
  };
  await import('../casca-real/shim-boot.mjs?atividades-lacunas-2-shim');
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

  /* Escopo: saveConfig invalida (stopBridge fiel) e o scopeRef anterior morre. */
  const antes = await desk.activityScope();
  await desk.saveConfig(config);
  const depois = await desk.activityScope();
  assert.notEqual(depois.scopeRef, antes.scopeRef,
    'saveConfig invalida o escopo (activity-host.cjs:40-53,215; boot-ipc-host.mts:153; tutor-bridge-host.cjs:109-110)');
  await assert.rejects(
    desk.activityPublishPreview({scopeRef: antes.scopeRef, previaId: 'prv-naoexiste12'}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === 'A sessão mudou; reabra a atividade.',
    'scopeRef anterior ao saveConfig não volta a valer (activity-host.cjs:49-52,141)',
  );

  /* Um `stopBridge` só (`tutor-bridge-host.cjs:104-110`): cancelar a chamada ao
     tutor (`tutor-session-ipc.cjs:101-109`) também derruba o escopo. */
  let soltarServidor = () => {};
  servidorPreso = new Promise((resolver) => { soltarServidor = () => resolver(undefined); });
  const antesDoCancelamento = await desk.activityScope();
  const connectCancelado = desk.connect().catch(() => null);
  assert.equal(await desk.connectCancel(), true, 'havia um connect em voo para cancelar');
  const depoisDoCancelamento = await desk.activityScope();
  assert.notEqual(depoisDoCancelamento.scopeRef, antesDoCancelamento.scopeRef, 'connectCancel passa pelo stopBridge e invalida o escopo');
  servidorPreso = null;
  soltarServidor();
  await connectCancelado;

  /* piece-inspect: publica uma peça e inspeciona por id, inline e com erros fiéis. */
  const publicado = await despachar({id: 'pedido-peca-ok', kind: 'piece-publish', ...PECA_OK, toolCallId: 'tc-ok'});
  assert.equal(publicado.published, true, `peça publicou: ${JSON.stringify(publicado)}`);
  assert.match(String(publicado.id), /^act-/);

  const porId = await despachar({id: 'pedido-inspect-id', kind: 'piece-inspect', pecaId: publicado.id, entradas: {alvo: '9'}});
  assert.equal(porId.viewed, true, `inspect por id: ${JSON.stringify(porId)}`);
  assert.equal(porId.passos, 1);
  assert.equal(porId.pecaId, publicado.id);

  const inline = await despachar({id: 'pedido-inspect-inline', kind: 'piece-inspect', peca: PECA_OK, entradas: {alvo: '7'}});
  assert.equal(inline.viewed, true, `inspect inline: ${JSON.stringify(inline)}`);
  assert.equal(inline.passos, 1);
  assert.equal('pecaId' in inline, false, 'inline não devolve pecaId (activity-host.cjs:213)');

  const desconhecida = await despachar({
    id: 'pedido-inspect-extra', kind: 'piece-inspect', pecaId: publicado.id, entradas: {alvo: '9', extra: '1'},
  });
  assert.equal(desconhecida.error, 'entradas inválido: recebido "extra"; esperado alvo',
    'entrada não declarada recusa BAD_INPUT com invalidValue (activity-host.cjs:209-211)');
  assert.equal(desconhecida.viewed, undefined, 'entrada desconhecida não roda o roteiro');

  const ausente = await despachar({id: 'pedido-inspect-ausente', kind: 'piece-inspect', pecaId: 'act-naoexiste1'});
  assert.equal(ausente.error, 'pecaId inválido: recebido "act-naoexiste1"; esperado peça do Quadro nesta conversa',
    'peça ausente é MISSING com invalidValue (activity-host.cjs:203-206)');

  const semEntradas = await despachar({id: 'pedido-inspect-inline-extra', kind: 'piece-inspect', peca: {...PECA_OK, entradas: {}}, entradas: {alvo: '9'}});
  assert.equal(semEntradas.error, 'entradas inválido: recebido "alvo"; esperado sem entradas',
    'peça sem entradas declaradas recusa qualquer override (activity-host.cjs:209-211)');
});
