// @ts-check
/* Save do estado igual à fiel (`desk/desk-state-host.cjs:33-52`): cada campo
   que a fiel sanea no `save-state` sai do porte pelo mesmo saneador (os fiéis
   de `casca-real/src` + os do host espelhados em `estado-shim.mjs`). Os casos
   provam comportamento pelo `window.desk.save` real e pelo estado persistido:
   valor inválido/não autorizado cai como na fiel; valor válido fica. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const PDF_BIB = '/iso/biblioteca.pdf';
const PDF_OUTRO = '/iso/outro.pdf';
const PDF_FORA = '/cofre/NuncaAberto.pdf';
const XOPP_AUTORIZADO = '/caderno/autorizado.xopp';
const XOPP_FORA = '/caderno/fora.xopp';

/**
 * Sobe o shim real com invoke fake e devolve o `desk` e a última gravação.
 * @param {{sufixo: string, estado?: Record<string, any> | null, config?: Record<string, any>}} opcoes
 */
async function carregarCasca({sufixo, estado = null, config = {}}) {
  /** @type {Array<[string, any]>} */
  const comandos = [];
  /** @type {any} */
  let estadoPersistido = null;
  /** @type {Map<string, string>} */
  const estudio = new Map();
  const lojaAtividades = criarLojaAtividadesFake();
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      if (comando === 'casca_config') {
        return {
          dir: `/tmp/casca-save-fiel-${sufixo}`, medir: false, pdf: PDF_BIB, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
          estadoJson: estado ? JSON.stringify(estado) : null, ...config,
        };
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return estudio.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return args.caminho === XOPP_AUTORIZADO || args.caminho === XOPP_FORA ? args.caminho : null;
      if (comando === 'casca_gravar_estado') {
        estadoPersistido = JSON.parse(args.estadoJson);
        return null;
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?save-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  const inicial = await desk.init();
  return {desk, inicial, comandos, estudio, lojaAtividades, estadoPersistido: () => estadoPersistido};
}

test('pdfs: filtra contra allowed (slice 2 antes do filtro) e normaliza cada campo como a fiel', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'pdfs',
    estado: {pdfs: [{path: PDF_BIB, page: 1, zoom: 1}], courseId: 'curso-b1', session: 'sessao-pdfs'},
  });
  await desk.save({
    pdfs: [
      {path: PDF_BIB, page: 2, zoom: 1.5, rotation: 90, scrollX: '7', scrollY: null, invert: 1, minimized: 0},
      {path: PDF_FORA, page: 1, zoom: 1, rotation: 45},
      {path: PDF_OUTRO, page: 1, zoom: 1},
    ],
  });
  assert.deepEqual(estadoPersistido().pdfs, [
    {path: PDF_BIB, page: 2, zoom: 1.5, rotation: 90, scrollX: 7, scrollY: 0, invert: true, minimized: false},
  ]);
  await desk.save({pdfs: [{path: PDF_FORA}, {path: PDF_BIB, page: 1, zoom: 1, rotation: 45}, {path: PDF_OUTRO}]});
  assert.deepEqual(estadoPersistido().pdfs, [
    {path: PDF_BIB, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false},
  ], 'slice(0,2) antes do filtro: o terceiro nem entra na conta');
  await desk.save({pdfs: [{path: '', page: 1, zoom: 1}]});
  assert.equal(estadoPersistido().pdfs.length, 1, 'painel sem caminho fica, como !p?.path na fiel');
});

test('pdfRotations: só giro válido por caminho entra; ausente vira objeto vazio', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'rotacoes',
    estado: {pdfRotations: {[PDF_BIB]: 90}, courseId: 'curso-b1'},
  });
  await desk.save({pdfRotations: {[PDF_BIB]: 90, [PDF_OUTRO]: 45, '': 180, ['__proto__']: 90, [PDF_FORA]: 270}});
  assert.deepEqual(estadoPersistido().pdfRotations, {[PDF_BIB]: 90, [PDF_FORA]: 270});
  await desk.save({});
  assert.deepEqual(estadoPersistido().pdfRotations, {}, 'sanitizePdfRotations(undefined) é {}');
});

