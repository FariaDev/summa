// @ts-check
/* Campos da matéria depois do restauro iguais à fiel: o `afterRestore` fiel
   (`desk/main.cjs:273-279`) roda `sanitizeState` (`:274`) e depois
   `applyCourse(target)` (`:278`). No ramo de matéria
   (`desk/course-state-host.cjs:148-163`), `saved =
   sanitizeCourseState(courseStates[target])` (`:153`), `session` e o estudo
   restaurado saem de `saved` (`:157-158`), `ggbBase64` (`:159`, sem o cache em
   disco do Electron), o layout de `deskLayout({...saved, theme:
   live.state.theme})` (`:161`) e `live.state` recebe `pdfs`, `materialFolders`,
   `pdfRotations`, `ggbBase64`, `study` e `studyPlan` (`:162`). No ramo Livre,
   `applyFreeCourse` (`free-session-host.cjs:193-197`) faz `ensureFreeRecord` +
   `hydrateFreeRecord` (`:86-132`), com saneamento da entrada, `deskLayout`,
   `restoreFreeQuadro` (`:95-103`) usando materiais disponíveis e peças da
   conversa, troca/limpeza do primeiro leitor (`:115-116`) e `study` limpo.
   Os valores esperados foram derivados em Node das funções puras da fiel
   (`desk-state-sanitize.cjs`, `state-adapter.cjs`, `study.cjs`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {ConversasNativasFake} from '../testes-fakes/fake-conversas.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const CURSO = {id: 'curso-restauro', name: 'Matéria sintética restaurada', path: '/sintetico/restaurada'};
const PLANO_TOPO = {
  tasks: [{id: 'topo-1', text: 'Tarefa do topo', done: true, pdf: '/topo/topo.pdf', page: 3}],
  notes: 'nota do topo', exams: [], examDismissedOn: '',
};

/**
 * Sobe o shim real com invoke fake e aplica o backup pelo
 * `desk.backupRestoreApply`.
 * @param {{sufixo: string, estadoDoBackup: Record<string, any>, cursos?: any[],
 *   existentes?: string[], atividades?: Record<string, string>, conversas?: ConversasNativasFake}} opcoes
 */
async function subirCascaDeRestauro({sufixo, estadoDoBackup, cursos = [CURSO], existentes = [], atividades = {}, conversas = new ConversasNativasFake('/sintetico')}) {
  let estadoJson = JSON.stringify({courseId: cursos[0]?.id || 'mesa-free', draft: 'Antes do restauro'});
  const lojaAtividades = criarLojaAtividadesFake();
  if (atividades['activities.json']) lojaAtividades.semearPlano(JSON.parse(atividades['activities.json']));
  /** @type {Array<Record<string, any>>} */
  const gravacoes = [];
  const existentesSet = new Set(existentes);
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (conversas.atende(comando)) return conversas.invoke(comando, args);
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: {courses: cursos}, vault_existe: false};
      if (comando === 'casca_copia_config_ler') return {destination: '/sintetico/backup'};
      if (comando === 'casca_copia_preparar') {
        return {planId: args.planId, materials: [], replaced: [], created: [], external: []};
      }
      if (comando === 'casca_copia_confirmar_restauracao') return true;
      if (comando === 'casca_copia_aplicar') {
        estadoJson = JSON.stringify(estadoDoBackup);
        return {applied: true};
      }
      if (comando === 'casca_gravar_estado') {
        gravacoes.push(JSON.parse(args.estadoJson));
        estadoJson = args.estadoJson;
        return null;
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') {
        return args.nome && atividades[args.nome] != null ? atividades[args.nome] : null;
      }
      if (comando === 'casca_estudo_gravar') return null;
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_stat_simples') {
        return existentesSet.has(args.caminho) ? {tamanho: 10, mtimeMs: 0, ehArquivo: true} : null;
      }
      if (comando === 'casca_listar_pdfs') return [];
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?restauro-curso-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  const previa = await desk.backupRestorePreview('snap-sintetico');
  const restaurado = await desk.backupRestoreApply(previa.planId);
  return {data: restaurado.data, gravacoes};
}

