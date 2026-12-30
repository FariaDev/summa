// @ts-check
/* Restauro de backup espelha a fiel: o `afterRestore` (`main.cjs:273-279`)
   roda só `sanitizeState` (`desk-state-sanitize.cjs:90-152`) — não a limpeza
   completa de `loadBootState` (`boot-host.mts:113-120`). No porte,
   `recarregarAposRestaurar` aplica só o espelho `sanitizarEstadoFiel`; a
   carga (`normalizarEstadoCarregado`) continua sendo sanitizeState + offsets
   + deskLayout + preferências + `mascot`/`appIcon` fora. Os casos provam pelo
   `desk.backupRestoreApply()` real que o saneamento de `sanitizeState` vale
   no estado vivo, que `mascot`/layout fora do padrão ficam como na fiel
   (layout normalizado pelo `deskLayout` do `applyCourse` sobre
   `courseStates[target]`, `mascot`/`appIcon`/acento/leitura/offsets crus) e
   que estado válido fica como está. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {ConversasNativasFake} from '../testes-fakes/fake-conversas.mjs';

const CURSO = {id: 'curso-restauro', name: 'Matéria sintética restaurada', path: '/sintetico/restaurada'};
const XOPP_AUTORIZADO = '/caderno/autorizado.xopp';
const PLANO_VAZIO = {tasks: [], notes: '', exams: [], examDismissedOn: ''};

/**
 * Sobe o shim real com invoke fake, faz o boot e expõe o estado que o
 * `casca_copia_aplicar` planta como estado restaurado.
 * @param {{sufixo: string, estadoInicial: Record<string, any>, estadoDoBackup: Record<string, any>, conversas?: ConversasNativasFake,
 *   aoAplicar?: () => void, extra?: (comando: string, args: any) => any}} opcoes
 */
async function subirCascaDeRestauro({sufixo, estadoInicial, estadoDoBackup, conversas = new ConversasNativasFake('/sintetico'), aoAplicar = () => {}, extra = () => undefined}) {
  let estadoJson = JSON.stringify(estadoInicial);
  /** @type {Array<Record<string, any>>} */
  const gravacoes = [];
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      const outra = await extra(comando, args);
      if (outra !== undefined) return outra;
      if (conversas.atende(comando)) return conversas.invoke(comando, args);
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
        aoAplicar();
        return {applied: true};
      }
      if (comando === 'casca_gravar_estado') {
        gravacoes.push(JSON.parse(args.estadoJson));
        estadoJson = args.estadoJson;
        return null;
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return args.caminho === XOPP_AUTORIZADO ? args.caminho : null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?restauro-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  const inicial = await desk.init();
  return {desk, inicial, gravacoes};
}

/** @param {Record<string, any>} estadoSujo */
const estadoSujoDoBackup = (estadoSujo) => ({
  courseId: CURSO.id,
  activeCourseId: CURSO.id,
  ...estadoSujo,
});

