// @ts-check
/* Época de restauro e capturas do GeoGebra como a fiel
   (`desk/geogebra-host.cjs:60-71,196-245,493-496`): a captura lê a época do
   documento (`window.__ggbEpoch`) e descarta a que chega depois de um restauro
   (`:218`); o mapa por chave com `seq`/`settled` (`:217`) faz valer a captura
   de `seq` maior; na Livre viva o desenho espelha no layout
   `free.sessions[activeId]` como `persistFreeSession` (`free-session-host.cjs:135-156`)
   e o ramo atrasado grava no layout da sessão de origem (`course-state-host.cjs:132-137`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const CURSO_A = {id: 'materia-a', name: 'Matéria A', path: '/sintetico/a'};
const CURSO_B = {id: 'materia-b', name: 'Matéria B', path: '/sintetico/b'};
const DESENHO_A = 'QUFBQQ==';
const DESENHO_B = 'QkJCQg==';
const SNAPSHOT_ATRASADO_A = 'U05BUA==';
const DESENHO_S1 = 'UzFBQQ==';
const DESENHO_S2 = 'UzJCQg==';
const DESENHO_NOVO = 'Tk9WTw==';
const ID_LIVRE = 'mesa-free';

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
  await import(`../casca-real/shim-boot.mjs?ggb-captura-epoca-${sufixo}`);
  const desk = globalThis.window.desk;
  return {desk, cache, estadoAtual: () => JSON.parse(estadoJson)};
}

/**
 * Monta o DOM fake do quadro e a página fake do applet com época
 * (`window.__ggbEpoch`) e respostas de `base64` que podem ser seguradas —
 * tanto a entrega da resposta quanto o processamento do comando, para a
 * leitura rodar depois do restauro.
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
    segurarComandoBase64: false,
    /** @type {Array<() => void>} */
    comandosBase64Segurados: [],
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
          entregar(responder({ok: true}));
          return;
        case 'epoca':
          this.epoca = mensagem.argumentos.epoca;
          entregar(responder({ok: true}));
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
    postMessage: (mensagem) => {
      const entregar = (/** @type {Record<string, any>} */ resposta) => {
        queueMicrotask(() => ouvinteMensagem({origin: 'mesa-ggb://app', data: resposta, source: conteudoFake}));
      };
      if (pagina.segurarComandoBase64 && mensagem.origem === 'summa-ggb-pai' && mensagem.comando === 'base64') {
        pagina.comandosBase64Segurados.push(() => pagina.atender(mensagem, entregar));
        return;
      }
      pagina.atender(mensagem, entregar);
    },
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
    soltarComandoBase64() {
      pagina.comandosBase64Segurados.shift()?.();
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

/** Estado inicial da Livre com duas sessões e layout por sessão. */
function estadoLivreInicial() {
  const registro = (/** @type {string} */ id) => ({
    version: 2, id, title: `Sessão ${id}`, draft: '', nativePath: `free-session:${id}`,
    materials: [], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  });
  return {
    courseId: ID_LIVRE,
    activeCourseId: ID_LIVRE,
    free: {
      activeId: 's1',
      sessions: {
        s1: {nativePath: 'free-session:s1', engine: 'opencode', pdfs: [], study: {title: '', xopp: ''}, ggbBase64: DESENHO_S1},
        s2: {nativePath: 'free-session:s2', engine: 'opencode', pdfs: [], study: {title: '', xopp: ''}, ggbBase64: DESENHO_S2},
      },
      workspaces: {s1: registro('s1'), s2: registro('s2')},
    },
  };
}

test('captura iniciada antes do restauro é descartada pela época lida na página', async () => {
  const {desk, cache, estadoAtual} = await subirCasca({
    sufixo: 'epoca',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'inicial'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A, [CURSO_B.id]: DESENHO_B},
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);

    quadro.pagina.desenho = SNAPSHOT_ATRASADO_A;
    quadro.pagina.segurarComandoBase64 = true;
    const captura = desk.ggbSnapshot();
    await quadro.aguardar(() => quadro.pagina.comandosBase64Segurados.length === 1);

    const trocada = await desk.switchCourse(CURSO_B.id);
    assert.equal(trocada.courseId, CURSO_B.id);

    quadro.pagina.segurarComandoBase64 = false;
    quadro.soltarComandoBase64();
    assert.deepEqual(await captura, {saved: false, reason: 'stale'},
      'leitura que roda depois do restauro traz outra época e vira stale');
    assert.equal(cache.get(CURSO_A.id), DESENHO_A, 'A não recebe o desenho velho lido depois do restauro');
    assert.equal(cache.get(CURSO_B.id), DESENHO_B, 'B segue intacto');
    assert.equal(estadoAtual().ggbBase64, DESENHO_B, 'o estado vivo de B continua o desenho de B');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('duas capturas da mesma chave: vale a de seq maior e a velha vira stale', async () => {
  const {desk, cache, estadoAtual} = await subirCasca({
    sufixo: 'seq',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'inicial'},
    cacheInicial: {[CURSO_A.id]: DESENHO_A},
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_A);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);

    quadro.pagina.segurarBase64 = true;
    quadro.pagina.desenho = 'VkVMSEEx';
    const primeira = desk.ggbSnapshot();
    await quadro.aguardar(() => quadro.pagina.pendentesBase64.length === 1);
    quadro.pagina.desenho = DESENHO_NOVO;
    const segunda = desk.ggbSnapshot();
    await quadro.aguardar(() => quadro.pagina.pendentesBase64.length === 2);

    quadro.pagina.pendentesBase64.pop()?.();
    assert.deepEqual(await segunda, {saved: true, size: DESENHO_NOVO.length},
      'a captura de seq maior assenta primeiro');
    quadro.pagina.pendentesBase64.pop()?.();
    assert.deepEqual(await primeira, {saved: false, reason: 'stale'},
      'a captura velha que resolve depois não assenta por cima');
    assert.equal(cache.get(CURSO_A.id), DESENHO_NOVO, 'o cache fica com o desenho da captura mais nova');
    assert.equal(estadoAtual().ggbBase64, DESENHO_NOVO, 'o estado vivo fica com o desenho da captura mais nova');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('Livre viva: snapshot espelha o desenho no layout free.sessions[activeId] além do topo', async () => {
  const {desk, estadoAtual} = await subirCasca({
    sufixo: 'livre-viva',
    estadoInicial: estadoLivreInicial(),
    cacheInicial: {},
  });
  const inicial = await desk.init();
  assert.equal(inicial.state.ggbBase64, DESENHO_S1, 'a sessão Livre ativa abre com o desenho do seu layout');
  const quadro = montarQuadroFake(DESENHO_S1);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);

    quadro.pagina.desenho = DESENHO_NOVO;
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: DESENHO_NOVO.length});
    const salvo = estadoAtual();
    assert.equal(salvo.free.sessions.s1.ggbBase64, DESENHO_NOVO,
      'persistFreeSession espelha o desenho no layout da sessão Livre ativa');
    assert.equal(salvo.free.sessions.s2.ggbBase64, DESENHO_S2, 'a outra sessão Livre fica intacta');

    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 2);
    assert.deepEqual(quadro.pagina.restaurados, [DESENHO_S1, DESENHO_NOVO],
      'o ggbBase64 de topo também fica com o desenho novo na próxima restauração');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('ramo atrasado da Livre grava no layout da sessão de origem e deixa a sessão viva intacta', async () => {
  const {desk, estadoAtual} = await subirCasca({
    sufixo: 'livre-atrasado',
    estadoInicial: estadoLivreInicial(),
    cacheInicial: {},
  });
  await desk.init();
  const quadro = montarQuadroFake(DESENHO_S1);
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);

    quadro.pagina.desenho = SNAPSHOT_ATRASADO_A;
    quadro.pagina.segurarBase64 = true;
    const captura = desk.ggbSnapshot();
    await quadro.aguardar(() => quadro.pagina.pendentesBase64.length === 1);

    const trocada = await desk.openSession('free-session:s2');
    assert.equal(trocada.state.ggbBase64, DESENHO_S2, 'a sessão Livre s2 abre com o desenho dela');

    quadro.pagina.pendentesBase64.shift()?.();
    assert.deepEqual(await captura, {saved: true, size: SNAPSHOT_ATRASADO_A.length},
      'a leitura da época da emissão ainda assenta na sessão de origem');
    const salvo = estadoAtual();
    assert.equal(salvo.free.sessions.s1.ggbBase64, SNAPSHOT_ATRASADO_A,
      's1 recebe o snapshot atrasado no layout free.sessions[s1]');
    assert.equal(salvo.free.sessions.s2.ggbBase64, DESENHO_S2, 's2 não é tocada');
    assert.equal(salvo.ggbBase64, undefined, 'o topo não guarda cópia quando o layout ativo já tem o desenho');

    const voltou = await desk.openSession('free-session:s1');
    assert.equal(voltou.state.ggbBase64, SNAPSHOT_ATRASADO_A,
      'voltar para s1 recupera o snapshot atrasado do layout');
  } finally {
    quadro.restaurarGlobais();
  }
});

