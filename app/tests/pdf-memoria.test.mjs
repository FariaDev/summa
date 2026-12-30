// @ts-check
/* PDF grande não acumula memória: página que sai do leitor solta o que o pdf.js
   guardou dela, prévia que sai do cache solta o desenho, e o tutor lê várias
   páginas com o arquivo aberto uma vez só. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {ligarNodeModulesDaCasca} from './apoio-node-modules.mjs';
import {bindCitePeek, renderPeekPage} from '../casca-real/src/pdf/cite-peek.mjs';
import {criarLeitorPaginasPdf, renderizarPaginaPdf} from '../casca-real/pdfpagina-shim.mjs';

/** Qualquer coisa que o módulo do leitor peça à janela só para carregar. @returns {any} */
const tudo = () => new Proxy(function () {}, {
  get: (_, chave) => (chave === 'then' ? undefined : chave === Symbol.toPrimitive ? () => '' : tudo()),
  apply: () => tudo(), construct: () => tudo(),
});
const novoCanvas = () => ({width: 0, height: 0, style: {}, className: '', getContext: () => tudo(), toDataURL: () => 'data:image/png;base64,ZmFrZQ==', setAttribute() {}, remove() {}});
let carregado = false;
const g = /** @type {any} */ (globalThis);
Object.assign(g, {
  window: tudo(), location: tudo(), localStorage: tudo(), HTMLElement: tudo(), NodeFilter: {},
  MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} }, IntersectionObserver: class { observe() {} },
  addEventListener: () => {}, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {}, getComputedStyle: () => tudo(), matchMedia: () => tudo(),
  document: new Proxy({}, {get: (_, chave) => (chave === 'createElement' && carregado ? novoCanvas : chave === 'createTreeWalker' ? () => ({nextNode: () => null}) : tudo())}),
});
/** A ponte com o app: nenhuma chamada responde. */
const mesa = new Proxy({}, {get: () => () => new Promise(() => {})});
g.window = new Proxy({}, {get: (_, chave) => (chave === 'devicePixelRatio' ? 1 : chave === 'desk' ? mesa : tudo())});
ligarNodeModulesDaCasca();
const {PdfPanel} = await import('../casca-real/src/pdf/pdf.mjs');
carregado = true;

/**
 * Documento do pdf.js que conta. Como o de verdade, `cleanup` no meio de um
 * desenho não solta nada na hora: espera o desenho acabar.
 */
function documento(/** @type {number} */ numPages) {
  const conta = {/** @type {number[]} */ desenhos: [], /** @type {number[]} */ soltas: [], vivas: new Set()};
  /** @type {Map<number, any>} */
  const paginas = new Map();
  const pagina = (/** @type {number} */ n) => {
    let desenhando = 0, pendente = false;
    const soltar = () => { pendente = false; conta.soltas.push(n); conta.vivas.delete(n); return true; };
    return {
      rotate: 0, view: [0, 0, 600, 800], commonObjs: new Map(),
      getViewport: (/** @type {any} */ {scale}) => ({width: 600 * scale, height: 800 * scale, scale}),
      getTextContent: async () => ({items: [{str: `texto ${n}`}]}),
      getOperatorList: async () => { conta.vivas.add(n); return {fnArray: [], argsArray: []}; },
      render: () => {
        conta.desenhos.push(n); conta.vivas.add(n); desenhando++; pendente = false;
        /** @type {(erro: Error) => void} */
        let cancelar = () => {};
        const promise = new Promise((ok, falha) => { cancelar = falha; setImmediate(ok); })
          .finally(() => { desenhando--; if (pendente && !desenhando) soltar(); });
        return {promise, cancel: () => cancelar(Object.assign(Error('cancelado'), {name: 'RenderingCancelledException'}))};
      },
      cleanup: () => { pendente = true; return desenhando ? false : soltar(); },
    };
  };
  const getPage = async (/** @type {number} */ n) => { if (!paginas.has(n)) paginas.set(n, pagina(n)); return paginas.get(n); };
  return {conta, doc: {numPages, getPage, destroy: async () => {}}};
}

