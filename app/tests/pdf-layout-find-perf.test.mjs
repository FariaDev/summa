// @ts-check
/* Etapa A5: cache intrínseco de dimensões por documento (evita 1000 chamadas
   getPage no zoom/giro/resize), lotes paralelos em fillPdfLayout e busca
   em lotes no Ctrl+F. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

import {createPdfMeasurer, fillPdfLayout} from '../casca-real/src/pdf/pdf-layout.mjs';
import {usarGradeDoChromium, alturaNaGradeDoChromium} from '../casca-real/pdf-altura-grade.mjs';
import {gerarPdfSintetico} from '../scripts/gerar-pdf-sintetico.mjs';

test('createPdfMeasurer reutiliza geometria intrínseca no zoom/giro sem repetir doc.getPage e respeita grade WebKit 2x', async () => {
  const pdfjs = await import(pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
  const loading = pdfjs.getDocument({data: new Uint8Array(gerarPdfSintetico()), verbosity: 0});
  try {
    const doc = await loading.promise;
    let getPageCalls = 0;
    const origGetPage = doc.getPage.bind(doc);
    doc.getPage = async (n) => { getPageCalls++; return origGetPage(n); };
    usarGradeDoChromium(doc, () => true);

    const m1 = createPdfMeasurer({doc, available: 452, rotation: 0, zoom: 1, isCurrent: () => true});
    const vp1 = await m1.measure(1);
    const vp2 = await m1.measure(2);
    const vp3 = await m1.measure(3);
    assert.equal(getPageCalls, 3, 'primeira passagem mede cada página uma vez');

    // Novo zoom e rotação no mesmo documento: 0 chamadas novas a doc.getPage!
    const m2 = createPdfMeasurer({doc, available: 452, rotation: 90, zoom: 1.4, isCurrent: () => true});
    const z1 = await m2.measure(1);
    const z2 = await m2.measure(2);
    const z3 = await m2.measure(3);
    assert.equal(getPageCalls, 3, 're-medição em novo zoom/rotação não chama doc.getPage novamente');

    // Confere que o viewport clonado mantém dimensões exatas (incluindo ajuste WebKit 2x)
    const p1 = await origGetPage(1);
    const rawTurned = p1.getViewport({scale: 1, rotation: 90});
    const expectedScale = (452 / rawTurned.width) * 1.4;
    const rawFinal = p1.getViewport({scale: expectedScale, rotation: 90});
    assert.equal(z1.width, rawFinal.width);
    assert.equal(z1.height, alturaNaGradeDoChromium(rawFinal.height, 1));
    assert.ok(Array.isArray(z1.transform) && z1.transform.length === 6, 'viewport clonado preserva matriz transform');
    assert.ok(vp1.width > 0 && vp2.width > 0 && vp3.width > 0 && z2.width > 0 && z3.width > 0);
  } finally {
    await loading.destroy();
  }
});

test('fillPdfLayout mede o lote em paralelo no primeiro carregamento e síncrono no re-layout', async () => {
  const prevRaf = globalThis.requestAnimationFrame;
  /** @type {any} */ (globalThis).requestAnimationFrame = (fn) => { fn(); return 1; };
  try {
  let active = 0;
  let maxActive = 0;
  let getPageCalls = 0;
  const makeVp = (w, h, scale = 1, rotation = 0) => {
    const swap = rotation === 90 || rotation === 270;
    const width = (swap ? h : w) * scale;
    const height = (swap ? w : h) * scale;
    return {
      width, height, scale, rotation,
      clone({scale: s = scale, rotation: r = rotation} = {}) { return makeVp(w, h, s, r); },
    };
  };
  const doc = {
    numPages: 32,
    getPage: async () => {
      getPageCalls++;
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 4));
      active--;
      return {rotate: 0, getViewport: ({scale, rotation = 0}) => makeVp(600, 800, scale, rotation)};
    },
  };
  const makeHost = () => ({
    doc, _renderSeq: 1, _layout: null, _layingOut: false, scrollY: 0, _scrollWitness: null,
    _pageH: Array(32).fill(800), _pageGap: 8, _pageHead: 0,
    pageEls: Array.from({length: 32}, () => ({getAttribute: () => 'width:600px;height:800px', setAttribute() {}})),
    q: () => ({scrollTop: 0, offsetWidth: 600}),
    updateCurrentPage() {},
  });

  const host1 = makeHost();
  const m1 = createPdfMeasurer({doc, available: 600, rotation: 0, zoom: 1, isCurrent: () => true});
  let done1 = false;
  await fillPdfLayout(host1, m1, 1, doc, () => {}, () => { done1 = true; });
  assert.equal(done1, true);
  assert.ok(maxActive >= 8, `esperado paralelismo no lote (>=8), observado ${maxActive}`);
  assert.equal(getPageCalls, 32);

  // Segundo layout (ex.: zoom 1.5x): zero chamadas novas a doc.getPage!
  const host2 = makeHost();
  const m2 = createPdfMeasurer({doc, available: 600, rotation: 0, zoom: 1.5, isCurrent: () => true});
  let done2 = false;
  await fillPdfLayout(host2, m2, 1, doc, () => {}, () => { done2 = true; });
  assert.equal(done2, true);
  assert.equal(getPageCalls, 32, 're-layout após zoom não repete doc.getPage');
  assert.equal(host2.pageEls[31]._viewport.height, 1200);
  } finally {
    globalThis.requestAnimationFrame = prevRaf;
  }
});
