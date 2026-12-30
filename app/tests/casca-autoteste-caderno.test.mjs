// @ts-check
/* Autoteste do Caderno no shim da casca: o clique real em `#review-tab` e a
   linha `SUMMA_CASCA REAL desk.caderno.boot` só podem existir com o sinal
   explícito `SUMMA_NATIVO_AUTOTESTE_CADERNO=1` (exposto pelo Rust em
   `config_inicial.autotesteCaderno`), junto de `debug` e do relógio de prova
   congelado. Sem o sinal, debug + relógio congelado não tocam no Caderno;
   com sinal sem debug ou sem relógio, também não. */
import test from 'node:test';
import assert from 'node:assert/strict';

let sequencia = 0;

class ElementoFalsoCaderno {
  constructor() {
    this.style = {};
    this.dataset = {};
    this.classList = {add() {}, remove() {}, contains() { return false; }, toggle() {}};
    this.hidden = false;
    this.textContent = '';
    this.innerHTML = '';
    this.innerText = '';
    this.children = [];
    this.id = '';
  }
  setAttribute() {}
  getAttribute() { return null; }
  hasAttribute() { return false; }
  addEventListener() {}
  removeEventListener() {}
  appendChild() {}
  prepend() {}
  remove() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
  closest() { return null; }
  focus() {}
  click() {}
}

const dormirReal = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Carrega o shim real com DOM mínimo e invoke fake do caso do Caderno.
 * @param {{debug: boolean, autotesteCaderno: boolean, relogioProva: number | null, sufixo: string}} cena */
async function carregarShim({debug, autotesteCaderno, relogioProva, sufixo}) {
  const globais = ['window', 'document', 'location', '__TAURI__', '__TAURI_INTERNALS__', 'Element', 'HTMLElement', 'HTMLButtonElement'];
  const salvos = Object.fromEntries(globais.map((nome) => [nome, Object.getOwnPropertyDescriptor(globalThis, nome)]));
  const setIntervalReal = globalThis.setInterval;
  const setTimeoutReal = globalThis.setTimeout;
  const timers = [];
  const chamadas = [];
  const cliques = [];
  const estado = {aberto: false};

  const botao = new ElementoFalsoCaderno();
  botao.click = () => {
    cliques.push('review-tab');
    estado.aberto = true;
  };
  const grupo = {
    querySelectorAll: (/** @type {string} */ seletor) => (seletor === '.review-row' ? [{}, {}] : []),
  };
  const body = new ElementoFalsoCaderno();
  const head = new ElementoFalsoCaderno();
  const documentElement = new ElementoFalsoCaderno();
  const documento = {
    visibilityState: 'visible', hidden: false, readyState: 'complete',
    title: '',
    addEventListener() {}, removeEventListener() {},
    querySelector(/** @type {string} */ seletor) {
      if (seletor === '#review-tab') return botao;
      if (seletor === '#review-count') return {textContent: '2'};
      if (seletor === '#review-today .review-question') return {textContent: 'Qual é a derivada de x^2?'};
      return null;
    },
    querySelectorAll(/** @type {string} */ seletor) {
      if (seletor === '#review-list .review-row') return estado.aberto ? [{}, {}, {}, {}] : [];
      if (seletor === '#review-list .review-group') return estado.aberto ? [grupo] : [];
      return [];
    },
    getElementById() { return null; },
    documentElement, body, head,
    createElement: () => new ElementoFalsoCaderno(),
    execCommand() { return false; },
  };

  Object.assign(globalThis, {
    window: globalThis,
    document: documento,
    location: {search: '?tema=claro&lang=pt-BR', href: 'tauri://localhost/casca.html?tema=claro&lang=pt-BR'},
    __TAURI__: {event: {listen: async () => () => {}}},
    Element: ElementoFalsoCaderno, HTMLElement: ElementoFalsoCaderno, HTMLButtonElement: ElementoFalsoCaderno,
  });
  globalThis.setInterval = (/** @type {Function} */ _fn, /** @type {number} */ _ms) => ({unref() {}});
  globalThis.setTimeout = (/** @type {Function} */ fn, /** @type {number} */ ms, ...args) => {
    const id = setTimeoutReal(fn, ms, ...args);
    timers.push(id);
    return id;
  };
  globalThis.__TAURI_INTERNALS__ = {
    metadata: {currentWindow: {label: 'principal'}},
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      chamadas.push({comando, args});
      if (comando === 'casca_config') {
        return {dir: '', estadoJson: null, platform: 'darwin', pdf: null, medir: false, debug: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false};
      }
      if (comando === 'config_inicial') return {debug, autotesteCaderno, cascaReal: true};
      if (comando === 'casca_relogio_prova') return relogioProva;
      if (comando === 'registrar_log') return null;
      if (comando === 'casca_livros_listar') return [];
      if (comando === 'casca_estudo_ler') return null;
      return undefined;
    },
  };

  const sufixoModulo = `autoteste-caderno-${sufixo}-${++sequencia}`;
  await import(`../casca-real/shim-boot.mjs?${sufixoModulo}`);

  const limpar = () => {
    for (const id of timers) clearTimeout(id);
    globalThis.setInterval = setIntervalReal;
    globalThis.setTimeout = setTimeoutReal;
    for (const nome of globais) {
      const descritor = salvos[nome];
      if (descritor) Object.defineProperty(globalThis, nome, descritor);
      else delete globalThis[nome];
    }
  };

  return {chamadas, cliques, limpar};
}

