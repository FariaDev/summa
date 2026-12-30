// @ts-check
/* Reabertura 20/12 (D30/fix 473): produtor de `onTutorMaterial` — porte de
   `desk/boot-host.mts:389-417` (`materialEvent` + `prepareTutorMaterial`) e
   da validação da ponte do material (`desk/tutor-materials.cjs:9-48`).
   Unidade pelo produtor injetado (`tutor-material-shim.mjs`) e fiação real
   pelo shim (`criar_pdf` da ponte mesa → `pdf-create` → `onTutorMaterial` →
   `casca_mesa_responder`), nos dois ramos (Livre e matéria). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {criarProdutorTutorMaterial} from '../casca-real/tutor-material-shim.mjs';
import {ID_LIVRE} from '../casca-real/livre-shim.mjs';
import {draftModel, normalizeOptions} from '../casca-real/src/materials/model.mjs';
import {daTela} from './apoio-conversa-na-tela.mjs';

const HASH_TEMPLATE = 'material-2026-11-05.1';
const MD = '# Resumo\n\n$$x+1=2$$';
const ESCOPO_LIVRE = {courseId: ID_LIVRE, session: 'free-session:s1', freeSessionId: 's1'};
const ESCOPO_CURSO = {courseId: 'curso-b1', session: 'tutor/ses_local_1', freeSessionId: ''};
const MENSAGEM_PRONTO = 'Conteúdo pronto no diálogo de PDF. O usuário deve revisar e clicar em Salvar PDF e abrir. O arquivo PDF ainda não foi salvo.';

/** @param {(ctx: {estado: any, deps: any, eventos: any[], chamadas: any[][]}) => void} [ajustar] */
function montarProdutor(ajustar) {
  /** @type {any[]} */
  const eventos = [];
  /** @type {any[][]} */
  const chamadas = [];
  const estado = {escopo: ESCOPO_LIVRE, vigente: true, ultimo: null};
  const deps = {
    escopoAtual: () => estado.escopo,
    escopoVigente: () => estado.vigente,
    comMutacao: async (/** @type {() => Promise<any>} */ fn) => {
      chamadas.push(['mutacao']);
      return await fn();
    },
    conferirMaterial: async (/** @type {any} */ pedido) => {
      chamadas.push(['conferir', pedido]);
      return {markdown: pedido.markdown, diagnostics: [{kind: 'title', severity: 'info', code: 'title-deduped'}], blocking: [], message: '', templateHash: HASH_TEMPLATE};
    },
    ultimoModeloPdf: () => estado.ultimo,
    atualizarWorkspaceLivre: async (/** @type {string} */ id, /** @type {any} */ patch) => {
      chamadas.push(['workspace', id, patch]);
      return {id, title: 'Sessão livre', nativePath: 'free-session:s1', materials: [], promotion: null, rev: 2, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...patch};
    },
    payloadWorkspaceLivre: async (/** @type {any} */ registro) => {
      chamadas.push(['payload', registro]);
      return {kind: 'free', id: ID_LIVRE, sessionId: registro.id, title: registro.title, pdfDraft: registro.pdfDraft, materials: [], promotedCourseId: '', quadroOpen: ''};
    },
    prepararRascunhoCurso: async (/** @type {any} */ escopo, /** @type {any} */ pedido) => {
      chamadas.push(['curso', escopo, pedido]);
      return {id: 'draft-curso', title: String(pedido.title).trim(), markdown: pedido.markdown, ...draftModel({model: pedido.model, options: pedido.options, modelSource: pedido.modelSource})};
    },
    emitirEvento: (/** @type {any} */ escopo, /** @type {any} */ carga) => { eventos.push({escopo, carga}); },
    novoId: () => 'draft-1',
    idioma: () => 'pt-BR',
  };
  if (ajustar) ajustar({estado, deps, eventos, chamadas});
  return {produtor: criarProdutorTutorMaterial(deps), estado, deps, eventos, chamadas};
}