test('restauro: estado sujo do backup entra saneado como na carga da fiel', async () => {
  const estadoSujo = estadoSujoDoBackup({
    pdfs: 'não é lista',
    session: 42,
    study: {title: '  Cálculo  ', xopp: ' /fora.xopp '},
    pdfRotations: {'/a.pdf': 90, '/b.pdf': 45, '': 180},
    materialFolders: {'\\Listas\\2024\\': false, '': true, x: 'não', 'A/B': true},
    ggbBase64: 9,
    viewLayout: {
      chatWidth: 1000, calcHeight: '300', pdfSplit: .95, chatCollapsed: 1,
      calculatorCollapsed: true, referenceVisible: false, minimized: [true, false], extra: 'x',
    },
    layoutPresets: null,
    free: {
      activeId: 'sumiu',
      sessions: {
        'ok-1': {
          pdfs: 'x',
          sessions: [{path: '/s'}, {path: ''}, 3],
          session: 7,
          sessionStudies: [],
          study: 'x',
          pdfRotations: {'/a.pdf': 45, '/b.pdf': 270},
          materialFolders: {A: true, B: 'x'},
          studyPlan: {tasks: [{id: 't1', text: 7, done: 'sim', pdf: '/x.pdf', page: -5}]},
          passivityDismissals: {exercise: {day: 3, raised: 'sim'}, reviewRedo: {day: -1, raised: true}},
          ggbBase64: 9,
        },
        'inválido!': {pdfs: []},
      },
    },
    conferirApp: {app: '  Blocos  ', key: 'forjada'},
    conferirGlobal: 'sim',
    uiLanguage: 'fr',
    tutorLanguage: 'es',
    opencodeModel: 'm'.repeat(130),
    opencodePaidOk: 1,
    pdfModels: {a: {model: 'livre', options: {}}, ruim: {model: 'nao-existe'}},
    quadro: {
      'free:ok-1': {tabs: ['a', 'a', '', 5], open: 7},
      'course:x': {tabs: [], open: ''},
      ruim: {tabs: ['x']},
    },
    modelRecents: {opencode: [['opencode', 'ok'], ['ruim'], [1, 2]], pi: 'x'},
    modelFavorites: {opencode: [['opencode', 'fav'], ['x']]},
    modelDefault: {provider: '  opencode ', id: '  x ', effort: 7},
    modelLast: 'ruim',
    sidechatDetached: 'sim',
    sidechatAlwaysOnTop: 1,
    sidechatDetachedBounds: {x: 'a', y: 0, width: 0, height: 0},
    miniAlwaysOnTop: 'não',
    inkReading: 1,
    passivityNotice: 0,
    webSearch: 'true',
    composerPins: ['check', 'bogus', 'attach-file', 'phone-photo'],
    a11y: {reduceMotion: 'sim', uiScale: 1.25, moreContrast: true, underlineLinks: false, extra: 1},
    composerAlong: 'não',
    releaseNotesSeen: 'v'.repeat(30),
    courseStates: {
      [CURSO.id]: {
        pdfs: 'não é lista',
        session: 42,
        study: {title: '  Cálculo  ', xopp: ' /fora.xopp '},
        pdfRotations: {'/a.pdf': 90, '/b.pdf': 45, '': 180},
        materialFolders: {'\\Listas\\2024\\': false, '': true, x: 'não', 'A/B': true},
        ggbBase64: 9,
      },
      curso1: {
        pdfs: 'x',
        sessions: [{path: '/s'}, {path: ''}, 3],
        session: 9,
        sessionStudies: [],
        study: null,
        pdfRotations: {'/a.pdf': 45, '/b.pdf': 270},
        materialFolders: {A: true},
        studyPlan: {tasks: 'x'},
        passivityDismissals: {exercise: {day: 2}},
        ggbBase64: 1,
      },
    },
    composerHeight: '120.4',
    bounds: {x: 0, y: 0, width: 0, height: 10},
    sidechatBounds: {x: 'a', y: 0, width: 10, height: 10},
    miniBounds: {x: 10, y: 20, width: 360, height: 480},
    pdfPageOffsets: {'/a.pdf': 3, 'rel.pdf': 2, '/b.pdf': 1.5, '/c.pdf': 2000000},
    mascot: {foo: 1},
    appIcon: 'x',
    theme: 'roxo',
    accent: 'roxo',
    readingSize: 'huge',
    readingWidth: 7,
    codeSize: '',
    pdfDark: 'qualquer',
    draft: 42,
    chatWidth: 1000,
    calcHeight: 5000,
    pdfSplit: .05,
    referenceVisible: 'x',
    extra: 7,
  });
  const conversas = new ConversasNativasFake('/sintetico');
  const {desk} = await subirCascaDeRestauro({
    conversas,
    sufixo: 'sujo',
    estadoInicial: {courseId: CURSO.id, activeCourseId: CURSO.id, draft: 'Antes do restauro'},
    estadoDoBackup: estadoSujo,
  });
  const previa = await desk.backupRestorePreview('snap-sintetico');
  const restaurado = await desk.backupRestoreApply(previa.planId);
  const estado = restaurado.data.state;

  assert.deepEqual(estado.pdfs, []);
  assert.match(estado.session, /^\/sintetico\/conversations\/opencode-[0-9a-f-]{36}\.json$/,
    'session 42 vira "" e o caminho ausente ganha sessão nova (resumeSession)');
  assert.equal(conversas.ler(estado.session)?.courseId, CURSO.id, 'a sessão nova tem descritor da matéria');
  assert.deepEqual(estado.study, {title: 'Cálculo', xopp: ''});
  assert.deepEqual(estado.pdfRotations, {'/a.pdf': 90});
  assert.deepEqual(estado.materialFolders, {'Listas/2024': false, 'A/B': true});
  assert.equal(estado.ggbBase64, '');
  assert.deepEqual(estado.viewLayout, {
    chatWidth: 700, calcHeight: 300, pdfSplit: .8,
    calculatorCollapsed: true, referenceVisible: false, minimized: [true, false],
  });
  assert.deepEqual(estado.layoutPresets, {version: 1, presets: []});
  assert.deepEqual(estado.free, {
    activeId: 'ok-1',
    sessions: {
      'ok-1': {
        pdfs: [], sessions: [{path: '/s'}], session: '', sessionStudies: {}, study: {},
        tabs: null, pdfRotations: {'/b.pdf': 270}, pdfPapers: null, materialFolders: {A: true},
        studyPlan: {tasks: [{id: 't1', text: '', done: false, pdf: '/x.pdf', page: 1}], notes: '', exams: [], examDismissedOn: ''},
        passivityDismissals: {exercise: {day: 3, raised: false}}, ggbBase64: '',
      },
    },
  });
  assert.deepEqual(estado.conferirApp, {app: 'Blocos', key: 'blocos'});
  assert.equal(estado.conferirGlobal, false);
  assert.equal(estado.uiLanguage, '');
  assert.equal(estado.tutorLanguage, 'follow');
  assert.equal(estado.opencodeModel, 'm'.repeat(120));
  assert.equal(estado.opencodePaidOk, false);
  assert.deepEqual(estado.pdfModels, {a: {model: 'livre', options: {}}});
  assert.deepEqual(estado.quadro, {'free:ok-1': {tabs: ['a'], open: ''}});
  assert.deepEqual(estado.modelRecents, {opencode: [['opencode', 'ok']]});
  assert.deepEqual(estado.modelFavorites, {opencode: [['opencode', 'fav']]});
  assert.deepEqual(estado.modelDefault, {provider: 'opencode', id: 'x', effort: ''});
  assert.equal(estado.modelLast, null);
  assert.equal(estado.sidechatDetached, false);
  assert.equal(estado.sidechatAlwaysOnTop, false);
  assert.equal('sidechatDetachedBounds' in estado, false);
  assert.equal(estado.miniAlwaysOnTop, true);
  assert.equal(estado.inkReading, false);
  assert.equal(estado.passivityNotice, true);
  assert.equal(estado.webSearch, false);
  assert.deepEqual(estado.composerPins, ['check', 'attach-file']);
  assert.deepEqual(estado.a11y, {reduceMotion: false, uiScale: 1.25, moreContrast: true, underlineLinks: false, textSpacing: false});
  assert.equal(estado.composerAlong, true);
  assert.equal(estado.releaseNotesSeen, 'v'.repeat(24));
  assert.deepEqual(estado.courseStates.curso1, {
    pdfs: [], sessions: [{path: '/s'}], session: '', sessionStudies: {}, study: {},
    tabs: null, pdfRotations: {'/b.pdf': 270}, pdfPapers: null, materialFolders: {A: true},
    studyPlan: PLANO_VAZIO, passivityDismissals: {exercise: {day: 2, raised: false}}, ggbBase64: '',
  });
  assert.equal(estado.composerHeight, 120);
  assert.equal('bounds' in estado, false);
  assert.equal('sidechatBounds' in estado, false);
  assert.deepEqual(estado.miniBounds, {x: 10, y: 20, width: 360, height: 480});
  assert.deepEqual(estado.pdfPageOffsets, {'/a.pdf': 3, 'rel.pdf': 2, '/b.pdf': 1.5, '/c.pdf': 2000000},
    'restauro não passa por sanitizePdfPageOffsets (isso é do loadBootState fiel)');
  assert.equal(Object.hasOwn(estado, 'mascot'), true, 'sanitizeState preserva mascot');
  assert.deepEqual(estado.mascot, {foo: 1});
  assert.equal(Object.hasOwn(estado, 'appIcon'), true, 'sanitizeState preserva appIcon');
  assert.equal(estado.appIcon, 'x');
  assert.equal(estado.theme, 'auto', 'tema do topo normalizado pelo deskLayout do applyCourse');
  assert.equal(estado.accent, 'roxo', 'sanitizeState não normaliza accent; applyCourse não mexe nele');
  assert.equal(estado.readingSize, 'huge');
  assert.equal(estado.readingWidth, 7);
  assert.equal(estado.codeSize, '');
  assert.equal(estado.pdfDark, 'qualquer');
  assert.equal(estado.draft, '', 'courseStates[target] sem layout: deskLayout da matéria vazia');
  assert.equal(estado.chatWidth, 390);
  assert.equal(estado.calcHeight, 220);
  assert.equal(estado.pdfSplit, .5);
  assert.equal(estado.referenceVisible, true);
  assert.equal(estado.extra, 7, 'campo desconhecido do backup segue intacto');
});