/** @param {Record<string, any>} estado */
function layoutDe(estado) {
  return {
    draft: estado.draft,
    theme: estado.theme,
    referenceVisible: estado.referenceVisible,
    chatWidth: estado.chatWidth,
    calcHeight: estado.calcHeight,
    pdfSplit: estado.pdfSplit,
  };
}

test('restauro matéria: pdfs/study/studyPlan/session/ggb saem de courseStates[target] como no applyCourse fiel', async () => {
  const conversas = new ConversasNativasFake('/sintetico');
  const sessaoAlvo = conversas.plantar({courseId: CURSO.id, started: 1});
  const backup = {
    courseId: CURSO.id,
    activeCourseId: CURSO.id,
    mascot: {foo: 1},
    appIcon: 'x',
    pdfs: [{path: '/topo/topo.pdf', page: 9, zoom: 3}],
    session: 'sessao-do-topo',
    study: {title: 'Estudo do topo', xopp: ''},
    studyPlan: PLANO_TOPO,
    pdfRotations: {'/topo/topo.pdf': 90},
    materialFolders: {Topo: true},
    ggbBase64: 'VE9QTw==',
    theme: 'dark',
    draft: 'Rascunho do topo',
    referenceVisible: false,
    chatWidth: 480,
    calcHeight: 320,
    pdfSplit: .6,
    accent: 'roxo',
    readingSize: 'huge',
    readingWidth: 7,
    codeSize: '',
    pdfDark: 'qualquer',
    courseStates: {
      [CURSO.id]: {
        pdfs: [{path: '/alvo/alvo.pdf', page: 4, zoom: 1.5, rotation: 90, scrollX: 2, scrollY: 3, invert: true, minimized: false}],
        sessions: [{path: '/alvo/sessao.jsonl', started: 123}],
        session: sessaoAlvo,
        sessionStudies: {
          [sessaoAlvo]: {title: `  ${'S'.repeat(260)}  `, xopp: ''},
          'sessao-do-topo': {title: 'Estudo da sessão do topo', xopp: ''},
        },
        study: {title: 'Estudo geral do alvo', xopp: ''},
        pdfRotations: {'/alvo/alvo.pdf': 270, '': 90, '/alvo/zero.pdf': 45},
        materialFolders: {'\\Listas\\2026\\': false, '': true, x: 'não', 'A/B': true},
        studyPlan: {
          tasks: [
            {id: 'alvo-1', text: 'Resolver lista 1', done: true, pdf: '/alvo/alvo.pdf', page: 4},
            {id: 'alvo-2', text: 'Revisar', done: false, pdf: '/alvo/alvo.pdf', page: 2},
          ],
          notes: 'notas do alvo', exams: [], examDismissedOn: '',
        },
        passivityDismissals: {exercise: {day: 2, raised: true}},
        ggbBase64: 'QUxWTw==',
        draft: 'Rascunho do alvo',
        theme: 'light',
        referenceVisible: true,
        chatWidth: 520,
        calcHeight: 300,
        pdfSplit: .55,
        accent: 'violet',
        readingSize: 'small',
      },
      outro: {
        pdfs: [{path: '/outro/x.pdf', page: 1, zoom: 1}], session: 'sessao-outro', study: {title: 'Outro', xopp: ''},
        studyPlan: {tasks: [], notes: 'outro', exams: [], examDismissedOn: ''}, ggbBase64: 'T1VUUk8=',
      },
    },
  };
  const {data} = await subirCascaDeRestauro({sufixo: 'materia', estadoDoBackup: backup, conversas});
  const estado = data.state;

  assert.equal(data.courseId, CURSO.id);
  assert.deepEqual(estado.pdfs, [
    {path: '/alvo/alvo.pdf', page: 4, zoom: 1.5, rotation: 90, scrollX: 2, scrollY: 3, invert: true, minimized: false},
  ]);
  assert.equal(estado.session, sessaoAlvo, 'conversa opencode com descritor é retomada como resumeSession fiel');
  assert.deepEqual(estado.study, {title: 'S'.repeat(240), xopp: ''},
    'study vem de sessionStudies da sessão de courseStates[target], limpo como cleanStudy');
  assert.deepEqual(estado.pdfRotations, {'/alvo/alvo.pdf': 270});
  assert.deepEqual(estado.materialFolders, {'Listas/2026': false, 'A/B': true});
  assert.equal(estado.ggbBase64, 'QUxWTw==');
  assert.deepEqual(estado.studyPlan, {
    tasks: [
      {id: 'alvo-1', text: 'Resolver lista 1', done: true, pdf: '/alvo/alvo.pdf', page: 4},
      {id: 'alvo-2', text: 'Revisar', done: false, pdf: '/alvo/alvo.pdf', page: 2},
    ],
    notes: 'notas do alvo', exams: [], examDismissedOn: '',
  });
  assert.deepEqual(layoutDe(estado), {
    draft: 'Rascunho do alvo', theme: 'dark', referenceVisible: true, chatWidth: 520, calcHeight: 300, pdfSplit: .55,
  });
  assert.deepEqual(estado.mascot, {foo: 1});
  assert.equal(estado.appIcon, 'x');
  assert.equal(estado.accent, 'roxo', 'acento do topo cru, como o sanitizeState da fiel');
  assert.equal(estado.readingSize, 'huge');
  assert.equal(estado.readingWidth, 7);
  assert.equal(estado.codeSize, '');
  assert.equal(estado.pdfDark, 'qualquer');
  assert.equal(estado.courseStates.outro.ggbBase64, 'T1VUUk8=');
  assert.equal(estado.courseStates.outro.session, 'sessao-outro');
});

