// @ts-check
/* Snapshot do GeoGebra atrasado grava na matéria de origem, como a fiel
   (`desk/course-state-host.cjs:123-139` e `geogebra-host.cjs:196-245`): a
   captura fixa o alvo ao ser pedida e o `save` grava no cache
   `ggb/<id>.b64` da matéria de origem quando a viva já trocou, sem tocar no
   estado/cache da matéria nova. `resetRestored` (`:493`) roda em toda troca
   normal de matéria (`boot-ipc-host.mts:93` → `applyCourse` → `:163`), para
   a próxima abertura do quadro reaplicar o desenho da matéria nova. */
import test from 'node:test';
import assert from 'node:assert/strict';

const CURSO_A = {id: 'materia-a', name: 'Matéria A', path: '/sintetico/a'};
const CURSO_B = {id: 'materia-b', name: 'Matéria B', path: '/sintetico/b'};
const DESENHO_A = 'QUFBQQ==';
const DESENHO_B = 'QkJCQg==';
const SNAPSHOT_ATRASADO_A = 'U05BUA==';

/**
 * Sobe o shim real com invoke fake e cache em memória no formato
 * `<casca>/ggb/<id>.b64`.
 * @param {{sufixo: string, estadoInicial: Record<string, any>, cacheInicial: Record<string, string>}} opcoes
 */
async function subirCasca({sufixo, estadoInicial, cacheInicial}) {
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
      if (comando === 'casca_config_ler') return {existe: true, config: {courses: [CURSO_A, CURSO_B]}, vault_existe: false};
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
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
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?ggb-snapshot-origem-${sufixo}`);
  const desk = globalThis.window.desk;
  return {desk, cache, estadoAtual: () => JSON.parse(estadoJson)};
}

/**
 * Monta o DOM fake do quadro e a página fake do applet com resposta de
 * `base64` que pode ser segurada para chegar depois da troca de matéria.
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
    /** @type {number | undefined} `window.__ggbEpoch` da página do applet */
    epoca: undefined,
    segurarBase64: false,
    /** @type {Array<() => void>} */
    pendentesBase64: [],
    /** @type {string[]} */
    restaurados: [],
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
        case 'restaurar':
          this.restaurados.push(mensagem.argumentos.b64);
          if (typeof mensagem.argumentos.epoca === 'number') this.epoca = mensagem.argumentos.epoca;
          this.desenho = mensagem.argumentos.b64;
          entregar(responder(true));
          return;
        case 'epoca':
          this.epoca = mensagem.argumentos.epoca;
          entregar(responder(true));
          return;
        case 'base64': {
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

test('snapshot de A que chega depois da troca para B grava em A e deixa B intacto', async () => {
  const {desk, cache, estadoAtual} = await subirCasca({
    sufixo: 'atrasado',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'inicial'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A, [CURSO_B.id]: DESENHO_B},
  });
  const inicial = await desk.init();
  assert.equal(inicial.state.ggbBase64, DESENHO_A);
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);
    assert.deepEqual(quadro.pagina.restaurados, [DESENHO_A]);

    quadro.pagina.desenho = SNAPSHOT_ATRASADO_A;
    quadro.pagina.segurarBase64 = true;
    const captura = desk.ggbSnapshot();
    await quadro.aguardar(() => quadro.pagina.pendentesBase64.length === 1);

    const trocada = await desk.switchCourse(CURSO_B.id);
    assert.equal(trocada.courseId, CURSO_B.id);
    assert.equal(trocada.state.ggbBase64, DESENHO_B, 'a matéria B carrega o próprio desenho');

    quadro.pagina.pendentesBase64.shift()?.();
    assert.deepEqual(await captura, {saved: true, size: SNAPSHOT_ATRASADO_A.length});
    assert.equal(cache.get(CURSO_A.id), SNAPSHOT_ATRASADO_A,
      'A recebe o snapshot atrasado no cache ggb/<id>.b64');
    assert.equal(cache.get(CURSO_B.id), DESENHO_B, 'o cache de B não é tocado');
    assert.equal(estadoAtual().ggbBase64, DESENHO_B, 'o estado vivo de B continua o desenho de B');
    assert.equal(estadoAtual().courseId, CURSO_B.id);

    const voltou = await desk.switchCourse(CURSO_A.id);
    assert.equal(voltou.state.ggbBase64, SNAPSHOT_ATRASADO_A,
      'voltar para A recupera o snapshot que chegou depois da troca');
    assert.equal(cache.get(CURSO_B.id), DESENHO_B, 'B segue intacto depois de voltar para A');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('troca normal A→B chama resetRestored e reaplica o desenho de B na próxima abertura', async () => {
  const {desk} = await subirCasca({
    sufixo: 'reset',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'inicial'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A, [CURSO_B.id]: DESENHO_B},
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);
    assert.deepEqual(quadro.pagina.restaurados, [DESENHO_A]);

    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    assert.deepEqual(quadro.pagina.restaurados, [DESENHO_A],
      'quadro pronto sem troca de matéria não restaura de novo');

    const trocada = await desk.switchCourse(CURSO_B.id);
    assert.equal(trocada.state.ggbBase64, DESENHO_B);
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 2);
    assert.deepEqual(quadro.pagina.restaurados, [DESENHO_A, DESENHO_B],
      'resetRestored da troca normal reaplica o snapshot de B na próxima abertura');
  } finally {
    quadro.restaurarGlobais();
  }
});
