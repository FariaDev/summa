// @ts-check
/* R6 (revisão geral B.11, P1): o modo mini entrava em tela cheia sem
   encolher a janela — `desk.miniMode` não existia no porte (o Proxy do
   shim-boot resolvia `undefined`) e o `createMiniFlow` fiel lia
   `pinned=true` sobre o vazio. Aqui, sem GUI: o fluxo fiel real
   (`casca-real/src/mini-mode.mjs`) sobre o `miniMode` real
   (`casca-real/mini-shim.mjs`) ligado a uma janela falsa nomeada que
   espelha o comando Rust `casca_mini_modo` (a lógica Rust é provada em
   `cargo test` no geometria.rs/janela.rs): ligar encolhe para o canto
   360×480 com mínimo 300×360 e devolve `{on, alwaysOnTop}` coerente;
   desligar restaura tudo e lembra o lugar; resposta `undefined` (o
   stub antigo) rejeita e o fluxo desfaz — nada de mini fantasma. A
   segunda metade sobe o shim-boot inteiro e o bloco embutido do
   casca.html (padrão R2) sobre o mesmo fake de invoke. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {createMiniFlow} from '../casca-real/src/mini-mode.mjs';
import {criarMiniMode} from '../casca-real/mini-shim.mjs';

/* ---- Fakes nomeados: a janela e o chat-em-tela-cheia do fluxo fiel ---- */

const AREA_UTIL_FALSA = {x: 0, y: 0, width: 1920, height: 1040};
const LIMITES_MAIN_FALSO = {x: 100, y: 100, width: 1600, height: 1020};
const TAMANHO_MINI_FALSO = {width: 360, height: 480};
const MARGEM_MINI_FALSA = 16;
/* O `cornerBounds` fiel de {0,0,1920,1040}: {1544, 544, 360, 480}. */
const CANTO_MINI_ESPERADO = {x: 1544, y: 544, width: 360, height: 480};

/** O canto inferior direito com folga, espelho do `cornerBounds` fiel. @param {{x: number, y: number, width: number, height: number}} area @returns {{x: number, y: number, width: number, height: number}} */
function cantoInferiorDireitoFalso(area) {
  const width = Math.min(TAMANHO_MINI_FALSO.width, area.width);
  const height = Math.min(TAMANHO_MINI_FALSO.height, area.height);
  const folgaX = area.width >= width + 2 * MARGEM_MINI_FALSA ? MARGEM_MINI_FALSA : 0;
  const folgaY = area.height >= height + 2 * MARGEM_MINI_FALSA ? MARGEM_MINI_FALSA : 0;
  return {
    x: Math.round(area.x + area.width - width - folgaX),
    y: Math.round(area.y + area.height - height - folgaY),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/**
 * A janela falsa do mini: o mesmo contrato do `casca_mini_modo` do
 * Rust — entra fotografando bounds/topo/mínimo, encolhe para o canto
 * com mínimo 300×360 e o pino persistido, sai lembrando o lugar e
 * restaurando a foto; pino alternado grava e aplica se ligado.
 * @param {boolean} [topoSalvo] o `miniAlwaysOnTop` persistido (ligado por padrão, como no fiel)
 */
function criarJanelaMiniFalsa(topoSalvo = true) {
  let limites = {...LIMITES_MAIN_FALSO};
  let sempreTopo = false;
  /** @type {[number, number]} */
  let minimo = [900, 650];
  /** @type {{limites: {x: number, y: number, width: number, height: number}, sempreTopo: boolean, minimo: [number, number]} | null} */
  let antes = null;
  /** @type {{x: number, y: number, width: number, height: number} | null} */
  let salvoMini = null;
  let pinSalvo = topoSalvo;
  /** @type {Array<{on?: boolean, alwaysOnTop?: boolean}>} */
  const pedidos = [];

  /** @param {{on?: boolean, alwaysOnTop?: boolean}} pedido @returns {{on: boolean, alwaysOnTop: boolean}} */
  function comandoMini(pedido) {
    pedidos.push({...pedido});
    if (typeof pedido.alwaysOnTop === 'boolean') {
      pinSalvo = pedido.alwaysOnTop;
      if (antes) sempreTopo = pedido.alwaysOnTop;
    }
    if (pedido.on === true && !antes) {
      antes = {limites: {...limites}, sempreTopo, minimo: [...minimo]};
      minimo = [300, 360];
      limites = cantoInferiorDireitoFalso(AREA_UTIL_FALSA);
      sempreTopo = pinSalvo;
    } else if (pedido.on === false && antes) {
      salvoMini = {...limites};
      limites = {...antes.limites};
      sempreTopo = antes.sempreTopo;
      minimo = [...antes.minimo];
      antes = null;
    }
    return {on: antes !== null, alwaysOnTop: pinSalvo};
  }

  return {
    comandoMini,
    pedidos,
    /** Simula o arraste do mini pela pessoa. @param {{x: number, y: number, width: number, height: number}} novos */
    moverPara(novos) {
      limites = {...novos};
    },
    get limites() {
      return {...limites};
    },
    get sempreTopo() {
      return sempreTopo;
    },
    get minimo() {
      return [...minimo];
    },
    get salvoMini() {
      return salvoMini ? {...salvoMini} : null;
    },
    get ligado() {
      return antes !== null;
    },
  };
}

/** O invoke fake dos testes da fábrica: só o comando do mini, para a janela falsa nomeada. @param {ReturnType<typeof criarJanelaMiniFalsa>} janelaMini */
function criarInvocadorMiniFalso(janelaMini) {
  return async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando !== 'casca_mini_modo') {
      throw new Error(`comando inesperado no fake do mini: ${comando}; esperado casca_mini_modo`);
    }
    return janelaMini.comandoMini(args.pedido);
  };
}

