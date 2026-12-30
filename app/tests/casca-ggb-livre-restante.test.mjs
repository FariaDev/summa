// @ts-check
/* Os demais caminhos da sessão Livre seguem a fiel como o `persistFreeSession`
   (`desk/free-session-host.cjs:135-156`):
   - `free-rename` (`free-host.cjs:102-112`): renomeia e persiste pelo
     `persist()` da Livre, refazendo quadro e layout;
   - `rememberPdfModel` (`course-state-host.cjs:203-213`): grava
     `pdfModels[free:<id>]` validado/normalizado e persiste; o `initialData`
     devolve `pdfModel` (`:254`);
   - promoção Livre → matéria (`free-promotion-host.cjs:74-173`): monta o
     `courseState` da Livre (caminhos mapeados), adota a matéria aplicando o
     layout e grava pelo `persist()` adiado do `freeMutate('promote')`;
   - `quadro-open-from-course` (`quadro-open-host.cjs:159-178`): persiste a
     matéria antes de sair, e depois de `selectCopy` persiste a Livre com
     `restoreFreeQuadro` + layout;
   - persist adiado (`desk-guards-host.cjs:29-33`): o `persist()` pedido
     durante uma mutação Livre roda no fim dela; falha é logada e não derruba
     a operação. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {ConversasNativasFake} from '../testes-fakes/fake-conversas.mjs';
import {normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const ID_LIVRE = 'mesa-free';
const RAIZ_S1 = '/sintetico/free/s1/materials';
const PDF_BASE64 = Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');
/* Ordem fiel: `store.list` ordena createdAt decrescente (`activity-store.cjs:430-433`)
   e `restoreFreeQuadro` inverte (`free-session-host.cjs:99-100`). */
const TABS_ESPERADAS = ['m_antigo1', 'm_antigo2', 'act-nova', 'act-velha', 'act-recem'];
const UUID_CONVERSA_CURSO = '11111111-2222-4333-8444-555555555555';
const CONVERSA_CURSO = `/sintetico/conversations/opencode-${UUID_CONVERSA_CURSO}.json`;

function materialLivre(/** @type {string} */ id, /** @type {string} */ nome, /** @type {string} */ sha) {
  return {
    id, name: nome, path: `${RAIZ_S1}/${nome}`, kind: 'generated', bytes: 10,
    sha256: sha.repeat(64), addedAt: '2026-01-01T00:00:00.000Z',
  };
}

function leitorLivre(/** @type {string} */ nome, /** @type {number} */ page) {
  return {
    path: `${RAIZ_S1}/${nome}`, page, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0,
    invert: false, minimized: false,
  };
}

function atividadesLivres() {
  const base = {version: 1, generation: 1, courseId: ID_LIVRE, toolCallId: 'call', scopeRef: 'esc', createdAt: 1};
  return {
    items: [
      {...base, id: 'act-velha', hash: 'h1', conversationId: 'free-session:s1', pieceCallId: 'call-velha'},
      {...base, id: 'act-nova', hash: 'h2', conversationId: 'free-session:s1', pieceCallId: 'call-nova'},
      {...base, id: 'act-nova', version: 2, hash: 'h3', conversationId: 'free-session:s1', pieceCallId: 'call-nova'},
      {...base, id: 'act-sem-peca', hash: 'h4', conversationId: 'free-session:s1'},
      {...base, id: 'act-outra', hash: 'h5', conversationId: 'free-session:s2', pieceCallId: 'call-outra'},
    ],
    states: {}, previews: [], generations: {},
  };
}

const ATIVIDADE_NOVA = {
  version: 1, generation: 1, courseId: ID_LIVRE, toolCallId: 'call-recem', scopeRef: 'esc', createdAt: 2,
  id: 'act-recem', hash: 'h6', conversationId: 'free-session:s1', pieceCallId: 'call-recem',
};

