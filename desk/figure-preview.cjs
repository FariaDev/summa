// @ts-check
'use strict';

/* "Ver o que desenhei" (#60): o tutor manda o SVG ou o corpo de uma cerca
   `plot` e recebe um print PNG do que o aluno veria, mais os avisos e o que o
   sanitizador removeu. A figura é desenhada numa janela Electron INVISÍVEL e
   offline, pela mesma página que usa o markup do chat (`src/figures/figure.html`),
   então o renderizador e o sanitizador são os reais. Nada é gravado.

   Segue o desenho de `activity-preview.cjs`: janela por chamada, partição em
   memória, uma chamada por vez. Sessão trancada: só arquivos do próprio app. */

const path = require('node:path');
const {fileURLToPath} = require('node:url');
const {invalidValue} = require('./src/error-detail.mjs');

const FIGURE_HTML = path.join(__dirname, 'src', 'figures', 'figure.html');
const MIN_WIDTH = 240;
const MAX_WIDTH = 1600;
const DEFAULT_WIDTH = 560;
const MAX_CAPTURE = 4000;
const KINDS = ['plot', 'svg'];
const MAX_SOURCE_CHARS = 8000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/* #287: no macOS da CI a janela escondida chegou a levar 8,9 s até o DOM num
   rastro que PASSOU (90% dos 10 s de antes); a demora é antes do DOM, na
   subida do renderer. 30 s dá folga sem prender o tutor: a ponte não tem prazo
   menor que esse para `/figure`. */
const DEFAULT_LOAD_MS = 30000;
const LOAD_STAGES = ['did-start-loading', 'dom-ready', 'did-finish-load', 'did-fail-load', 'render-process-gone'];

/**
 * Anota em que ms cada etapa da carga aconteceu, para o erro de prazo dizer
 * onde a página parou (#287 pede a navegação que falha, não só o tempo).
 * @param {{on?: Function}} contents webContents da janela
 * @param {() => number} [now]
 * @returns {{describe: () => string}}
 * @example trackLoadStages(win.webContents).describe() // 'did-start-loading 39 ms; sem dom-ready'
 */
function trackLoadStages(contents, now = Date.now) {
  const started = now();
  /** @type {Array<[string, number]>} */
  const seen = [];
  if (typeof contents?.on === 'function') {
    for (const stage of LOAD_STAGES) contents.on(stage, () => seen.push([stage, now() - started]));
  }
  const describe = () => {
    const parts = seen.map(([stage, ms]) => `${stage} ${ms} ms`);
    if (!seen.some(([stage]) => stage === 'dom-ready')) parts.push('sem dom-ready');
    return parts.join('; ');
  };
  return {describe};
}
/* O compositor do Chromium pode não ter uma superfície pronta para copiar
   quando a janela escondida acabou de mudar de tamanho; sob carga ele devolve
   `UnknownVizError` em vez do PNG. A captura é idempotente, então tentar de
   novo depois de dar tempo ao quadro é melhor que devolver um erro opaco para
   a ferramenta do tutor (#95). */
const CAPTURE_ATTEMPTS = 5;
const TRANSIENT_CAPTURE = /UnknownVizError|CopyFromSurface|viz_main/i;

/** @param {import('electron').WebContents} contents @param {{x: number, y: number, width: number, height: number}} rect */
async function captureWithRetry(contents, rect) {
  let last;
  for (let attempt = 0; attempt < CAPTURE_ATTEMPTS; attempt++) {
    try {
      return await contents.capturePage(rect);
    } catch (error) {
      last = error;
      if (!TRANSIENT_CAPTURE.test(String(error?.message || error))) throw error;
      if (attempt + 1 < CAPTURE_ATTEMPTS) await sleep(100 + attempt * 100);
    }
  }
  throw last;
}

/* Só o que a página importa: `src` (os catálogos ficam em `src/locales`, #72), `node_modules`, `style.css` e `highlight.mjs`. */
function allowedFile(file) {
  const roots = [path.join(__dirname, 'src'), path.join(__dirname, 'node_modules')].map((root) => path.resolve(root));
  const loose = [path.join(__dirname, 'highlight.mjs'), path.join(__dirname, 'icons.mjs'), path.join(__dirname, 'style.css')].map((entry) => path.resolve(entry));
  const target = path.resolve(file);
  return loose.includes(target) || roots.some((root) => target.startsWith(root + path.sep));
}

/** Tranca a sessão da janela: nenhuma URL fora do app sai da máquina.
 * @param {import('electron').Session} session */