const ALTURA = 800;
/** Um leitor com folhas de 800 px e janela da mesma altura. @param {any} doc */
function leitor(doc) {
  const box = {scrollTop: 0, clientHeight: ALTURA};
  const folhas = Array.from({length: doc.numPages}, (_, i) => {
    /** @type {any} */
    const el = {
      offsetTop: i * ALTURA, offsetHeight: ALTURA, isConnected: true, dataset: {}, canvas: null, _viewport: {width: 600, height: ALTURA, scale: 1},
      querySelector: (/** @type {string} */ s) => (s.includes('canvas') ? el.canvas : null), querySelectorAll: () => [],
      append() {}, children: [], prepend: (/** @type {any} */ c) => { el.canvas = c; c.remove = () => { el.canvas = null; }; }, classList: {add() {}, remove() {}, toggle() {}, contains: () => false},
    };
    return el;
  });
  /** @type {any} */
  const p = Object.create(PdfPanel.prototype);
  Object.assign(p, {doc, version: 1, zoom: 1, rotation: 0, renderTasks: new Map(), drawnPages: new Map(), inked: new Set(), pageEls: folhas,
    el: {isConnected: true}, q: () => box, findTerm: '', findOcc: null});
  const ir = async (/** @type {number} */ n, espera = true) => {
    box.scrollTop = (n - 1) * ALTURA;
    p.renderVisible();
    if (espera) for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok));
  };
  return {p, folhas, ir};
}
g.requestAnimationFrame = (/** @type {() => void} */ fn) => { fn(); return 1; };
g.cancelAnimationFrame = () => {};

test('rolar o PDF inteiro solta as páginas que ficaram para trás', async () => {
  const {doc, conta} = documento(60);
  const {p, folhas, ir} = leitor(doc);
  for (let n = 1; n <= 60; n++) {
    await ir(n);
    assert.ok(conta.vivas.size <= 12, `página ${n}: ${conta.vivas.size} páginas guardadas`);
    assert.ok(conta.vivas.has(n), `a página ${n}, à vista, não pode ser solta`);
  }
  assert.deepEqual([...conta.vivas].sort((a, b) => a - b), [...p.drawnPages.keys()].sort((a, b) => a - b));
  assert.equal(conta.desenhos.length, 60, 'cada página desenha uma vez na ida');
  assert.equal(folhas[0].canvas?.width ?? 0, 0);
  await ir(1);
  assert.equal(conta.desenhos.filter((n) => n === 1).length, 2, 'voltar desenha de novo');
  assert.ok(folhas[0].dataset.rendered, 'e a página volta à tela');
});

test('pular longe no meio do desenho solta a página quando ele acaba', async () => {
  const {doc, conta} = documento(60);
  const {p, folhas, ir} = leitor(doc);
  await ir(1, false);
  await Promise.resolve(); await Promise.resolve();
  assert.ok(conta.vivas.has(1));
  await ir(40);
  assert.ok(conta.soltas.includes(1));
  assert.ok(!conta.vivas.has(1));
  assert.ok(folhas[39].dataset.rendered);
});

test('fechar a aba solta todas', async () => {
  const {doc, conta} = documento(5);
  const {p, ir} = leitor(doc);
  await ir(1);
  assert.ok(conta.vivas.size > 0);
  for (const metodo of ['keepPlace', 'clearFind', 'paintPaper', 'populate', 'paintViewport']) p[metodo] = () => {};
  p.clear();
  assert.equal(conta.vivas.size, 0);
  assert.equal(p.drawnPages.size, 0);
});

test('destruir o leitor (troca de matéria) zera canvases, páginas do pdf.js e observadores', async () => {
  const {doc, conta} = documento(5);
  const {p, folhas, ir} = leitor(doc);
  let desconectados = 0;
  p.resize = {disconnect() { desconectados++; }};
  p.unwatchWidth = () => { desconectados++; };
  p._unwatchScroll = () => { desconectados++; };
  p._drop = {destroy() { desconectados++; }};
  await ir(1);
  const canvasAntes = folhas[0].canvas;
  assert.ok(canvasAntes && canvasAntes.width > 0 && conta.vivas.size > 0);
  p.destroy();
  assert.equal(canvasAntes.width, 0, 'canvas zerado antes de sair da árvore');
  assert.equal(canvasAntes.height, 0);
  assert.equal(conta.vivas.size, 0, 'todas as páginas do pdf.js limpas');
  assert.equal(p.drawnPages.size, 0);
  assert.equal(p.inked.size, 0);
  assert.equal(desconectados, 4, 'todos os observadores e listeners desconectados');
});

test('a página em 2× que vai ao tutor é solta depois do desenho', async () => {
  const {doc, conta} = documento(5);
  const {p} = leitor(doc);
  assert.equal((await p.exportCanvas(2)).width, 1200);
  assert.deepEqual([conta.desenhos, conta.soltas], [[2], [2]]);
});

test('a prévia solta a página, mesmo quando o desenho falha', async () => {
  const {doc, conta} = documento(5);
  const pronta = await renderPeekPage(doc, 3, 0, 1);
  assert.equal(pronta?.canvas.width, 300);
  assert.deepEqual(conta.soltas, [3]);
  const pagina = await doc.getPage(4);
  pagina.render = () => ({promise: Promise.reject(Error('falhou'))});
  await assert.rejects(renderPeekPage(doc, 4, 0, 1), /falhou/);
  assert.deepEqual(conta.soltas, [3, 4]);
});

