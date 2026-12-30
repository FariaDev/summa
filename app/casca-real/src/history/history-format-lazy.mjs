// @ts-check
/* Formatação preguiçosa do histórico (#118): a conversa longa nasce como texto
   real no DOM e o rico (Markdown + KaTeX + sanitize) entra ao chegar perto da
   vista, via `IntersectionObserver` com margem generosa. Nada é desmontado:
   a seleção, o leitor de tela e a citação leem o texto cru. A bolha viva do
   stream nunca passa por aqui (só o `showHistory` arma o lote) e o fim da
   conversa — o que abre primeiro — é formatado na montagem.

   Chave de segurança: `HISTORY_LAZY_FORMAT_ENABLED`. Desligada, tudo volta ao
   desenho direto de sempre, sem outro custo. */
import {
  aroundHistoryLayout,
  isHistoryOwnScroll,
  setHistoryAnchorScroller,
  setHistoryAnchorWanted,
  stopHistoryAnchor,
} from './history-scroll-anchor.mjs';

export const HISTORY_LAZY_FORMAT_ENABLED = true;
/* Conversa curta continua igual, com formatação direta: sem custo novo e sem
   risco (#118). Conta mensagens, não bolhas. */
export const HISTORY_LAZY_SHORT_LIMIT = 24;
/* Acima deste limite (o corte original da #118) o segundo plano não formata a
   conversa inteira, para não gastar memória em históricos enormes; continua só
   sob demanda pelo observador. */
export const HISTORY_LAZY_BACKGROUND_LIMIT = 200;
/* Fim formatado desde o início: cobre a primeira tela (a abertura mostra o
   fim) antes do observador disparar. Conta bolhas, não mensagens. */
export const HISTORY_LAZY_TAIL_BUBBLES = 16;
/* Orçamento por fatia no segundo plano (ms): sempre pinta pelo menos uma bolha
   por fatia se ela for pesada, e cede a vez logo depois. */
export const HISTORY_LAZY_SLICE_BUDGET_MS = 6;
/* Calma depois de rolar, digitar ou encerrar turno antes de retomar as fatias. */
export const HISTORY_LAZY_PAUSE_MS = 250;
/* Limite de espera pela primeira página do PDF visível antes de soltar as fatias. */
export const HISTORY_LAZY_PDF_WAIT_MS = 2000;
const PDF_POLL_MS = 50;
const PAINT_WAIT_LIMIT_MS = 120;
/* Margem generosa: o rico entra antes de a bolha aparecer. */
export const HISTORY_LAZY_MARGIN = '1200px 0px';

let generation = 0;
let armed = false;
let backgroundWanted = false;
let observer = null;
let scrollerOf = null;
const pending = new Set();
const formats = new WeakMap();
/* Seleção em curso (#118): formatar troca os nós e derruba a seleção. A casca
   tocada pela seleção fica pendente e tenta de novo quando a seleção sair. */
const deferred = new Set();
let selectionWatcher = null;

/* Estado do segundo plano (conversas entre 25 e 200 mensagens): filas, timers
   e ouvintes de pausa só existem enquanto há cascas na fila; ao terminar ou
   trocar de conversa/matéria tudo é desmontado sem vazamento. */
let bgActive = false;
let bgReady = false;
let bgWaitingMath = false;
/** @type {Element[]} */
let bgQueue = [];
/** @type {any} */
let bgRoot = null;
/** @type {any} */
let bgOptions = null;
let bgIdle = 0;
let bgRaf = 0;
let bgTimer = 0;
let bgResumeTimer = 0;
let bgPdfTimer = 0;
let bgWaitFrame1 = 0;
let bgWaitFrame2 = 0;
let bgWaitTimer = 0;
let tutorBusy = false;
let composing = false;
let pointerActive = false;
let quietUntil = 0;
let bgListenersInstalled = false;

const defaultNow = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

function defaultPdfPagePending() {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return false;
  const grid = /** @type {HTMLElement|null} */ (document.querySelector('#pdf-grid'));
  if (!grid || !grid.offsetParent) return false;
  if (grid.querySelector('[data-rendered]')) return false;
  return Boolean(grid.querySelector('.pdf-panel:not([hidden]):not([data-no-material])'));
}

