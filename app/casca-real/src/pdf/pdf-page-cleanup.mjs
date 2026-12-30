// @ts-check
/* Liberação controlada dos dados internos de página do pdf.js (`page.cleanup()`):
   depois que o canvas já está na tela, as imagens XObject decodificadas e a
   lista de operadores continuam retidas em `PDFPageProxy` e no `RendererWorker`
   até `page.cleanup()` ser chamado. Em capas grandes e PDFs escaneados, isso
   segura 100–150+ MB parados.
   Este módulo coordena duas proteções:
   1. Empréstimos (`acquirePageLease`) por `(doc, pageNumber)`, compartilhados
      entre painéis, texto, busca, captura (`exportCanvas`) e prévia
      (`renderPeekPage`): `page.cleanup()` nunca corre contra trabalho ativo na
      mesma página.
   2. Limpeza em dois tempos (`createPageCleanupScheduler`): páginas fora da
      área visível soltam rápido (`PDF_CLEANUP_OFFSCREEN_MS`), mantendo o
      `<canvas>` intacto para rolagem de ida e volta; páginas visíveis esperam
      a pessoa parar de rolar/dar zoom (`PDF_CLEANUP_VISIBLE_MS`) para que zoom
      seguido reaproveite a imagem já decodificada sem redecodificar a cada passo. */

/** Atraso (ms) para soltar dados internos de páginas desenhadas fora da área visível. */
export const PDF_CLEANUP_OFFSCREEN_MS = 400;

/** Atraso (ms) após o fim de rolagem/zoom/render para soltar dados internos de páginas visíveis. */
export const PDF_CLEANUP_VISIBLE_MS = 1500;

/** @type {WeakMap<object, Map<number, number>>} */
const leasesByDoc = new WeakMap();

/**
 * Reserva uma página do documento durante operação ativa (desenho, texto,
 * busca, dobra, captura ou prévia). Devolve uma função idempotente para soltar.
 * @param {object | null | undefined} doc documento do pdf.js
 * @param {number} pageNumber página 1-based
 * @returns {() => void}
 * @example const release = acquirePageLease(doc, 1); try { ... } finally { release(); }
 */
