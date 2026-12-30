// @ts-check
/* Escopo fiel durante a navegação (lacunas do RESULTADO-NAVEGACAO-GUARDA-FIEL):
   (a) `activityScopeIsCurrent` (`desk/src/boot-host.mts:261`) e o
       `scopeIsCurrent` do `materialPreviewHost` (`:384`) são falsos durante
       `live.navInFlight`; a publicação da atividade passa por `activityMutate`
       (`desk-guards-host.cjs:42-44`: espera a mutação Livre, recusa a navegação
       com `err.busy.operation`);
   (b) o timer de backup da fiel pula em silêncio durante mutação Livre e
       navegação (`desk/main.cjs:287`);
   (c) `review-save` confere `review.bookReferenceExists` antes das guardas
       (`desk/study-records-host.cjs:117`).
   Testes no shim real em Node com invoke fake. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarSessoesLivres} from '../casca-real/livre-metodos.mjs';
import {criarMetodosCartaoAtividades} from '../casca-real/cartao-atividades-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {daTela} from './apoio-conversa-na-tela.mjs';

const ID_LIVRE = 'mesa-free';
const PDF_BASE64 = Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');
const TROCA = 'Aguarde a troca de sessão terminar.';
const OPERACAO = 'Aguarde a operação em andamento terminar.';
const SESSAO_MUDOU = 'A sessão mudou.';
const REABRIR = 'A sessão mudou; reabra a atividade.';
const LIVRO_SUMIU = 'O livro deste cartão não está mais no Livros. Nada foi gravado.';
const SPEC = {title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some', html: '<p>1</p>', js: ''};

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

function registroLivre(/** @type {string} */ id) {
  return {
    version: 2, id, title: `Sessão ${id}`, draft: '', nativePath: `free-session:${id}`,
    materials: [], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function estadoLivre() {
  const sessao = {
    nativePath: 'free-session:s1', engine: 'opencode', draft: '',
    pdfs: [], pdfRotations: {}, study: {title: '', xopp: ''},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
  };
  return {
    courseId: ID_LIVRE, activeCourseId: ID_LIVRE, session: 'free-session:s1',
    free: {activeId: 's1', sessions: {s1: sessao}, workspaces: {s1: registroLivre('s1')}},
    quadro: {'free:s1': {tabs: [], open: ''}},
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
  };
}

/** @param {number} ms */
const pausa = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function comPrazo(/** @type {Promise<any>} */ promessa, /** @type {number} */ ms, /** @type {string} */ rotulo) {
  promessa.catch(() => {});
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new Error(`tempo esgotado em ${rotulo}`)), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

async function rejeitaCom(/** @type {Promise<any>} */ promessa, /** @type {string} */ texto, /** @type {string} */ rotulo) {
  let erro = null;
  try {
    await comPrazo(promessa, 700, rotulo);
  } catch (capturado) {
    erro = capturado;
  }
  assert.ok(erro, `${rotulo}: esperava rejeição "${texto}"`);
  assert.equal(erro.message, texto, `${rotulo}: mensagem fiel`);
}

/** Medidor falso nomeado da prévia: a janela oculta do WebKit vira este objeto. */
const medidorPreviaFalso = {
  async medir() {
    return {previaId: 'prv-medidoesc1', height: 400, errors: [], consoleMessages: []};
  },
  async medirAlturas() { return {heights: [[360, 400]], consoleMessages: []}; },
  montarDocumento: () => '<html></html>',
  montarDocumentoEstatico: () => '<html></html>',
};

async function subirCasca({sufixo, estadoInicial, estudio = new Map(), livros = [], comPrevia = false}) {
  let estadoJson = JSON.stringify(estadoInicial);
  let configAtual = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  /** @type {Array<[string, any]>} */
  const comandos = [];
  const loja = criarLojaAtividadesFake();
  /** @type {Map<string, any>} */
  const respostas = new Map();
  /** @type {Map<string, (evento: any) => void>} */
  const ouvintesTauri = new Map();
  /** @type {Map<string, {gate: Promise<void>, liberar: () => void, chegou: () => void}>} */
  const travas = new Map();
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  if (comPrevia) {
    globalThis.__summaMedidorPrevia = medidorPreviaFalso;
    globalThis.__summaImpressora = {
      async imprimir() {
        return {data: 'QUJD', mimeType: 'image/png', width: 360, height: 400};
      },
    };
  }
  globalThis.__TAURI__ = {
    event: {
      listen: (/** @type {string} */ canal, /** @type {(evento: any) => void} */ cb) => {
        ouvintesTauri.set(canal, cb);
        return Promise.resolve(() => {});
      },
    },
  };
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      const trava = travas.get(comando);
      if (trava) {
        trava.chegou();
        await trava.gate;
      }
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: comPrevia, tutorReal: false, tutorBinario: comPrevia ? 'fake-de-teste' : '',
          capturarDisponivel: false, systemLocale: 'pt-BR'};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: JSON.parse(JSON.stringify(configAtual)), vault_existe: false};
      if (comando === 'casca_config_gravar') { configAtual = JSON.parse(args.configJson); return {ok: true}; }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
      if (comando === 'casca_estudo_ler') return estudio.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
      if (comando === 'casca_mesa_responder') { respostas.set(args.id, args.resultado); return null; }
      if (comando === 'casca_tutor_http') return {status: 200, payload: []};
      if (comando === 'casca_tutor_subir' || comando === 'casca_tutor_sse_abrir' || comando === 'casca_lado_prova') return '';
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_livros_listar') return [...livros];
      if (comando === 'casca_livro_referencia_existe') return livros.includes(args.id);
      if (comando === 'casca_stat_simples') return {tamanho: 10, mtimeMs: 0, ehArquivo: true};
      if (comando === 'casca_ggb_cache_ler') return '';
      if (comando === 'casca_ggb_cache_gravar') return null;
      if (comando === 'casca_ggb_guardados_ler') return [];
      if (comando === 'casca_ggb_guardados_gravar') return null;
      if (comando === 'casca_atividade_doc_gravar') return null;
      if (comando === 'casca_material_gerar_pdf') return {ok: true, pdfBase64: PDF_BASE64, modelo: 'livre', opcoes: null, diagnosticos: []};
      if (comando === 'casca_free_material_gravar') {
        return {path: `/sintetico/free/${args.sessaoId}/materials/${args.nome}`, bytes: Buffer.from(String(args.base64 || ''), 'base64').length};
      }
      if (comando === 'casca_copia_config_ler') return {};
      if (comando === 'casca_copia_recuperar') return [];
      if (comando === 'casca_copia_atividade') return 0;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?navegacao-escopo-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  return {
    desk,
    comandos,
    async despachar(/** @type {any} */ pedido) {
      const ouvinte = ouvintesTauri.get('casca-mesa-pedido');
      assert.ok(ouvinte, 'o executor escutou casca-mesa-pedido no boot');
      respostas.delete(pedido.id);
      ouvinte({payload: await daTela(desk, pedido)});
      const inicio = Date.now();
      while (!respostas.has(pedido.id) && Date.now() - inicio < 4000) await pausa(10);
      assert.ok(respostas.has(pedido.id), `o executor respondeu ao pedido ${pedido.id}`);
      return respostas.get(pedido.id);
    },
    bloquear(/** @type {string} */ comando) {
      let liberarGate = () => {};
      let chegou = () => {};
      const gate = new Promise((resolver) => { liberarGate = resolver; });
      const chegada = new Promise((resolver) => { chegou = resolver; });
      const trava = {gate, chegou, liberar: () => { if (travas.get(comando) === trava) travas.delete(comando); liberarGate(); }};
      travas.set(comando, trava);
      return {liberar: () => trava.liberar(), chegada: () => chegada};
    },
  };
}