/** O chat em tela cheia falso do `createMiniFlow` (`chatFull.get/set`). @param {boolean} inicial */
function criarChatFullFalso(inicial) {
  let valor = inicial;
  return {
    get: () => valor,
    /** @param {unknown} novo */
    set: (novo) => {
      valor = novo === true;
    },
    get valor() {
      return valor;
    },
  };
}

/* ---- O caminho real do renderer: createMiniFlow fiel + miniMode do shim ---- */

test('R6: ligar pelo createMiniFlow fiel encolhe no canto 360×480 e o estado devolvido é coerente', async () => {
  const janelaMini = criarJanelaMiniFalsa();
  const miniMode = criarMiniMode(criarInvocadorMiniFalso(janelaMini));
  const chatFull = criarChatFullFalso(false);
  const flow = createMiniFlow({host: miniMode, chatFull});

  assert.equal(flow.isOn(), false, 'o fluxo nasce desligado');
  assert.equal(await flow.enter(), true);
  assert.deepEqual(janelaMini.pedidos, [{on: true}], 'um pedido {on:true} ao host');
  assert.equal(flow.isOn(), true);
  assert.equal(flow.pinned(), true, 'o pino vem da resposta estruturada do host');
  assert.deepEqual(janelaMini.limites, CANTO_MINI_ESPERADO, 'a janela encolheu para o canto de baixo à direita');
  assert.deepEqual(janelaMini.minimo, [300, 360], 'o mínimo caiu para o do mini antes do tamanho novo');
  assert.equal(janelaMini.sempreTopo, true);
  assert.equal(chatFull.valor, true, 'o mini liga o chat em tela cheia junto');
});

test('R6: pino salvo desligado entra sem-topo e o fluxo lê pinned=false da resposta', async () => {
  const janelaMini = criarJanelaMiniFalsa(false);
  const flow = createMiniFlow({
    host: criarMiniMode(criarInvocadorMiniFalso(janelaMini)),
    chatFull: criarChatFullFalso(false),
  });

  assert.equal(await flow.enter(), true);
  assert.equal(flow.pinned(), false, 'pinned segue o alwaysOnTop devolvido, não um padrão');
  assert.equal(janelaMini.sempreTopo, false);
  assert.deepEqual(janelaMini.limites, CANTO_MINI_ESPERADO, 'encolhe igual, só sem o pino');
});

test('R6: togglePin alterna o pino gravado e aplicado, nos dois sentidos', async () => {
  const janelaMini = criarJanelaMiniFalsa();
  const flow = createMiniFlow({
    host: criarMiniMode(criarInvocadorMiniFalso(janelaMini)),
    chatFull: criarChatFullFalso(false),
  });
  await flow.enter();

  assert.equal(await flow.togglePin(), false);
  assert.equal(flow.pinned(), false);
  assert.equal(janelaMini.sempreTopo, false, 'o pino saiu na hora, com o mini ligado');
  assert.deepEqual(janelaMini.pedidos.at(-1), {alwaysOnTop: false});

  assert.equal(await flow.togglePin(), true);
  assert.equal(flow.pinned(), true);
  assert.equal(janelaMini.sempreTopo, true);
  assert.deepEqual(janelaMini.pedidos.at(-1), {alwaysOnTop: true});
});