export function acquirePageLease(doc, pageNumber) {
  if (!doc || typeof doc !== 'object') return () => {};
  let map = leasesByDoc.get(doc);
  if (!map) {
    map = new Map();
    leasesByDoc.set(doc, map);
  }
  map.set(pageNumber, (map.get(pageNumber) || 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = map.get(pageNumber) || 0;
    if (current <= 1) map.delete(pageNumber);
    else map.set(pageNumber, current - 1);
  };
}

/**
 * Indica se há operação ativa segurando `(doc, pageNumber)`.
 * @param {object | null | undefined} doc
 * @param {number} pageNumber
 * @returns {boolean}
 */
export function hasPageLease(doc, pageNumber) {
  if (!doc || typeof doc !== 'object') return false;
  return (leasesByDoc.get(doc)?.get(pageNumber) || 0) > 0;
}

/**
 * Chama `page.cleanup()` somente se ninguém segura empréstimo em `(doc, pageNumber)`.
 * @param {object | null | undefined} doc
 * @param {number} pageNumber
 * @param {{cleanup?: () => unknown} | null | undefined} page
 * @returns {boolean} `true` se `cleanup()` foi chamado
 */
export function cleanupPageIfIdle(doc, pageNumber, page) {
  if (!page || typeof page.cleanup !== 'function') return false;
  if (hasPageLease(doc, pageNumber)) return false;
  try {
    page.cleanup();
  } catch {
    /* página já destruída */
  }
  return true;
}

/**
 * Verifica se o elemento da página cruza a área visível atual do viewport.
 * Sem altura mensurável, trata como visível (mais conservador).
 * @param {{scrollTop: number, clientHeight: number} | null | undefined} box
 * @param {{offsetTop: number, offsetHeight: number} | null | undefined} el
 * @returns {boolean}
 */
export function isPageInViewport(box, el) {
  if (!box || !el || !(box.clientHeight > 0)) return true;
  const top = box.scrollTop;
  const bottom = top + box.clientHeight;
  return el.offsetTop + el.offsetHeight > top && el.offsetTop < bottom;
}

/**
 * Agendador de limpeza pós-desenho para um `PdfPanel`.
 * @param {{
 *   panel: any,
 *   getPanels?: () => any[],
 *   offscreenMs?: number,
 *   visibleMs?: number,
 *   now?: () => number,
 *   setTimer?: (fn: () => void, ms: number) => any,
 *   clearTimer?: (id: any) => void,
 * }} options
 */
export function createPageCleanupScheduler({
  panel,
  getPanels = () => [],
  offscreenMs = PDF_CLEANUP_OFFSCREEN_MS,
  visibleMs = PDF_CLEANUP_VISIBLE_MS,
  now = () => Date.now(),
  setTimer = (fn, ms) => {
    const id = setTimeout(fn, ms);
    /** @type {any} */ (id)?.unref?.();
    return id;
  },
  clearTimer = (id) => clearTimeout(id),
}) {
  /** @type {Map<number, number>} página 1-based -> instante em que terminou */
  const doneAt = new Map();
  /** @type {any} */
  let timer = null;
  let lastActivityAt = 0;

  function clearScheduled() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }

  function arm(delayMs) {
    clearScheduled();
    if (!panel.drawnPages?.size) return;
    timer = setTimer(() => {
      timer = null;
      sweepNow();
    }, Math.max(0, Math.ceil(delayMs)));
  }

  /** Registra interação do usuário (rolagem, zoom, giro, resize, render): adia a limpeza das páginas visíveis. */
  function touch() {
    lastActivityAt = now();
    if (panel.drawnPages?.size) schedule();
  }

  /** Indica se este painel interagiu recentemente ou tem render ativo na página `n`. */
  function isBusyFor(n, at = now()) {
    if (panel.renderTasks?.has(n)) return true;
    const el = panel.pageEls?.[n - 1];
    if (el?.dataset?.rendering) return true;
    if (panel.zoomTimer != null || panel.resizeTimer != null) return true;
    if (at - lastActivityAt < visibleMs) {
      const box = panel.q?.('.pdf-viewport');
      if (isPageInViewport(box, el)) return true;
    }
    return false;
  }

  /** Marca a página `n` como pronta para limpeza após o prazo de repouso. */
  function markDone(n) {
    doneAt.set(n, now());
    schedule();
  }

  function forget(n) {
    doneAt.delete(n);
    if (!panel.drawnPages?.size) clearScheduled();
  }

  function cancel() {
    clearScheduled();
    doneAt.clear();
  }

  function schedule() {
    const doc = panel.doc;
    if (!doc || !panel.drawnPages?.size) {
      clearScheduled();
      return;
    }
    const at = now();
    const box = panel.q?.('.pdf-viewport');
    let nextWait = Infinity;
    for (const n of panel.drawnPages.keys()) {
      const finished = doneAt.get(n);
      if (finished === undefined) continue;
      const el = panel.pageEls?.[n - 1];
      const visible = isPageInViewport(box, el);
      const wait = visible ? visibleMs : offscreenMs;
      const since = Math.max(finished, lastActivityAt);
      const remaining = since + wait - at;
      if (remaining < nextWait) nextWait = remaining;
    }
    if (Number.isFinite(nextWait)) arm(Math.max(0, nextWait));
  }

  /** Executa a varredura de limpeza para páginas cujo prazo já venceu e que não têm corrida ativa. */
  function sweepNow() {
    clearScheduled();
    const doc = panel.doc;
    if (!doc || !panel.drawnPages?.size) return 0;
    const at = now();
    const box = panel.q?.('.pdf-viewport');
    const others = (getPanels() || []).filter((other) => other && other !== panel && other.doc === doc);
    let cleaned = 0;
    let nextWait = Infinity;
    for (const [n, page] of [...panel.drawnPages.entries()]) {
      const finished = doneAt.get(n);
      if (finished === undefined) continue;
      const el = panel.pageEls?.[n - 1];
      const visible = isPageInViewport(box, el);
      const busyHere = panel.renderTasks?.has(n) || !!el?.dataset?.rendering || hasPageLease(doc, n);
      const busyOther = others.some((other) => other.renderTasks?.has(n) || other._pageCleanup?.isBusyFor?.(n, at));
      if (busyHere || busyOther) {
        nextWait = Math.min(nextWait, visible ? visibleMs : offscreenMs);
        continue;
      }
      const wait = visible ? visibleMs : offscreenMs;
      const since = Math.max(finished, lastActivityAt);
      const remaining = since + wait - at;
      if (remaining > 0) {
        nextWait = Math.min(nextWait, remaining);
        continue;
      }
      panel.drawnPages.delete(n);
      doneAt.delete(n);
      for (const other of others) {
        other.drawnPages?.delete(n);
        other._pageCleanup?.forget?.(n);
      }
      if (cleanupPageIfIdle(doc, n, page)) cleaned++;
    }
    if (panel.drawnPages.size && Number.isFinite(nextWait)) arm(nextWait);
    return cleaned;
  }

  return {touch, markDone, forget, cancel, schedule, sweepNow, isBusyFor};
}
