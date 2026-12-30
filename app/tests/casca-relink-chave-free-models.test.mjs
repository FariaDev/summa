// @ts-check
/* Regressão #1148: o contrato `relink: {relinked, busy?}` de
   `provedores-shim.mjs` precisa disparar `reconnectAfterBridgeStop()` no
   renderer fiel `casca-real/src/study/free-models.mjs` ao salvar, colar,
   importar `auth.json` ou remover a chave pela UI.
   Também fixa o encadeamento fiel da chave pela UI: `casca_cofre_testar`
   com a chave antes de `casca_cofre_gravar`, sem gravar/religar quando o
   teste recusa ou falha, e `#cfg-opencode-remove` passando por
   `casca_cofre_status`/`casca_cofre_apagar` até religar. Tudo com invoke
   falso e chave sintética, sem Keychain/rede. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';
import {criarMetodosProvedores} from '../casca-real/provedores-shim.mjs';

const CHAVE = 'sk-teste-sintetico-0123456789abcdef';
const IDS_DOM = [
  'free-models-dialog',
  'free-models-status',
  'free-models-title',
  'free-models-open-site',
  'free-models-have-key',
  'free-models-authfile',
  'free-models-clip',
  'free-models-clip-yes',
  'free-models-clip-no',
  'free-models-masked',
  'free-models-start',
  'free-models-key-use',
  'free-models-key',
  'cfg-opencode-key',
  'cfg-opencode-status',
  'cfg-opencode-save',
  'cfg-opencode-usefile',
  'cfg-opencode-usefile-note',
  'cfg-opencode-test',
  'cfg-opencode-remove',
  'cfg-opencode-create',
];

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
for (const id of IDS_DOM) {
  const el = doc.createElement(id.endsWith('dialog') ? 'dialog' : id.endsWith('key') ? 'input' : 'button');
  el.id = id;
  if (id === 'free-models-dialog') {
    el.close = () => { el.open = false; };
    el.showModal = () => { el.open = true; };
  }
  doc.body.appendChild(el);
}

/**
 * @param {() => Promise<{relinked: boolean, busy?: boolean}>} relinkTutor
 * @param {{testar?: any, testarErro?: unknown, gravar?: any, gravarErro?: unknown,
 *   status?: any, statusErro?: unknown, apagar?: any, apagarErro?: unknown,
 *   authInfo?: any, confirmar?: boolean, confirmarErro?: unknown}} [opcoes]
 */
function criarCenario(relinkTutor, opcoes = {}) {
  const registro = {connect: 0, relink: 0, invokes: [], eventos: [], logs: []};
  /** @param {Record<string, any>} evento */
  const anotarEvento = (evento) => { registro.eventos.push(evento); };
  let estado = {opencodeModel: ''};
  const metodos = criarMetodosProvedores(/** @type {any} */ ({
    invoke: async (/** @type {string} */ comando, /** @type {Record<string, any>} */ args) => {
      const chamada = args === undefined ? {comando} : {comando, args};
      registro.invokes.push(chamada);
      anotarEvento({tipo: 'invoke', ...chamada});
      if (comando === 'casca_cofre_testar') {
        if (opcoes.testarErro !== undefined) throw opcoes.testarErro;
        return typeof opcoes.testar === 'function' ? opcoes.testar(registro.invokes) : (opcoes.testar ?? {outcome: 'ok', masked: 'sk-••••cdef'});
      }
      if (comando === 'casca_cofre_gravar') {
        if (opcoes.gravarErro !== undefined) throw opcoes.gravarErro;
        return typeof opcoes.gravar === 'function' ? opcoes.gravar(registro.invokes) : (opcoes.gravar ?? {outcome: 'ok', masked: 'sk-••••cdef'});
      }
      if (comando === 'casca_cofre_status') {
        if (opcoes.statusErro !== undefined) throw opcoes.statusErro;
        return typeof opcoes.status === 'function' ? opcoes.status(registro.invokes) : (opcoes.status ?? {saved: true, readable: true, masked: 'sk-••••cdef'});
      }
      if (comando === 'casca_cofre_apagar') {
        if (opcoes.apagarErro !== undefined) throw opcoes.apagarErro;
        return opcoes.apagar ?? true;
      }
      if (comando === 'casca_auth_info') return opcoes.authInfo ?? {exists: true, display: '~/.local/share/opencode/auth.json'};
      if (comando === 'casca_auth_usar') return {ok: true, outcome: 'ok', message: 'freeModels.test.ok', masked: 'sk-••••cdef'};
      return undefined;
    },
    registrarReal: () => {},
    registrarChamada: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      registro.logs.push({area, level, msg});
    },
    tutorLigado: () => true,
    tutorHttp: async () => ({status: 200, payload: {data: []}}),
    tutorOAuthIniciar: async () => ({status: 200, payload: {data: {}}}),
    tutorBinario: () => 'opencode-fake',
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => {
      estado = {...estado, ...patch};
      anotarEvento({tipo: 'aplicarEstado', patch});
    },
    relinkTutor: async () => {
      registro.relink += 1;
      anotarEvento({tipo: 'relink'});
      return await relinkTutor();
    },
    confirmar: async () => {
      anotarEvento({tipo: 'confirmar'});
      if (opcoes.confirmarErro !== undefined) throw opcoes.confirmarErro;
      return opcoes.confirmar !== false;
    },
    binarioConfigurado: () => '',
    idioma: () => 'pt-BR',
  }));
  const desk = instalarDeskFake({
    ...metodos,
    connect: async () => {
      registro.connect += 1;
      anotarEvento({tipo: 'connect'});
      return {engine: 'opencode', models: [], session: '/sessao.jsonl'};
    },
  });
  return {metodos, desk, registro};
}