test('produtor (Livre): evento prepared com workspace/rascunho, modelo do pedido e retorno fiel', async () => {
  const {produtor, eventos, chamadas} = montarProdutor();
  const pedido = {title: 'Resumo', markdown: MD, modelo: 'lista', opcoes: {colunas: 'auto'}};
  const resultado = await produtor.preparar(pedido);
  const opcoes = normalizeOptions('lista', {colunas: 'auto'});
  const draft = {id: 'draft-1', title: 'Resumo', markdown: MD, model: 'lista', options: opcoes, modelSource: 'agent'};
  const workspace = {kind: 'free', id: ID_LIVRE, sessionId: 's1', title: 'Sessão livre', pdfDraft: draft, materials: [], promotedCourseId: '', quadroOpen: ''};
  assert.deepEqual(chamadas.find(([nome]) => nome === 'conferir'), ['conferir', {title: 'Resumo', markdown: MD}]);
  assert.deepEqual(chamadas.find(([nome]) => nome === 'workspace'), ['workspace', 's1', {pdfDraft: draft}]);
  assert.equal(eventos.length, 1);
  assert.deepEqual(eventos[0].carga, {
    status: 'prepared', draft, workspace,
    diagnostics: [{kind: 'title', severity: 'info', code: 'title-deduped'}], templateHash: HASH_TEMPLATE,
  });
  assert.deepEqual(resultado, {
    prepared: true, reviewRequired: true, title: 'Resumo', model: 'lista', options: opcoes,
    diagnostics: [{kind: 'title', severity: 'info', code: 'title-deduped'}], templateHash: HASH_TEMPLATE,
    message: MENSAGEM_PRONTO,
  });
});

test('produtor (Livre): sem modelo/opções no pedido usa o último da sessão (modelSource last)', async () => {
  const {produtor, estado, eventos} = montarProdutor(({estado}) => {
    estado.ultimo = {model: 'apostila', options: normalizeOptions('apostila', {equacoes: true})};
  });
  const resultado = await produtor.preparar({title: 'Aula', markdown: MD});
  const esperado = normalizeOptions('apostila', {equacoes: true});
  assert.equal(estado.ultimo.model, 'apostila');
  assert.equal(resultado.model, 'apostila');
  assert.equal(eventos[0].carga.draft.model, 'apostila');
  assert.equal(eventos[0].carga.draft.modelSource, 'last');
  assert.deepEqual(eventos[0].carga.draft.options, esperado);
  /* Pedido com outro modelo não herda as opções do último modelo. */
  const outro = montarProdutor(({estado: e}) => {
    e.ultimo = {model: 'apostila', options: normalizeOptions('apostila', {equacoes: true})};
  });
  const respostaOutro = await outro.produtor.preparar({title: 'Aula', markdown: MD, modelo: 'resumo'});
  assert.equal(respostaOutro.model, 'resumo');
  assert.deepEqual(respostaOutro.options, normalizeOptions('resumo', undefined));
});

test('produtor (matéria): rascunho no curso sem workspace no evento; resultado leva o título cru', async () => {
  const {produtor, eventos, chamadas} = montarProdutor(({estado}) => {
    estado.escopo = ESCOPO_CURSO;
  });
  const pedido = {title: '  Trigonometria  ', markdown: MD, modelo: 'resumo', opcoes: {regra: true}};
  const resultado = await produtor.preparar(pedido);
  const opcoes = normalizeOptions('resumo', {regra: true});
  const preparado = {id: 'draft-curso', title: 'Trigonometria', markdown: MD, model: 'resumo', options: opcoes, modelSource: 'agent'};
  const chamadaCurso = chamadas.find(([nome]) => nome === 'curso');
  assert.deepEqual(chamadaCurso, ['curso', ESCOPO_CURSO, {title: '  Trigonometria  ', markdown: MD, model: 'resumo', options: opcoes, modelSource: 'agent'}]);
  assert.equal(eventos.length, 1);
  assert.deepEqual(eventos[0].carga, {
    status: 'prepared', draft: preparado,
    diagnostics: [{kind: 'title', severity: 'info', code: 'title-deduped'}], templateHash: HASH_TEMPLATE,
  });
  assert.equal(Object.hasOwn(eventos[0].carga, 'workspace'), false);
  assert.equal(eventos[0].carga.draft.title, 'Trigonometria');
  assert.equal(resultado.title, '  Trigonometria  ');
  assert.equal(resultado.model, 'resumo');
  assert.deepEqual(resultado.options, opcoes);
});

