// @ts-check
/* B.11 menus-Conferir (P0-1/P1-1/P1-4/P1-7 da revisão da área): a flag
   `desk.conferir` manda no item e no registro do global, a escolha do
   Conferir reconstrói o menu na hora com o rótulo novo, e o rótulo sai
   da regra fiel (escolha > Ambitus ligado > Xournal++). O escopo só-
   principal do disparo e a habilitação do Windows moram no Rust
   (`conferir.rs`, provados no `cargo test`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {appDoRotuloConferir, criarMetodosConferir} from '../casca-real/conferir-shim.mjs';

/* ---- Puros: o rótulo "Conferir {app}" fiel ---- */

test('rótulo: escolha salva manda; sem escolha vale Ambitus ligado ou Xournal++', () => {
  assert.equal(appDoRotuloConferir('Bloco de Notas', false), 'Bloco de Notas');
  assert.equal(appDoRotuloConferir('Bloco de Notas', true), 'Bloco de Notas');
  assert.equal(appDoRotuloConferir(null, true), 'Ambitus');
  assert.equal(appDoRotuloConferir(null, false), 'Xournal++');
  assert.equal(appDoRotuloConferir('', true), 'Ambitus');
  assert.equal(appDoRotuloConferir('  ', false), 'Xournal++');
  assert.equal(appDoRotuloConferir({app: 'Xournal++'}, false), 'Xournal++');
});

/* ---- Fábrica: a flag entra no registro do global ---- */

/**
 * @param {boolean | undefined} habilitado valor do fake `conferirHabilitado`
 * @returns {{metodos: Record<string, any>, definirArgs: Array<Record<string, any>>}}
 */
function montarGlobalFake(habilitado) {
  /** @type {Array<Record<string, any>>} */
  const definirArgs = [];
  const estado = {conferirGlobal: false};
  const metodos = criarMetodosConferir({
    invoke: async (comando, args) => {
      if (comando === 'casca_conferir_global_definir') {
        definirArgs.push(args || {});
        return {enabled: args?.enabled === true, registered: false, captureAvailable: true, accelerator: 'CommandOrControl+Shift+C'};
      }
      throw new Error(`comando inesperado ${comando}`);
    },
    registrarReal: () => {},
    lerEscolha: () => null,
    gravarEscolha: async () => {},
    lerGlobalSalvo: () => estado.conferirGlobal,
    gravarGlobal: async (ligado) => { estado.conferirGlobal = ligado; },
    capturaDisponivel: () => true,
    ...(habilitado === undefined ? {} : {conferirHabilitado: () => habilitado}),
  });
  return {metodos, definirArgs};
}

test('global: desk.conferir=false vai ao Rust e nada registra lá', async () => {
  const f = montarGlobalFake(false);
  await f.metodos.conferirGlobalSet(true);
  assert.deepEqual(f.definirArgs, [{enabled: true, deskConferir: false}]);
});

test('global: desk.conferir=true registra; sem a dependência vale true', async () => {
  const ligado = montarGlobalFake(true);
  await ligado.metodos.conferirGlobalSet(true);
  assert.deepEqual(ligado.definirArgs, [{enabled: true, deskConferir: true}]);
  const semDep = montarGlobalFake(undefined);
  await semDep.metodos.conferirGlobalSet(true);
  assert.deepEqual(semDep.definirArgs, [{enabled: true, deskConferir: true}]);
});

/* ---- Fiação real do shim-boot (padrão casca-b11-r5) ---- */

