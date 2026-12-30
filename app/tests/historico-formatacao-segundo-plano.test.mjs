// @ts-check
/* Regressões da formatação preguiçosa em segundo plano (#desempenho):
   - Corte de 24 mensagens, cauda imediata de 16 bolhas e teto de 200 (acima de
     200 não formata em segundo plano para preservar memória).
   - Ordem de baixo para cima em fatias curtas (~6 ms; 1 bolha por fatia quando
     pesada), cedendo a vez com e sem `requestIdleCallback` (WebKit).
   - Espera a conversa pintar e o PDF visível terminar a primeira página (com
     teto de segurança) e aguarda o KaTeX se houver `.math-loading`.
   - Pausa durante rolagem do aluno (sem pausar na rolagem própria da âncora),
     digitação/IME, seleção de texto/ponteiro e escrita do tutor (`desk-busy`),
     retomando depois.
   - Cancelamento por troca de sessão/matéria (`desk-conversation-changed` /
     `cancelLazyHistory` / novo `beginLazyHistory`) sem vazamento de ouvintes
     nem timers.
   - Salto zero na âncora de `history-scroll-anchor.mjs`: preso no fim continua
     preso no fim (crescimento e encolhimento com clamp), no meio mantém o
     pixel lido e no topo fica em 0.
   - `beforeprint` formata o restante antes de imprimir e `mensagens-rolagem-shim`
     espera `data-lazy-bg` sair antes de aquecer alturas no WebKit. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, lerParagrafosDoHtml, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';
import * as msgsShim from '../casca-real/mensagens-rolagem-shim.mjs';

registrarGanchoNodeModules();
const documento = /** @type {any} */ (instalarDomRenderer());
lerParagrafosDoHtml();
instalarDeskFake();

/* `instalarDomRenderer` deixa `window.addEventListener/dispatchEvent` como
   no-op; este teste exercita os eventos reais `desk-busy`,
   `desk-conversation-changed`, `blur` e `beforeprint` no `window`. */
const winListenersReal = new Map();
window.addEventListener = /** @type {any} */ ((/** @type {string} */ tipo, /** @type {Function} */ fn) => {
  let set = winListenersReal.get(tipo);
  if (!set) { set = new Set(); winListenersReal.set(tipo, set); }
  set.add(fn);
});
window.removeEventListener = /** @type {any} */ ((/** @type {string} */ tipo, /** @type {Function} */ fn) => {
  winListenersReal.get(tipo)?.delete(fn);
});
window.dispatchEvent = /** @type {any} */ ((/** @type {any} */ ev) => {
  for (const fn of [...(winListenersReal.get(ev?.type) || [])]) fn(ev);
  return true;
});

const {
  HISTORY_LAZY_SHORT_LIMIT,
  HISTORY_LAZY_BACKGROUND_LIMIT,
  HISTORY_LAZY_TAIL_BUBBLES,
  HISTORY_LAZY_SLICE_BUDGET_MS,
  shouldDeferHistory,
  shouldBackgroundFormatHistory,
  beginLazyHistory,
  watchLazyShell,
  finishLazyHistory,
  formatLazyShell,
  cancelLazyHistory,
  lazyStats,
} = await import('../casca-real/src/history/history-format-lazy.mjs');
const {
  aroundHistoryLayout,
  isHistoryOwnScroll,
  noteHistoryOwnScroll,
  pinnedAtBottom,
  setHistoryAnchorScroller,
  setHistoryAnchorWanted,
  stopHistoryAnchor,
} = await import('../casca-real/src/history/history-scroll-anchor.mjs');
const {searchEntries} = await import('../casca-real/src/chat/chat-search.mjs');
const {pickMessageBubble} = await import('../casca-real/src/chat/reveal-message.mjs');
const {message} = await import('../casca-real/src/chat/chat-message-view.mjs');

const esperar = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));

