// @ts-check
/* Logs fiéis da 1.5.3 que faltavam no porte — chave do OpenCode:
   - opencode-host.cjs:203: `chave não guardada: ${error.message}` (opencode/info);
   - opencode-host.cjs:242: `auth.json do OpenCode não lido: ${error.code || 'ilegível'}`
     (opencode/info). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {criarMetodosProvedores} from '../casca-real/provedores-shim.mjs';
import {createI18n} from '../casca-real/src/i18n.mjs';
import {logEntryLine} from '../casca-real/src/log-entry.mjs';

const CHAVE = 'sk-teste-sintetico-0123456789abcdef';

/**
 * @param {{gravarErro?: any, gravarResultado?: any, authUso?: any, authRejeita?: boolean, confirmar?: boolean,
 *   cofreTestar?: any, cofreStatus?: any, apagarErro?: any, tutorLigado?: boolean,
 *   tutorHttp?: (metodo: string, rota: string, corpo?: unknown) => Promise<{status: number, payload: any}>,
 *   relinkTutor?: () => Promise<{relinked: boolean, busy?: boolean}>, detectado?: string}} [opcoes]
 */
function montarProvedores(opcoes = {}) {
  const chamadas = [];
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  let estado = {opencodeModel: ''};
  const deps = {
    invoke: async (/** @type {string} */ comando, args = {}) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_cofre_testar') return opcoes.cofreTestar ?? {outcome: 'ok', masked: 'sk-••••cdef'};
      if (comando === 'casca_cofre_gravar') {
        if (opcoes.gravarErro !== undefined) throw opcoes.gravarErro;
        return opcoes.gravarResultado ?? {outcome: 'ok', masked: 'sk-••••cdef'};
      }
      if (comando === 'casca_cofre_status') return opcoes.cofreStatus ?? {saved: true, readable: true, masked: 'sk-••••cdef'};
      if (comando === 'casca_cofre_apagar') {
        if (opcoes.apagarErro !== undefined) throw opcoes.apagarErro;
        return true;
      }
      if (comando === 'casca_auth_info') return {exists: true, display: '~/.local/share/opencode/auth.json'};
      if (comando === 'casca_auth_usar') {
        if (opcoes.authRejeita) throw new Error('falha de leitura sintética');
        return opcoes.authUso ?? {ok: true, outcome: 'ok', message: 'freeModels.test.ok', masked: 'sk-••••cdef'};
      }
      if (comando === 'casca_opencode_abrir_console') return undefined;
      if (comando === 'casca_opencode_detectado') return opcoes.detectado ?? '';
      return undefined;
    },
    registrarReal: () => {},
    registrarChamada: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      logs.push({area, level, msg});
    },
    tutorLigado: () => opcoes.tutorLigado === true,
    tutorHttp: opcoes_tutorHttp(opcoes),
    tutorOAuthIniciar: async (/** @type {string} */ integrationId, /** @type {string} */ methodId) => {
      chamadas.push(['casca_tutor_oauth_iniciar', {integrationId, methodId}]);
      return opcoes_tutorHttp(opcoes)('POST', `/api/integration/${integrationId}/connect/oauth`, {methodID: methodId});
    },
    tutorBinario: () => 'opencode-fake',
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => { estado = {...estado, ...patch}; },
    relinkTutor: opcoes.relinkTutor ?? (async () => ({relinked: true})),
    confirmar: async () => opcoes.confirmar !== false,
    binarioConfigurado: () => '',
    idioma: () => 'pt-BR',
  };
  return {metodos: criarMetodosProvedores(/** @type {any} */ (deps)), logs, chamadas, estadoDe: () => estado};
}

/** @param {{tutorHttp?: (metodo: string, rota: string, corpo?: unknown) => Promise<{status: number, payload: any}>}} opcoes */
function opcoes_tutorHttp(opcoes) {
  return opcoes.tutorHttp ?? (async () => ({status: 200, payload: {data: []}}));
}