test('R6: desligar restaura limites, mínimo e topo, lembra o lugar arrastado e devolve o chat', async () => {
  const janelaMini = criarJanelaMiniFalsa();
  const chatFull = criarChatFullFalso(false);
  const flow = createMiniFlow({
    host: criarMiniMode(criarInvocadorMiniFalso(janelaMini)),
    chatFull,
  });
  await flow.enter();
  /* A pessoa arrasta o mini para perto de onde trabalha. */
  const arrastado = {x: 1200, y: 300, width: 360, height: 480};
  janelaMini.moverPara(arrastado);

  assert.equal(await flow.leave(), false);
  assert.equal(flow.isOn(), false);
  assert.deepEqual(janelaMini.pedidos.at(-1), {on: false});
  assert.deepEqual(janelaMini.salvoMini, arrastado, 'sair lembrou os bounds arrastados do mini');
  assert.deepEqual(janelaMini.limites, LIMITES_MAIN_FALSO, 'a janela voltou à foto de antes');
  assert.deepEqual(janelaMini.minimo, [900, 650], 'o mínimo da Mesa voltou');
  assert.equal(janelaMini.sempreTopo, false, 'o topo original voltou');
  assert.equal(chatFull.valor, false, 'o chat não estava em tela cheia e não volta a ela');
});

test('R6: chat que já estava em tela cheia volta à tela cheia ao sair', async () => {
  const janelaMini = criarJanelaMiniFalsa();
  const chatFull = criarChatFullFalso(true);
  const flow = createMiniFlow({
    host: criarMiniMode(criarInvocadorMiniFalso(janelaMini)),
    chatFull,
  });
  await flow.enter();
  assert.equal(await flow.leave(), false);
  assert.equal(chatFull.valor, true, 'wasFull guardado no ligar manda no desligar');
});

/* O stub antigo: `desk.miniMode` inexistente resolvia `undefined`. */
const invocadorQueResolveUndefined = async () => undefined;
/* O host que falha de verdade (SO recusando): o fluxo fiel já desfazia. */
const invocadorQueLancaErro = async () => {
  throw new Error('janela aceitando falhou (fake)');
};

test('R6: resposta undefined não vira mini fantasma — o fluxo rejeita e desfaz tudo', async () => {
  const chatFull = criarChatFullFalso(false);
  const flow = createMiniFlow({
    host: criarMiniMode(invocadorQueResolveUndefined),
    chatFull,
  });

  await assert.rejects(flow.enter(), /resposta inválida da janela: recebido undefined; esperado \{on: boolean, alwaysOnTop: boolean\}\./);
  assert.equal(flow.isOn(), false, 'sem resposta estruturada, o mini não liga');
  assert.equal(chatFull.valor, false, 'a tela cheia ligada na tentativa foi desfeita');
});

test('R6: erro do host desfaz o liga (o rollback do createMiniFlow fiel)', async () => {
  const chatFull = criarChatFullFalso(true);
  const flow = createMiniFlow({
    host: criarMiniMode(invocadorQueLancaErro),
    chatFull,
  });

  await assert.rejects(flow.enter(), /janela aceitando falhou \(fake\)/);
  assert.equal(flow.isOn(), false);
  assert.equal(chatFull.valor, true, 'volta ao wasFull de antes da tentativa');
});

test('R6: pedido inválido rejeita com o texto do host fiel e nada é invocado', async () => {
  let invocacoes = 0;
  const invocadorContador = async () => {
    invocacoes += 1;
    return {on: false, alwaysOnTop: true};
  };
  const miniMode = criarMiniMode(invocadorContador);

  await assert.rejects(
    miniMode({on: 'sim'}),
    /Modo mini inválido: esperado \{on\?: boolean, alwaysOnTop\?: boolean\}, recebido \{"on":"sim"\}/,
  );
  await assert.rejects(miniMode([]), /Modo mini inválido/);
  await assert.rejects(miniMode('mini'), /Modo mini inválido/);
  await assert.rejects(miniMode({alwaysOnTop: 1}), /Modo mini inválido/);
  assert.equal(invocacoes, 0, 'pedido torto nem chega ao comando');

  /* O `asPlain` do preload fiel: null/undefined viram {} (consulta). */
  assert.deepEqual(await miniMode(null), {on: false, alwaysOnTop: true});
  assert.deepEqual(await miniMode(), {on: false, alwaysOnTop: true});
  assert.equal(invocacoes, 2);
});