const logsCaderno = (/** @type {Array<{comando: string, args: any}>} */ chamadas) =>
  chamadas.filter((c) => c.comando === 'registrar_log'
    && String(c.args?.mensagem || '').includes('desk.caderno.boot'));

test('debug + relógio congelado sem sinal explícito não abre o Caderno nem registra caderno.boot', async () => {
  const s = await carregarShim({debug: true, autotesteCaderno: false, relogioProva: 1797311706522, sufixo: 'sem-sinal'});
  try {
    await dormirReal(120);
    assert.ok(s.chamadas.some((c) => c.comando === 'config_inicial'), 'o bloco do Caderno leu config_inicial');
    assert.equal(s.cliques.length, 0, 'sem SUMMA_NATIVO_AUTOTESTE_CADERNO=1 não clica em #review-tab');
    assert.deepEqual(logsCaderno(s.chamadas), [], 'sem sinal não registra desk.caderno.boot');
  } finally {
    s.limpar();
  }
});

test('com o sinal explícito, debug e relógio congelado abre o Caderno e registra caderno.boot', async () => {
  const s = await carregarShim({debug: true, autotesteCaderno: true, relogioProva: 1797311706522, sufixo: 'com-sinal'});
  try {
    const fim = Date.now() + 2000;
    while (logsCaderno(s.chamadas).length === 0 && Date.now() < fim) await dormirReal(10);
    assert.equal(s.cliques.length, 1, 'clica uma vez na aba real do Caderno');
    const logs = logsCaderno(s.chamadas);
    assert.equal(logs.length, 1, 'publica uma linha desk.caderno.boot');
    assert.match(String(logs[0].args?.mensagem), /SUMMA_CASCA REAL desk\.caderno\.boot .*total=4 hoje=2 selo=2/);
  } finally {
    s.limpar();
  }
});

test('sinal sem debug ou sem relógio de prova não faz nada', async () => {
  const semDebug = await carregarShim({debug: false, autotesteCaderno: true, relogioProva: 1797311706522, sufixo: 'sem-debug'});
  try {
    await dormirReal(120);
    assert.ok(semDebug.chamadas.some((c) => c.comando === 'config_inicial'));
    assert.equal(semDebug.cliques.length, 0, 'sinal sem debug não clica');
    assert.deepEqual(logsCaderno(semDebug.chamadas), [], 'sinal sem debug não registra');
  } finally {
    semDebug.limpar();
  }

  const semRelogio = await carregarShim({debug: true, autotesteCaderno: true, relogioProva: null, sufixo: 'sem-relogio'});
  try {
    const fim = Date.now() + 2000;
    while (!semRelogio.chamadas.some((c) => c.comando === 'casca_relogio_prova') && Date.now() < fim) await dormirReal(10);
    await dormirReal(60);
    assert.ok(semRelogio.chamadas.some((c) => c.comando === 'casca_relogio_prova'), 'leu o relógio de prova');
    assert.equal(semRelogio.cliques.length, 0, 'sinal sem relógio de prova não clica');
    assert.deepEqual(logsCaderno(semRelogio.chamadas), [], 'sinal sem relógio de prova não registra');
  } finally {
    semRelogio.limpar();
  }
});