test('restauro: backup com mascot e layout fora do padrão fica igual ao estado vivo da fiel', async () => {
  /* Fiel (`desk/main.cjs:273-279`): `afterRestore` faz `state=sanitizeState(...)`
     e `applyCourse(target)` + `initialData()`; não há `loadBootState` de novo.
     O layout vivo sai de `deskLayout` sobre o `courseStates[target]` restaurado
     (`course-state-host.cjs:161-162`) e os campos fora do `sanitizeState`
     (mascot, appIcon, accent, preferências de leitura, offsets) ficam crus. */
  const backup = estadoSujoDoBackup({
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
    pdfPageOffsets: {'/a.pdf': 2.5, 'rel.pdf': 3},
    bounds: {x: 0, y: 0, width: 0, height: 10},
    sidechatBounds: {x: 'a', y: 0, width: 10, height: 10},
    sidechatDetachedBounds: {x: 0, y: 0, width: 400, height: 700},
    courseStates: {
      [CURSO.id]: {
        chatWidth: 1000, calcHeight: 5000, pdfSplit: .05, draft: 42, referenceVisible: 'x',
      },
    },
  });
  const {desk} = await subirCascaDeRestauro({
    sufixo: 'mascot-layout',
    estadoInicial: {courseId: CURSO.id, activeCourseId: CURSO.id, draft: 'Antes do restauro'},
    estadoDoBackup: backup,
  });
  const previa = await desk.backupRestorePreview('snap-sintetico');
  const restaurado = await desk.backupRestoreApply(previa.planId);
  const estado = restaurado.data.state;

  assert.deepEqual(estado.mascot, {foo: 1}, 'mascot do backup segue vivo, como na fiel');
  assert.equal(estado.appIcon, 'x', 'appIcon do backup segue vivo, como na fiel');
  assert.equal(estado.chatWidth, 700, 'deskLayout normaliza o layout da matéria restaurada');
  assert.equal(estado.calcHeight, 900);
  assert.equal(estado.pdfSplit, .2);
  assert.equal(estado.draft, '');
  assert.equal(estado.theme, 'auto');
  assert.equal(estado.referenceVisible, true);
  assert.equal(estado.accent, 'roxo', 'acento cru: sanitizeState não normaliza');
  assert.equal(estado.readingSize, 'huge', 'leitura crua: sanitizeState não normaliza');
  assert.equal(estado.readingWidth, 7);
  assert.equal(estado.codeSize, '');
  assert.equal(estado.pdfDark, 'qualquer');
  assert.deepEqual(estado.pdfPageOffsets, {'/a.pdf': 2.5, 'rel.pdf': 3}, 'offsets crus: fora do sanitizeState');
  assert.equal('bounds' in estado, false, 'bounds inválido cai no asBounds do sanitizeState');
  assert.equal('sidechatBounds' in estado, false, 'ambos existem: vale sidechatBounds (inválido cai fora)');
  assert.equal('sidechatDetachedBounds' in estado, false, 'nome antigo do porte não sobrevive');
});

