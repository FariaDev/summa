// @ts-check
/* Troca normal A→B→A igual ao `switch-course` fiel (`boot-ipc-host.mts:87-94`):
   `persist()` antes e depois de `applyCourse(id)` (`course-state-host.cjs:148-163`).
   O ramo de matéria sanea `courseStates[target]` (`:153`), resolve a sessão
   (`:157`), escolhe o estudo de `sessionStudies[sessão] || study` (`:158`),
   lê `ggbCache.read(id) || saved.ggbBase64 || ''` (`:159-160`), aplica o layout
   de `deskLayout({...saved, theme: live.state.theme})` (`:161`), copia os
   campos para o estado vivo (`:162`) e chama `ggb.resetRestored()` (`:163`).
   O `withoutSnapshots` (`geogebra-host.cjs:253-259`) só envolve o restauro de
   backup (`main.cjs:271` → `study-backup-host.cjs:42`); a troca normal não
   suspende capturas, só reinicia a época. */
import test from 'node:test';
import assert from 'node:assert/strict';

const CURSO_A = {id: 'materia-a', name: 'Matéria A', path: '/sintetico/a'};
const CURSO_B = {id: 'materia-b', name: 'Matéria B', path: '/sintetico/b'};
const DESENHO_A = 'QUFBQQ==';
const DESENHO_B = 'QkJCQg==';
const DESENHO_B_NOVO = 'Qk5PVk8=';
const DESENHO_A_NOVO = 'QU5PVk8=';

const SESSAO_A = '/sintetico/conversations/opencode-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.json';
const SESSAO_B = '/sintetico/conversations/opencode-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.json';

/** @param {string} caminho @param {string} courseId @returns {Record<string, any>} */
function descritorDaLoja(caminho, courseId) {
  const uuid = String(caminho).split('/').pop().replace(/^opencode-/, '').replace(/\.json$/, '');
  return {
    schemaVersion: 1, engine: 'opencode', id: uuid, nativeSessionId: null,
    nativeEstablished: false, courseId, started: 1700000000000, preview: '',
  };
}

/**
 * Sobe o shim real com invoke fake para trocar matérias.
 * @param {{sufixo: string, estadoInicial: Record<string, any>, cursos?: any[],
 *   cacheInicial?: Record<string, string>, descritores?: Record<string, Record<string, any>>}} opcoes
 */
async function subirCascaDeTroca({sufixo, estadoInicial, cursos = [CURSO_A, CURSO_B], cacheInicial = {}, descritores = {}}) {
  let estadoJson = JSON.stringify(estadoInicial);
  const cache = new Map(Object.entries(cacheInicial));
  const estudo = new Map();
  /** @type {Map<string, string>} */
  const conversas = new Map(Object.entries(descritores).map(([nome, valor]) => [nome, JSON.stringify(valor)]));
  /** @type {Array<Record<string, any>>} */
  const gravacoes = [];
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: {courses: cursos}, vault_existe: false};
      if (comando === 'casca_conversa_ler') return conversas.get(String(args.nome || '')) ?? null;
      if (comando === 'casca_conversa_gravar') {
        conversas.set(String(args.nome || ''), String(args.texto || ''));
        return `/sintetico/conversations/${String(args.nome || '')}`;
      }
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') {
        gravacoes.push(JSON.parse(args.estadoJson));
        estadoJson = args.estadoJson;
        return null;
      }
      if (comando === 'casca_ggb_cache_ler') return cache.get(args.id) || '';
      if (comando === 'casca_ggb_cache_gravar') { cache.set(args.id, args.valor); return null; }
      if (comando === 'casca_ggb_cache_apagar') { cache.delete(args.id); return null; }
      if (comando === 'casca_ggb_guardados_ler') return [];
      if (comando === 'casca_ggb_guardados_gravar') return null;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_stat_simples') return null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?restauro-curso-completo-${sufixo}`);
  const desk = globalThis.window.desk;
  return {desk, cache, gravacoes, estadoAtual: () => JSON.parse(estadoJson)};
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