test('logs 1.5.3 opencode: cofre recusa guardar a chave e grava a chave crua err.opencode.vaultUnavailable (opencode-key-store.cjs:108; opencode-host.cjs:203)', async () => {
  const cena = montarProvedores({gravarResultado: {outcome: 'vaultUnavailable', masked: 'sk-••••cdef'}});
  const resultado = await cena.metodos.opencodeKeySave(CHAVE);
  assert.deepEqual(resultado, {ok: false, outcome: 'vault', message: 'freeModels.save.noVault', masked: 'sk-••••cdef', relinked: false});
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave não guardada: \uE000err.opencode.vaultUnavailable'},
  ]);
  assert.ok(!JSON.stringify(cena.logs).includes(CHAVE), 'a chave não vai ao log');
});

test('logs 1.5.3 opencode: falha do invoke do cofre também grava a chave crua fiel e nunca o texto do keyring nem a chave', async () => {
  const cena = montarProvedores({gravarErro: new Error(`SecItemAdd devolveu -25308 com ${CHAVE}`)});
  const resultado = await cena.metodos.opencodeKeySave(CHAVE);
  assert.deepEqual(resultado, {ok: false, outcome: 'vault', message: 'freeModels.save.noVault', masked: 'sk-••••cdef', relinked: false});
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave não guardada: \uE000err.opencode.vaultUnavailable'},
  ]);
  assert.ok(!JSON.stringify(cena.logs).includes('SecItemAdd'), 'texto do keyring não vai ao log');
  assert.ok(!JSON.stringify(cena.logs).includes(CHAVE), 'a chave não vai ao log');
});

test('logs 1.5.3 opencode: save com chave inválida/vazia grava a chave crua err.opencode.badKey (opencode-key-store.cjs:107)', async () => {
  const cena = montarProvedores({gravarResultado: {outcome: 'badKey', masked: '••••'}});
  const resultado = await cena.metodos.opencodeKeySave(CHAVE);
  assert.deepEqual(resultado, {ok: false, outcome: 'vault', message: 'freeModels.save.noVault', masked: 'sk-••••cdef', relinked: false});
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave não guardada: \uE000err.opencode.badKey'},
  ]);
});

test('logs 1.5.3 opencode: linha crua da recusa passa pelo logText e pelo logEntryLine como na 1.5.3', async () => {
  const cena = montarProvedores({gravarResultado: {outcome: 'vaultUnavailable', masked: 'sk-••••cdef'}});
  await cena.metodos.opencodeKeySave(CHAVE);
  const linha = cena.logs[1].msg;
  assert.equal(linha, 'chave não guardada: \uE000err.opencode.vaultUnavailable');
  const catalogs = {
    'pt-BR': JSON.parse(readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8')),
    en: JSON.parse(readFileSync(new URL('../casca-real/src/locales/en.json', import.meta.url), 'utf8')),
  };
  const tela = createI18n({catalogs, language: 'pt-BR'});
  /* desk/desk-log.cjs:29 → language-host.cjs:75 → i18n.mjs:258-260: só
     traduz texto inteiro que começa em U+E000 (i18n.mjs:78-79). */
  assert.equal(tela.text(linha), linha, 'a linha com prefixo mantém a chave crua no desk.log');
  const entrada = JSON.parse(logEntryLine({area: 'opencode', msg: tela.text(linha), level: 'info'}));
  assert.equal(entrada.area, 'opencode');
  assert.equal(entrada.level, 'info');
  assert.equal(entrada.msg, 'chave não guardada: \uE000err.opencode.vaultUnavailable');
  /* A mensagem-cabo sozinha continua sendo a frase do catálogo (mesma da 1.5.3). */
  assert.equal(tela.text('\uE000err.opencode.vaultUnavailable'), catalogs['pt-BR']['err.opencode.vaultUnavailable']);
  tela.setLanguage('en');
  assert.equal(tela.text('\uE000err.opencode.vaultUnavailable'), catalogs.en['err.opencode.vaultUnavailable']);
});

test('logs 1.5.3 opencode: guarda defensiva notEncrypted grava a linha crua err.opencode.notEncrypted e devolve freeModels.save.noVault (opencode-key-store.cjs:110; opencode-host.cjs:202-204)', async () => {
  /* O cofre do SO do porte não tem blob/cifra em disco (cofre.rs só emite
     ok/badKey/vaultUnavailable), mas o mapa do shim mantém notEncrypted →
     \uE000err.opencode.notEncrypted como paridade defensiva; se o cofre o
     devolvesse, registrarChaveNaoGuardada grava a linha crua fiel e
     aceitarChave devolve o mesmo noVault da 1.5.3. */
  const cena = montarProvedores({gravarResultado: {outcome: 'notEncrypted', masked: 'sk-••••cdef'}});
  const resultado = await cena.metodos.opencodeKeySave(CHAVE);
  assert.deepEqual(resultado, {ok: false, outcome: 'vault', message: 'freeModels.save.noVault', masked: 'sk-••••cdef', relinked: false});
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave não guardada: \uE000err.opencode.notEncrypted'},
  ]);
  assert.ok(!JSON.stringify(cena.logs).includes(CHAVE), 'a chave não vai ao log');
});

