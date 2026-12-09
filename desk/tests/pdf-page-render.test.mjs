/* Render da página sem Electron: a janela falsa devolve o PNG e o ipc só
   autoriza o caminho da chamada em curso. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {PLOT_PNG} from './helpers.mjs';
import {fakePdfWindow, fakeIpc, fakeSlowRender} from './fake-pdf-render.mjs';

const require = createRequire(import.meta.url);
const {createPdfPageRenderer, PDF_RENDER_READ_CHANNEL} = require('../pdf-page-render.cjs');
const {createPdfPageReader, pageKind, kindFromCounts, imageAreaRatio, opsByName, READ_BUDGET_MS} = require('../pdf-page-text.cjs');
const {fakePdfjs} = await import('./fake-pdf-render.mjs');

const scanPdfjs = (pages) => fakePdfjs({text: '', pages, fnArray: [9], ops: {paintImageXObject: 9}});

test('página de texto não pede imagem; página visual anexa o PNG e falha de render não derruba o texto', async () => {
  let renders = 0;
  const textReader = createPdfPageReader({
    loadPdfjs: async () => fakePdfjs({text: 'Limites', fnArray: [1], ops: {showText: 1}}),
    readFile: () => Buffer.from('%PDF'),
    renderPage: async () => { renders += 1; return PLOT_PNG; },
  });
  const text = await textReader.read({file: '/c/Aula.pdf', first: 1});
  assert.equal(text.pages[0].kind, 'text');
  assert.equal(text.pages[0].image, undefined);
  assert.equal(renders, 0);

  const scan = await createPdfPageReader({
    loadPdfjs: async () => fakePdfjs({text: '', fnArray: [9], ops: {paintImageXObject: 9}}),
    readFile: () => Buffer.from('%PDF'),
    renderPage: async ({page}) => { renders += 1; assert.equal(page, 1); return PLOT_PNG; },
  }).read({file: '/c/Scan.pdf', first: 1});
  assert.equal(scan.pages[0].kind, 'scan');
  assert.equal(scan.pages[0].image, PLOT_PNG);

  const broken = await createPdfPageReader({
    loadPdfjs: async () => fakePdfjs({text: '∫', fnArray: [8, 9], argsArray: [[400, 0, 0, 400, 0, 0], [0, 1, 1]], ops: {transform: 8, paintImageXObject: 9}}),
    readFile: () => Buffer.from('%PDF'),
    renderPage: async () => { throw Error('janela caiu'); },
  }).read({file: '/c/Figura.pdf', first: 1});
  assert.match(broken.pages[0].text, /∫/);
  assert.equal(broken.pages[0].kind, 'figure');
  assert.match(broken.pages[0].imageError, /janela caiu/);
  assert.equal(broken.pages[0].image, undefined);
});

test('o orçamento da ponte é menor que os 30 s do ler_pdf (#60)', () => {
  assert.ok(READ_BUDGET_MS < 30000, `orçamento de ${READ_BUDGET_MS} ms; a ponte corta em 30000 ms`);
});

test('render lento devolve o texto com imageError dentro do orçamento, sem derrubar a chamada (#60)', async () => {
  const started = [];
  const reader = createPdfPageReader({
    loadPdfjs: async () => scanPdfjs(3),
    readFile: () => Buffer.from('%PDF'),
    renderPage: fakeSlowRender({delayMs: 120, started}),
    readBudgetMs: 60,
  });
  const startedAt = Date.now();
  const result = await reader.read({file: '/c/Scan.pdf', first: 1, last: 3});
  const elapsed = Date.now() - startedAt;
  assert.equal(result.pages.length, 3);
  assert.ok(elapsed < 240, `o read voltou em ${elapsed} ms`);
  for (const page of result.pages) {
    assert.equal(page.kind, 'scan');
    assert.equal(page.image, undefined);
    assert.match(page.imageError, new RegExp(`a imagem da página ${page.page} não ficou pronta a tempo; peça só essa página`));
  }
});

test('render abandonado sai da fila e a chamada seguinte não espera por ele (#60)', async () => {
  const win = fakePdfWindow({png: PLOT_PNG, renderDelayMs: 250});
  const renderer = createPdfPageRenderer({createWindow: () => win, html: '/tmp/pdf-render.html', registrar: fakeIpc(), timeoutMs: 5000});
  const readerWithBudget = (readBudgetMs) => createPdfPageReader({
    loadPdfjs: async () => scanPdfjs(3),
    readFile: () => Buffer.from('%PDF'),
    renderPage: (request, options) => renderer.render(request, options),
    readBudgetMs,
  });
  const first = await readerWithBudget(100).read({file: '/c/Scan.pdf', first: 1, last: 3});
  assert.equal(first.pages.length, 3);
  assert.match(first.pages[0].imageError, /a imagem da página 1 não ficou pronta a tempo/);
  const second = await readerWithBudget(5000).read({file: '/c/Scan.pdf', first: 2, last: 2});
  assert.equal(second.pages[0].image, PLOT_PNG);
  /* Só rodaram a página 1 da chamada abandonada (já em voo) e a página 2 da
     seguinte: as páginas 2 e 3 da fila não começaram, então a segunda chamada
     não esperou por elas. */
  const rendered = win.scripts.filter((script) => script.startsWith('window.mesaRenderPdfPage('));
  assert.equal(rendered.length, 2, `rodaram ${rendered.length} renders; a fila abandonada não deveria rodar`);
  assert.ok(rendered.every((script) => !script.includes('mesaRenderPdfPage("/c/Scan.pdf", 3,')), 'a página 3 abandonada nunca começou');
  renderer.close();
});

