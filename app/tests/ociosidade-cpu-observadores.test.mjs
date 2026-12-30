// @ts-check
/* Provas contra desperdício de CPU com o app parado:
   1) nenhum setInterval de 1 s (`varreduraTopo` / `ciclo`) rodando no shim;
   2) `batimentoEstudo` pausa e não dispara IPC `casca_estudo_ocioso` quando a
      janela está escondida, minimizada ou suspensa fora do modo de prova;
   3) `tutor-health.mjs` desliga o setInterval de 15 s quando `document.hidden`
      fica verdadeiro e retoma ao voltar visível;
   4) `ggb.mjs` não mantém MutationObserver em `document.body` com `subtree:true`
      quando a aba GeoGebra não está ativa. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ligarNodeModulesDaCasca} from './apoio-node-modules.mjs';
import {criarCicloEstudo} from '../casca-real/estudo-ciclo.mjs';

ligarNodeModulesDaCasca();

test('estudo-ciclo: deveBater() desliga quando escondido, minimizado, suspenso ou encerrando (mas mantém modoProva)', () => {
  let prova = false;
  const ciclo = criarCicloEstudo({modoProva: () => prova});
  assert.equal(ciclo.deveBater(), false, 'antes de show não bate');

  ciclo.evento('show');
  assert.equal(ciclo.deveBater(), true, 'visível bate');

  ciclo.evento('hide');
  assert.equal(ciclo.deveBater(), false, 'escondida não bate');

  ciclo.evento('show');
  ciclo.evento('minimize');
  assert.equal(ciclo.deveBater(), false, 'minimizada não bate');

  ciclo.evento('restore');
  assert.equal(ciclo.deveBater(), true, 'restaurada volta a bater');

  ciclo.evento('suspend');
  assert.equal(ciclo.deveBater(), false, 'suspensa não bate');

  prova = true;
  assert.equal(ciclo.deveBater(), true, 'modoProva segue batendo mesmo escondida/suspensa');

  ciclo.evento('freeze');
  assert.equal(ciclo.deveBater(), false, 'após freeze nunca mais bate');
});

test('shim-boot: boot normal não instala setInterval de 1 s e pausa batimento/IPC ao esconder', async () => {
  const globais = ['window', 'document', 'location', '__TAURI__', '__TAURI_INTERNALS__'];
  const salvos = Object.fromEntries(globais.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const setIntervalReal = globalThis.setInterval;
  const clearIntervalReal = globalThis.clearInterval;
  /** @type {Array<{id: number, ms: number, fn: () => void, limpo: boolean}>} */
  const intervalos = [];
  let seq = 1;
  /** @type {Record<string, Array<() => void>>} */
  const ouvintesDoc = {};
  /** @type {string[]} */
  const ipcOcioso = [];

  const elBase = () => ({
    style: {}, dataset: {}, classList: {add() {}, remove() {}, contains: () => false},
    hidden: false, textContent: '', innerHTML: '', children: [],
    setAttribute() {}, getAttribute: () => null, hasAttribute: () => false,
    addEventListener() {}, removeEventListener() {}, appendChild() {},
    querySelector: () => null, querySelectorAll: () => [], closest: () => null,
  });
  const doc = {
    visibilityState: 'visible', hidden: false, readyState: 'complete',
    addEventListener(/** @type {string} */ tipo, /** @type {() => void} */ fn) { (ouvintesDoc[tipo] ??= []).push(fn); },
    removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    documentElement: elBase(), body: elBase(), head: elBase(), createElement: elBase,
  };

  try {
    Object.assign(globalThis, {
      window: globalThis,
      document: doc,
      location: {search: '?tema=claro', href: 'tauri://localhost/casca.html'},
      __TAURI__: {event: {listen: async () => () => {}}},
      __TAURI_INTERNALS__: {
        invoke: async (/** @type {string} */ cmd) => {
          if (cmd === 'casca_estudo_ocioso') { ipcOcioso.push(cmd); return 0; }
          if (cmd === 'casca_relogio_prova') return null;
          if (cmd === 'casca_config') return {dir: '/tmp/ociosidade-cpu', estadoJson: null, platform: 'darwin'};
          return null;
        },
      },
    });
    /** @type {any} */ (globalThis).setInterval = (/** @type {() => void} */ fn, /** @type {number} */ ms) => {
      const item = {id: seq++, ms, fn, limpo: false, unref() {}};
      intervalos.push(item);
      return item;
    };
    /** @type {any} */ (globalThis).clearInterval = (/** @type {any} */ handle) => {
      if (handle && typeof handle === 'object') handle.limpo = true;
    };

    await import(`../casca-real/shim-boot.mjs?ociosidade-cpu-${Date.now()}`);

    /* Zero timers de 1 s (varreduraTopo removida). */
    assert.equal(intervalos.filter((i) => i.ms === 1000).length, 0, 'nenhum setInterval de 1000 ms no boot');

    const batimento = intervalos.find((i) => i.ms === 15000);
    assert.ok(batimento, 'batimento de estudo de 15 s existe quando visível');
    assert.equal(batimento.limpo, false);

    /* Ao esconder a janela: o timer de 15 s é limpo e não chama casca_estudo_ocioso. */
    doc.hidden = true;
    doc.visibilityState = 'hidden';
    for (const fn of ouvintesDoc.visibilitychange || []) fn();
    assert.equal(batimento.limpo, true, 'timer de 15 s foi pausado ao esconder a janela');
    batimento.fn();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(ipcOcioso.length, 0, 'escondida não dispara IPC casca_estudo_ocioso');

    /* Ao voltar visível: novo timer de 15 s é rearmado e volta a consultar. */
    doc.hidden = false;
    doc.visibilityState = 'visible';
    for (const fn of ouvintesDoc.visibilitychange || []) fn();
    const rearmado = intervalos.filter((i) => i.ms === 15000 && !i.limpo);
    assert.equal(rearmado.length, 1, 'timer de 15 s rearmado ao voltar visível');
    rearmado[0].fn();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(ipcOcioso.length, 1, 'visível volta a consultar casca_estudo_ocioso');
  } finally {
    globalThis.setInterval = setIntervalReal;
    globalThis.clearInterval = clearIntervalReal;
    for (const k of globais) {
      const desc = salvos[k];
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete globalThis[k];
    }
  }
});