test('logs 1.5.3 opencode: qualquer outcome ≠ ok do cofre devolve freeModels.save.noVault no campo e na área de transferência (opencode-host.cjs:203-204,227-232)', async () => {
  const casos = [
    {outcome: 'badKey', linha: 'chave não guardada: \uE000err.opencode.badKey'},
    {outcome: 'vaultUnavailable', linha: 'chave não guardada: \uE000err.opencode.vaultUnavailable'},
    {outcome: 'notEncrypted', linha: 'chave não guardada: \uE000err.opencode.notEncrypted'},
    {outcome: 'desconhecido', linha: 'chave não guardada: \uE000err.opencode.vaultUnavailable'},
  ];
  for (const caso of casos) {
    const cena = montarProvedores({gravarResultado: {outcome: caso.outcome, masked: 'sk-••••cdef'}});
    const resultado = await cena.metodos.opencodeKeySave(CHAVE);
    assert.deepEqual(resultado, {ok: false, outcome: 'vault', message: 'freeModels.save.noVault', masked: 'sk-••••cdef', relinked: false}, `campo ${caso.outcome}`);
    assert.deepEqual(cena.logs, [
      {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
      {area: 'opencode', level: 'info', msg: caso.linha},
    ], `campo ${caso.outcome}`);
  }
  const descritor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {value: {clipboard: {readText: async () => CHAVE}}, configurable: true});
  try {
    const cena = montarProvedores({gravarResultado: {outcome: 'notEncrypted', masked: 'sk-••••cdef'}});
    assert.deepEqual(await cena.metodos.opencodeClipboardPeek(), {found: true, masked: 'sk-••••cdef'});
    const resultado = await cena.metodos.opencodeClipboardAccept();
    assert.deepEqual(resultado, {ok: false, outcome: 'vault', message: 'freeModels.save.noVault', masked: 'sk-••••cdef', relinked: false});
    assert.deepEqual(cena.logs, [
      {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
      {area: 'opencode', level: 'info', msg: 'chave não guardada: \uE000err.opencode.notEncrypted'},
    ]);
    assert.ok(!JSON.stringify(cena.logs).includes(CHAVE), 'a chave não vai ao log');
  } finally {
    if (descritor) Object.defineProperty(globalThis, 'navigator', descritor);
    else delete /** @type {any} */ (globalThis).navigator;
  }
});

test('logs 1.5.3 opencode: notEncrypted mantém a linha crua nos dois idiomas e a UI mostra freeModels.save.noVault (opencode-host.cjs:203-204; free-models.mjs:86,231)', async () => {
  const cena = montarProvedores({gravarResultado: {outcome: 'notEncrypted', masked: 'sk-••••cdef'}});
  const resultado = await cena.metodos.opencodeKeySave(CHAVE);
  const linhaCrua = 'chave não guardada: \uE000err.opencode.notEncrypted';
  assert.equal(cena.logs[1].msg, linhaCrua);
  const catalogs = {
    'pt-BR': JSON.parse(readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8')),
    en: JSON.parse(readFileSync(new URL('../casca-real/src/locales/en.json', import.meta.url), 'utf8')),
  };
  const tela = createI18n({catalogs, language: 'pt-BR'});
  for (const idioma of /** @type {const} */ (['pt-BR', 'en'])) {
    tela.setLanguage(idioma);
    /* desk/desk-log.cjs:29 → language-host.cjs:75 → i18n.mjs:258-260: só
       traduz texto inteiro que começa em U+E000 (i18n.mjs:78-79). */
    assert.equal(tela.text(linhaCrua), linhaCrua, `a linha com prefixo mantém a chave crua no desk.log (${idioma})`);
    const entrada = JSON.parse(logEntryLine({area: 'opencode', msg: tela.text(linhaCrua), level: 'info'}));
    assert.equal(entrada.area, 'opencode');
    assert.equal(entrada.level, 'info');
    assert.equal(entrada.msg, linhaCrua);
    /* Catálogos vendorizados da 1.5.3: a chave marcada sozinha traduz
       (desk/opencode-key-store.cjs:110 → opencode-host.cjs:203). */
    assert.equal(tela.text('\uE000err.opencode.notEncrypted'), catalogs[idioma]['err.opencode.notEncrypted']);
    /* A UI mostra freeModels.save.noVault dos dois lados
       (desk/opencode-host.cjs:204 × provedores-shim.mjs:265), nos dois
       idiomas; a frase é a de cofre indisponível, nunca a de notEncrypted. */
    assert.equal(resultado.message, 'freeModels.save.noVault');
    assert.equal(tela.t(resultado.message), catalogs[idioma]['freeModels.save.noVault']);
    assert.equal(tela.text('\uE000freeModels.save.noVault'), catalogs[idioma]['freeModels.save.noVault']);
    assert.notEqual(catalogs[idioma]['freeModels.save.noVault'], catalogs[idioma]['err.opencode.notEncrypted']);
  }
});

test('logs 1.5.3 opencode: chave guardada com sucesso grava teste e chave guardada (campo)', async () => {
  const cena = montarProvedores();
  const resultado = await cena.metodos.opencodeKeySave(CHAVE);
  assert.equal(resultado.ok, true);
  assert.equal(resultado.masked, 'sk-••••cdef');
  assert.deepEqual(resultado.relink, {relinked: true});
  assert.equal('relinked' in resultado, false);
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave guardada (campo)'},
  ]);
});