/** Cria lista com alturas físicas e comportamento real de clamp do `scrollTop`. */
function criarCenarioLista(/** @type {number[]} */ alturasIniciais, alturaVista = 600) {
  let scrollTop = 0;
  let overflowAnchor = '';
  /** @type {any[]} */
  const filhos = [];
  const alturaTotal = () => filhos.reduce((soma, el) => soma + el._altura, 0);
  const clampScroll = () => {
    const max = Math.max(0, alturaTotal() - alturaVista);
    if (scrollTop > max) scrollTop = max;
    if (scrollTop < 0) scrollTop = 0;
  };
  /** @type {any} */
  const root = {
    id: 'messages',
    clientWidth: 400,
    clientHeight: alturaVista,
    children: filhos,
    _attrs: new Map(),
    setAttribute(/** @type {string} */ k, /** @type {string} */ v) { this._attrs.set(k, v); },
    getAttribute(/** @type {string} */ k) { return this._attrs.has(k) ? this._attrs.get(k) : null; },
    hasAttribute(/** @type {string} */ k) { return this._attrs.has(k); },
    removeAttribute(/** @type {string} */ k) { this._attrs.delete(k); },
    querySelector: (/** @type {string} */ sel) => (sel === '.math-loading' ? filhos.find((el) => el._mathLoading) || null : null),
    querySelectorAll: (/** @type {string} */ sel) => {
      if (sel === '.message[data-lazy-shell]') return filhos.filter((el) => el._attrs.has('data-lazy-shell'));
      return [];
    },
    get scrollHeight() { return alturaTotal(); },
    get scrollTop() { return scrollTop; },
    set scrollTop(valor) {
      const max = Math.max(0, alturaTotal() - alturaVista);
      scrollTop = Math.max(0, Math.min(Number(valor) || 0, max));
    },
    style: {
      get overflowAnchor() { return overflowAnchor; },
      set overflowAnchor(v) { overflowAnchor = v; },
    },
    getBoundingClientRect: () => ({top: 0, bottom: alturaVista, left: 0, right: 400, width: 400, height: alturaVista}),
  };

  for (let i = 0; i < alturasIniciais.length; i += 1) {
    /** @type {any} */
    const el = {
      index: i,
      isConnected: true,
      _altura: alturasIniciais[i],
      _mathLoading: false,
      _attrs: new Map(),
      setAttribute(/** @type {string} */ k, /** @type {string} */ v) { this._attrs.set(k, v); },
      getAttribute(/** @type {string} */ k) { return this._attrs.has(k) ? this._attrs.get(k) : null; },
      hasAttribute(/** @type {string} */ k) { return this._attrs.has(k); },
      removeAttribute(/** @type {string} */ k) { this._attrs.delete(k); },
      querySelector: (/** @type {string} */ sel) => (sel === '.math-loading' && el._mathLoading ? {} : null),
      contains: () => false,
      setAltura(/** @type {number} */ nova) {
        el._altura = nova;
        clampScroll();
      },
      getBoundingClientRect() {
        let topo = 0;
        for (let k = 0; k < i; k += 1) topo += filhos[k]._altura;
        const top = topo - scrollTop;
        return {top, bottom: top + el._altura, left: 0, right: 400, width: 400, height: el._altura};
      },
    };
    filhos.push(el);
  }
  return {root, filhos, scroller: root};
}