function capturarIntervalos() {
  const original = globalThis.setInterval;
  /** @type {Array<{fn: () => void, ms: number}>} */
  const registrados = [];
  // @ts-ignore seam do teste: os timers do shim não disparam sozinhos no Node
  globalThis.setInterval = (/** @type {() => void} */ fn, /** @type {number} */ ms) => {
    registrados.push({fn, ms});
    return {unref() { return this; }, ref() { return this; }, hasRef() { return false; }};
  };
  return {registrados, restaurar: () => { globalThis.setInterval = original; }};
}

test('atividade durante navegação: escopo fiel (activityScopeIsCurrent, boot-host.mts:261)', async () => {
  const casca = await subirCasca({sufixo: 'escopo-atividade', estadoInicial: estadoCurso(), comPrevia: true});
  const config = (await casca.desk.init()).config;
  await casca.desk.settings({}).catch(() => {});
  const escopo = await comPrazo(casca.desk.activityScope(), 1000, 'activityScope inicial');
  assert.equal(typeof escopo.scopeRef, 'string');
  /* A prévia nasce do caminho real da fiel: o pedido MCP mede o quadro e
     lembra o rascunho no mapa em memória da conversa, com TTL e teto
     (`desk/activity-preview-drafts.cjs:24-45,70-120`; `desk/activity-preview.cjs:268`). */
  const previa = await casca.despachar({id: 'previa-escopo', kind: 'activity-preview', spec: SPEC});
  assert.equal(previa.previaId, 'prv-medidoesc1');
  assert.equal(previa.previewed, true);
  const trava = casca.bloquear('casca_config_gravar');
  const navegando = casca.desk.saveConfig(config);
  await comPrazo(trava.chegada(), 1000, 'saveConfig bloqueado');
  try {
    await rejeitaCom(casca.desk.activityScope(), SESSAO_MUDOU, 'activityScope durante navegação');
    await rejeitaCom(casca.desk.activityList(), SESSAO_MUDOU, 'activityList durante navegação');
    await rejeitaCom(
      casca.desk.activityPublishPreview({scopeRef: escopo.scopeRef, previaId: previa.previaId}),
      REABRIR, 'activityPublishPreview durante navegação',
    );
  } finally {
    trava.liberar();
    await comPrazo(navegando, 1500, 'fim da navegação');
  }
  /* Depois da navegação, o save-config fiel chama stopBridge (invalidate no
     activityHost e geração nova; `desk/src/boot-ipc-host.mts:153`,
     `desk/tutor-bridge-host.cjs:109-110`), e o próprio current() já renova o
     scopeRef quando recusa durante a navegação (`desk/activity-host.cjs:40-46`):
     o scopeRef antigo não volta a valer; um escopo novo publica. */
  await rejeitaCom(
    casca.desk.activityPublishPreview({scopeRef: escopo.scopeRef, previaId: previa.previaId}),
    REABRIR, 'scopeRef anterior não volta a valer depois da navegação/config',
  );
  const escopoDepois = await comPrazo(casca.desk.activityScope(), 1000, 'activityScope depois');
  assert.notEqual(escopoDepois.scopeRef, escopo.scopeRef,
    'scopeRef novo a cada escopo/invalidate (desk/activity-host.cjs:40-46,53; boot-ipc-host.mts:153; tutor-bridge-host.cjs:109-110)');
  const publicado = await comPrazo(
    casca.desk.activityPublishPreview({scopeRef: escopoDepois.scopeRef, previaId: previa.previaId}),
    1000, 'publicação depois da navegação',
  );
  assert.ok(publicado && typeof publicado.id === 'string' && publicado.id, 'fora da navegação publica');
  const lista = await comPrazo(casca.desk.activityList(), 1000, 'activityList depois');
  assert.equal(lista.items.length, 1);
  assert.equal(lista.items[0].scopeRef, escopoDepois.scopeRef);
});