test('study: cleanStudy da fiel (título aparado/cortado, xopp só autorizado)', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'study',
    estado: {study: {title: 'Antigo', xopp: XOPP_AUTORIZADO}, courseId: 'curso-b1'},
  });
  await desk.save({study: {title: `  ${'T'.repeat(260)}  `, xopp: ` ${XOPP_AUTORIZADO} `}});
  assert.equal(estadoPersistido().study.title.length, 240);
  assert.equal(estadoPersistido().study.title, 'T'.repeat(240));
  assert.equal(estadoPersistido().study.xopp, XOPP_AUTORIZADO, 'xopp autorizado no restore fica');
  await desk.save({study: {title: 'Lista', xopp: XOPP_FORA}});
  assert.deepEqual(estadoPersistido().study, {title: 'Lista', xopp: ''}, 'xopp fora do allowedXopp cai');
  await desk.save({study: {title: 42, xopp: null}});
  assert.deepEqual(estadoPersistido().study, {title: '', xopp: ''}, 'título não-texto vira vazio');
  await desk.save({});
  assert.deepEqual(estadoPersistido().study, {title: '', xopp: ''}, 'study ausente vira cleanStudy(undefined)');
});

test('layout, tema, acento e preferências de leitura: inválido mantém o corrente; válido grava', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'layout',
    estado: {
      theme: 'light', accent: 'violet', readingSize: 'large', readingWidth: 'narrow',
      codeSize: 'small', pdfDark: 'soft', draft: 'antigo', chatWidth: 420, calcHeight: 260,
      pdfSplit: .62, referenceVisible: true, courseId: 'curso-b1',
    },
  });
  await desk.save({
    theme: 'roxo', accent: 'roxo', readingSize: 'huge', readingWidth: 7, codeSize: '', pdfDark: {},
    draft: 42, chatWidth: 100, calcHeight: 5000, pdfSplit: .05, referenceVisible: 1,
  });
  const invalido = estadoPersistido();
  assert.equal(invalido.theme, 'light');
  assert.equal(invalido.accent, 'subject');
  assert.equal(invalido.readingSize, 'large');
  assert.equal(invalido.readingWidth, 'narrow');
  assert.equal(invalido.codeSize, 'small');
  assert.equal(invalido.pdfDark, 'soft');
  assert.equal(invalido.draft, '');
  assert.equal(invalido.chatWidth, 300);
  assert.equal(invalido.calcHeight, 900);
  assert.equal(invalido.pdfSplit, .2);
  assert.equal(invalido.referenceVisible, true);
  await desk.save({
    theme: 'dark', accent: 'graphite', readingSize: 'larger', readingWidth: 'wide',
    codeSize: 'large', pdfDark: 'invert', draft: 'novo', chatWidth: 500, calcHeight: 300,
    pdfSplit: .4, referenceVisible: false,
  });
  const valido = estadoPersistido();
  assert.equal(valido.theme, 'dark');
  assert.equal(valido.accent, 'graphite');
  assert.equal(valido.readingSize, 'larger');
  assert.equal(valido.readingWidth, 'wide');
  assert.equal(valido.codeSize, 'large');
  assert.equal(valido.pdfDark, 'invert');
  assert.equal(valido.draft, 'novo');
  assert.equal(valido.chatWidth, 500);
  assert.equal(valido.calcHeight, 300);
  assert.equal(valido.pdfSplit, .4);
  assert.equal(valido.referenceVisible, false);
  await desk.save({});
  const vazio = estadoPersistido();
  assert.equal(vazio.draft, '', 'save vazio cai no fallback do oldSave fiel');
  assert.equal(vazio.referenceVisible, false);
  assert.equal(vazio.chatWidth, 390);
  assert.equal(vazio.theme, 'dark', 'tema omitido mantém o corrente');
  assert.equal(vazio.accent, 'graphite', 'acento omitido mantém o corrente');
  assert.equal(vazio.calcHeight, 300, 'calcHeight omitido mantém o corrente');
  assert.equal(vazio.pdfSplit, .4, 'pdfSplit omitido mantém o corrente');
});

test('viewLayout: normaliza campos presentes (faixas), descarta inválido e mantém o corrente quando não sobra nada', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'viewlayout',
    estado: {viewLayout: {chatWidth: 500, calcHeight: 200}, courseId: 'curso-b1'},
  });
  await desk.save({
    viewLayout: {
      chatWidth: 1000, calcHeight: '300', pdfSplit: .95, chatCollapsed: 1,
      calculatorCollapsed: true, referenceVisible: false, minimized: [true, false], extra: 'x',
    },
  });
  assert.deepEqual(estadoPersistido().viewLayout, {
    chatWidth: 700, calcHeight: 300, pdfSplit: .8,
    calculatorCollapsed: true, referenceVisible: false, minimized: [true, false],
  });
  await desk.save({viewLayout: {chatWidth: 'abc', minimized: [true, false, true]}});
  assert.deepEqual(estadoPersistido().viewLayout, {
    chatWidth: 700, calcHeight: 300, pdfSplit: .8,
    calculatorCollapsed: true, referenceVisible: false, minimized: [true, false],
  }, 'nada válido no viewLayout mantém o corrente');
});

