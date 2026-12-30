// @ts-check
/* Etapa A2: liberação pós-desenho de imagens e listas de operadores do pdf.js
   (`page.cleanup()`), sem corrida com renderTasks, texto, busca, dobra, captura
   ou outro painel no mesmo documento, e protegendo zoom seguido / ida e volta. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PDF_CLEANUP_OFFSCREEN_MS,
  PDF_CLEANUP_VISIBLE_MS,
  acquirePageLease,
  cleanupPageIfIdle,
  createPageCleanupScheduler,
  hasPageLease,
} from '../casca-real/src/pdf/pdf-page-cleanup.mjs';

function makeClock() {
  let nowMs = 1000;
  let nextId = 1;
  /** @type {Map<number, {at: number, fn: () => void}>} */
  const timers = new Map();
  return {
    now: () => nowMs,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, {at: nowMs + ms, fn});
      return id;
    },
    clearTimer: (id) => { timers.delete(id); },
    advance(ms) {
      const target = nowMs + ms;
      while (true) {
        let earliestId = null;
        let earliest = Infinity;
        for (const [id, entry] of timers) {
          if (entry.at <= target && entry.at < earliest) {
            earliest = entry.at;
            earliestId = id;
          }
        }
        if (earliestId === null) break;
        const entry = timers.get(earliestId);
        timers.delete(earliestId);
        nowMs = entry.at;
        entry.fn();
      }
      nowMs = target;
    },
    pendingCount: () => timers.size,
  };
}

function makeFakePanel(doc, box, pageHeights = [800, 800, 800, 800]) {
  let top = 0;
  const pageEls = pageHeights.map((h) => {
    const el = {offsetTop: top, offsetHeight: h, dataset: {}, canvas: {width: 600, height: h}};
    top += h;
    return el;
  });
  return {
    doc,
    renderTasks: new Map(),
    drawnPages: new Map(),
    pageEls,
    zoomTimer: null,
    resizeTimer: null,
    q: () => box,
  };
}

function makePage(cleanups, n) {
  return {cleanup() { cleanups.push(n); }};
}

test('páginas fora da vista soltam em PDF_CLEANUP_OFFSCREEN_MS e visíveis só após PDF_CLEANUP_VISIBLE_MS, mantendo os canvases', () => {
  const clock = makeClock();
  const doc = {};
  const box = {scrollTop: 0, clientHeight: 800};
  const panel = makeFakePanel(doc, box);
  const cleanups = [];
  const sched = createPageCleanupScheduler({panel, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer});

  panel.drawnPages.set(1, makePage(cleanups, 1));
  panel.drawnPages.set(2, makePage(cleanups, 2));
  panel.drawnPages.set(3, makePage(cleanups, 3));
  sched.touch();
  sched.markDone(1);
  sched.markDone(2);
  sched.markDone(3);

  clock.advance(PDF_CLEANUP_OFFSCREEN_MS - 1);
  assert.deepEqual(cleanups, [], 'antes do prazo nada é solto');

  clock.advance(1);
  assert.deepEqual(cleanups.sort((a, b) => a - b), [2, 3], 'páginas fora da vista soltam primeiro');
  assert.ok(panel.drawnPages.has(1), 'página visível segue retida para zoom imediato');
  assert.equal(panel.pageEls[1].canvas.width, 600, 'canvas fora da vista permanece no DOM para ida e volta');

  clock.advance(PDF_CLEANUP_VISIBLE_MS - PDF_CLEANUP_OFFSCREEN_MS - 1);
  assert.deepEqual(cleanups.sort((a, b) => a - b), [2, 3], 'página visível ainda dentro da janela de repouso');

  clock.advance(1);
  assert.deepEqual(cleanups.sort((a, b) => a - b), [1, 2, 3], 'após repouso, página visível também solta');
  assert.equal(panel.drawnPages.size, 0);
  assert.equal(panel.pageEls[0].canvas.width, 600, 'canvas da página visível nunca é zerado pelo cleanup');
});

