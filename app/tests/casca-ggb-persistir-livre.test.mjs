// @ts-check
/* Toda gravação da sessão Livre refaz o quadro como o `persistFreeSession`
   fiel (`desk/free-session-host.cjs:135-156`): antes de gravar registro e
   layout, `restoreFreeQuadro` (`:95-103`) remonta `quadro[free:<id>]` com os
   materiais disponíveis e as peças da conversa (ordem reversa, sem repetir
   id). Os chamadores equivalentes do porte:
   - `desk.save` (`quadroPiece`): `desk-state-host.cjs:44-51` → `persist()`;
   - snapshot do GeoGebra vivo: `course-state-host.cjs:123-139` → `persist()`;
   - `newSession`/`openSession` da Livre: `session-library-host.cjs:112-113,79`
     → `persist()` antes e depois da troca;
   - `switchCourse` saindo da Livre: `boot-ipc-host.mts:93` → `persist()`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const ID_LIVRE = 'mesa-free';
const RAIZ_S1 = '/sintetico/free/s1/materials';
const DESENHO_S1 = 'UzFBQQ==';
const DESENHO_NOVO = 'Tk9WTw==';
/* Ordem fiel: `store.list` ordena createdAt decrescente (`activity-store.cjs:430-433`)
   e `restoreFreeQuadro` inverte (`free-session-host.cjs:99-100`). */
const TABS_ESPERADAS = ['m_antigo1', 'm_antigo2', 'act-nova', 'act-velha', 'act-recem'];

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

function atividadesLivre() {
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

/** Estado inicial da Livre com 3 leitores, 3 materiais (um sumiu) e peça aberta. */
function estadoLivreComTresLeitores(/** @type {boolean} */ comSegunda = false) {
  const s2 = comSegunda ? {
    s2: {
      nativePath: 'free-session:s2', engine: 'opencode', draft: '',
      pdfs: [], pdfRotations: {}, study: {title: '', xopp: ''}, referenceVisible: true,
      chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
    },
  } : {};
  const w2 = comSegunda ? {s2: registroLivre('s2', [])} : {};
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
          chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: DESENHO_S1,
        },
        ...s2,
      },
      workspaces: {
        s1: registroLivre('s1', [
          materialLivre('m_antigo1', 'antigo1.pdf', 'a'),
          materialLivre('m_antigo2', 'antigo2.pdf', 'b'),
          materialLivre('m_sumiu', 'sumiu.pdf', 'c'),
        ]),
        ...w2,
      },
    },
    quadro: {'free:s1': {tabs: [], open: 'act-velha'}},
  };
}

/**
 * Sobe o shim real com invoke fake; `adicionarAtividade` muda a loja de
 * atividades depois do init para o quadro persistido ficar defasado do
 * manifesto e provar que cada chamador o refaz.
 * @param {{sufixo: string, estadoInicial: Record<string, any>}} opcoes
 */