test('logs 1.5.3 opencode: teste da chave registra o desfecho e a forma inválida vira shape', async () => {
  const valida = montarProvedores({cofreTestar: {outcome: 'invalid', masked: 'sk-••••cdef'}});
  const resultado = await valida.metodos.opencodeKeyTest(CHAVE);
  assert.equal(resultado.outcome, 'invalid');
  assert.deepEqual(valida.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: invalid'},
  ]);
  const invalida = montarProvedores();
  const forma = await invalida.metodos.opencodeKeyTest('curta');
  assert.equal(forma.outcome, 'shape');
  assert.deepEqual(invalida.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: shape'},
  ]);
  const salvarInvalida = montarProvedores();
  const salvo = await salvarInvalida.metodos.opencodeKeySave('curta');
  assert.equal(salvo.outcome, 'shape');
  assert.deepEqual(salvarInvalida.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: shape'},
  ]);
});

test('logs 1.5.3 opencode: chave guardada ilegível devolve unreadable sem logar teste da chave (opencode-host.cjs:186-187)', async () => {
  const cena = montarProvedores({cofreTestar: {outcome: 'unreadable', masked: '••••'}});
  const resultado = await cena.metodos.opencodeKeyTest();
  assert.deepEqual(resultado, {ok: false, outcome: 'unreadable', message: 'err.opencode.keyUnreadable'});
  assert.deepEqual(cena.logs, [], 'a linha ilegível/não lida sai no Rust; 1.5.3 retorna antes do teste da chave (:193)');
});

