// @ts-check
/* Lacunas 3 — textos marcados × já renderizados (RESULTADO-ATIVIDADES-ERROS-FIEL §3 nº 20):
   a 1.5.3 lança mensagens marcadas (`message`/`uiMsg`) e a ponte traduz com
   `tutorText` no idioma do tutor (`desk/activity-bridge.cjs:341`;
   `desk/language-host.cjs:48`; teste de regressão #43 em
   `desk/tests/activity-bridge.test.mjs:319-340`), enquanto o renderer traduz
   pelo catálogo da UI (`desk/src/i18n.mjs:258-262`;
   `desk/src/activity.mjs:266-270`). O porte pré-localiza pelo idioma da UI;
   quando o idioma do tutor difere do da tela, o tutor recebe o texto errado. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {daTela} from './apoio-conversa-na-tela.mjs';

const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); }',
  alternativeMarkdown: 'Busca linear passo a passo',
};
const PECA_BLOQUEANTE = {...PECA_OK, codigo: ['x'], roteiro: 'function (k, e) { k.linha(9, "fora"); }'};
const SPEC_OK = {
  title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some',
  html: '<p>1</p>', css: '', js: '',
};

function estadoCurso({uiLanguage, tutorLanguage}) {
  return {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: 'tutor/ses_local_1',
    uiLanguage, tutorLanguage,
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
      previaId: 'prv-texto0123', height: this.altura,
      errors: this.consoleMessages.filter((m) => m.level === 'error').map((m) => m.text),
      consoleMessages: this.consoleMessages,
    };
  },
  montarDocumento: () => '<html></html>',
  montarDocumentoEstatico: () => '<html></html>',
  specDaPrevia: () => null,
};

async function subirCasca({sufixo, uiLanguage, tutorLanguage}) {
  let estadoJson = JSON.stringify(estadoCurso({uiLanguage, tutorLanguage}));
  let configAtual = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake({runtime: '/sintetico'});
  const respostas = new Map();
  /** @type {Map<string, (evento: any) => void>} */
  const ouvintesTauri = new Map();
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__summaMedidorPrevia = medidorFalso;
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
      if (comando === 'casca_atividade_doc_gravar') return null;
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
  await import(`../casca-real/shim-boot.mjs?atividades-lacunas-3-textos-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init().catch(() => null);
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
  return {desk, despachar};
}

test('textos: tutor recebe o erro no idioma do tutor e o renderer no idioma da UI (activity-bridge.cjs:341; language-host.cjs:48; i18n.mjs:258-262)', async () => {
  const ptUiEnTutor = await subirCasca({sufixo: 'pt-ui-en-tutor', uiLanguage: 'pt-BR', tutorLanguage: 'en'});
  const atividade = await ptUiEnTutor.despachar({
    id: 'pedido-ativ-texto', kind: 'activity-publish',
    ...SPEC_OK, title: 5, toolCallId: 'tc-texto-atividade',
  });
  assert.equal(atividade.error, 'Activity: title received 5; expected string(1..160).',
    'tutor em inglês recebe o err.activity.field traduzido (language-host.cjs:48; activity-bridge.cjs:341)');
  const pecaCampo = await ptUiEnTutor.despachar({
    id: 'pedido-peca-campo', kind: 'piece-publish', ...PECA_OK, titulo: undefined, toolCallId: 'tc-texto-peca',
  });
  assert.equal(pecaCampo.error, 'Activity: title received undefined; expected string(1..160).',
    'criar_peca: erro de campo no idioma do tutor');
  const pecaBloqueada = await ptUiEnTutor.despachar({
    id: 'pedido-peca-bloq', kind: 'piece-publish', ...PECA_BLOQUEANTE, toolCallId: 'tc-texto-bloq',
  });
  assert.equal(pecaBloqueada.error, 'The piece was not published due to a blocking warning: linha 9 fora do código; o código vai de 1 a 1',
    'pieceBlocked no idioma do tutor; o motivo vem do documento/kit no idioma da UI (boot-host.mts:259)');
  const escopo = await ptUiEnTutor.desk.activityScope();
  await assert.rejects(
    ptUiEnTutor.desk.activityRead({id: 'act-naoexiste1', version: 1, scopeRef: escopo.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === 'atividade ou versão não encontrada.',
    'o renderer/UI continua em pt-BR (o preload/renderer traduz a mensagem marcada pelo catálogo da UI)',
  );

  const enUiPtTutor = await subirCasca({sufixo: 'en-ui-pt-tutor', uiLanguage: 'en', tutorLanguage: 'pt-BR'});
  const atividadePt = await enUiPtTutor.despachar({
    id: 'pedido-ativ-texto-pt', kind: 'activity-publish',
    ...SPEC_OK, title: 5, toolCallId: 'tc-texto-atividade-pt',
  });
  assert.equal(atividadePt.error, 'Atividade: title recebeu 5; esperado string(1..160).',
    'tutor em português recebe o catálogo pt-BR mesmo com a UI em inglês');
  const pecaCampoPt = await enUiPtTutor.despachar({
    id: 'pedido-peca-campo-pt', kind: 'piece-publish', ...PECA_OK, titulo: undefined, toolCallId: 'tc-texto-peca-pt',
  });
  assert.equal(pecaCampoPt.error, 'Atividade: title recebeu undefined; esperado string(1..160).');
  const pecaBloqueadaPt = await enUiPtTutor.despachar({
    id: 'pedido-peca-bloq-pt', kind: 'piece-publish', ...PECA_BLOQUEANTE, toolCallId: 'tc-texto-bloq-pt',
  });
  assert.equal(pecaBloqueadaPt.error, 'A peça não foi publicada por aviso bloqueante: line 9 outside the code; code spans lines 1 to 1',
    'pieceBlocked em pt-BR com o motivo do kit em inglês (idioma da UI, boot-host.mts:259)');
  const escopoEn = await enUiPtTutor.desk.activityScope();
  await assert.rejects(
    enUiPtTutor.desk.activityRead({id: 'act-naoexiste1', version: 1, scopeRef: escopoEn.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === 'activity or version not found.',
    'a UI em inglês segue em inglês nos canais do renderer',
  );
});