function defaultWaitMath() {
  return import('../markdown.mjs').then((mod) => (typeof mod?.ensureMath === 'function' ? mod.ensureMath() : undefined)).catch(() => {});
}

function hasPendingMath(node) {
  return Boolean(node && typeof node.querySelector === 'function' && node.querySelector('.math-loading'));
}

function hasActiveSelection() {
  try {
    if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return false;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return false;
    if (typeof selection.isCollapsed === 'boolean') return !selection.isCollapsed;
    const range = selection.getRangeAt?.(0);
    if (range && typeof range.collapsed === 'boolean') return !range.collapsed;
    return Boolean(typeof selection.toString === 'function' && selection.toString().length > 0);
  } catch {
    return false;
  }
}

function isBackgroundBlocked() {
  if (tutorBusy || composing || pointerActive) return true;
  if (hasActiveSelection()) return true;
  const now = bgOptions?.now || defaultNow;
  if (now() < quietUntil) return true;
  return false;
}

function cancelScheduledSlice() {
  if (bgIdle && typeof globalThis.cancelIdleCallback === 'function') globalThis.cancelIdleCallback(bgIdle);
  bgIdle = 0;
  if (bgRaf && typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(bgRaf);
  bgRaf = 0;
  if (bgTimer) clearTimeout(bgTimer);
  bgTimer = 0;
}

function cancelBackgroundWaiters() {
  cancelScheduledSlice();
  if (bgResumeTimer) clearTimeout(bgResumeTimer);
  bgResumeTimer = 0;
  if (bgPdfTimer) clearTimeout(bgPdfTimer);
  bgPdfTimer = 0;
  if (bgWaitFrame1 && typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(bgWaitFrame1);
  bgWaitFrame1 = 0;
  if (bgWaitFrame2 && typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(bgWaitFrame2);
  bgWaitFrame2 = 0;
  if (bgWaitTimer) clearTimeout(bgWaitTimer);
  bgWaitTimer = 0;
}

function scheduleResumeAfterQuiet(gen = generation) {
  if (!bgActive || gen !== generation) return;
  if (bgResumeTimer) clearTimeout(bgResumeTimer);
  bgResumeTimer = 0;
  if (tutorBusy || composing || pointerActive || hasActiveSelection()) return;
  const now = bgOptions?.now || defaultNow;
  const remainingMs = Math.max(0, Math.ceil(quietUntil - now()));
  if (remainingMs > 0) {
    bgResumeTimer = /** @type {any} */ (setTimeout(() => {
      bgResumeTimer = 0;
      if (gen !== generation || !bgActive) return;
      if (isBackgroundBlocked()) {
        if (now() < quietUntil) scheduleResumeAfterQuiet(gen);
        return;
      }
      if (bgReady) scheduleNextSlice(gen);
    }, remainingMs));
    return;
  }
  if (bgReady) scheduleNextSlice(gen);
}

function noteUserActivity() {
  if (!bgActive) return;
  const now = bgOptions?.now || defaultNow;
  const pauseMs = bgOptions?.pauseMs ?? HISTORY_LAZY_PAUSE_MS;
  quietUntil = Math.max(quietUntil, now() + pauseMs);
  cancelScheduledSlice();
  scheduleResumeAfterQuiet(generation);
}

function onBackgroundScroll(event) {
  if (!bgActive) return;
  const target = /** @type {any} */ (event?.target);
  const scroller = typeof scrollerOf === 'function' ? scrollerOf() : null;
  if (target && (target === scroller || target?.id === 'messages' || target?.id === 'chat')) {
    if (isHistoryOwnScroll(target.scrollTop)) return;
  }
  noteUserActivity();
}

function onBackgroundPointerDown() {
  if (!bgActive) return;
  pointerActive = true;
  cancelScheduledSlice();
}

function onBackgroundPointerUp() {
  if (!bgActive) return;
  pointerActive = false;
  scheduleResumeAfterQuiet(generation);
}

function onBackgroundCompositionStart() {
  if (!bgActive) return;
  composing = true;
  cancelScheduledSlice();
}

function onBackgroundCompositionEnd() {
  if (!bgActive) return;
  composing = false;
  noteUserActivity();
}

function onBackgroundSelectionChange() {
  if (!bgActive) return;
  if (hasActiveSelection()) cancelScheduledSlice();
  else scheduleResumeAfterQuiet(generation);
}

function onBackgroundWindowBlur() {
  if (!bgActive) return;
  pointerActive = false;
  composing = false;
  scheduleResumeAfterQuiet(generation);
}

function flushBackgroundForPrint() {
  if (!bgActive) return;
  const gen = generation;
  cancelBackgroundWaiters();
  while (bgQueue.length > 0) {
    if (gen !== generation) return;
    const el = bgQueue.pop();
    if (!el || !pending.has(el) || !el.isConnected) continue;
    paintLazyShell(el, false);
  }
  if (gen === generation && bgActive) completeBackground(gen);
}

const CAPTURE_PASSIVE = {capture: true, passive: true};

function installBackgroundListeners() {
  if (bgListenersInstalled) return;
  bgListenersInstalled = true;
  const doc = typeof document !== 'undefined' && typeof document.addEventListener === 'function' ? document : null;
  const win = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null;
  if (doc) {
    doc.addEventListener('wheel', noteUserActivity, CAPTURE_PASSIVE);
    doc.addEventListener('touchmove', noteUserActivity, CAPTURE_PASSIVE);
    doc.addEventListener('scroll', onBackgroundScroll, CAPTURE_PASSIVE);
    doc.addEventListener('keydown', noteUserActivity, CAPTURE_PASSIVE);
    doc.addEventListener('beforeinput', noteUserActivity, CAPTURE_PASSIVE);
    doc.addEventListener('input', noteUserActivity, CAPTURE_PASSIVE);
    doc.addEventListener('pointerdown', onBackgroundPointerDown, CAPTURE_PASSIVE);
    doc.addEventListener('pointerup', onBackgroundPointerUp, CAPTURE_PASSIVE);
    doc.addEventListener('pointercancel', onBackgroundPointerUp, CAPTURE_PASSIVE);
    doc.addEventListener('compositionstart', onBackgroundCompositionStart, CAPTURE_PASSIVE);
    doc.addEventListener('compositionend', onBackgroundCompositionEnd, CAPTURE_PASSIVE);
    doc.addEventListener('selectionchange', onBackgroundSelectionChange);
  }
  if (win) {
    win.addEventListener('blur', onBackgroundWindowBlur);
    win.addEventListener('beforeprint', flushBackgroundForPrint);
  }
}

function uninstallBackgroundListeners() {
  if (!bgListenersInstalled) return;
  bgListenersInstalled = false;
  const doc = typeof document !== 'undefined' && typeof document.removeEventListener === 'function' ? document : null;
  const win = typeof window !== 'undefined' && typeof window.removeEventListener === 'function' ? window : null;
  if (doc) {
    doc.removeEventListener('wheel', noteUserActivity, CAPTURE_PASSIVE);
    doc.removeEventListener('touchmove', noteUserActivity, CAPTURE_PASSIVE);
    doc.removeEventListener('scroll', onBackgroundScroll, CAPTURE_PASSIVE);
    doc.removeEventListener('keydown', noteUserActivity, CAPTURE_PASSIVE);
    doc.removeEventListener('beforeinput', noteUserActivity, CAPTURE_PASSIVE);
    doc.removeEventListener('input', noteUserActivity, CAPTURE_PASSIVE);
    doc.removeEventListener('pointerdown', onBackgroundPointerDown, CAPTURE_PASSIVE);
    doc.removeEventListener('pointerup', onBackgroundPointerUp, CAPTURE_PASSIVE);
    doc.removeEventListener('pointercancel', onBackgroundPointerUp, CAPTURE_PASSIVE);
    doc.removeEventListener('compositionstart', onBackgroundCompositionStart, CAPTURE_PASSIVE);
    doc.removeEventListener('compositionend', onBackgroundCompositionEnd, CAPTURE_PASSIVE);
    doc.removeEventListener('selectionchange', onBackgroundSelectionChange);
  }
  if (win) {
    win.removeEventListener('blur', onBackgroundWindowBlur);
    win.removeEventListener('beforeprint', flushBackgroundForPrint);
  }
}

function stopBackground() {
  cancelBackgroundWaiters();
  uninstallBackgroundListeners();
  if (bgRoot && typeof bgRoot.removeAttribute === 'function') bgRoot.removeAttribute('data-lazy-bg');
  bgActive = false;
  bgReady = false;
  bgWaitingMath = false;
  bgQueue = [];
  bgRoot = null;
  bgOptions = null;
  composing = false;
  pointerActive = false;
  quietUntil = 0;
}

function completeBackground(gen) {
  if (gen !== generation || !bgActive) return;
  const onDone = bgOptions?.onBackgroundDone;
  stopBackground();
  syncAnchorNeed();
  try {
    if (typeof document !== 'undefined') /** @type {any} */ (document).__shimMensagensRolagemCiclo?.aquecerDepois?.();
  } catch {
    /* fora do shim WebKit: segue sem aquecimento */
  }
  if (typeof onDone === 'function') onDone();
}

function waitPaintedFrame(gen, run) {
  if (typeof globalThis.requestAnimationFrame !== 'function') {
    bgWaitTimer = /** @type {any} */ (setTimeout(() => {
      bgWaitTimer = 0;
      if (gen === generation && bgActive) run();
    }, 0));
    return;
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (bgWaitTimer) clearTimeout(bgWaitTimer);
    bgWaitTimer = 0;
    bgWaitFrame1 = 0;
    bgWaitFrame2 = 0;
    if (gen === generation && bgActive) run();
  };
  bgWaitTimer = /** @type {any} */ (setTimeout(finish, PAINT_WAIT_LIMIT_MS));
  bgWaitFrame1 = globalThis.requestAnimationFrame(() => {
    bgWaitFrame1 = 0;
    if (done || gen !== generation || !bgActive) return;
    bgWaitFrame2 = globalThis.requestAnimationFrame(() => {
      bgWaitFrame2 = 0;
      finish();
    });
  });
}

function awaitMathThenSchedule(gen) {
  if (bgWaitingMath || gen !== generation || !bgActive) return;
  bgWaitingMath = true;
  cancelScheduledSlice();
  const waitMath = bgOptions?.waitMath || defaultWaitMath;
  Promise.resolve()
    .then(() => waitMath())
    .catch(() => {})
    .finally(() => {
      if (gen !== generation || !bgActive) return;
      bgWaitingMath = false;
      scheduleNextSlice(gen);
    });
}

function beginSlicing(gen) {
  if (gen !== generation || !bgActive) return;
  bgReady = true;
  if (hasPendingMath(bgRoot)) {
    awaitMathThenSchedule(gen);
    return;
  }
  scheduleNextSlice(gen);
}

function waitForPdfThenSlice(gen) {
  if (gen !== generation || !bgActive) return;
  const pdfPending = bgOptions?.pdfPending || defaultPdfPagePending;
  if (!pdfPending()) {
    beginSlicing(gen);
    return;
  }
  const now = bgOptions?.now || defaultNow;
  const deadline = now() + (bgOptions?.pdfWaitLimitMs ?? HISTORY_LAZY_PDF_WAIT_MS);
  const pollMs = bgOptions?.pdfPollMs ?? PDF_POLL_MS;
  const poll = () => {
    bgPdfTimer = 0;
    if (gen !== generation || !bgActive) return;
    if (!pdfPending()) {
      waitPaintedFrame(gen, () => beginSlicing(gen));
      return;
    }
    if (now() >= deadline) {
      beginSlicing(gen);
      return;
    }
    bgPdfTimer = /** @type {any} */ (setTimeout(poll, pollMs));
  };
  bgPdfTimer = /** @type {any} */ (setTimeout(poll, pollMs));
}

function scheduleNextSlice(gen) {
  if (gen !== generation || !bgActive || !bgReady || bgWaitingMath) return;
  if (bgQueue.length === 0) {
    completeBackground(gen);
    return;
  }
  if (isBackgroundBlocked()) {
    const now = bgOptions?.now || defaultNow;
    if (now() < quietUntil && !bgResumeTimer) scheduleResumeAfterQuiet(gen);
    return;
  }
  cancelScheduledSlice();
  const budgetMs = bgOptions?.budgetMs ?? HISTORY_LAZY_SLICE_BUDGET_MS;
  if (typeof globalThis.requestIdleCallback === 'function') {
    bgIdle = globalThis.requestIdleCallback((deadline) => {
      bgIdle = 0;
      if (gen !== generation || !bgActive) return;
      if (isBackgroundBlocked()) {
        const now = bgOptions?.now || defaultNow;
        if (now() < quietUntil) scheduleResumeAfterQuiet(gen);
        return;
      }
      const rem = deadline && typeof deadline.timeRemaining === 'function' ? Number(deadline.timeRemaining()) : budgetMs;
      if (Number.isFinite(rem) && rem <= 1 && !deadline?.didTimeout) {
        scheduleNextSlice(gen);
        return;
      }
      const sliceBudget = deadline?.didTimeout ? budgetMs : Math.min(budgetMs, Number.isFinite(rem) ? rem : budgetMs);
      runBackgroundSlice(gen, sliceBudget);
    }, {timeout: 120});
    return;
  }
  if (typeof globalThis.requestAnimationFrame === 'function') {
    bgRaf = globalThis.requestAnimationFrame(() => {
      bgRaf = 0;
      if (gen !== generation || !bgActive) return;
      bgTimer = /** @type {any} */ (setTimeout(() => {
        bgTimer = 0;
        runBackgroundSlice(gen, budgetMs);
      }, 0));
    });
    return;
  }
  bgTimer = /** @type {any} */ (setTimeout(() => {
    bgTimer = 0;
    runBackgroundSlice(gen, budgetMs);
  }, 0));
}

function runBackgroundSlice(gen, sliceBudget) {
  if (gen !== generation || !bgActive || !bgReady || bgWaitingMath) return;
  if (isBackgroundBlocked()) {
    const now = bgOptions?.now || defaultNow;
    if (now() < quietUntil) scheduleResumeAfterQuiet(gen);
    return;
  }
  const now = bgOptions?.now || defaultNow;
  const started = now();
  let formatted = 0;
  while (bgQueue.length > 0) {
    if (gen !== generation || !bgActive) return;
    if (formatted > 0 && (now() - started) >= sliceBudget) break;
    if (formatted > 0 && isBackgroundBlocked()) break;
    const el = bgQueue.pop();
    if (!el || !pending.has(el) || !el.isConnected) continue;
    const painted = paintLazyShell(el, true);
    if (!painted) continue;
    formatted += 1;
    if (hasPendingMath(el)) {
      awaitMathThenSchedule(gen);
      return;
    }
  }
  if (gen !== generation || !bgActive) return;
  if (bgQueue.length === 0) {
    completeBackground(gen);
    return;
  }
  scheduleNextSlice(gen);
}

function startBackground(root, remaining, options = {}) {
  const gen = generation;
  bgActive = true;
  bgReady = false;
  bgWaitingMath = false;
  bgQueue = remaining.slice();
  bgRoot = root;
  bgOptions = {
    budgetMs: Number.isFinite(Number(options.budgetMs)) ? Math.max(0, Number(options.budgetMs)) : HISTORY_LAZY_SLICE_BUDGET_MS,
    pauseMs: Number.isFinite(Number(options.pauseMs)) ? Math.max(0, Number(options.pauseMs)) : HISTORY_LAZY_PAUSE_MS,
    pdfWaitLimitMs: Number.isFinite(Number(options.pdfWaitLimitMs)) ? Math.max(0, Number(options.pdfWaitLimitMs)) : HISTORY_LAZY_PDF_WAIT_MS,
    pdfPollMs: Number.isFinite(Number(options.pdfPollMs)) ? Math.max(1, Number(options.pdfPollMs)) : PDF_POLL_MS,
    now: typeof options.now === 'function' ? options.now : defaultNow,
    pdfPending: typeof options.pdfPending === 'function' ? options.pdfPending : defaultPdfPagePending,
    waitMath: typeof options.waitMath === 'function' ? options.waitMath : defaultWaitMath,
    onBackgroundDone: typeof options.onBackgroundDone === 'function' ? options.onBackgroundDone : null,
  };
  if (root && typeof root.setAttribute === 'function') root.setAttribute('data-lazy-bg', String(gen));
  installBackgroundListeners();
  waitPaintedFrame(gen, () => waitForPdfThenSlice(gen));
}

function disconnectLocked() {
  if (observer) observer.disconnect();
  observer = null;
}
function syncAnchorNeed() {
  setHistoryAnchorWanted(pending.size > 0);
}

/**
 * Totais para teste e diagnóstico (sonda, UI).
 * @returns {{enabled: boolean, armed: boolean, generation: number, pending: number, backgroundActive: boolean, backgroundQueued: number, backgroundPaused: boolean}}
 * @example lazyStats().pending // cascas aguardando o observador
 */
export function lazyStats() {
  return {
    enabled: HISTORY_LAZY_FORMAT_ENABLED,
    armed,
    generation,
    pending: pending.size,
    backgroundActive: bgActive,
    backgroundQueued: bgQueue.length,
    backgroundPaused: bgActive && isBackgroundBlocked(),
  };
}

/**
 * Cascas adiadas pela seleção em curso (regressão do item 5).
 * @returns {number}
 * @example lazyDeferredCount() // 0 sem seleção tocando casca
 */
export function lazyDeferredCount() {
  return deferred.size;
}

/**
 * Decide sem DOM se o histórico deve nascer em casca (teste unitário).
 * @param {unknown} messageCount quantas mensagens o `showHistory` vai montar
 * @returns {boolean} ex.: shouldDeferHistory(5000) // true
 */
export function shouldDeferHistory(messageCount) {
  return HISTORY_LAZY_FORMAT_ENABLED === true
    && Number.isFinite(Number(messageCount))
    && Number(messageCount) > HISTORY_LAZY_SHORT_LIMIT;
}

/**
 * Decide sem DOM se o restante das cascas deve ser formatado sozinho em
 * segundo plano após a abertura (conversas entre `HISTORY_LAZY_SHORT_LIMIT`
 * e `HISTORY_LAZY_BACKGROUND_LIMIT`). Acima de 200 mensagens fica só sob
 * demanda para não gastar memória.
 * @param {unknown} messageCount quantas mensagens o `showHistory` vai montar
 * @returns {boolean} ex.: shouldBackgroundFormatHistory(80) // true
 */
export function shouldBackgroundFormatHistory(messageCount) {
  return shouldDeferHistory(messageCount)
    && Number(messageCount) <= HISTORY_LAZY_BACKGROUND_LIMIT;
}

/**
 * Arma o lote do `showHistory`: zera o observador anterior e conta a geração
 * nova (conversa errada nunca formata: a casca guarda a geração do lote).
 * @param {unknown} messageCount quantas mensagens vão montar
 * @param {(() => {scrollTop: number, scrollHeight: number, getBoundingClientRect: () => {top: number, bottom: number}}|null)|null} [getScroller]
 * @returns {{armed: boolean, generation: number}}
 * @example const batch = beginLazyHistory(messages.length, messageScroller)
 */
export function beginLazyHistory(messageCount, getScroller = null) {
  generation += 1;
  stopBackground();
  disconnectLocked();
  stopHistoryAnchor();
  pending.clear();
  /* Remontagem por `showHistory` sem `desk-conversation-changed`: a seleção
     adiada da conversa velha não vaza para a nova (#118 item 5). */
  deferred.clear();
  dropLazySelectionWatcher();
  scrollerOf = typeof getScroller === 'function' ? getScroller : null;
  setHistoryAnchorScroller(scrollerOf);
  syncAnchorNeed();
  armed = shouldDeferHistory(messageCount);
  backgroundWanted = shouldBackgroundFormatHistory(messageCount);
  return {armed, generation};
}

/**
 * Troca de conversa (ou saída antes de formatar): nada pendente vaza para a
 * conversa nova e o observador velho morre aqui. O módulo se registra sozinho
 * no evento; o `showHistory` seguinte rearma com outra geração.
 * @returns {void}
 * @example window.dispatchEvent(new Event('desk-conversation-changed')) // cancela o lote
 */
export function cancelLazyHistory() {
  generation += 1;
  stopBackground();
  disconnectLocked();
  stopHistoryAnchor();
  pending.clear();
  deferred.clear();
  dropLazySelectionWatcher();
  armed = false;
  backgroundWanted = false;
  scrollerOf = null;
  setHistoryAnchorScroller(null);
  syncAnchorNeed();
}

/* A seleção atual toca a bolha (o `range` cruza o nó ou a âncora/o foco mora
   dentro dela). Sem seleção, sem janela ou sem `getSelection`, não toca. */
function lazySelectionTouches(el) {
  try {
    if (!el || typeof window === 'undefined' || typeof window.getSelection !== 'function') return false;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return false;
    for (let index = 0; index < selection.rangeCount; index += 1) {
      const range = selection.getRangeAt(index);
      if (range && typeof range.intersectsNode === 'function') {
        try {
          if (range.intersectsNode(el)) return true;
        } catch {
          /* `intersectsNode` estranha o nó solto: cai para o `contains`. */
        }
      }
      if (selection.anchorNode && el.contains(selection.anchorNode)) return true;
      if (selection.focusNode && el.contains(selection.focusNode)) return true;
      if (range && range.commonAncestorContainer && el.contains(range.commonAncestorContainer)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/* O `selectionchange` dispara no `document` (o `window` não o recebe em todos
   os Chromiums): o ouvinte vai no `document`, com volta ao `window`. */
function selectionTarget() {
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') return document;
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') return window;
  return null;
}

function dropLazySelectionWatcher() {
  if (!selectionWatcher) return;
  if (deferred.size !== 0) return;
  try {
    selectionTarget()?.removeEventListener('selectionchange', selectionWatcher);
  } catch {
    /* sair sem vigia: nada a limpar. */
  }
  selectionWatcher = null;
}

function flushDeferredLazyShells() {
  if (deferred.size === 0) {
    dropLazySelectionWatcher();
    return;
  }
  for (const el of [...deferred]) {
    if (!el || !el.isConnected) {
      deferred.delete(el);
      formats.delete(el);
      pending.delete(el);
      continue;
    }
    if (lazySelectionTouches(el)) continue;
    deferred.delete(el);
    formatLazyShell(el);
  }
  dropLazySelectionWatcher();
}

function ensureLazySelectionWatcher() {
  const target = selectionTarget();
  if (selectionWatcher || !target) return;
  selectionWatcher = () => {
    flushDeferredLazyShells();
  };
  target.addEventListener('selectionchange', selectionWatcher);
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('desk-conversation-changed', cancelLazyHistory);
  window.addEventListener('desk-busy', (event) => {
    const next = Boolean(/** @type {CustomEvent} */ (event)?.detail?.busy);
    if (next === tutorBusy) return;
    tutorBusy = next;
    if (!bgActive) return;
    if (tutorBusy) cancelScheduledSlice();
    else noteUserActivity();
  });
}

/**
 * O `message()` pergunta ao montar cada bolha do histórico.
 * @returns {boolean} ex.: if (deferLazyBubble()) return lazyShell(el, text, images, parent)
 */
export function deferLazyBubble() {
  return armed && HISTORY_LAZY_FORMAT_ENABLED === true;
}

function lazyObserver() {
  if (!observer) {
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        formatLazyShell(entry.target);
      }
    }, {root: null, rootMargin: HISTORY_LAZY_MARGIN, threshold: 0});
  }
  return observer;
}

/**
 * Registra a casca: o observador formata ao chegar perto da vista.
 * Sem `IntersectionObserver`, formata na hora (nunca deixa cru sem vigia).
 * @param {Element} el a bolha com o texto cru
 * @param {() => void} format pinta o rico (o mesmo caminho do desenho direto)
 * @returns {void}
 * @example watchLazyShell(el, () => updateMessage(el, el._raw, images))
 */
export function watchLazyShell(el, format) {
  if (!armed || typeof IntersectionObserver === 'undefined' || typeof format !== 'function') {
    if (typeof format === 'function') format();
    return;
  }
  el.setAttribute('data-lazy-shell', String(generation));
  formats.set(el, {gen: generation, format});
  pending.add(el);
  if (pending.size === 1) syncAnchorNeed();
  lazyObserver().observe(el);
}

/**
 * Formata uma casca agora. Com `useAnchor = true` (rolagem/observador), usa a
 * âncora de rolagem para o conteúdo acima da vista crescer sem mover o pixel
 * lido; com `useAnchor = false` (cauda inicial no `finishLazyHistory`, logo
 * antes de `applyChatScroll`), evita layouts síncronos seguidos na cauda.
 * @param {Element|null|undefined} el a bolha em casca
 * @param {boolean} useAnchor
 * @returns {boolean}
 */
function paintLazyShell(el, useAnchor) {
  /* Seleção dentro da casca: não formata agora — deixa pendente e tenta de
     novo quando a seleção sair (`selectionchange`, um ouvinte só). */
  if (el && lazySelectionTouches(el)) {
    deferred.add(el);
    ensureLazySelectionWatcher();
    return false;
  }
  const slot = el ? formats.get(el) : undefined;
  formats.delete(el);
  pending.delete(el);
  deferred.delete(el);
  if (el && observer && typeof observer.unobserve === 'function') observer.unobserve(el);
  if (deferred.size === 0) dropLazySelectionWatcher();
  if (!slot || !el.isConnected) {
    if (useAnchor) syncAnchorNeed();
    return false;
  }
  if (el.getAttribute('data-lazy-shell') == null) {
    if (useAnchor) syncAnchorNeed();
    return false;
  }
  if (Number(el.getAttribute('data-lazy-shell')) !== slot.gen || slot.gen !== generation) {
    if (useAnchor) syncAnchorNeed();
    return false;
  }
  const scroller = useAnchor && typeof scrollerOf === 'function' ? scrollerOf() : null;
  if (!scroller || typeof scroller.getBoundingClientRect !== 'function') {
    slot.format();
    el.removeAttribute('data-lazy-shell');
    if (useAnchor) syncAnchorNeed();
    if (bgActive && pending.size === 0) completeBackground(generation);
    return true;
  }
  /* A âncora mede o primeiro filho visível antes e depois; o delta de
     `scrollHeight` de uma vez só não via a altura real do `content-visibility`
     chegar no quadro seguinte (#118). */
  aroundHistoryLayout(scroller, () => slot.format(), el);
  el.removeAttribute('data-lazy-shell');
  syncAnchorNeed();
  if (bgActive && pending.size === 0) completeBackground(generation);
  return true;
}

/**
 * Formata uma casca agora, com a âncora de rolagem: o que estava acima da
 * vista cresce sem mover o pixel que o aluno lê. Fora da conversa (nó solto)
 * ou de outra geração, não faz nada.
 * @param {Element|null|undefined} el a bolha em casca
 * @returns {boolean} ex.: formatLazyShell(oldest) // true quando pintou
 */
export function formatLazyShell(el) {
  return paintLazyShell(el, true);
}

/**
 * Fecha o lote do `showHistory`: desarma (a bolha viva nunca é adiada) e pinta
 * o fim na hora — é o que abre primeiro. Entre `HISTORY_LAZY_SHORT_LIMIT` e
 * `HISTORY_LAZY_BACKGROUND_LIMIT`, o restante é formatado em fatias curtas de
 * baixo para cima depois que a conversa e o PDF pintam; acima de 200 fica só
 * com o observador.
 * @param {ParentNode|null|undefined} root o `#messages` recém-montado
 * @param {{budgetMs?: number, pauseMs?: number, pdfWaitLimitMs?: number, pdfPollMs?: number, now?: () => number, pdfPending?: () => boolean, waitMath?: () => Promise<unknown>, onBackgroundDone?: () => void}} [options]
 * @returns {{total: number, tail: number}} ex.: finishLazyHistory(box) // {total: 80, tail: 16}
 */
export function finishLazyHistory(root, options = {}) {
  armed = false;
  const wantBackground = backgroundWanted;
  backgroundWanted = false;
  import('./history-media.mjs').catch(() => {});
  if (!root || typeof root.querySelectorAll !== 'function') return {total: 0, tail: 0};
  const shells = [...root.querySelectorAll('.message[data-lazy-shell]')]
    .filter((el) => Number(el.getAttribute('data-lazy-shell')) === generation);
  const tailStart = Math.max(0, shells.length - HISTORY_LAZY_TAIL_BUBBLES);
  for (const el of shells.slice(tailStart)) paintLazyShell(el, false);
  const remaining = shells.slice(0, tailStart);
  syncAnchorNeed();
  if (wantBackground && remaining.length > 0) startBackground(root, remaining, options);
  return {total: shells.length, tail: Math.min(shells.length, HISTORY_LAZY_TAIL_BUBBLES)};
}