test('troca normal A→B→A restaura de courseStates[target] pdfs/folders/rotações/ggb/study/studyPlan/session/layout', async () => {
  const planoA = {
    tasks: [{id: 'a-1', text: 'Tarefa A', done: true, pdf: '/a/aula.pdf', page: 2}],
    notes: 'nota A', exams: [], examDismissedOn: '',
  };
  const planoB = {
    tasks: [{id: 'b-1', text: 'Tarefa B', done: false, pdf: '/b/aula.pdf', page: 4}],
    notes: 'nota B', exams: [], examDismissedOn: '',
  };
  const estadoInicial = {
    courseId: CURSO_A.id,
    activeCourseId: CURSO_A.id,
    pdfs: [{path: '/a/aula.pdf', page: 2, zoom: 1.25}],
    session: SESSAO_A,
    study: {title: '  Estudo A  ', xopp: ''},
    studyPlan: planoA,
    pdfRotations: {'/a/aula.pdf': 90},
    materialFolders: {A: true},
    ggbBase64: DESENHO_A,
    draft: 'Rascunho A',
    theme: 'dark',
    referenceVisible: true, chatWidth: 480, calcHeight: 320, pdfSplit: .6,
    accent: 'violet', readingSize: 'larger', readingWidth: 'wide', codeSize: 'large', pdfDark: 'soft',
    courseStates: {
      [CURSO_B.id]: {
        pdfs: [{path: '/b/aula.pdf', page: 4, zoom: 1.5, rotation: 90, scrollX: 2, scrollY: 3, invert: true, minimized: false}],
        sessions: [{path: SESSAO_B, started: 123}],
        session: SESSAO_B,
        sessionStudies: {
          [SESSAO_B]: {title: `  ${'B'.repeat(260)}  `, xopp: ''},
          [SESSAO_A]: {title: 'Estudo errado', xopp: ''},
        },
        study: {title: 'Estudo geral B', xopp: ''},
        pdfRotations: {'/b/aula.pdf': 270, '': 90, '/b/zero.pdf': 0},
        materialFolders: {'\\Listas\\2026\\': false, '': true, x: 'não', 'A/B': true},
        studyPlan: {
          tasks: [
            {id: 'b-1', text: 'Tarefa B', done: false, pdf: '/b/aula.pdf', page: 4},
            {id: 'b-2', text: 'Revisar B', done: true, pdf: '/b/aula.pdf', page: 1},
          ],
          notes: 'nota B', exams: [], examDismissedOn: '',
        },
        ggbBase64: DESENHO_B,
        draft: 'Rascunho B',
        theme: 'light',
        referenceVisible: false, chatWidth: 520, calcHeight: 300, pdfSplit: .55,
        accent: 'graphite', readingSize: 'small',
      },
    },
  };
  const {desk, gravacoes} = await subirCascaDeTroca({
    sufixo: 'campos', estadoInicial, cacheInicial: {[CURSO_A.id]: DESENHO_A},
    descritores: {
      [SESSAO_A.split('/').pop()]: descritorDaLoja(SESSAO_A, CURSO_A.id),
      [SESSAO_B.split('/').pop()]: descritorDaLoja(SESSAO_B, CURSO_B.id),
    },
  });
  await desk.init();

  const b = await desk.switchCourse(CURSO_B.id);
  assert.equal(b.courseId, CURSO_B.id);
  assert.deepEqual(b.state.pdfs, [
    {path: '/b/aula.pdf', page: 4, zoom: 1.5, rotation: 90, scrollX: 2, scrollY: 3, invert: true, minimized: false},
  ]);
  assert.equal(b.state.session, SESSAO_B, 'session vem de courseStates[B] via resumeSession');
  assert.deepEqual(b.state.study, {title: 'B'.repeat(240), xopp: ''},
    'study vem de sessionStudies[sessão de B] e sai limpo como cleanStudy');
  assert.deepEqual(b.state.pdfRotations, {'/b/aula.pdf': 270});
  assert.deepEqual(b.state.materialFolders, {'Listas/2026': false, 'A/B': true});
  assert.deepEqual(b.state.studyPlan, {
    tasks: [
      {id: 'b-1', text: 'Tarefa B', done: false, pdf: '/b/aula.pdf', page: 4},
      {id: 'b-2', text: 'Revisar B', done: true, pdf: '/b/aula.pdf', page: 1},
    ],
    notes: 'nota B', exams: [], examDismissedOn: '',
  });
  assert.equal(b.state.ggbBase64, DESENHO_B, 'sem cache de B, cai em saved.ggbBase64');
  assert.deepEqual(layoutDe(b.state), {
    draft: 'Rascunho B', theme: 'dark', referenceVisible: false, chatWidth: 520, calcHeight: 300, pdfSplit: .55,
  }, 'layout vem de courseStates[B], com o tema corrente (deskLayout({...saved, theme: live.state.theme}))');
  assert.equal(b.state.accent, 'subject', 'Violeta do topo vira a cor da matéria; accent/leitura ficam os do topo, como no applyCourse fiel');
  assert.equal(b.state.readingSize, 'larger');
  assert.equal(b.state.readingWidth, 'wide');
  assert.equal(b.state.codeSize, 'large');
  assert.equal(b.state.pdfDark, 'soft');

  const gravadoEmB = gravacoes.at(-1);
  assert.equal(gravadoEmB?.courseId, CURSO_B.id);
  assert.deepEqual(gravadoEmB?.courseStates?.[CURSO_A.id]?.pdfs, [{path: '/a/aula.pdf', page: 2, zoom: 1.25}],
    'o persist() antes de applyCourse guarda o estado vivo de A em courseStates[A]');
  assert.equal(gravadoEmB?.courseStates?.[CURSO_A.id]?.session, SESSAO_A);
  assert.equal(gravadoEmB?.courseStates?.[CURSO_A.id]?.draft, 'Rascunho A');
  assert.deepEqual(gravadoEmB?.courseStates?.[CURSO_B.id]?.pdfs, b.state.pdfs);
  assert.equal(gravadoEmB?.courseStates?.[CURSO_B.id]?.study?.title, 'B'.repeat(240));

  const a = await desk.switchCourse(CURSO_A.id);
  assert.equal(a.courseId, CURSO_A.id);
  assert.deepEqual(a.state.pdfs, [{path: '/a/aula.pdf', page: 2, zoom: 1.25}],
    'voltar para A restaura os pdfs guardados ao sair de A, não os de B');
  assert.equal(a.state.session, SESSAO_A);
  assert.deepEqual(a.state.study, {title: 'Estudo A', xopp: ''});
  assert.deepEqual(a.state.pdfRotations, {'/a/aula.pdf': 90});
  assert.deepEqual(a.state.materialFolders, {A: true});
  assert.deepEqual(a.state.studyPlan, planoA);
  assert.equal(a.state.ggbBase64, DESENHO_A);
  assert.deepEqual(layoutDe(a.state), {
    draft: 'Rascunho A', theme: 'dark', referenceVisible: true, chatWidth: 480, calcHeight: 320, pdfSplit: .6,
  });
  assert.equal(a.state.accent, 'subject');
  assert.equal(a.state.readingSize, 'larger');
});

