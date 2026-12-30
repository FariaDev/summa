// @ts-check
/* Carga do estado igual à fiel: o `desk.json` lido passa pelos saneadores do
   `sanitizeState` fiel (`desk/desk-state-sanitize.cjs:60-151`), pelo
   `sanitizePdfPageOffsets` (`:155-161`) e pelo `deskLayout` aplicado em
   `src/boot-host.mts:112-121` (layout, acento, preferências de leitura,
   `mascot`/`appIcon` fora). Os casos provam comportamento pelo `desk.init()`
   real e pelo estado entregue ao renderer: inválido volta saneado; válido
   fica; campo ausente cai no padrão da fiel. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

const XOPP_AUTORIZADO = '/caderno/autorizado.xopp';

/** Boot fiel (`boot-host.mts:225`, `course-state-host.cjs:157`): `resumeSession`
 *  troca `session` ausente/inválida pelo descritor novo em `conversations/`. */
function assertSessaoDoBoot(estado, sufixo) {
  const sessao = String(estado.session || '');
  assert.equal(path.dirname(sessao), `/tmp/casca-load-fiel-${sufixo}/conversations`,
    'boot sincroniza a sessão no descritor nativo, como a fiel');
  assert.match(path.basename(sessao), /^opencode-[0-9a-f-]{36}\.json$/,
    'sessão nova usa o descritor em conversations/opencode-<uuid>.json');
}

/**
 * Sobe o shim real com invoke fake e devolve o `desk` e o `init()`.
 * @param {{sufixo: string, estado?: Record<string, any> | null, config?: Record<string, any>}} opcoes
 */
