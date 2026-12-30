// @ts-check
/* Fiação do ciclo de estudo no shim real (`shim-boot.mjs`): eventos Tauri do
   Rust (`casca-estudo-ciclo`) e `visibilitychange` chegam ao mesmo decidor,
   evento repetido por dois caminhos grava uma vez, `casca-save-flush` grava
   `freeze` uma única vez antes de `casca_fechar_janela`, e o batimento de 15 s
   consulta `casca_estudo_ocioso` com teto de 120 s e visibilidade fiéis
   (`desk/main.cjs:290-301`). O relógio do estudo entra por injeção (relógio
   de prova congelado ou `Date.now` falso), nunca por espera de relógio real. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

const INSTANTE = Date.parse('2026-12-18T12:00:00-03:00');

/** Elemento mínimo para o shim real rodar em Node. */
class ElementoFalsoShim {
  constructor() {
    this.style = {};
    this.dataset = {};
    this.classList = {add() {}, remove() {}, contains() { return false; }};
    this.hidden = false;
    this.textContent = '';
    this.innerHTML = '';
    this.children = [];
  }
  setAttribute() {}
  getAttribute() { return null; }
  hasAttribute() { return false; }
  addEventListener() {}
  removeEventListener() {}
  appendChild() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
  closest() { return null; }
  focus() {}
  click() {}
}

/**
 * Sobe o shim real isolado com invoke fake em memória, relógio injetado e
 * captura do callback do batimento de 15 s. `relogioProva` não-nulo liga o
 * `TEST_MODE` da casca (relógio de prova congelado); `relogioFake` substitui
 * `Date.now` do estudo para o modo normal sem relógio real.
 * @param {{nome: string, relogioProva: number | null, relogioFake?: {valor: number} | null}} opcoes
 */
