// @ts-check
/* A folha do PDF, a tira de abas e os botões da janela (redesenho, correções
   das fatias 4 a 7). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {currentPageAt, pageOffsets, pageLanding, pdfKeyScroll, restoredScrollTop, scrollToRemember, scrollAnchorAt, zoomedScrollTop} from '../casca-real/src/pdf/pdf-scroll.mjs';
import {applyMeasuredSizes} from '../casca-real/src/pdf/pdf-layout.mjs';
import {panelShellNode} from '../casca-real/src/pdf/pdf-page-view.mjs';
import {pontoDasLuzes} from '../casca-real/luzes-shim.mjs';

test('ir para uma página para abaixo da pílula; a primeira volta ao alto da folha', () => {
  const [primeira, segunda] = pageOffsets([800, 800], 8, 46);
  assert.deepEqual([primeira, segunda], [46, 854]);
  assert.equal(pageLanding(primeira, 46), 0);
  assert.equal(segunda - pageLanding(segunda, 46), 46, 'a página começa 46 px abaixo do alto');
});

test('o zoom não estica o espaço do alto', () => {
  const [, antes] = pageOffsets([800, 800], 0, 46);
  const [, depois] = pageOffsets([1600, 1600], 0, 46);
  assert.equal(zoomedScrollTop(antes, 2, 46), depois);
  assert.equal(zoomedScrollTop(20, 2, 46), 20);
});

/* Dois PDFs a 1024 px: página de 286 px numa folha de 696. */
const BAIXAS = pageOffsets(Array(12).fill(286), 4, 46).map((offsetTop) => ({offsetTop, offsetHeight: 286}));

test('parar numa página baixa não conta a seguinte', () => {
  for (const page of [1, 2, 5]) {
    const box = {scrollTop: pageLanding(BAIXAS[page - 1].offsetTop, 46), clientHeight: 696};
    assert.equal(currentPageAt(BAIXAS, page, box, 46), page);
  }
  assert.equal(currentPageAt(BAIXAS, 1, {scrollTop: 1500, clientHeight: 696}, 46), 7, 'rolando, vale o meio da tela');
});

test('reabrir mantém a posição guardada; página pedida sem posição vai ao começo dela', () => {
  const box = {scrollTop: 1500, clientHeight: 696};
  assert.equal(restoredScrollTop(BAIXAS, 7, box, 46), 1500);
  assert.equal(restoredScrollTop(BAIXAS, 1, {...box, scrollTop: 0}, 46), 0);
  assert.equal(restoredScrollTop(BAIXAS, 2, {...box, scrollTop: 0}, 46), BAIXAS[1].offsetTop - 46);
  assert.equal(restoredScrollTop(BAIXAS, 11, {...box, scrollTop: 0}, 46), BAIXAS[10].offsetTop - 46);
});

test('a folha ainda vazia não apaga a posição guardada', () => {
  const folha = (/** @type {unknown} */ documento) => ({scrollLeft: 0, scrollTop: 0, querySelector: () => documento});
  assert.deepEqual({scrollY: 1802, ...scrollToRemember(folha(null))}, {scrollY: 1802});
  assert.deepEqual(scrollToRemember(folha({})), {scrollX: 0, scrollY: 0});
});

test('página medida acima do que se lê não tira a leitura do lugar', (t) => {
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const quadro = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 0;
  t.after(() => { globalThis.requestAnimationFrame = quadro; });
  const pagina = () => ({_viewport: null, setAttribute() {}});
  /* 20 px antes da página 2 ainda se lê a 1: a âncora sem o espaço do alto
     tomaria a 2 e empurraria a leitura. */
  const box = {offsetWidth: 600, scrollTop: 46 + 800 + 8 - 20};
  const host = /** @type {any} */ ({
    q: () => box, pageEls: [pagina(), pagina(), pagina()], _pageH: [800, 800, 800], _pageGap: 8, _pageHead: 46, scrollY: 0,
  });
  assert.equal(scrollAnchorAt(pageOffsets(host._pageH, 8, 46), box.scrollTop).index, 0);
  applyMeasuredSizes(host, [[1, /** @type {any} */ ({width: 600, height: 900})]]);
  assert.equal(box.scrollTop, 834);
  box.scrollTop = pageOffsets(host._pageH, 8, 46)[1] + 5;
  applyMeasuredSizes(host, [[1, /** @type {any} */ ({width: 600, height: 700})]]);
  assert.equal(box.scrollTop, pageOffsets(host._pageH, 8, 46)[1] + 5);
});

test('menu do PDF: uma ação só devolve a página à largura da folha', () => {
  const casca = JSON.stringify(panelShellNode({label: 'A', options: [], path: '', findOpen: false, rotation: 0}));
  assert.equal(casca.split('"Fit"').length - 1, 1);
  assert.doesNotMatch(casca, /100\s*%/);
});

test('na lateral de 62 px os três botões da janela cabem antes do fio', () => {
  const {x, passo} = pontoDasLuzes({largura: 720});
  assert.deepEqual(pontoDasLuzes({largura: 720, icones: true}), {x: 4, y: 27, passo: 20}, 'no meio das abas da janela estreita');
  assert.deepEqual(pontoDasLuzes({largura: 1440, icones: true}), {x: 4, y: 23, passo: 20}, 'no meio das abas, que ali ficam 4 px mais altas');
  assert.ok(passo, 'a distância do sistema (23 px) não cabe');
  assert.ok(x + 2 * passo + 14 <= 60, `terminam em ${x + 2 * passo + 14}`);
  assert.equal(pontoDasLuzes({largura: 1440}).passo, undefined);
  assert.deepEqual(pontoDasLuzes({largura: 1440, minimal: true, livroCheio: true}), {x: 20, y: 23}, 'no meio da barra do livro em tela cheia');
  assert.deepEqual(pontoDasLuzes({largura: 1440, primeiraVez: true}), {x: 20, y: 32}, 'no meio da barra de 64 px da configuração inicial');
  assert.deepEqual(pontoDasLuzes({largura: 720, minimal: true}), {x: 24, y: 36});
});

test('com o foco na folha, o teclado rola a página sem passar das pontas', () => {
  const folha = {scrollTop: 100, clientHeight: 600, scrollHeight: 2000};
  const tecla = (/** @type {string} */ key, shift = false) => pdfKeyScroll(key, shift, folha);
  assert.deepEqual(['ArrowDown', 'ArrowUp', 'PageDown', ' ', 'Home', 'End'].map((key) => tecla(key)), [140, 60, 640, 640, 0, 1400]);
  assert.equal(tecla(' ', true), 0);
  assert.deepEqual(['ArrowLeft', 'ArrowRight', 'a', 'Tab'].map((key) => tecla(key)), [null, null, null, null], 'trocar de página e o resto não mudam');
});