test('produtor: pedido inválido vira o erro nomeado da ponte fiel (pt-BR e en)', async () => {
  const casos = [
    [{title: ' ', markdown: '# a'}, 'Pedido de PDF inválido: title recebeu " "; esperado string(1..120).'],
    [{title: 'T', markdown: ''}, 'Pedido de PDF inválido: markdown recebeu ""; esperado string(1..262144).'],
    [{title: 'T', markdown: '# a', modelo: 'cartaz'}, 'Pedido de PDF inválido: modelo recebeu "cartaz"; esperado lista|apostila|resumo|simulado|formulario|livre.'],
    [{title: 'T', markdown: '# a', modelo: 7}, 'Pedido de PDF inválido: modelo recebeu 7; esperado lista|apostila|resumo|simulado|formulario|livre.'],
    [{title: 'T', markdown: '# a', opcoes: [1]}, 'Pedido de PDF inválido: opcoes recebeu array(1); esperado object(JSON ..2000).'],
    [{title: 'T', markdown: '# a', opcoes: {rodape: 'x'.repeat(2100)}}, 'Pedido de PDF inválido: opcoes recebeu {rodape}; esperado object(JSON ..2000).'],
  ];
  for (const [pedido, mensagem] of casos) {
    const {produtor, chamadas} = montarProdutor();
    await assert.rejects(produtor.preparar(/** @type {any} */ (pedido)), (erro) => erro instanceof Error && erro.message === mensagem);
    assert.equal(chamadas.length, 0, 'pedido inválido não chega a conferir nem gravar');
  }
  const {produtor: emIngles} = montarProdutor(({deps}) => { deps.idioma = () => 'en'; });
  await assert.rejects(emIngles.preparar(/** @type {any} */ ({title: 'T', markdown: '# a', modelo: 'cartaz'})),
    (erro) => erro instanceof Error && erro.message === 'Invalid PDF request: modelo received "cartaz"; expected lista|apostila|resumo|simulado|formulario|livre.');
});

test('produtor: payload acima do teto de bytes da ponte recusa como err.pdfbridge.tooBig', async () => {
  const {produtor, chamadas} = montarProdutor();
  await assert.rejects(produtor.preparar({title: 'T', markdown: '\u0001'.repeat(262144)}),
    (erro) => erro instanceof Error && erro.message === 'Conteúdo acima do limite: o pedido passa de 1100000 bytes.');
  assert.equal(chamadas.length, 0);
});

test('produtor: escopo mudou antes/depois do checkMaterial → err.pdf.sessionChanged, sem evento', async () => {
  const {produtor, estado, eventos} = montarProdutor();
  estado.vigente = false;
  await assert.rejects(produtor.preparar({title: 'T', markdown: MD}),
    (erro) => erro instanceof Error && erro.message === 'A sessão mudou; prepare o PDF na sessão atual.');
  const durante = montarProdutor(({estado: e, deps}) => {
    deps.conferirMaterial = async (pedido) => {
      e.vigente = false;
      return {markdown: pedido.markdown, diagnostics: [], blocking: [], message: '', templateHash: HASH_TEMPLATE};
    };
  });
  await assert.rejects(durante.produtor.preparar({title: 'T', markdown: MD}),
    (erro) => erro instanceof Error && erro.message === 'A sessão mudou; prepare o PDF na sessão atual.');
  assert.equal(eventos.length, 0);
  assert.equal(durante.eventos.length, 0);
  assert.equal(durante.chamadas.some(([nome]) => nome === 'workspace'), false);
});

test('produtor: sinal abortado antes ou depois do checkMaterial → err.pdf.prepCancelled', async () => {
  const antes = montarProdutor();
  const controlador1 = new AbortController();
  controlador1.abort();
  await assert.rejects(antes.produtor.preparar({title: 'T', markdown: MD}, {signal: controlador1.signal}),
    (erro) => erro instanceof Error && erro.message === 'Preparação cancelada.');
  assert.equal(antes.chamadas.some(([nome]) => nome === 'conferir'), false);
  const controlador2 = new AbortController();
  const durante = montarProdutor(({deps}) => {
    const original = deps.conferirMaterial;
    deps.conferirMaterial = async (/** @type {any} */ pedido) => {
      const resultado = await original(pedido);
      controlador2.abort();
      return resultado;
    };
  });
  await assert.rejects(durante.produtor.preparar({title: 'T', markdown: MD}, {signal: controlador2.signal}),
    (erro) => erro instanceof Error && erro.message === 'Preparação cancelada.');
  assert.equal(durante.eventos.length, 0);
});