test('logs 1.5.3 opencode: cofre indisponível sem marcador vira shape com teste da chave: shape (opencode-host.cjs:191-194)', async () => {
  const cena = montarProvedores({cofreTestar: {outcome: 'shape', masked: '••••'}});
  const resultado = await cena.metodos.opencodeKeyTest();
  assert.deepEqual(resultado, {ok: false, outcome: 'shape', message: 'freeModels.test.shape', masked: '••••'});
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: shape'},
  ]);
});

test('logs 1.5.3 opencode: chave removida grava opencode/info e recusa/cancelamento não', async () => {
  const cena = montarProvedores();
  const removida = await cena.metodos.opencodeKeyRemove();
  assert.equal(removida.ok, true);
  assert.deepEqual(removida.relink, {relinked: true});
  assert.equal('relinked' in removida, false);
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'chave removida'},
  ]);
  const recusada = montarProvedores({apagarErro: new Error('cofre bloqueado')});
  await recusada.metodos.opencodeKeyRemove();
  assert.deepEqual(recusada.logs, []);
  const cancelada = montarProvedores({confirmar: false});
  await cancelada.metodos.opencodeKeyRemove();
  assert.deepEqual(cancelada.logs, []);
});

test('logs 1.5.3 opencode: auth.json ilegível grava opencode/info com o código do erro', async () => {
  const cena = montarProvedores({
    authUso: {ok: false, outcome: 'authFile', message: 'freeModels.authFile.unreadable', code: 'ENOENT', masked: ''},
  });
  const resultado = await cena.metodos.opencodeAuthFileUse();
  assert.equal(resultado.ok, false);
  assert.equal(resultado.outcome, 'authFile');
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'auth.json do OpenCode não lido: ENOENT'},
  ]);
});

test('logs 1.5.3 opencode: auth.json sem código cai em "ilegível"', async () => {
  const cena = montarProvedores({
    authUso: {ok: false, outcome: 'authFile', message: 'freeModels.authFile.unreadable', masked: ''},
  });
  await cena.metodos.opencodeAuthFileUse();
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'auth.json do OpenCode não lido: ilegível'},
  ]);
});

test('logs 1.5.3 opencode: auth.json com gravação recusada grava teste e a chave crua err.opencode.vaultUnavailable (opencode-host.cjs:198-204)', async () => {
  const cena = montarProvedores({
    authUso: {ok: false, outcome: 'vault', message: 'freeModels.save.noVault', masked: 'sk-••••cdef'},
  });
  const resultado = await cena.metodos.opencodeAuthFileUse();
  assert.deepEqual(resultado, {ok: false, outcome: 'vault', message: 'freeModels.save.noVault', relinked: false});
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave não guardada: \uE000err.opencode.vaultUnavailable'},
  ]);
});

test('logs 1.5.3 opencode: auth.json sem chave não grava; uso aceito grava teste e chave guardada', async () => {
  const semChave = montarProvedores({
    authUso: {ok: false, outcome: 'noKey', message: 'freeModels.authFile.noKey', masked: ''},
  });
  await semChave.metodos.opencodeAuthFileUse();
  assert.deepEqual(semChave.logs, []);

  const aceito = montarProvedores();
  const resultado = await aceito.metodos.opencodeAuthFileUse();
  assert.equal(resultado.ok, true);
  assert.deepEqual(resultado.relink, {relinked: true});
  assert.equal('relinked' in resultado, false);
  assert.deepEqual(aceito.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: ok'},
    {area: 'opencode', level: 'info', msg: 'chave guardada (auth.json do OpenCode)'},
  ]);
});