test('restauro: estado válido do backup fica como está', async () => {
  const conversas = new ConversasNativasFake('/sintetico');
  const sessaoOk = conversas.plantar({courseId: CURSO.id, started: 1});
  const plano = {tasks: [{id: 'p1', text: 'Tarefa', done: true, pdf: '/iso/a.pdf', page: 4}], notes: 'notas', exams: [], examDismissedOn: ''};
  const valido = estadoSujoDoBackup({
    pdfs: [{path: '/iso/a.pdf', page: 2, zoom: 1.25, rotation: 90, scrollX: 1, scrollY: 2, invert: true, minimized: false}],
    session: sessaoOk,
    study: {title: `  ${'T'.repeat(260)}  `, xopp: ` ${XOPP_AUTORIZADO} `},
    pdfRotations: {'/iso/a.pdf': 180},
    materialFolders: {Listas: false},
    ggbBase64: 'QUJD',
    viewLayout: {chatWidth: 520, calcHeight: 310, pdfSplit: .55, chatCollapsed: true, calculatorCollapsed: false, referenceVisible: true, minimized: [true, false]},
    layoutPresets: {version: 1, presets: [{
      id: 'abc-1', name: 'Leitura',
      layout: {chatWidth: 420, calcHeight: 240, pdfSplit: .5, chatCollapsed: false, calculatorCollapsed: false, referenceVisible: true, minimized: [true]},
      builtin: false,
    }]},
    free: {activeId: 'ok-1', sessions: {'ok-1': {
      pdfs: [{path: '/iso/a.pdf', page: 2, zoom: 1}], sessions: [{path: '/s1'}], session: '/s1',
      sessionStudies: {'/s1': {title: 'Aula'}}, study: {title: 'Estudo', xopp: ''},
      tabs: null, pdfRotations: {'/iso/a.pdf': 90}, pdfPapers: null, materialFolders: {A: true}, studyPlan: PLANO_VAZIO,
      passivityDismissals: {exercise: {day: 3, raised: true}}, ggbBase64: 'R0dC',
    }}},
    conferirApp: {app: 'Xournal++', key: 'forjada', processId: '42'},
    conferirGlobal: true,
    uiLanguage: 'en',
    tutorLanguage: 'pt-BR',
    opencodeModel: 'modelo-ok',
    opencodePaidOk: true,
    pdfModels: {a: {model: 'livre', options: {}}},
    quadro: {'free:ok-1': {tabs: ['a', 'b'], open: 'a'}},
    modelRecents: {opencode: [['opencode', 'gpt']]},
    modelFavorites: {opencode: [['opencode', 'fav']]},
    modelDefault: {provider: 'opencode', id: 'gpt', effort: 'high'},
    modelLast: {provider: 'opencode', id: 'gpt', effort: ''},
    sidechatDetached: true,
    sidechatAlwaysOnTop: true,
    sidechatBounds: {x: 100, y: 120, width: 400, height: 700},
    miniAlwaysOnTop: false,
    inkReading: true,
    passivityNotice: false,
    webSearch: true,
    composerPins: ['attach-file', 'phone-photo'],
    a11y: {reduceMotion: true, uiScale: 1.1, moreContrast: true, underlineLinks: true, textSpacing: true},
    composerAlong: false,
    releaseNotesSeen: '1.5.3',
    courseStates: {
      [CURSO.id]: {
        pdfs: [{path: '/iso/a.pdf', page: 2, zoom: 1.25, rotation: 90, scrollX: 1, scrollY: 2, invert: true, minimized: false}],
        sessions: [], session: sessaoOk, sessionStudies: {},
        study: {title: `  ${'T'.repeat(260)}  `, xopp: ` ${XOPP_AUTORIZADO} `},
        tabs: null, pdfRotations: {'/iso/a.pdf': 180}, pdfPapers: null, materialFolders: {Listas: false}, studyPlan: plano,
        passivityDismissals: {}, ggbBase64: 'QUJD',
        draft: 'rascunho', theme: 'dark', chatWidth: 480, calcHeight: 320, pdfSplit: .6, referenceVisible: false,
      },
      'curso-1': {
        pdfs: [{path: '/iso/b.pdf'}], sessions: [{path: '/s'}], session: '/s', sessionStudies: {},
        study: {title: 'B', xopp: ''}, tabs: null, pdfRotations: {'/iso/b.pdf': 270}, pdfPapers: null, materialFolders: {B: false},
        studyPlan: PLANO_VAZIO, passivityDismissals: {}, ggbBase64: '',
      },
    },
    composerHeight: 144,
    bounds: {x: 10, y: 20, width: 1200, height: 800},
    miniBounds: {x: 200, y: 220, width: 360, height: 480},
    pdfPageOffsets: {'/iso/a.pdf': 3},
    theme: 'dark', accent: 'violet', readingSize: 'larger', readingWidth: 'wide', codeSize: 'large', pdfDark: 'soft',
    draft: 'rascunho', chatWidth: 480, calcHeight: 320, pdfSplit: .6, referenceVisible: false,
    studyPlan: plano,
  });
  const {desk} = await subirCascaDeRestauro({
    sufixo: 'valido',
    estadoInicial: {courseId: CURSO.id, activeCourseId: CURSO.id, draft: 'Antes do restauro'},
    estadoDoBackup: valido,
    conversas,
  });
  const previa = await desk.backupRestorePreview('snap-sintetico');
  const restaurado = await desk.backupRestoreApply(previa.planId);
  const estado = restaurado.data.state;

  assert.deepEqual(estado.pdfs, valido.pdfs);
  assert.equal(estado.session, sessaoOk);
  assert.deepEqual(estado.study, {title: 'T'.repeat(240), xopp: XOPP_AUTORIZADO});
  assert.deepEqual(estado.pdfRotations, {'/iso/a.pdf': 180});
  assert.deepEqual(estado.materialFolders, {Listas: false});
  assert.equal(estado.ggbBase64, 'QUJD');
  assert.deepEqual(estado.viewLayout, valido.viewLayout);
  assert.deepEqual(estado.layoutPresets, valido.layoutPresets);
  assert.deepEqual(estado.free, valido.free);
  assert.deepEqual(estado.conferirApp, {app: 'Xournal++', key: 'xournal++', processId: '42'});
  assert.equal(estado.conferirGlobal, true);
  assert.equal(estado.uiLanguage, 'en');
  assert.equal(estado.tutorLanguage, 'pt-BR');
  assert.equal(estado.opencodeModel, 'modelo-ok');
  assert.equal(estado.opencodePaidOk, true);
  assert.deepEqual(estado.pdfModels, valido.pdfModels);
  assert.deepEqual(estado.quadro, valido.quadro);
  assert.deepEqual(estado.modelRecents, valido.modelRecents);
  assert.deepEqual(estado.modelFavorites, valido.modelFavorites);
  assert.deepEqual(estado.modelDefault, valido.modelDefault);
  assert.deepEqual(estado.modelLast, valido.modelLast);
  assert.equal(estado.sidechatDetached, true);
  assert.equal(estado.sidechatAlwaysOnTop, true);
  assert.deepEqual(estado.sidechatBounds, valido.sidechatBounds);
  assert.equal(estado.miniAlwaysOnTop, false);
  assert.equal(estado.inkReading, true);
  assert.equal(estado.passivityNotice, false);
  assert.equal(estado.webSearch, true);
  assert.deepEqual(estado.composerPins, ['attach-file', 'phone-photo']);
  assert.deepEqual(estado.a11y, valido.a11y);
  assert.equal(estado.composerAlong, false);
  assert.equal(estado.releaseNotesSeen, '1.5.3');
  assert.deepEqual(estado.courseStates, valido.courseStates);
  assert.equal(estado.composerHeight, 144);
  assert.deepEqual(estado.bounds, valido.bounds);
  assert.deepEqual(estado.miniBounds, valido.miniBounds);
  assert.deepEqual(estado.pdfPageOffsets, {'/iso/a.pdf': 3});
  assert.deepEqual(estado.studyPlan, plano);
  assert.equal(estado.theme, 'dark');
  assert.equal(estado.accent, 'violet');
  assert.equal(estado.readingSize, 'larger');
  assert.equal(estado.readingWidth, 'wide');
  assert.equal(estado.codeSize, 'large');
  assert.equal(estado.pdfDark, 'soft');
  assert.equal(estado.draft, 'rascunho');
  assert.equal(estado.chatWidth, 480);
  assert.equal(estado.calcHeight, 320);
  assert.equal(estado.pdfSplit, .6);
  assert.equal(estado.referenceVisible, false);
});