function registroLivre(/** @type {string} */ id, /** @type {any[]} */ materials) {
  return {
    version: 2, id, title: `Sessão ${id}`, draft: '', nativePath: `free-session:${id}`,
    materials, promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function estadoLivreBase() {
  return {
    courseId: ID_LIVRE,
    activeCourseId: ID_LIVRE,
    free: {
      activeId: 's1',
      sessions: {
        s1: {
          nativePath: 'free-session:s1', engine: 'opencode', draft: '',
          pdfs: [leitorLivre('antigo1.pdf', 1), leitorLivre('antigo2.pdf', 2)],
          pdfRotations: {}, study: {title: '', xopp: ''}, referenceVisible: true,
          chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
        },
      },
      workspaces: {
        s1: registroLivre('s1', [
          materialLivre('m_antigo1', 'antigo1.pdf', 'a'),
          materialLivre('m_antigo2', 'antigo2.pdf', 'b'),
          materialLivre('m_sumiu', 'sumiu.pdf', 'c'),
        ]),
      },
    },
    quadro: {'free:s1': {tabs: [], open: 'act-velha'}},
  };
}

/**
 * Sobe o shim real com invoke fake; estudo e estado em memória mutáveis.
 * @param {{sufixo: string, estadoInicial: Record<string, any>, atividades?: Record<string, any>, existentes?: string[], cursos?: any[], extras?: Record<string, (args: any) => any>, conversas?: ConversasNativasFake}} opcoes
 */
async function subirCasca({sufixo, estadoInicial, atividades = atividadesLivres(), existentes = [`${RAIZ_S1}/antigo1.pdf`, `${RAIZ_S1}/antigo2.pdf`], cursos = [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}], extras = {}, conversas = new ConversasNativasFake('/sintetico')}) {
  let estadoJson = JSON.stringify(estadoInicial);
  let configAtual = {courses: cursos};
  const estudio = new Map();
  const lojaAtividades = criarLojaAtividadesFake({runtime: '/sintetico'});
  lojaAtividades.semearPlano(atividades);
  const cache = new Map();
  /** @type {Array<[string, any]>} */
  const comandos = [];
  let gravacoes = 0;
  /** @type {(numero: number, args: any) => boolean} */
  let falharGravacao = () => false;
  let respostaPdf = {ok: true, pdfBase64: PDF_BASE64, modelo: 'livre', opcoes: null};
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      if (conversas.atende(comando)) return conversas.invoke(comando, args);
      if (Object.prototype.hasOwnProperty.call(extras, comando)) return extras[comando](args);
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: JSON.parse(JSON.stringify(configAtual)), vault_existe: false};
      if (comando === 'casca_config_gravar') { configAtual = JSON.parse(args.configJson); return {ok: true}; }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') {
        gravacoes += 1;
        if (falharGravacao(gravacoes, args)) throw new Error('gravação recusada (sintético)');
        estadoJson = args.estadoJson;
        return null;
      }
      if (comando === 'casca_material_gerar_pdf') return respostaPdf;
      if (comando === 'casca_free_material_gravar') {
        return {path: `/sintetico/free/${args.sessaoId}/materials/${args.nome}`, bytes: Buffer.from(String(args.base64 || ''), 'base64').length};
      }
      if (comando === 'casca_ggb_cache_ler') return cache.get(args.id) || '';
      if (comando === 'casca_ggb_cache_gravar') { cache.set(args.id, args.valor); return null; }
      if (comando === 'casca_ggb_cache_apagar') { cache.delete(args.id); return null; }
      if (comando === 'casca_ggb_guardados_ler') return [];
      if (comando === 'casca_ggb_guardados_gravar') return null;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return estudio.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_stat_simples') {
        return existentes.includes(args.caminho) ? {tamanho: 10, mtimeMs: 0, ehArquivo: true} : null;
      }
      if (comando === 'casca_atividade_doc_gravar') return null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?ggb-livre-restante-${sufixo}`);
  const desk = globalThis.window.desk;
  return {
    desk,
    estadoAtual: () => JSON.parse(estadoJson),
    configAtual: () => JSON.parse(JSON.stringify(configAtual)),
    cache,
    estudio,
    comandos,
    gravacoes: () => gravacoes,
    zerarGravacoes: () => { gravacoes = 0; },
    falharGravacaoEm: (/** @type {(numero: number) => boolean} */ fn) => { falharGravacao = fn; },
    definirRespostaPdf: (/** @type {any} */ resposta) => { respostaPdf = resposta; },
    adicionarAtividade() {
      lojaAtividades.adicionarItem('free-session:s1', ATIVIDADE_NOVA);
    },
  };
}

test('Livre: free-rename refaz o quadro e grava o layout pelo persist da Livre', async () => {
  const casca = await subirCasca({sufixo: 'rename', estadoInicial: estadoLivreBase()});
  await casca.desk.init();
  casca.adicionarAtividade();
  const antes = casca.estadoAtual();
  const dados = await casca.desk.freeRename('Óptica nova');
  assert.equal(dados.workspace.title, 'Óptica nova');
  const salvo = casca.estadoAtual();
  assert.equal(salvo.free.workspaces.s1.title, 'Óptica nova');
  assert.ok(salvo.free.workspaces.s1.rev > antes.free.workspaces.s1.rev);
  assert.deepEqual(salvo.quadro['free:s1'], {tabs: TABS_ESPERADAS, open: 'act-velha'},
    'free-rename (free-host.cjs:108-109) chama persist() e o persistFreeSession refaz o quadro');
  assert.equal(salvo.free.sessions.s1.quadroOpen, 'act-velha',
    'o persistFreeSession grava o layout da sessão ativa (free-session-host.cjs:154-155)');
});

test('Livre: rememberPdfModel grava pdfModels[free:<id>] normalizado e o initialData devolve pdfModel', async () => {
  const casca = await subirCasca({sufixo: 'modelo', estadoInicial: estadoLivreBase()});
  await casca.desk.init();
  casca.definirRespostaPdf({
    ok: true, pdfBase64: PDF_BASE64, modelo: 'lista',
    opcoes: {colunas: '2', gabarito: false, rodape: '  rodapé   aqui ', extra: 'x'},
  });
  const salvoMaterial = await casca.desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'});
  assert.equal(salvoMaterial.saved, true);
  const esperado = {colunas: '2', gabarito: false, rodape: 'rodapé aqui'};
  assert.deepEqual(salvoMaterial.data.pdfModel, {model: 'lista', options: esperado},
    'o initialData devolve lastPdfModel() (course-state-host.cjs:254)');
  let estado = casca.estadoAtual();
  assert.deepEqual(estado.pdfModels, {'free:s1': {model: 'lista', options: esperado}},
    'rememberPdfModel grava o mapa pdfModels pela chave free:<id> (course-state-host.cjs:203-212)');
  casca.definirRespostaPdf({ok: true, pdfBase64: PDF_BASE64, modelo: 'nao-existe', opcoes: {}});
  const segundo = await casca.desk.freeSaveMaterial({title: 'Outra', markdown: '# Outra'});
  assert.deepEqual(segundo.data.pdfModel, {model: 'lista', options: esperado},
    'modelo desconhecido não sobrescreve o lembrado (rememberPdfModel :207)');
  estado = casca.estadoAtual();
  assert.deepEqual(estado.pdfModels, {'free:s1': {model: 'lista', options: esperado}});
});

test('Livre: promoção monta o courseState da Livre, aplica o layout e persiste a matéria nova', async () => {
  const estadoInicial = estadoLivreBase();
  estadoInicial.free.sessions.s1.draft = 'rascunho livre';
  estadoInicial.free.sessions.s1.pdfs = [{
    path: `${RAIZ_S1}/Aula.pdf`, page: 2, zoom: 1.5, rotation: 90, scrollX: 0, scrollY: 0, invert: false, minimized: false,
  }];
  estadoInicial.free.sessions.s1.pdfRotations = {[`${RAIZ_S1}/Aula.pdf`]: 90};
  estadoInicial.free.sessions.s1.study = {title: 'Estudo livre', xopp: ''};
  estadoInicial.free.sessions.s1.referenceVisible = false;
  estadoInicial.free.sessions.s1.chatWidth = 420;
  estadoInicial.free.sessions.s1.calcHeight = 260;
  estadoInicial.free.sessions.s1.pdfSplit = 0.4;
  estadoInicial.free.sessions.s1.ggbBase64 = 'R0dC';
  estadoInicial.free.workspaces.s1.materials = [materialLivre('m1', 'Aula.pdf', 'a')];
  const pastaNova = '/sintetico/pai/Física-Nova';
  const casca = await subirCasca({
    sufixo: 'promocao', estadoInicial,
    existentes: [`${RAIZ_S1}/Aula.pdf`],
    extras: {
      casca_escolher: (args) => {
        if (args.tipo === 'pasta') {
          assert.equal(args.campo, 'promocao', 'escolher pasta da promoção manda campo promocao');
          return {caminho: '/sintetico/pai'};
        }
        return null;
      },
      casca_livre_promover_preparar: (args) => {
        assert.deepEqual(Object.keys(args).sort(), ['materiais', 'nomePastaBase', 'parentDir', 'sessaoId'],
          'preparar recebe sessão, pai, nome e materiais (sem token/dirCasca/plano)');
        const token = '0123456789abcdef01234567';
        return {
          status: 'prepared', token, at: '',
          folderName: args.nomePastaBase, folderPath: `${args.parentDir}/${args.nomePastaBase}`,
          parentDir: args.parentDir, stagingPath: `${args.parentDir}/.mesa-free-staging-${token}`,
          materials: args.materiais.map((/** @type {any} */ m) => ({name: m.name, bytes: m.bytes, sha256: m.sha256})),
          courseId: '', courseName: '',
        };
      },
      casca_livre_promover_plano: (args) => {
        assert.deepEqual(Object.keys(args), ['token']);
        return null;
      },
      casca_livre_promover_alvo: ({caminho}) => {
        const palco = caminho.includes('/.mesa-free-staging-');
        return {existe: palco, pasta: palco};
      },
      casca_livre_promover_conferir: (args) => {
        assert.deepEqual(Object.keys(args), ['token']);
        return null;
      },
      casca_livre_promover_commit: (args) => {
        assert.deepEqual(Object.keys(args), ['token']);
        return null;
      },
      casca_livre_promover_desfazer: (args) => {
        assert.deepEqual(Object.keys(args), ['token']);
        return null;
      },
      casca_livre_promover_esquecer: (args) => {
        assert.deepEqual(Object.keys(args), ['token']);
        return null;
      },
      casca_livre_diario_abrir: () => null,
      casca_livre_diario_marcar: () => null,
      casca_livre_diario_restaurar: () => null,
      casca_livre_diario_concluir: () => null,
      casca_livre_diarios_listar: () => [],
    },
  });
  await casca.desk.init();
  const resultado = await casca.desk.freePromote({name: 'Física Nova'});
  assert.equal(resultado.created, true);
  const id = resultado.course.id;
  const pdfNovo = {path: `${pastaNova}/materials/Aula.pdf`, page: 2, zoom: 1.5, rotation: 90, scrollX: 0, scrollY: 0, invert: false, minimized: false};
  assert.equal(resultado.data.courseId, id);
  assert.deepEqual(resultado.data.state.pdfs, [pdfNovo]);
  assert.deepEqual(resultado.data.state.pdfRotations, {[pdfNovo.path]: 90});
  assert.deepEqual(resultado.data.state.study, {title: 'Estudo livre', xopp: ''});
  assert.equal(resultado.data.state.draft, 'rascunho livre');
  assert.equal(resultado.data.state.referenceVisible, false);
  assert.equal(resultado.data.state.chatWidth, 420);
  assert.equal(resultado.data.state.calcHeight, 260);
  assert.equal(resultado.data.state.pdfSplit, 0.4);
  assert.equal(resultado.data.state.session, 'free-session:s1');
  assert.equal(resultado.data.state.ggbBase64, 'R0dC');
  assert.deepEqual(casca.configAtual().courses.map((/** @type {any} */ c) => c.id), ['curso-b1', id]);

  const salvo = casca.estadoAtual();
  assert.equal(salvo.courseId, id);
  assert.equal(salvo.activeCourseId, id);
  const curso = salvo.courseStates[id];
  assert.ok(curso, 'o desk gravado traz o courseState da matéria promovida');
  assert.deepEqual(curso.pdfs, [pdfNovo]);
  assert.deepEqual(curso.pdfRotations, {[pdfNovo.path]: 90});
  assert.equal(curso.session, 'free-session:s1');
  assert.deepEqual(curso.study, {title: 'Estudo livre', xopp: ''});
  assert.equal(curso.draft, 'rascunho livre');
  assert.deepEqual(curso.sessions.map((/** @type {any} */ s) => s.path), ['free-session:s1']);
  assert.deepEqual(curso.sessionStudies['free-session:s1'], {title: 'Estudo livre', xopp: ''});
  assert.equal(casca.cache.get(id), 'R0dC', 'ggbCache.persist grava o desenho da matéria nova (free-promotion-host.cjs:167)');
  assert.equal(salvo.free.workspaces.s1.promotion.status, 'promoted');
  assert.equal(salvo.free.workspaces.s1.promotion.courseId, id);

  const diarioComandos = casca.comandos.filter(([comando]) => comando.startsWith('casca_livre_diario'));
  assert.ok(diarioComandos.length >= 5, `esperado ciclo do diário no invoke; veio ${JSON.stringify(diarioComandos)}`);
  for (const [comando, args] of diarioComandos) {
    assert.ok(!('dirCasca' in args), `${comando} não recebe dirCasca`);
    assert.ok(!JSON.stringify(args).includes('"caminho"'), `${comando} não recebe caminho livre`);
  }
  const abrir = casca.comandos.find(([comando]) => comando === 'casca_livre_diario_abrir');
  assert.ok(abrir, 'diário aberto no fluxo de promoção');
  assert.deepEqual(Object.keys(abrir[1]).sort(), ['arquivos', 'registro', 'token']);
  assert.deepEqual(abrir[1].arquivos, [{rotulo: 'desk'}, {rotulo: 'config'}],
    'arquivos do diário só por rótulo, sem caminho');
  for (const arquivo of abrir[1].arquivos) assert.deepEqual(Object.keys(arquivo), ['rotulo']);
  const marcar = casca.comandos.filter(([comando]) => comando === 'casca_livre_diario_marcar');
  assert.deepEqual(marcar.map(([, args]) => args.fase), ['applying', 'committing', 'committed']);
  for (const [, args] of marcar) assert.deepEqual(Object.keys(args).sort(), ['fase', 'token']);
  const concluir = casca.comandos.find(([comando]) => comando === 'casca_livre_diario_concluir');
  assert.deepEqual(Object.keys(concluir[1]), ['token']);
  const listar = casca.comandos.filter(([comando]) => comando === 'casca_livre_diarios_listar');
  assert.ok(listar.length >= 1, 'boot lista os diários abertos');
  for (const [, args] of listar) assert.deepEqual(Object.keys(args), [], 'listar diários sem argumentos');
});

const SPEC_PECA = normalizarSpecAtividade({
  title: 'Busca binária', objective: 'Achar o passo da busca',
  alternativeMarkdown: 'Busca binária em lista ordenada.',
  html: '', css: '', js: '', katex: false,
  peca: {
    kit: 'roteiro', titulo: 'Busca binária', arquivo: 'busca.mjs',
    linguagem: 'JavaScript', codigo: ['const meio = 0;'], entradas: {},
    roteiro: 'passo 1: comparar o meio.',
  },
});
const HASH_PECA = 'sha256:' + sha256HexTexto(JSON.stringify(SPEC_PECA));

function atividadesQuadroOpen() {
  const base = {version: 1, generation: 1, scopeRef: 'esc', createdAt: 1};
  return {
    items: [
      {...base, id: 'act-fonte1', hash: HASH_PECA, conversationId: CONVERSA_CURSO, courseId: 'curso-b1',
        toolCallId: 'chamada-fonte', pieceCallId: 'chamada-fonte', spec: SPEC_PECA},
      {...base, id: 'act-velha', hash: 'hvelha', conversationId: 'free-session:s1', courseId: ID_LIVRE,
        toolCallId: 'call-velha', pieceCallId: 'call-velha', createdAt: 1},
      {...base, id: 'act-copia', hash: HASH_PECA, conversationId: 'free-session:s1', courseId: ID_LIVRE,
        toolCallId: 'quadro-open:act-fonte1', pieceCallId: 'quadro-open:act-fonte1', spec: SPEC_PECA, createdAt: 2},
    ],
    states: {
      [`act-fonte1@1@${HASH_PECA}`]: {values: {passo: 7, entradas: {}}, attempt: null, updatedAt: 1000},
      [`act-copia@1@${HASH_PECA}`]: {values: {passo: 7, entradas: {}}, attempt: null, updatedAt: 2000},
    },
    previews: [], generations: {},
  };
}

test('Livre: quadro-open-from-course persiste a matéria ao sair e refaz quadro/layout da Livre ao abrir', async () => {
  const conversas = new ConversasNativasFake('/sintetico');
  const sessaoCurso = conversas.plantar({id: UUID_CONVERSA_CURSO, courseId: 'curso-b1', started: 1});
  assert.equal(sessaoCurso, CONVERSA_CURSO);
  const estadoInicial = {
    courseId: 'curso-b1', activeCourseId: 'curso-b1',
    session: sessaoCurso, draft: 'rascunho do curso',
    study: {title: 'Estudo do curso', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
    courseStates: {},
    free: {
      activeId: 's1',
      sessions: {
        s1: {
          nativePath: 'free-session:s1', engine: 'opencode',
          linked: [{courseId: 'curso-b1', session: sessaoCurso}],
        },
      },
      workspaces: {
        s1: registroLivre('s1', [materialLivre('m_antigo', 'antigo.pdf', 'a')]),
      },
    },
    quadro: {'free:s1': {tabs: [], open: ''}},
  };
  const casca = await subirCasca({
    sufixo: 'quadro', estadoInicial, atividades: atividadesQuadroOpen(),
    existentes: [`${RAIZ_S1}/antigo.pdf`], conversas,
  });
  await casca.desk.init();
  const dados = await casca.desk.quadroOpenFromCourse('act-fonte1');
  assert.equal(dados.courseId, ID_LIVRE);
  assert.equal(dados.workspace.sessionId, 's1');
  assert.equal(dados.workspace.quadroOpen, 'act-copia');
  const salvo = casca.estadoAtual();
  assert.deepEqual(salvo.quadro['free:s1'], {
    tabs: ['m_antigo', 'act-velha', 'act-copia'], open: 'act-copia',
  }, 'o persist depois de selectCopy (quadro-open-host.cjs:175) refaz o quadro com restoreFreeQuadro; ordem fiel de list+reverse (activity-store.cjs:430-433; free-session-host.cjs:99-100)');
  const layout = salvo.free.sessions.s1;
  assert.equal(layout.quadroOpen, 'act-copia');
  assert.deepEqual(layout.linked, [{courseId: 'curso-b1', session: sessaoCurso}]);
  assert.equal(layout.nativePath, 'free-session:s1');
  assert.equal(layout.engine, 'opencode');
  assert.equal(layout.referenceVisible, true);
  assert.equal(layout.chatWidth, 390);
  assert.equal(layout.calcHeight, 220);
  assert.equal(layout.pdfSplit, 0.5);
  assert.deepEqual(layout.study, {title: '', xopp: ''});
  const curso = salvo.courseStates['curso-b1'];
  assert.ok(curso, 'o persist antes de sair da matéria (quadro-open-host.cjs:169) grava o estado dela');
  assert.equal(curso.draft, 'rascunho do curso');
  assert.deepEqual(curso.study, {title: 'Estudo do curso', xopp: ''});
  assert.equal(curso.session, sessaoCurso);
});

test('Livre: persist adiado roda no fim da mutação e falha de gravação não derruba a operação', async () => {
  const casca = await subirCasca({sufixo: 'adiado', estadoInicial: estadoLivreBase()});
  await casca.desk.init();
  casca.zerarGravacoes();
  casca.falharGravacaoEm((numero) => numero === 2);
  const salvo = await casca.desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'});
  assert.equal(salvo.saved, true,
    'a falha no persist adiado é logada e o freeMutate termina como na fiel (desk-guards-host.cjs:31)');
  assert.equal(casca.gravacoes(), 2,
    'o persist pedido dentro da mutação foi adiado e tentado uma vez no fim dela');
});
