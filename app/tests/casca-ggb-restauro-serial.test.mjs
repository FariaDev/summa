// @ts-check
/* Restauro serializado por época, suspensão de snapshots e persistência da
   Livre no snapshot do GeoGebra como a fiel:
   - `withoutSnapshots`/`snapshotsSuspended` (`desk/geogebra-host.cjs:253-259`):
     durante o callback nenhuma captura pede a página nem grava, uma captura
     em voo vira `stale` (`captures.clear()`) e o `finally` libera de novo;
     o restauro de backup usa esse portão (`study-backup-host.cjs:42` via
     `main.cjs:271`).
   - `restoreInFlightEpoch` e a fila `restoring` (`geogebra-host.cjs:70,82-110`):
     restauros de épocas diferentes rodam em ordem; a época trocada no meio
     re-carimba a página e o restauro de uma época intermediária é pulado —
     só o último aplica (`geogebra-host.cjs:95,101-109`).
   - `persistFreeSession` (`free-session-host.cjs:135-156`): o snapshot da
     Livre viva regrava o registro/workspace (rascunho) e o layout da sessão
     no `persist()` (`course-state-host.cjs:128-130`), não só o `ggbBase64`. */
import test from 'node:test';
import assert from 'node:assert/strict';

const CURSO_A = {id: 'materia-a', name: 'Matéria A', path: '/sintetico/a'};
const CURSO_B = {id: 'materia-b', name: 'Matéria B', path: '/sintetico/b'};
const CURSO_C = {id: 'materia-c', name: 'Matéria C', path: '/sintetico/c'};
const DESENHO_A = 'QUFBQQ==';
const DESENHO_B = 'QkJCQg==';
const DESENHO_C = 'Q0NDQw==';
const DESENHO_S1 = 'UzFBQQ==';
const DESENHO_S2 = 'UzJCQg==';
const DESENHO_NOVO = 'Tk9WTw==';
const ID_LIVRE = 'mesa-free';

/**
 * Sobe o shim real com invoke fake e cache em memória no formato
 * `<casca>/ggb/<id>.b64`.
 * @param {{sufixo: string, estadoInicial: Record<string, any>, cacheInicial: Record<string, string>,
 *   cursos?: any[], aoAplicarBackup?: () => Promise<void>, recusarGravacao?: () => boolean}} opcoes
 */