test('restauro: a tela de antes não é gravada por cima do que acabou de voltar', async () => {
  const doBackup = {pdfs: [], draft: 'do backup', studyPlan: {tasks: [], notes: 'plano do backup', exams: []}};
  /** @type {any} */
  let desk = null;
  let aplicado = false;
  const ambiente = await subirCascaDeRestauro({
    sufixo: 'save-no-meio',
    estadoInicial: {courseId: CURSO.id, activeCourseId: CURSO.id},
    estadoDoBackup: {courseId: CURSO.id, activeCourseId: CURSO.id, ...doBackup, courseStates: {[CURSO.id]: doBackup}},
    aoAplicar: () => { aplicado = true; },
    /* O salvamento com atraso da tela dispara enquanto o app relê a configuração. */
    extra: async (comando) => {
      if (comando === 'casca_config_ler' && aplicado) await desk.save({draft: 'tela de antes', studyPlan: {tasks: [], notes: 'plano de antes', exams: []}});
      return undefined;
    },
  });
  desk = ambiente.desk;
  const previa = await desk.backupRestorePreview('snap-sintetico');
  const {state} = (await desk.backupRestoreApply(previa.planId)).data;
  assert.equal(state.draft, 'do backup');
  assert.equal(state.studyPlan.notes, 'plano do backup');
  await desk.save({draft: 'depois'});
  assert.equal(ambiente.gravacoes.at(-1)?.draft, 'depois', 'passado o restauro, a tela volta a gravar');
});