test('#1148 opencode: salvar, colar, importar auth.json e remover devolvem relink aninhado (opencode-host.cjs:208,284)', async () => {
  const cenarios = [
    {nome: 'relinked: true', relinkTutor: async () => ({relinked: true}), esperado: {relinked: true}},
    {nome: 'relinked: false', relinkTutor: async () => ({relinked: false}), esperado: {relinked: false}},
    {nome: 'busy: true', relinkTutor: async () => ({relinked: false, busy: true}), esperado: {relinked: false, busy: true}},
    {nome: 'rejeição do relinkTutor', relinkTutor: async () => { throw new Error('falha sintética'); }, esperado: {relinked: false}},
  ];
  const descritor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {value: {clipboard: {readText: async () => CHAVE}}, configurable: true});
  try {
    for (const cenario of cenarios) {
      const cena = montarProvedores({relinkTutor: cenario.relinkTutor});

      const salvo = await cena.metodos.opencodeKeySave(CHAVE);
      assert.equal(salvo.ok, true, cenario.nome);
      assert.deepEqual(salvo.relink, cenario.esperado, `save (${cenario.nome})`);
      assert.equal('relinked' in salvo, false, `save sem relinked plano (${cenario.nome})`);

      assert.deepEqual(await cena.metodos.opencodeClipboardPeek(), {found: true, masked: 'sk-••••cdef'});
      const colado = await cena.metodos.opencodeClipboardAccept();
      assert.equal(colado.ok, true, cenario.nome);
      assert.deepEqual(colado.relink, cenario.esperado, `clipboard (${cenario.nome})`);
      assert.equal('relinked' in colado, false, `clipboard sem relinked plano (${cenario.nome})`);

      const importado = await cena.metodos.opencodeAuthFileUse();
      assert.equal(importado.ok, true, cenario.nome);
      assert.deepEqual(importado.relink, cenario.esperado, `authFile (${cenario.nome})`);
      assert.equal('relinked' in importado, false, `authFile sem relinked plano (${cenario.nome})`);

      const removido = await cena.metodos.opencodeKeyRemove();
      assert.equal(removido.ok, true, cenario.nome);
      assert.deepEqual(removido.relink, cenario.esperado, `remove (${cenario.nome})`);
      assert.equal('relinked' in removido, false, `remove sem relinked plano (${cenario.nome})`);
    }
  } finally {
    if (descritor) Object.defineProperty(globalThis, 'navigator', descritor);
    else delete /** @type {any} */ (globalThis).navigator;
  }
});

test('logs 1.5.3 opencode: auth.json com chave recusada no teste grava o desfecho', async () => {
  const cena = montarProvedores({
    authUso: {ok: false, outcome: 'invalid', message: 'freeModels.test.invalid', masked: 'sk-••••cdef'},
  });
  await cena.metodos.opencodeAuthFileUse();
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'teste da chave: invalid'},
  ]);
});


/* ---- opencode-providers-host.cjs:54 (host de provedores) ---- */

const TENTATIVA_OAUTH = {
  data: {attemptID: 'con_1', url: 'https://exemplo.test/auth?code=segredo-sintetico', instructions: 'Entre no navegador', mode: 'auto', time: {created: 1000, expires: 601000}},
};

test('logs 1.5.3 provedores: lista não lida por HTTP grava opencode/info com status e motivo', async () => {
  const cena = montarProvedores({tutorLigado: true, tutorHttp: async () => ({status: 401, payload: null})});
  const lista = await cena.metodos.opencodeProviders();
  assert.equal(lista.state, 'server');
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'provedores não lidos: server HTTP 401'},
  ]);
});

test('logs 1.5.3 provedores: falha de transporte ao listar grava outcome e safeReason', async () => {
  const cena = montarProvedores({
    tutorLigado: true,
    tutorHttp: async () => {
      throw Object.assign(new Error('falha sintética de rede'), {code: 'ECONNREFUSED'});
    },
  });
  const lista = await cena.metodos.opencodeProviders();
  assert.equal(lista.state, 'unreachable');
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'provedores não lidos: port falha sintética de rede'},
  ]);
  const tempo = montarProvedores({
    tutorLigado: true,
    tutorHttp: async () => {
      throw Object.assign(new Error('demorou'), {code: 'timeout'});
    },
  });
  await tempo.metodos.opencodeProviders();
  assert.deepEqual(tempo.logs, [
    {area: 'opencode', level: 'info', msg: 'provedores não lidos: timeout demorou'},
  ]);
});