test('zoom seguido reinicia o prazo de repouso e evita redecodificar no meio da sequência', () => {
  const clock = makeClock();
  const doc = {};
  const box = {scrollTop: 0, clientHeight: 800};
  const panel = makeFakePanel(doc, box);
  const cleanups = [];
  const sched = createPageCleanupScheduler({panel, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer});

  panel.drawnPages.set(1, makePage(cleanups, 1));
  sched.touch();
  sched.markDone(1);

  for (let passo = 0; passo < 5; passo++) {
    clock.advance(600);
    assert.deepEqual(cleanups, [], `passo ${passo}: zoom seguido não solta a página visível`);
    sched.touch();
  }
  clock.advance(PDF_CLEANUP_VISIBLE_MS);
  assert.deepEqual(cleanups, [1], 'só solta depois de parar o zoom pelo prazo inteiro');
});

test('empréstimo ativo (render, texto, busca, captura ou prévia) impede cleanup concorrente até soltar', () => {
  const clock = makeClock();
  const doc = {};
  const box = {scrollTop: 0, clientHeight: 800};
  const panel = makeFakePanel(doc, box);
  const cleanups = [];
  const sched = createPageCleanupScheduler({panel, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer});

  const page1 = makePage(cleanups, 1);
  panel.drawnPages.set(1, page1);
  sched.markDone(1);

  const releaseSearch = acquirePageLease(doc, 1);
  const releaseExport = acquirePageLease(doc, 1);
  assert.equal(hasPageLease(doc, 1), true);
  assert.equal(cleanupPageIfIdle(doc, 1, page1), false, 'cleanup direto recusa enquanto há empréstimo');

  clock.advance(PDF_CLEANUP_VISIBLE_MS + 100);
  assert.deepEqual(cleanups, [], 'agendador não limpa página com empréstimo ativo');

  releaseSearch();
  assert.equal(hasPageLease(doc, 1), true, 'segundo empréstimo ainda protege a página');
  assert.equal(cleanupPageIfIdle(doc, 1, page1), false);

  releaseExport();
  assert.equal(hasPageLease(doc, 1), false);

  clock.advance(PDF_CLEANUP_VISIBLE_MS);
  assert.deepEqual(cleanups, [1], 'assim que todos os empréstimos soltam, a próxima varredura limpa');
});

test('dois painéis no mesmo documento não derrubam a página enquanto o outro ainda está ativo nela', () => {
  const clock = makeClock();
  const doc = {};
  const boxA = {scrollTop: 1600, clientHeight: 800}; // pág 3 visível; pág 1 fora da vista
  const boxB = {scrollTop: 0, clientHeight: 800};    // pág 1 visível no painel B!
  const panelA = makeFakePanel(doc, boxA);
  const panelB = makeFakePanel(doc, boxB);
  const cleanups = [];
  const panels = [panelA, panelB];
  const schedA = createPageCleanupScheduler({panel: panelA, getPanels: () => panels, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer});
  const schedB = createPageCleanupScheduler({panel: panelB, getPanels: () => panels, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer});
  panelA._pageCleanup = schedA;
  panelB._pageCleanup = schedB;

  const page1 = makePage(cleanups, 1);
  panelA.drawnPages.set(1, page1);
  panelB.drawnPages.set(1, page1);
  schedA.markDone(1);
  schedB.touch();
  schedB.markDone(1);

  clock.advance(PDF_CLEANUP_OFFSCREEN_MS);
  assert.deepEqual(cleanups, [], 'painel A (onde pág 1 está fora da vista) não limpa enquanto painel B a usa');

  clock.advance(PDF_CLEANUP_VISIBLE_MS);
  assert.deepEqual(cleanups, [1], 'quando ambos entram em repouso, a página limpa uma vez');
  assert.equal(panelA.drawnPages.size, 0);
  assert.equal(panelB.drawnPages.size, 0);
});

test('cancel() desarma temporizadores pendentes (fechar aba ou destruir painel não vaza timer)', () => {
  const clock = makeClock();
  const doc = {};
  const box = {scrollTop: 0, clientHeight: 800};
  const panel = makeFakePanel(doc, box);
  const cleanups = [];
  const sched = createPageCleanupScheduler({panel, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer});

  panel.drawnPages.set(1, makePage(cleanups, 1));
  sched.markDone(1);
  assert.equal(clock.pendingCount(), 1);
  sched.cancel();
  assert.equal(clock.pendingCount(), 0);
  clock.advance(PDF_CLEANUP_VISIBLE_MS * 2);
  assert.deepEqual(cleanups, []);
});