instalarDeskFake({});
const {S} = await import('../casca-real/src/state.mjs');
const {startWithKey} = await import('../casca-real/src/study/free-models.mjs');
const {t} = await import('../casca-real/src/ui-text.mjs');

const tick = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));
const statusTexto = () => doc.querySelector('#cfg-opencode-status').textContent;
const limparStatus = () => { doc.querySelector('#cfg-opencode-status').textContent = ''; };

function prepararEstadoConectado() {
  S.busy = false;
  S.switching = false;
  S.connected = true;
  S.connectCancelled = false;
  S.currentSession = '/sessao.jsonl';
  S.engine = 'opencode';
  S.link = {state: 'online', label: '', reason: ''};
  S.connecting = null;
  S.connectingSession = null;
}

test('#1148 free-models.mjs: salvar, importar auth.json e remover via UI disparam reconnect quando relink.relinked é true', async () => {
  const {registro} = criarCenario(async () => ({relinked: true}));
  const campo = doc.querySelector('#cfg-opencode-key');
  const salvar = doc.querySelector('#cfg-opencode-save');
  const usarArquivo = doc.querySelector('#cfg-opencode-usefile');
  const remover = doc.querySelector('#cfg-opencode-remove');

  prepararEstadoConectado();
  campo.value = CHAVE;
  await salvar.onclick();
  await tick();
  assert.equal(registro.connect, 1, 'salvar chave pela UI dispara reconnectAfterBridgeStop');

  prepararEstadoConectado();
  await usarArquivo.onclick();
  await tick();
  assert.equal(registro.connect, 2, 'importar auth.json pela UI dispara reconnectAfterBridgeStop');

  prepararEstadoConectado();
  await remover.onclick();
  await tick();
  assert.equal(registro.connect, 3, 'remover chave pela UI dispara reconnectAfterBridgeStop');
});

test('#1148 free-models.mjs: colar chave (startWithKey) dispara reconnect apenas com relink.relinked true', async () => {
  const descritor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    value: {...globalThis.navigator, clipboard: {readText: async () => CHAVE}},
    configurable: true,
  });
  try {
    const ativo = criarCenario(async () => ({relinked: true}));
    prepararEstadoConectado();
    assert.deepEqual(await ativo.metodos.opencodeClipboardPeek(), {found: true, masked: 'sk-••••cdef'});
    await startWithKey(await ativo.metodos.opencodeClipboardAccept());
    await tick();
    assert.equal(ativo.registro.connect, 1, 'clipboard com relink.relinked=true religa');

    const ocupado = criarCenario(async () => ({relinked: false, busy: true}));
    prepararEstadoConectado();
    doc.querySelector('#cfg-opencode-key').value = CHAVE;
    await doc.querySelector('#cfg-opencode-save').onclick();
    await tick();
    assert.equal(ocupado.registro.connect, 0, 'salvar com busy=true não religa');

    prepararEstadoConectado();
    await doc.querySelector('#cfg-opencode-remove').onclick();
    await tick();
    assert.equal(ocupado.registro.connect, 0, 'remover com busy=true não religa');

    prepararEstadoConectado();
    await doc.querySelector('#cfg-opencode-usefile').onclick();
    await tick();
    assert.equal(ocupado.registro.connect, 0, 'importar auth.json com busy=true não religa');

    prepararEstadoConectado();
    assert.deepEqual(await ocupado.metodos.opencodeClipboardPeek(), {found: true, masked: 'sk-••••cdef'});
    await startWithKey(await ocupado.metodos.opencodeClipboardAccept());
    await tick();
    assert.equal(ocupado.registro.connect, 0, 'clipboard com busy=true não religa');
  } finally {
    if (descritor) Object.defineProperty(globalThis, 'navigator', descritor);
    else delete /** @type {any} */ (globalThis).navigator;
  }
});

