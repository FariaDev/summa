// @ts-check
/* R10 (revisão geral B.11): falha de escrita injetada (invoke que rejeita)
   nas quatro escritas que engoliam o erro — patch de preferência
   (`aplicarPatchEstado` via `languageSet`), loja de sessões
   (`session`/`courseStates` do estado via shim-boot), `sidechatAlwaysOnTop` e
   limites/estado do sidechat solto (eventos `casca-sidechat-limites` /
   `casca-sidechat-fechou`) — prova o MESMO watchdog do save principal:
   silêncio nas 2 primeiras falhas, `onDeskSaveStuck(true)` na 3ª uma só
   vez, `false` ao primeiro sucesso. O caminho de sucesso fica inalterado
   (patch aplicado, retorno do método, sessão criada). R17: os métodos de
   config são os reais do spread, não os literais mortos antigos. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';

/** @type {Array<[string, any]>} */
const comandos = [];
/** @type {Record<string, (evento: any) => void>} */
const escutas = {};
let gravarEstadoFalha = false;

globalThis.window = globalThis;
/** @type {any} */ (globalThis).dispatchEvent = () => true;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {
  event: {
    listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ tratar) => {
      escutas[canal] = tratar;
      return () => {};
    },
  },
};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-teste-r10', estadoJson: null, pdf: null, medir: false,
        tutorFake: false, tutorBinario: '', capturarDisponivel: true,
        atualizadorDisponivel: false, atualizadorCheck: false, rolarCasca: false,
      };
    }
    if (comando === 'casca_gravar_estado') {
      if (gravarEstadoFalha) throw new Error('disco cheio de mentira');
      return undefined;
    }
    if (comando === 'casca_menu_atualizar') return 6;
    if (comando === 'emitir_evento') return undefined;
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-r10/runtime/opencode-workspaces/${args.id}`;
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

/** @param {number} ms */
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** Registra o aviso do watchdog e devolve o cancelamento + a lista. */
function ouvirAvisos() {
  /** @type {Array<any>} */
  const avisos = [];
  const cancelar = desk.onDeskSaveStuck((/** @type {any} */ dado) => avisos.push(dado));
  return {avisos, cancelar};
}

/** Fecha um teste deixando o watchdog zerado (sucesso limpa contador/aviso). */
async function zerarWatchdog() {
  gravarEstadoFalha = false;
  await desk.save({});
}

test('R10 patch: languageSet com disco falhando avisa na 3ª e limpa no sucesso', async () => {
  const {avisos, cancelar} = ouvirAvisos();
  gravarEstadoFalha = true;
  const primeira = await desk.languageSet({ui: 'en'});
  assert.deepEqual(primeira, {ui: 'en', tutor: 'follow', chosen: true});
  await desk.languageSet({ui: 'pt-BR'});
  assert.deepEqual(avisos, []);
  await desk.languageSet({ui: 'en'});
  assert.deepEqual(avisos, [true]);
  await desk.languageSet({ui: 'pt-BR'});
  assert.deepEqual(avisos, [true]);
  gravarEstadoFalha = false;
  await desk.languageSet({ui: 'pt-BR'});
  assert.deepEqual(avisos, [true, false]);
  assert.equal((await desk.languageGet()).ui, 'pt-BR');
  cancelar();
  await zerarWatchdog();
});

test('R10 sidechatAlwaysOnTop: a escrita do flag conta no mesmo watchdog', async () => {
  const {avisos, cancelar} = ouvirAvisos();
  gravarEstadoFalha = true;
  assert.equal(await desk.sidechatAlwaysOnTop(false), false);
  assert.equal(await desk.sidechatAlwaysOnTop(true), true);
  assert.deepEqual(avisos, []);
  assert.equal(await desk.sidechatAlwaysOnTop(true), true);
  assert.deepEqual(avisos, [true]);
  gravarEstadoFalha = false;
  assert.equal(await desk.sidechatAlwaysOnTop(true), true);
  assert.deepEqual(avisos, [true, false]);
  cancelar();
  await zerarWatchdog();
});

test('R10 limites do sidechat solto: debounce grava pelo watchdog', async () => {
  assert.equal(typeof escutas['casca-sidechat-limites'], 'function');
  const {avisos, cancelar} = ouvirAvisos();
  gravarEstadoFalha = true;
  for (let rodada = 0; rodada < 3; rodada += 1) {
    escutas['casca-sidechat-limites']({payload: {width: 300 + rodada, height: 400, x: 1, y: 2}});
    await esperar(750);
    if (rodada < 2) assert.deepEqual(avisos, [], `rodada ${rodada}`);
  }
  assert.deepEqual(avisos, [true]);
  gravarEstadoFalha = false;
  escutas['casca-sidechat-limites']({payload: {width: 320, height: 400, x: 1, y: 2}});
  await esperar(750);
  assert.deepEqual(avisos, [true, false]);
  cancelar();
  await zerarWatchdog();
});

test('R10 fechou do sidechat solto: o estado devolvido grava pelo watchdog', async () => {
  assert.equal(typeof escutas['casca-sidechat-fechou'], 'function');
  globalThis.document = {querySelector: () => null};
  try {
    const {avisos, cancelar} = ouvirAvisos();
    gravarEstadoFalha = true;
    escutas['casca-sidechat-fechou']({payload: undefined});
    await esperar(30);
    escutas['casca-sidechat-fechou']({payload: undefined});
    await esperar(30);
    assert.deepEqual(avisos, []);
    escutas['casca-sidechat-fechou']({payload: undefined});
    await esperar(30);
    assert.deepEqual(avisos, [true]);
    gravarEstadoFalha = false;
    escutas['casca-sidechat-fechou']({payload: undefined});
    await esperar(30);
    assert.deepEqual(avisos, [true, false]);
    cancelar();
    await zerarWatchdog();
  } finally {
    delete globalThis.document;
  }
});

test('R10 loja de sessões: newSession com o estado falhando conta no watchdog e não lança', async () => {
  const internosAnteriores = globalThis.__TAURI_INTERNALS__;
  const deskAnterior = globalThis.window.desk;
  let estadoFalha = true;
  /** @type {string | null} */
  let estadoJson = null;
  /** @type {Map<string, string>} */
  const conversas = new Map();
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_config') {
        return {dir: '/tmp/casca-teste-r10-ls', estadoJson: null, pdf: null, medir: false,
          tutorFake: true, tutorReal: false, tutorBinario: '', capturarDisponivel: true};
      }
      if (comando === 'casca_conversa_ler') return conversas.get(String(args?.nome || '')) ?? null;
      if (comando === 'casca_conversa_gravar') {
        conversas.set(String(args?.nome || ''), String(args?.texto || ''));
        return `/tmp/casca-teste-r10-ls/conversations/${String(args?.nome || '')}`;
      }
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_conversa_turno_remover') return false;
      if (comando === 'casca_gravar_estado') {
        if (estadoFalha) throw new Error('disco cheio de mentira');
        estadoJson = String(args?.estadoJson || '{}');
        return undefined;
      }
      if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-r10-ls/runtime/opencode-workspaces/${args.id}`;
      if (comando === 'casca_tutor_http') {
        if (args?.rota === '/api/model') return {status: 200, payload: {data: [{id: 'modelo', providerID: 'opencode', name: 'Modelo'}]}};
        return {status: 200, payload: {data: {id: 'ses_local_1'}}};
      }
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      return undefined;
    },
  };
  try {
    await import('../casca-real/shim-boot.mjs?r10-loja-sessao');
    const deskNovo = globalThis.window.desk;
    /** @type {boolean[]} */
    const avisos = [];
    const cancelar = deskNovo.onDeskSaveStuck((/** @type {boolean} */ dado) => { avisos.push(dado); });
    try {
      const primeira = await deskNovo.newSession();
      assert.match(primeira.session, /\/conversations\/opencode-[0-9a-f-]{36}\.json$/,
        'sessão = caminho absoluto do descritor, como a fiel');
      await deskNovo.newSession();
      await deskNovo.newSession();
      assert.deepEqual(avisos, [true], '3 falhas seguidas do estado disparam o aviso uma vez');
      assert.equal(estadoJson, null, 'nada persistiu enquanto o disco falhava');
      estadoFalha = false;
      const quarta = await deskNovo.newSession();
      assert.deepEqual(avisos, [true, false], 'o primeiro sucesso zera e limpa o aviso');
      assert.match(quarta.session, /\/conversations\/opencode-[0-9a-f-]{36}\.json$/);
      const salvo = JSON.parse(String(estadoJson || '{}'));
      assert.equal(salvo.session, quarta.session, 'o estado gravado aponta para o descritor da quarta conversa');
      const listaSalva = salvo.courseStates?.['curso-b1']?.sessions || [];
      assert.equal(listaSalva.length, 4, 'a lista do curso persiste as quatro conversas da sessão viva');
      assert.ok(quarta.sessions.some((/** @type {any} */ s) => s.id === quarta.session.match(/opencode-([0-9a-f-]{36})\.json$/)?.[1]));
    } finally {
      cancelar();
    }
  } finally {
    globalThis.__TAURI_INTERNALS__ = internosAnteriores;
    globalThis.window.desk = deskAnterior;
  }
});

test('R17: firstRunDefaults é o real do config (dataFolder), não o literal morto', async () => {
  const padrao = await desk.firstRunDefaults();
  assert.equal(padrao.dataFolder, '/tmp/casca-teste-r10/Documents/Summa');
  assert.equal(padrao.name, undefined);
  const presets = await desk.layoutPresetsGet();
  assert.notEqual(presets, undefined);
});
