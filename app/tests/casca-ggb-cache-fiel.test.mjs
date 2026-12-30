// @ts-check
/* Cache do GeoGebra por matéria (`runtime/ggb/<id>.b64`) como a fiel
   (`desk/ggb-cache.cjs`): o boot, o save, a troca de matéria e o restauro
   leem/gravam `<casca>/ggb/<id>.b64` pelos comandos Rust confinados;
   `read(id)` vence `saved.ggbBase64` no `applyCourse`
   (`desk/course-state-host.cjs:159`), `remember` deduplica a gravação e
   `clear()` só limpa a memória (`desk/main.cjs:278`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {CacheGgbRustFake} from '../testes-fakes/fake-ggb-cache.mjs';

const CURSO_A = {id: 'materia-a', name: 'Matéria A', path: '/sintetico/a'};
const CURSO_B = {id: 'materia-b', name: 'Matéria B', path: '/sintetico/b'};

/**
 * Sobe o shim real com invoke fake e cache em memória no formato
 * `<casca>/ggb/<id>.b64`.
 * @param {{sufixo: string, estadoInicial: Record<string, any>,
 *   estadoDoBackup?: Record<string, any>, cursos?: any[],
 *   cacheInicial?: Record<string, string>}} opcoes
 */
async function subirCasca({sufixo, estadoInicial, estadoDoBackup = null, cursos = [CURSO_A, CURSO_B], cacheInicial = {}}) {
  let estadoJson = JSON.stringify(estadoInicial);
  const cache = new Map(Object.entries(cacheInicial));
  const estudio = new Map();
  /** @type {Array<[string, any]>} */
  const comandos = [];
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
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
        estadoJson = JSON.stringify(estadoDoBackup ?? {});
        return {applied: true};
      }
      if (comando === 'casca_gravar_estado') {
        estadoJson = args.estadoJson;
        return null;
      }
      if (comando === 'casca_ggb_cache_ler') return cache.get(args.id) || '';
      if (comando === 'casca_ggb_cache_gravar') { cache.set(args.id, args.valor); return null; }
      if (comando === 'casca_ggb_cache_apagar') { cache.delete(args.id); return null; }
      if (comando === 'casca_barra_modo') return 'system';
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
  await import(`../casca-real/shim-boot.mjs?ggb-cache-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  return {desk, cache, comandos};
}

test('restauro: construção só no cache em disco recupera o desenho como applyCourse fiel', async () => {
  const desenhoDoCache = 'R0dCQ0FDSEU=';
  const backup = {
    courseId: CURSO_A.id,
    activeCourseId: CURSO_A.id,
    courseStates: {
      [CURSO_A.id]: {
        session: '',
        study: {title: 'Estudo restaurado', xopp: ''},
        ggbBase64: 'U0FMVk8=',
      },
    },
  };
  const {desk, cache} = await subirCasca({
    sufixo: 'restauro',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'antes'},
    estadoDoBackup: backup,
  });
  await desk.init();
  cache.set(CURSO_A.id, desenhoDoCache);
  const previa = await desk.backupRestorePreview('snap-sintetico');
  const restaurado = await desk.backupRestoreApply(previa.planId);
  assert.equal(restaurado.data.state.ggbBase64, desenhoDoCache,
    'ggbCache.read(target) || saved.ggbBase64 || "" recupera o desenho que só está no cache');
});

/**
 * Monta o DOM fake do quadro e a página fake do applet; o snapshot capturado
 * grava no cache da matéria viva pelo `alvoSnapshot`/`persist` fiéis.
 * @param {string} desenhoInicial base64 restaurado na primeira abertura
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
    /** @type {string[]} */
    restaurados: [],
    /** @param {Record<string, any>} mensagem @param {(resposta: Record<string, any>) => void} entregar */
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
        case 'base64':
          if (this.epoca === undefined) this.epoca = mensagem.argumentos?.epoca;
          entregar(responder({data: this.desenho, epoch: this.epoca}));
          return;
        case 'epoca':
          this.epoca = mensagem.argumentos.epoca;
          entregar(responder(true));
          return;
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

test('boot, snapshot e troca de matéria leem e gravam o cache por matéria', async () => {
  const {desk, cache} = await subirCasca({
    sufixo: 'troca',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'rascunho'},
    cacheInicial: {[CURSO_A.id]: 'REVTQkhP', [CURSO_B.id]: 'RE9JUw=='},
  });
  const inicial = await desk.init();
  assert.equal(inicial.state.ggbBase64, 'REVTQkhP', 'boot preenche ggbBase64 do cache da matéria A');

  /* `save-state` fiel não copia `ggbBase64` do snapshot (`desk-state-host.cjs:42`). */
  await desk.save({draft: 'novo', ggbBase64: 'Tk9WTw=='});
  assert.equal(cache.get(CURSO_A.id), 'REVTQkhP', 'save-state ignora ggbBase64 do snapshot do renderer');

  const quadro = montarQuadroFake('REVTQkhP');
  try {
    await desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await quadro.aguardar(() => quadro.pagina.restaurados.length === 1);
    quadro.pagina.desenho = 'Tk9WTw==';
    assert.deepEqual(await desk.ggbSnapshot(), {saved: true, size: 'Tk9WTw=='.length},
      'captura grava o snapshot e o persist do host grava o cache (course-state-host.cjs:93,129)');
    assert.equal(cache.get(CURSO_A.id), 'Tk9WTw==', 'cache da matéria viva recebe o desenho novo');
  } finally {
    quadro.restaurarGlobais();
  }

  const trocada = await desk.switchCourse(CURSO_B.id);
  assert.equal(trocada.courseId, CURSO_B.id);
  assert.equal(trocada.state.ggbBase64, 'RE9JUw==', 'troca de matéria lê o cache da matéria B');

  const voltada = await desk.switchCourse(CURSO_A.id);
  assert.equal(voltada.state.ggbBase64, 'Tk9WTw==', 'voltar para A lê o desenho gravado no cache');
  assert.equal(cache.get(CURSO_B.id), 'RE9JUw==', 'o cache de B não recebe o desenho de A');
});

test('cache ggb: remember deduplica, clear limpa só a memória e apagar segue a fiel', async () => {
  const {criarCacheGgb} = await import('../casca-real/ggb-cache.mjs');
  const arquivos = new Map();
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  const cache = criarCacheGgb({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_ggb_cache_ler') return arquivos.get(args.id) || '';
      if (comando === 'casca_ggb_cache_gravar') { arquivos.set(args.id, args.valor); return null; }
      if (comando === 'casca_ggb_cache_apagar') { arquivos.delete(args.id); return null; }
      return undefined;
    },
  });
  const gravacoes = () => chamadas.filter(([comando]) => comando === 'casca_ggb_cache_gravar').length;

  await cache.persist('materia-a', 'QUJD');
  assert.equal(arquivos.get('materia-a'), 'QUJD');
  assert.equal(await cache.read('materia-a'), 'QUJD');
  assert.equal(gravacoes(), 1);
  await cache.persist('materia-a', 'QUJD');
  assert.equal(gravacoes(), 1, 'o mesmo valor já gravado na memória não regrava');

  cache.clear();
  assert.equal(await cache.read('materia-a'), 'QUJD', 'clear() não apaga o arquivo em disco');
  await cache.persist('materia-a', 'QUJD');
  assert.equal(gravacoes(), 2, 'clear() esquece o último valor gravado (written.clear())');

  cache.remember('materia-b', 'R0dC');
  await cache.persist('materia-b', 'R0dC');
  assert.equal(arquivos.has('materia-b'), false, 'remember marca como já gravado sem escrever');

  await cache.persist('materia-a', '');
  assert.equal(arquivos.has('materia-a'), false, 'valor vazio apaga o arquivo quando escrito nesta sessão');
  arquivos.set('materia-c', 'T0xE');
  await cache.persist('materia-c', '');
  assert.equal(arquivos.get('materia-c'), 'T0xE', 'valor vazio sem written.has(id) não apaga, como a fiel');
});

test('cache ggb: vazio lembrado na inicialização não apaga a construção; o apagamento pedido apaga', async () => {
  const {criarCacheGgb} = await import('../casca-real/ggb-cache.mjs');
  const fake = new CacheGgbRustFake();
  const cache = criarCacheGgb({invoke: fake.invoke.bind(fake)});
  await cache.persist('materia-a', 'QUJD');

  cache.remember('materia-a', '');
  await cache.persist('materia-a', '');
  assert.equal(fake.arquivos.get('materia-a.b64'), 'QUJD', 'o vazio veio da carga, não da pessoa');

  await cache.persist('materia-a', 'R0dC');
  await cache.persist('materia-a', '');
  assert.equal(fake.arquivos.has('materia-a.b64'), false, 'vazio depois de um desenho gravado nesta sessão apaga');
});

test('init() chamado de novo não apaga a construção guardada', async () => {
  const {desk, cache, comandos} = await subirCasca({
    sufixo: 'segundo-init',
    estadoInicial: {courseId: CURSO_A.id, activeCourseId: CURSO_A.id, draft: 'rascunho'},
    cacheInicial: {[CURSO_A.id]: 'REVTQkhP'},
  });
  await desk.init();
  await desk.save({draft: 'novo'});
  const segundo = desk.init();
  await desk.save({draft: 'durante a carga'});
  assert.equal((await segundo).state.ggbBase64, 'REVTQkhP');
  assert.equal(cache.get(CURSO_A.id), 'REVTQkhP');
  assert.deepEqual(comandos.filter(([c]) => c === 'casca_ggb_cache_apagar'), []);
});

test('cache ggb: aceita ids reais da 1.5.3 como "Cálculo I" e "."/".." no nome', async () => {
  const {criarCacheGgb} = await import('../casca-real/ggb-cache.mjs');
  const fake = new CacheGgbRustFake();
  /** @type {string[]} */
  const logs = [];
  const cache = criarCacheGgb({invoke: fake.invoke.bind(fake), log: (linha) => logs.push(linha)});

  for (const id of ['Cálculo I', 'Calculus I', '.', '..', 'a..b']) {
    await cache.persist(id, 'QUJD');
    assert.equal(await cache.read(id), 'QUJD', `${JSON.stringify(id)} grava e lê como a 1.5.3`);
  }
  assert.deepEqual(logs, [], 'ids aceitos pela 1.5.3 não geram log de recusa');
  assert.equal(fake.arquivos.get('Cálculo I.b64'), 'QUJD', 'o arquivo fica em <casca>/ggb/Cálculo I.b64');
  assert.equal(fake.arquivos.get('...b64'), 'QUJD', 'id ".." vira "...b64", sem escapar da pasta');
});

test('cache ggb: id com "/" falha ao gravar e lê vazio como a 1.5.3', async () => {
  const {criarCacheGgb} = await import('../casca-real/ggb-cache.mjs');
  const fake = new CacheGgbRustFake();
  /** @type {string[]} */
  const logs = [];
  const cache = criarCacheGgb({invoke: fake.invoke.bind(fake), log: (linha) => logs.push(linha)});

  await cache.persist('materia/a', 'QUJD');
  assert.equal(await cache.read('materia/a'), '', 'ler id com / devolve vazio como o readFileSync em ENOENT da 1.5.3');
  assert.ok(logs.some((linha) => linha.startsWith('cache do applet não gravado:') && linha.includes('materia/a.b64')),
    'a gravação falha e loga o caminho, como o writeFileSync da 1.5.3');
  assert.equal(fake.arquivos.has('materia/a.b64'), false, 'nada persistido no subcaminho');
});

test('cache ggb: id inseguro é recusado com o recebido e o esperado, sem tocar no disco', async () => {
  const {criarCacheGgb} = await import('../casca-real/ggb-cache.mjs');
  const fake = new CacheGgbRustFake();
  /** @type {string[]} */
  const logs = [];
  const cache = criarCacheGgb({invoke: fake.invoke.bind(fake), log: (linha) => logs.push(linha)});
  for (const id of ['../fora', 'a/../../fora', 'a\u0000b', '']) {
    await cache.persist(id, 'QUJD');
    assert.equal(await cache.read(id), '', `id inseguro ${JSON.stringify(id)} não lê nada`);
  }
  assert.equal(fake.chamadas.length, 0, 'nenhum comando Rust é chamado com id fora do formato');
  assert.ok(logs.some((linha) => linha.includes('"../fora"') && linha.includes('esperado id')
    && linha.includes('sem NUL') && linha.includes('sem ".." que saia de <casca>/ggb')),
  'o log do id recusado nomeia o recebido e o formato esperado');
  assert.ok(logs.some((linha) => linha.includes('"a\\u0000b"')), 'NUL também é recusado com o recebido');
});

test('cache ggb: falha da gravação loga nomeada e não marca o valor como escrito', async () => {
  const {criarCacheGgb} = await import('../casca-real/ggb-cache.mjs');
  const fake = new CacheGgbRustFake();
  /** @type {string[]} */
  const logs = [];
  const cache = criarCacheGgb({invoke: fake.invoke.bind(fake), log: (linha) => logs.push(linha)});
  fake.falhaGravar = 'disco cheio (fake)';
  await cache.persist('materia-a', 'QUJD');
  assert.ok(logs.some((linha) => linha.includes('cache do applet não gravado: disco cheio (fake)')));
  fake.falhaGravar = null;
  await cache.persist('materia-a', 'QUJD');
  assert.equal(fake.arquivos.get('materia-a.b64'), 'QUJD', 'depois da falha o mesmo valor tenta gravar de novo');
  assert.equal(fake.contarGravacoes(), 2);
});