test('atividade da ponte: espera a mutação Livre e recusa a navegação com err.busy.operation (activityMutate, desk-guards-host.cjs:42-44)', async () => {
  const sessoes = criarSessoesLivres({
    gravarEstado: async () => {},
    aoEncerrarMutacao: () => {},
    textosOcupado: () => ({operacao: OPERACAO, troca: TROCA}),
    agoraIso: () => '2026-01-01T00:00:00.000Z',
    novoId: () => 'id-1',
    novoCaminhoNativo: async () => 'free-session:x',
    enginePadrao: () => 'opencode',
    enginesVisiveis: () => ['opencode'],
    registrarReal: () => {},
    registrarChamada: () => {},
  });
  const estudio = new Map();
  const loja = criarLojaAtividadesFake();
  /** @type {string[]} */
  const comandos = [];
  const cartao = criarMetodosCartaoAtividades({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push(comando);
      if (comando === 'casca_estudo_ler') return estudio.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
      return null;
    },
    nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'sess-1'}),
    cursoAtual: () => ({id: 'curso-b1'}),
    emNavegacao: () => sessoes.navegacaoAtiva(),
    mutacaoAtiva: () => sessoes.mutacaoAtiva(),
    esperarMutacao: () => sessoes.esperarMutacao(),
    comMutacao: (/** @type {string} */ rotulo, /** @type {any} */ fn) => sessoes.comMutacao(rotulo, fn),
  });
  const escopo = await cartao.capturarEscopoAtividade();
  let soltarNav = () => {};
  const navegando = sessoes.comNavegacao(() => new Promise((resolver) => { soltarNav = resolver; }));
  await rejeitaCom(
    cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'tc-nav'}),
    OPERACAO, 'ponte durante navegação',
  );
  soltarNav();
  await comPrazo(navegando, 1000, 'fim da navegação');
  let soltarMutacao = () => {};
  const mutacao = sessoes.comMutacao('save-pdf', () => new Promise((resolver) => { soltarMutacao = resolver; }));
  const publicando = cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'tc-mut'});
  await pausa(20);
  assert.equal(comandos.includes('casca_atividade_doc_gravar'), false, 'durante a mutação Livre a publicação espera');
  soltarMutacao();
  await comPrazo(mutacao, 1000, 'fim da mutação Livre');
  const publicado = await comPrazo(publicando, 1000, 'publicação depois da mutação Livre');
  assert.ok(publicado && typeof publicado.id === 'string' && publicado.id, 'depois da mutação Livre publica');
});