async function montarShimDeEstudo({nome, relogioProva, relogioFake = null}) {
  assert.ok(globalThis.__summaB7?.nucleos, 'núcleos publicados para o shim real');
  const globais = ['window', 'document', 'location', '__TAURI__', '__TAURI_INTERNALS__', 'Element', 'HTMLElement', 'HTMLButtonElement'];
  const salvos = Object.fromEntries(globais.map((nomeGlobal) => [nomeGlobal, Object.getOwnPropertyDescriptor(globalThis, nomeGlobal)]));
  const DateNowReal = Date.now;
  const setIntervalReal = globalThis.setInterval;
  const setTimeoutReal = globalThis.setTimeout;
  const clearTimeoutReal = globalThis.clearTimeout;
  const timers = [];
  const intervalos = [];
  const loja = new Map();
  const comandos = [];
  /** @type {Record<string, (evento: any) => void>} */
  const escutasTauri = {};
  /** @type {Record<string, Array<() => void>>} */
  const ouvintesDoc = {};
  const lerTexto = (nomeArquivo) => loja.get(nomeArquivo) ?? null;
  let ociosidadeMs = 0;

  const body = new ElementoFalsoShim();
  body.innerText = '';
  const documento = {
    visibilityState: 'visible', hidden: false, readyState: 'complete',
    addEventListener(/** @type {string} */ tipo, /** @type {() => void} */ fn) {
      (ouvintesDoc[tipo] ??= []).push(fn);
    },
    removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, getElementById() { return null; },
    documentElement: new ElementoFalsoShim(), body, head: new ElementoFalsoShim(),
    createElement: () => new ElementoFalsoShim(), execCommand() { return false; },
  };

  const restaurar = () => {
    for (const id of timers) clearTimeoutReal(id);
    Date.now = DateNowReal;
    globalThis.setInterval = setIntervalReal;
    globalThis.setTimeout = setTimeoutReal;
    for (const nomeGlobal of globais) {
      const descritor = salvos[nomeGlobal];
      if (descritor) Object.defineProperty(globalThis, nomeGlobal, descritor);
      else delete globalThis[nomeGlobal];
    }
  };

  try {
    Object.assign(globalThis, {
      window: globalThis, document: documento,
      location: {search: '?tema=claro&lang=pt-BR', href: 'tauri://localhost/casca.html?tema=claro'},
      __TAURI__: {
        event: {
          listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ tratar) => {
            escutasTauri[canal] = tratar;
            return () => {};
          },
        },
      },
      Element: ElementoFalsoShim, HTMLElement: ElementoFalsoShim, HTMLButtonElement: ElementoFalsoShim,
    });
    globalThis.setInterval = (/** @type {() => void} */ fn, /** @type {number} */ ms) => {
      intervalos.push({fn, ms});
      return {unref() {}};
    };
    globalThis.setTimeout = (/** @type {() => void} */ fn, /** @type {number} */ atraso, ...args) => {
      const id = setTimeoutReal(fn, atraso, ...args);
      timers.push(id);
      return id;
    };
    if (relogioFake) Date.now = () => relogioFake.valor;
    globalThis.__TAURI_INTERNALS__ = {
      invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
        comandos.push(comando);
        if (comando === 'casca_config') {
          return {dir: '/tmp/estudo-ciclo-shim', estado_json: null, estadoJson: null, platform: 'darwin', pdf: null, medir: false, debug: false};
        }
        if (comando === 'casca_relogio_prova') return relogioProva;
        if (comando === 'config_inicial') return {debug: false, cascaReal: true};
        if (comando === 'casca_estudo_ler') return lerTexto(args.nome);
        if (comando === 'casca_estudo_gravar') { loja.set(args.nome, args.texto); return null; }
        if (comando === 'casca_estudo_quarentenar' || comando === 'casca_livros_listar' || comando === 'registrar_log') return null;
        if (comando === 'casca_estudo_ocioso') return ociosidadeMs;
        if (comando === 'casca_listar_pdfs') return [];
        if (comando === 'casca_fechar_janela') return null;
        return undefined;
      },
    };
    const esperar = async (/** @type {() => boolean} */ condicao, /** @type {string} */ rotulo, limite = 3000) => {
      const fim = DateNowReal() + limite;
      while (!condicao()) {
        if (DateNowReal() > fim) throw new Error(`tempo esgotado esperando ${rotulo}`);
        await new Promise((resolver) => setTimeoutReal(resolver, 10));
      }
    };
    const aguardar = (/** @type {number} */ ms) => new Promise((resolver) => setTimeoutReal(resolver, ms));
    await import(`../casca-real/shim-boot.mjs?${nome}`);
    const lerStats = () => JSON.parse(String(loja.get('study-stats.json')));
    const lifecycle = () => lerStats().meta.lifecycle?.kind;
    const vistos = () => lerStats().meta.seen.length;
    const gravacoes = () => comandos.filter((comando) => comando === 'casca_estudo_gravar').length;
    const dispararCiclo = (/** @type {string} */ kind) => {
      assert.equal(typeof escutasTauri['casca-estudo-ciclo'], 'function',
        'Rust emite o ciclo pelo canal Tauri casca-estudo-ciclo');
      escutasTauri['casca-estudo-ciclo']({payload: {kind}});
    };
    const visibilidade = (/** @type {boolean} */ hidden) => {
      documento.hidden = hidden;
      documento.visibilityState = hidden ? 'hidden' : 'visible';
      for (const fn of ouvintesDoc.visibilitychange || []) fn();
    };
    const batimento = intervalos.find((intervalo) => intervalo.ms === 15000)?.fn;
    const tique = async (/** @type {number | undefined} */ valor) => {
      assert.equal(typeof batimento, 'function', 'batimento de estudo registrado a cada 15 s');
      if (valor !== undefined) ociosidadeMs = valor;
      batimento();
      await aguardar(35);
    };
    const finalizar = restaurar;
    return {
      esperar, aguardar, lerStats, lifecycle, vistos, gravacoes, dispararCiclo, visibilidade, tique,
      escutasTauri, comandos, finalizar,
    };
  } catch (erro) {
    restaurar();
    throw erro;
  }
}

