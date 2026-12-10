import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMeasuredSizes, createPdfMeasurer, fillPdfLayout, firstPaintPages, measuredViewport, pageBoxes, reestimate, viewportForPage} from '../src/pdf/pdf-layout.mjs';

/* Fakes com nome do pdf.js: documentoizinho com páginas de tamanhos
   conhecidos, `getPage` contado, com falha e com porteira por página. */
function fakePage(width, height, rotate = 0) {
  return {
    rotate,
    getViewport({scale, rotation}) {
      const turned = rotation % 180 !== 0;
      return turned ? {width: height * scale, height: width * scale} : {width: width * scale, height: height * scale};
    },
  };
}

class FakePdfDoc {
  /** @param {Array<{width: number, height: number, rotate?: number}>} pages */
  constructor(pages) {
    this.numPages = pages.length;
    this.pages = pages.map((p) => fakePage(p.width, p.height, p.rotate || 0));
    /** @type {number[]} */
    this.calls = [];
    /** @type {Set<number>} */
    this.failOnce = new Set();
    /** @type {Map<number, Promise<void>>} */
    this.gates = new Map();
  }

  /** @param {number} n */
  async getPage(n) {
    this.calls.push(n);
    if (this.failOnce.delete(n)) throw new Error(`falha falsa na página ${n}`);
    const gate = this.gates.get(n);
    if (gate) await gate;
    return this.pages[n - 1];
  }
}

function deferred() {
  /** @type {() => void} */
  let release = () => {};
  const promise = new Promise((resolve) => {
    release = resolve;
  });
  return {promise, release};
}

/** Host mínimo para apply/measured/fill: caixa rolável falsa e els falsos. */
function fakePanelHost(doc, measurer) {
  globalThis.requestAnimationFrame = (/** @type {() => void} */ cb) => {
    cb();
    return 0;
  };
  const box = {scrollTop: 0, offsetWidth: 800};
  const host = {
    doc,
    _renderSeq: 1,
    _layout: measurer,
    pageEls: Array.from({length: doc.numPages}, () => ({attrs: {}, applies: 0, setAttribute(k, v) { this.applies += 1; this.attrs[k] = v; }})),
    _pageH: [],
    _pageGap: 0,
    _layingOut: false,
    scrollY: 0,
    _scrollWitness: null,
    q: () => box,
    updates: 0,
    updateCurrentPage() {
      this.updates += 1;
    },
    box,
  };
  return host;
}