/** Instala IO + rAF previsível em testes e devolve função de restauração + contagem de ouvintes. */
function instalarAmbienteTeste({comIdle = false} = {}) {
  const origQuerySelector = documento.querySelector.bind(documento);
  const origIO = globalThis.IntersectionObserver;
  const origRaf = globalThis.requestAnimationFrame;
  const origCancelRaf = globalThis.cancelAnimationFrame;
  const origIdle = globalThis.requestIdleCallback;
  const origCancelIdle = globalThis.cancelIdleCallback;
  const origGetSelection = window.getSelection;
  const origDocAdd = documento.addEventListener.bind(documento);
  const origDocRemove = documento.removeEventListener.bind(documento);
  const origWinAdd = window.addEventListener.bind(window);
  const origWinRemove = window.removeEventListener.bind(window);

  /** @type {Map<string, Set<Function>>} */
  const docOuvintes = new Map();
  /** @type {Map<string, Set<Function>>} */
  const winOuvintes = new Map();
  const registrar = (/** @type {Map<string, Set<Function>>} */ mapa, /** @type {string} */ tipo, /** @type {Function} */ fn) => {
    let set = mapa.get(tipo);
    if (!set) { set = new Set(); mapa.set(tipo, set); }
    set.add(fn);
  };
  const remover = (/** @type {Map<string, Set<Function>>} */ mapa, /** @type {string} */ tipo, /** @type {Function} */ fn) => {
    mapa.get(tipo)?.delete(fn);
  };
  documento.addEventListener = (/** @type {string} */ tipo, /** @type {any} */ fn, /** @type {any} */ opt) => {
    registrar(docOuvintes, tipo, fn);
    return origDocAdd(tipo, fn, opt);
  };
  documento.removeEventListener = (/** @type {string} */ tipo, /** @type {any} */ fn, /** @type {any} */ opt) => {
    remover(docOuvintes, tipo, fn);
    return origDocRemove(tipo, fn, opt);
  };
  window.addEventListener = (/** @type {string} */ tipo, /** @type {any} */ fn, /** @type {any} */ opt) => {
    registrar(winOuvintes, tipo, fn);
    return origWinAdd(tipo, fn, opt);
  };
  window.removeEventListener = (/** @type {string} */ tipo, /** @type {any} */ fn, /** @type {any} */ opt) => {
    remover(winOuvintes, tipo, fn);
    return origWinRemove(tipo, fn, opt);
  };

  let nextId = 1;
  /** @type {Map<number, any>} */
  const rafTimers = new Map();
  globalThis.IntersectionObserver = /** @type {any} */ (class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  globalThis.requestAnimationFrame = /** @type {any} */ ((/** @type {Function} */ cb) => {
    const id = nextId++;
    const t = setTimeout(() => { rafTimers.delete(id); cb(Date.now()); }, 1);
    rafTimers.set(id, t);
    return id;
  });
  globalThis.cancelAnimationFrame = /** @type {any} */ ((/** @type {number} */ id) => {
    const t = rafTimers.get(id);
    if (t) { clearTimeout(t); rafTimers.delete(id); }
  });
  if (!comIdle) {
    globalThis.requestIdleCallback = /** @type {any} */ (undefined);
    globalThis.cancelIdleCallback = /** @type {any} */ (undefined);
  }
  let selecaoAtual = {rangeCount: 0, isCollapsed: true, getRangeAt: () => null, toString: () => ''};
  window.getSelection = /** @type {any} */ (() => selecaoAtual);

  const contarOuvintes = () => {
    let total = 0;
    for (const set of docOuvintes.values()) total += set.size;
    for (const set of winOuvintes.values()) total += set.size;
    return total;
  };
  const setSelecao = (/** @type {any} */ s) => { selecaoAtual = s; };
  const restaurar = () => {
    cancelLazyHistory();
    window.dispatchEvent(new CustomEvent('desk-busy', {detail: {busy: false}}));
    for (const t of rafTimers.values()) clearTimeout(t);
    rafTimers.clear();
    documento.querySelector = origQuerySelector;
    documento.addEventListener = origDocAdd;
    documento.removeEventListener = origDocRemove;
    window.addEventListener = origWinAdd;
    window.removeEventListener = origWinRemove;
    globalThis.IntersectionObserver = origIO;
    globalThis.requestAnimationFrame = origRaf;
    globalThis.cancelAnimationFrame = origCancelRaf;
    globalThis.requestIdleCallback = origIdle;
    globalThis.cancelIdleCallback = origCancelIdle;
    window.getSelection = origGetSelection;
  };
  return {contarOuvintes, setSelecao, restaurar};
}

test('limites: <=24 direto, 25..200 cauda de 16 + segundo plano, >200 só cauda de 16 sem segundo plano', () => {
  assert.equal(HISTORY_LAZY_SHORT_LIMIT, 24);
  assert.equal(HISTORY_LAZY_TAIL_BUBBLES, 16);
  assert.equal(HISTORY_LAZY_BACKGROUND_LIMIT, 200);
  assert.equal(HISTORY_LAZY_SLICE_BUDGET_MS, 6);

  assert.equal(shouldDeferHistory(24), false);
  assert.equal(shouldBackgroundFormatHistory(24), false);
  assert.equal(shouldDeferHistory(25), true);
  assert.equal(shouldBackgroundFormatHistory(25), true);
  assert.equal(shouldDeferHistory(80), true);
  assert.equal(shouldBackgroundFormatHistory(80), true);
  assert.equal(shouldDeferHistory(200), true);
  assert.equal(shouldBackgroundFormatHistory(200), true);
  assert.equal(shouldDeferHistory(201), true);
  assert.equal(shouldBackgroundFormatHistory(201), false);
  assert.equal(shouldDeferHistory(5000), true);
  assert.equal(shouldBackgroundFormatHistory(5000), false);
});

test('acima de 200 mensagens não dispara segundo plano (comportamento antigo preservado)', async () => {
  const env = instalarAmbienteTeste();
  try {
    const {root, filhos, scroller} = criarCenarioLista(Array.from({length: 220}, () => 160));
    const origQs = documento.querySelector.bind(documento);
    documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? root : origQs(sel));
    const formatados = [];
    beginLazyHistory(220, () => scroller);
    for (const el of filhos) watchLazyShell(el, () => { formatados.push(el.index); });
    const resumo = finishLazyHistory(root);
    assert.equal(resumo.total, 220);
    assert.equal(resumo.tail, 16);
    assert.equal(formatados.length, 16);
    assert.equal(lazyStats().backgroundActive, false);
    assert.equal(root.hasAttribute('data-lazy-bg'), false);
    assert.equal(env.contarOuvintes(), 0, 'nenhum ouvinte de pausa instalado acima de 200');
    await esperar(40);
    assert.equal(formatados.length, 16, 'nenhuma bolha extra formatada sozinha acima de 200');
  } finally {
    env.restaurar();
  }
});