test('logs 1.5.3 provedores: login OAuth aberto grava opencode/info sem URL nem token', async () => {
  const cena = montarProvedores({
    tutorLigado: true,
    tutorHttp: async (metodo, rota) => {
      if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth') return {status: 200, payload: TENTATIVA_OAUTH};
      return {status: 200, payload: {data: []}};
    },
  });
  const resultado = await cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  assert.equal(resultado.ok, true);
  assert.equal(resultado.kind, 'oauth');
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'login openai por device: tentativa aberta'},
  ]);
  assert.ok(!JSON.stringify(cena.logs).includes('segredo-sintetico'), 'URL de autorização não entra no log');
});

test('login OAuth HTTP abre e reabre pelo ID da tentativa, nunca pela URL do renderer', async () => {
  const url = 'http://example.test/oauth';
  const cena = montarProvedores({
    tutorLigado: true,
    tutorHttp: async () => ({status: 200, payload: {data: {attemptID: 'con_http', url}}}),
  });
  assert.equal((await cena.metodos.opencodeProviderLoginOpen({attemptID: 'desconhecida'})).outcome, 'expired');
  const inicio = await cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  assert.equal(inicio.url, url);
  assert.equal(inicio.browser, true);
  assert.deepEqual(await cena.metodos.opencodeProviderLoginOpen({attemptID: 'con_http'}), {ok: true});
  assert.deepEqual(cena.chamadas, [
    ['casca_tutor_oauth_iniciar', {integrationId: 'openai', methodId: 'device'}],
    ['casca_tutor_oauth_abrir', {attemptId: 'con_http'}],
    ['casca_tutor_oauth_abrir', {attemptId: 'con_http'}],
  ]);
});

test('logs 1.5.3 provedores: login por chave completo grava opencode/info', async () => {
  const ok = montarProvedores({
    tutorLigado: true,
    tutorHttp: async (metodo, rota) => {
      if (metodo === 'POST' && rota === '/api/integration/openai/connect/key') return {status: 204, payload: null};
      return {status: 200, payload: {data: []}};
    },
  });
  const resultado = await ok.metodos.opencodeProviderLoginStart({integrationID: 'openai', key: 'sk-nao-pode-ir-ao-log-123456'});
  assert.equal(resultado.ok, true);
  assert.deepEqual(ok.logs, [
    {area: 'opencode', level: 'info', msg: 'login openai por chave: completo'},
  ]);
  assert.ok(!JSON.stringify(ok.logs).includes('sk-nao-pode-ir-ao-log-123456'), 'chave não entra no log');
});

test('logs 1.5.3 provedores: falha ao religar depois do login grava opencode/info', async () => {
  const cena = montarProvedores({
    tutorLigado: true,
    relinkTutor: async () => { throw new Error('ponte ocupada'); },
    tutorHttp: async (metodo, rota) => {
      if (metodo === 'POST' && rota === '/api/integration/openai/connect/key') return {status: 204, payload: null};
      return {status: 200, payload: {data: []}};
    },
  });
  const resultado = await cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', key: 'sk-teste-sintetico-0123456789abcdef'});
  assert.equal(resultado.ok, true);
  assert.equal(resultado.relinked, false);
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'login openai por chave: completo'},
    {area: 'opencode', level: 'info', msg: 'religação depois do login falhou: ponte ocupada'},
  ]);
});