const ID_LIVRE = 'mesa-free';
const MATERIAL_EXISTENTE = {
  id: 'm1', name: 'Aula 1.pdf', path: '/sintetico/livre/s1/materials/Aula 1.pdf', kind: 'imported',
  bytes: 120, sha256: 'a'.repeat(64), addedAt: '2026-01-01T00:00:00.000Z',
};
const MATERIAL_AUSENTE = {
  id: 'm2', name: 'Sumiu.pdf', path: '/sintetico/livre/s1/materials/Sumiu.pdf', kind: 'imported',
  bytes: 80, sha256: 'b'.repeat(64), addedAt: '2026-01-01T00:00:00.000Z',
};
const MATERIAL_S2 = {
  id: 'm3', name: 'Fótons.pdf', path: '/sintetico/livre/s2/materials/Fótons.pdf', kind: 'generated',
  bytes: 90, sha256: 'c'.repeat(64), addedAt: '2026-01-01T00:00:00.000Z',
};

/** @param {string} id @param {Record<string, any>} [patch] */
function registroLivre(id, patch = {}) {
  return {
    version: 2, id, title: 'Sessão livre', draft: '', nativePath: `free-session:${id}`,
    materials: [], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...patch,
  };
}

test('restauro Livre: hydrateFreeRecord usa sessão ativa, materiais existentes, peças do quadro e study limpo', async () => {
  const registro = registroLivre('s1', {
    title: 'Óptica', draft: 'Rascunho do registro', materials: [MATERIAL_EXISTENTE, MATERIAL_AUSENTE],
  });
  const atividades = {
    'activities.json': JSON.stringify({
      items: [
        {id: 'act-aaa', version: 1, hash: 'h1', conversationId: 'free-session:s1', generation: 1, courseId: ID_LIVRE, toolCallId: 'call-a', pieceCallId: 'call-a', scopeRef: 's', createdAt: 1, spec: null},
        {id: 'act-bbb', version: 1, hash: 'h2', conversationId: 'free-session:s1', generation: 1, courseId: ID_LIVRE, toolCallId: 'call-b', pieceCallId: 'call-b', scopeRef: 's', createdAt: 2, spec: null},
        {id: 'act-ccc', version: 1, hash: 'h3', conversationId: 'free-session:s1', generation: 1, courseId: ID_LIVRE, toolCallId: 'call-c', scopeRef: 's', createdAt: 3, spec: null},
        {id: 'act-aaa', version: 2, hash: 'h4', conversationId: 'free-session:s1', generation: 1, courseId: ID_LIVRE, toolCallId: 'call-d', pieceCallId: 'call-d', scopeRef: 's', createdAt: 4, spec: null},
        {id: 'act-outra', version: 1, hash: 'h5', conversationId: 'outra-conversa', generation: 1, courseId: ID_LIVRE, toolCallId: 'call-e', pieceCallId: 'call-e', scopeRef: 's', createdAt: 5, spec: null},
      ],
      states: {}, previews: [], generations: {},
    }),
  };
  const backup = {
    courseId: ID_LIVRE,
    activeCourseId: ID_LIVRE,
    pdfs: [{path: '/topo/topo.pdf', page: 9, zoom: 3}],
    session: 'sessao-do-topo',
    study: {title: 'Estudo do topo', xopp: ''},
    studyPlan: PLANO_TOPO,
    pdfRotations: {'/topo/topo.pdf': 90},
    materialFolders: {Topo: true},
    ggbBase64: 'VE9QTw==',
    theme: 'dark',
    draft: 'Rascunho do topo',
    referenceVisible: false,
    chatWidth: 480,
    calcHeight: 320,
    pdfSplit: .6,
    accent: 'roxo',
    readingSize: 'huge',
    readingWidth: 7,
    codeSize: '',
    pdfDark: 'qualquer',
    quadro: {
      'free:s1': {tabs: ['antiga'], open: 'm1'},
      'free:outra': {tabs: ['x'], open: 'x'},
    },
    free: {
      activeId: 's1',
      sessions: {
        s1: {
          nativePath: 'free-session:s1', engine: 'opencode',
          draft: 'Rascunho da sessão',
          pdfs: [
            {path: '/sintetico/livre/outro.pdf', page: 7, zoom: 2},
            {path: '/sintetico/livre/segundo.pdf', page: 2, zoom: 1},
          ],
          pdfRotations: {[MATERIAL_EXISTENTE.path]: 90, '': 180},
          referenceVisible: false,
          chatWidth: 560,
          calcHeight: 340,
          pdfSplit: .45,
          study: {title: '  Estudo da Livre  ', xopp: ''},
          studyPlan: {tasks: [], notes: 'plano da sessão', exams: [], examDismissedOn: ''},
          materialFolders: {Sessao: true},
          ggbBase64: 'R0dC',
          theme: 'light',
        },
      },
      workspaces: {s1: registro},
    },
  };
  const {data} = await subirCascaDeRestauro({
    sufixo: 'livre-material',
    estadoDoBackup: backup,
    cursos: [],
    existentes: [MATERIAL_EXISTENTE.path],
    atividades,
  });
  const estado = data.state;

  assert.equal(data.courseId, ID_LIVRE);
  assert.equal(data.session, 'free-session:s1', 'sessão viva é o nativePath do registro ativo');
  assert.equal(data.workspace.sessionId, 's1');
  assert.equal(data.workspace.title, 'Óptica');
  assert.equal(data.workspace.quadroOpen, 'm1');
  assert.deepEqual(estado.pdfs, [
    {path: MATERIAL_EXISTENTE.path, page: 1, zoom: 1},
    {path: '/sintetico/livre/segundo.pdf', page: 2, zoom: 1},
  ], 'material disponível escolhido pelo quadro vira o primeiro leitor na página 1/zoom 1');
  assert.deepEqual(estado.quadro, {
    'free:s1': {tabs: ['m1', 'act-aaa', 'act-bbb'], open: 'm1'},
    'free:outra': {tabs: ['x'], open: 'x'},
  }, 'quadro sai de materiais disponíveis (m2 ausente fica fora) + peças com pieceCallId em ordem reversa');
  assert.deepEqual(estado.pdfRotations, {[MATERIAL_EXISTENTE.path]: 90});
  assert.deepEqual(layoutDe(estado), {
    draft: 'Rascunho da sessão', theme: 'dark', referenceVisible: false, chatWidth: 560, calcHeight: 340, pdfSplit: .45,
  });
  assert.deepEqual(estado.study, {title: 'Estudo da Livre', xopp: ''});
  assert.equal(estado.ggbBase64, 'R0dC');
  assert.deepEqual(estado.materialFolders, {Topo: true}, 'hydrateFreeRecord não mexe em materialFolders');
  assert.deepEqual(estado.studyPlan, PLANO_TOPO, 'hydrateFreeRecord não mexe no studyPlan do topo');
  assert.equal(estado.free.activeId, 's1');
  assert.equal(estado.free.sessions.s1.nativePath, 'free-session:s1');
  assert.equal(estado.free.sessions.s1.engine, 'opencode');
  assert.equal(estado.accent, 'roxo');
  assert.equal(estado.readingSize, 'huge');
});

