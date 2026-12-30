// @ts-check
/* Layout depois do restauro igual à fiel: o `afterRestore` da fiel
   (`desk/main.cjs:273-279`) faz `sanitizeState` e depois `applyCourse(target)`
   + `initialData()`. No `applyCourse` de matéria (`course-state-host.cjs:148-162`)
   o layout vivo sai de `deskLayout({...sanitizeCourseState(courseStates[target]),
   theme: live.state.theme})`: os seis campos vêm de `courseStates[target]`, o
   tema é o do topo normalizado, e acento/leitura ficam os do topo crus do
   `sanitizeState`. Sem `estadoSintetico` de base, campo ausente no backup não
   vira padrão sintético. Os valores esperados foram derivados rodando as
   funções puras da fiel em Node (`desk-state-sanitize.cjs` +
   `state-adapter.cjs`). */
import test from 'node:test';
import assert from 'node:assert/strict';

const CURSO = {id: 'curso-restauro', name: 'Matéria sintética restaurada', path: '/sintetico/restaurada'};

/**
 * Sobe o shim real com invoke fake, faz o boot e planta o backup como estado
 * restaurado pelo `casca_copia_aplicar`.
 * @param {{sufixo: string, estadoDoBackup: Record<string, any>}} opcoes
 */
async function subirCascaDeRestauro({sufixo, estadoDoBackup}) {
  let estadoJson = JSON.stringify({courseId: CURSO.id, activeCourseId: CURSO.id, draft: 'Antes do restauro'});
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: {courses: [CURSO]}, vault_existe: false};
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
        estadoJson = args.estadoJson;
        return null;
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?restauro-layout-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  const previa = await desk.backupRestorePreview('snap-sintetico');
  const restaurado = await desk.backupRestoreApply(previa.planId);
  return restaurado.data;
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

test('restauro layout (a): backup sem courseStates[target] usa o deskLayout da matéria vazia, não o topo sintético', async () => {
  const backup = {
    courseId: CURSO.id,
    activeCourseId: CURSO.id,
    draft: 'Rascunho do topo',
    theme: 'dark',
    referenceVisible: false,
    chatWidth: 480,
    calcHeight: 320,
    pdfSplit: .6,
  };
  const data = await subirCascaDeRestauro({sufixo: 'sem-curso', estadoDoBackup: backup});
  const estado = data.state;

  assert.equal(data.courseId, CURSO.id);
  assert.deepEqual(layoutDe(estado), {
    draft: '', theme: 'dark', referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: .5,
  });
  assert.equal(Object.hasOwn(estado, 'accent'), false, 'sem estadoSintetico de base: accent ausente continua ausente');
  assert.equal(Object.hasOwn(estado, 'readingSize'), false, 'leitura ausente continua ausente');
  assert.equal(Object.hasOwn(estado, 'bookmarksVisible'), false, 'campo só do estado sintético não nasce no restauro');
});

test('restauro layout (b): layout do topo diferente de courseStates[target] usa o da matéria e o tema normalizado do topo', async () => {
  const backup = {
    courseId: CURSO.id,
    activeCourseId: CURSO.id,
    theme: 'dark',
    draft: 'topo',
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
        draft: 'rascunho da matéria',
        theme: 'light',
        referenceVisible: true,
        chatWidth: 520,
        calcHeight: 300,
        pdfSplit: .55,
        accent: 'violet',
        readingSize: 'small',
      },
    },
  };
  const data = await subirCascaDeRestauro({sufixo: 'topo-diverge', estadoDoBackup: backup});
  const estado = data.state;

  assert.deepEqual(layoutDe(estado), {
    draft: 'rascunho da matéria', theme: 'dark', referenceVisible: true, chatWidth: 520, calcHeight: 300, pdfSplit: .55,
  });
  assert.equal(estado.accent, 'roxo', 'acento é o do topo cru, como no sanitizeState da fiel');
  assert.equal(estado.readingSize, 'huge', 'leitura é a do topo cru, não a de courseStates[target]');
  assert.equal(estado.readingWidth, 7);
  assert.equal(estado.codeSize, '');
  assert.equal(estado.pdfDark, 'qualquer');
});