test('a classificação usa o nome do operador, não o número, e só figura grande pede imagem', () => {
  assert.equal(kindFromCounts('', 0, 0), 'scan');
  assert.equal(kindFromCounts('tem texto', 0.2, 0), 'figure');
  assert.equal(kindFromCounts('tem texto', 0.05, 0), 'text');
  assert.equal(kindFromCounts('x'.repeat(40), 0, 101), 'formula');
  assert.equal(kindFromCounts('x'.repeat(400), 0, 200), 'text');
  const area = 612 * 792;
  assert.equal(pageKind({OPS: {transform: 4, paintImageXObject: 3}}, {fnArray: [4, 3], argsArray: [[400, 0, 0, 400, 0, 0], [0, 1, 1]]}, 'legenda', area), 'figure');
  assert.equal(pageKind({OPS: {transform: 4, paintImageXObject: 3}}, {fnArray: [4, 3], argsArray: [[48, 0, 0, 48, 0, 0], [0, 1, 1]]}, 'legenda', area), 'text');
  assert.equal(pageKind({OPS: {showText: 3}}, {fnArray: [3]}, 'legenda', area), 'text');
});

test('a área de imagens soma repetições e aceita posições tipadas do pdf.js', () => {
  const byId = opsByName({OPS: {transform: 1, paintImageXObjectRepeat: 2}});
  const ratio = imageAreaRatio(byId, [1, 2], [[100, 0, 0, 100, 0, 0], [0, 1, 1, new Float32Array([0, 0, 200, 0])]], 40000);
  assert.equal(ratio, 0.5);
});