test('ordem de baixo para cima, fatias curtas (<=6 ms e 1 bolha pesada por fatia) sem requestIdleCallback (WebKit)', async () => {
  const env = instalarAmbienteTeste({comIdle: false});
  try {
    const {root, filhos, scroller} = criarCenarioLista(Array.from({length: 30}, () => 160));
    const origQs = documento.querySelector.bind(documento);
    documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? root : origQs(sel));
    scroller.scrollTop = scroller.scrollHeight;

    let clock = 1000;
    /** @type {number[]} */
    const ordemBg = [];
    /** @type {number[][]} */
    const fatias = [];
    /** @type {number[]|null} */
    let fatiaAtual = null;

    beginLazyHistory(30, () => scroller);
    for (const el of filhos) {
      watchLazyShell(el, () => {
        if (el.index >= 14) return; // cauda imediata (14..29)
        ordemBg.push(el.index);
        if (!fatiaAtual) {
          fatiaAtual = [];
          fatias.push(fatiaAtual);
          queueMicrotask(() => { fatiaAtual = null; });
        }
        fatiaAtual.push(el.index);
        // Bolhas pares são pesadas (10 ms > 6 ms -> 1 por fatia); ímpares leves (2 ms).
        clock += el.index % 2 === 0 ? 10 : 2;
      });
    }

    let concluiu = false;
    let aquecerChamado = 0;
    documento.__shimMensagensRolagemCiclo = {aquecerDepois: () => { aquecerChamado += 1; }};
    const terminado = new Promise((ok) => {
      finishLazyHistory(root, {
        now: () => clock,
        budgetMs: 6,
        pdfPending: () => false,
        onBackgroundDone: () => { concluiu = true; ok(undefined); },
      });
    });

    assert.equal(lazyStats().backgroundActive, true);
    assert.equal(root.hasAttribute('data-lazy-bg'), true);
    await terminado;

    assert.equal(concluiu, true);
    assert.deepEqual(ordemBg, [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0], 'formata de baixo para cima');
    assert.ok(fatias.length >= 6, `esperado várias fatias curtas (obteve ${fatias.length})`);
    for (const f of fatias) {
      if (f[0] % 2 === 0) assert.equal(f.length, 1, `bolha pesada (${f[0]}) ocupa sozinha a fatia`);
      assert.ok(f.length <= 3, `fatia curta: ${JSON.stringify(f)}`);
    }
    assert.equal(lazyStats().pending, 0);
    assert.equal(lazyStats().backgroundActive, false);
    assert.equal(root.hasAttribute('data-lazy-bg'), false);
    assert.equal(env.contarOuvintes(), 0, 'todos os ouvintes removidos ao concluir');
    assert.equal(aquecerChamado, 1, 'aciona aquecimento de alturas WebKit ao terminar');
  } finally {
    delete documento.__shimMensagensRolagemCiclo;
    env.restaurar();
  }
});

