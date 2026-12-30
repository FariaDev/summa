// @ts-check
/* Fiação do shim-boot para os passos `checkPiece`/`inspect` do publicar peça
   (`desk/activity-host.cjs:92-115`; `desk/activity-preview.cjs:174-236`):
   `piece-publish` passa pelo `publish` da ponte (não valida antes do escopo),
   roda checkPiece/inspect sob o escopo de atividade e recusa console com o
   texto do catálogo fiel. Shim real em Node, invoke e medidor falsos. */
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
const PECA_BLOQUEANTE = {...PECA_OK, codigo: ['x'], roteiro: 'function (k, e) { k.linha(9, "fora"); }'};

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

/** Medidor falso nomeado: a janela oculta do WebKit vira este objeto no teste. */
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
  montarDocumento: () => '<html></html>',
  montarDocumentoEstatico: () => '<html></html>',
  specDaPrevia: () => null,
};

test('shim-boot: piece-publish valida e inspeciona sob o escopo, antes de gravar', async () => {
  let estadoJson = JSON.stringify(estadoCurso());
  let configAtual = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake({runtime: '/sintetico'});
  const documentos = [];
  const respostas = new Map();
  /** @type {Map<string, (evento: any) => void>} */
  const ouvintesTauri = new Map();
  /** @type {Map<string, {gate: Promise<void>, liberar: () => void, chegada: () => Promise<void>}>} */
  const travas = new Map();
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
      const trava = travas.get(comando);
      if (trava) {
        await trava.chegada();
        await trava.gate;
      }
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
      if (comando === 'casca_tutor_http') return {status: 200, payload: []};
      if (comando === 'casca_lado_prova') return '';
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar' || comando === 'casca_curso_notas_listar' || comando === 'casca_livros_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?peca-inspecao-fiel-shim`);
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

  let liberar = () => {};
  const gate = new Promise((resolver) => { liberar = resolver; });
  let chegou = () => {};
  const chegada = new Promise((resolver) => { chegou = resolver; });
  const trava = {gate, chegada: () => { chegou(); return Promise.resolve(); }, liberar: () => { travas.delete('casca_config_gravar'); liberar(); }};
  travas.set('casca_config_gravar', trava);
  const navegando = desk.saveConfig(config);
  await chegada;
  try {
    const duranteNav = await despachar({id: 'pedido-peca-nav', kind: 'piece-publish', ...PECA_BLOQUEANTE, toolCallId: 'tc-nav'});
    assert.equal(duranteNav.error, 'A sessão mudou; a atividade não foi publicada.',
      'em navegação a peça inválida cai na guarda, não em pieceBlocked antes do escopo');
    assert.equal(documentos.length, 0, 'nada foi gravado durante a navegação');
  } finally {
    trava.liberar();
    await navegando;
  }

  medidorFalso.consoleMessages = [{level: 'error', text: 'explodiu'}];
  const comErroConsole = await despachar({id: 'pedido-peca-console', kind: 'piece-publish', ...PECA_OK, toolCallId: 'tc-console'});
  assert.equal(comErroConsole.error, 'O quadro tem 1 erro(s) no console e não foi publicado: explodiu Corrija o html/js e rode a prévia de novo.');
  assert.equal(documentos.length, 0, 'erro de console recusa a publicação antes de gravar');

  medidorFalso.consoleMessages = [{level: 'log', text: 'ok'}];
  const publicado = await despachar({id: 'pedido-peca-ok', kind: 'piece-publish', ...PECA_OK, toolCallId: 'tc-ok'});
  assert.equal(publicado.published, true);
  assert.match(String(publicado.id), /^act-/);
  assert.ok(documentos.includes(`${publicado.id}-v1`), 'documento da peça gravado');
  const item = lojaAtividades.todosItens().find((/** @type {any} */ entrada) => entrada.id === publicado.id);
  assert.ok(item, 'peça indexada na loja fiel');
  assert.deepEqual(item.heights, [[360, 400]], 'guardada no item a altura medida pelo inspetor');

  medidorFalso.consoleMessages = [];
  const bloqueada = await despachar({id: 'pedido-peca-bloqueada', kind: 'piece-publish', ...PECA_BLOQUEANTE, toolCallId: 'tc-block'});
  assert.equal(bloqueada.error, 'A peça não foi publicada por aviso bloqueante: linha 9 fora do código; o código vai de 1 a 1');
});