test('shim-boot: ciclo do Rust, visibilitychange e freeze no fechar gravam uma vez', async () => {
  const shim = await montarShimDeEstudo({nome: 'estudo-ciclo-shim', relogioProva: INSTANTE});
  try {
    const {esperar, aguardar, lerStats, lifecycle, vistos, dispararCiclo, visibilidade, escutasTauri, comandos} = shim;

    await esperar(() => lifecycle() === 'show', 'show do boot');
    assert.equal(vistos(), 1);

    dispararCiclo('minimize');
    await esperar(() => lifecycle() === 'hide', 'hide por minimizar do Rust');
    assert.equal(vistos(), 2);
    dispararCiclo('hide');
    visibilidade(true); // mesmo gesto pelo WebView
    await aguardar(30);
    assert.equal(lifecycle(), 'hide');
    assert.equal(vistos(), 2, 'minimizar não grava hide duas vezes por dois caminhos');

    visibilidade(false); // WebView volta visível, mas o Rust ainda não restaurou
    await aguardar(30);
    assert.equal(lifecycle(), 'hide');
    assert.equal(vistos(), 2);
    dispararCiclo('restore');
    await esperar(() => lifecycle() === 'show', 'show por restaurar do Rust');
    assert.equal(vistos(), 3);
    visibilidade(false);
    dispararCiclo('restore');
    await aguardar(30);
    assert.equal(vistos(), 3, 'restaurar não grava show duas vezes');

    dispararCiclo('hide'); // esconder pelo Rust (Cmd+H) -> hide
    await esperar(() => lifecycle() === 'hide', 'hide do Rust');
    assert.equal(vistos(), 4);
    visibilidade(false); // mostrar pelo WebView -> show
    await esperar(() => lifecycle() === 'show', 'show por visibilitychange');
    assert.equal(vistos(), 5);

    dispararCiclo('suspend');
    await esperar(() => lifecycle() === 'suspend', 'suspend do Rust');
    assert.equal(lerStats().meta.frozen, true);
    assert.equal(vistos(), 6);
    dispararCiclo('suspend');
    await aguardar(30);
    assert.equal(vistos(), 6, 'suspend repetido é idempotente');

    dispararCiclo('resume');
    await esperar(() => lifecycle() === 'resume', 'resume do Rust');
    assert.equal(lerStats().meta.frozen, false);
    assert.equal(vistos(), 7);

    dispararCiclo('freeze');
    await esperar(() => lifecycle() === 'freeze', 'freeze do Rust no fechamento');
    assert.equal(lerStats().meta.frozen, true);
    assert.equal(vistos(), 8);
    assert.equal(typeof escutasTauri['casca-save-flush'], 'function');
    const antesFechar = comandos.length;
    escutasTauri['casca-save-flush']({payload: undefined});
    escutasTauri['casca-save-flush']({payload: undefined});
    await esperar(() => comandos.slice(antesFechar).includes('casca_fechar_janela'), 'casca_fechar_janela depois do freeze');
    assert.equal(lifecycle(), 'freeze');
    assert.equal(vistos(), 8, 'freeze grava uma vez mesmo com evento Rust + casca-save-flush repetido');
    assert.equal(comandos.slice(antesFechar).filter((comando) => comando === 'casca_fechar_janela').length, 1);
    assert.ok(comandos.lastIndexOf('casca_estudo_gravar') < comandos.lastIndexOf('casca_fechar_janela'),
      'freeze gravou study-stats antes de casca_fechar_janela');
  } finally {
    shim.finalizar();
  }
});