/**
 * Monta o DOM fake do quadro e a página fake do applet com época e desenho.
 * @param {string} desenhoInicial
 */
function montarQuadroFake(desenhoInicial) {
  /** @type {(evento: any) => void} */
  let ouvinteMensagem = () => {};
  /** @type {(evento: any) => void} */
  let ouvinteLoad = () => {};
  const pagina = {
    desenho: desenhoInicial,
    /** @type {number | undefined} */
    epoca: undefined,
    /** @type {Array<{b64: string, epoca: number | undefined}>} */
    restaurados: [],
    /** @type {number[]} */
    epocasRecebidas: [],
    /**
     * @param {Record<string, any>} mensagem
     * @param {(resposta: Record<string, any>) => void} entregar
     */
    atender(mensagem, entregar) {
      if (mensagem.origem !== 'summa-ggb-pai') return;
      const responder = (/** @type {any} */ resultado) => ({
        origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: true, resultado,
      });
      switch (mensagem.comando) {
        case 'estado': entregar(responder({pronto: true})); return;
        case 'restaurar': {
          const {b64, epoca} = mensagem.argumentos || {};
          if (typeof epoca === 'number') this.epoca = epoca;
          this.desenho = b64;
          this.restaurados.push({b64, epoca});
          entregar(responder({ok: true}));
          return;
        }
        case 'epoca':
          this.epocasRecebidas.push(mensagem.argumentos.epoca);
          this.epoca = mensagem.argumentos.epoca;
          entregar(responder({ok: true}));
          return;
        case 'base64': {
          if (this.epoca === undefined) this.epoca = mensagem.argumentos?.epoca;
          entregar(responder({data: this.desenho, epoch: this.epoca}));
          return;
        }
        case 'resumo': entregar(responder({objects: '[]', count: 0})); return;
        case 'limpar': entregar(responder(true)); return;
        case 'comando': entregar(responder({ok: true})); return;
        default: entregar(responder(null)); return;
      }
    },
  };
  const conteudoFake = {
    /** @param {Record<string, any>} mensagem */
    postMessage: (mensagem) => pagina.atender(mensagem, (resposta) => {
      queueMicrotask(() => ouvinteMensagem({origin: 'mesa-ggb://app', data: resposta, source: conteudoFake}));
    }),
  };
  const iframeFake = {
    id: '', title: '', src: '', style: {}, contentWindow: conteudoFake,
    /** @param {string} tipo @param {(evento: any) => void} fn */
    addEventListener: (tipo, fn) => { if (tipo === 'load') ouvinteLoad = fn; },
    getBoundingClientRect: () => ({x: 0, y: 0, width: 800, height: 600, top: 0, left: 0}),
  };
  const documentoFake = {
    createElement: () => iframeFake,
    body: {appendChild: () => {}},
    documentElement: {appendChild: () => {}},
  };
  const documentAnterior = globalThis.document;
  const addEventListenerAnterior = globalThis.addEventListener;
  globalThis.document = /** @type {any} */ (documentoFake);
  globalThis.addEventListener = /** @type {any} */ ((/** @type {string} */ tipo, /** @type {(evento: any) => void} */ fn) => {
    if (tipo === 'message') ouvinteMensagem = fn;
  });
  return {
    pagina,
    carregarEPronto() {
      ouvinteLoad({type: 'load'});
      ouvinteMensagem({origin: 'mesa-ggb://app', data: {origem: 'summa-ggb', tipo: 'summa-ggb-pronto'}, source: conteudoFake});
    },
    /** @param {() => boolean} condicao */
    async aguardar(condicao) {
      for (let i = 0; i < 200; i++) {
        if (condicao()) return;
        await new Promise((resolver) => setTimeout(resolver, 0));
      }
      throw new Error('tempo esgotado aguardando o quadro fake');
    },
    restaurarGlobais() {
      globalThis.document = documentAnterior;
      globalThis.addEventListener = addEventListenerAnterior;
    },
  };
}