test('prévia do material durante navegação: escopo fiel (scopeIsCurrent, boot-host.mts:384)', async () => {
  const casca = await subirCasca({sufixo: 'escopo-previa', estadoInicial: estadoCurso()});
  const config = (await casca.desk.init()).config;
  const pedido = {title: 'Aula', markdown: '# Óptica', revision: 'r1', requestId: 'req-1', model: 'livre', options: {}};
  const trava = casca.bloquear('casca_config_gravar');
  const navegando = casca.desk.saveConfig(config);
  await comPrazo(trava.chegada(), 1000, 'saveConfig bloqueado');
  try {
    await rejeitaCom(casca.desk.materialPreview(pedido), SESSAO_MUDOU, 'materialPreview durante navegação');
  } finally {
    trava.liberar();
    await comPrazo(navegando, 1500, 'fim da navegação');
  }
  const ok = await comPrazo(casca.desk.materialPreview({...pedido, requestId: 'req-2'}), 1000, 'materialPreview fora da navegação');
  assert.equal(ok.requestId, 'req-2');
  assert.equal(ok.revision, 'r1');
  assert.ok(ok.pdf instanceof Uint8Array && ok.pdf.length > 0, 'devolve os bytes do PDF');
  assert.equal(typeof ok.sha256, 'string');
  const travaRender = casca.bloquear('casca_material_gerar_pdf');
  const emVoo = casca.desk.materialPreview({...pedido, requestId: 'req-3'});
  await comPrazo(travaRender.chegada(), 1000, 'render bloqueado');
  const travaNav = casca.bloquear('casca_config_gravar');
  const navegando2 = casca.desk.saveConfig(config);
  await comPrazo(travaNav.chegada(), 1000, 'saveConfig bloqueado durante o render');
  travaRender.liberar();
  await rejeitaCom(emVoo, 'Prévia cancelada; gere novamente.', 'prévia em voo quando a navegação começa');
  travaNav.liberar();
  await comPrazo(navegando2, 1500, 'fim da segunda navegação');
});

test('timer de backup pula durante navegação e mutação Livre como a fiel (main.cjs:287)', async () => {
  const intervalos = capturarIntervalos();
  try {
    const casca = await subirCasca({sufixo: 'backup', estadoInicial: estadoLivre()});
    const config = (await casca.desk.init()).config;
    await comPrazo(casca.desk.backupStatus(), 1000, 'backupStatus');
    const timer = intervalos.registrados.find((t) => t.ms === 60000);
    assert.ok(timer, 'o timer de 60 s do backup automático foi registrado');
    await pausa(30);
    const contarConfig = () => casca.comandos.filter(([comando]) => comando === 'casca_copia_config_ler').length;
    const trava = casca.bloquear('casca_config_gravar');
    const navegando = casca.desk.saveConfig(config);
    await comPrazo(trava.chegada(), 1000, 'saveConfig bloqueado');
    casca.comandos.length = 0;
    timer.fn();
    await pausa(30);
    assert.equal(contarConfig(), 0, 'durante navegação o timer não chama o backup automático');
    assert.equal(casca.comandos.some(([comando]) => comando === 'casca_copia_atividade' || comando === 'casca_copia_status_ler'), false);
    trava.liberar();
    await comPrazo(navegando, 1500, 'fim da navegação');
    casca.comandos.length = 0;
    timer.fn();
    await pausa(30);
    assert.ok(contarConfig() >= 1, 'fora da navegação o timer roda o backup automático');
    const travaMutacao = casca.bloquear('casca_material_gerar_pdf');
    const salvando = casca.desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'});
    await comPrazo(travaMutacao.chegada(), 1000, 'freeSaveMaterial bloqueado');
    casca.comandos.length = 0;
    timer.fn();
    await pausa(30);
    assert.equal(contarConfig(), 0, 'durante mutação Livre o timer não chama o backup automático');
    travaMutacao.liberar();
    await comPrazo(salvando, 1500, 'fim da mutação Livre');
  } finally {
    intervalos.restaurar();
  }
});