test('tutor-health: pausa o setInterval de 15 s quando document.hidden fica true e retoma ao voltar visível', async () => {
  const globais = ['window', 'document', 'localStorage', 'Element', 'MutationObserver', 'ResizeObserver', 'NodeFilter'];
  const salvos = Object.fromEntries(globais.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const setIntervalReal = globalThis.setInterval;
  const clearIntervalReal = globalThis.clearInterval;
  /** @type {Array<{id: number, ms: number, limpo: boolean}>} */
  const timers = [];
  /** @type {Array<() => void>} */
  const visOuvintes = [];
  let seq = 1;

  const noVazio = () => ({
    dataset: {}, lang: 'pt-BR', style: {setProperty() {}}, hidden: false, textContent: '', value: '',
    offsetHeight: 32, children: [], parentElement: null,
    classList: {add() {}, remove() {}, toggle() {}, contains: () => false},
    getBoundingClientRect: () => ({left: 0, top: 0, width: 600, height: 400}),
    setAttribute() {}, getAttribute: () => null, hasAttribute: () => false, removeAttribute() {},
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    closest: () => null,
    append() {}, appendChild() {}, remove() {},
  });
  /** @type {Record<string, any>} */
  const cacheNos = {};
  const doc = {
    hidden: false,
    body: noVazio(),
    head: noVazio(),
    documentElement: noVazio(),
    querySelector: (/** @type {string} */ sel) => (cacheNos[sel] ??= noVazio()),
    querySelectorAll: () => [],
    getElementById: (/** @type {string} */ id) => (cacheNos[`#${id}`] ??= noVazio()),
    readyState: 'complete',
    createElement: () => noVazio(),
    createTreeWalker: () => ({nextNode: () => null}),
    addEventListener(/** @type {string} */ tipo, /** @type {() => void} */ fn) {
      if (tipo === 'visibilitychange') visOuvintes.push(fn);
    },
    removeEventListener() {},
  };

  try {
    Object.assign(globalThis, {
      Element: class {},
      NodeFilter: {SHOW_TEXT: 4},
      MutationObserver: class { observe() {} disconnect() {} },
      ResizeObserver: class { observe() {} disconnect() {} },
      localStorage: {getItem: () => null, setItem() {}, removeItem() {}},
      window: {
        desk: new Proxy({}, {get: () => async () => ({ok: true})}),
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent() {},
        matchMedia: () => ({matches: false, addEventListener() {}}),
      },
      document: doc,
    });
    /** @type {any} */ (globalThis).setInterval = (_fn, /** @type {number} */ ms) => {
      const item = {id: seq++, ms, limpo: false};
      timers.push(item);
      return item;
    };
    /** @type {any} */ (globalThis).clearInterval = (/** @type {any} */ h) => {
      if (h && typeof h === 'object') h.limpo = true;
    };

    const {startTutorHealthPolling} = await import(`../casca-real/src/tutor/tutor-health.mjs?vis-${Date.now()}`);
    startTutorHealthPolling();
    assert.equal(timers.filter((t) => !t.limpo).length, 1, 'timer ativo quando visível');

    doc.hidden = true;
    for (const fn of visOuvintes) fn();
    assert.equal(timers.filter((t) => !t.limpo).length, 0, 'timer pausado quando escondido');

    doc.hidden = false;
    for (const fn of visOuvintes) fn();
    assert.equal(timers.filter((t) => !t.limpo).length, 1, 'timer retomado ao voltar visível');
  } finally {
    globalThis.setInterval = setIntervalReal;
    globalThis.clearInterval = clearIntervalReal;
    for (const k of globais) {
      const desc = salvos[k];
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete globalThis[k];
    }
  }
});

test('ggb.mjs: MutationObserver em document.body conecta só em activateGeogebra() e desconecta em deactivateGeogebra()', async () => {
  const globais = ['window', 'document', 'MutationObserver', 'ResizeObserver', 'Element', 'localStorage', 'NodeFilter'];
  const salvos = Object.fromEntries(globais.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  /** @type {Array<{alvo: any, opcoes: any, conectado: boolean}>} */
  const observadores = [];

  class MockElement {
    constructor(/** @type {string} */ id = '') {
      this.id = id;
      this.hidden = false;
      this.offsetHeight = 32;
      this.textContent = '';
      this.value = '';
      this.children = [];
      this.parentElement = null;
      this.dataset = {};
      this.style = {setProperty() {}};
      this.classList = {
        /** @type {Set<string>} */ _s: new Set(),
        add(/** @type {string} */ c) { this._s.add(c); },
        remove(/** @type {string} */ c) { this._s.delete(c); },
        toggle(/** @type {string} */ c, /** @type {boolean} */ f) { if (f) this._s.add(c); else this._s.delete(c); },
        contains(/** @type {string} */ c) { return this._s.has(c); },
      };
    }
    getBoundingClientRect() { return {left: 0, top: 0, width: 600, height: 400}; }
    setAttribute() {}
    getAttribute() { return null; }
    hasAttribute() { return false; }
    removeAttribute() {}
    addEventListener() {}
    querySelector() { return null; }
    querySelectorAll() { return []; }
    append() {}
    remove() {}
  }

  /** @type {Record<string, MockElement>} */
  const nos = {};
  const pegar = (/** @type {string} */ sel) => (nos[sel] ??= new MockElement(sel));
  const body = new MockElement('body');
  const doc = {
    body,
    documentElement: new MockElement('html'),
    querySelector: (/** @type {string} */ sel) => pegar(sel),
    querySelectorAll: () => [],
    getElementById: () => null,
    readyState: 'complete',
    addEventListener() {},
    removeEventListener() {},
    createElement: (/** @type {string} */ tag) => new MockElement(tag),
    createTreeWalker: () => ({nextNode: () => null}),
  };

  class MockMutationObserver {
    constructor() {
      this.reg = {alvo: null, opcoes: null, conectado: false};
      observadores.push(this.reg);
    }
    observe(/** @type {any} */ alvo, /** @type {any} */ opcoes) {
      this.reg.alvo = alvo;
      this.reg.opcoes = opcoes;
      this.reg.conectado = true;
    }
    disconnect() {
      this.reg.conectado = false;
    }
  }

  try {
    Object.assign(globalThis, {
      Element: MockElement,
      NodeFilter: {SHOW_TEXT: 4},
      MutationObserver: MockMutationObserver,
      ResizeObserver: class { observe() {} disconnect() {} },
      localStorage: {getItem: () => null, setItem() {}, removeItem() {}},
      document: doc,
      window: {
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent() {},
        matchMedia: () => ({matches: false, addEventListener() {}}),
        desk: new Proxy({
          ggbShow: async () => ({ok: true}),
          ggbSnapshot: async () => ({ok: true}),
        }, {get: (alvo, k) => (k in alvo ? alvo[k] : async () => ({ok: true}))}),
      },
    });
    const ggb = await import(`../casca-real/src/ggb.mjs?obs-${Date.now()}`);

    const ativosNoBody = () => observadores.filter((o) => o.conectado && o.alvo === body).length;
    assert.equal(ativosNoBody(), 0, 'antes de abrir GeoGebra não há MutationObserver conectado em document.body');

    ggb.activateGeogebra();
    assert.equal(ativosNoBody(), 1, 'ao ativar GeoGebra o observador de overlays conecta em document.body');

    ggb.deactivateGeogebra();
    assert.equal(ativosNoBody(), 0, 'ao sair da aba GeoGebra o observador em document.body desconecta');
  } finally {
    for (const k of globais) {
      const desc = salvos[k];
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete globalThis[k];
    }
  }
});