test('a prévia que sai do cache é zerada; voltar a ela desenha outra', async () => {
  const ouvintes = new Map();
  /** @type {(() => void)[]} */
  let esperas = [];
  /** @type {any[]} */
  const feitas = [];
  /** @type {any} */
  let naTela = null;
  const elemento = () => ({style: {}, setAttribute() {}, append(/** @type {any} */ c) { this.canvas = c; }, remove() { naTela = null; }, canvas: null});
  const win = {innerWidth: 1024, innerHeight: 768, addEventListener: (/** @type {string} */ t, /** @type {any} */ f) => { if (!ouvintes.has(t)) ouvintes.set(t, f); },
    setTimeout: (/** @type {any} */ f) => esperas.push(f), clearTimeout: () => { esperas = []; }};
  bindCitePeek({win: /** @type {any} */ (win), doc: /** @type {any} */ ({createElement: elemento, querySelectorAll: () => [], body: {append: (/** @type {any} */ c) => { naTela = c; }}}),
    resolve: (/** @type {any} */ ref) => ({path: 'a.pdf', page: ref.n, key: String(ref.n), dark: false, label: ''}),
    load: async ({page}) => { const canvas = /** @type {any} */ ({n: page, width: 300, height: 400, setAttribute() {}}); feitas.push(canvas); return {canvas, aspect: 1.3}; }});
  const espiar = async (/** @type {number} */ n) => {
    /** @type {any} */
    const ref = {n, isConnected: true, setAttribute() {}, removeAttribute() {}, contains: () => false, getBoundingClientRect: () => ({left: 500, right: 580, top: 600, bottom: 618})};
    ref.closest = () => ref;
    ouvintes.get('pointerover')({target: ref});
    for (const f of esperas.splice(0)) f();
    for (let i = 0; i < 10; i++) await null;
  };
  for (let n = 1; n <= 9; n++) await espiar(n);
  assert.deepEqual(feitas.map((c) => c.width), [0, ...Array(8).fill(300)]);
  assert.equal(feitas[0].height, 0);
  await espiar(1);
  assert.equal(feitas.length, 10);
  assert.equal(naTela.canvas, feitas[9]);
  assert.equal(naTela.canvas.width, 300);
});

test('sair da citação e voltar antes de a prévia carregar abre uma caixa só', async () => {
  /** @type {Map<string, Function>} */
  const ouvintes = new Map();
  /** @type {Function[]} */
  const esperas = [];
  let caixas = 0;
  /** @type {(shot: any) => void} */
  let entregar = () => {};
  const janela = {innerWidth: 1000, innerHeight: 800, setTimeout: (/** @type {Function} */ f) => esperas.push(f), clearTimeout() {}, addEventListener: (/** @type {string} */ nome, /** @type {Function} */ f) => ouvintes.set(nome, f)};
  const doc = {createElement: () => ({style: {}, setAttribute() {}, append() {}, remove() { caixas--; }}), querySelectorAll: () => [], body: {append() { caixas++; }}};
  bindCitePeek(/** @type {any} */ ({doc, win: janela, resolve: () => ({path: '/a.pdf', page: 1, key: 'a', dark: false, label: 'p. 1'}), load: () => new Promise((ok) => { entregar = ok; })}));
  /** @type {any} */
  const ref = {isConnected: true, setAttribute() {}, removeAttribute() {}, contains: () => false, getBoundingClientRect: () => ({left: 500, right: 580, top: 600, bottom: 618})};
  ref.closest = () => ref;
  const passar = () => { ouvintes.get('pointerover')?.({target: ref}); for (const f of esperas.splice(0)) f(); };
  const sair = () => ouvintes.get('pointerout')?.({target: ref, relatedTarget: null});
  passar(); sair(); passar();
  entregar({canvas: novoCanvas(), aspect: 1.4});
  for (let i = 0; i < 12; i++) await null;
  assert.equal(caixas, 1);
  sair();
  assert.equal(caixas, 0, 'nada fica preso na tela');
});

/** pdf.js de mentira que conta aberturas e workers. */
function pdfjsContado() {
  const conta = {aberturas: 0, workers: 0, fechados: 0, /** @type {any[]} */ usados: []};
  /** @type {Map<number, ReturnType<typeof documento>>} */
  const abertos = new Map();
  const pdfjs = {
    OPS: {},
    PDFWorker: class { constructor() { conta.workers++; this.destroyed = false; } },
    getDocument: (/** @type {any} */ {worker}) => {
      const aberto = documento(20);
      abertos.set(++conta.aberturas, aberto); conta.usados.push(worker);
      return {promise: Promise.resolve(aberto.doc), destroy: async () => { conta.fechados++; }};
    },
  };
  return {pdfjs, conta, abertos};
}