test('composerHeight: número finito positivo arredonda; inválido/ausente mantém o corrente', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'composerheight',
    estado: {composerHeight: 96, courseId: 'curso-b1'},
  });
  await desk.save({composerHeight: 0});
  assert.equal(estadoPersistido().composerHeight, 96);
  await desk.save({composerHeight: '120.4'});
  assert.equal(estadoPersistido().composerHeight, 120);
  await desk.save({composerHeight: 'alto'});
  assert.equal(estadoPersistido().composerHeight, 120);
});

test('modelRecents e modelFavorites: só pares de texto por motor, com teto; ausente mantém', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'modelos',
    estado: {
      modelRecents: {opencode: [['opencode', 'antigo']]},
      modelFavorites: {opencode: [['opencode', 'antigo-fav']]},
      courseId: 'curso-b1',
    },
  });
  await desk.save({
    modelRecents: {
      opencode: [['opencode', 'gpt-5.5'], ['lixo'], [7, 8], ['openai', 'x'.repeat(201)], ['openai', 'ok']],
      pi: 'ruim', vazio: [['a', 'b']],
    },
    modelFavorites: {opencode: [['opencode', 'fav-1'], ['só um'], ['', 'sem-provider'], ['openai', 'id'.repeat(201)]]},
  });
  const salvo = estadoPersistido();
  assert.deepEqual(salvo.modelRecents, {
    opencode: [['opencode', 'gpt-5.5'], ['openai', 'ok']],
    vazio: [['a', 'b']],
  });
  assert.deepEqual(salvo.modelFavorites, {opencode: [['opencode', 'fav-1']]});
  await desk.save({});
  assert.deepEqual(estadoPersistido().modelRecents, {
    opencode: [['opencode', 'gpt-5.5'], ['openai', 'ok']],
    vazio: [['a', 'b']],
  }, 'ausente mantém');
  assert.deepEqual(estadoPersistido().modelFavorites, {opencode: [['opencode', 'fav-1']]}, 'ausente mantém');
});

test('modelDefault e modelLast: normalizeModelDefault (trim, teto do esforço, inválido vira null)', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'modeldefault',
    estado: {
      modelDefault: {provider: 'opencode', id: 'antigo', effort: 'high'},
      modelLast: {provider: 'opencode', id: 'antigo', effort: ''},
      courseId: 'curso-b1',
    },
  });
  await desk.save({
    modelDefault: {provider: '  opencode  ', id: '  big-pickle  ', effort: `  ${'e'.repeat(30)}  `},
    modelLast: {provider: 'openai', id: 'gpt', effort: 7},
  });
  assert.deepEqual(estadoPersistido().modelDefault, {provider: 'opencode', id: 'big-pickle', effort: 'e'.repeat(24)});
  assert.deepEqual(estadoPersistido().modelLast, {provider: 'openai', id: 'gpt', effort: ''});
  await desk.save({modelDefault: {provider: '', id: 'x'}, modelLast: 'ruim'});
  assert.equal(estadoPersistido().modelDefault, null);
  assert.equal(estadoPersistido().modelLast, null);
  await desk.save({});
  assert.equal(estadoPersistido().modelDefault, null, 'ausente mantém o corrente');
  assert.equal(estadoPersistido().modelLast, null, 'ausente mantém o corrente');
});

test('composerPins e composerAlong: pins só ids conhecidos até 2; ausente mantém; along só booleano troca', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'pins',
    estado: {composerPins: ['check'], composerAlong: true, courseId: 'curso-b1'},
  });
  await desk.save({composerAlong: 'sim'});
  assert.deepEqual(estadoPersistido().composerPins, ['check'], 'ausente mantém os fixos correntes');
  assert.equal(estadoPersistido().composerAlong, true, 'não-booleano mantém o corrente');
  await desk.save({composerPins: ['attach-file', 'bogus', 'attach-file', 'phone-photo'], composerAlong: false});
  assert.deepEqual(estadoPersistido().composerPins, ['attach-file', 'phone-photo']);
  assert.equal(estadoPersistido().composerAlong, false);
  await desk.save({composerPins: 7, composerAlong: 0});
  assert.deepEqual(estadoPersistido().composerPins, []);
  assert.equal(estadoPersistido().composerAlong, false);
});

