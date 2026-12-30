// @ts-check
/* Etapa A4: priorização da página visível antes do pré-desenho fora da vista,
   leitura em lote sem layout thrash, textLayer adiado fora da tela e
   refreshFind sem redesenhar os canvases. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {ligarNodeModulesDaCasca} from './apoio-node-modules.mjs';
import {orderBandPages, snapshotInkedGeometry} from '../casca-real/src/pdf/pdf-render-queue.mjs';

test('orderBandPages põe páginas visíveis antes das de pré-desenho, ordenadas do centro para fora', () => {
  const els = Array.from({length: 10}, (_, i) => ({offsetTop: i * 800, offsetHeight: 800}));
  // Viewport na página 5 (scrollTop = 3200..4000), banda [3..7]
  const res = orderBandPages(els, 3, 7, 3200, 4000);
  assert.deepEqual(res.visible, [4], 'página 5 (índice 4) é a única visível');
  assert.deepEqual(res.buffer, [3, 5, 6, 7], 'buffer sai da mais próxima para a mais distante');

  // Viewport entre pág 5 e 6, mais perto da 6
  const meio = orderBandPages(els, 3, 7, 3700, 4500);
  assert.deepEqual(meio.visible, [5, 4], 'página mais perto do centro vem primeiro');
  assert.deepEqual(meio.buffer, [6, 3, 7]);
});

test('snapshotInkedGeometry coleta posições e descarta índices sem canvas/rendering numa passada só', () => {
  let reads = 0;
  const makeEl = (top, w, h, rendering = false) => ({
    get offsetTop() { reads++; return top; },
    offsetHeight: 800,
    dataset: rendering ? {rendering: '1'} : {},
    querySelector: () => (w ? {width: w, height: h} : null),
  });
  const els = [makeEl(0, 600, 800), makeEl(800, 0, 0, false), makeEl(1600, 600, 800)];
  const snap = snapshotInkedGeometry(new Set([0, 1, 2]), els, {
    bandTop: 0, bandBottom: 800, keepTop: 0, keepBottom: 1600, center: 400,
  });
  assert.deepEqual(snap.stale, [1]);
  assert.equal(snap.retained.length, 2);
  assert.equal(reads, 2, 'lê offsetTop exatamente uma vez por página retida');
  assert.equal(snap.retained[0].inBand, true);
  assert.equal(snap.retained[1].inBand, false);
});

test('PdfPanel desenha a página visível antes do buffer, adia textLayer fora da vista e não redesenha canvas no refreshFind', async () => {
  const tudo = () => new Proxy(function () {}, {
    get: (_, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : tudo()),
    apply: () => tudo(), construct: () => tudo(),
  });
  const g = /** @type {any} */ (globalThis);
  const prev = {window: g.window, document: g.document, requestAnimationFrame: g.requestAnimationFrame, cancelAnimationFrame: g.cancelAnimationFrame};
  const novoCanvas = () => ({width: 0, height: 0, style: {}, className: '', getContext: () => tudo(), setAttribute() {}, remove() {}});
  let loaded = false;
  Object.assign(g, {
    location: tudo(), localStorage: tudo(), HTMLElement: tudo(), NodeFilter: {},
    MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} }, IntersectionObserver: class { observe() {} },
    addEventListener: () => {}, getComputedStyle: () => tudo(), matchMedia: () => tudo(),
    requestAnimationFrame: (fn) => { fn(); return 1; }, cancelAnimationFrame: () => {},
    document: new Proxy({}, {get: (_, k) => (k === 'createElement' && loaded ? novoCanvas : k === 'createTreeWalker' ? () => ({nextNode: () => null}) : tudo())}),
    window: new Proxy({}, {get: (_, k) => (k === 'devicePixelRatio' ? 1 : k === 'desk' ? new Proxy({}, {get: () => () => new Promise(() => {})}) : tudo())}),
  });
  try {
    ligarNodeModulesDaCasca();
    const {PdfPanel} = await import('../casca-real/src/pdf/pdf.mjs');
    loaded = true;

    /** @type {number[]} */
    const renderOrder = [];
    /** @type {number[]} */
    const textCalls = [];
    /** @type {Map<number, () => void>} */
    const gates = new Map();
    const doc = {
      numPages: 6,
      getPage: async (n) => ({
        rotate: 0,
        getViewport: ({scale}) => ({width: 600 * scale, height: 800 * scale, scale}),
        getTextContent: async () => { textCalls.push(n); return {items: [{str: `pagina ${n}`}]}; },
        render: () => {
          renderOrder.push(n);
          const promise = new Promise((ok) => { gates.set(n, ok); });
          return {promise, cancel() { gates.get(n)?.(); }};
        },
        cleanup() {},
      }),
    };
    const box = {scrollTop: 1600, clientHeight: 800}; // página 3 visível; banda [2, 3, 4, 5]
    const pageEls = Array.from({length: 6}, (_, i) => {
      /** @type {any} */
      const el = {
        offsetTop: i * 800, offsetHeight: 800, isConnected: true, dataset: {}, canvas: null,
        _viewport: {width: 600, height: 800, scale: 1}, children: [],
        querySelector: (s) => (s.includes('canvas') ? el.canvas : null),
        querySelectorAll: () => [],
        append() {},
        prepend(c) { el.canvas = c; c.remove = () => { el.canvas = null; }; },
        classList: {add() {}, remove() {}, toggle() {}, contains: () => false},
      };
      return el;
    });
    /** @type {any} */
    const panel = Object.create(PdfPanel.prototype);
    Object.assign(panel, {
      doc, version: 1, zoom: 1, rotation: 0, renderTasks: new Map(), drawnPages: new Map(),
      inked: new Set(), pageEls, el: {isConnected: true, querySelectorAll: () => []},
      q: () => box, findTerm: '', findPages: [], findOcc: null,
    });

    panel.renderVisible();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(renderOrder, [3], 'antes de pág 3 terminar, nenhuma página fora da vista inicia');

    // Libera o raster da página 3 -> buffer [2, 4, 5] só começa agora!
    gates.get(3)?.();
    for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
    assert.equal(renderOrder[0], 3, 'página visível pintou primeiro');
    assert.ok(renderOrder.includes(2) && renderOrder.includes(4), 'buffer entra logo depois do canvas visível');

    // Libera buffer
    for (const [n, ok] of gates) if (n !== 3) ok();
    for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
    assert.ok(!textCalls.includes(2) && !textCalls.includes(4), 'páginas fora da vista não montaram textLayer');

    // refreshFind NÃO apaga dataset.rendered nem redesenha canvases!
    const rendersBeforeFind = renderOrder.length;
    panel.findTerm = 'pagina';
    panel.refreshFind();
    for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
    assert.equal(renderOrder.length, rendersBeforeFind, 'refreshFind não re-rasteriza nenhum canvas');
  } finally {
    Object.assign(g, prev);
  }
});