test('restauro Livre: sem quadro lembrado, o primeiro PDF escolhe a aba do material como readerPath do quadro', async () => {
  const registro = registroLivre('s2', {title: 'Física', materials: [MATERIAL_S2]});
  const backup = {
    courseId: ID_LIVRE,
    activeCourseId: ID_LIVRE,
    theme: 'light',
    draft: 'topo',
    referenceVisible: false,
    chatWidth: 480,
    calcHeight: 320,
    pdfSplit: .6,
    pdfs: [{path: '/topo/topo.pdf', page: 9, zoom: 3}],
    studyPlan: PLANO_TOPO,
    free: {
      activeId: 's2',
      sessions: {
        s2: {
          draft: 'Rascunho s2',
          pdfs: [{path: MATERIAL_S2.path, page: 5, zoom: 1.5}],
          pdfRotations: {[MATERIAL_S2.path]: 180},
          referenceVisible: true,
          chatWidth: 420,
          calcHeight: 260,
          pdfSplit: .5,
          study: {title: 'Estudo s2', xopp: ''},
          ggbBase64: 'UzI=',
        },
      },
      workspaces: {s2: registro},
    },
  };
  const {data} = await subirCascaDeRestauro({
    sufixo: 'livre-reader-path',
    estadoDoBackup: backup,
    cursos: [],
    existentes: [MATERIAL_S2.path],
  });
  const estado = data.state;

  assert.deepEqual(estado.quadro, {'free:s2': {tabs: ['m3'], open: 'm3'}});
  assert.deepEqual(estado.pdfs, [{path: MATERIAL_S2.path, page: 5, zoom: 1.5}],
    'o material escolhido é o próprio PDF aberto: a página/zoom salvos ficam');
  assert.deepEqual(layoutDe(estado), {
    draft: 'Rascunho s2', theme: 'light', referenceVisible: true, chatWidth: 420, calcHeight: 260, pdfSplit: .5,
  });
  assert.equal(estado.ggbBase64, 'UzI=');
});