test('o tutor lê páginas com imagem abrindo o arquivo uma vez, num worker só', async () => {
  const {pdfjs, conta, abertos} = pdfjsContado();
  let leituras = 0;
  const tutor = criarLeitorPaginasPdf({
    carregarPdfjs: async () => pdfjs, lerBytes: async () => { leituras++; return new Uint8Array(1); },
    statArquivo: () => ({mtimeMs: 1, size: 1}),
    renderPage: ({page, girar, recorte, ampliar, marcas}, {doc}) => renderizarPaginaPdf({doc}, page, {girar, recorte, ampliar, marcas}),
  });
  const lido = await tutor.ler({file: '/m/a.pdf', first: 1, last: 3, imagem: 'sim'});
  assert.deepEqual(lido.pages.map((/** @type {any} */ p) => p.image), ['ZmFrZQ==', 'ZmFrZQ==', 'ZmFrZQ==']);
  await tutor.ler({file: '/m/a.pdf', first: 4, last: 5, imagem: 'sim'});
  assert.deepEqual([conta.aberturas, leituras, conta.workers], [1, 1, 1]);
  const paginas = /** @type {any} */ (abertos.get(1)).conta;
  assert.deepEqual(paginas.desenhos.toSorted(), [1, 2, 3, 4, 5]);
  assert.equal(paginas.vivas.size, 0, 'o documento fica aberto, mas nenhuma página guardada');

  await tutor.ler({file: '/m/b.pdf', first: 1, imagem: 'sim'});
  await tutor.ler({file: '/m/c.pdf', first: 1, imagem: 'sim'});
  assert.deepEqual([conta.aberturas, conta.workers, conta.fechados], [3, 1, 1]);
  assert.ok(conta.usados.every((worker) => worker && worker === conta.usados[0]));
});

test('worker que não subiu não estraga o próximo PDF', async () => {
  const {pdfjs, conta} = pdfjsContado();
  let falhar = true;
  const Bom = pdfjs.PDFWorker;
  /** @type {any} */ (pdfjs).PDFWorker = class extends Bom {
    constructor() { super(); this.ruim = falhar; this.promise = falhar ? Promise.reject(Error('não subiu')) : Promise.resolve(); }
    destroy() { this.destroyed = true; }
  };
  const abrir = pdfjs.getDocument;
  pdfjs.getDocument = (/** @type {any} */ pedido) => (pedido.worker.ruim ? {promise: Promise.reject(Error('não subiu')), destroy: async () => {}} : abrir(pedido));
  const tutor = criarLeitorPaginasPdf({carregarPdfjs: async () => pdfjs, lerBytes: async () => new Uint8Array(1), statArquivo: () => ({mtimeMs: 1, size: 1})});
  await assert.rejects(tutor.ler({file: '/m/a.pdf', first: 1}), /não subiu/);
  falhar = false;
  assert.equal((await tutor.ler({file: '/m/a.pdf', first: 1})).total, 20);
  assert.equal(conta.workers, 2);
});

test('imagem que passou do tempo é cancelada, e o PDF só fecha depois que ela larga', async () => {
  const {pdfjs, conta} = pdfjsContado();
  /** @type {() => void} */
  let largar = () => {};
  let abortado = false;
  const tutor = criarLeitorPaginasPdf({
    carregarPdfjs: async () => pdfjs, lerBytes: async () => new Uint8Array(1), statArquivo: () => ({mtimeMs: 1, size: 1}), readBudgetMs: 20,
    renderPage: ({file}, {signal}) => (file.endsWith('a.pdf') ? new Promise((ok) => { largar = () => ok('data:'); signal.addEventListener('abort', () => { abortado = true; }); }) : Promise.resolve('data:image/png;base64,eA==')),
  });
  const lido = await tutor.ler({file: '/m/a.pdf', first: 1, imagem: 'sim'});
  assert.match(lido.pages[0].imageError, /a tempo/);
  assert.equal(abortado, true);
  for (const nome of ['b', 'c', 'd']) await tutor.ler({file: `/m/${nome}.pdf`, first: 1, imagem: 'sim'});
  assert.equal(conta.fechados, 2, 'fechou o b e o c, não o a, que ainda desenha');
  largar();
  await new Promise((ok) => setTimeout(ok, 5));
  await tutor.ler({file: '/m/e.pdf', first: 1, imagem: 'sim'});
  assert.equal(conta.fechados, 3);
});