test('chave pela UI: salvar chama casca_cofre_testar e depois casca_cofre_gravar com a chave sintética e religa', async () => {
  const {registro} = criarCenario(async () => ({relinked: true}));
  const campo = doc.querySelector('#cfg-opencode-key');
  const salvar = doc.querySelector('#cfg-opencode-save');
  prepararEstadoConectado();
  campo.value = CHAVE;
  limparStatus();
  await salvar.onclick();
  await tick();
  assert.deepEqual(registro.invokes, [
    {comando: 'casca_cofre_testar', args: {chave: CHAVE}},
    {comando: 'casca_cofre_gravar', args: {chave: CHAVE}},
    {comando: 'casca_cofre_status'},
    {comando: 'casca_auth_info'},
  ]);
  assert.deepEqual(registro.eventos, [
    {tipo: 'invoke', comando: 'casca_cofre_testar', args: {chave: CHAVE}},
    {tipo: 'invoke', comando: 'casca_cofre_gravar', args: {chave: CHAVE}},
    {tipo: 'aplicarEstado', patch: {opencodeModel: ''}},
    {tipo: 'relink'},
    {tipo: 'connect'},
    {tipo: 'invoke', comando: 'casca_cofre_status'},
    {tipo: 'invoke', comando: 'casca_auth_info'},
  ]);
  assert.equal(registro.relink, 1);
  assert.equal(registro.connect, 1);
  assert.equal(statusTexto(), t('freeModels.done.openCode'));
  assert.deepEqual(registro.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave guardada (campo)'},
  ]);
  assert.ok(!JSON.stringify(registro.logs).includes(CHAVE), 'a chave sintética não vai ao log');
});

test('chave pela UI: opencodeKeySave devolve relink aninhado e sem relinked plano na gravação ok', async () => {
  const {metodos, registro} = criarCenario(async () => ({relinked: true}));
  const resultado = await metodos.opencodeKeySave(CHAVE);
  assert.deepEqual(resultado, {
    ok: true,
    outcome: 'ok',
    message: 'freeModels.test.ok',
    masked: 'sk-••••cdef',
    relink: {relinked: true},
  });
  assert.equal('relinked' in resultado, false);
  assert.deepEqual(registro.invokes, [
    {comando: 'casca_cofre_testar', args: {chave: CHAVE}},
    {comando: 'casca_cofre_gravar', args: {chave: CHAVE}},
  ]);
  assert.deepEqual(registro.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave guardada (campo)'},
  ]);
});

test('chave pela UI: teste com outcome não-ok não chama casca_cofre_gravar nem religa e mostra freeModels.test.*', async () => {
  const casos = [
    ['invalid', 'freeModels.test.invalid'],
    ['network', 'freeModels.test.network'],
    ['billing', 'freeModels.test.billing'],
    ['unexpected', 'freeModels.test.unexpected'],
    ['unauthorized', 'freeModels.test.unexpected'],
  ];
  const campo = doc.querySelector('#cfg-opencode-key');
  const salvar = doc.querySelector('#cfg-opencode-save');
  for (const [outcome, mensagem] of casos) {
    const {registro} = criarCenario(async () => ({relinked: true}), {testar: {outcome, masked: '••••'}});
    prepararEstadoConectado();
    campo.value = CHAVE;
    limparStatus();
    await salvar.onclick();
    await tick();
    assert.deepEqual(registro.invokes, [{comando: 'casca_cofre_testar', args: {chave: CHAVE}}], outcome);
    assert.equal(registro.relink, 0, `${outcome}: não religa`);
    assert.equal(registro.connect, 0, `${outcome}: não reconecta`);
    assert.equal(statusTexto(), mensagem, `${outcome}: status`);
    assert.deepEqual(registro.logs, [{area: 'opencode', level: 'info', msg: `teste da chave: ${outcome}`}], outcome);
    assert.ok(!JSON.stringify(registro.logs).includes(CHAVE), `${outcome}: a chave não vai ao log`);
    assert.ok(!registro.eventos.some((evento) => evento.comando === 'casca_cofre_gravar'), `${outcome}: sem gravar`);
  }
});

test('chave pela UI: erro no casca_cofre_testar não chama casca_cofre_gravar nem religa', async () => {
  const erro = new Error('falha sintética no teste da chave');
  const {registro} = criarCenario(async () => ({relinked: true}), {testarErro: erro});
  prepararEstadoConectado();
  doc.querySelector('#cfg-opencode-key').value = CHAVE;
  limparStatus();
  await doc.querySelector('#cfg-opencode-save').onclick();
  await tick();
  assert.deepEqual(registro.invokes, [{comando: 'casca_cofre_testar', args: {chave: CHAVE}}]);
  assert.equal(registro.relink, 0);
  assert.equal(registro.connect, 0);
  assert.equal(statusTexto(), erro.message);
  assert.deepEqual(registro.logs, []);
  assert.ok(!JSON.stringify(registro.logs).includes(CHAVE));
});