async function carregarCasca({sufixo, estado = null, config = {}}) {
  /** @type {Array<[string, any]>} */
  const comandos = [];
  /** @type {any} */
  let estadoPersistido = null;
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      if (comando === 'casca_config') {
        return {
          dir: `/tmp/casca-load-fiel-${sufixo}`, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
          estadoJson: estado ? JSON.stringify(estado) : null, ...config,
        };
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return args.caminho === XOPP_AUTORIZADO ? args.caminho : null;
      if (comando === 'casca_gravar_estado') {
        estadoPersistido = JSON.parse(args.estadoJson);
        return null;
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?load-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  const inicial = await desk.init();
  return {desk, inicial, comandos, estadoPersistido: () => estadoPersistido};
}

const PLANO_VAZIO = {tasks: [], notes: '', exams: [], examDismissedOn: ''};
const A11Y_PADRAO = {reduceMotion: false, uiScale: 1, moreContrast: false, underlineLinks: false, textSpacing: false};

test('carga: campos inválidos do estado gravado voltam saneados como na fiel', async () => {
  const gravado = {
    pdfs: 'não é lista',
    session: 42,
    study: ['não é objeto'],
    pdfRotations: {'/a.pdf': 90, '/b.pdf': 45, '': 180, ['__proto__']: 270},
    materialFolders: {'\\Listas\\2024\\': false, '': true, x: 'não', 'A/B': true},
    ggbBase64: 9,
    viewLayout: {
      chatWidth: 1000, calcHeight: '300', pdfSplit: .95, chatCollapsed: 1,
      calculatorCollapsed: true, referenceVisible: false, minimized: [true, false], extra: 'x',
    },
    layoutPresets: {presets: [
      {id: 'abc', name: '  Meu  ', layout: {chatWidth: 400, calcHeight: 200, pdfSplit: .5, chatCollapsed: false, calculatorCollapsed: false, referenceVisible: true, minimized: [true]}},
      {id: 'mesa-leitura', name: 'Reservado', layout: {chatWidth: 400, calcHeight: 200, pdfSplit: .5, chatCollapsed: false, calculatorCollapsed: false, referenceVisible: true, minimized: []}},
      {id: 'ok-1', name: '   ', layout: {chatWidth: 400, calcHeight: 200, pdfSplit: .5, chatCollapsed: false, calculatorCollapsed: false, referenceVisible: true, minimized: []}},
    ]},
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
      ['__proto__']: {pdfs: 'x'},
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
    studyPlan: {
      tasks: [{id: 'p1', text: 'Tarefa', done: true, pdf: '/a.pdf', page: 4}],
      notes: 'nota', exams: [], examDismissedOn: '',
    },
    extra: 7,
    courseId: 'curso-b1',
  };
  const {inicial} = await carregarCasca({sufixo: 'invalido', estado: JSON.parse(JSON.stringify(gravado))});
  const estado = inicial.state;

  assert.deepEqual(estado.pdfs, []);
  assertSessaoDoBoot(estado, 'invalido');
  assert.deepEqual(estado.study, {title: '', xopp: ''});
  assert.deepEqual(estado.pdfRotations, {'/a.pdf': 90});
  assert.deepEqual(estado.materialFolders, {'Listas/2024': false, 'A/B': true});
  assert.equal(estado.ggbBase64, '');
  assert.deepEqual(estado.viewLayout, {
    chatWidth: 700, calcHeight: 300, pdfSplit: .8,
    calculatorCollapsed: true, referenceVisible: false, minimized: [true, false],
  });
  assert.deepEqual(estado.layoutPresets, {version: 1, presets: [{
    id: 'abc', name: 'Meu',
    layout: {chatWidth: 400, calcHeight: 200, pdfSplit: .5, chatCollapsed: false, calculatorCollapsed: false, referenceVisible: true, minimized: [true]},
    builtin: false,
  }]});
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
  assert.equal(Object.hasOwn(estado.courseStates, '__proto__'), false);
  assert.deepEqual(estado.courseStates.curso1, {
    pdfs: [], sessions: [{path: '/s'}], session: '', sessionStudies: {}, study: {},
    tabs: null, pdfRotations: {'/b.pdf': 270}, pdfPapers: null, materialFolders: {A: true},
    studyPlan: PLANO_VAZIO, passivityDismissals: {exercise: {day: 2, raised: false}}, ggbBase64: '',
  });
  assert.equal(estado.composerHeight, 120);
  assert.equal('bounds' in estado, false);
  assert.equal('sidechatBounds' in estado, false);
  assert.deepEqual(estado.miniBounds, {x: 10, y: 20, width: 360, height: 480});
  assert.deepEqual(estado.pdfPageOffsets, {'/a.pdf': 3});
  assert.equal(Object.hasOwn(estado, 'mascot'), false);
  assert.equal(Object.hasOwn(estado, 'appIcon'), false);
  assert.equal(estado.theme, 'auto');
  assert.equal(estado.accent, 'subject');
  assert.equal(estado.readingSize, 'normal');
  assert.equal(estado.readingWidth, 'normal');
  assert.equal(estado.codeSize, 'normal');
  assert.equal(estado.pdfDark, 'invert');
  assert.equal(estado.draft, '');
  assert.equal(estado.chatWidth, 700);
  assert.equal(estado.calcHeight, 900);
  assert.equal(estado.pdfSplit, .2);
  assert.equal(estado.referenceVisible, true);
  assert.deepEqual(estado.studyPlan, gravado.studyPlan);
  assert.equal(estado.extra, 7, 'campo desconhecido segue intacto, como o ...source fiel');
});

test('carga: estado válido fica como está', async () => {
  const plano = {tasks: [{id: 'p1', text: 'Tarefa', done: true, pdf: '/iso/a.pdf', page: 4}], notes: 'notas', exams: [], examDismissedOn: ''};
  const sessaoLivre = {
    nativePath: 'tutor/s1', engine: 'opencode', draft: 'rascunho', preview: 'oi', quadroOpen: 'act-peca1',
    pdfs: [{path: '/iso/a.pdf', page: 2, zoom: 1}], sessions: [{path: '/s1'}], session: '/s1',
    sessionStudies: {'/s1': {title: 'Aula'}}, study: {title: 'Estudo', xopp: ''},
    tabs: null, pdfRotations: {'/iso/a.pdf': 90}, pdfPapers: null, materialFolders: {A: true}, studyPlan: PLANO_VAZIO,
    passivityDismissals: {exercise: {day: 3, raised: true}}, ggbBase64: 'R0dC',
  };
  const curso = {
    pdfs: [{path: '/iso/b.pdf'}], sessions: [{path: '/s'}], session: '/s', sessionStudies: {},
    study: {title: 'B', xopp: ''}, tabs: null, pdfRotations: {'/iso/b.pdf': 270}, pdfPapers: null, materialFolders: {B: false},
    studyPlan: PLANO_VAZIO, passivityDismissals: {}, ggbBase64: '',
  };
  const gravado = {
    pdfs: [{path: '/iso/a.pdf', page: 2, zoom: 1.25, rotation: 90, scrollX: 1, scrollY: 2, invert: true, minimized: false}],
    session: 'sessao-ok',
    study: {title: '  Cálculo  ', xopp: ''},
    pdfRotations: {'/iso/a.pdf': 180},
    materialFolders: {Listas: false},
    ggbBase64: 'QUJD',
    viewLayout: {chatWidth: 520, calcHeight: 310, pdfSplit: .55, chatCollapsed: true, calculatorCollapsed: false, referenceVisible: true, minimized: [true, false]},
    layoutPresets: {version: 1, presets: [{
      id: 'abc-1', name: 'Leitura',
      layout: {chatWidth: 420, calcHeight: 240, pdfSplit: .5, chatCollapsed: false, calculatorCollapsed: false, referenceVisible: true, minimized: [true]},
      builtin: false,
    }]},
    free: {activeId: 'ok-1', sessions: {'ok-1': sessaoLivre}},
    conferirApp: {app: 'Xournal++', key: 'chave-forjada', processId: '42'},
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
    sidechatDetachedBounds: {x: 50, y: 60, width: 420, height: 700},
    miniAlwaysOnTop: false,
    inkReading: true,
    passivityNotice: false,
    webSearch: true,
    composerPins: ['attach-file', 'phone-photo'],
    a11y: {reduceMotion: true, uiScale: 1.1, moreContrast: true, underlineLinks: true, textSpacing: true},
    composerAlong: false,
    releaseNotesSeen: '1.5.3',
    courseStates: {'curso-1': curso},
    composerHeight: 144,
    bounds: {x: 10, y: 20, width: 1200, height: 800},
    sidechatBounds: {x: 100, y: 120, width: 400, height: 700},
    miniBounds: {x: 200, y: 220, width: 360, height: 480},
    pdfPageOffsets: {'/iso/a.pdf': 3},
    theme: 'dark', accent: 'violet', readingSize: 'larger', readingWidth: 'wide', codeSize: 'large', pdfDark: 'soft',
    draft: 'rascunho', chatWidth: 480, calcHeight: 320, pdfSplit: .6, referenceVisible: false,
    studyPlan: plano, courseId: 'curso-b1',
  };
  const {inicial} = await carregarCasca({sufixo: 'valido', estado: JSON.parse(JSON.stringify(gravado))});
  const estado = inicial.state;

  assert.deepEqual(estado.pdfs, gravado.pdfs);
  assertSessaoDoBoot(estado, 'valido');
  assert.deepEqual(estado.study, {title: 'Cálculo', xopp: ''});
  assert.deepEqual(estado.pdfRotations, {'/iso/a.pdf': 180});
  assert.deepEqual(estado.materialFolders, {Listas: false});
  assert.equal(estado.ggbBase64, 'QUJD');
  assert.deepEqual(estado.viewLayout, gravado.viewLayout);
  assert.deepEqual(estado.layoutPresets, gravado.layoutPresets);
  assert.deepEqual(estado.free, gravado.free);
  assert.deepEqual(estado.conferirApp, {app: 'Xournal++', key: 'xournal++', processId: '42'});
  assert.equal(estado.conferirGlobal, true);
  assert.equal(estado.uiLanguage, 'en');
  assert.equal(estado.tutorLanguage, 'pt-BR');
  assert.equal(estado.opencodeModel, 'modelo-ok');
  assert.equal(estado.opencodePaidOk, true);
  assert.deepEqual(estado.pdfModels, gravado.pdfModels);
  assert.deepEqual(estado.quadro, gravado.quadro);
  assert.deepEqual(estado.modelRecents, gravado.modelRecents);
  assert.deepEqual(estado.modelFavorites, gravado.modelFavorites);
  assert.deepEqual(estado.modelDefault, gravado.modelDefault);
  assert.deepEqual(estado.modelLast, gravado.modelLast);
  assert.equal(estado.sidechatDetached, true);
  assert.equal(estado.sidechatAlwaysOnTop, true);
  assert.deepEqual(estado.sidechatBounds, gravado.sidechatBounds, 'se ambos existem, vale o sidechatBounds da fiel');
  assert.equal('sidechatDetachedBounds' in estado, false, 'nome antigo some do estado vivo');
  assert.equal(estado.miniAlwaysOnTop, false);
  assert.equal(estado.inkReading, true);
  assert.equal(estado.passivityNotice, false);
  assert.equal(estado.webSearch, true);
  assert.deepEqual(estado.composerPins, ['attach-file', 'phone-photo']);
  assert.deepEqual(estado.a11y, gravado.a11y);
  assert.equal(estado.composerAlong, false);
  assert.equal(estado.releaseNotesSeen, '1.5.3');
  const {['curso-b1']: cursoBoot, ...demaisCursos} = estado.courseStates;
  assert.deepEqual(demaisCursos, {'curso-1': curso});
  assert.equal(cursoBoot.session, estado.session, 'boot grava a sessão sincronizada no curso corrente');
  assert.deepEqual(cursoBoot.sessions.map((s) => s.path), [estado.session]);
  assert.equal(estado.composerHeight, 144);
  assert.deepEqual(estado.bounds, gravado.bounds);
  assert.deepEqual(estado.sidechatBounds, gravado.sidechatBounds);
  assert.deepEqual(estado.miniBounds, gravado.miniBounds);
  assert.deepEqual(estado.pdfPageOffsets, {'/iso/a.pdf': 3});
  assert.equal(estado.theme, 'dark');
  assert.equal(estado.accent, 'subject');
  assert.equal(estado.readingSize, 'larger');
  assert.equal(estado.readingWidth, 'wide');
  assert.equal(estado.codeSize, 'large');
  assert.equal(estado.pdfDark, 'soft');
  assert.equal(estado.draft, 'rascunho');
  assert.equal(estado.chatWidth, 480);
  assert.equal(estado.calcHeight, 320);
  assert.equal(estado.pdfSplit, .6);
  assert.equal(estado.referenceVisible, false);
  assert.deepEqual(estado.studyPlan, plano);
});

test('carga: estado antigo com sidechatDetachedBounds migra para sidechatBounds e o nome antigo some no próximo save', async () => {
  const antigo = {x: 50, y: 60, width: 420, height: 700};
  const {desk, inicial, estadoPersistido} = await carregarCasca({
    sufixo: 'legado-sidechat',
    estado: {courseId: 'curso-b1', sidechatDetached: true, sidechatDetachedBounds: antigo},
  });
  assert.deepEqual(inicial.state.sidechatBounds, antigo, 'legado é lido uma vez como sidechatBounds pelo mesmo asBounds');
  assert.equal('sidechatDetachedBounds' in inicial.state, false, 'nome antigo não sobrevive no estado vivo');
  await desk.save({});
  assert.deepEqual(estadoPersistido().sidechatBounds, antigo, 'próximo save grava sidechatBounds');
  assert.equal('sidechatDetachedBounds' in estadoPersistido(), false, 'próximo save não grava o nome antigo');

  const ambos = await carregarCasca({
    sufixo: 'ambos-sidechat',
    estado: {
      courseId: 'curso-b1', sidechatDetached: true,
      sidechatDetachedBounds: antigo,
      sidechatBounds: {x: 100, y: 120, width: 400, height: 700},
    },
  });
  assert.deepEqual(ambos.inicial.state.sidechatBounds, {x: 100, y: 120, width: 400, height: 700});
  assert.equal('sidechatDetachedBounds' in ambos.inicial.state, false);

  const ambosInvalido = await carregarCasca({
    sufixo: 'ambos-sidechat-invalido',
    estado: {
      courseId: 'curso-b1', sidechatDetached: true,
      sidechatDetachedBounds: antigo,
      sidechatBounds: {x: 'a', y: 0, width: 10, height: 10},
    },
  });
  assert.equal('sidechatBounds' in ambosInvalido.inicial.state, false, 'sidechatBounds inválido cai fora mesmo com o legado presente');
  assert.equal('sidechatDetachedBounds' in ambosInvalido.inicial.state, false);

  const legadoInvalido = await carregarCasca({
    sufixo: 'legado-sidechat-invalido',
    estado: {courseId: 'curso-b1', sidechatDetachedBounds: {x: 'a', y: 0, width: 0, height: 0}},
  });
  assert.equal('sidechatBounds' in legadoInvalido.inicial.state, false, 'legado inválido cai no asBounds');
  assert.equal('sidechatDetachedBounds' in legadoInvalido.inicial.state, false);
});

test('carga: campos ausentes caem nos padrões da fiel', async () => {
  const {inicial} = await carregarCasca({sufixo: 'ausentes', estado: {courseId: 'curso-b1'}});
  const estado = inicial.state;
  assert.deepEqual(estado.pdfs, []);
  assertSessaoDoBoot(estado, 'ausentes');
  assert.deepEqual(estado.study, {title: '', xopp: ''});
  assert.deepEqual(estado.pdfRotations, {});
  assert.deepEqual(estado.materialFolders, {});
  assert.equal(estado.ggbBase64, '');
  assert.equal(estado.viewLayout, null);
  assert.deepEqual(estado.layoutPresets, {version: 1, presets: []});
  assert.deepEqual(estado.free, {activeId: '', sessions: {}});
  assert.equal(estado.conferirApp, null);
  assert.equal(estado.conferirGlobal, false);
  assert.equal(estado.uiLanguage, '');
  assert.equal(estado.tutorLanguage, 'follow');
  assert.equal(estado.opencodeModel, '');
  assert.equal(estado.opencodePaidOk, false);
  assert.deepEqual(estado.pdfModels, {});
  assert.deepEqual(estado.quadro, {});
  assert.deepEqual(estado.modelRecents, {});
  assert.deepEqual(estado.modelFavorites, {});
  assert.equal(estado.modelDefault, null);
  assert.equal(estado.modelLast, null);
  assert.equal(estado.sidechatDetached, false);
  assert.equal(estado.sidechatAlwaysOnTop, false);
  assert.equal(estado.miniAlwaysOnTop, true);
  assert.equal(estado.inkReading, false);
  assert.equal(estado.passivityNotice, true);
  assert.equal(estado.webSearch, false);
  assert.deepEqual(estado.composerPins, ['check']);
  assert.deepEqual(estado.a11y, A11Y_PADRAO);
  assert.equal(estado.composerAlong, true);
  assert.equal(estado.releaseNotesSeen, '');
  const {['curso-b1']: cursoBoot, ...demaisCursos} = estado.courseStates;
  assert.deepEqual(demaisCursos, {});
  assert.equal(cursoBoot.session, estado.session, 'boot grava a sessão sincronizada no curso corrente');
  assert.deepEqual(cursoBoot.sessions.map((s) => s.path), [estado.session]);
  assert.equal('composerHeight' in estado, false);
  assert.equal('bounds' in estado, false);
  assert.equal('sidechatBounds' in estado, false);
  assert.equal('miniBounds' in estado, false);
  assert.deepEqual(estado.pdfPageOffsets, {});
  assert.equal(estado.theme, 'auto');
  assert.equal(estado.accent, 'subject');
  assert.equal(estado.readingSize, 'normal');
  assert.equal(estado.readingWidth, 'normal');
  assert.equal(estado.codeSize, 'normal');
  assert.equal(estado.pdfDark, 'invert');
  assert.equal(estado.draft, '');
  assert.equal(estado.referenceVisible, true);
  assert.equal(estado.chatWidth, 390);
  assert.equal(estado.calcHeight, 220);
  assert.equal(estado.pdfSplit, .5);
  assert.deepEqual(estado.studyPlan, PLANO_VAZIO);
});

test('carga: free.workspaces do porte é preservado junto do free saneado da fiel', async () => {
  const workspaces = {s1: {
    id: 's1', title: 'Sessão livre', draft: 'oi', nativePath: 'free-session:s1',
    materials: [], rev: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  }};
  const {inicial} = await carregarCasca({
    sufixo: 'workspaces',
    estado: {courseId: 'curso-b1', free: {activeId: 's1', sessions: {s1: {pdfs: 'x', studyPlan: 7}}, workspaces}},
  });
  assert.equal(inicial.state.free.activeId, 's1');
  assert.deepEqual(inicial.state.free.sessions.s1.pdfs, []);
  assert.deepEqual(inicial.state.free.sessions.s1.studyPlan, PLANO_VAZIO);
  assert.deepEqual(inicial.state.free.workspaces, workspaces);
});

test('carga: xopp restaurado só fica se autorizado e study é limpo como authorizeRestoredStudy', async () => {
  const {inicial} = await carregarCasca({
    sufixo: 'xopp',
    estado: {
      courseId: 'curso-b1',
      study: {title: `  ${'T'.repeat(260)}  `, xopp: ` ${XOPP_AUTORIZADO} `},
    },
  });
  assert.deepEqual(inicial.state.study, {title: 'T'.repeat(240), xopp: XOPP_AUTORIZADO});
  const outro = await carregarCasca({
    sufixo: 'xopp-fora',
    estado: {courseId: 'curso-b1', study: {title: 'Lista', xopp: '/caderno/fora.xopp'}},
  });
  assert.deepEqual(outro.inicial.state.study, {title: 'Lista', xopp: ''});
});