test('produtor: bloqueio de matemática segue no evento e volta em message, como no fiel', async () => {
  const {produtor, eventos} = montarProdutor(({deps}) => {
    deps.conferirMaterial = async (pedido) => ({
      markdown: pedido.markdown, diagnostics: [{kind: 'math', severity: 'error', code: 'math-parse', message: 'Erro de sintaxe'}],
      blocking: [{kind: 'math', message: 'Erro de sintaxe'}], message: 'Erro de sintaxe', templateHash: HASH_TEMPLATE,
    });
  });
  const resultado = await produtor.preparar({title: 'T', markdown: '$x^$'});
  assert.equal(resultado.message, 'Erro de sintaxe');
  assert.equal(resultado.diagnostics.length, 1);
  assert.equal(eventos.length, 1);
});

test('produtor: BUSY do guard, NOT_FOUND/BAD_DRAFT do workspace e matéria inválida no idioma do tutor', async () => {
  const ocupado = montarProdutor(({deps}) => {
    deps.comMutacao = async () => { const erro = /** @type {any} */ (new Error('ocupado')); erro.code = 'BUSY'; throw erro; };
  });
  await assert.rejects(ocupado.produtor.preparar({title: 'T', markdown: MD}),
    (erro) => erro instanceof Error && erro.message === 'Aguarde a operação em andamento terminar.');
  const ausente = montarProdutor(({deps}) => {
    deps.atualizarWorkspaceLivre = async () => { const erro = /** @type {any} */ (new Error('sumiu')); erro.code = 'NOT_FOUND'; throw erro; };
  });
  await assert.rejects(ausente.produtor.preparar({title: 'T', markdown: MD}),
    (erro) => erro instanceof Error && erro.message === 'workspace livre não encontrado');
  const ruim = montarProdutor(({deps}) => {
    deps.atualizarWorkspaceLivre = async () => { const erro = /** @type {any} */ (new Error('x')); erro.code = 'BAD_DRAFT'; throw erro; };
  });
  await assert.rejects(ruim.produtor.preparar({title: 'T', markdown: MD}),
    (erro) => erro instanceof Error && erro.message === 'conteúdo do PDF inválido');
});

/* ---------- fiação real no shim (evento casca-mesa-pedido → responder) ---------- */

const DIR_CASCA = '/tmp/casca-fix-473';
const UUID_CURSO = '11111111-2222-4333-8444-555555555555';
const CONVERSA_CURSO = `${DIR_CASCA}/conversations/opencode-${UUID_CURSO}.json`;