test('review-save confere o livro antes das guardas como a fiel (study-records-host.cjs:117)', async () => {
  const idLivro = 'a'.repeat(64);
  const chave = `livro:${idLivro}`;
  const itemLivro = (/** @type {string} */ pergunta) => ({
    question: pergunta, attempt: '', difficulty: '', ref: {name: 'Livro', page: 1, path: chave},
  });
  const semLivro = await subirCasca({sufixo: 'livro-sem', estadoInicial: estadoCurso()});
  const configSem = (await semLivro.desk.init()).config;
  await rejeitaCom(
    semLivro.desk.reviewSave({mode: 'add', courseId: chave, item: itemLivro('Q sem livro?')}),
    LIVRO_SUMIU, 'add de livro que sumiu',
  );
  const removido = await comPrazo(
    semLivro.desk.reviewSave({mode: 'remove', courseId: chave, key: itemLivro('Q sem livro?')}),
    1000, 'remove do livro sem o livro',
  );
  assert.ok(removido && typeof removido === 'object', 'editar/remover do livro não exige o livro (fiel só confere em add)');
  const trava = semLivro.bloquear('casca_config_gravar');
  const navegando = semLivro.desk.saveConfig(configSem);
  await comPrazo(trava.chegada(), 1000, 'saveConfig bloqueado');
  try {
    await rejeitaCom(
      semLivro.desk.reviewSave({mode: 'add', courseId: chave, item: itemLivro('Q sem livro na navegação?')}),
      LIVRO_SUMIU, 'livro que sumiu durante navegação: confere antes de assertNoNav',
    );
  } finally {
    trava.liberar();
    await comPrazo(navegando, 1500, 'fim da navegação');
  }
  const comLivro = await subirCasca({sufixo: 'livro-com', estadoInicial: estadoCurso(), livros: [idLivro]});
  const configCom = (await comLivro.desk.init()).config;
  const salvo = await comPrazo(
    comLivro.desk.reviewSave({mode: 'add', courseId: chave, item: itemLivro('Q com livro?')}),
    1000, 'add de livro existente',
  );
  assert.ok(Array.isArray(salvo) && salvo.some((n) => n.question === 'Q com livro?'), 'com o livro no Livros grava');
  const trava2 = comLivro.bloquear('casca_config_gravar');
  const navegando2 = comLivro.desk.saveConfig(configCom);
  await comPrazo(trava2.chegada(), 1000, 'saveConfig bloqueado 2');
  try {
    await rejeitaCom(
      comLivro.desk.reviewSave({mode: 'add', courseId: chave, item: itemLivro('Q com livro na navegação?')}),
      TROCA, 'livro existente durante navegação cai em assertNoNav',
    );
  } finally {
    trava2.liberar();
    await comPrazo(navegando2, 1500, 'fim da navegação 2');
  }
});

test('activity-preview devolve activity como publishPreviewResult fiel: id, version, title, view? e revision?', async () => {
  const casca = await subirCasca({sufixo: 'previa-resultado', estadoInicial: estadoCurso(), comPrevia: true});
  await casca.desk.init();
  await casca.desk.settings({}).catch(() => {});
  const primeira = await casca.despachar({id: 'previa-resultado-1', kind: 'activity-preview', spec: SPEC});
  assert.equal(primeira.previewed, true);
  assert.deepEqual(Object.keys(primeira.activity).sort(), ['id', 'title', 'version'],
    'publishPreviewResult fiel: {id, version, title} sem view/revision quando ausentes (activity-host.cjs:152-166)');
  assert.equal(primeira.activity.title, SPEC.title);
  assert.equal(primeira.activity.version, 1);
  const segunda = await casca.despachar({
    id: 'previa-resultado-2', kind: 'activity-preview', spec: {...SPEC, title: 'Gráfico', kind: 'visualizacao'},
  });
  assert.equal(segunda.previewed, true);
  assert.equal(segunda.activity.id, primeira.activity.id);
  assert.equal(segunda.activity.version, 2);
  assert.equal(segunda.activity.title, 'Gráfico');
  assert.equal(segunda.activity.view, 'visualizacao');
  assert.equal(segunda.activity.revision, true);
});