async function subirCasca({sufixo, estadoInicial, cacheInicial, cursos = [CURSO_A, CURSO_B], aoAplicarBackup = null, recusarGravacao = null}) {
  let estadoJson = JSON.stringify(estadoInicial);
  const cache = new Map(Object.entries(cacheInicial));
  const estudio = new Map();
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: {courses: cursos}, vault_existe: false};
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') {
        if (recusarGravacao?.()) throw new Error('gravação recusada (sintético)');
        estadoJson = args.estadoJson;
        return null;
      }
      if (comando === 'casca_material_gerar_pdf') {
        return {ok: true, pdfBase64: Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64'), modelo: null, opcoes: null};
      }
      if (comando === 'casca_free_material_gravar') {
        return {
          path: `/sintetico/free/${args.sessaoId}/materials/${args.nome}`,
          bytes: Buffer.from(String(args.base64 || ''), 'base64').length,
        };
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
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_stat_simples') return null;
      if (comando === 'casca_copia_config_ler') return {destination: '/sintetico/backup'};
      if (comando === 'casca_copia_preparar') {
        return {planId: args.planId, materials: [], replaced: [], created: [], external: []};
      }
      if (comando === 'casca_copia_confirmar_restauracao') return true;
      if (comando === 'casca_copia_aplicar') {
        if (aoAplicarBackup) await aoAplicarBackup();
        estadoJson = JSON.stringify({courseId: CURSO_A.id, activeCourseId: CURSO_A.id, courseStates: {}, draft: 'restaurado'});
        return {applied: true};
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?ggb-restauro-serial-${sufixo}`);
  const desk = globalThis.window.desk;
  return {desk, cache, estadoAtual: () => JSON.parse(estadoJson)};
}

/**
 * Monta o DOM fake do quadro e a página fake do applet com época
 * (`window.__ggbEpoch`), resposta de `base64` segurável e resposta de
 * `restaurar` segurável (para observar a serialização dos restauros).
 * @param {string} desenhoInicial base64 restaurado na primeira abertura
 */
function montarQuadroFake(desenhoInicial) {
  /** @type {Record<string, (evento: any) => void>} */
  const ouvintesJanela = {};
  /** @type {(evento: any) => void} */
  let ouvinteMensagem = () => {};
  /** @type {(evento: any) => void} */
  let ouvinteLoad = () => {};
  const pagina = {
    desenho: desenhoInicial,
    /** @type {number | undefined} */
    epoca: undefined,
    segurarBase64: false,
    /** @type {Array<() => void>} */
    pendentesBase64: [],
    comandosBase64: 0,
    segurarRestaurar: false,
    /** @type {Array<() => void>} */
    pendentesRestaurar: [],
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
          const responderRestauro = () => entregar(responder({ok: true}));
          if (this.segurarRestaurar) this.pendentesRestaurar.push(responderRestauro);
          else responderRestauro();
          return;
        }
        case 'epoca':
          this.epocasRecebidas.push(mensagem.argumentos.epoca);
          this.epoca = mensagem.argumentos.epoca;
          entregar(responder({ok: true}));
          return;
        case 'base64': {
          this.comandosBase64 += 1;
          if (this.epoca === undefined) this.epoca = mensagem.argumentos?.epoca;
          const resposta = responder({data: this.desenho, epoch: this.epoca});
          if (this.segurarBase64) { this.pendentesBase64.push(() => entregar(resposta)); return; }
          entregar(resposta);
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
    ouvintesJanela[tipo] = fn;
    if (tipo === 'message') ouvinteMensagem = fn;
  });
  return {
    pagina,
    /** Simula o documento do applet carregado e pronto. */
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

test('withoutSnapshots: snapshot pedido durante a suspensão não grava, captura em voo vira stale, e o finally libera', async () => {
  const {desk, cache, estadoAtual} = await subirCasca({
    sufixo: 'sem-snapshots',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'inicial'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A},
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);

    quadro.pagina.desenho = DESENHO_NOVO;
    const estadoAntes = estadoAtual();
    const retorno = await desk.withoutSnapshots(async () => {
      assert.deepEqual(await desk.ggbSnapshot(), {saved: false, reason: 'unavailable'},
        'durante a suspensão o snapshot devolve unavailable sem pedir a página');
      assert.equal(quadro.pagina.comandosBase64, 0, 'a página nem é consultada durante a suspensão');
      return 'resultado-do-restauro';
    });
    assert.equal(retorno, 'resultado-do-restauro', 'withoutSnapshots devolve o resultado do callback');
    assert.equal(cache.get(CURSO_A.id), DESENHO_A, 'nada vai ao cache durante a suspensão');
    assert.deepEqual(estadoAtual(), estadoAntes, 'o estado vivo não é regravado durante a suspensão');

    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_NOVO.length},
      'depois do callback o snapshot volta a gravar');
    assert.equal(cache.get(CURSO_A.id), DESENHO_NOVO);

    quadro.pagina.segurarBase64 = true;
    quadro.pagina.desenho = DESENHO_B;
    const emVoo = desk.ggbSnapshot();
    await quadro.aguardar(() => quadro.pagina.pendentesBase64.length === 1);
    await desk.withoutSnapshots(async () => {});
    quadro.pagina.segurarBase64 = false;
    quadro.pagina.pendentesBase64.shift()?.();
    assert.deepEqual(await emVoo, {saved: false, reason: 'stale'},
      'a captura em voo antes da suspensão é descartada por captures.clear()');
    assert.equal(cache.get(CURSO_A.id), DESENHO_NOVO, 'a captura descartada não grava por cima');

    quadro.pagina.desenho = DESENHO_A;
    await assert.rejects(desk.withoutSnapshots(async () => {
      assert.deepEqual(await desk.ggbSnapshot(), {saved: false, reason: 'unavailable'});
      throw new Error('falha no restauro');
    }), /falha no restauro/);
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_A.length},
      'o finally libera os snapshots mesmo quando o restauro falha');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('restauros seguidos de épocas diferentes serializam e só o último aplica', async () => {
  const {desk, cache} = await subirCasca({
    sufixo: 'serial',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'inicial'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A, [CURSO_B.id]: DESENHO_B, [CURSO_C.id]: DESENHO_C},
    cursos: [CURSO_A, CURSO_B, CURSO_C],
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.pagina.segurarRestaurar = true;
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);
    assert.deepEqual(quadro.pagina.restaurados[0], {b64: DESENHO_A, epoca: 1},
      'primeiro restauro da matéria A fica em voo');

    const trocadaB = await desk.switchCourse(CURSO_B.id);
    assert.equal(trocadaB.state.ggbBase64, DESENHO_B);
    const mostraB = desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    const trocadaC = await desk.switchCourse(CURSO_C.id);
    assert.equal(trocadaC.state.ggbBase64, DESENHO_C);
    const mostraC = desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    await new Promise((resolver) => setTimeout(resolver, 0));
    assert.equal(quadro.pagina.restaurados.length, 1,
      'o restauro em voo segura os seguintes: nada novo é enviado à página ainda');
    assert.ok(quadro.pagina.epocasRecebidas.includes(2) && quadro.pagina.epocasRecebidas.includes(3),
      'resetRestored carimba a época nova na página a cada troca');

    quadro.pagina.segurarRestaurar = false;
    quadro.pagina.pendentesRestaurar.shift()?.();
    await Promise.all([mostraB, mostraC]);
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 2);
    assert.deepEqual(quadro.pagina.restaurados, [
      {b64: DESENHO_A, epoca: 1},
      {b64: DESENHO_C, epoca: 3},
    ], 'a época intermediária (B, época 2) é pulada; só o último restauro (C, época 3) aplica');
    assert.equal(quadro.pagina.desenho, DESENHO_C);
    assert.equal(quadro.pagina.epoca, 3, 'o restauro velho não deixa a página carimbada com a época morta');

    quadro.pagina.desenho = DESENHO_NOVO;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_NOVO.length},
      'a captura seguinte lê a época corrente e assenta');
    assert.equal(cache.get(CURSO_C.id), DESENHO_NOVO, 'o desenho novo vai para o cache da matéria C');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('Livre: snapshot viva regrava o rascunho no workspace e os campos do layout como persistFreeSession', async () => {
  const registro = (/** @type {string} */ id, draft) => ({
    version: 2, id, title: `Sessão ${id}`, draft, nativePath: `free-session:${id}`,
    materials: [], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  });
  const {desk, estadoAtual} = await subirCasca({
    sufixo: 'livre-persist',
    estadoInicial: {
      courseId: ID_LIVRE,
      activeCourseId: ID_LIVRE,
      free: {
        activeId: 's1',
        sessions: {
          s1: {
            nativePath: 'free-session:s1', engine: 'opencode', draft: 'rascunho do layout',
            pdfs: [], pdfRotations: {}, study: {title: 'Estudo da sessão', xopp: ''},
            referenceVisible: false, chatWidth: 420, calcHeight: 200, pdfSplit: 0.4,
            ggbBase64: DESENHO_S1,
          },
          s2: {nativePath: 'free-session:s2', engine: 'opencode', draft: '', pdfs: [], study: {title: '', xopp: ''}, ggbBase64: DESENHO_S2},
        },
        workspaces: {s1: registro('s1', 'rascunho velho'), s2: registro('s2', '')},
      },
    },
    cacheInicial: {},
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_S1);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);

    quadro.pagina.desenho = DESENHO_NOVO;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_NOVO.length});
    const salvo = estadoAtual();
    assert.equal(salvo.free.sessions.s1.ggbBase64, DESENHO_NOVO, 'o layout ativo recebe o desenho novo');
    assert.equal(salvo.free.sessions.s2.ggbBase64, DESENHO_S2, 'a outra sessão Livre fica intacta');
    assert.equal(salvo.free.workspaces.s1.draft, 'rascunho do layout',
      'persistFreeSession regrava o rascunho vivo no registro do workspace');
    assert.equal(salvo.free.workspaces.s1.rev, 1, 'o registro do workspace sobe o rev ao gravar o rascunho');
    const layout = salvo.free.sessions.s1;
    assert.equal(layout.draft, 'rascunho do layout');
    assert.deepEqual(layout.study, {title: 'Estudo da sessão', xopp: ''});
    assert.equal(layout.referenceVisible, false);
    assert.equal(layout.chatWidth, 420);
    assert.equal(layout.calcHeight, 200);
    assert.equal(layout.pdfSplit, 0.4);
    assert.equal(salvo.ggbBase64, undefined, 'o desk.json omite o ggbBase64 de topo igual ao layout ativo');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('withoutSnapshots limpa snapshotVivo: saveRefused vale no reload só até a suspensão', async () => {
  let recusar = false;
  const {desk, estadoAtual} = await subirCasca({
    sufixo: 'live-save-refused',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'inicial'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A},
    recusarGravacao: () => recusar,
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);

    const estadoAntes = estadoAtual();
    quadro.pagina.desenho = DESENHO_NOVO;
    recusar = true;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: false, reason: 'saveRefused', size: DESENHO_NOVO.length});
    recusar = false;
    assert.deepEqual(estadoAtual(), estadoAntes, 'a recusa não grava o desenho novo no estado persistido');

    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 2);
    assert.deepEqual(quadro.pagina.restaurados.map((item) => item.b64), [DESENHO_A, DESENHO_NOVO],
      'sem withoutSnapshots o snapshotVivo de saveRefused vence o persistido no reload');

    quadro.pagina.desenho = DESENHO_B;
    recusar = true;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: false, reason: 'saveRefused', size: DESENHO_B.length});
    recusar = false;
    await desk.withoutSnapshots(async () => {});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 3);
    assert.deepEqual(quadro.pagina.restaurados.map((item) => item.b64), [DESENHO_A, DESENHO_NOVO, DESENHO_A],
      'withoutSnapshots limpa o snapshotVivo: o reload volta ao snapshot persistido');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('withoutSnapshots limpa snapshotVivo: tooBig vale no reload só até a suspensão', async () => {
  const desenhoGrande = 'A'.repeat(400001);
  const {desk, estadoAtual} = await subirCasca({
    sufixo: 'live-too-big',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'inicial'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A},
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);

    const estadoAntes = estadoAtual();
    quadro.pagina.desenho = desenhoGrande;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: false, reason: 'tooBig', size: desenhoGrande.length});
    assert.deepEqual(estadoAtual(), estadoAntes, 'o desenho acima do teto fica só em memória');

    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 2);
    assert.equal(quadro.pagina.restaurados[1]?.b64, desenhoGrande,
      'sem withoutSnapshots o snapshotVivo de tooBig vence o persistido no reload');

    await desk.withoutSnapshots(async () => {});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 3);
    assert.equal(quadro.pagina.restaurados[2]?.b64, DESENHO_A,
      'withoutSnapshots limpa o snapshotVivo: o reload volta ao snapshot persistido');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('Livre: pdf de aoMaterialLivreGerado entra no layout pelo persistFreeSession', async () => {
  const registro = (/** @type {string} */ id, draft) => ({
    version: 2, id, title: `Sessão ${id}`, draft, nativePath: `free-session:${id}`,
    materials: [], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  });
  const pdfAntigo = (/** @type {string} */ path, /** @type {number} */ page) => ({
    path, page, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false,
  });
  const segundo = pdfAntigo('/sintetico/antigo2.pdf', 2);
  const {desk, estadoAtual} = await subirCasca({
    sufixo: 'livre-pdfs-gerado',
    estadoInicial: {
      courseId: ID_LIVRE,
      activeCourseId: ID_LIVRE,
      free: {
        activeId: 's1',
        sessions: {
          s1: {
            nativePath: 'free-session:s1', engine: 'opencode', draft: '',
            pdfs: [pdfAntigo('/sintetico/antigo1.pdf', 1), segundo], pdfRotations: {},
            study: {title: '', xopp: ''}, referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5,
            ggbBase64: DESENHO_S1,
          },
        },
        workspaces: {s1: registro('s1', '')},
      },
    },
    cacheInicial: {},
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_S1);
  try {
    const salvoMaterial = await desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'});
    assert.equal(salvoMaterial.saved, true);
    const primeiro = {path: '/sintetico/free/s1/materials/Aula.pdf', page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false};
    assert.equal(salvoMaterial.material.path, primeiro.path);
    assert.deepEqual(estadoAtual().free.sessions.s1.pdfs, [primeiro, segundo],
      'aoMaterialLivreGerado + persistFreeSession gravam o pdf novo no primeiro leitor e preservam o segundo (free-host.cjs:75)');

    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);
    quadro.pagina.desenho = DESENHO_NOVO;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_NOVO.length});
    const salvo = estadoAtual();
    assert.deepEqual(salvo.free.sessions.s1.pdfs, [primeiro, segundo],
      'o persistFreeSession do snapshot preserva os pdfs vindos de aoMaterialLivreGerado');
    assert.equal(salvo.free.sessions.s1.ggbBase64, DESENHO_NOVO);
  } finally {
    quadro.restaurarGlobais();
  }
});

test('backupRestoreApply suspende os snapshots durante o restauro e libera ao fim', async () => {
  let capturaDurante = null;
  let deskRef = null;
  const {desk, cache} = await subirCasca({
    sufixo: 'backup-sem-snapshot',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'inicial'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A},
    aoAplicarBackup: async () => {
      capturaDurante = await deskRef.ggbSnapshot();
    },
  });
  deskRef = desk;
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);
    quadro.pagina.desenho = DESENHO_B;
    const previa = await desk.backupRestorePreview('snap-sintetico');
    const restaurado = await desk.backupRestoreApply(previa.planId);
    assert.equal(restaurado.applied, true);
    assert.deepEqual(capturaDurante, {saved: false, reason: 'unavailable'},
      'o snapshot pedido no meio do restauro de backup não grava');
    assert.equal(cache.get(CURSO_A.id), DESENHO_A, 'o cache da matéria não recebe o snapshot do restauro');
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_B.length},
      'ao fim do restauro o finally libera os snapshots de novo');
  } finally {
    quadro.restaurarGlobais();
  }
});