/** @param {{prefixo: string, estadoInicial: any, conversas?: Map<string, string>}} opcoes */
async function subirShimIntegracao({prefixo, estadoInicial, conversas = new Map()}) {
  let estadoJson = JSON.stringify(estadoInicial);
  let configAtual = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake({runtime: DIR_CASCA});
  const documentos = new Map();
  /** @type {Map<string, any>} */
  const respostas = new Map();
  /** @type {Map<string, (evento: any) => void>} */
  const ouvintesTauri = new Map();
  const chamadas = [];
  const conferidos = [];
  /** @type {any} */
  let conferir = (/** @type {any} */ pedido) => {
    conferidos.push(pedido);
    return {markdown: pedido.markdown, diagnostics: [{kind: 'title', severity: 'info', code: 'title-deduped'}], blocking: [], message: '', templateHash: HASH_TEMPLATE};
  };
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI__ = {
    event: {
      /** @param {string} canal @param {(evento: any) => void} cb */
      listen: (canal, cb) => {
        ouvintesTauri.set(canal, cb);
        return Promise.resolve(() => {});
      },
    },
  };
  globalThis.__summaConferirMaterial = (/** @type {any} */ pedido) => conferir(pedido);
  globalThis.__TAURI_INTERNALS__ = {
    /** @param {string} comando @param {any} [args] */
    invoke: async (comando, args = {}) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_config') {
        return {dir: DIR_CASCA, platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: true, tutorReal: false, tutorBinario: 'fake-de-teste', capturarDisponivel: false, systemLocale: 'pt-BR'};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: JSON.parse(JSON.stringify(configAtual)), vault_existe: false};
      if (comando === 'casca_config_gravar') { configAtual = JSON.parse(args.configJson); return {ok: true}; }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = String(args.estadoJson ?? '{}'); return null; }
      if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
      if (comando === 'casca_conversa_ler') return conversas.get(String(args?.nome || '')) ?? null;
      if (comando === 'casca_conversa_gravar') { conversas.set(String(args?.nome || ''), String(args?.texto || '')); return `${DIR_CASCA}/conversations/${String(args?.nome || '')}`; }
      if (comando === 'casca_atividade_doc_gravar') { documentos.set(`${args.id}-v${args.versao}`, args.html); return null; }
      if (comando && String(comando).startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_mesa_responder') { respostas.set(args.id, args.resultado); return null; }
      if (comando === 'casca_tutor_http') return {status: 200, payload: []};
      if (comando === 'casca_lado_prova') return '';
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar' || comando === 'casca_curso_notas_listar' || comando === 'casca_livros_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_stat_simples') return {tamanho: 1, mtimeMs: 0, ehArquivo: true};
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?${prefixo}`);
  const desk = globalThis.window.desk;
  const eventos = [];
  const desinscrever = desk.onTutorMaterial((/** @type {any} */ dado) => eventos.push(dado));
  const init = await desk.init().catch(() => null);
  await desk.settings({}).catch(() => {});
  const ouvintePedido = ouvintesTauri.get('casca-mesa-pedido');
  const ouvinteCancelar = ouvintesTauri.get('casca-mesa-cancelar');
  /** @param {string} id */
  async function esperarResposta(id) {
    const inicio = Date.now();
    while (!respostas.has(id) && Date.now() - inicio < 4000) await new Promise((r) => setTimeout(r, 10));
    assert.ok(respostas.has(id), `o executor respondeu ao pedido ${id}`);
    return respostas.get(id);
  }
  /** @param {any} pedido */
  async function despachar(pedido) {
    respostas.delete(pedido.id);
    assert.ok(ouvintePedido, 'o shim escutou casca-mesa-pedido no boot');
    ouvintePedido({payload: await daTela(desk, pedido)});
    return esperarResposta(pedido.id);
  }
  return {
    desk, eventos, desinscrever, init, ouvintePedido, ouvinteCancelar, respostas, despachar, esperarResposta,
    chamadas, conferidos, estadoJson: () => estadoJson,
    /** @param {(pedido: any) => any} fn */
    mudarConferidor: (fn) => { conferir = fn; },
  };
}

test('shim: criar_pdf (matéria) dispara onTutorMaterial REAL, responde preparado e grava pdfDrafts no estado', async () => {
  const started = 1797346800000;
  const conversas = new Map([[`opencode-${UUID_CURSO}.json`, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: UUID_CURSO, nativeSessionId: 'ses_local_1',
    nativeEstablished: true, courseId: 'curso-b1', started, preview: '', messages: [],
  })]]);
  const estadoInicial = {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CONVERSA_CURSO,
    pdfModels: {'course:curso-b1': {model: 'apostila', options: {equacoes: true}}},
    courseStates: {'curso-b1': {session: CONVERSA_CURSO, sessions: [{path: CONVERSA_CURSO, started, preview: ''}]}},
  };
  const boot = await subirShimIntegracao({prefixo: 'pdf-curso', estadoInicial, conversas});
  assert.ok(boot.ouvintePedido, 'o shim escutou casca-mesa-pedido');
  assert.ok(globalThis.window.__deskChamadasBoot.some((linha) => typeof linha === 'string' && linha.includes('REAL desk.onTutorMaterial')),
    'onTutorMaterial logado como REAL no registro');

  const resultado = await boot.despachar({id: 'pdf-1', kind: 'pdf-create', title: 'Resumo', markdown: MD, modelo: 'resumo', opcoes: {regra: true}});
  const opcoes = normalizeOptions('resumo', {regra: true});
  assert.equal(resultado.prepared, true);
  assert.equal(resultado.reviewRequired, true);
  assert.equal(resultado.title, 'Resumo');
  assert.equal(resultado.model, 'resumo');
  assert.deepEqual(resultado.options, opcoes);
  assert.deepEqual(resultado.diagnostics, [{kind: 'title', severity: 'info', code: 'title-deduped'}]);
  assert.equal(resultado.templateHash, HASH_TEMPLATE);
  assert.equal(resultado.message, MENSAGEM_PRONTO);

  assert.equal(boot.eventos.length, 1);
  const evento = boot.eventos[0];
  assert.equal(evento.courseId, 'curso-b1');
  assert.equal(evento.conversationId, CONVERSA_CURSO);
  assert.equal(evento.status, 'prepared');
  assert.equal(Object.hasOwn(evento, 'workspace'), false);
  assert.match(evento.draft.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(evento.draft.title, 'Resumo');
  assert.equal(evento.draft.markdown, MD);
  assert.equal(evento.draft.model, 'resumo');
  assert.equal(evento.draft.modelSource, 'agent');
  assert.deepEqual(evento.draft.options, opcoes);
  assert.deepEqual(evento.diagnostics, [{kind: 'title', severity: 'info', code: 'title-deduped'}]);
  assert.equal(evento.templateHash, HASH_TEMPLATE);
  assert.deepEqual(Object.keys(evento).sort(), ['conversationId', 'courseId', 'diagnostics', 'draft', 'status', 'templateHash']);

  const gravado = JSON.parse(boot.estadoJson());
  const chave = JSON.stringify(['curso-b1', CONVERSA_CURSO]);
  assert.deepEqual(gravado.pdfDrafts[chave], evento.draft, 'pdfDrafts persiste [courseId, session] no estado');

  /* Sem modelo/opções no pedido: usa o último da matéria (pdfModels[course:curso-b1]). */
  const segundo = await boot.despachar({id: 'pdf-2', kind: 'pdf-create', title: 'Outra aula', markdown: '# Outra'});
  assert.equal(segundo.model, 'apostila');
  assert.deepEqual(segundo.options, normalizeOptions('apostila', {equacoes: true}));
  assert.equal(boot.eventos[1].draft.modelSource, 'last');
  assert.equal(boot.eventos[1].draft.title, 'Outra aula');

  /* Pedido inválido não grava evento nem rascunho: erro nomeado volta ao tutor. */
  const erro = await boot.despachar({id: 'pdf-erro', kind: 'pdf-create', title: ' ', markdown: '# a'});
  assert.equal(erro.error, 'Pedido de PDF inválido: title recebeu " "; esperado string(1..120).');
  assert.equal(boot.eventos.length, 2);
  assert.equal(boot.conferidos.length, 2);

  /* O initialData da matéria devolve o rascunho (coursePdfDraft fiel). */
  const dados = await boot.desk.switchCourse('curso-b1').catch(() => null);
  assert.ok(dados?.pdfDraft, 'initialData.pdfDraft traz o rascunho do tutor');
  assert.equal(dados.pdfDraft.id, boot.eventos[1].draft.id);
  assert.equal(dados.pdfDraft.title, 'Outra aula');
  assert.deepEqual(dados.pdfDraft.options, normalizeOptions('apostila', {equacoes: true}));

  /* Cancelar o cliente MCP (casca-mesa-cancelar) aborta a preparação em voo. */
  let liberar = () => {};
  const pendente = new Promise((resolver) => { liberar = () => resolver({markdown: MD, diagnostics: [], blocking: [], message: '', templateHash: HASH_TEMPLATE}); });
  boot.mudarConferidor(() => pendente);
  boot.respostas.delete('pdf-cancel');
  boot.ouvintePedido({payload: await daTela(boot.desk, {id: 'pdf-cancel', kind: 'pdf-create', title: 'Demorado', markdown: MD})});
  await new Promise((resolver) => setTimeout(resolver, 20));
  assert.equal(boot.eventos.length, 2);
  boot.ouvinteCancelar({payload: {id: 'pdf-cancel'}});
  liberar();
  const cancelada = await boot.esperarResposta('pdf-cancel');
  assert.equal(cancelada.error, 'Preparação cancelada.');
  assert.equal(boot.eventos.length, 2);

  /* Ouvinte real devolve cancelamento: depois do off o evento não chega mais. */
  boot.desinscrever();
  await boot.despachar({id: 'pdf-3', kind: 'pdf-create', title: 'Depois do off', markdown: '# X'});
  assert.equal(boot.eventos.length, 2);
});

test('shim: criar_pdf na sessão Livre emite onTutorMaterial com workspace (pdfDraft) e persiste o workspace', async () => {
  const UUID_LIVRE = '22222222-3333-4444-8555-666666666666';
  const caminhoLivre = `${DIR_CASCA}/conversations/opencode-${UUID_LIVRE}.json`;
  const estadoLivre = {
    courseId: ID_LIVRE, activeCourseId: ID_LIVRE,
    free: {
      activeId: 's1',
      sessions: {s1: {nativePath: caminhoLivre, engine: 'opencode', draft: '', pdfs: [], pdfRotations: {}, study: {title: '', xopp: ''}, referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: ''}},
      workspaces: {s1: {version: 2, id: 's1', title: 'Sessão livre', draft: '', nativePath: caminhoLivre, materials: [], promotion: null, rev: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'}},
    },
  };
  const boot = await subirShimIntegracao({prefixo: 'pdf-livre', estadoInicial: estadoLivre});
  const resultado = await boot.despachar({id: 'pdf-livre-1', kind: 'pdf-create', title: 'Lista', markdown: MD, modelo: 'lista', opcoes: {gabarito: true}});
  const opcoes = normalizeOptions('lista', {gabarito: true});
  assert.equal(resultado.prepared, true);
  assert.equal(resultado.model, 'lista');
  assert.deepEqual(resultado.options, opcoes);
  assert.equal(boot.eventos.length, 1);
  const evento = boot.eventos[0];
  assert.equal(evento.courseId, ID_LIVRE);
  assert.equal(evento.conversationId, caminhoLivre);
  assert.equal(evento.status, 'prepared');
  assert.equal(evento.draft.title, 'Lista');
  assert.equal(evento.draft.model, 'lista');
  assert.deepEqual(evento.draft.options, opcoes);
  assert.ok(evento.workspace && typeof evento.workspace === 'object', 'Livre leva o workspace no evento');
  assert.equal(evento.workspace.kind, 'free');
  assert.equal(evento.workspace.sessionId, 's1');
  assert.deepEqual(evento.workspace.pdfDraft, evento.draft);
  assert.deepEqual(evento.workspace.materials, []);
  const gravado = JSON.parse(boot.estadoJson());
  assert.deepEqual(gravado.free.workspaces.s1.pdfDraft, evento.draft, 'workspace Livre persiste o pdfDraft no estado');
  const dados = await boot.desk.freeRename('Sessão livre').catch(() => null);
  assert.deepEqual(dados?.workspace?.pdfDraft, evento.draft, 'initialData Livre devolve o workspace com o rascunho');
});

test('fonte: onTutorMaterial saiu dos stubs, evento leva courseId/conversationId e o CSP tem o hash do shim', () => {
  const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  const produtor = readFileSync(new URL('../casca-real/tutor-material-shim.mjs', import.meta.url), 'utf8');
  assert.match(shim, /deskReal\.onTutorMaterial = registrarOuvinteReal\('onTutorMaterial'\);\r?\n/);
  assert.doesNotMatch(shim, /'onPhoneEvent',\s*'onTutorMaterial'/);
  assert.match(shim, /for \(const canal of \[\r?\n\s*'onPhoneEvent',\r?\n\s*'onLivrosProgresso',\r?\n\s*\]\)/);
  assert.match(shim, /emitirEvento:[\s\S]*?dispararOuvintes\('onTutorMaterial', \{\r?\n\s*courseId: escopo\.courseId, conversationId: escopo\.session, \.\.\.carga,\r?\n\s*\}\);/);
  assert.match(produtor, /emitirEvento\(escopo, \{status: 'prepared', draft, workspace: workspacePayload, \.\.\.validation\}\);/);
  assert.match(produtor, /emitirEvento\(escopo, \{status: 'prepared', draft: prepared, \.\.\.validation\}\);/);
  const html = readFileSync(new URL('../casca.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const inicio = html.indexOf('<script>\n/* Shim');
  assert.ok(inicio > 0, 'bloco do shim presente em casca.html');
  const comeco = html.indexOf('>', inicio) + 1;
  const fim = html.indexOf('\n</script>', inicio) + 1;
  const conteudo = html.slice(comeco, fim);
  const hash = createHash('sha256').update(conteudo).digest('base64');
  assert.equal(html.split(`'sha256-${hash}'`).length - 1, 1, 'CSP cita o hash do shim (script-src)');
});