test('caminho com requestIdleCallback (Chromium/WebView2) respeita timeRemaining e cede quando sem folga', async () => {
  const env = instalarAmbienteTeste({comIdle: true});
  const idleCalls = [];
  let idleId = 1;
  /** @type {Map<number, any>} */
  const idleTimers = new Map();
  let remSeq = [0.5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4];
  globalThis.requestIdleCallback = /** @type {any} */ ((/** @type {Function} */ cb) => {
    const id = idleId++;
    idleCalls.push(id);
    const rem = remSeq.length ? remSeq.shift() : 6;
    const t = setTimeout(() => {
      idleTimers.delete(id);
      cb({didTimeout: false, timeRemaining: () => rem});
    }, 1);
    idleTimers.set(id, t);
    return id;
  });
  globalThis.cancelIdleCallback = /** @type {any} */ ((/** @type {number} */ id) => {
    const t = idleTimers.get(id);
    if (t) { clearTimeout(t); idleTimers.delete(id); }
  });
  try {
    const {root, filhos, scroller} = criarCenarioLista(Array.from({length: 26}, () => 160));
    const origQs = documento.querySelector.bind(documento);
    documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? root : origQs(sel));
    let clock = 0;
    /** @type {number[]} */
    const ordem = [];
    beginLazyHistory(26, () => scroller);
    for (const el of filhos) {
      watchLazyShell(el, () => {
        if (el.index < 10) { ordem.push(el.index); clock += 5; }
      });
    }
    await new Promise((ok) => {
      finishLazyHistory(root, {now: () => clock, budgetMs: 6, pdfPending: () => false, onBackgroundDone: () => ok(undefined)});
    });
    assert.deepEqual(ordem, [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    assert.ok(idleCalls.length >= 11, 'pulou o primeiro tick sem folga (0.5 ms) e usou requestIdleCallback');
  } finally {
    for (const t of idleTimers.values()) clearTimeout(t);
    env.restaurar();
  }
});

test('espera a primeira página do PDF visível pintar e também aguarda KaTeX antes de continuar', async () => {
  const env = instalarAmbienteTeste();
  try {
    const {root, filhos, scroller} = criarCenarioLista(Array.from({length: 26}, () => 160));
    const origQs = documento.querySelector.bind(documento);
    documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? root : origQs(sel));
    let pdfAindaPendente = true;
    let mathLiberado = false;
    /** @type {Function|null} */
    let liberarMath = null;
    const ordem = [];

    beginLazyHistory(26, () => scroller);
    for (const el of filhos) {
      watchLazyShell(el, () => {
        if (el.index < 10) ordem.push(el.index);
        if (el.index === 9 && !mathLiberado) el._mathLoading = true;
      });
    }
    const fim = new Promise((ok) => {
      finishLazyHistory(root, {
        pdfPending: () => pdfAindaPendente,
        pdfPollMs: 10,
        pdfWaitLimitMs: 1000,
        waitMath: () => new Promise((res) => { liberarMath = () => { mathLiberado = true; filhos[9]._mathLoading = false; res(undefined); }; }),
        onBackgroundDone: () => ok(undefined),
      });
    });

    await esperar(35);
    assert.deepEqual(ordem, [], 'não formata nada enquanto o PDF visível não pintou a primeira página');

    pdfAindaPendente = false;
    // Espera a primeira bolha, não um prazo fixo (o relógio do Windows atrasa); depois, tempo de sobra para a 8 furar a fila.
    for (let i = 0; i < 400 && !ordem.length; i++) await esperar(1);
    await esperar(40);
    assert.deepEqual(ordem, [9], 'ao encontrar .math-loading na bolha 9, aguarda o KaTeX antes da 8');
    assert.ok(liberarMath, 'waitMath foi chamado');

    liberarMath();
    await fim;
    assert.deepEqual(ordem, [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
  } finally {
    env.restaurar();
  }
});

test('pausa durante rolagem, digitação, IME, seleção e escrita do tutor (desk-busy), retomando depois', async () => {
  const env = instalarAmbienteTeste();
  try {
    const {root, filhos, scroller} = criarCenarioLista(Array.from({length: 30}, () => 160));
    const origQs = documento.querySelector.bind(documento);
    documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? root : origQs(sel));
    scroller.scrollTop = scroller.scrollHeight;

    const formatadosBg = [];
    beginLazyHistory(30, () => scroller);
    for (const el of filhos) {
      watchLazyShell(el, () => { if (el.index < 14) formatadosBg.push(el.index); });
    }

    // 1. Tutor ocupado (desk-busy: true) segura antes mesmo da primeira fatia.
    window.dispatchEvent(new CustomEvent('desk-busy', {detail: {busy: true}}));
    const terminado = new Promise((ok) => {
      finishLazyHistory(root, {
        budgetMs: 0, // 1 bolha por fatia para testar cada pausa no meio
        pauseMs: 35,
        pdfPending: () => false,
        onBackgroundDone: () => ok(undefined),
      });
    });
    await esperar(35);
    assert.equal(formatadosBg.length, 0, 'tutor escrevendo (desk-busy) pausa o segundo plano');

    // 2. Seleção ativa mantém pausado mesmo depois de o tutor terminar.
    env.setSelecao({rangeCount: 1, isCollapsed: false, getRangeAt: () => ({collapsed: false}), toString: () => 'trecho'});
    window.dispatchEvent(new CustomEvent('desk-busy', {detail: {busy: false}}));
    await esperar(55);
    assert.equal(formatadosBg.length, 0, 'seleção não-colapsada mantém pausado');

    // 3. Seleção sai -> retoma; durante digitação (keydown/input/composition) volta a pausar.
    env.setSelecao({rangeCount: 0, isCollapsed: true, getRangeAt: () => null, toString: () => ''});
    documento.dispatchEvent(new Event('selectionchange'));
    // O relógio do Windows anda de 15 em 15 ms: espera a primeira bolha, não um prazo fixo.
    for (let i = 0; i < 400 && !formatadosBg.length; i++) await esperar(1);
    const aposSelecao = formatadosBg.length;
    assert.ok(aposSelecao > 0 && aposSelecao < 14, `retomou após limpar seleção (${aposSelecao})`);

    documento.dispatchEvent(new Event('compositionstart'));
    const duranteIme = formatadosBg.length;
    await esperar(55);
    assert.equal(formatadosBg.length, duranteIme, 'composição IME segura sem avançar');
    documento.dispatchEvent(new Event('compositionend'));
    documento.dispatchEvent(new Event('keydown'));
    await esperar(15);
    assert.equal(formatadosBg.length, duranteIme, 'digitação segura durante a janela de calma');

    // 4. Rolagem do aluno (wheel) segura; rolagem própria (noteHistoryOwnScroll) NÃO pausa.
    documento.dispatchEvent(new Event('wheel'));
    await esperar(20);
    assert.equal(formatadosBg.length, duranteIme, 'wheel segura o segundo plano');

    // 5. Parou de interagir -> retoma e conclui tudo (e scroll próprio não trava).
    noteHistoryOwnScroll(scroller.scrollTop);
    documento.dispatchEvent(Object.assign(new Event('scroll'), {target: scroller}));
    await terminado;
    assert.equal(formatadosBg.length, 14, 'retoma e termina todas as 14 bolhas restantes');
  } finally {
    env.restaurar();
  }
});

test('trocar de sessão ou matéria no meio cancela trabalho pendente sem vazamento', async () => {
  const env = instalarAmbienteTeste();
  try {
    const {root, filhos, scroller} = criarCenarioLista(Array.from({length: 40}, () => 160));
    const origQs = documento.querySelector.bind(documento);
    documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? root : origQs(sel));

    const formatadosBg = [];
    beginLazyHistory(40, () => scroller);
    for (const el of filhos) {
      watchLazyShell(el, () => { if (el.index < 24) formatadosBg.push(el.index); });
    }
    finishLazyHistory(root, {budgetMs: 0, pauseMs: 20, pdfPending: () => false});
    await esperar(10);
    const antesDaTroca = formatadosBg.length;
    assert.ok(antesDaTroca < 24, 'ainda há trabalho pendente antes da troca');
    assert.ok(env.contarOuvintes() > 0, 'ouvintes ativos durante o segundo plano');

    // Simula troca de conversa/matéria.
    window.dispatchEvent(new Event('desk-conversation-changed'));
    assert.equal(lazyStats().backgroundActive, false);
    assert.equal(lazyStats().backgroundQueued, 0);
    assert.equal(root.hasAttribute('data-lazy-bg'), false);
    assert.equal(env.contarOuvintes(), 0, 'nenhum ouvinte vazado após troca');

    await esperar(50);
    assert.equal(formatadosBg.length, antesDaTroca, 'nenhuma bolha antiga formatada depois da troca');
  } finally {
    env.restaurar();
  }
});