/* ---- Fiação no shim-boot (window.desk real, invoke fake) ---- */

const janelaDesk = criarJanelaMiniFalsa();
let falhaMiniDesk = false;
/** @type {Array<[string, any]>} */
const comandosDesk = [];

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandosDesk.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-r6', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_mini_modo') {
      if (falhaMiniDesk) throw new Error('SO recusou o tamanho (fake)');
      return janelaDesk.comandoMini(args.pedido);
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('R6: window.desk.miniMode existe, liga pelo comando real e desliga restaurando', async () => {
  assert.equal(typeof desk.miniMode, 'function', 'o método é real, não o stub do Proxy');
  assert.deepEqual(await desk.miniMode({on: true}), {on: true, alwaysOnTop: true});
  assert.deepEqual(janelaDesk.limites, CANTO_MINI_ESPERADO, 'o comando encolheu a janela');
  assert.ok(
    comandosDesk.some(([comando, args]) => comando === 'casca_mini_modo' && args.pedido?.on === true),
    'o shim chamou casca_mini_modo com {pedido:{on:true}}',
  );
  assert.deepEqual(await desk.miniMode({on: false}), {on: false, alwaysOnTop: true});
  assert.deepEqual(janelaDesk.limites, LIMITES_MAIN_FALSO, 'desligar restaurou os limites');
});

test('R6: falha do comando sobe pelo window.desk.miniMode (nunca resolve undefined)', async () => {
  falhaMiniDesk = true;
  try {
    await assert.rejects(desk.miniMode({on: true}), /SO recusou o tamanho \(fake\)/);
  } finally {
    falhaMiniDesk = false;
  }
  assert.equal(janelaDesk.ligado, false, 'a janela não ligou com o comando falhando');
});

/* ---- O bloco clássico EMBUTIDO no casca.html (o que o WKWebView roda) ---- */

test('R6: bloco embutido do casca.html expõe miniMode funcional', async () => {
  const {readFileSync} = await import('node:fs');
  const {dirname, join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const vm = await import('node:vm');
  const janelaBloco = criarJanelaMiniFalsa();
  const raizPort = dirname(dirname(fileURLToPath(import.meta.url)));
  const html = readFileSync(join(raizPort, 'casca.html'), 'utf8').replace(/\r\n/g, '\n');
  const inicio = html.indexOf('<script>\n/* Shim');
  const corpo = html.slice(inicio, html.indexOf('\n</script>', inicio));
  const bloco = corpo.slice(corpo.indexOf('>') + 1);
  const contexto = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, URL, URLSearchParams, crypto: globalThis.crypto,
    navigator: {platform: 'MacIntel', userAgent: 'teste-r6'},
    location: {href: 'tauri://localhost/casca.html?tema=claro', search: '?tema=claro'},
  };
  contexto.window = contexto;
  contexto.globalThis = contexto;
  contexto.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_config') return {dir: '/tmp/casca-teste-r6-bloco', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_mini_modo') return janelaBloco.comandoMini(args.pedido);
      return undefined;
    },
  };
  vm.createContext(contexto);
  vm.runInContext(bloco, contexto, {filename: 'bloco-r6.js', timeout: 20000});
  const deskEmbutido = contexto.window.desk;
  assert.equal(typeof deskEmbutido.miniMode, 'function');
  /* Campo a campo: o objeto nasce no realm da VM (outro protótipo). */
  const ligadoBloco = await deskEmbutido.miniMode({on: true});
  assert.equal(ligadoBloco.on, true);
  assert.equal(ligadoBloco.alwaysOnTop, true);
  assert.deepEqual(janelaBloco.limites, CANTO_MINI_ESPERADO, 'o bloco embutido encolheu a janela');
  const desligadoBloco = await deskEmbutido.miniMode({on: false});
  assert.equal(desligadoBloco.on, false);
  assert.equal(desligadoBloco.alwaysOnTop, true);
  assert.deepEqual(janelaBloco.limites, LIMITES_MAIN_FALSO, 'o bloco embutido restaurou ao desligar');
});