test('logs 1.5.3 provedores: login OAuth completo no status grava opencode/info', async () => {
  const cena = montarProvedores({
    tutorLigado: true,
    tutorHttp: async (metodo, rota) => {
      if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth') return {status: 200, payload: TENTATIVA_OAUTH};
      if (metodo === 'GET' && rota === '/api/integration/openai/connect/oauth/con_1') return {status: 200, payload: {data: {status: 'complete'}}};
      return {status: 200, payload: {data: []}};
    },
  });
  await cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  cena.logs.length = 0;
  const status = await cena.metodos.opencodeProviderLoginStatus({attemptID: 'con_1'});
  assert.equal(status.status, 'complete');
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'login openai: completo'},
  ]);
});

test('logs 1.5.3 provedores: estado do login não lido grava outcome e safeReason', async () => {
  let falhar = false;
  const cena = montarProvedores({
    tutorLigado: true,
    tutorHttp: async (metodo, rota) => {
      if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth') return {status: 200, payload: TENTATIVA_OAUTH};
      if (metodo === 'GET' && falhar) throw Object.assign(new Error('recusou'), {code: 'ECONNREFUSED'});
      return {status: 200, payload: {data: []}};
    },
  });
  await cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  cena.logs.length = 0;
  falhar = true;
  const status = await cena.metodos.opencodeProviderLoginStatus({attemptID: 'con_1'});
  assert.equal(status.status, 'failed');
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'estado do login openai não lido: port recusou'},
  ]);
});

test('logs 1.5.3 provedores: código OAuth concluído grava opencode/info', async () => {
  const cena = montarProvedores({
    tutorLigado: true,
    tutorHttp: async (metodo, rota) => {
      if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth') return {status: 200, payload: TENTATIVA_OAUTH};
      if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth/con_1/complete') return {status: 200, payload: {}};
      return {status: 200, payload: {data: []}};
    },
  });
  await cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  cena.logs.length = 0;
  const completo = await cena.metodos.opencodeProviderLoginComplete({attemptID: 'con_1', code: 'codigo-sintetico'});
  assert.equal(completo.ok, true);
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'login openai: código concluído'},
  ]);
  assert.ok(!JSON.stringify(cena.logs).includes('codigo-sintetico'), 'código não entra no log');
});

test('logs 1.5.3 provedores: cancelamento confirmado e sem resposta gravam opencode/info', async () => {
  const ok = montarProvedores({
    tutorLigado: true,
    tutorHttp: async (metodo, rota) => {
      if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth') return {status: 200, payload: TENTATIVA_OAUTH};
      if (metodo === 'DELETE') return {status: 200, payload: null};
      return {status: 200, payload: {data: []}};
    },
  });
  await ok.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  ok.logs.length = 0;
  await ok.metodos.opencodeProviderLoginCancel({attemptID: 'con_1'});
  assert.deepEqual(ok.logs, [
    {area: 'opencode', level: 'info', msg: 'login openai: cancelado'},
  ]);
  const semResposta = montarProvedores({
    tutorLigado: true,
    tutorHttp: async (metodo, rota) => {
      if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth') return {status: 200, payload: TENTATIVA_OAUTH};
      if (metodo === 'DELETE') throw Object.assign(new Error('sem resposta'), {code: 'timeout'});
      return {status: 200, payload: {data: []}};
    },
  });
  await semResposta.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  semResposta.logs.length = 0;
  await semResposta.metodos.opencodeProviderLoginCancel({attemptID: 'con_1'});
  assert.deepEqual(semResposta.logs, [
    {area: 'opencode', level: 'info', msg: 'login openai: cancelamento sem resposta (timeout)'},
  ]);
});

test('logs 1.5.3 provedores: falha ao começar o login grava outcome e safeReason', async () => {
  const cena = montarProvedores({
    tutorLigado: true,
    tutorHttp: async () => {
      throw Object.assign(new Error('porta fechada'), {code: 'ECONNREFUSED'});
    },
  });
  const resultado = await cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  assert.equal(resultado.ok, false);
  assert.deepEqual(cena.logs, [
    {area: 'opencode', level: 'info', msg: 'login openai falhou: port porta fechada'},
  ]);
});
