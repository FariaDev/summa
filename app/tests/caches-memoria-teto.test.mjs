// @ts-check
/* Provas dos tetos de memória e liberação ociosa em caches antes sem limite:
   1) `history-media.mjs`: `loaded` aplica teto LRU por entradas e por bytes
      (não retém dezenas/centenas de MB de data URLs em duplicidade no heap);
   2) `lateral-solta-shim.mjs`: `criarArbitroDeFerramentas` poda `vistos`
      decididos em vez de crescer infinitamente;
   3) `apoio-shim.mjs`: `criarCachesDeSessaoTutor` aplica teto LRU por sessão
      e poda gerações antigas do servidor quando `geracaoServe` avança;
   4) `pdf.mjs`: `releaseUnusedPdfCache` e `bindPdfCacheIdleRelease` destroem
      documentos PDF em cache sem painel ativo após 60 s escondido (ou ao
      fechar o leitor), preservando os PDFs abertos. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ligarNodeModulesDaCasca} from './apoio-node-modules.mjs';
import {criarArbitroDeFerramentas} from '../casca-real/lateral-solta-shim.mjs';
import {criarCachesDeSessaoTutor, TETO_CACHE_SESSOES_TUTOR} from '../casca-real/apoio-shim.mjs';

ligarNodeModulesDaCasca();

function criarElementoBase(tag = 'DIV') {
  return {
    tagName: tag.toUpperCase(),
    isConnected: true,
    className: '',
    loading: '',
    decoding: '',
    src: '',
    alt: '',
    textContent: '',
    innerHTML: '',
    children: [],
    dataset: {},
    style: {setProperty() {}, getPropertyValue: () => ''},
    classList: {add() {}, remove() {}, toggle() {}, contains: () => false},
    setAttribute() {},
    getAttribute: () => null,
    hasAttribute: () => false,
    removeAttribute() {},
    addEventListener() {},
    removeEventListener() {},
    append() {},
    appendChild() {},
    replaceChildren() {},
    replaceWith() {},
    remove() {},
    focus() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    getBoundingClientRect: () => ({width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600}),
  };
}

/** Instala stubs mínimos de DOM/window necessários para importar módulos do renderer em Node. */
function instalarDomMinimo() {
  const globais = [
    'window', 'document', 'location', 'navigator', 'localStorage',
    'Element', 'HTMLElement', 'Node', 'NodeFilter', 'ResizeObserver', 'MutationObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'CustomEvent',
  ];
  const salvos = Object.fromEntries(globais.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const elDoc = criarElementoBase('HTML');
  const body = criarElementoBase('BODY');
  const head = criarElementoBase('HEAD');
  /** @type {Record<string, any>} */
  const nos = {};
  const pegar = (/** @type {string} */ sel) => (nos[sel] ??= criarElementoBase(sel));
  const doc = {
    visibilityState: 'visible',
    hidden: false,
    readyState: 'complete',
    baseURI: 'http://localhost/',
    activeElement: null,
    documentElement: elDoc,
    body,
    head,
    addEventListener() {},
    removeEventListener() {},
    querySelector: (/** @type {string} */ sel) => pegar(sel),
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: (/** @type {string} */ tag) => criarElementoBase(tag),
    createTextNode: (/** @type {string} */ t) => ({nodeType: 3, textContent: t}),
    createDocumentFragment: () => criarElementoBase('#fragment'),
    createTreeWalker: () => ({nextNode: () => null}),
  };
  const win = /** @type {any} */ ({
    document: doc,
    location: {href: 'http://localhost/', search: ''},
    navigator: {platform: 'MacIntel', userAgent: 'Node'},
    devicePixelRatio: 1,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    matchMedia: () => ({matches: false, addEventListener() {}, removeEventListener() {}}),
    desk: new Proxy({}, {get: () => async () => ({ok: true})}),
  });
  class FakeEl {}
  class FakeObserver { observe() {} unobserve() {} disconnect() {} }
  Object.assign(globalThis, {
    window: win,
    document: doc,
    location: win.location,
    localStorage: {getItem: () => null, setItem() {}, removeItem() {}},
    Element: FakeEl,
    HTMLElement: FakeEl,
    Node: {ELEMENT_NODE: 1, TEXT_NODE: 3},
    NodeFilter: {SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3},
    ResizeObserver: FakeObserver,
    MutationObserver: FakeObserver,
    requestAnimationFrame: (/** @type {() => void} */ fn) => setTimeout(fn, 0),
    cancelAnimationFrame: (/** @type {any} */ id) => clearTimeout(id),
    getComputedStyle: () => ({getPropertyValue: () => ''}),
    CustomEvent: class extends Event { constructor(t, o) { super(t); this.detail = o?.detail; } },
  });
  return () => {
    for (const k of globais) {
      if (salvos[k]) Object.defineProperty(globalThis, k, salvos[k]);
      else delete /** @type {any} */ (globalThis)[k];
    }
  };
}

function criarElementoMidia(/** @type {string} */ id) {
  const el = criarElementoBase('SPAN');
  el.dataset = {historyMediaId: id, historyMediaState: 'pending'};
  el.getAttribute = () => 'img';
  return el;
}

test('history-media: cache loaded aplica teto LRU de entradas e bytes sem crescer sem limite', async () => {
  const restaurar = instalarDomMinimo();
  try {
    const {
      createHistoryMediaLoader,
      HISTORY_MEDIA_MAX_ENTRIES,
      HISTORY_MEDIA_MAX_BYTES,
    } = await import('../casca-real/src/history/history-media.mjs');
    assert.equal(HISTORY_MEDIA_MAX_ENTRIES, 32);
    assert.equal(HISTORY_MEDIA_MAX_BYTES, 24 * 1024 * 1024);

    const img50k = `data:image/png;base64,${'A'.repeat(25_000)}`; // ~50 KB UTF-16
    /** @type {string[]} */
    const lidos = [];
    const loader = createHistoryMediaLoader({
      maxLoadedEntries: 3,
      maxLoadedBytes: 120_000, // cabe no máximo 2 imagens de ~50 KB
      observeClass: undefined,
      wrap: (img) => img,
      translate: (k) => k,
      createElement: (tag) => criarElementoBase(tag),
      read: async (id) => {
        lidos.push(id);
        return {kind: 'image', dataUrl: img50k};
      },
    });

    const ids = Array.from({length: 6}, (_, i) => `hm-${String(i + 1).padStart(32, '0')}`);
    const root = {
      querySelectorAll: (/** @type {string} */ sel) => (
        sel === '[data-history-media-id]' ? ids.map(criarElementoMidia) : []
      ),
    };

    loader.arm(/** @type {any} */ (root), 1);
    await new Promise((r) => setTimeout(r, 25));

    const st = loader.stats();
    assert.equal(lidos.length, 6, 'todas as 6 imagens foram pintadas');
    assert.ok(st.loaded <= 2, `esperado <= 2 imagens retidas no cache (teto de bytes), recebido ${st.loaded}`);
    assert.ok(st.loadedBytes <= 120_000, `esperado <= 120000 bytes retidos, recebido ${st.loadedBytes}`);

    /* Item isolado acima do teto pinta sem ficar retido no cache. */
    const loaderGigante = createHistoryMediaLoader({
      maxLoadedEntries: 4,
      maxLoadedBytes: 1000,
      observeClass: undefined,
      wrap: (img) => img,
      translate: (k) => k,
      createElement: (tag) => criarElementoBase(tag),
      read: async () => ({kind: 'image', dataUrl: img50k}),
    });
    loaderGigante.arm(/** @type {any} */ ({
      querySelectorAll: (/** @type {string} */ sel) => (sel === '[data-history-media-id]' ? [criarElementoMidia(ids[0])] : []),
    }), 1);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(loaderGigante.stats().loaded, 0, 'item maior que o teto de bytes não fica retido no cache');
    assert.equal(loaderGigante.stats().loadedBytes, 0);
  } finally {
    restaurar();
  }
});

test('lateral-solta: arbitroDeFerramentas poda pedidos decididos e mantém tamanho sob teto', () => {
  let executados = 0;
  const arbitro = criarArbitroDeFerramentas({
    executar: () => { executados += 1; },
    lateralSolta: () => true,
    daPrincipal: () => true,
    maxVistos: 10,
  });
  for (let i = 0; i < 100; i += 1) {
    arbitro.receber({id: `mesa-${i}-card`, kind: 'card', cardKind: 'quiz'});
  }
  assert.equal(executados, 100);
  assert.ok(arbitro.tamanhoVistos() <= 10, `esperado <= 10 entradas em vistos, recebido ${arbitro.tamanhoVistos()}`);
});

test('apoio-shim: caches de sessão aplicam teto LRU e podam chaves de gerações antigas do servidor', () => {
  assert.equal(TETO_CACHE_SESSOES_TUTOR, 64);
  let geracao = 1;
  const caches = criarCachesDeSessaoTutor(() => geracao, 4);

  /* Teto LRU em Map e Set: 10 sessões nunca retêm mais que 4. */
  for (let i = 0; i < 10; i += 1) {
    caches.guardarComTeto(caches.promptPorSessao, caches.chaveDaGeracao(`ses_${i}`), `prompt-${i}`);
    caches.adicionarComTeto(caches.mcpRegistradoPorPasta, caches.chaveDaGeracao(`/pasta/${i}`));
    caches.guardarComTeto(caches.contextosEnviados, `ses_${i}`, `ctx-${i}`);
  }
  assert.equal(caches.promptPorSessao.size, 4);
  assert.equal(caches.mcpRegistradoPorPasta.size, 4);
  assert.equal(caches.contextosEnviados.size, 4);
  assert.equal(caches.promptPorSessao.has('1\0ses_0'), false, 'mais antiga expulsa');
  assert.equal(caches.promptPorSessao.has('1\0ses_9'), true, 'mais recente mantida');

  /* Avançar a geração do servidor (ex.: religar após hibernação) poda todas as chaves da geração 1. */
  geracao = 2;
  const chaveNova = caches.chaveDaGeracao('ses_nova');
  assert.equal(chaveNova, '2\0ses_nova');
  assert.equal(caches.promptPorSessao.size, 0, 'prompts da geração 1 foram podados');
  assert.equal(caches.mcpRegistradoPorPasta.size, 0, 'pastas MCP da geração 1 foram podadas');
});

test('pdf.mjs: libera PDFs em cache sem painel aberto após 60 s escondido e preserva os montados', async () => {
  const restaurar = instalarDomMinimo();
  try {
    const {
      PDF_CACHE_IDLE_MS,
      releaseUnusedPdfCache,
      bindPdfCacheIdleRelease,
    } = await import('../casca-real/src/pdf/pdf.mjs');
    assert.equal(PDF_CACHE_IDLE_MS, 60_000);

    const destruidos = [];
    const docAtivo = {numPages: 10};
    const docOcioso1 = {numPages: 20};
    const docOcioso2 = {numPages: 30};
    const cache = new Map([
      ['/ativo.pdf', {doc: docAtivo, loading: {destroy() { destruidos.push('/ativo.pdf'); }}}],
      ['/ocioso-1.pdf', {doc: docOcioso1, loading: {destroy() { destruidos.push('/ocioso-1.pdf'); }}}],
      ['/ocioso-2.pdf', {doc: docOcioso2, loading: {destroy() { destruidos.push('/ocioso-2.pdf'); }}}],
    ]);
    const panels = [{doc: docAtivo}];

    /* Cenário 1: esconde e volta visível ANTES do prazo -> cancela, nada destruído. */
    /** @type {Array<() => void>} */
    const ouvintes = [];
    const fakeDoc = {
      hidden: false,
      addEventListener(/** @type {string} */ ev, /** @type {() => void} */ fn) { if (ev === 'visibilitychange') ouvintes.push(fn); },
      removeEventListener() {},
    };
    const desligar = bindPdfCacheIdleRelease(
      /** @type {any} */ (fakeDoc),
      () => releaseUnusedPdfCache(/** @type {any} */ (cache), /** @type {any} */ (panels)),
      30,
      /** @type {any} */ (cache),
    );
    try {
      fakeDoc.hidden = true;
      for (const fn of ouvintes) fn();
      await new Promise((r) => setTimeout(r, 10));
      fakeDoc.hidden = false;
      for (const fn of ouvintes) fn();
      await new Promise((r) => setTimeout(r, 40));
      assert.deepEqual(destruidos, [], 'voltar visível antes do prazo cancela a liberação');
      assert.equal(cache.size, 3);

      /* Cenário 2: esconde e permanece oculto além do prazo -> libera só os sem painel ativo. */
      fakeDoc.hidden = true;
      for (const fn of ouvintes) fn();
      await new Promise((r) => setTimeout(r, 50));
      assert.deepEqual(destruidos, ['/ocioso-1.pdf', '/ocioso-2.pdf']);
      assert.equal(cache.size, 1, 'PDF ainda aberto em painel permanece no cache');
      assert.equal(cache.has('/ativo.pdf'), true);
    } finally {
      desligar();
    }
  } finally {
    restaurar();
  }
});