test('ponte real do ggb.html: restaurar e epoca carimbam window.__ggbEpoch e base64 devolve a época lida', () => {
  const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ggb.html'), 'utf8');
  const inicio = html.indexOf('/* Ponte B.4');
  const fim = html.indexOf('</script>', inicio);
  assert.ok(inicio > 0 && fim > inicio, 'o bloco da ponte existe no ggb.html');
  const bloco = html.slice(html.lastIndexOf('<script>', inicio) + '<script>'.length, fim);
  /** @type {Array<(ev: any) => void>} */
  const ouvintes = [];
  /** @type {any[]} */
  const postadas = [];
  let base64Atual = 'QUJD';
  const janelaFalsa = {
    __ggbReady: true,
    ggbApplet: {
      getBase64: () => base64Atual,
      setBase64: (/** @type {string} */ b64) => { base64Atual = b64; },
    },
    addEventListener: (/** @type {string} */ tipo, /** @type {(ev: any) => void} */ fn) => {
      if (tipo === 'message') ouvintes.push(fn);
    },
    parent: {postMessage: (/** @type {any} */ msg) => postadas.push(msg)},
  };
  const contexto = vm.createContext({
    window: janelaFalsa, document: {referrer: 'tauri://localhost/casca.html'}, URL,
    setInterval: () => 0, clearInterval: () => {}, setTimeout, clearTimeout,
  });
  vm.runInContext(bloco, contexto);
  const pedir = (/** @type {string} */ comando, /** @type {Record<string, any>} */ argumentos) => {
    for (const ouvir of ouvintes) {
      ouvir({
        data: {origem: 'summa-ggb-pai', tipo: 'comando', id: `pedido-${postadas.length + 1}`, comando, argumentos},
        source: janelaFalsa.parent,
        origin: 'tauri://localhost',
      });
    }
    return postadas.at(-1);
  };

  const primeira = pedir('base64', {epoca: 3});
  assert.deepEqual(JSON.parse(JSON.stringify(primeira.resultado)), {data: 'QUJD', epoch: 3},
    'sem época carimbada, a leitura inicial carimba a época da emissão e devolve a lida');
  assert.equal(janelaFalsa.__ggbEpoch, 3);

  pedir('restaurar', {b64: 'R0JC', epoca: 5});
  assert.equal(janelaFalsa.__ggbEpoch, 5, 'restaurar carimba a época na página antes do setBase64');
  assert.equal(base64Atual, 'R0JC');

  pedir('epoca', {epoca: 8});
  assert.equal(janelaFalsa.__ggbEpoch, 8, 'o resetRestored carimba a época nova na página');
  const lida = pedir('base64', {epoca: 8});
  assert.equal(lida.resultado.epoch, 8, 'a leitura devolve a época corrente do documento');
  assert.equal(lida.resultado.data, 'R0JC');
});