test('shim-boot: batimento fiel liga o cronômetro só visível, para em 120 s de ociosidade, minimizado e dormindo', async () => {
  const relogioFake = {valor: INSTANTE};
  const shim = await montarShimDeEstudo({nome: 'estudo-ciclo-shim-heartbeat', relogioProva: null, relogioFake});
  try {
    const {esperar, aguardar, lerStats, lifecycle, gravacoes, dispararCiclo, tique, comandos} = shim;
    await esperar(() => lifecycle() === 'show', 'show do boot');
    await esperar(() => comandos.includes('casca_relogio_prova'), 'relógio de prova consultado');

    await tique(0);
    await esperar(() => lerStats().meta.timer.running === true, 'batimento visível liga o cronômetro');
    assert.equal(lerStats().meta.timer.seconds, 0);

    relogioFake.valor += 15000;
    await tique(119999);
    await esperar(() => lerStats().meta.timer.seconds === 15, '15 s com ociosidade < 120 s');

    relogioFake.valor += 15000;
    const gravacoesOcioso = gravacoes();
    await tique(120000);
    await aguardar(25);
    assert.equal(lerStats().meta.timer.seconds, 15, 'ociosidade >= 120 s não soma tempo');
    assert.ok(gravacoes() > gravacoesOcioso, 'batimento ocioso grava visible=false e move a régua');

    relogioFake.valor += 15000;
    await tique(0);
    await esperar(() => lerStats().meta.timer.seconds === 30, 'voltou ativo conta desde a régua movida');

    dispararCiclo('minimize');
    await esperar(() => lifecycle() === 'hide', 'minimizar grava hide');
    relogioFake.valor += 15000;
    const gravacoesMinimizada = gravacoes();
    await tique(0);
    await aguardar(25);
    assert.equal(gravacoes(), gravacoesMinimizada, 'minimizada não emite batimento fora do TEST_MODE');
    assert.equal(lerStats().meta.timer.seconds, 30);

    dispararCiclo('restore');
    await esperar(() => lifecycle() === 'show', 'restaurar grava show');
    relogioFake.valor += 15000;
    await tique(0);
    await esperar(() => lerStats().meta.timer.seconds === 45, 'restaurada volta a contar');

    dispararCiclo('suspend');
    await esperar(() => lifecycle() === 'suspend', 'suspend grava lifecycle');
    relogioFake.valor += 120000;
    const gravacoesDormindo = gravacoes();
    await tique(0);
    await aguardar(25);
    assert.equal(gravacoes(), gravacoesDormindo, 'dormindo não emite batimento');
    assert.equal(lerStats().meta.timer.seconds, 45, 'tempo dormindo não conta');

    dispararCiclo('resume');
    await esperar(() => lifecycle() === 'resume', 'resume grava lifecycle');
    relogioFake.valor += 15000;
    await tique(0);
    await esperar(() => lerStats().meta.timer.seconds === 60, 'acordada volta a contar a partir do resume');

    dispararCiclo('freeze');
    await esperar(() => lifecycle() === 'freeze', 'freeze no fechamento');
    relogioFake.valor += 15000;
    const gravacoesEncerrando = gravacoes();
    await tique(0);
    await aguardar(25);
    assert.equal(gravacoes(), gravacoesEncerrando, 'encerrando não emite batimento');
    assert.equal(lerStats().meta.timer.seconds, 60);
  } finally {
    shim.finalizar();
  }
});

test('shim-boot: TEST_MODE (relógio de prova) mantém o tique escondido sem ligar o cronômetro nem contar', async () => {
  const shim = await montarShimDeEstudo({nome: 'estudo-ciclo-shim-prova', relogioProva: INSTANTE});
  try {
    const {esperar, aguardar, lerStats, lifecycle, vistos, gravacoes, dispararCiclo, tique, comandos} = shim;
    await esperar(() => lifecycle() === 'show', 'show do boot');
    await esperar(() => comandos.includes('casca_relogio_prova'), 'relógio de prova consultado');
    await aguardar(10);

    dispararCiclo('hide');
    await esperar(() => lifecycle() === 'hide', 'hide antes do primeiro batimento');
    const gravacoesAntes = gravacoes();
    await tique(0);
    await aguardar(40);
    assert.equal(lerStats().meta.timer.running, false, 'TEST_MODE escondido não liga o cronômetro sozinho');
    assert.equal(gravacoes(), gravacoesAntes, 'beat(false) sem sessão rodando não grava a loja');

    dispararCiclo('restore');
    await esperar(() => lifecycle() === 'show', 'show para ligar a sessão');
    await tique(0);
    await esperar(() => lerStats().meta.timer.running === true, 'sessão ligada visível no TEST_MODE');
    dispararCiclo('hide');
    await esperar(() => lifecycle() === 'hide', 'hide com a sessão rodando');
    const gravacoesRodando = gravacoes();
    const vistosRodando = vistos();
    await tique(0);
    await aguardar(40);
    assert.ok(gravacoes() > gravacoesRodando, 'TEST_MODE escondido ainda chama beat com visible=false');
    assert.equal(vistos(), vistosRodando + 1, 'batimento escondido grava um seen com visible=false');
    assert.equal(lerStats().meta.timer.seconds, 0, 'o relógio injetado não anda e não conta');
  } finally {
    shim.finalizar();
  }
});