test('restauro layout (b2): tema inválido no topo vence o tema de courseStates[target] e cai em auto', async () => {
  const backup = {
    courseId: CURSO.id,
    activeCourseId: CURSO.id,
    theme: 'roxo',
    courseStates: {
      [CURSO.id]: {theme: 'dark', draft: 42, referenceVisible: 'x', chatWidth: 520, calcHeight: '300', pdfSplit: .55},
    },
  };
  const data = await subirCascaDeRestauro({sufixo: 'tema-topo-invalido', estadoDoBackup: backup});
  const estado = data.state;

  assert.deepEqual(layoutDe(estado), {
    draft: '', theme: 'auto', referenceVisible: true, chatWidth: 520, calcHeight: 300, pdfSplit: .55,
  });
});

test('restauro layout (Livre): layout sai da sessão ativa do free e o tema do topo, como o hydrateFreeRecord fiel', async () => {
  const workspace = {
    version: 2, id: 's1', title: 'Livre', draft: 'rascunho do registro', nativePath: '',
    materials: [], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const backup = {
    courseId: 'mesa-free',
    activeCourseId: 'mesa-free',
    theme: 'dark',
    draft: 'topo',
    referenceVisible: false,
    chatWidth: 480,
    calcHeight: 320,
    pdfSplit: .6,
    accent: 'roxo',
    readingSize: 'huge',
    readingWidth: 7,
    codeSize: '',
    pdfDark: 'qualquer',
    free: {
      activeId: 's1',
      sessions: {
        s1: {
          draft: 'rascunho livre', theme: 'light', referenceVisible: true,
          chatWidth: 520, calcHeight: 300, pdfSplit: .55,
          accent: 'violet', readingSize: 'small',
        },
      },
      workspaces: {s1: workspace},
    },
  };
  const data = await subirCascaDeRestauro({sufixo: 'livre', estadoDoBackup: backup});
  const estado = data.state;

  assert.equal(data.courseId, 'mesa-free');
  assert.deepEqual(layoutDe(estado), {
    draft: 'rascunho livre', theme: 'dark', referenceVisible: true, chatWidth: 520, calcHeight: 300, pdfSplit: .55,
  });
  assert.equal(estado.accent, 'roxo');
  assert.equal(estado.readingSize, 'huge');
  assert.equal(estado.readingWidth, 7);
  assert.equal(estado.codeSize, '');
  assert.equal(estado.pdfDark, 'qualquer');
});

test('restauro layout (c): caso já coberto (layout fora do padrão no topo e em courseStates[target]) continua igual à fiel', async () => {
  const backup = {
    courseId: CURSO.id,
    activeCourseId: CURSO.id,
    mascot: {foo: 1},
    appIcon: 'x',
    draft: 42,
    theme: 'roxo',
    chatWidth: 1000,
    calcHeight: 5000,
    pdfSplit: .05,
    referenceVisible: 'x',
    accent: 'roxo',
    readingSize: 'huge',
    readingWidth: 7,
    codeSize: '',
    pdfDark: 'qualquer',
    courseStates: {
      [CURSO.id]: {theme: 'dark', chatWidth: 1000, calcHeight: 5000, pdfSplit: .05, draft: 42, referenceVisible: 'x'},
    },
  };
  const data = await subirCascaDeRestauro({sufixo: 'caso-coberto', estadoDoBackup: backup});
  const estado = data.state;

  assert.deepEqual(layoutDe(estado), {
    draft: '', theme: 'auto', referenceVisible: true, chatWidth: 700, calcHeight: 900, pdfSplit: .2,
  });
  assert.deepEqual(estado.mascot, {foo: 1});
  assert.equal(estado.appIcon, 'x');
  assert.equal(estado.accent, 'roxo');
  assert.equal(estado.readingSize, 'huge');
  assert.equal(estado.readingWidth, 7);
  assert.equal(estado.codeSize, '');
  assert.equal(estado.pdfDark, 'qualquer');
});