test('salto zero na âncora: preso no fim (crescimento e encolhimento com clamp), no meio e no topo', () => {
  const env = instalarAmbienteTeste();
  try {
    const {root, filhos, scroller} = criarCenarioLista(Array.from({length: 40}, () => 160), 600);
    const origQs = documento.querySelector.bind(documento);
    documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? root : origQs(sel));
    setHistoryAnchorScroller(() => scroller);
    setHistoryAnchorWanted(true);

    // 1. Preso no fim: bolha acima cresce (+200 px) e depois encolhe (-100 px com clamp).
    scroller.scrollTop = scroller.scrollHeight;
    assert.equal(pinnedAtBottom(scroller.scrollTop, scroller.scrollHeight, scroller.clientHeight), true);
    const ultimaAntes = filhos[39].getBoundingClientRect().bottom;

    aroundHistoryLayout(scroller, () => { filhos[10].setAltura(360); }, filhos[10]);
    assert.equal(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight, 0, 'continua preso no fim ao crescer');
    assert.equal(filhos[39].getBoundingClientRect().bottom, ultimaAntes, 'última bolha não move ao crescer');

    aroundHistoryLayout(scroller, () => { filhos[9].setAltura(60); }, filhos[9]);
    assert.equal(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight, 0, 'continua preso no fim ao encolher (sem subtrair clamp duas vezes)');
    assert.equal(filhos[39].getBoundingClientRect().bottom, ultimaAntes, 'última bolha não move ao encolher');
    assert.equal(isHistoryOwnScroll(scroller.scrollTop), true, 'clamp síncrono registrado como rolagem própria');

    stopHistoryAnchor();

    // 2. No meio da conversa: bolha acima cresce (+240 px) e encolhe (-100 px) com salto 0.
    scroller.scrollTop = 3200;
    const lida = filhos.find((el) => el.getBoundingClientRect().top >= 0.5);
    assert.ok(lida);
    const yLida = lida.getBoundingClientRect().top;

    aroundHistoryLayout(scroller, () => { filhos[5].setAltura(400); }, filhos[5]);
    assert.equal(lida.getBoundingClientRect().top, yLida, 'leitura no meio não anda ao crescer acima');

    aroundHistoryLayout(scroller, () => { filhos[4].setAltura(60); }, filhos[4]);
    assert.equal(lida.getBoundingClientRect().top, yLida, 'leitura no meio não anda ao encolher acima');

    stopHistoryAnchor();

    // 3. No topo: formatar a primeira bolha mantém scrollTop em 0.
    scroller.scrollTop = 0;
    aroundHistoryLayout(scroller, () => { filhos[0].setAltura(360); }, filhos[0]);
    assert.equal(scroller.scrollTop, 0, 'no topo continua em 0');

    setHistoryAnchorWanted(false);
    setHistoryAnchorScroller(null);
  } finally {
    env.restaurar();
  }
});