/** @type {Array<[string, any]>} */
const comandosMC = [];
let configFakeMC = {
  vaultPath: '', runtimePath: '/tmp/casca-mc', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
  courses: [{id: 'curso-b1', name: 'Estudo (MC)', path: '', color: '#graphite'}], hiddenCourses: [],
  desk: {conferir: false},
};
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', platform: 'MacIntel'}, configurable: true});
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandosMC.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-mc', estadoJson: '{}', pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true, virgem: false};
    }
    if (comando === 'casca_config_ler') return {existe: true, vault_existe: true, config: configFakeMC};
    if (comando === 'casca_config_gravar') { configFakeMC = JSON.parse(args.configJson); return undefined; }
    if (comando === 'casca_menu_atualizar') return 6;
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_capturar_listar') return {permission: true, windows: [
      {id: 7, app: 'Xournal++', title: 'Folha', bounds: {Width: 800, Height: 600, X: 0, Y: 0}},
      {id: 9, app: 'Ambitus', title: 'Página', bounds: {Width: 800, Height: 600, X: 0, Y: 0}},
    ]};
    if (comando === 'casca_capturar_janela') return 'data:image/png;base64,iVBORw0KGgo=';
    if (comando === 'casca_conferir_global_definir') {
      return {enabled: args?.enabled === true, registered: false, captureAvailable: true, accelerator: 'CommandOrControl+Shift+C'};
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const deskMC = globalThis.window.desk;

/** Pedidos de menu já enviados ao Rust, em ordem. */
function pedidosMC() {
  return comandosMC.filter(([c]) => c === 'casca_menu_atualizar').map(([, a]) => a.pedido);
}

/** Args de todo `casca_conferir_global_definir`, em ordem. */
function definirMC() {
  return comandosMC.filter(([c]) => c === 'casca_conferir_global_definir').map(([, a]) => a);
}

/** @param {() => boolean} condicao @param {string} nome */
async function esperarAteMC(condicao, nome) {
  const limite = Date.now() + 3000;
  while (!condicao()) {
    if (Date.now() > limite) throw new Error(`MC: tempo esgotado esperando ${nome}.`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

test('MC shim-boot: boot com desk.conferir=false pede menu sem o Conferir', async () => {
  await esperarAteMC(() => pedidosMC().length >= 1, 'pedido de boot');
  assert.equal(pedidosMC()[0].conferir, false);
});

test('MC shim-boot: captureChoose reconstrói o menu com o rótulo da escolha', async () => {
  const antes = pedidosMC().length;
  await deskMC.captureChoose({id: 9});
  await esperarAteMC(() => pedidosMC().length > antes, 'menu pós-escolha');
  assert.equal(pedidosMC().at(-1).conferirApp, 'Ambitus');
  assert.equal(pedidosMC().at(-1).conferir, false, 'a flag continua mandando no item');
});

test('MC shim-boot: global com a flag off vai ao Rust com deskConferir=false', async () => {
  await deskMC.conferirGlobalSet(true);
  assert.deepEqual(definirMC().at(-1), {enabled: true, deskConferir: false});
});

test('MC shim-boot: salvar com a flag on religiona item e registro na hora', async () => {
  const dados = await deskMC.getConfig();
  const antesMenu = pedidosMC().length;
  const antesGlobal = definirMC().length;
  await deskMC.saveConfig({...dados.config, desk: {...dados.config.desk, conferir: true}});
  await esperarAteMC(() => pedidosMC().length > antesMenu, 'menu pós-save on');
  assert.equal(pedidosMC().at(-1).conferir, true);
  await esperarAteMC(() => definirMC().length > antesGlobal, 'global reaplicado on');
  assert.deepEqual(definirMC().at(-1), {enabled: true, deskConferir: true});
});

test('MC shim-boot: salvar com a flag off tira item e registro de novo', async () => {
  const dados = await deskMC.getConfig();
  const antesMenu = pedidosMC().length;
  const antesGlobal = definirMC().length;
  await deskMC.saveConfig({...dados.config, desk: {...dados.config.desk, conferir: false}});
  await esperarAteMC(() => pedidosMC().length > antesMenu, 'menu pós-save off');
  assert.equal(pedidosMC().at(-1).conferir, false);
  await esperarAteMC(() => definirMC().length > antesGlobal, 'global reaplicado off');
  assert.deepEqual(definirMC().at(-1), {enabled: true, deskConferir: false});
});

test('MC shim-boot: captureDefault volta o rótulo ao padrão na hora', async () => {
  const antes = pedidosMC().length;
  await deskMC.captureDefault();
  await esperarAteMC(() => pedidosMC().length > antes, 'menu pós-padrão');
  assert.equal(pedidosMC().at(-1).conferirApp, 'Xournal++');
});
