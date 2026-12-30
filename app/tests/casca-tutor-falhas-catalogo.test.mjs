// @ts-check
/* Frases antigas do tutor como mensagens marcadas do catálogo fiel
   (`opencode.event.*`/`opencode.controls.*`) e época de entrega antes do POST
   (`deliverPrompt` de `opencode-adapter.cjs`): recusa antes do aceite invalida
   a recuperação em voo, inclusive com `settings` concorrente pelo shim-boot. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {createI18n, parseMessage} from '../casca-real/src/i18n.mjs';
import {
  MSG_COMPACTACAO_FALHOU, MSG_COMPACTADA,
  MSG_CONTA_SEM_PROVEDOR, MSG_MODELO_ESCOLHA, MSG_MODELO_INDISPONIVEL, MSG_MODELO_TROCADO,
  MSG_PROVEDOR_FALHOU, MSG_TURNO_FALHOU, cargaDeErroDoTurno, mensagemRecusaConta,
} from '../casca-real/tutor-falhas.mjs';
import {MODEL_NOT_FOUND_400} from '../testes-fakes/fake-opencode.mjs';

const catalogo = (/** @type {string} */ idioma) => JSON.parse(
  fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'),
);
const i18n = createI18n({catalogs: {'pt-BR': catalogo('pt-BR'), en: catalogo('en')}});
const texto = (/** @type {'pt-BR' | 'en'} */ idioma, /** @type {string} */ mensagem) => {
  i18n.setLanguage(idioma);
  return i18n.text(mensagem);
};

test('falhas: frases antigas são marcadas do catálogo fiel e traduzem em pt-BR e en', () => {
  assert.equal(MSG_PROVEDOR_FALHOU, '\uE000opencode.event.providerFailed');
  assert.equal(MSG_TURNO_FALHOU, '\uE000opencode.event.turnFailed');
  assert.equal(MSG_CONTA_SEM_PROVEDOR, '\uE000opencode.event.providerAuthNoProvider');
  assert.equal(MSG_MODELO_INDISPONIVEL, '\uE000opencode.controls.turnUnavailable');
  assert.equal(MSG_MODELO_TROCADO, '\uE000opencode.controls.savedUnavailableRetry');
  assert.equal(MSG_MODELO_ESCOLHA, '\uE000opencode.controls.savedUnavailablePick');
  assert.equal(MSG_COMPACTACAO_FALHOU, '\uE000opencode.compact.failed');
  assert.equal(MSG_COMPACTADA, '\uE000opencode.compacted');
  assert.equal(cargaDeErroDoTurno({status: 401}).mensagem, MSG_CONTA_SEM_PROVEDOR);
  assert.deepEqual(parseMessage(mensagemRecusaConta('xai/grok-4.7')), {
    key: 'opencode.event.providerAuth', args: {provider: '\uE000opencodeProviders.grok'},
  });
  const casos = [
    [MSG_PROVEDOR_FALHOU, 'O tutor não respondeu. Envie de novo ou escolha outro modelo.', 'The tutor did not answer. Send again or pick another model.'],
    [MSG_TURNO_FALHOU, 'O tutor não terminou a resposta. Envie de novo.', 'The tutor did not finish the answer. Send again.'],
    [MSG_CONTA_SEM_PROVEDOR, 'Reconecte a conta em Configurações → Tutor e envie de novo.', 'Reconnect the account in Settings → Tutor, then send again.'],
    [mensagemRecusaConta('xai/grok-4.7'), 'Reconecte o Grok em Configurações → Tutor e envie de novo.', 'Reconnect Grok in Settings → Tutor, then send again.'],
    [mensagemRecusaConta('openai/gpt-6.2-astra'), 'Reconecte o ChatGPT em Configurações → Tutor e envie de novo.', 'Reconnect ChatGPT in Settings → Tutor, then send again.'],
    [MSG_MODELO_INDISPONIVEL, 'Modelo indisponível.', 'Model unavailable.'],
    [MSG_MODELO_TROCADO, 'Modelo indisponível; voltou para o padrão. Envie de novo.', 'Model unavailable; switched to the default. Send again.'],
    [MSG_MODELO_ESCOLHA, 'Modelo indisponível; escolha outro.', 'Model unavailable; choose another.'],
    [MSG_COMPACTACAO_FALHOU, 'O OpenCode não conseguiu compactar o contexto. Abra uma nova sessão para continuar.', 'OpenCode could not compact the context. Start a new session to continue.'],
    [MSG_COMPACTADA, 'A sessão foi resumida para caber no contexto.', 'The session was summarized to fit the context.'],
  ];
  for (const [mensagem, pt, en] of casos) {
    assert.equal(texto('pt-BR', mensagem), pt);
    assert.equal(texto('en', mensagem), en);
  }
});

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
const MODELOS = {data: [
  {id: 'gpt-6.2-astra', providerID: 'openai', name: 'GPT 6.2 Astra', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 200000}},
  {id: 'grok-4.7', providerID: 'xai', name: 'Grok 4.7', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 200000}},
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