function lockFigureSession(session) {
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  if (typeof session.setPermissionCheckHandler === 'function') session.setPermissionCheckHandler(() => false);
  session.webRequest.onBeforeRequest((details, callback) => {
    try {
      const url = new URL(String(details.url || ''));
      callback({cancel: !(url.protocol === 'file:' && allowedFile(fileURLToPath(url)))});
    } catch { callback({cancel: true}); }
  });
}

/** A janela real: escondida, sandbox, partição em memória e sessão trancada.
 * @param {typeof import('electron')} electron @param {{width: number}} size */
function createFigureWindow(electron, {width}) {
  const win = new electron.BrowserWindow({
    show: false, width, height: 600, useContentSize: true, paintWhenInitiallyHidden: true, skipTaskbar: true, focusable: false,
    webPreferences: {partition: `mesa-figure-${process.pid}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false, disableDialogs: true},
  });
  lockFigureSession(win.webContents.session);
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  return win;
}

function cleanWidth(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number) || number <= 0) return DEFAULT_WIDTH;
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, number));
}

/** @param {unknown} raw */
function cleanRequest(raw) {
  const request = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
  if (!KINDS.includes(String(request.kind))) throw new Error(invalidValue('kind', request.kind, '"plot" ou "svg"'));
  if (typeof request.source !== 'string' || !request.source.trim() || request.source.length > MAX_SOURCE_CHARS) {
    throw new Error(invalidValue('source', typeof request.source === 'string' ? `${request.source.length} caracteres` : request.source, `texto de 1 a ${MAX_SOURCE_CHARS} caracteres`));
  }
  return {kind: String(request.kind), source: request.source, theme: request.theme === 'escuro' || request.theme === 'dark' ? 'escuro' : 'claro', width: cleanWidth(request.width)};
}

/**
 * @param {{createWindow?: (size: {width: number}) => import('electron').BrowserWindow, loadMs?: number}} [options]
 *   `createWindow` entra por parâmetro nos testes (janela falsa); o padrão é a real.
 * @returns {{preview: (raw: unknown) => Promise<Record<string, any>>}}
 * @example const {preview} = createFigurePreview({createWindow}); const {screenshot} = await preview({kind: 'plot', source: 'funcao: x^2'});
 */
function createFigurePreview({createWindow = (size) => createFigureWindow(require('electron'), size), loadMs = DEFAULT_LOAD_MS} = {}) {
  let chain = Promise.resolve();
  const serial = (job) => {
    const run = chain.then(job, job);
    chain = run.catch(() => {});
    return run;
  };

  async function draw(request) {
    const win = createWindow({width: request.width});
    const stages = trackLoadStages(win.webContents);
    try {
      await Promise.race([win.loadFile(FIGURE_HTML), sleep(loadMs).then(() => { throw new Error(`a página da figura não carregou em ${loadMs} ms (etapas: ${stages.describe()})`); })]);
      /* `loadFile` resolve no load da página, mas o módulo pode ainda não ter
         publicado `window.mesaFigure`: espera o contrato antes de chamar. */
      const ready = await win.webContents.executeJavaScript(`new Promise((resolve) => { const started = Date.now(); const tick = () => { if (window.mesaFigure) resolve(true); else if (Date.now() - started > ${loadMs}) resolve(false); else setTimeout(tick, 20); }; tick(); })`);
      if (!ready) throw new Error(`a página da figura não publicou window.mesaFigure em ${loadMs} ms`);
      const report = await win.webContents.executeJavaScript(`window.mesaFigure.render(${JSON.stringify(request)})`);
      const height = Math.min(MAX_CAPTURE, Math.max(48, report.contentHeight));
      win.setContentSize(request.width, height);
      await sleep(120);
      const image = await captureWithRetry(win.webContents, {x: 0, y: 0, width: request.width, height});
      const size = image.getSize();
      const scaled = size.width > request.width ? image.resize({width: request.width, height, quality: 'best'}) : image;
      const shot = scaled.getSize();
      return {
        width: request.width, theme: request.theme, contentHeight: report.contentHeight,
        plots: report.plots, svgs: report.svgs, warnings: report.warnings, removed: report.removed,
        screenshot: {mimeType: 'image/png', data: scaled.toPNG().toString('base64'), width: shot.width, height: shot.height},
      };
    } finally {
      try { if (!win.isDestroyed()) win.destroy(); } catch { /* já fechou */ }
    }
  }

  return {preview: (raw) => /** @type {Promise<Record<string, any>>} */ (/** @type {unknown} */ (serial(() => draw(cleanRequest(raw)))))};
}

module.exports = {createFigurePreview, trackLoadStages, DEFAULT_LOAD_MS, cleanRequest, cleanWidth, lockFigureSession, allowedFile, captureWithRetry};