test('beforeprint formata as cascas restantes na hora e mensagens-rolagem-shim respeita data-lazy-bg', () => {
  const env = instalarAmbienteTeste();
  try {
    const {root, filhos, scroller} = criarCenarioLista(Array.from({length: 30}, () => 160));
    const origQs = documento.querySelector.bind(documento);
    documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? root : origQs(sel));

    let formatados = 0;
    beginLazyHistory(30, () => scroller);
    for (const el of filhos) watchLazyShell(el, () => { formatados += 1; });
    finishLazyHistory(root, {pdfPending: () => true});
    assert.equal(formatados, 16);
    assert.equal(root.hasAttribute('data-lazy-bg'), true);

    // Enquanto `data-lazy-bg` estiver presente, o aquecimento WebKit aguarda.
    const docFakeShim = {querySelector: (/** @type {string} */ sel) => (sel === '#messages' ? root : null)};
    assert.equal(msgsShim.aquecerAlturasDasMensagens(docFakeShim), 0, 'aquecimento WebKit não compete com o segundo plano');

    // `beforeprint` descarrega tudo na hora para a impressão sair formatada.
    window.dispatchEvent(new Event('beforeprint'));
    assert.equal(formatados, 30, 'beforeprint formata todas as bolhas pendentes');
    assert.equal(lazyStats().pending, 0);
    assert.equal(lazyStats().backgroundActive, false);
    assert.equal(root.hasAttribute('data-lazy-bg'), false);
    assert.equal(env.contarOuvintes(), 0);
  } finally {
    env.restaurar();
  }
});