test('chave pela UI: chave fora da forma não invoca o cofre nem religa', async () => {
  const campo = doc.querySelector('#cfg-opencode-key');
  const salvar = doc.querySelector('#cfg-opencode-save');
  for (const invalida of ['', 'curta']) {
    const {registro} = criarCenario(async () => ({relinked: true}));
    prepararEstadoConectado();
    campo.value = invalida;
    limparStatus();
    await salvar.onclick();
    await tick();
    assert.deepEqual(registro.invokes, [], `chave ${JSON.stringify(invalida)}: sem invoke`);
    assert.equal(registro.relink, 0);
    assert.equal(registro.connect, 0);
    assert.equal(statusTexto(), 'freeModels.test.shape');
    assert.deepEqual(registro.logs, [{area: 'opencode', level: 'info', msg: 'teste da chave: shape'}]);
  }
});

test('chave pela UI: recusa ao gravar não religa nem reconecta e mantém a mensagem do cofre', async () => {
  const {registro} = criarCenario(async () => ({relinked: true}), {gravar: {outcome: 'vaultUnavailable', masked: 'sk-••••cdef'}});
  prepararEstadoConectado();
  doc.querySelector('#cfg-opencode-key').value = CHAVE;
  limparStatus();
  await doc.querySelector('#cfg-opencode-save').onclick();
  await tick();
  assert.deepEqual(registro.invokes, [
    {comando: 'casca_cofre_testar', args: {chave: CHAVE}},
    {comando: 'casca_cofre_gravar', args: {chave: CHAVE}},
  ]);
  assert.equal(registro.relink, 0);
  assert.equal(registro.connect, 0);
  assert.equal(statusTexto(), 'freeModels.save.noVault');
  assert.deepEqual(registro.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave não guardada: \uE000err.opencode.vaultUnavailable'},
  ]);
  assert.ok(!JSON.stringify(registro.logs).includes(CHAVE));
});

test('chave pela UI: remover confere a máscara antes, chama casca_cofre_apagar e religa depois', async () => {
  const {registro} = criarCenario(async () => ({relinked: true}));
  prepararEstadoConectado();
  limparStatus();
  await doc.querySelector('#cfg-opencode-remove').onclick();
  await tick();
  assert.deepEqual(registro.invokes, [
    {comando: 'casca_cofre_status'},
    {comando: 'casca_cofre_status'},
    {comando: 'casca_cofre_apagar'},
    {comando: 'casca_cofre_status'},
    {comando: 'casca_auth_info'},
  ]);
  assert.deepEqual(registro.eventos, [
    {tipo: 'invoke', comando: 'casca_cofre_status'},
    {tipo: 'confirmar'},
    {tipo: 'invoke', comando: 'casca_cofre_status'},
    {tipo: 'invoke', comando: 'casca_cofre_apagar'},
    {tipo: 'aplicarEstado', patch: {opencodeModel: ''}},
    {tipo: 'relink'},
    {tipo: 'connect'},
    {tipo: 'invoke', comando: 'casca_cofre_status'},
    {tipo: 'invoke', comando: 'casca_auth_info'},
  ]);
  assert.equal(registro.relink, 1);
  assert.equal(registro.connect, 1);
  assert.equal(statusTexto(), t('freeModels.settings.removed'));
  assert.deepEqual(registro.logs, [{area: 'opencode', level: 'info', msg: 'chave removida'}]);
});

test('chave pela UI: remoção com máscara trocada cancela sem chamar casca_cofre_apagar', async () => {
  let leituras = 0;
  const {registro} = criarCenario(async () => ({relinked: true}), {
    status: () => {
      leituras += 1;
      return {saved: true, readable: true, masked: leituras === 1 ? 'sk-••••cdef' : 'sk-••••ffff'};
    },
  });
  prepararEstadoConectado();
  limparStatus();
  await doc.querySelector('#cfg-opencode-remove').onclick();
  await tick();
  assert.deepEqual(registro.invokes, [
    {comando: 'casca_cofre_status'},
    {comando: 'casca_cofre_status'},
  ]);
  assert.deepEqual(registro.eventos, [
    {tipo: 'invoke', comando: 'casca_cofre_status'},
    {tipo: 'confirmar'},
    {tipo: 'invoke', comando: 'casca_cofre_status'},
  ]);
  assert.equal(registro.relink, 0);
  assert.equal(registro.connect, 0);
  assert.equal(statusTexto(), 'freeModels.cancelled');
  assert.deepEqual(registro.logs, []);
  assert.ok(!registro.invokes.some((chamada) => chamada.comando === 'casca_cofre_apagar'));
});