function adiar() {
  let resolver = (/** @type {any} */ _valor) => {};
  const promessa = new Promise((res) => { resolver = res; });
  return {promessa, resolver};
}

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], promptStatus: number, pendentePadrao: ReturnType<typeof adiar> | null, pendentePostPadrao: ReturnType<typeof adiar> | null, mensagens: any[]}} */
let cena;

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-falhas-catalogo', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-tutor-pasta/${args.id}`;
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_falhas'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS};
      if (metodo === 'GET' && rota === '/api/model/default') {
        const dado = cena.pendentePadrao ? await cena.pendentePadrao.promessa : {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'};
        return {status: 200, payload: {data: dado}};
      }
      if (metodo === 'POST' && rota.endsWith('/model')) {
        const corpoModelo = JSON.parse(args.corpo || '{}');
        if (cena.pendentePostPadrao && corpoModelo.model?.id === 'deepseek-v4.1-flash-free') await cena.pendentePostPadrao.promessa;
        return {status: 204, payload: null};
      }
      if (metodo === 'POST' && rota.endsWith('/prompt')) {
        if (cena.promptStatus !== 200) return {status: cena.promptStatus, payload: null};
        const corpo = JSON.parse(args.corpo || '{}');
        return {status: 200, payload: {data: {type: 'user', id: corpo.id || 'msg_x'}}};
      }
      if (metodo === 'POST' && rota.endsWith('/revert/stage')) return {status: 200, payload: {data: {}}};
      if (metodo === 'GET' && rota.includes('/message?')) return {status: 200, payload: {data: cena.mensagens}};
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      if (metodo === 'PUT' && rota.startsWith('/api/experimental/')) return {status: 204, payload: null};
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

/** @param {string} sufixo */
async function carregarApp(sufixo) {
  cena = {estudo: new Map(), eventos: new Map(), http: [], promptStatus: 200, pendentePadrao: null, pendentePostPadrao: null, mensagens: []};
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?falhas-catalogo-${sufixo}`);
}

function emitirSse(/** @type {string} */ tipo, /** @type {Record<string, unknown>} */ dados) {
  cena.eventos.get('casca-tutor-sse')?.({payload: {type: tipo, data: dados}});
}

test('envio recusado antes do aceite invalida a recuperação de modelo em voo', async () => {
  await carregarApp('recusa');
  const desk = globalThis.window.desk;
  const avisos = [];
  desk.onEvent((/** @type {any} */ e) => avisos.push(e));
  await desk.init();
  await desk.connect('id-recusa');
  await desk.settings({model: {provider: 'openai', id: 'gpt-6.2-astra'}});
  await desk.prompt({text: 'pergunta', attemptId: 'run-recusa'});
  cena.pendentePadrao = adiar();
  emitirSse('session.execution.failed', {sessionID: 'ses_falhas', error: MODEL_NOT_FOUND_400});
  cena.promptStatus = 503;
  const recusado = await desk.prompt({text: 'outra', attemptId: 'run-recusado'});
  assert.equal(recusado.sent, false);
  cena.pendentePadrao.resolver({providerID: 'opencode', id: 'deepseek-v4.1-flash-free'});
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(avisos.some((e) => e.code === 'OPENCODE_MODEL_UNAVAILABLE'), false);
  const estado = await desk.connect('id-recusa-depois');
  assert.equal(estado.state.model.id, 'gpt-6.2-astra');
});

test('settings concorrente pelo shim-boot: escolha do aluno vence a recuperação em voo', async () => {
  await carregarApp('settings');
  const desk = globalThis.window.desk;
  const avisos = [];
  desk.onEvent((/** @type {any} */ e) => avisos.push(e));
  await desk.init();
  await desk.connect('id-settings');
  await desk.settings({model: {provider: 'openai', id: 'gpt-6.2-astra'}});
  await desk.prompt({text: 'pergunta', attemptId: 'run-settings'});
  cena.pendentePadrao = adiar();
  emitirSse('session.execution.failed', {sessionID: 'ses_falhas', error: MODEL_NOT_FOUND_400});
  let escolhaResolvida = false;
  const escolha = desk.settings({model: {provider: 'xai', id: 'grok-4.7'}}).then((/** @type {any} */ r) => { escolhaResolvida = true; return r; });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(escolhaResolvida, false, 'settings espera a recuperação em voo antes de aplicar a escolha');
  cena.pendentePadrao.resolver({providerID: 'opencode', id: 'deepseek-v4.1-flash-free'});
  const resultado = await escolha;
  assert.equal(resultado.state.model.id, 'grok-4.7');
  assert.equal(avisos.some((e) => e.code === 'OPENCODE_MODEL_UNAVAILABLE'), false);
  const postsModelo = cena.http.filter((a) => a.metodo === 'POST' && a.rota.endsWith('/model')).map((a) => JSON.parse(a.corpo).model.id);
  assert.deepEqual(postsModelo, ['gpt-6.2-astra', 'grok-4.7']);
});

test('retryLastTurn recusado antes do aceite invalida a recuperação de modelo em voo', async () => {
  await carregarApp('retry-recusa');
  const desk = globalThis.window.desk;
  const avisos = [];
  desk.onEvent((/** @type {any} */ e) => avisos.push(e));
  await desk.init();
  await desk.connect('id-retry');
  await desk.settings({model: {provider: 'openai', id: 'gpt-6.2-astra'}});
  await desk.prompt({text: 'pergunta', attemptId: 'run-retry'});
  cena.mensagens = [{id: 'msg_user_retry', type: 'user', text: 'pergunta'}];
  cena.pendentePadrao = adiar();
  emitirSse('session.execution.failed', {sessionID: 'ses_falhas', error: MODEL_NOT_FOUND_400});
  cena.promptStatus = 503;
  await assert.rejects(() => desk.retryLastTurn(), (/** @type {any} */ erro) => {
    assert.deepEqual(parseMessage(erro.message), {key: 'err.opencode.unconfirmed', args: {action: 'opencode.action.prompt'}});
    assert.equal(erro.uncertain, true);
    assert.equal(erro.notSent, false);
    return true;
  });
  assert.ok(cena.http.some((a) => a.metodo === 'POST' && a.rota.endsWith('/revert/stage')), 'retry passou pelo stage antes do POST recusado');
  cena.pendentePadrao.resolver({providerID: 'opencode', id: 'deepseek-v4.1-flash-free'});
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(avisos.some((e) => e.code === 'OPENCODE_MODEL_UNAVAILABLE'), false);
  const postsPadrao = cena.http.filter((a) => a.metodo === 'POST' && a.rota.endsWith('/model')).map((a) => JSON.parse(a.corpo).model.id);
  assert.deepEqual(postsPadrao, ['gpt-6.2-astra']);
  const estado = await desk.connect('id-retry-depois');
  assert.equal(estado.state.model.id, 'gpt-6.2-astra');
});

test('settings durante o POST do padrão pelo shim-boot: espera a recuperação e a escolha prevalece', async () => {
  await carregarApp('settings-post-padrao');
  const desk = globalThis.window.desk;
  const avisos = [];
  desk.onEvent((/** @type {any} */ e) => avisos.push(e));
  await desk.init();
  await desk.connect('id-settings-post');
  await desk.settings({model: {provider: 'openai', id: 'gpt-6.2-astra'}});
  await desk.prompt({text: 'pergunta', attemptId: 'run-settings-post'});
  cena.pendentePostPadrao = adiar();
  emitirSse('session.execution.failed', {sessionID: 'ses_falhas', error: MODEL_NOT_FOUND_400});
  await new Promise((resolve) => setTimeout(resolve, 20));
  let escolhaResolvida = false;
  const escolha = desk.settings({model: {provider: 'xai', id: 'grok-4.7'}}).then((/** @type {any} */ r) => { escolhaResolvida = true; return r; });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(escolhaResolvida, false, 'settings espera o POST do padrão antes de aplicar a escolha');
  assert.equal(avisos.some((e) => e.code === 'OPENCODE_MODEL_UNAVAILABLE'), false);
  cena.pendentePostPadrao.resolver(null);
  const resultado = await escolha;
  assert.equal(resultado.state.model.id, 'grok-4.7');
  const postsModelo = cena.http.filter((a) => a.metodo === 'POST' && a.rota.endsWith('/model')).map((a) => JSON.parse(a.corpo).model.id);
  assert.deepEqual(postsModelo, ['gpt-6.2-astra', 'deepseek-v4.1-flash-free', 'grok-4.7']);
  const avisosRecuperacao = avisos.filter((e) => e.code === 'OPENCODE_MODEL_UNAVAILABLE');
  assert.equal(avisosRecuperacao.length, 1);
  assert.equal(avisosRecuperacao[0].applied, true);
  assert.equal(avisosRecuperacao[0].message, MSG_MODELO_TROCADO);
  assert.equal(avisosRecuperacao[0].model.id, 'deepseek-v4.1-flash-free');
  const estado = await desk.connect('id-settings-post-depois');
  assert.equal(estado.state.model.id, 'grok-4.7');
});