test('o render lê o arquivo só pelo main, só para a janela de render e só na chamada em curso', async () => {
  const ipc = fakeIpc();
  const reads = [];
  const seen = [];
  let win = null;
  const renderer = createPdfPageRenderer({
    createWindow: () => {
      win = fakePdfWindow({
        png: PLOT_PNG,
        onScript(script) {
          if (!script.startsWith('window.mesaRenderPdfPage(')) return;
          /* Durante a chamada, o preload pede o arquivo pela própria janela de render. */
          assert.equal(ipc.handler({sender: win.webContents, senderFrame: win.webContents.mainFrame}, '/c/Aula.pdf').toString(), '%PDF-1.4');
          assert.throws(() => ipc.handler({sender: {}}, '/c/Aula.pdf'), /não autorizado/, 'outra janela não lê');
          assert.throws(() => ipc.handler({sender: win.webContents, senderFrame: win.webContents.mainFrame}, '/etc/passwd'), /não autorizado/, 'outro arquivo não lê');
          assert.throws(() => ipc.handler({sender: win.webContents, senderFrame: {}}, '/c/Aula.pdf'), /não autorizado/, 'frame estranho da própria janela não lê');
          seen.push(script);
        },
      });
      return win;
    },
    html: '/tmp/pdf-render.html',
    registrar: ipc,
    readFile: (file) => {
      reads.push(file);
      return Buffer.from('%PDF-1.4');
    },
    timeoutMs: 200,
  });
  assert.equal(ipc.channel, PDF_RENDER_READ_CHANNEL);
  assert.equal(await renderer.render({file: '/c/Aula.pdf', page: 2}), PLOT_PNG);
  assert.match(seen[0], /mesaRenderPdfPage\("\/c\/Aula\.pdf", 2, \{\s*"girar":0,"recorte":null,"ampliar":1,"marcas":\[\]\s*\}\)/);
  assert.deepEqual(reads, ['/c/Aula.pdf'], 'só o caminho da chamada foi lido');
  assert.throws(() => ipc.handler({sender: win.webContents, senderFrame: win.webContents.mainFrame}, '/c/Aula.pdf'), /não autorizado/, 'fora da chamada o pedido é recusado');
  const marcas = [{forma: 'seta', x: 0.1, y: 0.2, largura: 0.3, altura: 0.4}];
  assert.equal(await renderer.render({file: '/c/Aula.pdf', page: 3, girar: 90, recorte: {x: 0, y: 0, largura: 0.5, altura: 0.5}, ampliar: 2, marcas}), PLOT_PNG);
  assert.match(seen[1], /mesaRenderPdfPage\("\/c\/Aula\.pdf", 3, \{\s*"girar":90,"recorte":\{"x":0,"y":0,"largura":0\.5,"altura":0\.5\},"ampliar":2,"marcas":\[\{"forma":"seta","x":0\.1,"y":0\.2,"largura":0\.3,"altura":0\.4\}\]\s*\}\)/);
  assert.deepEqual(reads, ['/c/Aula.pdf', '/c/Aula.pdf'], 'as opções não leem outro arquivo');
  assert.throws(() => ipc.handler({sender: win.webContents, senderFrame: win.webContents.mainFrame}, '/etc/passwd'), /não autorizado/, 'recorte/ampliar/marcas não abrem caminho novo');
  renderer.close();

  let hidden = null;
  const slow = createPdfPageRenderer({
    createWindow: () => {
      hidden = fakePdfWindow({ready: false});
      return hidden;
    },
    html: '/tmp/pdf-render.html',
    registrar: fakeIpc(),
    timeoutMs: 40,
  });
  await assert.rejects(() => slow.render({file: '/c/Aula.pdf', page: 1}), /não ficou pronto/);
  assert.equal(hidden.closed, true, 'janela que não ficou pronta é fechada');
  /* A janela é `sandbox`: o preload não importa `fs` nem bloqueia; só pede o canal. */
  const preload = fs.readFileSync(path.join(import.meta.dirname, '..', 'pdf-render-preload.cjs'), 'utf8');
  assert.match(preload, new RegExp(`invoke\\('${PDF_RENDER_READ_CHANNEL}'`));
  assert.doesNotMatch(preload, /node:fs|sendSync/);
  /* A fiação da janela de render saiu do main.cjs para o boot-host (#719); as
     garantias de sandbox são as mesmas, agora conferidas lá. */
  const bootHost = fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'boot-host.mts'), 'utf8');
  assert.match(bootHost, /pdf-render-preload\.cjs'\),contextIsolation:true,nodeIntegration:false,sandbox:true/);
});