test('firstPaintPages: lote em volta da atual, atual primeiro e sem sair do documento', () => {
  assert.deepEqual(firstPaintPages(1, 100), [1, 2, 3, 4, 5]);
  assert.deepEqual(firstPaintPages(10, 100), [10, 11, 12, 13, 14, 9]);
  assert.deepEqual(firstPaintPages(100, 100), [100, 99]);
  assert.deepEqual(firstPaintPages(3, 3), [3, 2]);
  assert.deepEqual(firstPaintPages(0, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(firstPaintPages(1, 0), []);
});

test('viewportForPage: cabe na largura útil, zoom multiplica e rotação vira a página', () => {
  const page = fakePage(612, 792);
  assert.deepEqual(viewportForPage(page, 612, 0, 1), {width: 612, height: 792});
  assert.deepEqual(viewportForPage(page, 306, 0, 1), {width: 306, height: 396});
  assert.deepEqual(viewportForPage(page, 612, 0, 2), {width: 1224, height: 1584});
  const turned = viewportForPage(page, 612, 90, 1);
  assert.equal(turned.width, 612);
  assert.ok(Math.abs(turned.height - (612 * 612) / 792) < 1e-9);
  const native = viewportForPage(fakePage(612, 792, 90), 612, 270, 1);
  assert.deepEqual(native, {width: 612, height: 792});
});

test('medidor: um getPage só por página em voo e cache depois', async () => {
  const doc = new FakePdfDoc([{width: 612, height: 792}, {width: 612, height: 792}]);
  const measurer = createPdfMeasurer({doc, available: 612, rotation: 0, zoom: 1, isCurrent: () => true});
  const [a, b] = await Promise.all([measurer.measure(2), measurer.measure(2)]);
  assert.deepEqual(a, b);
  assert.deepEqual(doc.calls, [2]);
  await measurer.measure(2);
  assert.deepEqual(doc.calls, [2]);
  assert.deepEqual(measurer.viewportOf(2), {width: 612, height: 792});
  assert.equal(measurer.has(1), false);
});

test('medidor: falha não fica em cache — a nova tentativa mede de novo', async () => {
  const doc = new FakePdfDoc([{width: 612, height: 792}]);
  doc.failOnce.add(1);
  const measurer = createPdfMeasurer({doc, available: 612, rotation: 0, zoom: 1, isCurrent: () => true});
  await assert.rejects(() => measurer.measure(1), /falha falsa/);
  assert.deepEqual(await measurer.measure(1), {width: 612, height: 792});
  assert.deepEqual(doc.calls, [1, 1]);
});

test('medidor: conclusão de render superseded não entra no cache', async () => {
  const doc = new FakePdfDoc([{width: 612, height: 792}]);
  const gate = deferred();
  doc.gates.set(1, gate.promise);
  let current = true;
  const measurer = createPdfMeasurer({doc, available: 612, rotation: 0, zoom: 1, isCurrent: () => current});
  const job = measurer.measure(1);
  current = false;
  gate.release();
  assert.deepEqual(await job, {width: 612, height: 792});
  assert.equal(measurer.viewportOf(1), undefined);
  current = true;
  await measurer.measure(1);
  assert.deepEqual(doc.calls, [1, 1]);
  assert.deepEqual(measurer.viewportOf(1), {width: 612, height: 792});
});

test('pageBoxes: real onde mediu, estimativa no resto', async () => {
  const doc = new FakePdfDoc([{width: 100, height: 200}, {width: 100, height: 300}, {width: 100, height: 400}]);
  const measurer = createPdfMeasurer({doc, available: 100, rotation: 0, zoom: 1, isCurrent: () => true});
  await measurer.measure(2);
  const {boxes, heights} = pageBoxes(measurer, 3, {width: 100, height: 999});
  assert.deepEqual(heights, [999, 300, 999]);
  assert.deepEqual(boxes.map((b) => b.height), ['999px', '300px', '999px']);
  assert.deepEqual(boxes.map((b) => b.n), [1, 2, 3]);
});

test('fillPdfLayout: mede todas em lotes, aplica e conclui', async () => {
  const doc = new FakePdfDoc(Array.from({length: 20}, () => ({width: 612, height: 792})));
  const measurer = createPdfMeasurer({doc, available: 612, rotation: 0, zoom: 1, isCurrent: () => true});
  const host = fakePanelHost(doc, measurer);
  host._pageH = Array.from({length: 20}, () => 792);
  let done = 0;
  await fillPdfLayout(host, measurer, 1, doc, () => assert.fail('não devia falhar'), () => {
    done += 1;
  });
  assert.equal(done, 1);
  assert.equal(measurer.viewportOf(20)?.height, 792);
  assert.equal(host.pageEls.filter((el) => el._viewport).length, 20, 'todas as caixas viraram medida');
});

test('fillPdfLayout: supersede durante o lote interrompe sem aplicar o resto', async () => {
  const doc = new FakePdfDoc(Array.from({length: 24}, () => ({width: 612, height: 792})));
  const gate = deferred();
  doc.gates.set(9, gate.promise);
  const measurer = createPdfMeasurer({doc, available: 612, rotation: 0, zoom: 1, isCurrent: () => true});
  const host = fakePanelHost(doc, measurer);
  host._pageH = Array.from({length: 24}, () => 792);
  let done = 0;
  const job = fillPdfLayout(host, measurer, 1, doc, () => {}, () => {
    done += 1;
  });
  while (!doc.calls.includes(9)) await new Promise((r) => setTimeout(r, 0));
  host._renderSeq = 2; // um render novo (zoom/troca) assume
  gate.release();
  await job;
  assert.equal(done, 0);
  assert.equal(host.pageEls[8]._viewport, undefined, 'página do lote interrompido não é aplicada');
  assert.equal(host.pageEls[0]._viewport?.height, 792, 'lote anterior ficou aplicado');
  assert.equal(measurer.viewportOf(24), undefined);
});

test('fillPdfLayout: página que falha é registrada e o resto continua', async () => {
  const doc = new FakePdfDoc(Array.from({length: 6}, () => ({width: 612, height: 792})));
  doc.failOnce.add(3);
  const measurer = createPdfMeasurer({doc, available: 612, rotation: 0, zoom: 1, isCurrent: () => true});
  const host = fakePanelHost(doc, measurer);
  host._pageH = Array.from({length: 6}, () => 792);
  /** @type {number[]} */
  const failed = [];
  let done = 0;
  await fillPdfLayout(host, measurer, 1, doc, (n) => failed.push(n), () => {
    done += 1;
  });
  assert.deepEqual(failed, [3]);
  assert.equal(done, 1);
  assert.equal(host.pageEls[2]._viewport, undefined, 'a que falhou fica estimada');
  assert.equal(host.pageEls[5]._viewport?.height, 792);
});

test('applyMeasuredSizes: correção acima do topo desloca a rolagem junto; abaixo, não', () => {
  const doc = new FakePdfDoc([{width: 100, height: 100}, {width: 100, height: 100}, {width: 100, height: 100}]);
  const measurer = createPdfMeasurer({doc, available: 100, rotation: 0, zoom: 1, isCurrent: () => true});
  const host = fakePanelHost(doc, measurer);
  host._pageH = [100, 100, 100];
  host.box.scrollTop = 150;
  applyMeasuredSizes(host, [[1, {width: 100, height: 300}]]);
  assert.equal(host.box.scrollTop, 350, 'página 1 cresceu 200 acima do topo: o topo acompanha');
  assert.equal(host._scrollWitness, 350, 'a escrita é marcada como programática para o handler de scroll');
  assert.equal(host.scrollY, 350);
  assert.equal(host.pageEls[0].attrs.style, 'width:100px;height:300px');
  assert.deepEqual(host.pageEls[0]._viewport, {width: 100, height: 300});
  applyMeasuredSizes(host, [[3, {width: 100, height: 500}]]);
  assert.equal(host.box.scrollTop, 350, 'correção abaixo do topo não move a leitura');
  assert.equal(host._layingOut, false);
  assert.ok(host.updates >= 2);
});

test('applyMeasuredSizes: painel escondido aplica o tamanho sem tocar a rolagem salva', () => {
  const doc = new FakePdfDoc([{width: 100, height: 100}]);
  const measurer = createPdfMeasurer({doc, available: 100, rotation: 0, zoom: 1, isCurrent: () => true});
  const host = fakePanelHost(doc, measurer);
  host._pageH = [100];
  host.box.scrollTop = 777;
  host.scrollY = 777;
  host.box.offsetWidth = 0;
  const updates = host.updates;
  applyMeasuredSizes(host, [[1, {width: 100, height: 300}]]);
  assert.equal(host.pageEls[0].attrs.style, 'width:100px;height:300px', 'o tamanho é aplicado');
  assert.equal(host.box.scrollTop, 777, 'a rolagem salva fica intacta');
  assert.equal(host.scrollY, 777);
  assert.equal(host.updates, updates, 'a página corrente não é recalculada escondido');
});

test('measuredViewport: mede e aplica sob demanda; superseded devolve null sem aplicar', async () => {
  const doc = new FakePdfDoc([{width: 100, height: 200}, {width: 100, height: 300}]);
  const measurer = createPdfMeasurer({doc, available: 100, rotation: 0, zoom: 1, isCurrent: () => true});
  const host = fakePanelHost(doc, measurer);
  host._pageH = [200, 200];
  const viewport = await measuredViewport(host, 2);
  assert.deepEqual(viewport, {width: 100, height: 300});
  assert.equal(host.pageEls[1].attrs.style, 'width:100px;height:300px');
  assert.deepEqual(doc.calls, [2]);
  assert.deepEqual(await measuredViewport(host, 2), {width: 100, height: 300});
  assert.deepEqual(doc.calls, [2], 'já medida: sem novo getPage');

  const other = createPdfMeasurer({doc, available: 100, rotation: 0, zoom: 1, isCurrent: () => true});
  const gate = deferred();
  doc.gates.set(1, gate.promise);
  const job = measuredViewport(host, 1);
  host._layout = other; // outro render assume no meio do await
  gate.release();
  assert.equal(await job, null);
  assert.equal(host.pageEls[0]._viewport, undefined);
});

test('measuredViewport: sem layout ou com layout de outro documento devolve null', async () => {
  const doc = new FakePdfDoc([{width: 100, height: 200}]);
  const measurer = createPdfMeasurer({doc, available: 100, rotation: 0, zoom: 1, isCurrent: () => true});
  const host = fakePanelHost(doc, measurer);
  host.doc = null;
  assert.equal(await measuredViewport(host, 1), null);
  host.doc = new FakePdfDoc([{width: 100, height: 200}]);
  assert.equal(await measuredViewport(host, 1), null);
  assert.deepEqual(doc.calls, [], 'nunca chamou getPage');
});

test('reestimate: alturas anteriores escaladas pela página atual, com o viewport atual na página atual', () => {
  const estimates = reestimate([100, 200, 400], [{width: 50, height: 100}, undefined, {width: 100, height: 400}], 2, {width: 80, height: 160}, 4);
  assert.deepEqual(estimates, [
    {width: 40, height: 80},
    {width: 80, height: 160},
    {width: 80, height: 320},
    {width: 80, height: 160},
  ]);
});

test('reestimate: com viewport anterior da página atual, larguras escalam pela largura', () => {
  const estimates = reestimate([100, 200], [{width: 50, height: 100}, {width: 60, height: 200}], 2, {width: 120, height: 400}, 2);
  assert.deepEqual(estimates, [{width: 100, height: 200}, {width: 120, height: 400}]);
});

test('pageBoxes: estimativa por página onde há, estimativa única no resto', async () => {
  const doc = new FakePdfDoc([{width: 100, height: 200}, {width: 100, height: 300}, {width: 100, height: 400}]);
  const measurer = createPdfMeasurer({doc, available: 100, rotation: 0, zoom: 1, isCurrent: () => true});
  await measurer.measure(2);
  const estimates = reestimate([100, 300, 300], [{width: 10, height: 100}, undefined, {width: 10, height: 300}], 2, {width: 100, height: 300}, 3);
  const {boxes, heights} = pageBoxes(measurer, 3, {width: 999, height: 999}, estimates);
  assert.deepEqual(heights, [100, 300, 300]);
  assert.deepEqual(boxes.map((b) => b.width), ['10px', '100px', '10px']);
});

test('measuredViewport: medida em cache ainda não aplicada é aplicada na hora', async () => {
  const doc = new FakePdfDoc([{width: 100, height: 200}, {width: 100, height: 300}]);
  const measurer = createPdfMeasurer({doc, available: 100, rotation: 0, zoom: 1, isCurrent: () => true});
  const host = fakePanelHost(doc, measurer);
  host._pageH = [200, 200];
  await measurer.measure(2);
  assert.equal(host.pageEls[1].attrs.style, undefined, 'medir pelo medidor não aplica na caixa');
  const viewport = await measuredViewport(host, 2);
  assert.deepEqual(viewport, {width: 100, height: 300});
  assert.equal(host.pageEls[1].attrs.style, 'width:100px;height:300px', 'a caixa estimada vira a medida');
});

test('applyMeasuredSizes: aplicar o mesmo viewport duas vezes é no-op na segunda', () => {
  const doc = new FakePdfDoc([{width: 100, height: 100}]);
  const measurer = createPdfMeasurer({doc, available: 100, rotation: 0, zoom: 1, isCurrent: () => true});
  const host = fakePanelHost(doc, measurer);
  host._pageH = [100];
  const viewport = {width: 100, height: 300};
  applyMeasuredSizes(host, [[1, viewport]]);
  applyMeasuredSizes(host, [[1, viewport]]);
  assert.equal(host.pageEls[0].applies, 1);
});