test('troca normal A→B→A reinicia a época em cada applyCourse e não suspende snapshots (sem withoutSnapshots)', async () => {
  const {desk, cache, gravacoes} = await subirCascaDeTroca({
    sufixo: 'epoca',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'A'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A, [CURSO_B.id]: DESENHO_B},
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);
    assert.deepEqual(quadro.pagina.restaurados, [{b64: DESENHO_A, epoca: 1}]);

    const b = await desk.switchCourse(CURSO_B.id);
    assert.equal(b.state.ggbBase64, DESENHO_B);
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 2);
    assert.deepEqual(quadro.pagina.restaurados, [
      {b64: DESENHO_A, epoca: 1},
      {b64: DESENHO_B, epoca: 2},
    ], 'resetRestored da troca normal soma a época e restaura o desenho de B');

    quadro.pagina.desenho = DESENHO_B_NOVO;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_B_NOVO.length},
      'a troca normal não suspende snapshots (withoutSnapshots é só do restauro de backup)');
    assert.equal(cache.get(CURSO_B.id), DESENHO_B_NOVO, 'o snapshot de B grava no cache de B');

    const a = await desk.switchCourse(CURSO_A.id);
    assert.equal(a.state.ggbBase64, DESENHO_A);
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 3);
    assert.deepEqual(quadro.pagina.restaurados, [
      {b64: DESENHO_A, epoca: 1},
      {b64: DESENHO_B, epoca: 2},
      {b64: DESENHO_A, epoca: 3},
    ], 'voltar para A soma outra época e restaura o desenho de A');
    assert.equal(quadro.pagina.epoca, 3);
    assert.ok(quadro.pagina.epocasRecebidas.includes(2) && quadro.pagina.epocasRecebidas.includes(3));
    assert.ok(gravacoes.some((estado) => estado.courseId === CURSO_B.id && estado.ggbBase64 === DESENHO_B_NOVO),
      'o persist() antes de applyCourse(A) guarda o desenho atualizado de B no desk');

    quadro.pagina.desenho = DESENHO_A_NOVO;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_A_NOVO.length});
    assert.equal(cache.get(CURSO_A.id), DESENHO_A_NOVO);
  } finally {
    quadro.restaurarGlobais();
  }
});