async function subirCasca({sufixo, estadoInicial}) {
  let estadoJson = JSON.stringify(estadoInicial);
  const estudio = new Map();
  const lojaAtividades = criarLojaAtividadesFake();
  lojaAtividades.semearPlano(atividadesLivre());
  const existentes = new Set([`${RAIZ_S1}/antigo1.pdf`, `${RAIZ_S1}/antigo2.pdf`]);
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false};
      }
      if (comando === 'casca_config_ler') {
        return {existe: true, config: {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]}, vault_existe: false};
      }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
      if (comando === 'casca_ggb_cache_ler') return '';
      if (comando === 'casca_ggb_cache_gravar') return null;
      if (comando === 'casca_ggb_cache_apagar') return null;
      if (comando === 'casca_ggb_guardados_ler') return [];
      if (comando === 'casca_ggb_guardados_gravar') return null;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return estudio.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_stat_simples') {
        return existentes.has(args.caminho) ? {tamanho: 10, mtimeMs: 0, ehArquivo: true} : null;
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?ggb-persistir-livre-${sufixo}`);
  const desk = globalThis.window.desk;
  return {
    desk,
    estadoAtual: () => JSON.parse(estadoJson),
    adicionarAtividade() {
      lojaAtividades.adicionarItem('free-session:s1', ATIVIDADE_NOVA);
    },
  };
}

/** DOM e página fake do applet para o snapshot vivo do GeoGebra. */
function montarQuadroFake(desenhoInicial) {
  let ouvinteMensagem = () => {};
  let ouvinteLoad = () => {};
  const pagina = {
    desenho: desenhoInicial,
    /** @type {number | undefined} */
    epoca: undefined,
    restaurados: [],
    /** @param {Record<string, any>} mensagem @param {(r: Record<string, any>) => void} entregar */
    atender(mensagem, entregar) {
      if (mensagem.origem !== 'summa-ggb-pai') return;
      const responder = (/** @type {any} */ resultado) => ({
        origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: true, resultado,
      });
      switch (mensagem.comando) {
        case 'estado': entregar(responder({pronto: true})); return;
        case 'restaurar':
          this.restaurados.push(mensagem.argumentos.b64);
          if (typeof mensagem.argumentos.epoca === 'number') this.epoca = mensagem.argumentos.epoca;
          this.desenho = mensagem.argumentos.b64;
          entregar(responder({ok: true}));
          return;
        case 'epoca':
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
  const documentAnterior = globalThis.document;
  const addEventListenerAnterior = globalThis.addEventListener;
  globalThis.document = /** @type {any} */ ({
    createElement: () => iframeFake,
    body: {appendChild: () => {}},
    documentElement: {appendChild: () => {}},
  });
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
      for (let i = 0; i < 100; i++) {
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

test('Livre: desk.save com quadroPiece refaz o quadro com materiais e atividades', async () => {
  const {desk, estadoAtual, adicionarAtividade} = await subirCasca({
    sufixo: 'save', estadoInicial: estadoLivreComTresLeitores(),
  });
  await desk.init();
  adicionarAtividade();
  await desk.save({
    pdfs: [leitorLivre('antigo1.pdf', 1), leitorLivre('antigo2.pdf', 2), leitorLivre('antigo3.pdf', 3)],
    quadroPiece: {session: 'free-session:s1', id: 'act-recem'},
  });
  const estado = estadoAtual();
  assert.deepEqual(estado.quadro['free:s1'], {tabs: TABS_ESPERADAS, open: 'act-recem'},
    'desk.save (desk-state-host.cjs:44-51) persiste pelo persistFreeSession e refaz o quadro com a peça lembrada');
  assert.equal(estado.free.sessions.s1.quadroOpen, 'act-recem');
  assert.deepEqual(estado.free.sessions.s1.pdfs, [leitorLivre('antigo1.pdf', 1), leitorLivre('antigo2.pdf', 2)],
    'save-state guarda no máximo dois leitores (slice(0,2))');
});

test('Livre: snapshot do GeoGebra vivo refaz o quadro ao persistir', async () => {
  const {desk, estadoAtual, adicionarAtividade} = await subirCasca({
    sufixo: 'snapshot', estadoInicial: estadoLivreComTresLeitores(),
  });
  await desk.init();
  adicionarAtividade();
  const quadro = montarQuadroFake(DESENHO_S1);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);
    quadro.pagina.desenho = DESENHO_NOVO;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_NOVO.length});
    const estado = estadoAtual();
    assert.equal(estado.free.sessions.s1.ggbBase64, DESENHO_NOVO);
    assert.deepEqual(estado.quadro['free:s1'], {tabs: TABS_ESPERADAS, open: 'act-velha'},
      'captureGgbSnapshotTarget (course-state-host.cjs:129) chama persist() e persistFreeSession refaz o quadro');
    assert.deepEqual(estado.free.sessions.s1.pdfs, [leitorLivre('antigo1.pdf', 1), leitorLivre('antigo2.pdf', 2)]);
  } finally {
    quadro.restaurarGlobais();
  }
});

test('Livre: newSession refaz o quadro da sessão que sai e grava a nova sessão', async () => {
  const {desk, estadoAtual, adicionarAtividade} = await subirCasca({
    sufixo: 'nova', estadoInicial: estadoLivreComTresLeitores(),
  });
  await desk.init();
  adicionarAtividade();
  const criada = await desk.newSession({engine: 'opencode'});
  assert.notEqual(criada.workspace.sessionId, 's1');
  const estado = estadoAtual();
  assert.deepEqual(estado.quadro['free:s1'], {tabs: TABS_ESPERADAS, open: 'act-velha'},
    'o persist() anterior à troca (session-library-host.cjs:112) refaz o quadro da sessão que sai');
  assert.deepEqual(estado.quadro[`free:${criada.workspace.sessionId}`], {tabs: [], open: ''},
    'o persist() depois de createFreeSession (session-library-host.cjs:113) refaz o quadro da sessão nova');
  assert.deepEqual(estado.free.sessions.s1.pdfs, [leitorLivre('antigo1.pdf', 1), leitorLivre('antigo2.pdf', 2)]);
});

test('Livre: openSession refaz o quadro da sessão que sai e restaura a que entra', async () => {
  const {desk, estadoAtual, adicionarAtividade} = await subirCasca({
    sufixo: 'abrir', estadoInicial: estadoLivreComTresLeitores(true),
  });
  await desk.init();
  adicionarAtividade();
  const aberta = await desk.openSession('free-session:s2');
  assert.equal(aberta.workspace.sessionId, 's2');
  const estado = estadoAtual();
  assert.deepEqual(estado.quadro['free:s1'], {tabs: TABS_ESPERADAS, open: 'act-velha'},
    'o persist() antes de hydrateFreeRecord (session-library-host.cjs:79) refaz o quadro da sessão que sai');
  assert.deepEqual(estado.quadro['free:s2'], {tabs: ['act-outra'], open: 'act-outra'},
    'a sessão que entra é hidratada e persistida pelo mesmo caminho');
});

test('Livre: switchCourse saindo da Livre refaz o quadro antes de trocar de matéria', async () => {
  const {desk, estadoAtual, adicionarAtividade} = await subirCasca({
    sufixo: 'troca', estadoInicial: estadoLivreComTresLeitores(),
  });
  await desk.init();
  adicionarAtividade();
  const trocada = await desk.switchCourse('curso-b1');
  assert.equal(trocada.courseId, 'curso-b1');
  const estado = estadoAtual();
  assert.equal(estado.courseId, 'curso-b1');
  assert.deepEqual(estado.quadro['free:s1'], {tabs: TABS_ESPERADAS, open: 'act-velha'},
    'switch-course (boot-ipc-host.mts:93) chama persist() antes de applyCourse e refaz o quadro da Livre');
});