test('a11y: normalizeAccessibility com corrente (inválido herda o corrente/padrão; válido grava)', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'a11y',
    estado: {
      a11y: {reduceMotion: true, uiScale: 1.25, moreContrast: true, underlineLinks: false},
      courseId: 'curso-b1',
    },
  });
  await desk.save({a11y: {reduceMotion: 'sim', uiScale: 2, moreContrast: false}});
  assert.deepEqual(estadoPersistido().a11y, {reduceMotion: true, uiScale: 1.25, moreContrast: false, underlineLinks: false, textSpacing: false});
  await desk.save({a11y: {uiScale: '1.5', underlineLinks: true, textSpacing: true, extra: 'x'}});
  assert.deepEqual(estadoPersistido().a11y, {reduceMotion: true, uiScale: 1.5, moreContrast: false, underlineLinks: true, textSpacing: true});
  await desk.save({});
  assert.deepEqual(estadoPersistido().a11y, {reduceMotion: true, uiScale: 1.5, moreContrast: false, underlineLinks: true, textSpacing: true}, 'ausente mantém');
});

test('materialFolders: normaliza chaves e só booleanos; ausente mantém', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'pastas',
    estado: {materialFolders: {Listas: false}, courseId: 'curso-b1'},
  });
  await desk.save({
    materialFolders: {'\\Listas\\2024\\': false, '': true, ['__proto__']: true, x: 'não', 'A/B': true},
  });
  assert.deepEqual(estadoPersistido().materialFolders, {'Listas/2024': false, 'A/B': true});
  await desk.save({});
  assert.deepEqual(estadoPersistido().materialFolders, {'Listas/2024': false, 'A/B': true}, 'ausente mantém');
});

test('releaseNotesSeen: texto corta em 24; não-texto/ausente mantém o corrente', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'notas',
    estado: {releaseNotesSeen: '1.4.0', courseId: 'curso-b1'},
  });
  await desk.save({releaseNotesSeen: 'x'.repeat(30)});
  assert.equal(estadoPersistido().releaseNotesSeen, 'x'.repeat(24));
  await desk.save({releaseNotesSeen: 123});
  assert.equal(estadoPersistido().releaseNotesSeen, 'x'.repeat(24));
  await desk.save({});
  assert.equal(estadoPersistido().releaseNotesSeen, 'x'.repeat(24));
});

test('quadroPiece: na Livre, sessão corrente e id seguro atualizam quadro[free:<id>] e o quadroOpen', async () => {
  const {desk, inicial, lojaAtividades, estadoPersistido} = await carregarCasca({
    sufixo: 'quadro', estado: null, config: {livre: true, pdf: null},
  });
  const sessaoId = inicial.workspace.sessionId;
  const sessaoAtual = inicial.session;
  assert.ok(sessaoId && sessaoAtual);
  lojaAtividades.semearIndice(sessaoAtual, [{
    version: 1, generation: 1, toolCallId: 'call-peca', createdAt: 1,
    id: 'act-peca1', hash: 'h1', conversationId: sessaoAtual, pieceCallId: 'call-peca',
  }]);
  await desk.save({quadroPiece: {session: sessaoAtual, id: 'act-peca1'}});
  const salvo = estadoPersistido();
  assert.deepEqual(salvo.quadro[`free:${sessaoId}`], {tabs: ['act-peca1'], open: 'act-peca1'},
    'persistFreeSession refaz o quadro com a peça da conversa (free-session-host.cjs:95-103,152-153)');
  assert.equal(salvo.quadroPiece, undefined, 'quadroPiece não vira campo do estado');
  assert.equal(salvo.free.sessions[sessaoId].quadroOpen, 'act-peca1');
  await desk.save({quadroPiece: {session: sessaoAtual, id: 'nao-e-id'}});
  assert.equal(estadoPersistido().quadro[`free:${sessaoId}`].open, 'act-peca1', 'id inseguro é ignorado');
  await desk.save({quadroPiece: {session: 'outra-sessao', id: ''}});
  assert.equal(estadoPersistido().quadro[`free:${sessaoId}`].open, 'act-peca1', 'sessão diferente é ignorada');
});

test('matéria: o save guarda a matéria aberta em courseStates, como o persist() fiel', async () => {
  const {desk, estadoPersistido} = await carregarCasca({
    sufixo: 'curso-guardado',
    estado: {pdfs: [], courseId: 'curso-b1', session: 'sessao-guardada'},
  });
  await desk.save({
    draft: 'pergunta pela metade', pdfs: [{path: PDF_BIB, page: 7, zoom: 1}],
    studyPlan: {tasks: [{id: 't1', text: 'Lista 3', done: false}], notes: '', exams: []},
  });
  const salvo = estadoPersistido();
  const materia = salvo.courseStates[salvo.courseId];
  assert.equal(materia.draft, 'pergunta pela metade');
  assert.equal(materia.pdfs[0].page, 7);
  assert.equal(materia.studyPlan.tasks[0].text, 'Lista 3');
  assert.deepEqual(materia.studyPlan, salvo.studyPlan, 'o backup automático não persiste antes: o disco já tem de bastar');
});