test('formatLazyShell sob demanda (busca/ir para mensagem) funciona antes de a fatia chegar sem duplicar trabalho', async () => {
  const env = instalarAmbienteTeste();
  try {
    const {root, filhos, scroller} = criarCenarioLista(Array.from({length: 30}, () => 160));
    const origQs = documento.querySelector.bind(documento);
    documento.querySelector = (/** @type {string} */ sel) => (sel === '#messages' ? root : origQs(sel));
    const contagem = new Map();
    beginLazyHistory(30, () => scroller);
    for (const el of filhos) {
      watchLazyShell(el, () => { contagem.set(el.index, (contagem.get(el.index) || 0) + 1); });
    }
    let pdfPendente = true;
    const fim = new Promise((ok) => {
      finishLazyHistory(root, {pdfPending: () => pdfPendente, pdfPollMs: 10, onBackgroundDone: () => ok(undefined)});
    });

    // Busca / ir para mensagem 3 antes de qualquer fatia rodar: formata na hora.
    assert.equal(formatLazyShell(filhos[3]), true);
    assert.equal(contagem.get(3), 1);

    pdfPendente = false;
    await fim;
    for (let i = 0; i < 30; i += 1) {
      assert.equal(contagem.get(i), 1, `bolha ${i} formatada exatamente uma vez`);
    }
  } finally {
    env.restaurar();
  }
});

test('antes de a fatia chegar, casca real mantém busca, ir para mensagem, copiar, texto/fórmula e aria-live', () => {
  const env = instalarAmbienteTeste();
  try {
    const box = documento.querySelector('#messages');
    box.replaceChildren();
    beginLazyHistory(40, () => box);
    const texto = 'Derive $x^2 \\cos x$ pela regra do produto.';
    const bolha = message('assistant', texto, [], box);
    bolha.setAttribute('data-message-index', '3');
    assert.ok(bolha.getAttribute('data-lazy-shell'), 'nasce em casca preguiçosa');
    assert.equal(bolha.getAttribute('aria-live'), 'off', 'não dispara anúncio em massa no leitor de tela');
    assert.equal(bolha._raw, texto, 'copiar (_raw) entrega texto e fórmula intactos');
    assert.ok(bolha.querySelector('.body').textContent.includes('$x^2 \\cos x$'), 'DOM cru preserva texto e fórmula para seleção, citação e leitor de tela');

    const busca = searchEntries([{text: texto, el: bolha}], 'cos x');
    assert.equal(busca.total, 1, 'busca na conversa acha a fórmula antes de a fatia chegar');
    const achada = pickMessageBubble(box, 3, 'regra do produto');
    assert.equal(achada, bolha, 'ir para a mensagem acha a bolha antes de a fatia chegar');
    cancelLazyHistory();
    box.replaceChildren();
  } finally {
    env.restaurar();
  }
});