test('restauro Livre: peça aberta no quadro não é material e o primeiro leitor ausente é limpo', async () => {
  const registro = registroLivre('s3', {title: 'Peças', materials: [MATERIAL_EXISTENTE, MATERIAL_AUSENTE]});
  const atividades = {
    'activities.json': JSON.stringify({
      items: [{
        id: 'act-peca', version: 1, hash: 'hp', conversationId: 'free-session:s3', generation: 1,
        courseId: ID_LIVRE, toolCallId: 'call-p', pieceCallId: 'call-p', scopeRef: 's', createdAt: 1, spec: null,
      }],
      states: {}, previews: [], generations: {},
    }),
  };
  const backup = {
    courseId: ID_LIVRE,
    activeCourseId: ID_LIVRE,
    theme: 'dark',
    quadro: {'free:s3': {tabs: ['antiga'], open: 'act-peca'}},
    free: {
      activeId: 's3',
      sessions: {
        s3: {
          pdfs: [{path: '/sintetico/livre/ausente.pdf', page: 8, zoom: 2}],
          study: {title: 'Peças', xopp: ''},
          ggbBase64: '',
        },
      },
      workspaces: {s3: registro},
    },
  };
  const {data} = await subirCascaDeRestauro({
    sufixo: 'livre-peca',
    estadoDoBackup: backup,
    cursos: [],
    existentes: [MATERIAL_EXISTENTE.path],
    atividades,
  });
  const estado = data.state;

  assert.deepEqual(estado.quadro['free:s3'], {tabs: ['m1', 'act-peca'], open: 'act-peca'});
  assert.deepEqual(estado.pdfs, [{path: '', page: 1, zoom: 1}],
    'peça aberta não é material; o primeiro PDF ausente vira painel vazio 1/1');
});
