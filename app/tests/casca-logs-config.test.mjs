// @ts-check
/* Logs fiéis da 1.5.3 que faltavam no porte — config:
   - boot-ipc-host.mts:145: `falha ao salvar configurações: ${code}` (config/info);
   - executable-host.cjs:44 (main.cjs:250): `${field} ignorado: o caminho muda
     só pelo botão Escolher ou Detectar` (config/info). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosConfig} from '../casca-real/config-metodos.mjs';

/**
 * @param {{falharGravar?: boolean}} [opcoes]
 */
function montarConfig(opcoes = {}) {
  let falharGravar = opcoes.falharGravar === true;
  /** @type {{config: any, bookmarks: any}} */
  const disco = {config: null, bookmarks: {}};
  let estado = {theme: 'dark'};
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  const deps = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_config_ler') {
        return {existe: disco.config != null, config: disco.config, vault_existe: disco.config != null};
      }
      if (comando === 'casca_config_gravar') {
        if (falharGravar) throw Object.assign(new Error('disco cheio'), {code: 'ENOSPC'});
        disco.config = JSON.parse(args.configJson);
        return {ok: true};
      }
      if (comando === 'casca_bookmarks_ler') return disco.bookmarks;
      if (comando === 'casca_bookmarks_gravar') {
        disco.bookmarks = JSON.parse(args.storeJson);
        return {ok: true};
      }
      if (comando === 'casca_listar_pdfs') return [];
      return undefined;
    },
    registrarReal: () => {},
    registrarChamada: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      logs.push({area, level, msg});
    },
    dirCasca: () => '/tmp/casca-teste-logs-config',
    lerConfigCasca: async () => ({virgem: true, dir: '/tmp/casca-teste-logs-config'}),
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => { estado = {...estado, ...patch}; },
    idiomaAtual: () => /** @type {any} */ (estado.uiLanguage) === 'en' ? 'en' : 'pt-BR',
    definirIdioma: (/** @type {string} */ novo) => { /** @type {any} */ (estado).uiLanguage = novo; },
    tutorLigado: () => false,
    relinkTutor: async () => ({relinked: false}),
    dadosLegados: async (/** @type {any} */ salvo) => ({
      needsSetup: false, courseId: 'curso-b1', courses: [{id: 'curso-b1'}], state: salvo, config: {},
    }),
    comMetaTutor: async (/** @type {any} */ dados) => dados,
    fatosTutor: () => ({ligado: false, binario: ''}),
    capturarAtiva: () => false,
  };
  return {deps, metodos: criarMetodosConfig(/** @type {any} */ (deps)).metodos, logs, disco, setFalhar: (/** @type {boolean} */ v) => { falharGravar = v; }};
}

test('logs 1.5.3 config: falha ao salvar configurações grava config/info com o código', async () => {
  const fabrica = montarConfig({falharGravar: true});
  await assert.rejects(
    fabrica.metodos.saveConfig({vaultPath: '/v', courses: []}),
    /disco cheio/,
  );
  assert.deepEqual(fabrica.logs, [
    {area: 'config', level: 'info', msg: 'falha ao salvar configurações: ENOSPC'},
  ]);
});

test('logs 1.5.3 config: erro estruturado do Rust leva o código à linha e mantém a mensagem da tela', async () => {
  const fabrica = montarConfig();
  const mensagemRust = 'gravar_atomico: recebido caminho "/v/config.json"; esperado gravar: disco cheio';
  const invokeOriginal = fabrica.deps.invoke;
  fabrica.deps.invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config_gravar') throw {message: mensagemRust, code: 'ENOSPC'};
    return invokeOriginal(comando, args);
  };
  await assert.rejects(
    fabrica.metodos.saveConfig({vaultPath: '/v', courses: []}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === mensagemRust && erro.code === 'ENOSPC',
  );
  assert.deepEqual(fabrica.logs, [
    {area: 'config', level: 'info', msg: 'falha ao salvar configurações: ENOSPC'},
  ]);
});

test('logs 1.5.3 config: salvar com sucesso grava config/info configurações salvas (boot-ipc-host.mts:149)', async () => {
  const fabrica = montarConfig();
  await fabrica.metodos.saveConfig({vaultPath: '/v', courses: []});
  assert.deepEqual(fabrica.logs, [
    {area: 'config', level: 'info', msg: 'configurações salvas'},
  ]);
});

test('logs 1.5.3 config: executável fora do seletor é ignorado e loga config/info', async () => {
  const fabrica = montarConfig();
  await fabrica.metodos.saveConfig({vaultPath: '/v', courses: [], opencodePath: '/digitado/opencode'});
  assert.equal(fabrica.disco.config.opencodePath, '', 'o caminho digitado não entra no config');
  assert.deepEqual(fabrica.logs, [
    {area: 'config', level: 'info', msg: 'opencodePath ignorado: o caminho muda só pelo botão Escolher ou Detectar'},
    {area: 'config', level: 'info', msg: 'configurações salvas'},
  ]);
});

test('logs 1.5.3 config: caminho vazio não gera aviso de executável ignorado', async () => {
  const fabrica = montarConfig();
  await fabrica.metodos.saveConfig({vaultPath: '/v', courses: [], opencodePath: '', xournalPath: '', claudePath: ''});
  assert.deepEqual(fabrica.logs, [
    {area: 'config', level: 'info', msg: 'configurações salvas'},
  ]);
});

test('logs 1.5.3 config: erro estruturado do Rust não vira [object Object] no diagnóstico da calculadora', async () => {
  const {deps, metodos, disco} = montarConfig();
  disco.config = {desk: {calculator: false}};
  /** @type {Array<[string, unknown]>} */
  const chamadas = [];
  const invokeBase = deps.invoke;
  deps.invoke = async (comando, args) => {
    if (comando === 'casca_config_gravar') throw {message: 'disco cheio', code: 'ENOSPC'};
    return invokeBase(comando, args);
  };
  /** @type {any} */ (deps).registrarChamada = (/** @type {string} */ nome, /** @type {unknown} */ detalhe) => { chamadas.push([nome, detalhe]); };
  await metodos.setCalculatorVisible(true);
  assert.deepEqual(chamadas.filter(([nome]) => nome === 'setCalculatorVisibleFalha'), [['setCalculatorVisibleFalha', 'disco cheio']]);
});
