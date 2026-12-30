// @ts-check
/* O pdf.js lê o arquivo num worker e desenha na thread da página: reescrita da URL
   no shim, cópia para public/pdfjs-worker/, CSP `worker-src` e `render({canvas})`. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {createPdfjsLoader} from '../casca-real/src/pdf/pdfjs-loader.mjs';
import {exportPageCanvas, useHardwareCanvas} from '../casca-real/src/pdf/page-canvas.mjs';
import {renderPeekPage} from '../casca-real/src/pdf/cite-peek.mjs';
import {instalarReescritaPdfjs} from '../casca-real/apoio-shim.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('o desenho fica na thread da página: o segundo worker do pdf.js não é ligado', async () => {
  const pdfjs = {GlobalWorkerOptions: {workerSrc: '', rendererSrc: ''}};
  await createPdfjsLoader({load: async () => pdfjs})();
  assert.match(pdfjs.GlobalWorkerOptions.workerSrc, /node_modules\/pdfjs-dist\/build\/pdf\.worker\.mjs$/);
  assert.equal(pdfjs.GlobalWorkerOptions.rendererSrc, '');
});

test('instalarReescritaPdfjs reescreve pdf.worker.mjs para public/pdfjs-worker/', () => {
  const prevWindow = globalThis.window;
  const prevWorker = globalThis.Worker;
  const prevFetch = globalThis.fetch;
  /** @type {Array<{url: any, opcoes: any}>} */
  const criados = [];
  /** @type {Array<[string, unknown]>} */
  const logs = [];
  class BaseWorker {
    constructor(url, opcoes) { criados.push({url, opcoes}); }
  }
  try {
    /** @type {any} */ (globalThis).window = globalThis;
    /** @type {any} */ (globalThis).Worker = BaseWorker;
    instalarReescritaPdfjs((nome, detalhe) => logs.push([nome, detalhe]));
    new globalThis.window.Worker('tauri://localhost/node_modules/pdfjs-dist/build/pdf.worker.mjs', {type: 'module'});
    new globalThis.window.Worker('blob:tauri://localhost/outro', {type: 'module'});
    assert.deepEqual(criados.map((c) => c.url), [
      'pdfjs-worker/pdf.worker.mjs',
      'blob:tauri://localhost/outro',
    ]);
    assert.ok(logs.some(([n]) => n === 'pdfjsWorker'));
  } finally {
    globalThis.window = prevWindow;
    globalThis.Worker = prevWorker;
    globalThis.fetch = prevFetch;
  }
});

test('useHardwareCanvas desliga HWA só no Linux e export/peek passam canvas sem canvasContext', async () => {
  assert.equal(useHardwareCanvas({documentElement: {dataset: {platform: 'linux'}}}), false);
  assert.equal(useHardwareCanvas({documentElement: {dataset: {platform: 'darwin'}}}), true);
  assert.equal(useHardwareCanvas({documentElement: {dataset: {platform: 'win32'}}}), true);
  assert.equal(useHardwareCanvas({}), true);

  const prevDoc = globalThis.document;
  try {
    /** @type {any} */ (globalThis).document = {
      createElement: () => ({width: 0, height: 0, style: {}, getContext: () => ({})}),
    };
    /** @type {any[]} */
    const chamadas = [];
    const fakePage = {
      rotate: 0,
      getViewport: ({scale}) => ({width: 600 * scale, height: 800 * scale, scale}),
      render: (opts) => { chamadas.push(opts); return {promise: Promise.resolve()}; },
      cleanup: () => {},
    };
    await exportPageCanvas(fakePage, {width: 600, height: 800}, 1);
    await renderPeekPage({numPages: 1, getPage: async () => fakePage}, 1, 0, 1);
    assert.equal(chamadas.length, 2);
    for (const opts of chamadas) {
      assert.ok(opts.canvas);
      assert.equal('canvasContext' in opts, false);
    }
  } finally {
    globalThis.document = prevDoc;
  }
});

test('copiar-pdfjs leva só o worker de leitura, e a CSP de casca.html libera worker-src self', () => {
  /* No CI o teste roda antes do build: a cópia é feita aqui, pelo script de verdade. */
  execFileSync(process.execPath, [path.join(RAIZ, 'scripts', 'copiar-pdfjs.mjs')], {cwd: RAIZ});
  assert.deepEqual(fs.readdirSync(path.join(RAIZ, 'public', 'pdfjs-worker')), ['pdf.worker.mjs']);
  const html = fs.readFileSync(path.join(RAIZ, 'casca.html'), 'utf8');
  const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1] || '';
  assert.match(csp, /worker-src[^;]*'self'/);
});
